import type { AssetClass, FaSettings } from './types';

// Seeded from the Hari Industries Fixed Asset Register (Assumptions sheet).
// Lives, residuals, tax classes and GL codes there are PLACEHOLDERS - the live class table
// (API `classes`, or the Assumptions sheet of an uploaded register) always overrides these.
export const DEFAULT_CLASSES: AssetClass[] = [
    { code: 'LND', name: 'Land', ias16_group: 'Land', useful_life_years: 0, residual_pct: 0, nta_class: 'Non-qualifying (land)', nta_rate: 0, gl_cost: '1100', gl_accum: '1300', gl_expense: '6100', note: 'Land is not depreciated (IAS 16.58).' },
    { code: 'BLD', name: 'Buildings & Civil Works', ias16_group: 'Buildings', useful_life_years: 40, residual_pct: 0, nta_class: 'Class 1 - Buildings (10%)', nta_rate: 0.1, gl_cost: '1110', gl_accum: '1310', gl_expense: '6110' },
    { code: 'PLT', name: 'Production Plant & Machinery', ias16_group: 'Plant & machinery', useful_life_years: 10, residual_pct: 0.05, nta_class: 'Class 2 - Plant & equipment (20%)', nta_rate: 0.2, gl_cost: '1120', gl_accum: '1320', gl_expense: '6120' },
    { code: 'UTL', name: 'Utilities, Power & Water Treatment Plant', ias16_group: 'Plant & machinery', useful_life_years: 15, residual_pct: 0.05, nta_class: 'Class 2 - Plant & equipment (20%)', nta_rate: 0.2, gl_cost: '1130', gl_accum: '1330', gl_expense: '6130' },
    { code: 'MHE', name: 'Material Handling Equipment & Tools', ias16_group: 'Plant & machinery', useful_life_years: 8, residual_pct: 0.05, nta_class: 'Class 2 - Plant & equipment (20%)', nta_rate: 0.2, gl_cost: '1140', gl_accum: '1340', gl_expense: '6140' },
    { code: 'RCP', name: 'Returnable Containers, Pallets & Baskets', ias16_group: 'Plant & machinery', useful_life_years: 3, residual_pct: 0, nta_class: 'Class 2 - Plant & equipment (20%)', nta_rate: 0.2, gl_cost: '1150', gl_accum: '1350', gl_expense: '6150' },
    { code: 'LAB', name: 'Laboratory & Weighing Equipment', ias16_group: 'Plant & machinery', useful_life_years: 8, residual_pct: 0.05, nta_class: 'Class 2 - Plant & equipment (20%)', nta_rate: 0.2, gl_cost: '1160', gl_accum: '1360', gl_expense: '6160' },
    { code: 'FUR', name: 'Furniture & Fittings', ias16_group: 'Furniture & fittings', useful_life_years: 8, residual_pct: 0, nta_class: 'Class 2 - Plant & equipment (20%)', nta_rate: 0.2, gl_cost: '1170', gl_accum: '1370', gl_expense: '6170' },
    { code: 'ICT', name: 'Computers & Office Equipment', ias16_group: 'Office equipment', useful_life_years: 4, residual_pct: 0, nta_class: 'Class 2 - Plant & equipment (20%)', nta_rate: 0.2, gl_cost: '1180', gl_accum: '1380', gl_expense: '6180' },
    { code: 'APP', name: 'Electrical Appliances & Air Conditioners', ias16_group: 'Office equipment', useful_life_years: 6, residual_pct: 0, nta_class: 'Class 2 - Plant & equipment (20%)', nta_rate: 0.2, gl_cost: '1190', gl_accum: '1390', gl_expense: '6190' },
    { code: 'MV', name: 'Motor Vehicles', ias16_group: 'Motor vehicles', useful_life_years: 5, residual_pct: 0.1, nta_class: 'Class 3 - Motor vehicles & other (25%)', nta_rate: 0.25, gl_cost: '1200', gl_accum: '1400', gl_expense: '6200' },
];

const yearEnd = () => `${new Date().getFullYear()}-12-31`;

export const DEFAULT_SETTINGS: FaSettings = {
    valuation_date: '',
    reporting_date: yearEnd(),
    first_fy_end: yearEnd(),
    nta_retention: 0.01,
    nta_prorate_first_year: false,
    tax_rate: 0.3,
};

export const NIGERIAN_STATES = [
    'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
    'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Gombe', 'Imo', 'Jigawa',
    'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger',
    'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara', 'FCT',
];

// The original page showed the same five Lagos LGAs for EVERY state. Only states listed here get a
// dropdown; every other state falls back to a free-text LGA field until its list is added.
export const LGA_BY_STATE: Record<string, string[]> = {
    Kaduna: [
        'Birnin Gwari', 'Chikun', 'Giwa', 'Igabi', 'Ikara', 'Jaba', "Jema'a", 'Kachia', 'Kaduna North',
        'Kaduna South', 'Kagarko', 'Kajuru', 'Kaura', 'Kauru', 'Kubau', 'Kudan', 'Lere', 'Makarfi',
        'Sabon Gari', 'Sanga', 'Soba', 'Zangon Kataf', 'Zaria',
    ],
    Lagos: ['Agege', 'Alimosho', 'Ikeja', 'Oshodi-Isolo', 'Surulere'], // partial - extend as needed
};
