// 「叙事环」窗口的外壳：标题栏、内容区、底栏，以及首页和设置页。
import { h, append, stagger, reveal, icon } from './dom.js';
import { openSheet } from './sheet.js';
import { group, row, toggle, segmented, textField, selectField, button, iconButton, message } from './controls.js';
import { getSettings, saveSettings } from '../settings.js';
import { hasChat, peekChatState, getChatState, saveChatState, defaultChatState, normalizeBudget } from '../chatState.js';
import { summarize } from './summary.js';
import { startWizard } from './wizard.js';
import { swapPage } from './motion.js';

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
         * 标题栏和底栏立即换，内容区按设置里的「页面切换」过渡；新页一开始就在场，中间不留空白。
         */
        setView(view, { dir = 0, instant = false } = {}) {
            const mode = getSettings().ui.pageMotion;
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
            const animateItems = !instant && (first || mode === 'spring');
            const next = h('div', { class: 'folio-page' }, animateItems ? stagger(items) : items);
            // 上一次切换还没结束时，先把更早的旧页清掉
            for (const old of [...body.children]) if (old !== page) old.remove();
            const prev = page;
            page = next;
            if (instant || first) {
                prev?.remove();
                body.append(next);
            } else {
                swapPage(body, prev, next, { mode, dir });
                title.focus({ preventScroll: true });
            }
        },
    };
    return shell;
}

/* ---------- 首页 ---------- */

function showHome(shell, tab = 'chat', opts) {
    // 两个标签页共用同一条标签栏，切换时指示器连续滑过去
    if (!shell.homeTabs || (!opts?.fromTabs && shell.homeTab !== tab)) {
        shell.homeTabs = segmented({
            label: '页面',
            options: [{ value: 'chat', label: '本聊天' }, { value: 'settings', label: '设置' }],
            value: tab,
            onChange: (next) => showHome(shell, next, { dir: next === 'settings' ? 1 : -1, fromTabs: true }),
        });
    }
    shell.homeTab = tab;
    const view = tab === 'settings' ? settingsView() : chatView(shell);
    shell.setView({ title: '叙事环', top: shell.homeTabs, ...view }, opts);
}

function emptyState(iconName, title, text) {
    return h('div', { class: 'folio-empty' },
        h('div', { class: 'folio-empty-icon' }, icon(iconName)),
        h('p', { class: 'folio-empty-title', text: title }),
        h('p', { class: 'folio-empty-text', text }));
}

function chatView(shell) {
    const ctx = SillyTavern.getContext();
    if (ctx.groupId) {
        return { body: [emptyState('fa-users', '暂不支持群聊', '叙事环目前只用于单角色聊天。')] };
    }
    if (!hasChat() || ctx.characterId === undefined) {
        return { body: [emptyState('fa-book-open', '未打开聊天', '先打开一个角色的聊天，再启用叙事环。')] };
    }

    const state = peekChatState();
    const character = ctx.characters?.[ctx.characterId];
    const greetingCount = 1 + (character?.data?.alternate_greetings?.length || 0);

    if (state.status === 'off') {
        return {
            body: [
                emptyState('fa-book-open', '本聊天未启用',
                    '启用后，由 AI 规划大纲与伏笔，在设定楼层内把故事写完。快速开始只填楼层数，其余用默认值；详细设定可逐项调整。'),
            ],
            foot: [
                button({ label: '详细设定', onClick: () => startWizard(shell, (dir = -1) => showHome(shell, 'chat', { dir })) }),
                button({ label: '快速开始', kind: 'primary', onClick: () => quickStart(shell) }),
            ],
        };
    }

    const items = summarize(state.config, { greetingCount });
    return {
        body: [
            message('设定已保存。人物档案与大纲生成尚未开放。'),
            group({
                title: '本聊天的设定',
                rows: items.map((it) => row({ label: it.label, control: h('span', { class: 'folio-value', text: it.value }) })),
                note: state.startFloor ? `从 #${state.startFloor} 楼开始规划，此前楼层作为前言。` : null,
            }),
        ],
        foot: [
            button({
                label: '停用',
                kind: 'danger',
                onClick: async () => {
                    getChatState().status = 'off';
                    await saveChatState();
                    showHome(shell, 'chat');
                },
            }),
            button({ label: '修改设定', kind: 'primary', onClick: () => startWizard(shell, (dir = -1) => showHome(shell, 'chat', { dir })) }),
        ],
    };
}

