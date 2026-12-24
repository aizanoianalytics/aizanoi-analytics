/** Private Notepad implementation. Shared services arrive only as capabilities. */
import { createRevisionTracker } from './revision.js';

const esc=(v)=>String(v??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DOWNLOAD_URL_LIFETIME_MS=60000;
const TEXT_NAME=/\.(?:txt|md|markdown|csv|tsv|log|json|xml|yml|yaml|ini|css|m?js|ts|html?|svg|srt|tex)$/i;
const TEXT_MIME=/^(?:text\/|application\/(?:json|javascript|xml)$)/i;
const MIME_BY_EXTENSION={md:'text/markdown',csv:'text/csv',json:'application/json',xml:'text/xml',css:'text/css',js:'text/javascript',mjs:'text/javascript',html:'text/html',htm:'text/html'};
const isTextNode=(node)=>node.kind==='file'&&(TEXT_MIME.test(node.mime||'')||TEXT_NAME.test(node.name||''));
/** Keep what a file already is: saving data.json must not turn it into plain text. */
const mimeFor=(name,current='')=>TEXT_MIME.test(current)?current:MIME_BY_EXTENSION[String(name).split('.').pop().toLowerCase()]||'text/plain';

export async function mountNotepad({container,options,capabilities}){
  const {filesystem,dialog,notifications,sound}=capabilities;
  const revision=createRevisionTracker();
  const NEW_NAME='Untitled.txt';
  // `file` is the open Workspace document: { id, version, mime, place }, or null for a note that was never saved.
  let file=null,fileName=NEW_NAME,eol='\n',lastSavedAt=null,loadSeq=0,closed=false,saving=null,recovered=false;
  const downloads=new Map();

  container.innerHTML=`<div class="az-app-shell"><div class="az-app-toolbar"><strong data-notepad-title>Notepad</strong><span class="az-system-spacer"></span><span class="az-app-caption" data-note-location>Not saved yet</span></div><div class="az-notepad"><div class="az-notepad-menu" role="toolbar" aria-label="Notepad actions"><button class="az-button" type="button" data-note-action="new">New</button><button class="az-button" type="button" data-note-action="open" aria-expanded="false">Open…</button><button class="az-button" type="button" data-note-action="save" aria-keyshortcuts="Control+S Meta+S">Save</button><button class="az-button" type="button" data-note-action="saveas">Save as…</button><button class="az-button" type="button" data-note-action="download">Download</button><span class="az-system-spacer"></span><span class="az-notepad-status" data-note-status>New document</span></div><textarea class="az-notepad-text" data-note-text spellcheck="false" aria-label="Text editor" placeholder="Start typing…"></textarea><div class="az-notepad-files" data-note-list hidden role="region" aria-labelledby="az-note-list-title"><div class="az-notepad-files-head"><strong id="az-note-list-title" tabindex="-1" data-note-list-title>Open a document</strong><button class="az-button" type="button" data-note-close-list>Close</button></div><div data-note-items></div></div></div></div>`;
  const find=(name)=>container.querySelector(`[${name}]`);
  const titleEl=find('data-notepad-title'),locationEl=find('data-note-location'),statusEl=find('data-note-status'),textEl=find('data-note-text'),listEl=find('data-note-list'),itemsEl=find('data-note-items');
  const openBtn=container.querySelector('[data-note-action="open"]');

  const drafts=filesystem.createDraftKeeper({
    key:'notepad',
    snapshot:()=>revision.dirty?{text:textEl.value,fileName,eol,file}:null,
  });
  const report=(error)=>{notifications.notify('Notepad',error?.message||'Something went wrong. Your text was kept.','error');};

  function render(){
    const dirty=revision.dirty;
    titleEl.textContent=`${dirty?'*':''}${fileName} — Notepad`;
    locationEl.textContent=file?`Saved to Workspace · ${file.place}`:'Not saved yet';
    statusEl.textContent=dirty?(recovered?'Recovered unsaved text':'Unsaved changes'):file?(lastSavedAt?`Saved · ${lastSavedAt.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}`:'Saved document'):'New document';
    drafts.changed();
  }
  const placeOf=(location)=>location.folders.slice(1).map((folder)=>folder.name).join(' / ')||'Workspace';
  const describe=(location)=>({id:location.node.id,version:location.node.contentVersion??null,mime:location.node.mime||'',place:placeOf(location)});

  /* ---- Saving ---- */
  function save(asNew){
    if(saving)return saving;
    saving=writeFile(asNew).finally(()=>{saving=null;});
    return saving;
  }

  /** Ask for a name; returns the file to write into (an existing one after "Replace") or null when cancelled. */
  async function chooseTarget(asNew,reason){
    const name=await dialog.prompt({title:asNew?'Save as':'Save document',message:`${reason}It will be kept in Workspace · Text.`,label:'Document name',defaultValue:fileName,confirmLabel:'Save'});
    if(!name)return null;
    const same=(await filesystem.childrenOf(filesystem.documentsId)).find((node)=>node.kind==='file'&&node.name.toLowerCase()===name.trim().toLowerCase());
    if(!same)return{name};
    const choice=await dialog.confirm({title:'File already exists',message:`There is already a file called "${same.name}". Replace it, or keep both?`,kind:'warn',confirmLabel:'Replace',secondaryLabel:'Keep both',cancelLabel:'Cancel'});
    if(choice==='ok')return{name:same.name,node:same};
    return choice==='secondary'?{name}:null;
  }

  async function writeFile(asNew){
    const generation=revision.generation;
    const stale=()=>closed||generation!==revision.generation;
    let target=null;
    if(file&&!asNew){
      const location=await filesystem.locateNode(file.id);
      if(location&&!location.trashed)target={name:location.node.name,node:location.node,expectedVersion:file.version};
      else target=await chooseTarget(false,location?`"${fileName}" is in the Recycle Bin, so choose a name for a new copy. `:`"${fileName}" was deleted, so choose a name for a new copy. `);
    }else target=await chooseTarget(asNew,'');
    if(!target||stale())return false;

    const write=async()=>{
      const snap=revision.snapshot();
      const text=eol==='\r\n'?textEl.value.replace(/\n/g,'\r\n'):textEl.value;
      const blob=new Blob([text],{type:mimeFor(target.name,target.node?.mime)});
      const node=target.node
        ?await filesystem.updateFileContent(target.node.id,blob,{expectedVersion:target.expectedVersion})
        :await filesystem.createFile({name:target.name,parent:filesystem.documentsId,blob,mime:blob.type});
      return{snap,node};
    };
    let result;
    try{result=await write();}
    catch(error){
      if(error?.code!=='conflict'||stale())throw error;
      const choice=await dialog.confirm({title:'File changed elsewhere',message:`"${target.name}" was changed in another window or tab after you opened it. Overwrite that version, or save your text as a second file?`,kind:'warn',confirmLabel:'Overwrite',secondaryLabel:'Save a copy',cancelLabel:'Cancel'});
      if(stale()||!['ok','secondary'].includes(choice))return false;
      target=choice==='ok'?{name:target.name,node:target.node}:{name:target.name};
      result=await write();
    }
    const {snap,node}=result;
    const location=await filesystem.locateNode(node.id);
    if(closed||!revision.markSaved(snap))return false;
    file=location?describe(location):{id:node.id,version:node.contentVersion??null,mime:node.mime||'',place:'Documents'};
    fileName=node.name;
    lastSavedAt=new Date();
    recovered=false;
    render();
    sound.play('notification');
    notifications.notify('Notepad',`${node.name} saved to Workspace ${file.place}.${revision.dirty?' Newer edits are still unsaved.':''}`,'system');
    return !revision.dirty;
  }

  /** @returns true when the current text may be replaced or closed. */
  async function resolveUnsaved(){
    const generation=revision.generation;
    if(saving)await saving.catch(()=>{});
    if(closed||generation!==revision.generation)return false;
    if(!revision.dirty)return true;
    const choice=await dialog.confirm({title:'Unsaved changes',message:`Save changes to ${fileName} before continuing?`,kind:'warn',confirmLabel:'Save',secondaryLabel:'Discard',cancelLabel:'Cancel'});
    if(closed||generation!==revision.generation)return false;
    if(choice==='ok')return save(false);
    return choice==='secondary';
  }

  /* ---- Opening ---- */
  function show(text,next){
    ({file=null,fileName=NEW_NAME,eol='\n',lastSavedAt=null}=next);
    textEl.value=text;
    recovered=false;
    revision.baseline();
    render();
  }
  async function loadFile(id){
    const seq=++loadSeq;
    if(!(await resolveUnsaved())||closed||seq!==loadSeq)return false;
    const editRev=revision.snapshot().rev;
    const location=await filesystem.locateNode(id);
    const content=location?.node.kind==='file'?await filesystem.readFileText(id):null;
    if(closed||seq!==loadSeq)return false;
    if(!content)throw new Error('This file can no longer be read. It may have been deleted.');
    if(content.binary)throw new Error(`${location.node.name} is not a text file, so Notepad did not open it.`);
    if(revision.snapshot().rev!==editRev){notifications.notify('Notepad','You kept typing while the file was loading, so it was not opened. Open it again to replace the text.','error');return false;}
    show(content.text,{file:describe(location),fileName:location.node.name,eol:content.eol,lastSavedAt:location.node.updatedAt?new Date(location.node.updatedAt):null});
    if(content.encoding==='windows-1254')notifications.notify('Notepad',`${fileName} uses an older Windows encoding. Saving it here stores it as UTF-8.`,'system');
    return true;
  }
  async function newDocument(){
    const seq=++loadSeq;
    if(!(await resolveUnsaved())||closed||seq!==loadSeq)return;
    show('',{});
    hideList();
    textEl.focus({preventScroll:true});
  }
  function recover(draft){
    file=draft.file&&typeof draft.file.id==='string'?{id:draft.file.id,version:draft.file.version??null,mime:String(draft.file.mime||''),place:String(draft.file.place||'Documents')}:null;
    fileName=String(draft.fileName||NEW_NAME);
    eol=draft.eol==='\r\n'?'\r\n':'\n';
    textEl.value=draft.text;
    recovered=true;
    revision.baseline();revision.markDirty();
    render();
  }

  /* ---- File list ---- */
  function showList(){listEl.hidden=false;openBtn.setAttribute('aria-expanded','true');(itemsEl.querySelector('[data-note-open]')||listEl.querySelector('[data-note-close-list]')).focus({preventScroll:true});}
  function hideList({restore=null}={}){if(listEl.hidden)return;listEl.hidden=true;openBtn.setAttribute('aria-expanded','false');if(restore==='opener')openBtn.focus({preventScroll:true});else if(restore==='text')textEl.focus({preventScroll:true});}
  async function refreshList(){
    const docs=(await filesystem.childrenOf(filesystem.documentsId)).filter(isTextNode);
    itemsEl.innerHTML=docs.length?docs.map((node)=>`<button class="az-button az-notepad-file" type="button" data-note-open="${esc(node.id)}">${esc(node.name)} <small>${filesystem.formatSize(node.size)}</small></button>`).join(''):'<p class="az-notepad-empty">No text documents yet.</p><button class="az-button az-button-primary" type="button" data-note-action="save">Save this note as the first one</button>';
  }

  function releaseDownload(url){clearTimeout(downloads.get(url));downloads.delete(url);URL.revokeObjectURL(url);}
  function download(){
    const text=eol==='\r\n'?textEl.value.replace(/\n/g,'\r\n'):textEl.value;
    const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),link=document.createElement('a');
    link.href=url;
    link.download=/\.[a-z0-9]{1,8}$/i.test(fileName)?fileName:`${fileName}.txt`;
    link.click();
    // Some browsers read the blob after the click returns, so the address stays valid for a while.
    downloads.set(url,setTimeout(()=>releaseDownload(url),DOWNLOAD_URL_LIFETIME_MS));
  }

  const actions={
    new:newDocument,
    save:async()=>{if(await save(false))hideList({restore:'text'});},
    saveas:()=>save(true),
    download,
    open:async()=>{if(!listEl.hidden){hideList({restore:'opener'});return;}await refreshList();if(!closed)showList();},
  };
  async function handleAction(event){
    const openId=event.target.closest('[data-note-open]')?.dataset.noteOpen;
    if(openId){if(await loadFile(openId))hideList({restore:'text'});return;}
    if(event.target.closest('[data-note-close-list]')){hideList({restore:'opener'});return;}
    const action=event.target.closest('[data-note-action]')?.dataset.noteAction;
    if(!action)return;
    sound.play('click');
    await actions[action]();
  }
  const handleClick=(event)=>{handleAction(event).catch(report);};
  const handleInput=()=>{revision.touch();render();};
  const handleKeyDown=(event)=>{
    if(event.key==='Escape'&&!listEl.hidden){event.preventDefault();event.stopPropagation();hideList({restore:'opener'});return;}
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='s'){event.preventDefault();event.stopPropagation();save(event.shiftKey).catch(report);}
  };
  textEl.addEventListener('input',handleInput);container.addEventListener('click',handleClick);container.addEventListener('keydown',handleKeyDown);

  function onOpen(newOptions){const id=newOptions?.fileId;if(id&&(id!==file?.id||!revision.dirty))loadFile(id).catch(report);}
  async function beforeClose(){
    // The shell only sees true or false, so a failed save has to be explained here.
    const allowed=await resolveUnsaved().catch((error)=>{report(error);return false;});
    if(allowed)drafts.release();
    return allowed;
  }

  const draft=drafts.read();
  if(draft){recover(draft);queueMicrotask(()=>onOpen(options));}
  else{
    revision.baseline();
    if(options?.fileId)await loadFile(options.fileId).catch(report);
    render();
  }
  if(!options?.background)queueMicrotask(()=>textEl.focus({preventScroll:true}));

  return{
    cleanup(){
      closed=true;loadSeq+=1;
      drafts.dispose();
      container.removeEventListener('keydown',handleKeyDown);
      textEl.removeEventListener('input',handleInput);
      container.removeEventListener('click',handleClick);
      for(const url of [...downloads.keys()])releaseDownload(url);
    },
    onOpen,beforeClose,
  };
}
