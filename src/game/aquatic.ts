import { territoryOf } from "../domain/territory.js";
import { poolCurrent, type Life, type Swimmer } from "./life.js";

type Brush = CanvasRenderingContext2D;
type Ink = string | CanvasGradient;
const { sin, cos, PI } = Math;
const TAU = 2 * PI;
const surface = 150;
const waterX = (x: number) => 80 + 90 * x;
const waterY = (y: number) => surface + 75 * y;

function ease(a: number, b: number, t: number) {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// Only literal outlines go through here. Flexing joints use the brush directly.
const outlines = new Map<string, Path2D>();
function path(c: Brush, d: string, fill: Ink | null, stroke?: Ink, width = 1) {
  let p = outlines.get(d);
  if (!p) outlines.set(d, p = new Path2D(d));
  if (fill) {
    c.fillStyle = fill;
    c.fill(p);
  }
  if (stroke) {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke(p);
  }
  return p;
}

function oval(c: Brush, x: number, y: number, rx: number, ry: number, fill: Ink | null, stroke?: Ink, width = 1) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke();
  }
}

function wash(c: Brush, top: number, bottom: number, a: string, b: string, d: string) {
  const g = c.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, a);
  g.addColorStop(0.5, b);
  g.addColorStop(1, d);
  return g;
}

function light(c: Brush, x: number, y: number, radius: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + "00");
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

// Paint the large, still layers once per Egg Spot. The far wall is outside the
// playable plane: 80 units of breathing room either side, 150 top and bottom.
const palette = {
  pond: ["#3faaa1", "#16435b", "#b2ffec"],
  barrel: ["#967c56", "#3c3045", "#ffdb91"],
  birdbath: ["#859ad0", "#38366c", "#ffe0da"],
  pool: ["#32bde4", "#155193", "#d1ffff"],
  tire: ["#637e76", "#1b3749", "#eafdab"],
  puddle: ["#8e81b2", "#293d68", "#ffceba"],
  glass: ["#397da1", "#153958", "#a0edff"],
  saucer: ["#418c78", "#123842", "#edffae"],
  bowl: ["#5775b0", "#243865", "#c1e8ff"],
  drain: ["#748572", "#23383e", "#f9c885"],
  vase: ["#8265a8", "#3b2b54", "#ffd1ef"],
} as const;

// Distant rooflines and the last warm strip of sky above the garden.
function dusk(c: Brush) {
  c.fillStyle = wash(c, 0, surface, "#363772", "#ac7195", "#ffb479");
  c.fillRect(0, 0, 1600, surface);
  light(c, 933, 89, 205, "#ffd6a98a");
  oval(c, 933, 89, 35, 35, "#fff4d5");
  for (let i = 0; i < 45; i++) oval(c, i * 617 % 1600, i * 193 % 82, 1.5, 1.5, "#fff6dd96");
  path(c, "M0 136L188 61L369 126L506 86L636 127L676 114L776 136L1001 136L1162 75L1256 111L1398 46L1600 121V150H0Z", "#483c67");
  c.fillStyle = "#ffcd85";
  for (let i = 0; i < 15; i++) c.fillRect(i * 397 % 1600, 136 + i % 4, 7, 8);
  for (let i = 0; i < 47; i++) {
    const r = 20 + i * 109 % 62;
    oval(c, i * 283 % 1600, 154, r, r * (0.38 + 0.62 * Math.abs(i * 283 % 1600 - 800) / 800), "#202545");
  }
}

