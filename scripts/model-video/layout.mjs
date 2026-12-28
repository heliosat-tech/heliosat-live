// Places the lines one after another, with their pauses: a breath between lines, a longer one between chapters, and room for
// the title and for the credits. `lines` gives, for each id, how long it lasts and when each of its words is said.
const BREATH = 0.55,
  CHAPTER = 2.1,
  START = 2.2,
  CARD = 5.2,
  CREDITS = 9;
/** Pauses that are not the usual one, after the line: a question needs time to sink in, and a drawing that has just been finished
 *  needs time to be seen, because the next one comes 0.4 s before the next line. */
const AFTER = {
  p2: 0.75,
  s1: 0.8,
  s2: 0.9,
  s3: 1.2,
  d2: 1.7,
  d3: 1.3,
  t2: 1.2,
  t3: 1,
  t8: 1.4,
  t5: 1.7,
  t6: 1,
  m1: 0.9,
  m9: 0.8,
  m3: 1.9,
  m4: 0.8,
  m5: 0.7,
  m7: 1.4,
  h2: 0.9,
  h3: 1.4,
  k1: 0.9,
  k2: 1.1,
  k3: 1.2,
  k4: 1,
  c1: 1.2,
  c2: 1.3,
  c3: 1.3,
  o1: 1.2,
  o2: 1,
  a1: 0.8,
};
/** The same for the last line of a chapter, on top of the pause between chapters. */
const LAST = { s4: 0.6, d4: 0.3, t7: 0.4, m8: 0.8, h4: 1.3, k5: 1.1, c4: 0.6, o3: 0.6, a3: 1 };
export function layout(chapters, lines) {
  let at = START;
  const round = v => Math.round(v * 1000) / 1000,
    list = [];
  let card = null;
  for (const [n, chapter] of chapters.entries()) {
    const start = n ? at - CHAPTER / 2 : 0,
      own = [];
    for (const [k, l] of chapter.lines.entries()) {
      const { length, words } = lines[l.id];
      own.push({ id: l.id, start: round(at), end: round(at + length), words: words.map(([w, a, b]) => [w, round(at + a), round(at + b)]) });
      at += length + (k < chapter.lines.length - 1 ? (AFTER[l.id] ?? BREATH) : (LAST[l.id] ?? 0));
    }
    if (n === 0) {
      card = { start: round(at + 0.9), end: round(at + 0.9 + CARD) };
      at += CARD + 0.9;
    }
    list.push({ id: chapter.id, title: chapter.title, start: round(start), lines: own });
    at += CHAPTER;
  }
  list.forEach((c, k) => {
    c.end = k < list.length - 1 ? list[k + 1].start : round(at - CHAPTER + CREDITS);
  });
  return { duration: list.at(-1).end, card, credits: { start: round(at - CHAPTER + 0.6), end: list.at(-1).end }, chapters: list };
}
