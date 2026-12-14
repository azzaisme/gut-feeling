import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {T,v,group,mesh,rgb,TAU,perfusion} from './art'

// Span, rise, skew, number of branches, transmitted light. Keep the central
// window open for the district vista and root both ends beyond the walk ring.
const arches=[
 [15,10,1,3,0xff7564],[14,14,-3,5,0xffac6a],[16,9,2,2,0xff6682],[15,12,-1,4,0xbe85ff],
 [13,11,2,5,0xffbd57],[17,9,-1,4,0x55ffe1],[14,10,-2,3,0xff795e],[13,15,1,5,0xe891ff],
 [16,13,3,5,0xaadfff],[15,11,-3,2,0xff93b4],[17,10,1,4,0xbcff5c],[14,12,0,3,0xffe09a]
]
export function circulation(scene){
 const root=group(scene),wall=new T.ShaderMaterial({
  transparent:true,depthWrite:false,uniforms:{tint:{value:rgb(0xff7564)},pulse:perfusion},
  vertexShader:`
  varying vec3 n,p;varying vec2 st;
  void main(){st=uv;n=normalMatrix*normal;vec4 eye=modelViewMatrix*vec4(position,1.);p=eye.xyz;gl_Position=projectionMatrix*eye;}`,
  fragmentShader:`
  varying vec3 n,p;varying vec2 st;uniform vec3 tint;uniform float pulse;
  void main(){
   vec3 N=normalize(n),V=normalize(-p);
   float rim=pow(1.-abs(dot(N,V)),2.);
   float seam=pow(.5+.5*cos(50.265*st.y+3.*sin(21.*st.x)),8.);
   float spec=pow(max(0.,dot(reflect(-V,N),normalize(vec3(-.6,.7,.4)))),24.);
   vec3 c=mix(vec3(.43,.025,.14),tint,.34+.24*N.y+.35*rim+.22*pulse);
   gl_FragColor=vec4(c+vec3(1.,.74,.52)*(spec+.35*rim+.14*seam),.53+.31*rim+.12*seam);
  }`
 })
 const shell=mesh(root,new T.BufferGeometry(),wall)
 const disc=new T.SphereGeometry(1,12,8),pos=disc.attributes.position
 for(let i=0;i<pos.count;i++){
  const y=pos.getY(i)
  pos.setY(i,y*(.83-.65*y*y))
 }
 disc.computeVertexNormals()
 const cells=new T.InstancedMesh(disc,new T.ShaderMaterial({
  vertexShader:`varying vec3 n;
  void main(){n=normalMatrix*mat3(instanceMatrix)*normal;
   gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 n;
  void main(){vec3 N=normalize(n);
   float sun=max(0.,dot(N,normalize(vec3(-.35,.76,.58))));
   gl_FragColor=vec4(vec3(.45,.024,.085)+vec3(.55,.18,.08)*sun+vec3(.84,.54,.32)*pow(sun,15.),1.);}`
 }),100)
 root.add(cells);cells.frustumCulled=false
 const dye=new T.Color(),transform=new T.Object3D(),point=v()
 let index=-1,paths=[],phase=0,last=0
 function rebuild(id){
  index=id
  const [span,rise,skew,count,color]=arches[id]||arches[0]
  dye.copy(rgb(color))
  paths=[]
  const tubes=[]
  for(let j=0;j<count;j++){
   const side=j%2?-1:1,x=skew+side*j*1.6,z=-9+j*4.2,h=rise+j*.7
   const curve=new T.CatmullRomCurve3([
    v(-span,0,z-3),v(-span+.6,h*.48,z),v(-9,h*.78,z+side*2),
    v(x,h,z-1),v(10,h*.72,z+2),v(span,h*.43,z),v(span,0,z-3)])
   const radius=j===0?.68:.28+.09*(j%3)
   tubes.push(new T.TubeGeometry(curve,72,radius,14,false))
   paths.push({curve,radius,side})
  }
  shell.geometry.dispose();shell.geometry=mergeGeometries(tubes)
  for(const tube of tubes)tube.dispose()
  cells.count=count*20
 }
 return (t,state,still,heartbeat)=>{
  if(index!==state.index)rebuild(state.index)
  const dt=Math.min(.1,Math.max(0,t-last));last=t
  if(!still)phase+=dt*(1+.012*Math.min(60,state.pressure||0))
  const cycle=heartbeat??phase%.82
  perfusion.value=still?0:Math.exp(-cycle*14)+.52*Math.exp(-Math.abs(cycle-.2)*21)
  root.scale.y=1+.022*Math.sin(phase*1.13)+.009*perfusion.value
  wall.uniforms.tint.value.setScalar(.25+.006*Math.min(100,state.recovery??35))
    .lerp(dye,.72)
  let i=0
  for(const {curve,radius,side} of paths){
   for(let k=0;k<20;k++){
    const u=(k*.05+phase*.052+.008*Math.sin(phase*3+k))%1
    curve.getPointAt(side>0?u:1-u,point)
    transform.position.copy(point)
    transform.rotation.set(k+phase,TAU*u,phase*.6+k)
    transform.scale.setScalar(radius*(.61+.15*Math.sin(k*13)))
    transform.updateMatrix();cells.setMatrixAt(i++,transform.matrix)
   }
  }
  cells.instanceMatrix.needsUpdate=true
 }
}
