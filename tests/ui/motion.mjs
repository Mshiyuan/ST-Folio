// 逐帧记录动效的数值，并在过程中截几帧画面。用法：node tests/ui/motion.mjs [mobile]
// 记录的是每一帧里目标元素的位置（相对窗口面板）、宽高和不透明度。
import { launch, openTavern, openTestCharacter, settle, shot } from './lib.mjs';

const mobile = process.argv.includes('mobile');
const tag = mobile ? 'm' : 'd';
const { browser, page, errors } = await launch({ mobile });

/** pick: 在页面里运行、返回要观察的元素的函数体（字符串）。 */
async function sample(label, pick, trigger, ms, frames = []) {
    await page.evaluate(({ pick, ms }) => {
        window.__folioSamples = [];
        const find = new Function(`return (${pick})();`);
        const t0 = performance.now();
        const tick = () => {
            const el = find();
            const t = Math.round(performance.now() - t0);
            const panel = document.querySelector('.folio-panel')?.getBoundingClientRect();
            if (el) {
                const r = el.getBoundingClientRect();
                const round = (v) => Number(v.toFixed(1));
                window.__folioSamples.push([t, round(r.left - (panel?.left || 0)), round(r.top - (panel?.top || 0)), round(r.width), round(r.height), Number(Number(getComputedStyle(el).opacity).toFixed(2))]);
            } else {
                window.__folioSamples.push([t, null]);
            }
            if (t < ms) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }, { pick, ms });
    await trigger();
    for (const at of frames) {
        await page.waitForTimeout(at.wait);
        await shot(page, `${tag}-motion-${label}-${at.name}`);
    }
    await page.waitForFunction((ms) => (window.__folioSamples.at(-1)?.[0] ?? 0) >= ms, ms, { timeout: ms + 5000 }).catch(() => {});
    const samples = (await page.evaluate(() => window.__folioSamples)).filter((s) => s[1] !== null);
    const col = (i) => samples.map((s) => s[i]);
    const range = (i) => `${Math.min(...col(i))}–${Math.max(...col(i))}`;
    const gaps = samples.slice(1).map((s, i) => s[0] - samples[i][0]);
    console.log(`\n[${label}] ${samples.length} 帧；x ${range(1)}，y ${range(2)}，宽 ${range(3)}，高 ${range(4)}，不透明度 ${range(5)}；最长帧间隔 ${Math.max(...gaps)}ms`);
    console.log('  最终值  x ' + samples.at(-1).slice(1).join('  '));
    const every = Math.max(1, Math.floor(samples.length / 12));
    console.log('  t(ms)\tx\ty\t宽\t高\t不透明度');
    for (const s of samples.filter((_, i) => i % every === 0)) console.log('  ' + s.join('\t'));
    return samples;
}

try {
    await openTavern(page);
    await openTestCharacter(page);
    await sample('open', `() => document.querySelector('.folio-panel')`, () => page.evaluate(() => document.getElementById('folio_wand').click()), 1000,
        [{ name: '080', wait: 80 }, { name: '250', wait: 170 }]);
    await settle(page, 600);

    // 标签栏指示器：本聊天 → 设置
    await sample('tab-indicator', `() => document.querySelector('.folio-top .folio-ind')`, () => page.click('.folio-top .folio-seg-item:nth-of-type(2)'), 1100,
        [{ name: '060', wait: 60 }, { name: '120', wait: 60 }, { name: '200', wait: 80 }, { name: '350', wait: 150 }]);
    await settle(page, 600);
    // 页面滑动：设置 → 本聊天，观察新页
    await sample('page-slide', `() => [...document.querySelectorAll('.folio-page')].at(-1)`, () => page.click('.folio-top .folio-seg-item:nth-of-type(1)'), 1000,
        [{ name: '060', wait: 60 }, { name: '140', wait: 80 }, { name: '260', wait: 120 }]);
    await settle(page, 600);

    await page.locator('.folio-foot .folio-btn', { hasText: '详细设定' }).click();
    await settle(page, 1300);
    // 步骤条指示器：第 1 步 → 第 5 步
    await sample('step-indicator', `() => document.querySelector('.folio-steps .folio-ind')`, () => page.locator('.folio-step').nth(4).click(), 1100,
        [{ name: '080', wait: 80 }, { name: '180', wait: 100 }, { name: '320', wait: 140 }]);
    await settle(page, 600);
    await page.locator('.folio-step').nth(2).click();
    await settle(page, 1300);
    // 展开：后面的那一行让位
    await sample('expand', `() => document.querySelectorAll('.folio-acc')[1]`, () => page.locator('.folio-acc-head').first().click(), 1000,
        [{ name: '060', wait: 60 }, { name: '160', wait: 100 }, { name: '300', wait: 140 }]);
    await settle(page, 400);
    await sample('collapse', `() => document.querySelectorAll('.folio-acc')[1]`, () => page.locator('.folio-acc-head').first().click(), 400,
        [{ name: '080', wait: 80 }, { name: '180', wait: 100 }]);
    await settle(page, 400);
    await sample('close', `() => document.querySelector('.folio-panel')`, () => page.keyboard.press('Escape'), 320);
} finally {
    if (errors.length) console.log(`脚本错误:\n${errors.join('\n')}`);
    await browser.close();
}
