# Open Design

An editable HTML canvas for Codex. Compare two concepts side by side, drag the title into place, and leave a comment on the illustration. Ask Codex to apply your notes while keeping your edits.

[Download the ZIP](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip) · [18-second demo](https://github.com/ltsg123/open-design/releases/latest/download/open-design.mp4) · [Releases](https://github.com/ltsg123/open-design/releases) · [简体中文](README.md)

![Moving the poster title, commenting on the sun, changing the accent color and exporting the finished web page](docs/open-design.gif)

## Install

With the Codex CLI, run the following commands and restart Codex.

```sh
codex plugin marketplace add ltsg123/open-design --ref marketplace
codex plugin add design-canvas@design-canvas
```

Alternatively, install [Node.js 20+](https://nodejs.org/), extract [open-design.zip](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip), run `node install-codex.mjs` from that folder and restart Codex. The installer registers a user-level MCP server. Choose one installation method. Existing Design Canvas users can keep their files in `~/.design-canvas/boards`. The plugin and server IDs remain compatible. If an older marketplace has the same name, check its source before switching.

## Try it

> Use Open Design to create a Japanese island travel poster and a ferry itinerary on two artboards. Make the sunset color adjustable.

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
