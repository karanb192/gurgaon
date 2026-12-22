// Air, light and falling rain. One formula decides how much rain hangs between the eye and a point, and everything on screen
// (city, water, sky) uses it, so a cloudburst is a grey column you can see from the ridge and stand inside at street level.
import * as THREE from '../vendor/three.js';
import { CELLS } from './sim.js';

const V = (x, y, z) => ({ x, y, z });   // plain objects and typed arrays: three copies numbers and its own vectors into every material, these stay shared
export const AIR = {
  uCl: { value: new Float32Array(CELLS * 4) }, uAir: { value: { x: 1 / 9000, y: 1 / 700, z: 0, w: 1 } }, // haze per m, haze falloff with height, ground level, veil strength
  uHaze: { value: V(.5, .55, .58) }, uZen: { value: V(.2, .25, .3) }, uGlow: { value: V(.6, .4, .2) }, uVeil: { value: V(.5, .55, .58) }, uBoltAt: { value: V(0, 0, 0) }, uMisc: { value: { x: 0, y: 0, z: 0, w: 0 } }, // steady rain, clock, lightning, mirror pass
};
export const AIR_GLSL = `
uniform vec4 uCl[${CELLS}],uAir,uMisc;
#define uSteady uMisc.x
#define uT uMisc.y
#define uBolt uMisc.z
#define uPass uMisc.w
uniform vec3 uHaze,uZen,uGlow,uVeil,uBoltAt;
float aN(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float aV(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(aN(i),aN(i+vec2(1,0)),f.x),mix(aN(i+vec2(0,1)),aN(i+vec2(1,1)),f.x),f.y);}
// optical depth of rain along v (from the camera), from closed-form Gaussian integrals, under a cloud base 1100 m up
float rainOD(vec3 v){
  float L=length(v),top=uAir.z+1100.,y0=cameraPosition.y,y1=y0+v.y,a=0.,b=1.;
  if(y0>top){if(y1>=top)return 0.;a=(y0-top)/(y0-y1);}else if(y1>top)b=(top-y0)/(y1-y0);
  float s=uSteady*(b-a);
  for(int i=0;i<${CELLS};i++){if(uCl[i].w<.5)continue;vec2 p=(cameraPosition.xz-uCl[i].xy)/uCl[i].z,d=v.xz/uCl[i].z;float dd=max(dot(d,d),1e-5),k=sqrt(1.4*dd),t=-dot(p,d)/dd;vec2 q=p+d*t;
    s+=uCl[i].w*exp(-1.4*dot(q,q))*.886/k*(tanh(1.2*k*(b-t))-tanh(1.2*k*(a-t)));}
  return s*L*uAir.w*8.5e-6;}
vec3 airCol(vec3 d){float u=max(d.y,0.);vec3 c=mix(uZen,uHaze,exp(-u*5.));vec2 g=normalize(d.xz+1e-5);return c+uGlow*pow(max(dot(g,vec2(-.94,-.34)),0.),3.)*exp(-u*9.);}
vec3 throughAir(vec3 c,vec3 v){float L=length(v),h=max(cameraPosition.y-uAir.z,0.)*uAir.y,k=v.y*uAir.y;float m=abs(k)<.002?exp(-h):exp(-h)*(1.-exp(-k))/k;
  vec3 d=v/L;vec2 e=abs(cameraPosition.xz+v.xz);c=mix(c,airCol(vec3(d.x,0.,d.z)),smoothstep(5300.,6050.,max(e.x,e.y)+aV(e*.002)*260.-130.)*smoothstep(150.,1500.,L));c=mix(airCol(vec3(d.x,max(d.y,.0),d.z)),c,exp(-uAir.x*L*min(m,40.)));
  float od=rainOD(v);vec2 w=cameraPosition.xz+v.xz;od*=.72+.56*aV(w*.0021+vec2(uT*.05,-uT*.03));vec3 veil=uVeil*(1.+uBolt*.9);return mix(veil,c,exp(-od));}
`;
Object.assign(THREE.ShaderChunk, {
  fog_pars_vertex: '#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif', fog_vertex: '#ifdef USE_FOG\nvFogV=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;\n#endif',
  fog_pars_fragment: `#ifdef USE_FOG\nvarying vec3 vFogV;${AIR_GLSL}\n#endif`, fog_fragment: '#ifdef USE_FOG\nif(uPass>.5){vec3 q=gl_FragColor.rgb*.6;gl_FragColor.rgb=pow(clamp(q*(2.51*q+.03)/(q*(2.43*q+.59)+.14),0.,1.),vec3(.4545));}\ngl_FragColor.rgb=throughAir(gl_FragColor.rgb,vFogV);\n#endif', // after tone mapping, so these are display colours
});
for (const k in THREE.ShaderLib) if (THREE.ShaderLib[k].uniforms?.fogColor) Object.assign(THREE.ShaderLib[k].uniforms, AIR);

