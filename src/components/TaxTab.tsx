'use client';
import { useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertCircle } from 'lucide-react';
import type { AssetClass, FaSettings, FixedAsset } from '../_lib/types';
import type { FaCalcs } from '../_lib/useFaCalcs';
import { taxSchedule } from '../_lib/calc';
import { ScheduleTable } from './ScheduleTable';
import { pct } from '../_lib/format';

interface Props { assets: FixedAsset[]; classes: AssetClass[]; settings: FaSettings; calcs: FaCalcs; onSettingsChange: (p: Partial<FaSettings>) => void; }

export function TaxTab({ assets, classes, settings, calcs, onSettingsChange }: Props) {
    const rows = useMemo(() => taxSchedule(assets, calcs.fys, classes, settings), [assets, calcs.fys, classes, settings]);
    const placeholders = assets.filter(a => !(Number(a.historical_cost) > 0)).length;
    return (
        <div className="space-y-4">
            <Card>
                <CardHeader><CardTitle>Capital allowances - Nigeria Tax Act 2025 (indicative)</CardTitle>
                    <CardDescription>Straight-line allowance on qualifying expenditure, no initial allowance, with a notional value retained until disposal. Confirm class mapping and rules against the Act and NRS guidance before filing.</CardDescription></CardHeader>
                <CardContent className="space-y-4">
                    {placeholders > 0 && (
                        <Alert><AlertCircle className="h-4 w-4 text-amber-500" /><AlertDescription>
                            {placeholders} of {assets.length} lines have no historical cost, so qualifying expenditure uses the valuation figure as a placeholder. Enter historical cost (from invoices showing VAT / levies paid) in the register to firm this up.
                        </AlertDescription></Alert>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl">
                        <div className="space-y-1"><Label htmlFor="ret">Notional value retained (%)</Label>
                            <Input id="ret" type="number" step="0.1" min={0} max={100} value={+(settings.nta_retention * 100).toFixed(2)} onChange={e => onSettingsChange({ nta_retention: (parseFloat(e.target.value) || 0) / 100 })} /></div>
                        <div className="space-y-1"><Label htmlFor="pro">First-year allowance</Label>
                            <select id="pro" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={settings.nta_prorate_first_year ? '1' : '0'} onChange={e => onSettingsChange({ nta_prorate_first_year: e.target.value === '1' })}>
                                <option value="0">Full year in year of first use</option><option value="1">Pro-rata by days</option></select></div>
                        <div className="space-y-1"><Label>Tax rate (deferred-tax estimate)</Label><p className="text-sm py-2">{pct(settings.tax_rate, 0)}</p></div>
                    </div>
                    <ScheduleTable fys={calcs.fys}
                        leadingHeaders={['NTA 2025 class', 'Rate']} trailingHeaders={['Qualifying expenditure', 'Total allowances', 'Tax WDV after FY10']}
                        lines={rows.map(r => ({
                            key: r.asset.id, code: r.asset.asset_code, name: r.asset.asset_name, values: r.values,
                            leading: [r.nta_class, pct(r.rate, 0)], trailing: [r.qualifying, r.total, r.taxWdv],
                        }))} />
                </CardContent>
            </Card>
        </div>
    );
}
