'use client';
import { useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertCircle, Calculator } from 'lucide-react';
import type { DepreciationEntry, FixedAsset } from '../_lib/types';
import type { FaCalcs } from '../_lib/useFaCalcs';
import { depreciationSchedule, lapsingSchedule } from '../_lib/calc';
import { ScheduleTable } from './ScheduleTable';
import { dateLabel, naira } from '../_lib/format';

interface Props {
    assets: FixedAsset[]; entries: DepreciationEntry[]; calcs: FaCalcs; onRun: () => void;
}

export function DepreciationTab({ assets, entries, calcs, onRun }: Props) {
    const dep = useMemo(() => depreciationSchedule(assets, calcs.fys), [assets, calcs.fys]);
    const lap = useMemo(() => lapsingSchedule(assets, calcs.fys), [assets, calcs.fys]);
    const nonSl = assets.filter(a => a.depreciation_method !== 'straight_line').length;
    const byId = useMemo(() => new Map(assets.map(a => [a.id, a])), [assets]);

    return (
        <Tabs defaultValue="annual" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList>
                    <TabsTrigger value="annual">Annual charge</TabsTrigger>
                    <TabsTrigger value="lapsing">Lapsing (NBV)</TabsTrigger>
                    <TabsTrigger value="history">Posted history</TabsTrigger>
                </TabsList>
                <Button onClick={onRun}><Calculator className="mr-2 h-4 w-4" />Run depreciation</Button>
            </div>
            {nonSl > 0 && (
                <Alert><AlertCircle className="h-4 w-4" /><AlertDescription>
                    {nonSl} asset(s) use reducing-balance or units-of-production. The schedules below project them on a straight-line basis; their posted charges follow their own method.
                </AlertDescription></Alert>
            )}
            <TabsContent value="annual">
                <Card>
                    <CardHeader><CardTitle>Annual depreciation by asset</CardTitle>
                        <CardDescription>Day-count straight-line: depreciable amount × days in the year ÷ days in life. The first year is part-year from each asset's start date.</CardDescription></CardHeader>
                    <CardContent>
                        <ScheduleTable fys={calcs.fys} trailingHeaders={['Total 10 yrs']}
                            lines={dep.map(r => ({ key: r.asset.id, code: r.asset.asset_code, name: r.asset.asset_name, values: r.values, trailing: [r.total] }))} />
                    </CardContent>
                </Card>
            </TabsContent>
            <TabsContent value="lapsing">
                <Card>
                    <CardHeader><CardTitle>Lapsing schedule - NBV at each year-end</CardTitle>
                        <CardDescription>Deemed cost less cumulative depreciation. Disposed assets drop to nil; future additions show nil until acquired.</CardDescription></CardHeader>
                    <CardContent>
                        <ScheduleTable fys={calcs.fys} totalLabel="TOTAL NBV"
                            lines={lap.map(r => ({ key: r.asset.id, code: r.asset.asset_code, name: r.asset.asset_name, values: r.values }))} />
                    </CardContent>
                </Card>
            </TabsContent>
            <TabsContent value="history">
                <Card>
                    <CardHeader><CardTitle>Posted depreciation history</CardTitle><CardDescription>Charges already posted to the ledger.</CardDescription></CardHeader>
                    <CardContent>
                        <div className="overflow-auto rounded-md border max-h-[65vh]">
                            <Table className="text-sm">
                                <TableHeader className="sticky top-0 bg-muted"><TableRow>
                                    <TableHead>Date</TableHead><TableHead>Asset</TableHead><TableHead>Asset ID</TableHead><TableHead>Period</TableHead>
                                    <TableHead className="text-right">Depreciation</TableHead><TableHead className="text-right">Accumulated</TableHead><TableHead className="text-right">Book value after</TableHead>
                                </TableRow></TableHeader>
                                <TableBody>
                                    {entries.map(e => {
                                        const a = byId.get(e.asset_id);
                                        return (
                                            <TableRow key={e.id}>
                                                <TableCell>{dateLabel(e.period_date)}</TableCell>
                                                <TableCell className="font-medium">{a?.asset_name || e.asset_name || 'Unknown'}</TableCell>
                                                <TableCell className="font-mono text-xs">{a?.asset_code || '-'}</TableCell>
                                                <TableCell className="capitalize">{e.period_type}</TableCell>
                                                <TableCell className="text-right text-red-600 tabular-nums">{naira(e.depreciation_amount)}</TableCell>
                                                <TableCell className="text-right tabular-nums">{naira(e.accumulated_depreciation)}</TableCell>
                                                <TableCell className="text-right tabular-nums">{naira(e.book_value_after)}</TableCell>
                                            </TableRow>
                                        );
                                    })}
                                    {entries.length === 0 && <TableRow><TableCell colSpan={7} className="h-24 text-center text-muted-foreground">No depreciation has been posted yet.</TableCell></TableRow>}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            </TabsContent>
        </Tabs>
    );
}
