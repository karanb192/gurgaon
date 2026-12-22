// The water. A local-inertial shallow water solver (Bates et al. 2010, with de Almeida's smoothing), the family used for
// real flood maps, on a 1024 x 1024 grid of 11.9 m cells. Each cell knows its bed height, how much of it is open (the rest is
// buildings), its roughness, its soil and its drains. Every step conserves water exactly, up to float rounding.
import * as THREE from '../vendor/three.js';

export const N = 1024, HALF = 6100, DX = 2 * HALF / N, DT = 1, G = 9.81, CELLS = 6;
const MM = 1 / 1000 / 3600; // mm/h to m/s
export const cellOf = v => Math.min(N - 1, Math.max(0, Math.floor((v + HALF) / DX)));
export const cellMid = i => (i + .5) * DX - HALF;

// land kind -> [first rain soak mm/h, long-run soak mm/h, how much it holds mm, roughness]
const SOIL = { 0: [18, 3, 18, .045], 1: [6, 1, 8, .035], 2: [3, .5, 4, .025], 3: [36, 8, 40, .05], 4: [12, 2.5, 14, .07], 5: [36, 8, 40, .04], 6: [2, .5, 10, .03], 7: [28, 6, 25, .035], 8: [3, .5, 4, .025], 9: [14, 2, 12, .045], 11: [22, 5, 30, .045] };

const VERT = `precision highp float;in vec3 position;void main(){gl_Position=vec4(position.xy,0.,1.);}`;
const HEAD = `precision highp float;precision highp int;precision highp sampler2D;
#define N ${N}
const float DX=${DX.toFixed(8)},DT=${DT.toFixed(4)},GR=9.81;`;
export const RAIN_GLSL = `
uniform vec4 uCell[${CELLS}];uniform vec4 uRain; // xy drift, z steady mm/h, w unused
float rh(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float rn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rh(i),rh(i+vec2(1,0)),f.x),mix(rh(i+vec2(0,1)),rh(i+vec2(1,1)),f.x),f.y);}
float rainAt(vec2 w){ // mm/h
  float s=uRain.z;for(int i=0;i<${CELLS};i++){vec2 d=(w-uCell[i].xy)/max(uCell[i].z,1.);s+=uCell[i].w*exp(-dot(d,d)*1.4);}
  vec2 q=w*.0011+uRain.xy;return s*(.45+.75*rn(q)+.35*rn(q*2.7+7.));}`;

const FLUX = HEAD + RAIN_GLSL + `
uniform sampler2D uS,uQ,uBed;out vec4 o;
float face(float hi,vec4 bi,float hj,vec4 bj,float q0,float qa,float qb){
  float phi=min(bi.y,bj.y),ei=bi.x+hi,ej=bj.x+hj,z=max(bi.x,bj.x);
  if((bi.w>-900.)!=(bj.w>-900.))z=max(z,max(bi.w,bj.w));              // underpass side walls
  float hf=max(ei,ej)-z;if(hf<2e-4)return 0.;
  float n=.5*(bi.z+bj.z),q=q0/phi,qs=.8*q+.1*(qa+qb)/phi;
  q=(qs-GR*hf*DT*(ej-ei)/DX)/(1.+GR*DT*n*n*abs(q)/pow(hf,7./3.));
  float cap=hf*sqrt(GR*hf);q=clamp(q,-cap,cap)*phi;                    // never faster than critical
  float k=.2*DX/DT;return clamp(q,-hj*bj.y*k,hi*bi.y*k);               // never more than a fifth of a cell per face
}
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy),X=ivec2(1,0),Y=ivec2(0,1);
  float h=texelFetch(uS,c,0).x;vec4 b=texelFetch(uBed,c,0),q=texelFetch(uQ,c,0);vec2 f=vec2(0);
  if(c.x<N-1)f.x=face(h,b,texelFetch(uS,c+X,0).x,texelFetch(uBed,c+X,0),q.x,c.x>0?texelFetch(uQ,c-X,0).x:q.x,texelFetch(uQ,c+X,0).x);
  if(c.y<N-1)f.y=face(h,b,texelFetch(uS,c+Y,0).x,texelFetch(uBed,c+Y,0),q.y,c.y>0?texelFetch(uQ,c-Y,0).y:q.y,texelFetch(uQ,c+Y,0).y);
  float r=rainAt((vec2(c)+.5)*DX-${HALF}.)*${MM.toExponential(8)}*DT;
  o=vec4(f,q.z+r,r);
}`;

