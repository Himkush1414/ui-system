// The launcher's calculator: + - * / % ^ and brackets, decimals with a point
// or a comma. A small parser of our own: nothing is ever evaluated as code.
// Pure: scripts/test/launcher.test.mjs runs it in Node.

/** The value of `text` if it is a sum (has at least one operator), else null. */
export function calc(text: string): number | null {
  const src = text.replace(/\s+/g, "").replace(/,/g, ".").replace(/[×x]/g, "*").replace(/÷/g, "/");
  if (!src || !/^[\d.+\-*/%^()]+$/.test(src) || !/\d/.test(src) || !/[+\-*/%^]/.test(src.replace(/^[-+]/, ""))) return null;
  let i = 0;
  const peek = () => src[i];
  const num = (): number => {
    if (peek() === "(") {
      i++;
      const v = sum();
      if (peek() !== ")") throw new Error("bracket");
      i++;
      return v;
    }
    if (peek() === "-" || peek() === "+") {
      const sign = src[i++] === "-" ? -1 : 1;
      return sign * num();
    }
    const m = /^\d*\.?\d+(?:e[+-]?\d+)?|^\d+\./.exec(src.slice(i));
    if (!m) throw new Error("number");
    i += m[0].length;
    let v = Number(m[0]);
    if (peek() === "%") {
      i++;
      v /= 100;
    }
    return v;
  };
  const power = (): number => {
    const b = num();
    if (peek() === "^") {
      i++;
      return b ** power();
    }
    return b;
  };
  const product = (): number => {
    let v = power();
    while (peek() === "*" || peek() === "/") v = src[i++] === "*" ? v * power() : v / power();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (peek() === "+" || peek() === "-") v = src[i++] === "+" ? v + product() : v - product();
    return v;
  };
  try {
    const v = sum();
    return i === src.length && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** A result as people write it: no float noise (0.1+0.2 -> 0.3). */
export function formatNumber(v: number): string {
  const r = Number(v.toPrecision(12));
  return Math.abs(r) >= 1e15 || (r !== 0 && Math.abs(r) < 1e-9) ? r.toExponential(6) : String(r);
}
