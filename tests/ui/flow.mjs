// 完整流程：向导每一步的输入与校验、标签、保存、重开、换聊天、中途启用、停用。
// 用法：node tests/ui/flow.mjs [mobile]   只输出失败项和结论。
import { launch, openTavern, openTestCharacter, openFolio, settle, shot } from './lib.mjs';

const mobile = process.argv.includes('mobile');
const tag = mobile ? 'm' : 'd';
const { browser, page, errors } = await launch({ mobile });
const fails = [];
const check = (name, ok, extra = '') => { if (!ok) fails.push(`${name} ${extra}`); };
const text = (sel) => page.locator(sel).first().innerText();
const next = async () => { await page.click('.folio-foot .is-primary'); await settle(page, 1300); };
const folio = () => page.evaluate(() => structuredClone(SillyTavern.getContext().chatMetadata.folio ?? null));
const start = async () => { await page.locator('.folio-foot .folio-btn', { hasText: /详细设定|修改设定/ }).click(); await settle(page, 1300); };
const stepTo = async (n) => { await page.locator('.folio-step').nth(n - 1).click(); await settle(page, 1300); };
const rowByLabel = (label) => page.locator('.folio-row', { has: page.locator('.folio-row-title', { hasText: label }) }).first();

try {
    await openTavern(page);
    await openTestCharacter(page);
    await openFolio(page);
    check('首页空状态', (await text('.folio-empty-title')) === '本聊天未启用');
    check('魔法棒菜单里排第一', await page.evaluate(() => document.getElementById('extensionsMenu').firstElementChild.id === 'folio_wand_container'));
    check('扩展设置页不再有入口', (await page.locator('#folio_drawer').count()) === 0);
    await start();

    // 1 开场白：三条开场白加「由 AI 另写」
    check('开场白数量', (await page.locator('.folio-option').count()) === 4);
    await page.locator('.folio-option').nth(1).click();
    check('开场白单选', (await page.locator('.folio-option[aria-checked="true"]').count()) === 1);
    await next();

    // 2 楼层：删空、非法、弹性
    const target = rowByLabel('楼层数').locator('input');
    await target.fill('');
    await next();
    check('楼层数删空报错', (await text('.folio-message.is-error')).includes('正整数'));
    await shot(page, `${tag}-20-budget-error`);
    await target.fill('abc12');
    check('楼层数只收数字', (await target.inputValue()) === '12');
    await target.fill('120');
    await rowByLabel('弹性结局').locator('.folio-switch').click();
    await page.waitForTimeout(900);
    const min = rowByLabel('最早结局楼').locator('input');
    const max = rowByLabel('最晚结局楼').locator('input');
    check('弹性默认上下限', (await min.inputValue()) === '108' && (await max.inputValue()) === '132', `${await min.inputValue()}-${await max.inputValue()}`);
    await min.fill('140');
    await next();
    check('上下限颠倒报错', (await text('.folio-message.is-error')).includes('不能大于'));
    await rowByLabel('最早结局楼').locator('input').fill('100');
    await page.locator('.folio-seg-item', { hasText: '固定楼数' }).click();
    await page.waitForTimeout(900);
    await rowByLabel('收束楼数').locator('input').fill('6');
    await shot(page, `${tag}-21-budget-filled`);
    await next();

    // 3 风格标签：原处展开、点选、新增、搜索
    check('到了风格标签步', (await text('.folio-title')) === '风格标签');
    const acc = (name) => page.locator('.folio-acc', { has: page.locator('.folio-acc-head', { hasText: name }) });
    await acc('基调与阅读感受').locator('.folio-acc-head').click();
    await settle(page, 1300);
    check('展开后仍在同一页', (await text('.folio-title')) === '风格标签');
    await acc('基调与阅读感受').locator('.folio-chip', { hasText: '治愈' }).first().click();
    await acc('基调与阅读感受').locator('.folio-chip', { hasText: '冷峻/克制' }).click();
    check('分类行显示已选数', (await acc('基调与阅读感受').locator('.folio-nav-value').innerText()).includes('已选 2'));
    await shot(page, `${tag}-23-tag-open`);
    check('新增按钮在展开内容最上面', await acc('基调与阅读感受').locator('.folio-acc-panel > *').first().locator('.is-add').count() === 1);
    await acc('基调与阅读感受').locator('.is-add').click();
    await page.waitForTimeout(900);
    await acc('基调与阅读感受').locator('input').fill('松弛');
    await acc('基调与阅读感受').locator('.folio-btn', { hasText: '添加' }).click();
    await page.waitForTimeout(900);
    check('新增标签已选中', (await acc('基调与阅读感受').locator('.folio-chip[aria-pressed="true"]', { hasText: '松弛' }).count()) === 1);
    check('已选汇总', (await page.locator('.folio-group-title', { hasText: '已选 3 个' }).count()) === 1);
    await acc('人物变化轨迹').locator('.folio-acc-head').click();
    await settle(page, 1300);
    await acc('人物变化轨迹').locator('.folio-option', { hasText: '释怀弧' }).first().click();
    await shot(page, `${tag}-24-tag-arcs`);
    await acc('基调与阅读感受').locator('.folio-acc-head').click();
    await settle(page, 900);
    check('收起后内容隐藏', (await acc('基调与阅读感受').locator('.folio-acc-panel').isVisible()) === false);
    await page.locator('input[aria-label="搜索标签"]').fill('救赎');
    await page.waitForTimeout(400);
    check('搜索有结果', (await page.locator('.folio-tag-results .folio-group').count()) >= 3);
    await shot(page, `${tag}-25-tag-search`);
    await page.locator('input[aria-label="搜索标签"]').fill('');
    await page.waitForTimeout(400);
    check('清空搜索回到总览', await acc('作品定位').isVisible());
    check('清空搜索后展开状态保留', await acc('人物变化轨迹').locator('.folio-acc-panel').isVisible());
    await shot(page, `${tag}-26-tag-overview`);
    await next();

    // 4 结局
    check('到了结局步', (await text('.folio-title')) === '结局');
    await page.locator('.folio-seg-item', { hasText: '自己写' }).click();
    await page.waitForTimeout(700);
    check('自己写时隐藏参考小说', (await page.locator('.folio-group-title', { hasText: '参考小说' }).isVisible()) === false);
    await next();
    check('自己写未填报错', (await text('.folio-message.is-error')).includes('需要填写结局'));
    await page.locator('.folio-seg-item', { hasText: '交给 AI' }).click();
    await page.waitForTimeout(700);
    await page.locator('dialog.folio-sheet textarea').first().fill('希望是带一点遗憾的结局。');
    check('改动后报错消失', (await page.locator('.folio-message.is-error').count()) === 0);
    await page.locator('input[aria-label="参考小说书名"]').fill('一句顶一万句');
    check('不再有「喜欢它的原因」', (await page.locator('[aria-label="喜欢它的原因"]').count()) === 0);
    await shot(page, `${tag}-22-ending`);
    await next();

    // 5 模式
    await rowByLabel('多结局模式').locator('.folio-switch').click();
    await page.waitForTimeout(900);
    await page.locator('.folio-seg-item', { hasText: '指定数量' }).click();
    await page.waitForTimeout(900);
    await rowByLabel('结局数量').locator('input').fill('1');
    await next();
    check('结局数量过小报错', (await text('.folio-message.is-error')).includes('2 到 9'));
    await rowByLabel('结局数量').locator('input').fill('4');
    await rowByLabel('盲读模式').locator('.folio-switch').click();
    await shot(page, `${tag}-27-mode`);
    await next();

    // 步骤条：点短横线直接跳转；往后跳时校验当前步
    await stepTo(2);
    check('步骤条跳到第 2 步', (await text('.folio-title')) === '楼层');
    check('跳回后数据仍在', (await rowByLabel('楼层数').locator('input').inputValue()) === '120');
    await rowByLabel('楼层数').locator('input').fill('');
    await stepTo(6);
    check('当前步有错时不能往后跳', (await text('.folio-title')) === '楼层' && (await page.locator('.folio-message.is-error').count()) === 1);
    await rowByLabel('楼层数').locator('input').fill('120');
    await stepTo(6);

    // 6 确认并保存
    check('到了确认步', (await text('.folio-title')) === '确认');
    await shot(page, `${tag}-28-confirm`);
    await next();
    const saved = await folio();
    check('已保存 status', saved?.status === 'setup', JSON.stringify(saved?.status));
    check('已保存楼层', saved?.config.budget.target === 120 && saved?.config.budget.min === 100 && saved?.config.budget.max === 132);
    check('已保存收束', saved?.config.converge.mode === 'fixed' && saved?.config.converge.floors === 6);
    check('已保存开场白', saved?.config.opening.mode === 'card' && saved?.config.opening.index === 1);
    check('已保存标签', saved?.config.tags.length === 4, String(saved?.config.tags.length));
    check('已保存多结局', saved?.config.multi.enabled && saved?.config.multi.count === 4);
    check('已保存盲读', saved?.config.blind === true);
    check('新聊天起始楼为 0', saved?.startFloor === 0);
    check('首页显示设定', (await page.locator('.folio-group-title', { hasText: '本聊天的设定' }).count()) === 1);
    await shot(page, `${tag}-29-home-saved`);

    // Esc 关闭；刷新后数据仍在
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog.folio-sheet', { state: 'detached' });
    const chatFile = await page.evaluate(() => SillyTavern.getContext().getCurrentChatId());
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.SillyTavern?.getContext && document.getElementById('folio_wand'), null, { timeout: 90000 });
    await openTestCharacter(page, { fresh: false });
    const sameChat = await page.evaluate(() => SillyTavern.getContext().getCurrentChatId());
    const reloaded = await folio();
    check('刷新后仍是同一聊天', sameChat === chatFile, `${sameChat} / ${chatFile}`);
    check('刷新后数据仍在', reloaded?.config.budget.target === 120 && reloaded?.config.tags.length === 4);

    // 修改设定：草稿带出已存的值
    await openFolio(page);
    await start();
    await next();
    check('修改时带出楼层数', (await rowByLabel('楼层数').locator('input').inputValue()) === '120');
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
    await start();
    check('中途启用的提示', (await text('.folio-message')).includes('已有 3 条消息'));
    await shot(page, `${tag}-30-midway`);
    for (let i = 0; i < 5; i++) await next();
    await next();
    const mid = await folio();
    check('中途启用的起始楼', mid?.startFloor === 3 && mid?.config.opening.mode === 'keep', JSON.stringify([mid?.startFloor, mid?.config.opening.mode]));

    // 停用
    await page.locator('.folio-btn', { hasText: '停用' }).click();
    await settle(page, 1300);
    check('停用后 status', (await folio())?.status === 'off');
    check('停用后回到空状态', (await text('.folio-empty-title')) === '本聊天未启用');

    // 快速开始：只填楼层数
    await page.locator('.folio-foot .folio-btn', { hasText: '快速开始' }).click();
    await settle(page, 1300);
    const quick = rowByLabel('楼层数').locator('input');
    await quick.fill('');
    await next();
    check('快速开始删空报错', (await text('.folio-message.is-error')).includes('正整数'));
    await quick.fill('80');
    check('快速开始改动后报错消失', (await page.locator('.folio-message.is-error').count()) === 0);
    await shot(page, `${tag}-32-quick`);
    await next();
    const q = await folio();
    check('快速开始已保存', q?.status === 'setup' && q?.config.budget.target === 80 && q?.config.ending.mode === 'ai' && q?.config.opening.mode === 'keep', JSON.stringify([q?.status, q?.config.budget.target, q?.config.opening.mode]));
    await page.locator('.folio-btn', { hasText: '停用' }).click();
    await settle(page, 1300);

    // 设置页：改动即保存
    await page.locator('.folio-top .folio-seg-item', { hasText: '设置' }).click();
    await settle(page, 1500);
    await page.locator('.folio-group', { hasText: '规划用模型' }).locator('.folio-seg-item', { hasText: '自填 API' }).click();
    await page.waitForTimeout(900);
    await page.locator('.folio-group', { hasText: '规划用模型' }).locator('input[aria-label="模型"]').fill('test-model');
    await shot(page, `${tag}-31-settings-custom`);
    await page.locator('.folio-seg-item', { hasText: '依次弹入' }).click();
    await page.waitForTimeout(600);
    check('页面切换方式已保存', await page.evaluate(() => SillyTavern.getContext().extensionSettings.folio.ui.pageMotion === 'spring'));
    await page.locator('.folio-top .folio-seg-item', { hasText: '本聊天' }).click();
    await settle(page, 1500);
    check('依次弹入方式下能切页', (await text('.folio-empty-title')) === '本聊天未启用');
    await page.locator('.folio-top .folio-seg-item', { hasText: '设置' }).click();
    await settle(page, 1500);
    await page.locator('.folio-seg-item', { hasText: '平滑滑动' }).click();
    await page.waitForTimeout(600);
    const s1 = await page.evaluate(() => structuredClone(SillyTavern.getContext().extensionSettings.folio));
    check('设置已写入', s1.planner.mode === 'custom' && s1.planner.custom.model === 'test-model');
    // 还原设置
    await page.locator('.folio-group', { hasText: '规划用模型' }).locator('input[aria-label="模型"]').fill('');
    await page.locator('.folio-group', { hasText: '规划用模型' }).locator('.folio-seg-item', { hasText: '跟随酒馆' }).click();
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
