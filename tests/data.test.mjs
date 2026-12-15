// 数据层的纯逻辑测试。运行：node tests/data.test.mjs（只输出失败项）
import assert from 'node:assert/strict';
import { fillDefaults, defaultSettings } from '../src/settings.js';
import { readFileSync } from 'node:fs';
import { parseTags } from '../src/tags.js';
import { normalizeBudget, defaultChatState } from '../src/chatState.js';

let failed = 0;
function test(name, fn) {
    try { fn(); } catch (e) { failed++; console.log('失败:', name, '\n  ', e.message); }
}

test('空值得到完整默认设置', () => {
    assert.deepEqual(fillDefaults(undefined, defaultSettings()), defaultSettings());
    assert.deepEqual(fillDefaults(null, defaultSettings()), defaultSettings());
});

test('已有值不被覆盖，缺的字段补齐', () => {
    const saved = { checkInterval: 8, planner: { mode: 'custom' } };
    const out = fillDefaults(saved, defaultSettings());
    assert.equal(out.checkInterval, 8);
    assert.equal(out.planner.mode, 'custom');
    assert.equal(out.planner.custom.url, '');
    assert.equal(out.checker.mode, 'same');
    assert.equal(out.options.enabled, true);
});

test('false、0、空串算已有值', () => {
    const out = fillDefaults({ achievementSound: false, checkInterval: 0, options: { enabled: false } }, defaultSettings());
    assert.equal(out.achievementSound, false);
    assert.equal(out.checkInterval, 0);
    assert.equal(out.options.enabled, false);
});

test('数组按整体保留', () => {
    const st = defaultChatState();
    st.config.tags = [{ g: '基调', s: '', n: '治愈' }];
    const out = fillDefaults(st, defaultChatState());
    assert.deepEqual(out.config.tags, [{ g: '基调', s: '', n: '治愈' }]);
});

test('默认值之间互不共享引用', () => {
    const a = fillDefaults(null, defaultChatState());
    const b = fillDefaults(null, defaultChatState());
    a.config.tags.push('x');
    assert.equal(b.config.tags.length, 0);
});

test('预算：非弹性', () => {
    assert.deepEqual(normalizeBudget({ target: '200', flex: false }).budget, { target: 200, flex: false, min: 200, max: 200 });
});

test('预算：弹性上下限', () => {
    assert.deepEqual(normalizeBudget({ target: 200, flex: true, min: '180', max: '220' }).budget, { target: 200, flex: true, min: 180, max: 220 });
    assert.equal(normalizeBudget({ target: 200, flex: true, min: 220, max: 180 }).ok, false);
    assert.equal(normalizeBudget({ target: 200, flex: true, min: 200, max: 200 }).ok, true);
});

test('预算：非法输入', () => {
    for (const target of ['', 'abc', 0, -5, 1.5, null, undefined]) {
        assert.equal(normalizeBudget({ target, flex: false }).ok, false, String(target));
    }
    assert.equal(normalizeBudget({ target: 200, flex: true, min: '', max: 220 }).ok, false);
});

test('标签库解析', () => {
    const groups = parseTags(readFileSync(new URL('../data/tags.md', import.meta.url), 'utf8'));
    assert.equal(groups.length, 11);
    assert.equal(groups[0].name, '作品定位');
    assert.equal(groups[0].tags.length, 5);
    const arcs = groups[9];
    assert.equal(arcs.name, '人物变化轨迹');
    assert.deepEqual(arcs.tags[0], { name: '成长弧', desc: '能力或心智由不成熟走向成熟。', sub: '正向' });
    assert.ok(!arcs.tags.some((t) => t.name.startsWith('说明')));
    const ending = groups[10];
    assert.ok(ending.tags.some((t) => t.name === '治愈' && t.sub === '情绪与效果'));
    for (const g of groups) assert.ok(g.tags.every((t) => t.name), g.name);
});

const { MODULES, RELATION, defaultDraft, buildPrompt, parseModules, mergeModule, composePersona } = await import('../src/persona.js');
const { resolveSlot, slotProblem } = await import('../src/llm.js');

