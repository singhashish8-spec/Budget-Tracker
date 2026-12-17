# `docs/history/`

The append-only record of what happened, in order. Two rules distinguish it
from `roadmap/` and `features/`:

- **`sessions/*.md` and `findings.md` are never edited after the fact.** If
  something written here turns out to be wrong, it's corrected in a *new*
  entry that says so and links back — not by rewriting the old one.
- **`status.md` is the one exception** — it's overwritten every session. It's
  the only file in this folder that isn't a historical record.

## Files

- **`status.md`** — where things stand right now. Start here.
- **`findings.md`** — cross-session findings: bugs whose root cause mattered
  beyond the fix, lessons that changed the plan, misdiagnoses worth
  remembering. Not every session produces one.
- **`sessions/`** — one file per work session. Sessions before 2026-08-15
  were **backfilled** from the full git/PR history (see the note at the top
  of `sessions/2026-07-14-session-01.md` for how that backfill was done and
  its limits) rather than written live; sessions from 2026-08-15 onward are
  written contemporaneously, before moving to the next piece of work.

## Mandatory workflow from session 15

1. Read status, the latest session, relevant findings and decisions. Create the next YYYY-MM-DD-session-NN.md using local project date in India. Use a unique suffix for concurrent branches. Label reconstructed material and gaps.
2. Append a numbered entry immediately after each meaningful step, discussion, idea, decision, development change, error, bug, experiment, test or release. Include discussion-only work. Use actual dates or times when known. Record the request, rationale, alternatives, affected files, observed versus expected results, action, outcome, open risks and next owner as relevant. Summarise facts without private messages, personal records, receipts, tokens or raw logs. Use synthetic examples.
3. For defects keep a stable ID, severity, affected build, reproduction, expected and observed behaviour, cause if known, fix and regression evidence. Link follow-ups. Never silently mark something resolved. Add reusable lessons to findings and durable choices to the decision log.
4. Append to the current session only. After handoff use a new session for corrections, linking the old one. Update status with current build, what changed, limitations and next work. Include commit, PR and release references when available. Generated publication commits should be traced in the initiating release session.
5. Before review, stage intended changes and run `python3 scripts/check-history.py HEAD` against the index. CI checks PRs and pushes to main. The check requires added session content and guards prior text. Reviewers must verify accuracy, completeness, chronology and status. A local check cannot observe unrecorded conversations or enforce remote branch rules.

### Entry template

## Step NN · Date · Topic

- Request or finding and rationale
- Action, paths and evidence
- Result, open work and owner
