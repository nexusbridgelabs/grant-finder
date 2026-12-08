// App shell, router and theme.
import { api, esc, icon, local, closeLayer, shortName } from './lib.js';
import { renderDashboard } from './views/dashboard.js';
import { renderCampaign } from './views/campaign.js';
import { renderProfiles, renderProfile } from './views/profiles.js';
import { renderApplication } from './views/application.js';

const app = document.getElementById('app');
const state = { meta: null, timer: null };

function applyTheme() {
  const t = local.get('theme', 'auto');
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}
applyTheme();

function shell() {
  app.innerHTML = `
  <div class="shell">
    <aside class="sidebar" id="sidebar">
      <a class="brand" href="#/"><span class="brand-mark">${icon('target')}</span>Grant Finder</a>
      <a class="nav-item" data-nav="home" href="#/">${icon('home')}<span class="txt">Dashboard</span></a>
      <a class="nav-item" data-nav="profiles" href="#/profiles">${icon('vault')}<span class="txt">Applicants</span></a>
      <div class="nav-label row between"><span>Campaigns</span><a href="#/?new=1" class="btn icon sm ghost" title="New campaign" aria-label="New campaign">${icon('plus')}</a></div>
      <div id="nav-campaigns" class="stack sm" style="gap:2px"></div>
      <div class="sidebar-foot">
        <button class="nav-item btn ghost" id="theme" style="justify-content:flex-start;height:auto">${icon('moon')}<span class="txt">Theme: <span id="theme-name"></span></span></button>
        <div class="model-chip">${icon('cpu')}<span id="model">Model</span></div>
      </div>
    </aside>
    <div class="main">
      <div class="topbar"><button class="btn icon ghost" id="menu" aria-label="Open menu">${icon('menu')}</button><a class="brand" href="#/"><span class="brand-mark">${icon('target')}</span>Grant Finder</a></div>
      <div class="page" id="page"></div>
    </div>
  </div>`;
  const shellEl = app.querySelector('.shell');
  const scrim = document.createElement('div');
  scrim.className = 'scrim'; scrim.hidden = true;
  shellEl.append(scrim);
  const setNav = (open) => { shellEl.classList.toggle('nav-open', open); scrim.hidden = !open; };
  document.getElementById('menu').onclick = () => setNav(true);
  scrim.onclick = () => setNav(false);
  document.getElementById('sidebar').addEventListener('click', (e) => { if (e.target.closest('a')) setNav(false); });

  const names = { auto: 'System', light: 'Light', dark: 'Dark' };
  const showTheme = () => { document.getElementById('theme-name').textContent = names[local.get('theme', 'auto')]; };
  showTheme();
  document.getElementById('theme').onclick = () => {
    const order = ['auto', 'light', 'dark'];
    local.set('theme', order[(order.indexOf(local.get('theme', 'auto')) + 1) % 3]);
    applyTheme(); showTheme();
  };
}

async function refreshNav() {
  const list = await api('GET', '/api/campaigns').catch(() => []);
  const el = document.getElementById('nav-campaigns');
  if (!el) return list;
  el.innerHTML = list.length
    ? list.map((c) => `<a class="nav-item" data-nav="camp-${c.id}" href="#/campaign/${c.id}" title="${esc(c.purpose)}"><span class="dot ${c.status}"></span><span class="txt">${esc(shortName(c))}</span></a>`).join('')
    : '<div class="xs muted" style="padding:4px 10px">No campaigns yet</div>';
  markActive();
  return list;
}


function markActive() {
  const h = location.hash;
  let key = 'home';
  const m = h.match(/#\/campaign\/([^/?]+)/);
  if (m) key = `camp-${m[1]}`;
  else if (/#\/(profiles|profile)/.test(h)) key = 'profiles';
  else if (/#\/app\//.test(h)) key = sessionStorage.getItem('gf-last-camp') ? `camp-${sessionStorage.getItem('gf-last-camp')}` : 'home';
  document.querySelectorAll('.nav-item[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === key));
}

// Views call this to re-render themselves after polling or on a timer.
// Polling waits while a drawer or dialog is open, so it never closes one under the user.
function schedule(fn, ms) {
  clearTimeout(state.timer);
  const tick = () => {
    if (document.querySelector('.drawer, .modal') || document.activeElement?.matches('input, textarea, select')) state.timer = setTimeout(tick, ms);
    else fn();
  };
  state.timer = setTimeout(tick, ms);
}

async function route() {
  clearTimeout(state.timer);
  closeLayer();
  const page = document.getElementById('page');
  const [path, query = ''] = location.hash.replace(/^#/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(query));
  const ctx = { meta: state.meta, params, page, refreshNav, schedule, rerender: () => route() };
  markActive();
  try {
    if (parts[0] === 'campaign' && parts[1]) await renderCampaign(ctx, parts[1], parts[2] || null);
    else if (parts[0] === 'app' && parts[1]) await renderApplication(ctx, parts[1]);
    else if (parts[0] === 'profiles') await renderProfiles(ctx);
    else if (parts[0] === 'profile' && parts[1]) await renderProfile(ctx, parts[1], parts[2] || 'facts');
    else await renderDashboard(ctx);
  } catch (err) {
    page.innerHTML = `<div class="card pad stack sm"><h2>Something went wrong</h2><p class="muted">${esc(err.message)}</p><div><a class="btn" href="#/">Back to dashboard</a></div></div>`;
  }
  markActive();
}

async function start() {
  shell();
  state.meta = await api('GET', '/api/meta');
  document.getElementById('model').textContent = `Model: ${state.meta.provider}`;
  await refreshNav();
  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); route(); });
  route();
}
start();

