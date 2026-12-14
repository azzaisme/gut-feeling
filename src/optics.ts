import {behind,viewport} from './mucus'
import {T} from './art'
// Downsample light and estimate local cavity shadow from paired depth samples.
// All custom materials output display-referred colours.
export function optics(renderer){
 const base=new T.WebGLRenderTarget(2,2,{depthTexture:new T.DepthTexture(2,2,T.UnsignedIntType)})
 const haze=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
 const stage=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const stepSize=new T.Vector2(),uniforms={baseMap:{value:base.texture},zMap:{value:base.depthTexture},halo:{value:haze.texture},delta:{value:stepSize}}
 const pass=(body)=>new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:'varying vec2 coord; uniform sampler2D baseMap,zMap,halo; uniform vec2 delta;\n'+body})
 const light=pass(`
 void main(){
 vec3 sum=vec3(0.);
 for(int i=0;i<9;i++){
 vec2 p=vec2(float(i%3)-1.,float(i/3)-1.)*delta*1.7;
 vec3 a=texture2D(baseMap,coord+p).rgb;
 sum+=a*smoothstep(.66,.98,dot(a,vec3(.36,.47,.17)));
 }
 gl_FragColor=vec4(sum/9.,1.);
 }`)
 const composite=pass(`
 float z(vec2 p){return .044/(1.-texture2D(zMap,p).x*.99956);}
 float nearWeight(float diff){return smoothstep(.014,.16,diff)*(1.-smoothstep(.22,.82,diff));}
 void main(){
 vec3 a=texture2D(baseMap,coord).rgb;
 float dist=z(coord);
 float ao=0.;
 vec3 bloom=texture2D(halo,coord).rgb*2.;
 vec2 p=vec2(1.,0.);
 for(int i=0;i<6;i++){
 vec2 off=p*delta*clamp(.041/delta.y/max(dist,1.),2.,22.);
 float l=z(coord-off)-dist,r=z(coord+off)-dist;
 ao+=max(nearWeight(-l),nearWeight(-r))*(1.-smoothstep(-.12,-.003,l+r));
 vec2 spread=p*delta*(9.+float(i)*2.);
 bloom+=texture2D(halo,coord+spread).rgb+texture2D(halo,coord-spread).rgb;
 p=mat2(.5,.866,-.866,.5)*p;
 }
 a*=1.-ao*vec3(.051,.069,.046);
 a+=bloom/14.*vec3(.43,.34,.27)*(1.-a);
 a-=.063*pow(max(a,vec3(0.)),vec3(4.));gl_FragColor=vec4(a,1.);
 }`)
 const plane=new T.Mesh(new T.PlaneGeometry(2,2),light)
 plane.frustumCulled=false;stage.add(plane)
 let dims=new T.Vector2()
 return (scene,cam,fluid)=>{
  renderer.getDrawingBufferSize(dims)
  if(base.width!==dims.x||base.height!==dims.y){
   behind.value?.dispose()
   behind.value=new T.FramebufferTexture(dims.x,dims.y)
   behind.value.minFilter=behind.value.magFilter=T.LinearFilter
   viewport.value.copy(dims)
   base.setSize(dims.x,dims.y);haze.setSize(Math.ceil(dims.x/5),Math.ceil(dims.y/5));stepSize.set(1/dims.x,1/dims.y)
  }
  renderer.setRenderTarget(base);renderer.clear();renderer.render(scene,cam)
  renderer.copyFramebufferToTexture(behind.value)
  renderer.render(fluid,cam)
  plane.material=light;renderer.setRenderTarget(haze);renderer.render(stage,camera)
  plane.material=composite;renderer.setRenderTarget(null);renderer.render(stage,camera)
 }
}