test('人设：默认关掉「与角色的关系」，其余模块开启', () => {
    const d = defaultDraft();
    assert.equal(d.modules.length, 13);
    assert.equal(d.modules.find((m) => m.name === RELATION).on, false);
    assert.equal(d.modules.filter((m) => m.on).length, 12);
    assert.equal(d.words, 1800);
});

test('人设：提示词带上材料，关系关闭时要求不提角色', () => {
    const d = defaultDraft();
    d.idea = '一个修表匠';
    d.modules.find((m) => m.name === '性格').text = '怕黑。';
    const world = { card: { name: '阿澈', description: '钟楼看守', personality: '', scenario: '' }, entries: [{ book: '雾港', title: '钟楼', content: '钟楼每夜敲十三下。' }] };
    const p = buildPrompt({ draft: d, world, targets: ['性格', '经历'], fixed: { 外貌: '左手缺一根小指。' } });
    assert.ok(p.system.includes('全文不提及角色卡中的角色'));
    assert.ok(p.system.includes('约 1800 字'));
    assert.ok(p.user.includes('钟楼每夜敲十三下。') && p.user.includes('阿澈') && p.user.includes('一个修表匠'));
    assert.ok(p.user.includes('<用户已写的内容>') && p.user.includes('怕黑。'));
    assert.ok(p.user.includes('<已定模块>') && p.user.includes('左手缺一根小指。'));
    const todo = p.user.split('<本次要写的模块>')[1];
    assert.ok(todo.includes('【性格】') && todo.includes('【经历】') && !todo.includes('【外貌】'));
    d.modules.find((m) => m.name === RELATION).on = true;
    assert.ok(!buildPrompt({ draft: d, world, targets: [RELATION] }).system.includes('全文不提及'));
});

test('人设：没有材料时写明未提供', () => {
    const p = buildPrompt({ draft: defaultDraft(), world: { card: null, entries: [] }, targets: ['外貌'] });
    assert.ok(p.user.includes('未提供'));
});

test('人设：按模块名拆分输出，容忍标题上的符号和同行正文', () => {
    const names = MODULES.map((m) => m.name);
    const out = parseModules('前言不要\n【基本信息】\n姓名：林。\n\n## **【外貌】**\n高。\n瘦。\n【性格】 话少。\n【不存在的模块】\n仍属性格。', names);
    assert.deepEqual(Object.keys(out), ['基本信息', '外貌', '性格']);
    assert.equal(out['基本信息'], '姓名：林。');
    assert.equal(out['外貌'], '高。\n瘦。');
    assert.ok(out['性格'].startsWith('话少。') && out['性格'].includes('仍属性格。'));
    assert.equal(parseModules('没有任何分段的一段话。', names), null);
});

test('人设：用户写的内容原样在前，「无」不追加', () => {
    assert.equal(mergeModule('怕黑。', '夜里不关灯。'), '怕黑。\n夜里不关灯。');
    assert.equal(mergeModule('怕黑。', '无'), '怕黑。');
    assert.equal(mergeModule('怕黑。', '（无补充）'), '怕黑。');
    assert.equal(mergeModule('', '夜里不关灯。'), '夜里不关灯。');
    assert.equal(composePersona({ 性格: '话少。', 基本信息: '林。', 外貌: ' ' }), '【基本信息】\n林。\n\n【性格】\n话少。');
});

test('模型槽位：检查用选「同规划用」时取规划用；缺项有提示', () => {
    const s = defaultSettings();
    s.planner.mode = 'custom';
    assert.equal(resolveSlot(s, 'checker'), s.planner);
    assert.ok(slotProblem(s.planner).includes('接口地址'));
    s.planner.custom.url = 'https://x/v1';
    assert.ok(slotProblem(s.planner).includes('模型名称'));
    s.checker.mode = 'profile';
    assert.equal(resolveSlot(s, 'checker'), s.checker);
    assert.ok(slotProblem(s.checker).includes('连接配置'));
    assert.equal(slotProblem(defaultSettings().planner), '');
});

if (failed) { console.log(`${failed} 项失败`); process.exit(1); }
console.log('数据层测试通过');
