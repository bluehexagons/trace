// Use the high-resolution clock where available, while keeping the core
// usable in older runtimes that do not expose `performance` globally.
const now = (): number => globalThis.performance?.now() ?? Date.now();

// TODO: consider |> function calls

// Returns the index of the matching close delimiter for s[startIdx], allowing
// nested () and {} interleaved. Returns -1 if unbalanced.
const findMatchingClose = (s: string, startIdx: number, open: string, close: string): number => {
  let parens = 0;
  let braces = 0;
  for (let i = startIdx; i < s.length; i++) {
    const c = s[i];
    if (c === '(') parens++;
    else if (c === ')') {
      parens--;
      if (parens < 0) return -1;
      if (close === ')' && parens === 0 && braces === 0) return i;
    } else if (c === '{') braces++;
    else if (c === '}') {
      braces--;
      if (braces < 0) return -1;
      if (close === '}' && braces === 0 && parens === 0) return i;
    }
  }
  return -1;
};

const scanAFunction = (s: string): string | null => {
  if (s[0] !== '(') return null;
  const cp = findMatchingClose(s, 0, '(', ')');
  if (cp === -1) return null;
  if (s[cp + 1] !== '=' || s[cp + 2] !== '>' || s[cp + 3] !== '{') return null;
  const cb = findMatchingClose(s, cp + 3, '{', '}');
  if (cb === -1) return null;
  return s.substring(0, cb + 1);
};

const scanALambda = (s: string): string | null => {
  if (s[0] !== '(') return null;
  const cp = findMatchingClose(s, 0, '(', ')');
  if (cp === -1) return null;
  if (s[cp + 1] !== '=' || s[cp + 2] !== '>') return null;
  let i = cp + 3;
  while (i < s.length && s[i] !== ';') i++;
  return s.substring(0, Math.min(i + 1, s.length));
};

const scanFunction = (s: string): string | null => {
  const nm = /^[a-zA-Z_][\w.]*/.exec(s);
  if (nm === null) return null;
  const after = nm[0].length;
  if (s[after] !== '(') return null;
  const cp = findMatchingClose(s, after, '(', ')');
  if (cp === -1) return null;
  if (s[cp + 1] !== '=' || s[cp + 2] !== '>' || s[cp + 3] !== '{') return null;
  const cb = findMatchingClose(s, cp + 3, '{', '}');
  if (cb === -1) return null;
  return s.substring(0, cb + 1);
};

const scanLambda = (s: string): string | null => {
  const nm = /^[a-zA-Z_][\w.]*/.exec(s);
  if (nm === null) return null;
  const after = nm[0].length;
  if (s[after] !== '(') return null;
  const cp = findMatchingClose(s, after, '(', ')');
  if (cp === -1) return null;
  if (s[cp + 1] !== '=' || s[cp + 2] !== '>') return null;
  let i = cp + 3;
  while (i < s.length && s[i] !== ';') i++;
  return s.substring(0, Math.min(i + 1, s.length));
};

const scanFunctionCall = (s: string): string | null => {
  const nm = /^[a-zA-Z_][\w.]*/.exec(s);
  if (nm === null) {
    if (s.startsWith('()')) return '()';
    return null;
  }
  const after = nm[0].length;
  if (s[after] !== '(') return null;
  const cp = findMatchingClose(s, after, '(', ')');
  if (cp === -1) return null;
  return s.substring(0, cp + 1);
};

const scanTailCall = (s: string): string | null => {
  if (s[0] !== '>') return null;
  const inner = scanFunctionCall(s.substring(1));
  if (inner === null) return null;
  return '>' + inner;
};

const scanCodeBlock = (s: string): string | null => {
  if (s[0] !== '{') return null;
  const cb = findMatchingClose(s, 0, '{', '}');
  if (cb === -1) return null;
  return s.substring(0, cb + 1);
};

const scanBracketed = (s: string): string | null => {
  if (s[0] !== '[') return null;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '[') depth++;
    else if (s[i] === ']') {
      depth--;
      if (depth === 0) return s.substring(0, i + 1);
    }
  }
  return null;
};

const scanArrayRead = (s: string): string | null => {
  const nm = /^[a-zA-Z_][\w.]*/.exec(s);
  if (nm === null) return null;
  const after = nm[0].length;
  if (s[after] !== '[') return null;
  const sub = scanBracketed(s.substring(after));
  if (sub === null) return null;
  return s.substring(0, after + sub.length);
};

const enum TokenKind {
  null,

  variable,
  pointer,
  literal,
  percent,
  literalArray,

  negate,
  not,
  plusminus, // plus or minus (random)

  startGroup,
  endGroup,

  functionCall,
  tailCall,
  aFunction,
  function,
  aLambda,
  lambda,

  add,
  sub,
  mul,
  div,
  mod,
  pow,
  range,

  gt,
  lt,
  gteq,
  lteq,
  eq,
  neq,
  or,
  and,
  xor,

  ternaryTrue,
  ternaryFalse,
  blockStart,
  blockEnd,

  set,
  addSet,
  subSet,
  mulSet,
  divSet,
  modSet,
  powSet,
  increment,
  decrement,

  arrayCreate,
  arrayRead,

  statement,
  separator,
  beep,
}

type ScanRule = {
  kind: TokenKind;
  regex?: RegExp;
  scan?: (s: string) => string | null;
};

