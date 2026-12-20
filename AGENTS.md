# Folio

Only Word to HTML, Image Extractor (including its combiner), and Image Resizer.
Preserve their existing processing, validation, copy, filename, and export contracts.
The source application is anivaryam/anivaryam.github.io at
f9d6e3b7e1dcf40c3d8216b7ac33a37b0c9fe7c8. Do not change that site.

- `npm ci`; `npm run dev` serves `/folio/`.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- `proc-compose verify -- npm run test:e2e` verifies the production build and
  cleans up its owned preview server. Browser tests use `FOLIO_URL` when set.
- Keep the compact dark design: a three-icon rail and no page header, tool
  hero/summary cards, sidebar workspace selector/promotion/footer, or top-right
  saved-status/concept/about controls.
- Switching tools hides mounted workspaces rather than destroying them.
  Hidden tools must not intercept another tool's paste or steal its focus.
- Drafts and binary files use the app-specific IndexedDB database; do not put
  images in localStorage. Report unavailable storage without blocking session work.
- Keep project-site assets under Vite's `/folio/` base. Do not add history routes.
- Never publish real work documents, credentials, or screenshots of user data.
