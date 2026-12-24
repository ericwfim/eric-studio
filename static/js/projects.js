(()=>{
const esc=PS.esc, org=PS.organize, api='/api/eric/projects/';
const names={overview:'项目概览',needs:'需求清单',tasks:'开发任务',bugs:'Bug 记录',log:'开发日志',files:'项目文件'};
const sections=Object.keys(names), stages=['未设置','规划中','开发中','测试中','已完成','暂停中'];
const states={needs:['待确认','已确认','待开发','已完成'],tasks:['待开发','进行中','已完成'],bugs:['待处理','修复中','已修复']};
const native=()=>!!window.webkit?.messageHandlers?.parkStudio;
const channel=window.BroadcastChannel?new BroadcastChannel('eric-projects'):null;
const notify=()=>channel?.postMessage('refresh');
channel?.addEventListener('message',()=>{
 const board=document.querySelector('eric-board');
 if(board?.querySelector('.bd-projects'))board.reload();
 document.querySelector('.pj-view')?.refresh();
});
const opts=(values,v)=>values.map(x=>`<option ${v===x?'selected':''}>${x}</option>`).join('');
const href=(id,s='overview')=>'#project/'+id+'/'+s;
function pop(r,section='overview'){
 if(native())PS.nativePost({action:'projectWindow',id:r.id,title:r.title,section});
 else window.open(href(r.id,section),'_blank','popup,width=1100,height=760,noopener');
}
const openBtn=`<button class="pj-pop" title="独立窗口打开" aria-label="独立窗口打开">${PS.icon('ext','sm')}</button>`;
function links(id,counts,active,keys=sections){
 return keys.map(k=>`<a href="${href(id,k)}" ${active===k?'aria-current="page"':''}>${names[k]}${k==='overview'?'':`<small>${counts[k]||0}</small>`}</a>`).join('');
}
async function write(id,data){
 try{const result=await PS.api('POST',api+id,data);notify();return result}
 catch{PS.toast('保存失败，请检查输入。若其他窗口已修改，请刷新后再试','warn')}
}
document.addEventListener('click',e=>{
 document.querySelectorAll('.pj-more[open]').forEach(m=>{if(!m.contains(e.target)||e.target.closest('button'))m.open=false});
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('.pj-more[open]').forEach(m=>m.open=false)});
function list(board){
 const box=board.querySelector('[data-slot=projects]');
 if(!box)return;
 if(!board.index){box.textContent='项目详情读取失败，请刷新重试';return}
 board.expanded??=new Set();
 const all=org.sort('projects',board.rows.filter(r=>r.kind==='project'));
 const archived=r=>!!board.index[r.id]?.archived;
 const rows=all.filter(r=>archived(r)===!!board.archived);
 box.innerHTML=(board.full?`<button class="pj-filter">${board.archived?'‹ 返回当前项目':'已归档 · '+all.filter(archived).length}</button>`:'')+
 (rows.map(r=>{
   const id=r.id, expanded=board.expanded.has(id), info=board.index[id]||{};
   return `<div class="pj-item" data-scope="projects" data-oid="${id}">
    <div class="pj-row">${org.grip()}<button class="pj-fold" aria-expanded="${expanded}" aria-label="展开或收起 ${esc(r.title)}" aria-controls="group-${id}">${PS.icon('right','sm')}</button>
    <a class="pj-title" href="${href(id)}">${esc(r.title)}</a>
    <small>${info.stage||'未设置'}${r.progress==null?'':' · '+r.progress+'%'}</small>${openBtn}
    <details class="pj-more"><summary aria-label="项目操作">⋯</summary><div>
    <button data-edit="${id}">编辑</button><button data-archive>${archived(r)?'取消归档':'归档'}</button><button data-org="delete">删除</button></div></details></div>
    <div id="group-${id}" class="pj-links" ${expanded?'':'hidden'}>${links(id,info.counts||{})}</div></div>`;
 }).join('')||`<p class="bd-empty">${board.archived?'暂无已归档项目':'点击 + 添加开发项目'}</p>`);
 box.onclick=async e=>{
  if(e.target.closest('.pj-filter')){board.archived=!board.archived;list(board);return}
  const el=e.target.closest('.pj-item');if(!el)return;
  const id=el.dataset.oid, r=all.find(x=>x.id===id);
  if(e.target.closest('.pj-fold')){
    const group=el.querySelector('.pj-links');
    group.hidden=!group.hidden;
    el.querySelector('.pj-fold').setAttribute('aria-expanded',String(!group.hidden));
    if(group.hidden)board.expanded.delete(id);else board.expanded.add(id);
  }
  if(e.target.closest('.pj-pop'))pop(r);
  if(e.target.closest('[data-archive]')){
    try{
      const {detail}=await PS.api('GET',api+id);
      if(detail.archived!==archived(r))return board.reload();
      if(await write(id,{...detail,archived:!detail.archived}))await board.reload();
    }catch{PS.toast('无法读取项目，请刷新','warn')}
  }
 };
}
PS.projects={list,notify};
function webUrl(target){
 try{const u=new URL(target);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}
}
function editor(section,old,save){
 const r=old||{},file=section==='files';
 const day=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 PS.modal({title:(old?'编辑 · ':'新增 · ')+names[section],body:`<form class="bd-form">
 <label>标题<input name="title" maxlength="160" required value="${esc(r.title||'')}"></label>
 ${states[section]?`<label>状态<select name="status">${opts(states[section],r.status)}</select></label>`:''}
 ${['tasks','bugs'].includes(section)?`<label>负责人<input name="owner" maxlength="100" value="${esc(r.owner||'')}"></label>`:''}
 ${section==='log'?`<label>日期<input name="day" type="date" required value="${r.day||day}"></label>`:''}
 ${file?`<label>本地绝对路径或网址<input required name="target" maxlength="2048" value="${esc(r.target||'')}"></label>
 ${native()?'<div class="org-top"><button type="button" class="btn s" data-pick="dir">选择目录</button><button type="button" class="btn s" data-pick="file">选择文件</button></div>':''}`:''}
 <label>说明<textarea rows="5" maxlength="8000" name="detail">${esc(r.detail||'')}</textarea></label>
 <div class="bd-buttons"><button type="button" class="btn" data-close>取消</button><button class="btn primary">保存</button></div></form>`,
 onOpen(bg,close){
  const form=bg.querySelector('form');form.elements.title.focus();
  form.querySelectorAll('[data-pick]').forEach(b=>b.onclick=async()=>{
    const path=await PS.pickNativePath({mode:b.dataset.pick});
    if(path){form.elements.target.value=path;form.elements.title.value||=path.split('/').pop()}
  });
  form.onsubmit=async e=>{
   e.preventDefault();
   const data={id:r.id||crypto.randomUUID(),section,status:'',...Object.fromEntries(new FormData(form))};
   data.title=data.title.trim();if(!data.title)return PS.toast('请填写标题');
   if(file){data.target=data.target.trim();if(!data.target.startsWith('/')&&!webUrl(data.target))return PS.toast('请输入以 / 开头的路径或有效的 HTTP(S) 地址')}
   if(await save(data))close();
  };
 }});
}
function record(r){
 const meta=[r.status,r.owner,r.day].filter(Boolean).join(' · ');
 const target=r.section==='files'?r.target:'';
 return `<article data-record="${r.id}"><div class="pj-row"><strong>${esc(r.title)}</strong><small>${esc(meta)}</small>
 <button class="btn s" data-change>编辑</button><button class="btn s" data-drop>删除</button></div>
 ${target?webUrl(target)?`<a href="${esc(target)}" target="_blank" rel="noopener noreferrer">${esc(target)} ↗</a>`:
 `<code>${esc(target)}</code> ${native()?'<button class="btn s" data-show>在访达中显示</button>':''}`:''}
 ${r.detail?`<p>${esc(r.detail)}</p>`:''}</article>`;
}
PS.pages.project=(id,section)=>{
 if(!sections.includes(section))section='overview';
 PS.shell('projects',[],'<div class="pj-view">读取项目中…</div>','mid');
 const root=document.querySelector('.pj-view');
 let seq=0,busy=false;
 const refresh=root.refresh=async()=>{
   const n=++seq;
   try{
    if(!/^[\da-f-]{36}$/i.test(id))throw Error();
    const {item,detail}=await PS.api('GET',api+id);
    if(n===seq&&root.isConnected)draw(item,detail);
   }catch{if(n===seq)root.innerHTML='<a href="#projects">‹ 开发中心</a><p>无法读取项目，请检查本地服务或回收站。</p>'}
 };
 function draw(item,d){
  const overview=section==='overview',counts={},rows=d.records.filter(r=>r.section===section);
  for(const r of d.records)counts[r.section]=(counts[r.section]||0)+1;
  if(section==='log')rows.sort((a,b)=>(b.day||'').localeCompare(a.day||''));
  root.innerHTML=`<a href="#projects">‹ 开发中心</a><div class="pj-row"><h1>${esc(item.title)}</h1>
   ${d.archived?'<small>已归档</small>':''}${openBtn}<button class="btn s" data-base>编辑项目</button></div>
   <div class="pj-tabs">${links(id,counts,section)}</div>
   <section class="card"><div class="pj-row"><h2>${names[section]}</h2>
   ${overview?`<select aria-label="开发状态">${opts(stages,d.stage)}</select>`:'<button class="btn primary" data-new>＋ 新增</button>'}</div>
   ${overview?`<small>完成进度 · ${item.progress==null?'未设置':item.progress+'%'}</small>
     <progress max="100" value="${item.progress??0}"></progress><p>${esc(item.note||'暂无项目介绍，可通过「编辑项目」填写。')}</p>
     <div class="pj-stats">${links(id,counts,'',sections.slice(1))}</div>`:
   rows.map(record).join('')||'<p class="bd-empty">暂无记录，点击「新增」添加第一条。</p>'}</section>`;
  async function commit(delta){
    if(busy)return false;
    busy=true;
    try{if(!await write(id,{...d,...delta}))return false;await refresh();return true}finally{busy=false}
  }
  root.onchange=async e=>{if(e.target.matches('select')&&!await commit({stage:e.target.value}))e.target.value=d.stage};
  root.onclick=e=>{
   const btn=e.target.closest('button');if(!btn)return;
   const r=rows.find(x=>x.id===btn.closest('[data-record]')?.dataset.record);
   if(btn.matches('.pj-pop'))pop(item,section);
   if(btn.matches('[data-base]'))PS.editBoard({async save(row,remove=false){
      try{await PS.api('POST','/api/eric/board?remove='+remove,row);notify();
        if(remove)location.hash='projects';else await refresh();return true}
      catch{PS.toast('保存失败，请刷新后重试','warn');return false}
   }},item);
   if(btn.matches('[data-new],[data-change]'))editor(section,r,data=>commit({records:r?d.records.map(x=>x.id===r.id?data:x):[data,...d.records]}));
   if(btn.matches('[data-show]'))PS.nativePost({action:'revealProject',path:r.target});
   if(btn.matches('[data-drop]'))PS.modal({title:'删除记录',body:`<p>永久删除「${esc(r.title)}」？${section==='files'?'仅移除引用，原文件保留。':''}</p><div class="bd-buttons"><button class="btn" data-close>取消</button><button class="btn primary" data-ok>确认删除</button></div>`,
    onOpen(bg,close){bg.querySelector('[data-ok]').onclick=async()=>{if(await commit({records:d.records.filter(x=>x.id!==r.id)}))close()}}});
  };
 }
 refresh();
};
})();
