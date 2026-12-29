// Sorrel: Mixamo body clips, plus code-driven key, satchel, scarf and wind-down slump.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {place,heading} from './track.js';
import {asset} from './quality.js';
const LOOP={idle:1,walk:1,jog:1,run:1,sprint:1,fall:1};
const PACE={walk:.95,jog:1.7,run:2.2,sprint:2.65};      // ground speed of each clip at normal playback, units/s
const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));

function cleanRoot(clip,restZ){                         // the game owns position: remove travel and airborne height
  const t=clip.tracks.find(t=>/Hips\.position$/.test(t.name));if(!t)return;
  const v=t.values,n=v.length/3,T=t.times,D=T[n-1]-T[0]||1,air=clip.name==='jump'||clip.name==='land';
  const dx=v[(n-1)*3]-v[0],dy=v[(n-1)*3+1]-v[1],x0=v[0],y0=v[1];
  for(let i=0;i<n;i++){const k=(T[i]-T[0])/D;
    if(air){v[i*3]=x0;v[i*3+1]=y0;v[i*3+2]=Math.min(v[i*3+2],restZ);}
    else{v[i*3]-=dx*k;v[i*3+1]-=dy*k;}}
}
export async function loadHero(){
  const g=await new GLTFLoader().loadAsync(asset('sorrel.glb','hero'));
  const object=new THREE.Group(),body=g.scene;object.add(body);object.name='sorrel';
  // the dawn sun sits behind the play line, so Sorrel carries a small soft light on the camera side
  const glow1=new THREE.PointLight(0xffdcb0,9,5.5,1.6);object.add(glow1);
  const B={},mats=new Set();
  body.traverse(o=>{
    if(o.isBone)B[o.name.replace(/^mixamorig\d*:?/,'')]=o;
    if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;const m=o.material;
      if(/glass/i.test(m.name+o.name)){m.transparent=true;m.opacity=.16;m.roughness=.04;m.metalness=0;m.transmission=0;m.depthWrite=false;m.color.set(0xffffff);o.castShadow=false;}
      else{mats.add(m);for(const k of['map','normalMap','roughnessMap','metalnessMap','emissiveMap'])if(m[k])m[k].anisotropy=16;
        if(m.roughnessMap){m.aoMap=m.roughnessMap;m.aoMapIntensity=1;}}}});
  const idle=g.animations.find(a=>a.name==='idle'),hz=idle.tracks.find(t=>/Hips\.position$/.test(t.name)).values,restZ=hz[2];
  const mixer=new THREE.AnimationMixer(body),A={};
  for(const c of g.animations){cleanRoot(c,restZ);
    c.tracks=c.tracks.filter(t=>!/^(key|satchel|scarf_\d)\./.test(t.name));       // these bones are ours
    const a=A[c.name]=mixer.clipAction(c);if(!LOOP[c.name]){a.setLoop(THREE.LoopOnce);a.clampWhenFinished=true;}}
  let cur=A.idle;cur.play();
  const go=(n,f=.14,at=0)=>{const a=A[n];if(a===cur)return;a.reset();a.time=at;a.enabled=true;a.setEffectiveWeight(1).play();cur.crossFadeTo(a,f,false);cur=a;};
  const rest={};for(const k of['key','satchel','scarf_0','scarf_1','scarf_2'])rest[k]=B[k].quaternion.clone();
  const q=new THREE.Quaternion(),q2=new THREE.Quaternion(),e=new THREE.Euler(),ax=new THREE.Vector3(0,1,0);
  // turns a bone about the axes of the hero, whatever its own rest direction is
  const pq=new THREE.Quaternion(),oq=new THREE.Quaternion();
  const swing=(b,r,x,z,y=0)=>{b.parent.getWorldQuaternion(pq);object.getWorldQuaternion(oq);pq.invert().multiply(oq);      // hero space -> parent space
    q.setFromEuler(e.set(x,y,z,'YXZ'));q2.copy(pq).multiply(q).multiply(pq.invert());b.quaternion.copy(q2).multiply(r);};
  let yaw=Math.PI/2,spin=0,spinV=0,lag=0,lagV=0,lift=0,liftV=0,slump=0,prev='',landT=0,lean=0,t=0,air=0;
  function update(dt,s){
    dt=Math.min(dt,.05);t+=dt;const sp=Math.abs(s.vx),act=s.action;
    if(prev!==act){
      if(act==='jump')go('jump',.06,.30);
      else if(act==='fall'||act==='flutter')go('fall',.22);
      else if(act==='hurt')go('hurt',.06,.1);
      else if(act==='win')go('win',.3);
      else if(act==='land'){go('land',.07,.72);landT=.22;}
      prev=act;}
    landT-=dt;
    if(act==='idle'||act==='unwound')go('idle',.2);
    else if(act==='walk'||act==='run'||act==='sprint'||(act==='land'&&(sp>1.2||landT<0))){
      const n=sp<.25?'idle':sp<2.2?'walk':sp<4.4?'jog':sp<7?'run':'sprint';go(n,.16,0);}
    for(const n in PACE)A[n].timeScale=THREE.MathUtils.clamp(sp/PACE[n],.7,2.4);
    A.jump.timeScale=1.5;A.land.timeScale=2;A.hurt.timeScale=1.9;
    mixer.update(dt);
    // placement
    place(s.x,s.y,0,object.position);
    const want=s.action==='win'?-.35:s.facing>0?Math.PI/2:-Math.PI/2;yaw=damp(yaw,want,14,dt);object.rotation.y=heading(s.x)+yaw;
    lean=damp(lean,s.grounded?THREE.MathUtils.clamp(sp*.012,0,.1):0,8,dt);body.rotation.x=lean;
    glow1.position.set(.5,1.7,2.1).applyAxisAngle(ax,heading(s.x)-object.rotation.y);
    object.updateMatrixWorld(true);
    // key: idles slowly, spins with effort, whirls when fluttering
    const tv=act==='flutter'?34:act==='unwound'?0:.6+sp*.9*(.3+.7*s.spring);spinV=damp(spinV,tv,act==='flutter'?9:3,dt);spin+=spinV*dt;
    q.setFromAxisAngle(ax,spin);B.key.quaternion.copy(rest.key).multiply(q);                                          // bone runs along the shaft
    // scarf and satchel: springs chasing speed and fall
    const n=Math.max(1,Math.ceil(dt/.008)),h=dt/n;
    for(let i=0;i<n;i++){lagV+=((sp*.13-lag)*70-lagV*9)*h;lag+=lagV*h;liftV+=((THREE.MathUtils.clamp(-s.vy*.07,-.35,.9)-lift)*60-liftV*8)*h;lift+=liftV*h;}
    const fl=Math.sin(t*(5+sp))*(.05+sp*.018),up=THREE.MathUtils.clamp(lag+Math.max(0,lift),-.3,1.25);
    for(let i=0;i<3;i++)swing(B['scarf_'+i],rest['scarf_'+i],0,up*(.42+i*.08)+Math.sin(t*(5+sp)-i*1.1)*(.05+sp*.018)+fl*.2,i?0:THREE.MathUtils.clamp(up*1.15,0,1.2));
    swing(B.satchel,rest.satchel,THREE.MathUtils.clamp(lag*.35+Math.sin(t*9)*sp*.012,-.4,.5),-Math.max(0,lift)*.35);
    // in the air: open the chest and lift the face, or the cap hides it
    air=damp(air,act==='flutter'?1:act==='fall'?.75:0,10,dt);
    const up2=air+(act==='sprint'?.35:0);
    if(up2>.002){B.Spine.rotateX(-up2*.42);B.Spine1.rotateX(-up2*.32);B.Neck.rotateX(-up2*.22);B.Head.rotateX(-up2*.42);}
    // spring running down: head and back sink, glow fades
    slump=damp(slump,act==='unwound'?1:s.spring<.2&&act!=='win'?.45*(1-s.spring/.2):0,4,dt);
    if(slump>.002){B.Spine.rotateX(slump*.34);B.Neck.rotateX(slump*.25);B.Head.rotateX(slump*.38);B.LeftArm.rotateX(slump*.15);B.RightArm.rotateX(slump*.15);}
    const blink=(t%3.7)<.09||(t%8.3)>8.2?.15:1,glow=(.35+1.5*s.spring)*(1-slump*.6)*blink;for(const m of mats)m.emissiveIntensity=glow;
  }
  return{object,update,bones:B,actions:A};
}
