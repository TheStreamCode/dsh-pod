# Pod: Experts for DeepSeek Harness

Pod is the Experts layer for DeepSeek Harness. It adds a local studio of custom agents to DSH. Each expert has a name, a role, working instructions, a portrait and an optional model choice. You can build one by hand, ask the current default chat model to draft one from a short description, or let the lead agent create it in chat. A team groups experts and gets its own slash command.

## Create and customize

Open **Pod** from the left sidebar, or ask the chat to create experts and teams. The editor changes names, handles, roles, instructions, team membership, portraits and private memory notes. By default an expert gets one of 32 bundled animated **Gaze 3D** characters by DiceBear, licensed CC0 1.0 and stored locally. The avatar always uses a circular mask, a transparent background and no visible frame or ring. **Generate another** cycles the character. You can also upload SVG, PNG, JPEG or WebP, paste SVG markup, or point the chat tool at an image inside the current workspace.

On **New expert**, the **Create with AI** card asks what kind of expert you want. **Generate draft** sends that description to the current default chat model and fills the name, role, handle and instructions. Instructions are drafted in English by default, even when the description is in another language; mention another language explicitly to override that. The draft is not saved yet: you can edit every field, pick another portrait or change the model before pressing **Create**. Errors or an unavailable model leave the manual form intact. The handle is made unique against the existing roster when it is generated and is checked again when you save.

**Ask the agent** in the Pod header opens a normal new chat with `/experts ` prepared in the composer. Append a request such as what kind of expert or team you need and send it. The `/experts` slash command forwards the request to the lead with an instruction to use the `experts` tool to inspect, create, update or delete the requested library entries. Its row in the slash-command menu carries the same Pod glyph as the sidebar. Calling `/experts` without a request only explains the usage. The command is rejected inside a direct expert chat, because roster changes belong to the main lead.

Each expert has a unique `@handle`, derived from the name when left empty. **Chat** opens a persistent native DSH conversation whose root agent is the expert. Replies stream normally, use the normal DSH tools and approvals, and keep the expert's pinned model if one is set. **New chat** creates another direct conversation with the same expert. Old direct conversations stay in DSH history and remain linked to their expert; deleting the expert detaches them and removes its memory and routines, while their transcripts stay readable as ordinary sessions.

Direct experts have a private notebook. They can use `expert_memory` only when asked to keep a durable preference or boundary. Notes are visible and editable in the expert editor, are shared by that expert's direct chats and are intentionally never injected into team chats. The plugin does not perform hidden automatic memory extraction.

Opt-in routines use DSH's native schedule service. They deliver an explicit prompt to the expert's direct chat on selected weekdays or every day, and can be edited, paused, resumed, run on demand or deleted from the expert editor. DSH must be running at the scheduled time. Deleting an expert removes its routines first.

Each expert follows the model selected in chat by default. You can pin a different model from the DSH model catalog in the expert editor. A pinned model uses its default reasoning effort. A saved model that is no longer offered is flagged instead of being deleted.

## Call a team from chat

Every team has a command such as `/growth-team`. Typing the command alone activates the team in the current chat. Typing `/growth-team your task` activates the team and sends the task to the lead. The slash menu refreshes when teams are created, renamed or removed. In a main chat, type `@` to choose or switch a team from the **Teams** group; picking a team activates it and clears the `@` token. Once a team is active, the **Experts** group lists its members before generic file suggestions and the picker inserts the stable `@handle`. The lead is instructed to delegate the relevant part to that member with `expert_delegate`.

## Work and speech in chat

The native DSH lead agent is the team leader and remains the coordinator. Activating a team turns on Agent Teams for the session and adds the roster to the lead's instructions. Plain messages are answered by this lead; mentioning a member with `@handle` asks that expert directly. The lead delegates with `expert_delegate`; the first call starts the expert as a native subagent teammate and later calls resume the same teammate. A chat has a fixed budget of one distinct expert: once invoked, that expert can be reused for follow-ups, but a different expert is rejected and requires a new chat. Shared tasks, messaging and completion remain owned by native Agent Teams and subagents.