const DEPTH = HEAD + `
uniform sampler2D uS,uQ,uBed,uSoil,uFlag;uniform vec4 uPump[48];uniform float uPumpQ[48];out vec4 o;
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy);vec4 s=texelFetch(uS,c,0),q=texelFetch(uQ,c,0),soil=texelFetch(uSoil,c,0);float phi=texelFetch(uBed,c,0).y;
  float in_=(c.x>0?texelFetch(uQ,c-ivec2(1,0),0).x:0.)-q.x+(c.y>0?texelFetch(uQ,c-ivec2(0,1),0).y:0.)-q.y;
  float h=s.x+in_*DT/(DX*phi);
  int p=int(texelFetch(uFlag,c,0).x*255.+.5);
  if(p>0){int i=(p&127)-1;ivec2 a=ivec2(uPump[i].xy);
    float v=min(.2*texelFetch(uS,a,0).x*texelFetch(uBed,a,0).y,uPumpQ[i]*DT/(DX*DX));   // metres over a whole cell
    h+=(p<128?-v:v)/phi;}
  h=max(h,0.)+q.w/phi;
  float f=min(h,(soil.y+(soil.x-soil.y)*exp(-s.y/soil.z))*DT);h-=f;
  float d=min(h,soil.w*DT);h-=d;
  if(c.x==0||c.y==0||c.x==N-1||c.y==N-1){float e=h*min(.5,DT*sqrt(GR*h)/DX);h-=e;d+=e;}
  o=vec4(h,s.y+f,s.z+d,max(s.w,h));
}`;

const SUM0 = HEAD + `uniform sampler2D uS,uQ,uBed,uFlag;layout(location=0) out vec4 a;layout(location=1) out vec4 b;
void main(){a=vec4(0);b=vec4(0);ivec2 k=ivec2(gl_FragCoord.xy)*4;for(int j=0;j<4;j++)for(int i=0;i<4;i++){ivec2 c=k+ivec2(i,j);
 vec4 s=texelFetch(uS,c,0);float p=texelFetch(uBed,c,0).y;bool e=c.x==0||c.y==0||c.x==N-1||c.y==N-1;float m=texelFetch(uFlag,c,0).y;
 a+=vec4(s.x*p,s.y*p,e?0.:s.z*p,texelFetch(uQ,c,0).z);b+=vec4(e?s.z*p:0.,s.x>.3?m:0.,s.w>.3?m:0.,m);}}`;
const SUMN = HEAD + `uniform sampler2D uA,uB;layout(location=0) out vec4 a;layout(location=1) out vec4 b;
void main(){a=vec4(0);b=vec4(0);ivec2 k=ivec2(gl_FragCoord.xy)*4;for(int j=0;j<4;j++)for(int i=0;i<4;i++){a+=texelFetch(uA,k+ivec2(i,j),0);b+=texelFetch(uB,k+ivec2(i,j),0);}}`;
const SITE = HEAD + `uniform sampler2D uS,uList;out vec4 o;
void main(){o=vec4(0);int r=int(gl_FragCoord.x);float n=0.;for(int i=0;i<256;i++){vec4 l=texelFetch(uList,ivec2(i,r),0);if(l.z<.5)break;vec4 s=texelFetch(uS,ivec2(l.xy),0);
 o.x=max(o.x,s.x);o.y+=s.x;o.z=max(o.z,s.w);n++;}o.y/=max(n,1.);}`;
const PACK = HEAD + `uniform sampler2D uS;out vec4 o;void main(){ivec2 c=ivec2(gl_FragCoord.xy)*2;
 o=vec4(texelFetch(uS,c,0).x,texelFetch(uS,c+ivec2(1,0),0).x,texelFetch(uS,c+ivec2(0,1),0).x,texelFetch(uS,c+ivec2(1,1),0).x)/2.55;}`;
