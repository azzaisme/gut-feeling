// The nursery paints before Three.js arrives and reuses the same cast for roll call.
;(()=>{
 const canvas=document.getElementById('nursery'),c=canvas.getContext('2d')
 if(!c)return
 const {sin,cos,PI}=Math,tau=2*PI
 const ease=(t,a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u)}
 const gradient=(g,colors)=>{colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g}
 function light(x,y,r,...colors){return gradient(c.createRadialGradient(x,y,0,x,y,r),colors)}
 function oval(x,y,w,h,fill,angle=0){
  c.beginPath();c.ellipse(x,y,w,h,angle,0,tau);c.fillStyle=fill;c.fill()
 }
 function halo(x,y,r,rgb){
  oval(x,y,r,r,light(x,y,r,rgb+'aa',rgb+'33',rgb+'00'))
 }
 function line(path,color,width){
  c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(path))
 }
 function ring(x,y,r,color,width,start=0,end=tau){
  c.beginPath();c.arc(x,y,r,start,end);c.strokeStyle=color;c.lineWidth=width;c.stroke()
 }
 // Bake the curved tissue folds once per viewport.
 const walls=document.createElement('canvas')
 let W,H,ratio
 function backdrop(){
  const r=Math.min(2,devicePixelRatio,Math.sqrt(2300000/(innerWidth*innerHeight)))
  if(W===innerWidth&&H===innerHeight&&ratio===r)return
  W=innerWidth;H=innerHeight;ratio=r
  walls.width=canvas.width=W*r;walls.height=canvas.height=H*r
  c.setTransform(r,0,0,r,0,0)
  c.fillStyle=light(.5*W,.43*H,Math.max(W*.68,H*.72),'#953857','#4c1d42','#240f31','#120e25')
  c.fillRect(0,0,W,H)
  for(const side of [-1,1]){
   c.save();c.translate(side===1?0:W,0);c.scale(side*W/1000,H/600)
   for(let j=0;j<5;j++){
    c.save();c.translate(-j*28,side===1?0:50)
    const curve=new Path2D('M-30 -140 C465 -20 85 145 130 300 S185 495 420 700 L-30 750Z')
    c.fillStyle=gradient(c.createLinearGradient(0,0,120,650),['#a63c60','#5a1d45','#31132f','#8f2c50'])
    c.fill(curve);c.strokeStyle='#ff947e29';c.lineWidth=9;c.stroke(curve)
    c.strokeStyle='#ffb7854d';c.lineWidth=1.6;c.stroke(curve);c.restore()
   }
   for(let j=0;j<24;j++){
    const x=70+90*cos(j*3.74),y=50+j*25+20*sin(j),a=16+14*sin(j*7)
    oval(x,y,a,a*1.85,light(x+6,y-a,a*2.2,'#ff927961','#ae385464','#31142f55'),-.55)
    oval(x+4,y-a*.86,a*.18,a*.36,'#ffb39d66',-.55)
   }
   c.restore()
  }
  walls.getContext('2d').drawImage(canvas,0,0)
 }
 const skins=[['#fff5ac','#ffaf56','#be425b'],['#dffff1','#61edb9','#008d89'],['#ffe8fd','#d9a0ff','#794abc']]
 function worker(id,t,wake,wave,chosen){
  const [hi,mid,lo]=skins[id],bob=sin(t*2.9+id*2)
  c.save()
  c.translate(0,bob*3-7*wave)
  c.rotate(.035*bob-.09*wave)
  // Feet and the articulated arms behind the body.
  for(const s of [-1,1]){
   oval(19*s,52+s*3*bob,13,9,lo,-s*.23)
   oval(19*s,49+s*3*bob,11,6,mid,-s*.23)
   c.save();c.translate(42*s,16)
   c.rotate(s*(.72+.1*bob)-(s===1?wave*(1.76+.26*sin(t*18)):0))
   oval(13*s,0,19,9,lo)
   oval(23*s,-2,12,11,light(21*s,-7,18,hi,mid,lo))
   oval(18*s,-10,5,5,mid);c.restore()
  }
  // A pair of fleshy leaves sprouting from the shell.
  for(const s of [-1,1]){
   c.save();c.translate(0,-35);c.scale(s,1)
   c.rotate(.09*s*bob+s*.06*sin(t*5))
   c.scale(id===2?.65:1,s===1?1:.78)
   const leaf=new Path2D('M0 0Q-5 -42 45 -45Q42 -7 0 0')
   c.fillStyle=gradient(c.createLinearGradient(0,0,38,-42),['#63a844','#c0fa57','#fffaa3']);c.fill(leaf)
   line('M1 -2 Q12 -26 34 -37','#fcffa8b0',2.1);c.restore()
  }
  oval(0,5,52,49,'#311938')
  oval(0,3,50,47,light(-13,-21,78,hi,mid,mid,lo))
  line('M-44 -11 Q-39 -29 -19 -36','#ffffffa1',4)
  oval(-10,-38,4,2.6,'#fff')
  for(const s of [-1,1]){
   oval(s*28,16,8,4,'#ff8596b8')
   const x=s*20,y=3
   const open=wake*ease(Math.abs(t-5.45),.01,.13)
   if(open<.25)line('M'+(x-6)+' 5 q6 5 12 0','#291837',4)
   else{
    oval(x,y,5.6,9*open,'#251632')
    oval(x+1,y-3*open,1.9,2*open,'#fff9e8')
   }
  }
  line('M-9 16 Q0 '+(21+10*wake)+' 9 16','#361932',4)
  // Brass headset and a tiny contact microphone.
  for(const s of [-1,1]){
   oval(49*s,3,8,16,'#492442')
   oval(52*s,2,6,13,'#ffb24d')
   oval(53*s,-2,4,7,'#fff192')
  }
  line('M-52 8 Q-51 32 -22 30','#4e2750',3.8)
  oval(-21,30,7,4.8,'#311830')
  if(chosen)oval(-21,29,4,2.5,'#fff292')
  c.restore()
 }
 function draw(t,loading=false){
  backdrop()
  c.setTransform(ratio,0,0,ratio,0,0)
  c.drawImage(walls,0,0,W,H)
  c.lineCap='round'
  const focus=loading?0:ease(t,3.6,6.45),launch=loading?0:ease(t,7.6,8.65)
  const y=loading?H*.35:H*.44
  const scale=loading?Math.min(W/345,H/510,1.37):Math.min(W/660,H/435,2.3)
  halo(.5*W,y,260*scale,'#f15867')
  for(let i=0;i<84;i++){
   const x=(i*.618%1)*W+sin(t*.4+i)*11,py=((i*.41723-t*(.013+i%5*.003))%1+1)%1*H
   const r=1+3*(i%8)/8
   if(i%6===0)halo(x,py,r*6,'#ffad62')
   oval(x,py,r,r,i%4?'#ffd09668':'#fff6bdae')
  }
  c.save();c.translate(W/2,y)
  c.scale(scale,scale)
  if(loading){
   ring(0,0,96,'#ffcc9136',1)
   for(let j=0;j<3;j++){
    const a=t*.76+j*tau/3
    ring(0,0,96,'#ffeaadad',2,a,a+.47)
    // The travelling cell divides before the two daughters drift together.
    const split=ease(sin(t*2+j),-.2,.7)
    c.save();c.translate(96*cos(a),96*sin(a));c.rotate(a+Math.PI/2)
    for(const side of [-1,1]){
     const x=side*split*6
     oval(x,0,5-split,5-split,'#74f5d2')
     oval(x-1,-2,1.6,1,'#fff0d5')
    }
    c.restore()
   }
  }
  const scan=-1+2*ease(t,.4,2.15)-ease(t,2.35,3.35)
  for(const j of loading?[0]:[-1,1,0]){
   const hot=loading?1:1-ease(Math.abs(j-scan),.02,.85)
   c.save()
   c.translate(j*(195+180*focus),j?0:12*focus-64*launch)
   const z=j?1:1+focus*.44+launch*3.6
   c.scale(z,z)
   c.globalAlpha=j?1-focus:1
   if(!loading){
    const beam=gradient(c.createLinearGradient(0,-225,0,94),['#ffec9233','#fff8b96b','#95ffd533'])
    c.save();c.globalAlpha*=hot
    c.fillStyle=beam;c.fill(new Path2D('M-34 -420 L34 -420 L90 94 L-90 94Z'));c.restore()
    oval(0,99,86,16,'#220f28');oval(0,92,85,16,'#b45156')
    oval(0,90,82,14,hot>.6?'#fff099':'#ed9285')
    oval(0,90,75,12,'#501b40')
    oval(0,90,66,8,hot>.6?'#8cf8cb':'#a04b67')
   }
   const chosen=!loading&&t>=3.35&&!j
   if(hot>.1)halo(0,0,136,chosen?'#5cffba':'#ffb855')
   const shell=1-ease(focus,0,.85)
   c.save();c.globalAlpha*=shell
   oval(0,0,84,84,light(-11,-19,106,'#ffe89c24','#651c4808','#ffb39261'))
   ring(0,0,84,chosen?'#bbffc3':'#ffc6b486',1.6)
   ring(0,0,78,'#fffde5a1',4,3.66,4.19)
   ring(0,0,78,'#fff3db80',2,.21,1.04)
   c.restore()
   worker(j+1,t,loading?1:j?0:ease(t,2.8,3.35),loading?0:(1-ease(t,6.95,7.6))*ease(t,5.6,6.08),chosen)
   if(chosen){
    for(let k=0;k<12;k++){
     const a=k*tau/12,l=81+21*sin(t*3+k),x=l*cos(a),h=l*sin(a)
     c.save();c.translate(x,h);c.rotate(a+t);c.scale(.6+.32*cos(k+t*4),.6+.32*cos(k+t*4))
     c.fillStyle='#fffac1';c.fill(new Path2D('M0 -9 Q0 0 6 0 Q0 0 0 9 Q0 0 -6 0 Q0 0 0 -9'));c.restore()
    }
   }
   if(!loading&&focus<.96){
    c.save();c.globalAlpha*=1-focus
    c.font='900 14px Nunito, sans-serif';c.fillStyle=hot>.6?'#fff9bb':'#ffc1b8'
    c.textAlign='center';c.fillText('0'+(j+2),0,130);c.restore()
   }
   c.restore()
  }
  c.restore()
  if(launch){
   c.fillStyle='rgba(255,241,198,'+launch+')';c.fillRect(0,0,W,H)
  }
 }
 window.paintNursery=draw
 window.releaseNursery=()=>{
  W=0
  canvas.width=walls.width=1
 }
 const load=document.getElementById('load')
 let still=matchMedia('(prefers-reduced-motion: reduce)').matches
 try{still=JSON.parse(localStorage.getItem('gut-options'))?.still??still}catch{}
 function tick(now){
  if(load.hidden||!document.getElementById('loadStatus'))return
  draw(still?0:now/1000,true)
  if(!still)requestAnimationFrame(tick)
 }
 tick(performance.now())
 if(still)addEventListener('resize',()=>tick(0))
})()
