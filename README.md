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

**Ride together:** up to four riders share a room, by invite link or from the public list. Everyone starts at the same moment and the most points win. The others are drawn half see-through, and nobody can knock you off.

## Work on it

Plain JavaScript with no build step. Three.js comes from cdnjs.

```bash
npx wrangler dev --port 4173   # the game with its rooms, on http://localhost:4173
node --test                    # physics, scoring, body and multiplayer tests
node server/check.mjs          # the rooms, while the first command runs
npx wrangler deploy            # puts it online
```

- `sim.js`: course, physics, tricks and scoring
- `scene.js`, `world.js`: the 3D view and the scenery
- `rider.js`, `body.js`, `head.js`, `limbs.js`: the rider
- `draw.js`: poses, and the flat view for browsers without WebGL2
- `game.js`, `audio.js`: controls, screens and sound
- `net.js`, `party.js`: what riders send each other, and the room screens
- `server/room.js`: the rooms, on Cloudflare