// find operand, [operator, operand]...
const operands: ScanRule[] = [
  {
    regex: /^@[^@]*@/,
    kind: TokenKind.beep,
  },
  {
    regex: /^-/,
    kind: TokenKind.negate,
  },
  {
    regex: /^\+-/,
    kind: TokenKind.plusminus,
  },
  {
    regex: /^!/,
    kind: TokenKind.not,
  },
  {
    scan: scanAFunction,
    kind: TokenKind.aFunction,
  },
  {
    scan: scanALambda,
    kind: TokenKind.aLambda,
  },
  {
    scan: scanFunction,
    kind: TokenKind.function,
  },
  {
    scan: scanLambda,
    kind: TokenKind.lambda,
  },
  {
    scan: scanFunctionCall,
    kind: TokenKind.functionCall,
  },
  {
    scan: scanTailCall,
    kind: TokenKind.tailCall,
  },
  {
    scan: scanArrayRead,
    kind: TokenKind.arrayRead,
  },
  {
    regex: /^[a-zA-Z_][\w.]*/,
    kind: TokenKind.variable,
  },
  {
    regex: /^-?[0-9.]+(\|-?[0-9.]+)+/,
    kind: TokenKind.literalArray,
  },
  {
    regex: /^(-?[0-9.]+%(?!%)|-?[0-9.]+%(?=%%))/,
    kind: TokenKind.percent,
  },
  {
    regex: /^-?[0-9.]+/,
    kind: TokenKind.literal,
  },
  {
    regex: /^;/,
    kind: TokenKind.statement,
  },
  {
    regex: /^\(/,
    kind: TokenKind.startGroup,
  },
  {
    // Code block as operand: `{ body }` is sugar for `() => { body }`
    scan: scanCodeBlock,
    kind: TokenKind.aFunction,
  },
  {
    scan: scanBracketed,
    kind: TokenKind.arrayCreate,
  },
  {
    regex: /^&/,
    kind: TokenKind.pointer,
  },
];

const operators: ScanRule[] = [
  {
    regex: /^@[^@]*@/,
    kind: TokenKind.beep,
  },
  {
    regex: /^\+=/,
    kind: TokenKind.addSet,
  },
  {
    regex: /^-=/,
    kind: TokenKind.subSet,
  },
  {
    regex: /^\*\*=/,
    kind: TokenKind.powSet,
  },
  {
    regex: /^\*=/,
    kind: TokenKind.mulSet,
  },
  {
    regex: /^\/=/,
    kind: TokenKind.divSet,
  },
  {
    regex: /^%%=/,
    kind: TokenKind.modSet,
  },
  {
    regex: /^\+\+/,
    kind: TokenKind.increment,
  },
  {
    regex: /^--/,
    kind: TokenKind.decrement,
  },

  {
    regex: /^\+/,
    kind: TokenKind.add,
  },
  {
    regex: /^-/,
    kind: TokenKind.sub,
  },
  {
    regex: /^\*\*/,
    kind: TokenKind.pow,
  },
  {
    regex: /^\*/,
    kind: TokenKind.mul,
  },
  {
    regex: /^\//,
    kind: TokenKind.div,
  },
  {
    regex: /^%%/,
    kind: TokenKind.mod,
  },
  {
    regex: /^~/,
    kind: TokenKind.range,
  },

  {
    regex: /^>=/,
    kind: TokenKind.gteq,
  },
  {
    regex: /^<=/,
    kind: TokenKind.lteq,
  },
  {
    regex: /^!=/,
    kind: TokenKind.neq,
  },
  {
    regex: /^==/,
    kind: TokenKind.eq,
  },
  {
    regex: /^</,
    kind: TokenKind.lt,
  },
  {
    regex: /^>/,
    kind: TokenKind.gt,
  },
  {
    regex: /^\|\|/,
    kind: TokenKind.or,
  },
  {
    regex: /^&&/,
    kind: TokenKind.and,
  },
  {
    regex: /^\^/,
    kind: TokenKind.xor,
  },

  {
    regex: /^=/,
    kind: TokenKind.set,
  },

  {
    regex: /^\?/,
    kind: TokenKind.ternaryTrue,
  },
  {
    regex: /^:/,
    kind: TokenKind.ternaryFalse,
  },
  {
    regex: /^{/,
    kind: TokenKind.blockStart,
  },
  {
    regex: /^}/,
    kind: TokenKind.blockEnd,
  },

  {
    regex: /^;/,
    kind: TokenKind.statement,
  },
  {
    regex: /^,/,
    kind: TokenKind.separator,
  },
  {
    regex: /^\)/,
    kind: TokenKind.endGroup,
  },
];

const opLevels = new Map<TokenKind, number>();
for (const t of [TokenKind.range]) {
  opLevels.set(t, 5);
}
for (const t of [TokenKind.pow]) {
  opLevels.set(t, 4);
}
for (const t of [TokenKind.mul, TokenKind.div, TokenKind.mod]) {
  opLevels.set(t, 3);
}
for (const t of [TokenKind.add, TokenKind.sub]) {
  opLevels.set(t, 2);
}
for (const t of [
  TokenKind.gt,
  TokenKind.lt,
  TokenKind.gteq,
  TokenKind.lteq,
  TokenKind.eq,
  TokenKind.neq,
]) {
  opLevels.set(t, 1);
}

type TraceToken = {
  kind: TokenKind;
  value: number;
  string: string;
  parsedArgs?: Trace[];
  parsedValues?: number[];
  callable?: { trace: Trace; params: string[] };
};

export type TraceStdlibCategory = 'loops' | 'arrays';

export type TraceStdlibOptions = {
  loops?: boolean;
  arrays?: boolean;
};

export type TraceRunOptions = {
  args?: number[];
  variables?: { [s: string]: number };
  memory?: TraceMemory;
  rand?: () => number;
  randomSeed?: number;
  timeoutMs?: number;
  maxSteps?: number;
  /** Retained array cells plus new array/argument-stack cells per run, including size headers. Default: 1,048,576. */
  maxArrayElements?: number;
  persist?: boolean;
  strict?: boolean;
  stdlib?: TraceStdlibOptions | boolean;
};

const allStdlibCategories: ReadonlyArray<TraceStdlibCategory> = ['loops', 'arrays'];

const resolveStdlibCategories = (
  opt: TraceStdlibOptions | boolean | undefined,
): Set<TraceStdlibCategory> => {
  if (opt === false) return new Set();
  const out = new Set<TraceStdlibCategory>();
  const o = opt === undefined || opt === true ? {} : opt;
  for (const c of allStdlibCategories) {
    if (o[c] !== false) out.add(c);
  }
  return out;
};

const defaultStdlibCategories: ReadonlySet<TraceStdlibCategory> = new Set(allStdlibCategories);

export type TraceRunStatus = 'completed' | 'timeout' | 'step-limit' | 'error';

export type TraceRunResult = {
  value: number | null;
  steps: number;
  runtimeMs: number;
  status: TraceRunStatus;
  error?: string;
};

/**
 * A reusable Trace execution environment.
 *
 * Pass the same memory object to multiple parsed programs (or repeated runs of
 * one program) to share variables, functions, and fixed-size arrays. Arrays
 * expose Trace's native 1-based layout: index 0 contains the declared size.
 */
export class TraceMemory {
  readonly variables = new Map<string, number>();
  readonly functions = new Map<string, Trace>();
  readonly arrays = new Map<string, Float64Array>();

  getVariable(name: string): number | undefined {
    return this.variables.get(name);
  }

  getArray(name: string): Float64Array | undefined {
    return this.arrays.get(name);
  }

  clear(): void {
    this.variables.clear();
    this.functions.clear();
    this.arrays.clear();
  }
}

type TraceRunContext = {
  logger?: typeof console.log;
  errorLogger?: typeof console.error;
  startedAt: number;
  steps: number;
  nextTimeoutCheck?: number;
  status: TraceRunStatus;
  error?: string;
  maxArrayElements?: number;
  arrayElements?: number;
};

const defaultMaxArrayElements = 1_048_576;

const chargeArrayElements = (length: number, context: TraceRunContext): void => {
  const maximum = context.maxArrayElements ?? defaultMaxArrayElements;
  const used = context.arrayElements ?? 0;
  if (!Number.isSafeInteger(length) || length < 0 || length > maximum - used) {
    throw new Error('Runtime error: array allocation limit exceeded');
  }
  context.arrayElements = used + length;
};

const allocateArray = (length: number, context: TraceRunContext): Float64Array => {
  chargeArrayElements(length, context);
  return new Float64Array(length);
};

const paramNamePattern = /^[a-zA-Z_][\w.]*$/;

// Tokens that make the preceding variable a write target rather than a read,
// so the strict unknown-variable check can be deferred to the write site which
// provides a more specific error message.
const writeTargets = new Set([
  TokenKind.set,
  TokenKind.addSet,
  TokenKind.subSet,
  TokenKind.mulSet,
  TokenKind.divSet,
  TokenKind.modSet,
  TokenKind.powSet,
  TokenKind.increment,
  TokenKind.decrement,
]);

const createSeededRandom = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
};

const parseParamList = (source: string) => {
  const start = source.indexOf('(');
  const end = source.indexOf(')', start + 1);
  if (start === -1 || end === -1 || end === start + 1) {
    return [];
  }

  return source
    .substring(start + 1, end)
    .split(',')
    .map((param) => param.trim())
    .filter((param) => param.length > 0);
};

