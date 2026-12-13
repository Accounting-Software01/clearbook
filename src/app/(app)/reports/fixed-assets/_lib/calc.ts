// Pure calculation layer. No React, no I/O - so it can be unit-tested against the Excel register.
// Mirrors the workbook: day-count straight-line from the depreciation start date, land not depreciated,
// lapsing (NBV) by year-end, IAS 16 roll-forward by class and indicative NTA 2025 capital allowances.

import type { AssetClass, FaSettings, FixedAsset } from './types';

const DAY_MS = 86_400_000;

// ---------- dates (integer day numbers, UTC, so there is no timezone drift) ----------
export const toDay = (s?: string | null): number | null => {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (!m) return null;
    return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
};
export const fromDay = (d: number): string => new Date(d * DAY_MS).toISOString().slice(0, 10);

/** Excel EOMONTH on a day number. */
export const eomonth = (day: number, months: number): number => {
    const d = new Date(day * DAY_MS);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0) / DAY_MS);
};

export interface FinancialYear { label: string; start: number; end: number; }

export function buildFinancialYears(firstFyEnd: string, count = 10): FinancialYear[] {
    const first = toDay(firstFyEnd);
    if (first === null) return [];
    return Array.from({ length: count }, (_, i) => {
        const end = eomonth(first, 12 * i);
        const start = eomonth(end, -12) + 1;
        return { label: `FY${new Date(end * DAY_MS).getUTCFullYear()}`, start, end };
    });
}

// ---------- per-asset depreciation profile ----------
export interface DepProfile {
    cost: number;          // deemed cost / carrying amount
    residual: number;
    depreciable: number;
    years: number;
    lifeDays: number;      // 0 when not depreciated
    start: number | null;
    endOfLife: number | null;
    disposal: number | null;
    annual: number;        // full-year straight-line charge
}

export function profile(a: FixedAsset): DepProfile {
    const cost = Number(a.acquisition_cost) || 0;
    const residual = Number(a.salvage_value) || 0;
    const years = (Number(a.useful_life_months) || 0) / 12;
    const start = toDay(a.commencement_date) ?? toDay(a.acquisition_date);
    const lifeDays = years > 0 ? Math.round(years * 365) : 0;
    const depreciable = Math.max(0, cost - residual);
    return {
        cost, residual, depreciable, years, lifeDays, start,
        endOfLife: start !== null && lifeDays > 0 ? start + lifeDays - 1 : null,
        disposal: toDay(a.disposal_date),
        annual: years > 0 ? depreciable / years : 0,
    };
}

/** Depreciation falling between two dates (inclusive), day-count, stops at end of life / day before disposal. */
export function chargeBetween(p: DepProfile, from: number, to: number): number {
    if (p.start === null || p.endOfLife === null || p.lifeDays === 0) return 0;
    const last = Math.min(to, p.endOfLife, p.disposal !== null ? p.disposal - 1 : p.endOfLife);
    const first = Math.max(from, p.start);
    return Math.max(0, last - first + 1) * p.depreciable / p.lifeDays;
}

const isOut = (p: DepProfile, date: number) =>
    (p.disposal !== null && p.disposal <= date) || (p.start !== null && p.start > date);

export const accumulatedAt = (p: DepProfile, date: number): number =>
    isOut(p, date) || p.start === null ? 0 : chargeBetween(p, p.start, date);

/** NBV at a date. Disposed assets and not-yet-acquired assets are nil (as in the Lapsing Schedule). */
export const nbvAt = (p: DepProfile, date: number): number =>
    isOut(p, date) ? 0 : p.cost - accumulatedAt(p, date);

// ---------- schedules ----------
export interface ScheduleRow {
    asset: FixedAsset;
    values: number[];      // one per financial year
    total: number;
}

export const depreciationSchedule = (assets: FixedAsset[], fys: FinancialYear[]): ScheduleRow[] =>
    assets.map(asset => {
        const p = profile(asset);
        const values = fys.map(fy => chargeBetween(p, fy.start, fy.end));
        return { asset, values, total: values.reduce((s, v) => s + v, 0) };
    });

export const lapsingSchedule = (assets: FixedAsset[], fys: FinancialYear[]): ScheduleRow[] =>
    assets.map(asset => {
        const p = profile(asset);
        const values = fys.map(fy => nbvAt(p, fy.end));
        return { asset, values, total: values[0] ?? 0 };
    });

