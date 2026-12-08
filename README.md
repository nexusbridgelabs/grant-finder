# Grant Finder (v1)

Turn a one-sentence funding goal into a ranked list of real grant opportunities, then draft, check and package the applications you choose. v1 stops at a **ready-to-submit package**: you submit through the funder's own system. Portal filling is planned for v2.

PRD: https://claude.ai/artifact/8XQALkyJtL2cHaSUmrymzX

## Run it

Needs Node.js 20 or newer and the Codex CLI signed in to your account.

```bash
npm install -g @openai/codex   # if you don't have it yet
codex login                    # signs in with your ChatGPT/Codex subscription
npm start                      # http://localhost:4317
```

No `npm install` is needed for Grant Finder itself: it has no dependencies.

On first open, click **Load the Grove and solar test campaigns**, check each campaign brief, then **Start campaign**.

### Settings (environment variables)

| Variable | Default | What it does |
| --- | --- | --- |
| `GF_PROVIDER` | `codex` | `codex` uses your Codex sign-in; `mock` runs offline with canned model answers |
| `GF_MODEL` | (Codex default) | Model name passed to `codex exec -m`. Leave empty to use the default in `~/.codex/config.toml` |
| `GF_CODEX_BIN` | `codex` | Path to the Codex CLI if it is not on your PATH |
| `GF_PORT` | `4317` | Local port (the server only listens on 127.0.0.1) |
| `GF_DATA_DIR` | `./data` | Where campaigns, the evidence vault and exported packages are stored |

PowerShell example: `$env:GF_MODEL="your-model"; npm start`. Offline demo: `npm run start:mock`.

## Using the app

- **Dashboard**: start a campaign from one sentence, see stats, upcoming deadlines and every campaign's progress (Brief, Search, Pick grants, Draft, Package).
- **Campaign**: three tabs. *Brief* to check and edit what the search uses (keywords as tags, funding categories and entity types as toggles). *Opportunities* to filter, search and sort the ranking, switch the entity type you're applying as, tune weights, open any grant for the full score breakdown, and tick grants to pursue. *Applications* for everything you're pursuing.
- **Applicants**: each applicant's evidence vault, with facts to confirm, writing samples and saved answers.
- **Application editor**: sections save as you type, each with a word meter and its style and fact flags; a readiness panel, one-click approval and the package downloads sit alongside.
- Works on phones (the sidebar becomes a menu) and follows your system's light or dark theme; switch it at the bottom of the sidebar.

The UI is plain JavaScript modules in `public/js` with no build step.

## How it works

1. **Campaign builder** (`src/campaign`): parses your sentence (applicant, entity type, location, project, keywords, Grants.gov categories), then the model refines it. You confirm the brief before anything runs.
2. **Discovery** (`src/discovery`): Grants.gov public API (`search2` + `fetchOpportunity`), the California Grants Portal open data (data.ca.gov), and any funder web page you paste in. Records are normalized, deduped, and past deadlines dropped.
3. **Eligibility and ranking** (`src/ranking`): eligibility is a hard gate with a stated reason. Factor scores (match, award size, ease, exclusivity, timing, relationship, strategic value) give a weighted score you can re-weight with sliders, plus expected dollars per hour of work. **Entity scenarios** show how many grants and dollars each entity type unlocks (individual, small business, fiscal sponsor, and so on).
4. **Evidence vault** (`src/vault`): facts, writing samples and approved answers per applicant. Drafts may cite only facts you have confirmed; editing a fact clears its confirmation.
5. **Drafting with the voice and clarity layer** (`src/drafting`):
   - style lint (deterministic, editable rules in `style-rules.js`): em dashes, stock phrases, repeated openers, flat rhythm, filler transitions, stacked hedges;
   - voice match: the model rewrites flagged passages to match your writing samples without changing facts;
   - fact check: every number must trace to a confirmed fact or the funder's text; vague claims and `[[GAP: ...]]` markers are flagged.
6. **AI rules per funder** (`src/ranking/aipolicy.js`): `allowed`, `disclose` (a draft disclosure is added for you to check) or `restricted` (assist-only: you write the narrative, the tool only checks it). NIH and NSF rules are pre-set **from memory and must be verified**; you can override any opportunity by hand.
7. **Review and package** (`src/review`, `src/export`): a checklist (eligibility, deadline, limits, gaps, unsupported numbers, disclosure, named approver) and an export folder with `application.html` (print to PDF), `application.md`, `portal-fields.txt` (copy-ready per field), `review-checklist.md` and `sources.md`.

## Tests

```bash
npm test
```

Tests run offline with the mock model and recorded API shapes.

## Known limits in v1

- Foundation coverage comes from pasted funder URLs; no paid database (Candid) yet, and 990-PF past-grant data is not used yet.
- Grants.gov detail is fetched for the first 30 hits per run to stay polite to the API.
- The California portal's column names are matched loosely; if the State changes them, CA results may come back thin. Check the search log.
- Codex subscription use has usage limits meant for personal use. Fine for one user; a multi-user product would need API keys.
