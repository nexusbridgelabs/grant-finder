// Shared helpers: API calls, formatting, icons, toasts, modals and drawers.

export async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (HTTP ${res.status})`);
  return data;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function money(n, { short = false } = {}) {
  if (!n && n !== 0) return '–';
  if (short) {
    if (n >= 1e6) return `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`;
    if (n >= 1e3) return `$${Math.round(n / 1e3)}k`;
  }
  return '$' + Math.round(n).toLocaleString('en-US');
}

export function awardRange(o) {
  if (o.awardFloor && o.awardCeiling) return `${money(o.awardFloor, { short: true })} to ${money(o.awardCeiling, { short: true })}`;
  if (o.awardCeiling) return `Up to ${money(o.awardCeiling, { short: true })}`;
  if (o.awardFloor) return `From ${money(o.awardFloor, { short: true })}`;
  return 'Not listed';
}

export function daysLeft(date) {
  if (!date) return null;
  return Math.ceil((Date.parse(date + 'T23:59:59') - Date.now()) / 864e5);
}

export function fmtDate(date) {
  if (!date) return 'Rolling';
  const d = new Date(date + 'T12:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

export function deadlineText(date) {
  const n = daysLeft(date);
  if (n === null) return 'Rolling';
  if (n < 0) return 'Closed';
  if (n === 0) return 'Today';
  if (n > 365) return `${Math.round(n / 365)}+ years`;
  if (n > 90) return `${Math.round(n / 30)} months`;
  return `${n} day${n === 1 ? '' : 's'}`;
}

export function ago(iso) {
  if (!iso) return '';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const local = {
  get(k, d) { try { const v = localStorage.getItem(`gf:${k}`); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`gf:${k}`, JSON.stringify(v)); } catch { /* private mode */ } },
};

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function autoGrow(el) {
  const fit = () => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; };
  el.addEventListener('input', fit);
  requestAnimationFrame(fit);
}

export const wordCount = (t) => String(t || '').replace(/\[\[GAP:[^\]]*\]\]/g, '').split(/\s+/).filter(Boolean).length;

// ---------- Icons (inline, stroke-based) ----------
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4"/><path d="M18 14.8c1.8.7 3 2.5 3.5 5.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M5 12.5 10 17l9-10"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  play: '<path d="M7 5v14l12-7z"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  doc: '<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h6"/>',
  file: '<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z"/><path d="M14 3v4h4"/>',
  download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
  package: '<path d="m3 7.5 9-4.5 9 4.5v9L12 21l-9-4.5z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  wand: '<path d="m4 20 11-11"/><path d="m13 7 4 4"/><path d="M18 3v3M16.5 4.5h3M20 9v2M19 10h2"/>',
  shield: '<path d="M12 3 4.5 6v6c0 4.5 3.2 7.8 7.5 9 4.3-1.2 7.5-4.5 7.5-9V6z"/>',
  alert: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  dollar: '<path d="M12 3v18"/><path d="M16.5 7.5c-.6-1.5-2.3-2.5-4.5-2.5-2.6 0-4.5 1.4-4.5 3.3 0 4.6 9.5 2.4 9.5 7.2 0 2-2 3.5-4.8 3.5-2.4 0-4.3-1-5-2.8"/>',
  vault: '<rect x="3.5" y="4" width="17" height="16" rx="2"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5V7M12 17v-1.5M15.5 12H17M7 12h1.5"/>',
  quote: '<path d="M7 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  loader: '<path d="M12 3a9 9 0 1 0 9 9"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
};
export const icon = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
export const spinner = () => icon('loader', 'spin');

// ---------- Toasts ----------
export function toast(msg, { error = false, ms = 3800 } = {}) {
  let wrap = document.querySelector('.toasts');
  if (!wrap) { wrap = document.createElement('div'); wrap.className = 'toasts'; wrap.setAttribute('role', 'status'); document.body.append(wrap); }
  const t = document.createElement('div');
  t.className = `toast${error ? ' err' : ''}`;
  t.innerHTML = `${icon(error ? 'alert' : 'check')}<span>${esc(msg)}</span>`;
  wrap.append(t);
  setTimeout(() => t.remove(), error ? Math.max(ms, 7000) : ms);
}

// Run an async action with a busy button and error toast.
export async function busy(btn, fn) {
  const old = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.innerHTML = `${spinner()}<span>${btn.dataset.busy || 'Working…'}</span>`; }
  try { return await fn(); } catch (err) { toast(err.message, { error: true }); return undefined; } finally {
    if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = old; }
  }
}

// ---------- Overlays ----------
let openLayer = null;
export function closeLayer() {
  if (!openLayer) return;
  openLayer.forEach((el) => el.remove());
  openLayer = null;
  document.removeEventListener('keydown', onEsc);
}
function onEsc(e) { if (e.key === 'Escape') closeLayer(); }

function layer(kind, html) {
  closeLayer();
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.onclick = closeLayer;
  const box = document.createElement('div');
  box.className = kind;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.innerHTML = html;
  document.body.append(ov, box);
  openLayer = [ov, box];
  document.addEventListener('keydown', onEsc);
  box.querySelectorAll('[data-close]').forEach((b) => { b.onclick = closeLayer; });
  setTimeout(() => (box.querySelector('[autofocus]') || box.querySelector(kind === 'modal' ? 'input, textarea, select' : '[data-close]'))?.focus({ preventScroll: true }), 30);
  return box;
}

export function drawer({ title, sub = '', body, foot = '' }) {
  return layer('drawer', `
    <div class="drawer-head"><div class="grow"><h2>${title}</h2>${sub ? `<div class="small muted" style="margin-top:4px">${sub}</div>` : ''}</div>
      <button class="btn icon ghost" data-close aria-label="Close">${icon('x')}</button></div>
    <div class="drawer-body">${body}</div>${foot ? `<div class="drawer-foot">${foot}</div>` : ''}`);
}

export function modal({ title, body, foot = '' }) {
  return layer('modal', `
    <div class="drawer-head"><h2 class="grow">${title}</h2><button class="btn icon ghost" data-close aria-label="Close">${icon('x')}</button></div>
    <div class="drawer-body">${body}</div>${foot ? `<div class="drawer-foot">${foot}</div>` : ''}`);
}

export function confirmDialog({ title, message, confirm = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const box = modal({
      title,
      body: `<p class="muted">${message}</p>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(confirm)}</button>`,
    });
    box.querySelector('[data-ok]').onclick = () => { closeLayer(); resolve(true); };
    box.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => { closeLayer(); resolve(false); }; });
  });
}

// Ask once for the name recorded on confirmations and approvals.
export function askName(reason = 'Your name is recorded on facts you confirm and applications you approve.') {
  const current = local.get('name', '');
  if (current) return Promise.resolve(current);
  return new Promise((resolve) => {
    const box = modal({
      title: 'Who is confirming?',
      body: `<label class="field"><span>Your name</span><input class="input" id="nm" autofocus></label><p class="hint" style="margin-top:8px">${esc(reason)}</p>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-ok>Save</button>',
    });
    const ok = () => {
      const v = box.querySelector('#nm').value.trim();
      if (!v) return;
      local.set('name', v); closeLayer(); resolve(v);
    };
    box.querySelector('[data-ok]').onclick = ok;
    box.querySelector('#nm').onkeydown = (e) => { if (e.key === 'Enter') ok(); };
    box.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => { closeLayer(); resolve(null); }; });
  });
}

