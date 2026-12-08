import {
  api, esc, icon, busy, toast, confirmDialog, emptyState, askName, autoGrow, debounce, wordCount,
  awardRange, fmtDate, deadlineText, daysLeft, local, AI, APP_STATUS,
} from '../lib.js';

const FILES = [
  ['application.html', 'Application (print to PDF)', 'doc'],
  ['portal-fields.txt', 'Copy-ready portal fields', 'file'],
  ['application.md', 'Application (Markdown)', 'file'],
  ['review-checklist.md', 'Review checklist', 'check'],
  ['sources.md', 'Sources and confirmed facts', 'link'],
];

export async function renderApplication(ctx, id) {
  const { page } = ctx;
  const v = await api('GET', `/api/applications/${id}`);
  const { application: a, opportunity: o, campaign: c, aiPolicy, profile } = v;
  sessionStorage.setItem('gf-last-camp', c.id);
  const st = APP_STATUS[a.status] || APP_STATUS.selected;
  const drafted = a.sections.some((s) => s.text?.trim()) || a.mode === 'assist-only';
  const n = daysLeft(o.deadline);
  const confirmed = profile ? profile.facts.filter((f) => f.confirmed).length : 0;

  page.innerHTML = `
  <div class="page-head">
    <div class="grow" style="min-width:260px">
      <div class="crumb"><a href="#/">Dashboard</a>${icon('chevron')}<a href="#/campaign/${c.id}/applications">Campaign</a>${icon('chevron')}<span>Application</span></div>
      <h1>${esc(o.title)}</h1>
      <div class="sub"><span class="badge ${st.cls}">${a.status === 'drafting' ? icon('loader', 'spin') : ''}${st.label}</span>
        <span class="small">${esc(o.funder)}</span>
        <span class="badge ${n !== null && n <= 21 ? 'bad' : ''}">${icon('calendar')}${o.deadline ? `Due ${fmtDate(o.deadline)} · ${deadlineText(o.deadline)}` : 'Rolling deadline'}</span>
        <span class="save-state" id="save-state"></span></div>
    </div>
    <div class="row">
      <button class="btn icon ghost" id="del" title="Remove application" aria-label="Remove application">${icon('trash')}</button>
      ${drafted && a.status !== 'drafting' && aiPolicy.level !== 'restricted' ? `<button class="btn" id="redraft" data-busy="Starting…">${icon('wand')}Draft again</button>` : ''}
    </div>
  </div>
  <div class="editor">
    <div class="stack" id="left"></div>
    <aside class="side" id="side"></aside>
  </div>`;

  document.getElementById('del').onclick = async () => {
    if (!(await confirmDialog({ title: 'Remove this application?', message: 'The draft text will be deleted. The opportunity stays in the campaign ranking.', confirm: 'Remove', danger: true }))) return;
    await api('DELETE', `/api/applications/${id}`);
    toast('Application removed.'); await ctx.refreshNav();
    location.hash = `#/campaign/${c.id}/applications`;
  };
  const startDraft = async () => {
    if (!profile) throw new Error('Link an applicant to this campaign first (Campaign > Brief > Evidence vault).');
    await api('POST', `/api/applications/${id}/draft`);
    ctx.rerender();
  };
  const redraft = document.getElementById('redraft');
  if (redraft) redraft.onclick = (e) => busy(e.currentTarget, async () => {
    if (!(await confirmDialog({ title: 'Draft again?', message: 'This replaces every section with a fresh draft and clears any approval. Your vault is unchanged.', confirm: 'Draft again' }))) return;
    await startDraft();
  });

  renderSide(ctx, v);
  const left = document.getElementById('left');

  if (a.status === 'drafting') {
    left.innerHTML = `<div class="card pad stack"><div class="row">${icon('loader', 'spin')}<h3>Drafting from your confirmed facts…</h3></div>
      <p class="small muted">Writing each section, then running the style lint, voice match and fact check. This takes a minute or two.</p>
      ${a.sections.map((s) => `<div class="stack sm"><span class="label">${esc(s.heading)}</span><div class="skeleton" style="height:70px"></div></div>`).join('')}</div>`;
    ctx.schedule(ctx.rerender, 3000);
    return;
  }

  const banners = [];
  if (a.status === 'error') banners.push(`<div class="card pad" style="background:var(--bad-soft);border-color:transparent"><div class="row top" style="gap:10px">${icon('alert')}<div class="small"><b>The last draft failed.</b><div>${esc(a.error || '')}</div></div></div></div>`);
  if (aiPolicy.level === 'restricted') banners.push(`<div class="card warn pad row top" style="gap:12px">${icon('shield')}<div class="small"><b>Assist-only: this funder restricts AI-written applications.</b> Write each section yourself. Grant Finder checks word limits, style and facts, but won't generate the narrative.<div class="muted" style="margin-top:4px">${esc(aiPolicy.note)}</div></div></div>`);

  if (!drafted) {
    const ready = profile && confirmed > 0;
    left.innerHTML = `${banners.join('')}<div class="card">${emptyState({
      ico: 'wand',
      title: aiPolicy.level === 'restricted' ? 'Set up the sections' : 'Draft this application',
      text: !profile ? 'This campaign has no applicant linked yet. Link one in the campaign brief so drafts have facts to use.'
        : `Grant Finder writes each section from <b>${confirmed}</b> confirmed fact${confirmed === 1 ? '' : 's'}${profile.samples.length ? ` in the voice of your ${profile.samples.length} writing sample${profile.samples.length === 1 ? '' : 's'}` : ''}. Anything missing is marked as a gap instead of guessed.`,
      action: `<div class="row">${profile ? `<a class="btn" href="#/profile/${profile.id}">${icon('vault')}Open vault</a>` : `<a class="btn" href="#/campaign/${c.id}/brief">Link an applicant</a>`}
        <button class="btn primary" id="draft" data-busy="Starting…" ${profile ? '' : 'disabled'}>${icon('wand')}${aiPolicy.level === 'restricted' ? 'Set up sections' : 'Draft application'}</button></div>
        ${profile && !ready ? '<p class="xs" style="color:var(--warn)">No confirmed facts yet: the draft will be mostly gaps. Confirm facts in the vault first.</p>' : ''}
        ${profile && !profile.samples.length ? '<p class="xs muted">Tip: add a few writing samples so the draft sounds like you.</p>' : ''}`,
    })}</div>`;
    const d = document.getElementById('draft');
    if (d) d.onclick = (e) => busy(e.currentTarget, startDraft);
    return;
  }

  const dot = (s) => {
    const w = wordCount(s.text);
    const open = (s.issues || []).filter((i) => !i.fixed);
    if (!w || (s.limitWords && w > s.limitWords) || open.some((i) => ['gap', 'unsupported-number'].includes(i.rule))) return 'bad';
    return open.length ? 'warn' : 'ok';
  };

  left.innerHTML = `${banners.join('')}
    <nav class="sec-nav">${a.sections.map((s, i) => `<a href="#" data-jump="${i}"><span class="d ${dot(s)}"></span>${esc(s.heading)}</a>`).join('')}</nav>
    ${a.sections.map((s, i) => sectionCard(s, i, aiPolicy)).join('')}
    ${aiPolicy.level !== 'allowed' || a.disclosure ? `<div class="card"><div class="card-head"><h3>Use of AI tools</h3><span class="badge ${AI[aiPolicy.level].cls}">${icon('shield')}${AI[aiPolicy.level].label}</span></div>
      <div class="card-body stack sm"><p class="small muted">Included in the package. Make sure it matches how this application was actually written.</p>
      <textarea class="textarea auto" id="disc">${esc(a.disclosure || '')}</textarea></div></div>` : ''}`;

  left.querySelectorAll('[data-jump]').forEach((x) => { x.onclick = (e) => { e.preventDefault(); document.getElementById(`sec-${x.dataset.jump}`).scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });

  const saveState = document.getElementById('save-state');
  const setSaved = (txt, spin = false) => { saveState.innerHTML = `${spin ? icon('loader', 'spin') : icon('check')}${txt}`; };
  const pending = new Map();
  const flush = async () => {
    if (!pending.size) return;
    const sections = [...pending.entries()].map(([heading, text]) => ({ heading, text }));
    pending.clear();
    setSaved('Saving…', true);
    try {
      const nv = await api('PATCH', `/api/applications/${id}`, { sections });
      setSaved('Saved');
      renderSide(ctx, nv);
    } catch (err) { saveState.innerHTML = `<span style="color:var(--bad)">${icon('alert')}Not saved: ${esc(err.message)}</span>`; }
  };
  const saveSoon = debounce(flush, 900);
  window.onbeforeunload = () => (pending.size ? true : undefined);

  left.querySelectorAll('textarea.sec').forEach((t) => {
    autoGrow(t);
    const meter = document.getElementById(`wc-${t.dataset.i}`);
    const upd = () => {
      const w = wordCount(t.value), lim = Number(t.dataset.limit);
      meter.innerHTML = `${w}${lim ? ` / ${lim}` : ''} words`;
      meter.style.color = lim && w > lim ? 'var(--bad)' : '';
      const bar = document.getElementById(`wb-${t.dataset.i}`);
      if (bar && lim) { bar.style.width = `${Math.min(100, (100 * w) / lim)}%`; bar.parentElement.className = `bar${w > lim ? ' bad' : w > lim * 0.9 ? ' warn' : ''}`; }
    };
    upd();
    t.addEventListener('input', () => { upd(); pending.set(t.dataset.h, t.value); setSaved('Unsaved changes', false); saveSoon(); });
    t.addEventListener('blur', flush);
  });

  left.querySelectorAll('[data-polish]').forEach((b) => {
    b.onclick = (e) => busy(e.currentTarget, async () => {
      await flush();
      await api('POST', `/api/applications/${id}/polish`, { heading: b.dataset.polish });
      toast('Section checked.');
      const y = window.scrollY; await ctx.rerender(); window.scrollTo(0, y);
    });
  });
  left.querySelectorAll('[data-toggle]').forEach((b) => {
    b.onclick = () => { const l = document.getElementById(b.dataset.toggle); l.hidden = !l.hidden; };
  });
  const disc = document.getElementById('disc');
  if (disc) {
    autoGrow(disc);
    disc.addEventListener('input', debounce(async () => {
      setSaved('Saving…', true);
      const nv = await api('PATCH', `/api/applications/${id}`, { disclosure: disc.value });
      setSaved('Saved'); renderSide(ctx, nv);
    }, 900));
  }
}

function sectionCard(s, i, aiPolicy) {
  const issues = s.issues || [];
  const open = issues.filter((x) => !x.fixed);
  const fixed = issues.filter((x) => x.fixed);
  const w = wordCount(s.text);
  const lim = s.limitWords;
  const severe = (x) => ['gap', 'unsupported-number'].includes(x.rule);
  return `<div class="card section-card" id="sec-${i}">
    <div class="card-head" style="flex-wrap:wrap"><div class="grow"><h3>${esc(s.heading)}</h3><div class="xs muted" style="margin-top:2px">${esc(s.guidance || s.prompt || '')}</div></div>
      <div style="min-width:120px;text-align:right"><div class="xs" id="wc-${i}">${w}${lim ? ` / ${lim}` : ''} words</div>${lim ? `<div class="bar" style="margin-top:5px;height:4px"><i id="wb-${i}" style="width:${Math.min(100, (100 * w) / lim)}%"></i></div>` : ''}</div></div>
    <div class="card-body stack sm">
      <textarea class="textarea auto prose sec" data-h="${esc(s.heading)}" data-i="${i}" data-limit="${lim || ''}" placeholder="${aiPolicy.level === 'restricted' ? 'Write this section in your own words.' : 'Write or edit this section.'}">${esc(s.text)}</textarea>
      <div class="row between">
        <div class="row" style="gap:6px">
          ${open.length ? `<button class="btn sm ghost" data-toggle="iss-${i}">${icon('alert')}${open.length} to review</button>` : issues.length ? `<span class="badge good">${icon('check')}No open flags</span>` : '<span class="xs muted">Not checked yet</span>'}
          ${fixed.length ? `<span class="xs muted">${fixed.length} auto-fixed</span>` : ''}
        </div>
        <button class="btn sm" data-polish="${esc(s.heading)}" data-busy="Checking…">${icon('wand')}${aiPolicy.level === 'restricted' ? 'Check' : 'Check and polish'}</button>
      </div>
      ${issues.length ? `<ul class="issues" id="iss-${i}" ${open.length > 6 ? 'hidden' : ''}>${[...open.sort((a, b) => severe(b) - severe(a)), ...fixed].map((x) => `<li class="${x.fixed ? 'fixed' : severe(x) ? 'bad' : ''}">${icon(x.fixed ? 'check' : 'alert')}<span>${esc(x.detail)}</span></li>`).join('')}</ul>` : ''}
    </div>
  </div>`;
}

function renderSide(ctx, v) {
  const { application: a, opportunity: o, checklist, aiPolicy } = v;
  const side = document.getElementById('side');
  if (!side) return;
  // Fold the per-section "written" and "within limit" checks into one line, so the list stays short.
  const secItems = checklist.items.filter((i) => /^(present|limit):/.test(i.id));
  const secBad = secItems.filter((i) => !i.ok);
  const items = [];
  for (const i of checklist.items) {
    if (/^(present|limit):/.test(i.id)) {
      if (i === secItems[0]) items.push({ id: 'sections', label: secBad.length ? `${secBad.length} section check${secBad.length === 1 ? '' : 's'} failing` : 'All sections written and within limits', ok: !secBad.length, blocking: true, detail: secBad.map((x) => `${x.label.replace(/"/g, '')} (${x.detail})`).join('; ') });
      continue;
    }
    items.push(i);
  }
  const blocking = checklist.items.filter((i) => i.blocking);
  const done = blocking.filter((i) => i.ok).length;
  const pct = blocking.length ? Math.round((100 * done) / blocking.length) : 0;
  const approvalOnly = blocking.filter((i) => !i.ok).every((i) => i.id === 'approval');

  side.innerHTML = `
  <div class="card">
    <div class="card-head"><div class="row" style="gap:14px"><div class="ring" style="--p:${pct};--c:${checklist.ready ? 'var(--good)' : 'var(--accent)'}"><span style="font-size:13px">${pct}%</span></div>
      <div><h3>${checklist.ready ? 'Ready to submit' : 'Readiness'}</h3><div class="xs muted">${done} of ${blocking.length} checks pass</div></div></div></div>
    <div class="card-body stack">
      <ul class="checklist">${items.map((i) => `<li class="${i.ok ? 'ok' : i.blocking ? 'no' : 'adv'}"><span class="ci">${icon(i.ok ? 'check' : i.blocking ? 'x' : 'info')}</span><div class="grow" style="min-width:0"><div>${esc(i.label)}</div>${i.detail && !i.ok ? `<div class="d">${esc(i.detail.slice(0, 220))}${i.detail.length > 220 ? '…' : ''}</div>` : ''}</div></li>`).join('')}</ul>
      ${checklist.items.some((i) => i.id === 'style' && !i.ok) ? `<label class="row small" style="gap:8px"><input type="checkbox" class="cb" id="styled" ${a.styleReviewed ? 'checked' : ''}>I've read the open style flags</label>` : ''}
      <div class="divider"></div>
      ${a.approvedBy ? `<div class="row small" style="gap:8px;color:var(--good)">${icon('check')}<span>Approved by <b>${esc(a.approvedBy)}</b> on ${fmtDate(a.approvedAt.slice(0, 10))}</span></div>`
        : `<button class="btn ${approvalOnly ? 'primary' : ''}" id="approve" data-busy="Approving…">${icon('check')}Approve as ${esc(local.get('name', '') || 'me')}</button><p class="xs muted">Approval records your name. Any later edit clears it.</p>`}
    </div>
  </div>

  <div class="card">
    <div class="card-head"><h3>Submission package</h3>${a.exportedAt ? `<span class="xs muted">Built ${fmtDate(a.exportedAt.slice(0, 10))}</span>` : ''}</div>
    <div class="card-body stack sm">
      <p class="small muted">Everything you need to submit through the funder's own system. You press Submit; Grant Finder never does.</p>
      <button class="btn ${checklist.ready ? 'primary' : ''}" id="export" data-busy="Building…">${icon('package')}${a.exportDir ? 'Rebuild package' : 'Build package'}</button>
      ${!checklist.ready ? '<p class="xs" style="color:var(--warn)">You can build it now, but some checks are still open.</p>' : ''}
      ${a.exportDir ? `<div class="list" style="margin:4px -20px -20px">${FILES.map(([f, l, ic]) => `<a class="list-item" href="/api/applications/${a.id}/export/${f}" target="_blank">${icon(ic)}<span class="grow small">${l}</span>${icon('download')}</a>`).join('')}</div>` : ''}
    </div>
  </div>

  <div class="card"><div class="card-head"><h3>Opportunity</h3></div><div class="card-body stack sm small">
    <dl class="kv" style="grid-template-columns:90px 1fr"><dt>Funder</dt><dd>${esc(o.funder)}</dd><dt>Award</dt><dd>${awardRange(o)}</dd><dt>Deadline</dt><dd>${fmtDate(o.deadline)}</dd><dt>AI rule</dt><dd><span class="badge ${AI[aiPolicy.level].cls}">${AI[aiPolicy.level].label}</span></dd></dl>
    <a class="btn sm" href="${esc(o.url)}" target="_blank" rel="noopener">${icon('external')}Funder listing</a>
  </div></div>`;

  const approve = document.getElementById('approve');
  if (approve) approve.onclick = (e) => busy(e.currentTarget, async () => {
    const name = await askName('Your name is recorded as the person who approved this application.');
    if (!name) return;
    const nv = await api('POST', `/api/applications/${a.id}/approve`, { name });
    toast(nv.checklist.ready ? 'Approved. Ready to submit.' : 'Approved. Some checks are still open.');
    renderSide(ctx, nv);
  });
  const styled = document.getElementById('styled');
  if (styled) styled.onchange = async () => renderSide(ctx, await api('PATCH', `/api/applications/${a.id}`, { styleReviewed: styled.checked }));
  document.getElementById('export').onclick = (e) => busy(e.currentTarget, async () => {
    const r = await api('POST', `/api/applications/${a.id}/export`);
    toast(r.ready ? 'Package built.' : 'Package built. Some checks are still open.');
    renderSide(ctx, await api('GET', `/api/applications/${a.id}`));
  });
}
