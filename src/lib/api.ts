export const API_BASE = 'https://hariindustries.net/api/clearbook';
export const endpoint = (name: string) => `${API_BASE}/${name}`;

export async function postJson<T = any>(name: string, body: unknown): Promise<T> {
    const res = await fetch(endpoint(name), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'Request failed');
    return data as T;
}

export async function getJson<T = any>(name: string, params: Record<string, string | undefined>): Promise<T> {
    const q = Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`).join('&');
    const res = await fetch(`${endpoint(name)}?${q}`);
    return (await res.json()) as T;
}

/** Server-authoritative in the end; this is only the preview shown in the Add Asset form.  HIL-UTL-0004 style. */
export function nextAssetCode(companyAbbr: string, classCode: string, existingCodes: string[]): string {
    const prefix = `${companyAbbr || 'CLR'}-${classCode || 'GEN'}-`;
    const max = existingCodes
        .filter(c => c.startsWith(prefix))
        .map(c => parseInt(c.slice(prefix.length), 10))
        .filter(n => Number.isFinite(n))
        .reduce((m, n) => Math.max(m, n), 0);
    return `${prefix}${String(max + 1).padStart(4, '0')}`;
}
