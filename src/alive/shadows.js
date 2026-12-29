// Cloud shadows for every lit material in the game: the sun term of three's own light code is multiplied by one sliding pattern.
// Patched once, before anything compiles. Shared uniform by reference (a typed array is not cloned per material).
import * as THREE from 'three';
export const cloudShadow = new Float32Array([0, 0.5, 0, 0]); // time, strength, spare, spare
const GLSL = /* glsl */`
uniform vec4 uAliveCS;
float aliveH(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float aliveN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(aliveH(i),aliveH(i+vec2(1,0)),f.x),mix(aliveH(i+vec2(0,1)),aliveH(i+vec2(1,1)),f.x),f.y);}
float aliveCloudShade(vec3 viewPos){
  if(uAliveCS.y<=0.)return 1.;
  vec3 w=((vec4(viewPos,1.)-viewMatrix[3])*viewMatrix).xyz;
  vec2 p=vec2(w.x+w.y*.9,w.z*1.2+w.y*.6)*.062-vec2(uAliveCS.x*.115,uAliveCS.x*.02);
  float n=aliveN(p)*.68+aliveN(p*2.7+vec2(uAliveCS.x*.03,7.))*.32;
  return 1.-uAliveCS.y*smoothstep(.46,.66,n);
}`;
let done = false;
export function patchCloudShadows() {
  if (done) return; done = true; const C = THREE.ShaderChunk;
  C.lights_pars_begin = GLSL + C.lights_pars_begin;
  const extra = 'directLight.color *= aliveSun;\n#ifdef ALIVE_TRANS\naliveThrough += directLight.color * (saturate(dot(-geometryNormal, directLight.direction))*.55+.45*pow(saturate(dot(-geometryViewDir, directLight.direction)*.5+.5),3.));\n#endif\n\t\t';
  let s = C.lights_fragment_begin;
  const at = s.search(/#if \( NUM_SUN_LIGHTS > 0 \)|#if \( NUM_DIR_LIGHTS > 0 \)/); if (at < 0) return console.warn('[alive] light code changed, cloud shadows are off');
  const tail = s.slice(at).replace(/(NUM_SUN_LIGHTS > 0|NUM_DIR_LIGHTS > 0) \) && defined\( RE_Direct \)([\s\S]*?)(RE_Direct\( directLight)/g, (m, a, b, c) => `${a} ) && defined( RE_Direct )${b}${extra}${c}`);
  C.lights_fragment_begin = s.slice(0, at) + '\nfloat aliveSun = aliveCloudShade( geometryPosition );\n#ifdef ALIVE_TRANS\nvec3 aliveThrough = vec3(0.);\n#endif\n' + tail;
  for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon']) if (THREE.ShaderLib[k]) THREE.ShaderLib[k].uniforms.uAliveCS = { value: cloudShadow };
}
