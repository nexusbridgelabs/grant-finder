import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePurpose } from '../src/campaign/builder.js';
import { normalizeGrantsGov } from '../src/discovery/grantsgov.js';
import { normalizeCAGrant } from '../src/discovery/cagrants.js';
import { dedupe, searchQueries } from '../src/discovery/index.js';
import { checkEligibility } from '../src/ranking/eligibility.js';
import { rank, scenarioSummary } from '../src/ranking/score.js';
import { aiPolicyFor } from '../src/ranking/aipolicy.js';
import { lint } from '../src/drafting/stylelint.js';
import { factCheck } from '../src/drafting/factcheck.js';
import { extractJSON } from '../src/llm/adapter.js';
import { parseMoney, parseDate } from '../src/discovery/http.js';
import { ggHits, ggDetails, caRecords } from './fixtures.js';

test('campaign builder reads the Grove purpose', () => {
  const b = parsePurpose('grants to fund a robotics course at a charter school called the Grove in Redlands, CA');
  assert.equal(b.applicantName, 'The Grove');
  assert.equal(b.entityType, 'charter_school');
  assert.equal(b.location.city, 'Redlands');
  assert.equal(b.location.state, 'CA');
  assert.equal(b.mode, 'project');
  assert.equal(b.project, 'robotics course');
  assert.ok(b.keywords.includes('robotics'));
  assert.ok(b.keywords.includes('STEM education'));
  assert.ok(!b.keywords.includes('grove') && !b.keywords.includes('redlands'));
  assert.ok(b.fundingCategories.includes('ED'));
  assert.deepEqual(b.entityScenarios, ['charter_school', 'nonprofit_501c3']);
  assert.ok(b.followUpQuestions.length > 0 && b.followUpQuestions.length <= 5);
});

test('campaign builder treats an open-ended purpose as exploration with entity scenarios', () => {
  const b = parsePurpose('grants to fund solar projects, development and testing');
  assert.equal(b.mode, 'explore');
  assert.equal(b.entityType, null);
  assert.deepEqual(b.entityScenarios, ['individual', 'small_business', 'fiscal_sponsor']);
  assert.ok(b.fundingCategories.includes('EN'));
  assert.ok(b.keywords.includes('photovoltaic'));
  assert.ok(searchQueries(b).length >= 2);
});

test('money and date parsing', () => {
  assert.equal(parseMoney('$1,500,000'), 1500000);
  assert.equal(parseMoney('Up to $50k'), 50000);
  assert.equal(parseMoney('2.5 million'), 2500000);
  assert.equal(parseMoney(''), null);
  assert.equal(parseDate('03/15/2027'), '2027-03-15');
  assert.equal(parseDate('2027-04-30 23:59:00'), '2027-04-30');
});

test('Grants.gov and CA records normalize to one shape', () => {
  const g = normalizeGrantsGov(ggHits[0], ggDetails[350001]);
  assert.equal(g.awardCeiling, 250000);
  assert.equal(g.expectedAwards, 25);
  assert.equal(g.deadline, '2099-03-15');
  assert.deepEqual(g.applicantTypes.map((a) => a.code), ['05', '12']);
  assert.match(g.description, /charter schools/);
  const c = normalizeCAGrant(caRecords[0]);
  assert.equal(c.awardFloor, 50000);
  assert.equal(c.awardCeiling, 500000);
  assert.equal(c.totalFunding, 4000000);
  assert.equal(c.deadline, '2099-04-30');
  assert.match(c.eligibilityText, /Business/);
});

test('dedupe keeps the richer record', () => {
  const a = { number: 'X-1', title: 'A', description: 'short' };
  const b = { number: 'X-1', title: 'A', description: 'a much longer description' };
  assert.deepEqual(dedupe([a, b]), [b]);
});

test('eligibility gate uses codes, free text and explains itself', () => {
  const school = normalizeGrantsGov(ggHits[0], ggDetails[350001]);
  const sbir = normalizeGrantsGov(ggHits[1], ggDetails[350002]);
  assert.equal(checkEligibility(school, 'charter_school').status, 'eligible');
  assert.equal(checkEligibility(sbir, 'individual').status, 'not_eligible');
  assert.equal(checkEligibility(sbir, 'small_business').status, 'eligible');
  const ca = normalizeCAGrant(caRecords[0]);
  assert.equal(checkEligibility(ca, 'small_business', { location: { state: 'CA' } }).status, 'eligible');
  assert.equal(checkEligibility(ca, 'individual', { location: { state: 'CA' } }).status, 'not_eligible');
  assert.equal(checkEligibility(ca, 'small_business', { location: { state: 'AZ' } }).status, 'not_eligible');
  assert.ok(checkEligibility(sbir, 'individual').reason.length > 10);
  assert.equal(checkEligibility({ inviteOnly: true }, 'nonprofit_501c3').status, 'not_eligible');
});

