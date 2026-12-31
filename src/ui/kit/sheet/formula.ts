/**
 * Les formules du tableur : =SOMME(A1:A9), =SI(B2>10;"oui";"non"), =A1*1,2. Noms français et anglais, « ; » entre deux
 * arguments, ou « , » quand elle ne sépare pas des décimales. Fonctions pures, testées dans formula.spec.ts.
 */
export interface Cell {
  /** Ce qui est tapé : un texte, un nombre, ou une formule qui commence par « = » */
  v: string | number;
  bold?: boolean;
  format?: 'number' | 'money' | 'percent' | 'date';
}
export type Cells = Record<string, Cell>;
export type Value = number | string | boolean | null;
/** Montrée dans la cellule à la place de sa valeur */
export class FormulaError extends Error {}

/* ---- Adresses : « B12 » ↔ colonne 1, ligne 11 ------------------------------------------------------------------------ */
export function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}
const columnIndex = (name: string): number =>
  [...name].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
export const address = (column: number, row: number): string => `${columnName(column)}${row + 1}`;
export function parseAddress(name: string): { column: number; row: number } | null {
  const match = /^\$?([A-Z]{1,3})\$?([1-9]\d{0,5})$/.exec(name);
  return match ? { column: columnIndex(match[1]!), row: Number(match[2]) - 1 } : null;
}

/** Une formule copiée ailleurs suit : A1 devient A2 une ligne plus bas, $A$1 ne bouge pas */
export function shiftFormula(formula: string, columns: number, rows: number): string {
  return formula.replace(
    /"[^"]*"|(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d{0,5})(?![\w(])/g,
    (whole: string, fixedColumn: string, column: string, fixedRow: string, row: string) => {
      if (whole.startsWith('"')) return whole;
      const c = columnIndex(column.toUpperCase()) + (fixedColumn ? 0 : columns);
      const r = Number(row) + (fixedRow ? 0 : rows);
      return c < 0 || r < 1 ? '#REF!' : `${fixedColumn}${columnName(c)}${fixedRow}${r}`;
    },
  );
}

/* ---- Ce qui est tapé ----------------------------------------------------------------------------------------------- */
/** « 1 234,50 », « 12 % », « 30 € » sont des nombres ; null : du texte */
export function typedNumber(text: string): { value: number; format?: Cell['format'] } | null {
  const plain = text.replace(/[\s\u00a0\u202f]/g, '');
  const match = /^(€|\$|£)?([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))(%|€|\$|£|CHF)?$/.exec(plain);
  if (!match) return null;
  const value = Number(match[2]!.replace(',', '.'));
  if (match[3] === '%') return { value: value / 100, format: 'percent' };
  return { value, ...((match[1] || match[3]) && { format: 'money' as const }) };
}

/* ---- Lire une formule ------------------------------------------------------------------------------------------------ */
type Token =
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'name'; value: string }
  | { kind: 'sign'; value: string };

function tokens(source: string, commaDecimals: boolean): Token[] {
  const found: Token[] = [];
  const pattern =
    /\s+|(\d+(?:[.,]\d+)?|\.\d+)|"((?:[^"]|"")*)"|(#REF!)|(\$?[A-Za-zÀ-ÿ_][\wÀ-ÿ.$]*)|(<>|<=|>=|[-+*/^&=<>():;,%])/y;
  let at = 0;
  while (at < source.length) {
    pattern.lastIndex = at;
    const match = pattern.exec(source);
    if (!match) throw new FormulaError('#ERREUR!');
    let [whole] = match;
    const [, number, text, broken, name, sign] = match;
    if (broken) throw new FormulaError('#REF!');
    if (number !== undefined) {
      if (number.includes(',') && !commaDecimals) whole = number.slice(0, number.indexOf(','));
      found.push({ kind: 'number', value: Number(whole.replace(',', '.')) });
    } else if (text !== undefined) found.push({ kind: 'text', value: text.replaceAll('""', '"') });
    else if (name) found.push({ kind: 'name', value: name.toUpperCase() });
    else if (sign) found.push({ kind: 'sign', value: sign });
    at += whole.length;
  }
  return found;
}

/** Une valeur seule, ou celles d'une plage */
type Argument = Value | Value[];
const list = (args: Argument[]): Value[] => args.flat();
const numbers = (args: Argument[]): number[] =>
  list(args).filter((value): value is number => typeof value === 'number');

