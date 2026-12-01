/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { createPayloadGate, frameRole } from './shim';

describe('frameRole', () => {
  test('from the hash of the first load', () => {
    expect(frameRole('#pp-frame=mobile', '', true)).toBe('mobile');
  });
  test('from window.name after a navigation inside the frame', () => {
    expect(frameRole('', 'pp-frame-desktop', true)).toBe('desktop');
  });
  test('top-level page is never a preview frame', () => {
    expect(frameRole('#pp-frame=mobile', '', false)).toBeNull();
  });
  test('unknown or missing role', () => {
    expect(frameRole('#pp-frame=x', '', true)).toBeNull();
    expect(frameRole('', '', true)).toBeNull();
    expect(frameRole('', 'some-other-name', true)).toBeNull();
  });
});

describe('createPayloadGate', () => {
  test('wait before set resolves with the later value', async () => {
    const gate = createPayloadGate<number>();
    const waiting = gate.wait();
    gate.set(1);
    expect(await waiting).toBe(1);
  });
  test('last set wins for later waits', async () => {
    const gate = createPayloadGate<number>();
    gate.set(1);
    gate.set(2);
    expect(await gate.wait()).toBe(2);
  });
});
