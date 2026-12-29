// Downloads CC0 models and textures from Poly Haven into public/. Run: node scripts/fetch-assets.mjs
import {mkdirSync,writeFileSync,existsSync} from 'fs';import {dirname} from 'path';
const UA={headers:{'User-Agent':'site-data-builder/1.0'}};
const MODELS='modern_arm_chair_01 mid_century_lounge_chair coffee_table_round_01 modern_wooden_cabinet ceiling_fan modern_ceiling_lamp_01 potted_plant_01 potted_plant_02 potted_plant_04 decorative_book_set_01 ceramic_vase_01 brass_vase_01 carved_wooden_elephant desk_lamp_arm_01 standing_picture_frame_01 outdoor_table_chair_set_01'.split(' ');
const MORE='dining_chair_02 side_table_01 throw_pillows_01 wall_clock tea_set_01 wooden_bowl_01 calathea_orbifolia_01 brass_diya_lantern brass_pot_01 wooden_cutting_board wooden_display_shelves_01 ceramic_vase_03 jug_01 lemon food_apple_01 wooden_spoon brass_pot_02 ceramic_vase_04'.split(' ');
const TEX='marble_01 oak_veneer_01 walnut_veneer black_oak_veneer laminate_floor_02 herringbone_parquet wool_boucle rough_linen poly_wool_herringbone large_grey_tiles wood_floor_deck white_plaster_02 brown_leather terrazzo_tiles terry_cloth'.split(' ');
const get=async(u,f)=>{if(existsSync(f))return;mkdirSync(dirname(f),{recursive:true});const r=await fetch(u,UA);if(!r.ok)throw Error(u+' '+r.status);writeFileSync(f,Buffer.from(await r.arrayBuffer()))};
const files=id=>fetch('https://api.polyhaven.com/files/'+id,UA).then(r=>r.json());
let n=0;const run=async(list,fn)=>{const q=[...list];await Promise.all(Array.from({length:6},async()=>{while(q.length){const id=q.shift();try{await fn(id);n++}catch(e){console.log('FAILED',id,e.message)}}}))};
await run([...MODELS,...MORE],async id=>{const g=(await files(id)).gltf['1k'].gltf;await get(g.url,`public/models/${id}/${id}.gltf`);for(const[p,f]of Object.entries(g.include)){if(p.includes('..'))throw Error('bad path');await get(f.url,`public/models/${id}/${p}`)}});
await run(TEX,async id=>{const f=await files(id);for(const[k,s]of[['Diffuse','c'],['nor_gl','n'],['Rough','r']])await get(f[k]['1k'].jpg.url,`public/tex/${id}_${s}.jpg`)});
console.log('done',n,'of',MODELS.length+TEX.length);
