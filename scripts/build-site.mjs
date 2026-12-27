// Turns the raw open-data downloads in data/raw into the compact files the site loads.
// Frame: metres east (x) and north (y) of the tower. Run: npm run data
import {readFileSync as R, writeFileSync as W} from 'fs';
import {fromUrl} from 'geotiff';
import {inflateSync} from 'zlib';
export const ORIGIN={lat:19.0176,lon:72.8168};
const KX=Math.cos(ORIGIN.lat*Math.PI/180)*111320, KY=110650;
const P=g=>[(g.lon-ORIGIN.lon)*KX,(g.lat-ORIGIN.lat)*KY];
const LL=(x,y)=>[ORIGIN.lon+x/KX,ORIGIN.lat+y/KY];
const raw=n=>JSON.parse(R(`data/raw/${n}`)).elements;
const BOX={x0:-3300,x1:5000,y0:-5800,y1:4900};
const area=p=>{let a=0;for(let i=0,j=p.length-1;i<p.length;j=i++)a+=p[j][0]*p[i][1]-p[i][0]*p[j][1];return a/2};
const inside=(p,x,y)=>{let c=false;for(let i=0,l=p.length-1;i<p.length;l=i++)if((p[i][1]>y)!=(p[l][1]>y)&&x<(p[l][0]-p[i][0])*(y-p[i][1])/(p[l][1]-p[i][1])+p[i][0])c=!c;return c};
function simp(p,t){ // Douglas-Peucker
  if(p.length<4)return p;const k=new Uint8Array(p.length);k[0]=k[p.length-1]=1;const st=[[0,p.length-1]];
  while(st.length){const[a,b]=st.pop();let m=0,mi=0;const dx=p[b][0]-p[a][0],dy=p[b][1]-p[a][1],L=Math.hypot(dx,dy);
    for(let i=a+1;i<b;i++){const d=L<.01?Math.hypot(p[i][0]-p[a][0],p[i][1]-p[a][1]):Math.abs((p[i][0]-p[a][0])*dy-(p[i][1]-p[a][1])*dx)/L;if(d>m){m=d;mi=i}}
    if(m>t){k[mi]=1;st.push([a,mi],[mi,b])}}
  return p.filter((_,i)=>k[i])}
function ringsOf(e){ // way or multipolygon -> outer rings
  if(e.geometry)return[e.geometry.map(P)];
  const segs=(e.members||[]).filter(m=>m.role!=='inner'&&m.geometry).map(m=>m.geometry.map(P));const out=[];
  const eq=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.05;
  while(segs.length){let r=segs.pop(),go=true;while(go&&!eq(r[0],r.at(-1))){go=false;for(let i=0;i<segs.length;i++){const s=segs[i];
    if(eq(s[0],r.at(-1)))r=r.concat(s.slice(1));else if(eq(s.at(-1),r.at(-1)))r=r.concat(s.slice(0,-1).reverse());else continue;segs.splice(i,1);go=true;break}}
    if(r.length>3)out.push(r)}
  return out}
const closed=r=>Math.hypot(r[0][0]-r.at(-1)[0],r[0][1]-r.at(-1)[1])<.1?r.slice(0,-1):r;

// ---------- UTM 43N, for the Google height raster
function utm(lon,lat){const a=6378137,f=1/298.257223563,k0=.9996,e2=f*(2-f),ep=e2/(1-e2),r=Math.PI/180,p=lat*r,l=(lon-75)*r;
  const N=a/Math.sqrt(1-e2*Math.sin(p)**2),T=Math.tan(p)**2,C=ep*Math.cos(p)**2,A=l*Math.cos(p);
  const M=a*((1-e2/4-3*e2**2/64-5*e2**3/256)*p-(3*e2/8+3*e2**2/32+45*e2**3/1024)*Math.sin(2*p)+(15*e2**2/256+45*e2**3/1024)*Math.sin(4*p)-(35*e2**3/3072)*Math.sin(6*p));
  return[k0*N*(A+(1-T+C)*A**3/6+(5-18*T+T*T+72*C-58*ep)*A**5/120)+5e5,k0*(M+N*Math.tan(p)*(A*A/2+(5-T+9*C+4*C*C)*A**4/24+(61-58*T+T*T+600*C-330*ep)*A**6/720))]}