function toNumber(value: Argument): number {
  const single = Array.isArray(value) ? value[0] : value;
  if (single === null || single === undefined || single === '') return 0;
  if (typeof single === 'number') return single;
  if (typeof single === 'boolean') return Number(single);
  const typed = typedNumber(single);
  if (!typed) throw new FormulaError('#VALEUR!');
  return typed.value;
}
const toText = (value: Argument): string => {
  const single = Array.isArray(value) ? value[0] : value;
  if (single === null || single === undefined) return '';
  return typeof single === 'boolean' ? (single ? 'VRAI' : 'FAUX') : String(single);
};
const toBoolean = (value: Argument): boolean =>
  typeof value === 'string' ? value !== '' : Boolean(toNumber(value));
const divide = (a: number, b: number): number => {
  if (b === 0) throw new FormulaError('#DIV/0!');
  return a / b;
};
const rounded = (value: number, digits: number, round: (value: number) => number): number => {
  const unit = 10 ** digits;
  // 1,005 × 100 vaut 100,49999… : on arrondit ce qu'on lit
  return round(Number((value * unit).toPrecision(15))) / unit;
};
/** « >10 », « <>fait », « Paris » : la condition de NB.SI et SOMME.SI */
function matcher(condition: Argument): (value: Value) => boolean {
  const [, sign = '=', wanted = ''] = /^(<>|<=|>=|=|<|>)?(.*)$/s.exec(toText(condition)) ?? [];
  const number = typedNumber(wanted)?.value;
  return (value) => {
    if (number !== undefined && typeof value === 'number') return compare(sign, value, number);
    const equal = toText(value).toLowerCase() === wanted.toLowerCase();
    return sign === '<>' ? !equal : sign === '=' && equal;
  };
}
function compare(sign: string, a: Value, b: Value): boolean {
  const pair =
    typeof a === 'number' || typeof b === 'number'
      ? typeof a === 'string' || typeof b === 'string'
        ? [toText(a).toLowerCase(), toText(b).toLowerCase()]
        : [toNumber(a), toNumber(b)]
      : [toText(a).toLowerCase(), toText(b).toLowerCase()];
  const [left, right] = pair as [number, number];
  switch (sign) {
    case '=':
      return left === right;
    case '<>':
      return left !== right;
    case '<':
      return left < right;
    case '>':
      return left > right;
    case '<=':
      return left <= right;
    default:
      return left >= right;
  }
}

const FUNCTIONS: Record<string, (args: Argument[]) => Value> = {
  SUM: (args) => numbers(args).reduce((sum, value) => sum + value, 0),
  AVERAGE: (args) => divide(FUNCTIONS.SUM!(args) as number, numbers(args).length),
  MIN: (args) => (numbers(args).length ? Math.min(...numbers(args)) : 0),
  MAX: (args) => (numbers(args).length ? Math.max(...numbers(args)) : 0),
  COUNT: (args) => numbers(args).length,
  COUNTA: (args) => list(args).filter((value) => value !== null && value !== '').length,
  PRODUCT: (args) => numbers(args).reduce((product, value) => product * value, 1),
  MEDIAN: (args) => {
    const sorted = numbers(args).sort((a, b) => a - b);
    if (!sorted.length) throw new FormulaError('#NOMBRE!');
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
  },
  ROUND: ([value = 0, digits = 0]) => rounded(toNumber(value), toNumber(digits), Math.round),
  ROUNDUP: ([value = 0, digits = 0]) => rounded(toNumber(value), toNumber(digits), Math.ceil),
  ROUNDDOWN: ([value = 0, digits = 0]) => rounded(toNumber(value), toNumber(digits), Math.floor),
  INT: ([value = 0]) => Math.floor(toNumber(value)),
  ABS: ([value = 0]) => Math.abs(toNumber(value)),
  SQRT: ([value = 0]) => Math.sqrt(toNumber(value)),
  MOD: ([a = 0, b = 0]) => toNumber(a) - toNumber(b) * Math.floor(divide(toNumber(a), toNumber(b))),
  AND: (args) => list(args).every(toBoolean),
  OR: (args) => list(args).some(toBoolean),
  NOT: ([value = null]) => !toBoolean(value),
  CONCATENATE: (args) => list(args).map(toText).join(''),
  UPPER: ([value = '']) => toText(value).toUpperCase(),
  LOWER: ([value = '']) => toText(value).toLowerCase(),
  LEN: ([value = '']) => toText(value).length,
  LEFT: ([value = '', count = 1]) => toText(value).slice(0, toNumber(count)),
  RIGHT: ([value = '', count = 1]) => toText(value).slice(-toNumber(count) || Infinity),
  COUNTIF: ([range = [], condition = '']) => list([range]).filter(matcher(condition)).length,
  SUMIF: ([range = [], condition = '', sums]) => {
    const matches = matcher(condition);
    const values = list([sums ?? range]);
    return list([range]).reduce<number>((sum, value, at) => {
      const added = values[at];
      return matches(value) && typeof added === 'number' ? sum + added : sum;
    }, 0);
  },
  TODAY: () => new Date().toISOString().slice(0, 10),
};
const FRENCH: Record<string, string> = {
  SOMME: 'SUM',
  MOYENNE: 'AVERAGE',
  NB: 'COUNT',
  NBVAL: 'COUNTA',
  PRODUIT: 'PRODUCT',
  MEDIANE: 'MEDIAN',
  MÉDIANE: 'MEDIAN',
  ARRONDI: 'ROUND',
  'ARRONDI.SUP': 'ROUNDUP',
  'ARRONDI.INF': 'ROUNDDOWN',
  ENT: 'INT',
  RACINE: 'SQRT',
  ET: 'AND',
  OU: 'OR',
  NON: 'NOT',
  CONCAT: 'CONCATENATE',
  CONCATENER: 'CONCATENATE',
  CONCATÉNER: 'CONCATENATE',
  MAJUSCULE: 'UPPER',
  MINUSCULE: 'LOWER',
  NBCAR: 'LEN',
  GAUCHE: 'LEFT',
  DROITE: 'RIGHT',
  'NB.SI': 'COUNTIF',
  'SOMME.SI': 'SUMIF',
  AUJOURDHUI: 'TODAY',
  SI: 'IF',
  SIERREUR: 'IFERROR',
};

