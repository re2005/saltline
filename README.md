# Saltline

An original browser game in the spirit of 80s beach-sports games. The first event is a BMX run: 100 seconds from a lighthouse headland, through an old cannery at sunset, to a pier at dusk.

Play it at https://saltline.automagis.space

| Keys | Action |
|---|---|
| → / ← | Pedal / brake |
| Space | Hop |
| ↑ / ↓ in the air | Backflip / frontflip |
| ↑ on the ground | Wheelie |
| Z, X, C in the air | Barspin, tailwhip, superman |
| P / M | Pause / mute |

Phones get on-screen buttons.

## Work on it

Plain JavaScript with no build step. Three.js comes from cdnjs.

```bash
python3 -m http.server 4173   # then open http://localhost:4173
node --test                   # physics, scoring and body tests
npx wrangler deploy           # puts it online
```

- `sim.js`: course, physics, tricks and scoring
- `scene.js`, `world.js`: the 3D view and the scenery
- `rider.js`, `body.js`, `head.js`, `limbs.js`: the rider
- `draw.js`: poses, and the flat view for browsers without WebGL2
- `game.js`, `audio.js`: controls, screens and sound