/* ---------- 快速开始：只填楼层数，其余用默认值 ---------- */

function quickStart(shell) {
    const ctx = SillyTavern.getContext();
    const midway = ctx.chat.length > 1;
    const config = defaultChatState().config;
    if (midway) config.opening.mode = 'keep';
    let target = String(config.budget.target);
    const errorSlot = h('div', { class: 'folio-slot' });
    const back = () => showHome(shell, 'chat', { dir: -1 });

    async function save() {
        const res = normalizeBudget({ target, flex: false });
        if (!res.ok) {
            errorSlot.replaceChildren(stagger([message(res.error, 'error')])[0]);
            return;
        }
        const state = getChatState();
        state.config = { ...config, budget: res.budget };
        state.status = 'setup';
        state.startFloor = midway ? ctx.chat.length : 0;
        await saveChatState();
        showHome(shell, 'chat', { dir: 1 });
    }

    const items = summarize(config, { greetingCount: 1 }).filter((it) => it.label !== '楼层');
    shell.setView({
        title: '快速开始',
        onBack: back,
        body: [
            errorSlot,
            group({
                title: '楼层预算',
                note: midway
                    ? `当前聊天已有 ${ctx.chat.length} 条消息，它们作为前言。楼层从 #${ctx.chat.length} 楼起算，用户和 AI 的消息都计入。`
                    : '用户和 AI 的消息都计入。',
                rows: [row({ label: '楼层数', control: textField({ label: '楼层数', number: true, value: target, onInput: (v) => { target = v; errorSlot.replaceChildren(); } }) })],
            }),
            group({
                title: '其余用默认值',
                note: '保存后可在「修改设定」里逐项调整。',
                rows: items.map((it) => row({ label: it.label, control: h('span', { class: 'folio-value', text: it.value }) })),
            }),
        ],
        foot: [button({ label: '保存设定', kind: 'primary', onClick: save })],
    }, { dir: 1 });
}

/* ---------- 设置页（全局） ---------- */

/** 一个模型槽位的设置组。 */
function slotGroup(title, note, slot) {
    const ctx = SillyTavern.getContext();
    const profiles = ctx.extensionSettings?.connectionManager?.profiles || [];
    const profileOptions = profiles.length
        ? profiles.map((p) => ({ value: p.id, label: p.name || p.id }))
        : [{ value: '', label: '没有连接配置' }];
    if (profiles.length && !profiles.some((p) => p.id === slot.profileId)) {
        profileOptions.unshift({ value: '', label: '请选择' });
    }

    const profileRow = row({
        label: '连接配置',
        control: selectField({ label: `${title}的连接配置`, options: profileOptions, value: slot.profileId || '', onChange: (v) => { slot.profileId = v; saveSettings(); } }),
    });
    const urlRow = row({ label: '接口地址', stack: true, control: textField({ label: '接口地址', wide: true, value: slot.custom.url, placeholder: 'https://example.com/v1', onInput: (v) => { slot.custom.url = v.trim(); saveSettings(); } }) });
    const keyRow = row({ label: '密钥', stack: true, control: textField({ label: '密钥', wide: true, password: true, value: slot.custom.key, placeholder: 'sk-…', onInput: (v) => { slot.custom.key = v.trim(); saveSettings(); } }) });
    const modelRow = row({ label: '模型', stack: true, control: textField({ label: '模型', wide: true, value: slot.custom.model, placeholder: '模型名称', onInput: (v) => { slot.custom.model = v.trim(); saveSettings(); } }) });

    const sync = () => {
        reveal(profileRow, slot.mode === 'profile');
        for (const r of [urlRow, keyRow, modelRow]) reveal(r, slot.mode === 'custom');
    };
    const mode = row({
        stack: true,
        control: segmented({
            label: `${title}的来源`,
            options: [{ value: 'current', label: '跟随酒馆' }, { value: 'profile', label: '连接配置' }, { value: 'custom', label: '自填 API' }],
            value: slot.mode,
            onChange: (v) => { slot.mode = v; saveSettings(); sync(); },
        }),
    });
    profileRow.hidden = slot.mode !== 'profile';
    for (const r of [urlRow, keyRow, modelRow]) r.hidden = slot.mode !== 'custom';
    return group({ title, note, rows: [mode, profileRow, urlRow, keyRow, modelRow] });
}

