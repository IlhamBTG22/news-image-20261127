// news-image-20261127: one poster summing up the world news of Friday 27 November 2026.
// Drawn programmatically (Node 22, standard library only): a tiny software rasteriser,
// a 5x7 bitmap font and a hand-rolled PNG encoder. Deterministic: no clock, no randomness.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

// ---------------------------------------------------------------- canvas ----
const W = 1024;
const H = 1024;
const buf = new Uint8Array(W * H * 3);

type RGB = [number, number, number];
const C = {
  paper: [243, 233, 210] as RGB,
  panel: [253, 248, 236] as RGB,
  navy: [16, 54, 92] as RGB,
  ink: [22, 40, 60] as RGB,
  yellow: [246, 196, 69] as RGB,
  orange: [239, 125, 26] as RGB,
  red: [211, 58, 44] as RGB,
  sky: [191, 227, 242] as RGB,
  sea: [46, 127, 184] as RGB,
  deepSea: [27, 90, 143] as RGB,
  green: [63, 158, 77] as RGB,
  darkGreen: [38, 110, 56] as RGB,
  white: [255, 255, 255] as RGB,
  black: [20, 20, 24] as RGB,
  grey: [120, 128, 138] as RGB,
  darkGrey: [74, 82, 94] as RGB,
  brown: [122, 82, 48] as RGB,
  sand: [232, 205, 150] as RGB,
  iceBlue: [214, 240, 250] as RGB,
};

function px(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
}

function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(W, Math.round(x + w)), y1 = Math.min(H, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; i += 3; }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r);
  const y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x - cx, dy = y - cy;
    if (dx * dx + dy * dy <= r * r) px(x, y, c);
  }
}

function ring(cx: number, cy: number, rOut: number, rIn: number, c: RGB): void {
  const x0 = Math.floor(cx - rOut), x1 = Math.ceil(cx + rOut);
  const y0 = Math.floor(cy - rOut), y1 = Math.ceil(cy + rOut);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d <= rOut && d >= rIn) px(x, y, c);
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  const x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx);
  const y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = (x - cx) / rx, dy = (y - cy) / ry;
    if (dx * dx + dy * dy <= 1) px(x, y, c);
  }
}

function line(x0: number, y0: number, x1: number, y1: number, thick: number, c: RGB): void {
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillCircle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, thick / 2, c);
  }
}

function fillPoly(pts: [number, number][], c: RGB): void {
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      if (ay === by) continue;
      if (y >= Math.min(ay, by) && y < Math.max(ay, by)) {
        xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      for (let x = Math.ceil(xs[i]); x <= Math.floor(xs[i + 1]); x++) px(x, y, c);
    }
  }
}

function roundRect(x: number, y: number, w: number, h: number, r: number, c: RGB): void {
  fillRect(x + r, y, w - 2 * r, h, c);
  fillRect(x, y + r, w, h - 2 * r, c);
  fillCircle(x + r, y + r, r, c);
  fillCircle(x + w - r - 1, y + r, r, c);
  fillCircle(x + r, y + h - r - 1, r, c);
  fillCircle(x + w - r - 1, y + h - r - 1, r, c);
}