//   hour  zenith     haze       glow       sun colour int  sky light  ground light int night
const DAY = [
  [0, '#161d26', '#403c37', '#3a2612', '#9fb0d0', .55, '#6d7a86', '#4a4038', 1.75, 1],
  [4.8, '#1b232d', '#45474a', '#3a2814', '#9fb0d0', .55, '#707e8a', '#4a423a', 1.75, 1],
  [5.8, '#4a5860', '#8d918f', '#3c2410', '#ffd2a0', .7, '#a9bac0', '#6b6555', 1.5, .3],
  [7.4, '#5b6b72', '#a3aaa8', '#180f04', '#ffe9cc', 1.0, '#c3d2d5', '#7c7663', 2.0, .05],
  [12, '#64757c', '#adb5b4', '#000000', '#fff3e0', 1.1, '#cbd9db', '#817c6a', 2.15, 0],
  [17.2, '#5a6a70', '#a2a8a4', '#1c1206', '#ffe6c4', 1.0, '#c0ced1', '#7c7562', 2.0, .05],
  [18.5, '#4a5960', '#8c918d', '#4a2b10', '#ffd0a0', .75, '#a9b9bd', '#6d6552', 1.7, .3],
  [19.3, '#33414a', '#636a6c', '#7a3c14', '#ffa868', .5, '#8496a0', '#574e45', 1.7, .8],
  [20.1, '#1a222b', '#46423d', '#4a2c14', '#9fb0d0', .55, '#717f8b', '#4c433b', 1.75, 1],
  [24, '#161d26', '#403c37', '#3a2612', '#9fb0d0', .55, '#6d7a86', '#4a4038', 1.75, 1]];
const C = DAY.map(r => r.map(v => typeof v === 'string' ? new THREE.Color().setStyle(v, THREE.LinearSRGBColorSpace) : v));

