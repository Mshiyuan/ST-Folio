// 「叙事环」窗口的外壳：标题栏、内容区、底栏，以及首页和设置页。
import { h, append, stagger, reveal, icon } from './dom.js';
import { openSheet } from './sheet.js';
import { group, row, toggle, segmented, textField, selectField, button, iconButton, navRow, accordion, message } from './controls.js';
import { getSettings, saveSettings } from '../settings.js';
import { hasChat, peekChatState, getChatState, saveChatState } from '../chatState.js';
import { getStore, storyRows } from './setup.js';
import { swapPage } from './motion.js';
import { openPersonaGen } from './personaGen.js';

/** 打开窗口。tab: chat | settings */
export function openFolio(tab = 'chat') {
    openSheet((panel, sheet) => {
        const shell = createShell(panel, sheet);
        showHome(shell, tab);
    });
}

/**
 * 外壳。setView 换整屏内容：旧内容先淡出，新内容依次进入。
 * view: { title, subtitle, onBack, top, body: Node[], foot: Node[] }
 */
function createShell(panel, sheet) {
    const backSlot = h('div', { class: 'folio-head-side' });
    const title = h('h2', { class: 'folio-title', tabindex: '-1' });
    const subtitle = h('p', { class: 'folio-subtitle' });
    const head = h('header', { class: 'folio-head' },
        backSlot,
        h('div', { class: 'folio-head-text' }, title, subtitle),
        h('div', { class: 'folio-head-side is-end' }, iconButton({ iconName: 'fa-xmark', label: '关闭', onClick: () => sheet.close() })),
    );
    const top = h('div', { class: 'folio-top' });
    const body = h('div', { class: 'folio-body' });
    const foot = h('footer', { class: 'folio-foot' });
    panel.append(head, top, body, foot);

    let page = null;
    let topNode = null;

    const shell = {
        sheet,
        body,
        /** 当前页（滚动容器）。 */
        get page() { return page; },
        /**
         * 换整屏内容。dir: 1 向前、-1 向后、0 同级。
         * 标题栏和底栏立即换，内容区滑动过渡；新页一开始就在场，中间不留空白。
         */
        setView(view, { dir = 0, instant = false } = {}) {
            title.textContent = view.title;
            subtitle.textContent = view.subtitle || '';
            subtitle.hidden = !view.subtitle;
            backSlot.replaceChildren(...(view.onBack ? [iconButton({ iconName: 'fa-chevron-left', label: '返回', onClick: view.onBack })] : []));
            // 顶栏是同一个元素时不动它，里面的指示器才能连续地动
            if ((view.top || null) !== topNode) {
                topNode = view.top || null;
                top.replaceChildren(...(topNode ? [topNode] : []));
                top.hidden = !topNode;
            }
            foot.replaceChildren();
            append(foot, view.foot || []);
            foot.hidden = !(view.foot && view.foot.length);

            const items = (view.body || []).flat().filter(Boolean);
            const first = !page;
            const next = h('div', { class: 'folio-page' }, first && !instant ? stagger(items) : items);
            // 上一次切换还没结束时，先把更早的旧页清掉
            for (const old of [...body.children]) if (old !== page) old.remove();
            const prev = page;
            page = next;
            if (instant || first) {
                prev?.remove();
                body.append(next);
            } else {
                swapPage(body, prev, next, { dir });
                title.focus({ preventScroll: true });
            }
        },
    };
    return shell;
}

/* ---------- 首页 ---------- */

function showHome(shell, tab = 'chat', opts) {
    // 两个标签页共用同一条标签栏，切换时滑块连续滑过去
    if (!shell.homeTabs || (!opts?.fromTabs && shell.homeTab !== tab)) {
        shell.homeTabs = segmented({
            label: '页面',
            options: [{ value: 'chat', label: '本聊天' }, { value: 'settings', label: '设置' }],
            value: tab,
            onChange: (next) => showHome(shell, next, { dir: next === 'settings' ? 1 : -1, fromTabs: true }),
        });
    }
    shell.homeTab = tab;
    const view = tab === 'settings' ? settingsView(shell) : chatView(shell);
    shell.setView({ title: '叙事环', top: shell.homeTabs, ...view }, opts);
}

function emptyState(iconName, title, text) {
    return h('div', { class: 'folio-empty' },
        h('div', { class: 'folio-empty-icon' }, icon(iconName)),
        h('p', { class: 'folio-empty-title', text: title }),
        h('p', { class: 'folio-empty-text', text }));
}

