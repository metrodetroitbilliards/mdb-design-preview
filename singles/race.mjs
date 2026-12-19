// Independently expressed numeric behavior of the USAPL Single Race calculator,
// Shorter Race option, inspected 2026-11-21. See SOURCES.md.
const evenRound = n => n % 1 === 0.5 ? 2 * Math.round(n / 2) : Math.round(n);
export function shortRace(a, b) {
  if (![a,b].every(n => Number.isInteger(n) && n >= -90 && n <= 930)) throw Error('Enter whole-number Fargo ratings from -90 to 930.');
  const games = .018 * ((a + b) / 2) - 1.4;
  const p = 1 - 1 / (1 + 2 ** ((a - b) / 100));
  const raw = [(p * 14 + (1-p) * (7.4-.0062*b))*games*.75,
    ((1-p)*14 + p*(7.4-.0062*a))*games*.75];
  // Reject degenerate source-calculator cases, rather than inventing a race.
  if (raw.some(n => !Number.isFinite(n) || n <= 0)) throw Error('These ratings need an official race ruling; no automatic target available.');
  const high = Math.max(...raw), low = Math.min(...raw);
  const scaledLow = high > 99 ? low - low*((high-99)/high) : low;
  let scaledHigh = Math.min(high,99);
  if (low < 24) scaledHigh += scaledHigh*((24-low)/scaledLow);
  const hi = evenRound(Math.min(scaledHigh,99)), lo = evenRound(Math.max(scaledLow,24));
  return raw[0] >= raw[1] ? [hi,lo] : [lo,hi];
}
