'use client';

// Fixed Assets & Depreciation
// ClearBook is the engine (posting, per-company data, QR, verification). The Excel Fixed Asset Register is the
// data source for valuation / cost data and the model for the Summary, Register, Lapsing, PPE and Tax views.
//
// Layout of this module:
//   page.tsx                    state, API calls, layout (this file)
//   _lib/                       types, calc (pure, tested against the workbook), xlsx import/diff/export, api helpers
//   _components/                one file per tab / dialog

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { AlertTriangle, Calculator, Loader2, PlusCircle, Upload } from 'lucide-react';

import type {
    AssetClass, CertificateTotals, ChartAccount, Company, Department, DepreciationEntry, FaSettings,
    FixedAsset, ImportLogEntry, ReviewNote,
} from './_lib/types';
import { DEFAULT_CLASSES, DEFAULT_SETTINGS } from './_lib/defaults';
import { API_BASE, getJson, postJson } from './_lib/api';
import { useFaCalcs } from './_lib/useFaCalcs';
import { EXPORT_HEADERS, exportRegisterXlsx } from './_lib/xlsx-io';
import { naira, toCsv } from './_lib/format';

import { SummaryTab } from './_components/SummaryTab';
import { RegisterTab } from './_components/RegisterTab';
import { DepreciationTab } from './_components/DepreciationTab';
import { PpeTab } from './_components/PpeTab';
import { TaxTab } from './_components/TaxTab';
import { ReviewTab } from './_components/ReviewTab';
import { ImportDialog, type ApplyImportArgs } from './_components/ImportDialog';
import { AssetFormDialog, type AssetForm } from './_components/AssetFormDialog';
import { AssetDetailDialog } from './_components/AssetDetailDialog';
import { QrDialog } from './_components/QrDialog';
import { DisposeDialog } from './_components/DisposeDialog';
import { RunDepreciationDialog, type RunParams } from './_components/RunDepreciationDialog';

// ---- per-company extras the API may not store yet (class table, dates, certificate, review notes) ----
interface Extras { classes?: AssetClass[]; settings?: Partial<FaSettings>; certificate?: CertificateTotals; reviewNotes?: ReviewNote[]; }
const extrasKey = (companyId?: string) => `fa-extras:${companyId ?? 'x'}`;
const readExtras = (companyId?: string): Extras => {
    try { return JSON.parse(localStorage.getItem(extrasKey(companyId)) || '{}'); } catch { return {}; }
};
const writeExtras = (companyId: string | undefined, e: Extras) => {
    try { localStorage.setItem(extrasKey(companyId), JSON.stringify(e)); } catch { /* private mode / quota - fine, state still holds it */ }
};

