/** Round tick values, about `count` steps between both ends. */
export function niceStep(span: number, count: number) {
  const raw = Math.max(span, 1e-9) / count, power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map(factor => factor * power).find(step => step >= raw * 0.999)!;
}
export function scale(low: number, high: number, count = 4) {
  const step = niceStep(high - low, count), from = Math.floor(low / step + 1e-6), to = Math.max(from + 1, Math.ceil(high / step - 1e-6));
  return { domain: [from * step, to * step] as [number, number], ticks: Array.from({ length: to - from + 1 }, (_, k) => Number(((from + k) * step).toPrecision(10))) };
}
