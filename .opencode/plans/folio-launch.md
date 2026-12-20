# Folio launch

## Authorized outcome
Standalone working version of the approved compact Folio mockup, deployed to a
new public GitHub Pages project. Original site unchanged.

## Source and extraction
- Source checkout: `/home/anivaryam/.local/share/opencode/worktree/1bd375/folio-workspace-mockup`
- Source HEAD: `f9d6e3b7e1dcf40c3d8216b7ac33a37b0c9fe7c8`
- Approved design: `docs/design/approved-mockup.html`
- Reuse the three React tool components, their processing/validation engines,
  required shared UI/hooks, original MIT license, and relevant regression tests.
- Do not duplicate conversion, extraction, resize, or filename algorithms.
- Existing link-checker service remains an optional explicitly invoked feature.

## Acceptance / gates
1. All existing tool modes and controls remain functional.
2. Compact lavender Folio shell; only the requested three tools.
3. Tool switching preserves drafts, image queues, selections, settings, results,
   editing/scroll state; inactive tools cannot intercept paste.
4. Device-local text/settings and binary drafts restored after reload; storage
   failures warn and fall back to the current session without claiming a save.
5. Extracted images can be appended to Resizer without clearing its queue/settings.
6. Lint, typecheck, extracted engine/component tests, focused new regression tests,
   production build, and real desktop/mobile browser flows pass before publish.
7. Pages serves the tested build at `/folio/`; verify live conversion, upload,
   resize/download, switching, and reload against the deployed artifact.

## Compatibility / rollback
New repository and app-specific storage namespaces. No existing site data is
migrated, removed, or overwritten. Keep source checkout and mockup intact.
Pages rollback is redeployment of a prior verified commit; never force-push or
delete browser drafts as part of deployment.

## Deployment inventory
- Repository: `https://github.com/anivaryam/folio` (created, public)
- Intended site: `https://anivaryam.github.io/folio/`
- Durable local checkout: `/home/anivaryam/projects/folio`
- Branch: `main`
- Initial release commit: `1aacf92daf5c92928c00ac786d46d1fdf5260004`.
- Latest runtime release: `c988fc34ab97c1c72d7df6f93146b8124b4fca23`
  (dark three-icon rail); public verification recorded below.
- Pages mode: workflow; site: `https://anivaryam.github.io/folio/`.
- Deployment run: `https://github.com/anivaryam/folio/actions/runs/50642717307`.
- Hosted verification/deployment: successful; HTTPS enforced.
- Public-site proof: all six browser scenarios pass, detailed below.

## Verification record
- Extracted application builds; lint/typecheck pass. Real production-browser
  conversion, PNG/WebP encoding, ZIP downloads/import, combine, append handoff,
  on-device reload restoration and responsive accessibility pass.
- Old Vitest 2 toolchain had advisories; migrated to patched Vitest 4.1.12.
  Its constructor mocks now use real functions. `npm ci` reproduces a clean
  install and the dependency audit reports zero vulnerabilities.
- The full inherited suite exposed jsdom 28 accumulating selector listeners
  while constructing inert documents: CPU inspection found the hot path in
  `@asamuzakjp/dom-selector` registering handlers on the shared window.
  Later UI tests exceeded their time budgets. jsdom 31 removed the slowdown but
  changed synchronous iframe `document.write` behavior: a minimal reproduction
  returned blank computed styles until parsing finished, breaking source-format
  fixtures. jsdom 30.1.3 still retained parser-owned window listeners (confirmed
  by a worker stack); jsdom 26 avoided those listeners but changed computed link
  appearance and failed the existing source-format assertions. A second worker
  sample found jsdom 28's computed-style hot path in role/name queries.
  Use jsdom 30.1.3's computed-style performance fixes; eagerly initialize each
  parsed document's selector so its listeners can be released after each test.
  Keep those listeners during tests and leave application-listener ownership
  intact. No production rules or original functional assertions are relaxed.
- jsdom 30 computes native `<u>` shorthand as `underline` but longhand as `none`.
  The inherited split-link fixture now declares the equivalent longhand, retaining
  its exact text/link assertions. A production-browser regression uses the
  original unstyled `<u>` tags across all three conversion modes.

## Release gate — 2026-12-20
- Clean `npm ci`, lint, typecheck, full dependency audit and production build pass.
- Full unit suite: **22 files, 1,505 tests passed**. Receipt:
  `01MAA08Z3MS8VZQP87NKEN3YQN`; 74.15 seconds wall-clock, not the cumulative
  concurrent per-file timing. Stale asynchronous image capture cannot overwrite
  a newer Word edit or Clear.
- All **6 production-browser scenarios passed** with both proc-compose's owned
  preview and Playwright's CI-style owned server. Both cleanup receipts pass:
  `01MAA07ZN7T02ES1B7WE34DNWB`, `01MAA0C9AYA3HYRNCAVAW6HAWT`.
- Reviewed synthetic desktop/mobile screenshots; no horizontal overflow or
  WCAG A/AA axe violations in the checked workspaces.
