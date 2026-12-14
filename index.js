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
    menu.append(h('div', { id: 'folio_wand_container', class: 'extension_container' }, item));
}

/** 扩展设置页里的入口：设置都在「叙事环」窗口内，这里只放一个打开按钮。 */
function addDrawerEntry() {
    const host = document.getElementById('extensions_settings2');
    if (!host || document.getElementById('folio_drawer')) return;
    const open = h('div', { class: 'menu_button menu_button_icon interactable', tabindex: '0', role: 'button', onclick: () => openFolio('settings') },
        h('i', { class: 'fa-solid fa-sliders' }), h('span', { text: '打开设置' }));
    host.append(h('div', { id: 'folio_drawer', class: 'inline-drawer' },
        h('div', { class: 'inline-drawer-toggle inline-drawer-header' },
            h('b', { text: '叙事环 Folio' }),
            h('div', { class: 'inline-drawer-icon fa-solid fa-circle-chevron-down down' })),
        h('div', { class: 'inline-drawer-content' },
            h('div', { class: 'folio-drawer-entry' }, h('span', { text: '设置在「叙事环」窗口内，也可以从输入框旁的魔法棒菜单打开。' }), open))));
}

function init() {
    getSettings();
    addWandEntry();
    addDrawerEntry();
    console.log(LOG, '已加载');
}

const ctx = SillyTavern.getContext();
// 切换聊天时关掉窗口，避免把设定存到另一个聊天里
ctx.eventSource.on(ctx.eventTypes.CHAT_CHANGED, () => closeSheet());
ctx.eventSource.once(ctx.eventTypes.APP_READY, init);
