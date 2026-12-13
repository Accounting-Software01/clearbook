export const naira = (v: number | null | undefined, dp = 0) =>
    `₦${(Number.isFinite(v as number) ? (v as number) : 0).toLocaleString('en-NG', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;

/** Compact form for tight spaces only. Use `naira` wherever figures must reconcile. */
export const nairaShort = (v: number) => {
    const a = Math.abs(v);
    if (a >= 1e9) return `₦${(v / 1e9).toFixed(2)}B`;
    if (a >= 1e6) return `₦${(v / 1e6).toFixed(2)}M`;
    if (a >= 1e3) return `₦${(v / 1e3).toFixed(0)}K`;
    return naira(v);
};

export const num = (v: number | null | undefined, dp = 0) =>
    (Number.isFinite(v as number) ? (v as number) : 0).toLocaleString('en-NG', { minimumFractionDigits: dp, maximumFractionDigits: dp });

export const pct = (v: number | null | undefined, dp = 1) =>
    `${((Number.isFinite(v as number) ? (v as number) : 0) * 100).toFixed(dp)}%`;

export const dateLabel = (iso?: string | null) => {
    if (!iso) return '-';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    if (!m) return iso;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

/** RFC 4180 field escaping - the original export joined raw values with commas and broke on specs like "20,463.72 m2". */
export const csvCell = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: unknown[][]) => rows.map(r => r.map(csvCell).join(',')).join('\r\n');