export interface TaxRow extends ScheduleRow {
    nta_class: string;
    rate: number;
    qualifying: number;
    taxWdv: number;        // qualifying expenditure less allowances after the last FY
    retained: number;
}

export function taxSchedule(
    assets: FixedAsset[], fys: FinancialYear[], classes: AssetClass[], s: FaSettings,
): TaxRow[] {
    return assets.map(asset => {
        const p = profile(asset);
        const cls = classes.find(c => c.code === asset.class_code);
        const rate = cls?.nta_rate ?? 0;
        const hist = Number(asset.historical_cost) || 0;
        const use = asset.qualifying_use_pct === undefined || asset.qualifying_use_pct === null ? 1 : Number(asset.qualifying_use_pct);
        const qualifying = (hist > 0 ? hist : p.cost) * use;
        let cumulative = 0;
        const values = fys.map(fy => {
            if (rate === 0 || p.start === null || fy.end < p.start || (p.disposal !== null && p.disposal < fy.start)) return 0;
            const prorate = s.nta_prorate_first_year && p.start > fy.start ? (fy.end - p.start + 1) / (fy.end - fy.start + 1) : 1;
            const amt = Math.min(qualifying * rate * prorate, Math.max(0, qualifying * (1 - s.nta_retention) - cumulative));
            cumulative += amt;
            return amt;
        });
        const total = values.reduce((x, v) => x + v, 0);
        return {
            asset, values, total,
            nta_class: cls?.nta_class ?? 'Unmapped', rate, qualifying,
            taxWdv: qualifying - total, retained: qualifying * s.nta_retention,
        };
    });
}

// ---------- IAS 16 roll-forward by class ----------
export interface PpeBlock {
    costBf: number[]; additions: number[]; disposals: number[]; costCf: number[];
    accBf: number[]; charge: number[]; accDisposed: number[]; accCf: number[]; nbv: number[];
}
export interface PpeClassRow { code: string; name: string; block: PpeBlock; }

export function ppeMovement(assets: FixedAsset[], fys: FinancialYear[], classes: AssetClass[]): PpeClassRow[] {
    const n = fys.length;
    const rows: PpeClassRow[] = [];
    for (const cls of classes) {
        const mine = assets.filter(a => a.class_code === cls.code);
        if (mine.length === 0) continue;
        const b: PpeBlock = {
            costBf: Array(n).fill(0), additions: Array(n).fill(0), disposals: Array(n).fill(0), costCf: Array(n).fill(0),
            accBf: Array(n).fill(0), charge: Array(n).fill(0), accDisposed: Array(n).fill(0), accCf: Array(n).fill(0), nbv: Array(n).fill(0),
        };
        const profs = mine.map(a => ({ a, p: profile(a) }));
        for (let i = 0; i < n; i++) {
            const fy = fys[i];
            b.costBf[i] = i === 0
                ? profs.filter(x => !x.a.post_valuation_addition).reduce((s, x) => s + x.p.cost, 0)
                : b.costCf[i - 1];
            b.additions[i] = profs.filter(x => x.a.post_valuation_addition && x.p.start !== null && x.p.start >= fy.start && x.p.start <= fy.end)
                .reduce((s, x) => s + x.p.cost, 0);
            const disposedNow = profs.filter(x => x.p.disposal !== null && x.p.disposal >= fy.start && x.p.disposal <= fy.end);
            b.disposals[i] = disposedNow.reduce((s, x) => s + x.p.cost, 0);
            b.costCf[i] = b.costBf[i] + b.additions[i] - b.disposals[i];
            b.accBf[i] = i === 0 ? 0 : b.accCf[i - 1];
            b.charge[i] = profs.reduce((s, x) => s + chargeBetween(x.p, fy.start, fy.end), 0);
            b.accDisposed[i] = disposedNow.reduce((s, x) => s + (x.p.start === null ? 0 : chargeBetween(x.p, x.p.start, fy.end)), 0);
            b.accCf[i] = b.accBf[i] + b.charge[i] - b.accDisposed[i];
            b.nbv[i] = b.costCf[i] - b.accCf[i];
        }
        rows.push({ code: cls.code, name: cls.name, block: b });
    }
    return rows;
}

// ---------- summary by class ----------
export interface ClassSummary {
    code: string; name: string; lines: number;
    gcrc: number; marketValue: number; fsv: number; deemedCost: number; residual: number;
    annualDep: number; fy1Charge: number; nbvReporting: number; shareOfCost: number;
}

