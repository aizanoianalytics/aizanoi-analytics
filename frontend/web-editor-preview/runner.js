/**
 * Runs one authored HTML document inside the Web Editor's sandboxed frame.
 *
 * The source replaces this page through document.write, so the browser itself parses it: scripts share one global
 * scope, inline handlers find their functions, modules, DOMContentLoaded and load work, and <html>/<body>
 * attributes stay. Everything here is private to this function, so author code may use any global name.
 * The page keeps the opaque sandbox origin and its own content security policy.
 */
(()=>{
const MESSAGE_RUN='aizanoi-web-editor-run';
const MESSAGE_READY='aizanoi-web-editor-ready';
const MESSAGE_DONE='aizanoi-web-editor-done';
const MESSAGE_ERROR='aizanoi-web-editor-error';
const MESSAGE_CONSOLE='aizanoi-web-editor-console';
let activeRunId=0;
let failed=false;

function send(type,payload={}){
  parent.postMessage({type,runId:activeRunId,...payload},'*');
}
function serializeError(error){
  if(error instanceof Error)return error.stack||error.message||String(error);
  return String(error??'Unknown preview error');
}
function serializeConsoleValue(value){
  const crop=(text)=>String(text).length>1200?`${String(text).slice(0,1199)}…`:String(text);
  if(typeof value==='string')return crop(value);
  if(typeof value==='undefined')return 'undefined';
  if(typeof value==='bigint')return `${value}n`;
  if(typeof value==='symbol'||typeof value==='function')return crop(String(value));
  if(value instanceof Error)return crop(value.stack||value.message||String(value));
  if(value instanceof Element)return crop(value.outerHTML);
  if(value instanceof Map||value instanceof Set)return `${value.constructor.name}(${value.size}) ${serializeConsoleValue([...value])}`;
  const seen=new WeakSet();
  try{
    const json=JSON.stringify(value,(key,current)=>{
      if(typeof current==='bigint')return `${current}n`;
      if(current&&typeof current==='object'){
        if(seen.has(current))return '[Circular]';
        seen.add(current);
      }
      return current;
    });
    return crop(json===undefined?String(value):json);
  }catch{return crop(String(value));}
}
for(const [method,level] of [['log','log'],['info','log'],['debug','log'],['warn','warn'],['error','error']]){
  const native=console[method].bind(console);
  console[method]=(...args)=>{
    native(...args);
    send(MESSAGE_CONSOLE,{level,args:args.map(serializeConsoleValue)});
  };
}
function reportRuntimeError(error,{prefix=''}={}){
  failed=true;
  const detail=serializeError(error);
  const message=prefix?`${prefix}: ${detail}`:detail;
  send(MESSAGE_CONSOLE,{level:'error',args:[message]});
  send(MESSAGE_ERROR,{message:detail});
}
const nativeSetTimeout=window.setTimeout.bind(window);
const nativeSetInterval=window.setInterval.bind(window);
const nativePromiseReject=Promise.reject;
const nativePromiseThen=Promise.prototype.then;
const nativePromiseCatch=Promise.prototype.catch;
const trackedRejections=new WeakMap();
const reportedRejections=new WeakSet();
function markRejectionHandled(promise){
  const record=trackedRejections.get(promise);
  if(record)record.handled=true;
}
function reportUnhandledPromise(promise,reason){
  if(promise&&reportedRejections.has(promise))return;
  if(promise)reportedRejections.add(promise);
  reportRuntimeError(reason,{prefix:'Unhandled rejection'});
}
Promise.reject=function(reason){
  const promise=nativePromiseReject.call(this,reason);
  const record={reason,handled:false};
  trackedRejections.set(promise,record);
  nativeSetTimeout(()=>{
    if(!record.handled)reportUnhandledPromise(promise,reason);
  },0);
  return promise;
};
Promise.prototype.then=function(onFulfilled,onRejected){
  if(typeof onRejected==='function')markRejectionHandled(this);
  return nativePromiseThen.call(this,onFulfilled,onRejected);
};
Promise.prototype.catch=function(onRejected){
  if(typeof onRejected==='function')markRejectionHandled(this);
  return nativePromiseCatch.call(this,onRejected);
};
function wrapScheduledCallback(callback){
  if(typeof callback!=='function')return callback;
  return (...args)=>{
    try{
      const result=callback.apply(window,args);
      if(result&&typeof result.then==='function'){
        nativePromiseThen.call(result,undefined,(error)=>reportUnhandledPromise(result,error));
      }
      return result;
    }catch(error){reportRuntimeError(error);return undefined;}
  };
}
window.setTimeout=(callback,delay,...args)=>nativeSetTimeout(wrapScheduledCallback(callback),delay,...args);
window.setInterval=(callback,delay,...args)=>nativeSetInterval(wrapScheduledCallback(callback),delay,...args);
function onError(event){
  const element=event.target;
  if(element instanceof HTMLScriptElement)reportRuntimeError(new Error(`Could not load script: ${element.getAttribute('src')}`));
  else if(element instanceof HTMLLinkElement)send(MESSAGE_CONSOLE,{level:'error',args:[`Could not load stylesheet: ${element.getAttribute('href')}`]});
  else if(element===window)reportRuntimeError(event.error||event.message);
}
function render(html){
  document.open();
  // document.open() drops every listener on the page, so reporting starts after it and before the first script.
  window.addEventListener('error',onError,true);
  window.addEventListener('unhandledrejection',(event)=>{reportUnhandledPromise(event.promise,event.reason);});
  document.addEventListener('DOMContentLoaded',()=>{
    // After the author's own DOMContentLoaded handlers; an error keeps its message on screen.
    nativeSetTimeout(()=>{if(!failed)send(MESSAGE_DONE);},0);
  });
  document.write(html);
  document.close();
}
async function pageReady(){
  if(document.readyState==='complete')return;
  await new Promise((resolve)=>{window.addEventListener('load',resolve,{once:true});});
}

/* Opened directly instead of inside the sandbox, this address would run code with the site's own origin. */
if(window.origin==='null'&&parent!==window){
  let started=false;
  window.addEventListener('message',(event)=>{
    if(event.source!==parent||event.data?.type!==MESSAGE_RUN||started)return;
    started=true;
    activeRunId=Number(event.data.runId)||0;
    const html=String(event.data.source?.html||'');
    pageReady().then(()=>render(html)).catch((error)=>reportRuntimeError(error));
  });
  parent.postMessage({type:MESSAGE_READY},'*');
}
})();
