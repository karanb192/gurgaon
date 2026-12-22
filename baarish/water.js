// Draws the simulated water: a grid mesh lifted to the solver's water level, finer near the camera, plus a mirror pass
// for low cameras so the city stands on its head in the flood the way it does in every monsoon photo.
import * as THREE from '../vendor/three.js';
import { N, HALF, DX, cellOf } from './sim.js';
import { AIR, AIR_GLSL } from './sky.js';

const P = 64, K = N / P;
const VERT = `precision highp float;precision highp int;precision highp sampler2D;
attribute vec2 at;uniform sampler2D uView,uBase;varying vec3 vW;varying vec3 vV;
void main(){ivec2 c=clamp(ivec2(at+position.xy+.5),ivec2(0),ivec2(${N - 1}));vec4 s=texelFetch(uView,c,0);
  vec3 w=vec3((float(c.x)+.5)*${DX.toFixed(6)}-${HALF}.,texelFetch(uBase,c,0).x+s.x,(float(c.y)+.5)*${DX.toFixed(6)}-${HALF}.);
  vW=w;vV=w-cameraPosition;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`;
const FRAG = `precision highp sampler2D;varying vec3 vW;varying vec3 vV;${AIR_GLSL}
uniform sampler2D uView,uMirror;uniform mat4 uMirrorMat;uniform float uMirrorOn,uMirrorY,uAmb,uRainHere,uMap,uNightW,uCheap;uniform vec3 uSunDir;
float wn(vec2 p){return aV(p);}
vec2 grad(vec2 p){const float e=.12;float a=wn(p);return vec2(wn(p+vec2(e,0.))-a,wn(p+vec2(0.,e))-a)/e;}
vec2 rings(vec2 p,float t){vec2 g=vec2(0);for(int k=0;k<2;k++){vec2 q=p*(k==0?1.:1.7)+float(k)*17.3;vec2 i=floor(q);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=i+vec2(x,y);float r=aN(c+3.1),ph=fract(t*(.9+.5*r)+r*7.);if(aN(c+floor(t*(.9+.5*r)+r*7.)*1.37)>.78)continue;
   vec2 o=c+vec2(aN(c+11.),aN(c+29.))-q;float d=length(o),R=ph*.95;g+=normalize(o+1e-4)*sin((d-R)*28.)*exp(-pow((d-R)*9.,2.))*(1.-ph);}}return g;}
void main(){
  vec2 uv=vW.xz/${2 * HALF}.+.5;vec4 s=texture2D(uView,uv);float L=length(vV),px=fwidth(vW.x)+fwidth(vW.z);vec3 V=vV/L;
  float ragged=(wn(vW.xz*.16)-.5)*.10+(wn(vW.xz*.9)-.5)*.05*(1.-smoothstep(.5,3.,px));
  float h=s.w+ragged*smoothstep(0.,.12,s.w),lo=mix(.07,.10,smoothstep(1.,10.,px)),a=smoothstep(lo,lo*3.,h);if(a<.01)discard;
  vec2 v=s.yz;float sp=length(v);v*=min(1.,2.6/max(sp,.01));
  // two copies of the ripple field ride the current and cross-fade, so flow is visible without stretching
  float t=uT*.55,f0=fract(t),f1=fract(t+.5),m=abs(f0*2.-1.),lod=1.-smoothstep(.15,1.6,px),mid=1.-smoothstep(1.5,9.,px);
  vec2 g=vec2(0);
  if(mid>.0){vec2 w0=vW.xz-v*f0*2.6,w1=vW.xz-v*f1*2.6+31.;g+=mix(grad(w0*.42),grad(w1*.42),m)*.10*(.35+min(sp,2.)*.55)*mid;if(lod>.0)g+=mix(grad(w0*1.9),grad(w1*1.9),m)*.075*(.3+min(sp,2.)*.5)*lod;}
  g+=(grad(vW.xz*.035+uT*vec2(.05,.03))*.05)*(1.-smoothstep(8.,40.,px));
  if(uCheap<.5&&uRainHere>.02&&px<.09)g+=rings(vW.xz*1.6,uT*1.3)*.30*min(1.,uRainHere)*(1.-smoothstep(.03,.09,px));
  vec3 n=normalize(vec3(-g.x,1.,-g.y));
  float deep=1.-exp(-h*1.9);
  vec3 mud=mix(vec3(.47,.40,.29),vec3(.245,.21,.15),deep);                       // Gurgaon flood water is tea, not sea
  mud*=.86+.28*wn(vW.xz*.012+7.);mud*=uAmb;
  float cosv=max(dot(-V,n),0.),fr=.04+.96*pow(1.-cosv,5.);float far=smoothstep(1.5,9.,px);fr=mix(fr,.34+.66*fr,.38+.55*far);fr*=mix(.30,1.,smoothstep(.08,.40,h));
  vec3 r=reflect(V,n);r.y=abs(r.y);vec3 sky=airCol(vec3(r.x,r.y*.28,r.z))*(1.12+uBolt*1.2);vec3 refl=sky;
  if(uMirrorOn>.0){vec4 q=uMirrorMat*vec4(vW.x+n.x*min(L*.10,3.),uMirrorY,vW.z+n.z*min(L*.10,3.),1.);vec2 mu=q.xy/q.w+n.xz*vec2(.5,.22);
    float ok=uMirrorOn*(1.-smoothstep(.8,3.5,abs(vW.y-uMirrorY)))*smoothstep(0.,.03,mu.x)*smoothstep(0.,.03,1.-mu.x)*smoothstep(0.,.03,mu.y)*smoothstep(0.,.03,1.-mu.y);
    vec4 mc=texture2D(uMirror,mu);refl=mix(refl,mc.rgb,ok*mc.a);}
  vec3 c=mix(mud,refl,fr);
  float gls=pow(max(dot(r,uSunDir),0.),180.)*.5;c+=vec3(1.,.85,.65)*gls*(1.-uNightW);
  float foam=smoothstep(1.1,2.8,sp)*smoothstep(.45,.75,mix(wn((vW.xz-v*f0*2.6)*vec2(.8)),wn((vW.xz-v*f1*2.6+31.)*vec2(.8)),m))*mid;c=mix(c,vec3(.78,.74,.66)*uAmb*1.15,foam*.55);
  a*=mix(.40,.97,smoothstep(.09,.45,h));
  c=throughAir(c,vV);
  if(uMap>.0){float k=clamp(h/2.,0.,1.);vec3 b=mix(vec3(.22,.62,.95),vec3(.03,.16,.62),k);c=mix(c,b,uMap*.82);}
  gl_FragColor=vec4(c,a);
}`;

