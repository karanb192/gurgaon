# Gurgaon in 3D

Three browser games on the real map of Gurgaon, India. You do not install anything. The map covers 12 km by 12 km, with the real roads, flyovers and underpasses and about 135,000 buildings.

![The front page: three highway boards over NH48](og.jpg)

| Game | What you do |
|---|---|
| Thar | Drive a 4x4 anywhere in the city. Bad driving earns points and good driving costs them, until the police catch up. |
| Baarish | Watch a storm flood nine underpasses. Then spend ₹50 crore to keep them open. |
| Cheel | Glide as a black kite on the hot air above the towers. Steal lunch for two chicks. |

All three games work with a keyboard, a mouse or a touch screen. They need a browser with WebGL 2.

Play at [gurgaon.aidojo.si](https://gurgaon.aidojo.si/).

## Run it on your computer

The site is plain static files, so there is no build step.

1. Start a web server in this folder: `python3 -m http.server 8000`
2. Open `http://localhost:8000/`

To host the site, copy the folder to any static web host. All paths are relative, so a subfolder works too.

## What is counted

The live site counts page visits and how often each game is started, using [GoatCounter](https://www.goatcounter.com/). Each count carries the page or game name, the site you came from, your screen width, and the browser and country GoatCounter works out. It sets no cookies. A copy you run yourself counts nothing.

## What is real

- Roads, building outlines, metro lines and place names come from open map data.
- The land height comes from satellite elevation data, which is smoothed.
- Most building heights are estimates.
- About 30 landmarks are modelled by hand, and some of their shapes are guesses.
- Baarish uses real water physics on that land. It is a toy, not a flood forecast.

## Rebuild the map

`tools/compile_city.py` turns the raw map data into the files in `city/`. [CONTRIBUTING.md](CONTRIBUTING.md) describes the shared engine and the rules for anything on screen.

## Credits

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the Open Database License, and [Overture Maps Foundation](https://docs.overturemaps.org/attribution/)
- Land height: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) by Mapzen. SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey. ETOPO1 by the U.S. National Oceanic and Atmospheric Administration.
- 3D engine: [three.js](https://threejs.org/), under the licence in `vendor/three.LICENSE`
- Typefaces: Overpass, Mukta, Khand and Yatra One, under the licences beside each font

## Licence

- Code: [MIT](LICENSE)
- Map files in `city/`, and `baarish/grid.png`, `baarish/works.png` and `baarish/drains.json`: made from OpenStreetMap and Overture Maps data, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/)
- three.js and the typefaces keep their own licences

This is a fan-made project. It has no link with any car maker, builder or government body.
