// 冒烟：扩展能加载、窗口能打开、各页截图。用法：node tests/ui/smoke.mjs [mobile]
import { launch, openTavern, openTestCharacter, openFolio, settle, shot, OUT } from './lib.mjs';

const mobile = process.argv.includes('mobile');
const tag = mobile ? 'm' : 'd';
const { browser, page, errors } = await launch({ mobile });
try {
    await openTavern(page);
    await openTestCharacter(page);
    await openFolio(page);
    await shot(page, `${tag}-01-home`);

    await page.click('.folio-top .folio-seg-item:nth-of-type(2)');
    await settle(page);
    await shot(page, `${tag}-02-settings`);
    await page.evaluate(() => { document.querySelector('.folio-body').scrollTop = 99999; });
    await page.waitForTimeout(200);
    await shot(page, `${tag}-03-settings-bottom`);

    await page.click('.folio-top .folio-seg-item:nth-of-type(1)');
    await settle(page);
    await page.click('.folio-foot .is-primary');
    await settle(page);
    await shot(page, `${tag}-04-step1`);
    for (let i = 2; i <= 6; i++) {
        await page.click('.folio-foot .is-primary');
        await settle(page);
        await shot(page, `${tag}-0${i + 3}-step${i}`);
    }
} finally {
    console.log(errors.length ? `错误:\n${errors.join('\n')}` : '无脚本错误');
    console.log('截图目录:', OUT);
    await browser.close();
}
