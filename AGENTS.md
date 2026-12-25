# Agent instructions

Repository: dsh-pod
Maintainer: Michael Gasperini (Mikesoft)

Pod is an unofficial DeepSeek Harness plugin that adds a local studio of custom expert agents,
direct chats, private memory, routines and slash-command teams. The legacy `experts` tool name,
`/experts` command, `/api/dsh-experts` routes and `$DSH_HOME/storages/dsh-experts/` store id are
kept for compatibility and must not be renamed.

## Layout

- `index.js` - Host entry: tools, commands, routes and session integration.
- `lib/` - store, validation, delegation, AI draft generation, Gaze 3D lookup and subagent runtime.
- `client.js` - Pod page, team strip, chat rendering and locale dictionaries.
- `docs/DETAIL.md` - the single detailed user guide; keep README concise and link here.
- `scripts/check.mjs` - manifest, documentation, Gaze 3D pack and registration checks.
- `tests/` - `node:test` suite; new behavior needs a test.
- `.github/workflows/` - CI and trusted publishing; do not weaken checks or permissions.

## Commands

```sh
node scripts/check.mjs
node --test
```

`npm run validate` runs both. Requires Node.js 24; there are no dependencies and no build step.

## Constraints

- Keep changes focused; no drive-by refactors and no runtime dependencies.
- The Host has no built-in network client and imports only local files and `node:` built-ins in
  the checked server sources; keep it that way.
- Delegated experts always start through DSH's fresh `spawn` backend, never `fork`.
- Private memory belongs to direct expert chats only and must never reach team chats.
- Team and expert caps are fixed: 30 experts, 5 teams, 6 members per team.
- Public documentation, comments and commit messages are in English (US). No internal process
  narration in public files.
- Never commit real credentials, memory notes or session data; tests use synthetic data.
- Update `CHANGELOG.md` for user-facing changes. Releases are tag-driven; do not create tags or
  publish packages. Run the checks above before proposing a change.
