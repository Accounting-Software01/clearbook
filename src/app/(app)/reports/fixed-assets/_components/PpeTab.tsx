'use client';
import { useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CheckCircle, AlertTriangle } from 'lucide-react';
import type { AssetClass, FixedAsset } from '../_lib/types';
import type { FaCalcs } from '../_lib/useFaCalcs';
import { ppeMovement, type PpeBlock } from '../_lib/calc';
import { ScheduleTable } from './ScheduleTable';
import { naira } from '../_lib/format';

const SECTIONS: { key: keyof PpeBlock; title: string; total: string }[] = [
    { key: 'costBf', title: 'Cost / valuation - brought forward', total: 'Total brought forward' },
    { key: 'additions', title: 'Additions', total: 'Total additions' },
    { key: 'disposals', title: 'Disposals (at cost)', total: 'Total disposals' },
    { key: 'costCf', title: 'Cost / valuation - carried forward', total: 'Total carried forward' },
    { key: 'accBf', title: 'Accumulated depreciation - brought forward', total: 'Total brought forward' },
    { key: 'charge', title: 'Charge for the year', total: 'Total charge' },
    { key: 'accDisposed', title: 'Eliminated on disposal', total: 'Total eliminated' },
    { key: 'accCf', title: 'Accumulated depreciation - carried forward', total: 'Total carried forward' },
    { key: 'nbv', title: 'Net book value', total: 'TOTAL NBV' },
];

export function PpeTab({ assets, classes, calcs }: { assets: FixedAsset[]; classes: AssetClass[]; calcs: FaCalcs }) {
    const rows = useMemo(() => ppeMovement(assets, calcs.fys, classes), [assets, classes, calcs.fys]);
    const ok = calcs.ppeVsLapsing < 1;
    return (
        <div className="space-y-4">
            <Card>
                <CardHeader><CardTitle>Property, plant & equipment movement (IAS 16 note format)</CardTitle>
                    <CardDescription>Roll-forward by class for 10 financial years. The opening position is deemed cost at the valuation date; accumulated depreciation starts at nil under the revaluation model.</CardDescription></CardHeader>
                <CardContent>
                    {ok
                        ? <Alert><CheckCircle className="h-4 w-4 text-green-600" /><AlertDescription>NBV agrees to the lapsing schedule in every year.</AlertDescription></Alert>
                        : <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertDescription>NBV differs from the lapsing schedule by up to {naira(calcs.ppeVsLapsing)}.</AlertDescription></Alert>}
                </CardContent>
            </Card>
            {SECTIONS.map(sec => (
                <Card key={sec.key}>
                    <CardHeader className="pb-2"><CardTitle className="text-base">{sec.title}</CardTitle></CardHeader>
                    <CardContent>
                        <ScheduleTable fys={calcs.fys} totalLabel={sec.total} maxHeight="max-h-none"
                            lines={rows.map(r => ({ key: r.code, code: r.code, name: r.name, values: r.block[sec.key] }))} />
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}
