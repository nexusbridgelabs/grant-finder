import { config } from '../config.js';

export async function httpJSON(url, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(url, {
    method,
    headers: { 'User-Agent': config.http.userAgent, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(config.http.timeoutMs),
  });
  if (!res.ok) throw new Error(`${method} ${url} returned HTTP ${res.status}`);
  return res.json();
}

export async function httpText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': config.http.userAgent, Accept: 'text/html,application/xhtml+xml,text/plain' },
    signal: AbortSignal.timeout(config.http.timeoutMs),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`GET ${url} returned HTTP ${res.status}`);
  return res.text();
}

export function htmlToText(html = '') {
  return String(html)
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

// Parse a money string such as "$1,500,000", "1.5M", "Up to $50k" into a number.
export function parseMoney(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  const m = String(v).replace(/,/g, '').match(/\$?\s*([\d.]+)\s*(k|m|b|thousand|million|billion)?/i);
  if (!m) return null;
  let n = Number(m[1]);
  const u = (m[2] || '').toLowerCase();
  if (u.startsWith('k') || u === 'thousand') n *= 1e3;
  if (u.startsWith('m')) n *= 1e6;
  if (u.startsWith('b')) n *= 1e9;
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Parse dates like "12/15/2026", "Dec 15, 2026 11:59:00 PM EST" or ISO into YYYY-MM-DD.
export function parseDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (us) return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso.slice(1).join('-');
  const t = Date.parse(s.replace(/\s+(E|C|M|P)[SD]T$/, ''));
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
}
