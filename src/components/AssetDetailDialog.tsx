'use client';
import React from 'react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Ban, CheckCircle, Pencil, QrCode } from 'lucide-react';
import type { AssetClass, DepreciationEntry, FixedAsset } from '../_lib/types';
import type { AssetCalc } from '../_lib/useFaCalcs';
import { dateLabel, naira, pct } from '../_lib/format';
import { fromDay } from '../_lib/calc';
import { statusBadge } from './RegisterTab';

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div><p className="text-xs text-muted-foreground">{label}</p><div className="text-sm break-words">{children || '-'}</div></div>
);
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div className="space-y-2"><h4 className="text-sm font-semibold border-b pb-1">{title}</h4><div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{children}</div></div>
);
const methodLabel = (m: string) => (m === 'straight_line' ? 'Straight line' : m === 'reducing_balance' ? 'Reducing balance' : 'Units of production');

interface Props {
    asset: FixedAsset | null; calc?: AssetCalc; classes: AssetClass[]; entries: DepreciationEntry[];
    open: boolean; onOpenChange: (o: boolean) => void;
    onEdit: (a: FixedAsset) => void; onQr: (a: FixedAsset) => void; onVerify: (a: FixedAsset) => void; onDispose: (a: FixedAsset) => void;
}

export function AssetDetailDialog({ asset: a, calc, classes, entries, open, onOpenChange, onEdit, onQr, onVerify, onDispose }: Props) {
    const cls = classes.find(c => c.code === a?.class_code);
    const mine = a ? entries.filter(e => e.asset_id === a.id) : [];
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader><DialogTitle>{a?.asset_name}</DialogTitle><DialogDescription><span className="font-mono">{a?.asset_code}</span>{cls ? ` · ${cls.name}` : ''}</DialogDescription></DialogHeader>
                {a && (
                    <div className="space-y-5">
                        <div className="flex flex-wrap gap-2 items-center">
                            {statusBadge(a, !!calc?.disposed)}
                            {a.verified ? <Badge className="bg-green-600">Verified {a.verified_date ? dateLabel(a.verified_date) : ''}</Badge> : <Badge variant="outline">Not verified</Badge>}
                            {a.data_quality_flag && a.data_quality_flag !== 'OK' && <Badge variant="outline" className="text-amber-700 border-amber-400">{a.data_quality_flag}</Badge>}
                        </div>
                        <Section title="Identification">
                            <Field label="Specification / make & model">{a.specification}</Field>
                            <Field label="Serial / chassis no.">{a.serial_number}</Field>
                            <Field label="Supplier">{a.supplier}</Field>
                            <Field label="Location / section">{a.location_section}</Field>
                            <Field label="State / LGA / ward">{[a.location_state, a.location_lga, a.location_ward].filter(Boolean).join(', ')}</Field>
                            <Field label="Department / custodian">{a.custodian || a.department_name}</Field>
                            <Field label="Condition">{a.condition}</Field>
                            <Field label="Quantity">{a.quantity}</Field>
                            <Field label="Valuation ref / report S/N">{[a.valuation_ref, a.report_sn].filter(Boolean).join(' · ')}</Field>
                        </Section>
                        <Section title="Valuation">
                            <Field label="Replacement cost">{a.gross_replacement_cost ? naira(a.gross_replacement_cost) : ''}</Field>
                            <Field label="Valuer's allowance">{a.valuer_depreciation_pct !== undefined ? pct(a.valuer_depreciation_pct, 0) : ''}</Field>
                            <Field label="Market value">{a.market_value ? naira(a.market_value) : ''}</Field>
                            <Field label="Forced sale value">{a.forced_sale_value ? naira(a.forced_sale_value) : ''}</Field>
                            <Field label="Historical cost">{a.historical_cost ? naira(a.historical_cost) : ''}</Field>
                            <Field label="Acquisition date">{dateLabel(a.acquisition_date)}</Field>
                        </Section>
                        <Section title="Depreciation">
                            <Field label="Deemed cost / carrying amount"><strong>{naira(a.acquisition_cost)}</strong></Field>
                            <Field label="Residual value">{naira(a.salvage_value)}</Field>
                            <Field label="Useful life">{a.useful_life_months ? `${a.useful_life_months / 12} yrs (${a.useful_life_months} months)` : 'Not depreciated'}</Field>
                            <Field label="Method">{methodLabel(a.depreciation_method)}</Field>
                            <Field label="Start date">{calc?.p.start != null ? dateLabel(fromDay(calc.p.start)) : dateLabel(a.commencement_date)}</Field>
                            <Field label="End of life">{calc?.p.endOfLife != null ? dateLabel(fromDay(calc.p.endOfLife)) : '-'}</Field>
                            <Field label="Annual charge">{calc ? naira(calc.annual) : ''}</Field>
                            <Field label="Scheduled accum. depn / NBV">{calc ? `${naira(calc.accum)} / ${naira(calc.nbv)}` : ''}</Field>
                            <Field label="Posted accum. depn / NBV"><span className="text-red-600">{naira(a.accumulated_depreciation)}</span> / <span className="text-green-700 font-semibold">{naira(a.current_book_value)}</span></Field>
                        </Section>
                        {(a.disposal_date || a.status === 'disposed') && (
                            <Section title="Disposal"><Field label="Date">{dateLabel(a.disposal_date)}</Field><Field label="Proceeds">{a.disposal_proceeds != null ? naira(a.disposal_proceeds) : ''}</Field></Section>
                        )}
                        <Section title="Accounts">
                            <Field label="Cost">{a.asset_account_code || cls?.gl_cost}</Field>
                            <Field label="Accumulated depreciation">{a.accumulated_depreciation_account_code || cls?.gl_accum}</Field>
                            <Field label="Depreciation expense">{a.depreciation_expense_account_code || cls?.gl_expense}</Field>
                        </Section>
                        {(a.notes || a.remarks) && <Section title="Notes"><div className="col-span-full text-sm">{a.notes || a.remarks}</div></Section>}
                        {mine.length > 0 && (
                            <div className="space-y-2"><h4 className="text-sm font-semibold border-b pb-1">Posted depreciation</h4>
                                <Table className="text-sm"><TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Period</TableHead><TableHead className="text-right">Charge</TableHead><TableHead className="text-right">Book value after</TableHead></TableRow></TableHeader>
                                    <TableBody>{mine.slice(0, 12).map(e => <TableRow key={e.id}><TableCell>{dateLabel(e.period_date)}</TableCell><TableCell className="capitalize">{e.period_type}</TableCell><TableCell className="text-right tabular-nums">{naira(e.depreciation_amount)}</TableCell><TableCell className="text-right tabular-nums">{naira(e.book_value_after)}</TableCell></TableRow>)}</TableBody></Table></div>
                        )}
                    </div>
                )}
                <DialogFooter className="gap-2 sm:gap-0">
                    {a && <>
                        <Button variant="outline" onClick={() => onVerify(a)}><CheckCircle className="mr-2 h-4 w-4" />{a.verified ? 'Mark not verified' : 'Mark verified'}</Button>
                        <Button variant="outline" onClick={() => onQr(a)}><QrCode className="mr-2 h-4 w-4" />QR</Button>
                        <Button variant="outline" onClick={() => onEdit(a)}><Pencil className="mr-2 h-4 w-4" />Edit</Button>
                        <Button variant="outline" disabled={a.status === 'disposed' || !!a.disposal_date} onClick={() => onDispose(a)}><Ban className="mr-2 h-4 w-4" />Dispose</Button>
                    </>}
                    <DialogClose asChild><Button>Close</Button></DialogClose>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
