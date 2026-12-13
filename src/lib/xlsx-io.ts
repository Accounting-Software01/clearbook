// Excel register <-> ClearBook.
//  * parseRegisterBuffer : reads the workbook by HEADER NAME (so re-ordered / added columns still import)
//  * buildImportPlan     : diffs the file against what is already in ClearBook (upsert keyed by Asset ID)
//  * exportRegisterXlsx  : writes the register back out in the same headers, ready to edit and re-upload

import type {
    AssetClass, CertificateTotals, Condition, FaSettings, FixedAsset, ReviewNote,
} from './types';
import { DEFAULT_CLASSES } from './defaults';
import { dataQualityFlag, fromDay, toDay } from './calc';

// ============ types ============
export type ImportAsset = Partial<FixedAsset> & { asset_code: string; asset_name: string; class_code: string };

export interface ParsedRegister {
    assets: ImportAsset[];
    classes: AssetClass[] | null;          // from the Assumptions sheet, if present
    settings: Partial<FaSettings>;
    certificate: CertificateTotals;
    reviewNotes: ReviewNote[];
    errors: { row: number; message: string }[];
    warnings: string[];
    sheetRows: number;
}

export interface FieldChange { field: keyof FixedAsset; label: string; from: unknown; to: unknown; financial: boolean; }

export interface PlanChanged {
    incoming: ImportAsset; existing: FixedAsset; changes: FieldChange[];
    /** existing asset already has posted depreciation AND a financial field changed */
    needsReview: boolean;
}

export interface ImportPlan {
    added: ImportAsset[];
    changed: PlanChanged[];
    unchanged: number;
    missing: FixedAsset[];                 // in ClearBook, absent from the file
    errors: ParsedRegister['errors'];
    warnings: string[];
}

// ============ low-level helpers ============
const norm = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const isBlank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const toNum = (v: unknown): number | undefined => {
    if (isBlank(v)) return undefined;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[₦,\s]/g, ''));
    return Number.isFinite(n) ? n : undefined;
};
const toText = (v: unknown): string | undefined => (isBlank(v) ? undefined : String(v).trim());

/** Excel serial number / ISO string / Date -> yyyy-mm-dd */
const toIso = (v: unknown): string | undefined => {
    if (isBlank(v)) return undefined;
    if (typeof v === 'number') return fromDay(Math.floor(Date.UTC(1899, 11, 30) / 86_400_000 + v));
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    const s = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const dmy = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(s);   // dd/mm/yyyy (Nigeria)
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    return undefined;
};

// header text (normalised, prefix match) -> internal key
const HEADERS: Record<string, string> = {
    'asset id': 'id', 'description': 'name', 'class code': 'class', 'valuation asset ref': 'valRef',
    'report s/n': 'reportSn', 'specification': 'spec', 'location': 'section', 'condition': 'condition',
    'qty': 'qty', 'gross current replacement cost': 'gcrc', "valuer's depreciation allowance": 'valuerPct',
    'market value': 'mv', 'forced sale value': 'fsv', 'serial': 'serial', 'supplier': 'supplier',
    'acquisition / in-service date': 'acqDate', 'historical cost': 'hist', 'book nbv before revaluation': 'bookNbv',
    'depreciation start date': 'startDate', 'useful life override': 'lifeOverride', 'qualifying use': 'qualUse', 'disposal date': 'disposalDate',
    'disposal proceeds': 'disposalProceeds', 'physically verified': 'verified', 'verification date': 'verifiedDate',
    'custodian': 'custodian', 'remarks': 'remarks',
    // cross-check columns (computed in the workbook; we recompute and compare)
    'carrying amount at valuation': 'xDeemed', 'accumulated depreciation at reporting date': 'xAccum',
    'net book value at reporting date': 'xNbv',
};

