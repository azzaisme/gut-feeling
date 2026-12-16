import {T,v,mesh,rgb} from './art'
import {defs,cap,live} from './sim'

// A preview and a built membrane share exactly the same route and socket placement.
export function membranePath(a,b,raised=false,lane=0){
 const A=v(a.x,defs[a.kind].height*.38,a.z),B=v(b.x,defs[b.kind].height*.4,b.z)
 const dir=B.clone().sub(A);dir.y=0;dir.normalize()
 A.addScaledVector(dir,defs[a.kind].r*.754);B.addScaledVector(dir,-defs[b.kind].r*.758)
 const span=A.distanceTo(B),cross=v(-dir.z,0,dir.x)
 const point=(t,y,bend)=>A.clone().lerp(B,t).setY(y).addScaledVector(cross,bend)
 // Take the flow down into the lining before it travels. A lifted line remains
 // a distinct arched overpass. Both variants retain the original port positions.
 const points=raised?[
  A,point(.15,A.y+.17,lane*.36),point(.34,2.68,lane*.8),
  point(.50,3.08,lane),point(.66,2.68,lane*.8),point(.85,B.y+.17,lane*.36),B
 ]:[
  A,point(.12,Math.max(.41,A.y*.83),lane*.25),point(.30,.365,lane*.86),
  point(.50,.325,lane),point(.70,.365,lane*.86),point(.88,Math.max(.41,B.y*.83),lane*.25),B
 ]
 const path=new T.CatmullRomCurve3(points)
 return {A,B,dir,path,span}
}

// Display state only: real production stays in transfer() and existing saves need no migration.
export function membraneState(s,a,b,l){
 if(l.rate>.001)return 'Flowing'
 if(!live(s,a)||!live(s,b))return 'Organism offline'
 if(cap(l.key,b)-b.inv[l.key]<.01)return 'Destination full'
 if(a.kind==='valve'&&(a.effective??a.limit)===0)return 'Valve closed'
 if(a.inv[l.key]<.01)return 'Waiting for '+l.key
 return 'Waiting for capacity'
}

