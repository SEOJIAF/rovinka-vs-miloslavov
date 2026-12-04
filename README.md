# Rovinka vs. Miloslavov

A satirical real-time strategy game about two neighbouring villages on Žitný ostrov, Slovakia, played dead serious on a real OpenStreetMap-accurate map: fields, streets, thousands of houses, and the railway (with a working timetable) that splits the two villages.

The game is in Slovak.

## Play

Open `index.html` in a browser, or serve the folder with any static file server:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

No build step, no dependencies. Fonts load from Google Fonts.

## Controls (short version)

- Left click / drag: select units
- Right click: move (units fight on the way); `Ctrl` + right click: move without fighting
- Mouse wheel: zoom; right-drag or middle mouse: pan
- `Space` pause · `1`–`5` speed · `WASD` pan · `Q` whole army · `H` village hall · `B` build · `X` stop · `Esc` cancel · `C` cinema mode

Full instructions are in the game's start screen under "Ako sa hrá".

## Files

| File | What it does |
| --- | --- |
| `index.html` | Layout, styles, start screen |
| `map-data.js` | OSM-derived map data |
| `map.js` | Map projection and geometry |
| `terrain.js` | Terrain and map rendering |
| `sim.js` | Game simulation |
| `fx.js` | Effects |
| `post.js` | Post-processing |
| `ui.js` | UI, input, AI |

## Disclaimer

Satire. Mechanics are loosely inspired by local news from the region; all characters are fictional.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL.
