import { useMemo } from 'react';
import type { AssetClass, FaSettings, FixedAsset } from './types';
import {
    accumulatedAt, buildFinancialYears, chargeBetween, classSummary, lapsingSchedule, nbvAt, ppeMovement, profile, sum, toDay,
    type ClassSummary, type DepProfile, type FinancialYear,
} from './calc';

export interface AssetCalc { p: DepProfile; annual: number; accum: number; nbv: number; fy1: number; disposed: boolean; future: boolean; }

export interface FaCalcs {
    fys: FinancialYear[];
    byId: Record<string, AssetCalc>;
    summary: ClassSummary[];
    totals: { cost: number; accum: number; nbv: number; marketValue: number; fsv: number; annual: number; fy1: number };
    ppeVsLapsing: number;        // largest absolute difference across all years (should be ~0)
}

export function useFaCalcs(assets: FixedAsset[], classes: AssetClass[], s: FaSettings): FaCalcs {
    return useMemo(() => {
        const fys = buildFinancialYears(s.first_fy_end, 10);
        const reporting = toDay(s.reporting_date);
        const byId: Record<string, AssetCalc> = {};
        for (const a of assets) {
            const p = profile(a);
            const fy1 = fys[0];
            byId[a.id] = {
                p,
                annual: p.annual,
                accum: reporting === null ? 0 : accumulatedAt(p, reporting),
                nbv: reporting === null ? p.cost : nbvAt(p, reporting),
                fy1: fy1 ? chargeBetween(p, fy1.start, fy1.end) : 0,
                disposed: p.disposal !== null && reporting !== null && p.disposal <= reporting,
                future: p.start !== null && reporting !== null && p.start > reporting,
            };
        }
        const summary = classSummary(assets, classes, s, fys);
        const live = assets.filter(a => !byId[a.id]?.disposed);
        const totals = {
            cost: sum(live.map(a => byId[a.id].p.cost)),
            accum: sum(live.map(a => byId[a.id].accum)),
            nbv: sum(live.map(a => byId[a.id].nbv)),
            marketValue: sum(assets.map(a => Number(a.market_value) || 0)),
            fsv: sum(assets.map(a => Number(a.forced_sale_value) || 0)),
            annual: sum(live.map(a => byId[a.id].annual)),
            fy1: sum(live.map(a => byId[a.id].fy1)),
        };
        const lap = lapsingSchedule(assets, fys);
        const ppe = ppeMovement(assets, fys, classes);
        let worst = 0;
        fys.forEach((_, i) => { worst = Math.max(worst, Math.abs(sum(lap.map(r => r.values[i])) - sum(ppe.map(r => r.block.nbv[i])))); });
        return { fys, byId, summary, totals, ppeVsLapsing: worst };
    }, [assets, classes, s]);
}