const parseCallArgs = (source: string) => {
  const start = source.indexOf('(');
  const end = source.lastIndexOf(')');
  if (start === -1 || end === -1 || end === start + 1) {
    return [];
  }

  const args: string[] = [];
  const argSource = source.substring(start + 1, end);
  let parenLevel = 0;
  let braceLevel = 0;
  let argStart = 0;

  for (let i = 0; i < argSource.length; i++) {
    const char = argSource[i];
    if (char === '(') {
      parenLevel++;
    } else if (char === ')') {
      parenLevel--;
    } else if (char === '{') {
      braceLevel++;
    } else if (char === '}') {
      braceLevel--;
    } else if (char === ',' && parenLevel === 0 && braceLevel === 0) {
      args.push(argSource.substring(argStart, i).trim());
      argStart = i + 1;
    }
  }

  args.push(argSource.substring(argStart).trim());
  return args.filter((arg) => arg.length > 0);
};

class StackFrame {
  stack: Float64Array | null;
  tokens: TraceToken[];
  value = 0;
  lastValue = 0;
  values: number[] = [];
  operator = TokenKind.add;
  ops: TokenKind[] = [];
  setOp = TokenKind.add;
  lastVar = '';
  setVar = '';
  pendingArray = ''; // array name from most recent arrayRead operand
  pendingIndex = 0; // index from most recent arrayRead operand
  writeArray = ''; // array name captured by assignment operator
  writeIndex = 0; // index captured by assignment operator
  arrayWrite = false;
  newArray: Float64Array | null = null;
  valFn: Trace | null = null;
  sign: -1 | 1 = 1;
  not = false;
  ptr = false;
  i = 0;

  constructor(tokens: TraceToken[], stackLength: number, context: TraceRunContext) {
    this.tokens = tokens;
    this.stack = stackLength <= 0 ? null : allocateArray(stackLength, context);
  }
}
const applySetOp = (op: TokenKind, cur: number, val: number): number => {
  switch (op) {
    case TokenKind.set:
      return val;
    case TokenKind.addSet:
      return cur + val;
    case TokenKind.subSet:
      return cur - val;
    case TokenKind.mulSet:
      return cur * val;
    case TokenKind.divSet:
      return val === 0 ? 0 : cur / val;
    case TokenKind.modSet:
      return val === 0 || !Number.isFinite(val) ? 0 : cur % val;
    case TokenKind.powSet:
      return cur ** val;
    default:
      return cur;
  }
};

// A language name holds one value, even when its type changes between calls.
const bindValue = (
  name: string,
  value: number | Trace | Float64Array,
  vars: Map<string, number>,
  functions: Map<string, Trace>,
  arrays: Map<string, Float64Array>,
): void => {
  vars.delete(name);
  functions.delete(name);
  arrays.delete(name);
  if (typeof value === 'number') vars.set(name, value);
  else if (value instanceof Float64Array) arrays.set(name, value);
  else functions.set(name, value);
};

// Outside strict mode, a write past either end of an array is ignored.
const writeElement = (
  arrays: Map<string, Float64Array>,
  name: string,
  index: number,
  op: TokenKind,
  value: number,
  strict: boolean,
): number => {
  const arr = arrays.get(name);
  if (arr !== undefined && index >= 1 && index < arr.length) {
    return (arr[index] = applySetOp(op, arr[index], value));
  }
  if (strict) {
    if (arr === undefined) throw new Error(`Runtime error: write to unknown array "${name}"`);
    throw new Error(
      `Runtime error: index ${index} out of bounds for array "${name}" (size ${arr[0]})`,
    );
  }
  return value;
};

/**
 * Move past a ternary branch that does not run, stopping before the token that
 * ends it. Groups and nested ternaries belong to the branch around them.
 */
const skipBranch = (f: StackFrame, stopAtElse: boolean): void => {
  let groups = 0;
  let nested = 0;
  for (f.i++; f.i < f.tokens.length; f.i++) {
    switch (f.tokens[f.i].kind) {
      case TokenKind.statement:
      case TokenKind.separator:
        f.i--;
        return;
      case TokenKind.startGroup:
        groups++;
        break;
      case TokenKind.endGroup:
        if (groups === 0) {
          f.i--;
          return;
        }
        groups--;
        break;
      case TokenKind.ternaryTrue:
        if (groups === 0) nested++;
        break;
      case TokenKind.ternaryFalse:
        if (!stopAtElse || groups > 0) break;
        // The caller resumes after this token, at the first operand of the other case.
        if (nested === 0) return;
        nested--;
        break;
    }
  }
};

const closeStatement = (
  f: StackFrame,
  vars: Map<string, number>,
  functions: Map<string, Trace>,
  arrays: Map<string, Float64Array>,
  strict = false,
) => {
  if (f.newArray !== null) {
    if (f.setVar !== '') {
      bindValue(f.setVar, f.newArray, vars, functions, arrays);
      f.value = f.newArray[0];
    }
    f.newArray = null;
    f.setVar = '';
    f.pendingArray = '';
    f.arrayWrite = false;
    f.valFn = null;
    return;
  }

  if (f.setVar === '') {
    f.pendingArray = '';
    f.arrayWrite = false;
    f.valFn = null;
    return;
  }

  if (f.valFn !== null && f.setOp === TokenKind.set) {
    bindValue(f.setVar, f.valFn, vars, functions, arrays);
    f.value = 0;
    f.setVar = '';
    f.valFn = null;
    f.arrayWrite = false;
    return;
  }
  f.valFn = null;

  if (f.arrayWrite) {
    f.value = writeElement(arrays, f.writeArray, f.writeIndex, f.setOp, f.value, strict);
    f.setVar = '';
    f.writeArray = '';
    f.arrayWrite = false;
    return;
  }

  if (strict && f.setOp !== TokenKind.set && !vars.has(f.setVar)) {
    throw new Error(`Runtime error: compound assignment to undeclared variable "${f.setVar}"`);
  }

  const newVal = applySetOp(f.setOp, vars.get(f.setVar) ?? 0, f.value);
  bindValue(f.setVar, newVal, vars, functions, arrays);
  f.value = newVal;
  f.setVar = '';
  f.arrayWrite = false;
};

const intoOperands = new Set([
  TokenKind.function,
  TokenKind.lambda,
  TokenKind.statement,
  TokenKind.separator,
  TokenKind.pointer,
  TokenKind.negate,
  TokenKind.plusminus,
  TokenKind.not,
  TokenKind.startGroup,
]);

type StdlibContext = {
  vars: Map<string, number>;
  functions: Map<string, Trace>;
  arrays: Map<string, Float64Array>;
  rand: () => number;
  executionLimit: number;
  startedAt: number;
  maxSteps: number;
  context: TraceRunContext;
  strict: boolean;
  stdlibCategories: ReadonlySet<TraceStdlibCategory>;
  frame: StackFrame;
};

type StdlibFn = (args: Trace[], ctx: StdlibContext) => number;

const stdlibRegistry = new Map<string, { category: TraceStdlibCategory; fn: StdlibFn }>();

const evalArg = (arg: Trace | undefined, ctx: StdlibContext): number => {
  if (arg === undefined) return 0;
  return +(
    arg.run(
      [],
      null,
      ctx.vars,
      ctx.functions,
      ctx.arrays,
      ctx.rand,
      ctx.executionLimit,
      ctx.startedAt,
      ctx.maxSteps,
      ctx.context,
      ctx.strict,
      ctx.stdlibCategories,
    ) ?? 0
  );
};

