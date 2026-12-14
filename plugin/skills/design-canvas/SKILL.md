---
name: design-canvas
description: Open, create, revise, or verify an Open Design artboard in a Codex conversation. Use when the user asks to open the canvas, try the installed plugin, or create a page with Open Design.
---

On Codex desktop, call the registered Open Design MCP tool `open_design_canvas` in this conversation. To reopen a saved canvas, pass its project ID. Use the returned project ID with `create_artboards` or `read_artboard`. Codex renders the tool result as an editable canvas in the side panel.

If the tool is missing, discover the plugin tools once. If still unavailable after installation, ask the user to start a new Codex chat and open Open Design there. Do not start a standalone stdio client, create a local HTML file as a substitute, open a browser panel, or link an exported preview for this workflow. Export a file only when the user requests an export. In the CLI, use `openInBrowser: true` when the user asks to open the canvas in a browser.
