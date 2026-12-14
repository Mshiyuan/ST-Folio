// 把一份聊天设定整理成「项目 / 内容」的列表，用于确认页和首页。

const ENDING_MODE = { user: '自己写', discuss: '和 AI 商量', ai: '交给 AI' };

/** @returns {{ label: string, value: string }[]} */
export function summarize(config, { greetingCount = 0 } = {}) {
    const items = [];
    const { opening, budget, converge, ending, tags, multi } = config;

    if (opening.mode === 'keep') items.push({ label: '开场白', value: '沿用现有聊天，此前楼层作为前言' });
    else if (opening.mode === 'ai') items.push({ label: '开场白', value: '由 AI 另写' });
    else items.push({ label: '开场白', value: greetingCount > 1 ? `角色卡开场白 ${opening.index + 1}` : '角色卡开场白' });

    items.push({
        label: '楼层',
        value: budget.flex ? `${budget.target} 楼，结局在第 ${budget.min}–${budget.max} 楼之间` : `${budget.target} 楼`,
    });
    items.push({ label: '收束', value: converge.mode === 'fixed' ? `结局前 ${converge.floors} 楼` : '由 AI 决定' });

    const endingText = ending.text.trim();
    items.push({ label: '结局', value: ENDING_MODE[ending.mode] + (endingText ? `：${clip(endingText, 60)}` : '') });
    if (ending.mode !== 'user' && ending.reference.trim()) {
        items.push({ label: '参考小说', value: clip(ending.reference.trim(), 40) });
    }

    items.push({ label: '风格标签', value: tags.length ? clip(tags.map((t) => t.n).join('、'), 80) : '未选' });
    items.push({ label: '多结局', value: multi.enabled ? (multi.countMode === 'user' ? `${multi.count} 个结局` : '开启，数量由 AI 决定') : '关闭' });
    items.push({ label: '抢话', value: config.userActs ? '开启，大纲可以安排用户的动作' : '关闭，大纲不安排用户的动作' });
    items.push({ label: '盲读', value: config.blind ? '开启，大纲对用户隐藏' : '关闭' });
    return items;
}

export function clip(text, max) {
    const chars = Array.from(String(text).replace(/\s+/g, ' ').trim());
    return chars.length > max ? `${chars.slice(0, max).join('')}…` : chars.join('');
}