// Resolve a callable from a parsedArg (Trace) — accepts a bare function-name
// reference, an anonymous function/lambda, or a code-block (which the parser
// has already lowered to an anonymous function token).
const resolveCallable = (
  arg: Trace | undefined,
  ctx: StdlibContext,
): { trace: Trace; params: string[] } | null => {
  if (arg === undefined) return null;
  const tk = arg.tokens;
  if (tk.length !== 1) return null;
  const t = tk[0];
  if (t.kind === TokenKind.variable) {
    const fnRef = ctx.functions.get(t.string);
    if (fnRef !== undefined) return { trace: fnRef, params: fnRef.callParams };
    return null;
  }
  if (
    t.kind === TokenKind.aFunction ||
    t.kind === TokenKind.function ||
    t.kind === TokenKind.aLambda ||
    t.kind === TokenKind.lambda
  ) {
    if (t.callable === undefined) {
      const isFn = t.kind === TokenKind.function || t.kind === TokenKind.aFunction;
      const body = isFn
        ? t.string.substring(t.string.indexOf('{') + 1, t.string.length - 1)
        : t.string.substring(
            t.string.indexOf('>') + 1,
            t.string.endsWith(';') ? t.string.length - 1 : t.string.length,
          );
      const sub = Trace.parse(body);
      sub.callParams = parseParamList(t.string);
      t.callable = { trace: sub, params: sub.callParams };
    }
    return t.callable;
  }
  return null;
};

const callCallable = (
  callable: { trace: Trace; params: string[] },
  callerArgs: number[],
  ctx: StdlibContext,
): number => {
  // Set declared parameters as globals (mirrors the existing function-call
  // convention) so named functions see their named params.
  for (let i = 0; i < callable.params.length; i++) {
    bindValue(callable.params[i], callerArgs[i] ?? 0, ctx.vars, ctx.functions, ctx.arrays);
  }
  return +(
    callable.trace.run(
      callerArgs,
      null,
      ctx.vars,
      ctx.functions,
      ctx.arrays,
      ctx.rand,
      ctx.executionLimit,
      ctx.startedAt,
      ctx.maxSteps,
      ctx.context,
      ctx.strict,
      ctx.stdlibCategories,
    ) ?? 0
  );
};

const resolveArrayName = (arg: Trace | undefined): string | null => {
  if (arg === undefined) return null;
  const tk = arg.tokens;
  if (tk.length === 1 && tk[0].kind === TokenKind.variable) return tk[0].string;
  return null;
};

const requireArray = (name: string | null, op: string, ctx: StdlibContext): Float64Array | null => {
  if (name === null) {
    if (ctx.strict)
      throw new Error(`Runtime error: ${op} requires a bare array variable as first argument`);
    return null;
  }
  const arr = ctx.arrays.get(name);
  if (arr === undefined) {
    if (ctx.strict) throw new Error(`Runtime error: ${op} on unknown array "${name}"`);
    return null;
  }
  return arr;
};

// --- loops ---

const evalCondOrCallable = (
  arg: Trace | undefined,
  callable: { trace: Trace; params: string[] } | null,
  ctx: StdlibContext,
): number => {
  if (callable !== null) return callCallable(callable, [], ctx);
  return evalArg(arg, ctx);
};

const stdlibWhile: StdlibFn = (args, ctx) => {
  if (args.length < 2) return 0;
  const cond = resolveCallable(args[0], ctx);
  const body = resolveCallable(args[1], ctx);
  let last = 0;
  while (true) {
    const c = evalCondOrCallable(args[0], cond, ctx);
    if (ctx.context.status !== 'completed') return 0;
    if (c === 0) break;
    last = evalCondOrCallable(args[1], body, ctx);
    if (ctx.context.status !== 'completed') return 0;
  }
  return last;
};

const stdlibFor: StdlibFn = (args, ctx) => {
  if (args.length < 3) return 0;
  const init = resolveCallable(args[0], ctx);
  const cond = resolveCallable(args[1], ctx);
  const body = resolveCallable(args[2], ctx);
  evalCondOrCallable(args[0], init, ctx);
  if (ctx.context.status !== 'completed') return 0;
  let last = 0;
  while (true) {
    const c = evalCondOrCallable(args[1], cond, ctx);
    if (ctx.context.status !== 'completed') return 0;
    if (c === 0) break;
    last = evalCondOrCallable(args[2], body, ctx);
    if (ctx.context.status !== 'completed') return 0;
  }
  return last;
};

const stdlibDoWhile: StdlibFn = (args, ctx) => {
  if (args.length < 2) return 0;
  const body = resolveCallable(args[0], ctx);
  const cond = resolveCallable(args[1], ctx);
  let last = 0;
  while (true) {
    last = evalCondOrCallable(args[0], body, ctx);
    if (ctx.context.status !== 'completed') return 0;
    const c = evalCondOrCallable(args[1], cond, ctx);
    if (ctx.context.status !== 'completed') return 0;
    if (c === 0) break;
  }
  return last;
};

stdlibRegistry.set('while', { category: 'loops', fn: stdlibWhile });
stdlibRegistry.set('for', { category: 'loops', fn: stdlibFor });
stdlibRegistry.set('dowhile', { category: 'loops', fn: stdlibDoWhile });

// --- arrays ---

// Array work can stay inside one interpreter token (or an empty callback).
// Check elapsed time separately without charging extra interpreter steps.
const arrayWorkTimedOut = (ctx: StdlibContext): boolean => {
  if (ctx.context.status !== 'completed') return true;
  if (now() - ctx.context.startedAt > ctx.executionLimit) {
    ctx.context.status = 'timeout';
    return true;
  }
  return false;
};

const stdlibForeach: StdlibFn = (args, ctx) => {
  const arr = requireArray(resolveArrayName(args[0]), 'foreach', ctx);
  if (arr === null) return 0;
  const cb = resolveCallable(args[1], ctx);
  if (cb === null) return 0;
  let last = 0;
  for (let i = 1; i < arr.length; i++) {
    if ((i & 1023) === 1 && arrayWorkTimedOut(ctx)) return 0;
    last = callCallable(cb, [arr[i], i], ctx);
    if (ctx.context.status !== 'completed') return 0;
  }
  return arrayWorkTimedOut(ctx) ? 0 : last;
};

const stdlibMapMut: StdlibFn = (args, ctx) => {
  const arr = requireArray(resolveArrayName(args[0]), 'mapmut', ctx);
  if (arr === null) return 0;
  const cb = resolveCallable(args[1], ctx);
  if (cb === null) return arr[0];
  for (let i = 1; i < arr.length; i++) {
    if ((i & 1023) === 1 && arrayWorkTimedOut(ctx)) return 0;
    arr[i] = callCallable(cb, [arr[i], i], ctx);
    if (ctx.context.status !== 'completed') return 0;
  }
  return arrayWorkTimedOut(ctx) ? 0 : arr[0];
};

const stdlibMap: StdlibFn = (args, ctx) => {
  const arr = requireArray(resolveArrayName(args[0]), 'map', ctx);
  if (arr === null) return 0;
  const out = allocateArray(arr.length, ctx.context);
  out[0] = arr[0];
  const cb = resolveCallable(args[1], ctx);
  if (cb !== null) {
    for (let i = 1; i < arr.length; i++) {
      if ((i & 1023) === 1 && arrayWorkTimedOut(ctx)) return 0;
      out[i] = callCallable(cb, [arr[i], i], ctx);
      if (ctx.context.status !== 'completed') return 0;
    }
  } else {
    for (let i = 1; i < arr.length; i++) {
      if ((i & 1023) === 1 && arrayWorkTimedOut(ctx)) return 0;
      out[i] = arr[i];
    }
  }
  if (arrayWorkTimedOut(ctx)) return 0;
  // Hand the new array off via the caller's stack frame so that
  // `result = map(arr, fn)` assigns it like a normal arrayCreate.
  ctx.frame.newArray = out;
  return out[0];
};

