import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmergencyHoldButton } from './EmergencyHoldButton';

function press(button: HTMLElement, type: string) {
  const event = new MouseEvent(type, { bubbles: true, button: 0 });
  Object.defineProperties(event, {
    isPrimary: { value: true },
    pointerId: { value: 1 },
  });
  fireEvent(button, event);
}

function mountButton() {
  const hold = vi.fn();
  const tap = vi.fn();
  render(<EmergencyHoldButton disabled={false} onHold={hold} onTap={tap} />);
  const button = screen.getByRole('button');
  button.setPointerCapture = vi.fn();
  return { button, hold, tap };
}

describe('emergency confirmation gestures', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('waits three seconds, sends once, and suppresses the release click', () => {
    const { button, hold, tap } = mountButton();
    press(button, 'pointerdown');
    act(() => vi.advanceTimersByTime(2_999));
    expect(hold).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    press(button, 'pointerup');
    fireEvent.click(button, { detail: 1 });
    expect(hold).toHaveBeenCalledTimes(1);
    expect(tap).not.toHaveBeenCalled();
  });

  it('opens confirmation for a short press and a keyboard activation', () => {
    const { button, hold, tap } = mountButton();
    press(button, 'pointerdown');
    press(button, 'pointerup');
    fireEvent.click(button, { detail: 1 });
    fireEvent.click(button, { detail: 0 });
    act(() => vi.advanceTimersByTime(3_000));
    expect(hold).not.toHaveBeenCalled();
    expect(tap).toHaveBeenCalledTimes(2);
  });

  it('drops the pending emergency when the pointer is cancelled', () => {
    const { button, hold, tap } = mountButton();
    press(button, 'pointerdown');
    press(button, 'pointercancel');
    fireEvent.click(button, { detail: 1 });
    act(() => vi.advanceTimersByTime(3_000));
    expect(hold).not.toHaveBeenCalled();
    expect(tap).not.toHaveBeenCalled();
  });
});
