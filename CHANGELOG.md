# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses [Semantic Versioning](https://semver.org/).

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
