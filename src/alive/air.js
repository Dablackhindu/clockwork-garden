// Dust in light shafts, dandelion seeds drifting UP, falling leaves, low cloud wisps between the islands, far birds.
import * as THREE from 'three';
import { place } from '../track.js';
import { U, WIND_GLSL, rng, quad, instanced, canvasTexture, fx, OUT } from './wind.js';

// A box of air that follows Sorrel. Things are fixed in the world; the box only decides which copies are drawn.
const WRAP = /* glsl */`
uniform vec3 uFocus; uniform vec3 uBox;
vec3 wrapAir(vec3 p,out float edge){ vec3 r=mod(p-uFocus+uBox*.5,uBox)-uBox*.5; vec3 e=1.-smoothstep(.40,.5,abs(r)/uBox); edge=e.x*e.y*e.z; return uFocus+r; }`;
const BEAMS = /* glsl */`
uniform vec3 uSun;
float beam(vec3 p){ vec3 a=normalize(cross(uSun,vec3(0,1,0))); float s=dot(p,a), h=dot(p,cross(a,uSun)); return smoothstep(.45,.95,.5+.5*sin(s*.9+1.3*sin(s*.31+uT*.05)+h*.12))*(.6+.4*sin(s*2.3+uT*.21)); }`;

export function buildAir({ group, LEVEL, q }) {
  const low = q === 'low', R = rng(5), parts = [];
  const add = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; group.add(m); return m; };

  // dust
  const nd = low ? 260 : 900, dust = instanced(quad(), nd, { aP: [4, (i, o) => { o[0] = R() * 26; o[1] = R() * 11; o[2] = R() * 13; o[3] = R(); }] });
  add(dust, fx({ uBox: { value: new THREE.Vector3(26, 11, 13) } }, `
    attribute vec4 aP; varying vec2 vU; varying float vA; ${WIND_GLSL}${WRAP}${BEAMS}
    void main(){ float e; vec3 q=aP.xyz+vec3(uT*(.22+aP.w*.2)+sin(uT*.5+aP.w*50.)*.3, uT*(aP.w-.42)*.12+sin(uT*.37+aP.w*90.)*.25, sin(uT*.43+aP.w*70.)*.4);
      vec3 w=wrapAir(q,e); vU=uv*2.-1.; float tw=.55+.45*sin(uT*(1.2+aP.w*2.)+aP.w*200.);
      vA=e*tw*(.10+1.25*beam(w)); vec4 v=viewMatrix*vec4(w,1.); v.xy+=position.xy*(.022+.036*aP.w*aP.w); gl_Position=projectionMatrix*v; }`, `
    varying vec2 vU; varying float vA; uniform vec3 uSunCol; void main(){ float d=1.-smoothstep(.1,1.,length(vU)); gl_FragColor=vec4(uSunCol*1.9*d*vA,1.);${OUT}}`, { blending: THREE.AdditiveBlending }), 30);

  // light shafts: long soft sheets lying along the sun, among and behind the plants
  const ns = low ? 14 : 34; const p = new THREE.Vector3();
  const spots = Array.from({ length: ns }, (_, i) => ({ x: (i + 0.2 + R() * 0.6) / ns * 312 - 8, d: -0.9 - R() * 3.4, w: 0.7 + R() * 1.5, r: R() })).filter(s => LEVEL.solids.some(o => /island/.test(o.kind) && Math.abs(o.x - s.x) < o.w / 2 - 0.5 && ((s.y = o.y), true)));
  add(instanced(quad(1, 1).translate(0, 0.5, 0), spots.length, { aP: [3, (i, o) => { place(spots[i].x, spots[i].y - 0.3, spots[i].d, p); o[0] = p.x; o[1] = p.y; o[2] = p.z; }], aQ: [2, (i, o) => { o[0] = spots[i].w; o[1] = spots[i].r; }] }), fx({}, `
    attribute vec3 aP; attribute vec2 aQ; varying vec2 vU; varying float vA,vS; uniform float uT; uniform vec3 uSun;
    void main(){ vec3 ax=normalize(vec3(uSun.x*1.1,.62,uSun.z*.55)), c=aP+ax*position.y*11., sd=normalize(cross(ax,cameraPosition-aP));
      vU=vec2(position.x*2.,position.y); vS=aQ.y; vA=(.55+.45*sin(uT*(.13+aQ.y*.11)+aQ.y*40.))*smoothstep(9.,14.,length(cameraPosition-aP));
      gl_Position=projectionMatrix*viewMatrix*vec4(c+sd*position.x*aQ.x*(1.+position.y*.7),1.); }`, `
    varying vec2 vU; varying float vA,vS; uniform vec3 uSunCol; uniform float uT,uMorning; uniform sampler2D uMap;
    void main(){ float s=1.-abs(vU.x); s*=s*(3.-2.*s); float n=texture2D(uMap,vec2(vU.x*.10+vS*3.+uT*.004,vU.y*.015+vS)).b;
      float a=s*smoothstep(.25,.75,n)*smoothstep(0.,.10,vU.y)*(1.-smoothstep(.35,1.,vU.y))*vA*(.5-.42*uMorning); gl_FragColor=vec4(uSunCol*a,1.);${OUT}}`, { blending: THREE.AdditiveBlending }), 28);

  // dandelion seeds, rising
  const seedTex = canvasTexture(256, 256, (g, w) => {
    g.translate(w / 2, 0); g.strokeStyle = 'rgba(255,250,238,.9)'; g.lineCap = 'round'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(0, 92); g.quadraticCurveTo(5, 150, 0, 208); g.stroke();
    g.fillStyle = '#8a6a44'; g.beginPath(); g.ellipse(0, 220, 4.6, 14, 0, 0, 7); g.fill(); const r = rng(3);
    for (let i = 0; i < 46; i++) { const a = -Math.PI * (0.04 + 0.92 * (i + r() * 0.6) / 46), l = 74 + r() * 22; g.lineWidth = 1.1; g.strokeStyle = `rgba(255,252,244,${0.55 + r() * 0.4})`; g.beginPath(); g.moveTo(0, 92); g.quadraticCurveTo(Math.cos(a) * l * 0.5, 92 + Math.sin(a) * l * 0.32, Math.cos(a) * l * 1.18, 96 + Math.sin(a) * l * 0.92); g.stroke(); }
  });
  add(instanced(quad(), low ? 34 : 80, { aP: [4, (i, o) => { o[0] = R() * 34; o[1] = R() * 16; o[2] = R() * 17; o[3] = R(); }] }), fx({ uBox: { value: new THREE.Vector3(34, 16, 17) }, uS: { value: seedTex } }, `
    attribute vec4 aP; varying vec2 vU; varying float vA; ${WIND_GLSL}${WRAP}
    void main(){ float e, k=aP.w*61.; vec3 q=aP.xyz+vec3(uT*(.42+.25*aP.w)+.55*sin(uT*.31+k),uT*(.34+.30*aP.w)+.35*sin(uT*.47+k*1.7),.7*sin(uT*.23+k*2.3));
      vec3 w=wrapAir(q-vec3(0.,1.5,2.),e); w+=vec3(0.,0.,0.); vec3 g=aliveWind(w); w.x+=sin(uT*.8+k)*.12+g.y*.35; w.y+=g.y*.25;
      float r=.30*sin(uT*.9+k)+.35*g.x-.15, c=cos(r),s=sin(r); vec2 o=mat2(c,s,-s,c)*(position.xy)*(.30+.22*aP.w); vec4 v=viewMatrix*vec4(w,1.); v.xy+=o; vU=uv; vA=e*smoothstep(5.,8.,-v.z); gl_Position=projectionMatrix*v; }`, `
    varying vec2 vU; varying float vA; uniform sampler2D uS; uniform vec3 uSunCol,uSkyCol; void main(){ vec4 t=texture2D(uS,vU); gl_FragColor=vec4(t.rgb*(uSunCol*.95+uSkyCol*.35),t.a*vA); if(gl_FragColor.a<.004)discard;${OUT}}`), 32);

  // falling leaves
  const leafTex = canvasTexture(256, 256, (g, w) => {
    g.translate(w / 2, w / 2); const G = g.createLinearGradient(-60, -100, 50, 100); G.addColorStop(0, '#c98a2c'); G.addColorStop(0.5, '#a9551f'); G.addColorStop(1, '#7d8a34'); g.fillStyle = G;
    g.beginPath(); g.moveTo(0, -116); g.bezierCurveTo(58, -74, 66, 12, 0, 92); g.bezierCurveTo(-62, 14, -52, -72, 0, -116); g.fill(); g.strokeStyle = 'rgba(70,34,10,.65)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -108); g.quadraticCurveTo(6, 0, 0, 122); g.stroke();
    g.lineWidth = 1.4; for (let i = -4; i < 5; i++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(2, i * 18); g.quadraticCurveTo(s * 22, i * 18 - 12, s * 44, i * 18 - 30); g.stroke(); }
  });
  const lg = new THREE.PlaneGeometry(1, 1, 4, 4); for (let i = 0, P = lg.attributes.position; i < P.count; i++) P.setZ(i, P.getX(i) ** 2 * 0.7 - P.getY(i) ** 2 * 0.35);
  add(instanced(lg, low ? 14 : 34, { aP: [4, (i, o) => { o[0] = R() * 40; o[1] = R() * 18; o[2] = R() * 15; o[3] = R(); }] }), fx({ uBox: { value: new THREE.Vector3(40, 18, 15) }, uS: { value: leafTex } }, `
    attribute vec4 aP; varying vec2 vU; varying float vA,vL; uniform vec3 uSun; ${WIND_GLSL}${WRAP}
    void main(){ float e,k=aP.w*47., ph=uT*(1.5+aP.w)+k; vec3 q=aP.xyz+vec3(uT*.75+.6*sin(ph*.5),-uT*(.55+.3*aP.w)+.16*sin(ph),.5*cos(ph*.5));
      vec3 w=wrapAir(q-vec3(0.,0.,3.5),e); w.x+=aliveWind(w).y*.5; float a=.9*sin(ph*.5),b=k+uT*(.6+aP.w*.6),c=.7*cos(ph);
      mat3 A=mat3(cos(b),0.,-sin(b),0.,1.,0.,sin(b),0.,cos(b)), B=mat3(1.,0.,0.,0.,cos(c+1.2),sin(c+1.2),0.,-sin(c+1.2),cos(c+1.2)), C=mat3(cos(a),sin(a),0.,-sin(a),cos(a),0.,0.,0.,1.);
      vec3 l=A*C*B*(position*(.24+.16*aP.w)); vec3 n=A*C*B*vec3(0.,0.,1.); vL=abs(dot(n,uSun)); vU=uv; vec4 v=viewMatrix*vec4(w+l,1.); vA=e*smoothstep(5.,8.,-v.z); gl_Position=projectionMatrix*v; }`, `
    varying vec2 vU; varying float vA,vL; uniform sampler2D uS; uniform vec3 uSunCol,uSkyCol; void main(){ vec4 t=texture2D(uS,vU); gl_FragColor=vec4(t.rgb*(uSunCol*(.25+1.5*vL)+uSkyCol*.55),smoothstep(.35,.65,t.a)*vA); if(gl_FragColor.a<.01)discard;${OUT}}`), 31);

  // wisps: soft banks of cloud sliding between and behind the islands
  add(instanced(quad(), low ? 10 : 20, { aP: [4, (i, o) => { o[0] = i / (low ? 10 : 20) * 380 + R() * 12; o[1] = -10.5 + R() * 4.5; o[2] = -14 - R() * 34; o[3] = R(); }] }), fx({}, `
    attribute vec4 aP; varying vec2 vU; varying float vA,vS; uniform float uT; 
    void main(){ float x=mod(aP.x+uT*(.7+.5*aP.w),380.)-40.; vec3 w=vec3(x,aP.y+sin(uT*.11+aP.w*30.)*.7,aP.z); vU=uv; vS=aP.w; vA=smoothstep(-40.,-15.,x)*(1.-smoothstep(315.,340.,x));
      vec4 v=viewMatrix*vec4(w,1.); v.xy+=position.xy*vec2(30.+16.*aP.w,8.+3.*aP.w); gl_Position=projectionMatrix*v; }`, `
    varying vec2 vU; varying float vA,vS; uniform sampler2D uMap; uniform float uT; uniform vec3 uSunCol,uSkyCol; void main(){ vec2 d=vU*2.-1.; float n=texture2D(uMap,vU*vec2(.30,.10)+vS*5.+uT*vec2(-.0025,.0012)).b*.65+texture2D(uMap,vU*vec2(.8,.26)-vS*3.+uT*vec2(-.004,.003)).b*.35;
      float a=smoothstep(.34,.86,n+.30*(1.-dot(d*vec2(1.,1.1),d*vec2(1.,1.1)))-.12)*pow(max(0.,1.-dot(d,d)),1.3)*vA; gl_FragColor=vec4(mix(uSkyCol*.95,uSunCol*1.15,smoothstep(.2,.95,vU.y*.6+n*.5)),a*.62);${OUT}}`), 5);

  // birds: loose flocks far off, flapping and gliding
  const bird = new THREE.BufferGeometry(), V = [], F = [];
  for (const s of [-1, 1]) { const a = [0, 0, .22], b = [0, 0, -.20], c = [s * .55, 0, .20], d = [s * .55, 0, -.10], e = [s * 1.25, 0, -.16]; for (const t of [[a, b, c], [b, d, c], [c, d, e]]) for (const v of t) { V.push(...v); F.push(Math.abs(v[0])); } }
  for (const v of [[-.07, 0, .1], [.07, 0, .1], [0, .02, .42], [-.07, 0, -.1], [.07, 0, -.1], [0, 0, -.5], [-.07, 0, .1], [.07, 0, .1], [0, -.05, -.3]]) { V.push(...v); F.push(0); }
  bird.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); bird.setAttribute('aF', new THREE.Float32BufferAttribute(F, 1)); bird.setIndex([...Array(V.length / 3).keys()]);
  const flocks = low ? 2 : 4, per = 9;
  add(instanced(bird, flocks * per, { aP: [4, (i, o) => { const f = i % flocks, k = Math.floor(i / flocks); o[0] = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 2.6 + (R() - 0.5) * 1.6; o[1] = (R() - 0.5) * 2.6; o[2] = -Math.ceil(k / 2) * 2.4 + (R() - 0.5) * 1.8; o[3] = R(); }], aG: [1, (i, o) => { o[0] = i % flocks; }] }), fx({}, `
    attribute vec4 aP; attribute float aF,aG; varying float vH; uniform float uT; uniform vec3 uFocus;
    void main(){ float dir=mod(aG,2.)<.5?1.:-1., sp=4.6+aG*.5, x=mod(uT*sp+aG*83.+30.,330.)-165., g=aG*2.1;
      vec3 c=vec3(uFocus.x+dir*x-0.,uFocus.y+9.+aG*2.4+2.2*sin(uT*.09+g),-88.-aG*17.+7.*sin(uT*.07+g));
      float ph=uT*(5.2+aP.w)+aP.w*40., gl=smoothstep(-.2,.45,sin(uT*.42+aP.w*9.+g)), fl=(sin(ph)*.75+.12)*gl+.16*(1.-gl);
      vec3 q=position; float ex=max(aF-.5,0.); q.y+=aF*fl+ex*sin(ph-.9)*.45*gl; q.x*=1.-.16*abs(fl); q*=1.55;
      vec3 off=vec3(aP.z,aP.y,aP.x)+.7*vec3(sin(uT*.5+aP.w*20.),sin(uT*.41+aP.w*33.),sin(uT*.37+aP.w*51.));
      vec3 w=c+vec3(dir*(q.z+off.x),q.y+off.y+sin(ph)*.05,q.x*.92+off.z); vH=.5+.5*fl; w.y+=q.x*.18*dir; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`, `
    varying float vH; uniform vec3 uHaze,uSkyCol; void main(){ gl_FragColor=vec4(mix(uSkyCol*.16,uHaze,.20+.12*vH),1.);${OUT}}`, { transparent: false, depthWrite: true }), 0).name = 'alive_birds';

  const c = new THREE.Vector3(); let init = false;
  return { update(dt, t, hero, camera) {
    if (camera) { c.set(0, 0, -1).applyQuaternion(camera.quaternion); const k = 14; U.uFocus.value.copy(camera.position).addScaledVector(c, k); } else place(hero.x, hero.y + 2, 0, U.uFocus.value);
  } };
}
