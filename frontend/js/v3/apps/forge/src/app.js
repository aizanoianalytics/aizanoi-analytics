const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));

function shell(title, caption, body) {
 return `<div class="az-app-shell"><div class="az-app-toolbar"><strong>${esc(title)}</strong><span class="az-system-spacer"></span><span class="az-app-caption">${esc(caption)}</span></div>${body}</div>`;
}

function cards(items) {
 return `<div class="az-simple-grid">${items.map((item) => `<article class="az-simple-card"><p class="az-kicker">${esc(item.kicker || 'AIZANOI ANALYTICS')}</p><h3>${esc(item.title)}</h3><p>${esc(item.body)}</p><div class="az-card-actions">${item.button ? `<button class="az-button" type="button" data-open-app="${esc(item.button)}">${esc(item.buttonLabel || 'Open')}</button>` : ''}${item.href ? `<a class="az-button" href="${esc(item.href)}" target="_blank" rel="noopener noreferrer">${esc(item.hrefLabel || 'Open link')}</a>` : ''}</div></article>`).join('')}</div>`;
}

export function createForgeApp({ apps }) {
 return {
 async mount(container) {
 container.innerHTML = shell('Aizanoi Forge', 'Our open projects', cards([
 { kicker:'SOURCE CODE', title:'aizanoianalytics/aizanoi-analytics', body:'Everything on this site is open. Read the code, follow the changes or report a problem on GitHub.', href:'https://github.com/aizanoianalytics/aizanoi-analytics', hrefLabel:'Open GitHub' },
 { kicker:'PROJECT', title:'AizanoiOS', body:'The desktop you are using now. It runs in the browser and adapts to computers, tablets and phones.', href:'https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/frontend/js/v3', hrefLabel:'Open source' },
 { kicker:'PROJECT', title:'Aizanoi', body:'A walkable reconstruction of a Roman city in Phrygia, about AD 225, that shows how well each building is known.', button:'aizanoi', buttonLabel:'Open Aizanoi' },
 { kicker:'PROJECT', title:'Aizanoi Arcade', body:'Twenty-one games and experiences for your browser: seven classics, Bursa City, Leylek Yolu, Aizanoi Factory, C-VIP Terminal, Kasaba Arena, Mağaza Stüdyosu, a paper-trading arena and seven AI War arenas.', button:'games', buttonLabel:'Open Arcade', href:'https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/frontend/js/v3/apps/games', hrefLabel:'Open source' },
 ]));

 function handleClick(event) {
 const appId = event.target.closest('[data-open-app]')?.dataset.openApp;
 if (appId) apps.open(appId);
 }

 container.addEventListener('click', handleClick);
 return () => container.removeEventListener('click', handleClick);
 },
 };
}
