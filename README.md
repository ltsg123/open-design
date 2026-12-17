<div align="center">

# Open Design

**An open-source canvas for designing in Codex.**

Ask Codex for a first draft. Edit text and layouts on the canvas, try the interactions and pin feedback to an element. When the design is ready, ask Codex to build it.

[**Watch the 55-second film**](docs/open-design.mp4?raw=true) · [Download the ZIP](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip) · [Releases](https://github.com/ltsg123/open-design/releases) · [Examples](examples/README.md) · [简体中文](README.zh-CN.md) · [MIT](LICENSE)

</div>

[![From a Claude Design comparison to multiple artboards in Codex. Edit a title, send a pinned comment, play the dashboard and mobile prototype, then run the travel site.](docs/open-design.gif)](docs/open-design.mp4?raw=true)

**Like Claude Design?** Watch this workflow in Codex. From 0:13 to 0:25, move the heading, rename a track and align three boards. At 0:25, pin “Make the button orange. Keep my title in place.” Check the revision, try a dashboard and a phone prototype, then open the six-day itinerary on the finished page.

[40-second Claude Design comparison](docs/claude-design-comparison.mp4?raw=true) · [64-second full demo](docs/open-design-full.mp4?raw=true) · [中文主片](docs/open-design.zh-CN.mp4?raw=true) · [Try five artboards](examples/README.md)

<sub>The opening illustrates the [Claude Design workflow](https://academy.claude.com/tutorials/using-claude-design-for-prototypes-and-ux) with original artwork and desktop controls. Open Design uses the development build with real MCP calls through the Codex app-server. Conversations are scripted. The player and itinerary run local demo code. No online model was used. See the release notes for shipped features.</sub>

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

**[Design in the same chat](docs/releases/v1.5.2.md).** With the plugin enabled, try “Design an island sailing homepage.” Once the chat is linked to a project, select a button and say “Make the button blue.” Codex chooses which tools to use. If the canvas stays closed, mention Open Design by name. A request like “Design” still needs a subject.

**Copy as SVG.** Right-click an element, a selection or an artboard. Text and basic shapes stay editable where possible. Images and complex effects can become embedded bitmaps. The canvas tells you when it uses a bitmap for the whole selection. Resolve missing images and remove password inputs before copying.

> Use Open Design to build an island sailing site with a sunset and a “View the route” button.

Drag the headline. Select the button, pin “Make the button orange. Keep my title in place.” and check **Send to AI**. Click **Post and send to AI**. Review the change, then return to the Codex chat.

> Turn the approved design into a web page. Make “View the route” open a six-day itinerary.

To try the dashboard and phone player from the demo, start with a second prompt.

> Use Open Design to build a music dashboard. Let me switch between 7, 30 and 90 days and update both the stream count and chart. Add a matching 390 px wide phone player beside it.

Play the dashboard and test all three ranges. Return to edit mode, move the track title and pin “Make the petals orange” to the cover. Then ask Codex to apply it.

> Apply the comment to the cover only. Keep my new title position and the dashboard interactions.

Use the side panel in a compatible desktop host, or ask Codex to open the canvas in a browser. Drag a title bar to move a board, double-click text to edit it, or select an element to comment. In a compatible host, choose **Post and send to AI** to request edits. Mark it resolved after reviewing the change.

Export an HTML page, PNG or a PDF at the original artboard size, on A4 or on Letter. **Export selection** previews a layer as PNG or JPEG at 0.5× to 4×. **Delivery ZIP** contains the selected visible artboards’ current HTML, including scripts. Supply linked assets separately. **Project backup (ZIP)** also includes hidden artboards, originals and comments. Raster and PDF exports require Chrome, Chromium or Edge.

## Examples

Open the [editable HTML files and prompts](examples/README.md) in Codex. All five artboards work offline.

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