test('ranking puts eligible, well-matched grants first and scenarios show what an entity unlocks', () => {
  const brief = parsePurpose('grants to fund solar projects, development and testing');
  brief.location.state = 'CA';
  const opps = [normalizeGrantsGov(ggHits[0], ggDetails[350001]), normalizeGrantsGov(ggHits[1], ggDetails[350002]), normalizeCAGrant(caRecords[0])].map((o, i) => ({ ...o, id: `o${i}` }));
  const asBiz = rank(opps, brief, { scenario: 'small_business' });
  assert.equal(asBiz[0].eligibility.status, 'eligible');
  assert.ok(['o1', 'o2'].includes(asBiz[0].oppId), 'a solar grant ranks first');
  assert.ok(asBiz[0].composite > asBiz.at(-1).composite);
  for (const r of asBiz) {
    assert.ok(r.reasons.length >= 1);
    for (const v of Object.values(r.factors)) assert.ok(v >= 0 && v <= 100);
  }
  const sums = scenarioSummary(opps, brief);
  assert.ok(sums.small_business.eligible > sums.individual.eligible);
  assert.ok(sums.small_business.likelyDollars > 0);
});

test('AI policy: NIH restricted, NSF disclose, default allowed, override wins', () => {
  assert.equal(aiPolicyFor({ agencyCode: 'HHS-NIH11', funder: 'National Institutes of Health' }).level, 'restricted');
  assert.equal(aiPolicyFor({ agencyCode: 'NSF', funder: 'National Science Foundation' }).level, 'disclose');
  assert.equal(aiPolicyFor({ agencyCode: 'ED', funder: 'Department of Education' }).level, 'allowed');
  assert.equal(aiPolicyFor({ agencyCode: 'HHS-NIH11', aiPolicyOverride: 'allowed' }).level, 'allowed');
});

test('style lint fixes em dashes and stock phrases and flags the rest', () => {
  const r = lint("In today's rapidly evolving landscape, we delve into robotics — a robust field. It is important to note that students learn. Moreover, we leverage partnerships!");
  assert.ok(!r.text.includes('—'));
  assert.ok(!/delve/i.test(r.text));
  assert.ok(!/important to note/i.test(r.text));
  assert.match(r.text, /^We look at robotics, a robust field\./);
  const rules = r.issues.map((i) => i.rule);
  assert.ok(rules.includes('em-dash'));
  assert.ok(r.issues.some((i) => i.rule === 'stock-phrase' && !i.fixed && /robust/.test(i.detail)));
  assert.ok(rules.includes('transition'));
  assert.ok(rules.includes('exclamation'));
  assert.equal(lint('Grades 9–12 are served.').text, 'Grades 9-12 are served.');
});

test('fact check flags numbers not in the vault, vague claims and gaps', () => {
  const facts = [{ label: 'Students served', value: '112 students in grades 9 to 12' }, { label: 'Budget', value: '$48,500' }];
  const issues = factCheck('We serve 112 students. The course costs $48,500 and reaches 300 families. Many students benefit. [[GAP: teacher credentials]]', { facts });
  const unsupported = issues.filter((i) => i.rule === 'unsupported-number');
  assert.equal(unsupported.length, 1);
  assert.match(unsupported[0].detail, /300/);
  assert.ok(issues.some((i) => i.rule === 'vague-claim'));
  assert.ok(issues.some((i) => i.rule === 'gap' && /teacher credentials/.test(i.detail)));
});

test('extractJSON tolerates fences and chatter', () => {
  assert.deepEqual(extractJSON('Sure!\n```json\n{"a": [1, "}"]}\n```'), { a: [1, '}'] });
  assert.deepEqual(extractJSON('Here: [{"id":"x"}] done'), [{ id: 'x' }]);
  assert.throws(() => extractJSON('no json here'));
});
