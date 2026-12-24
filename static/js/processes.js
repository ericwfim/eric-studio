(() => {
  async function request(target) {
    const res = await fetch('/api/eric/processes' + (target ? '/stop' : ''), {
      method: target ? 'POST' : 'GET',
      headers: {'X-Studio-Process':'1', 'Content-Type':'application/json'},
      body: target ? JSON.stringify(target) : undefined,
      signal: AbortSignal.timeout(8000)
    });
    const data = await res.json();
    if (!res.ok) throw Error(typeof data.detail === 'string' ? data.detail : '操作失败，请刷新后重试');
    return data;
  }

  PS.processes = () => PS.modal({
    title:'进程管理', wide:true,
    body:`<div class="pm-tools">
        <input type="search" placeholder="搜索进程名或 PID" aria-label="搜索进程名或 PID">
        <label><input type="checkbox"> 显示受保护进程</label>
        <button class="btn s" id="pm-refresh">刷新</button>
      </div>
      <div class="pm-grid pm-head">
        <span>进程名称</span><span>PID</span>
        <button data-sort="cpu">CPU</button><button data-sort="memory">内存</button><span>操作</span>
      </div>
      <div id="pm-list"></div>
      <div class="pm-meta"><span id="pm-count">正在读取…</span><span>内存为常驻内存 · 多核 CPU 可超过 100%</span></div>`,
    foot:`<span role="status" id="pm-note">请先保存工作，再结束进程。</span>
      <button class="btn s" hidden id="pm-cancel">取消</button>
      <button class="btn s danger" hidden id="pm-confirm"></button>`,
    onOpen(bg) {
      bg.classList.add('pm');
      const q = s => bg.querySelector(s);
      const list=q('#pm-list'), search=q('[type=search]'), all=q('[type=checkbox]');
      const note=q('#pm-note'), cancel=q('#pm-cancel'), confirm=q('#pm-confirm'), refresh=q('#pm-refresh');
      let rows=[], sort='cpu', direction=-1, pending=null, busy=false;
      function render() {
        const term=search.value.trim().toLowerCase();
        const visible=rows.filter(r => (all.checked || r.ticket) &&
          (r.name.toLowerCase().includes(term) || String(r.pid).includes(term)));
        visible.sort((a,b)=> direction*(a[sort]-b[sort]) || a.pid-b.pid);
        bg.querySelectorAll('[data-sort]').forEach(b=>{
          b.textContent=(b.dataset.sort==='cpu'?'CPU':'内存')+
            (b.dataset.sort===sort ? (direction===-1?' ↓':' ↑') : '');
        });
        q('#pm-count').textContent=visible.length+' 个进程';
        list.innerHTML=visible.map(r=>`<div class="pm-grid pm-row" data-pid="${r.pid}">
          <strong title="${PS.esc(r.name)}">${PS.esc(r.name)}</strong><span>${r.pid}</span>
          <span>${r.cpu.toFixed(1)}%</span><span>${r.memory>=1024?(r.memory/1024).toFixed(2)+' GiB':r.memory+' MiB'}</span>
          ${r.ticket?'<button class="btn s">结束</button>':'<small>受保护</small>'}</div>`).join('') ||
          '<p>没有匹配的进程</p>';
        list.scrollTop=0;
      }
      function lock(value) {
        for(const el of bg.querySelectorAll('.modal-b button,.modal-b input')) el.disabled=value;
      }
      function reset(message) {
        pending=null;
        confirm.hidden=cancel.hidden=true;
        lock(false);
        q('.pm-picked')?.classList.remove('pm-picked');
        note.textContent=message;
      }
      async function load() {
        busy=true;
        lock(true);
        try { rows=await request(); render(); }
        catch(e) { note.textContent='列表读取失败，请重试。'+e.message; }
        finally { lock(false); busy=false; }
      }
      list.onclick=e=>{
        if(busy || pending || !e.target.closest('button')) return;
        const row=e.target.closest('.pm-row');
        const r=rows.find(r=>r.pid===Number(row.dataset.pid));
        pending={pid:r.pid,ticket:r.ticket,force:false};
        row.classList.add('pm-picked');
        lock(true);
        note.textContent=`结束「${r.name}」(PID ${r.pid})？未保存的内容可能丢失。`;
        confirm.textContent='确认结束';
        confirm.hidden=cancel.hidden=false;
        cancel.focus({preventScroll:true});
      };
      cancel.onclick=()=>reset('已取消');
      confirm.onclick=async()=>{
        if(busy || !pending) return;
        busy=true;
        confirm.disabled=cancel.disabled=true;
        const {pid,force}=pending;
        const name=rows.find(r=>r.pid===pid).name;
        note.textContent='正在等待进程退出…';
        try {
          const result=await request(pending);
          if (!result.exited && !force) {
            pending.force=true;
            note.textContent=`「${name}」(PID ${pid}) 仍在运行。强制结束会立即中断工作，可能丢失数据。`;
            confirm.textContent='强制结束';
            cancel.focus();
            return;
          }
          reset(result.exited ? `已结束「${name}」(PID ${pid})` : '进程仍在运行，请稍后刷新');
        } catch(e) { reset('未能确认退出。'+e.message); }
        finally { busy=false; confirm.disabled=cancel.disabled=false; }
        await load();
      };
      search.oninput=all.onchange=render;
      bg.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{
        direction=sort===b.dataset.sort ? -direction : -1;
        sort=b.dataset.sort;
        render();
      });
      refresh.onclick=load;
      load().then(()=>search.focus());
    }
  });
})();
