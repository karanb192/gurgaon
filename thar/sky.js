// Sun, moon, haze and the colour of the hour. Gurgaon in December: soft gold, brown horizon, early dusk.
import * as THREE from '../vendor/three.js';

// hour, horizon, zenith, sun colour, sun power, sky fill, ground fill, fill power, night 0..1, haze near, haze far (share of view range)
const K = [
  [0, '#2b2628', '#070a15', '#9fb2e0', .75, '#56648c', '#4a4038', 1.7, 1, .02, .95], [5.4, '#2c2a31', '#0a0e1c', '#9fb2e0', .72, '#56648c', '#4a4038', 1.65, 1, .02, .9], [6.5, '#c08e78', '#40587c', '#ff9a5a', .8, '#8a94ae', '#4a3d34', 1.0, .55, .0, .7], [7.4, '#e8bd8c', '#6d91b0', '#ffbd80', 2.3, '#b9c3cc', '#75624c', 1.2, .08, .0, .8], [9.5, '#dfcfb0', '#6f9dc4', '#ffe0b4', 3.5, '#cbdbe8', '#94805f', 1.45, 0, .03, 1], [13, '#d6cfba', '#5f94c4', '#fff0d4', 3.9, '#cfe0ee', '#a48f6c', 1.55, 0, .04, 1.05], [15.8, '#e2caa0', '#6c98bd', '#ffdba6', 3.6, '#cdd8e0', '#9c8562', 1.4, 0, .03, 1], [17.1, '#eeb877', '#6d8cab', '#ffb469', 3.2, '#bfc4cc', '#85694a', 1.2, .05, .01, .95], [17.9, '#e08a55', '#4c5f86', '#ff8445', 1.7, '#9a96a8', '#594539', .95, .42, .0, .85], [18.7, '#5c4350', '#1c2340', '#8f96c4', .7, '#666c90', '#4a4038', 1.5, .9, .0, .85], [19.6, '#35292a', '#0a0e1c', '#9fb2e0', .7, '#58658c', '#4a4038', 1.65, 1, .01, .9], [24, '#2b2628', '#070a15', '#9fb2e0', .75, '#56648c', '#4a4038', 1.7, 1, .02, .95]];
const A = new THREE.Color(), B = new THREE.Color();

