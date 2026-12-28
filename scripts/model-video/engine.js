// Small kit for the drawings of the video: time, colours, text, charts and glows, all on a 2D canvas.
// Everything depends only on the time asked for, so that any frame can be drawn on its own.
export const W = 1920,
  H = 1080;
export const ink = "#eff2f5",
  soft = "#a9b4c0",
  faint = "#6b7683",
  line = "#2a313a",
  back = "#090b0e",
  card = "#12161b";
/** One colour per idea, the same in every scene. */
export const SUN = "#ffb264",
  AIR = "#4796e0",
  SAT = "#dca6ff",
  MODEL = "#4fd8b0",
  RED = "#f05a5f";

// ---------- Time
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** From 0 to 1 while t goes from a to b. */
export const seg = (t, a, b) => clamp((t - a) / (b - a || 1e-9));
export const smooth = t => t * t * (3 - 2 * t);
export const inOut = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const out = t => 1 - (1 - t) ** 3;
export const outExpo = t => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
export const outBack = t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
/** Comes in at a and leaves at b. */
export const pulse = (t, a, b, fade = 0.5, away = fade) => Math.min(smooth(seg(t, a, a + fade)), 1 - smooth(seg(t, b - away, b)));
/** Always the same "random" number for the same n. */
export const hash = n => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const mixColour = (a, b, t) => {
  const p = c => [1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16)),
    [x, y] = [p(a), p(b)];
  return `#${x
    .map((v, k) =>
      Math.round(lerp(v, y[k], t))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};
export const alpha = (colour, a) => {
  const v = [1, 3, 5].map(k => parseInt(colour.slice(k, k + 2), 16));
  return `rgba(${v.join(",")},${a})`;
};

// ---------- Drawing
export class Pen {
  constructor(ctx) {
    this.c = ctx;
  }
  /** Draws with its own opacity, place and size, and leaves everything as it was. */
  group({ a = 1, x = 0, y = 0, s = 1, r = 0, ox = 0, oy = 0, mode }, draw) {
    if (a <= 0.002) return;
    const c = this.c;
    c.save();
    c.globalAlpha *= a;
    if (mode) c.globalCompositeOperation = mode;
    c.translate(x + ox, y + oy);
    if (r) c.rotate(r);
    if (s !== 1) c.scale(s, s);
    c.translate(-ox, -oy);
    draw(c);
    c.restore();
  }
  font(size, weight = 500) {
    this.c.font = `${weight} ${size}px Inter`;
    this.c.letterSpacing = `${size > 40 ? -0.028 * size : size > 26 ? -0.012 * size : 0}px`;
  }
  width(text, size, weight) {
    this.font(size, weight);
    return this.c.measureText(text).width;
  }
  text(text, x, y, { size = 30, weight = 500, fill = ink, align = "left", base = "alphabetic", a = 1, halo } = {}) {
    if (a <= 0.002) return 0;
    const c = this.c;
    c.save();
    c.globalAlpha *= a;
    this.font(size, weight);
    c.textAlign = align;
    c.textBaseline = base;
    if (halo) {
      c.lineJoin = "round";
      c.lineWidth = halo === true ? 10 : halo;
      c.strokeStyle = back;
      c.strokeText(text, x, y);
    }
    c.fillStyle = fill;
    c.fillText(text, x, y);
    const w = c.measureText(text).width;
    c.restore();
    return w;
  }
  /** Pieces of text one after another, each with its own look: [["B", { fill: SAT }], " = ", …]. Returns where each one starts. */
  rich(parts, x, y, { size = 30, weight = 500, fill = ink, align = "left", a = 1, base = "alphabetic" } = {}) {
    const list = parts.map(p => (Array.isArray(p) ? p : [p, {}])),
      wide = list.map(([t, o]) => this.width(t, o.size ?? size, o.weight ?? weight)),
      all = wide.reduce((p, q) => p + q, 0);
    let at = x - (align === "center" ? all / 2 : align === "right" ? all : 0);
    const places = [];
    list.forEach(([t, o], k) => {
      this.text(t, at, y + (o.dy ?? 0), { size, weight, fill, base, ...o, a: a * (o.a ?? 1) });
      places.push({ x: at, w: wide[k] });
      at += wide[k];
    });
    return places;
  }
  /** Words that come in one after another, broken into lines of a width. */
  words(text, x, y, wide, { size = 30, weight = 500, fill = ink, leading = 1.35, t = 1, align = "left", a = 1 } = {}) {
    this.font(size, weight);
    const lines = [[]];
    let at = 0;
    const space = this.c.measureText(" ").width;
    for (const word of text.split(/ |(?=\n)/)) {
      const own = word.replace("\n", ""),
        w = this.c.measureText(own).width;
      if ((at && at + w > wide) || word.startsWith("\n")) {
        lines.push([]);
        at = 0;
      }
      lines.at(-1).push([own, w]);
      at += w + space;
    }
    const total = lines.flat().length;
    let k = 0;
    lines.forEach((row, n) => {
      const all = row.reduce((p, [, w]) => p + w + space, -space);
      let px = x - (align === "center" ? all / 2 : 0);
      for (const [word, w] of row) {
        const e = out(seg(t * (total + 5), k, k + 5));
        this.text(word, px, y + n * size * leading + (1 - e) * 14, { size, weight, fill, a: e * a });
        px += w + space;
        k++;
      }
    });
    return lines.length;
  }
  line(points, { stroke = ink, width = 3, a = 1, dash, cap = "round", part = 1, from = 0 } = {}) {
    if (points.length < 2 || part <= 0 || a <= 0.002) return null;
    const c = this.c;
    c.save();
    c.globalAlpha *= a;
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.lineCap = cap;
    c.lineJoin = "round";
    if (dash) c.setLineDash(dash);
    const last = (points.length - 1) * part,
      first = (points.length - 1) * from,
      end = Math.floor(last),
      tip = at => {
        const k = Math.min(points.length - 2, Math.floor(at)),
          f = at - k;
        return [lerp(points[k][0], points[k + 1][0], f), lerp(points[k][1], points[k + 1][1], f)];
      };
    c.beginPath();
    c.moveTo(...tip(first));
    for (let k = Math.floor(first) + 1; k <= end; k++) c.lineTo(...points[k]);
    const head = tip(last);
    c.lineTo(...head);
    c.stroke();
    c.restore();
    return head;
  }
  shape(points, { fill, stroke, width = 2, a = 1 } = {}) {
    const c = this.c;
    c.save();
    c.globalAlpha *= a;
    c.beginPath();
    points.forEach((p, k) => (k ? c.lineTo(...p) : c.moveTo(...p)));
    c.closePath();
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke();
    }
    c.restore();
  }
  dot(x, y, r, { fill = ink, stroke, width = 2, a = 1 } = {}) {
    if (a <= 0.002 || r <= 0) return;
    const c = this.c;
    c.save();
    c.globalAlpha *= a;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke();
    }
    c.restore();
  }
  box(x, y, w, h, { r = 14, fill, stroke, width = 1.5, a = 1 } = {}) {
    if (a <= 0.002) return;
    const c = this.c;
    c.save();
    c.globalAlpha *= a;
    c.beginPath();
    c.roundRect(x, y, Math.max(0, w), Math.max(0, h), Math.max(0, Math.min(r, w / 2, h / 2)));
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke();
    }
    c.restore();
  }
  arrow(x0, y0, x1, y1, { stroke = ink, width = 4, head = 15, a = 1, part = 1 } = {}) {
    if (part <= 0.01 || a <= 0.002) return;
    const x = lerp(x0, x1, part),
      y = lerp(y0, y1, part),
      angle = Math.atan2(y1 - y0, x1 - x0),
      size = Math.min(head, Math.hypot(x - x0, y - y0)),
      c = this.c;
    c.save();
    c.globalAlpha *= a;
    c.strokeStyle = c.fillStyle = stroke;
    c.lineWidth = width;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x - Math.cos(angle) * size * 0.7, y - Math.sin(angle) * size * 0.7);
    c.stroke();
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - Math.cos(angle - 0.45) * size, y - Math.sin(angle - 0.45) * size);
    c.lineTo(x - Math.cos(angle + 0.45) * size, y - Math.sin(angle + 0.45) * size);
    c.closePath();
    c.fill();
    c.restore();
  }
  /** A soft light, added to what is behind. */
  glow(x, y, r, colour, a = 1) {
    if (a <= 0.002 || r <= 0) return;
    const c = this.c,
      g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, alpha(colour, 1));
    g.addColorStop(0.25, alpha(colour, 0.42));
    g.addColorStop(0.6, alpha(colour, 0.09));
    g.addColorStop(1, alpha(colour, 0));
    c.save();
    c.globalAlpha *= a;
    c.globalCompositeOperation = "lighter";
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
    c.restore();
  }
  clip(x, y, w, h, draw) {
    const c = this.c;
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    draw();
    c.restore();
  }
}

/** A frame with its axes: turns values into pixels and draws grid lines and labels. */
export class Chart {
  constructor(pen, { x, y, w, h, xs, ys, logX, logY }) {
    Object.assign(this, { p: pen, x, y, w, h, xs, ys, logX, logY });
  }
  px(v) {
    const [a, b] = this.xs,
      f = this.logX ? Math.log(v / a) / Math.log(b / a) : (v - a) / (b - a);
    return this.x + f * this.w;
  }
  py(v) {
    const [a, b] = this.ys,
      f = this.logY ? Math.log(v / a) / Math.log(b / a) : (v - a) / (b - a);
    return this.y + this.h - f * this.h;
  }
  at(list) {
    return list.map(([a, b]) => [this.px(a), this.py(b)]);
  }
  gridY(ticks, label = String, { a = 1, size = 22, part = 1, right } = {}) {
    for (const v of ticks) {
      const y = this.py(v);
      this.p.line(
        [
          [this.x, y],
          [this.x + this.w * part, y],
        ],
        { stroke: line, width: 1.5, a, cap: "butt" },
      );
      this.p.text(label(v), right ? this.x + this.w + 14 : this.x - 14, y, { size, fill: soft, align: right ? "left" : "right", base: "middle", a });
    }
  }
  ticksX(ticks, label = String, { a = 1, size = 22, lines } = {}) {
    for (const v of ticks) {
      const x = this.px(v);
      if (lines)
        this.p.line(
          [
            [x, this.y],
            [x, this.y + this.h],
          ],
          { stroke: line, width: 1.5, a, cap: "butt" },
        );
      this.p.text(label(v), x, this.y + this.h + 34, { size, fill: soft, align: "center", a });
    }
  }
  area(list, colour, { a = 0.2, part = 1 } = {}) {
    const n = Math.max(2, Math.ceil(list.length * part)),
      pts = this.at(list.slice(0, n));
    if (pts.length < 2) return;
    const c = this.p.c,
      g = c.createLinearGradient(0, this.y, 0, this.y + this.h);
    g.addColorStop(0, alpha(colour, a));
    g.addColorStop(1, alpha(colour, a * 0.05));
    this.p.shape([[pts[0][0], this.y + this.h], ...pts, [pts.at(-1)[0], this.y + this.h]], { fill: g });
  }
}

/** Numbers as the page writes them: 1,055 and 0.24. */
export const number = (v, digits = 0) => v.toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits });
