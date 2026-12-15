// 冒烟：扩展能加载、窗口能打开、各页截图。
// 用法：node tests/ui/smoke.mjs [mobile] [light]
// light：临时把页面上的主题变量换成一套浅色配色（只改这一次打开的页面，不动酒馆设置）。
import { launch, openTavern, openTestCharacter, openFolio, settle, shot, OUT } from './lib.mjs';

const mobile = process.argv.includes('mobile');
const light = process.argv.includes('light');
const tag = (mobile ? 'm' : 'd') + (light ? 'L' : '');
const { browser, page, errors } = await launch({ mobile });
const live = (sel) => page.locator(`.folio-page:last-child ${sel}`);
const enter = async (name) => { await live('.folio-nav').filter({ hasText: name }).first().click(); await settle(page); };
const back = async () => { await page.locator('.folio-head-side .folio-iconbtn').first().click(); await settle(page); };
try {
    await openTavern(page);
    if (light) {
        await page.evaluate(() => {
            const set = (k, v) => document.documentElement.style.setProperty(`--SmartTheme${k}`, v);
            set('BodyColor', 'rgba(52, 58, 64, 1)');
            set('BlurTintColor', 'rgba(244, 241, 234, 0.6)');
            set('QuoteColor', 'rgba(74, 124, 142, 1)');
        });
    }
    await openTestCharacter(page);
    await openFolio(page);
    await shot(page, `${tag}-01-home`);
    let n = 2;
    for (const name of ['开场白', '楼层', '结局', '风格标签', '用户人设']) {
        await enter(name);
        await shot(page, `${tag}-0${n++}-${name}`);
        await back();
    }
    await page.click('.folio-top .folio-seg-item:nth-of-type(2)');
    await settle(page);
    await shot(page, `${tag}-07-settings`);
    for (const name of ['检查用模型', '剧情选项', '完结']) {
        await page.locator('.folio-page:last-child .folio-acc-head').filter({ hasText: name }).click();
        await settle(page, 1000);
    }
    await shot(page, `${tag}-08-settings-open`);
    await page.evaluate(() => { document.querySelector('.folio-page:last-child').scrollTop = 99999; });
    await page.waitForTimeout(300);
    await shot(page, `${tag}-09-settings-bottom`);
} finally {
    console.log(errors.length ? `错误:\n${errors.join('\n')}` : '无脚本错误');
    console.log('截图目录:', OUT);
    await browser.close();
}
