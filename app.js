'use strict';
let busy=false,db,data=null,page='home',selected=null,origin=null,chooseOrigin=null,formContext=null,statusTimer;
const store=globalThis.LittleLivesStore;
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random();
const safePhoto=s=>typeof s==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)?s:'';
const placeholder='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Cpath fill=%22%23e7ebdf%22 d=%22M0 0h100v100H0z%22/%3E%3Cpath fill=%22%238ba184%22 d=%22M34 67Q34 31 70 27q1 35-33 36l-8 12-3-3 27-30z%22/%3E%3C/svg%3E';
const icons={home:'<path d="M3 11 12 3l9 8v10h-6v-7H9v7H3z"/>',book:'<path d="M12 5v16M3 4q5-2 9 2 4-4 9-2v15q-5-2-9 2-4-4-9-2z"/>',settings:'<path d="M3 7h18M3 17h18"/><circle cx="8" cy="7" r="3" fill="#f8f6ef"/><circle cx="16" cy="17" r="3" fill="#f8f6ef"/>'};
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[n]}</svg>`;
const lifeOf=id=>data.lives.find(x=>x.id===id);
const recOf=id=>data.records.find(x=>x.id===id);
const langName={zh:'简体中文',ja:'日本語',en:'English'};
const journal={filter:'all',life:'',month:''};
let detailScope={filter:'all',life:'',month:''};
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const timeOf=t=>fmt(t,{hour:'2-digit',minute:'2-digit',hour12:false});
const timeInput=t=>{const d=new Date(t);return Number.isFinite(+d)?new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16):''};
const monthLabel=m=>{const [y,mo]=m.split('-').map(Number);return fmt(new Date(y,mo-1,1),{year:'numeric',month:'long'})};
const newest=(a,b)=>b.time-a.time;
// Classification derives from the saved entry only, never from mutable profile tasks.
function isMoment(r){return r.action==='成长日记'||r.action==='成长瞬间'||!!String(r.note||'').trim()||!!safePhoto(r.photo)}
function relativeDay(t){
 const a=new Date(t),b=new Date();
 const n=Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/86400000);
 return n===0?tr('今天'):n===1?tr('昨天'):n>1?(lang==='ja'?n+'日前':lang==='en'?n+' days ago':n+'天前'):dayKey(t);
}
function age(l){
 if(!l.birthday)return '';
 const a=new Date(l.birthday+'T00:00:00'),b=new Date();if(!Number.isFinite(+a)||a>b)return '';
 const m=(b.getFullYear()-a.getFullYear())*12+b.getMonth()-a.getMonth()-(b.getDate()<a.getDate()?1:0);
 const d=Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/86400000);
 if(lang==='en')return m>=12?Math.floor(m/12)+'y'+(m%12?' '+m%12+'m':''):m>0?m+' mo':d+' d';
 return m>=12?Math.floor(m/12)+'年'+(m%12?m%12+(lang==='ja'?'か月':'个月'):''):m>0?m+(lang==='ja'?'か月':'个月'):d+(lang==='ja'?'日':'天');
}
function clearStatus(){
 clearTimeout(statusTimer);
 for(const el of document.querySelectorAll('#status,.form-status,.settings-status')){
  el.textContent='';el.classList.remove('toast','issue');
 }
}
function status(message){
 clearStatus();if(!message)return;
 const saved=message==='已保存到此浏览器';
 const el=saved?$('status'):document.querySelector('.form-status,.settings-status')||$('status');
 const name=saved?(page==='settings'?message:page==='detail'&&activeFeedback==='member'?'已保存':'已记录'):message;
 el.textContent=tr(name);el.classList.add(saved?'toast':'issue');
 if(saved){activeFeedback='';statusTimer=setTimeout(clearStatus,1800);}
}
let activeFeedback='';
function go(p,id=null,scroll=0){
 clearStatus();closeSheet();page=p;selected=id;render();window.scrollTo(0,scroll);
}
const here=()=>({page,selected,scroll:window.scrollY});
function returnTo(x){go(x?.page||'home',x?.selected??null,x?.scroll??0)}
const b=(text,action='',id='',cls='')=>`<button type="button" class="${cls}" data-act="${action}" data-id="${esc(id)}">${esc(text)}</button>`;
const svgButton=(label,action,html)=>`<button type="button" aria-label="${esc(tr(label))}" data-act="${action}">${html}</button>`;
function brand(){return `<header><div class="brand"><span class="brand-mark"><img src="./assets/brand-original.jpg" alt=""></span><div><h1>生生</h1><small style="font-family:Georgia;letter-spacing:1px">Little Lives</small></div></div>${svgButton('设置','settings',icon('settings'))}</header>`}
function subhead(title,back='home',right=''){return `<header class="member-head">${b('‹ '+tr('返回'),back)}<strong>${esc(tr(title))}</strong>${right||'<span></span>'}</header>`}
function nav(){
 $('nav').innerHTML=['editor','settings','choose','member'].includes(page)?'':`<nav class="nav">
 <button type="button" data-act="home" ${page==='home'||page==='detail'?'class="active" aria-current="page"':''}>${icon('home')}${esc(tr('我的家'))}</button>
 <button type="button" data-act="choose"><span class="plus" aria-hidden="true">＋</span>${esc(tr('记录'))}</button>
 <button type="button" data-act="journal" ${page==='journal'?'class="active" aria-current="page"':''}>${icon('book')}${esc(tr('成长手记'))}</button></nav>`;
}
function homeHTML(){
 const latest=data.records.filter(isMoment).sort(newest)[0];
 return brand()+`<div class="home-intro"><h2>${esc(tr('芸芸众生 · 生生不息'))}</h2><button type="button" class="home-add" data-act="add-member" aria-label="${esc(tr('添加成员'))}">＋</button></div>
 <div class="grid">${data.lives.map(l=>{
  const last=data.records.filter(r=>r.life===l.id&&!isMoment(r)).sort(newest)[0];
  return `<button type="button" class="tile" data-act="detail" data-id="${esc(l.id)}"><img src="${safePhoto(l.photo)||placeholder}" alt=""><div class="name serif">${esc(l.name)}</div>
  <div class="meta">${esc(l.species||tr(l.kind==='plant'?'植物':'宠物'))}${age(l)?' · '+esc(age(l)):''}</div>
  <div class="last-care">${last?esc(actionLabel(last.action))+' · '+esc(relativeDay(last.time)):esc(tr('暂无养护记录'))}</div></button>`;
 }).join('')}</div>${data.lives.length?'':`<div class="empty">${esc(tr('记录植物与宠物的日常养护和成长。'))}<p>${b(tr('添加成员'),'add-member','','primary')}</p></div>`}
 ${latest?`<section class="home-recent"><div class="line"><h2>${esc(tr('最近动态'))}</h2>${b(tr('查看手记')+' ›','journal-reset')}</div><button type="button" class="recent-preview" data-act="journal-reset">
 ${safePhoto(latest.photo)?`<img src="${latest.photo}" alt="">`:''}<div class="grow"><small>${esc(lifeOf(latest.life)?.name)} · ${esc(relativeDay(latest.time))}</small>
 <p>${esc(latest.note||actionLabel(latest.action))}</p></div><span class="quiet" aria-hidden="true">›</span></button></section>`:''}`;
}
function quickButtons(l,stamp=false){
 return l.tasks.map((t,i)=>`<button type="button" data-quick="${i}" data-id="${esc(l.id)}">${esc(actionLabel(t))}${stamp?`<small>${data.records.some(r=>r.life===l.id&&r.action===t)?esc(tr('已记录')):'—'}</small>`:''}</button>`).join('');
}
function detailHTML(l){
 return `<header>${b('‹ '+tr('返回'),'home')}${svgButton('编辑成员信息','member-menu','···')}</header>
 ${safePhoto(l.photo)?`<button type="button" class="hero-button" data-act="zoom-life" data-id="${esc(l.id)}" aria-label="${esc(tr('查看照片'))}"><img class="hero" src="${l.photo}" alt=""></button>`:`<img class="hero" src="${placeholder}" alt="">`}
 <div class="line detail-identity"><h2>${esc(l.name)}</h2><small>${esc(age(l))}</small></div><small>${esc(l.species||tr(l.kind==='plant'?'植物':'宠物'))}</small>
 <div class="care">${quickButtons(l,true)}</div>${b('＋ '+tr('记录'),'record',l.id,'primary')}<h2 class="section">${esc(tr('成长手记'))}</h2>${entries(l.id,detailScope)}`;
}
function chooseHTML(){
 return `<header class="member-head">${b(tr('取消'),'return')}<strong>${esc(tr('选择成员'))}</strong><span></span></header>
 ${data.lives.length?data.lives.map(l=>`<div class="row"><img src="${safePhoto(l.photo)||placeholder}" alt=""><div class="grow"><div class="serif member-name">${esc(l.name)}</div><div class="care compact">${quickButtons(l)}</div></div>
 <button type="button" data-act="record" data-id="${esc(l.id)}" aria-label="${esc(tr('记录')+'：'+l.name)}">＋</button></div>`).join(''):`<div class="empty">${esc(tr('请先添加成员。'))}<p>${b(tr('添加成员'),'add-member','','primary')}</p></div>`}`;
}
function recordActions(r){return `<div class="record-actions">${b(tr('编辑'),'edit-record',r.id)}${b(tr('删除'),'remove-record',r.id,'danger')}</div>`}
function recordPhoto(r){return safePhoto(r.photo)?`<button type="button" class="entry-photo" data-act="zoom-record" data-id="${esc(r.id)}" aria-label="${esc(tr('查看照片'))}"><img src="${r.photo}" alt="${esc(tr('成长照片'))}"></button>`:'';}
function momentHTML(r){
 return `<article class="entry"><small>${esc(lifeOf(r.life)?.name)} · ${esc(timeOf(r.time))}</small>${recordPhoto(r)}
 <p>${esc(String(r.note||'').trim()?r.note:actionLabel(r.action))}</p>${recordActions(r)}</article>`;
}
function entries(id,scope){
 const rs=data.records.filter(r=>(!id||r.life===id)&&(!scope.life||r.life===scope.life)&&(!scope.month||dayKey(r.time).startsWith(scope.month))&&
   (scope.filter==='all'||(scope.filter==='moment')===isMoment(r))).sort(newest);
 const days=new Map();
 for(const r of rs){const d=dayKey(r.time);if(!days.has(d))days.set(d,[]);days.get(d).push(r);}
 let month='';
 return [...days].map(([day,list])=>{
  const m=day.slice(0,7), heading=m!==month?`<h2 class="journal-month">${esc(monthLabel(m))}</h2>`:'';month=m;
  const groups=new Map(),blocks=[];
  for(const r of list){
   if(isMoment(r)){blocks.push(momentHTML(r));continue;}
   if(!groups.has(r.life)){const group={life:r.life,records:[]};groups.set(r.life,group);blocks.push(group);}
   groups.get(r.life).records.push(r);
  }
  return heading+`<div class="journal-day"><div class="day-anchor"><span class="serif">${day.slice(8)}</span><small>${esc(fmt(list[0].time,{weekday:'short'}))}</small></div><div class="day-content">${blocks.map(g=>typeof g==='string'?g:`<section class="care-group"><div class="line"><strong>${esc(lifeOf(g.life)?.name)}</strong><small>${g.records.length} · ${esc(tr('养护'))}</small></div>
  ${g.records.map(r=>`<details class="care-item"><summary>${esc(actionLabel(r.action))}<span aria-hidden="true">⌄</span></summary><small>${esc(timeOf(r.time))} ${esc(r.note)}</small>${recordPhoto(r)}${recordActions(r)}</details>`).join('')}</section>`).join('')}</div></div>`;
 }).join('')||`<p class="subtle">${esc(tr('暂无记录'))}</p>`;
}
const opts=(list,value)=>list.map(([k,label])=>`<option value="${esc(k)}"${k===value?' selected':''}>${esc(label)}</option>`).join('');
function journalHTML(){
 const months=[...new Set(data.records.map(r=>dayKey(r.time).slice(0,7)))].sort().reverse();
 return brand()+`<h2 class="journal-title">${esc(tr('成长手记'))}</h2><div class="filters">${[['all','全部'],['moment','成长瞬间'],['care','日常养护']].map(([k,t])=>`<button type="button" data-act="filter" data-id="${k}" class="${journal.filter===k?'active':''}" aria-pressed="${journal.filter===k}">${esc(tr(t))}</button>`).join('')}</div>
 <div class="line journal-filters"><select id="byLife" aria-label="${esc(tr('成员'))}">${opts([['',tr('全部成员')],...data.lives.map(l=>[l.id,l.name])],journal.life)}</select>
 <select id="byMonth" aria-label="${esc(tr('月份'))}">${opts([['',tr('所有月份')],...months.map(m=>[m,monthLabel(m)])],journal.month)}</select></div>${entries(null,journal)}`;
}
function settingsHTML(){
 return subhead('设置')+`<div class="settings-row"><label for="language">${esc(tr('语言'))}</label><select id="language">${opts(Object.entries(langName),lang)}</select></div>
 <h2 class="section">${esc(tr('数据管理'))}</h2><div class="settings-status" role="alert"></div><div class="settings-row">${b(tr('导出备份'),'export')}</div>
 <div class="settings-row"><label for="restore" class="file-label">${esc(tr('恢复备份'))}</label><input id="restore" class="sr-only" type="file" accept=".json,application/json"></div>
 <div class="settings-row">${b(st('undo'),'undo')}</div>
 <p class="subtle">${esc(tr('仅保存在当前浏览器，不会跨设备同步。'))}</p><p class="subtle">${esc(st('localCopy'))}</p><small>生生 · Little Lives V0.3.3</small>`;
}
function startMember(l){
 origin=here();formContext={screen:data,old:l||null,id:l?.id||uid(),tasks:l?[...l.tasks]:['喂食','换水'],kind:l?.kind==='plant'?'plant':'pet'};
 go('member',l?.id);
}
function memberHTML(c){
 const l=c.old||{};
 return `<form id="memberForm"><div class="member-head">${b(tr('取消'),'return')}<strong>${esc(tr(c.old?'编辑成员':'添加成员'))}</strong><button type="submit">${esc(tr('保存'))}</button></div>
 <div class="portrait"><label for="portraitFile" class="portrait-trigger" aria-label="${esc(tr('添加照片'))}">${safePhoto(l.photo)?`<img src="${l.photo}" alt="">`:'＋'}</label>
 <small>${esc(tr(safePhoto(l.photo)?'更换照片':'添加照片（可选）'))}</small><input id="portraitFile" class="sr-only" type="file" accept="image/*"></div>
 <div class="member-fields"><label class="field">${esc(tr('名字'))}<input id="memberName" required maxlength="80" value="${esc(l.name)}" placeholder="${esc(tr('请输入名字'))}"></label>
 <div class="field">${esc(tr('类别'))}<div class="category-switch">${['pet','plant'].map(k=>`<button type="button" data-act="kind" data-id="${k}" aria-pressed="${k===c.kind}" class="${k===c.kind?'chosen':''}">${esc(tr(k==='pet'?'宠物':'植物'))}</button>`).join('')}</div></div>
 <label class="field">${esc(tr('品种'))}<input id="memberSpecies" value="${esc(l.species)}" placeholder="${esc(tr('请输入品种'))}"></label>
 <div class="field datefield"><label for="birthday">${esc(tr('生日或到家日期'))}</label><label class="date-control" for="birthday"><span id="dateCaption"></span><span aria-hidden="true">›</span>
 <input id="birthday" aria-label="${esc(tr('生日或到家日期'))}" type="date" value="${esc(l.birthday)}"></label><button type="button" class="clear-date" data-act="clear-date" id="clearBirthday">${esc(tr('清除日期'))}</button></div></div>
 <h2 class="section">${esc(tr('养护项目'))}</h2><div id="taskUI"></div><p class="subtle">${esc(tr('点击项目名称可修改，历史记录不受影响。'))}</p><p class="form-status" role="alert"></p></form>`;
}
function taskRender(){
 const c=formContext,ui=$('taskUI');if(!ui)return;
 const index=c.taskIndex;
 ui.innerHTML=`<div class="tasklist">${c.tasks.map((t,i)=>`<div class="tasktag">${b(actionLabel(t),'task-edit',i)}<button type="button" data-act="task-remove" data-id="${i}" aria-label="${esc(tr('删除养护项目'))}">×</button></div>`).join('')}
 ${b('＋ '+tr('添加项目'),'task-edit',-1,'task-add')}</div>${index===undefined?'':`<div class="taskinput"><input id="tasktext" aria-label="${esc(tr('自定义养护项目'))}" placeholder="${esc(tr('自定义养护项目'))}" maxlength="40" value="${index<0?'':esc(actionLabel(c.tasks[index]))}">
 ${b(tr('确定'),'task-confirm','','chip')}${b(tr('取消'),'task-cancel')}</div>`}`;
 if(index!==undefined)$('tasktext').focus();
}
function wireMember(c){
 const f=$('memberForm'), draft=newDraft(f);c.draft=draft;
 const dateCaption=()=>{const date=$('birthday').value;$('dateCaption').textContent=date?date.replace(/-/g,'.'):tr('请选择日期');$('clearBirthday').hidden=!date;};
 dateCaption();$('birthday').addEventListener('input',dateCaption);$('birthday').addEventListener('change',dateCaption);
 taskRender();
 let preview='';
 $('portraitFile').addEventListener('change',e=>{
  if(preview)URL.revokeObjectURL(preview);
  const file=e.currentTarget.files[0], label=f.querySelector('.portrait-trigger');
  label.replaceChildren();
  if(file){preview=URL.createObjectURL(file);const img=document.createElement('img');img.src=preview;img.alt='';label.append(img);}
  else if(safePhoto(c.old?.photo)){const img=document.createElement('img');img.src=c.old.photo;img.alt='';label.append(img);}
  else label.textContent='＋';
 });
 c.cleanup=()=>{if(preview)URL.revokeObjectURL(preview);};
 f.onsubmit=async e=>{
  e.preventDefault();if($('tasktext')){document.querySelector('[data-act="task-confirm"]')?.click();return;}
  const submit=f.querySelector('[type=submit]');if(submit.disabled||revisitDraft(draft))return;
  const name=$('memberName').value.trim();if(!name)return status('请输入名字');
  const rev=draft.revision, old=c.old, file=$('portraitFile').files[0];
  const value={...(old||{}),id:c.id,name,kind:c.kind,species:$('memberSpecies').value,birthday:$('birthday').value,tasks:[...c.tasks]};
  submit.disabled=true;submit.textContent=tr('正在保存…');
  try{
    value.photo=await draftPhoto(draft,file)||old?.photo||'';
    await saveDraft(draft,rev,opFor(c.screen,old?'edit':'add','life',value,old),()=>{
      if(!f.isConnected)return;activeFeedback='member';go('detail',c.id);
    });
  }catch(e){if(f.isConnected)status(tr('保存失败：')+(e.message||e));}
  finally{submit.disabled=false;submit.textContent=tr('保存');}
 };
}
function startRecord(l,r){
 origin=page==='choose'?chooseOrigin:here();
 formContext={screen:data,life:l,old:r||null,id:r?.id||uid(),time:timeInput(r?.time??Date.now()),action:r?.action==='成长日记'?'成长瞬间':r?.action||'成长瞬间',removed:false};
 go('editor',l.id);
}
function editorHTML(c){
 const l=c.life,r=c.old||{}, choices=[...new Set(['成长瞬间',...l.tasks])];
 return `<form id="recordForm"><header class="editor-head">${b(tr('取消'),'return')}<strong>${esc(tr('记录'))}</strong><button type="submit" class="primary">${esc(tr('保存'))}</button></header>
 <div class="editor"><div class="row"><img src="${safePhoto(l.photo)||placeholder}" alt=""><span class="serif member-name">${esc(l.name)}</span></div>
 <div class="filters composer-options">${choices.map((t,i)=>`<button type="button" data-act="record-action" data-id="${i}" class="${c.action===t?'active':''}" aria-pressed="${c.action===t}">${esc(actionLabel(t))}</button>`).join('')}
 <button type="button" data-act="record-other" class="${choices.includes(c.action)?'':'active'}" aria-pressed="${!choices.includes(c.action)}">${esc(tr('自定义事件'))}</button></div>
 <div id="customEvent" ${choices.includes(c.action)?'hidden':''}><label class="sr-only" for="recordAction">${esc(tr('事件'))}</label><input id="recordAction" type="text" value="${esc(actionLabel(c.action))}" placeholder="${esc(tr('自定义事件'))}"></div>
 <label class="sr-only" for="recordNote">${esc(tr('想记下什么？'))}</label><textarea id="recordNote" placeholder="${esc(tr('想记下什么？'))}">${esc(r.note)}</textarea>
 <div class="media"><span id="mediaPreview"></span><label class="addmedia" for="recordPhoto" aria-label="${esc(tr('选择照片'))}">＋</label><input id="recordPhoto" type="file" accept="image/*" class="sr-only"></div>
 <p class="subtle">${esc(tr('照片 · 短视频（15秒，后续支持）'))}</p><div class="row time-row"><label for="recordTime"><small>${esc(tr('时间'))}</small></label><input id="recordTime" type="datetime-local" required value="${esc(c.time)}"></div>
 <p class="form-status" role="alert"></p></div></form>`;
}
function wireRecord(c){
 const f=$('recordForm'),draft=newDraft(f);
 c.draft=draft;c.choices=[...new Set(['成长瞬间',...c.life.tasks])];c.custom=!c.choices.includes(c.action);
 let preview='';
 const showPhoto=()=>{
  if(preview)URL.revokeObjectURL(preview);preview='';
  const box=$('mediaPreview'),file=$('recordPhoto').files[0];let src='';
  if(file){preview=URL.createObjectURL(file);src=preview;}
  else if(!c.removed)src=safePhoto(c.old?.photo);
  box.replaceChildren();box.hidden=!src;
  if(src){const img=document.createElement('img');img.src=src;img.alt='';const open=document.createElement('button');open.type='button';open.className='preview-image';open.setAttribute('aria-label',tr('查看照片'));open.onclick=()=>view(src,src===preview);open.append(img);box.append(open);
   const remove=document.createElement('button');remove.type='button';remove.dataset.act='photo-remove';remove.setAttribute('aria-label',tr('移除照片'));remove.textContent='×';box.append(remove);}
 };
 c.showPhoto=showPhoto;c.cleanup=()=>{if(preview)URL.revokeObjectURL(preview);};
 $('recordPhoto').addEventListener('change',showPhoto);showPhoto();
 f.onsubmit=async e=>{
  e.preventDefault();const submit=f.querySelector('[type=submit]');
  if(submit.disabled||revisitDraft(draft))return;
  const old=c.old, input=$('recordAction').value.trim();
  let action=c.custom?(c.choices.find(t=>actionLabel(t)===input)||input):c.action;
  if(old&&((!c.custom&&old.action==='成长日记'&&action==='成长瞬间')||(c.custom&&input===actionLabel(old.action))))action=old.action;
  const t=$('recordTime').value, time=old&&t===c.time?old.time:new Date(t).getTime();
  if(!action)return status('请输入事件');
  if(!Number.isFinite(time))return status('请选择时间');
  const revision=draft.revision,file=$('recordPhoto').files[0],remove=c.removed;
  const value={...(old||{}),id:c.id,life:c.life.id,action,time,note:$('recordNote').value};
  submit.disabled=true;submit.textContent=tr('正在保存…');
  try{
   value.photo=await draftPhoto(draft,file)||(remove?'':old?.photo||'');
   await saveDraft(draft,revision,opFor(c.screen,old?'edit':'add','record',value,old),()=>{
    if(f.isConnected){activeFeedback='record';returnTo(origin);}
   });
  }catch(e){if(f.isConnected)status(tr('保存失败：')+(e.message||e));}
  finally{submit.disabled=false;submit.textContent=tr('保存');}
 };
}
function confirmSheet(title,notes,commit){
 const dlg=$('sheetDialog');if(dlg.open)dlg.close();
 const box=document.createElement('div');box.className='sheet';box.innerHTML=`<strong>${esc(title)}</strong>${notes?`<small>${esc(notes)}</small>`:''}${b(tr('确认删除'),'','','danger')}${b(tr('取消'))}`;
 const buttons=box.querySelectorAll('button');buttons[0].onclick=commit;buttons[1].onclick=closeSheet;
 dlg.replaceChildren(box);dlg.showModal();
}
function closeSheet(){const d=$('sheetDialog');if(d.open)d.close();}
function memberMenu(){
 const dlg=$('sheetDialog');const l=lifeOf(selected), screen=data;
 const box=document.createElement('div');box.className='sheet';box.innerHTML=b(tr('编辑成员信息'))+b(tr('删除成员'),'','','danger')+b(tr('取消'));
 const buttons=box.querySelectorAll('button');
 buttons[0].onclick=()=>{closeSheet();startMember(l);};
 buttons[1].onclick=()=>confirmSheet(tr('删除成员')+' '+l.name+'？',tr('此操作会同时删除该成员的全部记录。'),async()=>{
   if(busy)return;closeSheet();await commitOperation(opFor(screen,'delete','life',null,l),()=>{
    if(page==='detail'&&selected===l.id){if(journal.life===l.id)journal.life='';go('home');}
    else refreshUnlessEditing();
   });
 });
 buttons[2].onclick=closeSheet;dlg.replaceChildren(box);dlg.showModal();
}
$('sheetDialog').addEventListener('click',e=>{if(e.target===e.currentTarget)closeSheet();});
function view(src,isLocalPreview=false){
 if(!safePhoto(src)&&!(isLocalPreview&&src.startsWith('blob:')))return;
 $('zoomImage').src=src;$('zoomImage').alt=tr('成长照片');$('closeZoom').setAttribute('aria-label',tr('关闭'));
 $('zoom').setAttribute('aria-label',tr('查看照片'));$('zoom').showModal();document.documentElement.classList.add('photo-open');
}
$('closeZoom').onclick=()=>$('zoom').close();
$('zoom').addEventListener('click',e=>{if(e.target===e.currentTarget)e.currentTarget.close();});
$('zoom').addEventListener('close',()=>{document.documentElement.classList.remove('photo-open');$('zoomImage').removeAttribute('src');});
function selectAction(index,other=false){
 const c=formContext;c.custom=other;
 if(!other)c.action=c.choices[index];
 $('customEvent').hidden=!other;
 for(const el of document.querySelectorAll('.composer-options button')){
  const on=other?el.dataset.act==='record-other':el.dataset.act==='record-action'&&Number(el.dataset.id)===index;
  el.classList.toggle('active',on);el.setAttribute('aria-pressed',String(on));
 }
 if(other)$('recordAction').focus();
 c.draft.revision++;
}
function memberTask(action,i){
 const c=formContext;
 if(action==='task-edit')c.taskIndex=i;
 else if(action==='task-cancel')delete c.taskIndex;
 else if(action==='task-remove'){c.tasks.splice(i,1);delete c.taskIndex;c.draft.revision++;}
 else{
  const input=$('tasktext').value.trim();if(!input)return;
  const key=c.tasks.find(t=>actionLabel(t)===input)||Object.keys(uiWords).filter(k=>['喂食','换水','浇水','观察','晒背','施肥','检查土壤'].includes(k)).find(k=>tr(k)===input)||input;
  if(c.tasks.some((t,i)=>i!==c.taskIndex&&(t===key||actionLabel(t)===input)))return status('该养护项目已存在');
  if(c.taskIndex<0)c.tasks.push(key);else c.tasks[c.taskIndex]=key;
  delete c.taskIndex;c.draft.revision++;
 }
 clearStatus();taskRender();
}
function clickHandler(e){
 const btn=e.target.closest('[data-act]');if(!btn||btn.disabled||!data)return;
 const {act,id}=btn.dataset;
 if(act==='return'){returnTo(page==='choose'?chooseOrigin:origin);return;}
 if(act==='home'||act==='settings'||act==='journal'){go(act);return;}
 if(act==='journal-reset'){Object.assign(journal,{filter:'all',life:'',month:''});go('journal');return;}
 if(act==='choose'){chooseOrigin=here();go('choose');return;}
 if(act==='detail'){detailScope={filter:'all',life:'',month:''};go('detail',id);return;}
 if(act==='record'){startRecord(lifeOf(id));return;}
 if(act==='edit-record'){const r=recOf(id);if(r)startRecord(lifeOf(r.life),r);return;}
 if(act==='add-member'){startMember(null);return;}
 if(act==='member-menu'){memberMenu();return;}
 if(act==='zoom-record'){view(recOf(id)?.photo);return;}
 if(act==='zoom-life'){view(lifeOf(id)?.photo);return;}
 if(act==='export'){exportCurrent();return;}
 if(act==='undo'){undoLatest(btn);return;}
 if(act==='filter'){journal.filter=id;render();return;}
 if(act==='remove-record'){
  const r=recOf(id),screen=data;if(!r)return;
  confirmSheet(tr('删除这条记录？'),'',()=>{if(busy)return;closeSheet();commitOperation(opFor(screen,'delete','record',null,r));});return;
 }
 if(page==='editor'){
  if(act==='record-action')selectAction(Number(id));
  if(act==='record-other')selectAction(0,true);
  if(act==='photo-remove'){formContext.removed=true;$('recordPhoto').value='';formContext.draft.revision++;formContext.showPhoto();}
 }
 if(page==='member'){
  if(act.startsWith('task-'))memberTask(act,Number(id));
  if(act==='clear-date'){$('birthday').value='';$('birthday').dispatchEvent(new Event('change',{bubbles:true}));}
  if(act==='kind'&&formContext.kind!==id){
   formContext.kind=id;formContext.draft.revision++;delete formContext.taskIndex;
   if(!formContext.old)formContext.tasks=id==='plant'?['浇水','观察']:['喂食','换水'];
   for(const b of document.querySelectorAll('.category-switch button')){const on=b.dataset.id===id;b.classList.toggle('chosen',on);b.setAttribute('aria-pressed',String(on));}
   taskRender();
  }
 }
}
$('main').addEventListener('click',clickHandler);
$('nav').addEventListener('click',clickHandler);
function render(){
 const v=$('view');document.documentElement.lang=locale();document.documentElement.dataset.screen=page;
 const l=selected&&lifeOf(selected);
 if((page==='detail'||page==='editor')&&!l){page='home';selected=null;}
 if(page!=='member'&&page!=='editor'&&formContext){formContext.cleanup?.();formContext=null;}
 v.innerHTML=page==='detail'?detailHTML(l):page==='choose'?chooseHTML():page==='journal'?journalHTML():page==='settings'?settingsHTML():page==='member'?memberHTML(formContext):page==='editor'?editorHTML(formContext):homeHTML();
 nav();
 for(const btn of v.querySelectorAll('[data-quick]')){
  const row=lifeOf(btn.dataset.id),action=row.tasks[Number(btn.dataset.quick)];
  btn.onclick=quickAction(row,action,data);
 }
 if(page==='journal'){
  $('byLife').onchange=e=>{journal.life=e.target.value;render();};
  $('byMonth').onchange=e=>{journal.month=e.target.value;render();};
 }
 if(page==='member')wireMember(formContext);
 if(page==='editor')wireRecord(formContext);
 if(page==='settings'){
  $('language').onchange=e=>{clearStatus();lang=e.target.value;try{localStorage.setItem('little-lives-lang',lang);}catch(_){}render();};
  $('restore').onchange=e=>importFile(e.currentTarget,e.currentTarget.files[0]);
 }
}
(async()=>{
 status(st('loading'));
 try{
  db=await store.connect({onBlocked:()=>status(st('blocked')),onVersionChange:storageClosed,onClose:storageClosed});
  data=await store.read(db);render();status('');
 }catch(_){
  db?.close();db=null;data=null;$('view').replaceChildren();$('nav').replaceChildren();status(st('unreadable'));
 }
})();
