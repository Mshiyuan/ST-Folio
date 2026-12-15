// 用户人设生成的流程，用模拟回复（不发真实请求）。用法：node tests/ui/persona.mjs [mobile]
// 测试会新建一个人设，结束时删除。
import { launch, openTavern, openTestCharacter, openFolio, settle, shot } from './lib.mjs';

const mobile = process.argv.includes('mobile');
const tag = mobile ? 'm' : 'd';
const { browser, page, errors } = await launch({ mobile });
const fails = [];
const check = (name, ok, extra = '') => { if (!ok) fails.push(`${name} ${extra}`); };
const live = (sel) => page.locator(`.folio-page:last-child ${sel}`);
const title = () => page.locator('.folio-title').first().innerText();
const item = (name) => live('.folio-acc').filter({ has: page.locator('.folio-acc-head', { hasText: name }) });
const area = (name) => live(`textarea[aria-label="${name}"]`);
const foot = (name) => page.locator('.folio-foot .folio-btn', { hasText: name });
const calls = () => page.evaluate(() => window.__folioCalls);
const NAME = 'Folio测试人设';

try {
    await openTavern(page);
    await openTestCharacter(page);
    // 模拟回复：按请求里「本次要写的模块」逐个返回，正文带上第几次请求
    await page.evaluate(() => {
        window.__folioCalls = [];
        window.__folioFail = false;
        window.__folioMock = ({ slot, system, user }) => {
            if (window.__folioFail) throw new Error('模拟的网络错误');
            window.__folioCalls.push({ slot, system, user });
            const names = [...user.split('<本次要写的模块>')[1].matchAll(/【(.+?)】范围/g)].map((m) => m[1]);
            return names.map((n) => `【${n}】\n${n}的内容 v${window.__folioCalls.length}`).join('\n\n');
        };
    });
    await openFolio(page);
    await page.locator('.folio-top .folio-seg-item', { hasText: '设置' }).click();
    await settle(page, 1300);
    await live('.folio-nav').filter({ hasText: '生成用户人设' }).click();
    await settle(page, 1500);
    check('从设置的工具进入生成器', (await title()) === '生成用户人设');
    check('模块共 13 个', (await live('.folio-group').filter({ hasText: '模块' }).first().locator('.folio-acc').count()) === 13);
    check('与角色的关系默认不写', (await item('与角色的关系').locator('.folio-acc-value').innerText()) === '不写');
    await shot(page, `${tag}-40-persona-form`);

    await area('想法').fill('一个在旧城区修表的人。');
    await item('性格').locator('.folio-acc-head').click();
    await settle(page, 1000);
    await area('自己写的内容：性格').fill('怕黑。');
    check('填写后标题行显示已填写', (await item('性格').locator('.folio-acc-value').innerText()) === '已填写');
    await item('性格').locator('.folio-acc-head').click();
    await settle(page, 700);
    await item('饮食习惯').locator('.folio-acc-head').click();
    await settle(page, 1000);
    await item('饮食习惯').locator('.folio-switch').click();
    check('关掉的模块显示不写', (await item('饮食习惯').locator('.folio-acc-value').innerText()) === '不写');
    await live('.folio-seg-item').filter({ hasText: '自定义' }).click();
    await page.waitForTimeout(600);
    await live('input[aria-label="自定义字数"]').fill('50');
    await foot('生成').click();
    await page.waitForTimeout(600);
    check('字数过小报错', (await live('.folio-message.is-error').innerText()).includes('100 到 10000'));
    await live('.folio-seg-item').filter({ hasText: /^800$/ }).click();

    // 请求失败：留在填写页并报错
    await page.evaluate(() => { window.__folioFail = true; });
    await foot('生成').click();
    await page.waitForTimeout(800);
    check('请求失败时报错并留在填写页', (await title()) === '生成用户人设' && (await live('.folio-message.is-error').innerText()).includes('模拟的网络错误'));
    await page.evaluate(() => { window.__folioFail = false; });

    await foot('生成').click();
    await settle(page, 1500);
    check('生成后进入草稿页', (await title()) === '人设草稿');
    const c1 = (await calls())[0];
    check('用规划用模型', c1.slot === 'planner');
    check('提示词：关系关闭时不提角色', c1.system.includes('全文不提及角色卡中的角色') && c1.system.includes('约 800 字'));
    check('提示词：带上角色卡和想法', c1.user.includes('Folio测试角色') && c1.user.includes('一个在旧城区修表的人。') && c1.user.includes('怕黑。'));
    check('提示词：不含关掉的模块', !c1.user.split('<本次要写的模块>')[1].includes('饮食习惯') && !c1.user.split('<本次要写的模块>')[1].includes('与角色的关系'));
    check('草稿有 11 个模块', (await live('.folio-module-actions').count()) === 11);
    check('用户写的内容原样在前', (await area('性格').inputValue()) === '怕黑。\n性格的内容 v1', await area('性格').inputValue());
    await shot(page, `${tag}-41-persona-draft`);

    // 锁定外貌，重写未锁定的
    await live('.folio-group').filter({ has: page.locator('.folio-group-title', { hasText: /^外貌$/ }) }).locator('.folio-switch').click();
    await foot('重写未锁定的').click();
    await settle(page, 1000);
    check('锁定的模块不变', (await area('外貌').inputValue()) === '外貌的内容 v1');
    check('未锁定的模块已重写', (await area('经历').inputValue()) === '经历的内容 v2');
    const c2 = (await calls())[1];
    check('锁定的模块作为已定内容传给模型', c2.user.includes('<已定模块>') && c2.user.includes('外貌的内容 v1') && !c2.user.split('<本次要写的模块>')[1].includes('【外貌】'));

    // 单独重写一个模块；手改一个模块
    await live('.folio-group').filter({ has: page.locator('.folio-group-title', { hasText: /^经历$/ }) }).locator('.folio-btn', { hasText: '重写' }).click();
    await settle(page, 1000);
    check('单独重写只改这一个', (await area('经历').inputValue()) === '经历的内容 v3' && (await area('底线').inputValue()) === '底线的内容 v2');
    await area('底线').fill('不对孩子撒谎。');

    // 保存
    await foot('存为新人设').click();
    await page.waitForTimeout(600);
    check('未填名称报错', (await live('.folio-message.is-error').innerText()).includes('人设名称'));
    await live('input[aria-label="人设名称"]').fill(NAME);
    await foot('存为新人设').click();
    await settle(page, 2000);
    const saved = await page.evaluate((name) => {
        const pu = SillyTavern.getContext().powerUserSettings;
        const id = Object.keys(pu.personas).find((k) => pu.personas[k] === name);
        return id ? { id, description: pu.persona_descriptions[id]?.description || '' } : null;
    }, NAME);
    check('已存为酒馆的新人设', Boolean(saved));
    check('人设正文按模块拼好', saved?.description.includes('【基本信息】') && saved?.description.includes('不对孩子撒谎。') && saved?.description.includes('怕黑。\n性格的内容') && !saved?.description.includes('饮食习惯'));
    check('保存后有结果说明', (await live('.folio-message').innerText()).includes(NAME));
    await shot(page, `${tag}-42-persona-saved`);
    await foot('完成').click();
    await settle(page, 1300);

    // 从「本聊天 → 用户人设」进入；新人设出现在列表里
    await page.locator('.folio-top .folio-seg-item', { hasText: '本聊天' }).click();
    await settle(page, 1300);
    await live('.folio-nav').filter({ hasText: '用户人设' }).click();
    await settle(page, 1300);
    check('新人设出现在人设列表', (await live('.folio-option').filter({ hasText: NAME }).count()) === 1);
    await live('.folio-nav').filter({ hasText: '生成新人设' }).click();
    await settle(page, 1500);
    check('从用户人设页进入生成器，内容已清空', (await title()) === '生成用户人设' && (await area('想法').inputValue()) === '');
    await page.locator('.folio-head-side .folio-iconbtn').first().click();
    await settle(page, 1300);
    check('返回到用户人设页', (await title()) === '用户人设');
} catch (err) {
    fails.push(`流程中断: ${err.message.split('\n')[0]}`);
    await shot(page, `${tag}-98-broken`).catch(() => {});
} finally {
    // 删除测试建的人设和头像
    await page.evaluate(async (name) => {
        const ctx = SillyTavern.getContext();
        const pu = ctx.powerUserSettings;
        for (const id of Object.keys(pu.personas).filter((k) => pu.personas[k] === name)) {
            delete pu.personas[id];
            delete pu.persona_descriptions[id];
            await fetch('/api/avatars/delete', { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify({ avatar: id }) });
        }
        ctx.saveSettingsDebounced();
    }, NAME).catch(() => {});
    await page.waitForTimeout(1500);
    if (errors.length) console.log(`脚本错误:\n${errors.join('\n')}`);
    console.log(fails.length ? `失败 ${fails.length} 项:\n- ${fails.join('\n- ')}` : `人设生成流程通过（${mobile ? '手机' : '桌面'}尺寸）`);
    await browser.close();
}