function lilies(c: Brush) {
  for (let i = 0; i < 24; i++) {
    c.save();
    c.translate(i * 389 % 1600, 831);
    c.scale(i % 2 ? -1 : 1, 0.17 + (i * 23 % 49) / 100);
    path(c, "M0 0Q-123 -129 -35 -293Q19 -392 -34 -525Q55 -417 -8 -272Q-54 -146 52 0Z", "#0b223f8c");
    path(c, "M-33 -525Q28 -428 -24 -293Q-100 -128 25 0", null, "#47968a4d", 4);
    c.restore();
  }
  for (let i = 0; i < 6; i++) {
    c.save();
    c.translate(i % 2 ? 1595 - i * 99 : i * 110, surface - 3);
    c.scale(i % 2 ? -1 : 1, 1);
    path(c, "M4 3C-63 144 82 371 -34 690M1 88Q-72 115 -94 187M32 301Q118 339 91 432", null, "#153c47b5", 10);
    path(c, "M11 8C-56 143 89 376 -27 690", null, "#72e3b453", 3);
    oval(c, 0, 0, 152, 14, "#183654", "#9be5a4", 3);
    path(c, "M-153 -5C-66 -35 103 -19 152 -4Q77 8 50 -1L6 -6L26 2Q-87 10 -153 -5Z", "#65aa7f");
    if (i === 2 || i === 5) {
      light(c, 0, -29, 110, "#ffa6c949");
      for (let j = -3; j <= 3; j++) {
        c.save();
        c.rotate(0.4 * j);
        path(c, "M0 0Q-23 -25 0 -68Q26 -20 0 0Z", wash(c, -68, 0, "#fff5eb", "#ffb3c3", "#c06292"), "#ffe3e1", 1.5);
        c.restore();
      }
      oval(c, 0, -8, 17, 7, "#ffdb89");
    }
    c.restore();
  }
  for (let i = 0; i < 18; i++) {
    c.save();
    c.translate(i % 2 ? 1600 - i * 13 : i * 12, surface);
    c.rotate(sin(i * 15) * 0.36);
    path(c, "M-5 0L0 -155L6 0Z", "#172840");
    if (i % 3 === 0) oval(c, 0, -107, 10, 37, "#241f39", "#79526a", 2);
    c.restore();
  }
}

