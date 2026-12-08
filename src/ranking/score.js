// Ranking: eligibility is a hard gate, then each opportunity gets factor scores (0 to 100),
// a weighted composite the user can re-weight, and an expected value per hour of work.
import { eligibilityByScenario, ELIGIBLE, LIKELY, NOT_ELIGIBLE } from './eligibility.js';
import { aiPolicyFor } from './aipolicy.js';

export const DEFAULT_WEIGHTS = {
  match: 30, size: 15, ease: 15, exclusivity: 15, timing: 10, relationship: 5, strategic: 10,
};

export const FACTOR_LABELS = {
  match: 'Qualification match',
  size: 'Potential award size',
  ease: 'Ease of application',
  exclusivity: 'Grant pool and exclusivity',
  timing: 'Timing',
  relationship: 'Funder relationship',
  strategic: 'Strategic value',
};

const clamp = (n, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(n)));

export function matchScore(opp, brief) {
  const terms = (brief.keywords || []).map((k) => k.toLowerCase());
  if (!terms.length) return 50;
  const title = (opp.title || '').toLowerCase();
  const body = `${opp.description || ''} ${(opp.categories || []).join(' ')}`.toLowerCase();
  const has = (hay, t) => t.split(' ').every((w) => hay.includes(w.replace(/s$/, '')));
  const inTitle = terms.filter((t) => has(title, t)).length;
  const inBody = terms.filter((t) => has(body, t)).length;
  const frac = (0.4 * Math.min(1, inTitle / 2)) + (0.6 * Math.min(1, inBody / Math.max(3, terms.length / 2)));
  const det = clamp(15 + 85 * frac);
  return typeof opp.llmMatch === 'number' ? clamp((det + 2 * opp.llmMatch) / 3) : det;
}

export function estimateHours(opp) {
  if (typeof opp.llmHours === 'number' && opp.llmHours > 0) return opp.llmHours;
  const f = (opp.format || '').toLowerCase();
  if (/letter of (inquiry|intent)|\bloi\b/.test(f)) return 6;
  if (opp.source === 'grants.gov') return 60;
  if (opp.source === 'ca-grants-portal') return 30;
  return 15;
}

export function likelyAward(opp, brief) {
  let a = null;
  if (opp.awardFloor && opp.awardCeiling) a = (opp.awardFloor + opp.awardCeiling) / 2;
  else if (opp.awardCeiling) a = opp.awardCeiling * 0.75;
  else if (opp.totalFunding && opp.expectedAwards) a = opp.totalFunding / opp.expectedAwards;
  else if (opp.awardFloor) a = opp.awardFloor;
  if (a && brief.amountSought) a = Math.min(a, brief.amountSought);
  return a ? Math.round(a) : null;
}

function sizeScore(opp, brief) {
  const ceil = opp.awardCeiling || opp.awardFloor || (opp.totalFunding && opp.expectedAwards ? opp.totalFunding / opp.expectedAwards : null);
  if (!ceil) return 45;
  const sought = brief.amountSought;
  if (!sought) return clamp(20 * Math.log10(ceil) - 20); // $10k -> 60, $100k -> 80, $1M -> 100
  if (ceil < sought * 0.1) return 20;
  if (ceil < sought * 0.5) return 50;
  if (opp.awardFloor && opp.awardFloor > sought * 5) return 35; // too big to be credible
  return 90;
}

function easeScore(opp) {
  return clamp(100 - estimateHours(opp) * 1.1);
}

function exclusivityScore(opp) {
  let s = opp.source === 'grants.gov' ? 35 : opp.source === 'ca-grants-portal' ? 55 : 60;
  if (opp.expectedAwards >= 50) s += 20; else if (opp.expectedAwards >= 10) s += 10; else if (opp.expectedAwards && opp.expectedAwards <= 2) s -= 15;
  if (/county|city|regional|local/i.test(opp.geography || '')) s += 15;
  return clamp(s);
}

export function timingScore(opp, today = new Date()) {
  if (!opp.deadline) return 70; // rolling or not stated
  const days = (Date.parse(opp.deadline) - today.getTime()) / 864e5;
  if (days < 0) return 0;
  const needed = estimateHours(opp) / 3 + 7; // ~3 focused hours a day plus a week of review
  return clamp(100 * Math.min(1, days / (needed * 1.5)));
}

function strategicScore(opp) {
  const t = `${opp.title} ${opp.description}`;
  let s = 50;
  if (/multi-?year|renew|continuation|phase i\b|phase 1\b/i.test(t)) s += 20;
  if (opp.costSharing) s -= 15;
  return clamp(s);
}

