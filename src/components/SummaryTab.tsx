'use client';
import { useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CheckCircle, AlertTriangle, AlertCircle } from 'lucide-react';
import type { AssetClass, CertificateTotals, FaSettings, FixedAsset } from '../_lib/types';
import type { FaCalcs } from '../_lib/useFaCalcs';
import { dateLabel, naira, num, pct } from '../_lib/format';
import { sum } from '../_lib/calc';

interface Props {
    assets: FixedAsset[];
    classes: AssetClass[];
    settings: FaSettings;
    certificate: CertificateTotals;
    calcs: FaCalcs;
    onSettingsChange: (patch: Partial<FaSettings>) => void;
}

type CheckState = 'ok' | 'warn' | 'fail';
const StateIcon = ({ s }: { s: CheckState }) =>
    s === 'ok' ? <CheckCircle className="h-4 w-4 text-green-600" /> : s === 'warn' ? <AlertCircle className="h-4 w-4 text-amber-500" /> : <AlertTriangle className="h-4 w-4 text-red-600" />;

export function SummaryTab({ assets, classes, settings, certificate, calcs, onSettingsChange }: Props) {
    const t = calcs.summary;
    const col = (k: keyof (typeof t)[number]) => sum(t.map(r => Number(r[k]) || 0));

    const reconciliation = useMemo(() => {
        const a1 = assets.filter(a => a.valuation_ref === 'Asset 1'), a2 = assets.filter(a => a.valuation_ref === 'Asset 2');
        const s = (xs: FixedAsset[], f: keyof FixedAsset) => sum(xs.map(a => Number(a[f]) || 0));
        return [
            { label: 'Asset 1 - Land & Building: Market Value', cert: certificate.lb_mv, reg: s(a1, 'market_value') },
            { label: 'Asset 1 - Land & Building: Forced Sale Value', cert: certificate.lb_fsv, reg: s(a1, 'forced_sale_value') },
            { label: 'Asset 2 - Equipment, Plant & Machinery: Replacement Value', cert: certificate.eq_rc, reg: s(a2, 'gross_replacement_cost') },
            { label: 'Asset 2 - Equipment, Plant & Machinery: Market Value', cert: certificate.eq_mv, reg: s(a2, 'market_value') },
            { label: 'Asset 2 - Equipment, Plant & Machinery: Forced Sale Value', cert: certificate.eq_fsv, reg: s(a2, 'forced_sale_value') },
            { label: 'TOTAL Market Value', cert: certificate.total_mv, reg: s(assets, 'market_value') },
            { label: 'TOTAL Forced Sale Value', cert: certificate.total_fsv, reg: s(assets, 'forced_sale_value') },
        ];
    }, [assets, certificate]);
    const hasCertificate = Object.values(certificate).some(v => v !== undefined);

    const checks = useMemo(() => {
        const unmapped = assets.filter(a => !classes.some(c => c.code === a.class_code));
        const seen = new Set<string>(); const dupes: string[] = [];
        assets.forEach(a => { if (seen.has(a.asset_code)) dupes.push(a.asset_code); seen.add(a.asset_code); });
        const valued = assets.filter(a => (Number(a.market_value) || 0) > 0 || (Number(a.historical_cost) || 0) > 0);
        const deemedMismatch = valued.filter(a => Math.abs((Number(a.acquisition_cost) || 0) - ((Number(a.market_value) || 0) > 0 ? Number(a.market_value) : Number(a.historical_cost) || 0)) > 0.5);
        const live = assets.filter(a => !calcs.byId[a.id]?.disposed);
        const postedAcc = sum(live.map(a => Number(a.accumulated_depreciation) || 0));
        const calcAcc = calcs.totals.accum;
        const accDiff = postedAcc - calcAcc;
        const out: { label: string; state: CheckState; detail: string }[] = [
            { label: 'Every register line is mapped to an asset class', state: unmapped.length ? 'fail' : 'ok', detail: unmapped.length ? `${unmapped.length} unmapped: ${unmapped.slice(0, 4).map(a => a.asset_code).join(', ')}${unmapped.length > 4 ? '…' : ''}` : `${assets.length} lines mapped` },
            { label: 'No duplicate Asset IDs', state: dupes.length ? 'fail' : 'ok', detail: dupes.length ? dupes.slice(0, 5).join(', ') : 'All IDs unique' },
            { label: 'Deemed cost = market value (or historical cost where no valuation)', state: deemedMismatch.length ? 'warn' : 'ok', detail: deemedMismatch.length ? `${deemedMismatch.length} line(s) differ - edited after import?` : `${valued.length} valued lines agree` },
            {
                label: 'Posted depreciation agrees to the schedule at the reporting date',
                state: Math.abs(accDiff) < 1 ? 'ok' : postedAcc === 0 ? 'warn' : 'fail',
                detail: Math.abs(accDiff) < 1 ? 'Posted = scheduled' : postedAcc === 0 ? `Nothing posted yet - ${naira(calcAcc)} due to ${dateLabel(settings.reporting_date)}` : `Posted ${naira(postedAcc)} vs scheduled ${naira(calcAcc)} (difference ${naira(accDiff)})`,
            },
            { label: 'PPE roll-forward NBV agrees to the lapsing schedule (all years)', state: calcs.ppeVsLapsing < 1 ? 'ok' : 'fail', detail: calcs.ppeVsLapsing < 1 ? 'Agrees' : `Largest difference ${naira(calcs.ppeVsLapsing)}` },
        ];
        return out;
    }, [assets, classes, calcs, settings.reporting_date]);

    return (
        <div className="space-y-4">
            <Card>
                <CardHeader>
                    <CardTitle>Reporting dates</CardTitle>
                    <CardDescription>Schedules, lapsing and the NBV figures below are computed to these dates.</CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1"><Label>Valuation date</Label><p className="text-sm font-medium py-2">{dateLabel(settings.valuation_date)}</p></div>
                    <div className="space-y-1"><Label htmlFor="rep">Reporting date</Label><Input id="rep" type="date" value={settings.reporting_date} onChange={e => onSettingsChange({ reporting_date: e.target.value })} /></div>
                    <div className="space-y-1"><Label htmlFor="fy1">First financial year-end</Label><Input id="fy1" type="date" value={settings.first_fy_end} onChange={e => onSettingsChange({ first_fy_end: e.target.value })} /></div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader><CardTitle>Summary by asset class</CardTitle><CardDescription>Depreciation is day-count straight-line from each asset's start date. Land is not depreciated.</CardDescription></CardHeader>
                <CardContent className="overflow-x-auto">
                    <Table className="min-w-max text-sm">
                        <TableHeader><TableRow>
                            <TableHead>Code</TableHead><TableHead>Class</TableHead><TableHead className="text-right">Lines</TableHead>
                            <TableHead className="text-right">Replacement cost</TableHead><TableHead className="text-right">Market value</TableHead><TableHead className="text-right">Forced sale value</TableHead>
                            <TableHead className="text-right">Deemed cost</TableHead><TableHead className="text-right">Residual</TableHead>
                            <TableHead className="text-right">Annual SL charge</TableHead><TableHead className="text-right">FY1 charge</TableHead>
                            <TableHead className="text-right">NBV at reporting date</TableHead><TableHead className="text-right">% of cost</TableHead>
                        </TableRow></TableHeader>
                        <TableBody>
                            {t.map(r => (
                                <TableRow key={r.code}>
                                    <TableCell className="font-mono">{r.code}</TableCell><TableCell>{r.name}</TableCell>
                                    <TableCell className="text-right">{r.lines}</TableCell>
                                    <TableCell className="text-right tabular-nums">{num(r.gcrc)}</TableCell><TableCell className="text-right tabular-nums">{num(r.marketValue)}</TableCell><TableCell className="text-right tabular-nums">{num(r.fsv)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{num(r.deemedCost)}</TableCell><TableCell className="text-right tabular-nums">{num(r.residual)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{num(r.annualDep)}</TableCell><TableCell className="text-right tabular-nums">{num(r.fy1Charge)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{num(r.nbvReporting)}</TableCell><TableCell className="text-right">{pct(r.shareOfCost)}</TableCell>
                                </TableRow>
                            ))}
                            {t.length === 0 && <TableRow><TableCell colSpan={12} className="h-24 text-center text-muted-foreground">No classified assets yet. Import the register or add assets.</TableCell></TableRow>}
                            {t.length > 0 && (
                                <TableRow className="font-bold bg-muted/50">
                                    <TableCell /><TableCell>TOTAL</TableCell><TableCell className="text-right">{col('lines')}</TableCell>
                                    {(['gcrc', 'marketValue', 'fsv', 'deemedCost', 'residual', 'annualDep', 'fy1Charge', 'nbvReporting'] as const).map(k => <TableCell key={k} className="text-right tabular-nums">{num(col(k))}</TableCell>)}
                                    <TableCell className="text-right">{pct(col('shareOfCost'))}</TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <Card>
                    <CardHeader><CardTitle>Reconciliation to the valuation certificate</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                        {!hasCertificate && (
                            <Alert><AlertCircle className="h-4 w-4" /><AlertDescription>No certificate totals loaded. They are read from the Summary sheet of the register when you import it.</AlertDescription></Alert>
                        )}
                        <Table className="text-sm">
                            <TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="text-right">Certificate</TableHead><TableHead className="text-right">Register</TableHead><TableHead className="text-right">Difference</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {reconciliation.map(r => {
                                    const known = r.cert !== undefined; const diff = r.reg - (r.cert ?? 0);
                                    return (
                                        <TableRow key={r.label}>
                                            <TableCell>{r.label}</TableCell>
                                            <TableCell className="text-right tabular-nums">{known ? num(r.cert) : '-'}</TableCell>
                                            <TableCell className="text-right tabular-nums">{num(r.reg)}</TableCell>
                                            <TableCell className="text-right tabular-nums">{known ? num(diff) : '-'}</TableCell>
                                            <TableCell>{!known ? <Badge variant="outline">n/a</Badge> : Math.abs(diff) < 1 ? <Badge className="bg-green-600">OK</Badge> : <Badge className="bg-red-600">CHECK</Badge>}</TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader><CardTitle>Integrity checks</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                        {checks.map(c => (
                            <div key={c.label} className="flex gap-3 items-start">
                                <StateIcon s={c.state} />
                                <div className="text-sm"><p className="font-medium">{c.label}</p><p className="text-xs text-muted-foreground">{c.detail}</p></div>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
