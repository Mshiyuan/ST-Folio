// 完整流程：设定列表、每个子页的输入与校验、标签、启用、重开、换聊天、中途启用、停用、设置页。
// 用法：node tests/ui/flow.mjs [mobile]   只输出失败项和结论。
import { launch, openTavern, openTestCharacter, openFolio, settle, shot } from './lib.mjs';

const mobile = process.argv.includes('mobile');
const tag = mobile ? 'm' : 'd';
const { browser, page, errors } = await launch({ mobile });
const fails = [];
const check = (name, ok, extra = '') => { if (!ok) fails.push(`${name} ${extra}`); };
const live = (sel) => page.locator(`.folio-page:last-child ${sel}`);
const text = (sel) => page.locator(sel).first().innerText();
const title = () => text('.folio-title');
const enter = async (name) => { await live('.folio-nav').filter({ hasText: name }).first().click(); await settle(page, 1300); };
const done = async () => { await page.click('.folio-foot .is-primary'); await settle(page, 1300); };
const back = async () => { await page.locator('.folio-head-side .folio-iconbtn').first().click(); await settle(page, 1300); };
const valueOf = (name) => live('.folio-nav').filter({ hasText: name }).first().locator('.folio-nav-value').innerText();
const rowByLabel = (label) => live('.folio-row').filter({ has: page.locator('.folio-row-title', { hasText: label }) }).first();
const errorText = () => live('.folio-message.is-error').first().innerText();
const folio = () => page.evaluate(() => structuredClone(SillyTavern.getContext().chatMetadata.folio ?? null));

