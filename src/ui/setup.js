// 「本聊天」页的设定列表，以及每一行点进去的子页。
// 未启用时改的是草稿，点「启用」才写入聊天；已启用时每个子页点「完成」即保存。
import { h, reveal, stagger } from './dom.js';
import { group, row, toggle, segmented, textField, textArea, button, chip, optionRow, expandOption, navRow, accordion, message } from './controls.js';
import { peekChatState, getChatState, saveChatState, normalizeBudget } from '../chatState.js';
import { getSettings, saveSettings } from '../settings.js';
import { loadTags } from '../tags.js';
import { clip } from './summary.js';
import { openPersonaGen } from './personaGen.js';

const ENDING_MODE = { user: '自己写', discuss: '和 AI 商量', ai: '交给 AI' };

/** 当前聊天可选的开场白。 */
function greetingsOf(ctx) {
    const character = ctx.characters?.[ctx.characterId];
    return [character?.first_mes, ...(character?.data?.alternate_greetings || [])].filter((g) => typeof g === 'string' && g.trim());
}

/** 酒馆里已有的用户人设：[{ id, name }] */
function personasOf(ctx) {
    return Object.entries(ctx.powerUserSettings?.personas || {}).map(([id, name]) => ({ id, name: name || id }));
}

/**
 * 取本聊天的设定。返回 { config, enabled, midway, commit }。
 * 未启用时 config 是挂在窗口上的草稿，commit 不做事。
 */
export function getStore(shell) {
    const ctx = SillyTavern.getContext();
    const chatId = ctx.getCurrentChatId?.();
    const saved = peekChatState();
    const midway = ctx.chat.length > 1;
    if (saved.status !== 'off') {
        return { config: getChatState().config, enabled: true, midway, commit: () => saveChatState() };
    }
    if (!shell.draft || shell.draftChat !== chatId) {
        shell.draft = structuredClone(saved.config);
        shell.draftChat = chatId;
    }
    const config = shell.draft;
    const greetings = greetingsOf(ctx);
    if (midway) config.opening.mode = 'keep';
    else if (config.opening.mode === 'keep') config.opening.mode = 'card';
    if (config.opening.mode === 'card' && !greetings.length) config.opening.mode = 'ai';
    if (config.opening.index >= greetings.length) config.opening.index = 0;
    return { config, enabled: false, midway, commit: async () => {} };
}

/** 每一行右侧显示的当前值。 */
function describe(config, ctx) {
    const { opening, budget, ending, tags, multi } = config;
    const greetingCount = greetingsOf(ctx).length;
    const persona = personasOf(ctx).find((p) => p.id === config.persona);
    return {
        opening: opening.mode === 'keep' ? '沿用现有聊天' : opening.mode === 'ai' ? '由 AI 另写' : (greetingCount > 1 ? `开场白 ${opening.index + 1}` : '角色卡开场白'),
        budget: budget.flex ? `${budget.min}–${budget.max} 楼` : `${budget.target} 楼`,
        ending: ENDING_MODE[ending.mode] + (multi.enabled ? '，多结局' : ''),
        tags: tags.length ? `已选 ${tags.length} 个` : '未选',
        persona: persona ? persona.name : '跟随酒馆当前人设',
    };
}

