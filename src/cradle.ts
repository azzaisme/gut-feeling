import {T,TAU,group,orb,curve,bake,mesh,perfusion} from './art'

// The lamp is one continuous fluted surface from the bank to the nectar tip.
// Its ribs rotate through the neck and separate into translucent seed chambers.
function lampGeometry(){
 const geo=new T.PlaneGeometry(1,1,64,40),{position:p,uv}=geo.attributes
 for(let i=0;i<p.count;i++){
  const u=uv.getX(i),t=uv.getY(i),a=u*TAU+.58*Math.sin(4*t)
  const seam=Math.cos(8*u*TAU)
  const bulb=Math.sin(Math.PI*Math.max(0,(t-.54)/.46))**.8
  const neck=.31+.91*Math.exp(-11*t)+.18*Math.exp(-180*(t-.51)**2)
  const r=(neck+bulb*.86)*(1+.11*seam)*Math.min(1,20*(1-t))
  p.setXYZ(i,Math.cos(a)*r+.47*Math.sin(4.8*t),t*7+.074*seam*bulb,-Math.sin(a)*r-.58*t*t)
 }
 geo.computeVertexNormals()
 return geo
}
function lampMaterial(uniforms){
 return new T.ShaderMaterial({uniforms,
  vertexShader:`
  varying vec2 st;varying vec3 N,V;
  void main(){
   st=uv;N=normalMatrix*normal;
   vec4 p=modelViewMatrix*vec4(position,1.);
   V=-p.xyz;gl_Position=projectionMatrix*p;
  }`,
  fragmentShader:`
  uniform float vitality,pulse;
  varying vec2 st;varying vec3 N,V;
  void main(){
   vec3 n=normalize(N),v=normalize(V),l=normalize(vec3(-.37,.77,.5));
   float a=st.x*50.26548,h=st.y;
   float head=smoothstep(.51,.67,h);
   float ribs=pow(.5+.5*cos(a),.64);
   float filament=pow(.5+.5*cos(a+3.14159),9.);
   float ring=pow(.5+.5*cos(186.*h+2.*sin(a)),8.);
   float glow=sin(3.14159*clamp((h-.54)/.46,0.,1.))*ribs;
   float edge=pow(1.-abs(dot(n,v)),2.);
   vec3 base=mix(vec3(.21,.045,.19),vec3(.69,.175,.31),ribs*.63+.32*h);
   base=mix(base,vec3(.084,.49,.48),vitality*.67*(1.-head));
   base*=.65+.39*dot(l,n)+.12*ring;
   vec3 nectar=mix(vec3(.6,.125,.13),vec3(1.,.69,.17),glow);
   nectar+=vec3(.27,.31,.23)*glow*(vitality+.31*pulse);
   vec3 c=mix(base,nectar,head);
   c+=vec3(.96,.78,.54)*(.22*filament+.34*edge+.7*pow(max(dot(n,normalize(l+v)),0.),62.));
   float dust=sin(st.x*301.59+sin(104.*h))*sin(h*137.+2.*sin(a));
   c+=vec3(.1,.073,.048)*dust*glow;
   float caustic=pow(.5+.5*cos(5.*a+13.*h),8.)*glow;
   c+=vec3(.25,.32,.29)*caustic;
   gl_FragColor=vec4(c,1.);
  }`})
}
export function nurseryLights(){
 const uniforms={vitality:{value:0},pulse:perfusion,tide:{value:0}}
 const bulb=lampGeometry(),material=lampMaterial(uniforms)
 function grow(parent,j){
  const g=group(parent),frill=group(g)
  g.name='cradle-lamp'
  const height=[1,1.12,.82,1.31,.95,1,1,1.38,1.04,.93,1.27,1][j]
  const body=mesh(g,bulb,material)
  body.scale.set(1+.17*Math.sin(j*2.7),height,1)
  if(j%3===1){
   const side=mesh(g,bulb,material,.29,.09,0)
   side.scale.set(.54,height*.69,.53)
   side.rotation.z=-.37
  }
  // Branches embrace the seed capsule. The side facing the path is open.
  for(let k=0;k<7;k++){
   const a=(k-3)*.81,arm=group(frill)
   arm.rotation.y=a
   const h=height*(5.23+1.28*(.5+.5*Math.cos(k*3.45+j)))
   const points=[[0,3.1*height,.26],[0,3.87*height,.68],[.12,4.56*height,1.18],
    [.21,h-.36,1.46],[.29,h,1.62]]
   curve(arm,k%2?0x287a81:0x417384,points,t=>.021+.27*(1-t)**.7,.06,20,8)
   curve(arm,0x82e4c6,points.map(([x,y,z],i)=>[x,y,z+.22*(1-i/4)]),.032,.36,20,6)
   orb(arm,0xffda8b,.29,h,1.62,.085,.165,.085,.83,10)
  }
  bake(frill)
  return g
 }
 function passage(parent){
  // Build the tunnel on the far side of the arch. Each ring follows a
  // curved centre line so a side approach reveals the depth of the folds.
  const tube=new T.PlaneGeometry(1,1,80,72),{position:p,uv}=tube.attributes
  for(let i=0;i<p.count;i++){
   const t=uv.getY(i),a=uv.getX(i)*TAU
   const r=(5.08-4.7*t)*Math.min(1,(1-t)*18)*(1+.08*Math.cos(9*a+t*4)+.066*Math.cos(9*TAU*t+1.4*Math.sin(a*3)))
   p.setXYZ(i,Math.cos(a)*r+3*t*t,1.2+Math.sin(a)*r*1.12+2.4*t,-13.25-t*14)
  }
  tube.computeVertexNormals()
  const skin=new T.ShaderMaterial({side:T.DoubleSide,uniforms,
   vertexShader:`
   varying vec2 st;varying vec3 N,V;
   uniform float tide;
   void main(){
    st=uv;N=normalMatrix*normal;
    vec3 pos=position+normal*.086*sin(uv.y*21.-tide)*sin(uv.y*3.14159);
    vec4 p=modelViewMatrix*vec4(pos,1.);
    V=-p.xyz;gl_Position=projectionMatrix*p;
   }`,
   fragmentShader:`
   varying vec2 st;varying vec3 N,V;
   uniform float pulse,vitality,tide;
   void main(){
    float t=st.y,a=st.x*6.283185;
    float flutes=pow(.5+.5*cos(9.*a+4.*t),3.);
    float crest=pow(.5+.5*cos(56.5487*t+1.4*sin(3.*a)),6.);
    float wave=pow(.5+.5*cos(21.*t-tide),6.);
    vec3 n=normalize(N),v=normalize(V);
    float sheen=pow(abs(dot(n,v)),11.);
    vec3 wine=vec3(.235,.045,.18)+vec3(.27,.087,.08)*crest;
    vec3 nectar=mix(vec3(1.,.39,.09),vec3(1.,.82,.43),vitality);
    vec3 c=wine+nectar*(flutes*(.22+wave*.58)+.32*sheen+.16*crest*pulse);
    float rays=pow(.5+.5*cos(27.*a+10.*t),6.);
    c+=nectar*(.19*flutes+.17*rays)*smoothstep(.3,.8,t);
    c=mix(c,vec3(1.,.87,.57),smoothstep(.47,.99,t));
    gl_FragColor=vec4(c,1.);
   }`})
  const m=mesh(parent,tube,skin);m.name='amber-passage'
 }
 function update(t,life,still){
  uniforms.vitality.value=life
  uniforms.tide.value=still?0:t*1.86
 }
 return {grow,passage,update}
}

