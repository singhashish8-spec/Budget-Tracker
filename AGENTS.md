# Budget Tracker contributor instructions

**Recording project history is part of every task, including discussion-only work.** Read [the history protocol](docs/history/README.md), [current status](docs/history/status.md), the latest session and relevant decisions before work. Apply this to humans, AI assistants and automation throughout this repository.

Open a dated session before changes. After each discussion, proposal, decision, attempt, error, bug, test and handoff, append a factual entry immediately. Include rationale, affected paths, evidence, unresolved risks and next action. Distinguish requests, proposals, completed work and verified results. Preserve earlier entries. Update status and related decisions before handoff. Never record private financial data, credentials or raw messages. Run the history check described in the protocol. If write access is unavailable, supply the entry at handoff and explicitly flag the missing write.

When the owner asks for an air update, publish compatible web changes to the original Budget Tracker app through the existing main-branch OTA workflow. Keep the original latest.json URL. Verify tests, the Actions result, public manifest and served ZIP checksum. If Pages lags the bot commit, check deployment after recording the release in history. Do not send download kits or create a separate app. Flag native-only functionality separately.

For Aurora work, apply [feature retention checks](docs/roadmap/aurora-retention.md). Preserve existing capabilities and roadmap commitments. Do not replace production behaviour with the preview.
