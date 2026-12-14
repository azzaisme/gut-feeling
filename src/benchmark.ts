// Keep the most recent 30 seconds in memory. Sort only on request.
export function benchmark(){
 const times=new Float64Array(16384)
 let start=0,count=0,total=0
 function remove(){
  total-=times[start]
  start=(start+1)%times.length
  count--
 }
 return {
  clear(){start=count=total=0},
  add(ms){
   if(!Number.isFinite(ms)||ms<=0)return
   if(count===times.length)remove()
   times[(start+count++)%times.length]=ms
   total+=ms
   while(count>1&&total-times[start]>=30000)remove()
  },
  stats(){
   if(!count)return null
   const sorted=Array.from({length:count},(_,i)=>times[(start+i)%times.length]).sort((a,b)=>a-b)
   const percentile=p=>sorted[Math.ceil(count*p)-1]
   return {count,seconds:total/1000,fps:1000*count/total,median:percentile(.5),p99:percentile(.99),worst:sorted[count-1]}
  }
 }
}

export function deviceInfo(nav,gl){
 const ua=nav.userAgent||''
 const match=ua.match(/(EdgA?|EdgiOS|OPR|Firefox|FxiOS)\/(\d+)/)||ua.match(/(Chrome|CriOS|Version)\/(\d+)/)
 const aliases={Edg:'Edge',EdgA:'Edge',EdgiOS:'Edge',OPR:'Opera',FxiOS:'Firefox',CriOS:'Chrome',Version:'Safari'}
 const browser=match?(aliases[match[1]]||match[1])+' '+match[2]:'Unknown browser'
 const os=nav.userAgentData?.platform||(/Android/.test(ua)?'Android':/iPhone|iPad|iPod/.test(ua)?'iOS':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'Unknown OS')
 let gpu='Unavailable'
 if(gl)try{
  const ext=gl.getExtension('WEBGL_debug_renderer_info')
  gpu=gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER)||gpu
 }catch{}
 return [
  os+' · '+browser,
  'GPU · '+gpu,
  'Logical processors · '+(nav.hardwareConcurrency||'Unknown')+
   (nav.deviceMemory?' · Browser memory estimate · '+nav.deviceMemory+' GiB':'')
 ]
}

export function report(stats,scene,device){
 const lines=['Gut Feeling · FPS benchmark',...device]
 if(stats){
  lines.push(...scene,
   stats.seconds.toFixed(1)+' s · '+stats.count+' frames · '+stats.fps.toFixed(1)+' FPS average',
   'Frame time (ms) · Median '+stats.median.toFixed(1)+' · P99 '+stats.p99.toFixed(1)+' · Worst '+stats.worst.toFixed(1))
 }
 return lines.join('\n')
}
