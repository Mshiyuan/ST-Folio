// 文字处理的小工具。

/** 把一段文字压成一行并截到 max 个字。 */
export function clip(text, max) {
    const chars = Array.from(String(text).replace(/\s+/g, ' ').trim());
    return chars.length > max ? `${chars.slice(0, max).join('')}…` : chars.join('');
}
