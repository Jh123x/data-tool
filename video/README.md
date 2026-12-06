# Video assets

The walkthroughs are rendered from `video/src` with Remotion. The README also
contains two screenshots that show the current converter and the video cards.

`video/manifest.json` records the source and generated-file hashes. CI checks it
so an edit cannot land with stale MP4s, posters, or README screenshots.

## Change a walkthrough

```bash
npm run video
```

This renders all three MP4s and posters into `public/videos` and updates the
video section of `video/manifest.json`.

If the rendered posters changed, regenerate `docs/video-guides.jpg` and then run:

```bash
npm run manifest:video-guides
```

## Change the UI or sample data

The main README screenshot is `docs/screenshot.jpg`. Regenerate it from the app
at **1440×1000** with the Customers sample loaded, then run:

```bash
npm run manifest:main-screenshot
```

The video-guides screenshot is `docs/video-guides.jpg`. Regenerate the `#docs`
section at **1440 px wide**, then run:

```bash
npm run manifest:video-guides
```

## Check locally

```bash
npm run assets:check
```

The same check runs in CI before `npm test`. Failure messages name the stale
file and the command needed to refresh it.
