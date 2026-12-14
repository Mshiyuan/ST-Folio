// 生成 CSS linear() 弹簧曲线。用法：node tools/spring.mjs [stiffness] [damping] [mass] [durationMs] [points]
const [k = 170, c = 18, m = 1, dur = 820, n = 36] = process.argv.slice(2).map(Number);
const w0 = Math.sqrt(k / m);
const zeta = c / (2 * Math.sqrt(k * m));
const wd = w0 * Math.sqrt(1 - zeta * zeta);
const x = (t) => 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
const pts = [];
for (let i = 0; i <= n; i++) {
    const t = (i / n) * (dur / 1000);
    pts.push(i === 0 ? 0 : i === n ? 1 : Number(x(t).toFixed(4)));
}
console.log(`/* stiffness ${k} damping ${c} mass ${m}, ${dur}ms, ${n + 1} 点, 阻尼比 ${zeta.toFixed(3)}, 最大过冲 ${(Math.max(...pts) - 1).toFixed(4)} */`);
console.log(`linear(${pts.join(', ')})`);
