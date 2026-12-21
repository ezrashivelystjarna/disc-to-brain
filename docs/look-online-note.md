# Setting the walkthrough's look online (note for the lead)

The private tools admin (repo `C:\dev\GitHub\tools-admin`, Pages project `tools-admin`) saves looks into the Workers KV namespace `tools-look` (id `b0be95907f5549e99b8ffcdc6084807c`), under the keys `disc-to-brain/look.css` and `disc-to-brain/look.json`.

Added here (new files only, uncommitted):

- `functions/look.css.js` and `functions/look.json.js` serve the saved look at `/look.css` and `/look.json`. When nothing is saved or the store isn't bound, they serve the static file from `dist/site`. Same origin, so the walkthrough's CSP is unchanged. Cache: `private, max-age=60`.
- `edge/look-serve.js` is the shared code, an exact copy of `tools-admin/edge/look-serve.js`.

Still to do before it works:

1. **Bind the store.** Without it, the functions only ever serve the static file. Either add a `wrangler.toml` at the repo root:

   ```toml
   name = "disc-to-brain"
   pages_build_output_dir = "dist/site"
   compatibility_date = "2026-04-01"

   [[kv_namespaces]]
   binding = "LOOK"
   id = "b0be95907f5549e99b8ffcdc6084807c"
   ```

   or add a KV binding `LOOK` -> `tools-look` in the dashboard (Pages > disc-to-brain > Settings > Bindings) for preview and production.
2. **Deploy from the repo root** so wrangler finds `functions/`: `npx wrangler pages deploy dist/site --project-name disc-to-brain`. `make_site.py` copies only `walkthrough/`, so `functions/` and `edge/` never become public files.
3. **Fonts.** `walkthrough/vendor/fontdant/fonts` ships only the faces the committed look uses (`scripts/admin_server.py` prunes the rest). A face picked online that isn't there falls back to the metric-matched system font. To let any face load, ship the whole library (`walkthrough-admin/vendor/fontdant/fonts`, about 7 MB) into `dist/site/vendor/fontdant/fonts` in `make_site.py`.
4. **Add a test** for the fallback when you commit. See `model-smoother/test/unit/look-function.test.js`.
