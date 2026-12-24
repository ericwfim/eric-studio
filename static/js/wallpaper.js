(()=>{
 const palettes=[
  "radial-gradient(ellipse 80% 92% at -5% 0%,oklch(80% .023 250) 5%,transparent 89%),radial-gradient(ellipse 75% 97% at 110% 10%,oklch(88% .018 215) 10%,transparent 90%),linear-gradient(155deg,oklch(97% .006 260) 38%,oklch(80% .023 250))",
  "radial-gradient(ellipse 80% 92% at -5% 0%,oklch(76% .068 152) 5%,transparent 89%),radial-gradient(ellipse 75% 97% at 110% 10%,oklch(83% .046 175) 10%,transparent 90%),linear-gradient(155deg,oklch(96% .033 99) 38%,oklch(76% .068 152))",
  "radial-gradient(ellipse 80% 92% at -5% 0%,oklch(80% .08 69) 5%,transparent 89%),radial-gradient(ellipse 75% 97% at 110% 10%,oklch(86% .056 44) 10%,transparent 90%),linear-gradient(155deg,oklch(97% .02 96) 38%,oklch(80% .08 69))",
  "radial-gradient(ellipse 80% 92% at -5% 0%,oklch(76% .09 205) 5%,transparent 89%),radial-gradient(ellipse 75% 97% at 110% 10%,oklch(81% .071 234) 10%,transparent 90%),linear-gradient(155deg,oklch(96% .022 190) 38%,oklch(76% .09 205))",
  "radial-gradient(ellipse 80% 92% at -5% 0%,oklch(80% .072 12) 5%,transparent 89%),radial-gradient(ellipse 75% 97% at 110% 10%,oklch(83% .042 351) 10%,transparent 90%),linear-gradient(155deg,oklch(97% .018 55) 38%,oklch(80% .072 12))",
  "radial-gradient(ellipse 80% 92% at -5% 0%,oklch(33% .025 174) 5%,transparent 89%),radial-gradient(ellipse 75% 97% at 110% 10%,oklch(28% .021 220) 10%,transparent 90%),linear-gradient(155deg,oklch(18% .012 196) 38%,oklch(33% .025 174))"
];
 const root=document.documentElement,key='es:wallpaper-v1';
 const defaults={choice:0,opacity:30,photo:'',wash:0,blur:5};
 const photoOK=value=>typeof value==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value);
 let saved={...defaults};
 try{
   const data=JSON.parse(localStorage.getItem(key));
   if(data && Number.isInteger(data.choice)&&data.choice>=0&&data.choice<=6&&
      Number.isInteger(data.opacity)&&data.opacity>=15&&data.opacity<=65&&
      (photoOK(data.photo)||(data.photo===''&&data.choice!==6))){
     saved={...defaults,choice:data.choice,opacity:data.opacity,photo:data.photo};
     for(const [key,max] of [['wash',100],['blur',30]]){
       if(Number.isInteger(data[key])&&data[key]>=0&&data[key]<=max)saved[key]=data[key];
     }
   }
 }catch{}
 function applyEffects({wash,blur,opacity}){
   root.style.setProperty('--wash-alpha',wash/100);
   root.style.setProperty('--panel-blur',blur+'px');
   root.style.setProperty('--panel-alpha',opacity/100);
 }
 function apply(settings){
   applyEffects(settings);
   const {choice,photo}=settings;
   if(!choice){
     delete root.dataset.wall;
     root.style.removeProperty('--wall');
     return;
   }
   root.dataset.wall=choice===6?'photo':choice===5?'ink':'preset';
   root.style.setProperty('--wall',choice===6?'url("'+photo+'")':palettes[choice]);
 }
 apply(saved);

 // Re-encode locally so only a bounded image, without file metadata, is stored.
 async function encode(file){
   const url=URL.createObjectURL(file);
   try{
     const image=new Image();
     image.src=url;
     await image.decode();
     const canvas=document.createElement('canvas');
     for(const limit of [2400,1800,1280]){
       const ratio=Math.min(1,limit/Math.max(image.width,image.height));
       canvas.width=Math.max(1,Math.round(image.width*ratio));
       canvas.height=Math.max(1,Math.round(image.height*ratio));
       const ctx=canvas.getContext('2d');
       ctx.fillStyle='#e7edf1';ctx.fillRect(0,0,canvas.width,canvas.height);
       ctx.drawImage(image,0,0,canvas.width,canvas.height);
       const src=canvas.toDataURL('image/jpeg',.85);
       if(src.length<1800000&&photoOK(src))return src;
     }
     throw Error();
   }finally{URL.revokeObjectURL(url)}
 }

 PS.wallpaper=()=>{
   const en=PS.lang==='en',t=(zh,eng)=>en?eng:zh;
   const names=en?['Moon silver','Sage','Champagne','Sea salt','Dusty rose','Graphite','My photo']:
     ['月光银','鼠尾草','香槟沙','海盐青','玫瑰灰','墨玉黑','我的图片'];
   const draft={...saved};
   const adjustments=[
     ['wash',t('背景遮罩','Background overlay'),0,100,'%'],
     ['blur',t('玻璃模糊度','Glass blur'),0,30,' px'],
     ['opacity',t('玻璃透明度','Glass transparency'),35,85,'%']
   ];
   PS.modal({
     title:t('更换背景','Wallpaper'),
     body:`<div class="wall-grid">${names.map((name,i)=>'<button type="button" data-wall-id="'+i+'"><i></i>'+name+'</button>').join('')}</div>
       <div class="wall-line"><button class="btn s" id="wallPick">${t('选择本机图片','Choose photo')}</button>
       <input hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic" id="wallFile">
       <button class="btn s" id="wallRemove">${t('移除图片','Remove photo')}</button></div>
       ${adjustments.map(([id,label,min,max])=>`<label class="wall-line">${label}<input id="wall-${id}" type="range" min="${min}" max="${max}"><output></output></label>`).join('')}
       <div class="wall-note" role="status"></div>`,
     foot:`<button class="btn" style="margin-right:auto" id="wallReset">${t('恢复默认','Reset')}</button>
       <button class="btn" data-close>${t('取消','Cancel')}</button>
       <button class="btn primary" id="wallSave">${t('应用','Apply')}</button>`,
     onOpen(bg,close){
       const q=s=>bg.querySelector(s),file=q('#wallFile'),note=q('.wall-note');
       bg.classList.add('wall-preview');
       const sliders=adjustments.map(([id,,,,unit])=>{
         const slider=q('#wall-'+id);
         const convert=v=>id==='opacity'?100-v:v;
         const sync=()=>{
           if(slider.valueAsNumber!==convert(draft[id]))slider.value=convert(draft[id]);
           slider.nextElementSibling.textContent=slider.value+unit;
           slider.setAttribute('aria-valuetext',slider.value+unit);
         };
         slider.oninput=()=>{draft[id]=convert(Number(slider.value));sync();queuePreview()};
         return sync;
       });
       const controls=[...bg.querySelectorAll('[data-wall-id]')];
       let pending=0;
       const queuePreview=()=>{
         if(!pending)pending=requestAnimationFrame(()=>{
           pending=0;
           if(bg.isConnected)applyEffects(draft);
         });
       };
       const rollback=new MutationObserver(()=>{
         if(!bg.isConnected){cancelAnimationFrame(pending);rollback.disconnect();apply(saved)}
       });
       rollback.observe(document.body,{childList:true});
       function preview(){
         apply(draft);
         controls.forEach((button,i)=>{
           button.hidden=i===6&&!draft.photo;
           button.setAttribute('aria-pressed',String(i===draft.choice));
           button.querySelector('i').style.backgroundImage=i===6?(draft.photo?'url("'+draft.photo+'")':'none'):i===0?'var(--sky)':palettes[i];
         });
         q('#wallRemove').hidden=!draft.photo;
         sliders.forEach(sync=>sync());
         note.textContent=t('图片仅保存在本机，自动居中裁切。','Photos stay on this device and are cropped to fit.');
       }
       controls.forEach((button,i)=>button.onclick=()=>{draft.choice=i;preview()});
       q('#wallPick').onclick=()=>file.click();
       q('#wallRemove').onclick=()=>{draft.photo='';if(draft.choice===6)draft.choice=0;preview()};
       q('#wallReset').onclick=()=>{Object.assign(draft,defaults);preview()};
       file.onchange=async()=>{
         const f=file.files[0];if(!f)return;
         file.value='';
         const lock=[q('#wallSave'),q('#wallPick'),q('#wallReset'),q('#wallRemove'),...controls];
         lock.forEach(b=>b.disabled=true);
         note.textContent=t('正在处理图片…','Preparing photo…');
         try{
           const photo=await encode(f);
           if(!bg.isConnected)return;
           draft.photo=photo;draft.choice=6;preview();
         }catch{note.textContent=t('无法读取图片，请换一张 JPG 或 PNG。','Try a different JPG or PNG.')}
         finally{lock.forEach(b=>b.disabled=false)}
       };
       q('#wallSave').onclick=()=>{
         try{localStorage.setItem(key,JSON.stringify(draft))}
         catch{note.textContent=t('本机存储不可用，请换一张较小的图片或清理空间。','Storage unavailable. Try a smaller photo or free up space.');return}
         saved={...draft};apply(saved);close();
       };
       preview();
     }
   });
 };
})();
