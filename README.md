# Worli Point

A React and TypeScript site where a buyer picks a floor, opens the flat from above, walks through it, and sees the real surroundings in any weather or at any hour.

## Run

```
npm install
npm run dev      # http://localhost:5180
npm run build    # type-check and production build in dist/
```

## Where things are

| Path | What it does |
| --- | --- |
| src/config.ts | Tower size, floors, rotation and the flat's room plan |
| src/ui/ | React interface |
| src/live.ts | Live weather, air quality and waves |
| src/engine/ | 3D: city, tower, flat, sky, camera, sound |
| scripts/build-site.mjs | Turns raw open data into public/data (npm run data) |
| scripts/fetch-assets.mjs | Downloads the CC0 furniture and textures (npm run assets) |

## Use your own building

Change ORIGIN in scripts/build-site.mjs, and the matching coordinates in src/live.ts, src/ui/Dock.tsx and src/engine/Engine.ts. Edit the plan in src/config.ts and src/engine/flat.ts. The raw downloads in data/raw are for this part of Mumbai only and are not kept in version control.

## Licences to respect

- OpenStreetMap: ODbL. Keep the credit in the Data dialog.
- Google Open Buildings 2.5D Temporal: CC BY 4.0. Sentinel-2 cloudless 2016 by EOX: CC BY 4.0.
- Open-Meteo: data is CC BY 4.0, but the free API is for non-commercial use. A commercial launch needs their paid plan.
- Poly Haven models and textures: CC0.
