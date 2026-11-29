# mandelbulb — Claude Code Context

Parameter-driven fractal SDF explorer and video renderer. A project, not a game: it lived in
`ygg-games/` until 2026-11-29 and was moved out to stand on its own.

Scene params flow: ygg-animation keyframe player → `SceneParams` struct → GPU uniform buffer →
WGSL DE. The animation player handles interpolation; the DE handles rendering.

```bash
npm run dev        # http://localhost:5181
npm run typecheck
npm run build
npm run render     # headless video render (scripts/headless-render.mjs, puppeteer-core)
```

Depends on sibling projects by path: `file:../ygg-engine`, `file:../ygg-animation`,
`file:../ygg-ui`. Served statically at `games.mikeobrien.io/mandelbulb/` via
`ygg-platform/scripts/build-static.sh`.

Same conventions as the ygg graphics packages (all rendering raymarched, names kept 1:1 with
the planned Rust port): see `../ygg-games/CLAUDE.md`.
