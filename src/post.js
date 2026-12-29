// Picture finishing: 4x MSAA scene, gentle depth blur (far background and very near leaves only), bloom on glow,
// tone map, colour grade, SMAA. Slow computers lose the blur first, then SMAA; MSAA always stays.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

const VERT = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

class ScenePass extends Pass {
  constructor(scene, camera, q) {
    super(); this.scene = scene; this.camera = camera;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q === 'low' ? 2 : 4 });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.mat = new THREE.ShaderMaterial({
      defines: { TAPS: q === 'low' ? 10 : 30 }, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tC: { value: null }, tD: { value: null }, near: { value: 1 }, far: { value: 100 }, focus: { value: 14 }, px: { value: new THREE.Vector2() }, amount: { value: 1 } },
      vertexShader: VERT,
      fragmentShader: `
        varying vec2 vUv; uniform sampler2D tC,tD; uniform float near,far,focus,amount; uniform vec2 px;
        float dist(vec2 u){float d=texture2D(tD,u).x;return near*far/(far-d*(far-near));}
        // 0 across the whole play area, so nothing you can stand on is ever blurred
        float coc(float z){return amount*max(smoothstep(focus+9.,focus+85.,z)*.75, smoothstep(focus-5.5,focus-10.5,z));}
        void main(){
          vec3 c0=min(texture2D(tC,vUv).rgb,vec3(40.)); float c=coc(dist(vUv));
          vec3 sum=c0; float w=1.; float R=px.y>0.?7.5:0.;
          float rnd=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831853;
          for(int i=0;i<TAPS;i++){
            float r=sqrt((float(i)+.5)/max(float(TAPS),1.)), a=float(i)*2.39996323+rnd;
            vec2 u=vUv+vec2(cos(a),sin(a))*r*R*px;
            float s=coc(dist(u)), k=smoothstep(r-.15,r+.15,min(s,max(c,step(dist(u),focus-5.5))));
            sum+=min(texture2D(tC,u).rgb,vec3(8.))*k; w+=k;
          }
          gl_FragColor=vec4(sum/w,1.);
        }`,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  setSize(w, h) { this.rt.setSize(w, h); this.mat.uniforms.px.value.set(h / 1080 / w, h / 1080 / h); }
  render(renderer, write) {
    const u = this.mat.uniforms, c = this.camera;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, c);
    u.tC.value = this.rt.texture; u.tD.value = this.rt.depthTexture; u.near.value = c.near; u.far.value = c.far;
    renderer.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(renderer);
  }
  dispose() { this.rt.dispose(); this.mat.dispose(); this.quad.dispose(); }
}

const Grade = {
  uniforms: { tDiffuse: { value: null }, morning: { value: 0 }, fade: { value: 0 }, dim: { value: 0 }, time: { value: 0 }, cave: { value: 0 } },
  vertexShader: VERT,
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform float cave,morning,fade,dim,time;
    void main(){
      vec3 c=texture2D(tDiffuse,vUv).rgb; float l=dot(c,vec3(.2126,.7152,.0722));
      c+=mix(vec3(-.008,.004,.022),vec3(.0,.004,.008),morning)*(1.-smoothstep(0.,.5,l));      // cool shade
      c*=mix(vec3(1.),mix(vec3(1.035,1.,.95),vec3(1.03,1.012,.975),morning),smoothstep(.35,.95,l)); // warm light
      // AgX keeps every highlight but leaves the picture flat and milky: set real blacks, then contrast and colour
      float bk=mix(.055,.115,morning)*(1.-cave*.85); c=max(c-bk,0.)/(1.-bk); c=pow(c,vec3(mix(.95,.97,morning)));
      c=mix(c,c*c*(3.-2.*c),mix(.30,.38,morning)*(1.-cave*.7));
      c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.16);
      vec2 p=vUv-.5; c*=1.-dot(p,p)*mix(.42,.28,morning);
      c=mix(c,vec3(.93,.90,.86),fade); c*=1.-dim*.45;
      c+=(fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)/255.*1.5; // stops banding
      gl_FragColor=vec4(c,1.);
    }`,
};

export function createPost(renderer, scene, camera, q) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
  const base = new ScenePass(scene, camera, q), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.34, 0.62, 1.05);
  const grade = new ShaderPass(Grade), smaa = new SMAAPass();
  [base, bloom, new OutputPass(), grade, smaa].forEach(p => composer.addPass(p));
  if (q === 'low') { const f = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => f(w / 2, h / 2); }
  return {
    composer, bloom, grade: grade.uniforms, scenePass: base,
    setFocus(d) { base.mat.uniforms.focus.value = d; },
    setLight(noBlur, noSmaa) { const n = noBlur ? 0 : q === 'low' ? 10 : 30; if (base.mat.defines.TAPS !== n) { base.mat.defines.TAPS = n; base.mat.needsUpdate = true; } smaa.enabled = !noSmaa; },
    setBlur(k) { base.mat.uniforms.amount.value = k; },
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); },
    // by morning the clouds are bright enough to glow and wash out the picture, so only real lights may bloom
    render(dt) { const m = grade.uniforms.morning.value; bloom.threshold = 1.05 + 1.9 * m; bloom.strength = 0.34 - 0.12 * m; composer.render(dt); },
  };
}
