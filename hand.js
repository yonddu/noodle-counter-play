import * as T from './vendor/three.module.min.js';
import { GRIP, JAW } from './world.js';
import { WIDTH, HEIGHT } from './scene.js';

const SCALE = .255;
const SIZE = new T.Vector2(1672, 941);
const BITE = new T.Vector2(88, 681);
const PIVOT = new T.Vector2(982, 331);
const LAST = 8;

const vertexShader = `varying vec2 photoUV;
void main(){ photoUV=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;

// Matches the Godot photographic cutout and the same nine input pose steps.
const fragmentShader = `uniform sampler2D openPhoto;
uniform sampler2D handPlate;
uniform vec3 pose;
uniform vec3 lowerDepth;
varying vec2 photoUV;
const vec2 SIZE=vec2(1672.,941.);
const vec2 PIVOT=vec2(982.,331.);
vec2 uvAt(vec2 px){return vec2(px.x/SIZE.x,1.-px.y/SIZE.y);}
float center(float x){return mix(608.9-x*.322,587.6-x*.282,smoothstep(660.,1150.,x));}
float oval(vec2 point,vec2 at,vec2 radius,float taper){return 1.-smoothstep(1.-taper,1.,length((point-at)/radius));}
float oldStick(vec2 p){
  float width=mix(29.,37.,smoothstep(550.,1460.,p.x));
  return (1.-smoothstep(width,width+4.,abs(p.y-center(p.x))))*smoothstep(43.,53.,p.x)*(1.-smoothstep(1531.,1541.,p.x));
}
vec4 movingStick(vec2 point){
  float angle=.101*pose.z;
  vec2 p=PIVOT+mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*(point-PIVOT);
  float radius=mix(7.7,21.,smoothstep(70.,1511.,p.x));
  float offset=p.y-center(p.x);
  float tip=max(0.,max(70.-p.x,p.x-1507.));
  float alpha=1.-smoothstep(radius-1.1,radius+1.1,length(vec2(tip,offset)));
  float grain=mix(124.,690.,clamp((p.x-64.)/1455.,0.,1.));
  vec2 sampleUV=uvAt(vec2(grain,center(grain)+clamp(offset/radius,-1.,1.)*6.));
  return vec4(texture2D(openPhoto,sampleUV).rgb,alpha);
}
vec4 composite(vec4 behind,vec4 front){
  float alpha=front.a+behind.a*(1.-front.a);
  return vec4((front.rgb*front.a+behind.rgb*behind.a*(1.-front.a))/max(alpha,.001),alpha);
}
void main(){
  vec2 point=vec2(photoUV.x,1.-photoUV.y)*SIZE;
  vec4 result=texture2D(openPhoto,photoUV);
  float upperAlpha=0.;
  if(dot(pose,pose)>0.){
    float indexWeight=oval(point,vec2(815.,271.),vec2(140.,105.),.90);
    float thumbWeight=oval(point,vec2(989.,310.),vec2(125.,100.),.84);
    vec2 skin=point-vec2(-9.,29.)*pose.x*indexWeight-vec2(-15.,10.)*pose.y*thumbWeight;
    vec4 base=mix(texture2D(openPhoto,uvAt(skin)),texture2D(handPlate,uvAt(skin)),oldStick(skin));
    vec4 stick=movingStick(point);
    float indexFront=oval(skin,vec2(849.,244.),vec2(133.,111.),.10);
    float thumbFront=oval(skin,vec2(1048.,336.),vec2(122.,96.),.12);
    stick.a*=1.-base.a*max(indexFront,thumbFront);
    upperAlpha=stick.a;
    result=composite(base,stick);
  }
  // The exposed lower shaft shares the bowl and noodles' depth buffer.
  float lowerY=704.7-.223*point.x;
  float along=(point.x-88.)/lowerDepth.z;
  bool exposedLower=along<1.06 && abs(point.y-lowerY)<25. && upperAlpha<.45;
  gl_FragDepth=exposedLower ? mix(lowerDepth.x,lowerDepth.y,clamp(along,0.,1.06)) : 0.;
  result.a*=(1.-smoothstep(1550.,1671.,point.x))*(1.-smoothstep(867.,940.,point.y));
  gl_FragColor=result;
  #include <colorspace_fragment>
}`;

export class PhotoHand {
  constructor(open, plate) {
    open.colorSpace = plate.colorSpace = T.SRGBColorSpace;
    this.scene = new T.Scene();
    this.camera = new T.OrthographicCamera(0, WIDTH, HEIGHT, 0, .01, 10);
    this.camera.position.z = 5;
    const geometry = new T.PlaneGeometry(SIZE.x * SCALE, SIZE.y * SCALE);
    geometry.translate((SIZE.x / 2 - PIVOT.x) * SCALE, (PIVOT.y - SIZE.y / 2) * SCALE, 0);
    const material = new T.ShaderMaterial({ vertexShader, fragmentShader, transparent: true,
      depthWrite: false, toneMapped: false, uniforms: {
        openPhoto: { value: open }, handPlate: { value: plate }, pose: { value: new T.Vector3() },
        lowerDepth: { value: new T.Vector3() },
      } });
    this.mesh = new T.Mesh(geometry, material);
    this.scene.add(this.mesh);
    this.tipProjection = new T.Vector3();
    this.shaftProjection = new T.Vector3();
    this.strength = 0;
  }

  show(world, sceneCamera, dt) {
    const work = T.MathUtils.smoothstep(world.pressure, .07, GRIP) * (world.held.length ? 1.38 : 1);
    this.strength += T.MathUtils.clamp(work - this.strength, -dt * 9, dt * 9);
    const phase = world.time * Math.PI * 2;
    const dy = (Math.sin(9.3 * phase + .7) * .84 + Math.sin(6.6 * phase) * .29) * this.strength;
    const tip = this.tipProjection.copy(world.tip).project(sceneCamera);
    const shaft = this.shaftProjection.copy(world.tip).add(JAW).project(sceneCamera);
    this.mesh.position.set((tip.x + 1) * WIDTH / 2 + (PIVOT.x - BITE.x) * SCALE,
      (tip.y + 1) * HEIGHT / 2 - (PIVOT.y - BITE.y) * SCALE - dy, 0);
    this.mesh.rotation.z = -(Math.sin(8.8 * phase) + Math.sin(12.1 * phase + .8) * .31) * .0051 * this.strength;
    const frame = value => Math.round(T.MathUtils.clamp(value / GRIP, 0, 1) * LAST);
    const { pose, lowerDepth } = this.mesh.material.uniforms;
    pose.value.set(frame(world.index) / LAST,
      frame(world.thumb) / LAST, frame(world.pressure) / LAST);
    lowerDepth.value.set((tip.z + 1) / 2, (shaft.z + 1) / 2, (shaft.x - tip.x) * WIDTH / (2 * SCALE));
  }
}
