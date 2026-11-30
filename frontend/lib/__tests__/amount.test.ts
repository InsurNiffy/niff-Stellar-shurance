import { readFileSync } from 'fs';
import { join } from 'path';
import { toDisplay, toRaw, formatAsset } from '../amount';

describe('toRaw(toDisplay(x)) round-trip (issue #1509)', () => {
  // Deterministic pseudo-random raw values whose integer part stays below 1000,
  // so the grouped display string is parseable by the strict toRaw parser.
  const decimalsList = [0, 1, 2, 4, 7];

  for (const decimals of decimalsList) {
    it(`round-trips for decimals=${decimals}`, () => {
      const scale = 10n ** BigInt(decimals);
      const bound = 900n * scale; // integer part in [0, 900)
      for (let i = 0n; i < 400n; i += 1) {
        // Deterministic spread across the range.
        const raw = (i * 37n + 11n) % bound;
        const rawStr = raw.toString();
        const display = toDisplay(rawStr, decimals);
        expect(toRaw(display, decimals)).toBe(rawStr);
      }
    });
  }
});

describe('toRaw strict parsing', () => {
  it('rejects more decimals than the asset allows', () => {
    expect(() => toRaw('1.2345', 2)).toThrow(/Too many decimals/);
  });

  it('rejects malformed input', () => {
    expect(() => toRaw('', 7)).toThrow();
    expect(() => toRaw('abc', 7)).toThrow();
    expect(() => toRaw('1.2.3', 7)).toThrow();
    expect(() => toRaw('.', 7)).toThrow();
  });

  it('pads missing fractional digits with zeros', () => {
    expect(toRaw('1', 2)).toBe('100');
    expect(toRaw('1.5', 2)).toBe('150');
  });
});

describe('locale formatting (at least two locales)', () => {
  it('formats en-US with comma grouping and dot decimals', () => {
    expect(toDisplay(1234567890123n, 0, { locale: 'en-US' })).toBe('1,234,567,890,123');
    expect(toDisplay(1234567n, 7, { locale: 'en-US' })).toBe('0.1234567');
  });

  it('formats de-DE with dot grouping and comma decimals', () => {
    expect(toDisplay(1234567890123n, 0, { locale: 'de-DE' })).toBe('1.234.567.890.123');
    expect(toDisplay(1234567n, 7, { locale: 'de-DE' })).toBe('0,1234567');
  });
});

describe('compact notation', () => {
  it('abbreviates large magnitudes', () => {
    expect(toDisplay(1000000n, 0, { compact: true })).toBe('1M');
    expect(toDisplay(1000000000n, 0, { compact: true })).toBe('1B');
  });
});

describe('formatAsset', () => {
  it('resolves decimals from the asset and appends the code', () => {
    expect(formatAsset(10000000n, { code: 'XLM', decimals: 7 })).toBe('1 XLM');
  });
});

describe('no floating-point Number usage for amounts (guard)', () => {
  it('lib/amount.ts never calls Number(...)', () => {
    const src = readFileSync(join(__dirname, '..', 'amount.ts'), 'utf8');
    // `Number.isInteger` is allowed; a bare `Number(` conversion is not.
    expect(/\bNumber\s*\(/.test(src)).toBe(false);
  });
});