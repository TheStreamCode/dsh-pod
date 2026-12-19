# Pod: Experts for DeepSeek Harness

Pod is the local crew of custom expert agents and slash-command teams for DSH 0.3.0-rc.4 and later 0.3 releases. The existing `experts` tool, `/experts` command and expert routes keep their names for compatibility.

![Pod cover: a pixel-art whale carrying three Gaze 3D Pod members in lilac, peach and green](assets/cover.webp)

Each expert has a name, a unique `@handle`, a role, working instructions, a replaceable portrait, optional private memory and an optional pinned model. Experts inherit the chat model by default. You can open a persistent direct chat with one expert, or group experts into a team with a command such as `/growth-team`.

The default portrait is one of 32 bundled **Gaze 3D** animated characters from DiceBear, licensed **CC0 1.0**. The SVG pack is stored locally in `assets/gaze-3d/` and needs no network or runtime dependency. Avatars are always presented in a circular mask with a transparent background and no visible ring or frame. **Generate another** cycles the animated character; uploads, pasted SVG and the chat tool remain available.

## Use

1. Open **Pod** in the sidebar and create an expert manually, or describe the kind of expert you want in **Create with AI** and choose **Generate draft**. The current default chat model fills the name, role, handle and instructions; instructions are written in English by default unless you explicitly request another language. Every field stays editable before you save. **Ask the agent** opens a new chat with `/experts` ready so the lead can create or update experts and teams with the `experts` tool from a normal conversation.
2. Choose **Chat** to talk directly with an expert in a native DSH session with streaming replies, tools and approvals. **New chat** starts another conversation with the same expert; private memory is shared across those direct chats.
3. Compose a team and give it a slash command. The command appears in the `/` menu immediately. Activate the team from the compact dock above the composer or by typing its command. `/command task` also sends the task to the lead.
4. In a team chat, write `@handle` to address a member. Ask the lead to delegate work, or let it coordinate the team. Expert replies appear as full-width, borderless messages in the chat column, with the circular portrait, name and role above the reply. The normal lead keeps its native presentation. The team strip above the composer is a transparent, composer-width line with small portraits and only the essential controls.

Private memory is local to one expert and is used only in direct chats. Use **Memory** in the expert editor to review, edit or forget notes. Team chats never receive that memory.

Opt-in **Routines** use DSH's native schedule service to deliver a prompt to an expert's direct chat. Create, edit, pause, resume, run once or delete them from the expert editor. DSH must be running when a routine is due. The plugin does not create routines on its own.

The native lead remains the coordinator. Expert messages are rendered from existing native agent messages and completion notices; no new session event types are written. The right-side Session panel keeps the native shared-task board and subagent navigation.

Delegated experts run as native **fresh spawn** children: each starts with its own empty conversation and receives only the lead's task brief, never the root chat transcript or its hidden context. Its final answer and explicit messages are returned to the lead through native DSH delivery. The team guide reminds the lead to send concise, self-contained briefs so the shared chat does not fill up with copied transcripts.

The user already sees every expert reply in the chat with the expert's avatar, name and role. The lead is instructed not to quote, translate or echo those replies and not to add wrappers such as “Ada risponde: …”. It adds a follow-up only for new synthesis, decisions or next steps; otherwise it keeps to a minimal acknowledgement.

## Development

The bundle has no runtime dependencies or build step. It uses ordinary Node ESM on the Host and one browser module for the Client.

```powershell
npm test
```

Plugin data lives in `$DSH_HOME/storages/dsh-experts/`. Model-visible text follows DSH's normal provider traffic: direct chats, team chats and AI draft generation send it to the model configured in DSH. The plugin has no built-in network client.

The Gaze 3D pack was generated from the DiceBear HTTP API with `animation=true`. Source and license details are recorded in `assets/gaze-3d/manifest.json`.

The plugin has no runtime dependencies. Direct chats are ordinary DSH sessions managed by the native agent runtime. The plugin store keeps configuration, routing, handles, memory notes and routine ownership context; it does not replace the DSH session log. AI drafts are returned to the editor and are saved only when you confirm the form.

See [docs/DETAIL.md](docs/DETAIL.md) for the user-facing description and limits.