const mapHeader = (h: string): string | undefined => {
    const t = norm(h);
    // longest matching prefix wins ("market value - drc (n)" vs "market value")
    const hit = Object.keys(HEADERS).filter(k => t.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    return hit ? HEADERS[hit] : undefined;
};

type Grid = unknown[][];

async function readSheets(buf: ArrayBuffer | Uint8Array) {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(buf, { type: 'array' });          // dates stay as serial numbers - converted by toIso
    const grid = (name: string): Grid | null => {
        const real = wb.SheetNames.find(n => norm(n) === norm(name));
        return real ? (XLSX.utils.sheet_to_json(wb.Sheets[real], { header: 1, raw: true, defval: null }) as Grid) : null;
    };
    return { sheetNames: wb.SheetNames, grid };
}

// ============ parse ============
export async function parseRegisterBuffer(buf: ArrayBuffer | Uint8Array): Promise<ParsedRegister> {
    const { sheetNames, grid } = await readSheets(buf);
    const out: ParsedRegister = {
        assets: [], classes: null, settings: {}, certificate: {}, reviewNotes: [], errors: [], warnings: [], sheetRows: 0,
    };

    // ---- Assumptions: settings + class table ----
    const asm = grid('Assumptions');
    if (asm) {
        const param = (label: string) => {
            const row = asm.find(r => norm(r[1]).startsWith(norm(label)));
            return row ? row[2] : undefined;
        };
        const val = toIso(param('Valuation / revaluation date'));
        const rep = toIso(param('Reporting date for register balances'));
        const fy1 = toIso(param('First financial year-end'));
        if (val) out.settings.valuation_date = val;
        if (rep) out.settings.reporting_date = rep;
        if (fy1) out.settings.first_fy_end = fy1;
        const ret = toNum(param('NTA 2025 - notional value retained'));
        if (ret !== undefined) out.settings.nta_retention = ret;
        const pr = toNum(param('NTA 2025 - first-year proration'));
        if (pr !== undefined) out.settings.nta_prorate_first_year = pr === 1;
        const tx = toNum(param('Corporate income tax rate'));
        if (tx !== undefined) out.settings.tax_rate = tx;

        const h = asm.findIndex(r => norm(r[1]) === 'class code');
        if (h >= 0) {
            const cls: AssetClass[] = [];
            for (let i = h + 1; i < asm.length && !isBlank(asm[i][1]); i++) {
                const r = asm[i];
                cls.push({
                    code: String(r[1]).trim(), name: String(r[2] ?? '').trim(), ias16_group: String(r[3] ?? '').trim(),
                    useful_life_years: toNum(r[4]) ?? 0, residual_pct: toNum(r[5]) ?? 0,
                    nta_class: String(r[6] ?? '').trim(), nta_rate: toNum(r[7]) ?? 0,
                    gl_cost: String(r[8] ?? '').trim(), gl_accum: String(r[9] ?? '').trim(), gl_expense: String(r[10] ?? '').trim(),
                    note: toText(r[11]),
                });
            }
            if (cls.length) out.classes = cls;
        }
    } else {
        out.warnings.push('No "Assumptions" sheet found - the existing class table and dates in ClearBook will be used.');
    }
    const classes = out.classes ?? DEFAULT_CLASSES;
    const valuationDate = out.settings.valuation_date ?? '';

    // ---- Summary: certificate totals ----
    const sm = grid('Summary');
    if (sm) {
        for (const r of sm) {
            const label = String(r[2] ?? ''), amt = toNum(r[3]);
            if (amt === undefined || !label) continue;
            if (/^Asset 1.*Market Value/i.test(label)) out.certificate.lb_mv = amt;
            else if (/^Asset 1.*Forced Sale/i.test(label)) out.certificate.lb_fsv = amt;
            else if (/^Asset 2.*Replacement/i.test(label)) out.certificate.eq_rc = amt;
            else if (/^Asset 2.*Market Value/i.test(label)) out.certificate.eq_mv = amt;
            else if (/^Asset 2.*Forced Sale/i.test(label)) out.certificate.eq_fsv = amt;
            else if (/^TOTAL Market Value/i.test(label)) out.certificate.total_mv = amt;
            else if (/^TOTAL Forced Sale/i.test(label)) out.certificate.total_fsv = amt;
        }
    }

    // ---- Review Notes ----
    const rn = grid('Review Notes');
    if (rn) {
        const h = rn.findIndex(r => String(r[0] ?? '').trim() === '#' && norm(r[1]) === 'area');
        if (h >= 0) {
            for (let i = h + 1; i < rn.length; i++) {
                const r = rn[i];
                if (isBlank(r[0]) && isBlank(r[2])) continue;
                out.reviewNotes.push({
                    no: String(r[0] ?? ''), area: String(r[1] ?? ''), observation: String(r[2] ?? ''),
                    implication: String(r[3] ?? ''), action: String(r[4] ?? ''),
                });
            }
        }
    }

    // ---- Asset Register ----
    const reg = grid('Asset Register');
    if (!reg) {
        out.errors.push({ row: 0, message: `No "Asset Register" sheet found. Sheets in this file: ${sheetNames.join(', ')}.` });
        return out;
    }
    const hRow = reg.findIndex((r, i) => i < 30 && r.some(c => norm(c).startsWith('asset id')));
    if (hRow < 0) {
        out.errors.push({ row: 0, message: 'Could not find the header row ("Asset ID / Tag") in the Asset Register sheet.' });
        return out;
    }
    const col: Record<string, number> = {};
    reg[hRow].forEach((h, i) => { const k = mapHeader(String(h ?? '')); if (k && col[k] === undefined) col[k] = i; });
    for (const req of ['id', 'name', 'class']) {
        if (col[req] === undefined) out.errors.push({ row: hRow + 1, message: `Required column missing: ${req === 'id' ? 'Asset ID / Tag' : req === 'name' ? 'Description' : 'Class Code'}.` });
    }
    if (out.errors.length) return out;

    const get = (r: unknown[], k: string) => (col[k] === undefined ? null : r[col[k]]);
    const seen = new Map<string, number>();

    for (let i = hRow + 1; i < reg.length; i++) {
        const r = reg[i];
        const classCode = toText(get(r, 'class'));
        if (!classCode) continue;                                   // spare formatted rows
        out.sheetRows++;
        const rowNo = i + 1;
        const id = toText(get(r, 'id'));
        if (!id) { out.errors.push({ row: rowNo, message: 'Missing Asset ID / Tag - row skipped.' }); continue; }
        if (seen.has(id)) { out.errors.push({ row: rowNo, message: `Duplicate Asset ID ${id} (first seen on row ${seen.get(id)}) - row skipped.` }); continue; }
        seen.set(id, rowNo);

        const cls = classes.find(c => c.code === classCode);
        if (!cls) { out.errors.push({ row: rowNo, message: `${id}: class code "${classCode}" is not in the class table - row skipped.` }); continue; }

        const mv = toNum(get(r, 'mv')), hist = toNum(get(r, 'hist'));
        const deemed = mv && mv > 0 ? mv : hist ?? 0;               // same rule as workbook column W
        const acq = toIso(get(r, 'acqDate'));
        const postAddition = !!(acq && valuationDate && acq > valuationDate);
        // Depreciation start: later of valuation date / acquisition date (workbook rule). A file without an
        // Assumptions sheet (e.g. one exported from ClearBook) carries the date in its own column instead.
        const start = valuationDate
            ? (acq && acq > valuationDate ? acq : valuationDate)
            : toIso(get(r, 'startDate')) ?? acq ?? '';
        const years = toNum(get(r, 'lifeOverride')) ?? cls.useful_life_years;
        const condition = (toText(get(r, 'condition')) ?? '') as Condition;
        const verifiedRaw = toText(get(r, 'verified'));

        const a: ImportAsset = {
            asset_code: id, unique_identifier: id,
            asset_name: toText(get(r, 'name')) ?? id,
            class_code: classCode, category: cls.name,
            valuation_ref: toText(get(r, 'valRef')), report_sn: toText(get(r, 'reportSn')),
            specification: toText(get(r, 'spec')), location_section: toText(get(r, 'section')),
            condition, quantity: toNum(get(r, 'qty')),
            gross_replacement_cost: toNum(get(r, 'gcrc')), valuer_depreciation_pct: toNum(get(r, 'valuerPct')),
            market_value: mv, forced_sale_value: toNum(get(r, 'fsv')),
            serial_number: toText(get(r, 'serial')), supplier: toText(get(r, 'supplier')),
            acquisition_date: acq ?? '', historical_cost: hist, book_nbv_before: toNum(get(r, 'bookNbv')),
            acquisition_cost: deemed,
            commencement_date: start,
            useful_life_months: Math.round(years * 12),
            salvage_value: Math.round(deemed * cls.residual_pct * 100) / 100,
            depreciation_method: 'straight_line',
            qualifying_use_pct: toNum(get(r, 'qualUse')),
            post_valuation_addition: postAddition,
            disposal_date: toIso(get(r, 'disposalDate')) ?? null, disposal_proceeds: toNum(get(r, 'disposalProceeds')) ?? null,
            verified: verifiedRaw ? verifiedRaw.toUpperCase().startsWith('Y') : false,
            verified_date: toIso(get(r, 'verifiedDate')) ?? null,
            custodian: toText(get(r, 'custodian')), remarks: toText(get(r, 'remarks')),
        } as ImportAsset;
        a.data_quality_flag = dataQualityFlag(a as FixedAsset);
        if (deemed <= 0) out.errors.push({ row: rowNo, message: `${id}: no market value or historical cost - deemed cost is nil.` });
        if (!valuationDate && !acq) out.warnings.push(`${id}: no valuation date or acquisition date, so no depreciation start date.`);
        out.assets.push(a);
    }
    if (!out.assets.length && !out.errors.length) out.warnings.push('The Asset Register sheet has no populated rows.');
    return out;
}

// ============ diff / upsert plan ============
// Fields the Excel owns. `financial` ones change the numbers depreciation is based on.
const OWNED: { field: keyof FixedAsset; label: string; financial: boolean; kind: 'text' | 'num' | 'date' }[] = [
    { field: 'asset_name', label: 'Description', financial: false, kind: 'text' },
    { field: 'class_code', label: 'Class', financial: true, kind: 'text' },
    { field: 'acquisition_cost', label: 'Deemed cost', financial: true, kind: 'num' },
    { field: 'salvage_value', label: 'Residual value', financial: true, kind: 'num' },
    { field: 'useful_life_months', label: 'Useful life (months)', financial: true, kind: 'num' },
    { field: 'commencement_date', label: 'Depreciation start', financial: true, kind: 'date' },
    { field: 'market_value', label: 'Market value', financial: false, kind: 'num' },
    { field: 'forced_sale_value', label: 'Forced sale value', financial: false, kind: 'num' },
    { field: 'gross_replacement_cost', label: 'Replacement cost', financial: false, kind: 'num' },
    { field: 'historical_cost', label: 'Historical cost', financial: false, kind: 'num' },
    { field: 'quantity', label: 'Qty', financial: false, kind: 'num' },
    { field: 'condition', label: 'Condition', financial: false, kind: 'text' },
    { field: 'location_section', label: 'Location / section', financial: false, kind: 'text' },
    { field: 'serial_number', label: 'Serial no.', financial: false, kind: 'text' },
    { field: 'supplier', label: 'Supplier', financial: false, kind: 'text' },
    { field: 'custodian', label: 'Custodian', financial: false, kind: 'text' },
    { field: 'qualifying_use_pct', label: 'Qualifying use %', financial: false, kind: 'num' },
    { field: 'disposal_date', label: 'Disposal date', financial: true, kind: 'date' },
    { field: 'disposal_proceeds', label: 'Disposal proceeds', financial: false, kind: 'num' },
    { field: 'remarks', label: 'Remarks', financial: false, kind: 'text' },
];
export const FINANCIAL_FIELDS = OWNED.filter(o => o.financial).map(o => o.field);

const same = (kind: 'text' | 'num' | 'date', a: unknown, b: unknown) => {
    if (isBlank(a) && isBlank(b)) return true;
    if (kind === 'num') return Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.005;
    return String(a ?? '').trim() === String(b ?? '').trim();
};

export function buildImportPlan(parsed: ParsedRegister, existing: FixedAsset[]): ImportPlan {
    const byCode = new Map(existing.map(e => [e.asset_code, e]));
    const incomingCodes = new Set(parsed.assets.map(a => a.asset_code));
    const plan: ImportPlan = { added: [], changed: [], unchanged: 0, missing: [], errors: parsed.errors, warnings: [...parsed.warnings] };

    for (const inc of parsed.assets) {
        const ex = byCode.get(inc.asset_code);
        if (!ex) { plan.added.push(inc); continue; }
        const changes: FieldChange[] = [];
        for (const o of OWNED) {
            if (same(o.kind, ex[o.field], inc[o.field])) continue;
            changes.push({ field: o.field, label: o.label, from: ex[o.field], to: inc[o.field], financial: o.financial });
        }
        if (!changes.length) { plan.unchanged++; continue; }
        const posted = (Number(ex.accumulated_depreciation) || 0) > 0;
        plan.changed.push({ incoming: inc, existing: ex, changes, needsReview: posted && changes.some(c => c.financial) });
    }
    plan.missing = existing.filter(e => !incomingCodes.has(e.asset_code) && e.status !== 'disposed');
    return plan;
}

/** Rows to send to the server. Financial fields are withheld for assets with posted depreciation unless overridden. */
export function planToPayload(plan: ImportPlan, applyFinancialToPosted: boolean): ImportAsset[] {
    const rows: ImportAsset[] = [...plan.added];
    for (const c of plan.changed) {
        const row: ImportAsset = { ...c.incoming };
        if (c.needsReview && !applyFinancialToPosted) {
            for (const f of FINANCIAL_FIELDS) (row as Record<string, unknown>)[f] = (c.existing as unknown as Record<string, unknown>)[f];
        }
        rows.push(row);
    }
    return rows;
}

// ============ export ============
export const EXPORT_HEADERS: [string, (a: FixedAsset) => unknown][] = [
    ['Asset ID / Tag', a => a.asset_code],
    ['Description', a => a.asset_name],
    ['Class Code', a => a.class_code ?? ''],
    ['Asset Class', a => a.category],
    ['Valuation Asset Ref', a => a.valuation_ref ?? ''],
    ['Report S/N', a => a.report_sn ?? ''],
    ['Specification / Make & Model', a => a.specification ?? ''],
    ['Location / Section', a => a.location_section ?? ''],
    ['Condition (per valuer)', a => a.condition ?? ''],
    ['Qty', a => a.quantity ?? ''],
    ['Gross Current Replacement Cost (N)', a => a.gross_replacement_cost ?? ''],
    ["Valuer's Depreciation Allowance (%)", a => a.valuer_depreciation_pct ?? ''],
    ['Market Value - DRC (N)', a => a.market_value ?? ''],
    ['Forced Sale Value (N)', a => a.forced_sale_value ?? ''],
    ['Serial / Chassis No.', a => a.serial_number ?? ''],
    ['Supplier / Vendor', a => a.supplier ?? ''],
    ['Acquisition / In-service Date', a => a.acquisition_date ?? ''],
    ['Historical Cost (N)', a => a.historical_cost ?? ''],
    ['Book NBV before Revaluation (N)', a => a.book_nbv_before ?? ''],
    ['Carrying Amount at Valuation - Deemed Cost (N)', a => a.acquisition_cost],
    ['Depreciation Start Date', a => a.commencement_date],
    ['Remaining Useful Life (yrs)', a => (a.useful_life_months || 0) / 12],
    ['Residual Value (N)', a => a.salvage_value],
    ['Accumulated Depreciation at Reporting Date (N)', a => a.accumulated_depreciation],
    ['Net Book Value at Reporting Date (N)', a => a.current_book_value],
    ['Status', a => a.status],
    ['Disposal Date', a => a.disposal_date ?? ''],
    ['Disposal Proceeds (N)', a => a.disposal_proceeds ?? ''],
    ['Qualifying Use (%)', a => a.qualifying_use_pct ?? ''],
    ['Physically Verified (Y/N)', a => (a.verified ? 'Y' : 'N')],
    ['Verification Date', a => a.verified_date ?? ''],
    ['Custodian / Department', a => a.custodian ?? a.department_name ?? ''],
    ['Remarks', a => a.remarks ?? a.notes ?? ''],
];

/** Round-trip file: same header names the importer reads, so an exported file can be edited and re-uploaded. */
export async function exportRegisterXlsx(assets: FixedAsset[], fileName: string) {
    const XLSX = await import('xlsx');
    const aoa = [EXPORT_HEADERS.map(h => h[0]), ...assets.map(a => EXPORT_HEADERS.map(h => h[1](a)))];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = EXPORT_HEADERS.map(h => ({ wch: Math.max(12, Math.min(40, h[0].length)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Asset Register');
    XLSX.writeFile(wb, fileName);
}

export { toDay };
