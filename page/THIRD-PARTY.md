# Third-party components

For education and display only. Not a medical device. Not for diagnosis or treatment.

Nothing loads from a CDN: everything below is bundled into `dist/app.js` or sits in `vendor/`.

## JavaScript shipped in the page (dist/app.js)

| Library | Version | Licence | Link |
|---|---|---|---|
| three (incl. examples/jsm OrbitControls) | 0.187.0 | MIT | https://github.com/mrdoob/three.js (licence text: vendor/licenses/three-LICENSE.txt) |

The NIfTI reader, mesh builder and STL writer are our own code (src/). Gzip reading uses the browser's built-in DecompressionStream.

## Styles and fonts shipped in vendor/ (not JavaScript)

| Item | Licence | Source |
|---|---|---|
| Fournee Frosting colour tokens (frosting.css) and Fontdant type tokens (fontdant.css, fontdant-fonts.css) | Apache-2.0 | C:/dev/GitHub/fournee, version and commit in vendor/FOURNEE-VERSION.txt; licence vendor/FOURNEE-LICENSE.txt, notice vendor/FOURNEE-NOTICE.txt |
| Inter (woff2) | SIL Open Font License 1.1 | vendor/fontdant/fonts/inter/LICENSE.txt |
| JetBrains Mono (woff2) | SIL Open Font License 1.1 | vendor/fontdant/fonts/jetbrains-mono/LICENSE.txt |

## Build and test tools (not shipped)

| Tool | Version | Licence | Link |
|---|---|---|---|
| esbuild | 0.28.2 | MIT | https://github.com/evanw/esbuild |
| playwright-core | 1.66.1 | Apache-2.0 | https://github.com/microsoft/playwright (drives the installed Chrome; downloads no browser) |
