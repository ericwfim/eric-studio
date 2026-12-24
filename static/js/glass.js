(()=>{
 const enabled=matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)');
 let active,frame=0,x,y,scrollUntil=0;
 function clear(){
   active?.style.removeProperty('--gx');
   active?.style.removeProperty('--gy');
   active=null;
 }
 document.addEventListener('pointermove',e=>{
   if(performance.now()<scrollUntil||e.buttons)return;
   const el=enabled.matches && e.target.closest('.bd-grid .card,.read-pane,.lg-island,.lg-pill,.lg-subbar');
   if(el!==active)clear();
   if(!el)return;
   active=el;x=e.clientX;y=e.clientY;
   if(!frame)frame=requestAnimationFrame(()=>{
     frame=0;
     if(!active)return;
     const rect=active.getBoundingClientRect();
     active.style.setProperty('--gx',(x-rect.left)+'px');
     active.style.setProperty('--gy',(y-rect.top)+'px');
   });
 },{passive:true});
 document.addEventListener('pointerleave',clear);
 document.addEventListener('scroll',()=>{scrollUntil=performance.now()+140;clear()},{capture:true,passive:true});
})();

// Keep the dock's existing position transition. Stretch just the lens during travel.
(()=>{
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let source;
 document.addEventListener('click',e=>{
   const button=e.target.closest('button,a,[role=button]');
   source=button && e.detail ? {rect:button.getBoundingClientRect(),time:performance.now()} : null;
 },true);
 document.addEventListener('transitionrun',e=>{
   if(reduced.matches||e.propertyName!=='transform'||!e.target.matches('.lg-thumb,.lg-sub-thumb'))return;
   e.target.animate([{scale:'1 1'},{scale:'1.17 .93',offset:.32},{scale:'.97 1.04',offset:.74},{scale:'1 1'}],
     {duration:390,easing:'ease-out'});
 });
 new MutationObserver(records=>{
   for(const record of records)for(const node of record.addedNodes){
     if(!node.matches?.('.modal-bg')||!node.isConnected||reduced.matches)continue;
     const box=node.querySelector('.modal-box,.cmdk-box');
     if(!box)continue;
     const from=source && performance.now()-source.time<600 ? source.rect:null;
     source=null;
     const x=from?from.left+from.width/2-innerWidth/2:0;
     const y=from?from.top+from.height/2-innerHeight/2:0;
     box.animate([
       {transform:'translate('+x+'px,'+y+'px) scale('+(from ? .24 : .94)+')',opacity:0,borderRadius:'48px'},
       {opacity:1,offset:.55},
       {transform:'none',opacity:1,borderRadius:'22px'}
     ],{duration:from?330:170,easing:'cubic-bezier(.18,.84,.24,1)'});
   }
 }).observe(document.body,{childList:true});
})();
