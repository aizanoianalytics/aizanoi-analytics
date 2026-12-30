import { enabledModuleById } from './module-registry.generated.js';

const APP_DEFINITIONS = Object.freeze([
  { id:'news', label:'Aizanoi News', short:'News', group:'media', icon:'/assets/app-icons/aizanoi-news.svg', moduleId:'news', description:'Daily news briefings on AI, technology, the economy, markets and football, each with its sources', keywords:['news','daily','ai','technology','markets','economy','football','sources'] },
  { id:'videos', label:'Aizanoi TV', short:'TV', group:'media', icon:'/assets/app-icons/aizanoi-tv.svg', moduleId:'videos', description:'Aizo, our English-language YouTube channel: AI, technology, economics and history', keywords:['video','youtube','ai','technology','markets','cinema','football','conversation'] },
  { id:'analytics', label:'Analytics', short:'Analytics', group:'studio', icon:'/assets/app-icons/aizanoi-dashboards.svg', moduleId:'analytics', description:'Free dashboards: markets, football, human resources and Tableau extensions', keywords:['analytics','dashboard','dashboards','data','markets','models','tools','aizanoi analytics'] },
  { id:'markets', label:'Aizanoi Markets', short:'Markets', group:'studio', icon:'/assets/app-icons/aizanoi-markets.svg', moduleId:'markets', description:'Daily closing prices for major US stocks and 35 crypto assets, with rankings, filters and charts', keywords:['markets','stocks','crypto','equities','ticker','trading','finance','dashboard','us','btc','eth'] },
  { id:'aizanoi', label:'Aizanoi', short:'Aizanoi', group:'explore', icon:'/assets/app-icons/aizanoi-worlds.svg', moduleId:'aizanoi', navigates:true, description:'Walk through a Roman city in Phrygia, about AD 225, rebuilt in 3D from its remains', keywords:['aizanoi','worlds','history','archaeology','webgl'] },
  { id:'forge', label:'Aizanoi Forge', short:'Forge', group:'studio', icon:'/assets/app-icons/aizanoi-forge.svg', moduleId:'forge', description:'Our open projects: read the source, see the live version, try it', keywords:['forge','source','github','code','open source','builds','projects'] },
  { id:'journal', label:'Aizanoi Journal', short:'Journal', group:'media', icon:'/assets/app-icons/aizanoi-journal.svg', moduleId:'journal', description:'Long-form essays, analysis and research. The first essay is not out yet', keywords:['journal','analysis','essay','commentary','research','opinion'] },
  { id:'labs', label:'Aizanoi Labs', short:'Labs', group:'explore', icon:'/assets/app-icons/aizanoi-labs.svg', moduleId:'labs', description:'Prototypes and experiments, such as films made from written prompts', keywords:['labs','experiment','prototype','webgl','webgpu','creative coding'] },
  { id:'games', label:'Aizanoi Arcade', short:'Arcade', group:'explore', icon:'/assets/app-icons/aizanoi-arcade.svg', moduleId:'games', description:'Seven small games: Sudoku, Solitaire, Marble Serpent and more', keywords:['games','arcade','sudoku','solitaire','zuma','marble','serpent','shooter','cards','klondike','logic','puzzle','snake','mines','brick','tetris','play'] },
  { id:'factory', label:'Aizanoi Factory', short:'Factory', group:'explore', icon:'/assets/app-icons/aizanoi-factory.svg', moduleId:'factory', description:'Walk or fly through a 3D glass-gilding factory, or fight in Battle Mode', keywords:['factory','3d','glass','gilding','architecture','free-roam','combat','battle','fps','webgl','explore'] },
  { id:'trade-arena', label:'AI Trade Arena', short:'Trade Arena', group:'explore', icon:'/assets/app-icons/trade-arena.svg', moduleId:'trade-arena', description:'Race trading bots through years of real prices with play money', keywords:['trade','trading','arena','crypto','stocks','paper','bots','simulation'] },
  { id:'snake-royale', label:'AI Snake Royale', short:'Snake', group:'explore', icon:'/assets/app-icons/aizanoi-snake-royale.svg', moduleId:'snake-royale', description:'Watch snakes steered by bots that AI models wrote fight it out', keywords:['snake royale','snake','ai','bots','arcade','arena','game'] },
  { id:'kasaba-arena', label:'Kasaba Arena', short:'Kasaba', group:'explore', icon:'/assets/app-icons/aizanoi-kasaba-arena.svg', moduleId:'kasaba-arena', description:'A living town that every visitor watches together: people, money, weather and stories. In Turkish', keywords:['kasaba','arena','town','simulation','wasm','webassembly','pixel','video game','arcade','3d'] },
  { id:'magaza-studyosu', label:'Mağaza Stüdyosu', short:'Mağaza', group:'explore', icon:'/assets/app-icons/aizanoi-magaza-studyosu.svg', moduleId:'magaza-studyosu', description:'Run three shops: stock, prices, staff and customers. In Turkish', keywords:['magaza','studyosu','magaza studyosu','store','shop','retail','simulation','canvas','arcade','business','store studio'] },
  { id:'football-centre', label:'Football Centre', short:'Football', group:'studio', icon:'/assets/app-icons/aizanoi-football-centre.svg', moduleId:'football-centre', description:'League tables, Elo ratings, club and match pages, the season simulator, the time machine and the prediction arena for 38 leagues', keywords:['football','futbol','soccer','league','tables','standings','elo','ratings','simulator','time machine','arena','prediction','matches','super lig','süper lig'] },
  { id:'bursa-city', label:'Bursa City', short:'Bursa City', group:'explore', icon:'/assets/app-icons/aizanoi-bursa-city.svg', moduleId:'bursa-city', description:'An open-world story in today’s Nilüfer, Bursa: real streets, 28 missions, two leads, the BursaRay and a working radio', keywords:['bursa','bursa city','nilüfer','nilufer','ataevler','city','open world','story','missions','türkiye','turkey','game','oyun','arcade','3d','webgl'] },
  { id:'leylek-yolu', label:'Leylek Yolu', short:'Leylek Yolu', group:'explore', icon:'/assets/app-icons/aizanoi-leylek-yolu.svg', moduleId:'leylek-yolu', description:'Lead a flock of white storks from Lake Uluabat to the Nile: read the clouds, ride the warm air and race the sunset', keywords:['leylek','leylek yolu','stork','storks','flight','flying','soaring','migration','göç','kuş','bird','game','oyun','arcade','nile','anatolia'] },
  { id:'cvip-terminal', label:'C-VIP Terminal', short:'Terminal', group:'explore', icon:'/assets/app-icons/aizanoi-cvip-terminal.svg', moduleId:'cvip-terminal', description:'Explore a password-protected 3D terminal with live aircraft, passengers and staff, or take an escorted customer journey', keywords:['cvip','terminal','general aviation','aviation','airport','aircraft','digital twin','3d','simulation','customer','escort','passenger'] },
  { id:'workspace', label:'Workspace', short:'Files', group:'studio', icon:'/assets/app-icons/aizanoi-files.svg', moduleId:'workspace', description:'Your documents, photos and music, stored in this browser', keywords:['files','workspace','documents','folders','storage','local'] },
  { id:'notepad', label:'Notepad', short:'Notepad', group:'studio', icon:'/assets/app-icons/aizanoi-notes.svg', moduleId:'notepad', description:'Write plain text and save it to your files', keywords:['notepad','text','editor','notes','txt'] },
  { id:'web-editor', label:'Aizanoi Web Editor', short:'Web Editor', group:'studio', icon:'/assets/app-icons/web-editor.svg', moduleId:'web-editor', description:'Write a web page in HTML, CSS and JavaScript and see it run beside your code', keywords:['web editor','html','css','javascript','js','code','playground','preview','editor'] },
  { id:'calculator', label:'Calculator', short:'Calculator', group:'studio', icon:'/assets/app-icons/control-panel.svg', moduleId:'calculator', description:'A simple calculator with memory keys', keywords:['calculator','calc','math','arithmetic'] },
  { id:'browser', label:'Browser', short:'Browser', group:'studio', icon:'/assets/app-icons/browser.svg', moduleId:'browser', description:'Search the web or open an address in a window', keywords:['browser','web','internet','search','website','url'] },
  { id:'camera', label:'Camera', short:'Camera', group:'media', icon:'/assets/app-icons/camera.svg', moduleId:'camera', description:'Take photos with your camera. They stay on this device', keywords:['camera','photo','webcam','picture','capture'] },
  { id:'winamp', label:'Winamp', short:'Winamp', group:'media', icon:'/assets/app-icons/winamp.svg', moduleId:'winamp', description:'Play music from the library, your device or your files', keywords:['winamp','music','audio','player','playlist','mp3'] },
  { id:'recycle-bin', label:'Recycle Bin', short:'Recycle Bin', group:'studio', icon:'/assets/app-icons/aizanoi-recycle-bin.svg', moduleId:'recycle-bin', description:'Restore deleted files, or remove them for good', keywords:['recycle','bin','trash','delete','restore'] },
]);

function resolveAppDefinition(definition) {
  if (!definition.moduleId) return definition;
  const installed = enabledModuleById(definition.moduleId);
  if (!installed) return null;
  const { moduleId, ...app } = definition;
  return { ...app, module: installed.entry, requires: installed.requires };
}

export const APPS = Object.freeze(APP_DEFINITIONS.map(resolveAppDefinition).filter(Boolean));
export const ALL_APPS = APPS;

const APP_MAP = new Map(ALL_APPS.map((app) => [app.id, app]));
const APP_ALIASES = Object.freeze({ tv:'videos', arcade:'games' });

export function appById(id) { return APP_MAP.get(String(id || '')) || null; }
export function canonicalAppId(id) {
  const value=String(id || '');
  return APP_ALIASES[value] || (APP_MAP.has(value) ? value : null);
}
export function appsByGroup(group) { return ALL_APPS.filter((app) => app.group === group); }
export function searchableEntries(extraEntries=[]) {
  return [
    ...APPS.map((app) => ({ type:'app', id:app.id, label:app.label, description:app.description, keywords:[app.label,app.short,app.description,...(app.keywords||[])] })),
    ...extraEntries
  ];
}
