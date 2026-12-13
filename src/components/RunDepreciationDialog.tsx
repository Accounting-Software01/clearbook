'use client';
import { useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertCircle, Calculator, Loader2, RefreshCw } from 'lucide-react';
import type { DepreciationEntry, FixedAsset } from '../_lib/types';
import { periodCharge } from '../_lib/calc';
import { naira } from '../_lib/format';

export interface RunParams { period_type: 'monthly' | 'yearly'; period_date: string; asset_ids: string[]; units_production: Record<string, number>; }

interface Props {
    open: boolean; onOpenChange: (o: boolean) => void;
    activeAssets: FixedAsset[]; entries: DepreciationEntry[]; isSubmitting: boolean;
    reportingDate: string; onRefresh: () => void; onRun: (p: RunParams) => void;
}

const methodLabel = (m: string) => (m === 'straight_line' ? 'Straight line' : m === 'reducing_balance' ? 'Reducing balance' : m === 'units_of_production' ? 'Units of production' : m);

export function RunDepreciationDialog({ open, onOpenChange, activeAssets, entries, isSubmitting, reportingDate, onRefresh, onRun }: Props) {
    const [type, setType] = useState<'monthly' | 'yearly'>('yearly');
    const [date, setDate] = useState(reportingDate || new Date().toISOString().slice(0, 10));
    const [all, setAll] = useState(true);
    const [ids, setIds] = useState<string[]>([]);
    const [units, setUnits] = useState<Record<string, number>>({});

    const posted = useMemo(() => new Set(entries.filter(e => e.period_type === type && e.period_date.slice(0, 10) === date).map(e => e.asset_id)), [entries, type, date]);
    const selected = useMemo(() => (all ? activeAssets : activeAssets.filter(a => ids.includes(a.id))), [all, ids, activeAssets]);
    const lines = useMemo(() => selected.map(a => ({ a, amount: posted.has(a.id) ? 0 : periodCharge(a, type, date, units[a.id]), already: posted.has(a.id) })), [selected, posted, type, date, units]);
    const total = lines.reduce((s, l) => s + l.amount, 0);
    const alreadyCount = lines.filter(l => l.already).length;
    const uopSelected = selected.filter(a => a.depreciation_method === 'units_of_production');

    const toggle = (id: string, checked: boolean) => {
        if (all) { setAll(false); setIds([id]); return; }
        setIds(checked ? [...ids, id] : ids.filter(x => x !== id));
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader><DialogTitle>Run depreciation</DialogTitle><DialogDescription>Calculate and post depreciation for the period. Journals use each asset's accounts (defaulted from its class).</DialogDescription></DialogHeader>
                <div className="space-y-4 py-2">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1"><Label>Period</Label>
                            <Select value={type} onValueChange={(v: any) => setType(v)}><SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent><SelectItem value="monthly">Monthly</SelectItem><SelectItem value="yearly">Yearly</SelectItem></SelectContent></Select></div>
                        <div className="space-y-1"><Label>Period end date</Label><Input type="date" value={date} onChange={e => setDate(e.target.value)} />
                            <p className="text-xs text-muted-foreground">{type === 'monthly' ? 'Use the last day of the month.' : 'Use the financial year-end.'} A first period shorter than a full period is charged by days.</p></div>
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <Label>Assets</Label>
                            <div className="flex items-center gap-3">
                                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={all} onChange={e => { setAll(e.target.checked); if (e.target.checked) setIds([]); }} />All active assets ({activeAssets.length})</label>
                                <Button variant="ghost" size="sm" onClick={onRefresh}><RefreshCw className="h-3 w-3 mr-1" />Refresh</Button>
                            </div>
                        </div>
                        <div className="border rounded-md p-2 max-h-52 overflow-y-auto">
                            {activeAssets.length === 0 && <p className="text-center text-muted-foreground py-4">No active assets.</p>}
                            {activeAssets.map(a => (
                                <label key={a.id} className="flex items-center gap-3 py-1.5 px-1 border-b last:border-0 text-sm cursor-pointer">
                                    <input type="checkbox" checked={all || ids.includes(a.id)} onChange={e => toggle(a.id, e.target.checked)} />
                                    <span className="flex-1 truncate"><span className="font-mono text-xs mr-2">{a.asset_code}</span>{a.asset_name}</span>
                                    <span className="text-xs text-muted-foreground whitespace-nowrap">{methodLabel(a.depreciation_method)}</span>
                                </label>
                            ))}
                        </div>
                    </div>

                    {uopSelected.length > 0 && (
                        <div className="space-y-2"><Label>Units produced this period</Label>
                            {uopSelected.map(a => (
                                <div key={a.id} className="grid grid-cols-2 gap-2 items-center"><span className="text-sm truncate">{a.asset_name}</span>
                                    <Input type="number" placeholder="Units" value={units[a.id] || ''} onChange={e => setUnits({ ...units, [a.id]: parseFloat(e.target.value) || 0 })} /></div>
                            ))}
                        </div>
                    )}

                    <div className="rounded-lg bg-muted/50 p-4">
                        <h4 className="font-semibold text-sm mb-2">Preview</h4>
                        <div className="space-y-1 max-h-40 overflow-y-auto text-sm">
                            {lines.filter(l => l.amount > 0 || l.already).map(l => (
                                <div key={l.a.id} className="flex justify-between border-b last:border-0 py-1">
                                    <span className="truncate pr-2">{l.a.asset_name}</span>
                                    {l.already ? <span className="text-amber-600 text-xs">already posted for this period</span> : <span className="font-semibold text-red-600 tabular-nums">{naira(Math.round(l.amount))}</span>}
                                </div>
                            ))}
                        </div>
                        <div className="border-t pt-2 mt-2 flex justify-between font-bold"><span>Total to post</span><span className="text-red-600 tabular-nums">{naira(Math.round(total))}</span></div>
                    </div>

                    {alreadyCount > 0 && <Alert><AlertCircle className="h-4 w-4 text-amber-500" /><AlertDescription>{alreadyCount} selected asset(s) already have a {type} charge for {date}. They are excluded to avoid posting twice.</AlertDescription></Alert>}
                    <Alert><AlertCircle className="h-4 w-4" /><AlertDescription>This creates journal entries and updates book values. It cannot be undone from here.</AlertDescription></Alert>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button disabled={isSubmitting || total <= 0 || (!all && ids.length === 0)} onClick={() => onRun({ period_type: type, period_date: date, asset_ids: all ? [] : ids, units_production: units })}>
                        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}<Calculator className="mr-2 h-4 w-4" />Calculate & post
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
