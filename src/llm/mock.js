// Offline stand-in for a real model. It returns predictable answers so the whole
// pipeline can be tested without network access or a Codex sign-in.
export class MockProvider {
  constructor() { this.name = 'mock'; this.calls = []; }

  async complete(prompt, { task = 'task' } = {}) {
    this.calls.push({ task, prompt });
    const block = (tag) => {
      const m = prompt.match(new RegExp(`<<${tag}>>([\\s\\S]*?)<<END ${tag}>>`));
      return m ? JSON.parse(m[1]) : null;
    };

    switch (task) {
      case 'campaign-brief':
        // Return nothing new: the builder's own parsing supplies the fields.
        return '{}';
      case 'match-score': {
        const items = block('OPPORTUNITIES') || [];
        return JSON.stringify(items.map((o) => ({ id: o.id, match: 60, hours: null, reasons: ['Mock score'] })));
      }
      case 'extract-opportunity':
        return JSON.stringify({ title: 'Opportunity from web page', funder: 'Unknown funder', description: prompt.slice(-400) });
      case 'draft': {
        const sections = block('SECTIONS') || [];
        const facts = block('FACTS') || [];
        return JSON.stringify({
          sections: sections.map((s) => ({
            heading: s.heading,
            text: facts.length
              ? facts.slice(0, 3).map((f) => `${f.label}: ${f.value}.`).join(' ')
              : '[[GAP: add the facts this section needs]]',
            citedFactIds: facts.slice(0, 3).map((f) => f.id),
            gaps: facts.length ? [] : ['No confirmed facts in the vault yet'],
          })),
        });
      }
      case 'voice': {
        const input = block('TEXT');
        return JSON.stringify({ text: input?.text ?? '' });
      }
      default:
        return '{}';
    }
  }
}
