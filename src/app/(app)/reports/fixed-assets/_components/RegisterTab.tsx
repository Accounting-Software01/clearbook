'use client';
import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Eye, Pencil, QrCode, CheckCircle, ToggleLeft, ToggleRight, Trash2, Ban, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import type { AssetClass, FixedAsset } from '../_lib/types';
import type { FaCalcs } from '../_lib/useFaCalcs';
import { dateLabel, naira, num, pct } from '../_lib/format';
import { mvVariance } from '../_lib/calc';

type View = 'core' | 'valuation' | 'depreciation' | 'tax' | 'control';
const VIEWS: { id: View; label: string }[] = [
    { id: 'core', label: 'Core' }, { id: 'valuation', label: 'Valuation' }, { id: 'depreciation', label: 'Depreciation' },
    { id: 'tax', label: 'Tax (NTA)' }, { id: 'control', label: 'Control' },
];
const PAGE_SIZE = 50;

export const statusBadge = (a: FixedAsset, disposedByDate: boolean) => {
    if (!a.is_active) return <Badge className="bg-gray-500">Inactive</Badge>;
    if (a.status === 'disposed' || disposedByDate) return <Badge className="bg-red-500">Disposed</Badge>;
    if (a.status === 'fully_depreciated') return <Badge className="bg-blue-500">Fully depreciated</Badge>;
    if (a.status === 'inactive') return <Badge className="bg-gray-500">Inactive</Badge>;
    return <Badge className="bg-green-600">Active</Badge>;
};

interface Col { id: string; header: string; right?: boolean; render: (a: FixedAsset, c: FaCalcs['byId'][string], classes: AssetClass[]) => React.ReactNode; }
const text = (s?: string | null) => (s ? s : <span className="text-muted-foreground">-</span>);

const COLUMNS: Record<View, Col[]> = {
    core: [
        { id: 'class', header: 'Class', render: a => <span title={a.category}>{a.class_code ?? '-'}</span> },
        { id: 'loc', header: 'Location / section', render: a => text(a.location_section || [a.location_state, a.location_lga].filter(Boolean).join(', ')) },
        { id: 'cond', header: 'Condition', render: a => text(a.condition) },
        { id: 'cost', header: 'Deemed cost (₦)', right: true, render: a => num(a.acquisition_cost) },
        { id: 'nbv', header: 'NBV at reporting date (₦)', right: true, render: (_a, c) => num(c.nbv) },
        { id: 'status', header: 'Status', render: (a, c) => statusBadge(a, c.disposed) },
        { id: 'ver', header: 'Verified', render: a => (a.verified ? <Badge className="bg-green-600">Yes</Badge> : <Badge variant="outline">No</Badge>) },
    ],
    valuation: [
        { id: 'ref', header: 'Valuation ref', render: a => text(a.valuation_ref) },
        { id: 'qty', header: 'Qty', right: true, render: a => (a.quantity ?? '-') },
        { id: 'gcrc', header: 'Replacement cost (₦)', right: true, render: a => (a.gross_replacement_cost ? num(a.gross_replacement_cost) : '-') },
        { id: 'vp', header: "Valuer's allowance", right: true, render: a => (a.valuer_depreciation_pct !== undefined ? pct(a.valuer_depreciation_pct, 0) : '-') },
        { id: 'mv', header: 'Market value (₦)', right: true, render: a => (a.market_value ? num(a.market_value) : '-') },
        { id: 'fsv', header: 'Forced sale value (₦)', right: true, render: a => (a.forced_sale_value ? num(a.forced_sale_value) : '-') },
        { id: 'var', header: 'MV variance (₦)', right: true, render: a => { const v = mvVariance(a); return Math.abs(v) > 1 ? <span className="text-red-600">{num(v)}</span> : <span className="text-muted-foreground">0</span>; } },
    ],
    depreciation: [
        { id: 'start', header: 'Start date', render: (_a, c) => (c.p.start !== null ? dateLabel(new Date(c.p.start * 86400000).toISOString()) : '-') },
        { id: 'life', header: 'Life (yrs)', right: true, render: a => ((a.useful_life_months || 0) / 12 || 'n/a') },
        { id: 'res', header: 'Residual (₦)', right: true, render: a => num(a.salvage_value) },
        { id: 'ann', header: 'Annual charge (₦)', right: true, render: (_a, c) => num(c.annual) },
        { id: 'acc', header: 'Scheduled accum. depn (₦)', right: true, render: (_a, c) => num(c.accum) },
        { id: 'nbv', header: 'Scheduled NBV (₦)', right: true, render: (_a, c) => num(c.nbv) },
        { id: 'pacc', header: 'Posted accum. depn (₦)', right: true, render: a => num(a.accumulated_depreciation) },
        { id: 'pnbv', header: 'Posted NBV (₦)', right: true, render: a => num(a.current_book_value) },
    ],
    tax: [
        { id: 'nta', header: 'NTA 2025 class', render: (a, _c, cls) => cls.find(x => x.code === a.class_code)?.nta_class ?? 'Unmapped' },
        { id: 'rate', header: 'Rate', right: true, render: (a, _c, cls) => pct(cls.find(x => x.code === a.class_code)?.nta_rate ?? 0, 0) },
        { id: 'use', header: 'Qualifying use', right: true, render: a => pct(a.qualifying_use_pct ?? 1, 0) },
        { id: 'qe', header: 'Qualifying expenditure (₦)', right: true, render: a => num((Number(a.historical_cost) > 0 ? Number(a.historical_cost) : Number(a.acquisition_cost) || 0) * (a.qualifying_use_pct ?? 1)) },
        { id: 'basis', header: 'Cost basis', render: a => (Number(a.historical_cost) > 0 ? 'Historical cost' : <span className="text-amber-600">Valuation (placeholder)</span>) },
    ],
    control: [
        { id: 'serial', header: 'Serial no.', render: a => text(a.serial_number) },
        { id: 'sup', header: 'Supplier', render: a => text(a.supplier) },
        { id: 'cust', header: 'Custodian', render: a => text(a.custodian || a.department_name) },
        { id: 'ver', header: 'Verified', render: a => (a.verified ? <Badge className="bg-green-600">Yes</Badge> : <Badge variant="outline">No</Badge>) },
        { id: 'vd', header: 'Verified on', render: a => dateLabel(a.verified_date) },
        { id: 'flag', header: 'Data-quality flag', render: a => (a.data_quality_flag && a.data_quality_flag !== 'OK' ? <span className="text-amber-700">{a.data_quality_flag}</span> : <span className="text-muted-foreground">OK</span>) },
    ],
};

