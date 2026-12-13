// Shared types for the Fixed Assets module.
// Every field added for the Excel register is OPTIONAL so the page keeps working
// against the current backend until the new columns exist.

export type DepreciationMethod = 'straight_line' | 'reducing_balance' | 'units_of_production';
export type AssetStatus = 'active' | 'fully_depreciated' | 'disposed' | 'inactive';
export type Condition = 'Good' | 'Fair' | 'Poor' | '';

export interface FixedAsset {
    id: string;
    asset_code: string;            // stable key. From the Excel register this is "Asset ID / Tag" (e.g. HIL-UTL-0004)
    unique_identifier: string;
    asset_name: string;
    category: string;              // class name (kept for backward compatibility)
    acquisition_date: string;
    commencement_date: string;     // depreciation start date
    acquisition_cost: number;      // carrying amount used for depreciation (deemed cost when valuation-based)
    salvage_value: number;
    useful_life_months: number;    // 0 = not depreciated (land)
    depreciation_method: DepreciationMethod;
    reducing_balance_rate?: number;
    total_units_capacity?: number;
    units_produced_to_date?: number;
    current_book_value: number;    // posted by ClearBook (backend-owned)
    accumulated_depreciation: number; // posted by ClearBook (backend-owned)
    status: AssetStatus;
    location_state?: string;
    location_lga?: string;
    location_ward?: string;
    department_id?: string;
    department_name?: string;
    supplier?: string;
    serial_number?: string;
    notes?: string;
    qr_code_url?: string;
    asset_account_code?: string;
    accumulated_depreciation_account_code?: string;
    depreciation_expense_account_code?: string;
    is_active: boolean;
    created_at?: string;
    updated_at?: string;

    // ---- Excel register fields (all optional) ----
    class_code?: string;
    quantity?: number;
    condition?: Condition;
    valuation_ref?: string;               // "Asset 1" (land & building) / "Asset 2" (equipment) in the valuation report
    report_sn?: string;
    specification?: string;
    location_section?: string;            // e.g. "Treatment Plant", "Block A"
    gross_replacement_cost?: number;
    valuer_depreciation_pct?: number;     // 0.05 = 5 %
    market_value?: number;
    forced_sale_value?: number;
    historical_cost?: number;
    book_nbv_before?: number;
    custodian?: string;
    verified?: boolean;
    verified_date?: string | null;
    disposal_date?: string | null;
    disposal_proceeds?: number | null;
    qualifying_use_pct?: number;          // 1 = 100 %
    post_valuation_addition?: boolean;
    data_quality_flag?: string;
    remarks?: string;
}

export interface DepreciationEntry {
    id: string;
    asset_id: string;
    asset_name?: string;
    period_date: string;
    period_type: 'monthly' | 'yearly';
    depreciation_amount: number;
    accumulated_depreciation: number;
    book_value_after: number;
    units_produced_this_period?: number;
}

export interface AssetClass {
    code: string;
    name: string;
    ias16_group: string;
    useful_life_years: number;      // 0 = not depreciated (land)
    residual_pct: number;           // 0.05 = 5 %
    nta_class: string;
    nta_rate: number;               // 0.2 = 20 %
    gl_cost: string;
    gl_accum: string;
    gl_expense: string;
    note?: string;
}

export interface FaSettings {
    valuation_date: string;         // ISO yyyy-mm-dd
    reporting_date: string;
    first_fy_end: string;
    nta_retention: number;          // 0.01 = 1 % notional value retained until disposal
    nta_prorate_first_year: boolean;
    tax_rate: number;
}

export interface CertificateTotals {
    lb_mv?: number; lb_fsv?: number;
    eq_rc?: number; eq_mv?: number; eq_fsv?: number;
    total_mv?: number; total_fsv?: number;
}

export interface ReviewNote {
    no: string; area: string; observation: string; implication: string; action: string;
}

export interface ImportLogEntry {
    id: string; file_name: string; imported_at: string; user_name?: string;
    added: number; updated: number; unchanged: number; skipped: number;
}

export interface AssetCategory {
    id: string; name: string; default_useful_life_months: number; default_method: string;
}
export interface ChartAccount { account_code: string; account_name: string; }
export interface Department { id: string; dept_code: string; dept_name: string; company_id: string; }
export interface Company { id: string; company_id: string; company_name: string; abbreviation?: string; }