export class Sky {
  constructor(scene, renderer, city, o) {
    this.o = o; this.scene = scene; this.city = city; this.hour = 16.9; this.night = 0; this.sunDir = new THREE.Vector3(); this.c = { lo: new THREE.Color(), hi: new THREE.Color(), sun: new THREE.Color() };
    this.sun = new THREE.DirectionalLight('#fff', 3); this.hemi = new THREE.HemisphereLight('#fff', '#888', 1); scene.add(this.sun, this.sun.target, this.hemi); scene.fog = new THREE.Fog('#ccc', 10, o.range);
    if (o.shadows) { const s = this.sun; s.castShadow = true; s.shadow.mapSize.set(o.shadowMap, o.shadowMap); const r = this.R = o.shadowR; Object.assign(s.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 700 }); s.shadow.bias = -.0004; s.shadow.normalBias = .025; }
    const u = this.u = { lo: { value: this.c.lo }, hi: { value: this.c.hi }, sunC: { value: this.c.sun }, dir: { value: new THREE.Vector3() }, night: { value: 0 }, t: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: u,
      vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position*100.,1.);gl_Position=p;}',
      fragmentShader: `varying vec3 d;uniform vec3 lo,hi,sunC,dir;uniform float night,t;
        float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){vec3 v=normalize(d);float y=max(v.y,0.),s=max(dot(v,dir),0.);vec3 c=mix(lo,hi,1.-exp(-y*3.6));
          c+=sunC*(pow(s,6.)*.16+pow(s,60.)*.22)*(1.-night)*smoothstep(-.12,.05,dir.y);
          vec2 q=v.xz/(y+.18);float w=n(q*1.3+t*.003)*.6+n(q*3.1+7.)*.3+n(q*8.)*.12;w=smoothstep(.52,.95,w)*smoothstep(.04,.3,y);c=mix(c,mix(lo*1.05,sunC,.25)*(1.-night*.75)+.02,w*.42);
          float disc=smoothstep(.99962,.99978,s);c+=sunC*disc*(night>.7?1.4:3.2)*smoothstep(-.03,.03,v.y);
          if(night>.3){vec2 g=v.xz/(1.+v.y)*330.;vec2 id=floor(g);float r=h(id);float st=step(.992,r)*smoothstep(.5,.1,length(fract(g)-.5));c+=vec3(.75,.82,1.)*st*(night-.3)*smoothstep(.12,.5,v.y)*(.4+.6*h(id+3.))*.8;}
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); this.dome.renderOrder = -10; this.dome.frustumCulled = false; scene.add(this.dome);
    this.pm = new THREE.PMREMGenerator(renderer); this.envScene = new THREE.Scene(); const e = this.dome.clone(); e.material = this.dome.material.clone(); e.material.toneMapped = false; e.material.uniforms = u; this.envScene.add(e); const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), this.floorMat = new THREE.MeshBasicMaterial({ color: '#777', side: THREE.DoubleSide, toneMapped: false })); floor.position.y = -3; this.envScene.add(floor); this.envHour = -9;
  }
  set(hour) { this.hour = ((hour % 24) + 24) % 24; }
  update(dt, focus, camera) {
    const h = this.hour; let i = 0; while (i < K.length - 2 && K[i + 1][0] <= h) i++; const a = K[i], b = K[i + 1], t = (h - a[0]) / (b[0] - a[0]), mix = k => a[k] + (b[k] - a[k]) * t, col = (o, k) => o.copy(A.set(a[k])).lerp(B.set(b[k]), t);
    col(this.c.lo, 1); col(this.c.hi, 2); col(this.c.sun, 3); this.night = mix(8); this.city.uniforms.uNight.value = this.night; const dark = h < 6 || h > 18.35;
    const g = dark ? .9 : (h - 6.6) / 11 * Math.PI, d = this.sunDir; if (dark) d.set(.45, .72, .38); else d.set(Math.cos(g), Math.max(.035, Math.sin(g) * .74), .52); d.normalize(); this.u.dir.value.copy(d); this.u.night.value = this.night; this.u.t.value += dt;
    this.sun.color.copy(this.c.sun); this.sun.intensity = mix(4); col(this.hemi.color, 5); col(this.hemi.groundColor, 6); this.hemi.intensity = mix(7); const f = this.scene.fog; f.color.copy(this.c.lo); f.near = 20 + this.o.range * mix(9); f.far = this.o.range * mix(10);
    if (focus) { // keep the shadow square ahead of the camera and steady to the texel
      const R = this.R || 80, tex = 2 * R / (this.o.shadowMap || 1024), F = camera.getWorldDirection(new THREE.Vector3()); F.y = 0; F.normalize(); const c = new THREE.Vector3(focus.x + F.x * R * .62, focus.y, focus.z + F.z * R * .62), q = new THREE.Vector3(0, 1, 0), rx = new THREE.Vector3().crossVectors(q, d).normalize(), ry = new THREE.Vector3().crossVectors(d, rx); const px = Math.round(c.dot(rx) / tex) * tex - c.dot(rx), py = Math.round(c.dot(ry) / tex) * tex - c.dot(ry); c.addScaledVector(rx, px).addScaledVector(ry, py); this.sun.target.position.copy(c); this.sun.position.copy(c).addScaledVector(d, 350);
    }
    if (Math.abs(this.envHour - h) > .22) { this.envHour = h; this.floorMat.color.copy(this.c.lo).lerp(this.hemi.groundColor, .55).multiplyScalar(.75); const old = this.rt; this.rt = this.pm.fromScene(this.envScene, .02, .1, 100); this.scene.environment = this.rt.texture; old?.dispose(); }
    this.scene.environmentIntensity = .62 - this.night * .25;
  }
}
