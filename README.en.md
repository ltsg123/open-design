# Open Design

An editable HTML canvas for Codex. Compare two concepts side by side, drag the title into place, and leave a comment on the illustration. Ask Codex to apply your notes while keeping your edits.

[Download the ZIP](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip) · [Codex demo](https://github.com/ltsg123/open-design/releases/latest/download/open-design.mp4) · [Releases](https://github.com/ltsg123/open-design/releases) · [简体中文](README.md)

[![Open a poster and a menu in Codex, move the headline and ask Codex to apply a comment about the color of the cup.](docs/open-design.gif)](https://github.com/ltsg123/open-design/releases/latest/download/open-design.mp4)

<sub>The demo pairs a scripted conversation with the live canvas loaded through Codex. It uses prepared artwork and skips generation time.</sub>

## Install

With the Codex CLI, run the following commands and restart Codex.

```sh
codex plugin marketplace add ltsg123/open-design --ref marketplace
codex plugin add design-canvas@design-canvas
```

Alternatively, install [Node.js 20+](https://nodejs.org/), extract [open-design.zip](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip), run `node install-codex.mjs` from that folder and restart Codex. The installer registers a user-level MCP server. Choose one installation method.

## Upgrade from Design Canvas

Keep `~/.design-canvas/boards` and back up your Codex config. The plugin and server IDs are unchanged. Use the same method you used to install, then restart Codex.

**Marketplace** — Check the source with `codex plugin marketplace list`. For either the original official marketplace or this GitHub repository, run both commands in place.

```sh
codex plugin marketplace upgrade design-canvas
codex plugin add design-canvas@design-canvas
```

**Standalone installer, including 1.3.0** — The legacy automatic update channel has retired. Extract the latest [open-design.zip](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip) and run `node install-codex.mjs` there. Keep any custom MCP configuration separate to avoid duplicate registrations.

## Try it

> Use Open Design to create a poster and a menu for a morning coffee shop. Use blue and cream with a smiling orange cup.

Use the side panel in a compatible desktop host, or ask Codex to open the canvas in a browser. Drag a title bar to move a board, double-click text to edit it, or select an element to comment. Export an HTML page, PNG, PDF or project ZIP. Raster and PDF exports require Chrome, Chromium or Edge. The interface currently uses Chinese and English labels.

To try the included sample projects without a Codex account, use Git, Bash and Node.js 20+.

```sh
git clone https://github.com/ltsg123/open-design.git
cd open-design
npm ci
npm run build
npm run lab
```

Open [the local lab](http://127.0.0.1:7458/). Lab projects, screenshots and reports stay in `data/canvas-lab/`. Lab previews only work locally.

## Privacy and contributions

Projects are stored locally. Codex can read artboard content and annotations through MCP. Host data policies apply, and external resources in HTML may make network requests. Publishing has no default endpoint. Only publish to a trusted HTTPS service after reviewing the visible boards across all pages, including their HTML and scripts. Set `DESIGN_CANVAS_DISABLE_UPDATE_CHECK=1` to disable GitHub release checks.

Run `npm test` with Chrome or Chromium before contributing. Keep customer data and credentials out of [public issues](https://github.com/ltsg123/open-design/issues). See [security notes](SECURITY.md) and the [MIT license](LICENSE).

Independently maintained by [ltsg123/open-design](https://github.com/ltsg123/open-design). Unaffiliated with [nexu-io/open-design](https://github.com/nexu-io/open-design).
