# Realism — CQC (cqc/)

Also here: `rocket/` (orbital flight sim, grey-box; its own rules in `rocket/CLAUDE.md`).

Only the CQC game is left. Root index.html redirects to cqc/index.html. The office (Nov 8), the apartment / world/ (Nov 9) and Interstate (Nov 19) were deleted; sections below about them are history.

## Agent rule (user)
- Every subagent / workflow agent prompt must tell the agent to use its tools and connectors (MCP servers: asset libraries, docs / Context7, web search and fetch, browser, etc.) instead of answering from memory or doing by hand what a tool does.

## Project facts (verified)
- Vite build output only. Main bundle `assets/index-B2A-NN9Y.js` (minified). Add-ons: `addons/editor.js`, `addons/rally.js` (readable).
- Patch built files directly. Keep `__vite__mapDeps` (top of the main bundle) consistent with any chunk you add or remove.
- Interstate lives in `interstate/` as its own page (Phase 3). Its source of truth was the user's single-file `Interstate.html` (build 1.26).
- `?safe=1` skips saved room scripts and object scripts (Phase 2). The Minimal UI preset it should force comes with UI Settings (Phase 5).
- `/__studio/session` 404 on a static host is expected (a dev-server probe in the bundle).
- Serve locally: `python3 -m http.server` in this folder, open `index.html`.


## History and notes (not loaded every turn)
- Every CQC phase / step note (1 MB) is in `docs/CQC_HISTORY.md`. Grep it for the system you touch (e.g. `grep -n "MSWAP\|step 9[0-9]" docs/CQC_HISTORY.md`) before changing that system.
- Append new step notes to `docs/CQC_HISTORY.md`, not here. Keep this file short: it is loaded on every turn.

## Rocket game: Fly Me to the Moon (`rocket/`)
- Spec and pass rules: `rocket/CLAUDE.md` (loaded when working in `rocket/`). Game bible (shared doc): https://claude.ai/artifact/UwCz7M7ctDbXDHkKhfQNKF