export class Sky {
  constructor(scene, city, q) {
    this.city = city; this.q = q; this.bolt = 0; this.next = 4; this.onThunder = () => { }; scene.fog = new THREE.Fog('#fff', 1, 2);
    this.sun = new THREE.DirectionalLight('#fff', 1); this.sun.position.set(-900, 1100, -350); this.hemi = new THREE.HemisphereLight('#fff', '#888', 1); this.flash = new THREE.DirectionalLight('#cfdcff', 0); scene.add(this.sun, this.hemi, this.flash, this.flash.target);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, fog: false, uniforms: AIR,
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;}',
      fragmentShader: `varying vec3 d;${AIR_GLSL}void main(){vec3 v=normalize(d);float u=max(v.y,0.);vec3 c=airCol(v);
        vec2 q=v.xz/(u+.13);float n=aV(q*.9+uT*.012)*.5+aV(q*2.1-uT*.02)*.3+aV(q*5.3+uT*.03)*.2;c*=mix(1.,.62+.72*n,smoothstep(.0,.22,u));
        float s=max(dot(v,normalize(uBoltAt-cameraPosition)),0.);c+=uBolt*vec3(.62,.70,.95)*(pow(s,6.)*.7+pow(s,60.)*.6+.12);
        float od=rainOD(v*(v.y<0.?min(7000.,(cameraPosition.y-uAir.z)/-v.y):7000.));c=mix(uVeil*(1.+uBolt*.8),c,exp(-od*.8));c+=(aN(gl_FragCoord.xy)-.5)/180.;gl_FragColor=vec4(c,1.);}` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome); this.scene = scene;
    const bg = new THREE.BufferGeometry(); this.boltPos = new Float32Array(120 * 18); bg.setAttribute('position', new THREE.BufferAttribute(this.boltPos, 3));
    this.boltMesh = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: '#eef2ff', fog: false, side: THREE.DoubleSide, transparent: true, toneMapped: false })); this.boltMesh.frustumCulled = false; this.boltMesh.visible = false; scene.add(this.boltMesh);
    this.set(17.75, 0);
  }
  /** hour 0..24, gloom 0..1 how closed the sky is */
  set(hour, gloom) {
    hour = (hour % 24 + 24) % 24; let i = 0; while (i < C.length - 2 && C[i + 1][0] <= hour) i++; const a = C[i], b = C[i + 1], t = (hour - a[0]) / (b[0] - a[0]), m = k => a[k] instanceof THREE.Color ? a[k].clone().lerp(b[k], t) : a[k] + (b[k] - a[k]) * t;
    const night = this.night = m(9), day = 1 - night, dim = 1 - .30 * gloom * day, zen = m(1).multiplyScalar(dim), haze = m(2), glow = m(3).multiplyScalar(1 - .45 * gloom);
    // before the rain the air is the usual dust; the first shower washes it out
    const dust = (1 - gloom) * day; haze.lerp(new THREE.Color().setStyle('#b9ab8c', THREE.LinearSRGBColorSpace), dust * .55); zen.lerp(new THREE.Color().setStyle('#7f8d94', THREE.LinearSRGBColorSpace), dust * .6); haze.multiplyScalar(1 - .12 * gloom * day);
    const put = (u, c) => { u.value.x = c.r; u.value.y = c.g; u.value.z = c.b; }; put(AIR.uZen, zen); put(AIR.uHaze, haze); put(AIR.uGlow, glow); put(AIR.uVeil, haze.clone().lerp(new THREE.Color(.62, .70, .74).multiplyScalar(.35 + .75 * day), .45));
    this.sun.color.copy(m(4)).convertSRGBToLinear(); this.sun.intensity = m(5) * (1 + 1.3 * dust); this.hemi.color.copy(m(6)).convertSRGBToLinear(); this.hemi.groundColor.copy(m(7)).convertSRGBToLinear(); this.hemi.intensity = m(8) * (1.22 + .1 * dust);
    this.ambient = (this.hemi.intensity * .42 + this.sun.intensity * .2); this.haze = haze; this.zen = zen;
  }
  strike(x, z, power = 1) {
    this.bolt = power; this.boltT = 0; const g = this.city.ground(Math.max(-6000, Math.min(6000, x)), Math.max(-6000, Math.min(6000, z))), P = this.boltPos; AIR.uBoltAt.value.x = x; AIR.uBoltAt.value.y = g + 700; AIR.uBoltAt.value.z = z;
    this.flash.position.set(x, g + 900, z); this.flash.target.position.set(x * .6, g, z * .6); let n = 0; const seg = (ax, ay, az, bx, by, bz, w) => { if (n >= 118) return; for (const [dx, dz] of [[w, 0], [0, w]]) { P.set([ax - dx, ay, az - dz, ax + dx, ay, az + dz, bx + dx, by, bz + dz, ax - dx, ay, az - dz, bx + dx, by, bz + dz, bx - dx, by, bz - dz], n * 18); n++; } };
    const walk = (x, y, z, w, end, d) => { while (y > end && n < 116) { const nx = x + (Math.random() - .5) * 90, nz = z + (Math.random() - .5) * 90, ny = y - 28 - Math.random() * 45; seg(x, y, z, nx, ny, nz, w); if (d && Math.random() < .16) walk(nx, ny, nz, w * .5, ny - 200 - Math.random() * 150, 0); x = nx; y = ny; z = nz; } };
    P.fill(0); walk(x, g + 1250, z, 2.6, g, 1); this.boltMesh.geometry.attributes.position.needsUpdate = true;
  }
  update(dt, cam, rain, still) {
    const M = AIR.uMisc.value; M.y += dt; M.x = rain.steady; AIR.uCl.value.fill(0); rain.clouds.forEach((c, i) => AIR.uCl.value.set([c.x, c.z, c.r, c.mm], i * 4)); AIR.uAir.value.z = 15;
    AIR.uAir.value.w = .95 - (rain.steady ? .68 : .5) * Math.min(1, Math.max(0, (cam.position.y - 120) / 1300)); AIR.uAir.value.x = 1 / 6500; AIR.uAir.value.y = 1 / 900;
    this.boltT = (this.boltT ?? 9) + dt; const b = this.boltT; this.bolt = Math.max(0, this.bolt - dt * 2.4); const f = this.bolt * (b < .06 || (b > .11 && b < .3) || b > .34 ? 1 : .25) * (still ? .25 : 1);
    M.z = f * .75; this.flash.intensity = f * 3.2; this.boltMesh.visible = b < .3 && f > .1; this.boltMesh.material.opacity = Math.min(1, f * 1.4);
    const hot = rain.clouds.filter(c => c.mm > 55); if (hot.length && (this.next -= dt) < 0) { this.next = 5 + Math.random() * 11; const c = hot[Math.random() * hot.length | 0], a = Math.random() * 6.3, d = c.r * Math.random() * .8, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; this.strike(x, z, .7 + Math.random() * .3); this.onThunder(Math.hypot(x - cam.position.x, cam.position.y - 300, z - cam.position.z)); }
  }
}
/** mm/h at a point, without the fine noise the solver adds. */
export const rainMM = (rain, x, z) => rain.clouds.reduce((s, c) => s + c.mm * Math.exp(-1.4 * ((x - c.x) ** 2 + (z - c.z) ** 2) / (c.r * c.r)), rain.steady);

