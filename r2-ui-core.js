const storageText = {
  loading: ['正在读取本地记录…','ローカルの記録を読み込み中…'],
  blocked: ['旧版页面仍在打开。请关闭旧标签页或旧版主屏幕窗口，再重新打开；不要清除网站数据。','旧版が開いています。古いタブやホーム画面の旧版を閉じて開き直してください。サイトデータは消去しないでください。'],
  unreadable: ['无法安全读取本地记录，未初始化或清空数据。请保留现有数据并重新打开。','ローカルの記録を安全に読み込めません。初期化や消去はしていません。データを残したまま開き直してください。'],
  disconnected: ['数据库连接已关闭。请先复制未保存的文字，再重新打开。','保存先との接続が切れました。未保存の文をコピーしてから開き直してください。'],
  conflict: ['数据已在另一页面更改。此次没有写入，当前表单未清空。请先复制草稿，再重开并核对最新记录。','別の画面でデータが変更されました。今回は保存せず、入力内容を残しています。下書きをコピーしてから開き直し、最新の記録を確認してください。'],
  quota: ['本地空间不足，此次没有写入，现有记录未改动。','保存容量が不足しています。今回は保存せず、既存の記録は変更していません。'],
  failed: ['未能完成保存。请保留草稿并核对记录后再试。','保存を完了できませんでした。下書きを残し、記録を確認してからやり直してください。'],
  savedDraft: ['上一次已保存；较新的编辑没有提交，草稿已保留。请先复制，再重开记录。','前回の保存は完了しました。その後の編集は未保存で、入力欄に残しています。コピーしてから記録を開き直してください。'],
  render: ['已保存，但画面未能刷新。请重新打开核对，不要重复保存。','保存しましたが、画面を更新できませんでした。再保存せず、開き直して確認してください。'],
  readFile: ['读不到备份文件，现有记录未改动。','バックアップファイルを読み込めません。既存の記録は変更していません。'],
  invalid: ['备份格式无效：','バックアップ形式が無効です：'],
  noUndo: ['没有可直接撤销的恢复，或恢复后已有新记录。现有数据未改动。','取り消せる復元がないか、復元後に新しい記録があります。既存のデータは変更していません。'],
  undo: ['撤销最近一次恢复','直近の復元を取り消す'],
  undoAsk: ['还原到最近一次恢复之前？有后续修改时不会执行。','直近の復元前に戻しますか？復元後に変更があった場合は実行しません。'],
  localCopy: ['JSON 含未加密的照片与文字，请保存在私人位置。','JSON に暗号化されていない写真と文章が含まれます。安全な場所に保管してください。'],
  emergency: ['应急回退版：可安全保存和导出，暂不开放覆盖恢复或撤销。','緊急復旧版：保存とエクスポートは利用できます。上書き復元と取り消しは一時停止しています。'],
  current: ['当前','現在'], incoming: ['备份','バックアップ'],
  counts: ['档案 / 记录 / 照片','プロフィール / 記録 / 写真'],
  restoreAsk: ['备份将覆盖当前资料。要现在恢复吗？','バックアップで現在の記録を上書きします。復元しますか？']
};
const st = key => lang === 'en' ? enStorage[key] : storageText[key][lang === 'ja' ? 1 : 0];
function writeError(e) {
    if (e?.code === 'conflict') return st('conflict');
    if (e?.code === 'undo-unavailable') return st('noUndo');
    if (e?.name === 'QuotaExceededError') return st('quota');
    if (e?.code === 'unreadable') return st('unreadable');
    if (!db || e?.name === 'InvalidStateError') return st('disconnected');
    return st('failed');
}
const readFailure = e => (!db || e?.name === 'InvalidStateError') ? st('disconnected') : st('unreadable');
function storageClosed() { db=null; status(st('disconnected')); }
async function saveWork(work, onSaved) {
    if (busy) return false;
    if (!db) { status(st('disconnected')); return false; }
    busy=true;
    let next;
    try { next=await work(db); }
    catch (e) { status(writeError(e)); return false; }
    finally { busy=false; }
    data=next;
    presentSaved(onSaved);
    return true;
}
function presentSaved(onSaved) {
    try { status(onSaved?.() === false ? st('savedDraft') : '已保存到此浏览器'); }
    catch (_) { status(st('render')); }
}
function refreshUnlessEditing() { if (!document.querySelector('#view form')) render(); }
function commitOperation(op, onSaved=refreshUnlessEditing) {
    return saveWork(connection => store.commit(connection,op),onSaved);
}
function opFor(screen, type, entity, value, expected) {
    const id=(value||expected).id;
    return {type,entity,id,value,expected,rev:screen.rev,epoch:screen.epoch,entityRev:store.entityRevision(screen,entity,id)};
}
function newDraft(form) {
    const draft={revision:0};
    const mark=()=>{ draft.revision++; };
    form.addEventListener('input',mark);
    form.addEventListener('change',mark);
    return draft;
}
async function draftPhoto(draft,file) {
    if(!file){draft.file=null;draft.encoding=null;return '';}
    if(draft.file!==file || !draft.encoding){
        draft.file=file;
        const work=photo(file);
        draft.encoding=work;
        work.catch(()=>{if(draft.encoding===work)draft.encoding=null;});
    }
    return draft.encoding;
}
function savedDraftView(draft,revision,onSaved) {
    return ()=>draft.revision===revision ? onSaved() : false;
}
function revisitDraft(draft) {
    if(!draft.confirmed)return false;
    // The previous transaction completed. Retry rendering, not writing or encoding.
    presentSaved(draft.confirmed);
    return true;
}
async function saveDraft(draft,revision,op,onSaved) {
    const show=savedDraftView(draft,revision,onSaved);
    if(await commitOperation(op,show))draft.confirmed=show;
}
async function exportCurrent() {
    try {
        const current = await store.read(db);
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([store.exportJSON(current)],{type:'application/json'}));
        a.download='little-lives-backup-'+new Date().toISOString().slice(0,10)+'.json';
        document.body.append(a);
        try { a.click(); } finally { a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),60000); }
    } catch (e) { status(readFailure(e)); }
}
function countText(key, state) {
    const {lives,records,photos}=store.summary(state);
    return st(key)+': '+lives+' / '+records+' / '+photos;
}
async function importFile(input, file) {
    if (!file || busy) return;
    let source,candidate,current;
    try {
        try { source=await file.text(); }
        catch (_) { if (input.isConnected) status(st('readFile')); return; }
        try { candidate=await store.validateBackup(source); }
        catch (e) { if (input.isConnected) status(st('invalid')+(e?.field||'JSON')); return; }
        try { current=await store.read(db); }
        catch (e) { if (input.isConnected) status(readFailure(e)); return; }
        if (!input.isConnected || busy) return;
        const message=[st('restoreAsk'),st('counts'),countText('current',current),countText('incoming',candidate)].join('\n');
        if (confirm(message)) await saveWork(connection=>store.restore(connection,candidate,current.rev),refreshUnlessEditing);
    } finally {
        if (input.isConnected) { input.value=''; input.dispatchEvent(new Event('change')); }
    }
}
async function undoLatest(control) {
    if (busy) return;
    let current;
    try { current=await store.read(db); }
    catch (e) { status(readFailure(e)); return; }
    if (control.isConnected && !busy && confirm(st('undoAsk'))) {
        await saveWork(connection=>store.undo(connection,current.rev),refreshUnlessEditing);
    }
}

function photo(file){return new Promise((resolve,reject)=>{setTimeout(()=>reject(Error(tr("照片处理超时"))),15000);if(!file)return resolve('');let im=new Image(),url=URL.createObjectURL(file);im.onload=()=>{try{let c=document.createElement('canvas'),scale=Math.min(1,1200/Math.max(im.width,im.height));c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',.82))}catch(e){reject(e)}finally{URL.revokeObjectURL(url)}};im.onerror=()=>{URL.revokeObjectURL(url);reject(Error(tr("无法读取照片")))};im.src=url})}
function quickAction(l,a,screen){
  let attempt,confirmed=false;
  return async ()=>{
    if(busy)return;
    if(confirmed){presentSaved(refreshUnlessEditing);return;}
    if(!attempt)attempt=opFor(screen,'add','record',{id:uid(),life:l.id,action:a,time:Date.now(),note:'',photo:''});
    confirmed=await commitOperation(attempt);
  };
}