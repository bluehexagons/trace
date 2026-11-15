import { expect, it, vi } from 'vitest';
import { Trace } from '../index.js';

it.each([
  'i=0; while(i<2,{@=i@;i++})',
  'i=0; bump()=>{@=i@;i++}; while(i<2,bump)',
  'a=[2]; foreach(a,(x,i)=>{@=i@})',
  'f()=>{@=i@;1}; g(x)=>{x}; i=4; g(f())',
  'a=[2]; f()=>{@=i@;1}; i=4; a[f()]',
  'f()=>{@=i@;1}; i=4; a=[f()]',
])('routes nested echoes through the current root logger: %s', (code) => {
  const trace = Trace.parse(code);
  for (let run = 0; run < 2; run++) {
    const logger = vi.fn();
    trace.logger = logger;
    expect(trace.runWithOptions().status).toBe('completed');
    expect(logger).toHaveBeenCalled();
    expect(logger.mock.calls.every((call) => call[1] === 'i')).toBe(true);
  }
});

it('routes recursive step-limit diagnostics through the root error logger', () => {
  const trace = Trace.parse('while(1,{1})');
  trace.errorLogger = vi.fn();
  expect(trace.runWithOptions({ maxSteps: 20 }).status).toBe('step-limit');
  expect(trace.errorLogger).toHaveBeenCalledExactlyOnceWith('Trace exceeded step limit');
});
