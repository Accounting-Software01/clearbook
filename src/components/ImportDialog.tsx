'use client';
import React, { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertCircle, AlertTriangle, CheckCircle, Download, Loader2, Upload } from 'lucide-react';
import type { CertificateTotals, FixedAsset } from '../_lib/types';
import { buildImportPlan, parseRegisterBuffer, planToPayload, type ImportAsset, type ImportPlan, type ParsedRegister } from '../_lib/xlsx-io';
import { naira, num } from '../_lib/format';
import { sum } from '../_lib/calc';

export interface ApplyImportArgs {
    fileName: string;
    parsed: ParsedRegister;
    plan: ImportPlan;
    rows: ImportAsset[];
    applyFinancialToPosted: boolean;
    missingAction: 'keep' | 'inactive';
    syncSettings: boolean;
}

interface Props {
    open: boolean; onOpenChange: (o: boolean) => void;
    existing: FixedAsset[]; isApplying: boolean;
    onApply: (a: ApplyImportArgs) => Promise<boolean>;
    onExportXlsx: () => void;
    onLegacyCsv: (file: File) => void;
}

const fmtVal = (v: unknown) => (v === null || v === undefined || v === '' ? '(blank)' : typeof v === 'number' ? num(v, v % 1 ? 2 : 0) : String(v));

