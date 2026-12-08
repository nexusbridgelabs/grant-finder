// Grants.gov public API (no key needed).
//   search2:          POST https://api.grants.gov/v1/api/search2
//   fetchOpportunity: POST https://api.grants.gov/v1/api/fetchOpportunity
// Docs: https://www.grants.gov/api/common/search2 and https://grants.gov/api/common/fetchopportunity
import { httpJSON, htmlToText, parseMoney, parseDate } from './http.js';

const BASE = 'https://api.grants.gov/v1/api';

export async function searchGrantsGov({ keyword, fundingCategories = [], eligibilities = [], rows = 25 }, http = httpJSON) {
  const body = { keyword, oppStatuses: 'forecasted|posted', rows };
  if (fundingCategories.length) body.fundingCategories = fundingCategories.join('|');
  if (eligibilities.length) body.eligibilities = eligibilities.join('|');
  const res = await http(`${BASE}/search2`, { method: 'POST', body });
  if (res.errorcode && res.errorcode !== 0) throw new Error(`Grants.gov search error: ${res.msg}`);
  return res.data?.oppHits || [];
}

export async function fetchGrantsGovDetail(id, http = httpJSON) {
  const res = await http(`${BASE}/fetchOpportunity`, { method: 'POST', body: { opportunityId: Number(id) } });
  if (res.errorcode && res.errorcode !== 0) throw new Error(`Grants.gov fetch error: ${res.msg}`);
  return res.data;
}

// Turn a search hit (and its detail record, when fetched) into the common opportunity shape.
export function normalizeGrantsGov(hit, detail) {
  const syn = detail?.synopsis || {};
  const fc = detail?.forecast || {};
  const src = Object.keys(syn).length ? syn : fc;
  const applicantTypes = (src.applicantTypes || []).map((a) => ({ code: String(a.id).padStart(2, '0'), label: a.description }));
  const description = htmlToText(src.synopsisDesc || src.forecastDesc || '');
  const eligText = htmlToText(src.applicantEligibilityDesc || '');
  return {
    source: 'grants.gov',
    sourceId: String(hit.id),
    url: `https://www.grants.gov/search-results-detail/${hit.id}`,
    funder: hit.agencyName || hit.agency || src.agencyName || hit.agencyCode,
    agencyCode: hit.agencyCode || detail?.owningAgencyCode || null,
    program: (hit.cfdaList || hit.alnist || []).join(', ') || null,
    number: hit.number || detail?.opportunityNumber || null,
    title: hit.title || detail?.opportunityTitle,
    description,
    eligibilityText: eligText,
    applicantTypes,
    awardFloor: parseMoney(src.awardFloor),
    awardCeiling: parseMoney(src.awardCeiling),
    totalFunding: parseMoney(src.estimatedFunding),
    expectedAwards: Number(src.numberOfAwards || src.expectedNumberOfAwards) || null,
    costSharing: src.costSharing ?? null,
    openDate: parseDate(hit.openDate),
    deadline: parseDate(hit.closeDate || src.responseDate || src.responseDateStr || detail?.originalDueDate),
    status: hit.oppStatus || null,
    geography: 'National (US)',
    format: 'Federal application (Grants.gov workspace)',
    categories: (src.fundingActivityCategories || []).map((c) => c.description),
    fetchedAt: new Date().toISOString(),
  };
}
