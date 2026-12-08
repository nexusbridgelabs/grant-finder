// Deterministic style rules for the voice and clarity layer. Edit freely: this list is the
// house style. Each rule either fixes text automatically ("fix") or flags it for the
// voice pass and the applicant ("flag").
export const RULES_VERSION = '2026-12-08';

// Stock phrases that make writing read as boilerplate. [pattern, replacement or null to flag only]
export const PHRASES = [
  [/\bdelve(s|d)? into\b/gi, 'look$1 at'],
  [/\bdelving into\b/gi, 'looking at'],
  [/\bin today's (rapidly )?(evolving|changing|fast-paced|ever-changing) (world|landscape|environment)\b,?\s*/gi, ''],
  [/\bin an ever-changing (world|landscape)\b,?\s*/gi, ''],
  [/\bit is (important|worth|crucial) (to note|noting) that\s*/gi, ''],
  [/\bit should be noted that\s*/gi, ''],
  [/\bplays? a (crucial|pivotal|vital|key) role in\b/gi, 'matters for'],
  [/\b(rich )?tapestry of\b/gi, 'mix of'],
  [/\bserves as a testament to\b/gi, 'shows'],
  [/\bstands as a testament to\b/gi, 'shows'],
  [/\ba testament to\b/gi, 'proof of'],
  [/\bnavigat(e|ing) the complexities of\b/gi, 'handl$1'],
  [/\bin the realm of\b/gi, 'in'],
  [/\bunlock(s|ing)? the (full )?potential of\b/gi, 'help$1'],
  [/\bleverag(e|es|ed|ing)\b/gi, null],
  [/\bseamless(ly)?\b/gi, null],
  [/\brobust\b/gi, null],
  [/\bholistic(ally)?\b/gi, null],
  [/\bsynerg(y|ies|istic)\b/gi, null],
  [/\bempower(s|ing|ment)?\b/gi, null],
  [/\btransformative\b/gi, null],
  [/\bcutting-edge\b/gi, null],
  [/\bgame-?changer\b/gi, null],
  [/\bfoster(s|ing|ed)?\b/gi, null],
  [/\bembark(s|ed|ing)? on\b/gi, null],
  [/\bmyriad\b/gi, null],
  [/\bplethora\b/gi, null],
  [/\bin conclusion\b,?\s*/gi, ''],
  [/\bultimately\b,?\s*/gi, ''],
  [/\bnot only\b[^.]{3,80}\bbut also\b/gi, null],
];

// Sentence openers that pile up in machine-written text.
export const TRANSITIONS = ['Moreover', 'Furthermore', 'Additionally', 'In addition', 'Notably', 'Importantly', 'Consequently', 'Overall'];

// Hedges that weaken a claim when stacked.
export const HEDGES = ['potentially', 'arguably', 'somewhat', 'relatively', 'fairly', 'perhaps', 'may help to', 'could potentially'];