const RES=2,c1=utm(...LL(BOX.x0,BOX.y0)),c2=utm(...LL(BOX.x1,BOX.y1)),c3=utm(...LL(BOX.x0,BOX.y1)),c4=utm(...LL(BOX.x1,BOX.y0));
const U={x0:Math.floor(Math.min(c1[0],c3[0])/2)*2,x1:Math.ceil(Math.max(c2[0],c4[0])/2)*2,y0:Math.floor(Math.min(c1[1],c4[1])/2)*2,y1:Math.ceil(Math.max(c2[1],c3[1])/2)*2};
const HW=(U.x1-U.x0)/RES,HH=(U.y1-U.y0)/RES;let HR;
try{const b=R('data/raw/heights.f32');HR=new Float32Array(b.buffer,b.byteOffset,b.length/4);if(HR.length!==HW*HH)throw 0}catch{
  HR=new Float32Array(HW*HH);const man=JSON.parse(R('data/raw/man.json'));
  await Promise.all(man.tilesets[0].sources.map(async s=>{const t=s.affineTransform,X=t.translateX,Y=t.translateY;
    const x0=Math.max(X,U.x0),x1=Math.min(X+12500,U.x1),y1=Math.min(Y,U.y1),y0=Math.max(Y-12500,U.y0);if(x1<=x0||y1<=y0)return;
    const tif=await fromUrl(man.uriPrefix.replace('gs://','https://storage.googleapis.com/')+s.uris[0]);
    const n=await tif.getImageCount();let im;for(let i=0;i<n;i++){const q=await tif.getImage(i);if(q.getWidth()===6250)im=q}
    const w=[(x0-X)/RES,(Y-y1)/RES,(x1-X)/RES,(Y-y0)/RES].map(Math.round);const[d]=await im.readRasters({window:w,samples:[1]});
    const ww=w[2]-w[0],hh=w[3]-w[1],ox=Math.round((x0-U.x0)/RES),oy=Math.round((U.y1-y1)/RES);
    for(let j=0;j<hh;j++)for(let i=0;i<ww;i++){const v=d[j*ww+i];HR[(j+oy)*HW+i+ox]=v>0&&v<200?v:0}}));
  W('data/raw/heights.f32',Buffer.from(HR.buffer))}
const sampleH=(x,y)=>{const[e,n]=utm(...LL(x,y));const i=((e-U.x0)/RES)|0,j=((U.y1-n)/RES)|0;return i<0||j<0||i>=HW||j>=HH?0:HR[j*HW+i]};

// ---------- PNG reader (8-bit RGB) for elevation tiles
function png(file){const b=R(file);let o=8,w,h,ct,id=[];while(o<b.length){const L=b.readUInt32BE(o),t=b.toString('latin1',o+4,o+8),d=b.subarray(o+8,o+8+L);if(t==='IHDR'){w=d.readUInt32BE(0);h=d.readUInt32BE(4);ct=d[9]}if(t==='IDAT')id.push(d);o+=12+L}
  const n=ct===6?4:3,s=inflateSync(Buffer.concat(id)),q=new Uint8Array(w*h*n),bp=w*n;for(let y=0,p=0;y<h;y++){const f=s[p++];for(let x=0;x<bp;x++,p++){const a=x>=n?q[y*bp+x-n]:0,u=y?q[(y-1)*bp+x]:0,c=y&&x>=n?q[(y-1)*bp+x-n]:0;let v=s[p];if(f===1)v+=a;else if(f===2)v+=u;else if(f===3)v+=(a+u)>>1;else if(f===4){const e=a+u-c,A=Math.abs(e-a),B=Math.abs(e-u),C=Math.abs(e-c);v+=A<=B&&A<=C?a:B<=C?u:c}q[y*bp+x]=v}}return{w,h,n,q}}