function backdrop(c: Brush, habitat: Life["habitat"]) {
  const [shallow, deep, gleam] = palette[habitat];
  c.fillStyle = wash(c, surface, 845, shallow, deep, "#080d21");
  c.fillRect(0, surface, 1600, 750);
  if (territoryOf(habitat) === "bedroom") {
    c.fillStyle = wash(c, 0, surface, "#08071a", "#191931", shallow);
    c.fillRect(0, 0, 1600, surface);
  } else dusk(c);
  light(c, 677, 144, 540, gleam + "49");

  // Refracted shafts fan out under the meniscus. A few paired, narrow shafts
  // break up the broader pools of light.
  const sun = wash(c, surface, 746, gleam + "40", gleam + "0b", gleam + "00");
  c.fillStyle = sun;
  for (let i = 0; i < 32; i++) {
    const x = 800 + sin(i * 13.7) * 727;
    const end = x * 1.5 - 540;
    const w = 5 + (i * 47) % 94;
    c.globalAlpha = 0.22 + (i % 5) / 8;
    c.beginPath();
    c.moveTo(x, surface);
    c.lineTo(x + w, surface);
    c.lineTo(end + 2 * w, 746);
    c.lineTo(end, 746);
    c.fill();
  }
  c.globalAlpha = 1;
  for (let i = 1; i < 60; i++) {
    light(c, (i * 613) % 1600, (i * 83) % 900, 7 + i * 37 % 62, gleam + "13");
  }

  switch (habitat) {
    case "pond":
      lilies(c);
      break;
    case "barrel":
      for (let i = 0; i < 12; i++) {
        c.save();
        c.translate(i * 140, surface);
        path(c, "M0 0Q-29 263 0 705M6 136Q21 242 8 366M135 198Q108 473 132 607", null, "#46273e52", 8);
        oval(c, 60, 165 + i * 71 % 365, 17, 63, null, "#f7b97a21", 5);
        c.restore();
      }
      path(c, "M0 613Q800 744 1600 613", null, "#34294164", 58);
      path(c, "M0 583Q800 714 1600 583", null, "#f5cf924c", 5);
      break;
    case "birdbath":
      path(c, "M0 306Q52 695 270 753Q800 832 1330 753Q1548 695 1600 306V900H0Z", "#463e65", "#d6cbcb", 14);
      for (let i = 0; i < 3; i++) {
        c.save();
        c.translate(i * 611 + 186, i === 1 ? 741 : 661);
        c.rotate(i * 0.64 - 0.5);
        path(c, "M-86 5Q-91 -49 88 -26Q38 33 -21 23L-31 16L-32 23Q-67 25 -86 5Z", "#fbe3fc49");
        path(c, "M-118 23Q-30 -18 68 -20M-45 -4L-25 -26M-17 -11L19 12M-77 6L-54 17", null, "#e6e3ff73", 3);
        c.restore();
      }
      break;
    case "pool":
      for (let i = 0; i < 12; i++) {
        for (let j = 0; j < 5; j++) {
          c.strokeStyle = "#c7ffff29";
          c.lineWidth = 4;
          c.strokeRect(i * 150, surface + j * 150, 150, 150);
          if (j === 0 && i % 2) {
            c.fillStyle = "#12298140";
            c.fillRect(i * 150, surface, 150, 150);
          }
        }
      }
      path(c, "M65 106V574Q65 656 126 656M251 106V574Q251 656 312 656M65 233H251M65 352H251M65 471H251", null, "#dafffe52", 20);
      break;
    case "tire":
      oval(c, 800, 357, 836, 453, null, "#1c2037", 129);
      for (let i = 0; i < 34; i++) {
        const a = TAU * i / 34;
        c.save();
        c.translate(800 + 836 * cos(a), 357 + 453 * sin(a));
        c.rotate(Math.atan2(836 * sin(a), 453 * cos(a)));
        path(c, "M-57 -17L0 29L57 -17", null, "#8795ab52", 14);
        c.restore();
      }
      break;
    case "puddle":
      path(c, "M0 450L99 695L390 780L773 739L1126 769L1501 711L1600 450V900H0Z", "#38354e", "#aca1a9", 5);
      for (let i = 0; i < 28; i++) {
        c.save();
        c.translate(i * 617 % 1600, 756 - i * 67 % 132);
        c.rotate(0.46 * sin(i));
        path(c, "M0 0L-62 -10L-42 -31L22 -33L58 -9Z", "#191f3c6b", "#ffd9ac35", 3);
        c.restore();
      }
      for (let i = 1; i < 57; i++) {
        c.save();
        c.translate(i * 593 % 1600, i * 47 % 119);
        path(c, "M0 0L-11 24", null, "#efe4ff80", 2);
        c.restore();
      }
      break;
    case "glass":
      path(c, "M0 136L94 150L135 721L237 785L56 745Z M1455 150L1532 137L1507 717L1372 792L1449 674Z", "#bfefff1c");
      path(c, "M42 144Q52 667 103 735C183 816 1410 836 1508 735Q1560 676 1579 132", null, "#c6f4ff51", 12);
      path(c, "M116 150L141 577M1500 245L1487 597M273 802Q754 871 1305 807", null, "#d4ffff64", 3);
      for (let i = 0; i < 44; i++) {
        const x = i % 2 ? 1497 + i % 47 : 47 + i % 53;
        const y = 194 + i * 157 % 523;
        const r = 2 + i * 23 % 10;
        oval(c, x, y, r, r, "#1a41755a", "#b5f5ff48");
        oval(c, x - r / 3, y - r / 2, r / 4, r / 7, "#ecffff80");
      }
      break;
    case "saucer":
      path(c, "M0 282Q65 700 210 743Q800 825 1390 743Q1535 700 1600 282V900H0Z", "#7d3e3e", "#ca855f", 9);
      for (let i = 0; i < 8; i++) {
        c.save();
        c.translate(i % 2 ? 1650 - 75 * i : i * 60, surface);
        c.scale(i % 2 ? -1 : 1, 0.5 + (i * 37 % 53) / 100);
        path(c, "M-35 0Q-78 115 10 217T15 512Q68 307 -8 229T-82 0Z", "#172a32bd");
        path(c, "M20 246Q103 302 80 435M-33 165Q-95 215 -72 323M25 463L-8 533", null, "#283839ad", 5);
        c.restore();
      }
      break;
    case "bowl":
      path(c, "M0 338C100 645 232 801 800 789C1368 801 1500 645 1600 338V900H0Z", "#515383", "#9cbbc6", 15);
      path(c, "M0 482C183 948 1417 948 1600 482", null, "#262858", 15);
      for (let i = 0; i < 5; i++) {
        c.save();
        c.translate(180 + 310 * i, 590 + 90 * sin(i * 0.79));
        c.rotate((i - 2) * 0.24);
        path(c, "M-38 13Q0 -55 38 13Q61 53 0 38Q-61 53 -38 13Z", "#a6bce821");
        for (let j = -1.5; j < 2; j++) oval(c, j * 31, -53 + j * j * 9, 13, 19, "#a6bce821");
        c.restore();
      }
      break;
    case "drain":
      oval(c, 801, 810, 857, 237, "#16232991", "#b59d7c66", 22);
      oval(c, 801, 810, 777, 193, "#46545788", "#141d31aa", 10);
      for (let i = -5; i <= 5; i++) {
        oval(c, 800 + 126 * i, 783 + i * i * 4, 36, 140, "#080e1ea1", "#adb4a43d", 6);
      }
      break;
    case "vase":
      for (let i = 0; i < 6; i++) {
        c.save();
        c.translate(i % 2 ? 1660 - 95 * i : i * 115, surface);
        c.scale(i % 2 ? -1 : 1, 1);
        c.rotate((i - 2) * 0.13);
        path(c, "M0 0Q139 244 -12 779M83 226Q88 367 31 571", null, "#0e2735ae", 30);
        path(c, "M56 360Q222 334 198 110Q41 253 56 360M41 511Q-108 532 -73 333Q38 425 41 511", "#192737aa");
        path(c, "M56 360L169 184M41 511L-49 391", null, "#c1c79c28", 3);
        c.restore();
      }
      path(c, "M99 732Q96 607 212 681Q225 801 99 732M1223 773Q1337 635 1422 718Q1402 789 1223 773", "#ed84c366");
      break;
  }

  for (let i = 0; i < 140; i++) {
    const r = 3 + i * 23 % 49;
    oval(c, (i * 237) % 1600, 830 + 40 * sin(i * 37), r, r * 0.62, i % 2 ? "#08081c9c" : "#15172d9a");
  }
  const shade = c.createRadialGradient(800, 383, 220, 800, 383, 965);
  shade.addColorStop(0, "#04041700");
  shade.addColorStop(1, "#040417cc");
  c.fillStyle = shade;
  c.fillRect(0, 0, 1600, 900);
}