/** 「本聊天」页的内容。home(dir) 回到这一页。 */
export function storyRows(shell, home) {
    const ctx = SillyTavern.getContext();
    const store = getStore(shell);
    const { config } = store;
    const d = describe(config, ctx);
    const open = (page) => () => page(shell, store, () => home(-1));
    const flip = (key) => (v) => { config[key] = v; store.commit(); };

    // 人物变化轨迹作用于谁：只有小说模式下可选，RP 模式固定为角色
    const arcRow = row({
        label: '人物变化轨迹',
        hint: '风格标签里选的变化轨迹作用于谁',
        stack: true,
        control: segmented({
            label: '人物变化轨迹作用于谁',
            options: [{ value: 'char', label: '角色' }, { value: 'user', label: '用户' }],
            value: config.userActs ? config.arcTarget : 'char',
            onChange: (v) => { config.arcTarget = v; store.commit(); },
        }),
    });
    arcRow.hidden = !config.userActs;

    return [
        group({
            title: '故事',
            rows: [
                navRow({ title: '开场白', value: d.opening, onClick: open(openingPage) }),
                navRow({ title: '楼层', value: d.budget, onClick: open(budgetPage) }),
                navRow({ title: '结局', value: d.ending, onClick: open(endingPage) }),
                navRow({ title: '风格标签', value: d.tags, onClick: open(tagsPage) }),
            ],
        }),
        group({
            title: '用户',
            note: '小说模式：AI 可以代替用户行动，大纲会安排用户的行动。RP 模式：用户的行动由用户自己决定，AI 不代写，大纲只安排角色、配角和外部局面。',
            rows: [
                navRow({ title: '用户人设', value: d.persona, onClick: open(personaPage) }),
                row({
                    stack: true,
                    control: segmented({
                        label: '模式',
                        options: [{ value: 'novel', label: '小说模式' }, { value: 'rp', label: 'RP 模式' }],
                        value: config.userActs ? 'novel' : 'rp',
                        onChange: (v) => {
                            config.userActs = v === 'novel';
                            if (!config.userActs) config.arcTarget = 'char';
                            store.commit();
                            reveal(arcRow, config.userActs);
                        },
                    }),
                }),
                arcRow,
            ],
        }),
        group({
            title: '阅读',
            note: '开启后，AI 生成的大纲和结局对用户隐藏，完结后可以公开。',
            rows: [row({ label: '盲读', control: toggle({ label: '盲读模式', checked: config.blind, onChange: flip('blind') }) })],
        }),
    ];
}

/**
 * 子页：从右侧滑入。返回键和「完成」都会先执行 apply()；
 * apply 返回报错文字时留在本页并显示，返回空则写入并回到列表。
 */
function subPage(shell, store, back, { title, body, apply, dir = 1 }) {
    const errorSlot = h('div', { class: 'folio-slot' });
    const finish = async () => {
        const problem = apply?.() || '';
        if (problem) {
            errorSlot.replaceChildren(stagger([message(problem, 'error')])[0]);
            shell.page?.scrollTo({ top: 0 });
            const clear = () => { errorSlot.replaceChildren(); shell.body.removeEventListener('input', clear); shell.body.removeEventListener('click', clear); };
            shell.body.addEventListener('input', clear);
            shell.body.addEventListener('click', clear);
            return;
        }
        await store.commit();
        back();
    };
    shell.setView({
        title,
        onBack: finish,
        body: [errorSlot, ...body],
        foot: [button({ label: '完成', kind: 'primary', onClick: finish })],
    }, { dir });
}

/* ---------- 开场白 ---------- */

function openingPage(shell, store, back) {
    const ctx = SillyTavern.getContext();
    const { config, midway } = store;
    if (midway) {
        subPage(shell, store, back, {
            title: '开场白',
            body: [message(`当前聊天已有 ${ctx.chat.length} 条消息，它们作为前言。规划从 #${ctx.chat.length} 楼开始，楼层也从这一楼起算。`)],
        });
        return;
    }
    const greetings = greetingsOf(ctx);
    const pickd = { ...config.opening };
    const rows = [];
    const pick = (mode, index, el) => {
        pickd.mode = mode;
        pickd.index = index;
        rows.forEach((r) => r.setAttribute('aria-checked', String(r === el)));
    };
    greetings.forEach((text, i) => {
        rows.push(optionRow({
            title: greetings.length > 1 ? `开场白 ${i + 1}` : '角色卡开场白',
            desc: clip(text, 90),
            selected: pickd.mode === 'card' && pickd.index === i,
            onSelect: (el) => pick('card', i, el),
        }));
    });
    rows.push(optionRow({
        title: '由 AI 另写',
        desc: '规划完成后按大纲写一条新的开场白，原开场白保留。',
        selected: pickd.mode === 'ai',
        onSelect: (el) => pick('ai', 0, el),
    }));
    subPage(shell, store, back, {
        title: '开场白',
        body: [h('div', { role: 'radiogroup', 'aria-label': '开场白' }, group({ rows }))],
        apply: () => { config.opening = pickd; return ''; },
    });
}