const tiles={};function elev(lon,lat,z){const N=2**z,fx=(lon+180)/360*N,r=lat*Math.PI/180,fy=(1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*N,X=fx|0,Y=fy|0,k=`${z}_${X}_${Y}`;
  if(!(k in tiles))try{tiles[k]=png(`data/raw/t_${k}.png`)}catch{tiles[k]=null}const t=tiles[k];if(!t)return 0;const i=(((fy-Y)*256|0)*256+((fx-X)*256|0))*t.n;return Math.max(0,t.q[i]*256+t.q[i+1]+t.q[i+2]/256-32768)}
function terrain(x0,y0,x1,y1,step,z,rad){const w=Math.round((x1-x0)/step)+1,h=Math.round((y1-y0)/step)+1;let g=new Float32Array(w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++)g[j*w+i]=elev(...LL(x0+i*step,y0+j*step),z);
  // radar terrain includes rooftops: take local minimum, then blur, to recover ground level
  const pass=(fn,r)=>{const o=new Float32Array(w*h);for(let j=0;j<h;j++)for(let i=0;i<w;i++){const v=[];for(let b=-r;b<=r;b++)for(let a=-r;a<=r;a++){const X=Math.min(w-1,Math.max(0,i+a)),Y=Math.min(h-1,Math.max(0,j+b));v.push(g[Y*w+X])}o[j*w+i]=fn(v)}g=o};
  if(rad){pass(v=>{v.sort((a,b)=>a-b);return v[(v.length*.2)|0]},rad);pass(v=>v.reduce((a,b)=>a+b)/v.length,1);pass(v=>v.reduce((a,b)=>a+b)/v.length,1)}
  return{x0,y0,step,w,h,g}}
const T=terrain(BOX.x0,BOX.y0,BOX.x1,BOX.y1,50,13,2), TF=terrain(-14000,-19000,28000,33000,300,11,0);

// ---------- land/sea mask from the OSM coastline, flood filled from open sea
function mask(ways,x0,y0,x1,y1,res,seeds){const w=Math.round((x1-x0)/res),h=Math.round((y1-y0)/res),m=new Uint8Array(w*h).fill(255);
  const barrier=new Uint8Array(w*h);for(const p of ways)for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/res*2)+1;for(let t=0;t<=n;t++){const X=((a[0]+(b[0]-a[0])*t/n-x0)/res)|0,Y=((a[1]+(b[1]-a[1])*t/n-y0)/res)|0;if(X>=0&&Y>=0&&X<w&&Y<h)barrier[Y*w+X]=1}}
  const st=[];for(const[sx,sy]of seeds){const X=((sx-x0)/res)|0,Y=((sy-y0)/res)|0;st.push(Y*w+X)}
  while(st.length){const k=st.pop();if(!m[k]||barrier[k])continue;m[k]=0;const X=k%w,Y=(k/w)|0;if(X)st.push(k-1);if(X<w-1)st.push(k+1);if(Y)st.push(k-w);if(Y<h-1)st.push(k+w)}
  return{x0,y0,res,w,h,m}}
const coast=raw('r4.json').map(e=>e.geometry.map(P));
const M=mask(coast,BOX.x0,BOX.y0,BOX.x1,BOX.y1,5,[[-3200,0],[-3200,-5500]]);
const MF=mask(coast,-14000,-19000,28000,33000,40,[[-13000,0],[9500,-9000]]);
const land=(x,y)=>{const i=((x-M.x0)/5)|0,j=((y-M.y0)/5)|0;return i>=0&&j>=0&&i<M.w&&j<M.h&&M.m[j*M.w+i]>0};

