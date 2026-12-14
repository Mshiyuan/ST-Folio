// 「叙事环」窗口：桌面端居中，手机端全屏。用原生 <dialog>，不受宿主层级影响。
import { h } from './dom.js';

const EXIT_MS = 220;
let current = null;

/** 把颜色解析成 [r, g, b, a]。 */
function resolveColor(value, fallback) {
    const probe = h('span', { style: `color:${fallback};` });
    probe.style.color = value;
    document.body.append(probe);
    const text = getComputedStyle(probe).color;
    probe.remove();
    const nums = (text.match(/[\d.]+/g) || []).map(Number);
    if (nums.length < 3) return null;
    if (text.startsWith('color(')) return [nums[0] * 255, nums[1] * 255, nums[2] * 255, nums[3] ?? 1];
    return [nums[0], nums[1], nums[2], nums[3] ?? 1];
}

function luminance([r, g, b]) {
    const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/**
 * 从酒馆主题取色并写到元素上。主题的底色常带透明度，这里转成不透明的面板底色；
 * 强调色上的文字颜色按对比度在主题文字色和底色之间二选一。
 */
export function applyTheme(el) {
    const css = getComputedStyle(document.body);
    const fg = resolveColor(css.getPropertyValue('--SmartThemeBodyColor') || css.color, 'rgb(220,220,210)') || [220, 220, 210, 1];
    const tint = resolveColor(css.getPropertyValue('--SmartThemeBlurTintColor'), 'rgb(23,23,23)') || [23, 23, 23, 1];
    const accent = resolveColor(css.getPropertyValue('--SmartThemeQuoteColor'), 'rgb(225,138,36)') || [225, 138, 36, 1];
    const rgb = (c) => `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})`;
    const dark = luminance(tint) < 0.4;
    // 底色与文字色太接近时（个别主题的底色几乎全透明），退回到与文字相反的明暗
    const surface = contrast(tint, fg) >= 3 ? tint : (luminance(fg) > 0.5 ? [24, 24, 26, 1] : [246, 246, 248, 1]);
    const onAccent = contrast(accent, surface) >= contrast(accent, fg) ? surface : fg;
    el.style.setProperty('--folio-surface', rgb(surface));
    el.style.setProperty('--folio-fg', rgb(fg));
    el.style.setProperty('--folio-accent', rgb(accent));
    el.style.setProperty('--folio-on-accent', rgb(onAccent));
    el.style.colorScheme = dark ? 'dark' : 'light';
}

/**
 * 打开窗口。render(panel, api) 负责填内容；api.close() 关闭。
 * 已有窗口时先关掉旧的。
 */
export function openSheet(render) {
    if (current) current.destroy();

    const panel = h('div', { class: 'folio-panel', role: 'document' });
    const dialog = h('dialog', { class: 'folio-sheet', 'aria-label': '叙事环' },
        h('div', { class: 'folio-backdrop', onclick: () => api.close() }), panel);
    let closing = false;
    let timer = null;

    const api = {
        panel,
        close() {
            if (closing) return;
            closing = true;
            dialog.classList.remove('is-open');
            dialog.classList.add('is-closing');
            timer = setTimeout(() => api.destroy(), EXIT_MS);
        },
        destroy() {
            clearTimeout(timer);
            if (dialog.open) dialog.close();
            dialog.remove();
            if (current === api) current = null;
        },
    };

    dialog.addEventListener('cancel', (e) => { e.preventDefault(); api.close(); });
    document.body.append(dialog);
    applyTheme(dialog);
    render(panel, api);
    dialog.showModal();
    // 下一帧再加 is-open，过渡才会从起点开始
    requestAnimationFrame(() => requestAnimationFrame(() => dialog.classList.add('is-open')));
    current = api;
    return api;
}

export function closeSheet() {
    current?.close();
}

export function isSheetOpen() {
    return Boolean(current);
}
