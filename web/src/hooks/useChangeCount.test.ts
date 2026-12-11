import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useChangeCount } from './useChangeCount';

describe('useChangeCount', () => {
  it('counts the changes, not the renders, and none at first', () => {
    const { result, rerender } = renderHook(({ count }) => useChangeCount(count), { initialProps: { count: 7 } });
    expect(result.current).toBe(0);
    rerender({ count: 7 });
    expect(result.current).toBe(0);
    rerender({ count: 8 });
    expect(result.current).toBe(1);
    rerender({ count: 8 });
    expect(result.current).toBe(1);
    rerender({ count: 7 });
    expect(result.current).toBe(2);
  });
});