// ---------- buildings
const stats={total:0,tagged:0,levels:0,measured:0,estimated:0};const B=[];
for(const e of raw('r1.json')){const t=e.tags||{};const part=!!t['building:part']&&!t.building;if(part&&!((parseFloat(t.height)||parseFloat(t['building:levels'])*3.4)>=40))continue;if(/^(roof|construction|no)$/.test(t.building))continue;
  for(let r of ringsOf(e)){r=simp(closed(r).concat([closed(r)[0]]),.6).slice(0,-1);if(r.length<3)continue;let a=area(r);if(Math.abs(a)<14)continue;if(a<0){r.reverse();a=-a}
    const cx=r.reduce((s,p)=>s+p[0],0)/r.length,cy=r.reduce((s,p)=>s+p[1],0)/r.length;if(cx<BOX.x0||cx>BOX.x1||cy<BOX.y0||cy>BOX.y1)continue;
    if(Math.hypot(cx,cy)<62)continue; // demo tower plot
    let h=parseFloat(t.height),src=0;const lv=parseFloat(t['building:levels']);
    // a whole complex tagged with its tallest tower's height: trust the satellite instead
    const complex=!part&&a>4000&&Math.max(h||0,(lv||0)*3.4)>60;
    if(!complex&&h>2&&h<450)src=0;else if(!complex&&lv>0&&lv<110){h=lv*3.4+1.5;src=1}else{
      let xs=r.map(p=>p[0]),ys=r.map(p=>p[1]),v=[];const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),s=Math.max(2,Math.sqrt(a)/9);
      for(let y=y0;y<=y1;y+=s)for(let x=x0;x<=x1;x+=s)if(inside(r,x,y)){const q=sampleH(x,y);if(q>1.5)v.push(q)}
      v.sort((p,q)=>p-q);if(v.length){h=v[(v.length*(a>4000?.5:.75))|0];src=2}else{h=a<60?4.5:a<200?7:11;src=3}}
    stats[['tagged','levels','measured','estimated'][src]]++;stats.total++;
    B.push({r,h,src,name:t['name:en']||t.name||'',a,cx,cy,t:/industrial|warehouse|hangar|shed/.test(t.building)?1:/temple|mosque|church|religious|shrine/.test(t.building)?2:/commercial|office|retail/.test(t.building)?3:0})}}
let nv=B.reduce((s,b)=>s+b.r.length,0);const bi=new Int16Array(B.length*4+nv*2);let o=0;for(const b of B){bi[o++]=b.r.length;bi[o++]=Math.round(b.h*10);bi[o++]=b.src;bi[o++]=b.t}for(const b of B)for(const p of b.r){bi[o++]=Math.round(p[0]*4);bi[o++]=Math.round(p[1]*4)}
W('public/data/buildings.bin',Buffer.from(bi.buffer));

// ---------- roads, green, water
const J=raw('r2.json'),q=p=>p.flatMap(v=>[Math.round(v[0]*10)/10,Math.round(v[1]*10)/10]);const near=p=>p.some(v=>v[0]>BOX.x0-300&&v[0]<BOX.x1+300&&v[1]>BOX.y0-300&&v[1]<BOX.y1+300);
const roads=[],rails=[],areas=[],trees=[];
for(const e of J){const t=e.tags;if(e.type==='node'){if(t.natural==='tree'){const p=P(e);trees.push(Math.round(p[0]),Math.round(p[1]))}continue}
  if(t.highway&&e.geometry){const p=simp(e.geometry.map(P),.4);if(near(p))roads.push({c:t.highway,n:t['name:en']||t.name||'',l:+t.lanes||0,b:t.bridge&&t.bridge!=='no'?1:0,t:t.tunnel&&t.tunnel!=='no'?1:0,y:+t.layer||0,o:t.oneway==='yes'?1:0,p:q(p)})}
  else if(t.railway&&e.geometry){const p=simp(e.geometry.map(P),.6);if(near(p)&&!t.tunnel&&t.railway!=='subway')rails.push({c:t.railway,b:t.bridge?1:0,p:q(p)})}
  else{const k=/water|wetland/.test(t.natural)?'water':/wood|scrub/.test(t.natural)||t.landuse==='forest'?'wood':/sand|beach/.test(t.natural)?'sand':/pitch|track|stadium|playground/.test(t.leisure)?'pitch':/park|garden|golf|dog/.test(t.leisure)||/grass|recreation|cemetery|meadow|orchard|farmland/.test(t.landuse)?'park':/construction|brownfield|greenfield|landfill/.test(t.landuse)?'dirt':/railway/.test(t.landuse)?'rail':/pier|breakwater/.test(t.man_made)?'pier':null;
    if(k)for(const r of ringsOf(e)){const p=simp(r,.6);if(p.length>2&&near(p))areas.push({k,p:q(p)})}}}
