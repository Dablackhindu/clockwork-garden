// The giant can pouring into the clouds: jets that arc, stretch and tear into drops, with mist and a faint bow. And slow drips in the cave.
import * as THREE from 'three';
import { place, heading } from '../track.js';
import { rng, quad, instanced, fx, OUT, WIND_GLSL } from './wind.js';
import { geometryOnly } from './terrain.js';
const G = 17; // storybook gravity: big water falls slowly

// Where the water leaves the can: an empty called spout if the kit has one, else the end of the spout found from the shape.
async function findSpout() {
  try {
    const root = await geometryOnly('can_giant.glb'); root.updateMatrixWorld(true); let hit = null; root.traverse(o => { if (!hit && /spout|rose|pour|water/i.test(o.name) && !o.isMesh && !o.children.length) hit = o; });
    if (hit) return { p: hit.getWorldPosition(new THREE.Vector3()), r: 0.8 };
    const v = new THREE.Vector3(), pts = []; root.traverse(m => { if (m.isMesh) { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i += 2) pts.push(v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).clone()); } });
    const bb = new THREE.Box3().setFromPoints(pts), c = bb.getCenter(new THREE.Vector3()), up = pts.filter(p => p.y > bb.min.y + (bb.max.y - bb.min.y) * 0.3); let far = up[0]; for (const p of up) if (Math.hypot(p.x, p.z) > Math.hypot(far.x, far.z)) far = p;
    const near = pts.filter(p => p.distanceTo(far) < 1.1), o = new THREE.Vector3(); for (const p of near) o.add(p); o.divideScalar(near.length); return { p: o, r: Math.min(1.2, Math.max(0.75, new THREE.Box3().setFromPoints(near).getSize(v).y * 0.55)) };
  } catch { console.warn('[alive] can_giant.glb missing: the water starts from a guess'); return { p: new THREE.Vector3(5.2, 6.4, 0), r: 0.8 }; }
}

