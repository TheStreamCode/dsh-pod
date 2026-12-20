# Security policy

## Supported versions

Security fixes are provided for the latest release on the main branch.

## Reporting a vulnerability

Please report suspected security issues privately through the repository's **Security** tab using **Report a vulnerability**. Do not open a public issue containing real expert instructions, memory notes, chat transcripts, routine prompts, workspace paths, credentials or other private data; use synthetic examples and redact screenshots.

## Design boundary

Pod has no runtime dependencies, no telemetry and no built-in network client. Chats and delegated work run through DSH's native agent, Agent Teams, subagent and model services; AI draft generation sends the expert brief to the current default chat model through `ctx.llm`. Text in chats, delegation briefs, routines and AI drafts therefore reaches the configured model provider as normal DSH model traffic. Model-visible data includes expert instructions, private memory notes in a direct expert chat, routine prompts and task briefs. Memory notes are not returned by the lead's model-facing `experts` tool, and team and delegated contexts never receive them. Nothing in the plugin sends data anywhere else.

All `/api/dsh-experts` routes, including the catalog, model catalog, memory, routines, session view and avatar routes, require the authenticated owner principal; non-owner Peers receive 403 before any data is read or written. Uploaded and imported avatars are validated by bytes. SVG avatars are screened for active content and external references, and CSS backslash escapes are decoded first so forms such as `@\69 mport` or `url(\68 ttps://…)` are caught. SVG bytes are served as text with a sandboxed CSP so the browser builds an image-only Blob URL, which is the actual barrier. The SVG screen is a best-effort denylist, not a complete sanitizer: HTML/XML character references and other exotic constructs are not exhaustively covered, so treat SVG avatars as coming from trusted sources. The bundled Gaze 3D SVGs come from the CC0 DiceBear pack recorded in `assets/gaze-3d/manifest.json`; no image URL is fetched from the network.

Plugin data lives locally under `$DSH_HOME/storages/dsh-experts/` in `store.json` and content-addressed `assets/` files. The directory name is kept for compatibility with existing installs. It stores experts, teams, session and direct-chat links, handles, memory notes and avatar references, and it is not encrypted. Routines live in DSH's native schedule service and target an expert's direct chat; they only fire while DSH is running. AI drafts are returned to the editor and saved only when you confirm the form. Deleting an expert removes its memory notes and direct-chat links and removes its routines through the schedule service; its native DSH transcripts remain in DSH history. Credentials and API keys are not required by Pod and must not be stored in instructions, memory notes, routine prompts or the store. Do not paste secrets into expert content: it is sent to the configured model provider and stored unencrypted.

Changes that add dependencies, telemetry, a network client, remote image loading, non-owner access, transcript copying into expert contexts, memory in team chats, automatic routine creation or hidden draft persistence are out of scope.