const stdlibReduce: StdlibFn = (args, ctx) => {
  const arr = requireArray(resolveArrayName(args[0]), 'reduce', ctx);
  if (arr === null) return 0;
  const cb = resolveCallable(args[1], ctx);
  if (cb === null) return 0;
  let acc = args.length >= 3 ? evalArg(args[2], ctx) : 0;
  if (ctx.context.status !== 'completed') return 0;
  for (let i = 1; i < arr.length; i++) {
    if ((i & 1023) === 1 && arrayWorkTimedOut(ctx)) return 0;
    acc = callCallable(cb, [acc, arr[i], i], ctx);
    if (ctx.context.status !== 'completed') return 0;
  }
  return arrayWorkTimedOut(ctx) ? 0 : acc;
};

const stdlibSort: StdlibFn = (args, ctx) => {
  const arr = requireArray(resolveArrayName(args[0]), 'sort', ctx);
  if (arr === null) return 0;
  // Host-provided length metadata must not enlarge the host allocation.
  const size = Math.max(0, arr.length - 1);
  const slice: number[] = [];
  const cb = args.length >= 2 ? resolveCallable(args[1], ctx) : null;
  // Native sort keeps invoking its comparator unless it throws. Also check
  // callback-free sorting and copying, which consume no interpreter tokens.
  const interrupted = Symbol('sort interrupted');
  let work = 0;
  const checkDeadline = () => {
    if ((work++ & 1023) === 0 && arrayWorkTimedOut(ctx)) throw interrupted;
  };
  try {
    for (let i = 0; i < size; i++) {
      checkDeadline();
      slice.push(arr[i + 1]);
    }
    slice.sort((a, b) => {
      checkDeadline();
      const value = cb === null ? a - b : callCallable(cb, [a, b], ctx);
      if (ctx.context.status !== 'completed') throw interrupted;
      return value;
    });
  } catch (error) {
    if (error !== interrupted) throw error;
    return 0;
  }
  if (arrayWorkTimedOut(ctx)) return 0;
  if (size > 0) arr.set(slice, 1);
  return arr[0];
};

const stdlibSum: StdlibFn = (args, ctx) => {
  const arr = requireArray(resolveArrayName(args[0]), 'sum', ctx);
  if (arr === null) return 0;
  let s = 0;
  for (let i = 1; i < arr.length; i++) {
    if ((i & 1023) === 1 && arrayWorkTimedOut(ctx)) return 0;
    s += arr[i];
  }
  return arrayWorkTimedOut(ctx) ? 0 : s;
};

const stdlibFind: StdlibFn = (args, ctx) => {
  const arr = requireArray(resolveArrayName(args[0]), 'find', ctx);
  if (arr === null) return 0;
  const cb = resolveCallable(args[1], ctx);
  if (cb === null) return 0;
  for (let i = 1; i < arr.length; i++) {
    if ((i & 1023) === 1 && arrayWorkTimedOut(ctx)) return 0;
    const r = callCallable(cb, [arr[i], i], ctx);
    if (ctx.context.status !== 'completed') return 0;
    if (r !== 0) return i;
  }
  return 0;
};

stdlibRegistry.set('foreach', { category: 'arrays', fn: stdlibForeach });
stdlibRegistry.set('mapmut', { category: 'arrays', fn: stdlibMapMut });
stdlibRegistry.set('map', { category: 'arrays', fn: stdlibMap });
stdlibRegistry.set('reduce', { category: 'arrays', fn: stdlibReduce });
stdlibRegistry.set('sort', { category: 'arrays', fn: stdlibSort });
stdlibRegistry.set('sum', { category: 'arrays', fn: stdlibSum });
stdlibRegistry.set('find', { category: 'arrays', fn: stdlibFind });

export class Trace {
  static logger = console.log;
  static errorLogger = console.error;

  logger = Trace.logger;
  errorLogger = Trace.errorLogger;

  lastRunTime = 0;
  lastRunSteps = 0;
  lastRunStatus: TraceRunStatus = 'completed';
  callParams: string[] = [];
  vars: Map<string, number> | null = null;
  functions: Map<string, Trace> | null = null;
  arrays: Map<string, Float64Array> | null = null;

  constructor(
    public body: string,
    public tokens: TraceToken[],
    public params: string[],
    public stackSize: number,
  ) {}

