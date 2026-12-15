<div align="center">

# Open Design

**Edit designs alongside Codex.**

Drag elements on a live HTML canvas. Pin a comment, then ask Codex to apply it while keeping your edits.

[Download the ZIP](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip) · [Watch the 24-second demo](docs/open-design.mp4?raw=true) · [Releases](https://github.com/ltsg123/open-design/releases) · [Examples](examples/README.md) · [简体中文](README.zh-CN.md) · [MIT](LICENSE)

</div>

[![Drag the FLUX title to the center, then turn the blue poster orange without moving the title or changing the weekend pass.](docs/open-design.gif)](docs/open-design.mp4?raw=true)

Drag the FLUX title to the center and click the blue background. Leave a comment asking for bright orange, then ask Codex to apply it. The title stays centered and the lime pass stays intact.

<sub>Recorded with the live Open Design plugin loaded through Codex. The demo uses the native English interface in 1.4.0, a scripted conversation and prepared artwork. Generation time is omitted.</sub>

## Install

For a local desktop session, install [Node.js 20 or later](https://nodejs.org/) and choose one installation method.

**In Codex** — Send this request to Codex, or run the [CLI commands](docs/cli.md#install) yourself. Restart Codex when installation finishes.

> Install Open Design from ltsg123/open-design on GitHub using the instructions in docs/cli.md. If it is already installed, use the same method to update it. Keep my local artwork and settings. Ask before changing conflicting plugins or custom configuration.

**With a ZIP** — Extract [open-design.zip](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip) and run this command in the extracted folder.

```sh
node install-codex.mjs
```

Restart Codex. You can verify the ZIP against `SHA256SUMS` on the [release page](https://github.com/ltsg123/open-design/releases/latest).

**Update Open Design** — Back up your projects and Codex configuration. Use the [marketplace update commands](docs/cli.md#update) or rerun the installer from the latest ZIP, depending on how you installed it. Restart Codex.

## Try it

**Language** — Starting in 1.4.0, Open Design follows the host language, then the browser language. Chinese locales use Simplified Chinese. Other locales use English. Open the project menu at the top left to switch languages or restore **Automatic**. Your designs and comments stay in their original language.

**Bring your own design.** Starting with 1.3.13, connecting Open Design sends no global design instructions. Keep your existing design system, references and workflow. Try “Show this HTML in Open Design at its original size and change just the headline.” External assets and fonts may be unavailable in the sandbox. Use Play for scripted interactions.

> Use Open Design to create a poster and weekend pass for FLUX, a Berlin music festival. Use electric blue, lime and liquid chrome.

Drag the title into place. Select the poster background and pin the comment “Change the background to bright orange.” Then send this follow-up.

> Apply my comment. Keep the title where I moved it.

Use the side panel in a compatible desktop host, or ask Codex to open the canvas in a browser. Drag a title bar to move a board, double-click text to edit it, or select an element to comment. Export an HTML page, PNG, PDF or project ZIP. Raster and PDF exports require Chrome, Chromium or Edge.

## Examples

Open the [editable HTML files and prompts](examples/README.md) in Codex. The four artboards work offline.

[![Daymark travel website, Petal music player, FLUX poster and festival pass](docs/examples.png)](examples/README.md)

## Local lab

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
