# Spanwright — 7 tools, 2 goals + free play, stress that glows before it snaps

[![best-physics-sandbox-game-20261129-0300 on make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Ash9at/makefun-best-physics-sandbox-game/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Ash9at/makefun-best-physics-sandbox-game/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

An original 2D build-and-break physics sandbox for the make.fun [best physics sandbox game](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300) bounty, written from scratch in hand-rolled vanilla JavaScript — no engine, no libraries, no assets. A verlet point-mass engine (beams, cables, wheels, thrusters, weights) with joints that glow red as they near their breaking strain, then snap.

## The modes

1. **Bridge the Gap** — Span a gorge with beams and cables on a 26-part budget, then drive the mail truck across. A joint that glows red is about to fail: brace it or watch the truck fall in.
2. **Tower to the Sky** — Build a tower to the red flag line and hold it still for 2 seconds. Bracing beats height: X-braced bays survive, bare columns buckle.
3. **Free Play** — No budget, no goal. Build wild machines — wheeled carts, thruster rockets, wrecking weights — and break them on purpose.

## How it plays

Pick a tool from the toolbar (keys 1–7), click-drag to place beams and cables — they snap to nearby joints. Click a joint to anchor it. Space runs the simulation, R resets. Stress is honest: every beam's strain is simulated, and the glow is the warning, not decoration. Breaks throw debris, creaks warn first, and the synth soundtrack is all WebAudio — no audio files.

## The parts

Beams, cables, anchors, wheels, weights, thrusters — 6 buildable parts plus an eraser — over a verlet engine with gravity, static-segment collision, rolling wheels and a motorized mail truck.

## Run it

Open `game/index.html` in a desktop browser. No network, no build step. `node main.ts` writes `/output/dossier.json` (makefun/dossier/v1) from `game/` and `screenshots/`.
