// 叙事环 Folio：SillyTavern 扩展入口。
import { getSettings } from './src/settings.js';
import { openFolio } from './src/ui/app.js';
import { closeSheet } from './src/ui/sheet.js';
import { h } from './src/ui/dom.js';

const LOG = '[Folio]';

/** 输入框左侧魔法棒菜单里的入口。 */
function addWandEntry() {
    const menu = document.getElementById('extensionsMenu');
    if (!menu || document.getElementById('folio_wand')) return;
    const item = h('div', { id: 'folio_wand', class: 'list-group-item flex-container flexGap5 interactable', tabindex: '0', role: 'button', onclick: () => openFolio('chat') },
        h('div', { class: 'fa-solid fa-book-open extensionsMenuExtensionButton' }),
        h('span', { text: '叙事环' }));
    item.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFolio('chat'); } });
    // 放在菜单中间
    const entry = h('div', { id: 'folio_wand_container', class: 'extension_container' }, item);
    menu.insertBefore(entry, menu.children[Math.floor(menu.children.length / 2)] || null);
}

function init() {
    getSettings();
    addWandEntry();
    console.log(LOG, '已加载');
}

const ctx = SillyTavern.getContext();
// 切换聊天时关掉窗口，避免把设定存到另一个聊天里
ctx.eventSource.on(ctx.eventTypes.CHAT_CHANGED, () => closeSheet());
ctx.eventSource.once(ctx.eventTypes.APP_READY, init);
