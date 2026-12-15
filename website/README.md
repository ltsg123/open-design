# Open Design website

Open `website/index.html` from a checkout to preview the landing page. The page uses the plugin logo, the README video and two local renders created for the FLUX artwork. The interactive poster is a browser sample. It has no connection to saved projects or Codex.

From the repository root, use Node.js 20 or later to build the static site.

```sh
node website/build.mjs
```

Serve the contents of `dist-release/site/` together. The video stays in a separate file so it only loads on demand. This build omits the local preview notice. Verify the installation links against the published release before deploying.

To create a single HTML file that includes the video and all artwork, run this command.

```sh
node website/build.mjs --offline dist-release/Open-Design-site.html
```

This offline preview retains the local preview notice. GitHub links and plugin installation require an internet connection.

## Checks

- Try the page at 320, 390 and 1440 CSS pixels. Verify there is no horizontal scrolling.
- Drag the FLUX heading, change the background and reset the poster. Tab to the heading and try the arrow keys.
- Play the full demo, then close it with Escape. Playback should pause.
- Switch installation methods with the keyboard. Compare copied commands with [the CLI guide](../docs/cli.md).
