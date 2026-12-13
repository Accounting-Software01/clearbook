'use client';
import { useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { FixedAsset, ImportLogEntry, ReviewNote } from '../_lib/types';
import { mvVariance, sum } from '../_lib/calc';
import { dateLabel, naira } from '../_lib/format';

interface Props { assets: FixedAsset[]; notes: ReviewNote[]; log: ImportLogEntry[]; }

export function ReviewTab({ assets, notes, log }: Props) {
    const m = useMemo(() => {
        const flagged = assets.filter(a => a.data_quality_flag && !['OK', 'Composite L&B value - allocated', 'Post-valuation addition (cost basis)'].includes(a.data_quality_flag));
        const mvLines = assets.filter(a => Math.abs(mvVariance(a)) > 1);
        return {
            flagged,
            mvLines: mvLines.length, mvShortfall: sum(mvLines.map(mvVariance)),
            noCondition: assets.filter(a => (a.gross_replacement_cost ?? 0) > 0 && !a.condition).length,
            noHistorical: assets.filter(a => !(Number(a.historical_cost) > 0)).length,
            unverified: assets.filter(a => !a.verified).length,
            noSerial: assets.filter(a => !a.serial_number).length,
            noSupplier: assets.filter(a => !a.supplier).length,
        };
    }, [assets]);
    const stat = (label: string, value: string, hint?: string) => (
        <Card key={label}><CardContent className="pt-4"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-bold">{value}</p>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</CardContent></Card>
    );
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {stat('Lines where MV ≠ replacement cost × (1 − valuer %)', String(m.mvLines), `Aggregate shortfall ${naira(m.mvShortfall)}`)}
                {stat('Condition not stated', String(m.noCondition))}
                {stat('Lines using placeholder (valuation) tax cost', String(m.noHistorical), 'No historical cost entered')}
                {stat('Not physically verified', String(m.unverified), `of ${assets.length}`)}
                {stat('Missing serial number', String(m.noSerial))}
                {stat('Missing supplier', String(m.noSupplier))}
            </div>

            <Card>
                <CardHeader><CardTitle>Flagged lines</CardTitle><CardDescription>Lines the valuation data does not fully support. Resolve before relying on the register for reporting, lenders or tax.</CardDescription></CardHeader>
                <CardContent>
                    <div className="overflow-auto rounded-md border max-h-[45vh]">
                        <Table className="text-sm">
                            <TableHeader className="sticky top-0 bg-muted"><TableRow><TableHead>Asset ID</TableHead><TableHead>Description</TableHead><TableHead className="text-right">MV variance (₦)</TableHead><TableHead>Flag</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {m.flagged.map(a => (
                                    <TableRow key={a.id}><TableCell className="font-mono text-xs">{a.asset_code}</TableCell><TableCell>{a.asset_name}</TableCell>
                                        <TableCell className="text-right tabular-nums text-red-600">{naira(mvVariance(a))}</TableCell><TableCell>{a.data_quality_flag}</TableCell></TableRow>
                                ))}
                                {m.flagged.length === 0 && <TableRow><TableCell colSpan={4} className="h-20 text-center text-muted-foreground">No flagged lines.</TableCell></TableRow>}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader><CardTitle>Review notes</CardTitle><CardDescription>Observations carried in the Excel register (Review Notes sheet). Updated each time a register is imported.</CardDescription></CardHeader>
                <CardContent>
                    <div className="overflow-auto rounded-md border max-h-[60vh]">
                        <Table className="text-sm">
                            <TableHeader className="sticky top-0 bg-muted"><TableRow><TableHead>#</TableHead><TableHead>Area</TableHead><TableHead>Observation</TableHead><TableHead>Implication</TableHead><TableHead>Recommended action</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {notes.map(n => (
                                    <TableRow key={n.no} className="align-top"><TableCell>{n.no}</TableCell><TableCell className="font-medium whitespace-nowrap">{n.area}</TableCell>
                                        <TableCell className="min-w-[260px]">{n.observation}</TableCell><TableCell className="min-w-[220px]">{n.implication}</TableCell><TableCell className="min-w-[220px]">{n.action}</TableCell></TableRow>
                                ))}
                                {notes.length === 0 && <TableRow><TableCell colSpan={5} className="h-20 text-center text-muted-foreground">No review notes loaded. They come from the Review Notes sheet of an imported register.</TableCell></TableRow>}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader><CardTitle>Import history</CardTitle></CardHeader>
                <CardContent>
                    <Table className="text-sm">
                        <TableHeader><TableRow><TableHead>When</TableHead><TableHead>File</TableHead><TableHead>By</TableHead><TableHead className="text-right">Added</TableHead><TableHead className="text-right">Updated</TableHead><TableHead className="text-right">Unchanged</TableHead><TableHead className="text-right">Skipped</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {log.map(l => (
                                <TableRow key={l.id}><TableCell>{dateLabel(l.imported_at)}</TableCell><TableCell>{l.file_name}</TableCell><TableCell>{l.user_name || '-'}</TableCell>
                                    <TableCell className="text-right">{l.added}</TableCell><TableCell className="text-right">{l.updated}</TableCell><TableCell className="text-right">{l.unchanged}</TableCell><TableCell className="text-right">{l.skipped}</TableCell></TableRow>
                            ))}
                            {log.length === 0 && <TableRow><TableCell colSpan={7} className="h-16 text-center text-muted-foreground">No imports recorded yet.</TableCell></TableRow>}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    );
}
