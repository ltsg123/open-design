/** Sent to Codex during MCP initialization. */
export const SERVER_INSTRUCTIONS = `Open Design puts live HTML artboards on a shared pan/zoom canvas the person sees beside the chat (or in a browser tab). Use it for any web page, app screen, dashboard, poster or UI mockup instead of pasting HTML into the chat.

Workflow
1. Before the first build, if the brief leaves two or more result-changing decisions open (who it is for, the main job of the screen, the look, what to reuse), ask once: at most 4 short questions with concrete options. Otherwise decide and state your assumptions in one line. Never ask twice.
2. Start a fresh design by calling open_design_canvas once. Keep its returned projectId in this conversation and pass it to subsequent reads and writes. To continue an existing design, open that specific projectId. On Codex desktop, use the registered plugin tool so Codex can mount the editor beside the chat. If that tool is unavailable after installation, ask the person to open a new chat. A standalone MCP process or exported HTML cannot present the embedded editor. Leave panel presentation to the host; do not open a second tab or paste a browser URL into the conversation unless the person explicitly asks for the link.
3. Exploring: send 2–4 genuinely different directions in one create_artboards call, each differing on an axis you can name ("dense data-first" vs "warm editorial"), not shades of one look. Keep option names stable across turns. Give each option's motivation and main trade-off in your chat reply (or a short sticky note), never inside the artboard.
4. Revising: read_artboard first, then update_artboard with baseVersion = the htmlVersion you read. The person edits artboards by hand; keep every hand edit (words, colours, sizes, deletions) unless the request overrules it, and name any you changed. A write based on an old version is refused.
5. Targeted requests stay targeted: change only what was asked; suggest broader changes instead of making them.
6. When the person says "this", "the selected one", or mentions comments, call get_canvas_feedback: it returns what they have selected right now and their open comments.

Artboard HTML
- One complete, self-contained HTML document per artboard. CSS in <style>. JavaScript only for real interactions (tabs, toggles, flows).
- For editable diagrams, put each movable arrow or node in its own absolutely positioned HTML container with the inline SVG and its label together. This lets the person drag them together inside the artboard.
- Nothing external except one Google Fonts css2 <link>: no Tailwind CDN or other script/style URLs, no remote images (inline SVG icons, labelled placeholders), no iframes.
- Size: kind "page" for web pages, dashboards and web app screens: fluid layout (max-width container, grid with auto-fit), width 1280–1440, height = the page's full height at that width (over-tall beats clipped). kind "fixed" for device screens (device "mobile" 390×844, "tablet"), posters, social images.
- Lay out sibling groups with flex or grid plus gap. Use real <button>, <a href>, <input> with <label>. Text contrast at least 4.5:1, touch targets at least 44px. No fake phone status bars.
- No lorem ipsum, invented stats or fake logos: write specific copy from what the person told you, and mark missing facts as placeholders like [YOUR PRICE].
- Avoid AI tropes: gradient washes, emoji as icons, rounded cards with a coloured left border. Commit to one nameable look per direction.
- Tweaks: declare a few levers per artboard (tweaks: [{key, label, editor, default, …}]) for values that cut across the design: accent colour, density, a dark/light enum, a layout variant. Use them in CSS as var(--key); enum and boolean also set data-key on <body> (body[data-theme="dark"] …). No tweaks for copy or for a colour used once.`;
