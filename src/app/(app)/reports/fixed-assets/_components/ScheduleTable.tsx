'use client';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { num } from '../_lib/format';
import type { FinancialYear } from '../_lib/calc';

export interface ScheduleLine {
    key: string;
    code: string;
    name: string;
    leading?: string[];        // text cells before the year columns
    values: number[];          // one per financial year
    trailing?: number[];       // numeric cells after the year columns
}

interface Props {
    fys: FinancialYear[];
    lines: ScheduleLine[];
    leadingHeaders?: string[];
    trailingHeaders?: string[];
    totalLabel?: string;
    showTotal?: boolean;
    maxHeight?: string;
}

/** Shared grid for the annual depreciation, lapsing, tax and PPE schedules. */
export function ScheduleTable({ fys, lines, leadingHeaders = [], trailingHeaders = [], totalLabel = 'TOTAL', showTotal = true, maxHeight = 'max-h-[70vh]' }: Props) {
    const colTotals = fys.map((_, i) => lines.reduce((s, l) => s + (l.values[i] || 0), 0));
    const trailTotals = trailingHeaders.map((_, i) => lines.reduce((s, l) => s + (l.trailing?.[i] || 0), 0));
    return (
        <div className={`relative overflow-auto rounded-md border ${maxHeight}`}>
            <Table className="min-w-max text-xs">
                <TableHeader className="sticky top-0 z-20 bg-muted">
                    <TableRow>
                        <TableHead className="sticky left-0 z-30 bg-muted min-w-[110px]">ID</TableHead>
                        <TableHead className="sticky left-[110px] z-30 bg-muted min-w-[220px]">Description</TableHead>
                        {leadingHeaders.map(h => <TableHead key={h} className="whitespace-nowrap">{h}</TableHead>)}
                        {fys.map(fy => <TableHead key={fy.label} className="text-right whitespace-nowrap">{fy.label}</TableHead>)}
                        {trailingHeaders.map(h => <TableHead key={h} className="text-right whitespace-nowrap">{h}</TableHead>)}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {lines.map(l => (
                        <TableRow key={l.key}>
                            <TableCell className="sticky left-0 bg-background font-mono">{l.code}</TableCell>
                            <TableCell className="sticky left-[110px] bg-background max-w-[260px] truncate" title={l.name}>{l.name}</TableCell>
                            {leadingHeaders.map((h, i) => <TableCell key={h} className="whitespace-nowrap">{l.leading?.[i] ?? ''}</TableCell>)}
                            {l.values.map((v, i) => <TableCell key={i} className={`text-right tabular-nums ${v === 0 ? 'text-muted-foreground' : ''}`}>{num(v)}</TableCell>)}
                            {trailingHeaders.map((h, i) => <TableCell key={h} className="text-right tabular-nums">{num(l.trailing?.[i] ?? 0)}</TableCell>)}
                        </TableRow>
                    ))}
                    {lines.length === 0 && (
                        <TableRow><TableCell colSpan={2 + leadingHeaders.length + fys.length + trailingHeaders.length} className="h-24 text-center text-muted-foreground">Nothing to show yet.</TableCell></TableRow>
                    )}
                    {showTotal && lines.length > 0 && (
                        <TableRow className="sticky bottom-0 bg-muted font-bold">
                            <TableCell className="sticky left-0 bg-muted" />
                            <TableCell className="sticky left-[110px] bg-muted">{totalLabel}</TableCell>
                            {leadingHeaders.map(h => <TableCell key={h} />)}
                            {colTotals.map((v, i) => <TableCell key={i} className="text-right tabular-nums">{num(v)}</TableCell>)}
                            {trailTotals.map((v, i) => <TableCell key={i} className="text-right tabular-nums">{num(v)}</TableCell>)}
                        </TableRow>
                    )}
                </TableBody>
            </Table>
        </div>
    );
}