function motes(c: Brush, t: number, life: Life) {
  for (let i = 0; i < 136; i++) {
    const z = 1 + i % 4;
    const x = (i * 491 + 1660 + (3 * t * z + 12 * sin(t + i)) % 1640) % 1640 - 20;
    const y = 803 - (i * 197 + t * (4 + 3 * z)) % 645;
    if (i % 13 === 0) {
      oval(c, x, y, z + 1, z + 1, null, "#bcecff50");
      oval(c, x - 1, y - 2, 1.3, 0.8, "#f1ffff7c");
    } else {
      oval(c, x, y, z * 0.68, z * 0.47, i % 3 ? "#b8e9ff59" : "#dbc3ba59");
    }
  }
  // Short, tapered streaks point down-current even while it changes strength.
  const pool = life.habitat === "pool";
  if (!pool && Math.abs(life.current) < 0.05) return;
  for (let i = 0; i < 24; i++) {
    const y = 186 + i * 223 % 554 + 8 * sin(i + t);
    const current = pool ? poolCurrent((y - surface) / 75) : life.current;
    const x = ((i * 413 + Math.sign(current) * t * 157) % 1800 + 1800) % 1800 - 100;
    c.save();
    c.translate(x, y);
    c.scale(current, 1);
    path(c, "M0 0Q-39 -9 -93 8Q-34 -6 0 4Z", "#c2ffff42");
    c.restore();
  }
}

function waterline(c: Brush, y: number, t: number, warning: number, glint: string) {
  const danger = 1 - ease(0, 2.5, warning);
  c.save();
  c.translate(0, y);
  if (danger > 0) {
    c.globalAlpha = danger;
    oval(c, 800, -225 + 162 * danger, 560 + danger * 352, 125, "#0c071deb");
    c.fillStyle = wash(c, 0, 150, "#f3485ec9", "#c119426f", "#c1194200");
    c.fillRect(0, 0, 1600, 150);
    for (let i = 0; i < 4; i++) {
      const r = (t * 1.4 + i / 4) % 1;
      c.globalAlpha = danger * (1 - r);
      oval(c, 800, 0, r * 1150, r * 143, null, "#ff907d", 5);
    }
    c.globalAlpha = 1;
  }
  const swell = 3 + 10 * danger;
  c.beginPath();
  for (let x = 0; x <= 1600; x += 10) {
    c.lineTo(x, swell * (sin(t * 2 + x / 49) + 0.62 * sin(x / 29 - t * 3)));
  }
  c.lineWidth = 14;
  c.strokeStyle = glint + "25";
  c.stroke();
  c.lineWidth = 3;
  c.strokeStyle = danger > 0.4 ? "#ffad93" : glint;
  c.stroke();
  for (let i = 0; i < 57; i++) {
    const pulse = 1 + sin(i * 3 + t * 2);
    oval(c, i * 331 % 1600 + 9 * sin(t + i), 12 * sin(i * 17 + t), 15 * pulse, 1.3, glint + "68");
  }
  c.restore();
}

function ripple(c: Brush, x: number, y: number, t: number, size: number) {
  c.save();
  for (let i = 0; i < 3; i++) {
    const r = (i / 3 + t * 0.84) % 1;
    c.globalAlpha = 1 - r;
    oval(c, x, y, size * r, 0.13 * size * r, null, "#e1ffffaf", 2);
  }
  c.restore();
}

