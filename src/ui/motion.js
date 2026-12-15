// 需要用脚本触发的动效：页面切换、展开收起时后续内容的让位。只动 transform 和 opacity。
// 曲线和时长取自 style.css 里的变量，不在这里另写一套。

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 读窗口上的动效变量。 */
function motionVars(el) {
    const root = el.closest('.folio-sheet') || document.documentElement;
    const css = getComputedStyle(root);
    const ms = (name, fallback) => parseFloat(css.getPropertyValue(name)) || fallback;
    return {
        spring: css.getPropertyValue('--folio-spring').trim() || 'cubic-bezier(0.16, 1, 0.3, 1)',
        exit: css.getPropertyValue('--folio-exit').trim() || 'cubic-bezier(0.4, 0, 1, 1)',
        enterMs: ms('--folio-enter-ms', 820),
        exitMs: ms('--folio-exit-ms', 220),
    };
}

function play(el, frames, options) {
    try {
        return el.animate(frames, options);
    } catch {
        // 个别浏览器不认 linear() 曲线时退回到近似曲线
        return el.animate(frames, { ...options, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    }
}

/* ---------- 页面切换 ---------- */

/**
 * 在 viewport 里把 oldPage 换成 newPage。
 * mode: slide=两页并排滑过去（dir 为 1 向前、-1 向后，0 时交叠淡入）；
 *       spring=旧页淡出，新页内容依次弹入（弹入由样式里的 folio-enter 完成）。
 * 新页一开始就在场，中间没有空白帧。返回切换结束时兑现的 Promise。
 */
export function swapPage(viewport, oldPage, newPage, { mode = 'slide', dir = 0 } = {}) {
    viewport.append(newPage);
    if (!oldPage) return Promise.resolve();
    const m = motionVars(viewport);
    const quick = reduced();
    const done = (animations) => Promise.allSettled(animations.map((a) => a.finished)).then(() => oldPage.remove());
    oldPage.inert = true;

    if (mode === 'slide' && dir !== 0 && !quick) {
        const opts = { duration: m.enterMs, easing: m.spring, fill: 'both' };
        return done([
            play(oldPage, [{ transform: 'translateX(0)' }, { transform: `translateX(${-dir * 100}%)` }], opts),
            play(newPage, [{ transform: `translateX(${dir * 100}%)` }, { transform: 'translateX(0)' }], { ...opts, fill: 'backwards' }),
        ]);
    }
    const fade = { duration: quick ? 1 : m.exitMs, easing: m.exit, fill: 'both' };
    const out = play(oldPage, [{ opacity: 1 }, { opacity: 0 }], fade);
    if (mode === 'slide') {
        return done([out, play(newPage, [{ opacity: 0 }, { opacity: 1 }], { duration: quick ? 1 : m.exitMs, easing: 'ease-out', fill: 'backwards' })]);
    }
    return done([out]);
}

/* ---------- 展开与收起 ---------- */

/** el 之后、root 之内，排在它后面的所有内容（逐层向上收集后面的兄弟元素）。 */
function followers(el, root) {
    const list = [];
    for (let node = el; node && node !== root; node = node.parentElement) {
        for (let next = node.nextElementSibling; next; next = next.nextElementSibling) list.push(next);
    }
    return list;
}

/**
 * 展开 panel：内容直接占位，后面的内容从原位置弹到新位置（只动 transform）。
 * root 是滚动容器。
 */
export function expand(panel, root) {
    const after = followers(panel, root);
    const before = after.map((n) => n.getBoundingClientRect().top);
    panel.hidden = false;
    if (reduced()) return;
    const m = motionVars(panel);
    after.forEach((n, i) => {
        const delta = before[i] - n.getBoundingClientRect().top;
        if (Math.abs(delta) < 1) return;
        play(n, [{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }], { duration: m.enterMs, easing: m.spring });
    });
    play(panel, [{ opacity: 0, transform: 'translateY(-10px) scale(0.98)' }, { opacity: 1, transform: 'none' }], { duration: m.enterMs, easing: m.spring });
}

/** 收起 panel：内容淡出的同时后面的内容移上来，结束后才真正撤掉占位。 */
export function collapse(panel, root) {
    if (panel.hidden) return Promise.resolve();
    if (reduced()) { panel.hidden = true; return Promise.resolve(); }
    const m = motionVars(panel);
    const after = followers(panel, root);
    const top = panel.getBoundingClientRect().top;
    const nextTop = after[0]?.getBoundingClientRect().top;
    const shift = nextTop === undefined ? 0 : nextTop - top;
    const opts = { duration: m.exitMs, easing: m.exit, fill: 'forwards' };
    const moves = after.map((n) => play(n, [{ transform: 'translateY(0)' }, { transform: `translateY(${-shift}px)` }], opts));
    const fade = play(panel, [{ opacity: 1 }, { opacity: 0 }], opts);
    return fade.finished.catch(() => {}).then(() => {
        panel.hidden = true;
        fade.cancel();
        moves.forEach((a) => a.cancel());
    });
}
