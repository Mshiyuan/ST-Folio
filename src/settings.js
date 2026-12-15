// 全局设置：对所有聊天生效，存在酒馆的 extension_settings.folio 里。
// 每个聊天各自的设定（开场白、楼层预算、结局等）不在这里，见 chatState.js。

export const SETTINGS_KEY = 'folio';

/** 一个模型槽位的默认值。mode: current=跟随酒馆当前连接, profile=酒馆连接配置, custom=自填 API */
function defaultSlot() {
    return {
        mode: 'current',
        profileId: '',
        custom: { url: '', key: '', model: '' },
    };
}

export function defaultSettings() {
    return {
        version: 1,
        planner: defaultSlot(),   // 规划用：人物档案、大纲、重新规划
        checker: defaultSlot(),   // 检查用：进度检查、剧情选项
        checkInterval: 5,         // 每隔几楼检查一次
        severeDeviation: 'ask',   // 单结局严重偏离：auto=自动调整, ask=提示用户
        options: {
            enabled: true,
            source: 'checker',    // checker=检查用模型单独生成, main=主模型附在正文末尾
        },
        endMarker: { type: 'fin', custom: '' }, // fin | zh | custom
        achievementSound: true,
        customTags: {},           // 用户新增的标签：{ 组名: [标签名] }
        ui: { pageMotion: 'slide' }, // 页面切换：slide=平滑滑动, spring=依次弹入
    };
}

/** 把 saved 里缺的字段用 defaults 补齐（只补缺，不覆盖已有值）。 */
export function fillDefaults(saved, defaults) {
    if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) {
        return structuredClone(defaults);
    }
    for (const [key, def] of Object.entries(defaults)) {
        const cur = saved[key];
        if (cur === undefined) {
            saved[key] = structuredClone(def);
        } else if (def !== null && typeof def === 'object' && !Array.isArray(def)) {
            saved[key] = fillDefaults(cur, def);
        }
    }
    return saved;
}

/** 取全局设置（首次调用时建立并补齐默认值）。 */
export function getSettings() {
    const ctx = SillyTavern.getContext();
    ctx.extensionSettings[SETTINGS_KEY] = fillDefaults(ctx.extensionSettings[SETTINGS_KEY], defaultSettings());
    return ctx.extensionSettings[SETTINGS_KEY];
}

export function saveSettings() {
    SillyTavern.getContext().saveSettingsDebounced();
}
