# Color Vis Explorer

A classroom tool, the sibling of Map, Time and Scatterplot Vis Explorer.
Start from one or more colors (a preset, an image, a color picker or hex codes) and build a **perceptually even sequential palette** through them:
lightness rises at every step and neighbouring steps differ by the same amount (CIEDE2000). Your colors shape the path; pin one to keep it exact.
Edit any color or the proposed ends in two linked views (hue × chroma, lightness × chroma) and see the palette in use on hexagon maps.

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm test         # node --test, pure modules only
npm run build    # type-check + production build into dist/
```

## Deployment

**GitHub CI** (`.github/workflows/ci.yml`) runs `npm ci`, the tests and the production build on every push and pull request to `main`.

**Cloudflare Pages** builds and deploys from the GitHub repo (Workers & Pages → Create → Pages → Connect to Git → `peterbak6/color-vis-explorer`):

| Setting | Value |
|---|---|
| Project name | `color-vis-explorer` (must match `name` in `wrangler.jsonc`) |
| Production branch | `main` |
| Framework preset | None |
| Build command | `npm test && npm run build` (a failing test stops the deploy) |
| Build output directory | `dist` |
| Node.js | 24.12.0, read from `.node-version` (no variable needed) |

`wrangler.jsonc` sets `pages_build_output_dir` and `compatibility_date`, so it is the source of truth: the dashboard shows those fields but does not let you edit them. Every push to `main` deploys to production; other branches and pull requests get preview URLs. The custom domain (under visualanalytics.dev) is added afterwards in the project's **Custom domains** tab.

- Design and interaction rules: [DESIGN.md](DESIGN.md)
- Code structure and the algorithm: [ARCHITECTURE.md](ARCHITECTURE.md)

Used in lecture 5 *Color* of the Visual Analytics course (BGU, 2026). The salmon preset uses the five *Salmo salar* colors of the [fishualize](https://github.com/nschiett/fishualize) R package.

© 2026 Peter Bak · [VisualAnalytics](https://visualanalytics.co.il)
