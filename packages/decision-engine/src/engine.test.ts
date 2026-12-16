import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION } from './index';

describe('decision-engine package', () => {
  it('exposes a semantic engine version', () => {
    expect(ENGINE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