/* ---------- 楼层 ---------- */

function budgetPage(shell, store, back) {
    const { config, midway } = store;
    const b = { ...config.budget };
    // 手填过最早、最晚楼之后，不再按楼层数自动推算
    let touched = b.flex;
    const minField = textField({ label: '最早结局楼', number: true, value: b.min, onInput: (v) => { b.min = v; touched = true; } });
    const maxField = textField({ label: '最晚结局楼', number: true, value: b.max, onInput: (v) => { b.max = v; touched = true; } });
    const minRow = row({ label: '最早结局楼', control: minField });
    const maxRow = row({ label: '最晚结局楼', control: maxField });
    minRow.hidden = maxRow.hidden = !b.flex;

    const suggest = () => {
        const t = Number(b.target);
        if (touched || !Number.isInteger(t) || t < 1) return;
        b.min = Math.max(1, Math.round(t * 0.9));
        b.max = Math.max(b.min, Math.round(t * 1.1));
        minField.value = String(b.min);
        maxField.value = String(b.max);
    };

    subPage(shell, store, back, {
        title: '楼层',
        body: [
            group({
                title: '楼层预算',
                note: midway ? '从启用楼层起算，用户和 AI 的消息都计入。' : '用户和 AI 的消息都计入。',
                rows: [row({ label: '楼层数', control: textField({ label: '楼层数', number: true, value: b.target, onInput: (v) => { b.target = v; if (b.flex) suggest(); } }) })],
            }),
            group({
                title: '弹性结局',
                note: '开启后，实际结局楼在最早与最晚之间随机确定，界面不显示具体是哪一楼。',
                rows: [
                    row({ label: '弹性结局', control: toggle({ label: '弹性结局', checked: b.flex, onChange: (v) => { b.flex = v; if (v) suggest(); reveal(minRow, v); reveal(maxRow, v); } }) }),
                    minRow,
                    maxRow,
                ],
            }),
        ],
        apply: () => {
            const res = normalizeBudget(b);
            if (!res.ok) return res.error;
            if (config.converge.mode === 'fixed' && Number(config.converge.floors) >= res.budget.min) {
                return `最早结局楼须大于收束楼数（${config.converge.floors}）。收束楼数在「结局」里修改。`;
            }
            config.budget = res.budget;
            return '';
        },
    });
}

/* ---------- 结局：由谁决定、收束、多结局 ---------- */