/** 「本聊天」页：设定列表。每一行点进去修改；未启用时底部是「启用」，已启用时是「停用」。 */
function chatView(shell) {
    const ctx = SillyTavern.getContext();
    if (ctx.groupId) {
        return { body: [emptyState('fa-users', '暂不支持群聊', '叙事环目前只用于单角色聊天。')] };
    }
    if (!hasChat() || ctx.characterId === undefined) {
        return { body: [emptyState('fa-book-open', '未打开聊天', '先打开一个角色的聊天，再启用叙事环。')] };
    }

    const store = getStore(shell);
    const home = (dir = 0) => showHome(shell, 'chat', { dir });
    const rows = storyRows(shell, home);

    if (!store.enabled) {
        return {
            body: [
                message('本聊天未启用。下列各项均有默认值，可直接启用，也可逐项修改后启用。启用后由 AI 规划大纲与伏笔，在设定楼层内完结。'),
                ...rows,
            ],
            foot: [button({
                label: '启用',
                kind: 'primary',
                onClick: async () => {
                    const state = getChatState();
                    state.config = structuredClone(store.config);
                    state.status = 'setup';
                    state.startFloor = store.midway ? ctx.chat.length : 0;
                    await saveChatState();
                    shell.draft = null;
                    home();
                },
            })],
        };
    }

    const state = peekChatState();
    return {
        body: [
            message(`已启用${state.startFloor ? `，从 #${state.startFloor} 楼开始规划，此前楼层作为前言` : ''}。人物档案与大纲生成尚未开放。`),
            ...rows,
        ],
        foot: [button({
            label: '停用',
            kind: 'danger',
            onClick: async () => {
                const live = getChatState();
                live.status = 'off';
                await saveChatState();
                shell.draft = null;
                home();
            },
        })],
    };
}

/* ---------- 设置页（全局）：按类别分组，每项在原处展开，改动即保存 ----------
   新增设置时放进所属的类别；没有合适的类别再新建一组，不直接往页尾追加。 */

const SLOT_MODE = { same: '同规划用', current: '跟随酒馆', profile: '连接配置', custom: '自填 API' };
const END_MARKER = { fin: 'fin.', zh: '——正文完——' };
const note = (text) => h('p', { class: 'folio-acc-note', text });

function settingsView(shell) {
    const s = getSettings();
    const markerText = () => (s.endMarker.type === 'custom' ? (s.endMarker.custom || '自定义') : END_MARKER[s.endMarker.type]);

    const planner = accordion({ title: '规划用模型', value: SLOT_MODE[s.planner.mode], content: () => slotContent('规划用模型', '用于人物档案、大纲和重新规划。', s.planner, false, (v) => planner.setValue(v)) });
    const checker = accordion({ title: '检查用模型', value: SLOT_MODE[s.checker.mode], content: () => slotContent('检查用模型', '用于定期检查进度和生成剧情选项。选「同规划用」时不必再配置一遍。', s.checker, true, (v) => checker.setValue(v)) });

    const check = accordion({
        title: '进度检查',
        value: `每 ${s.checkInterval} 楼`,
        content: () => [
            row({
                label: '检查间隔',
                control: h('div', { class: 'folio-inline' },
                    textField({ label: '检查间隔', number: true, value: s.checkInterval, onInput: (v) => { const n = Number(v); if (Number.isInteger(n) && n >= 1) { s.checkInterval = n; saveSettings(); check.setValue(`每 ${n} 楼`); } } }),
                    h('span', { class: 'folio-unit', text: '楼' })),
            }),
            row({
                label: '严重偏离时',
                stack: true,
                control: segmented({
                    label: '严重偏离时的处理',
                    options: [{ value: 'ask', label: '提示用户' }, { value: 'auto', label: '自动调整' }],
                    value: s.severeDeviation,
                    onChange: (v) => { s.severeDeviation = v; saveSettings(); },
                }),
            }),
            note('每隔设定的楼数，由检查用模型核对一次剧情进度与大纲的偏离。严重偏离的处理仅用于单结局模式：提示用户会暂停并询问，自动调整会直接重新规划后续大纲。'),
        ],
    });

    const options = accordion({
        title: '剧情选项',
        value: s.options.enabled ? '开启' : '关闭',
        content: () => {
            const source = row({
                label: '生成方式',
                stack: true,
                control: segmented({
                    label: '剧情选项的生成方式',
                    options: [{ value: 'checker', label: '检查用模型生成' }, { value: 'main', label: '主模型附在正文后' }],
                    value: s.options.source,
                    onChange: (v) => { s.options.source = v; saveSettings(); },
                }),
            });
            source.hidden = !s.options.enabled;
            return [
                row({ label: '显示剧情选项', control: toggle({ label: '显示剧情选项', checked: s.options.enabled, onChange: (v) => { s.options.enabled = v; saveSettings(); options.setValue(v ? '开启' : '关闭'); reveal(source, v); } }) }),
                source,
                note('每楼正文后给出五个走向，供用户选作下一条回复。检查用模型生成：正文之后另发一次请求。主模型附在正文后：随正文一起生成，不另发请求。'),
            ];
        },
    });

    const finish = accordion({
        title: '完结',
        value: markerText(),
        content: () => {
            const custom = row({ stack: true, control: textField({ label: '自定义结尾标记', wide: true, value: s.endMarker.custom, placeholder: '自定义标记，例如：全文完', onInput: (v) => { s.endMarker.custom = v; saveSettings(); finish.setValue(markerText()); } }) });
            custom.hidden = s.endMarker.type !== 'custom';
            return [
                row({
                    label: '结尾标记',
                    stack: true,
                    control: segmented({
                        label: '结尾标记',
                        options: [{ value: 'fin', label: 'fin.' }, { value: 'zh', label: '——正文完——' }, { value: 'custom', label: '自定义' }],
                        value: s.endMarker.type,
                        onChange: (v) => { s.endMarker.type = v; saveSettings(); finish.setValue(markerText()); reveal(custom, v === 'custom'); },
                    }),
                }),
                custom,
                row({ label: '成就音效', control: toggle({ label: '成就音效', checked: s.achievementSound, onChange: (v) => { s.achievementSound = v; saveSettings(); } }) }),
                note('结尾标记在完结时附在正文最后一行。多结局模式下，达成一个结局时弹出成就提示，可带音效。'),
            ];
        },
    });

    return {
        body: [
            group({ title: '模型', rows: [planner, checker] }),
            group({ title: '故事推进', rows: [check, options, finish] }),
            ...toolRows(shell),
        ],
    };
}

/** 一个模型槽位展开后的内容。allowSame：是否提供「同规划用」。 */
function slotContent(title, text, slot, allowSame, setValue) {
    const ctx = SillyTavern.getContext();
    const profiles = ctx.extensionSettings?.connectionManager?.profiles || [];
    const profileOptions = profiles.length
        ? profiles.map((p) => ({ value: p.id, label: p.name || p.id }))
        : [{ value: '', label: '没有连接配置' }];
    if (profiles.length && !profiles.some((p) => p.id === slot.profileId)) {
        profileOptions.unshift({ value: '', label: '请选择' });
    }
    const profileRow = row({ label: '连接配置', control: selectField({ label: `${title}的连接配置`, options: profileOptions, value: slot.profileId || '', onChange: (v) => { slot.profileId = v; saveSettings(); } }) });
    const customRows = [
        row({ label: '接口地址', stack: true, control: textField({ label: '接口地址', wide: true, value: slot.custom.url, placeholder: 'https://example.com/v1', onInput: (v) => { slot.custom.url = v.trim(); saveSettings(); } }) }),
        row({ label: '密钥', stack: true, control: textField({ label: '密钥', wide: true, password: true, value: slot.custom.key, placeholder: 'sk-…', onInput: (v) => { slot.custom.key = v.trim(); saveSettings(); } }) }),
        row({ label: '模型', stack: true, control: textField({ label: '模型', wide: true, value: slot.custom.model, placeholder: '模型名称', onInput: (v) => { slot.custom.model = v.trim(); saveSettings(); } }) }),
    ];
    const sync = () => {
        reveal(profileRow, slot.mode === 'profile');
        for (const r of customRows) reveal(r, slot.mode === 'custom');
    };
    profileRow.hidden = slot.mode !== 'profile';
    for (const r of customRows) r.hidden = slot.mode !== 'custom';
    const modes = Object.entries(SLOT_MODE).filter(([value]) => allowSame || value !== 'same');
    return [
        row({
            stack: true,
            control: segmented({
                label: `${title}的来源`,
                options: modes.map(([value, label]) => ({ value, label })),
                value: slot.mode,
                onChange: (v) => { slot.mode = v; saveSettings(); setValue(SLOT_MODE[v]); sync(); },
            }),
        }),
        profileRow,
        ...customRows,
        note(`${text}自填 API 为兼容 OpenAI 格式的接口，密钥保存在酒馆的设置文件里。`),
    ];
}

/** 设置页里的「工具」一组（不依赖当前聊天是否启用）。 */
function toolRows(shell) {
    return [group({
        title: '工具',
        note: '按想法和当前的角色卡、世界书生成一份用户人设，存为酒馆的新用户人设。不需要启用叙事环。',
        rows: [navRow({ title: '生成用户人设', onClick: () => openPersonaGen(shell, () => showHome(shell, 'settings', { dir: -1 })) })],
    })];
}

export { showHome };