  static parse(s: string) {
    const preprocessed = s.replace(/#[^\n]*/g, '').replace(/\s/g, '');
    let stringLeft = preprocessed;
    const tokens: TraceToken[] = [];
    let findOperator = false;
    let loi = [0]; // last operator index was too long to keep typing
    let groupLevel = 0;
    let stackSize = 0;
    let params: string[] = [];
    const groupLevels: number[] = [];
    let match: RegExpExecArray | null = null;

    if (stringLeft.length === 0) {
      return new Trace(preprocessed, tokens, params, stackSize);
    }

    // script parameters
    match = /^\[((,?[a-zA-Z_][\w]*)*),?(\.\.\.)?\]/.exec(stringLeft);
    if (match !== null) {
      params = match[1] ? match[1].split(',') : [];
      stackSize = match[3] === '...' ? -1 : params.length + 1;
      stringLeft = stringLeft.substring(match[0].length);
    } else {
      match = /^\[([0-9]+)\]/.exec(stringLeft);
      if (match !== null) {
        stackSize = parseInt(match[1], 10);
        stringLeft = stringLeft.substring(match[0].length);
      }
    }

    for (;;) {
      // scan and parse
      let kind = TokenKind.null;
      const ops = findOperator ? operators : operands;
      let matched: string | null = null;

      for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        if (o.regex !== undefined) {
          const m = o.regex.exec(stringLeft);
          if (m !== null) {
            matched = m[0];
            kind = o.kind;
            break;
          }
        } else if (o.scan !== undefined) {
          const m = o.scan(stringLeft);
          if (m !== null) {
            matched = m;
            kind = o.kind;
            break;
          }
        }
      }
      if (matched === null) {
        const offset = preprocessed.length - stringLeft.length;
        const contextStart = Math.max(0, offset - 20);
        const snippet = preprocessed.substring(contextStart, offset + 30);
        const col = offset - contextStart;
        throw new Error(
          `Syntax error at offset ${offset}: unexpected ${findOperator ? 'operator' : 'operand'}\n  ${snippet}\n  ${' '.repeat(col)}^`,
        );
      }

      // Consume the source token before expanding shorthand syntax.
      stringLeft = stringLeft.substring(matched.length);

      // Code block sugar: `{ body }` becomes anonymous function `() => { body }`.
      // The scan rule already mapped it to TokenKind.aFunction; rewrite the
      // matched string so downstream handling sees a complete function token.
      if (kind === TokenKind.aFunction && matched[0] === '{') {
        matched = '()=>' + matched;
      }

      if (kind === TokenKind.beep) {
        tokens.push({
          kind: TokenKind.beep,
          value: NaN,
          string: matched.substring(1, matched.length - 1),
        });

        // see if parsing is done
        if (stringLeft.length === 0) {
          // close all remaining parenthesis
          while (groupLevel > 0) {
            groupLevel--;
            tokens.push({ kind: TokenKind.endGroup, value: NaN, string: ')' });
          }

          return new Trace(preprocessed, tokens, params, stackSize);
        }
        continue;
      }

      if (params.length > 0 && kind === TokenKind.variable) {
        const iof = params.indexOf(matched);
        if (iof !== -1) {
          // variable references a parameter
          tokens.push({
            kind: TokenKind.pointer,
            value: NaN,
            string: '&',
          });
          kind = TokenKind.literal;
          matched = (iof + 1).toFixed(0);
        }
      }

      // parenthesis insertion
      if (
        findOperator &&
        kind !== TokenKind.endGroup &&
        kind !== TokenKind.statement &&
        kind !== TokenKind.separator &&
        kind !== TokenKind.increment &&
        kind !== TokenKind.decrement
      ) {
        // automatically insert parenthesis for order of operations
        const opLevel = opLevels.has(kind) ? (opLevels.get(kind) as number) : 0;
        while (groupLevel < opLevel) {
          groupLevel++;
          tokens.splice(loi[loi.length - 1], 0, {
            kind: TokenKind.startGroup,
            value: NaN,
            string: '(',
          });
        }
        while (groupLevel > opLevel) {
          groupLevel--;
          tokens.push({ kind: TokenKind.endGroup, value: NaN, string: ')' });
        }

        loi[loi.length - 1] = tokens.length + 1;
      }

      if (kind === TokenKind.endGroup) {
        loi.pop();
        while (groupLevel > 0) {
          groupLevel--;
          tokens.push({ kind: TokenKind.endGroup, value: NaN, string: ')' });
        }

        groupLevel = groupLevels.pop() as number;
      } else if (kind === TokenKind.startGroup) {
        loi.push(tokens.length + 1);
        groupLevels.push(groupLevel);
        groupLevel = 0;
      } else if (kind === TokenKind.statement || kind === TokenKind.separator) {
        // automatically close all remaining parenthesis on new statement
        while (groupLevel > 0) {
          groupLevel--;
          tokens.push({ kind: TokenKind.endGroup, value: NaN, string: ')' });
        }

        loi[0] = tokens.length + 1;
      }

      // determine what to find next
      if (
        kind === TokenKind.endGroup ||
        kind === TokenKind.increment ||
        kind === TokenKind.decrement
      ) {
        // kinds of tokens that lead into operators
        findOperator = true;
      } else if (intoOperands.has(kind)) {
        // kinds of tokens that lead into operands
        findOperator = false;
      } else {
        findOperator = !findOperator;
      }

      // push the token
      const token: TraceToken = {
        kind,
        value: parseFloat(matched),
        string: matched,
      };
      if (kind === TokenKind.literalArray) {
        token.parsedValues = matched.split('|').map(parseFloat);
      } else if (kind === TokenKind.functionCall || kind === TokenKind.tailCall) {
        const callArgStrings = parseCallArgs(matched);
        if (callArgStrings.length > 0) {
          token.parsedArgs = callArgStrings.map((arg) => Trace.parse(arg));
        }
      } else if (kind === TokenKind.arrayRead) {
        const bracketPos = matched.indexOf('[');
        const indexSrc = matched.substring(bracketPos + 1, matched.length - 1);
        if (indexSrc.length > 0) {
          token.parsedArgs = [Trace.parse(indexSrc)];
        }
        token.string = matched.substring(0, bracketPos);
      } else if (kind === TokenKind.arrayCreate) {
        const sizeSrc = matched.substring(1, matched.length - 1);
        if (sizeSrc.length > 0) {
          token.parsedArgs = [Trace.parse(sizeSrc)];
        }
      }
      tokens.push(token);

      // see if parsing is done
      if (stringLeft.length === 0) {
        // close all remaining parenthesis
        while (groupLevel > 0) {
          groupLevel--;
          tokens.push({ kind: TokenKind.endGroup, value: NaN, string: ')' });
        }
        return new Trace(preprocessed, tokens, params, stackSize);
      }
    }
  }

