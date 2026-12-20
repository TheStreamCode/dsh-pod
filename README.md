# Pod: Experts for DeepSeek Harness

[![CI](https://github.com/TheStreamCode/dsh-pod/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/TheStreamCode/dsh-pod/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@thestreamcode/dsh-pod)](https://www.npmjs.com/package/@thestreamcode/dsh-pod)
[![License: MIT](https://img.shields.io/badge/license-MIT-4d6bfe.svg)](LICENSE)

![Pod cover: a pixel-art whale carrying three Gaze 3D Pod members in lilac, peach and green](assets/cover.webp)

**Pod is an unofficial DeepSeek Harness plugin for a local crew of custom expert agents and slash-command teams.** Each expert has a name, a unique `@handle`, a role, working instructions, a replaceable portrait, optional private memory and an optional pinned model; experts inherit the chat model by default. You can open a persistent direct chat with one expert, or group experts into a team such as `/growth-team`, choose its leader, and let that leader coordinate the members through Agent Teams and subagents. The existing `experts` tool, `/experts` command and `/api/dsh-experts` routes keep their names for compatibility.

## At a glance

| | |
| --- | --- |
| Package | `@thestreamcode/dsh-pod` 1.4.1 |
| Distribution | npm (`@thestreamcode/dsh-pod`), with GitHub and source fallbacks |
| Type | DeepSeek Harness Host + Client plugin bundle |
| Verified with | DSH `0.3.0-rc.4` Desktop on Windows 11 |
| Runtime dependencies | None |
| Storage | Local store under `$DSH_HOME/storages/dsh-experts/` (`store.json` and `assets/`) |
| Sidebar page | **Pod**, id `experts`, order 29 (after Prompt Enhancer) |
| Chat model | Follows the chat model by default; an optional pinned model always wins |
| Network/LLM traffic | Configured DSH model provider for chats and AI draft generation; no built-in network client |
| Portraits | 32 bundled animated Gaze 3D SVGs by DiceBear (CC0 1.0); uploads, pasted SVG and workspace import |

## What it does

Pod adds a local studio of custom agents to DeepSeek Harness. Experts, teams, private memory and routines are managed from the **Pod** sidebar page or by the lead through the `experts` tool and the `/experts` command.

- **Experts**: name, unique `@handle`, role, working instructions, replaceable portrait, optional private memory and optional pinned model. Create one manually or let the current default chat model draft one from a short description.
- **Direct chats**: every expert can own a persistent native DSH conversation with streaming replies, normal tools and approvals, and a private notebook shared across that expert's direct chats.
- **Teams and slash commands**: compose experts into a team, give it a command such as `/growth-team`, activate it from the dock or the slash menu, and address members with `@handle`.
- **Native delegation**: the team leader delegates through `expert_delegate`, one active expert at a time. Experts run as native fresh-spawn subagent teammates, keep one teammate per expert per chat, and are coordinated through native Agent Teams, shared tasks and messaging.
- **Private memory**: an optional per-expert notebook used only in direct chats, editable in the expert editor. Team chats never receive it.
- **Routines**: opt-in scheduled prompts delivered through DSH's native schedule service to an expert's direct chat, with daily or weekly timing, pause, resume, run-now and delete controls.
- **Gaze 3D portraits**: 32 bundled animated characters from DiceBear, licensed CC0 1.0 and stored locally. Upload an image, paste SVG or import a workspace file instead; **Generate another** cycles the bundled character.
- **Chat rendering**: expert replies appear as full-width, borderless messages with the expert's circular portrait, name and role, built from existing native agent messages and completion notices without adding session event types.

## Use

1. Open **Pod** in the sidebar and create an expert manually, or describe the kind of expert you want in **Create with AI** and choose **Generate draft**. The current default chat model fills the name, role, handle and instructions; instructions are written in English by default unless you explicitly request another language. Every field stays editable before you save. **Ask the agent** opens a new chat with `/experts` ready so the lead can create or update experts and teams with the `experts` tool from a normal conversation.
2. Choose **Chat** to talk directly with an expert in a native DSH session with streaming replies, tools and approvals. **New chat** starts another conversation with the same expert; private memory is shared across those direct chats.
3. Compose a team, choose its **Leader** radio in the team editor, and give it a slash command. The command appears in the `/` menu immediately. Activate the team from the compact dock above the composer or by typing its command. `/command task` sends the task to the chosen leader.
4. In a team chat, write `@handle` to address a member. The leader can consult other members before replying. Expert replies appear as full-width, borderless messages in the chat column, with the circular portrait, name and role above the reply. Leader replies carry a simple crown badge with the leader's name. The team strip above the composer is a transparent, composer-width line with small portraits and only the essential controls.

### Create and customize

Open **Pod** from the left sidebar, or ask the chat to create experts and teams. The Pod page edits experts and teams: names, handles, roles, instructions, team membership, portraits and private memory notes. Each expert has a unique `@handle`, derived from the name when left empty and checked again when saved.

On **New expert**, the **Create with AI** card asks what kind of expert you want. **Generate draft** sends that description to the current default chat model through DSH and fills the name, role, handle and instructions. Instructions are drafted in English by default, even when the description is in another language; mention another language explicitly to override that. The draft is not saved yet: you can edit every field, pick another portrait or change the model before pressing **Create**. Errors or an unavailable model leave the manual form intact. Generation needs a configured default chat model and a reachable provider; the manual path does not.

**Ask the agent** in the Pod header opens a normal new chat with `/experts ` prepared in the composer. Append a request such as what kind of expert or team you need and send it. The `/experts` slash command forwards the request to the lead with an instruction to use the `experts` tool to inspect, create, update or delete the requested library entries. Its row in the slash-command menu carries the same Pod glyph as the sidebar. Calling `/experts` without a request only explains the usage. The command is rejected inside a direct expert chat, because roster changes belong to the main lead.

The `experts` tool manages the same library from chat. Its actions are `list`, `save_expert`, `delete_expert`, `save_team`, `delete_team`, `activate_team` and `deactivate_team`. Only the lead of the main chat can use it. An expert that belongs to a team must be removed from those teams before it can be deleted.

### Direct chats and private memory

**Chat** opens a persistent native DSH conversation whose root agent is the expert. Replies stream normally, use the normal DSH tools and approvals, and keep the expert's pinned model if one is set. **New chat** creates another direct conversation with the same expert. Old direct conversations stay in DSH history and remain linked to their expert; deleting the expert detaches them and removes its memory and routines, while their transcripts stay readable as ordinary sessions.

Direct experts have a private notebook. They can use `expert_memory` only when asked to keep a durable preference or boundary. Notes are visible and editable in the expert editor, shared by that expert's direct chats and intentionally never injected into team chats or delegated expert contexts. The lead-facing `experts` tool returns roster and expert details without memory notes. The plugin does not perform hidden automatic memory extraction. A direct expert is an individual collaborator, not the lead of a team: team activation, team slash commands and delegation are rejected in a direct expert chat.

Use **Memory** in the expert editor to review, edit or forget notes. You can also add a note there directly. Each expert can keep up to 50 notes of 500 characters. Deleting the expert removes its memory.

A direct chat shows the same transparent identity strip above the composer with the expert's avatar, name, role and handle, plus **New chat** and **Edit expert**. The `experts` and `expert_delegate` tools are denied inside direct expert chats. A direct chat cannot activate an expert team: its team slash commands return an error and leave the direct persona in place. The plugin keeps the link between the DSH session and the expert in its local store; it does not replace the native DSH session log.

### Teams and slash commands

Every team has a command such as `/growth-team`. Typing the command alone activates the team in the current chat. Typing `/growth-team your task` activates the team and sends the task to its chosen leader. The slash menu refreshes when teams are created, renamed or removed. Commands start with a lowercase letter and contain only lowercase letters, digits, underscores or hyphens, up to 32 characters. A command is rejected when it is reserved by DSH (for example `/experts`, `/compact` or `/status`), already used by another team or already registered by the native command service. Leaving the command empty on a new team derives it from the team name.

In a main chat, type `@` to choose a team from the **Teams** group. Picking a team activates it for the current chat and clears the `@` token; a team can be switched the same way. Once a team is active, the **Experts** group lists its members before generic file suggestions: picking one inserts its stable `@handle` and the team leader consults that member with `expert_delegate`. The team leader is also marked in the mention picker. A team can contain at most 6 experts: five specialists plus one leader, director or reviewer.

A team's command activates the team in the current chat and turns on DSH's native Agent Teams for that session. In the team editor, choose the team leader from its members with the **Leader** radio control. The selected expert's name, role and working instructions become the voice of the team chat: plain messages are answered by this leader, which can consult the other members one at a time before replying. Mention a member with `@handle` to ask that expert directly. The compact team dock above the composer appears only while a team is active. It shows the Pod glyph, the team name and command, a crown icon with the chosen leader's name, small member portraits, readiness or capacity, the running count while an expert is working, and the **Manage** and **Disable** actions. The Pod dashboard marks the leader with the same crown icon. The team name is plain text: choose or switch teams from the `@` **Teams** group instead of a dock picker. If Agent teamwork is off, the dock says so and offers **Enable Agent teamwork**; delegation stays blocked until it is on. The right-side Session panel keeps the native shared-task board and subagent navigation.

Deleting a team stops its slash command and clears the active-team association from chats that used it. Active chats keep their expert teammates and their native session history.

### Routines

Opt-in **Routines** use DSH's native schedule service to deliver a prompt to an expert's direct chat. Create, edit, pause, resume, run once or delete them from the expert editor. Each routine has a title, an instruction, and either a daily or weekly schedule with a 24-hour `HH:mm` time and an IANA time zone such as `Europe/Rome`; weekly routines select one or more weekdays. A routine targets an expert's direct chat, opening or resuming that chat when the routine is created. Native schedule conflict handling applies when a routine changed elsewhere; reload and try again.

DSH must be running when a routine is due. The plugin does not create routines on its own, and it does not run anything after DSH is closed. If the DSH profile has no schedule service, the editor says routines are unavailable and the routine list stays empty. Deleting an expert removes its routines first.

### Delegation, Agent Teams and context boundaries

The selected team member is the team leader. Activating a team turns on Agent Teams for the session and adds the leader's working instructions and the teammate roster to the chat's instructions. Plain messages in the team chat are answered as this leader; mentioning a member with `@handle` asks that expert directly. The leader consults teammates with `expert_delegate`: for a substantive request it may consult the relevant member before replying, then synthesize the answer. The first call to a teammate starts a native subagent expert and later calls resume the same teammate. Shared tasks, messaging and completion remain owned by native Agent Teams and subagents.

Each delegated expert is started through DSH's fresh `spawn` backend, never through the history-seeding `fork` backend. The expert's conversation starts empty: it does not receive the root chat transcript, the root team guide, direct-chat memory notes or root-only hidden instructions. The team leader's `expert_delegate` brief is its only task input; DSH adds the expert persona for that instance and its normal preset and workspace context. The expert cannot edit the roster or delegate to other experts. Expert instructions shape behaviour but do not grant or remove permissions; experts inherit the session's normal tools and permissions apart from the denied roster and delegation tools.

Task briefs should contain only the relevant facts, inputs, constraints and expected result. The root guide tells the team leader not to paste whole transcripts or internal instructions; the expert persona tells the teammate that the leader's task is its only briefing and to return only the requested result. Only the expert's final answer, concise `send_message` updates and native completion notices return to the leader; private reasoning, full tool output and its full transcript are not forwarded. Task briefs are limited to 60,000 characters. A chat can consult multiple members sequentially, but only one expert can be active at a time. Wait for the active expert to finish before consulting another; reuse the same teammate for follow-ups. Parallel copies of one expert are not created. If the native teammate is no longer present, a later delegation starts a fresh instance with the same expert persona. The selected leader answers directly in the chat and is never delegated to as a subagent.

If native Agent Teams or subagents are not available in the DSH profile, team activation or delegation returns a clear error instead of falling back to a custom runtime. If Agent teamwork is disabled for the active chat, the plugin reports that and asks you to re-enable it from the model menu or the team dock.

### What you see in chat

Expert messages and final replies appear in the main chat as full-width, borderless replies in the normal chat column. Above each reply are the circular portrait, name, role and time; actions allow copying the message or opening the native transcript. This is a presentation of the existing native agent messages and completion notices for expert teammates, recognised by their `expert-` agent names. No new session event types are written. The team leader's replies keep their native message style and carry a simple crown badge with the leader's name; the dock and the Pod dashboard show the same crown icon, so the leader is never confused with a consulted expert. User messages keep their native presentation. Non-expert subagent notices keep their native presentation, replacements stay with the native chat, and peer-to-peer messages stay in the respective subagent conversations.

Expert replies are already visible to the user with the expert's identity. The root guide and delegation tool description therefore treat the native completion notice as a delivery, not as a request to answer again. The leader must not quote, translate or echo the reply, nor wrap it in phrases such as “Ada risponde: …”. As team leader it uses the consulted input in its synthesis and adds a decision, an unresolved point or a concrete next step; otherwise it limits itself to a minimal acknowledgement.

In a team chat, expert replies appear when they send a message or finish, not token by token. Direct expert chats use native streaming. The chosen leader is identified by the crown badge and name; it speaks with its saved working instructions but uses the chat model selected in the native composer.

## Models

Each expert follows the model selected in chat by default. You can pin a different model from the DSH model catalog in the expert editor. The model selector is grouped by provider and flags a saved model that is no longer offered instead of deleting it; you can switch back to the chat model or choose another. A pinned model uses only the model's default reasoning effort. A new direct chat inherits the current default chat model selection when the expert has no pinned model; a delegated expert without a pin follows the team leader's current provider, model and reasoning effort on each delegation.

Pinned models are validated against the DSH catalog when saved and before delegation. The owner UI can pin any model listed by DSH. A pinned model chosen by an agent through the `experts` tool must be an allowed route in DSH's subagent model selection; otherwise the tool asks the user to pin it from the Pod page. AI draft generation always uses the current default chat model, never an expert's pinned model.

## Gaze 3D portraits

The default portrait is one of 32 bundled **Gaze 3D** animated characters from DiceBear, licensed **CC0 1.0**. The SVG pack is stored locally in `assets/gaze-3d/` and needs no network access or runtime dependency. Avatars are always presented in a circular mask with a transparent background and no visible ring or frame. **Generate another** cycles the animated character; **Use Gaze 3D portrait** resets a custom portrait to the bundled character.

Source and license details are recorded in `assets/gaze-3d/manifest.json`: style Gaze 3D, creator DiceBear, source `https://www.dicebear.com/styles/gaze-3d/`, license CC0 1.0, transparent background, animated, and the DiceBear HTTP API URL and `animation=true` query used to generate the pack offline. The 32 SVGs are shipped in the package and validated by the tests for CC0 metadata, animation, transparency and absence of active content.

Uploads, pasted SVG and the chat tool remain available. Choose **Choose image** for SVG, PNG, JPEG or WebP, or paste SVG markup. The `experts` tool can set `avatar_svg`, import an `avatar_path` inside the current workspace, choose a `gaze_variant` from 0 to 31 or set `reset_avatar: true`. Files are detected by bytes, not by extension; active SVG content and invalid images are rejected, and external SVG resources are rejected by a best-effort screen that decodes CSS escapes first. The browser renders SVG avatars only as a sandboxed image Blob, which is the real barrier. SVG avatars are limited to 256 KiB and raster avatars to 2 MiB. Avatar bytes are stored content-addressed under the plugin storage directory and served through the owner-only plugin route.

## Storage, privacy and API

Plugin data lives in `$DSH_HOME/storages/dsh-experts/` (when `DSH_HOME` is unset, the DSH home defaults to `~/.dsh`). The directory name is intentionally retained for compatibility with existing installs and earlier releases; it is not renamed to `dsh-pod`.

```text
$DSH_HOME/storages/dsh-experts/
├── store.json          version 2: experts, teams, session links, direct-chat links, memory notes, avatar metadata
└── assets/             uploaded or imported avatars, named <sha256>.<ext>
```

The native DSH session log remains authoritative for conversations. The plugin store keeps the configuration, routing, handles, memory notes and links it needs; it does not replace DSH session history. Routines live in DSH's native schedule service and are associated with an expert through its direct-chat sessions. Store writes are serialized within the Host process and written to a temporary file before an atomic rename; the in-memory state changes only after the write succeeds. Saves merge onto the latest committed entry, so a memory note added while an editor is open is kept, and concurrent saves cannot write duplicate expert handles or team commands. A team save also applies only the fields it carries, revalidates its members and leader inside the serialized transaction, and an expert that a concurrently saved team references cannot be deleted. Version 1 stores are migrated on load. Session assignment records are validated on load. An unreadable or invalid store is moved aside as `store.json.corrupt-<timestamp>` and the plugin starts with an empty library instead of overwriting it.

There is no telemetry, no analytics and no built-in network client. Text you send in direct and team chats, delegation briefs, routine prompts and AI draft descriptions goes to the configured DSH model provider as normal DSH model traffic. Expert instructions, private memory notes and routine prompts are stored unencrypted and are visible to the model when used; do not put credentials or API keys in them. The plugin needs no API keys of its own. Gaze 3D portraits are bundled, and no external image URL is fetched.

All routes live under `/api/dsh-experts` and accept only the authenticated owner principal: every other peer receives `403 owner-only` before any data is read or written. JSON responses use `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. JSON request bodies are limited to 256 KiB by default, and avatar uploads to 2 MiB. Avatar SVGs are validated and served as text with a sandboxed CSP; the browser builds an image-only Blob URL from those bytes.

| Method and path | Purpose |
| --- | --- |
| `GET /api/dsh-experts/catalog` | Experts and teams for the Pod page |
| `GET /api/dsh-experts/models` | Provider-grouped model catalog, with isolated provider failures |
| `GET /api/dsh-experts/gaze-3d/<variant>` | One bundled Gaze 3D avatar, variant 0 to 31 |
| `POST /api/dsh-experts/experts` | Create an expert |
| `POST /api/dsh-experts/experts/generate` | Generate an editable expert draft with the default chat model |
| `GET`, `PATCH`, `DELETE /api/dsh-experts/experts/<id>` | Read, update or delete an expert |
| `GET`, `PUT`, `DELETE /api/dsh-experts/experts/<id>/avatar` | Read, upload or reset an expert avatar |
| `POST /api/dsh-experts/experts/<id>/chat` | Open the latest or a new direct expert chat |
| `GET`, `POST /api/dsh-experts/experts/<id>/memory` | List or add private memory notes |
| `PATCH`, `DELETE /api/dsh-experts/experts/<id>/memory/<noteId>` | Update or forget a note |
| `GET`, `POST /api/dsh-experts/experts/<id>/routines` | List or create routines for the expert |
| `PATCH`, `DELETE /api/dsh-experts/experts/<id>/routines/<routineId>` | Edit, pause, resume or delete a routine |
| `POST /api/dsh-experts/experts/<id>/routines/<routineId>/run` | Run a routine now |
| `POST /api/dsh-experts/teams`, `PATCH`, `DELETE /api/dsh-experts/teams/<id>` | Create, update or delete a team |
| `GET /api/dsh-experts/sessions/<id>` | Session view: active team, expert instances, capacity and direct expert |
| `PUT /api/dsh-experts/sessions/<id>/team` | Activate or deactivate a team from the dock |

Deleting an expert removes its memory notes, its routines and its direct-chat links; its native DSH transcripts remain as ordinary sessions. Uploaded avatar files no longer referenced are removed. Deleting or disabling the plugin does not erase the store or avatar files; delete `$DSH_HOME/storages/dsh-experts/` to remove all plugin data. The plugin is designed for one DSH desktop profile; two DSH processes sharing the same `$DSH_HOME` are not synchronized.

## Configuration and limits

The `dsh-experts` row in `cordis.patch.yml` accepts this optional configuration (it is empty by default). Values must be positive integers within the stated maximum; invalid values fall back to the default.

| Key | Default | Maximum | Meaning |
| --- | --- | --- | --- |
| `maxInstructionsChars` | `12000` | `100000` | Maximum expert instructions and routine prompt length |
| `maxSvgBytes` | `256 KiB` | `8 MiB` | Maximum SVG avatar size |
| `maxRasterBytes` | `2 MiB` | `16 MiB` | Maximum raster avatar size and avatar upload body |
| `maxJsonBytes` | `256 KiB` | `1 MiB` | Maximum JSON request body |
| `storageDirectory` | `dsh-experts` | | Folder under `$DSH_HOME/storages/`; keep the default for compatibility |

These caps are fixed and are not configurable: the library can hold at most **30 experts** and **5 teams**; a team can contain at most **6 experts** (five specialists plus one leader, director or reviewer); and a chat can have at most **1 expert active at a time**. Experts can be reused across teams, so the same six experts can fill several teams while still leaving the library at fewer than 30 experts. Different members can be consulted sequentially after the active expert finishes, and the same expert can be reused for follow-ups.

Libraries created by an earlier version remain readable even when they already exceed the 30-expert or 5-team cap. Existing entries stay editable and can be used in teams; creating a new expert or team is blocked until the library count drops below the cap by deleting extras. The dashboard shows both counters and disables the **New expert** or **New team** button when its cap is reached. The team editor shows the 6-member limit. DSH's native subagent admission capacity remains a separate host-level constraint.

Other built-in caps: expert name 60 characters, role 120, handle 32, team name 60, team description 500, team command 32, memory 50 notes of 500 characters per expert, AI brief 2,000 characters with a 60-second generation timeout, and delegation task 60,000 characters.

## Requirements and compatibility

- DeepSeek Harness `0.3.0-rc.4` (0.3.x); the package declares `engines.dsh: "^0.3.0-rc.4"`.
- Node.js 24 or newer, as declared by `engines.node`; there are no runtime dependencies and no build step.
- Verified in DSH Desktop on Windows 11. Other hosts and platforms have not been verified.
- Chats, delegation and AI draft generation use DSH's native agent, Agent Teams, subagent and model services, so a configured DSH model provider is needed for model traffic. Team delegation additionally requires native Agent Teams and subagents; routines require the native schedule service; direct chats require the native agent service. Missing services produce clear errors, and routines are reported as unavailable.
- Pod uses DSH's existing UI slots (`sidebar.panellist`, `main`, `conversation.input.dock`, `conversation.chat.node`, `conversation.chat.assistant-actions`) and the `window.__ModuleLoader__` client loader. Its `dsh.client.inject` lists the renderer, layout, sidebar, conversation, chat and locale client packages.

## Install

### From npm (recommended)

1. Open **Plugins** in the DSH sidebar.
2. Choose **Add plugin**.
3. Enter the package name and start the installation:

   ```text
   @thestreamcode/dsh-pod
   ```

4. Keep the installed bundle switched on. No dependencies, API keys or extra configuration are needed beyond a DSH model that can already be used. The **Pod** entry then appears in the sidebar.

The npm install is the updatable distribution. Opening **Plugins > Pod** asks DSH to check the registry for newer compatible versions; the bundle page has a **Versions** section with **Check again** and **Update**. Update replaces the installed version in place, without a manual uninstall. DSH reports when a reload or restart is needed. This is an on-demand registry check, not a background auto-install. pnpm's configured release-age policy can delay a just-published version; it becomes available when that window passes.

### From source

For local development, pick this folder from disk in **Add plugin**. Local-folder installs are not updatable through the npm **Versions** section, so switch to the npm package for updates. There is no build step or runtime dependency. For a `web` profile the same npm package can be installed from a terminal with `dsh plugin --profile web add @thestreamcode/dsh-pod`.

## Limits

- In a team chat, expert replies appear when they send a message or finish, not token by token. Direct expert chats use native streaming.
- The chosen team leader speaks with its saved working instructions but does not receive a custom portrait; its native replies use the simple crown badge and the chat model selected in the composer. A chat can consult multiple members, one at a time; the same expert is reused for follow-ups and parallel copies are not created.
- Slash commands accept text, not attachments. `/experts` and other native slash commands are reserved, so a team cannot register the same command.
- AI-drafted fields are suggestions from the default chat model. Review them before saving. Generation needs a configured default chat model and reachable provider; the manual path does not.
- Expert instructions shape behaviour but do not grant or remove permissions. Experts inherit the session's tools and permissions, with roster management and delegation denied. Private memory is available only in direct chats and is never injected into team chats or fresh-spawn expert contexts.
- Routines only fire while DSH is running. They are opt-in and are never created automatically.
- Agent Teams must be available and enabled for the active chat before you can delegate. Without native Agent Teams or subagent services, Pod does not fall back to a custom runtime.
- Data, memory notes, portraits and direct-chat links stay local under `$DSH_HOME/storages/dsh-experts/`. No external image URL is fetched. Text sent in chats, delegation briefs, routine prompts or to the AI draft generator goes to the configured model provider as normal DSH model traffic.
- A direct expert is an individual collaborator, not the lead of a team. A plugin reload stops a turn that is in progress; the conversation history and the link to the expert persist.
- The store is not encrypted and is intended for one DSH profile; two processes sharing the same `$DSH_HOME` are not synchronized. Deleting the plugin does not erase its store or avatars.
- A team chat can use only the experts in its active team, and only one expert can be active at a time. If the native teammate is missing, the next delegation starts a fresh instance; the earlier instance's context is not carried over.
- The plugin has no built-in network client, telemetry or remote image loading. The automated checks and tests do not need network access, do not reinstall the package from npm and do not call a live model provider.

## Development

Requires Node.js 24. There are no dependencies; scripts and tests ship in the npm package, so the same checks run from an unpacked release tarball.

```sh
node scripts/check.mjs
node --test
```

`npm run validate` runs both. The checks cover the package manifest and identity, exports, every packaged `files` entry, module syntax, the `dsh-experts` bundle row and locale title, Pod tool/route/store invariants, the Gaze 3D manifest, README structure and badges, GitHub templates, workflows and license. The tests cover portrait detection and workspace-import safety, the bundled Gaze 3D pack, expert/team/slash-command persistence, direct chats, memory, routines, AI draft generation, native fresh-spawn delegation with mocked subagents, prompt boundaries and client registration and message rendering.

The tests use temporary directories, synthetic experts, teams, memory notes and routine prompts, and mocked DSH services. They do not call the network, do not perform a live npm reinstall and do not exercise a live model round-trip. Pod was verified in DSH `0.3.0-rc.4` Desktop on Windows 11 for the 1.0.0 release. The 1.1.0 build was loaded in DSH Desktop to confirm the Pod client loads and the idle team picker is gone. The 1.2.0 leader badge was loaded live. For 1.3.0 the **Leader** radio control, crown badge and dashboard/dock icons were checked in DSH Desktop on the Web Agency team; the leader prompt and one-at-a-time consultation rules are covered by the automated tests, and no new live model round-trip was run for 1.1.0, 1.2.0 or 1.3.0. The 1.4.0 fixed caps of 30 experts, 5 teams and 6 team members, the counter controls and the legacy-shrink behavior are covered by the automated tests; no new live UI check or model round-trip was run for 1.4.0. Please also check UI changes in a real DSH client, with the DSH version, operating system and window size in the pull request.

See [docs/DETAIL.md](docs/DETAIL.md) for the user-facing detail guide, [CONTRIBUTING.md](CONTRIBUTING.md) for contribution scope and checks, [CHANGELOG.md](CHANGELOG.md) for release history and [SECURITY.md](SECURITY.md) for private vulnerability reports.

## Files

| File | Role |
|---|---|
| [`index.js`](index.js) | Host entry: tools, owner-only routes, store and native service wiring |
| [`lib/service.js`](lib/service.js) | Experts, teams, direct chats, memory, routines, delegation and prompt lifecycle |
| [`lib/routes.js`](lib/routes.js) | Owner-only `/api/dsh-experts` HTTP routes and avatar responses |
| [`lib/store.js`](lib/store.js) | Local JSON store, serialized atomic writes, avatar assets and corrupt-store quarantine |
| [`lib/tools.js`](lib/tools.js) | `experts`, `expert_delegate` and direct-only `expert_memory` tool definitions |
| [`lib/prompts.js`](lib/prompts.js) | Team guide, fresh expert persona and direct expert persona |
| [`lib/avatars.js`](lib/avatars.js) | Avatar generation, byte sniffing and validation, safe workspace import |
| [`lib/gaze-3d.js`](lib/gaze-3d.js) | Bundled Gaze 3D pack lookup and constants |
| [`lib/models.js`](lib/models.js) | Provider-grouped model catalog and pinned model validation |
| [`lib/validation.js`](lib/validation.js) | Input normalization and stored-state migration and sanitization |
| [`lib/constants.js`](lib/constants.js) | Route prefix, tool names, defaults and reserved commands |
| [`lib/errors.js`](lib/errors.js) | Typed plugin errors with safe HTTP status and message |
| [`client.js`](client.js) | Pod page, editors, team dock, expert message renderer and sidebar icon |
| [`cordis.patch.yml`](cordis.patch.yml) | Bundle patch with the default `dsh-experts` row |
| [`locale/en.json`](locale/en.json) | Plugin title, description and detail-document path |
| [`docs/DETAIL.md`](docs/DETAIL.md) | User-facing detail guide |
| [`assets/cover.webp`](assets/cover.webp) | README cover artwork |
| [`assets/gaze-3d/`](assets/gaze-3d) | 32 bundled animated Gaze 3D SVGs and `manifest.json` |
| [`scripts/check.mjs`](scripts/check.mjs) | Manifest, docs, workflow and Pod invariant checks |
| [`tests/`](tests) | Node tests and the mocked DSH harness |
| [`.github/`](.github) | CI, publish workflow, issue form and pull request template |

## More DeepSeek Harness projects by TheStreamCode

Other unofficial projects from the same author:

- [Translator](https://github.com/TheStreamCode/dsh-translator) ([npm](https://www.npmjs.com/package/@thestreamcode/dsh-translator)): a Translator sidebar page that translates between 187 languages with the active chat model, streaming output and bounded rolling history.
- [Quick Search](https://github.com/TheStreamCode/dsh-search) ([npm](https://www.npmjs.com/package/@thestreamcode/dsh-search)): free-first web search with optional Exa, Tavily, Brave and Baidu Qianfan keys, keyless DuckDuckGo and Bing fallback, weather and scholar tools, and an API-key settings page.
- [Memory](https://github.com/TheStreamCode/dsh-memory) ([npm](https://www.npmjs.com/package/@thestreamcode/dsh-memory)): curated cross-session memory with one `memory` tool, automatic prompt recall and a sidebar page for editing notes.
- [Prompt Enhancer](https://github.com/TheStreamCode/dsh-prompt-enhancer) ([npm](https://www.npmjs.com/package/@thestreamcode/dsh-prompt-enhancer)): rewrites a composer draft with the chat model or a pinned model, using recent chat context, an editable system prompt and a sidebar page.
- [Muse Code for DeepSeek Harness](https://github.com/TheStreamCode/dsh-muse-code) ([npm](https://www.npmjs.com/package/@thestreamcode/dsh-muse-code)): Meta Muse Code subscription provider and device-code sign-in for DeepSeek Harness.
- [Abyssal Whale](https://github.com/TheStreamCode/deepseek-harness-theme-abyssal-whale) ([npm](https://www.npmjs.com/package/@thestreamcode/dsh-abyssal-whale)): an OLED-first static pixel-art theme with whale artwork and cobalt accents.

## License

[MIT](LICENSE) © 2026 Michael Gasperini.

This is an unofficial community plugin. It is not affiliated with or endorsed by DeepSeek. DeepSeek and DeepSeek Harness are trademarks of their respective owners.

