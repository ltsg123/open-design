# Rebuild the Open Design demo

Run these commands from the repository root with Node.js 20+, the project dependencies, Codex CLI with app-server support (tested with 0.172.0), Chrome or Chromium and FFmpeg with libx264 and AAC. Set `CODEX_CLI`, `CHROME_PATH` and `FFMPEG` if the executables are outside the usual search paths. Set `CODEX_ICON` to a local Codex icon if needed. Without the macOS app icon or an override, the film uses a terminal glyph. The reference capture uses macOS system fonts. Line wrapping, timestamps and version details may vary.

```sh
set -e
npm run build
work=$(mktemp -d)
node scripts/showcase/capture.mjs "$work/frames"
node scripts/showcase/workflow.mjs "$work/frames"
node scripts/showcase/score.mjs "$work/music.pcm"
for lang in en zh
do
  node scripts/showcase/render.mjs "$work/frames" "proof-$lang" "$work/proof-$lang"
  node scripts/showcase/render.mjs "$work/frames" "$lang" "$work/$lang.mp4" "$work/music.pcm"
  node scripts/showcase/teaser.mjs "$work/$lang.mp4" "$work/$lang.gif"
done
printf 'Review the exports in %s\n' "$work"
```

Both captures use temporary project data and browser profiles. The first loads the [sample artboards](../../examples/README.md) with a local MCP server for the dashboard, player, alignment and delivery scenes.

The second starts an isolated Codex app-server with temporary configuration and an ephemeral thread. It checks that Codex returns the compiled canvas unchanged and routes the Daymark MCP calls through that thread. A browser fixture handles the embedded UI protocol and records the outgoing comment. The script verifies the project, target, message and status, applies the color change through `update_artboard` and checks that all remaining HTML, including the manual edit, is unchanged. It then approves the edit and measures the gap in a read-only copy.

The chat is a scripted visualization. No signed-in desktop session or online model is used. The itinerary interaction comes from [local demo code](route.mjs) applied to the approved HTML read back through Codex. Open `$work/frames/daymark-en.html` or `$work/frames/daymark-zh.html` to try it. The capture tests all six days and Escape in both languages.

The timeline composites captured states with keyframed camera moves, clicks and translated chapter titles. The score is generated locally from oscillators and seeded percussion. The 64-second movies use 1920 × 1080 at 30 fps. The GIFs are silent excerpts.

Review the proof frames, play both videos and verify the measurements, version thumbnails and delivery selection. The 64-second movies go in `docs/open-design-full.mp4` and `docs/open-design-full.zh-CN.mp4`. Keep their optional GIF excerpts in the working directory.

## Claude Design comparison

Use the same working directory and approved Daymark captures. To use the local Claude application icon on macOS, first point `CLAUDE_ICON` to a PNG rendition of the installed icon. Without it the renderer uses a lettermark.

```sh
node scripts/showcase/compare-frames.mjs "$work/frames"
node scripts/showcase/compare-score.mjs "$work/compare.pcm"
for lang in en zh
do
  node scripts/showcase/render.mjs --compare "$work/frames" "proof-$lang" "$work/compare-proof-$lang"
  node scripts/showcase/render.mjs --compare "$work/frames" "$lang" "$work/compare-$lang.mp4" "$work/compare.pcm"
  node scripts/showcase/teaser.mjs "$work/compare-$lang.mp4" "$work/compare-$lang.gif" --compare
done
```

The 40-second movies go in `docs/claude-design-comparison.mp4` and `docs/claude-design-comparison.zh-CN.mp4`. Their silent excerpts are optional working files. Check the opening, both feedback controls, the version thumbnails, the browser interaction and the final URL before replacing them.

The comparison follows the [Claude Design tutorial](https://academy.claude.com/tutorials/using-claude-design-for-prototypes-and-ux) and [handoff guide](https://support.claude.com/en/articles/14604416-get-started-with-claude-design). It illustrates a shared brief. Claude appears through four desktop control details in `reference/` and the original animated Marea sketch in `sail.js`. No Claude conversation, private artwork or generated model output appears. Both chats and the handoff graphic are illustrative. The version comparison belongs to Open Design. The final browser sequence samples the CSS animations from the local Daymark implementation at 30 fps.

## 55-second README film

Run the first two sections to prepare the shared frames, including the route animation. Use the same icon paths and working directory. The launch renderer uses additional captures in two subdirectories of the frames folder.

```sh
node scripts/showcase/launch-capture.mjs "$work/frames/extra"
node scripts/showcase/launch-player.mjs "$work/frames/player"
node scripts/showcase/launch-score.mjs "$work/launch.pcm"
for lang in en zh
do
  node scripts/showcase/render.mjs --launch "$work/frames" "proof-$lang" "$work/launch-proof-$lang"
  node scripts/showcase/render.mjs --launch "$work/frames" "$lang" "$work/launch-$lang.mp4" "$work/launch.pcm"
  node scripts/showcase/teaser.mjs "$work/launch-$lang.mp4" "$work/launch-$lang.gif" --launch
done
```

The 55-second H.264/AAC movies and their silent previews use `docs/open-design` and `docs/open-design.zh-CN` with the MP4 and GIF extensions. The release job includes these two main movies. The 40-second comparison and 64-second walkthrough stay available separately from each README.

The new captures verify three artboards in the same view and a text edit performed within the canvas. After editing the track name, the script reads the saved HTML through Codex. The phone scene uses a standalone, silent Petal prototype with local playback controls and animated artwork. Open `$work/frames/player/petal-player.html` to try it. Its clock runs independently of the original video score. The opening Claude Design example and chat sequences use the same illustrative approach as the comparison film.

Check the pointer when dragging the heading, the exact wording on the comment, the button color and both version thumbnails. Confirm the dashboard changes its totals, the phone animation starts, the read-only gap measures 29 px, the route reaches day three and the GitHub URL is legible at the end.