  run(
    args: number[] = [],
    variables: { [s: string]: number } | null = null,
    vars: Map<string, number> | null = null,
    functions: Map<string, Trace> | null = null,
    arrays: Map<string, Float64Array> | null = null,
    rand: () => number = Math.random,
    executionLimit = 1000,
    executionStart: number = now(),
    maxSteps = Number.POSITIVE_INFINITY,
    context: TraceRunContext = { startedAt: executionStart, steps: 0, status: 'completed' },
    strict = false,
    stdlibCategories: ReadonlySet<TraceStdlibCategory> = defaultStdlibCategories,
  ) {
    context.logger ??= this.logger;
    context.errorLogger ??= this.errorLogger;
    if (vars === null) {
      if (this.vars === null) {
        this.vars = new Map<string, number>();
      }
      vars = this.vars;
    }

    if (functions === null) {
      if (this.functions === null) {
        this.functions = new Map<string, Trace>();
      }
      functions = this.functions;
    }

    if (arrays === null) {
      if (this.arrays === null) {
        this.arrays = new Map<string, Float64Array>();
      }
      arrays = this.arrays;
    }

    if (context.arrayElements === undefined) {
      const maximum = context.maxArrayElements ?? defaultMaxArrayElements;
      if (!Number.isSafeInteger(maximum) || maximum < 0) {
        throw new Error('Runtime error: maxArrayElements must be a non-negative safe integer');
      }
      context.arrayElements = 0;
      // Charge retained memory once for the shared call tree. Counting every
      // new allocation also bounds temporary arrays and repeated replacement.
      for (const array of arrays.values()) chargeArrayElements(array.length, context);
    }

    if (variables !== null) {
      for (const v of Object.getOwnPropertyNames(variables)) {
        bindValue(v, +variables[v], vars, functions, arrays);
      }
    }

    const frames = [] as StackFrame[];
    let fn = '';
    let script = '';
    let tc = false;
    let value: number | null = null;
    let stackSize = this.stackSize === -1 ? args.length + 1 : this.stackSize;
    let f: StackFrame = new StackFrame(this.tokens, stackSize, context);
    let stack = f.stack as Float64Array;

    if (stackSize > 0) {
      stack[0] = stackSize - 1;

      for (let i = 0; i < stackSize && i < args.length; i++) {
        stack[i + 1] = +args[i];
      }
    }

    frames.push(f);

    context.nextTimeoutCheck ??= context.steps + 1024;

    callStack: while (frames.length > 0) {
      f = frames.pop() as StackFrame;

      for (; f.i < f.tokens.length; f.i++) {
        const t = f.tokens[f.i];
        let val: number | null = null;

        context.steps++;
        if (context.steps >= context.nextTimeoutCheck) {
          context.nextTimeoutCheck = context.steps + 1024;
          if (now() - context.startedAt > executionLimit) {
            context.errorLogger('Trace timed out');
            context.status = 'timeout';
            this.lastRunTime = now() - context.startedAt;
            this.lastRunSteps = context.steps;
            this.lastRunStatus = context.status;
            return 0;
          }
        }
        if (context.steps > maxSteps) {
          context.errorLogger('Trace exceeded step limit');
          context.status = 'step-limit';
          this.lastRunTime = now() - context.startedAt;
          this.lastRunSteps = context.steps;
          this.lastRunStatus = context.status;
          return 0;
        }

        switch (t.kind) {
          case TokenKind.beep:
            // beeps are the logging feature
            if (t.string.startsWith('&') && t.string.length > 1) {
              const s = f.stack;
              if (/[0-9]/.test(t.string[1])) {
                context.logger(
                  'token ' + f.i + ':',
                  '&' + t.string.substring(1),
                  s !== null ? s[parseInt(t.string.substring(1), 10)] : undefined,
                );
              } else {
                const v = vars.get(t.string.substring(1)) ?? 0;
                context.logger('token ' + f.i + ':', '&' + v, s !== null ? s[v] : undefined);
              }
            } else if (t.string.startsWith('=')) {
              context.logger(
                'token ' + f.i + ':',
                t.string.substring(1),
                vars.get(t.string.substring(1)),
              );
            } else {
              context.logger('token ' + f.i + ':', t.string);
            }
            continue;

          case TokenKind.negate:
            f.sign = -1;
            break;

          case TokenKind.pointer:
            f.ptr = true;
            break;

          case TokenKind.plusminus:
            f.sign = rand() < 0.5 ? 1 : -1;
            break;

          case TokenKind.not:
            f.not = true;
            break;

          case TokenKind.startGroup:
            f.values.push(f.value);
            f.lastValue = 0;
            f.value = 0;
            f.ops.push(f.operator);
            f.operator = TokenKind.add;
            break;

          case TokenKind.endGroup:
            val = f.value;
            if (f.values.length > 0) {
              f.value = f.values.pop() as number;
              f.lastValue = f.value;
              f.operator = f.ops.pop() as TokenKind;
            } else {
              f.value = 0;
              f.lastValue = 0;
              f.operator = TokenKind.add;
            }
            break;

          case TokenKind.variable:
            if (
              strict &&
              !vars.has(t.string) &&
              !arrays.has(t.string) &&
              !functions.has(t.string) &&
              !writeTargets.has(f.tokens[f.i + 1]?.kind)
            ) {
              throw new Error(`Runtime error: unknown variable "${t.string}"`);
            }
            if (!vars.has(t.string) && functions.has(t.string)) {
              f.valFn = functions.get(t.string) as Trace;
              val = 0;
            } else {
              f.valFn = null;
              val = vars.get(t.string) ?? arrays.get(t.string)?.[0] ?? 0;
            }
            f.lastVar = t.string;
            f.pendingArray = '';
            break;

          case TokenKind.percent:
            if (strict && !vars.has('value')) {
              throw new Error('Runtime error: unknown variable "value"');
            }
            val = (vars.get('value') ?? 0) * (t.value * 0.01);
            break;

          case TokenKind.literal:
            val = t.value;
            break;

          case TokenKind.literalArray: {
            const pv = t.parsedValues as number[];
            val = pv[(rand() * pv.length) | 0];
            break;
          }

          case TokenKind.function:
          case TokenKind.lambda:
          case TokenKind.aFunction:
          case TokenKind.aLambda:
            tc = t.string[0] === '>';
            if (value !== null) {
              // anonymous function returned
              if (!tc) {
                val = value;
              }
              value = null;
              break;
            }

            fn = t.string.substring(tc ? 1 : 0, t.string.indexOf('('));
            const callParams = parseParamList(t.string);
            if (t.kind === TokenKind.function || t.kind === TokenKind.aFunction) {
              script = t.string.substring(t.string.indexOf('{') + 1, t.string.length - 1);
            } else {
              script = t.string.substring(
                t.string.indexOf('>') + 1,
                t.string.endsWith(';') ? t.string.length - 1 : t.string.length,
              );
            }

            if (fn !== '') {
              // named function
              const ms = Trace.parse(script);
              ms.callParams = callParams;
              bindValue(fn, ms, vars, functions, arrays);
              break;
            }

            // anonymous function
            const ms = Trace.parse(script);
            const sf = new StackFrame(ms.tokens, 0, context);
            // anonymous functions share stack with caller
            sf.stack = f.stack;
            if (!tc) {
              frames.push(f);
            }
            // todo: var args
            frames.push(sf);
            continue callStack;

          case TokenKind.functionCall:
          case TokenKind.tailCall:
            tc = t.string[0] === '>';
            if (value !== null) {
              // function returned
              if (!tc) {
                val = value;
              }
              value = null;
              break;
            }
            fn = t.string.substring(tc ? 1 : 0, t.string.indexOf('('));

            // Standard library dispatch — runs synchronously without pushing a
            // frame, since each stdlib function controls its own execution.
            {
              const stdEntry = stdlibRegistry.get(fn);
              if (stdEntry !== undefined && stdlibCategories.has(stdEntry.category)) {
                const stdCtx: StdlibContext = {
                  vars,
                  functions,
                  arrays,
                  rand,
                  executionLimit,
                  startedAt: context.startedAt,
                  maxSteps,
                  context,
                  strict,
                  stdlibCategories,
                  frame: f,
                };
                val = stdEntry.fn(t.parsedArgs ?? [], stdCtx);
                if (context.status !== 'completed') {
                  this.lastRunTime = now() - context.startedAt;
                  this.lastRunSteps = context.steps;
                  this.lastRunStatus = context.status;
                  return 0;
                }
                break;
              }
            }

            if (functions.has(fn)) {
              const ms = functions.get(fn) as Trace;
              const parsedArgs = t.parsedArgs;
              const callArguments: (number | Trace)[] = [];
              for (const param of ms.callParams) {
                if (!paramNamePattern.test(param)) {
                  throw new Error(`Syntax error: invalid function parameter "${param}"`);
                }
              }
              for (const argTrace of parsedArgs ?? []) {
                // Bare function name as argument — pass the Trace reference directly
                if (
                  argTrace !== undefined &&
                  argTrace.tokens.length === 1 &&
                  argTrace.tokens[0].kind === TokenKind.variable
                ) {
                  const fnRef = functions.get(argTrace.tokens[0].string);
                  if (fnRef !== undefined) {
                    callArguments.push(fnRef);
                    continue;
                  }
                }

                const argValue =
                  argTrace === undefined
                    ? 0
                    : argTrace.run(
                        [],
                        null,
                        vars,
                        functions,
                        arrays,
                        rand,
                        executionLimit,
                        context.startedAt,
                        maxSteps,
                        context,
                        strict,
                        stdlibCategories,
                      );
                if (context.status !== 'completed') {
                  this.lastRunTime = now() - context.startedAt;
                  this.lastRunSteps = context.steps;
                  this.lastRunStatus = context.status;
                  return 0;
                }
                callArguments.push(+(argValue ?? 0));
              }
              // Argument expressions share globals with the caller. Bind only
              // after all arguments finish, so parameters cannot affect them.
              for (let i = 0; i < ms.callParams.length; i++) {
                bindValue(ms.callParams[i], callArguments[i] ?? 0, vars, functions, arrays);
              }
              if (!tc) {
                frames.push(f);
              }
              frames.push(
                new StackFrame(ms.tokens, ms.stackSize === -1 ? 0 : ms.stackSize, context),
              );
              continue callStack;
            } else if (fn === '') {
              const sf = new StackFrame(f.tokens, 0, context);
              // anonymous functions share stack with caller
              sf.stack = f.stack;
              if (!tc) {
                frames.push(f);
              }
              frames.push(sf);
              continue callStack;
            }
            if (strict) {
              throw new Error(`Runtime error: unknown function "${fn}"`);
            }
            val = 0;
            break;

          case TokenKind.set:
          case TokenKind.addSet:
          case TokenKind.subSet:
          case TokenKind.mulSet:
          case TokenKind.divSet:
          case TokenKind.modSet:
          case TokenKind.powSet:
            f.operator = TokenKind.add;
            f.setOp = t.kind;
            f.setVar = f.lastVar;
            f.arrayWrite = f.pendingArray !== '';
            f.writeArray = f.pendingArray;
            f.writeIndex = f.pendingIndex;
            f.pendingArray = '';
            f.value = f.lastValue;
            continue;

          case TokenKind.increment:
          case TokenKind.decrement: {
            const step = t.kind === TokenKind.increment ? 1 : -1;
            if (f.pendingArray !== '') {
              const { pendingArray, pendingIndex } = f;
              val = writeElement(
                arrays,
                pendingArray,
                pendingIndex,
                TokenKind.addSet,
                step,
                strict,
              );
              f.pendingArray = '';
            } else {
              if (strict && !vars.has(f.lastVar)) {
                throw new Error(
                  `Runtime error: ${step > 0 ? 'increment' : 'decrement'} of undeclared variable "${f.lastVar}"`,
                );
              }
              val = (vars.get(f.lastVar) ?? 0) + step;
              bindValue(f.lastVar, val, vars, functions, arrays);
            }
            f.value = f.lastValue;
            break;
          }

          case TokenKind.arrayRead: {
            const arrName = t.string;
            const indexTrace = t.parsedArgs?.[0];
            const idxRaw =
              indexTrace === undefined
                ? 0
                : (indexTrace.run(
                    [],
                    null,
                    vars,
                    functions,
                    arrays,
                    rand,
                    executionLimit,
                    context.startedAt,
                    maxSteps,
                    context,
                    strict,
                    stdlibCategories,
                  ) ?? 0);
            if (context.status !== 'completed') {
              this.lastRunTime = now() - context.startedAt;
              this.lastRunSteps = context.steps;
              this.lastRunStatus = context.status;
              return 0;
            }
            const idx = Math.trunc(idxRaw);
            const arr = arrays.get(arrName);
            if (strict && arr === undefined) {
              throw new Error(`Runtime error: unknown array "${arrName}"`);
            }
            if (idx === 0) {
              val = arr !== undefined ? arr[0] : 0;
            } else if (arr !== undefined && idx >= 1 && idx < arr.length) {
              val = arr[idx];
            } else {
              val = 0;
            }
            f.lastVar = arrName;
            f.pendingArray = arrName;
            f.pendingIndex = idx;
            break;
          }

          case TokenKind.arrayCreate: {
            const sizeTrace = t.parsedArgs?.[0];
            const sizeRaw =
              sizeTrace === undefined
                ? 0
                : (sizeTrace.run(
                    [],
                    null,
                    vars,
                    functions,
                    arrays,
                    rand,
                    executionLimit,
                    context.startedAt,
                    maxSteps,
                    context,
                    strict,
                    stdlibCategories,
                  ) ?? 0);
            if (context.status !== 'completed') {
              this.lastRunTime = now() - context.startedAt;
              this.lastRunSteps = context.steps;
              this.lastRunStatus = context.status;
              return 0;
            }
            const size = Math.max(0, Math.trunc(sizeRaw));
            const newArr = allocateArray(size + 1, context);
            newArr[0] = size;
            f.newArray = newArr;
            val = size;
            break;
          }

          case TokenKind.statement:
          case TokenKind.separator:
            closeStatement(f, vars, functions, arrays, strict);
            f.lastValue = 0;
            f.value = 0;
            break;

          case TokenKind.ternaryTrue:
            f.operator = TokenKind.add;
            if (f.value === 0) {
              skipBranch(f, true);
              continue;
            }

            // true
            f.lastValue = 0;
            f.value = 0;
            break;

          case TokenKind.ternaryFalse:
            // Only the true case runs into this, so the false case is skipped.
            skipBranch(f, false);
            continue;

          default:
            f.operator = t.kind;
        }

        if (val === null) {
          // operator
          continue;
        }

        //operand
        if (f.sign !== 1 || f.not || f.ptr) {
          f.valFn = null;
        }
        val = val * f.sign;
        f.sign = 1;
        if (f.not) {
          val = val === 0 ? 1 : 0;
          f.not = false;
        }
        if (f.ptr) {
          // Array indexes truncate the same way.
          val = Math.trunc(val);
          val =
            f.stack === null || val < 0 || !Number.isFinite(val) || val >= f.stack.length
              ? 0
              : f.stack[val];
          f.ptr = false;
        }
        f.lastValue = f.value;

        // Function ref only survives a plain add where both operands are zero
        if (f.operator !== TokenKind.add || f.value !== 0 || val !== 0) {
          f.valFn = null;
        }

        switch (f.operator) {
          case TokenKind.add:
            f.value = f.value + val;
            break;

          case TokenKind.sub:
            f.value = f.value - val;
            break;

          case TokenKind.mul:
            f.value = f.value * val;
            break;

          case TokenKind.div:
            f.value = val === 0 ? 0 : f.value / val;
            break;

          case TokenKind.mod:
            f.value = val === 0 || !Number.isFinite(val) ? 0 : f.value % val;
            break;

          case TokenKind.pow:
            f.value =
              (f.value === 0 && val < 0) || !Number.isFinite(f.value) || !Number.isFinite(val)
                ? 0
                : f.value ** val;
            break;

          case TokenKind.range:
            f.value = f.value + rand() * (val - f.value);
            break;

          case TokenKind.gt:
            f.value = f.value > val ? 1 : 0;
            break;

          case TokenKind.lt:
            f.value = f.value < val ? 1 : 0;
            break;

          case TokenKind.gteq:
            f.value = f.value >= val ? 1 : 0;
            break;

          case TokenKind.lteq:
            f.value = f.value <= val ? 1 : 0;
            break;

          case TokenKind.eq:
            f.value = f.value === val ? 1 : 0;
            break;

          case TokenKind.neq:
            f.value = f.value !== val ? 1 : 0;
            break;

          case TokenKind.or:
            f.value = f.value !== 0 || val !== 0 ? 1 : 0;
            break;

          case TokenKind.and:
            f.value = f.value !== 0 && val !== 0 ? 1 : 0;
            break;

          case TokenKind.xor:
            f.value = (f.value !== 0) !== (val !== 0) ? 1 : 0;
            break;
        }
      }

      closeStatement(f, vars, functions, arrays, strict);
      value = f.value;
    }

    this.lastRunTime = now() - context.startedAt;
    if (context.status === 'completed' && this.lastRunTime > executionLimit)
      context.status = 'timeout';
    this.lastRunSteps = context.steps;
    this.lastRunStatus = context.status;
    return value;
  }