// ---------- named places for the "what you can see" list
const N=[];const seen=new Set();for(const e of raw('r3.json')){const g=e.center||(e.lat?e:null)||(e.bounds?{lat:(e.bounds.minlat+e.bounds.maxlat)/2,lon:(e.bounds.minlon+e.bounds.maxlon)/2}:null)||(e.geometry?.[0]);if(!g)continue;const n=e.tags['name:en']||e.tags.name;if(!n||seen.has(n))continue;seen.add(n);const p=P(g);N.push({n,x:Math.round(p[0]),y:Math.round(p[1]),k:e.tags.railway?'station':e.tags.amenity||e.tags.tourism||e.tags.historic&&'historic'||e.tags.leisure||(e.tags.shop&&'mall')||'building'})}
const tall=B.filter(b=>b.name&&b.h>100).map(b=>({n:b.name,x:Math.round(b.cx),y:Math.round(b.cy),h:Math.round(b.h),k:'tower'}));
const pack=t=>({x0:t.x0,y0:t.y0,step:t.step,w:t.w,h:t.h,g:Array.from(t.g,v=>Math.round(v*10)/10)});
const osm=JSON.parse(R('data/raw/r1.json')).osm3s.timestamp_osm_base;
W('public/data/site.json',JSON.stringify({origin:ORIGIN,box:BOX,osm,stats,count:B.length,roads,rails,areas,trees,places:N,tall,terrain:pack(T),far:pack(TF),plot:q(J.find(e=>e.id===574810986).geometry.map(P))}));
const grey=(m,f)=>W(f,Buffer.from(m.m));grey(M,'public/data/land.bin');grey(MF,'public/data/land-far.bin');
W('public/data/masks.json',JSON.stringify({near:{x0:M.x0,y0:M.y0,res:5,w:M.w,h:M.h},far:{x0:MF.x0,y0:MF.y0,res:40,w:MF.w,h:MF.h}}));
console.log(stats,'roads',roads.length,'areas',areas.length,'land%',(M.m.reduce((s,v)=>s+(v>0),0)/M.m.length*100).toFixed(1),'far land%',(MF.m.reduce((s,v)=>s+(v>0),0)/MF.m.length*100).toFixed(1),'terrain max',Math.max(...T.g).toFixed(0),Math.max(...TF.g).toFixed(0),'tower on land',land(0,0),'plot',q(J.find(e=>e.id===574810986).geometry.map(P)).join(','));
console.log(tall.sort((a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y)).slice(0,30).map(t=>`${t.n} ${t.x},${t.y} h${t.h}`).join(' | '));
const m2=(la,lo)=>[lo*20037508.342789244/180,Math.log(Math.tan((90+la)*Math.PI/360))*20037508.342789244/Math.PI];
const s=(x0,y0,x1,y1)=>{const a=LL(x0,y0),b=LL(x1,y1);return[...m2(a[1],a[0]),...m2(b[1],b[0])].map(v=>v.toFixed(1)).join(',')};
W('data/raw/bbox.txt',s(BOX.x0,BOX.y0,BOX.x1,BOX.y1)+'\n'+s(-14000,-19000,28000,33000)+'\n');
