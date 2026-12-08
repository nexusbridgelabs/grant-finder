// Applicant profile and evidence vault. Drafts may only cite facts the applicant has confirmed.
import { Store } from '../store.js';

export function newProfile({ name, entityType = null, location = {} }) {
  return {
    id: Store.id('prof'),
    name,
    entityType,
    location,
    facts: [],
    samples: [],
    library: [],
    createdAt: new Date().toISOString(),
  };
}

export function addFact(profile, { label, value, source = 'entered by applicant', confirmedBy = null }) {
  const fact = {
    id: Store.id('fact'),
    label: String(label).trim(),
    value: String(value).trim(),
    source,
    confirmed: Boolean(confirmedBy),
    confirmedBy,
    confirmedAt: confirmedBy ? new Date().toISOString() : null,
  };
  profile.facts.push(fact);
  return fact;
}

export function confirmFact(profile, factId, confirmedBy) {
  const f = profile.facts.find((x) => x.id === factId);
  if (!f) throw Object.assign(new Error('Fact not found'), { status: 404 });
  Object.assign(f, { confirmed: true, confirmedBy, confirmedAt: new Date().toISOString() });
  return f;
}

export function confirmedFacts(profile) {
  return (profile?.facts || []).filter((f) => f.confirmed);
}

export function addSample(profile, { title, text }) {
  const s = { id: Store.id('sample'), title: title || 'Writing sample', text: String(text) };
  profile.samples.push(s);
  return s;
}

export function addLibraryAnswer(profile, { question, answer }) {
  const a = { id: Store.id('lib'), question, answer, approved: true };
  profile.library.push(a);
  return a;
}
