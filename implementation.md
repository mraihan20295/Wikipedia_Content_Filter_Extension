# Wikipedia Content Filter Extension Implementation

## Summary
Build a lightweight Manifest V3 Chrome extension for English Wikipedia article pages only: `https://en.wikipedia.org/wiki/*`.

The extension injects a page-wide loading overlay at `document_start`, scans the page title and right-side infobox before revealing content, hard-blocks the page if either matches configured rules, and blur-masks individual images when their captions match configured rules. Keyword rules are managed from a structured options page with JSON import/export.

## Key Implementation Details
- MV3 files:
  - `manifest.json`
  - `content/guard.js`
  - `content/guard.css`
  - `options/options.html`
  - `options/options.css`
  - `options/options.js`
  - `shared/rules.js`
  - `shared/storage.js`
- Manifest:
  - `manifest_version: 3`
  - `permissions: ["storage"]`
  - content script match: `https://en.wikipedia.org/wiki/*`
  - `run_at: "document_start"`
  - `options_page: "options/options.html"`
- Content script behavior:
  - Immediately inject a fixed full-viewport loading overlay before page content is visible.
  - Wait for enough DOM to scan the article title and infobox.
  - Scan `h1#firstHeading`, `.mw-page-title-main`, and `h1`.
  - Scan infobox selectors `.infobox`, `table.infobox`, `aside.infobox`, then common right-floating MediaWiki tables.
  - Scan image captions via `figure figcaption`, `.thumbcaption`, and nearby MediaWiki caption containers.
  - If title or infobox matches, replace loading overlay with a hard block overlay with no reveal action.
  - If title and infobox do not match, remove loading overlay and mask matching images.
  - After initial scan, observe newly added image/caption nodes only and mask late-loaded image content.
  - If scan errors or times out, fail closed with a blocking error overlay.

## Rule Model And Matching
- Rules are stored in `chrome.storage.local`; install starts with an empty rule list.
- Each rule has:
  - `id`
  - `enabled`
  - `label`
  - `primary`
  - optional `secondary`
  - `surfaces`: `title`, `infobox`, `captions`
  - `autoPluralize`
  - `caseSensitive: false`
- Matching:
  - Complete word/phrase matching by default.
  - A single-term rule matches when the primary term appears in the scanned text block.
  - A two-term rule matches only when primary and secondary both appear in the same scanned text block.
  - Auto-pluralization uses a bundled helper covering common English singular/plural variants.
  - Text is normalized for whitespace and quote punctuation before matching.

## Options Page UX
- Rule table with enabled toggle, label, primary term, secondary term, surfaces, auto-pluralize toggle, and delete action.
- Add/edit form with validation.
- Search/filter for existing rules.
- Export/import JSON controls.
- Saved, validation, and import error states.

## Test Plan
- Load unpacked extension from the extension directory.
- Confirm the loading overlay appears immediately on a neutral English Wikipedia article page.
- Add a title-matching rule and verify the page hard-blocks.
- Add an infobox-matching rule such as `Game` + `Strategy` and verify the page hard-blocks.
- Add an image-caption rule matching a neutral caption term such as `tournament` and verify only that image is blurred.
- Click reveal on a masked image and confirm only that image is revealed until reload.
- Confirm non-matching pages reveal normally after scanning.
- Confirm import/export preserves rules.
- Confirm disabled rules do not match.
- Confirm pluralized variants match when auto-pluralize is enabled.
- Confirm malformed import JSON is rejected without replacing existing rules.

## Assumptions And Defaults
- Scope is English Wikipedia article URLs only.
- Page-level title/infobox blocks are hard blocks with no override.
- Image masks are blur overlays with click-to-reveal.
- Dynamic observation is limited to newly added images/captions after initial scan.
- Startup scan fails closed.
- No default active or sample rules are shipped.
- The extension uses no network calls, backend, telemetry, or external runtime services.
