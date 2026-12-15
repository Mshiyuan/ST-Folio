// 通用控件：分组、行、开关、分段选择、输入框、按钮、标签片。
import { h, icon, nextId, reveal } from './dom.js';
import { expand, collapse } from './motion.js';

/** 一组设置：标题（可省）+ 若干行 + 说明（可省）。 */
export function group({ title, note, rows }) {
    return h('section', { class: 'folio-group' },
        title && h('h3', { class: 'folio-group-title', text: title }),
        h('div', { class: 'folio-rows' }, rows),
        note && h('p', { class: 'folio-note', text: note }),
    );
}

/**
 * 一行：左边文字，右边控件。stack 为 true 时控件放在文字下方。
 * control 带 id 时，label 会指向它。
 */
export function row({ label, hint, control, stack = false }) {
    const id = control?.id || null;
    const labelEl = label && h(id ? 'label' : 'div', { class: 'folio-row-label', for: id },
        h('span', { class: 'folio-row-title', text: label }),
        hint && h('span', { class: 'folio-row-hint', text: hint }),
    );
    // 整行宽的控件（分段选择、输入框）不再自带底色，直接用这一行的色块，避免色块套色块
    const kind = control?.classList?.contains('folio-seg') ? ' is-seg'
        : (stack && control?.classList?.contains('folio-input') ? ' is-field' : '');
    return h('div', { class: `folio-row${stack ? ' is-stack' : ''}${kind}${labelEl ? '' : ' is-bare'}` }, labelEl, control && h('div', { class: 'folio-row-control' }, control));
}

/**
 * 可展开的一行：点标题行在原处展开内容，再点收起。
 * content() 在第一次展开时才调用，返回节点数组。
 * action: { label, iconName, onClick }，展开后显示在箭头左边的小按钮。
 * 返回的元素带 refresh() 重建内容、setValue() 改右侧文字。
 */
export function accordion({ title, value = '', open = false, content, onToggle, action }) {
    const valueEl = h('span', { class: 'folio-acc-value', text: value });
    const panel = h('div', { class: 'folio-acc-panel', id: nextId('acc') });
    let built = false;
    const build = () => { panel.replaceChildren(...content().flat().filter(Boolean)); built = true; };
    const toggleBtn = h('button', { type: 'button', class: 'folio-acc-toggle', 'aria-expanded': String(open), 'aria-controls': panel.id },
        h('span', { class: 'folio-row-title', text: title }));
    const actionBtn = action && h('button', {
        type: 'button', class: 'folio-acc-action', 'aria-label': action.label, title: action.label,
        onclick: (e) => { e.stopPropagation(); action.onClick(); },
    }, icon(action.iconName));
    if (actionBtn) actionBtn.hidden = !open;
    const head = h('div', {
        class: `folio-row folio-nav folio-acc-head${open ? ' is-open' : ''}`,
        onclick: () => {
            const next = !head.classList.contains('is-open');
            head.classList.toggle('is-open', next);
            toggleBtn.setAttribute('aria-expanded', String(next));
            const scroller = el.closest('.folio-page') || el.parentElement;
            if (next) { if (!built) build(); expand(panel, scroller); } else collapse(panel, scroller);
            if (actionBtn) reveal(actionBtn, next);
            onToggle?.(next);
        },
    }, toggleBtn, h('span', { class: 'folio-nav-value' }, valueEl, actionBtn, icon('fa-chevron-right')));
    panel.hidden = !open;
    if (open) build();
    const el = h('div', { class: 'folio-acc' }, head, panel);
    el.refresh = () => { if (built) build(); };
    el.setValue = (text) => { valueEl.textContent = text; };
    return el;
}

/**
 * 可展开的单选行：点这一行选中；右侧箭头在原处展开完整内容（detail）。
 * 摘要只显示一行，过长截断。
 */
export function expandOption({ title, desc, detail, selected, onSelect }) {
    const panel = h('div', { class: 'folio-acc-panel', id: nextId('acc') }, detail && h('p', { class: 'folio-acc-note is-detail', text: detail }));
    panel.hidden = true;
    const more = detail && h('button', {
        type: 'button', class: 'folio-acc-action is-chevron', 'aria-label': '展开完整内容', 'aria-expanded': 'false', 'aria-controls': panel.id,
        onclick: (e) => {
            e.stopPropagation();
            const next = more.getAttribute('aria-expanded') !== 'true';
            more.setAttribute('aria-expanded', String(next));
            const scroller = el.closest('.folio-page') || el.parentElement;
            if (next) expand(panel, scroller); else collapse(panel, scroller);
        },
    }, icon('fa-chevron-right'));
    const head = h('div', { class: 'folio-row folio-option folio-acc-head', 'aria-checked': String(Boolean(selected)), onclick: () => onSelect?.(head) },
        h('button', { type: 'button', class: 'folio-acc-toggle' },
            h('span', { class: 'folio-row-title is-oneline', text: title }),
            desc && h('span', { class: 'folio-row-hint is-oneline', text: desc })),
        h('span', { class: 'folio-nav-value' }, h('span', { class: 'folio-check' }, icon('fa-check')), more));
    const el = h('div', { class: 'folio-acc' }, head, panel);
    return el;
}