// Section through the channel: underside, one wet lip, the shallow fluid
// bed, the opposite lip, and underside again. Last two channels mark lip/bed.
const section=[
 [-.27,-.15,0,0],[-.36,-.09,0,0],[-.42,.01,.16,0],[-.39,.12,.72,0],
 [-.32,.163,1,0],[-.265,.125,1,0],[-.231,.063,.73,.06],[-.184,.014,.37,.62],
 [-.118,-.014,.13,.92],[0,-.022,0,1],
 [.118,-.014,.13,.92],[.184,.014,.37,.62],[.231,.063,.73,.06],
 [.265,.125,1,0],[.32,.163,1,0],[.39,.12,.72,0],[.42,.01,.16,0],
 [.36,-.09,0,0],[.27,-.15,0,0],[0,-.189,0,0],[-.27,-.15,0,0]
]
export function membraneSkin(g,path,span,color){
 const segments=Math.min(112,Math.max(42,Math.ceil(span*12))),sides=section.length
 const folds=Math.max(4,Math.round(span*2.3))
 const positions=[],centres=[],uvs=[],masks=[],indices=[]
 const p=v(),tangent=v(),across=v(),up=v(),vertical=v(0,1,0)
 for(let i=0;i<=segments;i++){
  const u=i/segments
  path.getPointAt(u,p);path.getTangentAt(u,tangent)
  across.crossVectors(vertical,tangent).normalize()
  up.crossVectors(tangent,across).normalize()
  const envelope=Math.min(1,Math.sin(Math.PI*u)*5)
  const width=.47+.53*envelope
  const crest=.5+.5*Math.cos(folds*u*Math.PI*2)
  for(let j=0;j<sides;j++){
   const [x,y,rim,bed]=section[j]
   const side=x*(width+envelope*rim*.16*crest)
   const top=y*(.67+.33*envelope)+rim*crest*.026*envelope
   positions.push(p.x+across.x*side+up.x*top,p.y+across.y*side+up.y*top,p.z+across.z*side+up.z*top)
   centres.push(p.x,p.y,p.z);uvs.push(u,j/(sides-1));masks.push(rim,bed)
   if(i<segments&&j<sides-1){
    const n=i*sides+j
    indices.push(n,n+1,n+sides,n+1,n+sides+1,n+sides)
   }
  }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 geo.setAttribute('axis',new T.Float32BufferAttribute(centres,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
 geo.setAttribute('masks',new T.Float32BufferAttribute(masks,2))
 geo.setIndex(indices);geo.computeVertexNormals()
 geo.computeBoundingSphere();geo.boundingSphere.radius+=.14
 const mat=new T.ShaderMaterial({
  side:T.DoubleSide,
  uniforms:{dye:{value:rgb(color)},folds:{value:folds},wave:{value:0},drive:{value:0},jam:{value:0}},
  vertexShader:`
   attribute vec3 axis;
   attribute vec2 masks;
   uniform float folds,wave,drive;
   varying vec3 world,normalWorld;
   varying vec2 st,parts;
   varying float ridge,squeeze;
   void main(){
    st=uv;parts=masks;
    float ends=smoothstep(0.,.125,uv.x)*(1.-smoothstep(.875,1.,uv.x));
    ridge=pow(.5+.5*cos(6.2831853*(folds*uv.x-.20*sin(6.2831853*uv.y))),5.);
    squeeze=pow(.5+.5*cos(6.2831853*(uv.x*max(2.,folds*.21)-wave)),5.)*drive*ends;
    vec3 point=axis+(position-axis)*(1.-.27*squeeze);
    world=(modelMatrix*vec4(point,1.)).xyz;
    normalWorld=normalize(mat3(modelMatrix)*normal);
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
   }`,
  fragmentShader:`
   uniform vec3 dye;
   uniform float drive,jam,wave,folds;
   varying vec3 world,normalWorld;
   varying vec2 st,parts;
   varying float ridge,squeeze;
   void main(){
    vec3 V=normalize(cameraPosition-world),N=normalize(normalWorld);
    N=dot(N,V)<0.?-N:N;
    vec3 n=normalize(N+.026*sin(world.yzx*27.+sin(world.zxy*16.)));
    vec3 L=normalize(vec3(-.40,.84,.34));
    float sun=max(0.,dot(n,L)),rim=pow(1.-max(0.,dot(n,V)),2.);
    float sheen=pow(max(0.,dot(n,normalize(L+V))),26.);
    float bead=pow(max(0.,dot(n,normalize(vec3(.64,.7,-.36)+V))),72.);
    float lip=parts.x,bed=parts.y;
    float weave=.5+.5*sin(st.x*folds*6.2831853*2.+7.*sin(st.y*6.2831853));
    float rib=.22+.78*ridge;
    vec3 flesh=mix(vec3(.39,.12,.23),vec3(.95,.50,.46),lip);
    flesh=mix(flesh,vec3(1.,.79,.62),lip*lip*(.25+.43*ridge));
    flesh*=.81+.30*sun;
    vec3 film=mix(vec3(.38,.17,.23),dye,.47);
    float ripple=pow(.5+.5*sin(st.x*72.-wave*6.2831853+sin(st.y*66.)*.36),10.);
    vec3 fluid=film*(.75+.31*sun)+mix(vec3(1.,.8,.55),dye,.28)*(.15*ripple+.15*weave+.10*squeeze);
    fluid=mix(fluid,vec3(.94,.38,.13),jam*.68);
    vec3 color=mix(flesh,fluid,smoothstep(.21,.92,bed));
    color+=vec3(.97,.82,.67)*(.21*rim*lip+.30*sheen+.48*bead);
    color+=dye*drive*(.079*bed+.11*squeeze*bed)+vec3(.13,.054,.045)*rib*lip;
    gl_FragColor=vec4(color,1.);
   }`
 })
 const o=mesh(g,geo,mat)
 o.userData.done=true
 o.userData.uniqueMaterial=true
 return mat.uniforms
}

// Consecutive parallel lines alternate either side of the original centreline.
// Orient relative to node IDs so reverse-direction links do not overlap.
export function laneOffset(index,from,to){
 return (index%2?1:-1)*Math.ceil(index/2)*.90*(from<to?1:-1)
}
export function previewMembrane(parent,a,b,q,lane,affordable){
 const {path}=membranePath(a,b,false,lane)
 const root=new T.Group()
 const c=affordable?0xbaffdf:0xff9974
 const dots=path.getSpacedPoints(Math.max(12,Math.ceil(q.length*5)))
 const brush=new T.LineDashedMaterial({color:c,dashSize:.18,gapSize:.12,transparent:true,opacity:.85,depthWrite:false})
 const route=new T.Line(new T.BufferGeometry().setFromPoints(dots),brush)
 route.computeLineDistances();root.add(route)
 const pointer=new T.Mesh(new T.ConeGeometry(.145,.38,8),new T.MeshBasicMaterial({color:c,depthWrite:false}))
 pointer.position.copy(path.getPointAt(.62))
 pointer.quaternion.setFromUnitVectors(v(0,1,0),path.getTangentAt(.62))
 root.add(pointer);parent.add(root)
 return {root,dispose(){root.removeFromParent();route.geometry.dispose();brush.dispose();pointer.geometry.dispose();pointer.material.dispose()}}
}