- Reused the original engines rather than replacement implementations.
  Extractor engine is unchanged; Resizer engine is unchanged apart from its
  preset-storage namespace. Word engine diffs are strict typing, unused-code
  and lint cleanup, not processing changes.
- Build retains a non-blocking large-chunk warning for inherited syntax support
  and the main bundle. Bundle optimization is deferred; no correctness gate is
  waived.
- Public-content preflight: no documents, user-data screenshots, environment
  files, credentials, build outputs, or dependency directories included.
- Original source worktree retains its unpublished mockup; no source-site files
  or Pages settings changed.
- The initial-import `git diff --check` reports inherited trailing whitespace
  and mixed Tailwind indentation. Retained donor formatting rather than broadly
  reformatting validated engines; no formatter gate is configured. Lint passes.

## Public-site verification — 2026-12-20
- Hosted release run `50642717307` passed every gate and deployed successfully.
  GitHub Pages serves `https://anivaryam.github.io/folio/` over enforced HTTPS.
- Live HTML exactly matches local verified `dist/index.html`, including the
  `/folio/` base and fingerprinted JS/CSS assets.
- First live run passed the five tool/draft/layout scenarios. The storage-warning
  assertion was ambiguous once Radix's accessibility announcer repeated the toast
  text. Changed only that locator to exact text; no application code changed.
- Retest against the public URL: **6/6 passed**, including blocked storage,
  native-underline conversion in all modes, blob-image restoration, WebP/ZIP
  downloads, combiner, handoff, reload restoration, and desktop/mobile axe checks.
  Receipt: `01MAA0P1FZEAY8PHY5DHR6AYW4`; cleanup verified.
- The source site's Pages settings still report its original root URL and
  workflow deployment. No source-site code or settings were changed.
- Follow-up commit contains only the exact-match assertion and this launch
  record. Existing unit/lint/type/build proof remains current for all runtime
  code; the normal hosted workflow also runs for that follow-up.

## Dark icon-rail revision — 2026-12-21
- Requested: remove the page header, reduce navigation to the three tool icons,
  reclaim workspace area, and use dark mode.
- Removed the breadcrumb/header, branding, navigation descriptions and numbers.
  Desktop uses a 64px rail with named 44px icon buttons and existing shortcut
  hints. Phones use a 57px horizontal rail to retain full tool width.
- Reused the existing next-themes provider, shared color tokens and Lucide
  icons rather than adding a second theme system or sidebar component.
  Dark startup HTML and forced dark styling also override old light preferences;
  the code renderer now honors the forced theme.
- Reclaimed header height, reduced workspace gutters and removed the Word
  width cap. Processing, exports, storage namespaces and mounted-tool lifetimes
  are unchanged; no dependencies changed.
- Populated-document axe coverage exposed a validation button whose accessible
  name omitted its visible status. Shared that status between its text and name.
  Fixed an existing preview-cleanup test to count URLs after unmount flushes
  pending effects, retaining the exact created/revoked equality assertion.
- Verified: lint, typecheck, production build, **221 affected component tests**
  and **7 production-browser scenarios** pass. Browser proof includes 390px,
  1440px and 1920px layouts, dark syntax with an old light preference, populated
  document/heading/dialog contrast, real exports and draft restoration.
  Full engine suite deferred: no processing engine changed.
- Browser receipt `01MAA6BJ1WFVB3F5X3WQJXFE8J` verifies owned-server cleanup.
  Reviewed synthetic screenshots. Existing large-bundle build warning remains.
- User authorized publication on 2026-12-21. Fresh production build and
  whitespace checks pass; publish through the existing gated Pages workflow,
  then verify the public artifact and all seven browser scenarios.

## Dark revision publication — 2026-12-21
- Published runtime commit `c988fc34ab97c1c72d7df6f93146b8124b4fca23` from
  `main` in `/home/anivaryam/projects/folio`.
- Successful hosted verification/deployment:
  `https://github.com/anivaryam/folio/actions/runs/50654267897`.
  All 22 unit-test files, lint, types, production audit/build and seven
  production-browser scenarios passed before deployment.
- Public URL: `https://anivaryam.github.io/folio/`; HTTPS enforced.
  The public index and all five referenced JS/CSS files match the tested local
  production build byte-for-byte.
- Initial live audit caught the CSS dialog during its 150ms opening fade.
  A controlled public-browser diagnostic reproduced low contrast at 30ms
  (opacity 0.295) and no violations once the same dialog reached opacity 1.
  Receipt: `01MAA6YW5698KD0NWXMJS2Y5BE`.
- The audit now waits for the dialog's actual animations to finish and asserts
  opacity 1 before scanning. No colors, rules or application behavior changed.
  All seven live browser scenarios then passed:
  `01MAA6ZXFQMDRGAFQ2RMYAF1CM`; owned-browser cleanup verified.
- This follow-up changes only test synchronization and this journal; runtime
  assets are unchanged. The existing gated workflow runs for the follow-up too.