// The eight signal pearls sit just ahead of the arch. Each completed pair
// sends a chain of lights along the membrane between its two neighbours.
export function signalPearls(parent,sites){
 const geometry=new T.SphereGeometry(1,12,9)
 const pearl=new T.ShaderMaterial({
  vertexShader:`
   varying vec3 n,colourIn;
   void main(){
    n=normalMatrix*mat3(instanceMatrix)*normal;
    colourIn=instanceColor;
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec3 n,colourIn;
   void main(){
    vec3 N=normalize(n);
    float glint=max(0.,dot(N,normalize(vec3(-.38,.61,.76))));
    vec3 c=sqrt(colourIn)*(.58+.46*N.y+.24*N.z);
    c+=vec3(.92,.91,.83)*(pow(glint,38.)+.34*pow(1.-abs(N.z),2.));
    gl_FragColor=vec4(c,1.);
   }`
 })
 const beads=new T.InstancedMesh(geometry,pearl,8+4*11)
 beads.name='relay-pearls'
 beads.frustumCulled=false
 parent.add(beads)
 const pose=new T.Object3D(),ink=new T.Color()
 const palette=sites.map(site=>new T.Color(site.color))
 let count=0
 function place(index,size,colour){
  const a=.29+(index+.19*Math.floor(index/2))*.335
  pose.position.set(4.61*Math.cos(a),.15+6.06*Math.sin(a),-11.85)
  pose.scale.set(size,size*1.22,size)
  pose.rotation.z=a-Math.PI*.5
  pose.updateMatrix()
  beads.setMatrixAt(count,pose.matrix)
  beads.setColorAt(count++,colour)
 }
 return (zones,t,still)=>{
  count=0
  for(let i=0;i<8;i++){
   if(!zones?.[4+i]?.voyage?.relay)continue
   const linked=zones[4+(i^1)]?.voyage?.relay
   place(i,linked ? .26 : .18,palette[i])
   if(!linked||i%2)continue
   for(let j=1;j<12;j++){
    const u=j/12
    const signal=still ? .4 : Math.pow(.5+.5*Math.cos(TAU*(u-t*.73)),4)
    place(i+u,.063+.052*signal,ink.copy(palette[i]).lerp(palette[i+1],u))
   }
  }
  beads.visible=count>0
  beads.count=count
  if(count){
   beads.instanceMatrix.needsUpdate=true
   beads.instanceColor.needsUpdate=true
  }
 }
}
