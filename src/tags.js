// 标签库：从 data/tags.md 读取并解析。改标签只需改那份 Markdown。
// 格式：「## 序号. 组名」开一组，「### 小类」开小类，「- 标签：说明」是一个标签（说明可省略）。

/**
 * @typedef {{ name: string, desc: string, sub: string }} Tag
 * @typedef {{ id: string, name: string, tags: Tag[] }} TagGroup
 */

/** 把 Markdown 文本解析成标签组。 */
export function parseTags(markdown) {
    /** @type {TagGroup[]} */
    const groups = [];
    let group = null;
    let sub = '';
    for (const raw of String(markdown).split(/\r?\n/)) {
        const line = raw.trim();
        let m;
        if ((m = /^##\s+(?:(\d+)\.\s*)?(.+)$/.exec(line))) {
            group = { id: m[1] ?? String(groups.length + 1), name: m[2].trim(), tags: [] };
            groups.push(group);
            sub = '';
        } else if ((m = /^###\s+(.+)$/.exec(line))) {
            sub = m[1].trim();
        } else if (group && (m = /^-\s+(.+)$/.exec(line))) {
            const text = m[1].trim();
            const cut = text.indexOf('：');
            const name = (cut === -1 ? text : text.slice(0, cut)).trim();
            const desc = cut === -1 ? '' : text.slice(cut + 1).trim();
            if (name && !group.tags.some((t) => t.name === name && t.sub === sub)) {
                group.tags.push({ name, desc, sub });
            }
        }
    }
    return groups.filter((g) => g.tags.length > 0);
}

let cache = null;

/** 读取标签库（只读一次）。读取失败时返回空数组。 */
export async function loadTags() {
    if (cache) return cache;
    try {
        const url = new URL('../data/tags.md', import.meta.url);
        const res = await fetch(url);
        if (!res.ok) throw new Error(String(res.status));
        cache = parseTags(await res.text());
    } catch (err) {
        console.warn('[Folio] 标签库读取失败', err);
        cache = [];
    }
    return cache;
}

/** 已选标签的唯一键：同名标签在不同组、不同小类里互不相干。 */
export function tagKey(groupName, sub, name) {
    return `${groupName}\u0001${sub}\u0001${name}`;
}
