'use client';
import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertCircle, Loader2 } from 'lucide-react';
import type { FixedAsset } from '../_lib/types';
import { accumulatedToDisposal } from '../_lib/calc';
import { naira } from '../_lib/format';

interface Props { asset: FixedAsset | null; open: boolean; onOpenChange: (o: boolean) => void; isSubmitting: boolean; onConfirm: (date: string, proceeds: number) => void; }

export function DisposeDialog({ asset, open, onOpenChange, isSubmitting, onConfirm }: Props) {
    const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
    const [proceeds, setProceeds] = useState(0);
    useEffect(() => { if (open) { setDate(new Date().toISOString().slice(0, 10)); setProceeds(0); } }, [open, asset?.id]);

    const calc = useMemo(() => {
        if (!asset) return null;
        const cost = Number(asset.acquisition_cost) || 0;
        // Use the scheduled figure, not the posted one: posted depreciation may lag the disposal date.
        const accum = accumulatedToDisposal(asset, date);
        const nbv = cost - accum;
        return { cost, accum, nbv, gain: proceeds - nbv };
    }, [asset, date, proceeds]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader><DialogTitle>Record disposal</DialogTitle><DialogDescription>{asset?.asset_name} <span className="font-mono text-xs">({asset?.asset_code})</span></DialogDescription></DialogHeader>
                {asset && calc && (
                    <div className="space-y-4 py-2">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1"><Label>Disposal date</Label><Input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
                            <div className="space-y-1"><Label>Proceeds (₦)</Label><Input type="number" min={0} value={proceeds} onChange={e => setProceeds(parseFloat(e.target.value) || 0)} /></div>
                        </div>
                        <div className="rounded-md border p-3 text-sm space-y-1">
                            <div className="flex justify-between"><span>Cost / deemed cost</span><span className="tabular-nums">{naira(calc.cost)}</span></div>
                            <div className="flex justify-between"><span>Accumulated depreciation to disposal date</span><span className="tabular-nums">({naira(calc.accum)})</span></div>
                            <div className="flex justify-between border-t pt-1"><span>Net book value</span><span className="tabular-nums">{naira(calc.nbv)}</span></div>
                            <div className="flex justify-between font-bold"><span>{calc.gain >= 0 ? 'Gain' : 'Loss'} on disposal</span><span className={`tabular-nums ${calc.gain >= 0 ? 'text-green-700' : 'text-red-600'}`}>{naira(Math.abs(calc.gain))}</span></div>
                        </div>
                        <Alert><AlertCircle className="h-4 w-4" /><AlertDescription>Depreciation stops the day before the disposal date. The asset is kept in the register as Disposed - it is never deleted.</AlertDescription></Alert>
                    </div>
                )}
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button variant="destructive" disabled={isSubmitting || !date} onClick={() => onConfirm(date, proceeds)}>{isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Record disposal</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