/** Plus grand qu'une feuille ne le sera : une plage folle ne bloque pas la page */
const LARGEST_RANGE = 20_000;

/** Calcule une formule, « = » compris. `read` donne la valeur d'une autre cellule. */
function evaluate(source: string, commaDecimals: boolean, read: (name: string) => Value): Value {
  const all = tokens(source.slice(1), commaDecimals);
  let at = 0;
  /** Une branche de SI qui n'est pas prise se lit sans se calculer */
  let idle = false;
  const peek = (value: string) => all[at]?.kind === 'sign' && all[at]!.value === value;
  const take = (value: string): boolean => {
    if (!peek(value)) return false;
    at += 1;
    return true;
  };
  const need = (value: string) => {
    if (!take(value)) throw new FormulaError('#ERREUR!');
  };
  const single = (value: Argument): Value => (Array.isArray(value) ? (value[0] ?? null) : value);

  function skip<T>(run: () => T): T {
    const before = idle;
    idle = true;
    try {
      return run();
    } finally {
      idle = before;
    }
  }
  function cellOrRange(name: string): Argument {
    const from = parseAddress(name);
    if (!from) throw new FormulaError('#NOM?');
    if (!take(':')) return idle ? 0 : read(address(from.column, from.row));
    const next = all[at++];
    const to = next?.kind === 'name' ? parseAddress(next.value) : null;
    if (!to) throw new FormulaError('#REF!');
    if (idle) return [];
    const [left, right] = [Math.min(from.column, to.column), Math.max(from.column, to.column)];
    const [top, bottom] = [Math.min(from.row, to.row), Math.max(from.row, to.row)];
    if ((right - left + 1) * (bottom - top + 1) > LARGEST_RANGE) throw new FormulaError('#REF!');
    const values: Value[] = [];
    for (let row = top; row <= bottom; row += 1)
      for (let column = left; column <= right; column += 1) values.push(read(address(column, row)));
    return values;
  }
  function call(typed: string): Argument {
    const name = FRENCH[typed] ?? typed;
    if (name === 'IF') {
      const yes = toBoolean(expression());
      const more = () => take(';') || take(',');
      const branch = (run: boolean) => (run ? expression() : skip(expression));
      const first: Argument = more() ? branch(yes) : true;
      const second: Argument = more() ? branch(!yes) : false;
      need(')');
      return yes ? first : second;
    }
    if (name === 'IFERROR') {
      const start = at;
      let value: Argument | undefined;
      try {
        value = expression();
      } catch (error) {
        if (!(error instanceof FormulaError)) throw error;
        at = start;
        skip(expression);
      }
      if (!take(';')) need(',');
      const other = value === undefined ? expression() : skip(expression);
      need(')');
      return value ?? other;
    }
    const args: Argument[] = [];
    if (!take(')')) {
      do args.push(expression());
      while (take(';') || take(','));
      need(')');
    }
    const run = FUNCTIONS[name];
    if (!run) throw new FormulaError('#NOM?');
    return idle ? 0 : run(args);
  }
  function primary(): Argument {
    const token = all[at++];
    if (!token) throw new FormulaError('#ERREUR!');
    if (token.kind === 'number' || token.kind === 'text') return token.value;
    if (token.kind === 'name') {
      if (take('(')) return call(token.value);
      if (token.value === 'VRAI' || token.value === 'TRUE') return true;
      if (token.value === 'FAUX' || token.value === 'FALSE') return false;
      return cellOrRange(token.value);
    }
    if (token.value !== '(') throw new FormulaError('#ERREUR!');
    const inside = expression();
    need(')');
    return inside;
  }
  function postfix(): Argument {
    let value = primary();
    while (take('%')) value = toNumber(value) / 100;
    return value;
  }
  // Comme Excel : -2^2 vaut 4
  function unary(): Argument {
    if (take('-')) return -toNumber(unary());
    if (take('+')) return unary();
    return postfix();
  }
  function power(): Argument {
    let left = unary();
    while (take('^')) left = toNumber(left) ** toNumber(unary());
    return left;
  }
  function product(): Argument {
    let left = power();
    for (;;) {
      if (take('*')) left = toNumber(left) * toNumber(power());
      else if (take('/')) {
        const by = toNumber(power());
        left = idle ? 0 : divide(toNumber(left), by);
      } else return left;
    }
  }
  function sum(): Argument {
    let left = product();
    for (;;) {
      if (take('+')) left = toNumber(left) + toNumber(product());
      else if (take('-')) left = toNumber(left) - toNumber(product());
      else return left;
    }
  }
  function joined(): Argument {
    let left = sum();
    while (take('&')) left = toText(left) + toText(sum());
    return left;
  }
  function expression(): Argument {
    let left = joined();
    for (;;) {
      const sign = ['=', '<>', '<=', '>=', '<', '>'].find(peek);
      if (!sign) return left;
      at += 1;
      left = compare(sign, single(left), single(joined()));
    }
  }
  const result = single(expression());
  if (at < all.length) throw new FormulaError('#ERREUR!');
  if (typeof result === 'number' && !Number.isFinite(result)) throw new FormulaError('#NOMBRE!');
  return result;
}