export function emptyState({ ico = 'sparkle', title, text = '', action = '' }) {
  return `<div class="empty"><div class="ico">${icon(ico)}</div><h3>${title}</h3>${text ? `<p class="small" style="max-width:440px">${text}</p>` : ''}${action}</div>`;
}

export function ring(value, { lg = false, color } = {}) {
  const c = color || (value >= 70 ? 'var(--good)' : value >= 45 ? 'var(--accent)' : value > 0 ? 'var(--warn)' : 'var(--line-strong)');
  return `<div class="ring${lg ? ' lg' : ''}" style="--p:${Math.max(0, Math.min(100, value))};--c:${c}"><span>${value}</span></div>`;
}

export const ELIG = {
  eligible: { label: 'Eligible', cls: 'good', ico: 'check' },
  likely: { label: 'Confirm eligibility', cls: 'warn', ico: 'info' },
  not_eligible: { label: 'Not eligible', cls: 'bad', ico: 'x' },
};
export const AI = {
  allowed: { label: 'AI drafting OK', cls: '' },
  disclose: { label: 'Disclose AI use', cls: 'warn' },
  restricted: { label: 'AI restricted', cls: 'bad' },
};
export const APP_STATUS = {
  selected: { label: 'Not started', cls: '' },
  drafting: { label: 'Drafting', cls: 'info' },
  in_review: { label: 'In review', cls: 'warn' },
  ready: { label: 'Ready to submit', cls: 'good' },
  error: { label: 'Needs attention', cls: 'bad' },
};
export const CAMP_STATUS = {
  draft: { label: 'Brief to check', cls: 'warn' },
  running: { label: 'Searching', cls: 'info' },
  ranked: { label: 'Ranked', cls: 'good' },
  error: { label: 'Needs attention', cls: 'bad' },
};
export const SOURCE = { 'grants.gov': 'Grants.gov', 'ca-grants-portal': 'CA Grants Portal', web: 'Funder page' };

export function shortName(c) {
  const b = c.brief || {};
  if (b.applicantName && b.mode === 'project' && b.project) return `${b.applicantName}: ${b.project}`;
  return (c.purpose || '').replace(/^grants?\s+(to fund|for|related to)\s+/i, '').replace(/^./, (x) => x.toUpperCase());
}
