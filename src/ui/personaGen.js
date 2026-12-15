// 生成用户人设：填写页（想法、模块、世界观材料、字数）和草稿页（逐模块修改、重写、锁定、保存）。
import { h, stagger } from './dom.js';
import { group, row, toggle, segmented, textField, textArea, button, optionRow, accordion, message } from './controls.js';
import { MODULES, RELATION, WORD_PRESETS, defaultDraft, buildPrompt, parseModules, mergeModule, composePersona, tokensFor } from '../persona.js';
import { readCharacterCard, listBookNames, readBook } from '../world.js';
import { ask } from '../llm.js';
import { clip } from './summary.js';

// 填到一半的内容留在内存里：关掉窗口再打开还在，刷新页面后清空
let draft = null;

const note = (text) => h('p', { class: 'folio-acc-note', text });

/** 把一份人设存成酒馆的新用户人设（不覆盖已有的）。返回新人设的头像文件名。 */
async function savePersona(name, description) {
    const ctx = SillyTavern.getContext();
    const avatarId = `${Date.now()}-folio.png`;
    const image = await fetch('/img/user-default.png');
    if (!image.ok) throw new Error('读取默认头像失败。');
    const form = new FormData();
    form.append('avatar', new File([await image.blob()], 'avatar.png', { type: 'image/png' }));
    form.append('overwrite_name', avatarId);
    const headers = ctx.getRequestHeaders();
    delete headers['Content-Type'];
    const res = await fetch('/api/avatars/upload', { method: 'POST', headers, body: form });
    if (!res.ok) throw new Error(`保存头像失败（${res.status}）。`);
    const personas = await import('/scripts/personas.js');
    await personas.initPersona(avatarId, name, description, '');
    ctx.saveSettingsDebounced();
    return avatarId;
}

/**
 * 打开生成器。back(): 返回上一页；onSaved(avatarId): 保存成功后的回调（可省）。
 */