function endingPage(shell, store, back) {
    const { config } = store;
    const e = { ...config.ending };
    const c = { ...config.converge };
    const m = { ...config.multi };
    const hints = {
        user: { title: '结局', placeholder: '写下故事的结局。', note: '大纲以这个结局为终点倒推。' },
        discuss: { title: '初步想法', placeholder: '可留空。', note: '规划时先与 AI 讨论结局，确定后再生成大纲。' },
        ai: { title: '对结局的喜好', placeholder: '可留空。', note: '结局由 AI 根据人物、风格标签和这里的喜好决定。' },
    };
    const area = textArea({ label: '结局', rows: 5, value: e.text, placeholder: hints[e.mode].placeholder, onInput: (v) => { e.text = v; } });
    const textGroup = group({ title: hints[e.mode].title, note: hints[e.mode].note, rows: [row({ stack: true, control: area })] });
    const refGroup = group({
        title: '参考小说',
        note: '可留空。',
        rows: [row({ stack: true, control: textField({ label: '参考小说书名', wide: true, placeholder: '书名', value: e.reference, onInput: (v) => { e.reference = v; } }) })],
    });
    refGroup.hidden = e.mode === 'user';
    const syncMode = () => {
        const hint = hints[e.mode];
        textGroup.querySelector('.folio-group-title').textContent = hint.title;
        textGroup.querySelector('.folio-note').textContent = hint.note;
        area.placeholder = hint.placeholder;
        reveal(refGroup, e.mode !== 'user');
    };

    const floorsRow = row({ label: '收束楼数', control: textField({ label: '收束楼数', number: true, value: c.floors, onInput: (v) => { c.floors = v; } }) });
    floorsRow.hidden = c.mode !== 'fixed';

    const countRow = row({ label: '结局数量', control: textField({ label: '结局数量', number: true, value: m.count, onInput: (v) => { m.count = v; } }) });
    const countMode = row({
        stack: true,
        control: segmented({
            label: '结局数量由谁决定',
            options: [{ value: 'ai', label: '数量由 AI 决定' }, { value: 'user', label: '指定数量' }],
            value: m.countMode,
            onChange: (v) => { m.countMode = v; reveal(countRow, m.enabled && v === 'user'); },
        }),
    });
    countMode.hidden = !m.enabled;
    countRow.hidden = !(m.enabled && m.countMode === 'user');

    subPage(shell, store, back, {
        title: '结局',
        body: [
            group({
                title: '结局由谁决定',
                rows: [row({
                    stack: true,
                    control: segmented({
                        label: '结局由谁决定',
                        options: [{ value: 'user', label: '自己写' }, { value: 'discuss', label: '和 AI 商量' }, { value: 'ai', label: '交给 AI' }],
                        value: e.mode,
                        onChange: (v) => { e.mode = v; syncMode(); },
                    }),
                })],
            }),
            textGroup,
            refGroup,
            group({
                title: '收束',
                note: '结局前用于收束剧情的楼数，这段时间不再开新线。',
                rows: [
                    row({
                        stack: true,
                        control: segmented({
                            label: '收束楼数由谁决定',
                            options: [{ value: 'auto', label: '由 AI 决定' }, { value: 'fixed', label: '固定楼数' }],
                            value: c.mode,
                            onChange: (v) => { c.mode = v; reveal(floorsRow, v === 'fixed'); },
                        }),
                    }),
                    floorsRow,
                ],
            }),
            group({
                title: '多结局',
                note: '开启后，大纲标出决定走向的分歧点，按用户的选择走向不同结局。',
                rows: [
                    row({ label: '多结局', control: toggle({ label: '多结局模式', checked: m.enabled, onChange: (v) => { m.enabled = v; reveal(countMode, v); reveal(countRow, v && m.countMode === 'user'); } }) }),
                    countMode,
                    countRow,
                ],
            }),
        ],
        apply: () => {
            if (e.mode === 'user' && !e.text.trim()) return '选择「自己写」时需要填写结局。';
            if (c.mode === 'fixed') {
                const n = Number(c.floors);
                if (!Number.isInteger(n) || n < 1) return '收束楼数须为正整数。';
                if (n >= config.budget.min) return `收束楼数须小于最早结局楼（${config.budget.min}）。`;
                c.floors = n;
            }
            if (m.enabled && m.countMode === 'user') {
                const n = Number(m.count);
                if (!Number.isInteger(n) || n < 2 || n > 9) return '结局数量须为 2 到 9 的整数。';
                m.count = n;
            }
            config.ending = e;
            config.converge = c;
            config.multi = m;
            return '';
        },
    });
}

/* ---------- 用户人设 ---------- */

