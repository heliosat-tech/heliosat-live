// Places the lines one after another, with their pauses: a breath between lines, a longer one between chapters, and room for
// the title and for the credits. `lines` gives, for each id, how long it lasts and when each of its words is said.
const BREATH = 0.55,
  CHAPTER = 2.1,
  START = 2.2,
  CARD = 5.2,
  CREDITS = 9;
/** Pauses that are not the usual one, after the line: a question needs time to sink in. */
const AFTER = { p2: 0.75, s4: 1.1, d3: 0.9, t5: 1.7, m5: 0.7, m8: 1.2, h2: 0.9, h3: 0.8, k2: 1.1, c2: 0.8, c3: 0.8, a1: 0.8 };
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
      at += length + (k < chapter.lines.length - 1 ? (AFTER[l.id] ?? BREATH) : 0);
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