function settingsView() {
    const s = getSettings();

    const optionSource = row({
        label: '生成方式',
        stack: true,
        control: segmented({
            label: '剧情选项的生成方式',
            options: [{ value: 'checker', label: '检查用模型生成' }, { value: 'main', label: '主模型附在正文后' }],
            value: s.options.source,
            onChange: (v) => { s.options.source = v; saveSettings(); },
        }),
    });
    optionSource.hidden = !s.options.enabled;

    const customMarker = row({
        label: '自定义标记',
        control: textField({ label: '自定义结尾标记', value: s.endMarker.custom, placeholder: '例如：全文完', onInput: (v) => { s.endMarker.custom = v; saveSettings(); } }),
    });
    customMarker.hidden = s.endMarker.type !== 'custom';

    return {
        body: [
            slotGroup('规划用模型', '用于人物档案、大纲和重新规划。', s.planner),
            slotGroup('检查用模型', '用于定期检查进度和生成剧情选项。自填的密钥保存在酒馆的设置文件里。', s.checker),
            group({
                title: '推进',
                rows: [
                    row({
                        label: '检查间隔',
                        hint: '每隔几楼检查一次进度',
                        control: h('div', { class: 'folio-inline' },
                            textField({ label: '检查间隔', number: true, value: s.checkInterval, onInput: (v) => { const n = Number(v); if (Number.isInteger(n) && n >= 1) { s.checkInterval = n; saveSettings(); } } }),
                            h('span', { class: 'folio-unit', text: '楼' })),
                    }),
                    row({
                        label: '严重偏离时',
                        hint: '仅单结局模式',
                        stack: true,
                        control: segmented({
                            label: '严重偏离时的处理',
                            options: [{ value: 'ask', label: '提示用户' }, { value: 'auto', label: '自动调整' }],
                            value: s.severeDeviation,
                            onChange: (v) => { s.severeDeviation = v; saveSettings(); },
                        }),
                    }),
                ],
            }),
            group({
                title: '剧情选项',
                note: '每楼正文后给出五个走向，作为用户的下一条回复。',
                rows: [
                    row({ label: '显示剧情选项', control: toggle({ label: '显示剧情选项', checked: s.options.enabled, onChange: (v) => { s.options.enabled = v; saveSettings(); reveal(optionSource, v); } }) }),
                    optionSource,
                ],
            }),
            group({
                title: '结局',
                rows: [
                    row({
                        label: '结尾标记',
                        stack: true,
                        control: segmented({
                            label: '结尾标记',
                            options: [{ value: 'fin', label: 'fin.' }, { value: 'zh', label: '——正文完——' }, { value: 'custom', label: '自定义' }],
                            value: s.endMarker.type,
                            onChange: (v) => { s.endMarker.type = v; saveSettings(); reveal(customMarker, v === 'custom'); },
                        }),
                    }),
                    customMarker,
                    row({ label: '成就音效', hint: '多结局模式达成结局时播放', control: toggle({ label: '成就音效', checked: s.achievementSound, onChange: (v) => { s.achievementSound = v; saveSettings(); } }) }),
                ],
            }),
            group({
                title: '界面',
                rows: [
                    row({
                        label: '页面切换',
                        stack: true,
                        control: segmented({
                            label: '页面切换的动效',
                            options: [{ value: 'slide', label: '平滑滑动' }, { value: 'spring', label: '依次弹入' }],
                            value: s.ui.pageMotion,
                            onChange: (v) => { s.ui.pageMotion = v; saveSettings(); },
                        }),
                    }),
                ],
            }),
        ],
    };
}

export { showHome };