try {
    await openTavern(page);
    await openTestCharacter(page);
    check('魔法棒入口不在首尾', await page.evaluate(() => {
        const menu = document.getElementById('extensionsMenu');
        const i = [...menu.children].findIndex((c) => c.id === 'folio_wand_container');
        return i > 0 && i < menu.children.length - 1;
    }));
    check('扩展设置页没有入口', (await page.locator('#folio_drawer').count()) === 0);
    await openFolio(page);
    check('未启用时直接显示设定列表', (await live('.folio-nav').count()) === 5 && (await text('.folio-foot .folio-btn')) === '启用');
    check('没有步骤条和拉伸指示器', (await page.locator('.folio-steps, .folio-ind').count()) === 0);
    await shot(page, `${tag}-10-home`);

    // 开场白：三条开场白加「由 AI 另写」
    await enter('开场白');
    check('进入开场白子页', (await title()) === '开场白');
    check('开场白数量', (await live('.folio-option').count()) === 4);
    await live('.folio-option').nth(1).click();
    check('开场白单选', (await live('.folio-option[aria-checked="true"]').count()) === 1);
    await done();
    check('回到列表并显示所选', (await title()) === '叙事环' && (await valueOf('开场白')) === '开场白 2', await valueOf('开场白'));

    // 楼层：删空、非法、弹性
    await enter('楼层');
    const target = rowByLabel('楼层数').locator('input');
    await target.fill('');
    await done();
    check('楼层数删空报错', (await title()) === '楼层' && (await errorText()).includes('正整数'));
    await shot(page, `${tag}-20-budget-error`);
    await target.fill('abc12');
    check('楼层数只收数字', (await target.inputValue()) === '12');
    check('改动后报错消失', (await live('.folio-message.is-error').count()) === 0);
    await target.fill('120');
    await rowByLabel('弹性结局').locator('.folio-switch').click();
    await page.waitForTimeout(900);
    const min = rowByLabel('最早结局楼').locator('input');
    const max = rowByLabel('最晚结局楼').locator('input');
    check('弹性默认上下限', (await min.inputValue()) === '108' && (await max.inputValue()) === '132', `${await min.inputValue()}-${await max.inputValue()}`);
    await min.fill('140');
    await back();
    check('返回键也校验：上下限颠倒', (await title()) === '楼层' && (await errorText()).includes('不能大于'));
    await min.fill('100');
    await target.fill('125');
    check('手填后改楼层数不覆盖上下限', (await min.inputValue()) === '100' && (await max.inputValue()) === '132');
    await target.fill('120');
    await shot(page, `${tag}-21-budget`);
    await done();
    check('列表显示楼层范围', (await valueOf('楼层')).includes('100–132 楼'), await valueOf('楼层'));

    // 结局：由谁决定、参考小说、收束、多结局
    await enter('结局');
    await live('.folio-seg-item').filter({ hasText: '自己写' }).click();
    await page.waitForTimeout(700);
    check('自己写时隐藏参考小说', (await live('.folio-group-title').filter({ hasText: '参考小说' }).isVisible()) === false);
    await done();
    check('自己写未填报错', (await errorText()).includes('需要填写结局'));
    await live('.folio-seg-item').filter({ hasText: '交给 AI' }).click();
    await page.waitForTimeout(700);
    await live('textarea').first().fill('带一点遗憾的结局。');
    await live('input[aria-label="参考小说书名"]').fill('一句顶一万句');
    check('没有「喜欢它的原因」', (await page.locator('[aria-label="喜欢它的原因"]').count()) === 0);
    await live('.folio-seg-item').filter({ hasText: '固定楼数' }).click();
    await page.waitForTimeout(900);
    await rowByLabel('收束楼数').locator('input').fill('100');
    await done();
    check('收束楼数过大报错', (await errorText()).includes('须小于最早结局楼'));
    await rowByLabel('收束楼数').locator('input').fill('6');
    await rowByLabel('多结局').locator('.folio-switch').click();
    await page.waitForTimeout(900);
    await live('.folio-seg-item').filter({ hasText: '指定数量' }).click();
    await page.waitForTimeout(900);
    await rowByLabel('结局数量').locator('input').fill('1');
    await done();
    check('结局数量过小报错', (await errorText()).includes('2 到 9'));
    await rowByLabel('结局数量').locator('input').fill('4');
    await shot(page, `${tag}-22-ending`);
    await done();
    check('列表显示结局方式和多结局', (await valueOf('结局')).includes('交给 AI，多结局'), await valueOf('结局'));

    // 风格标签：原处展开、点选、新增、搜索
    await enter('风格标签');
    const acc = (name) => live('.folio-acc').filter({ has: page.locator('.folio-acc-head', { hasText: name }) });
    await acc('基调与阅读感受').locator('.folio-acc-head').click();
    await settle(page, 1300);
    check('展开后仍在同一页', (await title()) === '风格标签');
    await acc('基调与阅读感受').locator('.folio-chip', { hasText: '治愈' }).first().click();
    await acc('基调与阅读感受').locator('.folio-chip', { hasText: '冷峻/克制' }).click();
    check('分类行显示已选数', (await acc('基调与阅读感受').locator('.folio-nav-value').innerText()).includes('已选 2'));
    check('展开后标题行出现新增按钮', await acc('基调与阅读感受').locator('.folio-acc-head .folio-acc-action').isVisible());
    check('未展开的分类不显示新增按钮', (await acc('作品定位').locator('.folio-acc-head .folio-acc-action').isVisible()) === false);
    await acc('基调与阅读感受').locator('.folio-acc-head .folio-acc-action').click();
    await page.waitForTimeout(900);
    await acc('基调与阅读感受').locator('input').fill('松弛');
    await acc('基调与阅读感受').locator('.folio-btn', { hasText: '添加' }).click();
    await page.waitForTimeout(900);
    check('新增标签已选中', (await acc('基调与阅读感受').locator('.folio-chip[aria-pressed="true"]', { hasText: '松弛' }).count()) === 1);
    check('已选汇总', (await live('.folio-group-title').filter({ hasText: '已选 3 个' }).count()) === 1);
    await shot(page, `${tag}-23-tag-open`);
    await acc('人物变化轨迹').locator('.folio-acc-head').click();
    await settle(page, 1300);
    await acc('人物变化轨迹').locator('.folio-option', { hasText: '释怀弧' }).first().click();
    await acc('基调与阅读感受').locator('.folio-acc-head').click();
    await settle(page, 900);
    check('收起后内容隐藏', (await acc('基调与阅读感受').locator('.folio-acc-panel').isVisible()) === false);
    await live('input[aria-label="搜索标签"]').fill('救赎');
    await page.waitForTimeout(400);
    check('搜索有结果', (await live('.folio-tag-results .folio-group').count()) >= 3);
    await live('input[aria-label="搜索标签"]').fill('');
    await page.waitForTimeout(400);
    check('清空搜索后展开状态保留', await acc('人物变化轨迹').locator('.folio-acc-panel').isVisible());
    await done();
    check('列表显示标签数', (await valueOf('风格标签')).includes('已选 4 个'), await valueOf('风格标签'));

    // 用户人设
    await enter('用户人设');
    const personaCount = await live('.folio-option').count();
    check('人设列表含「跟随酒馆当前人设」', personaCount >= 1 && (await live('.folio-option').first().innerText()).includes('跟随酒馆当前人设'));
    if (personaCount > 1) {
        await live('.folio-option').nth(1).click();
        const more = live('.folio-acc').nth(1).locator('.folio-acc-action.is-chevron');
        if (await more.count()) {
            await more.click();
            await settle(page, 1000);
            check('人设可展开完整描述', await live('.folio-acc').nth(1).locator('.folio-acc-panel').isVisible());
            check('展开不改变选中项', (await live('.folio-option[aria-checked="true"]').count()) === 1);
        }
    }
    await shot(page, `${tag}-24-persona`);
    await done();

    // 列表里的两个开关；未启用时不写入聊天
    check('RP 模式下不显示变化轨迹的对象', (await rowByLabel('人物变化轨迹').isVisible()) === false);
    await live('.folio-seg-item').filter({ hasText: '小说模式' }).click();
    await page.waitForTimeout(900);
    await rowByLabel('人物变化轨迹').locator('.folio-seg-item', { hasText: '用户' }).click();
    await rowByLabel('盲读').locator('.folio-switch').click();
    check('未启用时不写入聊天', (await folio()) === null);
    await shot(page, `${tag}-25-home-filled`);

    // 启用
    await done();
    const saved = await folio();
    check('已保存 status', saved?.status === 'setup', JSON.stringify(saved?.status));
    check('已保存楼层', saved?.config.budget.target === 120 && saved?.config.budget.min === 100 && saved?.config.budget.max === 132);
    check('已保存收束', saved?.config.converge.mode === 'fixed' && saved?.config.converge.floors === 6);
    check('已保存开场白', saved?.config.opening.mode === 'card' && saved?.config.opening.index === 1);
    check('已保存结局', saved?.config.ending.mode === 'ai' && saved?.config.ending.reference === '一句顶一万句');
    check('已保存标签', saved?.config.tags.length === 4, String(saved?.config.tags.length));
    check('已保存多结局', saved?.config.multi.enabled && saved?.config.multi.count === 4);
    check('已保存模式与盲读', saved?.config.userActs === true && saved?.config.arcTarget === 'user' && saved?.config.blind === true);
    check('已保存人设', personaCount > 1 ? Boolean(saved?.config.persona) : saved?.config.persona === '');
    check('新聊天起始楼为 0', saved?.startFloor === 0);
    check('启用后底部是停用', (await text('.folio-foot .folio-btn')) === '停用');
    await shot(page, `${tag}-26-home-enabled`);

    // 已启用：子页点完成即保存；列表里的开关即时保存
    await enter('楼层');
    await rowByLabel('楼层数').locator('input').fill('130');
    await done();
    check('已启用时完成即保存', (await folio())?.config.budget.target === 130);
    await rowByLabel('盲读').locator('.folio-switch').click();
    await page.waitForTimeout(600);
    check('已启用时开关即时保存', (await folio())?.config.blind === false);
    await live('.folio-seg-item').filter({ hasText: 'RP 模式' }).click();
    await page.waitForTimeout(900);
    const rp = await folio();
    check('切回 RP 模式后轨迹对象回到角色', rp?.config.userActs === false && rp?.config.arcTarget === 'char');

    // Esc 关闭；刷新后数据仍在
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog.folio-sheet', { state: 'detached' });
    const chatFile = await page.evaluate(() => SillyTavern.getContext().getCurrentChatId());
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.SillyTavern?.getContext && document.getElementById('folio_wand'), null, { timeout: 90000 });
    await openTestCharacter(page, { fresh: false });
    const reloaded = await folio();
    check('刷新后仍是同一聊天', (await page.evaluate(() => SillyTavern.getContext().getCurrentChatId())) === chatFile);
    check('刷新后数据仍在', reloaded?.config.budget.target === 130 && reloaded?.config.tags.length === 4);
    await openFolio(page);
    check('重开后列表带出已存的值', (await valueOf('楼层')).includes('100–132 楼') && (await valueOf('风格标签')).includes('已选 4 个'));
    await page.locator('.folio-head-side.is-end .folio-iconbtn').click();
    await page.waitForSelector('dialog.folio-sheet', { state: 'detached' });

    // 换一个新聊天：数据互不影响
    await page.evaluate(() => SillyTavern.getContext().executeSlashCommandsWithOptions('/newchat'));
    await page.waitForFunction(() => SillyTavern.getContext().chat.length === 1);
    await page.waitForTimeout(600);
    check('新聊天没有数据', (await folio()) === null);

    // 中途启用：先塞两条消息
    await page.evaluate(() => SillyTavern.getContext().executeSlashCommandsWithOptions('/send 你好 | /sendas name={{char}} 你来了。'));
    await page.waitForFunction(() => SillyTavern.getContext().chat.length === 3);
    await openFolio(page);
    check('中途启用时开场白显示沿用', (await valueOf('开场白')).includes('沿用现有聊天'));
    await enter('开场白');
    check('中途启用的说明', (await text('.folio-page:last-child .folio-message')).includes('已有 3 条消息'));
    await shot(page, `${tag}-30-midway`);
    await done();
    await done();
    const mid = await folio();
    check('中途启用的起始楼', mid?.startFloor === 3 && mid?.config.opening.mode === 'keep' && mid?.config.budget.target === 200, JSON.stringify([mid?.startFloor, mid?.config.opening.mode]));

    // 停用
    await page.locator('.folio-btn', { hasText: '停用' }).click();
    await settle(page, 1300);
    check('停用后 status', (await folio())?.status === 'off');
    check('停用后底部是启用', (await text('.folio-foot .folio-btn')) === '启用');

    // 设置页：分类，每项原处展开，改动即保存
    await page.locator('.folio-top .folio-seg-item', { hasText: '设置' }).click();
    await settle(page, 1500);
    const item = (name) => live('.folio-acc').filter({ has: page.locator('.folio-acc-head', { hasText: name }) });
    check('设置页按类别列出', (await live('.folio-acc').count()) === 5 && (await live('.folio-group-title').count()) >= 2);
    await shot(page, `${tag}-31-settings`);
    await item('规划用模型').locator('.folio-acc-head').click();
    await settle(page, 1200);
    check('展开后仍在设置页', (await title()) === '叙事环' && (await item('规划用模型').locator('.folio-acc-panel').isVisible()));
    check('规划用模型没有「同规划用」', (await item('规划用模型').locator('.folio-seg-item', { hasText: '同规划用' }).count()) === 0);
    await item('规划用模型').locator('.folio-seg-item', { hasText: '自填 API' }).click();
    await page.waitForTimeout(900);
    await item('规划用模型').locator('input[aria-label="模型"]').fill('test-model');
    await shot(page, `${tag}-32-settings-model`);
    const s1 = await page.evaluate(() => structuredClone(SillyTavern.getContext().extensionSettings.folio));
    check('设置已写入', s1.planner.mode === 'custom' && s1.planner.custom.model === 'test-model');
    check('标题行显示当前值', (await item('规划用模型').locator('.folio-acc-value').innerText()) === '自填 API');
    await item('规划用模型').locator('input[aria-label="模型"]').fill('');
    await item('规划用模型').locator('.folio-seg-item', { hasText: '跟随酒馆' }).click();
    await page.waitForTimeout(600);
    await item('规划用模型').locator('.folio-acc-head').click();
    await settle(page, 900);
    await item('检查用模型').locator('.folio-acc-head').click();
    await settle(page, 1200);
    check('检查用模型可选「同规划用」', (await item('检查用模型').locator('.folio-seg-item', { hasText: '同规划用' }).count()) === 1);
    await item('进度检查').locator('.folio-acc-head').click();
    await settle(page, 1200);
    await item('进度检查').locator('input[aria-label="检查间隔"]').fill('7');
    check('检查间隔已保存并显示', (await item('进度检查').locator('.folio-acc-value').innerText()) === '每 7 楼' && await page.evaluate(() => SillyTavern.getContext().extensionSettings.folio.checkInterval === 7));
    await item('进度检查').locator('input[aria-label="检查间隔"]').fill('5');
    check('没有「页面切换」设置', (await live('.folio-acc-head').filter({ hasText: '页面切换' }).count()) === 0);
    await page.evaluate(() => { SillyTavern.getContext().extensionSettings.folio.customTags = {}; SillyTavern.getContext().saveSettingsDebounced(); });
    await page.waitForTimeout(1500);

    // 点遮罩关闭
    if (!mobile) {
        await page.mouse.click(40, 400);
        await page.waitForSelector('dialog.folio-sheet', { state: 'detached', timeout: 3000 }).catch(() => fails.push('点遮罩未关闭'));
    }
} catch (err) {
    fails.push(`流程中断: ${err.message.split('\n')[0]}`);
    await shot(page, `${tag}-99-broken`).catch(() => {});
} finally {
    if (errors.length) console.log(`脚本错误:\n${errors.join('\n')}`);
    console.log(fails.length ? `失败 ${fails.length} 项:\n- ${fails.join('\n- ')}` : `流程通过（${mobile ? '手机' : '桌面'}尺寸）`);
    await browser.close();
}
