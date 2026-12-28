# Pod: Experts for DeepSeek Harness

[![CI](https://github.com/TheStreamCode/dsh-pod/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/TheStreamCode/dsh-pod/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@thestreamcode/dsh-pod)](https://www.npmjs.com/package/@thestreamcode/dsh-pod)
[![License: MIT](https://img.shields.io/badge/license-MIT-4d6bfe.svg)](LICENSE)

![Pod cover: a pixel-art whale carrying three Gaze 3D Pod members in lilac, peach and green](assets/cover.webp)

**Pod is an unofficial DeepSeek Harness plugin for a local crew of custom expert agents and slash-command teams.** Each expert has a name, a unique `@handle`, a role, working instructions, a replaceable portrait, optional private memory and an optional pinned model. Open persistent direct chats, or group experts into a team, choose the team leader and let that leader coordinate members through Agent Teams.

It is not affiliated with or endorsed by DeepSeek; see [TRADEMARKS.md](TRADEMARKS.md).

## Install

### From npm (recommended)

1. Open **Plugins** in the DSH sidebar.
2. Choose **Add plugin**.
3. Enter the package name and start the installation:

   ```text
   @thestreamcode/dsh-pod
   ```

4. Keep the installed bundle switched on. No dependencies, API keys or extra configuration are needed beyond a DSH model that can already be used.

Opening **Plugins > Pod** asks DSH to check the registry for newer compatible versions; the bundle page has a **Versions** section with **Check again** and **Update**. Update replaces the installed version in place. This is an on-demand registry check, not a background auto-install. pnpm's configured release-age policy can delay a just-published version; it becomes available when that window passes.

### From source

For local development, pick this folder from disk in **Add plugin**. Local-folder installs are not updatable through the **Versions** section. There is no build step or runtime dependency. For a `web` profile the package can be installed with `dsh plugin --profile web add @thestreamcode/dsh-pod`.

## Quick start

1. Open **Pod** in the sidebar and create an expert manually, or describe the kind of expert you want in **Create with AI** and choose **Generate draft**. Review the suggested fields before saving.
2. Choose **Chat** to open a persistent native DSH conversation with that expert. Direct chats share the expert's private memory and can use opt-in routines.
3. Compose a team, choose the team leader with the **Leader** control in the team editor, and assign a command such as `/growth-team`.
4. Activate the team by typing its command or from the slash menu, then address members with `@handle` or let the leader delegate work with `expert_delegate`.

The full guide, including conversations, delegation, routines, chat presentation and API routes, is in [docs/DETAIL.md](docs/DETAIL.md).

## Features

- **Experts**: name, unique `@handle`, role, working instructions, portrait, optional private memory and optional pinned model; create manually or let the current default chat model draft one.
- **Direct chats**: each expert can own a persistent native DSH conversation with streaming replies, normal tools and approvals.
- **Teams and slash commands**: group experts, choose a leader, give the team a slash command, and activate or switch it from the slash menu.
- **Native delegation**: the leader consults members through `expert_delegate`, with one expert active at a time and one teammate per expert per chat.
- **Private memory**: an optional notebook used only in direct expert chats through `expert_memory`, editable in the expert editor and never injected into team chats.
- **Routines**: opt-in daily or weekly prompts delivered through DSH's native schedule service to an expert's direct chat, with pause, resume, run-now and delete controls.
- **Gaze 3D portraits**: 32 bundled animated DiceBear characters licensed CC0 1.0 (source and license in [assets/gaze-3d/manifest.json](assets/gaze-3d/manifest.json)), plus uploads, pasted SVG and workspace image import.
- **Chat rendering**: expert replies appear as full-width, borderless messages with the circular portrait, name and role.

## Requirements and compatibility

- DeepSeek Harness `0.4.0-rc.1` (0.4.x); the package declares `engines.dsh: "^0.4.0-rc.1"`.
- Node.js 24 or newer; there are no runtime dependencies and no build step.
- Verified on DSH `0.4.0-rc.1` Web, Windows 11; other hosts and platforms are unverified.
- Direct expert chats start in the workspace environment's main directory and attach by workspace id; at least one DSH workspace is required.
- Chats, delegation and AI drafts require a configured DSH model provider; routines require the native schedule service.

## Configuration

The `dsh-experts` row in `cordis.patch.yml` accepts optional limits; invalid values use defaults.

| Key | Default | Maximum | Meaning |
| --- | --- | --- | --- |
| `maxInstructionsChars` | `12000` | `100000` | Maximum expert instructions and routine prompt length |
| `maxSvgBytes` | `256 KiB` | `8 MiB` | Maximum SVG avatar size |
| `maxRasterBytes` | `2 MiB` | `16 MiB` | Maximum raster avatar size |
| `maxJsonBytes` | `256 KiB` | `1 MiB` | Maximum JSON request body |
| `storageDirectory` | `dsh-experts` | | Folder under `$DSH_HOME/storages/`; keep the default for compatibility |

These caps are fixed and not configurable: at most 30 experts and 5 teams, at most 6 experts per team (five specialists plus one leader), and only one expert can be active at a time. Older libraries above a cap stay readable and editable, but no new entries can be created until the count drops. Each expert follows the chat model by default; a pinned model always wins.

## Privacy and security

Data, memory notes, portraits, routines and direct-chat links stay local under `$DSH_HOME/storages/dsh-experts/`. The plugin has no telemetry, no external image loading and no built-in network client; text sent in chats, delegation briefs, routine prompts and AI draft descriptions goes to the configured model provider as normal DSH model traffic. Expert instructions, memory notes and prompts are stored unencrypted, so do not store credentials or API keys. The store is designed for one DSH profile and is not synchronized between processes. See [SECURITY.md](SECURITY.md) for the full data boundary and private reporting.

## Troubleshooting

- **Delegation does not start.** Team delegation needs native Agent Teams and subagents enabled for the active chat; Pod does not fall back to a custom runtime.
- **A routine did not run.** Routines fire only while DSH is running and require the native schedule service.
- **A team command is rejected.** `/experts` and other native slash commands are reserved; choose another command for the team.
- **An avatar upload is refused.** Check the size limits and that the SVG contains no active content or external resources.
- **The store cannot be read after an error.** The plugin quarantines a malformed store instead of blocking native agent creation; inspect the quarantined file before restoring entries.

## Development

Requires Node.js 24. There are no dependencies; scripts and tests ship in the npm package.

```sh
node scripts/check.mjs
node --test
```

`npm run validate` runs both. The checks cover the manifest, every packaged file, module syntax, the bundle row, Pod invariants, README structure, templates, workflows and license. The tests cover persistence, direct chats, memory, routines, AI drafts, native fresh-spawn delegation and client rendering with mocked DSH services; they do not call the network, do not perform a live npm reinstall and do not exercise a live model round-trip. Check UI changes in a real DSH client and note the DSH version, operating system and window size in the pull request.

## Support

Usage questions belong in GitHub Discussions; defects belong in GitHub Issues. See [SUPPORT.md](SUPPORT.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for scope, checks and design boundaries. Release history is in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE) © 2026 Michael Gasperini. Code and documentation are released under MIT. This is an unofficial community plugin; see [TRADEMARKS.md](TRADEMARKS.md).

Maintained by Michael Gasperini (Mikesoft).