function pWinBand(match, exclusivity, eligStatus) {
  const fit = 0.6 * match + 0.4 * exclusivity;
  let band = fit >= 70 ? 'High' : fit >= 45 ? 'Medium' : 'Low';
  let p = { High: 0.3, Medium: 0.15, Low: 0.05 }[band];
  if (eligStatus === LIKELY) p *= 0.7;
  return { band, p };
}

export function assess(opp, brief, { weights = DEFAULT_WEIGHTS, scenario, relationship = {}, today } = {}) {
  const byScenario = eligibilityByScenario(opp, brief);
  const sc = scenario || brief.entityScenarios?.[0] || brief.entityType || 'individual';
  const elig = byScenario[sc] || Object.values(byScenario)[0];

  const factors = {
    match: matchScore(opp, brief),
    size: sizeScore(opp, brief),
    ease: easeScore(opp),
    exclusivity: exclusivityScore(opp),
    timing: timingScore(opp, today),
    relationship: relationship[opp.id] ?? 50,
    strategic: strategicScore(opp),
  };
  const wSum = Object.values(weights).reduce((a, b) => a + Number(b || 0), 0) || 1;
  const composite = clamp(Object.entries(factors).reduce((acc, [k, v]) => acc + v * Number(weights[k] || 0), 0) / wSum);

  const hours = estimateHours(opp);
  const award = likelyAward(opp, brief);
  const { band, p } = pWinBand(factors.match, factors.exclusivity, elig.status);
  const ev = award ? Math.round(award * p) : null;

  const reasons = Object.entries(factors)
    .map(([k, v]) => ({ k, v, w: Number(weights[k] || 0) }))
    .sort((a, b) => (b.v - 50) * b.w - (a.v - 50) * a.w)
    .slice(0, 3)
    .map(({ k, v }) => `${FACTOR_LABELS[k]}: ${v}`);
  if (opp.llmReasons?.length) reasons.unshift(...opp.llmReasons.slice(0, 2));

  return {
    oppId: opp.id,
    scenario: sc,
    eligibility: elig,
    eligibilityByScenario: byScenario,
    factors,
    composite: elig.status === NOT_ELIGIBLE ? 0 : composite,
    hours,
    likelyAward: award,
    pWin: band,
    expectedValue: ev,
    evPerHour: ev ? Math.round(ev / hours) : null,
    aiPolicy: aiPolicyFor(opp),
    reasons,
  };
}

export function rank(opps, brief, opts = {}) {
  const rows = opps.map((o) => assess(o, brief, opts));
  const order = { [ELIGIBLE]: 0, [LIKELY]: 1, [NOT_ELIGIBLE]: 2 };
  const by = opts.sortBy === 'evPerHour'
    ? (a, b) => (b.evPerHour || 0) - (a.evPerHour || 0)
    : (a, b) => b.composite - a.composite;
  return rows.sort((a, b) => order[a.eligibility.status] - order[b.eligibility.status] || by(a, b));
}

// What each entity choice unlocks: count of eligible grants and the sum of likely awards.
export function scenarioSummary(opps, brief) {
  const out = {};
  for (const s of brief.entityScenarios || []) {
    let eligible = 0, likely = 0, dollars = 0;
    for (const o of opps) {
      const a = assess(o, brief, { scenario: s });
      if (a.eligibility.status === ELIGIBLE) { eligible++; dollars += a.likelyAward || 0; }
      if (a.eligibility.status === LIKELY) likely++;
    }
    out[s] = { eligible, likely, likelyDollars: dollars };
  }
  return out;
}

// Optional model pass: a judgment of fit and effort for the top candidates, blended into the scores.
export async function llmMatchPass(opps, brief, llm, askJSON, limit = 25) {
  const top = opps.slice(0, limit).map((o) => ({ id: o.id, title: o.title, funder: o.funder, description: (o.description || '').slice(0, 1500), format: o.format }));
  if (!top.length) return {};
  const res = await askJSON(llm, {
    task: 'match-score',
    prompt: `Score how well each grant fits this applicant's purpose, and estimate hours to a complete application.
Return a JSON array of {id, match (0-100), hours (number), reasons (1 or 2 short phrases)}.
Be strict: a generic program that merely allows the topic scores under 50.

Campaign brief:
${JSON.stringify({ purpose: brief.purpose, project: brief.project, entityType: brief.entityType, location: brief.location, amountSought: brief.amountSought }, null, 2)}

<<OPPORTUNITIES>>${JSON.stringify(top)}<<END OPPORTUNITIES>>`,
  });
  const out = {};
  for (const r of Array.isArray(res) ? res : res.items || []) {
    if (r?.id) out[r.id] = { llmMatch: clamp(Number(r.match) || 0), llmHours: Number(r.hours) || null, llmReasons: (r.reasons || []).slice(0, 2) };
  }
  return out;
}