export function ImportDialog({ open, onOpenChange, existing, isApplying, onApply, onExportXlsx, onLegacyCsv }: Props) {
    const [fileName, setFileName] = useState('');
    const [parsed, setParsed] = useState<ParsedRegister | null>(null);
    const [plan, setPlan] = useState<ImportPlan | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [applyFinancial, setApplyFinancial] = useState(false);
    const [missingAction, setMissingAction] = useState<'keep' | 'inactive'>('keep');
    const [syncSettings, setSyncSettings] = useState(true);

    const reset = () => { setFileName(''); setParsed(null); setPlan(null); setError(''); setApplyFinancial(false); setMissingAction('keep'); setSyncSettings(true); };

    const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        reset(); setFileName(f.name); setBusy(true);
        try {
            const p = await parseRegisterBuffer(await f.arrayBuffer());
            setParsed(p); setPlan(buildImportPlan(p, existing));
        } catch (err: any) {
            setError(`Could not read "${f.name}". Is it an Excel (.xlsx) register? ${err?.message ?? ''}`);
        } finally { setBusy(false); }
    };

    const structural = !!parsed && parsed.errors.some(x => x.row === 0 || /Required column/.test(x.message));
    const reviewCount = plan?.changed.filter(c => c.needsReview).length ?? 0;
    const actionable = plan ? plan.added.length + plan.changed.length : 0;

    const cert: CertificateTotals | undefined = parsed?.certificate;
    const fileMv = parsed ? sum(parsed.assets.map(a => Number(a.market_value) || 0)) : 0;
    const fileFsv = parsed ? sum(parsed.assets.map(a => Number(a.forced_sale_value) || 0)) : 0;

    const apply = async () => {
        if (!parsed || !plan) return;
        const ok = await onApply({ fileName, parsed, plan, rows: planToPayload(plan, applyFinancial), applyFinancialToPosted: applyFinancial, missingAction, syncSettings });
        if (ok) { reset(); onOpenChange(false); }
    };

    return (
        <Dialog open={open} onOpenChange={o => { if (!o) reset(); onOpenChange(o); }}>
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Import Excel register</DialogTitle>
                    <DialogDescription>Upload the Fixed Asset Register (.xlsx). Assets are matched on <strong>Asset ID / Tag</strong>: existing ones are updated, new ones added. Nothing is saved until you confirm.</DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2">
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="grid gap-1.5">
                            <Label htmlFor="xlsx">Register file</Label>
                            <Input id="xlsx" type="file" accept=".xlsx,.xlsm" onChange={onFile} disabled={busy || isApplying} className="max-w-sm" />
                        </div>
                        <Button variant="outline" size="sm" onClick={onExportXlsx}><Download className="mr-2 h-4 w-4" />Download current register to edit</Button>
                        {busy && <span className="flex items-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Reading {fileName}…</span>}
                    </div>

                    {error && <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertDescription>{error}</AlertDescription></Alert>}

                    {parsed && plan && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                                {[
                                    ['New', plan.added.length, 'text-green-700'], ['Changed', plan.changed.length, 'text-blue-700'], ['Unchanged', plan.unchanged, ''],
                                    ['Not in file', plan.missing.length, plan.missing.length ? 'text-amber-700' : ''], ['Row errors', plan.errors.length, plan.errors.length ? 'text-red-700' : ''],
                                ].map(([l, n, c]) => (
                                    <div key={l as string} className="rounded-md border p-3"><div className={`text-2xl font-bold ${c}`}>{n as number}</div><div className="text-xs text-muted-foreground">{l as string}</div></div>
                                ))}
                            </div>

                            {(cert?.total_mv !== undefined || cert?.total_fsv !== undefined) && (
                                <div className="rounded-md border p-3 text-sm space-y-1">
                                    <p className="font-medium">Totals in the file vs the valuation certificate</p>
                                    {cert?.total_mv !== undefined && <p className="flex items-center gap-2">{Math.abs(fileMv - cert.total_mv) < 1 ? <CheckCircle className="h-4 w-4 text-green-600" /> : <AlertTriangle className="h-4 w-4 text-red-600" />}Market value {naira(fileMv)} vs {naira(cert.total_mv)}</p>}
                                    {cert?.total_fsv !== undefined && <p className="flex items-center gap-2">{Math.abs(fileFsv - cert.total_fsv) < 1 ? <CheckCircle className="h-4 w-4 text-green-600" /> : <AlertTriangle className="h-4 w-4 text-red-600" />}Forced sale value {naira(fileFsv)} vs {naira(cert.total_fsv)}</p>}
                                </div>
                            )}

                            {plan.warnings.length > 0 && <Alert><AlertCircle className="h-4 w-4" /><AlertDescription>{plan.warnings.slice(0, 5).map((w, i) => <div key={i}>{w}</div>)}</AlertDescription></Alert>}

                            {reviewCount > 0 && (
                                <Alert className="border-amber-300 bg-amber-50"><AlertTriangle className="h-4 w-4 text-amber-600" /><AlertDescription className="space-y-2">
                                    <p><strong>{reviewCount}</strong> asset(s) already have depreciation posted and the file changes their cost, class, life, residual or start date.
                                        By default those financial fields are <strong>left as they are</strong> and only descriptive fields update.</p>
                                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={applyFinancial} onChange={e => setApplyFinancial(e.target.checked)} />
                                        Apply the financial changes anyway (posted depreciation will not be re-stated automatically)</label>
                                </AlertDescription></Alert>
                            )}

                            <div className="space-y-2 text-sm">
                                {parsed.classes && <label className="flex items-center gap-2"><input type="checkbox" checked={syncSettings} onChange={e => setSyncSettings(e.target.checked)} />
                                    Also update the class table ({parsed.classes.length} classes), reporting dates and certificate totals from this file</label>}
                                {plan.missing.length > 0 && (
                                    <div className="flex items-center gap-2"><Label className="text-sm font-normal">{plan.missing.length} asset(s) in ClearBook are not in this file:</Label>
                                        <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={missingAction} onChange={e => setMissingAction(e.target.value as 'keep' | 'inactive')}>
                                            <option value="keep">Keep them as they are</option><option value="inactive">Mark them inactive</option></select></div>
                                )}
                            </div>

                            <details className="rounded-md border p-3" open={plan.errors.length > 0}>
                                <summary className="cursor-pointer text-sm font-medium">Row errors ({plan.errors.length})</summary>
                                <ul className="mt-2 text-sm space-y-1 max-h-40 overflow-auto">{plan.errors.map((er, i) => <li key={i} className="text-red-700">{er.row ? `Row ${er.row}: ` : ''}{er.message}</li>)}{plan.errors.length === 0 && <li className="text-muted-foreground">None</li>}</ul>
                            </details>
                            <details className="rounded-md border p-3">
                                <summary className="cursor-pointer text-sm font-medium">Changed assets ({plan.changed.length})</summary>
                                <div className="mt-2 space-y-2 max-h-72 overflow-auto text-sm">
                                    {plan.changed.slice(0, 200).map(c => (
                                        <div key={c.incoming.asset_code} className="border-b pb-2 last:border-0">
                                            <p className="font-medium"><span className="font-mono text-xs">{c.incoming.asset_code}</span> {c.incoming.asset_name} {c.needsReview && <Badge className="bg-amber-500 ml-1">needs review</Badge>}</p>
                                            <ul className="text-xs text-muted-foreground">{c.changes.map(ch => <li key={String(ch.field)}>{ch.label}: {fmtVal(ch.from)} → <span className="text-foreground">{fmtVal(ch.to)}</span>{ch.financial ? ' •financial' : ''}</li>)}</ul>
                                        </div>
                                    ))}
                                    {plan.changed.length === 0 && <p className="text-muted-foreground">No existing asset differs from the file.</p>}
                                </div>
                            </details>
                            <details className="rounded-md border p-3">
                                <summary className="cursor-pointer text-sm font-medium">New assets ({plan.added.length})</summary>
                                <ul className="mt-2 text-sm space-y-1 max-h-48 overflow-auto">{plan.added.slice(0, 300).map(a => <li key={a.asset_code}><span className="font-mono text-xs">{a.asset_code}</span> {a.asset_name} <span className="text-muted-foreground">- {naira(a.acquisition_cost ?? 0)}</span></li>)}</ul>
                            </details>
                            {plan.missing.length > 0 && (
                                <details className="rounded-md border p-3">
                                    <summary className="cursor-pointer text-sm font-medium">In ClearBook but not in the file ({plan.missing.length})</summary>
                                    <ul className="mt-2 text-sm space-y-1 max-h-40 overflow-auto">{plan.missing.map(a => <li key={a.id}><span className="font-mono text-xs">{a.asset_code}</span> {a.asset_name}</li>)}</ul>
                                </details>
                            )}
                        </div>
                    )}

                    <details className="rounded-md border p-3">
                        <summary className="cursor-pointer text-sm font-medium">Legacy CSV import</summary>
                        <div className="mt-2 grid gap-1.5 max-w-sm"><Label>CSV file (old 15-column template)</Label>
                            <Input type="file" accept=".csv" onChange={e => { const f = e.target.files?.[0]; if (f) onLegacyCsv(f); e.target.value = ''; }} /></div>
                    </details>
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button onClick={apply} disabled={!plan || structural || actionable === 0 || isApplying}>
                        {isApplying ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                        {plan ? `Apply import (${plan.added.length} new, ${plan.changed.length} updated)` : 'Apply import'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