function plankton(c: Brush, t: number) {
  c.save();
  c.rotate(t * 0.94);
  const r = 1 + 0.12 * sin(4 * t);
  c.scale(r, r);
  oval(c, 0, 0, 11, 11, "#d9fd5580", "#d7ff77", 1.4);
  path(c, "M-9 0Q-7 -10 4 -8L9 1L2 8L-6 6Z", "#c6ed44");
  oval(c, -3, 2, 4, 4, "#ffffc6");
  oval(c, 3, -4, 2.5, 2.5, "#ffffa8");
  oval(c, 10, 9, 3, 3, "#d2ff74");
  oval(c, -11, -9, 1.8, 1.8, "#f1ffc1");
  c.restore();
}

function predator(c: Brush, p: Swimmer, t: number) {
  light(c, 0, 0, 81, "#ff203cb0");
  c.rotate(Math.atan2(p.vy, p.vx));
  for (const side of [-1, 1]) {
    c.save();
    c.scale(1, side);
    c.rotate(sin(t * 7) * 0.13);
    path(c, "M-12 2Q-47 34 -67 6L-33 12L-50 1Z", "#aa264c", "#ff8589", 1.6);
    path(c, "M-16 9L-29 28L-45 29M-4 15L-12 35L-26 43M11 12L18 31L8 44", null, "#ed6066", 3);
    path(c, "M8 12Q37 42 51 5L36 17L35 9L19 17Z", "#b11d43", "#ff897c", 2);
    c.restore();
  }
  path(c, "M-43 0Q-10 -35 17 -17Q39 0 17 17Q-10 35 -43 0Z", "#520f32", "#ff604e", 3);
  path(c, "M-27 -7L-18 0L-27 7M-11 -13L0 0L-11 13", null, "#ed2454", 5);
  oval(c, 14, 0, 9, 9, "#ff8866");
  oval(c, 16, 0, 5, 4, "#fff2c1");
}

// The head is the collection point. Curl the siphon back to the surface to
// breathe without letting a swimming tail poke through into the air.
function larva(c: Brush, p: Swimmer, t: number, depth: number, rival = false) {
  const shell = rival ? "#9f6d8d" : "#c8fff4";
  const core = rival ? "#5a315d" : "#246481";
  const wave = t * (9 + Math.min(7, Math.hypot(p.vx, p.vy) * 2));
  const angle = Math.atan2(p.vy + 0.4, Math.abs(p.vx) + 0.68);
  const breathe = 1 - ease(0.56, 1.2, p.y);
  c.save();
  if (p.vx < 0) c.scale(-1, 1);
  for (let i = 9; i >= 0; i--) {
    const length = 21 + i * 8.6;
    const bend = (i + 1) * 1.4 * sin(wave - i * 0.66);
    const x = -length * cos(angle) - bend * sin(angle);
    const y = -length * sin(angle) + bend * cos(angle);
    const r = i === 0 ? 15 : 10 - i * 0.51;
    c.save();
    c.translate(x, Math.max(r - depth, y * (1 - breathe) - depth * breathe * i / 9));
    c.rotate(angle * (1 - breathe) + 0.32 * sin(wave - i * 0.65));
    if (i === 9) path(c, "M0 0L-12 -5L-15 0M-3 3L-13 10M-3 4L-6 13", null, shell, 2);
    if (i % 2) path(c, "M0 -4L-5 -14M0 4L-7 14", null, shell, 1.2);
    oval(c, 0, 0, r * 0.83, r, core, shell, 2);
    oval(c, 1, -r * 0.27, r * 0.38, r * 0.45, shell);
    c.restore();
  }
  c.rotate(angle);
  path(c, "M6 -9Q13 -21 22 -18M9 7L24 4M9 7L23 11M9 7L19 16", null, shell, 2);
  oval(c, 0, 0, 15, 14, core, shell, 2.6);
  oval(c, 4, -3, 8, 8, "#fff9d9");
  oval(c, 6, -3, 5, 5, "#15152c");
  oval(c, 7, -5, 1.8, 1.8, "#ffffff");
  c.restore();
}

