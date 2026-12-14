import {defs} from './sim'
import {T,sky,clock} from './art'
export const behind={value:null},viewport={value:new T.Vector2()}
const vs=`
varying vec3 P,N;
varying float radius;
uniform float time;
void main(){
 mat4 m=modelMatrix;
 #ifdef USE_INSTANCING
 m=modelMatrix*instanceMatrix;
 #endif
 mat3 b=mat3(m);
 vec3 p=position;
 float size=length(b[0]);
 float stretch=clamp(-p.y,0.,1.);
 #ifdef USE_INSTANCING
 p.x+=sin(m[3].x*5.+time*1.73)*.071*stretch*stretch;
 radius=size*clamp(length(position.xz),.29,.87);
 #else
 radius=.084;
 #endif
 P=(m*vec4(p,1.)).xyz;
 N=normalize(b*(normal/max(vec3(.000001),vec3(dot(b[0],b[0]),dot(b[1],b[1]),dot(b[2],b[2])))));
 gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`
const fs=`
varying vec3 P,N;
varying float radius;
uniform float time;
uniform vec3 absorption,scatter;
uniform sampler2D behind,sky;
uniform vec2 viewport;
vec3 env(vec3 r){
 vec2 uv=vec2(.53+atan(r.x,-r.z)*.63662,.32+asin(clamp(r.y,-1.,1.))*.96);
 return texture2D(sky,uv).rgb;
}
void main(){
 vec3 V=normalize(cameraPosition-P);
 vec3 wobble=sin(P.yzx*29.+sin(P.zxy*14.+time*.77)+time*.91);
 vec3 n=normalize(N+.026*wobble+.009*sin(P.zxy*91.+time));
 float nv=clamp(dot(n,V),0.,1.);
 vec3 L=normalize(vec3(.39,.72,-.68));
 float nl=dot(n,L);
 vec3 R=reflect(-V,n);
 float fresnel=.025+.975*pow(1.-nv,5.);
 // Approximate chord length through the local radius of a lathed bead.
 float path=max(.002,2.*radius*sqrt(nv));
 vec3 transmit=exp(-absorption*path);
 vec2 uv=gl_FragCoord.xy/viewport;
 vec2 bend=(mat3(viewMatrix)*(refract(-V,n,.743)+V)).xy;
 vec2 offset=bend*min(.086,path*2.9/max(.4,length(cameraPosition-P)))*vec2(viewport.y/viewport.x,1.);
 vec2 spot=clamp(uv+offset,vec2(.002),vec2(.998));
 vec3 source=texture2D(behind,spot).rgb;
 source.r=texture2D(behind,spot+offset*.027).r;
 source.b=texture2D(behind,spot-offset*.027).b;
 vec3 reflected=env(R);
 // Forward scattering through the gel, plus a broad diffuse lobe at the terminator.
 float forward=pow(max(0.,dot(-V,normalize(L+n*.33))),3.);
 float wrap=clamp((nl+.56)/1.56,0.,1.);
 float halo=pow(max(0.,1.-abs(nl)),3.);
 vec3 diffuse=scatter*(.42+.51*wrap+.63*forward+.34*halo)*exp(-path*vec3(.46,1.21,1.64));
 vec3 gel=source*transmit+diffuse*(1.-transmit)+scatter*(1.-exp(-path*3.))*.37;
 vec3 color=mix(gel,reflected*1.28,fresnel*.8+.13);
 // Thin-film interference on the outer mucin layer. Embedded bubbles drift with the film.
 float film=.5+.28*sin(P.y*9.+time*.81+sin(7.*P.z))+.13*wobble.x+.09*wobble.z;
 vec3 interference=.5+.5*cos(vec3(12.4,15.8,18.3)*film*(.52+.48*nv)+vec3(0.,2.,4.));
 color+=interference*(.04+.23*pow(1.-nv,2.))*(.4+.6*wrap);
 vec3 cell=P*26.+vec3(.11,time*.89,.32);
 vec3 key=floor(cell);
 float rnd=fract(sin(dot(key,vec3(127.1,311.7,73.9)))*43758.5453);
 vec3 local=fract(cell)-.5;
 float d=length(local)-.22*rnd;
 // Fade subpixel bubbles as a cell falls below a few pixels. Measuring
 // continuous coordinates avoids derivative spikes at cell boundaries.
 float footprint=max(length(dFdx(cell)),length(dFdy(cell)));
 float bubble=(1.-smoothstep(.0,.05,abs(d)))*step(.73,rnd)*(1.-smoothstep(.08,.32,footprint));
 color+=vec3(.91,1.,.81)*bubble*(.14+.49*max(local.y*4.,0.));
 float glints=pow(max(0.,dot(R,L)),80.)+pow(max(0.,dot(R,normalize(vec3(-.68,.65,.48)))),145.);
 float window=pow(max(0.,1.-abs(R.y-.53)),43.)*smoothstep(.05,.5,abs(R.x));
 color+=vec3(1.,.985,.83)*(1.09*glints+.52*window+.36*pow(reflected.g,6.));
 color+=vec3(.66,.99,1.)*.24*pow(1.-nv,2.);
 gl_FragColor=vec4(color,1.);
}`
export const jellyMaterials=[0,1].map(k=>new T.ShaderMaterial({vertexShader:vs,fragmentShader:fs,uniforms:{
 sky,time:clock,viewport,behind,absorption:{value:new T.Vector3(...(k?[7,1.7,10]:[1.4,3.85,14]))},
 scatter:{value:new T.Vector3(...(k?[.57,.95,.46]:[1.,.79,.28]))}
}}))
// A meniscus draped over a raised lip with a scalloped lower edge.
export function lip(parent,n){
 const d=defs[n.kind]
 const [r,y,count,k]=({digester:[1.571,.694,15,0],collector:[1.166,2.55,15,0],colony:[1.212,.669,13,1],fermenter:[.808,1.99,11,1],vent:[.748,.39,7,1]})[n.kind]||[d.fixed?.52:d.pass?.61:1,d.fixed?1:d.storage?1.63:.56,d.fixed?4:d.pass?6:11,1]
 let geo=new T.TorusGeometry(r,.081,12,128)
 let a=geo.attributes.position
 for(let i=0;i<a.count;i++){
  const x=a.getX(i),z=a.getY(i),h=a.getZ(i),angle=Math.atan2(x,z)
  const drip=Math.pow(.5+.5*Math.cos(angle*count),3)
  const drop=(.018+.113*drip*(.7+.27*Math.sin(3.*angle)))*Math.max(0.,.5-h*6.)
  a.setXYZ(i,x,z,h+drop)
 }
 geo.computeVertexNormals()
 let m=new T.Mesh(geo,jellyMaterials[k]);m.rotation.x=Math.PI/2;m.position.set(n.x,y,n.z);parent.add(m)
}
