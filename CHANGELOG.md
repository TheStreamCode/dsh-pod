# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses [Semantic Versioning](https://semver.org/).

## [1.5.1] - 2026-12-29

### Changed

- `dsh.client.inject` now explicitly includes `@deepseek-ai/dsh-client-ui-workspace`, the package that provides the `uiWorkspace` service the client consumes.
- Removed the unnecessary `dsh.client.immediately` stage-one prefetch so the client bundle can run under DSH script isolation.
- Added `AGENTS.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `TRADEMARKS.md` and `.editorconfig` to the npm package, so `npm run validate` passes from the unpacked tarball.

## [1.5.0] - 2026-12-28

### Fixed

- Direct expert chats resolve DSH `0.4` workspace environments instead of the removed `Workspace.path`: a new chat starts in the selected workspace's main directory and attaches by workspace id, including multi-folder environments, secondary-folder directories and workspaces sharing a directory.
- `@` team and expert mentions wait for the optional `inputTriggers` service through Cordis injection, so they register even when the service activates after Pod.

### Changed

- DSH `0.4.0-rc.1` compatibility: `engines.dsh` is now `^0.4.0-rc.1`. CI workflows use `actions/checkout@v7` and `actions/setup-node@v7`.

## [1.4.3] - 2026-12-20

### Changed

- The README link to the Abyssal Whale theme now points to its scoped npm package (`@thestreamcode/dsh-abyssal-whale`).

## [1.4.2] - 2026-12-20

### Fixed

- Direct expert chats reject team activation, team slash commands and delegation. A direct notebook no longer replaces its persona with the team guide.
- Expert and avatar saves merge onto the latest stored entry, so a memory note written during a slow save is kept; concurrent creates keep expert handles and team commands unique.
- Team saves merge only the fields a request carries, so an owner form and a lead `experts` tool save of the same team no longer overwrite each other. Members and the leader are revalidated inside the transaction, and deleting an expert that a concurrently saved team now references is rejected.
- Stored session assignments are validated on load. A malformed assignment is quarantined instead of failing native agent creation, disposed direct-chat handles are released, and plugin unload awaits their teardown.
- The lead-facing `experts` tool no longer returns private memory notes in expert list or save results.
- SVG avatars reject external CSS `url()` and `@import` references, including escape-obfuscated forms such as `@\69 mport` and `url(\68 ttps://…)`, and stored avatar extensions are restricted to the supported image types.

## [1.4.1] - 2026-12-20

### Fixed

- Aligned the remaining detail-guide and model-routing wording with the selected team leader: replies are synthesized by that leader, and delegated experts without a pin follow the team leader's current model.

## [1.4.0] - 2026-12-20

### Changed

- A team now holds at most six experts: five specialists plus one leader, director or reviewer. The team editor states the structure and keeps the leader selection.
- The Pod library now has fixed caps of 30 experts and 5 teams. Experts can be reused across teams, so five teams of six can share fewer than 30 experts.
- The dashboard shows `used/limit` counters and disables **New expert** or **New team** at the cap. Libraries from an earlier version that already exceed a cap stay readable and editable; creating new entries is blocked until deletions bring the count below the cap.

## [1.3.0] - 2026-12-20

### Added

- Teams now have a chosen leader: pick any team member with the **Leader** radio control in the team editor. The selected expert answers plain team-chat messages with its working instructions and can consult other members with `expert_delegate` before replying.
- The leader is marked with a simple crown badge and name on replies, in the active-team dock and on the Pod dashboard.
- A chat can consult multiple members sequentially, with one active expert at a time.

### Changed

- Replaced the fixed one-distinct-expert-per-chat rule with the one-active-expert rule. Wait for the active expert to finish before consulting another; reuse the same teammate for follow-ups.

## [1.2.0] - 2026-12-20

### Added

- The active team dock now shows **Team leader: Lead agent**. The native DSH lead remains the default responder for plain team-chat messages, while mentioning an expert with `@handle` still asks that expert directly.
- Native lead replies in a team chat carry a persistent **Team leader · Lead agent** badge, with a tooltip explaining that it is the main DSH agent and how to address an expert directly.

## [1.1.0] - 2026-12-20

### Added

- The `@` picker now has a **Teams** group before the team members. Picking a team activates it for the current chat and clears the `@` token.
- The team editor shows the allowed member count, prevents selecting more than the team cap, and explains when the cap is reached.

### Changed

- Removed the always-visible "Choose an expert team…" picker and the team switcher from the dock. With no active team there is no team bar above the composer; the active-team strip still shows the chosen team, its command, member portraits and actions.
- Team size is now a fixed, non-configurable cap of **8 experts**. The `maxTeamMembers` configuration key is no longer accepted.
- A chat or session can invoke **one distinct expert in total**, fixed and non-configurable. That expert can be reused for follow-ups; a different expert requires a new chat. The `expert_delegate` tool, team guide, `@` suggestions and team activation enforce this invariant.
- `GET /api/dsh-experts/catalog` and the `experts` tool summary now expose the fixed limits; `GET /api/dsh-experts/sessions/<id>` reports the per-chat used/limit count.

## [1.0.1] - 2026-12-20

### Added

- Repository standard files: `.gitattributes`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, issue and pull request templates.
- `scripts/check.mjs` plus the `check` and `validate` npm scripts for package metadata, exports, packaged files, syntax, Pod invariants, docs, workflows and the bundled Gaze 3D manifest.

### Changed

- Tests moved from `test/*.test.js` to `tests/*.test.mjs`, with the shared helper renamed to `tests/helpers.mjs`; `npm test` now runs `node --test` over the standard layout.
- README restructured to the family layout with the cover artwork, an at-a-glance table, self-contained feature and limits documentation, install and development instructions, a file map and cross-links to the other TheStreamCode DeepSeek Harness plugins.
- CI and npm publish workflows now run the same validation steps; the publish workflow keeps tag/version matching, trusted publishing without an npm token and the skip when the version is already on npm.
- `package.json` version bumped to `1.0.1` and the `files` list now includes the standard repository docs, scripts, tests, the detail guide and both asset paths. No runtime code, public API, storage location or behaviour changed.

## [1.0.0] - 2026-12-19

### Added

- Initial public release of **Pod: Experts for DeepSeek Harness** as `@thestreamcode/dsh-pod`.
- Local Pod studio for custom expert agents with unique `@handle`s, roles, instructions, pinned models, Gaze 3D or custom portraits and private memory. Experts and teams can be managed from the Pod sidebar page or by the lead through the `experts` tool and `/experts` command.
- Persistent direct expert chats as native DSH sessions, with streaming replies, normal tools and approvals, shared private memory per expert and the `expert_memory` tool.
- Expert teams with slash commands, `@handle` mention suggestions and a compact team dock. Activating a team turns on native Agent Teams and adds the team roster to the lead's instructions.
- Native fresh-spawn delegation through `expert_delegate`: each expert starts with only the lead's task brief, is reused for later delegations in the same chat, and returns its final answer through native delivery.
- Expert replies rendered in the chat column as full-width, borderless messages with the expert's portrait, name and role, built from existing native agent messages and completion notices without new session event types.
- Opt-in routines delivered through DSH's native schedule service to an expert's direct chat, with daily or weekly timing, pause, resume, run-now and delete controls.
- 32 bundled animated Gaze 3D portraits by DiceBear (CC0 1.0), a local manifest at `assets/gaze-3d/manifest.json`, custom SVG/PNG/JPEG/WebP avatars and AI-generated expert drafts from the default chat model.
- Local store under `$DSH_HOME/storages/dsh-experts/`, owner-only `/api/dsh-experts` routes, CI and npm trusted-publishing workflows, MIT license, icon, README, detail documentation and Node tests.
- Original pixel-art cover artwork (`assets/cover.webp`) featuring the POD title and the Gaze 3D trio riding the classic whale.