export function classSummary(
    assets: FixedAsset[], classes: AssetClass[], s: FaSettings, fys: FinancialYear[],
): ClassSummary[] {
    const reporting = toDay(s.reporting_date);
    const fy1 = fys[0];
    const out = classes.map(c => {
        const mine = assets.filter(a => a.class_code === c.code);
        const profs = mine.map(profile);
        return {
            code: c.code, name: c.name, lines: mine.length,
            gcrc: mine.reduce((x, a) => x + (Number(a.gross_replacement_cost) || 0), 0),
            marketValue: mine.reduce((x, a) => x + (Number(a.market_value) || 0), 0),
            fsv: mine.reduce((x, a) => x + (Number(a.forced_sale_value) || 0), 0),
            deemedCost: profs.reduce((x, p) => x + p.cost, 0),
            residual: profs.reduce((x, p) => x + p.residual, 0),
            annualDep: profs.reduce((x, p) => x + p.annual, 0),
            fy1Charge: fy1 ? profs.reduce((x, p) => x + chargeBetween(p, fy1.start, fy1.end), 0) : 0,
            nbvReporting: reporting === null ? 0 : profs.reduce((x, p) => x + nbvAt(p, reporting), 0),
            shareOfCost: 0,
        };
    }).filter(r => r.lines > 0);
    const total = out.reduce((x, r) => x + r.deemedCost, 0);
    out.forEach(r => { r.shareOfCost = total === 0 ? 0 : r.deemedCost / total; });
    return out;
}

// ---------- data-quality flag (same rule as the workbook's column AS) ----------
export function dataQualityFlag(a: Pick<FixedAsset, 'gross_replacement_cost' | 'valuer_depreciation_pct' | 'market_value' | 'condition' | 'valuation_ref'>): string {
    const gcrc = Number(a.gross_replacement_cost) || 0;
    if (gcrc === 0) return a.valuation_ref === 'Asset 1' ? 'Composite L&B value - allocated' : 'Post-valuation addition (cost basis)';
    const variance = (Number(a.market_value) || 0) - gcrc * (1 - (Number(a.valuer_depreciation_pct) || 0));
    const parts: string[] = [];
    if (!a.condition) parts.push('Condition not stated.');
    if (Math.abs(variance) > 1) parts.push('MV not equal to GCRC x (1 - Depr%).');
    return parts.length ? parts.join(' ') : 'OK';
}

/** MV variance vs GCRC x (1 - valuer %), as in column P. */
export const mvVariance = (a: FixedAsset): number => {
    const g = Number(a.gross_replacement_cost) || 0;
    return g === 0 ? 0 : (Number(a.market_value) || 0) - g * (1 - (Number(a.valuer_depreciation_pct) || 0));
};

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// ---------- period charge used by the "Run Depreciation" preview ----------
/** Straight-line uses the same day-count rule as the schedules. Reducing-balance and units-of-production keep the original page's formulas. */
export function periodCharge(a: FixedAsset, type: 'monthly' | 'yearly', periodDate: string, units?: number): number {
    const end = toDay(periodDate);
    if (end === null) return 0;
    if (a.depreciation_method === 'straight_line') {
        const start = type === 'monthly' ? eomonth(end, -1) + 1 : eomonth(end, -12) + 1;
        return chargeBetween(profile(a), start, end);
    }
    const cost = Number(a.acquisition_cost) || 0, salvage = Number(a.salvage_value) || 0;
    const accumulated = Number(a.accumulated_depreciation) || 0;
    if (cost - salvage <= 0) return 0;
    if (a.depreciation_method === 'reducing_balance') {
        const bv = cost - accumulated;
        if (bv <= salvage) return 0;
        const annual = (a.reducing_balance_rate || 200) / 100;
        const dep = bv * (type === 'monthly' ? annual / 12 : annual);
        return bv - dep < salvage ? bv - salvage : dep;
    }
    const cap = Number(a.total_units_capacity) || 0;
    return cap > 0 ? ((cost - salvage) / cap) * (units || 0) : 0;
}

/** Accumulated depreciation up to (not including) a disposal date. */
export function accumulatedToDisposal(a: FixedAsset, disposalIso: string): number {
    const p = profile(a), d = toDay(disposalIso);
    if (p.start === null || d === null) return 0;
    return chargeBetween({ ...p, disposal: null }, p.start, d - 1);
}
