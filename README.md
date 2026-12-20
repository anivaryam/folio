# Folio

**Your content, in flow.**

A focused, single-tab workspace for the Word to HTML Converter, Image Extractor,
and Image Resizer.

**Live:** https://anivaryam.github.io/folio/

## Your everyday workflow

- **Word to HTML:** Regular, Blogs, and Shoppables modes; live Code, Preview, and
  Blocks views; validation, custom spacers/CSS, rich clipboard copy, Shopify image
  library, and optional link checking.
- **Image Extractor:** paste Word/Google Docs content or open a Google Docs ZIP;
  keep originals, select and regroup images, split/merge groups, and combine them.
- **Image Resizer:** custom dimensions, percentage sizing, common sizes and saved
  client placements; fill/fit/stretch, crop positioning, PNG/JPG/WebP, quality and
  file-size limits; individual/ZIP downloads and settings-only share links.
- Send selected extracted images to Resizer without clearing its existing queue
  or changing its settings.

Switch using the sidebar, or **Alt + Shift + 1 / 2 / 3**. Visited tools remain
mounted, preserving editing history, scroll position, selections, and results.
Drafts, queued image bytes, and completed resize results are saved in the
app-specific IndexedDB database and restored after reload. Library metadata and
client presets have Folio-specific localStorage keys, separate from the original
site's tools.

Browser storage is **not a backup**: clearing site data, using private browsing,
changing browsers/devices, or storage eviction can remove drafts. Download
important outputs. If storage is blocked or full, Folio warns once and keeps
working in the current tab.

## Privacy and network use

Conversion, image resizing, combining, and draft storage happen on your device.
There are no accounts, analytics, or document-upload services.

External image URLs still contact their image hosts and depend on their CORS
policies. Clicking **Check Links** sends the links—not your whole document—to the
existing RosettaScript link-checker service. It is optional; GitHub Pages itself
does not run a backend.

## Develop and verify

Use a current Node.js 22 LTS release.

```sh
npm ci
npm run dev
```

Open the `/folio/` URL printed by Vite.

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright starts and cleans up its own production preview server. If
`proc-compose` is installed, `proc-compose verify -- npm run test:e2e` provides a
readiness/cleanup receipt instead. To exercise the deployed site using synthetic
fixtures only:

```sh
FOLIO_URL=https://anivaryam.github.io/folio/ npm run test:e2e
```

## Deployment

`.github/workflows/deploy.yml` verifies lint, types, unit tests, dependency audit,
production build, and browser workflows before deploying `main` to GitHub Pages.
Pull requests run the same checks without deployment. Assets use Vite's `/folio/`
base; navigation does not depend on server-side routes.

## Source and license

The processing engines, supporting UI, and regression tests were extracted from
[anivaryam/anivaryam.github.io](https://github.com/anivaryam/anivaryam.github.io)
at `f9d6e3b7e1dcf40c3d8216b7ac33a37b0c9fe7c8`, retaining the original MIT license
and copyright. The original site remains unchanged.

The approved compact interface is retained in
[`docs/design/approved-mockup.html`](docs/design/approved-mockup.html).
