/**
 * Pitch contours: the stored points of a tone (tonalMinimalPairs[].pitchCurve,
 * pitch 0..1 at even steps in time), smoothed into the one shape that the panel's
 * drawing, the 3D ribbon, its bead and the synthesised sound all follow.
 */

/**
 * Monotone cubic interpolation (Fritsch–Carlson) through `values` at even spacing,
 * sampled at `samples` even points. Unlike a plain spline it never overshoots,
 * so a level tone stays level and a rise never dips first.
 */
export function smoothContour(values: readonly number[], samples = 48): number[] {
  const n = values.length;
  if (n === 0) return [];
  if (n === 1) return Array(samples).fill(values[0]);

  const h = 1 / (n - 1);
  const delta = values.slice(1).map((v, i) => (v - values[i]) / h);
  const m = values.map((_, i) => {
    if (i === 0) return delta[0];
    if (i === n - 1) return delta[n - 2];
    return delta[i - 1] * delta[i] <= 0 ? 0 : (delta[i - 1] + delta[i]) / 2;
  });
  for (let i = 0; i < n - 1; i++) {
    if (delta[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / delta[i];
    const b = m[i + 1] / delta[i];
    const r = a * a + b * b;
    if (r > 9) {
      const t = 3 / Math.sqrt(r);
      m[i] = t * a * delta[i];
      m[i + 1] = t * b * delta[i];
    }
  }

  const out: number[] = [];
  for (let k = 0; k < samples; k++) {
    const x = k / (samples - 1);
    const i = Math.min(Math.floor(x / h), n - 2);
    const t = (x - i * h) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    out.push(
      (2 * t3 - 3 * t2 + 1) * values[i] +
        (t3 - 2 * t2 + t) * h * m[i] +
        (-2 * t3 + 3 * t2) * values[i + 1] +
        (t3 - t2) * h * m[i + 1],
    );
  }
  return out;
}

/** The value of a sampled contour at time t (0..1), between samples. */
export function contourAt(samples: readonly number[], t: number): number {
  const x = Math.min(Math.max(t, 0), 1) * (samples.length - 1);
  const i = Math.min(Math.floor(x), samples.length - 2);
  const f = x - i;
  return samples[i] * (1 - f) + samples[i + 1] * f;
}

const level = (v: number) => (v >= 0.5 ? "high" : "low");

/**
 * The contour in words, one level per syllable: "High then low", "Low then
 * high", "High throughout". `syllables` defaults to the number of H and L
 * letters in a melody such as "Low - High (LH)", else two.
 */
export function describeContour(values: readonly number[], melody?: string): string {
  const letters = melody?.match(/\(([HL]+)\)/)?.[1];
  const count = Math.max(1, letters?.length ?? 2);
  const per = values.length / count;
  const levels: string[] = [];
  for (let i = 0; i < count; i++) {
    const part = values.slice(Math.floor(i * per), Math.max(Math.floor((i + 1) * per), Math.floor(i * per) + 1));
    levels.push(level(part.reduce((a, b) => a + b, 0) / part.length));
  }
  const text = levels.every((l) => l === levels[0]) ? `${levels[0]} throughout` : levels.join(" then ");
  return text[0].toUpperCase() + text.slice(1);
}
