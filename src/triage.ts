export function gauges(z){
 return [
  ['Heat',z.heat||0,60,'Feed water to guilds'],
  ['Acid load',z.acidLoad||0,60,'Deliver SCFA'],
  ['Toxins',z.toxins||0,60,'Drain waste and residuals'],
  ['Pressure',z.pressure,75,'Vent gas'],
  ['Bloom',z.bloom,35,'Feed defenders']
 ]
}
export function critical(z){
 let worst=null,excess=0
 for(const meter of gauges(z)){
  const over=meter[1]-meter[2]
  if(over>excess){excess=over;worst=meter}
 }
 return worst
}
export function instruments(z){
 return '<div class="gutscope">'+gauges(z).map(([name,value,max,tip])=>
  '<div class="'+(value>max?'over':'')+'"><b>'+name+'</b><strong>'+Math.round(value)+'</strong>'+
  '<meter aria-label="'+name+'" max="100" high="'+max+'" optimum="0" value="'+value+'"></meter>'+
  '<small>'+tip+' · aim ≤ '+max+'</small></div>').join('')+'</div>'
}