const FixedAssetsPage = () => {
    const { user } = useAuth();
    const { toast } = useToast();
    const companyId = user?.company_id;

    // ---------------- data ----------------
    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [assets, setAssets] = useState<FixedAsset[]>([]);
    const [entries, setEntries] = useState<DepreciationEntry[]>([]);
    const [departments, setDepartments] = useState<Department[]>([]);
    const [company, setCompany] = useState<Company | null>(null);
    const [classes, setClasses] = useState<AssetClass[]>(DEFAULT_CLASSES);
    const [settings, setSettings] = useState<FaSettings>(DEFAULT_SETTINGS);
    const [certificate, setCertificate] = useState<CertificateTotals>({});
    const [reviewNotes, setReviewNotes] = useState<ReviewNote[]>([]);
    const [importLog, setImportLog] = useState<ImportLogEntry[]>([]);
    const [assetAccounts, setAssetAccounts] = useState<ChartAccount[]>([]);
    const [accumulatedAccounts, setAccumulatedAccounts] = useState<ChartAccount[]>([]);
    const [expenseAccounts, setExpenseAccounts] = useState<ChartAccount[]>([]);

    // ---------------- dialogs ----------------
    const [formOpen, setFormOpen] = useState(false);
    const [formMode, setFormMode] = useState<'add' | 'edit'>('add');
    const [formAsset, setFormAsset] = useState<FixedAsset | null>(null);
    const [detailId, setDetailId] = useState<string | null>(null);
    const [qrAsset, setQrAsset] = useState<FixedAsset | null>(null);
    const [disposeAsset, setDisposeAsset] = useState<FixedAsset | null>(null);
    const [deleteAsset, setDeleteAsset] = useState<FixedAsset | null>(null);
    const [importOpen, setImportOpen] = useState(false);
    const [runOpen, setRunOpen] = useState(false);

    const calcs = useFaCalcs(assets, classes, settings);
    const detailAsset = useMemo(() => assets.find(a => a.id === detailId) ?? null, [assets, detailId]);
    const fail = (title: string, e: any) => toast({ title, description: e?.message || 'Something went wrong.', variant: 'destructive' });

    // ---------------- loading ----------------
    const applyExtras = useCallback((e: Extras) => {
        if (e.classes?.length) setClasses(e.classes);
        if (e.settings) setSettings(prev => ({ ...prev, ...e.settings }));
        if (e.certificate) setCertificate(e.certificate);
        if (e.reviewNotes) setReviewNotes(e.reviewNotes);
    }, []);

    const fetchData = useCallback(async () => {
        if (!companyId) return;
        setIsLoading(true);
        try {
            const data = await getJson('get-fixed-assets.php', { company_id: companyId });
            if (data.success) {
                setAssets(data.assets || []);
                setEntries(data.depreciation_entries || []);
                // Prefer what the server returns; fall back to what this browser remembers from the last import.
                const local = readExtras(companyId);
                applyExtras({
                    classes: data.classes?.length ? data.classes : local.classes,
                    settings: data.settings ?? local.settings,
                    certificate: data.certificate ?? local.certificate,
                    reviewNotes: data.review_notes ?? local.reviewNotes,
                });
                if (data.import_history) setImportLog(data.import_history);
            }
        } catch (e: any) { fail('Error loading data', e); } finally { setIsLoading(false); }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [companyId, applyExtras]);

    useEffect(() => {
        if (!companyId) return;
        fetchData();
        getJson('get-departments.php', { company_id: companyId }).then(d => d.success && setDepartments(d.data || [])).catch(() => {});
        getJson('get-company.php', { company_id: companyId }).then(d => d.success && setCompany(d.data)).catch(() => {});
        getJson('get-asset-accounts.php', { company_id: companyId }).then(d => {
            if (!d.success) return;
            setAssetAccounts(d.asset_accounts || []); setAccumulatedAccounts(d.accumulated_depreciation_accounts || []); setExpenseAccounts(d.depreciation_expense_accounts || []);
        }).catch(() => {});
    }, [companyId, fetchData]);

    const patchSettings = (patch: Partial<FaSettings>) => {
        setSettings(prev => {
            const next = { ...prev, ...patch };
            writeExtras(companyId, { ...readExtras(companyId), settings: next });
            return next;
        });
    };

    // ---------------- asset actions ----------------
    const base = () => ({ company_id: companyId, user_id: user?.id });

    const openAdd = () => { setFormMode('add'); setFormAsset(null); setFormOpen(true); };
    const openEdit = (a: FixedAsset) => { setDetailId(null); setFormMode('edit'); setFormAsset(a); setFormOpen(true); };

    const saveForm = async (form: AssetForm) => {
        setIsSubmitting(true);
        try {
            if (formMode === 'add') {
                const r = await postJson('create-fixed-asset.php', { ...base(), ...form });
                toast({ title: 'Asset created', description: `${form.asset_name} - ${r.asset_code || form.asset_code}` });
            } else {
                await postJson('update-fixed-asset.php', { ...base(), asset_id: formAsset?.id, ...form });
                toast({ title: 'Asset updated' });
            }
            setFormOpen(false);
            fetchData();
        } catch (e: any) { fail(formMode === 'add' ? 'Creation failed' : 'Update failed', e); } finally { setIsSubmitting(false); }
    };

    const toggleActive = async (a: FixedAsset) => {
        setIsSubmitting(true);
        try {
            await postJson('toggle-asset-active.php', { ...base(), asset_id: a.id, is_active: !a.is_active });
            toast({ title: a.is_active ? 'Asset deactivated' : 'Asset activated', description: a.asset_name });
            fetchData();
        } catch (e: any) { fail('Action failed', e); } finally { setIsSubmitting(false); }
    };

    const verify = async (a: FixedAsset) => {
        setIsSubmitting(true);
        try {
            const verified = !a.verified;
            await postJson('verify-fixed-asset.php', { ...base(), asset_id: a.id, verified, verified_date: verified ? new Date().toISOString().slice(0, 10) : null });
            toast({ title: verified ? 'Marked as physically verified' : 'Verification cleared', description: a.asset_name });
            fetchData();
        } catch (e: any) { fail('Could not update verification', e); } finally { setIsSubmitting(false); }
    };

    const dispose = async (date: string, proceeds: number) => {
        if (!disposeAsset) return;
        setIsSubmitting(true);
        try {
            await postJson('dispose-fixed-asset.php', { ...base(), asset_id: disposeAsset.id, disposal_date: date, disposal_proceeds: proceeds });
            toast({ title: 'Disposal recorded', description: disposeAsset.asset_name });
            setDisposeAsset(null); setDetailId(null);
            fetchData();
        } catch (e: any) { fail('Disposal failed', e); } finally { setIsSubmitting(false); }
    };

    const confirmDelete = async () => {
        if (!deleteAsset) return;
        setIsSubmitting(true);
        try {
            await postJson('delete-fixed-asset.php', { ...base(), asset_id: deleteAsset.id });
            toast({ title: 'Asset deleted' });
            setDeleteAsset(null);
            fetchData();
        } catch (e: any) { fail('Delete failed', e); } finally { setIsSubmitting(false); }
    };

    const runDepreciation = async (p: RunParams) => {
        setIsSubmitting(true);
        try {
            // `day_count: true` asks the server to prorate straight-line charges by days, matching the schedules and the preview.
            const r = await postJson('run-depreciation.php', { ...base(), ...p, day_count: true });
            toast({ title: 'Depreciation complete', description: r.message });
            setRunOpen(false);
            fetchData();
        } catch (e: any) { fail('Depreciation failed', e); } finally { setIsSubmitting(false); }
    };

    // ---------------- import / export ----------------
    const applyImport = async (a: ApplyImportArgs): Promise<boolean> => {
        setIsSubmitting(true);
        try {
            const r = await postJson('import-assets-xlsx.php', {
                ...base(), file_name: a.fileName, assets: a.rows,
                missing_action: a.missingAction, missing_codes: a.plan.missing.map(m => m.asset_code),
                apply_financial_to_posted: a.applyFinancialToPosted,
                ...(a.syncSettings ? { classes: a.parsed.classes, settings: a.parsed.settings, certificate: a.parsed.certificate, review_notes: a.parsed.reviewNotes } : {}),
            });
            if (a.syncSettings) {
                const extras: Extras = {
                    classes: a.parsed.classes ?? undefined, settings: { ...readExtras(companyId).settings, ...a.parsed.settings },
                    certificate: a.parsed.certificate, reviewNotes: a.parsed.reviewNotes,
                };
                writeExtras(companyId, { ...readExtras(companyId), ...extras });
                applyExtras(extras);
            }
            toast({ title: 'Import complete', description: r.message || `${r.added ?? a.plan.added.length} added, ${r.updated ?? a.plan.changed.length} updated.` });
            fetchData();
            return true;
        } catch (e: any) { fail('Import failed', e); return false; } finally { setIsSubmitting(false); }
    };

    const legacyCsv = async (file: File) => {
        const fd = new FormData(); fd.append('file', file); fd.append('company_id', companyId || '');
        try {
            const res = await fetch(`${API_BASE}/import-assets.php`, { method: 'POST', body: fd });
            const r = await res.json();
            if (!r.success) throw new Error(r.message);
            toast({ title: 'Import successful', description: `${r.imported_count} imported, ${r.skipped_count || 0} skipped.` });
            setImportOpen(false); fetchData();
        } catch (e: any) { fail('Import failed', e); }
    };

    const stamp = () => new Date().toISOString().slice(0, 10);
    const exportXlsx = async () => {
        try { await exportRegisterXlsx(assets, `fixed_asset_register_${stamp()}.xlsx`); toast({ title: 'Register exported', description: `${assets.length} assets. Edit it and re-upload with Import.` }); }
        catch (e: any) { fail('Export failed', e); }
    };
    const exportCsv = () => {
        const csv = toCsv([EXPORT_HEADERS.map(h => h[0]), ...assets.map(a => EXPORT_HEADERS.map(h => h[1](a)))]);
        const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }));
        const l = document.createElement('a'); l.href = url; l.download = `fixed_asset_register_${stamp()}.csv`; l.click(); URL.revokeObjectURL(url);
    };

    // ---------------- render ----------------
    if (isLoading) return <div className="flex justify-center items-center h-96"><Loader2 className="h-12 w-12 animate-spin text-primary" /></div>;

    const activeAssets = assets.filter(a => a.status === 'active' && a.is_active && !calcs.byId[a.id]?.disposed);
    const verifiedCount = assets.filter(a => a.verified).length;
    const kpi = (label: string, value: string, sub?: string, tone = '') => (
        <Card><CardHeader className="pb-1 pt-3"><CardTitle className="text-xs font-medium text-muted-foreground">{label}</CardTitle></CardHeader>
            <CardContent className="pb-3"><div className={`text-lg font-bold leading-snug break-all ${tone}`}>{value}</div>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}</CardContent></Card>
    );

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Fixed Assets & Depreciation</h1>
                    <p className="text-muted-foreground">Asset register, depreciation, lapsing, PPE movement and capital allowances.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => setImportOpen(true)}><Upload className="mr-2 h-4 w-4" />Import Excel register</Button>
                    <Button variant="outline" onClick={() => setRunOpen(true)}><Calculator className="mr-2 h-4 w-4" />Run depreciation</Button>
                    <Button onClick={openAdd}><PlusCircle className="mr-2 h-4 w-4" />Add asset</Button>
                </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {kpi('Register lines', String(assets.length), `${activeAssets.length} active`)}
                {kpi('Deemed cost', naira(calcs.totals.cost), 'excl. disposed')}
                {kpi('Accumulated depreciation', naira(calcs.totals.accum), `to ${settings.reporting_date}`, 'text-red-600')}
                {kpi('Net book value', naira(calcs.totals.nbv), `at ${settings.reporting_date}`, 'text-green-600')}
                {kpi('Physically verified', assets.length ? `${Math.round((verifiedCount / assets.length) * 100)}%` : '-', `${verifiedCount} of ${assets.length}`)}
            </div>

            <Tabs defaultValue="register" className="space-y-4">
                <TabsList className="w-full justify-start overflow-x-auto">
                    <TabsTrigger value="summary">Summary</TabsTrigger>
                    <TabsTrigger value="register">Asset register</TabsTrigger>
                    <TabsTrigger value="depreciation">Depreciation</TabsTrigger>
                    <TabsTrigger value="ppe">PPE movement</TabsTrigger>
                    <TabsTrigger value="tax">Tax schedule</TabsTrigger>
                    <TabsTrigger value="review">Review</TabsTrigger>
                </TabsList>

                <TabsContent value="summary">
                    <SummaryTab assets={assets} classes={classes} settings={settings} certificate={certificate} calcs={calcs} onSettingsChange={patchSettings} />
                </TabsContent>
                <TabsContent value="register">
                    <RegisterTab assets={assets} classes={classes} calcs={calcs} busy={isSubmitting}
                        onView={a => setDetailId(a.id)} onEdit={openEdit} onQr={setQrAsset} onToggleActive={toggleActive} onVerify={verify}
                        onDispose={setDisposeAsset} onDelete={setDeleteAsset} onExportXlsx={exportXlsx} onExportCsv={exportCsv} />
                </TabsContent>
                <TabsContent value="depreciation">
                    <DepreciationTab assets={assets} entries={entries} calcs={calcs} onRun={() => setRunOpen(true)} />
                </TabsContent>
                <TabsContent value="ppe"><PpeTab assets={assets} classes={classes} calcs={calcs} /></TabsContent>
                <TabsContent value="tax"><TaxTab assets={assets} classes={classes} settings={settings} calcs={calcs} onSettingsChange={patchSettings} /></TabsContent>
                <TabsContent value="review"><ReviewTab assets={assets} notes={reviewNotes} log={importLog} /></TabsContent>
            </Tabs>

            <AssetFormDialog open={formOpen} onOpenChange={setFormOpen} mode={formMode} initial={formAsset}
                classes={classes} departments={departments} company={company}
                assetAccounts={assetAccounts} accumulatedAccounts={accumulatedAccounts} expenseAccounts={expenseAccounts}
                existingCodes={assets.map(a => a.asset_code)} isSubmitting={isSubmitting}
                onSubmit={saveForm} onValidationError={m => toast({ title: 'Validation error', description: m, variant: 'destructive' })} />

            <AssetDetailDialog asset={detailAsset} calc={detailAsset ? calcs.byId[detailAsset.id] : undefined} classes={classes} entries={entries}
                open={!!detailAsset} onOpenChange={o => !o && setDetailId(null)}
                onEdit={openEdit} onQr={a => { setDetailId(null); setQrAsset(a); }} onVerify={verify} onDispose={a => { setDetailId(null); setDisposeAsset(a); }} />

            <QrDialog asset={qrAsset} open={!!qrAsset} onOpenChange={o => !o && setQrAsset(null)} />
            <DisposeDialog asset={disposeAsset} open={!!disposeAsset} onOpenChange={o => !o && setDisposeAsset(null)} isSubmitting={isSubmitting} onConfirm={dispose} />

            <ImportDialog open={importOpen} onOpenChange={setImportOpen} existing={assets} isApplying={isSubmitting}
                onApply={applyImport} onExportXlsx={exportXlsx} onLegacyCsv={legacyCsv} />

            <RunDepreciationDialog open={runOpen} onOpenChange={setRunOpen} activeAssets={activeAssets} entries={entries}
                isSubmitting={isSubmitting} reportingDate={settings.reporting_date} onRefresh={fetchData} onRun={runDepreciation} />

            <Dialog open={!!deleteAsset} onOpenChange={o => !o && setDeleteAsset(null)}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Delete fixed asset</DialogTitle>
                        <DialogDescription>Delete "{deleteAsset?.asset_name}" ({deleteAsset?.asset_code})? Only assets with no posted depreciation can be deleted. For anything else, record a disposal.</DialogDescription></DialogHeader>
                    <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertDescription>This cannot be undone.</AlertDescription></Alert>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleteAsset(null)}>Cancel</Button>
                        <Button variant="destructive" onClick={confirmDelete} disabled={isSubmitting}>{isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Delete asset</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default FixedAssetsPage;
