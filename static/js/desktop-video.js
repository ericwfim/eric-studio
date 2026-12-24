(() => {
  const endpoint = '/api/eric/desktop-video';
  const t = (cn,en) => PS.lang === 'en' ? en : cn;
  const title = () => t('Mac 动态壁纸','Mac Live Wallpaper');
  const prompt = () => t('拖入视频或点击选择，立即设为桌面壁纸','Drop or choose a video to set it as your desktop');
  const tip = () => t('视频仅保存在本机，静音循环播放。关闭动态壁纸可恢复原桌面。','Saved on this Mac and looped silently. Turn off to restore your desktop.');
  let receive;
  PS.desktopVideo = (files) => {
    PS.modal({
      title: title(),
      body: `<button id="dv-drop">${PS.icon('film')}<strong>${prompt()}</strong>
        <span class="sub">MP4 · MOV · M4V　≤ 1 GB</span></button>
        <input type="file" hidden id="dv-file" accept=".mp4,.mov,.m4v,video/mp4,video/quicktime">
        <div id="dv-summary"><span id="dv-state"></span><b id="dv-name"></b></div>
        <div role="status" id="dv-info"></div>`,
      foot: `<button class="btn" hidden id="dv-stop" style="margin-right:auto">${t('关闭壁纸','Turn off')}</button>
        <button class="btn" data-close>${t('完成','Done')}</button>
        <button class="btn primary" hidden id="dv-toggle"></button>`,
      onOpen(bg) {
        bg.classList.add('dv-panel');
        const q = id => bg.querySelector('#dv-'+id);
        const drop=q('drop'), input=q('file'), info=q('info'), toggle=q('toggle'), stop=q('stop');
        let busy=false, seq=0, state='off';
        function render(data) {
          state=data.state;
          q('state').textContent = {playing:t('播放中','Playing'),paused:t('已暂停','Paused'),off:t('未开启','Off')}[state];
          q('name').textContent = q('name').title = data.name;
          stop.hidden=state==='off';
          toggle.hidden=!data.name;
          toggle.textContent=state==='playing'?t('暂停','Pause'):state==='paused'?t('继续播放','Resume'):t('重新启用','Enable');
        }
        async function run(action='',file,quiet=false) {
          if(busy)return;
          const id=++seq;
          busy=!!action;
          if(!quiet){
            info.classList.remove('error');
            info.textContent=file?t('正在加载视频…','Loading video…'):tip();
          }
          drop.disabled=stop.disabled=toggle.disabled=busy;
          try {
            const headers={'X-Eric-Action':'desktop-video'};
            if(file) headers['X-Video-Name']=encodeURIComponent(file.name);
            const result=await fetch(endpoint+(action?'/'+action:''),action?{method:'POST',headers,body:file}:{cache:'no-store'});
            const data=await result.json();
            if(id!==seq)return;
            if(!result.ok)throw new Error(typeof data.detail==='string'?data.detail:t('操作失败','Action failed'));
            render(data);
            if(!quiet)info.textContent=tip();
            if(action&&!bg.isConnected)PS.toast(title()+' · '+q('state').textContent);
          }catch(e){
            if(id!==seq||quiet)return;
            info.classList.add('error');
            info.textContent=e instanceof TypeError?t('请检查工作台本机服务。','Check the local service.'):e.message;
            if(!bg.isConnected)PS.toast(info.textContent);
          }finally{
            if(id===seq)busy=drop.disabled=stop.disabled=toggle.disabled=false;
          }
        }
        receive = list => {
          if(busy)return;
          const f=list[0];
          if(list.length!==1 || !/\.(mp4|mov|m4v)$/i.test(f.name) || !f.size || f.size>1024**3){
            info.classList.add('error');
            info.textContent=t('请一次选择一个不超过 1 GB 的 MP4、MOV 或 M4V 视频。','Choose one MP4, MOV or M4V up to 1 GB.');
            return;
          }
          run('upload',f);
        };
        drop.onclick=()=>input.click();
        input.onchange=()=>{if(input.files.length)receive(input.files);input.value=''};
        toggle.onclick=()=>run(state==='playing'?'pause':'resume');
        stop.onclick=()=>run('stop');
        run();
        if(files)receive(files);
        const timer=setInterval(()=>{
          if(!bg.isConnected){clearInterval(timer);return}
          if(!document.hidden)run('',null,true);
        },2000);
      }
    });
  };
  // Limit dashboard drops to videos. Preserve other modules' import targets and card sorting.
  const clear=()=>{
    document.querySelector('#dv-hint')?.remove();
    document.querySelector('#dv-drop')?.classList.remove('dragging');
  };
  function drag(e){
    const dt=e.dataTransfer;
    if(!dt?.types.includes('Files'))return;
    const panel=document.querySelector('.modal-bg:last-of-type') || document.querySelector('.modal-bg');
    if(panel && !panel.classList.contains('dv-panel'))return;
    if(!panel && !document.querySelector('eric-board[view="dashboard"]'))return;
    e.preventDefault();
    if(e.type==='drop'){
      clear();
      if(panel)receive(dt.files);
      else if([...dt.files].some(f=>f.type.startsWith('video/')||/\.(mp4|mov|m4v)$/i.test(f.name)))PS.desktopVideo(dt.files);
      return;
    }
    dt.dropEffect='copy';
    if(panel)document.querySelector('#dv-drop').classList.add('dragging');
    else if(!document.querySelector('#dv-hint') && [...dt.items].some(i=>i.type.startsWith('video/')||!i.type)){
      const hint=document.createElement('div');
      hint.id='dv-hint';
      hint.innerHTML=PS.icon('film')+t('松开即可设为 Mac 动态壁纸','Drop to set your Mac wallpaper');
      document.body.appendChild(hint);
    }
  }
  window.addEventListener('dragover',drag);
  window.addEventListener('drop',drag);
  window.addEventListener('dragleave',e=>{if(!e.relatedTarget)clear()});
  window.addEventListener('dragend',clear);
  window.addEventListener('blur',clear);
})();
