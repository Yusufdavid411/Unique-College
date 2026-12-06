# Repository instructions

## Start every session

- Read [PROJECT_HANDOFF.md](PROJECT_HANDOFF.md) before working. Read the relevant
  linked module docs and applicable nested instructions before editing those files.
- Treat current code, schema, Git and observed tests/provider state as evidence.
  Chat history and older docs are context, not proof of implementation/deployment.
- Keep the shared React/Express/Prisma/PostgreSQL architecture and portable storage.
  Preserve working functionality, scoped permissions and the current admission flow.
- Do not expose secrets, private account data, database URLs, exports or local
  machine paths in tracked documentation. Do not commit env files or private notes.
- Do not modify unrelated untracked development aids or local work.

## Before each push

- Review PROJECT_HANDOFF.md for accuracy against the staged changes and Git state.
- Update the handoff **in the same commit** whenever workflows, architecture, setup,
  deployment dependencies or verification status change. Include what actually ran,
  where it ran, results/skips/failures and remaining uncertainties; distinguish
  local checks, browser emulation, physical-device testing and live verification.
- Review staged diffs and links. Stage only intended files; never force-push or
  create/rename default branches merely to match stale instructions.
- Verify the remote/default branch and confirm the remote contains the pushed
  commit. A push is not proof a deployment is live. Avoid duplicate manual deploys.
- Never run fixture tests/migrations/seed against production without explicit
  authorization and an approved operational plan. Use isolated test databases.

## Video outputs

Unless David specifies another destination, save a verified copy of every completed
video generated/exported through Codex (including user-facing drafts/revisions) in
the user's shared Windows Documents > ChatGPT > Videos library before
reporting completion. Create it if needed; put only video files there. Keep scripts,
images, audio, subtitles, projects and caches elsewhere. Use clear non-overwriting
filenames, verify copies against originals, preserve source exports and tell David
the videos are in Documents > ChatGPT > Videos. This library path is an output
instruction, not a project setup dependency.
