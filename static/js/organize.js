(()=>{
 const endpoint='/api/eric/layout', esc=PS.esc;
 const cards={agenda:'今日安排',tasks:'待办事项',projects:'开发项目',work:'工作事项',mac:'本机状态',links:'快捷入口'};
 let state={rev:0,order:{},hidden:[],removed:{},titles:{}},busy=false,ready=false;
 async function init(){
   try{state=await PS.api('GET',endpoint);ready=true}
   catch{ready=false;PS.toast('未能读取排序和回收站，请刷新','warn')}
 }
 async function change(fn){
   if(busy||!ready){PS.toast('布局暂不可用，请稍后重试','warn');return false}
   busy=true;
   try{
     const next=JSON.parse(JSON.stringify(state));fn(next);
     state=await PS.api('POST',endpoint,next);return true
   }catch{await init();PS.route();PS.toast('保存失败，已重新加载，请重试','warn');return false}
   finally{busy=false}
 }
 function sort(key,rows){
   const ranks=new Map((state.order[key]||[]).map((id,i)=>[id,i]));
   return [...rows].sort((a,b)=>(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity))
 }
 const allCards=()=>sort('cards',Object.keys(cards).map(id=>({id}))).map(x=>x.id);
 const btn=(act,label,svg)=>'<button type="button" class="org-btn org-'+act+'" data-org="'+act+'" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+svg+'</button>';
 const grip=()=>btn('move','拖动排序，也可用方向键移动','<svg width="14" height="18" viewBox="0 0 14 18" fill="currentColor" aria-hidden="true">'+[4,10].map(x=>[4,9,14].map(y=>'<circle cx="'+x+'" cy="'+y+'" r="1.45"/>').join('')).join('')+'</svg>');
 const actions=()=>'<span class="org-tools">'+btn('edit','编辑','<svg class="i" viewBox="0 0 24 24"><path d="M4 16 16 4l4 4L8 20l-5 1zM13 7l4 4"/></svg>')+btn('delete','移入回收站',PS.icon('trash','sm'))+'</span>';
 function applyCards(board){
   const order=allCards();
   for(const key of order){
     const box=board.querySelector('[data-slot="'+key+'"]')?.closest('.card');
     if(!box)continue;
     box.dataset.scope='cards';box.dataset.oid=key;box.style.order=order.indexOf(key)*2;
     box.hidden=state.hidden.includes(key);
     const head=box.querySelector('header,.es-head');
     if(!head.querySelector('[data-org=move]')){
       head.insertAdjacentHTML('afterbegin',grip());
       head.insertAdjacentHTML('beforeend',btn('hide','隐藏卡片',PS.icon('eye','sm')));
     }
   }
   board.querySelector('.bd-grid')?.dispatchEvent(new Event('cardschange'));
   if(state.hidden.includes('sub')){
     board.querySelector('.es-detail')?.remove();
     const status=board.querySelector('eric-status');
     if(status)status.expanded=false;
   }
 }
 function scopeRows(key){
   return [...document.querySelectorAll('[data-scope="'+key+'"]')].filter(e=>!e.hidden)
     .sort((a,b)=>Number(a.style.order)-Number(b.style.order));
 }
 async function reorder(el,target){
   const scope=el.dataset.scope;
   if(!target||el===target||!el.isConnected||!target.isConnected)return;
   const ids=scopeRows(scope).map(x=>x.dataset.oid);
   const from=ids.indexOf(el.dataset.oid),to=ids.indexOf(target.dataset.oid);
   if(from<0||to<0)return;
   ids.splice(to,0,ids.splice(from,1)[0]);
   const result=await change(s=>{
     // Keep off-screen and filtered rows in their previous slots.
     const previous=scope==='cards'?allCards():(s.order[scope]||[]);
     const merged=[...new Set([...previous,...ids])];
     let n=0;
     s.order[scope]=merged.map(id=>ids.includes(id)?ids[n++]:id);
   });
   if(!result||!el.isConnected)return;
   if(scope==='creator')PS.pages.creator();
   else if(scope==='cards')applyCards(el.closest('eric-board'));
   else el.closest('eric-board').render();
   scopeRows(scope).find(x=>x.dataset.oid===el.dataset.oid)?.querySelector('[data-org=move]')?.focus({preventScroll:true});
 }
 document.addEventListener('keydown',e=>{
   if(!e.target.closest('[data-org=move]'))return;
   const el=e.target.closest('[data-scope]'),rows=scopeRows(el.dataset.scope);
   const delta={ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1}[e.key];
   if(delta){e.preventDefault();reorder(el,rows[rows.indexOf(el)+delta])}
 });
 document.addEventListener('pointerdown',e=>{
   const handle=e.target.closest('[data-org=move]');
   if(!handle||e.button!==0||!e.isPrimary)return;
   const el=handle.closest('[data-scope]'),scope=el.dataset.scope;
   handle.setPointerCapture(e.pointerId);
   let over=null,preview=null;
   const showPreview=scope==='cards'&&!matchMedia('(prefers-reduced-motion:reduce)').matches;
   const move=ev=>{
     if(ev.pointerId!==e.pointerId)return;
     if(showPreview){
       if(!preview){
         preview=document.createElement('div');
         preview.className='glass-drag';
         preview.setAttribute('aria-hidden','true');
         preview.textContent=el.querySelector('h2')?.textContent||cards[el.dataset.oid];
         document.body.append(preview);
       }
       const x=Math.max(6,Math.min(innerWidth-preview.offsetWidth-6,ev.clientX+14));
       const y=Math.max(6,Math.min(innerHeight-preview.offsetHeight-6,ev.clientY+12));
       preview.style.transform='translate('+x+'px,'+y+'px)';
     }
     el.classList.add('org-dragging');
     over?.classList.remove('org-target');
     over=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('[data-scope="'+scope+'"]');
     if(over&&over!==el)over.classList.add('org-target');
     if(ev.clientY<65||ev.clientY>innerHeight-60)window.scrollBy(0,ev.clientY<65?-24:24);
   };
   const stop=ev=>{
     preview?.remove();
     el.classList.remove('org-dragging');over?.classList.remove('org-target');
     handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',stop);
     handle.removeEventListener('lostpointercapture',stop);
     if(ev.type==='pointerup')reorder(el,over);
   };
   handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',stop);handle.addEventListener('lostpointercapture',stop);
 });
 function manage(board){
   const options=allCards().map(id=>'<label><input type="checkbox" value="'+id+'" '+(state.hidden.includes(id)?'':'checked')+'> '+cards[id]+'</label>').join('');
   PS.modal({title:'管理首页卡片',body:'<div class="org-options">'+options+'</div><p class="sub">取消勾选可隐藏卡片。隐藏不会删除内容。</p>',
     foot:'<button class="btn" data-reset>恢复默认布局</button><button class="btn primary" data-save>保存</button>',onOpen(bg,close){
       bg.querySelector('[data-save]').onclick=async()=>{
         const hidden=[...bg.querySelectorAll('input:not(:checked)')].map(x=>x.value);
         if(await change(s=>s.hidden=hidden)){applyCards(board);close()}
       };
       bg.querySelector('[data-reset]').onclick=async()=>{
         if(await change(s=>{s.hidden=[];delete s.order.cards})){applyCards(board);close()}
       }
     }})
 }
 function confirmDelete(title,creator,fn){
   PS.modal({title:'移入回收站？',body:'<b style="overflow-wrap:anywhere">'+esc(title)+'</b><p class="sub">'+(creator?'仅从当前推进移除，视频、素材和发布记录都会保留。':'这条记录会从所有关联卡片移除，可在回收站恢复。')+'</p>',
     foot:'<button class="btn" data-close>取消</button><button class="btn primary" data-confirm>确认删除</button>',
     onOpen(bg,close){bg.querySelector('[data-confirm]').onclick=async()=>{if(await fn()){close();PS.toast('已移入回收站')}}}})
 }
 async function recycle(){
   try{
     const entries=await PS.api('GET','/api/eric/recycle');
     const kinds={event:'日程',task:'待办',project:'项目',link:'快捷入口'};
     const rows=[...entries,...Object.entries(state.removed).map(([id,title])=>({id,title,kind:'creator'}))];
     PS.modal({title:'回收站',body:rows.map((r,i)=>'<div class="org-bin"><small>'+ (kinds[r.kind]||'创作任务')+'</small><span>'+esc(r.title)+'</span><button class="btn s" data-restore="'+i+'">恢复</button></div>').join('')||'<p class="sub">回收站为空</p>',
       onOpen(bg,close){
         bg.querySelectorAll('[data-restore]').forEach(b=>b.onclick=async()=>{
           b.disabled=true;
           const row=rows[Number(b.dataset.restore)];
           try{
             if(row.kind==='creator'){if(!await change(s=>delete s.removed[row.id]))return}
             else await PS.api('POST','/api/eric/recycle/'+row.id+'/restore?rev='+row.rev,{});
             close();PS.route();PS.toast('已恢复');
           }catch{PS.toast('未能恢复，请重新打开回收站','warn')}
           finally{b.disabled=false}
         })
       }})
   }catch{PS.toast('无法读取回收站','warn')}
 }
 function creatorItems(rows){
   return sort('creator',rows.filter(r=>!Object.hasOwn(state.removed,r.id))).map(r=>({...r,display:state.titles[r.id]||r.title}));
 }
 function creatorAction(act,el){
   const id=el.dataset.oid,row=PS.S.lifecycle.find(r=>r.id===id);
   if(!row)return;
   const title=state.titles[id]||row.title;
   if(act==='delete')confirmDelete(title,true,async()=>{
     if(!await change(s=>s.removed[id]=title))return false;
     PS.pages.creator();return true;
   });
   if(act==='edit')PS.modal({title:'编辑创作任务',body:'<form class="bd-form"><label>当前推进中的显示名称<input maxlength="180" required value="'+esc(title)+'"></label><small>不改动原始选题、文件名或作品标题。</small><button class="btn primary">保存</button></form>',
     onOpen(bg,close){bg.querySelector('form').onsubmit=async e=>{
       e.preventDefault();const name=bg.querySelector('input').value.trim();
       if(name&&await change(s=>{if(name===row.title)delete s.titles[id];else s.titles[id]=name})){close();PS.pages.creator()}
     }}
   })
 }
 document.addEventListener('click',async e=>{
   const action=e.target.closest('[data-org]');if(!action)return;
   const act=action.dataset.org,el=action.closest('[data-scope]'),board=action.closest('eric-board');
   if(act==='manage')return manage(board);
   if(act==='bin')return recycle();
   if(!el||act==='move')return;
   if(act==='hide'){
     if(await change(s=>s.hidden.push(el.dataset.oid))){applyCards(board);PS.toast('已隐藏，可在「管理卡片」恢复')}
   }else if(el.dataset.scope==='creator')creatorAction(act,el);
   else if(act==='delete'){
     const r=board.rows.find(r=>r.id===el.dataset.oid);
     if(r)confirmDelete(r.title,false,()=>board.save(r,true));
   }
 });
 PS.organize={init,sort,grip,actions,applyCards,creatorItems};
})();
