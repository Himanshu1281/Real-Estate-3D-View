# Asli Ghar

A property site for India on a real map. Search an area, open a real building, stand on any floor and look out, in any weather or at any hour. Owners list homes with ordinary photos, 360° photos or a 3D scan. React and TypeScript.

## Run

```
npm install
npm run dev      # http://localhost:5180, site and API together
npm run build    # type-check and build into dist/
npm start        # serves dist/ and the API on port 8080 (set PORT to change)
```

Needs Node 24. Listings are kept in `server/data/` (a SQLite file and the uploads), which is not in version control. Back it up.

## Where things are

| Path | What it does |
| --- | --- |
| src/world/ | The site: map, search, listings, floor view, weather, tours |
| src/world/BuildingLayer.ts | Draws the buildings, their shadows and windows |
| src/world/sources.ts | Every outside data service the browser calls |
| server/api.ts | Listings, uploads and phone reveal |
| server/world.ts | Building outlines joined with satellite-measured heights |
| server/index/, server/seed/ | Height file index, and prepared data for the featured places |
| scripts/build-height-index.mjs | Rebuilds server/index |
| scripts/seed-views.ts | Rebuilds server/seed |
| src/tower/, src/engine/, src/ui/ | The first version, one Worli tower, at `/worli` |

## What is real and what is drawn

Real: aerial photos, building outlines, heights (satellite estimates for 2023), terrain, street photos, places nearby, current weather (a model, not a sensor on the building).
Drawn: walls and windows, shadows, rain, night lights. Aerial photos are not live.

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

Built with MapLibre GL JS, three.js, Photo Sphere Viewer, Spark, PMTiles and React.
