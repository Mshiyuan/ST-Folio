// 界面实测的公共部分：启动浏览器、打开酒馆、准备测试角色。
// 依赖本机已有的 playwright-core（路径用环境变量 FOLIO_PW 指定，默认取 D:\动效优化\tests）。
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const pwBase = process.env.FOLIO_PW || ['D:/书摘/tests/', 'D:/动效优化/tests/'].find((p) => existsSync(path.join(p, 'node_modules/playwright-core'))) || 'D:/书摘/tests/';
const require = createRequire(path.join(pwBase, 'x.js'));
export const { chromium } = require('playwright-core');

// 端口和基本认证从酒馆的 config.yaml 读（目录用 FOLIO_ST_DIR 指定），账号密码不输出
const stConfig = (() => {
    try {
        const text = readFileSync(path.join(process.env.FOLIO_ST_DIR || 'D:/SillyTavern', 'config.yaml'), 'utf8');
        const top = (key) => (text.match(new RegExp(`^${key}:\\s*(.*)$`, 'm'))?.[1] || '').trim().replace(/^['"]|['"]$/g, '');
        const block = text.match(/^basicAuthUser:\s*\n((?:[ \t]+.*\n?)+)/m)?.[1] || '';
        const sub = (key) => (block.match(new RegExp(`^\\s+${key}:\\s*(.*)$`, 'm'))?.[1] || '').trim().replace(/^['"]|['"]$/g, '');
        return { port: top('port') || '8000', auth: top('basicAuthMode') === 'true' ? { username: sub('username'), password: sub('password') } : null };
    } catch { return { port: '8000', auth: null }; }
})();

export const BASE = process.env.FOLIO_ST || `http://127.0.0.1:${stConfig.port}/`;
export const OUT = process.env.FOLIO_OUT || path.join(process.env.TEMP || '.', 'folio-shots');
mkdirSync(OUT, { recursive: true });

export const TEST_CHAR = 'Folio测试角色';

export async function launch({ mobile = false, reducedMotion = false } = {}) {
    const browser = await chromium.launch({ headless: true, channel: process.env.FOLIO_CHANNEL || 'msedge' });
    const common = { reducedMotion: reducedMotion ? 'reduce' : 'no-preference', ...(stConfig.auth ? { httpCredentials: stConfig.auth } : {}) };
    const context = await browser.newContext(mobile
        ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, ...common }
        : { viewport: { width: 1280, height: 860 }, ...common });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && /folio|Folio|ST-Folio/.test(m.text() + (m.location()?.url || ''))) errors.push(`console: ${m.text()}`); });
    return { browser, context, page, errors };
}

/** 打开酒馆并等到扩展加载完。 */
export async function openTavern(page) {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.SillyTavern?.getContext && document.getElementById('folio_wand'), null, { timeout: 90000 });
    await page.waitForTimeout(800);
}

/** 确保测试角色存在并打开它的聊天。返回角色下标。 */
export async function openTestCharacter(page, { fresh = true } = {}) {
    const index = await page.evaluate(async (name) => {
        const ctx = SillyTavern.getContext();
        let i = ctx.characters.findIndex((c) => c.name === name);
        if (i === -1) {
            const form = new FormData();
            form.append('ch_name', name);
            form.append('description', '叙事环扩展的测试角色。');
            form.append('first_mes', '雨停的时候，她正好推开店门。门上的铜铃响了一声，柜台后的人抬起头来。');
            form.append('alternate_greetings', '车站的广播念到第三遍，他才发现自己坐过了站。');
            form.append('alternate_greetings', '信是三天前到的，一直压在茶杯底下没有拆。');
            for (const key of ['personality', 'scenario', 'mes_example', 'creator_notes', 'system_prompt', 'post_history_instructions', 'tags', 'creator', 'character_version', 'world']) form.append(key, '');
            form.append('talkativeness', '0.5');
            form.append('fav', 'false');
            const headers = ctx.getRequestHeaders();
            delete headers['Content-Type'];
            const res = await fetch('/api/characters/create', { method: 'POST', headers, body: form });
            if (!res.ok) throw new Error(`建测试角色失败 ${res.status}`);
            await ctx.getCharacters?.();
            i = SillyTavern.getContext().characters.findIndex((c) => c.name === name);
        }
        return i;
    }, TEST_CHAR);
    if (index < 0) throw new Error('找不到测试角色');
    await page.evaluate(async (i) => { await SillyTavern.getContext().selectCharacterById(i); }, index);
    await page.waitForFunction(() => SillyTavern.getContext().chat.length >= 1, null, { timeout: 30000 });
    if (fresh) {
        await page.evaluate(async () => {
            const ctx = SillyTavern.getContext();
            if (ctx.chat.length > 1 || ctx.chatMetadata.folio) await ctx.executeSlashCommandsWithOptions('/newchat');
        });
        await page.waitForFunction(() => SillyTavern.getContext().chat.length === 1 && !SillyTavern.getContext().chatMetadata.folio, null, { timeout: 30000 });
    }
    await page.waitForTimeout(500);
    return index;
}

export async function openFolio(page) {
    await page.evaluate(() => document.getElementById('folio_wand').click());
    await page.waitForSelector('dialog.folio-sheet.is-open');
    await settle(page);
}

/** 等动画走完。 */
export async function settle(page, ms = 1500) {
    await page.waitForTimeout(ms);
}

export async function shot(page, name) {
    const file = path.join(OUT, `${name}.png`);
    await page.screenshot({ path: file });
    return file;
}