export async function openPersonaGen(shell, back, { onSaved } = {}) {
    if (!draft) draft = defaultDraft();
    const card = readCharacterCard();
    const bookNames = await listBookNames().catch(() => []);
    const books = [];
    for (const name of bookNames) {
        const entries = await readBook(name).catch(() => []);
        if (entries.length) books.push({ name, entries });
    }
    const selectedOf = (book) => draft.books[book.name] ?? book.entries.map((e) => e.uid);

    /** 这次请求用到的世界观材料。 */
    const worldNow = () => ({
        card: draft.useCard ? card : null,
        entries: books.flatMap((b) => b.entries.filter((e) => selectedOf(b).includes(e.uid)).map((e) => ({ book: b.name, title: e.title, content: e.content }))),
    });

    /** 生成 targets 里的模块，其余已有内容的模块作为已定内容传给模型。 */
    async function generate(targets) {
        const on = draft.modules.filter((m) => m.on).map((m) => m.name);
        const todo = on.filter((n) => targets.includes(n));
        if (!todo.length) throw new Error('没有需要生成的模块。');
        const fixed = {};
        for (const n of on) if (!todo.includes(n) && draft.result?.[n]) fixed[n] = draft.result[n];
        const { system, user } = buildPrompt({ draft, world: worldNow(), targets: todo, fixed });
        const text = await ask('planner', { system, user, maxTokens: tokensFor(draft.words) });
        const parsed = parseModules(text, todo);
        if (!parsed) throw new Error('模型的输出没有按模块分段，无法拆分。可以重试，或更换模型。');
        draft.result = draft.result || {};
        for (const n of todo) {
            const mine = draft.modules.find((m) => m.name === n)?.text;
            if (parsed[n] !== undefined || mine?.trim()) draft.result[n] = mergeModule(mine, parsed[n]);
        }
    }

    /* ---------- 填写页 ---------- */
    function formPage(dir) {
        const errorSlot = h('div', { class: 'folio-slot' });
        const fail = (text) => { errorSlot.replaceChildren(stagger([message(text, 'error')])[0]); shell.page?.scrollTo({ top: 0 }); };

        const moduleValue = (m) => (!m.on ? '不写' : m.text.trim() ? '已填写' : 'AI 补全');
        const moduleItems = draft.modules.map((m) => {
            const item = accordion({
                title: m.name,
                value: moduleValue(m),
                content: () => [
                    row({ label: '写这一模块', control: toggle({ label: `写这一模块：${m.name}`, checked: m.on, onChange: (v) => { m.on = v; item.setValue(moduleValue(m)); } }) }),
                    row({ stack: true, control: textArea({ label: `自己写的内容：${m.name}`, rows: 3, value: m.text, placeholder: '自己写的内容，可留空。写了的原样保留，其余由 AI 补全。', onInput: (v) => { m.text = v; item.setValue(moduleValue(m)); } }) }),
                    m.name === RELATION && note('关闭时，人设里不提及角色卡中的角色。开启后可以自己写关系，也可以留空由 AI 补全。'),
                ],
            });
            return item;
        });

        const bookItems = books.map((b) => {
            const value = () => `${selectedOf(b).length} / ${b.entries.length}`;
            const item = accordion({
                title: b.name,
                value: value(),
                action: {
                    label: '全选或全不选', iconName: 'fa-check',
                    onClick: () => { draft.books[b.name] = selectedOf(b).length ? [] : b.entries.map((e) => e.uid); item.setValue(value()); item.refresh(); },
                },
                content: () => b.entries.map((e) => optionRow({
                    title: clip(e.title, 30), desc: clip(e.content, 60), multi: true, selected: selectedOf(b).includes(e.uid),
                    onSelect: (el) => {
                        const next = el.getAttribute('aria-checked') !== 'true';
                        el.setAttribute('aria-checked', String(next));
                        const set = new Set(selectedOf(b));
                        if (next) set.add(e.uid); else set.delete(e.uid);
                        draft.books[b.name] = b.entries.map((x) => x.uid).filter((uid) => set.has(uid));
                        item.setValue(value());
                    },
                })),
            });
            return item;
        });

        const customWords = row({ label: '字数', control: textField({ label: '自定义字数', number: true, value: draft.words, onInput: (v) => { const n = Number(v); if (Number.isInteger(n) && n > 0) draft.words = n; } }) });
        customWords.hidden = WORD_PRESETS.includes(draft.words);

        const start = button({
            label: draft.result ? '重新生成' : '生成',
            kind: 'primary',
            onClick: async () => {
                if (!Number.isInteger(draft.words) || draft.words < 100 || draft.words > 10000) { fail('字数须为 100 到 10000 的整数。'); return; }
                if (!draft.modules.some((m) => m.on)) { fail('至少保留一个模块。'); return; }
                start.disabled = true;
                start.querySelector('span').textContent = '生成中';
                try {
                    draft.locked = {};
                    draft.result = null;
                    await generate(MODULES.map((m) => m.name));
                    resultPage(1);
                } catch (err) {
                    fail(err.message);
                    start.disabled = false;
                    start.querySelector('span').textContent = '生成';
                }
            },
        });

        shell.setView({
            title: '生成用户人设',
            onBack: back,
            body: [
                errorSlot,
                group({
                    title: '想法',
                    note: '对这个人的任何描述，可留空。写了的要求都会被满足。',
                    rows: [row({ stack: true, control: textArea({ label: '想法', rows: 4, value: draft.idea, placeholder: '想要一个什么样的人。', onInput: (v) => { draft.idea = v; } }) })],
                }),
                group({ title: '模块', note: '点开可以关掉某个模块，或自己先写一部分。', rows: moduleItems }),
                group({
                    title: '世界观材料',
                    note: books.length || card
                        ? '人设中的地名、能力、身份和物品会与勾选的材料保持一致。'
                        : '当前没有打开角色，也没有启用的世界书。世界观按「想法」里的描述处理。',
                    rows: [
                        card && row({ label: '角色卡', hint: card.name, control: toggle({ label: '读取角色卡', checked: draft.useCard, onChange: (v) => { draft.useCard = v; } }) }),
                        ...bookItems,
                    ].filter(Boolean),
                }),
                group({
                    title: '字数',
                    rows: [
                        row({
                            stack: true,
                            control: segmented({
                                label: '字数',
                                options: [...WORD_PRESETS.map((n) => ({ value: String(n), label: String(n) })), { value: 'custom', label: '自定义' }],
                                value: WORD_PRESETS.includes(draft.words) ? String(draft.words) : 'custom',
                                onChange: (v) => { if (v !== 'custom') draft.words = Number(v); customWords.hidden = v !== 'custom'; },
                            }),
                        }),
                        customWords,
                    ],
                }),
            ],
            foot: [draft.result && button({ label: '查看草稿', onClick: () => resultPage(1) }), start],
        }, { dir });
    }

    /* ---------- 草稿页 ---------- */
    function resultPage(dir) {
        const slot = h('div', { class: 'folio-slot' });
        const say = (text, kind = 'info') => { slot.replaceChildren(stagger([message(text, kind)])[0]); shell.page?.scrollTo({ top: 0 }); };
        const on = draft.modules.filter((m) => m.on && draft.result?.[m.name] !== undefined).map((m) => m.name);
        const areas = {};
        const buttons = [];
        let busy = false;

        /** 重写一批模块，结果直接写回各自的输入框。 */
        async function rewrite(targets, trigger, idle) {
            if (busy) return;
            busy = true;
            buttons.forEach((b) => { b.disabled = true; });
            trigger.querySelector('span').textContent = '生成中';
            try {
                await generate(targets);
                for (const n of targets) if (areas[n]) areas[n].value = draft.result[n] ?? '';
                slot.replaceChildren();
            } catch (err) {
                say(err.message, 'error');
            }
            busy = false;
            buttons.forEach((b) => { b.disabled = false; });
            trigger.querySelector('span').textContent = idle;
        }

        const blocks = on.map((n) => {
            areas[n] = textArea({ label: n, rows: 4, value: draft.result[n], onInput: (v) => { draft.result[n] = v; } });
            const redo = button({ label: '重写', onClick: () => rewrite([n], redo, '重写') });
            buttons.push(redo);
            return group({
                title: n,
                rows: [
                    row({ stack: true, control: areas[n] }),
                    h('div', { class: 'folio-row folio-module-actions' },
                        redo,
                        h('label', { class: 'folio-inline' },
                            h('span', { class: 'folio-unit', text: '锁定' }),
                            toggle({ label: `锁定：${n}`, checked: Boolean(draft.locked[n]), onChange: (v) => { draft.locked[n] = v; } }))),
                ],
            });
        });

        const nameField = textField({ label: '人设名称', wide: true, value: draft.name, placeholder: '人设名称', onInput: (v) => { draft.name = v; } });
        const redoAll = button({
            label: '重写未锁定的',
            onClick: () => {
                const targets = on.filter((n) => !draft.locked[n]);
                if (!targets.length) { say('所有模块都已锁定。', 'error'); return; }
                rewrite(targets, redoAll, '重写未锁定的');
            },
        });
        const save = button({
            label: '存为新人设',
            kind: 'primary',
            onClick: async () => {
                const name = draft.name.trim();
                const text = composePersona(draft.result);
                if (!name) { say('请填写人设名称。', 'error'); return; }
                if (!text) { say('草稿是空的。', 'error'); return; }
                save.disabled = true;
                try {
                    const id = await savePersona(name, text);
                    draft = null;
                    if (onSaved) { await onSaved(id); return; }
                    shell.setView({
                        title: '生成用户人设',
                        onBack: back,
                        body: [message(`已存为酒馆的新用户人设「${name}」。可在酒馆的用户设定管理里查看和修改。`)],
                        foot: [button({ label: '完成', kind: 'primary', onClick: back })],
                    }, { dir: 1 });
                } catch (err) {
                    say(err.message, 'error');
                    save.disabled = false;
                }
            },
        });
        buttons.push(redoAll, save);

        shell.setView({
            title: '人设草稿',
            onBack: () => formPage(-1),
            body: [
                slot,
                ...blocks,
                group({
                    title: '保存',
                    note: '存为酒馆里的一个新用户人设，不覆盖已有的。重写时，锁定的模块保持不变。',
                    rows: [row({ stack: true, control: nameField })],
                }),
            ],
            foot: [redoAll, save],
        }, { dir });
    }

    formPage(1);
}