export interface Computed {
  value: Value;
  error: string | null;
  format?: Cell['format'];
}
/** Lit les cellules à la demande : chacune se calcule une fois, une boucle se voit */
export function calculator(cells: Cells, commaDecimals: boolean): (name: string) => Computed {
  const known = new Map<string, Computed>();
  const running = new Set<string>();
  function read(name: string): Computed {
    const done = known.get(name);
    if (done) return done;
    const cell = cells[name];
    let result: Computed;
    if (!cell || cell.v === '') result = { value: null, error: null };
    else if (typeof cell.v === 'number') result = { value: cell.v, error: null };
    else if (!cell.v.startsWith('=') || cell.v.length < 2) {
      const typed = typedNumber(cell.v);
      result = typed
        ? { value: typed.value, error: null, format: typed.format }
        : { value: cell.v, error: null };
    } else {
      if (running.has(name)) throw new FormulaError('#BOUCLE!');
      running.add(name);
      try {
        const value = evaluate(cell.v, commaDecimals, (other) => {
          const { value: found, error } = read(other);
          if (error) throw new FormulaError(error);
          return found;
        });
        result = { value, error: null };
      } catch (error) {
        if (!(error instanceof FormulaError)) throw error;
        result = { value: null, error: error.message };
      } finally {
        running.delete(name);
      }
    }
    known.set(name, result);
    return result;
  }
  return (name) => {
    try {
      return read(name);
    } catch (error) {
      if (error instanceof FormulaError) return { value: null, error: error.message };
      // Mille cellules qui s'appellent à la file
      if (error instanceof RangeError) return { value: null, error: '#BOUCLE!' };
      throw error;
    }
  };
}
