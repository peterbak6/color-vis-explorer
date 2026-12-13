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

Deployment: Cloudflare Pages, build command `npm run build`, output `dist/` (see `wrangler.jsonc`). CI (`.github/workflows/ci.yml`) runs tests and the build on every push to `main`.

- Design and interaction rules: [DESIGN.md](DESIGN.md)
- Code structure and the algorithm: [ARCHITECTURE.md](ARCHITECTURE.md)

Used in lecture 5 *Color* of the Visual Analytics course (BGU, 2026). The salmon preset uses the five *Salmo salar* colors of the [fishualize](https://github.com/nschiett/fishualize) R package.

© 2026 Peter Bak · [VisualAnalytics](https://visualanalytics.co.il)
