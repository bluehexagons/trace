import { execFileSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { Trace, TraceMemory, runTraceWithOptions } from '../index.js';

describe('binding replacement', () => {
  it('replaces numeric parameters with functions and functions with numbers', () => {
    expect(
      runTraceWithOptions('double(x)=>{x*2}; read(fn)=>{fn}; read(7); read(double)').value,
    ).toBe(0);
    const result = runTraceWithOptions(
      'double(x)=>{x*2}; apply(fn,x)=>{fn(x)}; apply(double,3); apply(0,5)',
      { strict: true },
    );
    expect(result.status).toBe('error');
    expect(result.error).toMatch(/unknown function/);
  });

  it('replaces assignments and host values across shared-memory runs', () => {
    const memory = new TraceMemory();
    expect(runTraceWithOptions('double(x)=>{x*2}; fn=7; fn=double; fn', { memory }).value).toBe(0);
    expect(memory.variables.has('fn')).toBe(false);
    expect(runTraceWithOptions('fn=3; fn', { memory }).value).toBe(3);
    expect(memory.functions.has('fn')).toBe(false);
    runTraceWithOptions('fn=double', { memory });
    expect(runTraceWithOptions('fn', { memory, variables: { fn: 4 } }).value).toBe(4);
    expect(memory.functions.has('fn')).toBe(false);
  });

  it('replaces array bindings and stdlib callback parameters', () => {
    expect(runTraceWithOptions('a=3; a=[2]; a').value).toBe(2);
    const memory = new TraceMemory();
    runTraceWithOptions('a=[2]; a=3', { memory });
    expect(memory.arrays.has('a')).toBe(false);
    const result = runTraceWithOptions('x()=>{99}; a=[1]; foreach(a,(x)=>{x}); x', { memory });
    expect(result.value).toBe(0);
    expect(memory.functions.has('x')).toBe(false);
  });
});

describe('all supplied call arguments', () => {
  it('evaluates extra arguments left to right', () => {
    expect(runTraceWithOptions('f(a)=>{a}; x=0; f(x++,x++); x').value).toBe(2);
  });

  it('propagates errors and budgets before binding any parameters', () => {
    for (const [argument, options, status] of [
      ['missing()', { strict: true }, 'error'],
      ['while(1,0)', { maxSteps: 100 }, 'step-limit'],
    ] as const) {
      const memory = new TraceMemory();
      const result = runTraceWithOptions(`f(a)=>{a}; a=7; f(2,${argument})`, {
        memory,
        ...options,
      });
      expect(result.status).toBe(status);
      expect(memory.getVariable('a')).toBe(7);
    }
  });
});

it('enforces a timeout across short stdlib callbacks without a step limit', () => {
  // Exercise the shipped build in a child so a timeout regression cannot hang Vitest.
  const entry = new URL('../../dist/index.js', import.meta.url).href;
  const script = `import {runTraceWithOptions} from ${JSON.stringify(entry)};
    const results = ['while(1,1)', 'for(0,1,1)', 'dowhile(1,1)', 'while(()=>{1},()=>{1})']
      .map(code => runTraceWithOptions(code, {timeoutMs: 10}).status);
    process.stdout.write(JSON.stringify(results));`;
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    timeout: 5000,
    encoding: 'utf8',
  });
  expect(JSON.parse(output)).toEqual(['timeout', 'timeout', 'timeout', 'timeout']);
});

describe('sort callback limits', () => {
  it.each([2, 4])(
    'interrupts sort host work at clock check %i without changing input',
    (checks) => {
      const memory = new TraceMemory();
      const original = Float64Array.from({ length: 2049 }, (_, index) =>
        index === 0 ? 2048 : (index * 997) % 2048,
      );
      memory.arrays.set('arr', original.slice());
      let calls = 0;
      const clock = vi
        .spyOn(performance, 'now')
        .mockImplementation(() => (calls++ < checks ? 0 : 2));
      try {
        const result = runTraceWithOptions('sort(arr)', { memory, timeoutMs: 1 });
        expect(result.status).toBe('timeout');
        expect(result.steps).toBe(1);
        expect(memory.arrays.get('arr')).toEqual(original);
      } finally {
        clock.mockRestore();
      }
    },
  );

  it.each([0, -1, NaN])('uses stored array length with host-provided header %s', (header) => {
    const memory = new TraceMemory();
    memory.arrays.set('arr', Float64Array.from([header, 2, 1]));
    const result = runTraceWithOptions('sort(arr); arr[1]*10+arr[2]', {
      memory,
      maxArrayElements: 10,
    });
    expect(result.status).toBe('completed');
    expect(result.value).toBe(12);
  });

  it('stops on the first exhausted step budget and preserves the input array', () => {
    const memory = new TraceMemory();
    const original = Float64Array.from([8, 8, 7, 6, 5, 4, 3, 2, 1]);
    memory.arrays.set('arr', original.slice());
    const comparator = Trace.parse('a-b');
    comparator.callParams = ['a', 'b'];
    memory.functions.set('compare', comparator);

    const trace = Trace.parse('sort(arr,compare)');
    trace.errorLogger = vi.fn();
    const result = trace.runWithOptions({ memory, maxSteps: 10 });

    expect(result.status).toBe('step-limit');
    expect(result.steps).toBe(11);
    expect(trace.errorLogger).toHaveBeenCalledTimes(1);
    expect(memory.arrays.get('arr')).toEqual(original);
  });

  it('preserves comparator runtime errors', () => {
    const result = runTraceWithOptions('arr=[3]; sort(arr,(a,b)=>{missing()})', {
      strict: true,
    });
    expect(result.status).toBe('error');
    expect(result.error).toContain('unknown function "missing"');
  });

  it('propagates comparator timeouts', () => {
    let elapsed = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => elapsed);
    try {
      const result = runTraceWithOptions('arr=[3]; sort(arr,(a,b)=>{+-1; while(1,1)})', {
        timeoutMs: 1,
        rand: () => {
          elapsed = 2;
          return 0.5;
        },
      });
      expect(result.status).toBe('timeout');
      expect(result.steps).toBeGreaterThan(1);
    } finally {
      clock.mockRestore();
    }
  });
});

it.each([
  'sum(arr)',
  'copy=map(arr)',
  'foreach(arr,()=>{})',
  'mapmut(arr,()=>{})',
  'copy=map(arr,()=>{})',
  'reduce(arr,()=>{},0)',
  'find(arr,()=>{})',
])('checks wall-clock time during array work: %s', (code) => {
  const memory = new TraceMemory();
  memory.arrays.set('arr', new Float64Array(2049));
  const clock = vi
    .spyOn(performance, 'now')
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(0)
    .mockReturnValue(2);
  try {
    const result = runTraceWithOptions(code, { memory, timeoutMs: 1 });
    expect(result.status).toBe('timeout');
    expect(memory.arrays.has('copy')).toBe(false);
  } finally {
    clock.mockRestore();
  }
});
