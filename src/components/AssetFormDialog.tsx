'use client';
import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Hash, Loader2, MapPin } from 'lucide-react';
import type { AssetClass, ChartAccount, Company, Department, FixedAsset } from '../_lib/types';
import { LGA_BY_STATE, NIGERIAN_STATES } from '../_lib/defaults';
import { nextAssetCode } from '../_lib/api';

export type AssetForm = Partial<FixedAsset>;

interface Props {
    open: boolean; onOpenChange: (o: boolean) => void;
    mode: 'add' | 'edit'; initial: FixedAsset | null;
    classes: AssetClass[]; departments: Department[]; company: Company | null;
    assetAccounts: ChartAccount[]; accumulatedAccounts: ChartAccount[]; expenseAccounts: ChartAccount[];
    existingCodes: string[]; isSubmitting: boolean;
    onSubmit: (form: AssetForm) => void; onValidationError: (msg: string) => void;
}

const today = () => new Date().toISOString().slice(0, 10);
const blank = (): AssetForm => ({
    asset_name: '', class_code: '', category: '', acquisition_date: today(), commencement_date: today(),
    acquisition_cost: 0, salvage_value: 0, useful_life_months: 60, depreciation_method: 'straight_line',
    reducing_balance_rate: 200, total_units_capacity: 0, quantity: 1, condition: 'Good',
    location_state: '', location_lga: '', location_ward: '', location_section: '', department_id: '',
    supplier: '', serial_number: '', custodian: '', notes: '', historical_cost: undefined,
    asset_account_code: '', accumulated_depreciation_account_code: '', depreciation_expense_account_code: '',
});

const textarea = 'w-full min-h-[70px] rounded-md border border-input bg-background px-3 py-2 text-sm';
const num = (v: string) => (v === '' ? 0 : parseFloat(v) || 0);

function AccountSelect({ label, value, onChange, accounts }: { label: string; value?: string; onChange: (v: string) => void; accounts: ChartAccount[] }) {
    const missing = !!value && !accounts.some(a => a.account_code === value);
    return (
        <div className="space-y-1"><Label>{label} *</Label>
            <Select value={value || ''} onValueChange={onChange}>
                <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                <SelectContent>
                    {missing && <SelectItem value={value as string}>{value} (not in your chart)</SelectItem>}
                    {accounts.map(a => <SelectItem key={a.account_code} value={a.account_code}>{a.account_code} - {a.account_name}</SelectItem>)}
                </SelectContent>
            </Select>
        </div>
    );
}