export class Water {
  constructor(scene, renderer, city, sim, q) {
    this.r = renderer; this.city = city; this.sim = sim; this.q = q; this.scene = scene; this.levels = [];
    this.u = { ...AIR, uView: { value: sim.view.texture }, uBase: { value: sim.tBase }, uMirror: { value: null }, uMirrorMat: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 }, uMirrorY: { value: 0 }, uAmb: { value: .8 }, uRainHere: { value: 0 }, uMap: { value: 0 }, uNightW: { value: 0 }, uCheap: { value: q.phone ? 1 : 0 }, uSunDir: { value: new THREE.Vector3(-.6, .55, -.3).normalize() } };
    const mat = this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -10, side: THREE.DoubleSide });
    this.group = new THREE.Group(); this.group.renderOrder = 5; scene.add(this.group);
    for (const s of [1, 2, 4]) {
      const n = P / s, pos = new Float32Array((n + 1) ** 2 * 3), ind = []; let k = 0; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) { pos[k * 3] = i * s; pos[k * 3 + 1] = j * s; if (i < n && j < n) ind.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(ind); const at = new THREE.InstancedBufferAttribute(new Float32Array(K * K * 2), 2); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('at', at); g.instanceCount = 0;
      const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 5; this.group.add(m); this.levels.push({ s, g, at, m });
    }
    this.box = []; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const x0 = i * P * DX - HALF, z0 = j * P * DX - HALF, w = P * DX; let lo = 1e9, hi = -1e9; for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) { const y = city.ground(x0 + a * w / 4, z0 + b * w / 4); lo = Math.min(lo, y); hi = Math.max(hi, y); } this.box.push({ i, j, x: x0 + w / 2, z: z0 + w / 2, b: new THREE.Box3(new THREE.Vector3(x0, lo - 8, z0), new THREE.Vector3(x0 + w, hi + 6, z0 + w)), wet: true }); }
    this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4();
    if (q.mirror) { this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.UnsignedByteType, samples: 0 }); this.u.uMirror.value = this.rt.texture; this.mcam = new THREE.PerspectiveCamera(); }
  }
  /** Which patches hold any water; from the last poll. */
  mark(packed) { const H = N / 2, w = P / 2; for (const c of this.box) { let m = 0; for (let j = 0; j < w && m < 4; j++) { let k = ((c.j * w + j) * H + c.i * w) * 4; for (let e = k + w * 4; k < e; k++) if (packed[k] > m) m = packed[k]; } c.wet = m >= 4; } }
  update(cam, sky, rainHere) {
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm); const L = this.levels, n = [0, 0, 0], near = this.q.phone ? [500, 2400] : [1500, 5200], p = cam.position;
    for (const c of this.box) { if (!c.wet || !this.fr.intersectsBox(c.b)) continue; const d = Math.max(0, Math.hypot(c.x - p.x, c.z - p.z, (p.y - c.b.min.y) * .8) - P * DX * .7), l = d < near[0] ? 0 : d < near[1] ? 1 : 2; L[l].at.setXY(n[l]++, c.i * P, c.j * P); }
    L.forEach((l, i) => { l.g.instanceCount = n[i]; l.m.visible = n[i] > 0; l.at.needsUpdate = true; });
    this.u.uAmb.value = Math.max(.16, sky.ambient * .92) * (1 - .45 * sky.night) + AIR.uMisc.value.z * .5; this.u.uNightW.value = Math.max(sky.night, sky.gloom || 0); this.u.uRainHere.value = rainHere / 40;
  }
  /** Render the city upside down about the water level below the camera's gaze. */
  mirror(cam, level, hide) {
    if (!this.rt) return; const h = cam.position.y - level, on = Math.min(1, Math.max(0, (170 - h) / 60)); this.u.uMirrorOn.value = h > .05 ? on : 0; if (!(on > 0) || h < .05) return;
    const r = this.r, W = r.getContext().drawingBufferWidth, H = r.getContext().drawingBufferHeight, w = Math.round(W * .5), k = Math.round(H * .5); if (this.rt.width !== w || this.rt.height !== k) this.rt.setSize(w, k);
    const m = this.mcam, f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); m.position.copy(cam.position); m.position.y = level - h; m.up.set(up.x, -up.y, up.z); m.lookAt(m.position.x + f.x, m.position.y - f.y, m.position.z + f.z); m.updateMatrixWorld(); m.projectionMatrix.copy(cam.projectionMatrix);
    // clip everything under the water: Lengyel's oblique near plane
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(level + .05)).applyMatrix4(m.matrixWorldInverse), c = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = m.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); c.multiplyScalar(2 / c.dot(q)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w; m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    this.u.uMirrorMat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse); this.u.uMirrorY.value = level;
    const vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false); this.group.visible = false; AIR.uMisc.value.w = 1; r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, m); r.setRenderTarget(null); AIR.uMisc.value.w = 0; hide.forEach((o, i) => o.visible = vis[i]); this.group.visible = true;
  }
}
