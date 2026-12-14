// 逐帧抓窗口打开、换步、关闭的画面，并记录面板的 transform / opacity 随时间的变化。
// 用法：node tests/ui/motion.mjs [mobile]
import { launch, openTavern, openTestCharacter, settle, shot } from './lib.mjs';

const mobile = process.argv.includes('mobile');
const tag = mobile ? 'm' : 'd';
const { browser, page, errors } = await launch({ mobile });

async function sample(label, selector, trigger, ms, frames) {
    await page.evaluate(({ selector, ms }) => {
        window.__folioSamples = [];
        const t0 = performance.now();
        const tick = () => {
            const el = document.querySelector(selector);
            const t = Math.round(performance.now() - t0);
            if (el) {
                const s = getComputedStyle(el);
                const m = s.transform === 'none' ? [1, 0, 0, 1, 0, 0] : s.transform.match(/-?[\d.]+/g).map(Number);
                window.__folioSamples.push([t, Number(m[0].toFixed(4)), Number((m[5] ?? 0).toFixed(1)), Number(Number(s.opacity).toFixed(3))]);
            } else {
                window.__folioSamples.push([t, null]);
            }
            if (t < ms) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }, { selector, ms });
    await trigger();
    for (const at of frames) {
        await page.waitForTimeout(at.wait);
        await shot(page, `${tag}-motion-${label}-${at.name}`);
    }
    await page.waitForTimeout(300);
    const samples = await page.evaluate(() => window.__folioSamples);
    const scales = samples.filter((s) => s[1] !== null).map((s) => s[1]);
    const maxScale = Math.max(...scales);
    // 过冲之后是否又明显回弹到 1 以下（来回晃）
    const peak = scales.indexOf(maxScale);
    const minAfter = Math.min(...scales.slice(peak));
    const pick = samples.filter((_, i) => i % Math.max(1, Math.floor(samples.length / 14)) === 0);
    console.log(`\n[${label}] 采样 ${samples.length} 帧，最大缩放 ${maxScale}，过冲后最小 ${minAfter}`);
    console.log('  t(ms) scale translateY opacity');
    for (const s of pick) console.log('  ' + s.join('\t'));
    const gaps = samples.slice(1).map((s, i) => s[0] - samples[i][0]);
    console.log(`  最长帧间隔 ${Math.max(...gaps)}ms`);
}

try {
    await openTavern(page);
    await openTestCharacter(page);
    await sample('open', '.folio-panel', () => page.evaluate(() => document.getElementById('folio_wand').click()), 1000,
        [{ name: '080', wait: 80 }, { name: '200', wait: 120 }, { name: '400', wait: 200 }, { name: '900', wait: 500 }]);
    await settle(page, 600);
    await sample('step', '.folio-body > .folio-enter', () => page.click('.folio-foot .is-primary'), 1300,
        [{ name: '120', wait: 120 }, { name: '300', wait: 180 }, { name: '500', wait: 200 }, { name: '1200', wait: 700 }]);
    await settle(page, 600);
    await sample('close', '.folio-panel', () => page.keyboard.press('Escape'), 320,
        [{ name: '080', wait: 80 }, { name: '180', wait: 100 }]);
} finally {
    if (errors.length) console.log(`脚本错误:\n${errors.join('\n')}`);
    await browser.close();
}