function rot(pts: [number, number][], cx: number, cy: number, deg: number): [number, number][] {
  const a = (deg * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  return pts.map(([x, y]) => [cx + x * cos - y * sin, cy + x * sin + y * cos]);
}

// ------------------------------------------------------------------ font ----
// 5x7 bitmap font. Each glyph: 7 rows of 5 pixels, '#' = ink.
const FONT: Record<string, string[]> = {
  'A': ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  'B': ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  'C': ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  'D': ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  'E': ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  'F': ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  'G': ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  'H': ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  'I': ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  'J': ['..###', '....#', '....#', '....#', '....#', '#...#', '.###.'],
  'K': ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  'L': ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  'M': ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  'N': ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  'O': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  'P': ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  'Q': ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  'R': ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  'S': ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  'T': ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  'U': ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  'V': ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  'W': ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  'X': ['#...#', '.#.#.', '..#..', '..#..', '..#..', '.#.#.', '#...#'],
  'Y': ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  'Z': ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  'a': ['.....', '.....', '.####', '....#', '.####', '#...#', '.####'],
  'b': ['#....', '#....', '####.', '#...#', '#...#', '#...#', '####.'],
  'c': ['.....', '.....', '.####', '#....', '#....', '#....', '.####'],
  'd': ['....#', '....#', '.####', '#...#', '#...#', '#...#', '.####'],
  'e': ['.....', '.....', '.###.', '#...#', '#####', '#....', '.###.'],
  'f': ['..##.', '.#...', '.#...', '####.', '.#...', '.#...', '.#...'],
  'g': ['.....', '.....', '.####', '#...#', '#...#', '.####', '.###.'],
  'h': ['#....', '#....', '####.', '#...#', '#...#', '#...#', '#...#'],
  'i': ['..#..', '.....', '.##..', '..#..', '..#..', '..#..', '.###.'],
  'j': ['...#.', '.....', '..##.', '...#.', '...#.', '...#.', '.##..'],
  'k': ['#....', '#....', '#..#.', '#.#..', '##...', '#.#..', '#..#.'],
  'l': ['.##..', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  'm': ['.....', '.....', '##.#.', '#.#.#', '#.#.#', '#.#.#', '#.#.#'],
  'n': ['.....', '.....', '####.', '#...#', '#...#', '#...#', '#...#'],
  'o': ['.....', '.....', '.###.', '#...#', '#...#', '#...#', '.###.'],
  'p': ['.....', '.....', '####.', '#...#', '####.', '#....', '#....'],
  'q': ['.....', '.....', '.####', '#...#', '#...#', '.####', '....#'],
  'r': ['.....', '.....', '#.##.', '##...', '#....', '#....', '#....'],
  's': ['.....', '.....', '.####', '#....', '.###.', '....#', '####.'],
  't': ['.#...', '.#...', '####.', '.#...', '.#...', '.#...', '..##.'],
  'u': ['.....', '.....', '#...#', '#...#', '#...#', '#..##', '.##.#'],
  'v': ['.....', '.....', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  'w': ['.....', '.....', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  'x': ['.....', '.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  'y': ['.....', '.....', '#...#', '#...#', '#...#', '.####', '.###.'],
  'z': ['.....', '.....', '#####', '...#.', '..#..', '.#...', '#####'],
  '0': ['.###.', '#..##', '#.#.#', '##..#', '#...#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  ',': ['.....', '.....', '.....', '.....', '.###.', '.###.', '.#...'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.....', '.##..'],
  "'": ['.#...', '.#...', '.....', '.....', '.....', '.....', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '.#.##', '#..##'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '€': ['..###', '.#...', '#####', '.#...', '#####', '.#...', '..###'],
};

function textW(s: string, scale: number): number {
  return s.length === 0 ? 0 : (s.length * 6 - 1) * scale;
}

function text(x: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  let cx = x;
  for (const ch of s) {
    const g = FONT[ch] ?? FONT[' '];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === '#') {
          fillRect(cx + col * scale, y + r * scale, scale + (bold ? 1 : 0), scale + (bold ? 1 : 0), c);
        }
      }
    }
    cx += 6 * scale;
  }
}

function textC(cx: number, y: number, s: string, scale: number, c: RGB, bold = false): void {
  text(cx - textW(s, scale) / 2, y, s, scale, c, bold);
}

// ---------------------------------------------------------------- scenes ----
// Each scene draws inside a box of SW x SH at (sx, sy). Flat poster style.

function sceneBlockade(sx: number, sy: number): void {
  fillRect(sx, sy, 460, 92, C.sky);
  fillRect(sx, sy + 58, 460, 34, C.sea);
  fillCircle(sx + 424, sy + 16, 10, C.yellow);
  // waves
  for (const [wx, wy] of [[30, 70], [90, 80], [350, 76], [410, 68], [200, 84]] as [number, number][]) {
    line(sx + wx, sy + wy, sx + wx + 22, sy + wy, 3, C.white);
  }
  // cargo ship: hull + containers + bridge
  fillPoly([[sx + 120, sy + 52], [sx + 320, sy + 52], [sx + 300, sy + 72], [sx + 140, sy + 72]], C.ink);
  fillRect(sx + 128, sy + 46, 184, 7, C.red);
  const cols: RGB[] = [[211, 58, 44], [246, 196, 69], [63, 158, 77], [46, 127, 184]];
  for (let i = 0; i < 4; i++) fillRect(sx + 140 + i * 34, sy + 30, 30, 16, cols[i]);
  for (let i = 0; i < 3; i++) fillRect(sx + 140 + i * 34, sy + 14, 30, 16, cols[(i + 2) % 4]);
  fillRect(sx + 282, sy + 18, 26, 28, C.white);
  fillRect(sx + 286, sy + 22, 18, 6, C.navy);
  // smoke at the stern (disabled)
  fillCircle(sx + 116, sy + 44, 6, C.darkGrey);
  fillCircle(sx + 108, sy + 34, 8, C.grey);
  fillCircle(sx + 102, sy + 22, 10, C.grey);
  // blockade prohibition sign
  ring(sx + 392, sy + 40, 24, 18, C.red);
  line(sx + 376, sy + 56, sx + 408, sy + 24, 7, C.red);
}

function sceneRecession(sx: number, sy: number): void {
  fillRect(sx, sy, 460, 92, C.white);
  text(sx + 18, sy + 22, '€', 7, C.navy, true);
  // axes
  line(sx + 90, sy + 10, sx + 90, sy + 80, 3, C.darkGrey);
  line(sx + 90, sy + 80, sx + 440, sy + 80, 3, C.darkGrey);
  // descending bars
  const heights = [58, 48, 40, 30, 20];
  for (let i = 0; i < heights.length; i++) {
    fillRect(sx + 112 + i * 62, sy + 80 - heights[i], 40, heights[i], C.sea);
  }
  // red down-trend arrow
  const pts: [number, number][] = [[sx + 120, sy + 16], [sx + 200, sy + 28], [sx + 270, sy + 40], [sx + 350, sy + 54], [sx + 424, sy + 68]];
  for (let i = 0; i + 1 < pts.length; i++) line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 6, C.red);
  fillPoly([[sx + 424, sy + 68], [sx + 402, sy + 66], [sx + 416, sy + 52]], C.red);
}

function sceneCourt(sx: number, sy: number): void {
  fillRect(sx, sy, 460, 92, [226, 238, 248]);
  const cx = sx + 190;
  // pediment + frieze
  fillPoly([[cx - 120, sy + 26], [cx + 120, sy + 26], [cx, sy + 4]], C.navy);
  fillRect(cx - 120, sy + 26, 240, 8, C.navy);
  // maple leaf (simple star leaf) in the pediment
  fillPoly(rot([[0, -9], [3, -3], [9, -4], [5, 1], [9, 4], [3, 4], [2, 9], [-2, 9], [-3, 4], [-9, 4], [-5, 1], [-9, -4], [-3, -3]], cx, sy + 17, 0), C.red);
  // columns
  for (let i = 0; i < 5; i++) {
    const x = cx - 104 + i * 48;
    fillRect(x, sy + 36, 14, 40, C.white);
    fillRect(x - 2, sy + 34, 18, 4, C.navy);
    fillRect(x - 2, sy + 74, 18, 4, C.navy);
  }
  // steps
  fillRect(cx - 128, sy + 78, 256, 6, C.navy);
  fillRect(cx - 140, sy + 84, 280, 6, C.navy);
  // gavel at right
  const g = rot([[-26, -7], [26, -7], [26, 7], [-26, 7]], sx + 392, sy + 30, -35);
  fillPoly(g, C.brown);
  line(sx + 398, sy + 38, sx + 428, sy + 66, 7, C.brown);
  fillEllipse(sx + 398, sy + 78, 30, 7, C.ink);
}

function sceneBallot(sx: number, sy: number): void {
  fillRect(sx, sy, 460, 92, [238, 243, 250]);
  // ballot box
  fillRect(sx + 90, sy + 40, 130, 44, C.navy);
  fillRect(sx + 82, sy + 34, 146, 10, C.ink);
  fillRect(sx + 128, sy + 37, 54, 4, C.black);
  // ballot paper with X going in
  fillRect(sx + 126, sy + 2, 58, 36, C.white);
  line(sx + 137, sy + 10, sx + 173, sy + 30, 5, C.red);
  line(sx + 173, sy + 10, sx + 137, sy + 30, 5, C.red);
  // big 65 (seats, one short of 66)
  text(sx + 280, sy + 14, '65', 9, C.navy, true);
  text(sx + 286, sy + 76, 'OF 130', 2, C.darkGrey);
}

function sceneIce(sx: number, sy: number): void {
  fillRect(sx, sy, 460, 92, [205, 232, 246]);
  fillCircle(sx + 36, sy + 18, 12, C.yellow);
  fillRect(sx, sy + 62, 460, 30, C.sea);
  // icebergs
  fillPoly([[sx + 60, sy + 64], [sx + 110, sy + 22], [sx + 150, sy + 44], [sx + 190, sy + 64]], C.white);
  fillPoly([[sx + 110, sy + 22], [sx + 150, sy + 44], [sx + 120, sy + 64], [sx + 100, sy + 64]], C.iceBlue);
  fillPoly([[sx + 300, sy + 64], [sx + 340, sy + 34], [sx + 380, sy + 64]], C.white);
  // floe + penguin
  fillEllipse(sx + 248, sy + 66, 44, 8, C.white);
  fillEllipse(sx + 248, sy + 44, 13, 20, C.black);
  fillEllipse(sx + 248, sy + 48, 8, 14, C.white);
  fillCircle(sx + 248, sy + 26, 8, C.black);
  fillPoly([[sx + 244, sy + 28], [sx + 252, sy + 28], [sx + 248, sy + 33]], C.orange);
  // crack lines in the ice
  line(sx + 230, sy + 66, sx + 244, sy + 70, 2, C.sea);
  line(sx + 256, sy + 64, sx + 268, sy + 69, 2, C.sea);
  // melt drip arrow down
  line(sx + 420, sy + 20, sx + 420, sy + 44, 5, C.red);
  fillPoly([[sx + 420, sy + 54], [sx + 410, sy + 42], [sx + 430, sy + 42]], C.red);
}

function sceneGavel(sx: number, sy: number): void {
  fillRect(sx, sy, 460, 92, [240, 234, 222]);
  // church silhouette (left)
  fillRect(sx + 60, sy + 44, 90, 40, C.darkGrey);
  fillPoly([[sx + 54, sy + 44], [sx + 156, sy + 44], [sx + 105, sy + 22]], C.ink);
  fillRect(sx + 98, sy + 8, 14, 22, C.darkGrey);
  fillRect(sx + 102, sy + 2, 6, 12, C.ink);
  fillRect(sx + 96, sy + 6, 18, 4, C.ink);
  fillRect(sx + 96, sy + 58, 18, 26, C.ink);
  fillRect(sx + 70, sy + 54, 12, 16, C.yellow);
  fillRect(sx + 128, sy + 54, 12, 16, C.yellow);
  // big gavel (right): head across the top, handle down to the sound block
  fillPoly(rot([[-42, -13], [42, -13], [42, 13], [-42, 13]], sx + 306, sy + 24, -28), C.brown);
  fillPoly(rot([[-30, -13], [-24, -13], [-24, 13], [-30, 13]], sx + 306, sy + 24, -28), C.ink);
  fillPoly(rot([[24, -13], [30, -13], [30, 13], [24, 13]], sx + 306, sy + 24, -28), C.ink);
  line(sx + 306, sy + 24, sx + 352, sy + 68, 9, C.brown);
  fillEllipse(sx + 336, sy + 80, 54, 9, C.ink);
  // impact marks
  line(sx + 268, sy + 62, sx + 258, sy + 72, 3, C.orange);
  line(sx + 392, sy + 62, sx + 402, sy + 72, 3, C.orange);
}

function sceneStorm(sx: number, sy: number): void {
  fillRect(sx, sy, 460, 92, [58, 70, 92]);
  // houses silhouette
  fillRect(sx + 20, sy + 66, 60, 26, C.ink);
  fillPoly([[sx + 14, sy + 66], [sx + 86, sy + 66], [sx + 50, sy + 50]], C.black);
  fillRect(sx + 100, sy + 72, 46, 20, C.ink);
  fillPoly([[sx + 95, sy + 72], [sx + 151, sy + 72], [sx + 123, sy + 58]], C.black);
  fillRect(sx + 36, sy + 74, 10, 10, C.yellow);
  // storm cloud
  fillCircle(sx + 150, sy + 26, 26, [40, 48, 64]);
  fillCircle(sx + 196, sy + 18, 32, [40, 48, 64]);
  fillCircle(sx + 244, sy + 26, 26, [40, 48, 64]);
  fillRect(sx + 124, sy + 22, 146, 22, [40, 48, 64]);
  // lightning bolt
  fillPoly([[sx + 204, sy + 40], [sx + 186, sy + 66], [sx + 200, sy + 66], [sx + 188, sy + 90], [sx + 218, sy + 58], [sx + 203, sy + 58]], C.yellow);
  // rain
  for (const [rx, ry] of [[130, 52], [160, 60], [240, 54], [262, 64], [116, 66]] as [number, number][]) {
    line(sx + rx, sy + ry, sx + rx - 6, sy + ry + 14, 3, C.sky);
  }
  // leaning power pole with a drooping wire
  line(sx + 374, sy + 90, sx + 362, sy + 20, 7, C.black);
  line(sx + 340, sy + 28, sx + 386, sy + 22, 5, C.black);
  line(sx + 340, sy + 28, sx + 306, sy + 58, 3, C.black);
  // spark
  fillCircle(sx + 386, sy + 22, 4, C.orange);
}

function jet(cx: number, cy: number, deg: number, c: RGB): void {
  const body: [number, number][] = [[0, -21], [5, 3], [20, 13], [20, 18], [5, 16], [4, 22], [-4, 22], [-5, 16], [-20, 18], [-20, 13], [-5, 3]];
  fillPoly(rot(body, cx, cy, deg), c);
}

function sceneTaiwan(sx: number, sy: number): void {
  fillRect(sx, sy, 460, 92, C.sea);
  // dashed orbit ellipse
  for (let a = 0; a < 360; a += 6) {
    if (a % 18 < 9) {
      const t = (a * Math.PI) / 180;
      fillCircle(sx + 200 + Math.cos(t) * 150, sy + 46 + Math.sin(t) * 34, 2, C.white);
    }
  }
  // island (Taiwan-ish blob, tilted)
  fillPoly([[sx + 182, sy + 8], [sx + 208, sy + 16], [sx + 216, sy + 44], [sx + 206, sy + 76], [sx + 190, sy + 84], [sx + 178, sy + 58], [sx + 176, sy + 28]], C.green);
  fillPoly([[sx + 190, sy + 22], [sx + 204, sy + 34], [sx + 200, sy + 58], [sx + 188, sy + 44]], C.darkGreen);
  // jets on the orbit
  jet(sx + 74, sy + 34, 105, C.ink);
  jet(sx + 200, sy + 84, 180, C.ink);
  jet(sx + 332, sy + 30, -100, C.ink);
  // ballot tick at right
  fillRect(sx + 388, sy + 24, 44, 48, C.white);
  line(sx + 398, sy + 48, sx + 406, sy + 58, 5, C.green);
  line(sx + 406, sy + 58, sx + 424, sy + 34, 5, C.green);
}

// ---------------------------------------------------------------- layout ----
const PANELS: { lines: [string, string]; draw: (x: number, y: number) => void }[] = [
  { lines: ['US-IRAN CLASH', 'OVER BLOCKADE'], draw: sceneBlockade },
  { lines: ['FRANCE FALLS', 'INTO RECESSION'], draw: sceneRecession },
  { lines: ['QUEBEC SYMBOLS', 'BAN UPHELD'], draw: sceneCourt },
  { lines: ['NZ VOTE', 'DEADLOCKED'], draw: sceneBallot },
  { lines: ['ANTARCTIC ICE', 'AT RECORD LOW'], draw: sceneIce },
  { lines: ['KENYA CULT', 'LEADER GUILTY'], draw: sceneGavel },
  { lines: ['STORM LEAVES', '480,000 IN DARK'], draw: sceneStorm },
  { lines: ['CHINA JETS', 'CIRCLE TAIWAN'], draw: sceneTaiwan },
];

function drawPoster(): void {
  fillRect(0, 0, W, H, C.paper);
  // header band
  fillRect(24, 24, W - 48, 140, C.navy);
  textC(W / 2, 30, 'WORLD NEWS', 13, C.yellow, true);
  textC(W / 2, 128, 'Friday, 27 November 2026', 4, C.white, true);
  fillRect(24, 168, W - 48, 6, C.orange);
  // panels: 2 columns x 4 rows
  const pw = 480, ph = 193, gap = 14, top = 184;
  for (let i = 0; i < PANELS.length; i++) {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 24 + col * (pw + 16);
    const y = top + row * (ph + gap);
    roundRect(x, y, pw, ph, 14, C.navy);
    roundRect(x + 3, y + 3, pw - 6, ph - 6, 12, C.panel);
    PANELS[i].draw(x + 10, y + 10);
    // headline
    textC(x + pw / 2, y + 112, PANELS[i].lines[0], 5, C.ink, true);
    textC(x + pw / 2, y + 150, PANELS[i].lines[1], 5, C.ink, true);
    // number badge
    fillCircle(x + 6, y + 6, 18, C.orange);
    const n = String(i + 1);
    text(x + 6 - textW(n, 3) / 2, y + 6 - 10, n, 3, C.white, true);
  }
}

// ------------------------------------------------------------------- PNG ----
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    Buffer.from(buf.buffer, y * W * 3, W * 3).copy(raw, y * (1 + W * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------ main ----
drawPoster();
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), encodePNG());
