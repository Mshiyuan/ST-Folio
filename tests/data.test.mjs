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
    assert.equal(out.checker.mode, 'current');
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

if (failed) { console.log(`${failed} 项失败`); process.exit(1); }
console.log('数据层测试通过');
