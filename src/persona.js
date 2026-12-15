// 用户人设生成：模块定义、提示词、解析模型输出。
// 提示词按说明书的写法：只陈述任务、材料、要求和输出格式，不举内容上的例子。

export const RELATION = '与角色的关系';

/** 模块及各自的范围说明。范围说明只划定这一模块管什么，不规定怎么写。 */
export const MODULES = [
    { name: '基本信息', scope: '姓名、年龄、性别等身份事实' },
    { name: '外貌', scope: '身体与面貌' },
    { name: '穿衣风格', scope: '日常与不同场合的衣着' },
    { name: '饮食习惯', scope: '吃什么、不吃什么、怎么吃' },
    { name: '身份处境', scope: '在这个世界里的身份、位置和眼下的境况' },
    { name: '经历', scope: '到目前为止的人生' },
    { name: '性格', scope: '为人与行事' },
    { name: '欲望与恐惧', scope: '想得到的和想避开的' },
    { name: '底线', scope: '不会做的事和不能被触碰的事' },
    { name: '说话方式', scope: '怎么说话，附此人的原话' },
    { name: '能力与短板', scope: '做得到的和做不到的' },
    { name: '生活习惯', scope: '日常起居与习惯' },
    { name: RELATION, scope: '此人与角色卡中角色的关系' },
];

export const WORD_PRESETS = [800, 1800, 3000];

/** 生成器的初始状态。 */
export function defaultDraft() {
    return {
        idea: '',
        modules: MODULES.map((m) => ({ name: m.name, on: m.name !== RELATION, text: '' })),
        words: 1800,
        useCard: true,
        books: {},      // { 世界书名: [选中的 uid] }；未出现的世界书按默认处理
        result: null,   // { 模块名: 正文 }
        locked: {},     // { 模块名: true }
        name: '',
    };
}

const block = (title, body) => `<${title}>\n${body}\n</${title}>`;

/**
 * 拼出一次请求的提示词。
 * draft: 生成器状态；world: { card, entries: [{ book, title, content }] }；
 * targets: 这次要写的模块名；fixed: { 模块名: 正文 }，已定下、不得改动也不必重写的模块。
 */
export function buildPrompt({ draft, world, targets, fixed = {} }) {
    const relationOn = draft.modules.find((m) => m.name === RELATION)?.on;
    const scopeOf = (name) => MODULES.find((m) => m.name === name)?.scope || '';
    const written = draft.modules.filter((m) => targets.includes(m.name) && m.text.trim());

    const system = [
        '任务：为一段角色扮演写出用户所扮演人物（下称「此人」）的人物设定。',
        '',
        '材料及其约束力，由强到弱：',
        '1. 「用户已写的内容」与「已定模块」：视为既成事实。不改写，不删减，不与之矛盾。',
        '2. 「用户的想法」：须全部满足。',
        '3. 「世界观材料」：人物设定中出现的地名、组织、能力体系、身份、物品和社会规则，须与材料一致。材料没有涉及的部分可以新设，新设内容不得与材料矛盾。',
        '材料没有规定的部分，由你补全。',
        '',
        '写作要求：',
        '- 此人是独立的人，有自己的生活、经历和目标，其存在不以角色卡中的角色为前提。',
        relationOn
            ? `- 只在「${RELATION}」模块里写此人与角色卡中角色的关系，其余模块不围绕该角色展开。`
            : '- 全文不提及角色卡中的角色，不写此人与该角色的关系、交集或看法。角色卡只用来了解世界观。',
        '- 性格通过此人的行为、选择和习惯呈现，不罗列形容词。',
        '- 此人有明确的短处和做不到的事，不写成全能的人，也不写成人人喜爱的人。',
        '- 写具体的事实，不写空泛的概括。',
        '- 各模块内部怎么组织、分不分条、写多长，由该模块的内容决定，模块之间不必整齐划一。',
        `- 本次输出的全部正文合计约 ${draft.words} 字。`,
        '',
        '输出格式：',
        '- 只输出「本次要写的模块」，按给出的顺序。',
        '- 每个模块以单独一行的【模块名】开头，下一行起为正文。模块名照抄，不加序号和其他符号。',
        '- 某个模块有「用户已写的内容」时，该模块只输出需要补充的部分，不重复用户已写的文字；没有需要补充的，正文写「无」。',
        '- 不输出前言、结语、解释或对任务的复述。',
    ].join('\n');

    const parts = [];
    if (world?.card) {
        const c = world.card;
        const lines = [`名字：${c.name}`, c.description && `描述：\n${c.description}`, c.personality && `性格：\n${c.personality}`, c.scenario && `情境：\n${c.scenario}`].filter(Boolean);
        parts.push(block('世界观材料：角色卡', lines.join('\n\n')));
    }
    if (world?.entries?.length) {
        parts.push(block('世界观材料：世界书条目', world.entries.map((e) => `［${e.book} / ${e.title}］\n${e.content}`).join('\n\n')));
    }
    if (!world?.card && !world?.entries?.length) parts.push(block('世界观材料', '未提供。按「用户的想法」判断世界观；想法中也未说明时，按现实世界处理。'));
    parts.push(block('用户的想法', draft.idea.trim() || '未填写。'));
    if (written.length) parts.push(block('用户已写的内容', written.map((m) => `【${m.name}】\n${m.text.trim()}`).join('\n\n')));
    const fixedNames = Object.keys(fixed).filter((n) => String(fixed[n] || '').trim());
    if (fixedNames.length) parts.push(block('已定模块', fixedNames.map((n) => `【${n}】\n${String(fixed[n]).trim()}`).join('\n\n')));
    parts.push(block('本次要写的模块', targets.map((n) => `【${n}】范围：${scopeOf(n)}`).join('\n')));

    return { system, user: parts.join('\n\n') };
}

/**
 * 把模型输出按【模块名】拆开。只认 names 里的模块名；认不出任何模块时返回 null。
 * @returns {Record<string, string> | null}
 */
export function parseModules(text, names) {
    const out = {};
    let current = null;
    for (const line of String(text).replace(/\r\n/g, '\n').split('\n')) {
        const m = line.match(/^\s*(?:#+\s*)?\**\s*【\s*(.+?)\s*】\s*\**\s*(.*)$/);
        const name = m && names.find((n) => n === m[1]);
        if (name) {
            current = name;
            out[current] = m[2] ? `${m[2]}\n` : '';
        } else if (current) {
            out[current] += `${line}\n`;
        }
    }
    for (const key of Object.keys(out)) out[key] = out[key].trim();
    return Object.keys(out).length ? out : null;
}

/** 把用户已写的内容和模型的补充合成一个模块的正文：用户写的在前，原样保留。 */
export function mergeModule(userText, generated) {
    const mine = String(userText || '').trim();
    const extra = String(generated || '').trim();
    if (!mine) return extra;
    if (!extra || /^[（(]?无(?:补充)?[）)]?[。.]?$/.test(extra)) return mine;
    return `${mine}\n${extra}`;
}

/** 把各模块合成一份人设正文，按模块的固定顺序。 */
export function composePersona(result) {
    return MODULES.filter((m) => String(result?.[m.name] || '').trim())
        .map((m) => `【${m.name}】\n${result[m.name].trim()}`).join('\n\n');
}

/** 按字数估一个回复长度上限（token）。中文一字约 1.5–2 token，留出余量。 */
export function tokensFor(words) {
    return Math.min(16000, Math.max(1200, Math.round(words * 2.6) + 600));
}
