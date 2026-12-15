// 冒烟：扩展能加载、窗口能打开、各页截图。
// 用法：node tests/ui/smoke.mjs [mobile] [light]
// light：临时把页面上的主题变量换成一套浅色配色（只改这一次打开的页面，不动酒馆设置），看换主题后的样子。
import { launch, openTavern, openTestCharacter, openFolio, settle, shot, OUT } from './lib.mjs';

const mobile = process.argv.includes('mobile');
const light = process.argv.includes('light');
const tag = (mobile ? 'm' : 'd') + (light ? 'L' : '');
const { browser, page, errors } = await launch({ mobile });
const step = async (n) => { await page.locator('.folio-step').nth(n - 1).click(); await settle(page); };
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

    await page.click('.folio-top .folio-seg-item:nth-of-type(2)');
    await settle(page);
    await shot(page, `${tag}-02-settings`);
    await page.evaluate(() => { document.querySelector('.folio-page').scrollTop = 99999; });
    await page.waitForTimeout(200);
    await shot(page, `${tag}-03-settings-bottom`);

    await page.click('.folio-top .folio-seg-item:nth-of-type(1)');
    await settle(page);
    await page.locator('.folio-foot .folio-btn', { hasText: '快速开始' }).click();
    await settle(page);
    await shot(page, `${tag}-04-quick`);
    await page.locator('.folio-head-side .folio-iconbtn').first().click();
    await settle(page);
    await page.locator('.folio-foot .folio-btn', { hasText: '详细设定' }).click();
    await settle(page);
    await shot(page, `${tag}-05-step1`);
    await step(2);
    await page.locator('.folio-row', { hasText: '弹性结局' }).locator('.folio-switch').click();
    await settle(page, 900);
    await shot(page, `${tag}-06-step2`);
    await step(3);
    await page.locator('.folio-acc-head', { hasText: '作品定位' }).click();
    await settle(page);
    await shot(page, `${tag}-07-step3-open`);
    await page.locator('.folio-acc .is-add').first().click();
    await settle(page, 900);
    await shot(page, `${tag}-08-step3-add`);
    await step(4);
    await shot(page, `${tag}-09-step4`);
    await step(5);
    await shot(page, `${tag}-10-step5`);
    await step(6);
    await shot(page, `${tag}-11-step6`);
} finally {
    console.log(errors.length ? `错误:\n${errors.join('\n')}` : '无脚本错误');
    console.log('截图目录:', OUT);
    await browser.close();
}