/** Streaks in a box that travels with the camera. */
export class Streaks {
  constructor(scene, n) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); this.max = n; g.instanceCount = 0;
    this.u = { uTime: { value: 0 }, uWind: { value: new THREE.Vector3(1.6, -10, .5) }, uAmt: { value: 0 }, uCol: { value: new THREE.Color() }, uPx: { value: 1 / 800 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 seed;uniform float uTime,uPx;uniform vec3 uWind;varying float vA;varying vec2 q;
        void main(){float near=step(.62,seed.w);vec3 B=mix(vec3(70.,46.,70.),vec3(18.,14.,18.),near);vec3 v=uWind*(.85+.3*seed.w);vec3 p=seed.xyz*B+v*uTime;p=mod(p-cameraPosition,B)-.5*B;
          vec3 d=normalize(v),c=p,view=normalize(p),side=normalize(cross(d,view));float len=mix(1.5,.75,near)*(.7+.6*seed.w),dist=length(p);float w=max(mix(.008,.0045,near),dist*uPx*.55);
          vec3 w3=c+cameraPosition+side*position.x*w+d*(position.y-.5)*len;gl_Position=projectionMatrix*viewMatrix*vec4(w3,1.);q=vec2(position.x,position.y);
          vA=smoothstep(.6,2.5,dist)*(1.-smoothstep(.36*B.x,.5*B.x,dist))*mix(.008,.0045,near)/w*(.5+.7*seed.y);}`,
      fragmentShader: 'uniform float uAmt;uniform vec3 uCol;varying float vA;varying vec2 q;void main(){float a=vA*(1.-q.x*q.x)*smoothstep(0.,.25,q.y)*(1.-q.y*.6);gl_FragColor=vec4(uCol,clamp(a*uAmt,0.,.7));}' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; scene.add(this.mesh);
  }
  update(dt, mm, sky, h) { this.u.uTime.value += dt; const k = Math.min(1, mm / 90); this.mesh.geometry.instanceCount = mm < .5 ? 0 : Math.round(this.max * (.15 + .85 * k)); this.u.uAmt.value = .55 + .5 * k; this.u.uCol.value.copy(sky.haze).lerp(new THREE.Color(1, 1, 1), .45 + AIR.uMisc.value.z * .4).multiplyScalar(1 - .35 * sky.night); }
}
