// 读取世界观材料：当前角色卡，以及与当前角色、聊天相关和全局启用的世界书。

/** 当前角色卡的文字。没有打开角色时返回 null。 */
export function readCharacterCard() {
    const ctx = SillyTavern.getContext();
    const c = ctx.characters?.[ctx.characterId];
    if (!c || ctx.groupId) return null;
    const pick = (v) => String(v || '').trim();
    return {
        name: pick(c.name),
        description: pick(c.data?.description ?? c.description),
        personality: pick(c.data?.personality ?? c.personality),
        scenario: pick(c.data?.scenario ?? c.scenario),
    };
}

/** 相关世界书的名字（去重，保持先后顺序）：角色主世界书、角色附加世界书、聊天世界书、全局启用的世界书。 */
export async function listBookNames() {
    const ctx = SillyTavern.getContext();
    const names = [];
    const add = (n) => { if (typeof n === 'string' && n && !names.includes(n)) names.push(n); };
    const c = ctx.characters?.[ctx.characterId];
    if (c && !ctx.groupId) {
        add(c.data?.extensions?.world);
        try {
            const wi = await import('/scripts/world-info.js');
            const file = String(c.avatar || '').replace(/\.[^.]+$/, '');
            for (const item of wi.world_info?.charLore || []) if (item.name === file) (item.extraBooks || []).forEach(add);
            add(ctx.chatMetadata?.[wi.METADATA_KEY || 'world_info']);
            (wi.selected_world_info || []).forEach(add);
        } catch { add(ctx.chatMetadata?.world_info); }
    } else {
        try {
            const wi = await import('/scripts/world-info.js');
            (wi.selected_world_info || []).forEach(add);
        } catch { /* 读不到全局世界书时按没有处理 */ }
    }
    return names;
}

/** 读一本世界书里未禁用的条目：[{ uid, title, content, constant }]，按排序值从大到小。 */
export async function readBook(name) {
    const ctx = SillyTavern.getContext();
    const data = await ctx.loadWorldInfo(name);
    const entries = Object.values(data?.entries || {}).filter((e) => !e.disable && String(e.content || '').trim());
    entries.sort((a, b) => (b.order ?? 0) - (a.order ?? 0));
    return entries.map((e) => ({
        uid: e.uid,
        title: String(e.comment || '').trim() || (e.key || []).join('、') || `条目 ${e.uid}`,
        content: String(e.content).trim(),
        constant: Boolean(e.constant),
    }));
}
