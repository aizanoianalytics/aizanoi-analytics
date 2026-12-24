/** AizanoiOS Workspace — file explorer over the browser-local virtual file system. */
const esc=(v)=>String(v??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Drawn here rather than with emoji, so a folder looks the same on every system.
const PAGE='<path class="ws-page" d="M12 4h17l9 9v29a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"></path><path class="ws-fold" d="M29 4v9h9z"></path>';
const icon=(name,body)=>`<svg class="ws-icon ws-icon--${name}" viewBox="0 0 48 48">${body}</svg>`;
const ICONS={
  folder:icon('folder','<path class="ws-back" d="M4 12a4 4 0 0 1 4-4h10l5 5h17a4 4 0 0 1 4 4v4H4z"></path><path class="ws-front" d="M4 18h40v18a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"></path>'),
  text:icon('text',`${PAGE}<path class="ws-ink" d="M16 21h16M16 27h16M16 33h10"></path>`),
  image:icon('image',`${PAGE}<circle class="ws-dot" cx="19" cy="21" r="3"></circle><path class="ws-dot" d="M14 37l8-9 5 5 3-3 5 7z"></path>`),
  audio:icon('audio',`${PAGE}<path class="ws-ink" d="M20 34V21l10-2v13"></path><circle class="ws-dot" cx="18" cy="34" r="3"></circle><circle class="ws-dot" cx="28" cy="32" r="3"></circle>`),
  default:icon('file',PAGE),
};
const THUMB_LIMIT=12*1024*1024;
function isWebSource(node){const name=String(node?.name||'').toLowerCase(),mime=String(node?.mime||'').toLowerCase();return /\.html?$/.test(name)||mime==='text/html';}
function isCodeText(node){const name=String(node?.name||'').toLowerCase(),mime=String(node?.mime||'').toLowerCase();return mime.startsWith('text/')||mime==='application/json'||mime==='application/javascript'||/\.(?:css|m?js)$/.test(name)||/\.(?:txt|md|markdown|csv|tsv|log|xml|ya?ml|ini|ts|srt|tex)$/.test(name);}
function iconFor(node){if(node.kind==='folder')return ICONS.folder;if(isWebSource(node)||isCodeText(node))return ICONS.text;if((node.mime||'').startsWith('image/'))return ICONS.image;if((node.mime||'').startsWith('audio/'))return ICONS.audio;return ICONS.default;}

export function createWorkspaceApp({apps,dialog,filesystem:fs,notifications,sound}){
  return {async mount({container,options}){
    let cwd=options?.folderId||null,menuOpener=null,focusRestoreTimer=null,previewUrl=null,previewNode=null,previewGen=0,thumbGen=0,closed=false,refreshSeq=0,changeTimer=null;
    const downloadResources=new Map(),thumbs=new Map();
    const displayName=(node)=>node?.id===fs.documentsId?'Text':node?.id===fs.picturesId?'Photos':node?.name||'';

    async function ensureWorkspaceRoot(){
      const documents=await fs.getNode(fs.documentsId);
      const rootId=documents?.parent||fs.documentsId;
      if(rootId!==fs.documentsId)await fs.ensureFolder({name:'Editor',parent:rootId});
      return rootId;
    }

    const rootId=await ensureWorkspaceRoot();
    const lockedIds=new Set([rootId,fs.documentsId,fs.picturesId,fs.musicId,fs.recycleId].filter(Boolean));
    const isLockedId=(id)=>lockedIds.has(id);
    if(!cwd)cwd=rootId;

    container.innerHTML=`<div class="az-app-shell"><div class="az-app-toolbar"><strong>Workspace</strong><span class="az-system-spacer"></span><span class="az-app-caption">Your files · stored in this browser</span></div><div class="az-workspace"><div class="az-workspace-actions" role="toolbar" aria-label="Workspace actions"><button class="az-button" type="button" data-ws-up>Up</button><button class="az-button" type="button" data-ws-newfolder>New folder</button><button class="az-button" type="button" data-ws-import>Import files…</button><span class="az-system-spacer"></span><button class="az-button" type="button" data-ws-export>Export backup</button><button class="az-button" type="button" data-ws-restore>Restore backup…</button><button class="az-button" type="button" data-ws-persist>Protect storage</button><input type="file" multiple hidden data-ws-file-input><input type="file" accept="application/json,.json,.aizanoi-workspace" hidden data-ws-backup-input></div><div class="az-workspace-where"><strong data-ws-path></strong><span class="az-camera-status" data-ws-storage></span></div><div class="az-workspace-grid" data-ws-grid role="list"></div><section class="az-workspace-preview" data-ws-preview hidden aria-label="Image preview"><header><strong data-ws-preview-name>Preview</strong><span class="az-system-spacer"></span><button class="az-button" type="button" data-ws-preview-download>Download</button><button class="az-button" type="button" data-ws-preview-close>Close</button></header><img data-ws-preview-image alt=""></section></div></div>`;
    const grid=container.querySelector('[data-ws-grid]'),pathEl=container.querySelector('[data-ws-path]'),storageEl=container.querySelector('[data-ws-storage]'),upBtn=container.querySelector('[data-ws-up]'),fileInput=container.querySelector('[data-ws-file-input]'),backupInput=container.querySelector('[data-ws-backup-input]'),preview=container.querySelector('[data-ws-preview]'),previewImg=container.querySelector('[data-ws-preview-image]'),previewName=container.querySelector('[data-ws-preview-name]');

    async function refreshStorage(){
      const state=await fs.storageStatus();
      if(closed)return;
      if(!state?.supported){storageEl.textContent='This browser does not say how much space is used';return;}
      const usage=state.usage==null?'—':fs.formatSize(state.usage),quota=state.quota==null?'—':fs.formatSize(state.quota),durability=state.persisted===true?'protected from automatic clearing':'the browser may clear it when space runs low';
      storageEl.textContent=`${usage} used of ${quota} · ${durability}`;
    }
    async function refresh(){
      const seq=++refreshSeq,target=cwd,location=await fs.locateNode(target);
      if(closed||seq!==refreshSeq)return;
      // The open folder was deleted or recycled elsewhere: nothing may be added to it, so show the root.
      if(!location||location.trashed){
        if(target===rootId)throw new Error('Your files could not be opened. Close this window and open it again.');
        cwd=rootId;return refresh();
      }
      const {node,folders}=location,children=await fs.childrenOf(target);
      if(closed||seq!==refreshSeq)return;
      upBtn.disabled=!node.parent;
      pathEl.textContent=[...folders,node].map((crumb)=>displayName(crumb)).join(' / ');
      children.sort((a,b)=>(a.kind===b.kind?displayName(a).localeCompare(displayName(b)):a.kind==='folder'?-1:1));
      const focused=grid.contains(document.activeElement)?document.activeElement.dataset:null;
      grid.innerHTML=children.length?children.map(itemMarkup).join(''):'<div class="az-empty-state"><div><h3>No files yet</h3><p>This folder is empty. Import files from your device, or save something from Notepad or the Web Editor.</p><button class="az-button az-button-primary" type="button" data-ws-import>Import files…</button></div></div>';
      showThumbnails(children);
      // Another window can trigger this at any time, so keep the visitor's place and the open menu's button.
      if(focused){const id=focused.wsOpen||focused.wsMenu,attr=focused.wsMenu?'wsMenu':'wsOpen';(buttonFor(id,attr)||upBtn).focus({preventScroll:true});}
      const menuId=document.querySelector('[data-ws-actionmenu]')?.dataset.wsActionmenu;
      if(menuId){const anchor=buttonFor(menuId,'wsMenu');if(anchor)menuOpener=anchor;else closeMenu({restoreFocus:false});}
      if(previewNode&&!children.some((child)=>child.id===previewNode.id))closePreview();
    }
    const dropThumb=(id)=>{URL.revokeObjectURL(thumbs.get(id).url);thumbs.delete(id);};
    /** Pictures show themselves. Links live as long as their picture is listed; a broken picture keeps its icon. */
    async function showThumbnails(children){
      const gen=++thumbGen,images=children.filter((child)=>child.kind==='file'&&(child.mime||'').startsWith('image/')&&child.size<=THUMB_LIMIT);
      for(const [id,thumb] of [...thumbs])if(!images.some((child)=>child.id===id&&child.contentVersion===thumb.version))dropThumb(id);
      for(const child of images){
        if(!thumbs.has(child.id)){const blob=await fs.readFileBlob(child.id).catch(()=>null);if(closed||gen!==thumbGen)return;if(!blob)continue;thumbs.set(child.id,{url:URL.createObjectURL(blob),version:child.contentVersion});}
        const slot=buttonFor(child.id,'wsOpen')?.querySelector('.az-workspace-icon');if(!slot)continue;
        const img=document.createElement('img'),drawn=[...slot.childNodes];img.alt='';img.decoding='async';img.onerror=()=>slot.replaceChildren(...drawn);img.src=thumbs.get(child.id).url;slot.replaceChildren(img);
      }
    }
    function buttonFor(id,key){return [...grid.querySelectorAll('button')].find((button)=>id&&button.dataset[key]===id);}
    function itemMarkup(child){
      const label=displayName(child),menu=isLockedId(child.id)?'':`<button class="az-workspace-more" type="button" data-ws-menu="${esc(child.id)}" aria-label="Actions for ${esc(label)}">⋯</button>`;
      const count=(child.children||[]).length;
      return `<div class="az-workspace-item" data-ws-id="${esc(child.id)}" role="listitem"><button class="az-workspace-open" type="button" data-ws-open="${esc(child.id)}" aria-label="Open ${esc(label)}"><span class="az-workspace-icon" aria-hidden="true">${iconFor(child)}</span><strong title="${esc(label)}">${esc(label)}</strong><small>${child.kind==='folder'?`${count} item${count===1?'':'s'}`:fs.formatSize(child.size)}</small></button>${menu}</div>`;
    }
    function handleExternalChange(){clearTimeout(changeTimer);changeTimer=setTimeout(()=>{refresh().catch(()=>{});},80);}
    function releaseDownloadUrl(url){const timer=downloadResources.get(url);if(timer)clearTimeout(timer);downloadResources.delete(url);URL.revokeObjectURL(url);}
    function downloadBlob(blob,name){if(closed)return;const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();downloadResources.set(url,setTimeout(()=>releaseDownloadUrl(url),60000));}
    async function download(node){const blob=await fs.readFileBlob(node.id);if(!blob)throw new Error(`${node.name} can no longer be read.`);downloadBlob(blob,node.name);}
    function closePreview(){previewGen+=1;if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}previewNode=null;preview.hidden=true;previewImg.removeAttribute('src');}
    async function showImagePreview(node){closePreview();const gen=previewGen,blob=await fs.readFileBlob(node.id);if(closed||gen!==previewGen)return;if(!blob)throw new Error(`${node.name} can no longer be read.`);previewUrl=URL.createObjectURL(blob);previewNode=node;previewImg.src=previewUrl;previewImg.alt=node.name;previewName.textContent=node.name;preview.hidden=false;preview.scrollIntoView({block:'nearest'});}
    async function openNode(id){const node=await fs.getNode(id);if(!node){await refresh();throw new Error('That item no longer exists.');}if(node.kind==='folder'){closePreview();cwd=node.id;await refresh();return;}const mime=node.mime||'';sound.play('click');if(isWebSource(node))apps.open('web-editor',{fileId:node.id});else if(isCodeText(node))apps.open('notepad',{fileId:node.id});else if(mime.startsWith('image/'))await showImagePreview(node);else if(mime.startsWith('audio/'))apps.open('winamp',{trackId:node.id,name:node.name});else await download(node);}

    async function exportBackup(){let unreadable=[];const blob=await fs.exportBackup({onUnreadable:(names)=>{unreadable=names;}}),stamp=new Date().toISOString().slice(0,10);downloadBlob(blob,`aizanoi-workspace-${stamp}.json`);if(unreadable.length)notifications.notify('Workspace',`Backup exported without ${unreadable.length} file${unreadable.length===1?'':'s'} this browser can no longer read: ${unreadable.slice(0,3).join(', ')}${unreadable.length>3?'…':''}.`,'error');else notifications.notify('Workspace','Backup saved. Keep the file somewhere safe: it brings everything back if this browser is ever cleared.','system');}
    async function restoreBackup(){const file=backupInput.files?.[0];if(!file)return;try{const approved=await dialog.confirm({title:'Restore Workspace backup?',message:`Restoring replaces everything in this browser's Workspace, including all files, folders and items in the Recycle Bin, with the contents of "${file.name}". This cannot be undone. The file is checked first, and nothing changes if something is wrong with it. Export a backup first if you may need the current files.`,kind:'danger',confirmLabel:'Replace Workspace',cancelLabel:'Cancel'});if(approved!=='ok'||closed)return;const result=await fs.importBackup(file);if(closed)return;closePreview();cwd=rootId;await refresh();await refreshStorage();sound.play('notification');notifications.notify('Workspace',`Backup restored · ${result.nodeCount} items loaded.`,'system');}finally{backupInput.value='';}}
    async function protectStorage(){const result=await fs.requestPersistence();await refreshStorage();if(result===true)notifications.notify('Workspace','Your files are now protected: the browser will not clear them by itself when space runs low.','system');else if(result===false)notifications.notify('Workspace','The browser said no for now. It may agree after you have used the site for a while. Until then, export a backup of files that matter.','system');else notifications.notify('Workspace','This browser cannot protect files. Export a backup of files that matter.','system');}

    function closeMenu({restoreFocus=true}={}){if(focusRestoreTimer){clearTimeout(focusRestoreTimer);focusRestoreTimer=null;}const menu=document.querySelector('[data-ws-actionmenu]'),shouldRestore=Boolean(menu);menu?.remove();document.removeEventListener('click',onDocClick,true);document.removeEventListener('keydown',onMenuKey,true);if(restoreFocus&&shouldRestore&&menuOpener?.isConnected){const opener=menuOpener;menuOpener=null;focusRestoreTimer=setTimeout(()=>{focusRestoreTimer=null;(opener.isConnected?opener:buttonFor(opener.dataset.wsMenu,'wsMenu'))?.focus();},0);}else menuOpener=null;}
    function focusItem(id){if(closed)return;const el=[...grid.querySelectorAll('[data-ws-open]')].find((b)=>b.dataset.wsOpen===id);el?.focus();}
    function onDocClick(event){if(!event.target.closest('[data-ws-actionmenu]'))closeMenu();}
    function onMenuKey(event){const menu=document.querySelector('[data-ws-actionmenu]');if(!menu)return;if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeMenu();return;}if(event.key==='Tab'){event.preventDefault();event.stopPropagation();const anchor=menuOpener,items=[...container.querySelectorAll('button:not([disabled]),textarea,input:not([hidden])')].filter((node)=>node.getClientRects().length),at=items.indexOf(anchor),next=items[at+(event.shiftKey?-1:1)]||anchor;closeMenu({restoreFocus:false});next?.focus();return;}const items=[...menu.querySelectorAll('[role="menuitem"]')],at=items.indexOf(document.activeElement);let next=-1;if(event.key==='ArrowDown')next=(at+1)%items.length;else if(event.key==='ArrowUp')next=(at<=0?items.length:at)-1;else if(event.key==='Home')next=0;else if(event.key==='End')next=items.length-1;if(next>=0){event.preventDefault();event.stopPropagation();items[next].focus();}}
    function showMenu(id,anchor,{label,title,items,onPick}){
      closeMenu({restoreFocus:false});if(closed)return;
      menuOpener=anchor;
      const menu=document.createElement('div');menu.className='az-dialog az-ws-actionmenu';menu.dataset.wsActionmenu=id;menu.setAttribute('role','menu');menu.setAttribute('aria-label',label);
      menu.innerHTML=`<header class="az-dialog-header"><strong>${esc(title)}</strong><span class="az-system-spacer"></span><button class="az-icon-button" type="button" role="menuitem" data-ws-menu-close aria-label="Close menu">×</button></header><div class="az-ws-actionmenu-body" role="none">${items.map((item)=>`<button class="az-button" type="button" role="menuitem" ${item.target?`data-ws-target="${esc(item.target)}"`:`data-ws-act="${esc(item.act)}"`}>${esc(item.text)}</button>`).join('')}</div>`;
      document.body.appendChild(menu);
      const rect=anchor.getBoundingClientRect(),width=menu.offsetWidth||270,height=menu.offsetHeight||210;
      Object.assign(menu.style,{position:'fixed',left:`${Math.max(8,Math.min(rect.left,window.innerWidth-width-8))}px`,top:`${Math.max(8,Math.min(rect.bottom+6,window.innerHeight-height-8))}px`,zIndex:'8600'});
      menu.querySelector('[data-ws-act],[data-ws-target]').focus();
      menu.addEventListener('click',(event)=>{
        if(event.target.closest('[data-ws-menu-close]')){closeMenu();return;}
        const button=event.target.closest('[data-ws-act],[data-ws-target]');if(!button)return;
        const {wsAct:action,wsTarget:target}=button.dataset;
        closeMenu({restoreFocus:action==='cancel'});if(action==='cancel')return;
        Promise.resolve(onPick(action||target)).catch((error)=>notifications.notify('Workspace',error.message,'error'));
      });
      document.addEventListener('click',onDocClick,true);document.addEventListener('keydown',onMenuKey,true);
    }
    function openMenu(id,anchor,itemNode){
      if(isLockedId(id))return;
      showMenu(id,anchor,{label:`Actions for ${displayName(itemNode)||'item'}`,title:'Item actions',items:[{act:'rename',text:'Rename'},{act:'move',text:'Move to…'},{act:'trash',text:'Move to Recycle Bin'},{act:'cancel',text:'Cancel'}],onPick:(act)=>({rename:renameItem,move:chooseFolder,trash:trashItem})[act](id)});
    }
    async function renameItem(id){const node=await fs.getNode(id),name=await dialog.prompt({title:'Rename item',message:'Choose a new name.',label:'Name',defaultValue:displayName(node),confirmLabel:'Rename'});if(name){await fs.renameNode(id,name);sound.play('notification');await refresh();}focusItem(id);}
    /** Refresh after the item left this folder and put the keyboard on its neighbour. */
    async function leaveItem(id){const items=[...grid.querySelectorAll('[data-ws-open]')],at=items.findIndex((b)=>b.dataset.wsOpen===id);await refresh();const after=[...grid.querySelectorAll('[data-ws-open]')];(after[Math.min(at,after.length-1)]||grid.querySelector('[data-ws-import]')||upBtn)?.focus();}
    async function trashItem(id){const node=await fs.getNode(id);await fs.trashNode(id);sound.play('trash');notifications.notify('Workspace',`${displayName(node)||'Item'} moved to the Recycle Bin. Restore it from there if needed.`,'system');await leaveItem(id);}
    /** Every folder the item may go to, with its path; not the one it is in, nor a folder inside itself. */
    async function foldersFor(id){const found=[],queue=[{id:rootId,path:'Workspace'}];while(queue.length){const folder=queue.shift();if(folder.id===id)continue;if(folder.id!==cwd)found.push({target:folder.id,text:folder.path});for(const child of await fs.childrenOf(folder.id))if(child.kind==='folder')queue.push({id:child.id,path:folder.id===rootId?displayName(child):`${folder.path} / ${displayName(child)}`});}return found;}
    async function chooseFolder(id){
      const node=await fs.getNode(id);if(!node){await refresh();throw new Error('That item no longer exists.');}
      const folders=await foldersFor(id),anchor=buttonFor(id,'wsMenu');if(closed||!anchor)return;
      showMenu(id,anchor,{label:`Move ${displayName(node)} to`,title:'Move to',items:[...folders,{act:'cancel',text:'Cancel'}],onPick:async(target)=>{const moved=await fs.moveNode(id,target);sound.play('notification');notifications.notify('Workspace',`${displayName(moved)} moved to ${folders.find((folder)=>folder.target===target).text}.`,'system');await leaveItem(id);}});
    }

    async function click(event){if(event.target.closest('[data-ws-up]')){const node=await fs.getNode(cwd);if(node?.parent){closePreview();cwd=node.parent;await refresh();}return;}if(event.target.closest('[data-ws-newfolder]')){const name=await dialog.prompt({title:'New folder',message:'The folder is created where you are now.',label:'Folder name',defaultValue:'New folder',confirmLabel:'Create'});if(!name)return;await fs.createFolder({name,parent:cwd});sound.play('notification');return refresh();}if(event.target.closest('[data-ws-import]')){fileInput.click();return;}if(event.target.closest('[data-ws-export]'))return exportBackup();if(event.target.closest('[data-ws-restore]')){backupInput.click();return;}if(event.target.closest('[data-ws-persist]'))return protectStorage();if(event.target.closest('[data-ws-preview-close]')){closePreview();return;}if(event.target.closest('[data-ws-preview-download]')){if(previewNode)await download(previewNode);return;}const menuAnchor=event.target.closest('[data-ws-menu]');if(menuAnchor){event.stopPropagation();openMenu(menuAnchor.dataset.wsMenu,menuAnchor,await fs.getNode(menuAnchor.dataset.wsMenu));return;}const openId=event.target.closest('[data-ws-open]')?.dataset.wsOpen;if(openId)return openNode(openId);}
    async function handleFileChange(){const files=[...(fileInput.files||[])],target=cwd;let imported=0,failed=[];try{for(const file of files){if(closed)break;try{await fs.createFile({name:file.name,parent:target,blob:file,mime:file.type});imported+=1;}catch(error){failed.push(file.name);}}}finally{fileInput.value='';if(!closed){await refresh().catch(()=>{});await refreshStorage().catch(()=>{});}}if(closed)return;const where=pathEl.textContent||'the current folder';if(imported){sound.play('notification');notifications.notify('Workspace',`${imported} file${imported===1?'':'s'} imported into ${where}.${failed.length?` ${failed.length} could not be imported: ${failed.slice(0,3).join(', ')}${failed.length>3?'…':''}.`:''}`,failed.length?'error':'system');}else if(failed.length)notifications.notify('Workspace',`Import failed for ${failed.length} file${failed.length===1?'':'s'}: ${failed.slice(0,3).join(', ')}${failed.length>3?'…':''}. Storage may be full.`,'error');}
    const handleClick=(event)=>{click(event).catch((error)=>notifications.notify('Workspace',error.message,'error'));};
    const handleFileChangeSafe=()=>{handleFileChange().catch((error)=>notifications.notify('Workspace',error.message,'error'));};
    const handleBackupChange=()=>{restoreBackup().catch((error)=>notifications.notify('Workspace',error.message,'error'));};
    fileInput.addEventListener('change',handleFileChangeSafe);backupInput.addEventListener('change',handleBackupChange);container.addEventListener('click',handleClick);const stopListening=fs.onChange(handleExternalChange);await refresh();await refreshStorage();
    return()=>{closed=true;stopListening();clearTimeout(changeTimer);closeMenu({restoreFocus:false});closePreview();for(const id of [...thumbs.keys()])dropThumb(id);fileInput.removeEventListener('change',handleFileChangeSafe);backupInput.removeEventListener('change',handleBackupChange);container.removeEventListener('click',handleClick);for(const url of [...downloadResources.keys()])releaseDownloadUrl(url);};
  }};
}