interface Props {
    assets: FixedAsset[]; classes: AssetClass[]; calcs: FaCalcs; busy: boolean;
    onView: (a: FixedAsset) => void; onEdit: (a: FixedAsset) => void; onQr: (a: FixedAsset) => void;
    onToggleActive: (a: FixedAsset) => void; onVerify: (a: FixedAsset) => void;
    onDispose: (a: FixedAsset) => void; onDelete: (a: FixedAsset) => void;
    onExportXlsx: () => void; onExportCsv: () => void;
}

export function RegisterTab({ assets, classes, calcs, busy, onView, onEdit, onQr, onToggleActive, onVerify, onDispose, onDelete, onExportXlsx, onExportCsv }: Props) {
    const [view, setView] = useState<View>('core');
    const [q, setQ] = useState('');
    const [cls, setCls] = useState('all');
    const [st, setSt] = useState('all');
    const [ver, setVer] = useState('all');
    const [page, setPage] = useState(0);

    const filtered = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return assets.filter(a => {
            if (cls !== 'all' && a.class_code !== cls) return false;
            if (ver === 'yes' && !a.verified) return false;
            if (ver === 'no' && a.verified) return false;
            const c = calcs.byId[a.id];
            if (st === 'active' && (!a.is_active || a.status !== 'active' || c?.disposed)) return false;
            if (st === 'disposed' && !(a.status === 'disposed' || c?.disposed)) return false;
            if (st === 'inactive' && a.is_active) return false;
            if (st === 'flagged' && (!a.data_quality_flag || a.data_quality_flag === 'OK')) return false;
            if (!needle) return true;
            return [a.asset_code, a.asset_name, a.serial_number, a.location_section, a.supplier, a.custodian, a.specification]
                .some(v => (v ?? '').toLowerCase().includes(needle));
        });
    }, [assets, calcs, q, cls, st, ver]);

    const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const safePage = Math.min(page, pages - 1);
    const rows = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
    const cols = COLUMNS[view];
    const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0); };

    return (
        <Card>
            <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>Asset register <span className="text-sm font-normal text-muted-foreground">({filtered.length} of {assets.length})</span></CardTitle>
                    <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={onExportXlsx}><Download className="mr-2 h-4 w-4" />Export .xlsx</Button>
                        <Button variant="outline" size="sm" onClick={onExportCsv}><Download className="mr-2 h-4 w-4" />Export CSV</Button>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Input className="w-full sm:w-64" placeholder="Search ID, description, serial, section…" value={q} onChange={e => reset(setQ)(e.target.value)} />
                    <Select value={cls} onValueChange={reset(setCls)}>
                        <SelectTrigger className="w-48"><SelectValue placeholder="Class" /></SelectTrigger>
                        <SelectContent><SelectItem value="all">All classes</SelectItem>{classes.map(c => <SelectItem key={c.code} value={c.code}>{c.code} - {c.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Select value={st} onValueChange={reset(setSt)}>
                        <SelectTrigger className="w-40"><SelectValue placeholder="Status" /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">All statuses</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="disposed">Disposed</SelectItem>
                            <SelectItem value="inactive">Inactive</SelectItem><SelectItem value="flagged">Data-quality flagged</SelectItem>
                        </SelectContent>
                    </Select>
                    <Select value={ver} onValueChange={reset(setVer)}>
                        <SelectTrigger className="w-40"><SelectValue placeholder="Verified" /></SelectTrigger>
                        <SelectContent><SelectItem value="all">Verified: any</SelectItem><SelectItem value="yes">Verified</SelectItem><SelectItem value="no">Not verified</SelectItem></SelectContent>
                    </Select>
                </div>
                <div className="inline-flex flex-wrap gap-1 rounded-md bg-muted p-1 w-fit" role="tablist" aria-label="Column set">
                    {VIEWS.map(v => (
                        <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)}
                            className={`px-3 py-1 text-sm rounded ${view === v.id ? 'bg-background shadow font-medium' : 'text-muted-foreground hover:text-foreground'}`}>{v.label}</button>
                    ))}
                </div>
            </CardHeader>
            <CardContent className="space-y-3">
                <div className="relative overflow-auto rounded-md border max-h-[65vh]">
                    <Table className="min-w-max text-sm">
                        <TableHeader className="sticky top-0 z-20 bg-muted">
                            <TableRow>
                                <TableHead className="sticky left-0 z-30 bg-muted min-w-[120px]">Asset ID</TableHead>
                                <TableHead className="sticky left-[120px] z-30 bg-muted min-w-[240px]">Description</TableHead>
                                {cols.map(c => <TableHead key={c.id} className={`whitespace-nowrap ${c.right ? 'text-right' : ''}`}>{c.header}</TableHead>)}
                                <TableHead className="text-right whitespace-nowrap">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map(a => {
                                const c = calcs.byId[a.id];
                                const posted = (Number(a.accumulated_depreciation) || 0) > 0;
                                return (
                                    <TableRow key={a.id} className={!a.is_active ? 'opacity-60' : ''}>
                                        <TableCell className="sticky left-0 bg-background font-mono text-xs">{a.asset_code || '-'}</TableCell>
                                        <TableCell className="sticky left-[120px] bg-background font-medium max-w-[280px] truncate" title={a.asset_name}>{a.asset_name}</TableCell>
                                        {cols.map(col => (
                                            <TableCell key={col.id} className={`whitespace-nowrap ${col.right ? 'text-right tabular-nums' : ''}`}>
                                                {col.render(a, c, classes)}
                                            </TableCell>
                                        ))}
                                        <TableCell className="text-right whitespace-nowrap">
                                            <Button variant="ghost" size="icon" title="View" onClick={() => onView(a)}><Eye className="h-4 w-4" /></Button>
                                            <Button variant="ghost" size="icon" title="Edit" onClick={() => onEdit(a)}><Pencil className="h-4 w-4" /></Button>
                                            <Button variant="ghost" size="icon" title="QR code" onClick={() => onQr(a)}><QrCode className="h-4 w-4" /></Button>
                                            <Button variant="ghost" size="icon" title={a.verified ? 'Mark as not verified' : 'Mark as physically verified'} disabled={busy} onClick={() => onVerify(a)}>
                                                <CheckCircle className={`h-4 w-4 ${a.verified ? 'text-green-600' : ''}`} />
                                            </Button>
                                            <Button variant="ghost" size="icon" title={a.is_active ? 'Deactivate' : 'Activate'} disabled={busy} onClick={() => onToggleActive(a)}>
                                                {a.is_active ? <ToggleRight className="h-4 w-4 text-green-600" /> : <ToggleLeft className="h-4 w-4" />}
                                            </Button>
                                            <Button variant="ghost" size="icon" title="Record disposal" disabled={a.status === 'disposed' || !!a.disposal_date} onClick={() => onDispose(a)}><Ban className="h-4 w-4" /></Button>
                                            <Button variant="ghost" size="icon" title={posted ? 'Cannot delete - depreciation already posted. Record a disposal instead.' : 'Delete'} disabled={posted} onClick={() => onDelete(a)}><Trash2 className="h-4 w-4 text-red-500" /></Button>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                            {rows.length === 0 && (
                                <TableRow><TableCell colSpan={cols.length + 3} className="h-24 text-center text-muted-foreground">{assets.length === 0 ? 'No assets yet. Import the Excel register or add an asset.' : 'No assets match these filters.'}</TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>{filtered.length ? `${safePage * PAGE_SIZE + 1}-${Math.min(filtered.length, (safePage + 1) * PAGE_SIZE)} of ${filtered.length}` : '0 results'} · Filtered cost {naira(filtered.reduce((s, a) => s + (Number(a.acquisition_cost) || 0), 0))}</span>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                        <span>Page {safePage + 1} / {pages}</span>
                        <Button variant="outline" size="sm" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}><ChevronRight className="h-4 w-4" /></Button>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
