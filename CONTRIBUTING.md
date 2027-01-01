# Working on this repo

Plain static files, no build step. Serve the folder with any web server and open `/`, `/thar/`, `/baarish/` or `/cheel/`.

## Layout
- `city/`: the compiled city pack. Made by `tools/compile_city.py`; do not edit by hand.
- `lib/city.js`: loads the pack, draws it, answers physics questions. Shared by every game.
- `lib/landmarks.js`: hand-made buildings. Shared by every game.
- `vendor/three.js`: three.js r188 plus Sky, EffectComposer, RenderPass, ShaderPass, UnrealBloomPass, OutputPass, SMAAPass, FXAAPass, mergeGeometries, mergeVertices, RoundedBoxGeometry and RoomEnvironment, all as named exports.
- `thar/`, `baarish/`, `cheel/`: one game each. A game never edits another game or `lib/`.

## World
Metres. +x east, +z south, +y up. (0,0) is lat 28.460, lon 77.0675; the map runs 6100 m each way.

## Engine
```js
import * as THREE from '../vendor/three.js';
import { loadCity, LAND, BUILDING } from '../lib/city.js';
const city = await loadCity(undefined, p => bar(p));    // p 0..1
addLandmarks(city);                                     // lib/landmarks.js, before build()
scene.add(city.build({ range: 3500 }));                 // see build() for options, palette included
await city.warm(x, z, 1500, p => bar(p));               // before play starts
city.update(camera);                                    // every frame; streams and hides chunks
```
| Call | Gives |
|---|---|
| `city.ground(x,z)` | terrain height |
| `city.surface(x,z,yHint)` | `{y, kind, road, lateral, edge}`: what you rest on. Pass the current height so flyovers and the road beneath both work |
| `city.nearestRoad(x,z,max,filter)` | `{road,i,t,x,z,y,dist,dx,dz}` |
| `city.collide(x,z,r,y)` | null, or the corrected position with wall normal |
| `city.buildingAt(x,z)`, `city.top(id)` | roof under you |
| `city.landAt(x,z)` | a `LAND` kind |
| `city.claim(x,z,rad)` | removes map buildings to make room for a hand-made one |
| `city.toWorld(lat,lon)`, `city.toLatLon(x,z)` | coordinates |
| `city.drawMap(ctx,cx,cz,px,py,scale,heading)` | 2D roads and metro for a minimap |
| `city.uniforms.uNight`, `.uWet` | 0..1: lit windows, wet surfaces |
| `city.roads`, `.stations`, `.labels`, `.waters`, `.signals`, `.metroLines` | the data. A road has `name, cls, rank (0 = motorway), width, oneway, pts, off, n` |

## Rules for anything on screen
- Credit "Map data © OpenStreetMap contributors, Overture Maps Foundation" where the player can see it.
- Building heights are mostly estimated. Never present the city as survey-accurate.
- No logos, badges, brand art or tenant company names. Places, sectors, chowks, malls and metro stations are fine.
- Everything is local: no CDN and no web fonts from elsewhere. The one outside request is `count.js`, which counts visits and game starts. Do not add other tracking, and do not send anything about how someone plays.
- No em dashes in any text.
