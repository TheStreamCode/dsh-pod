# Contributing to Pod

Thanks for helping improve Pod. Bug reports, compatibility updates and focused fixes to the expert studio, direct chats, delegation, memory, routines or portrait handling are welcome.

## Scope

Pod is a local studio of custom expert agents and teams for DeepSeek Harness. Changes should preserve that scope and its compatibility surface:

- keep the existing `experts` and `expert_delegate` tools, the `expert_memory` tool, the `/experts` command, the `/api/dsh-experts` route prefix, the `dsh-experts` bundle id and the `$DSH_HOME/storages/dsh-experts/` store path; existing installs and historical chats depend on them;
- no runtime dependencies or build step, and no built-in network client: chats and AI draft generation go through DSH's native model services (`ctx.llm`, native agents, subagents and Agent Teams);
- native DSH sessions, Agent Teams and subagents own conversations, tasks, messaging and completion. Experts run as native fresh `spawn` children and must never receive the root chat transcript, root-only guide or direct-chat memory notes;
- private memory belongs to direct expert chats only, is never injected into team chats and is never returned by the model-facing `experts` tool. AI drafts are returned to the editor and saved only when the user confirms;
- routines stay opt-in through DSH's native schedule service and only fire while DSH is running; the plugin never creates routines on its own;
- all `/api/dsh-experts` routes accept only the authenticated owner principal; no new session event types, no private DOM selectors, no remote image fetches and no telemetry;
- Gaze 3D portraits are the bundled CC0 DiceBear pack in `assets/gaze-3d/`; its source and license are recorded in `assets/gaze-3d/manifest.json`. Keep the pack and the cover artwork intact.

Portrait validation, model selection, delegation behaviour, message rendering, the team dock, accessibility, documentation and tests are in scope. Do not add automatic memory extraction, forked expert histories, non-owner routes, duplicate persistence of native DSH sessions or automatic draft or routine creation.

## Development

Use Node.js 24. There is nothing to install.

```sh
node scripts/check.mjs
node --test
```

`npm run validate` runs both. The checks cover the manifest, package contents, syntax, docs, Pod invariants, asset manifest and workflows. The tests use temporary directories and synthetic experts, teams, memory notes and routine prompts with mocked DSH services. They do not call the network, do not reinstall the package from npm and do not run a live model round-trip. Please also check UI or runtime changes in a real DSH client, with the DSH version, operating system and window size in the pull request.

The Host is plain Node ESM with no dependencies. The client is one plain browser module loaded through `window.__ModuleLoader__`; it must not import `@deepseek-ai/*` packages directly. DSH `0.3.0-rc.4` is the API target; verify hooks, slots and service names against the installed documentation before changing them.

## Pull requests

- Open an issue before larger behaviour, routing or roster-model changes.
- Keep a pull request focused on one concern.
- Update `CHANGELOG.md` for user-facing changes.
- Never include real expert instructions, memory notes, chat transcripts, routine prompts, workspace paths, credentials or private screenshots in issues, logs, screenshots or commits; use synthetic examples.
- Do not weaken tests or validation to make a change pass.

## Releases

Releases are made from `main`. Update the package version and `CHANGELOG.md`, run `npm run validate`, commit, push, then push the matching `vX.Y.Z` tag. A pushed tag runs `.github/workflows/publish.yml`, which validates the tagged tree and publishes the package to npm through GitHub Actions OIDC trusted publishing. No npm token is stored in the repository. Configure the package's trusted publisher for workflow `publish.yml` in repository `TheStreamCode/dsh-pod`; use `npm trust github` or the package settings on npmjs.com if the workflow filename changes. Never move a published tag or reuse a published version. After npm accepts the version, create the GitHub release. DSH users installed from npm get the new version through the built-in **Versions** section.

## License

By contributing code or documentation, you agree that your contributions are licensed under the [MIT License](LICENSE).
