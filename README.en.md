# Open Design

An editable HTML canvas for Codex. Compare two concepts side by side, drag the title into place, and leave a comment on the illustration. Ask Codex to apply your notes while keeping your edits.

[Download the ZIP](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip) · [Codex demo](https://github.com/ltsg123/open-design/releases/latest/download/open-design.mp4) · [Releases](https://github.com/ltsg123/open-design/releases) · [简体中文](README.md)

[![Open a poster and a menu in Codex, move the headline and ask Codex to apply a comment about the color of the cup.](docs/open-design.gif)](https://github.com/ltsg123/open-design/releases/latest/download/open-design.mp4)

<sub>The demo pairs a scripted conversation with the live canvas loaded through Codex. It uses prepared artwork and skips generation time.</sub>

## Install

**In Codex** — Send this request to Codex, or run the [CLI commands](docs/cli.md#install) yourself. Restart Codex when installation finishes.

> Install Open Design from ltsg123/open-design on GitHub using the instructions in docs/cli.md. If it is already installed, use the same method to update it. Keep my local artwork and settings. Ask before changing conflicting plugins or custom configuration.

**With a ZIP** — Install [Node.js 20+](https://nodejs.org/), extract [open-design.zip](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip), run `node install-codex.mjs` from the extracted folder, then restart Codex. You can verify the ZIP against `SHA256SUMS` on the [release page](https://github.com/ltsg123/open-design/releases/latest).

**Update Open Design** — Back up your projects and Codex configuration. Use the [marketplace update commands](docs/cli.md#update) or rerun the installer from the latest ZIP, depending on how you installed it. Restart Codex.

## Try it

**Bring your own design.** Starting with 1.3.13, connecting Open Design sends no global design instructions. Keep your existing design system, references and workflow. Try “Show this HTML in Open Design at its original size and change just the headline.” External assets and fonts may be unavailable in the sandbox. Use Play for scripted interactions.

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

[Privacy policy](docs/privacy.md) · [Terms of use](docs/terms.md) · [Support](docs/support.md)

Projects are stored locally. Codex can read artboard content and annotations through MCP. Host data policies apply, and external resources in HTML may make network requests. Publishing has no default endpoint. Only publish to a trusted HTTPS service after reviewing the visible boards across all pages, including their HTML and scripts. See [configuration](docs/development.md) to disable GitHub release checks.

Run `npm test` with Chrome or Chromium before contributing. Keep customer data and credentials out of [public issues](https://github.com/ltsg123/open-design/issues). See [security notes](SECURITY.md) and the [MIT license](LICENSE).

Independently maintained by [ltsg123/open-design](https://github.com/ltsg123/open-design). Unaffiliated with [nexu-io/open-design](https://github.com/nexu-io/open-design).
