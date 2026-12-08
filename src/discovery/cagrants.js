// California Grants Portal open data (data.ca.gov, CKAN). Updated daily by the State Library.
// The resource id is looked up at run time, so a re-published dataset doesn't break the search.
import { httpJSON, parseMoney, parseDate, htmlToText } from './http.js';

const CKAN = 'https://data.ca.gov/api/3/action';
const DATASET = 'california-grants-portal';
let cachedResource = null;

export async function findResourceId(http = httpJSON) {
  if (cachedResource) return cachedResource;
  const res = await http(`${CKAN}/package_show?id=${DATASET}`);
  const resources = res.result?.resources || [];
  const pick = resources.find((r) => r.datastore_active) || resources.find((r) => /csv/i.test(r.format));
  if (!pick) throw new Error('California Grants Portal dataset has no searchable resource');
  cachedResource = pick.id;
  return cachedResource;
}

export async function searchCAGrants({ keyword, limit = 50 }, http = httpJSON) {
  const id = await findResourceId(http);
  // Most portal rows are closed, so filter by status on the server; otherwise the limit fills with closed grants.
  const filters = encodeURIComponent(JSON.stringify({ Status: ['active', 'forecasted'] }));
  const url = `${CKAN}/datastore_search?resource_id=${id}&limit=${limit}&q=${encodeURIComponent(keyword)}&filters=${filters}`;
  const res = await http(url);
  return (res.result?.records || []).filter((r) => !/closed/i.test(field(r, 'Status') || ''));
}

// Column names have varied over time; look them up loosely.
function field(rec, ...names) {
  const keys = Object.keys(rec);
  for (const n of names) {
    const k = keys.find((x) => x.toLowerCase().replace(/[^a-z]/g, '') === n.toLowerCase().replace(/[^a-z]/g, ''));
    if (k && rec[k] !== null && rec[k] !== '') return rec[k];
  }
  return null;
}

export function normalizeCAGrant(rec) {
  const amounts = String(field(rec, 'EstAmounts', 'EstimatedAmounts') || '');
  const range = amounts.match(/\$?([\d,.]+\s*[kKmM]?)\D+\$?([\d,.]+\s*[kKmM]?)/);
  const portalId = field(rec, 'PortalID', 'GrantID', '_id');
  return {
    source: 'ca-grants-portal',
    sourceId: String(portalId),
    url: field(rec, 'GrantURL', 'URL') || field(rec, 'ElecSubmission') || 'https://www.grants.ca.gov/',
    funder: field(rec, 'AgencyDept', 'Agency') || 'State of California',
    agencyCode: null,
    program: field(rec, 'Title'),
    number: null,
    title: field(rec, 'Title'),
    description: htmlToText([field(rec, 'Purpose'), field(rec, 'Description')].filter(Boolean).join('\n\n')),
    eligibilityText: [field(rec, 'ApplicantType'), field(rec, 'ApplicantTypeNotes')].filter(Boolean).join('. '),
    applicantTypes: [],
    awardFloor: range ? parseMoney(range[1]) : null,
    awardCeiling: range ? parseMoney(range[2]) : parseMoney(amounts),
    totalFunding: parseMoney(field(rec, 'EstAvailFunds', 'EstimatedAvailableFunds')),
    expectedAwards: Number(String(field(rec, 'EstAwards', 'EstimatedAwards') || '').replace(/\D/g, '')) || null,
    costSharing: matchRequired(field(rec, 'MatchingFunds')),
    openDate: parseDate(field(rec, 'OpenDate')),
    deadline: parseDate(field(rec, 'ApplicationDeadline', 'Deadline')),
    status: field(rec, 'Status'),
    geography: field(rec, 'Geography') || 'California',
    format: field(rec, 'ElecSubmission') ? 'Online application' : 'See funder page',
    categories: String(field(rec, 'Categories') || '').split(';').map((s) => s.trim()).filter(Boolean),
    fetchedAt: new Date().toISOString(),
  };
}

// MatchingFunds holds values such as "Not Required", "25%" or "Required".
function matchRequired(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (/not\s+required|^no\b|^none|^0\s*%/i.test(s)) return false;
  if (/\d|yes|required/i.test(s)) return true;
  return null;
}
