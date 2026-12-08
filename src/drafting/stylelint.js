// Pass 1 of the voice and clarity layer: deterministic style lint.
// Fixes what is safe to fix mechanically, flags the rest for the voice pass and the applicant.
import { PHRASES, TRANSITIONS, HEDGES, RULES_VERSION } from './style-rules.js';

const sentences = (p) => p.split(/(?<=[.!?])\s+(?=[A-Z"'(\d])/).filter((s) => s.trim());
const words = (s) => s.split(/\s+/).filter(Boolean);
const excerpt = (s, n = 90) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function lint(input) {
  const issues = [];
  let text = String(input ?? '');

  // Dashes: em dashes become commas; en dashes in number ranges become hyphens.
  const emCount = (text.match(/—|(?<=\w) ?-- ?(?=\w)/g) || []).length;
  if (emCount) {
    text = text.replace(/\s*(—|--)\s*/g, ', ');
    issues.push({ rule: 'em-dash', fixed: true, detail: `Replaced ${emCount} em dash${emCount > 1 ? 'es' : ''} with commas.` });
  }
  text = text.replace(/(\d)\s*–\s*(\d)/g, '$1-$2').replace(/\s*–\s*/g, ', ');

  // Emoji and decorative symbols.
  const emoji = text.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu);
  if (emoji) {
    text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?\s?/gu, '');
    issues.push({ rule: 'emoji', fixed: true, detail: `Removed ${emoji.length} emoji.` });
  }

  // Stock phrases.
  for (const [re, rep] of PHRASES) {
    const found = text.match(re);
    if (!found) continue;
    if (rep === null) {
      for (const f of new Set(found)) issues.push({ rule: 'stock-phrase', fixed: false, detail: `"${f}" reads as boilerplate; say what you mean plainly.` });
    } else {
      text = text.replace(re, rep);
      for (const f of new Set(found)) issues.push({ rule: 'stock-phrase', fixed: true, detail: `Removed or replaced "${f.trim()}".` });
    }
  }

  // Tidy punctuation left behind by removals, and recapitalize sentence starts.
  text = text
    .replace(/ {2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/,\s*\./g, '.')
    .replace(/(^|[.!?]\s+|\n\s*)([a-z])/g, (m, pre, c) => pre + c.toUpperCase());

  // Flags that need judgment.
  for (const para of text.split(/\n\s*\n/)) {
    const ss = sentences(para);
    const triplets = para.match(/\b[\w-]+(?: [\w-]+){0,2}, [\w-]+(?: [\w-]+){0,2},? and [\w-]+(?: [\w-]+){0,2}\b/g) || [];
    if (triplets.length >= 2) issues.push({ rule: 'rule-of-three', fixed: false, detail: `Several lists of three in one paragraph ("${excerpt(triplets[0], 50)}"); vary them or cut one.` });

    const openers = ss.map((s) => words(s)[0]?.replace(/[^\w]/g, '').toLowerCase());
    for (let i = 2; i < openers.length; i++) {
      if (openers[i] && openers[i] === openers[i - 1] && openers[i] === openers[i - 2]) {
        issues.push({ rule: 'repeated-opener', fixed: false, detail: `Three sentences in a row start with "${words(ss[i])[0]}".` });
        break;
      }
    }

    if (ss.length >= 5) {
      const lens = ss.map((s) => words(s).length);
      const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
      const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length);
      if (sd < 3.5) issues.push({ rule: 'flat-rhythm', fixed: false, detail: `Sentences are all about ${Math.round(mean)} words long; mix short and long ones.` });
    }

    for (const s of ss) {
      const t = TRANSITIONS.find((w) => s.startsWith(w + ',') || s.startsWith(w + ' '));
      if (t) issues.push({ rule: 'transition', fixed: false, detail: `"${t}" opening: "${excerpt(s, 60)}". Usually the sentence works without it.` });
      const h = HEDGES.filter((w) => s.toLowerCase().includes(w));
      if (h.length >= 2) issues.push({ rule: 'stacked-hedges', fixed: false, detail: `Stacked hedges (${h.join(', ')}): "${excerpt(s, 60)}".` });
      if (/!/.test(s)) issues.push({ rule: 'exclamation', fixed: false, detail: `Exclamation mark: "${excerpt(s, 60)}".` });
      if (words(s).length > 38) issues.push({ rule: 'long-sentence', fixed: false, detail: `${words(s).length}-word sentence: "${excerpt(s, 60)}". Split it.` });
    }
  }

  return { text: text.trim(), issues, rulesVersion: RULES_VERSION };
}

export function wordCount(text) {
  return words(String(text || '').replace(/\[\[GAP:[^\]]*\]\]/g, '')).length;
}
