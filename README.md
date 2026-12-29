# Asli Ghar

Walk through a flat in 3D before it is yours. Pick a floor, enter the flat, go room to room, change walls, floor, sofa and curtains, and look out from the balcony at the real surroundings in any weather or at any hour. A property search on a map of India is at `/map`. React and TypeScript.

## Run

```
npm install
npm run dev      # http://localhost:5180, site and API together
npm run build    # type-check and build into dist/
npm run light    # recalculates the flat's light; run after moving walls or furniture
npm start        # serves dist/ and the API on port 8080 (set PORT to change)
```

Needs Node 24. Listings are kept in `server/data/` (a SQLite file and the uploads), which is not in version control. Back it up.

## Where things are

| Path | What it does |
| --- | --- |
| src/engine/flat.ts | The flat: walls, furniture, finishes |
| src/engine/route.ts | Walking from room to room through the doors |
| src/engine/gi.ts, scripts/bake-light.mjs | Bounced light, calculated ahead into public/data/light.bin |
| src/engine/photo.ts | Aerial photo on the ground and roofs |
| src/ui/ | Start screen, rooms, decorate, weather |
| src/world/ | The map site at `/map`: map, search, listings, floor view, weather, tours |
| src/world/BuildingLayer.ts | Draws the buildings, their shadows and windows |
| src/world/sources.ts | Every outside data service the browser calls |
| server/api.ts | Listings, uploads and phone reveal |
| server/world.ts | Building outlines joined with satellite-measured heights |
| server/index/, server/seed/ | Height file index, and prepared data for the featured places |
| scripts/build-height-index.mjs | Rebuilds server/index |
| scripts/seed-views.ts | Rebuilds server/seed |

## What is real and what is drawn

Real: aerial photos, building outlines, heights (satellite estimates for 2023), terrain, street photos, places nearby, current weather (a model, not a sensor on the building).
The flat is an example, not a real project. Its furniture, plants, kitchen appliances, sink, basins, toilets and showers are ready-made 3D models, many of them of real products; its walls, kitchen cabinets, hob, hood, tiles, shower glass, mirrors, wardrobes and curtains are drawn in code.
Drawn outside: walls and windows, shadows, rain, night lights. Aerial photos are not live.

## Before a public launch

- There is no login, phone verification or moderation yet. Anyone can post a listing. The key to edit one is kept only in the owner's browser.
- Esri World Imagery: commercial use needs an Esri account and their terms.
- Open-Meteo: the free service is for non-commercial use.
- OpenFreeMap, Photon, Overpass and Panoramax are shared public services. Host your own for real traffic.
- National borders are hidden because open data differs from the Survey of India's maps. Have the map checked before launch.

## Data and licences

- OpenStreetMap (ODbL), through OpenFreeMap, Photon and Overpass
- Overture Maps buildings (ODbL)
- Google Open Buildings 2.5D Temporal (CC BY 4.0)
- Esri World Imagery (Esri terms), Terrain Tiles on AWS (see its own credits)
- Panoramax (CC BY-SA 4.0), Wikimedia Commons (licence shown on each photo)
- Open-Meteo (data CC BY 4.0), Poly Haven (CC0)
- Kitchen and bathroom fittings: Objaverse models (CC BY 4.0), makers and links in scripts/fixtures.json, fetched and reduced by scripts/fetch-fixtures.mjs
- Amazon Berkeley Objects, © Amazon.com (CC BY 4.0), furniture models reduced in size by scripts/fetch-furniture.mjs

Built with MapLibre GL JS, three.js, Photo Sphere Viewer, Spark, PMTiles and React.
