// Haze, sun, sky, clouds, and the land beyond the map. One haze function colours the sky and swallows the ground,
// so far ground and low sky are the same pixels and the edge of the map has nowhere to show.
import * as THREE from '../vendor/three.js';
import { hash } from '../lib/city.js';

// Plain objects, not THREE vectors: three clones vectors per material, plain ones stay shared, so one write reaches every shader.
export const HZ = { uHzSun: { value: { x: 0, y: 1, z: 0 } }, uHzCol: { value: { x: 1, y: 1, z: 1 } }, uHzGlow: { value: { x: 1, y: 1, z: 1 } }, uHz: { value: { x: 5e-4, y: 1 / 420, z: 1, w: 30 } } };
export const HAZE = `
uniform vec3 uHzSun,uHzCol,uHzGlow;uniform vec4 uHz;
vec3 hazeCol(vec3 d){float s=max(dot(d,uHzSun),0.);return mix(uHzCol,uHzGlow,clamp((pow(s,4.)*.55+pow(s,24.)*.45)*uHz.z,0.,1.));}
float hazeAmt(vec3 v){float L=max(length(v)-50.,0.),a=(cameraPosition.y-uHz.w)*uHz.y,b=a+v.y*uHz.y,k=b-a;float m=abs(k)<.002?exp(-a):(exp(-a)-exp(-b))/k;return 1.-exp(-uHz.x*L*m);}`;
Object.assign(THREE.ShaderChunk, {
  fog_pars_vertex: '#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif', fog_vertex: '#ifdef USE_FOG\nvFogV=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;\n#endif',
  fog_pars_fragment: `#ifdef USE_FOG\nvarying vec3 vFogV;${HAZE}\n#endif`, fog_fragment: '#ifdef USE_FOG\ngl_FragColor.rgb=mix(gl_FragColor.rgb,hazeCol(normalize(vFogV)),hazeAmt(vFogV));\n#endif',
});
for (const k in THREE.ShaderLib) if (THREE.ShaderLib[k].uniforms?.fogColor) Object.assign(THREE.ShaderLib[k].uniforms, HZ);

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
//      hour  zenith     haze       glow       glow  dens   sun colour  sun  hemi sky   hemi ground hemi env  night
const DAY = [
  [0, '#0a1022', '#20263c', '#262c44', .3, 4.6, '#8fa4d8', .30, '#3a4a78', '#1c1a20', .55, .10, 1],
  [5.4, '#141d3a', '#3a3c54', '#5a4450', .5, 5.0, '#8fa4d8', .25, '#46547e', '#24202a', .6, .12, 1],
  [6.7, '#5f7fa8', '#d9b493', '#ffbe78', 1, 5.6, '#ffb070', 1.7, '#9fb4d0', '#8a6f58', 1.1, .3, .25],
  [8.5, '#6592bf', '#dccfb8', '#ffe3b0', 1, 5.2, '#ffdcae', 2.9, '#b4cbe2', '#a08a68', 1.25, .4, 0],
  [12.5, '#6f9ec8', '#d9d8cd', '#fff6dc', .8, 5.0, '#fff0d8', 3.5, '#c0d6ea', '#b09a76', 1.45, .45, 0],
  [15.4, '#6295c4', '#dbd2bd', '#ffeabc', 1, 4.7, '#ffe0b0', 3.3, '#b8d0e8', '#ab916a', 1.3, .42, 0],
  [17.2, '#5b86b4', '#e4c199', '#ffc678', 1, 5.0, '#ffb968', 3.1, '#a9bfdc', '#a07f58', 1.1, .38, 0],
  [18.2, '#4b669a', '#d79a78', '#ff9a4e', 1, 5.3, '#ff9048', 2.3, '#92a0c8', '#86624c', 1.0, .3, .35],
  [18.9, '#2b3a68', '#8c6470', '#e87850', .9, 5.2, '#ff7a48', .5, '#6474a8', '#4a3a42', .95, .2, .9],
  [19.7, '#101834', '#2f3450', '#4a3c50', .5, 4.8, '#8fa4d8', .28, '#42527f', '#24202a', .65, .12, 1],
  [24, '#0a1022', '#20263c', '#262c44', .3, 4.6, '#8fa4d8', .30, '#3a4a78', '#1c1a20', .55, .10, 1]];