/** 开关。 */
export function toggle({ checked, label, onChange }) {
    const btn = h('button', {
        type: 'button', class: 'folio-switch', role: 'switch', id: nextId('sw'),
        'aria-checked': String(Boolean(checked)), 'aria-label': label,
        onclick: () => {
            const next = btn.getAttribute('aria-checked') !== 'true';
            btn.setAttribute('aria-checked', String(next));
            onChange?.(next);
        },
    }, h('span', { class: 'folio-switch-thumb' }));
    return btn;
}

/** 分段选择（单选）。options: [{ value, label }] */
export function segmented({ options, value, label, onChange }) {
    const root = h('div', { class: 'folio-seg', role: 'radiogroup', 'aria-label': label, style: `--n:${options.length}` },
        h('span', { class: 'folio-seg-thumb', 'aria-hidden': 'true' }));
    const buttons = options.map((opt, i) => h('button', {
        type: 'button', class: 'folio-seg-item', role: 'radio', text: opt.label,
        onclick: () => select(i, true),
        onkeydown: (e) => {
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            const next = (i + step + options.length) % options.length;
            select(next, true);
            buttons[next].focus();
        },
    }));
    root.append(...buttons);

    function select(index, notify) {
        root.style.setProperty('--i', String(index));
        buttons.forEach((b, i) => {
            b.setAttribute('aria-checked', String(i === index));
            b.tabIndex = i === index ? 0 : -1;
        });
        if (notify) onChange?.(options[index].value);
    }
    select(Math.max(0, options.findIndex((o) => o.value === value)), false);
    return root;
}

/** 单行输入框。number 为 true 时只收数字。 */
export function textField({ value = '', placeholder = '', number = false, password = false, label, onInput, wide = false }) {
    return h('input', {
        class: `folio-input${number ? ' is-number' : ''}${wide ? ' is-wide' : ''}`, id: nextId('in'),
        type: password ? 'password' : 'text', inputmode: number ? 'numeric' : null,
        autocomplete: 'off', spellcheck: 'false', 'aria-label': label,
        value: String(value ?? ''), placeholder,
        oninput: (e) => {
            if (number) {
                const clean = e.target.value.replace(/[^\d]/g, '');
                if (clean !== e.target.value) e.target.value = clean;
            }
            onInput?.(e.target.value);
        },
    });
}

/** 多行输入框。 */
export function textArea({ value = '', placeholder = '', label, rows = 4, onInput }) {
    return h('textarea', {
        class: 'folio-input is-area', id: nextId('ta'), rows, placeholder, 'aria-label': label,
        value: String(value ?? ''), oninput: (e) => onInput?.(e.target.value),
    });
}

/** 下拉选择。options: [{ value, label }] */
export function selectField({ options, value, label, onChange }) {
    const el = h('select', { class: 'folio-input is-select', id: nextId('sel'), 'aria-label': label, onchange: (e) => onChange?.(e.target.value) },
        options.map((o) => h('option', { value: o.value, text: o.label })));
    el.value = value;
    return el;
}

/** 按钮。kind: primary | plain | danger */
export function button({ label, kind = 'plain', iconName, onClick, disabled = false }) {
    return h('button', { type: 'button', class: `folio-btn is-${kind}`, disabled, onclick: onClick },
        iconName && icon(iconName), h('span', { text: label }));
}

/** 只有图标的按钮。 */
export function iconButton({ iconName, label, onClick }) {
    return h('button', { type: 'button', class: 'folio-iconbtn', 'aria-label': label, title: label, onclick: onClick }, icon(iconName));
}

/** 可点选的标签片。 */
export function chip({ label, pressed, title, onToggle }) {
    const el = h('button', {
        type: 'button', class: 'folio-chip', 'aria-pressed': String(Boolean(pressed)), title: title || null, text: label,
        onclick: () => {
            const next = el.getAttribute('aria-pressed') !== 'true';
            el.setAttribute('aria-pressed', String(next));
            onToggle?.(next);
        },
    });
    return el;
}

/** 单选行（整行可点，选中时右侧打勾）。用于较长的选项。 */
export function optionRow({ title, desc, selected, multi = false, onSelect }) {
    const el = h('button', {
        type: 'button', class: 'folio-row folio-option', role: multi ? 'checkbox' : 'radio', 'aria-checked': String(Boolean(selected)),
        onclick: () => onSelect?.(el),
    },
        h('span', { class: 'folio-row-label' },
            h('span', { class: 'folio-row-title', text: title }),
            desc && h('span', { class: 'folio-row-hint', text: desc })),
        h('span', { class: 'folio-check' }, icon('fa-check')),
    );
    return el;
}

/** 进入下一层的行（右侧箭头，可带数量）。 */
export function navRow({ title, value, onClick }) {
    return h('button', { type: 'button', class: 'folio-row folio-nav', onclick: onClick },
        h('span', { class: 'folio-row-label' }, h('span', { class: 'folio-row-title', text: title })),
        h('span', { class: 'folio-nav-value' }, value && h('span', { text: value }), icon('fa-chevron-right')),
    );
}

/** 行内的提示或报错。 */
export function message(text, kind = 'info') {
    return h('p', { class: `folio-message is-${kind}`, role: kind === 'error' ? 'alert' : null },
        icon(kind === 'error' ? 'fa-circle-exclamation' : 'fa-circle-info'), h('span', { text }));
}