function egg(c: Brush, life: Life) {
  const t = life.age;
  const p = life.progress;
  const pulse = Math.pow(0.5 + 0.5 * cos(t * 5.6), 7);
  c.rotate(-0.32 + 0.03 * sin(t * 2) + 0.014 * pulse * sin(t * 68));
  light(c, -18, -62, 390, "#90deff40");
  for (let i = 0; i < 3; i++) {
    const r = (0.55 * t + i / 3) % 1;
    c.globalAlpha = (1 - r) * 0.35;
    oval(c, 0, 0, 126 + 176 * r, 222 + 125 * r, null, "#b7e3fe", 2);
  }
  c.globalAlpha = 1;
  const shell = path(c, "M0 -223C168 -219 157 206 0 224C-141 233 -178 -215 0 -223Z", "#101326", "#bdefff", 4);
  c.save();
  c.clip(shell);
  c.globalAlpha = 0.12 + 0.88 * ease(0, 0.83, p);
  c.fillStyle = wash(c, -226, 224, "#affaf1", "#70b7cd", "#3f3967");
  c.fillRect(-150, -227, 300, 457);
  const wiggle = sin(t * 4) * 7 + 4 * pulse;
  for (let i = 14; i >= 0; i--) {
    const a = i * 0.307 + 0.64;
    const x = 68 * cos(a) + wiggle * sin(i * 0.73 - 2 * t);
    const y = 139 * sin(a) + 12 * sin(t * 3.2 + i / 4);
    const r = i === 1 ? 34 : 25 - i * 0.93;
    oval(c, x, y, r, r * 1.13, "#192543", "#31456a", 3);
    if (!i) {
      oval(c, x + 10, y - 8, 10, 11, "#749eae");
      oval(c, x + 11, y - 9, 7, 7, "#14132c");
      oval(c, x + 13, y - 11, 3, 3, "#f8ffff");
    }
  }
  c.globalAlpha = 0.18 - 0.1 * p;
  for (let i = -7; i <= 7; i++) {
    for (let j = -4; j <= 4; j++) {
      oval(c, 37 * j + 17 * (i % 2), i * 34, 17, 20, null, "#d3fff8", 3);
    }
  }
  c.globalAlpha = 1;
  path(c, "M-88 -119Q-58 -229 50 -194Q-23 -199 -88 -119M-93 -99Q-125 6 -65 127Q-99 16 -93 -99", "#ceffffa3");
  c.globalAlpha = ease(0.72, 0.99, p);
  path(c, "M91 184L52 137L70 109L21 79L27 46L-22 7M65 107L96 93L129 103M26 51L61 34L62 7", null, "#d5ffff", 3);
  c.restore();
}

// The same indigo, banded adult develops inside the pupa and steps out of it.
function adult(c: Brush, t: number, legs: number, wings: number, buzz: number) {
  const ink = "#16132a";
  const rim = "#d4ecff";
  for (let side = -1; side <= 1; side += 2) {
    for (let i = -1; i <= 1; i++) {
      c.save();
      c.translate(i * 9 - 6, 10);
      c.scale(0.23 + 0.77 * legs, 0.32 + 0.68 * legs);
      const knee = i * 34 + side * 14;
      const toe = i * 68 + side * 18;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(knee, 5 + i * 4);
      c.lineTo(toe, 62);
      c.lineTo(toe + i * 12 + side * 5, 63);
      c.strokeStyle = "#cad7f4aa";
      c.lineWidth = 5;
      c.stroke();
      c.lineWidth = 3.5;
      c.strokeStyle = ink;
      c.stroke();
      oval(c, knee, 5 + i * 4, 3.5, 3.5, "#63587f");
      c.restore();
    }
  }
  c.save();
  c.rotate(0.43 + 0.04 * sin(3 * t));
  const tail = path(c, "M-8 -10Q-98 -35 -97 0Q-96 29 -8 11Z", wash(c, -21, 18, "#766b98", "#382d54", ink), rim, 1.4);
  c.clip(tail);
  path(c, "M-37 -20Q-49 0 -37 20M-51 -22Q-63 0 -51 22M-65 -22Q-77 0 -65 22M-79 -22Q-90 0 -79 22", null, "#aaa9cc", 5);
  c.restore();
  for (const side of [-1, 1]) {
    c.save();
    c.translate(-7, -13);
    c.rotate(0.22 + (0.74 + side * 0.26) * wings + 0.23 * buzz * sin(t * 108 + side));
    c.scale(0.38 + 0.62 * wings, 0.21 + 0.79 * wings);
    path(c, "M0 0C-18 -22 -112 -31 -123 -9C-138 25 -64 30 0 0Z", wash(c, -19, 20, "#fcffffdf", "#adcbff98", "#f3e9ffcf"), "#eeffff", 2);
    path(c, "M-1 0Q-66 -10 -116 -5M-48 -4L-76 -17M-19 -2L-78 18M-46 8L-108 13", null, "#64618e92", 1.5);
    c.restore();
  }
  const chitin = wash(c, -26, 25, "#837ca7", "#372c55", ink);
  oval(c, -4, 0, 27, 22, chitin, rim, 1.7);
  path(c, "M23 -8Q7 -38 14 -55M40 -13Q41 -37 56 -48", null, rim, 4);
  path(c, "M23 -8Q7 -38 14 -55M40 -13Q41 -37 56 -48", null, ink, 2.5);
  oval(c, 14, -55, 4, 4, ink, rim);
  oval(c, 56, -48, 4, 4, ink, rim);
  oval(c, 31, -1, 26, 25, chitin, rim, 1.8);
  path(c, "M44 10L105 56L41 17Z", ink, rim);
  for (let i = 0; i < 2; i++) {
    const x = 51 - i * 19;
    const r = 11 + i * 3;
    oval(c, x, -5, r, r + 1, "#f5f6ff", "#5d597e", 1.5);
    oval(c, x + 3, -4, r * 0.68, r * 0.7, ink);
    oval(c, x + 5, -7, 2.6, 2.6, "#ffffff");
  }
}