// What the renderer sees: x = water surface minus the cell's visible floor (negative = dry), yz = velocity, w = depth.
const VIEW = HEAD + `uniform sampler2D uS,uQ,uBed,uBase;uniform float uPeak;out vec4 o;
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy);vec4 b=texelFetch(uBed,c,0),q=texelFetch(uQ,c,0);vec4 st=texelFetch(uS,c,0);float h=mix(st.x,st.w,uPeak),base=texelFetch(uBase,c,0).x,off=base-b.x;
  vec2 v=.5*vec2(q.x+(c.x>0?texelFetch(uQ,c-ivec2(1,0),0).x:0.),q.y+(c.y>0?texelFetch(uQ,c-ivec2(0,1),0).y:0.))/(b.y*max(h,.05));
  bool tr=b.w>-900.;float w=0.,e=0.,tw=0.,te=0.;                          // dry: borrow the level next door if it sits below this floor
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ivec2 k=clamp(c+ivec2(i,j),ivec2(0),ivec2(N-1));vec4 sk=texelFetch(uS,k,0);float g=mix(sk.x,sk.w,uPeak);if(g>.02){float l=g+texelFetch(uBase,k,0).x;if(l<base+.06){e+=l*g;w+=g;}if(!tr&&l<base-.3&&texelFetch(uBed,k,0).w>-900.){te+=l*g;tw+=g;}}}
  if(tw>0.&&h<.6){o=vec4(max(te/tw-base,-30.),v,h);return;}               // beside an underpass the sheet hangs at the level inside it, not halfway up the wall
  if(h>.02){o=vec4(h,v,h);return;}
  o=vec4(w>0.?max(e/w-base,-30.):-.25,v,h);
}`;

export function capable(renderer) { return !!renderer.getContext().getExtension('EXT_color_buffer_float'); }

export async function loadGrid(base = new URL('./', import.meta.url).href) {
  const px = async n => { const i = new Image(); i.src = base + n; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, N, N).data; };
  const [grid, works, drains] = await Promise.all([px('grid.png'), px('works.png'), fetch(base + 'drains.json').then(r => r.json())]);
  return { grid, works, drains };
}

