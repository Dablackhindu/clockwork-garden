// The play line. Gameplay is 2D (x along the line, y up); this bends it through 3D space.
import * as THREE from 'three';
const A=6,L=38;
const z=x=>A*Math.sin(x/L), dz=x=>A/L*Math.cos(x/L);
export const heading=x=>Math.atan2(-dz(x),1);            // rotation.y that turns +X along the line
export function place(x,y=0,depth=0,out=new THREE.Vector3()){ // depth > 0 = towards the camera
  const s=dz(x),n=Math.hypot(1,s);return out.set(x-s/n*depth,y,z(x)+depth/n);}
