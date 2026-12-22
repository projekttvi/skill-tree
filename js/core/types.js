export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const num = (v, d) => Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d;
export const isMobile = () => matchMedia('(max-width: 820px)').matches;

export const nowISO = () => new Date().toISOString();
export const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
export const sameDay = (a, b) => startOfDay(a).getTime() === startOfDay(b).getTime();
export const hoursBetween = (a, b) => Math.abs(new Date(a) - new Date(b)) / 36e5;
export const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`; };

let uidN = 0;
export const uid = (p = 'node') => `${p}-${Date.now().toString(36)}${(uidN++).toString(36)}${Math.random().toString(36).slice(2,5)}`;

export const alpha = (hex, a) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`;
};

export const shorten = (s, n = 24) => s.length > n ? s.slice(0, n - 1) + '…' : s;
