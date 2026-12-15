// 建元素的小工具。

/**
 * h('div', { class: 'a', onclick: fn, text: '文字' }, 子元素...)
 * 属性值为 null / undefined / false 时跳过。
 */
export function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs ?? {})) {
        if (value === null || value === undefined || value === false) continue;
        if (key === 'class') el.className = value;
        else if (key === 'text') el.textContent = value;
        else if (key === 'style') el.setAttribute('style', value);
        else if (key === 'value') el.value = value;
        else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
        else if (key in el && typeof value !== 'string') el[key] = value;
        else el.setAttribute(key, value === true ? '' : String(value));
    }
    append(el, children);
    return el;
}

export function append(parent, children) {
    for (const child of children.flat(Infinity)) {
        if (child === null || child === undefined || child === false) continue;
        parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return parent;
}

// 图标用内联 SVG：宿主主题常会改写 Font Awesome 的图标，内联的不受影响。
const ICONS = {
    'xmark': '<path d="M6 6l12 12M18 6L6 18"/>',
    'chevron-left': '<path d="M15 5l-7 7 7 7"/>',
    'chevron-right': '<path d="M9 5l7 7-7 7"/>',
    'check': '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    'plus': '<path d="M12 5v14M5 12h14"/>',
    'circle-info': '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
    'circle-exclamation': '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.01"/>',
    'book-open': '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13"/>',
    'users': '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 13.6c2.6.2 4.5 2 4.5 4.9"/>',
};

/** 图标。name 可带 fa- 前缀。 */
export function icon(name) {
    const key = String(name).replace(/^fa-/, '');
    const wrap = document.createElement('span');
    wrap.className = 'folio-icon';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[key] || ''}</svg>`;
    return wrap;
}

/** 给一组元素标上依次进入的序号（每项间隔由样式里的 --folio-stagger 决定）。 */
export function stagger(elements, max = 8) {
    elements.filter(Boolean).forEach((el, i) => {
        el.classList.add('folio-enter');
        el.style.setProperty('--i', String(Math.min(i, max)));
    });
    return elements;
}

/** 显示或隐藏一个元素；显示时重新播放进入动画。 */
export function reveal(el, show) {
    if (el.hidden === !show) return;
    el.hidden = !show;
    if (show) {
        el.classList.remove('folio-enter');
        void el.offsetWidth;
        el.style.setProperty('--i', '0');
        el.classList.add('folio-enter');
    }
}

let uid = 0;
export function nextId(prefix = 'folio') {
    uid += 1;
    return `${prefix}-${uid}`;
}