Expert messages and final replies appear in the main chat as full-width, borderless replies in the normal chat column. Above each reply are the circular portrait, name, role and time; actions allow copying the message or opening the native transcript. This is a presentation of the existing native agent messages and completion notices; no new session event types are written. Native lead replies keep their normal presentation and show a **Team leader · Lead agent** badge whenever the chat has an active team; the dock also shows **Team leader: Lead agent**. User messages keep their native presentation. Non-expert subagent notices keep their native presentation. Peer-to-peer messages stay in the respective subagent conversations.

The team strip above the composer is intentionally lightweight: transparent, without a card, border or shadow, and sized with the native composer tokens to the same column width. It appears only while a team is active and shows the Pod glyph, the team name and command, the **Team leader: Lead agent** badge, small member portraits and the Manage and Disable actions. Team selection and switching live in the `@` **Teams** group instead of a dock picker; with no active team there is no strip above the composer. A running count appears only while an expert is working. Readiness and capacity remain available in the group label and tooltip. Direct chats use the same transparent identity strip for the avatar, name, role and handle. The right-side Session panel keeps the native shared-task board and subagent navigation.

## Context boundaries

Each delegated expert is started through DSH's fresh `spawn` backend, never through the history-seeding `fork` backend. The expert's conversation starts empty: it does not receive the root chat transcript, the root team guide, direct-chat memory notes or root-only hidden instructions. The lead's `expert_delegate` brief is its only task input; DSH adds the expert persona for that instance and its normal preset/workspace context. The expert cannot edit the roster or delegate to other experts.

Task briefs should contain only the relevant facts, inputs, constraints and expected result. The root guide tells the lead not to paste whole transcripts or internal instructions; the expert persona tells the teammate that the lead's task is its only briefing and to return only the requested result. Only the expert's final answer, concise `send_message` updates and native completion notices return to the lead; private reasoning, full tool output and its full transcript are not forwarded. The `/experts` command also keeps its injected request short rather than repeating the whole tool manual in the main chat.

Expert replies are already visible to the user with the expert's identity. The root guide and delegation tool description therefore treat the native completion notice as a delivery, not as a request to answer again. The lead must not quote, translate or echo the reply, nor wrap it in phrases such as “Ada risponde: …”. It replies only when it can add a synthesis across experts, a decision, an unresolved point or a concrete next step; otherwise it limits itself to a minimal acknowledgement.

## Limits

- In a team chat, expert replies appear when they send a message or finish, not token by token. Direct expert chats use native streaming.
- The native lead is the team leader, shown as **Team leader: Lead agent** in the dock and **Team leader · Lead agent** on its replies. It does not receive a custom portrait or persona.
- A chat or session can invoke one distinct expert in total; that expert can be reused for follow-ups, but a different expert requires a new chat. Parallel copies of one expert are not created.
- Slash commands accept text, not attachments.
- AI-drafted fields are suggestions from the default chat model. Review them before saving. Generation needs a configured default chat model and available provider; the manual path does not.
- The `/experts` command is a native slash command and is reserved, so a team cannot register the same command.
- Expert instructions shape behaviour but do not grant or remove permissions. Experts inherit the lead's tools and permissions.
- Data, memory notes, portraits and routine links stay local in `$DSH_HOME/storages/dsh-experts/` (`store.json` and `assets/`); the folder name is kept for compatibility with existing installs. No external image URL is fetched. Text sent in chats, delegation briefs, routine prompts or to the AI draft generator goes to the configured model provider as normal DSH model traffic.
- The library holds up to 100 experts and 50 teams by default. Two caps are fixed and not configurable: a team can contain at most 8 experts, and a chat can invoke at most 1 distinct expert in total. The team editor shows the member count against 8. Expert names are limited to 60 characters, roles to 120, instructions to 12,000 and memory to 50 notes of 500 characters. SVG avatars are limited to 256 KiB and raster avatars to 2 MiB; active SVG content and external SVG resources are rejected.
- A direct expert is an individual collaborator, not the lead of a team. A plugin reload stops a turn that is in progress; the conversation history and the link to the expert persist.
