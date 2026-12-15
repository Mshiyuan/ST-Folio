// 每个聊天各自的数据：存在聊天文件的元数据 chat_metadata.folio 里，
// 随聊天文件保存；酒馆建分支时会连同元数据一起复制。

import { fillDefaults } from './settings.js';

export const CHAT_KEY = 'folio';

/**
 * status:
 *   off      未启用
 *   setup    向导填写中
 *   planning 规划中（生成档案、大纲）
 *   active   推进中
 *   ended    已完结，插件不再管理剧情
 */
export function defaultChatState() {
    return {
        version: 1,
        status: 'off',
        startFloor: null,          // 启用楼层；此前的楼层作为前言
        config: {
            opening: { mode: 'card', index: 0 },   // card=角色卡第 index 条开场白, ai=AI 另写, keep=中途启用不改
            budget: {
                target: 200,       // 设定楼层数（从启用楼层起算）
                flex: false,       // 弹性结局
                min: 180,          // 弹性时最早结局楼
                max: 220,          // 弹性时最晚结局楼
            },
            converge: { mode: 'auto', floors: 5 }, // auto=AI 自行决定收束楼数, fixed=用 floors
            ending: {
                mode: 'ai',        // user=用户自己写, discuss=和 AI 商量, ai=交给 AI
                text: '',          // 用户写的结局或喜好
                reference: '',     // 参考小说
                referenceWhy: '',  // 喜欢它的原因
            },
            tags: [],              // 已选风格标签：{ g: 组名, s: 小类, n: 标签名 }
            multi: { enabled: false, countMode: 'ai', count: 3 }, // countMode: ai | user
            persona: '',           // 使用哪个用户人设（酒馆人设的头像文件名）；空=跟随酒馆当前人设
            userActs: false,       // true=小说模式（大纲可以安排用户的行动），false=RP 模式（用户的行动由用户自己决定）
            arcTarget: 'char',     // 人物变化轨迹作用于谁：char | user（RP 模式下固定为 char）
            blind: false,          // 盲读：AI 生成的大纲对用户隐藏
        },
    };
}

/** 当前聊天是否可用（已选角色且聊天已打开）。 */
export function hasChat() {
    const ctx = SillyTavern.getContext();
    return Boolean(ctx.getCurrentChatId?.());
}

/** 读当前聊天的数据，不写入。未启用过时返回默认值的副本。 */
export function peekChatState() {
    const ctx = SillyTavern.getContext();
    const saved = ctx.chatMetadata?.[CHAT_KEY];
    return fillDefaults(saved ? structuredClone(saved) : null, defaultChatState());
}

/** 取当前聊天的数据并挂到元数据上（之后改动它再调 saveChatState 即可）。 */
export function getChatState() {
    const ctx = SillyTavern.getContext();
    ctx.chatMetadata[CHAT_KEY] = fillDefaults(ctx.chatMetadata[CHAT_KEY], defaultChatState());
    return ctx.chatMetadata[CHAT_KEY];
}

export async function saveChatState() {
    await SillyTavern.getContext().saveMetadata();
}

/**
 * 校验并整理楼层预算。返回 { ok, error, budget }。
 * 规则：设定楼层数为正整数；弹性时最早楼 <= 最晚楼，且都为正整数。
 */
export function normalizeBudget(input) {
    const toInt = (v) => (typeof v === 'number' ? v : Number(String(v ?? '').trim()));
    const target = toInt(input.target);
    const flex = Boolean(input.flex);
    if (!Number.isInteger(target) || target < 1) {
        return { ok: false, error: '楼层数须为正整数。' };
    }
    if (!flex) {
        return { ok: true, budget: { target, flex, min: target, max: target } };
    }
    const min = toInt(input.min);
    const max = toInt(input.max);
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < 1) {
        return { ok: false, error: '最早楼和最晚楼须为正整数。' };
    }
    if (min > max) {
        return { ok: false, error: '最早楼不能大于最晚楼。' };
    }
    return { ok: true, budget: { target, flex, min, max } };
}
