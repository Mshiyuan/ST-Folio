// 模型调用：按设置里的槽位（规划用 / 检查用）把请求发到对应的来源。
// 来源三种：跟随酒馆当前连接、酒馆连接配置、自填的 OpenAI 兼容接口。
import { getSettings } from './settings.js';

/** 取槽位的实际配置。检查用选了「同规划用」时返回规划用的配置。 */
export function resolveSlot(settings, name) {
    const slot = settings[name];
    if (name === 'checker' && slot.mode === 'same') return settings.planner;
    return slot;
}

/** 检查槽位是否填全。返回报错文字，没问题返回空字符串。 */
export function slotProblem(slot) {
    if (slot.mode === 'profile' && !slot.profileId) return '尚未选择连接配置。请在「设置 → 模型」里选择。';
    if (slot.mode === 'custom') {
        if (!slot.custom.url) return '尚未填写接口地址。请在「设置 → 模型」里填写。';
        if (!slot.custom.model) return '尚未填写模型名称。请在「设置 → 模型」里填写。';
    }
    return '';
}

/**
 * 发一次请求，返回模型输出的文字。
 * slotName: planner | checker；system: 系统提示；user: 用户消息；maxTokens: 回复长度上限。
 * 失败时抛出带中文说明的 Error。
 */
export async function ask(slotName, { system, user, maxTokens = 4000 }) {
    // 测试用：页面上定义了 __folioMock 时不发真实请求
    if (typeof globalThis.__folioMock === 'function') {
        return String(await globalThis.__folioMock({ slot: slotName, system, user, maxTokens }));
    }
    const ctx = SillyTavern.getContext();
    const slot = resolveSlot(getSettings(), slotName);
    const problem = slotProblem(slot);
    if (problem) throw new Error(problem);
    const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];

    let text = '';
    try {
        if (slot.mode === 'profile') {
            const res = await ctx.ConnectionManagerRequestService.sendRequest(slot.profileId, messages, maxTokens,
                { stream: false, signal: null, extractData: true, includePreset: true, includeInstruct: true, instructSettings: {} });
            text = typeof res?.content === 'string' ? res.content : '';
        } else if (slot.mode === 'custom') {
            const res = await fetch('/api/backends/chat-completions/generate', {
                method: 'POST',
                headers: ctx.getRequestHeaders(),
                body: JSON.stringify({
                    chat_completion_source: 'custom',
                    custom_url: slot.custom.url.replace(/\/+$/, ''),
                    // 密钥随请求发给酒馆后端，由后端转发；不写入酒馆的密钥库
                    custom_include_headers: slot.custom.key ? `Authorization: ${JSON.stringify(`Bearer ${slot.custom.key}`)}` : '',
                    model: slot.custom.model,
                    messages,
                    max_tokens: maxTokens,
                    stream: false,
                }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || json?.error) throw new Error(json?.error?.message || `接口返回 ${res.status}`);
            text = json?.choices?.[0]?.message?.content || '';
        } else {
            text = await ctx.generateRaw({ prompt: [{ role: 'user', content: user }], systemPrompt: system, responseLength: maxTokens });
        }
    } catch (err) {
        const detail = err?.cause?.message || err?.message || String(err);
        throw new Error(`模型请求失败：${detail}`);
    }
    text = String(text || '').trim();
    if (!text) throw new Error('模型没有返回内容。');
    return text;
}