const caseLeft = "M0 -34Q-50 -32 -43 9Q-38 34 0 34L-9 15L2 7L-6 -9L3 -18Z";
const caseRight = "M0 -34C56 -37 64 38 0 34L-9 15L2 7L-6 -9L3 -18Z";
function casing(c: Brush, t: number, development: number, split: number, emerging: boolean) {
  c.save();
  c.globalAlpha *= 1 - split;
  for (let i = 8; i >= 0; i--) {
    const angle = i * 0.41;
    const x = -26 - 33 * sin(angle) + i * sin(t * 6) * 0.68;
    const y = 43 - 26 * cos(angle);
    const r = 12 - i * 0.72;
    if (i === 8) path(c, "M-20 68Q-4 47 8 56L-4 68L12 77Q0 84 -20 68Z", "#93d7df94", "#dfffff");
    oval(c, x, y, r, r, "#365777", "#a4dfde", 1.7);
  }
  for (const side of [-1, 1]) {
    c.save();
    c.translate(side * 64 * split, 34 * split);
    c.rotate(side * split);
    path(c, side < 0 ? "M-21 -26L-32 -42L-19 -46L-13 -29Z" : "M18 -27L17 -45L29 -43L25 -25Z", "#51849b", "#ccfffc", 1.5);
    path(c, side < 0 ? caseLeft : caseRight, "#4f94a889", "#d5fffe", 1.6);
    c.restore();
  }
  if (!emerging) {
    c.save();
    c.clip(path(c, "M0 -34Q-50 -32 -43 9Q-38 34 0 34C64 38 56 -37 0 -34Z", "#508598"));
    c.globalAlpha = 0.22 + 0.78 * ease(0.02, 0.86, development);
    c.scale(0.46, 0.46);
    adult(c, t, 0.35 * ease(0.12, 0.75, development), 0.25 * ease(0.38, 1, development), 0);
    c.restore();
  }
  path(c, "M-37 -5Q-35 -29 2 -29Q-20 -25 -37 -5M11 30Q38 27 42 3Q28 26 11 30", "#d4ffffa0");
  c.restore();
}

