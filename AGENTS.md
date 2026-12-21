# Working on the newsroom

Read [HANDOFF.md](HANDOFF.md) first for the latest state and [README.md](README.md) for setup. Inspect the working tree, recent commits, and tags before editing. Use the current checkout as the source of truth if a note has gone stale.

## User preferences

- The audience is a Persian-speaking internal editorial team. Prioritize a polished RTL desktop and laptop experience, legible Persian text, and safe editing. Preserve original foreign-language headlines and proper direction for English and URLs.
- Keep the shared application shell reusable. News is a self-contained monitoring tool for a separate News team. Prioritize the nine-source newswire and a simple creation modal. Editorial management lives in another application. Leave unrelated modules unchanged unless requested.
- Respect the requested phase. For thoughts or planning only, leave the code and Git history untouched. For implementation, finish and verify the change. Keep user updates concise.
- Do not add an automatic AI label, badge, caption or watermark beside generated images. Captions and alternative text belong to the editor.

## End of a meaningful implementation run

1. Verify the change. Run relevant tests from the root. For cross-stack changes use `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`. See README for the demo database and Chrome requirements.
2. Update HANDOFF.md when behavior, project state, verification, or remaining work changes. Keep it current and compact. Put durable operating instructions in README and standing preferences here.
3. Choose the version and a short English description yourself. Use `v0-significant.major.minor-few-descriptive-words` with lowercase hyphenated words. Increment significant for a major milestone, major for a substantial feature, minor for a fix or small change. Reset lower places to zero. Check existing local tags first.
4. Review `git status --short --branch`, the diff, and exactly what will be staged. Stage only relevant changes. Preserve unrelated user edits. Never stage private env files, credentials, generated output, database contents, review artifacts, or test traces. Check `git diff --cached --check`.
5. Commit locally with the version name as the subject and a brief summary as the body. Create a matching annotated local tag. Verify HEAD and the tag resolve to the same commit. Do not push commits or tags unless explicitly requested. Skip empty commits, unfinished changes that cannot be safely checkpointed, and purely conversational runs.
6. Report the local version, verification, and any limitations. Mention any work deliberately left uncommitted.

## Operational care

- Keep the backend key in private `apps/api/.env`. Never print keys or put secrets in client bundles, logs, prompts, docs or examples. Use the fixture provider for repeatable tests. Live generations can incur charges.
- Keep host-specific LAN settings in the private root `.env`. Run tests against demo data. Avoid resetting or deleting existing databases or volumes.
- Read `ai-llm-howto.md` before changing the provider integration. Preserve both ordinary JSON and streamed responses. Keep the Tiptap editor lifecycle guards.
