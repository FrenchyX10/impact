# IMPACT

Browser physics combat sandbox. Three.js, Rapier, TypeScript, and Vite. It runs on desktop, iOS, and Android from one WebGL2 build. WebGPU is optional and off until you enable it in Settings; it applies on the next load.

Credits, levels, and unlocks are stored on the device. There are no real-money purchases.

## Play

```bash
npm install
npm run dev
```

Open the printed local URL. Production:

```bash
npm test
npm run build
npm run preview
```

The build uses relative asset paths (`base: './'`) so GitHub Pages can host `dist/` from a project site or a user site.

## Controls

| Action | PC | Touch |
| --- | --- | --- |
| Move | WASD or arrows | Left stick |
| Look | Mouse | Drag the right side of the screen |
| Jump | Space | Jump |
| Sprint | Shift | Sprint |
| Fire / aim | Left / right mouse | Fire / Aim |
| Use | E | Use |
| Grab / throw | G | — |
| Equipment | 1–4, or Q for the wheel | Gear |
| Spawn bench | B or Tab | Spawn |
| Rotate / remove | R / X | Bench buttons |
| Inspect | V | Bench button |
| Time | 5 = 0.5×, 6 = 0.25×, 7 = 0.1×, 8 = 0.05×, 9 = freeze, 0 = restore | Bench buttons |
| Camera | F cycles first, third, and free | — |
| Replay | C, or automatically when you go down | Bench button |
| Pause | Esc | Pause |
| Debug | F3 | — |

Free camera: look and move with the same axes. Space rises, aim descends. The operator stays put. Shots come from the camera.

Pointer lock starts when you click the view on a fine pointer. Touch play does not lock the cursor. The page blocks scrolling while the range is active.

## What is in the range

Six maps: Open Testing Grounds, Industrial Warehouse, Abandoned City, Underground Laboratory, Desert Facility, Rooftop Arena. Grounds and the warehouse are open. Other maps open at the listed level, or sooner if you spend credits.

Modes: free sandbox, physics lab, robot survival, and a sentry challenge.

Thirty-eight original tools across precision, scatter, blade, gravity, pulse, and experimental sets. Each has factory, night, hazard, and prestige finishes, five upgrade ranks, and a rarity from Common through Mythic. The bench spawns robots, furniture, vehicles, crates, machinery, and interactive props. GLB files drop in as dynamic props with a convex hull when the mesh is small enough.

Robots are articulated. A hard hit drops them into a jointed ragdoll; enough force separates limbs. Dummies hold a pose with joint motors until the hit wins. Survival clears corpses after a few seconds so later waves can spawn.

The interaction codex on the bench fills in as the simulation actually performs each effect (gravity, joints, glass, conveyors, elevators, slow motion, and the rest).

## Save

`localStorage` key `impact.save.v1`. Settings can export `impact-save.json`, import that file or pasted JSON, and reset after a confirmation. A save from a newer version is rejected.

## Graphics

The picture is a real-time PBR pipeline: generated albedo, roughness, metalness, normal, and ambient-occlusion maps, ACES tone mapping, image-based lighting from a room environment, soft shadows, exponential fog, a sky shader, and optional bloom, FXAA, and SSAO. Quality presets are Low, Medium, High, and Ultra. Auto detects the device and steps the preset down if frames stay slow, never above the detected cap. Textures are generated at 512 or below so Ultra does not allocate 1K canvases on the hot path. This is not a film renderer. It is a lit, physically based game view that stays inside a browser.

Models are original procedural meshes (beveled housings, barrels, vehicles, weapons, and jointed robots), not imported marketplace packs. Fonts are Oxanium and Sora from Fontsource (OFL). Three.js is MIT. Rapier is Apache-2.0. Sound is synthesized in the browser. No external audio files.

## Layout

- `src/render` — view, materials, textures, models, particles
- `src/world` — stage, six maps, GLB import
- `src/game` — input, match simulation, loop
- `src/ui` — menus, HUD, touch controls
- `src/audio` — synthesized bus
- `src/sim` — save, economy, quality
- `src/data` — weapons, maps, spawns, achievements

`window.__impact` exposes `ready`, `play`, `step`, `setMove`, `playerPos`, `notes`, and a few counters for smoke tests.

## GitHub Pages

Workflow: `.github/workflows/pages.yml`. It runs tests, builds, and deploys `dist/` with GitHub Actions.

1. Push the repository to GitHub (branch `main` or `master`).
2. Settings → Pages → Build and deployment → Source: GitHub Actions.
3. The workflow publishes the site. A project site is served from `https://<user>.github.io/<repo>/`. Relative asset paths cover that.

If the Actions tab has not been granted Pages access, open the failed job once and approve the `github-pages` environment.
