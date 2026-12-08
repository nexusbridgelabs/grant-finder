// Discovery: run a campaign's searches across sources, normalize, dedupe and store.
import crypto from 'node:crypto';
import { searchGrantsGov, fetchGrantsGovDetail, normalizeGrantsGov } from './grantsgov.js';
import { searchCAGrants, normalizeCAGrant } from './cagrants.js';
import { httpText, htmlToText, parseMoney, parseDate } from './http.js';
import { askJSON } from '../llm/adapter.js';

export function opportunityId(o) {
  return 'opp_' + crypto.createHash('sha1').update(`${o.source}:${o.sourceId}`).digest('hex').slice(0, 12);
}

const normTitle = (t = '') => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function dedupe(opps) {
  const seen = new Map();
  for (const o of opps) {
    const key = o.number ? `num:${o.number}` : `title:${normTitle(o.title)}`;
    const prev = seen.get(key);
    // Keep the record with more detail.
    if (!prev || (o.description?.length || 0) > (prev.description?.length || 0)) seen.set(key, o);
  }
  return [...seen.values()];
}

// Build 3 to 5 search phrases from the brief, broad to narrow.
export function searchQueries(brief) {
  const kw = brief.keywords || [];
  const phrases = kw.filter((k) => k.includes(' '));
  const singles = kw.filter((k) => !k.includes(' '));
  const qs = [...phrases.slice(0, 4)];
  if (singles.length) qs.push(singles.slice(0, 3).join(' '));
  return [...new Set(qs.length ? qs : [brief.project || brief.purpose])].slice(0, 5);
}

export async function discover(brief, { sources = ['grants.gov', 'ca-grants-portal'], detailLimit = 30, log = () => {}, deps = {} } = {}) {
  const gg = deps.searchGrantsGov || searchGrantsGov;
  const ggDetail = deps.fetchGrantsGovDetail || fetchGrantsGovDetail;
  const ca = deps.searchCAGrants || searchCAGrants;
  const queries = searchQueries(brief);
  const results = [];
  const errors = [];

  if (sources.includes('grants.gov')) {
    const hits = new Map();
    for (const q of queries) {
      try {
        const found = await gg({ keyword: q, fundingCategories: brief.fundingCategories || [] });
        log(`Grants.gov "${q}": ${found.length} hits`);
        found.forEach((h) => hits.set(String(h.id), h));
      } catch (err) { errors.push(`Grants.gov "${q}": ${err.message}`); }
    }
    let n = 0;
    for (const hit of hits.values()) {
      let detail = null;
      if (n++ < detailLimit) {
        try { detail = await ggDetail(hit.id); } catch (err) { errors.push(`Grants.gov detail ${hit.id}: ${err.message}`); }
      }
      results.push(normalizeGrantsGov(hit, detail));
    }
  }

  const inCA = !brief.location?.state || /^(CA|California)$/i.test(brief.location.state);
  if (sources.includes('ca-grants-portal') && inCA) {
    for (const q of queries) {
      try {
        const recs = await ca({ keyword: q });
        log(`CA Grants Portal "${q}": ${recs.length} hits`);
        recs.forEach((r) => results.push(normalizeCAGrant(r)));
      } catch (err) { errors.push(`CA Grants Portal "${q}": ${err.message}`); }
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const open = dedupe(results).filter((o) => !o.deadline || o.deadline >= today);
  return { opportunities: open.map((o) => ({ ...o, id: opportunityId(o) })), queries, errors };
}

// Add a single opportunity from a funder's web page (foundations, corporate programs, local calls).
export async function opportunityFromUrl(url, llm, http = httpText) {
  const text = htmlToText(await http(url)).slice(0, 20000);
  let x = {};
  if (llm) {
    x = await askJSON(llm, {
      task: 'extract-opportunity',
      prompt: `Extract the grant opportunity described on this web page. Return JSON with keys:
title, funder, description (2 to 5 sentences, from the page only), eligibilityText (who can apply, quoted or closely paraphrased),
awardFloor, awardCeiling, totalFunding, expectedAwards (numbers or null), deadline (YYYY-MM-DD or null if rolling or not stated),
format (for example "Letter of inquiry", "Online form", "Full proposal"), geography, inviteOnly (true if the funder does not accept unsolicited applications).
Use null for anything the page does not state. Do not guess.

URL: ${url}
PAGE TEXT:
${text}`,
    });
  }
  const o = {
    source: 'web',
    sourceId: url,
    url,
    funder: x.funder || new URL(url).hostname,
    agencyCode: null,
    program: x.title || null,
    number: null,
    title: x.title || new URL(url).hostname,
    description: x.description || text.slice(0, 1200),
    eligibilityText: x.eligibilityText || '',
    applicantTypes: [],
    awardFloor: parseMoney(x.awardFloor),
    awardCeiling: parseMoney(x.awardCeiling),
    totalFunding: parseMoney(x.totalFunding),
    expectedAwards: Number(x.expectedAwards) || null,
    costSharing: null,
    openDate: null,
    deadline: parseDate(x.deadline),
    status: x.inviteOnly ? 'invitation only' : 'open',
    inviteOnly: Boolean(x.inviteOnly),
    geography: x.geography || null,
    format: x.format || 'See funder page',
    categories: [],
    fetchedAt: new Date().toISOString(),
  };
  return { ...o, id: opportunityId(o) };
}
