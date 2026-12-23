function assertFunction(owner,name){if(typeof owner?.[name]!=='function')throw new Error(`Workspace requires capability method: ${name}`);}
function assertId(owner,name){if(!String(owner?.[name]||'').trim())throw new Error(`Workspace requires capability id: ${name}`);}
export function resolveWorkspaceCapabilities({capabilities={}}={}){
  const filesystem=capabilities.filesystem;
  for(const name of ['childrenOf','createFile','createFolder','ensureFolder','exportBackup','formatSize','getNode','importBackup','locateNode','moveNode','onChange','readFileBlob','renameNode','requestPersistence','storageStatus','trashNode'])assertFunction(filesystem,name);
  for(const name of ['documentsId','picturesId','musicId','recycleId'])assertId(filesystem,name);
  assertFunction(capabilities.apps,'open');for(const name of ['confirm','prompt'])assertFunction(capabilities.dialog,name);assertFunction(capabilities.notifications,'notify');assertFunction(capabilities.sound,'play');
  return Object.freeze({apps:capabilities.apps,dialog:capabilities.dialog,filesystem,notifications:capabilities.notifications,sound:capabilities.sound});
}