export async function buildWater({ group, LEVEL, q }) {
  const low = q === 'low', R = rng(9), can = LEVEL.decor.find(d => d.kind === 'can_giant'), out = {};
  if (can) {
    const sp = await findSpout(), root = new THREE.Group(); place(can.x, can.y, can.depth, root.position); root.rotation.y = heading(can.x) + can.rotY; root.updateMatrixWorld();
    const p0 = sp.p.clone().multiplyScalar(can.scale), dir = new THREE.Vector3(p0.x, 0, p0.z).normalize(); p0.applyMatrix4(root.matrixWorld); dir.applyQuaternion(root.quaternion); const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const end = -17, v0 = 4.6, T = (Math.sqrt(1.2 * 1.2 + 2 * G * (p0.y - end)) + 1.2) / G; out.spout = p0; out.T = T;
    const u = { uP: { value: p0 }, uD: { value: dir }, uS: { value: side }, uTT: { value: T }, uR: { value: sp.r * can.scale } };
    const PATH = `uniform vec3 uP,uD,uS; uniform float uTT,uR; ${WIND_GLSL} vec3 fall(float s,vec2 o){ vec3 w=aliveWind(uP); return uP+uS*o.x*(1.+s*1.3)+vec3(0.,o.y,0.)+uD*(${v0}+o.y*1.1)*s+vec3(0.,1.2*s-${(G / 2).toFixed(2)}*s*s,0.)+w*vec3(.5,0.,.5)*s*s; }`;
    // jets: a rose has many holes, so many strands that knit together
    const NJ = low ? 9 : 19, seg = low ? 26 : 46, rad = 7, P = [], I = []; for (let i = 0; i <= seg; i++) for (let a = 0; a <= rad; a++) P.push(a / rad, i / seg, 0); for (let i = 0; i < seg; i++) for (let a = 0; a < rad; a++) { const o = i * (rad + 1) + a; I.push(o, o + 1, o + rad + 1, o + 1, o + rad + 2, o + rad + 1); }
    const tube = new THREE.BufferGeometry(); tube.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); tube.setIndex(I);
    const jets = new THREE.Mesh(instanced(tube, NJ, { aJ: [4, (i, o) => { const a = i * 2.39996, r = Math.sqrt((i + 0.4) / NJ); o[0] = Math.cos(a) * r; o[1] = Math.sin(a) * r; o[2] = R(); o[3] = 0.7 + R() * 0.6; }] }), fx(u, `
      attribute vec4 aJ; varying vec2 vU; varying float vS,vR; varying vec3 vN,vV; ${PATH}
      void main(){ float s=position.y*uTT, a=position.x*6.28318; vec2 o=aJ.xy*uR; vec3 c=fall(s,o), n=normalize(fall(s+.02,o)-c), b=normalize(cross(n,vec3(0.,0.,1.)+uD*.01)), d=cross(n,b);
        float r=uR*.29*aJ.w*(1./(1.+s*.9)+.95*s*s*.55)*(1.+.22*sin(s*19.-uT*15.+aJ.z*30.+a)+.16*sin(a*3.+s*8.-uT*9.+aJ.z*9.));
        vec3 k=b*cos(a)+d*sin(a); vec3 w=c+k*r; vU=vec2(position.x,s); vS=position.y; vR=aJ.z; vN=k; vV=cameraPosition-w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`, `
      varying vec2 vU; varying float vS,vR; varying vec3 vN,vV; uniform float uT; uniform sampler2D uMap; uniform vec3 uSun,uSunCol,uSkyCol,uHaze;
      void main(){ float f=vU.y-uT; // rides down with the water
        float n=texture2D(uMap,vec2(vU.x*1.0+vR*7.,f*.42+vR*3.)).b*.6+texture2D(uMap,vec2(vU.x*3.+vR*5.,f*1.3)).b*.4, streak=texture2D(uMap,vec2(vU.x*4.+vR*11.,f*.16)).b;
        vec3 V=normalize(vV), N=normalize(vN*(dot(vN,V)<0.?-1.:1.)+(vec3(n,streak,n)-.5)*.9); float fr=pow(1.-max(dot(N,V),0.),2.5), sp=pow(max(dot(reflect(-V,N),uSun),0.),38.), through=pow(max(dot(-V,uSun),0.),2.);
        float foam=smoothstep(.42,.72,n*.55+streak*.45+vS*.30); vec3 c=mix(uSkyCol*.55+vec3(.02,.07,.09),mix(uSkyCol*.9,uSunCol*1.1,.45),foam); c+=fr*mix(uSkyCol,uHaze,.5)*.7+uSunCol*(sp*2.6+through*.5*foam);
        float hole=smoothstep(vS*.95-.42,vS*.95-.06,n*.62+streak*.38), a=mix(.42+.5*fr,.95,foam)*mix(1.,hole,smoothstep(.12,.5,vS))*(1.-smoothstep(.80,1.,vS))*smoothstep(0.,.012,vS); gl_FragColor=vec4(c,a*.85);${OUT}}`)); jets.frustumCulled = false; jets.renderOrder = 10; group.add(jets);
    // drops flung clear
    const nd = low ? 260 : 900; const drops = new THREE.Mesh(instanced(quad(), nd, { aP: [4, (i, o) => { const a = R() * 6.28, r = Math.sqrt(R()); o[0] = Math.cos(a) * r; o[1] = Math.sin(a) * r; o[2] = R(); o[3] = R(); }] }), fx(u, `
      attribute vec4 aP; varying vec2 vU; varying float vA; ${PATH} void main(){ float sp=.86+.2*aP.w, k=fract(uT*sp/uTT+aP.z), s=k*uTT; vec2 o=aP.xy*uR*1.05; vec3 c=fall(s,o); float sd=1.5*s*(.3+s*.55); c+=uS*aP.x*sd+uD*aP.y*sd+vec3(0.,aP.w*s*1.1,0.); 
      vec3 vel=normalize(fall(s+.03,o)-c+vec3(0.,-.05,0.)); vec4 v=viewMatrix*vec4(c,1.); vec2 d=normalize((viewMatrix*vec4(vel,0.)).xy+vec2(0.,-1e-3)); float z=.035+.05*aP.w*aP.w; v.xy+=vec2(-d.y,d.x)*position.x*z+d*position.y*z*(1.5+s*3.); vU=uv*2.-1.; vA=smoothstep(.04,.25,k)*(1.-smoothstep(.82,1.,k)); gl_Position=projectionMatrix*v; }`, `
      varying vec2 vU; varying float vA; uniform vec3 uSunCol,uSkyCol; void main(){ float d=1.-length(vU); gl_FragColor=vec4(uSunCol*1.1+uSkyCol*.5+smoothstep(.55,.9,d),smoothstep(0.,.5,d)*vA*.75);${OUT}}`)); drops.frustumCulled = false; drops.renderOrder = 11; group.add(drops);
    // mist: rises from where it meets the cloud, and breathes off the fall
    const nm = low ? 14 : 34, mist = new THREE.Mesh(instanced(quad(), nm, { aP: [4, (i, o) => { o[0] = R() * 2 - 1; o[1] = R(); o[2] = R() * 2 - 1; o[3] = R(); }] }), fx(u, `
      attribute vec4 aP; varying vec2 vU; varying float vA,vR; ${PATH} void main(){ float k=fract(uT*(.055+.05*aP.w)+aP.y); bool hi=aP.w>.66; float s=uTT*(hi?mix(.55,.92,aP.y):.97); vec3 c=fall(s,vec2(0.)); c+=vec3(aP.x*(2.+5.*k),(hi?-1.+3.*k:-2.5+8.5*k*k+1.5*k),aP.z*3.)+aliveWind(c)*k*vec3(3.,0.,1.);
      vec4 v=viewMatrix*vec4(c,1.); float a=aP.w*6.28+uT*.06*(aP.x); vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy; v.xy+=q*(hi?2.6+3.*k:4.5+7.5*k); vU=uv; vR=aP.w; vA=smoothstep(0.,.22,k)*(1.-smoothstep(.45,1.,k))*(hi?.20:.42); gl_Position=projectionMatrix*v; }`, `
      varying vec2 vU; varying float vA,vR; uniform sampler2D uMap; uniform float uT; uniform vec3 uSunCol,uSkyCol; void main(){ vec2 d=vU*2.-1.; float n=texture2D(uMap,vU*.22+vR*9.+vec2(0.,uT*-.004)).b*.6+texture2D(uMap,vU*.6+vR*3.).b*.4; float a=pow(max(0.,1.-dot(d,d)),1.4)*smoothstep(.25,.8,n)*vA; gl_FragColor=vec4(mix(uSkyCol,uSunCol,.55)*1.12,a);${OUT}}`)); mist.frustumCulled = false; mist.renderOrder = 12; group.add(mist);
    // the bow: only where there is mist to hold it
    const bow = new THREE.Mesh(quad(), fx(u, `varying vec2 vU; ${PATH} void main(){ vec3 c=fall(uTT*.80,vec2(0.)); c+=uD*2.5+vec3(-3.,-2.,0.); vec4 v=viewMatrix*vec4(c,1.); v.z+=2.5; v.xy+=position.xy*26.; vU=position.xy*2.; gl_Position=projectionMatrix*v; }`, `
      varying vec2 vU; uniform sampler2D uMap; uniform float uT,uMorning; vec3 band(float x){ vec3 c=vec3(1.,.8,.55)*0.; c.r=exp(-pow((x-.86)*4.2,2.))+.35*exp(-pow((x-.05)*6.,2.)); c.g=exp(-pow((x-.55)*4.2,2.)); c.b=exp(-pow((x-.22)*4.4,2.)); return c; }
      void main(){ float r=length(vU), x=(r-.70)/.115; if(x<-.6||x>1.6)discard; float n=texture2D(uMap,vU*.20+vec2(uT*.004,-uT*.007)).b, k=smoothstep(-.15,.35,vU.y)*(1.-smoothstep(.62,.92,abs(vU.x))); gl_FragColor=vec4(band(x)*k*(.35+.9*n)*(.20+.06*uMorning),1.);${OUT}}`, { blending: THREE.AdditiveBlending })); bow.frustumCulled = false; bow.renderOrder = 13; group.add(bow);
    out.parts = [jets, drops, mist, bow]; out.x = can.x;
  }
  // cave drips: swell, let go, ring on the floor
  const cave = LEVEL.solids.find(s => s.id === 'cave1') || LEVEL.solids.find(s => s.x > 200 && s.x < 230 && /island/.test(s.kind));
  if (cave) {
    const beams = LEVEL.solids.filter(s => /beam/.test(s.kind) && Math.abs(s.x - cave.x) < cave.w / 2), n = low ? 9 : 18, v = new THREE.Vector3(), D = Array.from({ length: n }, (_, i) => { const x = cave.x + (((i * 0.618) % 1) - 0.5) * (cave.w - 3), d = -1.3 + ((i * 0.371) % 1) * 2.3, b = beams.find(s => Math.abs(s.x - x) < s.w / 2); place(x, cave.y, d, v); return { x: v.x, y: v.y + 0.03, z: v.z, h: b ? b.y - 0.55 - cave.y : 4.6 + (i % 3) * 0.6, r: R(), P: 2.2 + R() * 2.6 }; });
    const geo = new THREE.PlaneGeometry(1, 1), kinds = 6, g = instanced(geo, n * kinds, { aP: [4, (i, o) => { const d = D[Math.floor(i / kinds)]; o[0] = d.x; o[1] = d.y; o[2] = d.z; o[3] = d.h; }], aQ: [4, (i, o) => { const d = D[Math.floor(i / kinds)]; o[0] = i % kinds; o[1] = d.r; o[2] = d.P; o[3] = R(); }] });
    const m = new THREE.Mesh(g, fx({}, `
      attribute vec4 aP,aQ; varying vec2 vU; varying float vA,vK; uniform float uT;
      void main(){ float t=mod(uT+aQ.y*aQ.z,aQ.z), tf=sqrt(2.*aP.w/26.), hang=aQ.z-tf-.55, k=aQ.x; vU=uv*2.-1.; vec3 w=aP.xyz; vA=1.; vK=k; vec4 v;
        if(k<.5){ float s=t-hang; float y=s<0.?aP.w-.03*max(0.,t/hang):aP.w-13.*s*s; float z=s<0.?.10*smoothstep(0.,1.,t/hang):.10; vA=step(0.,y); w.y+=max(y,0.); v=viewMatrix*vec4(w,1.); v.xy+=position.xy*vec2(z,z*(s<0.?1.25:1.3+s*3.)); }
        else { float s=t-hang-tf; if(s<0.){ gl_Position=vec4(2.,2.,2.,1.); return; } float u=s/.55;
          if(k<1.5){ vA=(1.-u)*.9; w.xz+=position.xy*(.12+1.0*sqrt(u)); v=viewMatrix*vec4(w,1.); }
          else { float a=aQ.w*6.28; vA=1.-u; w+=vec3(cos(a)*.7*s,s*(1.6+aQ.w)-9.*s*s,sin(a)*.7*s); w.y=max(w.y,aP.y); v=viewMatrix*vec4(w,1.); v.xy+=position.xy*.045; } }
        gl_Position=projectionMatrix*v; }`, `
      varying vec2 vU; varying float vA,vK; void main(){ float r=length(vU),a; vec3 c=vec3(.55,.75,1.); if(vK>.5&&vK<1.5) a=smoothstep(.62,.84,r)*(1.-smoothstep(.86,1.,r)); else { a=1.-smoothstep(.75,1.,r); c=mix(vec3(.22,.36,.6),vec3(1.5,1.6,1.8),smoothstep(.55,.1,length(vU-vec2(-.25,.35)))+.35*smoothstep(.6,.95,r)); } gl_FragColor=vec4(c,a*vA*.85);${OUT}}`)); m.frustumCulled = false; m.renderOrder = 9; group.add(m); out.drips = m; out.caveX = cave.x;
  }
  return { ...out, update(dt, t, hero) { if (out.parts) { const v = Math.abs(hero.x - out.x) < 62; for (const p of out.parts) p.visible = v; } if (out.drips) out.drips.visible = Math.abs(hero.x - out.caveX) < 40; } };
}
