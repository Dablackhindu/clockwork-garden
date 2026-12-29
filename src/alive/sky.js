// The held-dawn sky: a real raymarched cloud sea and cloud towers, drawn small into a buffer, then laid behind everything.
import * as THREE from 'three';
import { U } from './wind.js';
const tri = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); return g; };
const VERT = /* glsl */`out vec3 vRay; uniform mat4 uInvP,uCamW;
void main(){ vec4 v=uInvP*vec4(position.xy,1.,1.); vRay=mat3(uCamW)*(v.xyz/v.w); gl_Position=vec4(position.xy,1.,1.); }`;
const SKY = /* glsl */`
uniform vec3 uSun,uSunCol,uSkyCol,uHaze; uniform float uMorning,uT;
vec3 skyCol(vec3 rd){
  float e=max(rd.y,0.), s=max(dot(rd,uSun),0.), az=.5+.5*dot(normalize(rd.xz+1e-5),normalize(uSun.xz));
  vec3 zen=mix(vec3(.045,.15,.46),vec3(.035,.19,.66),uMorning), mid=mix(vec3(.26,.36,.80),vec3(.16,.46,1.02),uMorning);
  vec3 hor=mix(mix(vec3(.74,.42,.62),vec3(1.42,.66,.27),az*az),mix(vec3(.40,.68,1.02),vec3(.92,.82,.72),az*az),uMorning);
  vec3 c=mix(hor,mid,1.-exp(-e*7.5)); c=mix(c,zen,1.-exp(-e*1.9));
  c+=uSunCol*(pow(s,6.)*mix(.16,.05,uMorning)+pow(s,40.)*mix(.5,.22,uMorning)+pow(s,420.)*1.1);
  return c;
}
vec3 hazeCol(vec3 rd){ return skyCol(normalize(vec3(rd.x,max(rd.y,0.),rd.z))); }`;
const CLOUDS = steps => /* glsl */`
precision highp float; precision highp sampler3D;
in vec3 vRay; out vec4 o; uniform sampler2D uMap; uniform sampler3D uVol; uniform vec3 uEye;
${SKY}
#define N ${steps}
float topH(vec2 p,out float tw){
  vec2 d=vec2(uT*1.05,uT*.16);
  float a=textureLod(uMap,(p-d)/330.,0.).r, b=textureLod(uMap,(mat2(.8,.6,-.6,.8)*p-d*1.7)/127.+.37,0.).r;
  tw=textureLod(uMap,(p-d*.4)/1500.+vec2(.02,.30),0.).g*smoothstep(150.,380.,-p.y);
  return -31.+a*12.+b*6.5+tw*96.;
}
float dens(vec3 p,float top,float tw,float lod){
  float h=(top-p.y)/(5.+tw*26.); if(h<-1.)return 0.;
  vec3 q=p-vec3(uT*1.5,uT*.42,uT*.15);
  float s=mix(42.,110.,tw), n=textureLod(uVol,q/s,lod).r, m=textureLod(uVol,(q+vec3(0.,-uT*.25,0.))/(s*.31),lod).g;
  return clamp((h+(n-.62)*2.5-(1.-m)*.75)*1.5,0.,1.);
}
float toSun(vec3 p,float t,float lod){
  float od=0.,k=1.+t*.006,s=2.5*k,x=s*.6,tw; 
  for(int i=0;i<3;i++){ vec3 q=p+uSun*x; float h=topH(q.xz,tw); od+=dens(q,h,tw,lod+1.)*s; x+=s*1.5; s*=2.2; }
  return od;
}
void main(){
  vec3 rd=normalize(vRay), ro=uEye; vec3 L=vec3(0.); float T=1., far=1500.;
  float t0=rd.y<-.002?min((ro.y+7.)/-rd.y,150.):150.; if(rd.y>.30){o=vec4(0.);return;}
  float jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); 
  float t=t0, mu=dot(rd,uSun), depth=0., wsum=0.;
  float ph=.55+.75*pow(max(mu,0.),4.)+mix(1.9,.8,uMorning)*pow(max(mu,0.),26.);
  vec3 sun=uSunCol*mix(2.3,2.1,uMorning), up=uSkyCol*mix(.72,.66,uMorning), low=mix(vec3(.10,.115,.33),vec3(.13,.27,.66),uMorning);
  vec3 hz=hazeCol(rd); float st=0.,od=0.;
  t+=jit*1.5;
  for(int i=0;i<N;i++){
    vec3 p=ro+rd*t; float tw, top=topH(p.xz,tw), gap=p.y-top-(5.+tw*26.);
    float base=.9+t*${steps > 50 ? '.0105' : '.021'}; 
    if(gap>0.){ t+=max(base,gap*.55)*(.85+.3*jit); if(t>far)break; continue; }
    float lod=clamp(log2(t*.012),0.,3.), d=dens(p,top,tw,lod); st=base;
    if(d>.01){
      if(T>.4||(i&1)==0)od=toSun(p,t,lod); float a=1.-exp(-d*st*.17);
      float lit=max(exp(-od*.20),.34*exp(-od*.045)), edge=1.-exp(-d*3.), cre=mix(smoothstep(-26.,-14.,p.y),1.,smoothstep(.02,.12,tw));        // light gets in deep, thin edges stay soft
      float hf=clamp((p.y-top+14.)/20.,0.,1.);
      vec3 c=sun*lit*ph*mix(.6,1.,edge)*mix(.55,1.,cre)+mix(low,up,hf*cre)*(.25+.55*hf)*mix(.45,1.,cre);
      float f=1.-exp(-t*t/(900.*900.*(1.+uMorning))-t/3200.); c=mix(c,hz,f);
      L+=T*a*c; wsum+=T*a; depth+=T*a*t; T*=1.-a; if(T<.015){T=0.;break;}
    }
    t+=st*(d>.01?1.:1.5); if(t>far)break;
  }
  if(rd.y<0.&&T>0.){ float f=1.; L+=T*hz; T=0.; }
  o=vec4(L,1.-T);
}`;
const COMP = /* glsl */`
precision highp float; in vec3 vRay; uniform sampler2D uCloud,uMap; uniform vec2 uRes,uPx;
${SKY}
#include <common>
#include <dithering_pars_fragment>
void main(){
  vec3 rd=normalize(vRay); vec3 c=skyCol(rd); vec2 uv=gl_FragCoord.xy/uRes;
  // thin high cloud, drifting
  float e=max(rd.y,.0); vec2 q=rd.xz/(e+.16); float ci=texture2D(uMap,q*vec2(.085,.21)+uT*vec2(.0009,.0002)).b*.6+texture2D(uMap,q*vec2(.21,.47)-uT*vec2(.0013,0.)).b*.4;
  c+=uSunCol*smoothstep(.5,.86,ci)*smoothstep(.0,.10,e)*(.10+.42*pow(max(dot(rd,uSun),0.),7.));
  float disc=smoothstep(.99945,.99975,dot(rd,uSun)); c+=uSunCol*disc*14.;
  vec4 k=vec4(0.); // small tent: hides the half-size buffer
  k+=texture2D(uCloud,uv+uPx*vec2(.5,.17)); k+=texture2D(uCloud,uv+uPx*vec2(-.17,.5)); k+=texture2D(uCloud,uv+uPx*vec2(-.5,-.17)); k+=texture2D(uCloud,uv+uPx*vec2(.17,-.5)); k*=.25;
  gl_FragColor=vec4(c*(1.-k.a)+k.rgb,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function buildSky(scene, q) {
  const u = { uT: U.uT, uMorning: U.uMorning, uSun: U.uSun, uSunCol: U.uSunCol, uSkyCol: U.uSkyCol, uHaze: U.uHaze, uMap: U.uMap, uVol: U.uVol, uInvP: { value: new THREE.Matrix4() }, uCamW: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uCloud: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: new THREE.Vector2() } };
  const share = q === 'low' ? 0.33 : 0.42, rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  u.uCloud.value = rt.texture;
  const inner = new THREE.Scene(), eye = new THREE.Camera(), opt = { depthTest: false, depthWrite: false, toneMapped: false };
  const cm = new THREE.Mesh(tri(), new THREE.ShaderMaterial({ ...opt, glslVersion: THREE.GLSL3, uniforms: u, vertexShader: VERT, fragmentShader: CLOUDS(q === 'low' ? 34 : 60) })); cm.frustumCulled = false; inner.add(cm);
  const mesh = new THREE.Mesh(tri(), new THREE.ShaderMaterial({ depthWrite: false, depthTest: true, uniforms: u, vertexShader: VERT.replace('out vec3', 'varying vec3'), fragmentShader: COMP.replace('in vec3', 'varying vec3') }));
  mesh.name = 'alive_sky'; mesh.frustumCulled = false; mesh.renderOrder = 1000; // after the solid things, so hidden sky costs nothing
  let dirty = true; const size = new THREE.Vector2();
  mesh.onBeforeRender = (r, s, cam) => {
    const cur = r.getRenderTarget(); if (cur) size.set(cur.width, cur.height); else r.getDrawingBufferSize(size);
    u.uRes.value.copy(size); u.uInvP.value.copy(cam.projectionMatrixInverse); u.uCamW.value.copy(cam.matrixWorld); u.uEye.value.setFromMatrixPosition(cam.matrixWorld);
    const w = Math.max(4, Math.round(size.x * share)), h = Math.max(4, Math.round(size.y * share));
    if (rt.width !== w || rt.height !== h) { rt.setSize(w, h); u.uPx.value.set(1 / w, 1 / h); dirty = true; }
    if (!dirty) return; dirty = false;
    const face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), au = r.shadowMap.autoUpdate, ar = r.info.autoReset; r.shadowMap.autoUpdate = false; r.info.autoReset = false;
    r.setRenderTarget(rt); r.render(inner, eye); r.setRenderTarget(cur, face, mip); r.shadowMap.autoUpdate = au; r.info.autoReset = ar;
  };
  scene.add(mesh);
  return { mesh, rt, update() { dirty = true; }, touch() { dirty = true; } };
}
