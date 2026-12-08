import { api, esc, icon, busy, toast, emptyState, fmtDate, deadlineText, daysLeft, shortName, CAMP_STATUS, APP_STATUS } from '../lib.js';

const EXAMPLES = [
  'grants to fund a robotics course at a charter school called the Grove in Redlands, CA',
  'grants to fund solar projects, development and testing',
  'grants related to animal rescue',
];

// Where a campaign is in its life: Brief, Search, Pick, Draft, Package.
export function campaignStage(c) {
  if (c.counts?.ready) return 5;
  if (c.counts?.applications) return 4;
  if (c.status === 'ranked') return 3;
  if (c.status === 'running') return 2;
  return 1;
}

export async function renderDashboard(ctx) {
  const { page, params } = ctx;
  const [campaigns, apps, profiles] = await Promise.all([api('GET', '/api/campaigns'), api('GET', '/api/applications'), api('GET', '/api/profiles')]);

  const totalOpps = campaigns.reduce((n, c) => n + c.counts.opportunities, 0);
  const active = apps.filter((a) => a.status !== 'ready');
  const ready = apps.filter((a) => a.status === 'ready');
  const upcoming = apps.filter((a) => a.deadline && daysLeft(a.deadline) >= 0).slice(0, 6);

  page.innerHTML = `
  <div class="page-head"><div><h1>Dashboard</h1><div class="sub">Describe what you need funded. Grant Finder finds, ranks and prepares the applications.</div></div></div>

  <div class="card composer stack" id="composer">
    <div class="row between"><h2>Start a new campaign</h2><span class="badge accent">${icon('sparkle')}Step 1 of 5</span></div>
    <textarea class="textarea" id="purpose" placeholder="What do you want grants for? For example: ${esc(EXAMPLES[0])}" ${params.new ? 'autofocus' : ''}></textarea>
    <div class="row">
      <span class="xs muted">Try:</span>
      ${EXAMPLES.map((e, i) => `<button class="chip example" data-ex="${i}">${esc(e.replace(/^grants?\s+(to fund|related to)\s+/i, ''))}</button>`).join('')}
    </div>
    <div class="row between">
      <label class="row small muted" style="gap:8px">Applicant
        <select class="select" id="prof" style="width:auto;min-width:200px">
          <option value="">Decide later</option>${profiles.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}
        </select></label>
      <button class="btn primary lg" id="build" data-busy="Building brief…">${icon('sparkle')}Build campaign</button>
    </div>
  </div>

  <div class="grid cols-4" style="margin-top:20px">
    ${stat('Campaigns', campaigns.length)}
    ${stat('Opportunities found', totalOpps)}
    ${stat('Applications in progress', active.length)}
    ${stat('Ready to submit', ready.length)}
  </div>

  <div class="grid" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr);margin-top:24px" id="dash-grid">
    <section class="stack">
      <div class="row between"><h2>Campaigns</h2></div>
      ${campaigns.length ? `<div class="grid auto">${campaigns.map(campaignCard).join('')}</div>`
        : `<div class="card">${emptyState({ ico: 'target', title: 'No campaigns yet', text: 'Describe a funding goal above, or load the two test campaigns: the Grove robotics course and the solar project.', action: '<button class="btn primary" id="seed" data-busy="Setting up…">Load test campaigns</button>' })}</div>`}
    </section>
    <section class="stack">
      <h2>Upcoming deadlines</h2>
      <div class="card">
        ${upcoming.length ? `<div class="list">${upcoming.map((a) => {
          const n = daysLeft(a.deadline);
          return `<a class="list-item" href="#/app/${a.id}">
            <div class="grow"><div class="small" style="font-weight:600;line-height:1.35">${esc(a.title)}</div>
            <div class="xs muted">${esc(a.funder || '')}</div></div>
            <div style="text-align:right"><div class="small" style="font-weight:600;color:${n <= 14 ? 'var(--bad)' : n <= 30 ? 'var(--warn)' : 'var(--ink)'}">${deadlineText(a.deadline)}</div><div class="xs muted">${fmtDate(a.deadline)}</div></div></a>`;
        }).join('')}</div>` : emptyState({ ico: 'calendar', title: 'Nothing due yet', text: 'Deadlines appear here once you pick grants to pursue.' })}
      </div>
      ${active.length || ready.length ? `<h2>Applications</h2><div class="card"><div class="list">${apps.slice(0, 8).map((a) => {
        const st = APP_STATUS[a.status] || APP_STATUS.selected;
        return `<a class="list-item" href="#/app/${a.id}"><div class="grow"><div class="small" style="font-weight:600;line-height:1.35">${esc(a.title)}</div>
          <div class="bar" style="margin-top:6px"><i style="width:${a.checklist.total ? Math.round(100 * a.checklist.done / a.checklist.total) : 0}%"></i></div></div>
          <span class="badge ${st.cls}">${st.label}</span></a>`;
      }).join('')}</div></div>` : ''}
    </section>
  </div>`;

  const grid = document.getElementById('dash-grid');
  const mq = window.matchMedia('(max-width: 1000px)');
  const fit = () => { grid.style.gridTemplateColumns = mq.matches ? '1fr' : 'minmax(0,2fr) minmax(0,1fr)'; };
  fit(); mq.addEventListener('change', fit);

  const purpose = document.getElementById('purpose');
  page.querySelectorAll('[data-ex]').forEach((b) => { b.onclick = () => { purpose.value = EXAMPLES[b.dataset.ex]; purpose.focus(); }; });
  purpose.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) document.getElementById('build').click(); };
  document.getElementById('build').onclick = (e) => busy(e.currentTarget, async () => {
    const text = purpose.value.trim();
    if (!text) { purpose.focus(); throw new Error('Describe what you want funded first.'); }
    const c = await api('POST', '/api/campaigns', { purpose: text, profileId: document.getElementById('prof').value || null });
    await ctx.refreshNav();
    location.hash = `#/campaign/${c.id}/brief`;
  });
  const seed = document.getElementById('seed');
  if (seed) seed.onclick = (e) => busy(e.currentTarget, async () => {
    const made = await api('POST', '/api/seed');
    toast(`${made.length} test campaign${made.length === 1 ? '' : 's'} added.`);
    await ctx.refreshNav(); ctx.rerender();
  });
  page.querySelectorAll('[data-camp]').forEach((el) => { el.onclick = () => { location.hash = `#/campaign/${el.dataset.camp}`; }; });
}

function stat(k, v) {
  return `<div class="card stat"><div class="k">${k}</div><div class="v">${v}</div></div>`;
}

function campaignCard(c) {
  const st = CAMP_STATUS[c.status] || CAMP_STATUS.draft;
  const stage = campaignStage(c);
  const next = ['', 'Check the brief and start the search', 'Searching funders…', 'Pick the grants to pursue', 'Draft and review applications', 'Packages ready to submit'][stage];
  return `<div class="card pad link stack sm" data-camp="${c.id}" tabindex="0">
    <div class="row between"><span class="badge ${st.cls}">${c.status === 'running' ? icon('loader', 'spin') : ''}${st.label}</span><span class="xs muted">${fmtDate(c.createdAt.slice(0, 10))}</span></div>
    <h3 style="line-height:1.35">${esc(shortName(c))}</h3>
    <div class="mini-steps">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= stage ? 'on' : ''}"></i>`).join('')}</div>
    <div class="row between xs muted"><span>${next}</span><span>${c.counts.opportunities} found · ${c.counts.applications} pursuing</span></div>
  </div>`;
}