export class AquaticView {
  private readonly brush: Brush;
  private readonly scenery = document.createElement("canvas");
  private readonly pollen = document.createElement("canvas");
  private habitat?: Life["habitat"];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.brush = canvas.getContext("2d")!;
    this.scenery.width = 1600;
    this.scenery.height = 900;
    this.pollen.width = this.pollen.height = 96;
    light(this.pollen.getContext("2d")!, 48, 48, 48, "#cdff56a0");
  }

  draw(life: Life): void {
    const c = this.brush;
    const dpr = Math.min(devicePixelRatio, 2);
    const w = Math.round(this.canvas.clientWidth * dpr);
    const h = Math.round(this.canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (w !== this.canvas.width) this.canvas.width = w;
    if (h !== this.canvas.height) this.canvas.height = h;
    if (life.habitat !== this.habitat) {
      backdrop(this.scenery.getContext("2d")!, life.habitat);
      this.habitat = life.habitat;
    }
    c.setTransform(w / 1600, 0, 0, h / 900, 0, 0);
    c.lineJoin = c.lineCap = "round";
    const t = life.age;
    const emerging = life.phase === "emergence";
    const p = emerging ? life.progress : 0;
    const zoom = ease(0, 0.4, p);
    const line = surface + 446 * zoom;
    const correction = 1600 * h / (900 * w);
    const unit = Math.min(1, 1.4 / correction);
    const close = Math.min(1, 2.1 / correction);
    const x = waterX(life.x) * (1 - zoom) + 800 * zoom;
    const y = waterY(life.y);
    c.drawImage(this.scenery, 0, 0, 1600, 900 * line / surface);
    c.save();
    c.translate(0, line - surface);
    motes(c, t, life);
    c.restore();
    waterline(c, line, t, life.warning, palette[life.habitat][2]);

    c.save();
    if (life.phase === "egg") {
      c.globalAlpha = 0.56 - 0.32 * ease(0, 1, life.progress);
      c.fillStyle = "#030414";
      c.fillRect(0, 0, 1600, 900);
      c.globalAlpha = 1;
      c.translate(800, 446 + sin(t * 1.8) * 6);
      c.scale(correction * close, close);
      egg(c, life);
    } else if (emerging) {
      const split = ease(0.09, 0.51, p);
      const lift = ease(0.14, 0.58, p);
      const buzz = ease(0.72, 0.88, p);
      const size = 1.28 * unit * (1 - zoom) + 2.14 * close * zoom;
      const dy = (y - surface) * (1 - zoom) + 19 * size * zoom;
      ripple(c, x, line, t, 120 + 330 * zoom);
      if (split < 1) {
        c.save();
        c.translate(x, line + dy);
        c.scale(correction * size, size);
        casing(c, t, 1, split, true);
        c.restore();
      }
      // Dissolve the whole water pass together, so overlapping transparent
      // details don't linger when the 3D world comes into focus.
      if (p > 0.53) {
        c.globalCompositeOperation = "destination-out";
        c.globalAlpha = 0.95 * ease(0.53, 0.97, p);
        c.fillRect(0, 0, 1600, 900);
        c.globalCompositeOperation = "source-over";
      }
      c.globalAlpha = 1 - ease(0.9, 1, p);
      c.translate(x, line + dy * (1 - lift) - size * (73 * lift + buzz * (19 + sin(t * 16) * 2)));
      const scale = size * (0.46 + 0.54 * lift);
      c.scale(correction * scale, scale);
      light(c, 0, 0, 170, "#cbfaff50");
      adult(c, t, 0.35 + 0.65 * ease(0.24, 0.56, p), 0.25 + 0.75 * ease(0.46, 0.8, p), buzz);
    } else {
      if (life.phase === "larva") {
        for (const food of life.food) {
          c.save();
          c.translate(waterX(food.x), waterY(food.y));
          c.scale(correction * unit, unit);
          c.drawImage(this.pollen, -48, -48);
          plankton(c, t + food.x + food.y);
          c.restore();
        }
        if (life.rival) {
          const r = life.rival;
          c.save();
          c.translate(waterX(r.x), waterY(r.y));
          c.scale(correction * unit, unit);
          larva(c, r, t + 1, 75 * r.y / unit, true);
          c.restore();
        }
      }
      if (life.predator) {
        c.save();
        c.translate(waterX(life.predator.x), waterY(life.predator.y));
        c.scale(correction * unit, unit);
        predator(c, life.predator, t);
        c.restore();
      }
      if (life.y <= 0.6) ripple(c, x, surface, t, 111);
      c.translate(x, y);
      const size = unit * (life.phase === "pupa" ? 1.28 : 0.68 + life.instar * 0.15);
      c.scale(correction * size, size);
      const hurt = life.hurt > 0 && sin(t * 29) > 0;
      light(c, 0, 0, 89, hurt ? "#ff3d67e0" : "#9affff67");
      if (hurt) c.globalAlpha = 0.65;
      if (life.phase === "pupa") {
        c.rotate(0.09 * sin(t * 3) + 0.15 * life.vy);
        casing(c, t, life.progress, 0, false);
      } else {
        if (life.molt > 0) {
          c.save();
          c.translate(0, 90 * (1 - life.molt));
          c.scale(0.86, 0.86);
          c.globalAlpha = 0.5 * life.molt;
          larva(c, life, t - 0.4, 75 * life.y / size);
          c.restore();
        }
        larva(c, life, t, 75 * life.y / size);
      }
    }
    c.restore();
  }
}
