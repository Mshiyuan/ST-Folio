// 启用向导：六步，一屏一步，可从步骤条直接跳转。改动先写在草稿里，最后一步保存。
import { h, reveal, stagger, icon } from './dom.js';
import { group, row, toggle, segmented, textField, textArea, button, chip, optionRow, accordion, message } from './controls.js';
import { createIndicator } from './motion.js';
import { peekChatState, getChatState, saveChatState, normalizeBudget } from '../chatState.js';
import { getSettings, saveSettings } from '../settings.js';
import { loadTags } from '../tags.js';
import { summarize, clip } from './summary.js';

const STEPS = ['开场白', '楼层', '风格标签', '结局', '模式', '确认'];
const AT = { budget: 1, tags: 2, ending: 3, mode: 4 };

/** 开始向导。onDone 在保存或退出后调用。 */
export async function startWizard(shell, onDone) {
    const ctx = SillyTavern.getContext();
    const character = ctx.characters?.[ctx.characterId];
    const greetings = [character?.first_mes, ...(character?.data?.alternate_greetings || [])].filter((g) => typeof g === 'string' && g.trim());
    const midway = ctx.chat.length > 1;
    const saved = peekChatState();
    const draft = structuredClone(saved.config);
    // 用户手填过最早、最晚楼之后，不再按楼层数自动推算（离开这一步再回来也算）
    let touched = saved.status !== 'off' && draft.budget.flex;
    const tagGroups = await loadTags();

    if (midway) draft.opening.mode = 'keep';
    else if (draft.opening.mode === 'keep') draft.opening.mode = 'card';
    if (draft.opening.index >= greetings.length) draft.opening.index = 0;

    let step = 0;
    let errorSlot = h('div', { class: 'folio-slot' });

    // 步骤条：六个短横线按钮，点哪个到哪一步；整个向导共用同一条，指示器连续滑动
    const stepButtons = STEPS.map((name, i) => h('button', {
        type: 'button', class: 'folio-step', 'aria-label': `第 ${i + 1} 步：${name}`, title: name, onclick: () => goTo(i),
    }));
    const stepBar = h('nav', { class: 'folio-steps', 'aria-label': '步骤' }, stepButtons);
    const stepIndicator = createIndicator(stepBar, { inset: 6, height: 6 });

    /** 在当前页顶部显示报错，不重画整页；用户下一次改动这一页的内容时消失。 */
    function showError(text) {
        const slot = errorSlot;
        slot.replaceChildren(stagger([message(text, 'error')])[0]);
        shell.page?.scrollTo({ top: 0 });
        const clear = () => { slot.replaceChildren(); shell.body.removeEventListener('input', clear); shell.body.removeEventListener('click', clear); };
        // 等这一次点击结束后再开始监听，否则点「下一步」本身就会把报错清掉
        setTimeout(() => { shell.body.addEventListener('input', clear); shell.body.addEventListener('click', clear); }, 0);
    }

    const show = (opts) => {
        const view = [stepOpening, stepBudget, stepTags, stepEnding, stepMode, stepConfirm][step]();
        const last = step === STEPS.length - 1;
        errorSlot = h('div', { class: 'folio-slot' });
        stepButtons.forEach((b, i) => { if (i === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
        stepIndicator.moveTo(stepButtons[step], Boolean(opts?.dir));
        shell.setView({
            title: STEPS[step],
            subtitle: `第 ${step + 1} 步，共 ${STEPS.length} 步`,
            onBack: () => (step === 0 ? onDone(-1) : goTo(step - 1)),
            top: stepBar,
            body: [errorSlot, ...view],
            foot: [
                step > 0 && button({ label: '上一步', onClick: () => goTo(step - 1) }),
                button({ label: last ? '保存设定' : '下一步', kind: 'primary', onClick: () => (last ? save() : goTo(step + 1)) }),
            ],
        }, opts);
    };

    /** 到第 index 步。往后走时先校验当前这一步。 */
    function goTo(index) {
        if (index === step) return;
        if (index > step) {
            const problem = validate(step);
            if (problem) { showError(problem); return; }
        }
        const dir = index > step ? 1 : -1;
        step = index;
        show({ dir });
    }

    function validate(index) {
        if (index === AT.budget) {
            const res = normalizeBudget(draft.budget);
            if (!res.ok) return res.error;
            draft.budget = res.budget;
            if (draft.converge.mode === 'fixed') {
                const n = Number(draft.converge.floors);
                if (!Number.isInteger(n) || n < 1) return '收束楼数须为正整数。';
                if (n >= draft.budget.min) return '收束楼数须小于最早结局楼。';
                draft.converge.floors = n;
            }
        }
        if (index === AT.ending && draft.ending.mode === 'user' && !draft.ending.text.trim()) {
            return '选择「自己写」时需要填写结局。';
        }
        if (index === AT.mode && draft.multi.enabled && draft.multi.countMode === 'user') {
            const n = Number(draft.multi.count);
            if (!Number.isInteger(n) || n < 2 || n > 9) return '结局数量须为 2 到 9 的整数。';
            draft.multi.count = n;
        }
        return '';
    }

    async function save() {
        for (const i of [AT.budget, AT.ending, AT.mode]) {
            const problem = validate(i);
            if (problem) { step = i; show({ dir: -1 }); showError(problem); return; }
        }
        const state = getChatState();
        state.config = structuredClone(draft);
        if (state.status === 'off') {
            state.status = 'setup';
            state.startFloor = midway ? ctx.chat.length : 0;
        }
        await saveChatState();
        stepIndicator.destroy();
        onDone(1);
    }

    /* ---------- 1 开场白 ---------- */
    function stepOpening() {
        if (midway) {
            return [
                message(`当前聊天已有 ${ctx.chat.length} 条消息，它们将作为前言。规划从 #${ctx.chat.length} 楼开始，楼层预算也从这一楼起算。`),
            ];
        }
        const rows = [];
        const pick = (mode, index, el) => {
            draft.opening.mode = mode;
            draft.opening.index = index;
            rows.forEach((r) => r.setAttribute('aria-checked', String(r === el)));
        };
        greetings.forEach((text, i) => {
            rows.push(optionRow({
                title: greetings.length > 1 ? `开场白 ${i + 1}` : '角色卡开场白',
                desc: clip(text, 90),
                selected: draft.opening.mode === 'card' && draft.opening.index === i,
                onSelect: (el) => pick('card', i, el),
            }));
        });
        rows.push(optionRow({
            title: '由 AI 另写',
            desc: '规划完成后按大纲写一条新的开场白，原开场白保留。',
            selected: draft.opening.mode === 'ai' || greetings.length === 0,
            onSelect: (el) => pick('ai', 0, el),
        }));
        if (greetings.length === 0) draft.opening.mode = 'ai';
        return [h('div', { role: 'radiogroup', 'aria-label': '开场白' }, group({ rows }))];
    }

    /* ---------- 2 楼层 ---------- */
    function stepBudget() {
        const b = draft.budget;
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

        const floorsRow = row({
            label: '收束楼数',
            control: textField({ label: '收束楼数', number: true, value: draft.converge.floors, onInput: (v) => { draft.converge.floors = v; } }),
        });
        floorsRow.hidden = draft.converge.mode !== 'fixed';

        return [
            group({
                title: '楼层预算',
                note: midway ? '从启用楼层起算，用户和 AI 的消息都计入。' : '用户和 AI 的消息都计入。',
                rows: [
                    row({ label: '楼层数', control: textField({ label: '楼层数', number: true, value: b.target, onInput: (v) => { b.target = v; if (b.flex) suggest(); } }) }),
                ],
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
            group({
                title: '收束',
                note: '结局前用来收束剧情的楼数，这段时间不再开新线。',
                rows: [
                    row({
                        stack: true,
                        control: segmented({
                            label: '收束楼数由谁决定',
                            options: [{ value: 'auto', label: '由 AI 决定' }, { value: 'fixed', label: '固定楼数' }],
                            value: draft.converge.mode,
                            onChange: (v) => { draft.converge.mode = v; reveal(floorsRow, v === 'fixed'); },
                        }),
                    }),
                    floorsRow,
                ],
            }),
        ];
    }

    /* ---------- 4 结局 ---------- */
    function stepEnding() {
        const e = draft.ending;
        const hints = {
            user: { title: '结局', placeholder: '写下故事的结局。', note: '大纲将以这个结局为终点倒推。' },
            discuss: { title: '初步想法', placeholder: '可留空，也可以先写几句想法。', note: '规划时先和 AI 讨论结局，确定后再生成大纲。' },
            ai: { title: '对结局的喜好', placeholder: '可留空。', note: '结局由 AI 根据人物、风格标签和这里的喜好决定。' },
        };
        const area = textArea({ label: '结局', rows: 5, value: e.text, placeholder: hints[e.mode].placeholder, onInput: (v) => { e.text = v; } });
        const textGroup = group({ title: hints[e.mode].title, note: hints[e.mode].note, rows: [row({ stack: true, control: area })] });
        const refGroup = group({
            title: '参考小说',
            note: '可留空。',
            rows: [
                row({ stack: true, control: textField({ label: '参考小说书名', wide: true, placeholder: '书名', value: e.reference, onInput: (v) => { e.reference = v; } }) }),
            ],
        });
        refGroup.hidden = e.mode === 'user';

        const sync = () => {
            const hint = hints[e.mode];
            textGroup.querySelector('.folio-group-title').textContent = hint.title;
            textGroup.querySelector('.folio-note').textContent = hint.note;
            area.placeholder = hint.placeholder;
            reveal(refGroup, e.mode !== 'user');
        };
        return [
            group({
                rows: [row({
                    stack: true,
                    control: segmented({
                        label: '结局由谁决定',
                        options: [{ value: 'user', label: '自己写' }, { value: 'discuss', label: '和 AI 商量' }, { value: 'ai', label: '交给 AI' }],
                        value: e.mode,
                        onChange: (v) => { e.mode = v; sync(); },
                    }),
                })],
            }),
            textGroup,
            refGroup,
        ];
    }

    /* ---------- 3 风格标签 ---------- */
    const settings = getSettings();
    const isSelected = (g, s, n) => draft.tags.some((t) => t.g === g && t.s === s && t.n === n);
    const setSelected = (g, s, n, on) => {
        const had = isSelected(g, s, n);
        if (on && !had) draft.tags.push({ g, s, n });
        if (!on && had) draft.tags = draft.tags.filter((t) => !(t.g === g && t.s === s && t.n === n));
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

    const openGroups = new Set();   // 展开着的分类，换步骤再回来时保持原样

    /** 一个分类展开后的内容：最上面是新增，下面是标签。 */
    function groupContent(g, onChange, rebuild) {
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
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
        const form = h('div', { class: 'folio-row folio-add-form' }, input, button({ label: '添加', onClick: add }));
        form.hidden = true;
        const addButton = h('button', {
            type: 'button', class: 'folio-chip is-add',
            onclick: () => { addRow.hidden = true; reveal(form, true); input.focus(); },
        }, icon('fa-plus'), h('span', { text: '新增' }));
        const addRow = h('div', { class: 'folio-chips' }, addButton);

        const blocks = [addRow, form];
        const all = tagsOf(g);
        for (const sub of [...new Set(all.map((t) => t.sub))]) {
            const tags = all.filter((t) => t.sub === sub);
            const plain = tags.filter((t) => !t.desc);
            const rich = tags.filter((t) => t.desc);
            if (sub) blocks.push(h('p', { class: 'folio-acc-sub', text: sub }));
            if (plain.length) blocks.push(h('div', { class: 'folio-chips' }, plain.map((t) => tagControl(g, t, onChange))));
            blocks.push(...rich.map((t) => tagControl(g, t, onChange)));
        }
        return blocks;
    }

    function stepTags() {
        if (!tagGroups.length) return [message('标签库读取失败。可以跳过这一步。', 'error')];

        const results = h('div', { class: 'folio-tag-results' });
        const overview = h('div', { class: 'folio-tag-overview' });
        const picked = h('div', { class: 'folio-tag-picked' });
        const countOf = (g) => draft.tags.filter((t) => t.g === g.name).length;
        const countText = (g) => (countOf(g) ? `已选 ${countOf(g)}` : '');
        let items = [];

        // 「已选」放在分类下面：点选标签时上面的内容不会被挤动
        const renderPicked = () => {
            picked.replaceChildren(...(draft.tags.length ? [group({
                title: `已选 ${draft.tags.length} 个`,
                note: '点一下取消。',
                rows: [h('div', { class: 'folio-chips' }, draft.tags.map((t) => chip({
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
                const item = accordion({
                    title: g.name,
                    value: countText(g),
                    open: openGroups.has(g.name),
                    content: () => groupContent(g, refresh, () => item.refresh()),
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
        return [h('div', { class: 'folio-search' }, search), overview, results];
    }

    /* ---------- 5 模式 ---------- */
    function stepMode() {
        const m = draft.multi;
        const countField = row({ label: '结局数量', control: textField({ label: '结局数量', number: true, value: m.count, onInput: (v) => { m.count = v; } }) });
        const countMode = row({
            stack: true,
            control: segmented({
                label: '结局数量由谁决定',
                options: [{ value: 'ai', label: '数量由 AI 决定' }, { value: 'user', label: '指定数量' }],
                value: m.countMode,
                onChange: (v) => { m.countMode = v; reveal(countField, m.enabled && v === 'user'); },
            }),
        });
        countMode.hidden = !m.enabled;
        countField.hidden = !(m.enabled && m.countMode === 'user');

        return [
            group({
                title: '多结局',
                note: '大纲中会标出决定走向的分歧点。',
                rows: [
                    row({ label: '多结局模式', control: toggle({ label: '多结局模式', checked: m.enabled, onChange: (v) => { m.enabled = v; reveal(countMode, v); reveal(countField, v && m.countMode === 'user'); } }) }),
                    countMode,
                    countField,
                ],
            }),
            group({
                title: '抢话',
                note: '只影响大纲。开启：大纲可以安排用户的动作，用户也主动推进主线。关闭：大纲不安排用户的动作，主线靠角色、配角和外部局面推进。',
                rows: [row({ label: '允许大纲安排用户的动作', control: toggle({ label: '允许大纲安排用户的动作', checked: draft.userActs, onChange: (v) => { draft.userActs = v; } }) })],
            }),
            group({
                title: '盲读',
                note: '开启后，AI 生成的大纲和结局对用户隐藏，完结后可以公开。',
                rows: [row({ label: '盲读模式', control: toggle({ label: '盲读模式', checked: draft.blind, onChange: (v) => { draft.blind = v; } }) })],
            }),
        ];
    }

    /* ---------- 6 确认 ---------- */
    function stepConfirm() {
        const items = summarize(draft, { greetingCount: greetings.length });
        return [
            group({
                rows: items.map((it) => row({ label: it.label, control: h('span', { class: 'folio-value', text: it.value }) })),
            }),
        ];
    }

    show({ dir: 1 });
}