function personaPage(shell, store, back, dir = 1) {
    const ctx = SillyTavern.getContext();
    const { config } = store;
    let picked = config.persona || '';
    const list = personasOf(ctx);
    if (picked && !list.some((p) => p.id === picked)) picked = '';
    const descriptions = ctx.powerUserSettings?.persona_descriptions || {};
    const rows = [];
    const heads = [];
    const add = (id, title, desc, detail) => {
        const item = expandOption({
            title, desc, detail, selected: picked === id,
            onSelect: (head) => { picked = id; heads.forEach((x) => x.setAttribute('aria-checked', String(x === head))); },
        });
        heads.push(item.querySelector('.folio-option'));
        rows.push(item);
    };
    add('', '跟随酒馆当前人设', '规划时读取酒馆当时选中的用户人设。', '');
    for (const p of list) {
        const full = String(descriptions[p.id]?.description || '').trim();
        add(p.id, clip(p.name, 24), full ? clip(full, 60) : '未填写描述', full);
    }
    const reopen = () => personaPage(shell, store, back, -1);
    subPage(shell, store, back, {
        title: '用户人设',
        dir,
        body: [
            h('div', { role: 'radiogroup', 'aria-label': '用户人设' },
                group({ rows, note: '点一行选中；点右侧箭头展开完整描述。规划人物档案和大纲时使用这里选定的人设。' })),
            group({
                note: '按想法和当前的角色卡、世界书生成一份新人设，存为酒馆的新用户人设。',
                rows: [navRow({
                    title: '生成新人设',
                    onClick: () => openPersonaGen(shell, reopen, {
                        onSaved: async (id) => { config.persona = id; await store.commit(); reopen(); },
                    }),
                })],
            }),
        ],
        apply: () => { config.persona = picked; return ''; },
    });
}

/* ---------- 风格标签 ---------- */

const openGroups = new Set();   // 展开着的分类，离开再回来时保持原样

