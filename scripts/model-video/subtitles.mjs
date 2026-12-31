// Pieces to write subtitles: when each word of a text is said, where to cut it, and how to write it in one or two rows.
const LONG = 84,
  HALF = 44,
  /** Words before which a sentence can be cut. */
  ENGLISH = /^(and|but|so|that|which|when|of|in|on|with|to|for|as|than|it)$/;
export const SPANISH = /^(y|e|o|pero|así|que|cuando|de|del|en|con|sin|para|por|como|a|al|porque|desde|hasta|si|lo|la|el|los|las|un|una)$/;
const UNITS =
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "),
  TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const spoken = n =>
  n < 20
    ? [UNITS[n]]
    : n < 100
      ? [TENS[Math.floor(n / 10)], ...(n % 10 ? [UNITS[n % 10]] : [])]
      : n < 1000
        ? [...(n < 200 ? ["a"] : [UNITS[Math.floor(n / 100)]]), "hundred", ...(n % 100 ? ["and", ...spoken(n % 100)] : [])]
        : [...spoken(Math.floor(n / 1000)), "thousand", ...(n % 1000 ? [...(n % 1000 < 100 ? ["and"] : []), ...spoken(n % 1000)] : [])];
/** What each written word sounds like, to find it among those that the narrator says. */
const sounds = word =>
  (
    word
      .toLowerCase()
      .replace(/(\d),(\d{3})/g, "$1$2")
      .match(/\d+\.\d+|\d+|[a-z']+/g) ?? []
  ).flatMap(bit =>
    /^(19|20)\d\d$/.test(bit)
      ? [bit.startsWith("20") ? "twenty" : "nineteen", ...spoken(Number(bit.slice(2)))]
      : bit.includes(".")
        ? [...spoken(Number(bit.split(".")[0])), "point", ...[...bit.split(".")[1]].map(d => UNITS[d])]
        : /^\d+$/.test(bit)
          ? spoken(Number(bit))
          : [bit.replace("'", "")],
  );

/** The words of the text with the time of each one. Both sides say the same, so the longest common run of sounds puts them together. */
export function placed(text, words) {
  const own = text.split(" "),
    a = own.flatMap((w, k) => sounds(w).map(s => [s, k])),
    b = words.flatMap(([w], k) => sounds(w).map(s => [s, k])),
    best = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i][0] === b[j][0] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const found = own.map(() => []);
  for (let i = 0, j = 0; i < a.length && j < b.length;)
    if (a[i][0] === b[j][0]) {
      found[a[i][1]].push(words[b[j][1]]);
      i++;
      j++;
    } else if (best[i + 1][j] >= best[i][j + 1]) i++;
    else j++;
  const out = own.map((word, k) => ({ word, start: found[k][0]?.[1] ?? null, end: found[k].at(-1)?.[2] ?? null }));
  out.forEach((w, k) => {
    if (w.start === null) w.start = w.end = out[k - 1]?.end ?? words[0][1];
  });
  return { out, share: found.filter(f => f.length).length / own.length };
}
/** Cuts a line in captions of up to two rows, where the sentence breathes. */
export function captions(words, joins = ENGLISH) {
  const n = words.length,
    size = (i, j) => words.slice(i, j).reduce((s, w) => s + w.word.length + 1, -1),
    cost = Array(n + 1).fill(Infinity),
    from = Array(n + 1).fill(0);
  cost[0] = 0;
  for (let j = 1; j <= n; j++)
    for (let i = j - 1; i >= 0; i--) {
      const long = size(i, j);
      if (long > LONG) break;
      const tail = words[j - 1].word,
        next = words[j]?.word.toLowerCase(),
        last = words.slice(i, j - 1).findLastIndex(w => /[.?!]$/.test(w.word)),
        stop =
          j === n || /[.?!]$/.test(tail)
            ? 0
            : /[,;:]$/.test(tail)
              ? 6
              : joins.test(next)
                ? 22
                : 45;
      const c =
        cost[i] +
        12 +
        stop +
        Math.max(0, 26 - long) * 1.2 +
        (words[j - 1].end - words[i].start < 1.1 ? 30 : 0) +
        (last < 0 ? 0 : 9) +
        // The first word or two of a sentence should not be left alone at the end of a caption.
        (stop && last >= 0 && size(i + last + 1, j) < 16 ? 25 : 0);
      if (c < cost[j]) {
        cost[j] = c;
        from[j] = i;
      }
    }
  const cuts = [];
  for (let j = n; j > 0; j = from[j]) cuts.unshift([from[j], j]);
  return cuts.map(([i, j]) => words.slice(i, j));
}
/** Two rows of about the same width, or one if it fits. */
export function rows(words) {
  const text = words.map(w => w.word).join(" ");
  if (text.length <= HALF) return text;
  let best = null;
  for (let k = 1; k < words.length; k++) {
    const a = words
        .slice(0, k)
        .map(w => w.word)
        .join(" "),
      b = words
        .slice(k)
        .map(w => w.word)
        .join(" "),
      score = Math.max(a.length, b.length) - (/[,.?!;:]$/.test(a) ? 7 : 0);
    if (!best || score < best[0]) best = [score, `${a}\n${b}`];
  }
  return best[1];
}
export const clock = t =>
  `${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor(t / 60) % 60).padStart(2, "0")}:${(t % 60).toFixed(3).padStart(6, "0")}`;
