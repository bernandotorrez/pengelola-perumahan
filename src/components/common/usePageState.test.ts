import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { usePageState } from './usePageState';

describe('usePageState', () => {
  it('starts on page 1 with 10 rows per page', () => {
    const { result } = renderHook(() => usePageState('x'));
    expect(result.current.page).toBe(1);
    expect(result.current.pageSize).toBe(10);
  });

  it('goes back to page 1 when the filters change', () => {
    const { result, rerender } = renderHook(({ key }) => usePageState(key), { initialProps: { key: 'all' } });
    act(() => result.current.setPage(4));
    expect(result.current.page).toBe(4);
    rerender({ key: 'rt-1' });
    expect(result.current.page).toBe(1);
  });

  it('stays on page 1 when a filter is set back to its earlier value', () => {
    const { result, rerender } = renderHook(({ key }) => usePageState(key), { initialProps: { key: 'all' } });
    act(() => result.current.setPage(5));
    rerender({ key: 'rt-1' });
    expect(result.current.page).toBe(1);
    rerender({ key: 'all' });
    expect(result.current.page).toBe(1);
  });

  it('goes back to page 1 when the page size changes', () => {
    const { result } = renderHook(() => usePageState('x'));
    act(() => result.current.setPage(3));
    act(() => result.current.setPageSize(25));
    expect(result.current.pageSize).toBe(25);
    expect(result.current.page).toBe(1);
  });

  it('moves back to the last page when the total shrinks', () => {
    const { result } = renderHook(() => usePageState('x'));
    act(() => result.current.setPage(5));
    act(() => result.current.clampTo(30));
    expect(result.current.page).toBe(3);
    act(() => result.current.clampTo(0));
    expect(result.current.page).toBe(1);
  });

  it('keeps the page when it is still within range', () => {
    const { result } = renderHook(() => usePageState('x'));
    act(() => result.current.setPage(2));
    act(() => result.current.clampTo(95));
    expect(result.current.page).toBe(2);
  });
});
