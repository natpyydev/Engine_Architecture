/**
 * Tiny offline calculator for the tutor: arithmetic, percentages, a few functions and
 * temperature / power conversions. It parses the text itself (no eval), so it is safe.
 */

const WORD_OPS: [RegExp, string][] = [
  [/\bmultiplied by\b|\btimes\b/g, '*'],
  [/\bdivided by\b|\bover\b/g, '/'],
  [/\bto the power of\b|\bpower\b/g, '^'],
  [/\bplus\b|\band\b/g, '+'],
  [/\bminus\b|\bsubtract(?:ed)?\b/g, '-'],
  [/\bsquared\b/g, '^2'],
  [/\bcubed\b/g, '^3'],
  [/\bmod(?:ulo)?\b/g, '%'],
  [/\bsquare root of\b|\bsqrt of\b|\broot of\b/g, 'sqrt '],
  [/\bπ\b/g, 'pi'],
];

const LEAD = /^(?:please\s+)?(?:what(?:'s| is| are)?|whats|calculate|compute|solve|evaluate|work out|how much is|how many is|find|tell me)\s+(?:the\s+(?:value|result) of\s+)?/;

export function formatNumber(x: number): string {
  if (!isFinite(x)) return String(x);
  const r = Number(x.toPrecision(12));
  if (Math.abs(r) >= 1e15 || (Math.abs(r) < 1e-6 && r !== 0)) return r.toExponential(6).replace(/\.?0+e/, 'e');
  return String(r);
}

class Parser {
  private i = 0;
  constructor(private s: string) {}
  private peek() {
    while (this.s[this.i] === ' ') this.i++;
    return this.s[this.i];
  }
  done() {
    return this.peek() === undefined;
  }
  expr(): number {
    let v = this.term();
    for (;;) {
      const c = this.peek();
      if (c === '+') { this.i++; v += this.term(); }
      else if (c === '-') { this.i++; v -= this.term(); }
      else return v;
    }
  }
  private term(): number {
    let v = this.power();
    for (;;) {
      const c = this.peek();
      if (c === '*') { this.i++; v *= this.power(); }
      else if (c === '/') { this.i++; v /= this.power(); }
      else if (c === '%' && this.moduloFollows()) { this.i++; v %= this.power(); }
      else return v;
    }
  }
  /** "10 % 3" is modulo, "15%" / "15% of" is a percentage (handled in primary) */
  private moduloFollows() {
    let j = this.i + 1;
    while (this.s[j] === ' ') j++;
    return j < this.s.length && /[\d.(a-z-]/.test(this.s[j]);
  }
  private power(): number {
    const base = this.unary();
    if (this.peek() === '^') {
      this.i++;
      return Math.pow(base, this.power());
    }
    return base;
  }
  private unary(): number {
    const c = this.peek();
    if (c === '-') { this.i++; return -this.unary(); }
    if (c === '+') { this.i++; return this.unary(); }
    return this.primary();
  }
  private primary(): number {
    const c = this.peek();
    if (c === '(') {
      this.i++;
      const v = this.expr();
      if (this.peek() !== ')') throw new Error('missing )');
      this.i++;
      return v;
    }
    if (c !== undefined && /[\d.]/.test(c)) {
      const m = /^\d*\.?\d+(?:e[+-]?\d+)?|^\d+\.?/.exec(this.s.slice(this.i));
      if (!m) throw new Error('number');
      this.i += m[0].length;
      let v = parseFloat(m[0]);
      if (this.peek() === '%' && !this.moduloFollows()) { this.i++; v /= 100; }
      return v;
    }
    const m = /^[a-z]+/.exec(this.s.slice(this.i));
    if (!m) throw new Error('unexpected');
    this.i += m[0].length;
    const name = m[0];
    if (name === 'pi') return Math.PI;
    if (name === 'e') return Math.E;
    const fns: Record<string, (x: number) => number> = { sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, sin: Math.sin, cos: Math.cos, tan: Math.tan };
    const fn = fns[name];
    if (!fn) throw new Error('unknown');
    return fn(this.unary());
  }
}

/** Returns the formatted result of a pure math question, or null if it is not one. */
export function tryMath(question: string): string | null {
  let q = question.toLowerCase().trim().replace(/[?!]+$/, '').replace(/,(?=\d{3}\b)/g, '');
  q = q.replace(LEAD, '').replace(/\s*=\s*$/, '');
  if (!q) return null;

  // "15% of 80", "15 percent of 80"
  const pc = /^(-?\d*\.?\d+)\s*(?:%|percent)\s*of\s*(-?\d*\.?\d+)$/.exec(q);
  if (pc) {
    const r = (parseFloat(pc[1]) / 100) * parseFloat(pc[2]);
    return `${pc[1]}% of ${pc[2]} = ${formatNumber(r)}`;
  }

  q = q.replace(/(\d)\s*x\s*(?=[\d(])/g, '$1*').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\*\*/g, '^');
  for (const [re, to] of WORD_OPS) q = q.replace(re, to);
  q = q.replace(/\s+/g, ' ').trim();

  if (!/^[0-9a-z+\-*/^%().\s]+$/.test(q)) return null;
  if (!/\d|pi/.test(q)) return null;
  // must contain an operator or a function: a bare number is not a question
  if (!/[+\-*/^%]|sqrt|abs|ln|log|sin|cos|tan/.test(q.replace(/^-/, ''))) return null;
  // leftover words that are not math (e.g. "bring 2 apples") mean it is not a calculation
  const words = q.match(/[a-z]+/g) ?? [];
  if (words.some((w) => !['sqrt', 'abs', 'ln', 'log', 'sin', 'cos', 'tan', 'pi', 'e'].includes(w))) return null;

  try {
    const p = new Parser(q);
    const v = p.expr();
    if (!p.done()) return null;
    if (!isFinite(v)) return `${question.trim().replace(/[?]+$/, '')}: undefined (division by zero or invalid input)`;
    return `${q.replace(/\*/g, '×')} = ${formatNumber(v)}`;
  } catch {
    return null;
  }
}

const TEMP_UNIT: Record<string, 'c' | 'f' | 'k'> = { c: 'c', celsius: 'c', centigrade: 'c', f: 'f', fahrenheit: 'f', k: 'k', kelvin: 'k' };

/** "100 C to K", "212 fahrenheit in celsius", "150 kW to hp", "300 hp to kW" */
export function tryConversion(question: string): string | null {
  const q = question.toLowerCase().replace(/[?]+$/, '').replace(/degrees?|°|º/g, ' ').replace(/\s+/g, ' ');
  const t = /(-?\d*\.?\d+)\s*(celsius|centigrade|fahrenheit|kelvin|c|f|k)\s*(?:to|in|into|=)\s*(celsius|centigrade|fahrenheit|kelvin|c|f|k)\b/.exec(q);
  if (t) {
    const from = TEMP_UNIT[t[2]];
    const to = TEMP_UNIT[t[3]];
    const v = parseFloat(t[1]);
    const c = from === 'c' ? v : from === 'f' ? ((v - 32) * 5) / 9 : v - 273.15;
    const r = to === 'c' ? c : to === 'f' ? (c * 9) / 5 + 32 : c + 273.15;
    return `${formatNumber(v)} °${from.toUpperCase()} = ${formatNumber(r)} ${to === 'k' ? 'K' : '°' + to.toUpperCase()}`;
  }
  const p = /(-?\d*\.?\d+)\s*(kw|kilowatts?|hp|horsepower)\s*(?:to|in|into)\s*(kw|kilowatts?|hp|horsepower)\b/.exec(q);
  if (p) {
    const v = parseFloat(p[1]);
    const fromKw = p[2].startsWith('k');
    const toKw = p[3].startsWith('k');
    if (fromKw === toKw) return `${formatNumber(v)} ${fromKw ? 'kW' : 'hp'}`;
    return fromKw ? `${formatNumber(v)} kW = ${formatNumber(v * 1.34102)} hp` : `${formatNumber(v)} hp = ${formatNumber(v / 1.34102)} kW`;
  }
  return null;
}