  runWithOptions(options: TraceRunOptions = {}): TraceRunResult {
    const vars = options.memory?.variables ?? (options.persist ? null : new Map<string, number>());
    const functions =
      options.memory?.functions ?? (options.persist ? null : new Map<string, Trace>());
    const arrays =
      options.memory?.arrays ?? (options.persist ? null : new Map<string, Float64Array>());
    const startedAt = now();
    const context: TraceRunContext = {
      startedAt,
      steps: 0,
      status: 'completed',
      maxArrayElements: options.maxArrayElements,
    };
    const rand =
      options.rand ??
      (options.randomSeed === undefined ? Math.random : createSeededRandom(options.randomSeed));

    let value: number | null = null;

    try {
      value = this.run(
        options.args ?? [],
        options.variables ?? null,
        vars,
        functions,
        arrays,
        rand,
        options.timeoutMs ?? 1000,
        startedAt,
        options.maxSteps ?? Number.POSITIVE_INFINITY,
        context,
        options.strict ?? false,
        resolveStdlibCategories(options.stdlib),
      );
    } catch (e) {
      context.status = 'error';
      context.error = e instanceof Error ? e.message : String(e);
      this.lastRunTime = now() - context.startedAt;
      this.lastRunSteps = context.steps;
      this.lastRunStatus = context.status;
    }

    return {
      value,
      steps: this.lastRunSteps,
      runtimeMs: this.lastRunTime,
      status: this.lastRunStatus,
      error: context.error,
    };
  }
}

export const runTrace = (script: string, ...args: number[]) => {
  return Trace.parse(script).run(args);
};

export const runTraceWithOptions = (script: string, options: TraceRunOptions = {}) => {
  return Trace.parse(script).runWithOptions(options);
};
