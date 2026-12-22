/** Winamp-inspired local player. Workspace tracks remain browser-local. */
const esc=(v)=>String(v??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PLAYLIST_KEY='aizanoi-winamp-playlist-v1';
const libraryUrl=(item)=>/^[A-Za-z0-9_-]{11}$/.test(item?.id)&&Number.isInteger(item.order)&&item.order>=1&&item.order<=60?`/js/v3/apps/winamp/assets/${String(item.order).padStart(2,'0')}-${item.id}.m4a`:null;
/** Stored entries are only trusted in the exact shape the player writes; one damaged entry must not stop it opening. */
function readPersisted(){
  let stored=null;
  try{stored=JSON.parse(localStorage.getItem(PLAYLIST_KEY));}catch(_){}
  if(!Array.isArray(stored))return[];
  return stored.flatMap((item)=>{
    const name=typeof item?.name==='string'&&item.name?item.name:'Untitled track';
    if(item?.source==='library'&&libraryUrl(item))return[{source:'library',id:item.id,order:item.order,name}];
    if(item?.source==='workspace'&&typeof item.id==='string'&&item.id)return[{source:'workspace',id:item.id,name}];
    return[];
  });
}
export async function mountWinamp({container,capabilities,options}){
  const {filesystem,notifications,sound}=capabilities;
  container.innerHTML=`<div class="az-app-shell az-utility-shell az-winamp-shell"><div class="az-winamp"><div class="az-winamp-brand"><strong>WINAMP</strong><span>Your music, in one list</span></div><div class="az-winamp-display"><div class="az-winamp-track" data-wa-track role="status" aria-live="polite" aria-atomic="true">— nothing playing —</div><div class="az-winamp-time" data-wa-time>00:00 / 00:00</div></div><div class="az-winamp-progress"><input type="range" min="0" max="1000" value="0" data-wa-seek aria-label="Seek"></div><div class="az-winamp-controls" role="toolbar" aria-label="Playback controls"><button class="az-button" type="button" data-wa-prev title="Previous" aria-label="Previous">⏮</button><button class="az-button" type="button" data-wa-play title="Play" aria-label="Play">▶</button><button class="az-button" type="button" data-wa-pause title="Pause" aria-label="Pause">⏸</button><button class="az-button" type="button" data-wa-stop title="Stop" aria-label="Stop">⏹</button><button class="az-button" type="button" data-wa-next title="Next" aria-label="Next">⏭</button><span class="az-system-spacer"></span><label class="az-winamp-vol">Vol <input type="range" min="0" max="100" value="80" data-wa-vol aria-label="Volume"></label></div><div class="az-winamp-add"><button class="az-button" type="button" data-wa-load-library>Load music library · 60 tracks</button><button class="az-button" type="button" data-wa-add-local>Add local files…</button><button class="az-button" type="button" data-wa-add-workspace>Load Workspace · Music</button><button class="az-button" type="button" data-wa-clear aria-label="Clear playlist">Clear playlist</button><input type="file" accept="audio/*" multiple hidden data-wa-file-input></div><ol class="az-winamp-playlist" data-wa-playlist aria-label="Playlist"></ol><audio data-wa-audio preload="metadata"></audio></div></div>`;
  const audio=container.querySelector('[data-wa-audio]'),trackEl=container.querySelector('[data-wa-track]'),timeEl=container.querySelector('[data-wa-time]'),seekEl=container.querySelector('[data-wa-seek]'),playlistEl=container.querySelector('[data-wa-playlist]'),fileInput=container.querySelector('[data-wa-file-input]'),vol=container.querySelector('[data-wa-vol]');
  let playlist=readPersisted(),index=-1,loaded=null,playToken=0,disposed=false;const localBlobs=new Map();
  const libraryController=new AbortController();
  let libraryPending=false,libraryGeneration=0;
  let fresh=false;try{fresh=localStorage.getItem(PLAYLIST_KEY)===null;}catch(_){}
  function persist(){try{localStorage.setItem(PLAYLIST_KEY,JSON.stringify(playlist.filter((item)=>item.source==='workspace'||item.source==='library')));}catch(_){}}
  async function loadLibrary(){
    if(disposed||libraryPending)return;
    libraryPending=true;const generation=libraryGeneration;
    const button=container.querySelector('[data-wa-load-library]');button.disabled=true;
    try{
      const response=await fetch('/js/v3/apps/winamp/assets/library.json',{signal:libraryController.signal});
      if(!response.ok)throw new Error('The music library could not be loaded. Please try again.');
      const data=await response.json();if(disposed||generation!==libraryGeneration)return;
      if(!Array.isArray(data.tracks)||data.tracks.length!==60||data.tracks.some((item,i)=>item.order!==i+1||!libraryUrl(item)||typeof item.name!=='string'))throw new Error('The music library could not be read. Please try again later.');
      const existing=new Set(playlist.filter((item)=>item.source==='library').map((item)=>item.id));
      for(const item of data.tracks)if(!existing.has(item.id))playlist.push({source:'library',id:item.id,order:item.order,name:item.name});
      persist();renderPlaylist();
    }catch(error){if(!disposed&&error.name!=='AbortError')notifications.notify('Winamp',error.message,'error');}
    finally{libraryPending=false;if(!disposed)button.disabled=false;}
  }
  function fmt(seconds){if(!Number.isFinite(seconds)||seconds<0)return'00:00';const m=Math.floor(seconds/60),s=Math.floor(seconds%60);return`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;}
  function updateTime(){const text=`${fmt(audio.currentTime)} / ${fmt(audio.duration)}`;timeEl.textContent=text;seekEl.setAttribute('aria-valuetext',text.replace('/','of'));seekEl.value=audio.duration?String(Math.round(audio.currentTime/audio.duration*1000)):'0';}
  /** The list is redrawn after every change: put keyboard focus back on the same control of the same track. */
  function renderPlaylist(focusIndex=null){
    const active=playlistEl.contains(document.activeElement)?document.activeElement:null;
    const control=active&&['data-wa-item','data-wa-move-up','data-wa-move-down','data-wa-remove'].find((name)=>active.hasAttribute(name));
    const row=focusIndex??(control?Number(active.getAttribute(control)):null);
    drawPlaylist();
    if(!active)return;
    const at=Math.min(row??0,playlist.length-1);
    const target=[control||'data-wa-item','data-wa-item'].map((name)=>playlistEl.querySelector(`[${name}="${at}"]`)).find((node)=>node&&!node.disabled);
    (target||container.querySelector('[data-wa-load-library]')).focus({preventScroll:!target});
  }
  function drawPlaylist(){playlistEl.innerHTML=playlist.length?playlist.map((item,i)=>`<li class="az-winamp-row${i===index?' is-active':''}"><button class="az-winamp-item" type="button" data-wa-item="${i}" aria-label="Play ${esc(item.name)}"${i===index?' aria-current="true"':''}><span>${i+1}.</span><strong>${esc(item.name)}</strong></button><span class="az-winamp-row-actions"><button type="button" data-wa-move-up="${i}" aria-label="Move ${esc(item.name)} up" ${i===0?'disabled':''}>↑</button><button type="button" data-wa-move-down="${i}" aria-label="Move ${esc(item.name)} down" ${i===playlist.length-1?'disabled':''}>↓</button><button type="button" data-wa-remove="${i}" aria-label="Remove ${esc(item.name)}">×</button></span></li>`).join(''):'<li class="az-winamp-empty"><p>No audio yet. Add files from this device, or load tracks saved in Workspace · Music.</p><button class="az-button az-hr-primary" type="button" data-wa-add-local>Add audio files…</button></li>';}
  async function pruneMissing(){
    if(!playlist.some((item)=>item.source==='workspace'))return;
    let nodes;
    // Without storage the shipped library still plays, and saved entries are kept for next time.
    try{nodes=await filesystem.allNodes();}catch(error){notifications.notify('Winamp',`Your saved music could not be read. ${error.message}`,'error');return;}
    const next=playlist.filter((item)=>item.source!=='workspace'||nodes.has(item.id));
    for(const item of next)if(item.source==='workspace')item.name=nodes.get(item.id).name;
    if(next.length!==playlist.length){playlist=next;persist();}
  }
  async function resolveSource(item){if(item.source==='library')return libraryUrl(item);if(item.source==='local')return localBlobs.get(item.localKey)||null;return filesystem.readFileBlob(item.id);}
  function revokeActiveUrl(){if(audio.dataset.blobUrl){URL.revokeObjectURL(audio.dataset.blobUrl);delete audio.dataset.blobUrl;}}
  function stopActive(){playToken++;loaded=null;describeTrack(null);audio.pause();audio.removeAttribute('src');audio.load();revokeActiveUrl();index=-1;trackEl.textContent='— nothing playing —';updateTime();renderPlaylist();}
  function removeAt(i,{notify=true}={}){if(i<0||i>=playlist.length)return;const [removed]=playlist.splice(i,1);if(removed.source==='local')localBlobs.delete(removed.localKey);if(i===index)stopActive();else if(i<index)index--;persist();renderPlaylist();if(notify)notifications.notify('Winamp',`${removed.name} removed from the playlist.`,'system');}
  function moveAt(i,delta){const next=i+delta;if(i<0||next<0||i>=playlist.length||next>=playlist.length)return;const current=playlist[index];[playlist[i],playlist[next]]=[playlist[next],playlist[i]];index=current?playlist.indexOf(current):-1;persist();renderPlaylist(next);}
  async function play(i){if(disposed)return;if(!playlist.length){notifications.notify('Winamp','Playlist is empty. Add an audio file first.','system');return;}const token=++playToken,target=(i+playlist.length)%playlist.length,item=playlist[target];index=target;const blob=await resolveSource(item);if(disposed||token!==playToken)return;if(!blob){const at=playlist.indexOf(item);if(at>=0)removeAt(at,{notify:false});notifications.notify('Winamp',`${item.name} is no longer available and was removed from the playlist.`,'error');if(playlist.length)return play(Math.min(Math.max(at,0),playlist.length-1));return;}index=playlist.indexOf(item);if(index<0)return;const url=typeof blob==='string'?blob:URL.createObjectURL(blob);audio.pause();revokeActiveUrl();if(typeof blob!=='string')audio.dataset.blobUrl=url;audio.src=url;loaded=item;describeTrack(item);trackEl.textContent=`${index+1}. ${item.name}`;updateTime();renderPlaylist();try{await audio.play();}catch(error){if(disposed||token!==playToken)return;if(error?.name==='NotAllowedError')notifications.notify('Winamp','Press play again after interacting with the page.','system');}}
  // A source that cannot be loaded or decoded is reported once, by the audio element's own error event.
  async function resumePlayback(){if(!playlist.length){notifications.notify('Winamp','Playlist is empty. Add an audio file first.','system');return;}if(index<0||!audio.getAttribute('src'))return play(index<0?0:index);if(loaded!==playlist[index]||audio.error)return play(index);try{await audio.play();}catch(_){notifications.notify('Winamp','The browser blocked playback. Press play again after interacting with the page.','system');}}
  async function handleAction(event){const playIndex=event.target.closest('[data-wa-item]')?.dataset.waItem;if(playIndex!==undefined)return play(Number(playIndex));const remove=event.target.closest('[data-wa-remove]')?.dataset.waRemove;if(remove!==undefined){sound.play('click');removeAt(Number(remove));return;}const up=event.target.closest('[data-wa-move-up]')?.dataset.waMoveUp;if(up!==undefined){sound.play('click');moveAt(Number(up),-1);return;}const down=event.target.closest('[data-wa-move-down]')?.dataset.waMoveDown;if(down!==undefined){sound.play('click');moveAt(Number(down),1);return;}const action=event.target.closest('[data-wa-play]')?'play':event.target.closest('[data-wa-pause]')?'pause':event.target.closest('[data-wa-stop]')?'stop':event.target.closest('[data-wa-prev]')?'prev':event.target.closest('[data-wa-next]')?'next':event.target.closest('[data-wa-add-local]')?'add-local':event.target.closest('[data-wa-add-workspace]')?'add-ws':event.target.closest('[data-wa-load-library]')?'library':event.target.closest('[data-wa-clear]')?'clear':'';if(!action)return;sound.play('click');if(action==='library')return loadLibrary();if(action==='play')return resumePlayback();if(action==='pause'){playToken++;audio.pause();}else if(action==='stop'){playToken++;audio.pause();audio.currentTime=0;}else if(action==='prev')return play(index<0?playlist.length-1:index-1);else if(action==='next')return play(index<0?0:index+1);else if(action==='add-local')fileInput.click();else if(action==='clear'){libraryGeneration++;playlist=[];persist();stopActive();}else if(action==='add-ws'){const items=await filesystem.childrenOf(filesystem.musicId);if(disposed)return;const tracks=items.filter((node)=>node.kind==='file'&&(node.mime||'').startsWith('audio/'));if(!tracks.length){notifications.notify('Winamp','No audio files in Workspace · Music yet.','system');return;}const existing=new Set(playlist.filter((item)=>item.source==='workspace').map((item)=>item.id));for(const node of tracks)if(!existing.has(node.id))playlist.push({source:'workspace',id:node.id,name:node.name});persist();renderPlaylist();if(index<0)return play(0);}}
  const handleClick=(event)=>handleAction(event).catch((error)=>notifications.notify('Winamp',error.message,'error'));
  async function importFiles(){
    const files=[...(fileInput.files||[])],first=playlist.length,sessionOnly=[];
    fileInput.value='';
    for(const file of files){
      try{
        const node=await filesystem.createFile({name:file.name,parent:filesystem.musicId,blob:file,mime:file.type||'audio/mpeg'});
        if(disposed)return;
        playlist.push({source:'workspace',id:node.id,name:node.name});
      }catch(_){
        if(disposed)return;
        const localKey=`local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        localBlobs.set(localKey,file);
        playlist.push({source:'local',localKey,name:file.name});
        sessionOnly.push(file.name);
      }
    }
    persist();renderPlaylist();
    if(sessionOnly.length)notifications.notify('Winamp',`${sessionOnly.length===1?`${sessionOnly[0]} was`:`${sessionOnly.length} files were`} not saved because browser storage is full or unavailable. They play until this window closes.`,'error');
    if(index===-1&&files.length)await play(first);
  }
  const handleFileChange=()=>{importFiles().catch((error)=>notifications.notify('Winamp',error.message,'error'));};

  /* Lock screen, headset and keyboard media keys. Unsupported actions throw, so each is set on its own. */
  const mediaSession=globalThis.navigator?.mediaSession;
  const step=(delta)=>play(index<0?0:index+delta).catch(()=>{});
  const mediaActions={
    play:()=>resumePlayback(),pause:()=>{playToken++;audio.pause();},
    previoustrack:()=>step(-1),nexttrack:()=>step(1),
    seekto:(details)=>{if(audio.duration)audio.currentTime=Math.min(details.seekTime,audio.duration);},
  };
  function setMediaActions(active){for(const [name,handler] of Object.entries(mediaActions)){try{mediaSession?.setActionHandler(name,active?handler:null);}catch(_){}}}
  function describeTrack(item){
    if(!mediaSession)return;
    try{mediaSession.metadata=item&&typeof MediaMetadata==='function'?new MediaMetadata({title:item.name,album:'Winamp · Aizanoi'}):null;}catch(_){}
    setMediaActions(Boolean(item));
  }
  function handleSeekInput(){if(audio.duration)audio.currentTime=Number(seekEl.value)/1000*audio.duration;}function handleEnded(){play(index+1).catch((error)=>notifications.notify('Winamp',error.message,'error'));}function handleVolumeInput(){audio.volume=Number(vol.value)/100;}function handleAudioError(){if(index>=0){const name=playlist[index]?.name||'track';trackEl.textContent=`Playback error · ${name}`;notifications.notify('Winamp',`The browser could not load or decode ${name}.`,'error');}}
  container.addEventListener('click',handleClick);fileInput.addEventListener('change',handleFileChange);seekEl.addEventListener('input',handleSeekInput);audio.addEventListener('timeupdate',updateTime);audio.addEventListener('loadedmetadata',updateTime);audio.addEventListener('durationchange',updateTime);audio.addEventListener('ended',handleEnded);audio.addEventListener('error',handleAudioError);vol.addEventListener('input',handleVolumeInput);audio.volume=.8;await pruneMissing();renderPlaylist();updateTime();container.addEventListener('keydown',handleKeydown);
  function handleKeydown(event){if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.target.closest?.('input,textarea,select'))return;const key=event.key.toLowerCase();if(key===' '&&!event.target.closest('button')){event.preventDefault();if(audio.paused)resumePlayback().catch(()=>{});else{playToken++;audio.pause();}}else if(key==='n'){event.preventDefault();play(index<0?0:index+1).catch(()=>{});}else if(key==='p'){event.preventDefault();play(index<0?playlist.length-1:index-1).catch(()=>{});}}
  function onOpen(newOptions){const trackId=newOptions?.trackId;if(!trackId)return;const existing=playlist.findIndex((item)=>item.source==='workspace'&&item.id===trackId);if(existing>=0){play(existing).catch((error)=>notifications.notify('Winamp',error.message,'error'));return;}playlist.push({source:'workspace',id:trackId,name:newOptions?.name||'Workspace track'});persist();renderPlaylist();play(playlist.length-1).catch((error)=>notifications.notify('Winamp',error.message,'error'));}
  if(fresh)loadLibrary();
  onOpen(options);
  return{cleanup(){disposed=true;playToken++;describeTrack(null);libraryController.abort();container.removeEventListener('keydown',handleKeydown);container.removeEventListener('click',handleClick);fileInput.removeEventListener('change',handleFileChange);seekEl.removeEventListener('input',handleSeekInput);audio.removeEventListener('timeupdate',updateTime);audio.removeEventListener('loadedmetadata',updateTime);audio.removeEventListener('durationchange',updateTime);audio.removeEventListener('ended',handleEnded);audio.removeEventListener('error',handleAudioError);vol.removeEventListener('input',handleVolumeInput);audio.pause();audio.removeAttribute('src');audio.load();revokeActiveUrl();},onOpen};
}
