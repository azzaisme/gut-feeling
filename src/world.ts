import {cradleGrowth,patchSize,neighbourSize,sprout} from './recovery'
import {cheer} from './cheer'
import {lightDistrict,channel} from './light'
import {resident} from './resident'
import {circulation} from './circulation'
import {defs} from './sim'
import {film,filmSize,cradleLight,cradleGrowthLight} from './optics'
import {districtArt,habitat} from './habitat'
import {garden} from './garden'
import {T,group,curve,orb,ring,lathe,solid,bake,leaf,glow,glass,range,pick,rand,shade,mesh,texture,face,TAU,v,sky,clock,heal,rgb} from './art'
const walkLimit=11.34
const clearance=n=>defs[n.kind].r+.29
const inside=(x,z,n,r)=> (x-n.x)**2+(z-n.z)**2 < r*r-1e-9

// Stride normally steps <7 cm. Keep the same guarantee for buffered inputs.
// Check the final position against *all* neighbours, including the outer bank.
export function walkFactory(player,nodes,dx,dz){
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.08))
 for(let j=0;j<steps;j++){
  const tx=player.x+dx/steps,tz=player.z+dz/steps
  let x=tx,z=tz
  function clear(x,z){
   return x*x+z*z<=walkLimit**2+1e-9&&!nodes.some(n=>inside(x,z,n,clearance(n)))
  }
  if(clear(x,z)){player.x=x;player.z=z;continue}
  for(const n of nodes){
   const r=clearance(n)
   if(!inside(x,z,n,r))continue
   const d=Math.hypot(x-n.x,z-n.z)
   x=n.x+r*(d?(x-n.x)/d:1)
   z=n.z+r*(d?(z-n.z)/d:0)
  }
  const k=Math.min(1,walkLimit/(Math.hypot(x,z)||1))
  x*=k;z*=k
  if(clear(x,z)){player.x=x;player.z=z;continue}

  // Overlapping clearances at a narrow gap. Move to the nearest exposed
  // circle intersection instead of oscillating between two colliders.
  const safe=clear(player.x,player.z)
  let best=safe?(player.x-tx)**2+(player.z-tz)**2:Infinity
  const near=nodes.filter(n=>inside(tx,tz,n,clearance(n)+(safe ? .16 : 4)))
  const bank={x:0,z:0}
  near.push(bank)
  for(let i=0;i<near.length-1;i++){
   const a=near[i],r=clearance(a)
   for(let j=i+1;j<near.length;j++){
    const b=near[j],s=b===bank?walkLimit:clearance(b)
    const ux=b.x-a.x,uz=b.z-a.z,d=Math.hypot(ux,uz)
    if(!d||d>r+s||d<Math.abs(r-s))continue
    const u=(r*r-s*s+d*d)/(2*d*d),h=Math.sqrt(Math.max(0,r*r/(d*d)-u*u))
    for(const sign of [-1,1]){
     x=a.x+u*ux+sign*h*uz;z=a.z+u*uz-sign*h*ux
     const distance=(x-tx)**2+(z-tz)**2
     if(distance<best&&clear(x,z)){player.x=x;player.z=z;best=distance}
    }
   }
  }
 }
}
function terrain(scene){
 const tex=texture(512,(ctx,s)=>{
  let data=ctx.createImageData(s,s),d=data.data
  function noise(n){
   let a=Float32Array.from({length:n*n},()=>rand())
   return (x,y)=>{
    let X=x*n/s,Y=y*n/s,i=Math.floor(X),j=Math.floor(Y),u=X-i,w=Y-j,p=(i+1)%n,q=((j+1)%n)*n;j*=n;u=u*u*(3-2*u);w=w*w*(3-2*w)
    return (a[i+j]*(1-u)+a[p+j]*u)*(1-w)+(a[i+q]*(1-u)+a[p+q]*u)*w
   }
  }
  const scales=[4,8,16,32,64,128,256].map(noise)
  for(let y=0;y<s;y++)for(let x=0;x<s;x++){
   let i=(x+s*y)*4,f=0
   for(let j=0;j<7;j++)f+=scales[j](x,y)*[.28,.22,.16,.14,.1,.06,.04][j]
   d[i]=f*255;d[i+1]=scales[3](x,y)*165+scales[4](x,y)*90;d[i+2]=rand()*255;d[i+3]=255
  }
  ctx.putImageData(data,0,0)
 })
 tex.colorSpace=T.NoColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping
 let landMat=new T.ShaderMaterial({uniforms:{channel,filmMap:film,filmSize,habitat,tex:{value:tex},sky,heal,time:clock},vertexShader:`
 varying vec3 wp;
 void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,fragmentShader:`
 varying vec3 wp;
 uniform sampler2D tex,sky,filmMap;
 uniform vec2 filmSize;
 uniform float time,heal;
 uniform vec4 habitat,channel;
 void main(){
 vec2 p=wp.xz;
 vec3 dirt=texture2D(tex,p*.112).rgb;
 vec3 micro=texture2D(tex,p*.47).rgb;
 vec3 eye=normalize(cameraPosition-wp);
 float r=length(p);
 float beach=abs(p.x+5.95+1.32*sin(.56*p.y+.9)+.62*sin(.8*p.y+1.6)+.71*sin(.16*p.y))-.433-.39*dirt.r;
 float run=p.x+.32+.195*p.y-.42*sin(1.24*p.y);
 float creek=abs(run)-(.227+.181*dirt.r+.049*sin(3.*p.y));
 float edge=min(min(11.93-r,beach),creek);
 float h=dirt.r*.09+micro.r*.027+dirt.g*.018+.018*sin(32.*edge)*exp(-abs(edge)*6.);
 vec3 dx=dFdx(vec3(p.x,h,p.y)),dy=dFdy(vec3(p.x,h,p.y));
 vec3 n=normalize(cross(dx,dy));
 float gloss=pow(max(dot(n,normalize(eye+normalize(vec3(.46,.52,-.91)))),0.),45.);
 vec3 rock=mix(vec3(.45,.117,.253),vec3(1.,.623,.525),smoothstep(.09,.89,dirt.r+.1*micro.r-.06));
 rock+=vec3(.133,.084,.033)*smoothstep(.44,.67,texture2D(tex,p*.052).r);
 rock+=vec3(.068,.129,.06)*heal;
 float shallow=smoothstep(.0,.48,edge);
 rock*=.63+.37*shallow;
 rock+=vec3(.235,.119,.081)*exp(-pow(abs(edge-.092)*11.,2.));
 rock-=vec3(.12,.079,.055)*exp(-pow(abs(edge-.227)*13.,2.));
 rock+=vec3(.94,.7,.45)*(.56*gloss+.13*pow(dirt.g,6.)+.29*pow(micro.g,8.));
 rock+=.22*pow(micro.b,12.);
 rock+=vec3(.22,.145,.083)*(1.-smoothstep(.025,.078,abs(edge-.071)));
 rock+=vec3(.24,.163,.06)*(1.-smoothstep(.4,3.22,length(p-vec2(-2.25,.1))));
 rock+=vec3(.04,.181,.094)*(1.-smoothstep(.4,2.62,length(p-vec2(3.47,-.98))));
 float river=1.-smoothstep(-.09,.018,edge);
 vec2 tc=p*.216+vec2(sin(time*.7+p.y*1.16)*.037,time*.059);
 float wave=texture2D(tex,tc).g+texture2D(tex,p*.395-tc*.73).r;
 vec3 water=mix(vec3(.054,.363,.496),vec3(.45,.965,.855),wave*.68+.21*sin(2.*p.y));
 water+=vec3(.57,.69,.59)*(pow(1.-abs(wave-1.192)*.66,13.)*.56+smoothstep(1.45,1.675,wave)+.57*pow(1.-eye.y,5.));
 water+=vec3(.48,.58,.4)*smoothstep(-.215,.0,edge);
 vec2 st=vec2(run,p.y+time*.47);
 float ripple=sin(13.*st.y+sin(st.x*24.+time)+wave*6.);
 water=mix(vec3(.012,.29,.39),vec3(.25,.91,.84),smoothstep(.26,1.53,wave+.16*ripple));
 water+=vec3(.73,.93,.93)*pow(max(0.,1.-abs(wave-1.13)*2.),9.);
 water+=vec3(.72,.68,.51)*(smoothstep(-.155,.021,edge)+pow(max(0.,ripple),21.)*.47);
 water+=vec3(.09,.16,.05)*heal;
 vec3 refl=reflect(-eye,normalize(mix(vec3(0.,1.,0.),n,.46)));
 vec3 env=texture2D(sky,vec2(.49+refl.x*.48,.34+.55*refl.y)).rgb;
 float film=smoothstep(.29,.56,dirt.r+.14*micro.g);
 rock*=vec3(.82,.73,.85);
 rock+=env*env*(.13+.36*film)*(.58+.47*(1.-eye.y));
 rock+=vec3(1.,.91,.73)*(.44*pow(max(0.,dot(refl,normalize(vec3(-.39,.42,-.83)))),85.)+.64*pow(max(0.,dot(refl,normalize(vec3(.39,.54,-.83)))),173.));
 // Subdermal branching capillaries carry a soft travelling beat.
 vec2 tissueP=p+vec2(dirt.g,dirt.r)*.15;
 float a=atan(tissueP.y,tissueP.x);
 float rr=length(tissueP);
 float bend=a*9.+.85*sin(rr*1.45+a*3.)+.29*sin(rr*3.41-a*4.);
 float vein=abs(sin(bend))*rr*.12;
 float twig=abs(sin(bend*2.+rr*1.71))*rr*.063;
 float blood=exp(-vein*11.)+.59*exp(-twig*24.)*exp(-vein*3.2);
 float beat=pow(.5+.5*sin(rr*1.41-time*3.9),8.);
 vec3 vital=mix(vec3(.94,.16,.24),vec3(.12,1.,.69),smoothstep(.42,.88,habitat.y));
 rock*=1.-.26*blood;
 rock+=vital*(.13+.51*beat)*blood;
 vec3 tissueTone=habitat.x<.5?vec3(1.,.94,.87):habitat.x<1.5?vec3(.74,1.06,.94):habitat.x<2.5?vec3(.89,.74,1.16):vec3(1.,.72,.91);
 rock*=mix(tissueTone,vec3(.55,.31,.57),habitat.w*.6);
 vec3 glaze=vec3(.59,.94,.93)+.19*cos(vec3(.2,2.,4.)+dirt.g*8.+wave*3.);
 rock+=glaze*habitat.z*smoothstep(.36,.68,dirt.r)*(.24+.59*gloss);
 water*=mix(tissueTone,vec3(.93,1.,.91),habitat.y);
 // The membrane has a rough lower layer and a thinner, sharper wet coat.
 float stream=dot(water,vec3(.23,.65,.12));
 water=mix(water,channel.rgb*(.26+1.14*stream)+.29*pow(max(0.,stream),3.),channel.w);
 rock*=mix(vec3(1.),vec3(.64)+.4*channel.rgb,channel.w*.79);
 vec3 outcol=mix(rock*vec3(.87,.84,.94),water,river);
 if(filmSize.x>0.){
  vec2 uv=gl_FragCoord.xy/filmSize;
  uv.y=1.-uv.y;
  float wet=mix(.21+.79*film,1.,river);
  vec2 shift=vec2(micro.g-.5,dirt.g-.5)*vec2(.013,.034)+n.xz*.018;
  shift.y+=river*ripple*.009;
  uv+=shift*(1.-.43*wet);
  vec2 blur=vec2(.002,.006)*(1.45-wet);
  vec4 image=texture2D(filmMap,uv)*.4;
  image+=.15*(texture2D(filmMap,uv+blur)+texture2D(filmMap,uv-blur)+texture2D(filmMap,uv+vec2(-blur.x,blur.y))+texture2D(filmMap,uv+vec2(blur.x,-blur.y)));
  float strength=(.23+.54*pow(1.-max(0.,eye.y),3.))*wet;
  strength*=smoothstep(0.,.045,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
  outcol=outcol*(1.-strength*image.a)+strength*image.rgb*vec3(1.,.94,.89);
 }
 outcol=mix(outcol,vec3(1.,.59,.6),.59*smoothstep(6.,31.,length(wp-cameraPosition)));
 gl_FragColor=vec4(outcol,1.);
 }`})
 mesh(scene,new T.PlaneGeometry(46,46),landMat).rotation.x=-Math.PI/2
 let bg=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{sky},vertexShader:`
 varying vec3 ray;
 void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`
 varying vec3 ray;uniform sampler2D sky;
 void main(){
 vec3 d=normalize(ray);
 float u=atan(d.x,-d.z)*.63661977+.53;
 float vv=.281+asin(d.y)*1.255;
 vec3 c=texture2D(sky,vec2(1.-abs(mod(u,2.)-1.),1.-abs(mod(vv,2.)-1.))).rgb;
 c=mix(c,vec3(.46,.17,.282),smoothstep(.93,1.88,vv)*.88);
 gl_FragColor=vec4(c,1.);
 }`})
 let back=mesh(scene,new T.SphereGeometry(47,48,24),bg);back.renderOrder=-10
}
const pink=[0xff806e,0xcf4162,0xeb6274,0xe06785,0xe54367,0xfe997e]
const candy=[0x79f5d1,0x43d8bc,0xffdc58,0xfd98bd,0xc796ff,0xa7e560]
function field(g,x,y,z,size,main=0,rich=false){
 let p=group(g,x,y,z);p.scale.setScalar(size)
 const cols=[[0x3c9870,0xa8d559,0xf9cc55],[0x8a448b,0xcd64c7,0xf48fb4],[0x308881,0x4ad9b9,0xabe361],[0x9e5631,0xf69945,0xffec76]][main]
 orb(p,cols[0],0,0,0,.92,.27,.742,0,10)
 for(let j=0;j<(rich?46:17);j++){
  let a=j*2.4,r=Math.sqrt(rand()),b=range(.073,.206),h=b*range(.8,2.52),q=orb(p,pick(cols),Math.sin(a)*r,.202*(1-r*r)+h*.22,Math.cos(a)*r*.74,b,h,b,.092,rich?9:6);q.rotation.z=-Math.sin(a)*r*.71
 }
 if(rich)for(let j=0;j<11;j++){
  let a=j*2.4,h=range(.3,.9),x=.88*Math.sin(a),z=.6*Math.cos(a)
  if(j%2)leaf(p,cols[1],x*.66,0,z*.68,h,.119,range(.4,1.1),a)
  else {
   curve(p,0xffd2a2,[[x*.54,.11,z*.53],[x*.72,h*.84,z*.73],[x,h,z]],.014,.09,6,4)
   orb(p,j%4?0xffe897:0xffa5b1,x,h,z,.057,.082,.057,.68,8)
  }
 }
}
function friend(g,x,y,z,r,col,i,angle){
 const a=group(g,x,y,z);a.rotation.y=angle;a.rotation.z=Math.sin(i*7.55)*.276
 let h=r*range(1.15,1.6)
 orb(a,col,0,h,0,r,h,r,.191,18);face(a,0,h*1.19,r*.979,r,i%5===4)
 for(let s of [-1,1]){
  orb(a,col,s*r*.91,h*.86,0,r*.268,r*.178,r*.263,.13,10).rotation.z=s*.32
  orb(a,col,s*r*.47,r*.138,r*.3,r*.342,r*.23,r*.413,0,10)
 }
 for(let j=0;j<2;j++){
  let k=j?1:-1
  orb(a,col,r*.287*k,h*1.958,.01,r*.154,r*.374,r*.169,.23,10).rotation.z=-.56*k
 }
}
export function world(scene){
 terrain(scene)
 const banks=[]
 const flow=circulation(scene),grow=garden(scene),district=districtArt(scene)
 // Segmented banks, giant villi and near-ground flora
 for(let i=0;i<22;i++){
  let g=group(scene);let q=group(g),ang=i*TAU/22
  q.rotation.y=ang
  let h=range(.52,1.29)
  orb(q,pick(pink),0,-.41,14.94,3.36,h,2.95,.04,18)
  for(let j=0;j<9;j++){
   let x=range(-2.2,2.2),z=range(12.81,16.6),y=range(.36,1.07)
   orb(q,pick(pink),x,-.09,z,1.32,y,1.196,.081,12)
   field(q,x,y-.13,z,range(.48,1.22),j%4)
  }
  for(let j=0;j<6;j++){
   let a=group(q,range(-2.2,2.2),.05,range(13.9,18.6))
   let factor=ang>2.46&&ang<3.91?.395:1.07
   let len=range(1.74,6.89)*factor,r=range(.35,.894)*Math.sqrt(factor),c=pick(pink)
   a.rotation.z=range(-.24,.24)
   orb(a,c,0,len*.38,0,r,len*.65,r,.054,14)
   for(let l=0;l<15;l++){
    let t=range(.15,.959),u=l*2.433,b=r*Math.sqrt(1-((t-.38)/.65)**2)
    orb(a,l%3?c:0xffa58e,b*.978*Math.sin(u),len*t,b*.978*Math.cos(u),.077,.086,.068,.11,6)
   }
  }
  for(let j=0;j<5;j++)field(q,range(-1.8,1.8),.017,range(11.3,12.88),range(.408,1.04),j%4,j===2)
  bake(g);banks.push(g)
 }
 const beds=[]
 let clusters=[[-3.47,3.82,1.03,2],[-2.51,4.09,.65,1],[-5.9,2.34,1.14,0],[-5.41,1.69,.71,1],[-7.49,.244,.79,3],[5.54,2.13,1.24,1],[6.1,1.676,1.28,2],[4.949,1.999,.94,0],[4.5,1.645,.53,3],[5.84,-.81,.72,0],[1.75,-5.1,1.211,1],[-3.474,-4.439,1.29,0],[.29,-6.87,.89,2],[6.54,7.25,.94,2],[-1.26,10.74,1.21,1],[-6.28,8.221,1.67,0],[8.53,-5.71,1,2]]
 for(let [x,z,s,t] of clusters){
  let a=group(scene,x,0,z)
  shade(a,0,0,s*2.9,s*2,.82);field(a,0,0,0,s,t,true)
  bake(a);beds.push({a,s})
 }
 let friends=[]
 for(let [x,z,h,r,c,i] of [[-2.56,3.587,.23,.298,0x58f4d4,0],[-3.27,3.174,.25,.349,0x74ddf1,1],[-2.03,3.992,.11,.199,0xffcd50,2],[4.7,1.29,.19,.362,0xd983ff,3],[4.096,1.344,.126,.243,0xf9bd48,4],[4.58,1.9,.201,.288,0x71eddd,5],[-5.422,1.286,.16,.26,0xff8877,6],[.96,-4.701,.06,.325,0x82dad9,7],[1.66,-5.427,.15,.368,0x98fa69,8],[4,9.6,0,.53,0xec89cd,9],[-4,9.24,0,.46,0x58f5cb,10]]){
  let a=group(scene,x,h,z)
  // Preserve the seeded height sequence used by the rest of the biome.
  const animate=resident(a,r,r*range(1.15,1.6),c,i)
  a.name='flora-friend';friends.push({a,r,h,animate})
 }
 let grit=group(scene)
 for(let i=0;i<390;i++){
   let a=range(0,TAU),r=range(1,12.6),b=range(.011,.049)
   orb(grit,pick([0xf67b68,0xffb088,0xf68e9a,0xffc789]),r*Math.sin(a),-.003,r*Math.cos(a),b,b*.64,b*.78,.17,6)
 }
 bake(grit)
 const pos=new Float32Array(900*3),sizes=new Float32Array(900)
 for(let i=0;i<900;i++){pos[i*3]=range(-14,14);pos[i*3+1]=range(0,9);pos[i*3+2]=range(-14,14);sizes[i]=range(.4,2.15)}
 let points=new T.BufferGeometry();points.setAttribute('position',new T.BufferAttribute(pos,3));points.setAttribute('size',new T.BufferAttribute(sizes,1))
 let dust=new T.Points(points,new T.ShaderMaterial({uniforms:{time:clock},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
 vertexShader:`attribute float size;uniform float time;varying float light;
 void main(){vec3 p=position;p.x+=.27*sin(time*.61+p.z);p.y=mod(p.y+time*.081*size,9.);
 vec4 mv=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*mv;gl_PointSize=clamp(32.*size/-mv.z,1.,19.);
 light=(.7+.28*sin(time*1.56+position.z*22.))*smoothstep(.62,3.,-mv.z);}`,
 fragmentShader:`varying float light;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(1.,.88,.51,light*((1.-smoothstep(0.,.41,d))+.42*pow(max(0.,1.-d),2.)));}`}))
 scene.add(dust)
 const newPlants=[]
 for(let i=0;i<12;i++){
  let x=Math.cos(i*2.4)*9.25,z=Math.sin(i*2.4)*9.25
  let n=group(scene,x,0,z)
  field(n,.36,0,-.32,.79,i%4,true);friend(n,0,.14,0,.31,candy[i%candy.length],i,0);bake(n)
  glow(n,0,.4,0,0x71ff9a,2,.21);newPlants.push(n)
 }
 let previousTime
 return (t,player,state,still=false,heartbeat=undefined,zones=undefined,growth=cradleGrowth(state))=>{
 flow(t,state,still,heartbeat)
 const dt=previousTime===undefined ? 0 : Math.max(0,Math.min(.1,t-previousTime))
 previousTime=t
 // Clear the approach to the passage without changing the seeded flora elsewhere.
 lightDistrict(state)
 cradleLight.value=state.index===0?1:0
 for(let i=10;i<=12;i++)banks[i].visible=state.index===0&&i!==11
 cradleGrowthLight.value=growth
 for(const bank of banks)bank.scale.y=.14+.86*growth
 points.setDrawRange(0,Math.round(900*(.045+.955*growth)))
 district(t,state,still,zones,growth)
 grow(state,t,heal.value,growth)
 for(let j=0;j<12;j++){
  let n=newPlants[j]
  const size=state.index===0?sprout(growth,.08+j*.065):Number((state.recovery-48)*.26>j)
  n.visible=size>.01&&!state.nodes.some(q=>Math.hypot(q.x-n.position.x,q.z-n.position.z)<defs[q.kind].r+1.14)
  if(n.visible){
   n.rotation.y=Math.atan2(player.x-n.position.x,player.z-n.position.z)
   n.userData.size=state.index===0?size:Math.min(1,(n.userData.size||.01)+dt*1.62)
   n.scale.setScalar(n.userData.size*(1+.026*Math.sin(t*3+j)))
  }else n.userData.size=0
 }
 for(const [i,{a,s}] of beds.entries()){
  const size=patchSize(growth,i)
  a.scale.x=a.scale.z=size
  // Flatten the moss under new foundations while preserving the surrounding bed.
  let scale=1
  for(const q of state.nodes)scale=Math.min(scale,(Math.hypot(q.x-a.position.x,q.z-a.position.z)-defs[q.kind].r)/s)
  a.visible=size>.01&&scale>.1
  if(a.visible){
   const near=Math.max(0,1-Math.hypot(player.x-a.position.x,player.z-a.position.z)/(1.2*s))
   const wave=still?0:.045*Math.sin(a.position.z*.65-t*1.6)
   a.scale.y=size*scale*(1+wave-.54*near*near)
  }
 }
 for(const [i,{a,r,h,animate}] of friends.entries()){
  const size=neighbourSize(growth,i)
  // Let the smaller neighbours retreat when their perch is built over.
  a.visible=size>.01&&!state.nodes.some(q=>Math.hypot(q.x-a.position.x,q.z-a.position.z)<defs[q.kind].r+r*1.25)
  if(!a.visible)continue
  // Keep feet on the supporting bed as it retracts. Never lift a neighbour
  // above its authored perch, even with several overlapping beds.
  let height=0
  for(const {a:bed,s} of beds){
   if(!bed.visible)continue
   const u=(a.position.x-bed.position.x)/(.92*s*bed.scale.x),w=(a.position.z-bed.position.z)/(.742*s*bed.scale.z)
   const depth=1-u*u-w*w
   if(depth>0)height=Math.max(height,.27*s*Math.sqrt(depth)*bed.scale.y)
  }
  a.position.y=Math.min(h,height)
  animate(t,dt,player.x-a.position.x,player.z-a.position.z,still,cheer(state,a.position.x,a.position.z,t,still),growth)
  a.scale.x=a.scale.z=size
  a.scale.y*=size
 }}
}
export {field,friend}
