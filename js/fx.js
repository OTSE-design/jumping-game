// Ефекти (game-feel): частинки, спливаючі "+8", конфеті. ЛИШЕ малювання.
// Нічого тут не впливає на sim.js — сервер перепрограє гру без цього файлу, тож бали не змінюються.
// Час — реальний (dt кадру), частинки живуть у світових координатах (як платформи).
import { COLORS } from './config.js';
import { starSprite, furBall, artImage } from './art.js';

const MAX = 160; // стеля частинок: на слабкому телефоні не просідаємо
const parts = [];
const pops = [];

const STAR_COLORS = [COLORS.starYellow, COLORS.starPink, COLORS.starBlue, COLORS.starRed];
const rand = (a, b) => a + Math.random() * (b - a);

function miniStar(ci) {
  const img = ci === 0 && artImage('star');
  if (img) return { canvas: img, w: 12 * (img.width / img.height), h: 12, pad: 0 };
  return starSprite({ key: `fx${ci}`, size: 12, points: ci === 2 ? 8 : 5, inner: 0.45, color: STAR_COLORS[ci], seed: 60 + ci });
}

function add(p) {
  if (parts.length >= MAX) parts.shift();
  parts.push(p);
}

// Зірочки розлітаються колом і падають (монетка, пружина, фініш)
export function burst(x, y, { n = 8, colors = [0], speed = [120, 260], up = 0, life = [0.45, 0.8], size = [0.7, 1.1] } = {}) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
    const v = rand(speed[0], speed[1]);
    const max = rand(life[0], life[1]);
    add({
      kind: 'star', s: miniStar(colors[i % colors.length]),
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, g: 700,
      rot: rand(0, 6.28), vr: rand(-8, 8), life: max, max, k: rand(size[0], size[1]),
    });
  }
}

// Клаптики хутра з-під ніг при приземленні (дрібний рівень: майже непомітно, але "живо")
export function puff(x, y, color = COLORS.fur, n = 3) {
  for (let i = 0; i < n; i++) {
    const dir = i % 2 ? 1 : -1;
    const max = rand(0.25, 0.4);
    add({
      kind: 'fur', s: furBall(color),
      x: x + dir * rand(4, 14), y: y - 2, vx: dir * rand(40, 90), vy: rand(-60, -20), g: 300,
      rot: 0, vr: 0, life: max, max, k: rand(0.5, 0.9),
    });
  }
}

// Спливаючий текст ("+8") — летить вгору, з "попом" на старті
export function popText(x, y, text, color = COLORS.ink) {
  if (pops.length > 12) pops.shift();
  pops.push({ x, y, text, color, t: 0, max: 0.7 });
}

// Конфеті зірочок з фінішної зірки
export function confetti(x, y) {
  burst(x, y, { n: 26, colors: [0, 1, 2, 3], speed: [180, 420], up: 220, life: [0.9, 1.5], size: [0.8, 1.4] });
}

export function clear() {
  parts.length = 0;
  pops.length = 0;
}

export function update(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.vy += p.g * dt;
    p.vx *= 1 - 1.5 * dt; // опір повітря
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
  }
  for (let i = pops.length - 1; i >= 0; i--) {
    pops[i].t += dt;
    if (pops[i].t >= pops[i].max) pops.splice(i, 1);
  }
}

// back-ease-out: перелітає за 1 і повертається
const backOut = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;

export function draw(ctx) {
  for (const p of parts) {
    const a = Math.min(1, p.life / (p.max * 0.4)); // гасне в останні 40% життя
    const w = (p.s.w + p.s.pad * 2) * p.k;
    const h = (p.s.h + p.s.pad * 2) * p.k;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y);
    if (p.rot) ctx.rotate(p.rot);
    ctx.drawImage(p.s.canvas, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  if (!pops.length) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const p of pops) {
    const k = p.t / p.max;
    const sc = k < 0.25 ? backOut(k / 0.25) : 1;
    const a = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    ctx.globalAlpha = a;
    ctx.font = `700 ${Math.round(18 * sc)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    const y = p.y - 34 * Math.sqrt(k);
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLORS.paper;
    ctx.strokeText(p.text, p.x, y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, y);
  }
  ctx.restore();
}

export const count = () => parts.length + pops.length;