const cols = DAY.map(r => r.map(v => typeof v === 'string' ? new THREE.Color().setStyle(v, THREE.LinearSRGBColorSpace) : v)); // haze is mixed after tone mapping, in display colours

export class Sky {
  constructor(scene, city, air, q) {
    this.scene = scene; this.city = city; this.air = air; this.q = q; this.hour = 15.8; this.night = 0; this.thick = 1;
    scene.fog = new THREE.Fog('#ffffff', 1, 2);
    this.sun = new THREE.DirectionalLight('#fff', 3); this.hemi = new THREE.HemisphereLight('#fff', '#888', 1); scene.add(this.sun, this.sun.target, this.hemi);
    this.dir = new THREE.Vector3(0, 1, 0);
    if (q.shadow) { const s = this.sun; s.castShadow = true; s.shadow.mapSize.set(q.shadow, q.shadow); s.shadow.bias = -.0006; s.shadow.normalBias = .5; s.shadow.camera.near = 1; s.shadow.camera.far = 3600; }
    this.uz = { value: { x: 0, y: 0, z: 0 } }; this.un = { value: 0 }; this.ut = { value: 0 };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, fog: false, uniforms: { ...HZ, uZen: this.uz, uNt: this.un, uT: this.ut },
      vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}',
      fragmentShader: `varying vec3 d;uniform vec3 uZen;uniform float uNt,uT;${HAZE}
        float h2(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
        float n1(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(vec3(i,1.)),h2(vec3(i+vec2(1,0),1.)),f.x),mix(h2(vec3(i+vec2(0,1),1.)),h2(vec3(i+vec2(1,1),1.)),f.x),f.y);}
        void main(){vec3 v=normalize(d);float u=max(v.y,0.),s=max(dot(v,uHzSun),0.);
          vec3 hz=hazeCol(v),c=mix(uZen,hz,exp(-u*(3.4+clamp(cameraPosition.y*.0022,0.,2.6))));
          vec2 q=v.xz/(u+.16);float ci=smoothstep(.50,.86,n1(q*vec2(1.1,2.6)+uT*.004)*.62+n1(q*vec2(4.,9.)+3.)*.26+n1(q*21.)*.12);c=mix(c,mix(hz,vec3(1.),.45*(1.-uNt)),ci*.34*smoothstep(.06,.4,u));
          float up=smoothstep(-.06,.03,uHzSun.y);
          c+=uHzGlow*(pow(s,220.)*.38+pow(s,18.)*.10)*up*(1.-uNt*.8);c=mix(c,mix(vec3(1.,.58,.30),vec3(1.,.97,.88),smoothstep(.02,.22,uHzSun.y)),smoothstep(.99955,.99972,s)*up*.94);
          vec3 g=floor(v*190.);float st=step(.9965,h2(g))*uNt*smoothstep(.1,.5,u);c+=st*.5*(.5+.5*sin(uT*2.+h2(g+3.)*60.));
          c+=(h2(vec3(gl_FragCoord.xy,uT))-.5)/200.;gl_FragColor=vec4(c,1.);}` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    this._beyond(); this._clouds(); this.set(this.hour);
  }
  /** Everything outside the map: the same land mirrored outwards, and blocks of the edge buildings, until the haze closes. */
  _beyond() {
    const c = this.city, H = c.half, g = this.outer = new THREE.Group(), R = 9200, map = c.materials.ground.map.clone(); map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping; map.needsUpdate = true;
    const fold = v => { v = Math.abs(v + H) % (4 * H); return (v > 2 * H ? 4 * H - v : v) - H; };
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 1, color: '#eeeeee' });
    const patch = (x0, x1, z0, z1) => { const nx = Math.ceil((x1 - x0) / 170), nz = Math.ceil((z1 - z0) / 170), P = [], U = [], I = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz, out = Math.max(Math.abs(x), Math.abs(z)) - H; P.push(x, c.ground(fold(x), fold(z)) - (out < 1 ? 3 : 1.2), z); U.push((x + H) / (2 * H), (z + H) / (2 * H)); if (i < nx && j < nz) { const k = j * (nx + 1) + i; I.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2); } } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G.setIndex(I); G.computeVertexNormals(); g.add(new THREE.Mesh(G, mat)); };
    const E = H - 26, F = H + R; patch(-F, F, -F, -E); patch(-F, F, E, F); patch(-F, -E, -E, E); patch(E, F, -E, E);
    const B = c.b, deep = this.q.outer, cells = new Map(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tint = ['#cdbda2', '#dcd6c8', '#b89a78', '#b08a70', '#c8b896', '#b4b1a8', '#d6b492', '#e0dccf'].map(x => new THREE.Color(x));
    const push = (x, z, id, o) => { const k = (x > H ? 'E' : x < -H ? 'W' : 'M') + (z > H ? 'S' : z < -H ? 'N' : 'M') + Math.floor((Math.abs(z) > H ? x : z) / 1600); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push([x, z, id, o]); };
    for (let i = 0; i < B.n; i++) {
      const s = B.start[i], x = B.xz[s * 2], z = B.xz[s * 2 + 1], ex = H - Math.abs(x) < deep, ez = H - Math.abs(z) < deep; if (!ex && !ez) continue; if (B.h[i] < 22 && hash(i + .5) > this.q.outerKeep) continue;
      const mx = Math.sign(x) * 2 * H - x, mz = Math.sign(z) * 2 * H - z; if (ex) push(mx, z, i, 1); if (ez) push(x, mz, i, 2); if (ex && ez) push(mx, mz, i, 3);
    }
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), bm = new THREE.MeshStandardMaterial({ roughness: .9 }); this.farBoxes = [];
    for (const l of cells.values()) {
      const m = new THREE.InstancedMesh(box, bm, l.length); let k = 0;
      for (const [x, z, id, o] of l) { const s = B.start[id], e = B.start[id + 1], ax = B.xz[s * 2], az = B.xz[s * 2 + 1], a = Math.atan2(B.xz[s * 2 + 3] - az, B.xz[s * 2 + 2] - ax), ca = Math.cos(a), sa = Math.sin(a); let w = 0, d = 0; for (let q = s; q < e; q++) { const dx = B.xz[q * 2] - ax, dz = B.xz[q * 2 + 1] - az; w = Math.max(w, Math.abs(dx * ca + dz * sa)); d = Math.max(d, Math.abs(-dx * sa + dz * ca)); }
        M.compose(new THREE.Vector3(x, B.base[id] - 1, z), Q.setFromAxisAngle(up, o === 3 ? -a : a), new THREE.Vector3(Math.max(4, w), B.h[id] + 1, Math.max(4, d))); m.setMatrixAt(k, M); m.setColorAt(k++, tint[hash(id) * 8 | 0]); }
      m.computeBoundingSphere(); g.add(m); this.farBoxes.push(m);
    }
    this.scene.add(g);
  }
  _clouds() { // flat-bottomed puffs that sit on top of the stronger thermals: the oldest signpost in soaring
    const T = this.air.thermals, geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    const C = [], S = []; this.cloudOf = [];
    T.forEach((t, i) => { if (hash(i + .3) > this.q.clouds) return; const A = this.air.axis(t, t.top), n = 9, big = 60 + t.W * 17; this.cloudOf.push([t, C.length / 4, n]); for (let k = 0; k < n; k++) { const a = hash(i * 9 + k) * 6.28, r = Math.sqrt(hash(i * 7 + k * 3)) * big * 1.15, lift = (1 - r / (big * 1.2)) * hash(i + k * 5) * big * .62; C.push(A.x + Math.cos(a) * r, t.y + t.top + 40 + lift, A.z + Math.sin(a) * r * .8, big * (.62 + .5 * hash(k + i * 3)) * (1 - .35 * r / (big * 1.2))); S.push(hash(i + k * 11), 0, t.y + t.top + 14); } });
    geo.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(C), 4)); this.cs = new THREE.InstancedBufferAttribute(new Float32Array(S), 3); geo.setAttribute('aS', this.cs); geo.instanceCount = C.length / 4;
    this.cu = { uLit: { value: { x: 1, y: 1, z: 1 } }, uDark: { value: { x: .7, y: .72, z: .76 } } };
    const m = this.clouds = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { ...HZ, ...this.cu, uT: this.ut },
      vertexShader: `attribute vec4 aC;attribute vec3 aS;varying vec2 q;varying vec3 vV,vW;varying vec3 vS;void main(){q=position.xy;vS=aS;vec4 c=viewMatrix*vec4(aC.xyz,1.);c.xy+=position.xy*aC.w*vec2(1.25,.95);vV=(vec4(c.xyz,0.)*viewMatrix).xyz;vW=vV+cameraPosition;gl_Position=projectionMatrix*c;}`,
      fragmentShader: `varying vec2 q;varying vec3 vV,vW,vS;uniform vec3 uLit,uDark;uniform float uT;${HAZE}
        float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float f(vec2 p){return n(p)*.5+n(p*2.1+7.)*.27+n(p*4.3+3.)*.15+n(p*8.9)*.08;}
        void main(){float r=length(q),e=f(q*2.1+vS.x*70.+uT*.01);float a=smoothstep(1.,.25,r+(e-.5)*1.15);a*=smoothstep(-6.,26.,vW.y-vS.z);a*=vS.y;if(a<.006)discard;
          float l=clamp(q.y*.55+.5+(e-.5)*1.1+dot(normalize(q+1e-4),vec2(dot(uHzSun.xz,vec2(viewMatrix[0][0],viewMatrix[2][0])),0.))*.18,0.,1.);l*=smoothstep(-10.,95.,vW.y-vS.z);
          vec3 d=normalize(vV);vec3 c=mix(uDark,uLit,l);c+=uHzGlow*pow(max(dot(d,uHzSun),0.),10.)*.25*(1.-a);gl_FragColor=vec4(mix(c,hazeCol(d),hazeAmt(vV)*.82),a*.62*smoothstep(20.,160.,length(vV)));}` }));
    m.frustumCulled = false; m.renderOrder = 5; this.scene.add(m);
  }
  set(hour) {
    this.hour = hour = ((hour % 24) + 24) % 24; let i = 0; while (i < DAY.length - 2 && DAY[i + 1][0] <= hour) i++; const a = cols[i], b = cols[i + 1], t = smooth(0, 1, (hour - a[0]) / (b[0] - a[0])), n = k => a[k] + (b[k] - a[k]) * t, C = (k, o) => { o.x = a[k].r + (b[k].r - a[k].r) * t; o.y = a[k].g + (b[k].g - a[k].g) * t; o.z = a[k].b + (b[k].b - a[k].b) * t; return o; }, L = (k, o) => o.setRGB(a[k].r + (b[k].r - a[k].r) * t, a[k].g + (b[k].g - a[k].g) * t, a[k].b + (b[k].b - a[k].b) * t, THREE.SRGBColorSpace);
    const th = (hour - 6.4) / 12.3 * Math.PI, day = hour > 6.2 && hour < 18.95; this.day = day;
    if (day) this.dir.set(Math.cos(th), Math.sin(th) * .84 + .02, .42).normalize(); else this.dir.set(-.45, .62, .42).normalize();
    Object.assign(HZ.uHzSun.value, day ? this.dir : { x: Math.cos(th), y: -.2, z: .4 });
    C(1, this.uz.value); C(2, HZ.uHzCol.value); C(3, HZ.uHzGlow.value); HZ.uHz.value.z = n(4); this.base = n(5) * 1e-4; HZ.uHz.value.x = this.base * this.thick * this.q.haze;
    L(6, this.sun.color); this.sun.intensity = n(7) * 1.15 * (day ? smooth(6.2, 6.9, hour) * (1 - smooth(18.55, 18.95, hour)) : smooth(18.95, 19.6, hour < 12 ? 24 : hour) * (1 - smooth(5.9, 6.2, hour > 12 ? 0 : hour))) ; L(8, this.hemi.color); L(9, this.hemi.groundColor); this.hemi.intensity = n(10) * .8; this.scene.environmentIntensity = 1.5 * n(11); this.night = this.un.value = n(12);
    const H = HZ.uHzCol.value, G = HZ.uHzGlow.value, w = .55; Object.assign(this.cu.uLit.value, { x: Math.min(1, (H.x * (1 - w) + G.x * w) * 1.08 + .05), y: Math.min(1, (H.y * (1 - w) + G.y * w) * 1.08 + .05), z: Math.min(1, (H.z * (1 - w) + G.z * w) * 1.1 + .07) }); Object.assign(this.cu.uDark.value, { x: H.x * .74, y: H.y * .76, z: H.z * .84 });
    this.city.uniforms.uNight.value = smooth(.3, 1, this.night);
  }
  haze() { return HZ.uHzCol.value; }
  /** Reflections for glass and feathers, taken from this very sky. Costs a few ms, so only when the sun has moved. */
  env(renderer) {
    if (this._eh !== undefined && Math.abs(this.hour - this._eh) < .3) return; this._eh = this.hour;
    this._pm ||= new THREE.PMREMGenerator(renderer); this._es ||= new THREE.Scene(); if (!this._em) { const m = this.dome.clone(); this._em = m; this._es.add(m); const g = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 8, 0, 6.3, Math.PI / 2 + .02, Math.PI / 2), this._eg = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, toneMapped: false })); this._es.add(g); }
    const H = HZ.uHzCol.value; this._eg.color.setRGB(H.x * .5, H.y * .46, H.z * .4); const old = this._rt; this._rt = this._pm.fromScene(this._es, .02, .1, 100); this.scene.environment = this._rt.texture; old?.dispose();
  }
  update(cam, focus, alt, t) {
    this.ut.value = t; this.dome.position.copy(cam.position);
    this.thick = 1 + 2.1 * smooth(3900, 5500, Math.max(Math.abs(cam.position.x), Math.abs(cam.position.z))); HZ.uHz.value.x = this.base * this.thick * this.q.haze; // the dust closes in out of town, before the made-up land beyond the map can be studied
    const S = this.sun, half = 150 + Math.min(620, alt * 1.5); S.target.position.copy(focus); S.position.copy(focus).addScaledVector(this.dir, 1500);
    if (S.castShadow) { const c = S.shadow.camera, q = Math.ceil(half / 60) * 60; if (c.right !== q) { c.left = c.bottom = -q; c.right = c.top = q; c.updateProjectionMatrix(); }
      const step = q * 2 / this.q.shadow * 8, f = this._f ||= new THREE.Vector3(); f.set(Math.round(focus.x / step) * step, Math.round(focus.y / step) * step, Math.round(focus.z / step) * step); S.target.position.copy(f); S.position.copy(f).addScaledVector(this.dir, 1500); S.target.updateMatrixWorld(); }
    if ((this._ck = (this._ck || 0) + 1) % 20 === 1) { for (const [th, at, n] of this.cloudOf) { const l = this.air.life(th) * smooth(6.5, 9, this.hour) * (1 - smooth(18.6, 19.6, this.hour)); for (let k = 0; k < n; k++) this.cs.array[(at + k) * 3 + 1] = l; } this.cs.needsUpdate = true; }
    for (const m of this.farBoxes) m.visible = Math.hypot(m.boundingSphere.center.x - cam.position.x, m.boundingSphere.center.z - cam.position.z) - m.boundingSphere.radius < this.q.range;
  }
}
