// The game replaces dialog contents when a player toggles a setting. Preserve
// the same control on that screen, or announce the new heading on navigation.
const panel=document.querySelector<HTMLDialogElement>('#panel')!
let last:HTMLElement|null=null
panel.addEventListener('focusin',e=>{
 if(e.target instanceof HTMLElement)last=e.target
})
panel.addEventListener('close',()=>{last=null})
new MutationObserver(records=>{
 if(!panel.open||!records.some(r=>Array.from(r.addedNodes).some(n=>n.nodeName==='H2')))return
 const heading=panel.querySelector<HTMLElement>(':scope > h2')
 if(!heading)return
 heading.id='panel-title'
 heading.tabIndex=-1
 if(!last?.isConnected){
  const old=last
  const command=old?.dataset.cmd
  const replacement=command&&command!=='close'&&Array.from(panel.querySelectorAll<HTMLButtonElement>('button[data-cmd]:enabled'))
   .find(b=>b.dataset.cmd===command&&b.dataset.id===old?.dataset.id)
  ;(replacement||heading).focus()
 }
}).observe(panel,{childList:true})

// CSS viewport units don't compensate for zoom on a descendant. Size the
// dialog and HUD against the actual available room at the chosen text scale.
const root=document.documentElement
function fit(){
 const scale=Number(panel.style.zoom)||1
 root.style.setProperty('--ui-scale',String(scale))
 root.classList.toggle('compact',innerWidth/scale<1160||innerHeight/scale<565)
 root.classList.toggle('narrow',innerWidth/scale<660)
}
new MutationObserver(fit).observe(panel,{attributes:true,attributeFilter:['style']})
window.addEventListener('resize',fit)
fit()

const guide=document.getElementById('guide')!
const guideToggle=document.getElementById('guideToggle')!
new MutationObserver(()=>guideToggle.setAttribute('aria-expanded',String(!guide.classList.contains('tucked'))))
 .observe(guide,{attributes:true,attributeFilter:['class']})

const toggle=document.getElementById('actionsToggle')!
toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded')!=='true'))
document.addEventListener('click',e=>{
 if(e.target!==toggle&&toggle.getAttribute('aria-expanded')==='true')toggle.setAttribute('aria-expanded','false')
})
document.addEventListener('keydown',e=>{
 if(e.code==='Escape'&&toggle.getAttribute('aria-expanded')==='true'&&toggle.offsetWidth){
  toggle.setAttribute('aria-expanded','false')
  toggle.focus();e.preventDefault();e.stopPropagation()
 }
})
// Preserve native button activation when the player is navigating the HUD.
document.addEventListener('keydown',e=>{
 if(!panel.open&&e.target instanceof HTMLButtonElement&&e.target.matches(':focus-visible')&&
    (e.code==='Space'||e.code==='Enter'))e.stopPropagation()
})
const slots=document.getElementById('slots')!
new MutationObserver(()=>{
 for(const button of slots.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.classList.contains('selected')))
}).observe(slots,{childList:true,subtree:true,attributes:true,attributeFilter:['class']})
export {}
