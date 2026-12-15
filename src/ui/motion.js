// 需要用脚本驱动的动效：拉伸吸附的选中指示器、页面切换、展开收起时后续内容的让位。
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

/* ---------- 选中指示器：拉伸吸附 + 弹性回弹 ---------- */

const ZETA_EDGE = 0.57;
const K_LEAD = 320;
const K_TRAIL = 105;
const K_SCALE = 300;
const ZETA_SCALE = 0.46;

/**
 * 在 track 里放一个指示器，跟随被选中的项。
 * 左右两条边各挂一个弹簧：运动方向上的前沿刚度大、先到，后沿刚度小、被慢慢吸过去；
 * 高度随拉伸压扁再回弹。track 需要是定位元素（position: relative）。
 * inset: 目标项左右各内缩多少；height: 静止高度，省略时取目标项的高度。
 */
export function createIndicator(track, { inset = 6, height = null } = {}) {
    const el = document.createElement('span');
    el.className = 'folio-ind';
    el.setAttribute('aria-hidden', 'true');
    track.prepend(el);

    let item = null;
    let left = 0, right = 0, vl = 0, vr = 0;      // 两条边的位置和速度
    let scale = 1, vs = 0;                        // 高度缩放
    let tl = 0, tr = 0, restH = 0, cy = 0;        // 目标
    let kl = K_TRAIL, kr = K_LEAD;
    let raf = 0, last = 0, placed = false;

    function measure() {
        if (!item || !item.offsetWidth) return false;
        tl = item.offsetLeft + inset;
        tr = item.offsetLeft + item.offsetWidth - inset;
        restH = height ?? item.offsetHeight;
        cy = item.offsetTop + item.offsetHeight / 2;
        return true;
    }

    function paint() {
        const h = restH * Math.min(1.18, Math.max(0.59, scale));
        const w = Math.max(right - left, h);
        const x = (left + right) / 2 - w / 2;
        el.style.width = `${w}px`;
        el.style.height = `${h}px`;
        el.style.borderRadius = `${h / 2}px`;
        el.style.transform = `translate(${x}px, ${cy - h / 2}px)`;
    }

    function snap() {
        cancelAnimationFrame(raf);
        raf = 0;
        if (!measure()) return;
        left = tl; right = tr; vl = vr = vs = 0; scale = 1;
        placed = true;
        paint();
    }

    function frame(now) {
        const dt = Math.min((now - last) / 1000, 1 / 30);
        last = now;
        const cl = 2 * Math.sqrt(kl) * ZETA_EDGE;
        const cr = 2 * Math.sqrt(kr) * ZETA_EDGE;
        vl += ((tl - left) * kl - vl * cl) * dt; left += vl * dt;
        vr += ((tr - right) * kr - vr * cr) * dt; right += vr * dt;

        const stretch = Math.max(0.6, (right - left) / Math.max(1, tr - tl));
        const target = Math.min(1.12, stretch ** -0.35);
        const cs = 2 * Math.sqrt(K_SCALE) * ZETA_SCALE;
        vs += ((target - scale) * K_SCALE - vs * cs) * dt; scale += vs * dt;

        paint();
        const still = Math.abs(vl) < 0.5 && Math.abs(vr) < 0.5 && Math.abs(vs) < 0.005
            && Math.abs(tl - left) < 0.2 && Math.abs(tr - right) < 0.2 && Math.abs(1 - scale) < 0.002;
        if (still) { snap(); return; }
        raf = requestAnimationFrame(frame);
    }

    // 尺寸变化（首次排版、窗口缩放、字体载入）时对齐到目标
    const observer = new ResizeObserver(() => {
        if (raf) measure(); else snap();
    });
    observer.observe(track);

    return {
        el,
        /** 移到某一项。animate 为 false、尚未排版或系统要求减少动态效果时直接到位。 */
        moveTo(next, animate = true) {
            item = next;
            if (!animate || !placed || reduced() || !measure()) { snap(); return; }
            const toRight = tl + tr > left + right;
            kl = toRight ? K_TRAIL : K_LEAD;
            kr = toRight ? K_LEAD : K_TRAIL;
            if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
        },
        destroy() { cancelAnimationFrame(raf); observer.disconnect(); el.remove(); },
    };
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
