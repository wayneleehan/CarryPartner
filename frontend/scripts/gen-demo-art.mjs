// 產生 demo 圖片 SVG（frontend/public/demo/*.svg）。
// 純 Node ESM、無依賴、結果固定（不用 Math.random）。執行：npm run demo-art（會覆寫全部 34 個檔案）。
// 規則見 spec §12.9.6：方形 viewBox 0 0 600 600、不含文字、不含 <image>／href 外部引用、只用 token 色。
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'public', 'demo');

// 色票（spec §12.5 token；SVG 內寫死色碼）
const C = {
  bg: '#EAEAEE',
  accent: '#8FB5DE',
  accentLight: '#C7DAEE',
  accentDark: '#1468AE',
  ink: '#111111',
  white: '#FFFFFF',
};

const SIZE = 600;

function svg(shapes) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">\n` +
    shapes.map((s) => `  ${s}`).join('\n') +
    '\n</svg>\n'
  );
}

const rect = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const circle = (cx, cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const poly = (points, fill) => `<polygon points="${points}" fill="${fill}"/>`;
const stroke = (d, color, width) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="square"/>`;

// ---------- avatar-01..16：色塊背景＋簡化頭肩剪影（不畫五官） ----------

// 每組：底色、裝飾色、剪影色、髮色（皆為 token 色）
const AVATAR_PALETTES = [
  { bg: C.bg, alt: C.accent, fig: C.accentDark, hair: C.ink },
  { bg: C.accent, alt: C.accentDark, fig: C.white, hair: C.ink },
  { bg: C.accentLight, alt: C.accent, fig: C.accentDark, hair: C.ink },
  { bg: C.bg, alt: C.accentLight, fig: C.ink, hair: C.accent },
  { bg: C.accentDark, alt: C.accent, fig: C.bg, hair: C.ink },
  { bg: C.white, alt: C.accentLight, fig: C.accent, hair: C.accentDark },
];

// 頭部中心 (300,245) 半徑 100；肩膀從 y=335 開始
const BODY = 'M115 600 C115 450 190 335 300 335 C410 335 485 450 485 600 Z';
const CAP = 'M198 240 C192 150 240 118 300 118 C360 118 408 150 402 240 C380 205 350 192 300 192 C250 192 220 205 198 240 Z';

// 髮型：0 短髮、1 長髮、2 丸子頭、3 齊眉短髮（後方髮）
function hairBack(kind, color) {
  switch (kind) {
    case 1:
      return path('M190 245 C190 150 240 112 300 112 C360 112 410 150 410 245 L410 430 L190 430 Z', color);
    case 2:
      return circle(300, 112, 48, color);
    case 3:
      return path('M195 245 C195 150 240 115 300 115 C360 115 405 150 405 245 L405 330 L195 330 Z', color);
    default:
      return '';
  }
}

// 裝飾圓位置（依 i 變化，抽象色塊）
const AVATAR_DECO = [
  [440, 150, 170],
  [120, 460, 130],
  [470, 470, 110],
];

// 裝飾形狀：0 圓、1 方、2 菱形；依 floor(i/6) 切換，讓 16 個頭像彼此不同
function decoShape(kind, [x, y, r], fill) {
  if (kind === 1) return rect(x - r, y - r, r * 2, r * 2, fill);
  if (kind === 2) return poly(`${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}`, fill);
  return circle(x, y, r, fill);
}

function avatar(index) {
  const p = AVATAR_PALETTES[index % AVATAR_PALETTES.length];
  const hair = index % 4;
  const deco = AVATAR_DECO[index % AVATAR_DECO.length];
  const shapes = [rect(0, 0, SIZE, SIZE, p.bg), decoShape(Math.floor(index / 6) % 3, deco, p.alt)];
  const back = hairBack(hair, p.hair);
  if (back) shapes.push(back);
  shapes.push(path(BODY, p.fig));
  shapes.push(circle(300, 245, 100, p.fig));
  shapes.push(path(CAP, p.hair));
  return svg(shapes);
}

// ---------- cover-01..12：幾何構圖（大圓、方塊、條紋、半圓） ----------

const COVERS = [
  // 01 大圓＋深藍方塊
  () => [rect(0, 0, SIZE, SIZE, C.bg), circle(180, 180, 150, C.accent), rect(330, 330, 220, 220, C.accentDark)],
  // 02 霧藍底＋白色大圓＋米底帶
  () => [rect(0, 0, SIZE, SIZE, C.accent), circle(300, 300, 180, C.white), rect(0, 420, SIZE, 180, C.bg)],
  // 03 白底＋霧藍半圓
  () => [rect(0, 0, SIZE, SIZE, C.white), path('M100 500 A200 200 0 0 1 500 500 Z', C.accent), rect(0, 500, SIZE, 100, C.bg)],
  // 04 淡藍底＋垂直條紋
  () => [
    rect(0, 0, SIZE, SIZE, C.accentLight),
    rect(0, 0, 60, SIZE, C.accent),
    rect(120, 0, 60, SIZE, C.accentDark),
    rect(240, 0, 60, SIZE, C.accent),
    rect(360, 0, 60, SIZE, C.accentDark),
    rect(480, 0, 60, SIZE, C.accent),
  ],
  // 05 淡藍底＋深藍圓＋白色方塊
  () => [rect(0, 0, SIZE, SIZE, C.accentLight), circle(450, 150, 110, C.accentDark), rect(60, 300, 260, 260, C.white)],
  // 06 米底＋左下霧藍四分之一圓＋白色小圓
  () => [
    rect(0, 0, SIZE, SIZE, C.bg),
    path('M0 600 L0 180 A420 420 0 0 1 420 600 Z', C.accent),
    circle(470, 130, 70, C.white),
  ],
  // 07 米底＋左半霧藍＋中央圓
  () => [rect(0, 0, SIZE, SIZE, C.bg), rect(0, 0, 300, SIZE, C.accent), circle(300, 300, 120, C.accentDark)],
  // 08 深藍底＋同心圓
  () => [rect(0, 0, SIZE, SIZE, C.accentDark), circle(300, 300, 260, C.accent), circle(300, 300, 180, C.accentLight), circle(300, 300, 100, C.white)],
  // 09 米底＋霧藍方塊＋米色圓
  () => [rect(0, 0, SIZE, SIZE, C.bg), rect(100, 100, 400, 400, C.accent), circle(300, 300, 110, C.bg)],
  // 10 淡藍底＋水平條紋＋白色圓
  () => [
    rect(0, 0, SIZE, SIZE, C.accentLight),
    rect(0, 120, SIZE, 60, C.accent),
    rect(0, 240, SIZE, 60, C.accentDark),
    rect(0, 360, SIZE, 60, C.accent),
    rect(0, 480, SIZE, 60, C.accentDark),
    circle(300, 300, 70, C.white),
  ],
  // 11 白底＋斜切霧藍三角＋深藍圓
  () => [rect(0, 0, SIZE, SIZE, C.white), poly(`0,${SIZE} ${SIZE},0 ${SIZE},${SIZE}`, C.accent), circle(160, 160, 90, C.accentDark)],
  // 12 霧藍底＋方塊群＋深藍圓
  () => [
    rect(0, 0, SIZE, SIZE, C.accent),
    rect(60, 60, 240, 240, C.white),
    rect(330, 60, 210, 210, C.bg),
    circle(420, 420, 120, C.accentDark),
  ],
];

function cover(index) {
  return svg(COVERS[index]());
}

// ---------- community-1..6：社群分類符號（依 spec §13.4 分類） ----------

const BACKDROP = [rect(0, 0, SIZE, SIZE, C.bg), circle(300, 300, 250, C.accent)];

const COMMUNITY_ICONS = {
  // 1 skill：程式括號 </>
  1: () => [
    ...BACKDROP,
    stroke('M230 190 L110 300 L230 410', C.white, 40),
    stroke('M370 190 L490 300 L370 410', C.white, 40),
    stroke('M335 165 L265 435', C.accentDark, 36),
  ],
  // 2 interest：相機（方框＋圓）
  2: () => [
    ...BACKDROP,
    rect(150, 220, 300, 220, C.white),
    rect(230, 185, 140, 50, C.white),
    circle(300, 330, 70, C.accentDark),
    circle(300, 330, 28, C.white),
  ],
  // 3 course：打開的書
  3: () => [
    ...BACKDROP,
    path('M300 200 C250 170 180 170 120 190 L120 410 C180 390 250 390 300 420 Z', C.white),
    path('M300 200 C350 170 420 170 480 190 L480 410 C420 390 350 390 300 420 Z', C.accentLight),
  ],
  // 4 language：兩個對話框
  4: () => [
    ...BACKDROP,
    rect(120, 170, 230, 150, C.white),
    poly('160,320 210,320 150,370', C.white),
    rect(250, 280, 230, 150, C.accentDark),
    poly('400,430 440,430 445,475', C.accentDark),
  ],
  // 5 sport：羽球（圓＋三角）
  5: () => [
    ...BACKDROP,
    poly('200,190 400,190 300,410', C.white),
    circle(300, 445, 40, C.accentDark),
  ],
  // 6 project：燈泡（圓＋矩形）
  6: () => [
    ...BACKDROP,
    circle(300, 250, 120, C.white),
    rect(240, 350, 120, 110, C.white),
    rect(255, 470, 90, 30, C.accentDark),
  ],
};

// ---------- 輸出 ----------

const files = new Map();
for (let i = 1; i <= 16; i += 1) files.set(`avatar-${String(i).padStart(2, '0')}.svg`, avatar(i - 1));
for (let i = 1; i <= 12; i += 1) files.set(`cover-${String(i).padStart(2, '0')}.svg`, cover(i - 1));
for (let i = 1; i <= 6; i += 1) files.set(`community-${i}.svg`, svg(COMMUNITY_ICONS[i]()));

mkdirSync(outDir, { recursive: true });
for (const [name, content] of files) {
  writeFileSync(join(outDir, name), content, 'utf8');
}
console.log(`gen-demo-art: wrote ${files.size} SVG files to ${outDir}`);