async function tagsPage(shell, store, back) {
    const { config } = store;
    const settings = getSettings();
    const tagGroups = await loadTags();
    let tags = config.tags.map((t) => ({ ...t }));
    const isSelected = (g, s, n) => tags.some((t) => t.g === g && t.s === s && t.n === n);
    const setSelected = (g, s, n, on) => {
        const had = isSelected(g, s, n);
        if (on && !had) tags.push({ g, s, n });
        if (!on && had) tags = tags.filter((t) => !(t.g === g && t.s === s && t.n === n));
    };
    /** 一组里的全部标签：标签库的，加上用户新增的。 */
    const tagsOf = (g) => [...g.tags, ...(settings.customTags[g.name] || []).map((name) => ({ name, desc: '', sub: '自定义' }))];

    function tagControl(g, t, onChange) {
        if (t.desc) {
            return optionRow({
                title: t.name, desc: t.desc, multi: true, selected: isSelected(g.name, t.sub, t.name),
                onSelect: (el) => {
                    const next = el.getAttribute('aria-checked') !== 'true';
                    el.setAttribute('aria-checked', String(next));
                    setSelected(g.name, t.sub, t.name, next);
                    onChange?.();
                },
            });
        }
        return chip({ label: t.name, pressed: isSelected(g.name, t.sub, t.name), onToggle: (on) => { setSelected(g.name, t.sub, t.name, on); onChange?.(); } });
    }

    /** 一个分类展开后的内容：最上面是新增，下面是标签。 */
    function groupContent(g, onChange, rebuild, hooks) {
        let pending = '';
        const input = textField({ label: `新增标签：${g.name}`, wide: true, placeholder: '标签名', onInput: (v) => { pending = v; } });
        const add = () => {
            const name = pending.trim();
            if (!name) { input.focus(); return; }
            if (!tagsOf(g).some((t) => t.name === name)) {
                settings.customTags[g.name] = [...(settings.customTags[g.name] || []), name];
                saveSettings();
            }
            const sub = tagsOf(g).find((t) => t.name === name)?.sub ?? '自定义';
            setSelected(g.name, sub, name, true);
            onChange();
            rebuild();
        };
        input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });
        const form = h('div', { class: 'folio-row folio-add-form' }, input, button({ label: '添加', onClick: add }));
        form.hidden = true;
        // 标题行的「新增」按钮点下后，在内容最上面显示输入行；再点一次收起
        hooks.toggleForm = () => { reveal(form, form.hidden); if (!form.hidden) input.focus(); };

        const blocks = [form];
        const all = tagsOf(g);
        for (const sub of [...new Set(all.map((t) => t.sub))]) {
            const list = all.filter((t) => t.sub === sub);
            const plain = list.filter((t) => !t.desc);
            const rich = list.filter((t) => t.desc);
            if (sub) blocks.push(h('p', { class: 'folio-acc-sub', text: sub }));
            if (plain.length) blocks.push(h('div', { class: 'folio-chips' }, plain.map((t) => tagControl(g, t, onChange))));
            blocks.push(...rich.map((t) => tagControl(g, t, onChange)));
        }
        return blocks;
    }

    const results = h('div', { class: 'folio-tag-results' });
    const overview = h('div', { class: 'folio-tag-overview' });
    const picked = h('div', { class: 'folio-tag-picked' });
    const countText = (g) => { const n = tags.filter((t) => t.g === g.name).length; return n ? `已选 ${n}` : ''; };
    let items = [];

    // 「已选」放在分类下面：点选标签时上面的内容不会被挤动
    const renderPicked = () => {
        picked.replaceChildren(...(tags.length ? [group({
            title: `已选 ${tags.length} 个`,
            note: '点一下取消。',
            rows: [h('div', { class: 'folio-chips' }, tags.map((t) => chip({
                label: t.n, pressed: true, title: t.s ? `${t.g} · ${t.s}` : t.g,
                onToggle: () => { setSelected(t.g, t.s, t.n, false); refresh(); items.forEach((it) => it.refresh()); },
            })))],
        })] : []));
    };
    const refresh = () => {
        items.forEach((it, i) => it.setValue(countText(tagGroups[i])));
        renderPicked();
    };
    const renderOverview = () => {
        items = tagGroups.map((g) => {
            const hooks = { toggleForm: () => {} };
            const item = accordion({
                title: g.name,
                value: countText(g),
                open: openGroups.has(g.name),
                action: { label: `新增标签：${g.name}`, iconName: 'fa-plus', onClick: () => hooks.toggleForm() },
                content: () => groupContent(g, refresh, () => item.refresh(), hooks),
                onToggle: (open) => { if (open) openGroups.add(g.name); else openGroups.delete(g.name); },
            });
            return item;
        });
        overview.replaceChildren(group({ title: '分类', note: '点分类展开。每组可多选，也可以不选。', rows: items }), picked);
        renderPicked();
    };

    const search = textField({
        label: '搜索标签', wide: true, placeholder: '搜索标签',
        onInput: (v) => {
            const q = v.trim().toLowerCase();
            overview.hidden = Boolean(q);
            results.hidden = !q;
            if (!q) { renderOverview(); return; }
            const blocks = tagGroups.map((g) => {
                const hits = tagsOf(g).filter((t) => t.name.toLowerCase().includes(q));
                if (!hits.length) return null;
                const plain = hits.filter((t) => !t.desc);
                const rich = hits.filter((t) => t.desc);
                return group({
                    title: g.name,
                    rows: [plain.length && h('div', { class: 'folio-chips' }, plain.map((t) => tagControl(g, t))), ...rich.map((t) => tagControl(g, t))].filter(Boolean),
                });
            }).filter(Boolean);
            results.replaceChildren(...(blocks.length ? blocks : [h('p', { class: 'folio-note is-center', text: '没有匹配的标签。' })]));
        },
    });
    results.hidden = true;
    renderOverview();

    subPage(shell, store, back, {
        title: '风格标签',
        body: tagGroups.length
            ? [h('div', { class: 'folio-search' }, search), overview, results]
            : [message('标签库读取失败。', 'error')],
        apply: () => { config.tags = tags; return ''; },
    });
}