export function AssetFormDialog(p: Props) {
    const [f, setF] = useState<AssetForm>(blank());
    const salvageTouched = useRef(false);
    const set = (patch: AssetForm) => setF(prev => ({ ...prev, ...patch }));

    useEffect(() => {
        if (!p.open) return;
        salvageTouched.current = p.mode === 'edit';
        setF(p.mode === 'edit' && p.initial ? { ...p.initial } : blank());
    }, [p.open, p.mode, p.initial]);

    const cls = p.classes.find(c => c.code === f.class_code);
    const applyClass = (code: string, keepCost = true) => {
        const c = p.classes.find(x => x.code === code);
        if (!c) return;
        const cost = keepCost ? Number(f.acquisition_cost) || 0 : 0;
        set({
            class_code: c.code, category: c.name, useful_life_months: Math.round(c.useful_life_years * 12),
            salvage_value: salvageTouched.current ? f.salvage_value : Math.round(cost * c.residual_pct * 100) / 100,
            asset_account_code: c.gl_cost, accumulated_depreciation_account_code: c.gl_accum, depreciation_expense_account_code: c.gl_expense,
        });
    };
    const onClass = (code: string) => {
        if (p.mode === 'add') { salvageTouched.current = false; applyClass(code); }
        else { const c = p.classes.find(x => x.code === code); if (c) set({ class_code: c.code, category: c.name }); }
    };
    const onCost = (v: number) => {
        set(cls && !salvageTouched.current ? { acquisition_cost: v, salvage_value: Math.round(v * cls.residual_pct * 100) / 100 } : { acquisition_cost: v });
    };

    const lgas = f.location_state ? LGA_BY_STATE[f.location_state] : undefined;
    const idPreview = p.mode === 'add' && f.class_code ? nextAssetCode(p.company?.abbreviation || 'CLR', f.class_code, p.existingCodes) : '';

    const submit = () => {
        const err = (m: string) => p.onValidationError(m);
        if (!f.asset_name?.trim()) return err('Enter the asset description.');
        if (!f.class_code) return err('Choose an asset class.');
        if (!(Number(f.acquisition_cost) > 0)) return err('Cost must be greater than zero.');
        const lifeYears = cls?.useful_life_years ?? 1;
        if (lifeYears > 0 && !(Number(f.useful_life_months) > 0)) return err('Useful life must be greater than zero for this class. (Only land-type classes have no life.)');
        if (!f.asset_account_code || !f.accumulated_depreciation_account_code || !f.depreciation_expense_account_code) return err('Choose the three ledger accounts (they default from the class).');
        p.onSubmit({ ...f, ...(p.mode === 'add' ? { asset_code: idPreview, unique_identifier: idPreview } : {}) });
    };

    return (
        <Dialog open={p.open} onOpenChange={p.onOpenChange}>
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{p.mode === 'add' ? 'Add fixed asset' : 'Edit fixed asset'}</DialogTitle>
                    <DialogDescription>{p.mode === 'add' ? 'The class sets the life, residual value and ledger accounts; you can still override them.' : 'Update asset information. Posted depreciation is not re-stated automatically.'}</DialogDescription>
                </DialogHeader>
                <div className="grid gap-5 py-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1"><Label>Description *</Label><Input placeholder="e.g. 1000 KVA transformer" value={f.asset_name || ''} onChange={e => set({ asset_name: e.target.value })} /></div>
                        <div className="space-y-1"><Label>Asset class *</Label>
                            <Select value={f.class_code || ''} onValueChange={onClass}><SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                                <SelectContent>{p.classes.map(c => <SelectItem key={c.code} value={c.code}>{c.code} - {c.name}</SelectItem>)}</SelectContent></Select></div>
                    </div>
                    {p.mode === 'add' && idPreview && (
                        <Alert className="bg-blue-50 border-blue-200"><Hash className="h-4 w-4 text-blue-600" /><AlertDescription className="text-blue-800"><strong>Asset ID:</strong> <span className="font-mono">{idPreview}</span> <span className="text-xs">(company-class-sequence; confirmed by the server on save)</span></AlertDescription></Alert>
                    )}
                    {p.mode === 'edit' && cls && <div><Button variant="outline" size="sm" onClick={() => { salvageTouched.current = false; applyClass(cls.code); }}>Reset life, residual and accounts to the class defaults</Button></div>}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                        <div className="space-y-1"><Label>Quantity</Label><Input type="number" min={1} value={f.quantity ?? 1} onChange={e => set({ quantity: num(e.target.value) })} /></div>
                        <div className="space-y-1"><Label>Condition</Label>
                            <Select value={f.condition || 'Good'} onValueChange={(v: any) => set({ condition: v })}><SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent><SelectItem value="Good">Good</SelectItem><SelectItem value="Fair">Fair</SelectItem><SelectItem value="Poor">Poor</SelectItem></SelectContent></Select></div>
                        <div className="space-y-1"><Label>Serial / chassis no.</Label><Input value={f.serial_number || ''} onChange={e => set({ serial_number: e.target.value })} /></div>
                        <div className="space-y-1"><Label>Supplier</Label><Input value={f.supplier || ''} onChange={e => set({ supplier: e.target.value })} /></div>
                    </div>

                    <div className="border-t pt-4 space-y-3">
                        <h3 className="font-semibold flex items-center gap-2"><MapPin className="h-4 w-4" />Location & custody</h3>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                            <div className="space-y-1"><Label>Site / section</Label><Input placeholder="e.g. Treatment Plant" value={f.location_section || ''} onChange={e => set({ location_section: e.target.value })} /></div>
                            <div className="space-y-1"><Label>State</Label>
                                <Select value={f.location_state || ''} onValueChange={v => set({ location_state: v, location_lga: '' })}><SelectTrigger><SelectValue placeholder="Optional" /></SelectTrigger>
                                    <SelectContent>{NIGERIAN_STATES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
                            <div className="space-y-1"><Label>LGA</Label>
                                {lgas ? (
                                    <Select value={f.location_lga || ''} onValueChange={v => set({ location_lga: v })}><SelectTrigger><SelectValue placeholder="Select LGA" /></SelectTrigger>
                                        <SelectContent>{lgas.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent></Select>
                                ) : <Input placeholder={f.location_state ? 'Type LGA' : 'Optional'} disabled={!f.location_state} value={f.location_lga || ''} onChange={e => set({ location_lga: e.target.value })} />}</div>
                            <div className="space-y-1"><Label>Ward</Label><Input value={f.location_ward || ''} onChange={e => set({ location_ward: e.target.value })} /></div>
                            <div className="space-y-1"><Label>Department</Label>
                                <Select value={f.department_id || ''} onValueChange={v => set({ department_id: v })}><SelectTrigger><SelectValue placeholder="Optional" /></SelectTrigger>
                                    <SelectContent>{p.departments.map(d => <SelectItem key={d.id} value={d.id}>{d.dept_name}</SelectItem>)}</SelectContent></Select></div>
                            <div className="space-y-1"><Label>Custodian</Label><Input value={f.custodian || ''} onChange={e => set({ custodian: e.target.value })} /></div>
                        </div>
                    </div>

                    <div className="border-t pt-4 space-y-3">
                        <h3 className="font-semibold">Cost & depreciation</h3>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                            <div className="space-y-1"><Label>Acquisition date</Label><Input type="date" value={f.acquisition_date || ''} onChange={e => set({ acquisition_date: e.target.value })} /></div>
                            <div className="space-y-1"><Label>Depreciation start *</Label><Input type="date" value={f.commencement_date || ''} onChange={e => set({ commencement_date: e.target.value })} /></div>
                            <div className="space-y-1"><Label>Cost / deemed cost (₦) *</Label><Input type="number" value={f.acquisition_cost ?? 0} onChange={e => onCost(num(e.target.value))} /></div>
                            <div className="space-y-1"><Label>Historical cost (₦)</Label><Input type="number" placeholder="From invoice" value={f.historical_cost ?? ''} onChange={e => set({ historical_cost: e.target.value === '' ? undefined : num(e.target.value) })} /></div>
                            <div className="space-y-1"><Label>Residual value (₦)</Label><Input type="number" value={f.salvage_value ?? 0} onChange={e => { salvageTouched.current = true; set({ salvage_value: num(e.target.value) }); }} /></div>
                            <div className="space-y-1"><Label>Useful life (months)</Label><Input type="number" value={f.useful_life_months ?? 0} onChange={e => set({ useful_life_months: Math.round(num(e.target.value)) })} />
                                {cls?.useful_life_years === 0 && <p className="text-xs text-muted-foreground">Not depreciated (land).</p>}</div>
                            <div className="space-y-1 sm:col-span-2"><Label>Method</Label>
                                <Select value={f.depreciation_method || 'straight_line'} onValueChange={(v: any) => set({ depreciation_method: v })}><SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent><SelectItem value="straight_line">Straight line (day-count)</SelectItem><SelectItem value="reducing_balance">Reducing balance</SelectItem><SelectItem value="units_of_production">Units of production</SelectItem></SelectContent></Select></div>
                            {f.depreciation_method === 'reducing_balance' && <div className="space-y-1"><Label>Rate (%)</Label><Input type="number" value={f.reducing_balance_rate ?? 200} onChange={e => set({ reducing_balance_rate: num(e.target.value) })} /></div>}
                            {f.depreciation_method === 'units_of_production' && <div className="space-y-1"><Label>Total units capacity</Label><Input type="number" value={f.total_units_capacity ?? 0} onChange={e => set({ total_units_capacity: num(e.target.value) })} /></div>}
                        </div>
                    </div>

                    <details className="border-t pt-4">
                        <summary className="cursor-pointer font-semibold">Valuation details (optional)</summary>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-3">
                            <div className="space-y-1"><Label>Replacement cost (₦)</Label><Input type="number" value={f.gross_replacement_cost ?? ''} onChange={e => set({ gross_replacement_cost: e.target.value === '' ? undefined : num(e.target.value) })} /></div>
                            <div className="space-y-1"><Label>Valuer's allowance (%)</Label><Input type="number" value={f.valuer_depreciation_pct !== undefined ? +(f.valuer_depreciation_pct * 100).toFixed(2) : ''} onChange={e => set({ valuer_depreciation_pct: e.target.value === '' ? undefined : num(e.target.value) / 100 })} /></div>
                            <div className="space-y-1"><Label>Market value (₦)</Label><Input type="number" value={f.market_value ?? ''} onChange={e => set({ market_value: e.target.value === '' ? undefined : num(e.target.value) })} /></div>
                            <div className="space-y-1"><Label>Forced sale value (₦)</Label><Input type="number" value={f.forced_sale_value ?? ''} onChange={e => set({ forced_sale_value: e.target.value === '' ? undefined : num(e.target.value) })} /></div>
                            <div className="space-y-1"><Label>Qualifying use for tax (%)</Label><Input type="number" value={f.qualifying_use_pct !== undefined ? +(f.qualifying_use_pct * 100).toFixed(2) : 100} onChange={e => set({ qualifying_use_pct: num(e.target.value) / 100 })} /></div>
                        </div>
                    </details>

                    <div className="border-t pt-4 space-y-3">
                        <h3 className="font-semibold">Ledger accounts</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <AccountSelect label="Cost" value={f.asset_account_code} onChange={v => set({ asset_account_code: v })} accounts={p.assetAccounts} />
                            <AccountSelect label="Accumulated depreciation" value={f.accumulated_depreciation_account_code} onChange={v => set({ accumulated_depreciation_account_code: v })} accounts={p.accumulatedAccounts} />
                            <AccountSelect label="Depreciation expense" value={f.depreciation_expense_account_code} onChange={v => set({ depreciation_expense_account_code: v })} accounts={p.expenseAccounts} />
                        </div>
                    </div>

                    <div className="space-y-1"><Label>Notes</Label><textarea className={textarea} value={f.notes || ''} onChange={e => set({ notes: e.target.value })} /></div>
                </div>
                <DialogFooter>
                    <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
                    <Button onClick={submit} disabled={p.isSubmitting}>{p.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{p.mode === 'add' ? 'Save asset' : 'Update asset'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