export class FloodSim {
  constructor(renderer, city, { grid, works }, sites) {
    this.r = renderer; this.city = city; this.steps = 0; this.sites = sites; const L = N * N;
    const bed = this.bed = new Float32Array(L * 4), soil = this.soil = new Float32Array(L * 4), base = this.base = new Float32Array(L), flag = this.flag = new Uint8Array(L * 4);
    this.ground = new Float32Array(L); this.label = new Uint8Array(L); this.stream = new Uint8Array(L); this.trench = new Uint8Array(L);
    const list = new Float32Array(256 * sites.length * 4), count = sites.map(() => 0); this.siteCells = sites.map(() => []);
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
      const x = cellMid(i), z = cellMid(j), g = city.ground(x, z), a = k * 4, f = works[a + 1], main = works[a] / 255, s = SOIL[city.landAt(x, z)] || SOIL[0];
      this.ground[k] = g; bed[a] = g + ((grid[a] << 8 | grid[a + 1]) - 1000) / 100; const open = bed[a + 1] = grid[a + 2] / 255; bed[a + 2] = s[3] * (1 - main) + .018 * main;
      const real = f & 32; this.trench[k] = f & 16 ? 1 : 0; bed[a + 3] = f & 16 ? g - .2 : -1000; base[k] = f & 64 ? bed[a] + .55 : real ? bed[a] + .1 : g + .12;
      const pave = main > .3 || real ? .03 : .15 + .85 * Math.min(1, Math.max(0, (open - .45) / .5)); // crowded blocks are mostly concrete
      soil[a] = s[0] * pave * MM; soil[a + 1] = s[1] * pave * MM; soil[a + 2] = s[2] / 1000; soil[a + 3] = (main > .2 ? 5 : open < .9 ? 2.5 : 0) * MM; if (real) soil[a + 3] = (f & 16 ? 60 : 0) * MM; // every underpass has a small sump, on paper
      flag[a + 1] = main * 255; this.label[k] = works[a + 2] >> 4; this.stream[k] = works[a + 2] & 15;
      const n = f & 15; if (n && f & 16 && count[n - 1] < 256) { list.set([i, j, 1, 0], ((n - 1) * 256 + count[n - 1]++) * 4); this.siteCells[n - 1].push(k); }
    }
    sites.forEach((s, n) => { let lo = 1e9; for (const k of this.siteCells[n]) { const y = bed[k * 4] - .0005 * Math.hypot(0); if (y < lo) { lo = y; s.low = k; } } s.lx = cellMid(s.low % N); s.lz = cellMid(s.low / N | 0); });
    this._findSumps();
    this.bed0 = bed.slice(); this.soil0 = soil.slice(); this.base0 = base.slice();
    const tex = (d, f, t, w = N, h = N) => { const x = new THREE.DataTexture(d, w, h, f, t); x.needsUpdate = true; return x; };
    this.tBed = tex(bed, THREE.RGBAFormat, THREE.FloatType); this.tSoil = tex(soil, THREE.RGBAFormat, THREE.FloatType); this.tFlag = tex(flag, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tBase = tex(base, THREE.RedFormat, THREE.FloatType); this.tList = tex(list, THREE.RGBAFormat, THREE.FloatType, 256, sites.length);
    const rt = (w, h, type = THREE.FloatType, o = {}) => new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false, ...o });
    this.S = [rt(N, N), rt(N, N)]; this.Q = [rt(N, N), rt(N, N)];
    this.view = rt(N, N, THREE.HalfFloatType, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.red = [256, 64, 16, 4, 1].map(n => rt(n, n, THREE.FloatType, { count: 2 })); this.siteRT = rt(sites.length, 1); this.logRT = rt(sites.length, 512); this.packRT = rt(N / 2, N / 2, THREE.UnsignedByteType);
    this.depth = new Uint8Array(L); this.siteDepth = sites.map(() => ({ max: 0, mean: 0, peak: 0 })); this.totals = null;
    this.rain = { uCell: { value: Array.from({ length: CELLS }, () => new THREE.Vector4(0, 0, 1, 0)) }, uRain: { value: new THREE.Vector4() } };
    this.pumps = []; const pu = { uPump: { value: Array.from({ length: 48 }, () => new THREE.Vector4()) }, uPumpQ: { value: new Array(48).fill(0) } }; this.pu = pu;
    const mat = (f, u) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: f, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, v && v.value !== undefined ? v : { value: v }])), depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    this.m = { flux: mat(FLUX, { uS: null, uQ: null, uBed: this.tBed, ...this.rain }), depth: mat(DEPTH, { uS: null, uQ: null, uBed: this.tBed, uSoil: this.tSoil, uFlag: this.tFlag, ...pu }), sum0: mat(SUM0, { uS: null, uQ: null, uBed: this.tBed, uFlag: this.tFlag }), sumN: mat(SUMN, { uA: null, uB: null }), site: mat(SITE, { uS: null, uList: this.tList }), pack: mat(PACK, { uS: null }), view: mat(VIEW, { uS: null, uQ: null, uBed: this.tBed, uBase: this.tBase, uPeak: 0 }) };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.tri = new THREE.Mesh(g); this.tri.frustumCulled = false; this.cam = new THREE.Camera(); this.sc = new THREE.Scene(); this.sc.matrixWorldAutoUpdate = false; this.sc.add(this.tri);
    this.reset();
  }
  /** The low points inside every underpass, by raising the water level cell by cell and noting where separate pools meet. */
  _findSumps() {
    const c = []; for (let k = 0; k < N * N; k++) if (this.trench[k]) c.push(k); c.sort((a, b) => this.bed[a * 4] - this.bed[b * 4]); const up = new Map(), low = new Map(), find = k => { while (up.get(k) !== k) k = up.get(k); return k; }, keep = [];
    for (const k of c) { up.set(k, k); low.set(k, k); for (const d of [1, -1, N, -N, N + 1, N - 1, 1 - N, -N - 1]) { const q = k + d; if (!up.has(q)) continue; let a = find(q), b = find(k); if (a === b) continue; if (this.bed[low.get(a) * 4] > this.bed[low.get(b) * 4]) [a, b] = [b, a]; const l = low.get(b); if (l !== k && this.bed[k * 4] - this.bed[l * 4] > .3) keep.push(l); up.set(b, a); } }
    for (const k of c) if (up.get(k) === k) keep.push(low.get(k)); this.tube = new Int32Array(N * N).fill(-1); for (const k of c) this.tube[k] = find(k); this.sumps = [...new Set(keep)].map(k => ({ k, x: cellMid(k % N), z: cellMid(k / N | 0), tube: find(k) }));
  }
  _run(m, target, u = {}) { for (const k in u) m.uniforms[k].value = u[k]; this.tri.material = m; const r = this.r, a = r.autoClear; r.autoClear = false; r.setRenderTarget(target); r.render(this.sc, this.cam); r.autoClear = a; }
  reset() { const r = this.r, c = new THREE.Color(), a = r.getClearAlpha(); r.getClearColor(c); r.setClearColor(0, 0); for (const t of [...this.S, ...this.Q]) { r.setRenderTarget(t); r.clear(true, false, false); } r.setClearColor(c, a); r.setRenderTarget(null); this.steps = 0; this.depth.fill(0); this.siteDepth.forEach(s => s.max = s.mean = s.peak = 0); this.totals = null; this.updateView(); }
  get time() { return this.steps * DT; }
  /** Rain now: steady mm/h over everything, plus up to 6 round clouds {x,z,r,mm}. */
  setRain(steady, clouds = []) { this.rain.uRain.value.z = steady; this.rain.uCell.value.forEach((v, i) => { const c = clouds[i]; c ? v.set(c.x, c.z, c.r, c.mm) : v.set(0, 0, 1, 0); }); }
  step(n = 1) {
    for (let i = 0; i < n; i++) {
      this.rain.uRain.value.x = this.time * .00022; this.rain.uRain.value.y = this.time * -.00013;
      this._run(this.m.flux, this.Q[1], { uS: this.S[0].texture, uQ: this.Q[0].texture }); this.Q.reverse();
      this._run(this.m.depth, this.S[1], { uS: this.S[0].texture, uQ: this.Q[0].texture }); this.S.reverse(); this.steps++;
    }
    this.r.setRenderTarget(null);
  }
  updateView(peak = false) { this._run(this.m.view, this.view, { uPeak: peak ? 1 : 0, uS: this.S[0].texture, uQ: this.Q[0].texture }); this.r.setRenderTarget(null); }

  // ---- reading back
  _reduce() { this._run(this.m.sum0, this.red[0], { uS: this.S[0].texture, uQ: this.Q[0].texture }); for (let i = 1; i < 5; i++) this._run(this.m.sumN, this.red[i], { uA: this.red[i - 1].textures[0], uB: this.red[i - 1].textures[1] }); }
  _totals(a, b) { const A = DX * DX, km = DX * DX / 12 / 1000; return { stored: a[0] * A, soaked: a[1] * A, drained: a[2] * A, rain: a[3] * A, left: b[0] * A, roadNow: b[1] * km, roadPeak: b[2] * km, roadAll: b[3] * km }; }
  /** Note every site's depth in row m of a strip kept on the GPU, so scores do not depend on frame rate. */
  log(m) { if (m > 511) return; this.logRT.viewport.set(0, m, this.sites.length, 1); this._run(this.m.site, this.logRT, { uS: this.S[0].texture }); }
  readLog(n) { const w = this.sites.length, a = new Float32Array(w * n * 4); this.r.readRenderTargetPixels(this.logRT, 0, 0, w, n, a); this.r.setRenderTarget(null); return this.sites.map((_, i) => Array.from({ length: n }, (_, m) => a[(m * w + i) * 4])); }
  readTotals() { this._reduce(); const a = new Float32Array(4), b = new Float32Array(4), r = this.r; r.readRenderTargetPixels(this.red[4], 0, 0, 1, 1, a, undefined, 0); r.readRenderTargetPixels(this.red[4], 0, 0, 1, 1, b, undefined, 1); r.setRenderTarget(null); return this.totals = this._totals(a, b); }
  _sites(a) { this.siteDepth.forEach((s, i) => { s.max = a[i * 4]; s.mean = a[i * 4 + 1]; s.peak = a[i * 4 + 2]; }); return this.siteDepth; }
  readSites() { const a = new Float32Array(this.sites.length * 4); this._run(this.m.site, this.siteRT, { uS: this.S[0].texture }); this.r.readRenderTargetPixels(this.siteRT, 0, 0, this.sites.length, 1, a); this.r.setRenderTarget(null); return this._sites(a); }
  /** Refresh site depths, totals and the coarse depth map without stalling the GPU. */
  async poll() {
    if (this._busy) return; this._busy = true; const gen = this.steps, r = this.r, a = new Float32Array(this.sites.length * 4), t0 = new Float32Array(4), t1 = new Float32Array(4), d = this._d ||= new Uint8Array(N * N);
    try {
      this._run(this.m.site, this.siteRT, { uS: this.S[0].texture }); this._reduce(); this._run(this.m.pack, this.packRT, { uS: this.S[0].texture }); r.setRenderTarget(null);
      await Promise.all([r.readRenderTargetPixelsAsync(this.siteRT, 0, 0, this.sites.length, 1, a), r.readRenderTargetPixelsAsync(this.red[4], 0, 0, 1, 1, t0, undefined, 0), r.readRenderTargetPixelsAsync(this.red[4], 0, 0, 1, 1, t1, undefined, 1), r.readRenderTargetPixelsAsync(this.packRT, 0, 0, N / 2, N / 2, d)]);
      if (gen <= this.steps) { this._sites(a); this.totals = this._totals(t0, t1); [this.packed, this._d] = [d, this.packed || new Uint8Array(N * N)]; }
    } finally { this._busy = false; }
  }
  /** Depth in metres from the last poll (0 to 2.55). Cheap, for cars and labels. */
  depthNear(x, z, from = this.packed) { if (!from) return 0; const i = cellOf(x), j = cellOf(z); return from[((j >> 1) * (N / 2) + (i >> 1)) * 4 + (j & 1) * 2 + (i & 1)] / 100; }
  /** Height of the drawn water surface at a point, or of the ground when dry. */
  levelNear(x, z) { return this.base[cellOf(z) * N + cellOf(x)] + this.depthNear(x, z); }
  /** Exact state of one cell, now. Stalls; for tests and clicks. */
  probe(x, z) { const a = new Float32Array(4), i = cellOf(x), j = cellOf(z); this.r.readRenderTargetPixels(this.S[0], i, j, 1, 1, a); const k = j * N + i; return { depth: a[0], soaked: a[1], drained: a[2], peak: a[3], bed: this.bed[k * 4], open: this.bed[k * 4 + 1] }; }
  readAll() { const a = new Float32Array(N * N * 4); this.r.readRenderTargetPixels(this.S[0], 0, 0, N, N, a); return a; }

  // ---- works. Everything the player builds is a change to the numbers the solver reads.
  setWorks(list) {
    this.bed.set(this.bed0); this.soil.set(this.soil0); this.base.set(this.base0); for (let k = 0; k < N * N; k++) this.flag[k * 4] = 0; let p = 0;
    this.pu.uPumpQ.value.fill(0);
    for (const w of list) {
      if (w.type === 'pump') w.sumps.forEach((a, i) => { const b = w.out[i]; if (p > 47 || a === b || this.flag[a * 4] || this.flag[b * 4]) return; this.flag[a * 4] = p + 1; this.flag[b * 4] = p + 129; this.pu.uPump.value[p].set(a % N, a / N | 0, 0, 0); this.pu.uPumpQ.value[p++] = w.q; });
      else for (const c of w.cells) { const a = c.k * 4; if (w.type === 'hump') { this.bed[a + 3] = Math.max(this.bed[a + 3], this.ground[c.k] + w.lip); continue; }
        if (w.type === 'nallah') { if (w.under) this.bed[a + 3] = c.g - .2; if (c.y < this.bed[a]) this.bed[a] = c.y; this.bed[a + 1] = Math.max(.6, this.bed[a + 1]); this.bed[a + 2] = .015; this.base[c.k] = this.bed[a] + .1; this.soil[a + 3] = 0; }
        if (w.type === 'johad') { if (c.y < this.bed[a]) this.bed[a] = c.y; this.base[c.k] = this.bed[a] + .05; this.bed[a + 1] = 1; this.soil[a] = 40 * MM; this.soil[a + 1] = 20 * MM; this.soil[a + 2] = .5; }
        if (w.type === 'bund') { this.bed[a] = Math.max(this.bed[a], c.y); this.base[c.k] = this.bed[a] + .05; }
        if (w.type === 'soak') { this.soil[a] = 420 * MM; this.soil[a + 1] = 25 * MM; this.soil[a + 2] = .3; this.bed[a + 2] = .07; } }
    }
    this.tBed.needsUpdate = this.tSoil.needsUpdate = this.tBase.needsUpdate = this.tFlag.needsUpdate = true;
  }
}
