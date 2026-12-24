(()=>{
 const org=PS.organize;
 const esc=PS.esc, icon=PS.icon, api='/api/eric/board';
 const today=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
 const kinds={task:'待办',event:'日程',project:'开发项目',link:'快捷入口'};
 const attributes={agenda:['今日安排','calendar'],tasks:['待办事项','check'],projects:['开发项目','board'],work:['工作事项','users'],mac:['本机状态','cpu'],links:['快捷入口','ext']};
 const add=(kind,group='日常')=>'<button class="bd-add" data-add="'+kind+'" data-group="'+group+'" aria-label="添加'+kinds[kind]+'">'+icon('plus')+'</button>';
 const empty=t=>'<p class="bd-empty">'+t+'</p>';
 function card(key,tools=''){
   const [name,i]=attributes[key];
   return '<section class="card bd-card bd-'+key+'"><header><h2>'+icon(i)+name+'</h2>'+tools+'</header><div data-slot="'+key+'">读取中…</div></section>';
 }
 function entry(r,key){
   const when=[r.due===today()?'今天':r.due,r.clock?.slice(0,5)].filter(Boolean).join(' ');
   const project=r.kind==='project';
   const meta=project?(r.progress==null?'未设进度':r.progress+'%'):[r.group,when].filter(Boolean).join(' · ');
   return '<div class="bd-item" data-scope="'+key+'" data-oid="'+r.id+'">'+org.grip()+(project?icon('layers'):'<input aria-label="切换完成状态" type="checkbox" data-check="'+r.id+'" '+(r.done?'checked':'')+'>')+
   '<button class="bd-edit" data-edit="'+r.id+'"><span class="'+(r.done?'bd-done':'')+'">'+(r.urgent?'★ ':'')+esc(r.title)+'</span>'+
   '<small class="'+(r.due&&r.due<today()&&!r.done?'bd-late':'')+'">'+esc(meta)+'</small></button>'+org.actions()+'</div>';
 }
 function edit(board,item){
   const r={title:'',note:'',group:'日常',...item};
   const event=r.kind==='event', link=r.kind==='link', project=r.kind==='project';
   const label=(name,field)=>'<label>'+name+field+'</label>';
   PS.modal({title:(r.id?'编辑':'添加')+kinds[r.kind],body:'<form class="bd-form">'+
     label('名称','<input required maxlength="120" name="title" value="'+esc(r.title)+'">')+
     (link?label('网址','<input type="url" required name="note" placeholder="https://" maxlength="400" value="'+esc(r.note)+'">'):
       (project?label('完成进度（%）','<input name="progress" type="number" min="0" max="100" value="'+(r.progress??'')+'">'):
       label('分类','<select name="group">'+['开发','工作','日常'].map(x=>'<option '+(x===r.group?'selected':'')+'>'+x+'</option>').join('')+'</select>')+
       label(event?'日期':'截止日期','<input type="date" name="due" '+(event?'required':'')+' value="'+(r.due||(event?today():''))+'">')+
       label('时间','<input name="clock" type="time" value="'+(r.clock?.slice(0,5)||'')+'">')+
       '<label><input type="checkbox" name="urgent" '+(r.urgent?'checked':'')+'> 标为重点</label>')+
       label('备注','<textarea maxlength="400" name="note">'+esc(r.note)+'</textarea>'))+
     '<div class="bd-buttons">'+(r.id?'<button type="button" class="btn" data-remove>删除</button>':'')+'<button type="submit" class="btn primary">保存</button></div></form>',
     onOpen(bg,close){
       const form=bg.querySelector('form');form.elements.title.focus();
       form.onsubmit=async e=>{
         e.preventDefault();const f=Object.fromEntries(new FormData(form));
         if(!f.title.trim())return;
         if(link&&!/^https?:\/\//i.test(f.note))return PS.toast('请输入 http 或 https 网址');
         Object.assign(f,{due:f.due||null,clock:f.clock||null,urgent:!!f.urgent,progress:f.progress?Number(f.progress):null});
         if(!f.due&&f.clock)return PS.toast('请同时选择日期');
         if(project)f.group='开发';
         if(await board.save({...r,...f}))close();
       };
       form.querySelector('[data-remove]')?.addEventListener('click',async e=>{
         if(e.target.textContent==='删除'){e.target.textContent='确认删除';return}
         if(await board.save(r,true))close();
       });
     }
   });
 }
 // Keep the saved left/right order and the original DOM (including eric-status).
 function stackCards(grid){
   const previous=new WeakMap();
   const motion=matchMedia('(prefers-reduced-motion: reduce)');
   const narrow=matchMedia('(max-width:820px)');
   let frame=0;
   const schedule=()=>{if(!frame)frame=requestAnimationFrame(layout)};
   const sizes=new ResizeObserver(schedule);
   const observed=new Set();
   function layout(){
     frame=0;
     const items=[...grid.querySelectorAll('[data-scope="cards"],.es-detail,#es-msg')];
     for(const el of observed)if(!items.includes(el)){sizes.unobserve(el);observed.delete(el)}
     for(const el of items)if(!observed.has(el)){sizes.observe(el,{box:'border-box'});observed.add(el)}
     const gap=parseFloat(getComputedStyle(grid).columnGap);
     const ends=[0,0];
     const stride=narrow.matches?0:(grid.clientWidth+gap)/2;
     let lane=0;
     const rows=items.filter(el=>el.getClientRects().length)
       .map(el=>({el,height:Math.ceil(el.getBoundingClientRect().height),order:+getComputedStyle(el).order}))
       .sort((a,b)=>a.order-b.order);
     for(const {el,height} of rows){
       const wide=narrow.matches||el.matches('.bd-links,.es-detail,#es-msg');
       const y=wide?Math.max(...ends):ends[lane];
       const bottom=y+height+gap;
       el.style.gridColumn=wide?'1 / -1':String(lane+1);
       el.style.gridRow=(y+1)+' / span '+Math.max(1,height);
       const old=previous.get(el);
       const x=wide?0:lane*stride;
       if(old && old.stride===stride && (old.y!==y||old.x!==x) && !motion.matches){
         old.animation?.cancel();
         old.animation=el.animate([{transform:'translate('+(old.x-x)+'px,'+(old.y-y)+'px)'},{transform:'none'}],
           {duration:340,easing:'cubic-bezier(.22,.86,.24,1.06)'});
       }
       previous.set(el,{y,x,stride,animation:old?.animation});
       if(wide){ends.fill(bottom);lane=0}
       else{ends[lane]=bottom;lane=1-lane}
     }
     grid.classList.add('stacked');
   }
   const changes=new MutationObserver(schedule);
   // Content changes are covered by ResizeObserver. Watch only direct grid items.
   changes.observe(grid,{childList:true});
   const status=grid.querySelector('eric-status');
   if(status)changes.observe(status,{childList:true});
   grid.addEventListener('cardschange',schedule);
   narrow.addEventListener('change',schedule);
   layout();
   return ()=>{
     sizes.disconnect();changes.disconnect();cancelAnimationFrame(frame);
     narrow.removeEventListener('change',schedule);
     grid.removeEventListener('cardschange',schedule);
   };
 }
 class Hub extends HTMLElement{
   connectedCallback(){
     const page=this.getAttribute('view'),home=page==='dashboard';
     this.page=page;this.rows=[];this.full=!home;
     const heading=home?'中控台':({projects:'开发中心',work:'工作中心',tasks:'待办事项',agenda:'日程安排'})[page];
     const sections={
       agenda:card('agenda','<a href="#agenda">全部日程</a>'+add('event')),
       tasks:card('tasks','<a href="#tasks">全部待办</a>'+add('task')),
       projects:card('projects','<a href="#projects">项目管理</a>'+add('project','开发')),
       work:card('work',add('task','工作')),
       mac:card('mac','<button class="btn s" data-refresh>刷新</button>'),
       links:card('links',add('link'))
     };
     const order=home?Object.keys(sections):({work:['work'],projects:['projects','tasks'],agenda:['agenda'],tasks:['tasks']})[page];
     this.innerHTML='<div class="bd-title"><div><h1>'+heading+'</h1><p>'+new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})+'<span id="bd-count"></span></p></div>'+
       '<div class="org-top">'+'<button class="btn s" data-org="bin">回收站</button>'+
       (home?'<button class="btn s" data-org="manage">管理卡片</button><button class="btn primary" data-add="task">'+icon('plus')+' 新建待办</button>':'<a class="btn" href="#dashboard">返回中控台</a>')+
       '</div></div><div class="bd-grid '+(home?'':'bd-full')+'">'+order.map(k=>sections[k]).join('')+'</div>';
     if(home){org.applyCards(this);this.stopStack=stackCards(this.querySelector('.bd-grid'))}
     this.onclick=e=>{
       const b=e.target.closest('button');if(!b)return;
       if(b.hasAttribute('data-work-toggle')){
         this.workExpanded=!this.workExpanded;
         this.drawWork();
         this.querySelector('[data-work-toggle]')?.focus({preventScroll:true});
         return;
       }
       const {add,group,edit:id}=b.dataset;
       if(add)edit(this,{kind:add,group:page==='projects'?'开发':group||'日常'});
       if(id||b.dataset.org==='edit')edit(this,this.rows.find(r=>r.id===(id||b.closest('[data-oid]').dataset.oid)));
     };
     this.onchange=async e=>{
       const id=e.target.dataset.check;
       if(id){const r=this.rows.find(r=>r.id===id);if(!await this.save({...r,done:!r.done}))e.target.checked=r.done}
     };
     this.reload();
     const refresh=this.querySelector('[data-refresh]');
     if(refresh){
       refresh.onclick=async()=>{
         try{
           const m=await PS.api('GET','/api/metrics');
           this.slot('mac',Object.entries(m).map(([k,v])=>'<p>'+esc(k)+' · '+esc(v)+'</p>').join('')||empty('当前系统暂无数据'));
         }catch{this.slot('mac',empty('读取失败，请稍后重试'))}
       };
       refresh.click();
     }
     this.day=today();this.timer=setInterval(()=>{if(this.day!==today())PS.route()},30000);
   }
   disconnectedCallback(){this.stopStack?.();clearInterval(this.timer)}
   slot(k,s){const div=this.querySelector('[data-slot="'+k+'"]');if(div)div.innerHTML=s}
   async save(r,remove=false){
     if(this.busy)return false;
     this.busy=true;
     try{await PS.api('POST',api+'?remove='+remove,r);await this.reload();if(r.kind==='project')PS.projects.notify();return true}
     catch(e){PS.toast('无法保存，请检查输入或刷新后重试','warn');return false}
     finally{this.busy=false}
   }
   async reload(){
     try{this.rows=await PS.api('GET',api); if(this.querySelector('.bd-projects'))this.index=await PS.api('GET','/api/eric/projects').catch(()=>null)}
     catch{for(const k of ['agenda','tasks','projects','links','work'])this.slot(k,empty('本地记录暂不可用'));return}
     this.render();
   }
   render(){
     const rows=this.rows, d=today();
     const sort=(a,b)=>Number(a.done)-Number(b.done)||Number(b.urgent)-Number(a.urgent)||(a.due||'z').localeCompare(b.due||'z');
     const tasks=rows.filter(r=>r.kind==='task').sort(sort);
     const events=rows.filter(r=>r.kind==='event'||(r.kind==='task'&&r.due)).sort((a,b)=>(a.due+(a.clock||'z')).localeCompare(b.due+(b.clock||'z')));
     const plan=events.filter(r=>r.due===d);
     const list=(key,arr,msg)=>arr.length?org.sort(key,arr).slice(0,this.full?undefined:4).map(r=>entry(r,key)).join(''):empty(msg);
     const count=this.querySelector('#bd-count');
     if(count&&this.page==='dashboard')count.textContent=' · 今日 '+plan.length+' 项安排 · '+tasks.filter(r=>!r.done).length+' 项待办';
     this.slot('agenda',list('agenda',this.full?events:plan,'今天没有日程。添加安排后，到期任务也会显示在这里。'));
     this.slot('tasks',list('tasks',tasks.filter(r=>this.page==='projects'?r.group==='开发':this.full||!r.done),'暂无待办事项'));
     PS.projects.list(this);
     this.workTasks=tasks.filter(r=>r.group==='工作');
     this.drawWork();
     const shortcuts=[['#projects','开发中心','board'],['#work','工作中心','users']];
     this.slot('links','<div class="bd-links">'+shortcuts.map(([url,title,i])=>'<a href="'+url+'">'+icon(i)+title+'</a>').join('')+
       org.sort('links',rows.filter(r=>r.kind==='link')).map(r=>'<span data-scope="links" data-oid="'+r.id+'">'+org.grip()+'<a href="'+esc(r.note)+'" target="_blank" rel="noopener noreferrer">'+icon('ext')+esc(r.title)+'</a>'+org.actions()+'</span>').join('')+'</div>');
   }
   drawWork(){
     if(!this.querySelector('[data-slot="work"]'))return;
     const tasks=this.workTasks, limit=4;
     const items=org.sort('work',this.full?tasks:tasks.filter(r=>!r.done));
     const more=items.length>limit, expanded=more&&!!this.workExpanded;
     const shown=this.full||expanded?items:items.slice(0,limit);
     const toggle=more?'<button data-work-toggle aria-expanded="'+expanded+'">'+
       (expanded?'收起 ↑':'展开其余 '+(items.length-limit)+' 条 ↓')+'</button>':'';
     const footer=this.full?'':'<div class="bd-work-more">'+
       '<span>待跟进 '+items.length+' 条</span>'+toggle+'<a href="#work">全部事项 ('+tasks.length+') ›</a></div>';
     const med=this.querySelector('.bd-med')?.innerHTML||'';
     this.slot('work',(shown.map(r=>entry(r,'work')).join('')||empty('暂无待跟进的工作事项'))+
       footer+'<div class="bd-med">'+med+'</div>');
   }
 }
 PS.editBoard=edit;
 customElements.define('eric-board',Hub);
 for(const key of ['dashboard','projects','work','agenda','tasks']){
   PS.pages[key]=()=>PS.shell(['agenda','tasks'].includes(key)?'dashboard':key,[],'<eric-board view="'+key+'"></eric-board>','mid');
 }
})();
