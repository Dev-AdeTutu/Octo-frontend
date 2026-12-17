import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import IdleLock from './IdleLock';

describe('IdleLock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows the inactivity warning and calls onIdle after the timeout', () => {
    const onIdle = vi.fn();

    render(<IdleLock warnSeconds={10} timeoutSeconds={20} onIdle={onIdle} />);

    expect(screen.queryByText(/inactiv/i)).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(screen.getByText(/inactiv/i)).toBeInTheDocument();
    expect(onIdle).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('resets the timer when "Stay signed in" is clicked', () => {
    const onIdle = vi.fn();

    render(<IdleLock warnSeconds={10} timeoutSeconds={20} onIdle={onIdle} />);

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(screen.getByText(/inactiv/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /stay signed in/i }));

    expect(screen.queryByText(/inactiv/i)).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(9_000);
    });

    expect(onIdle).not.toHaveBeenCalled();
    expect(screen.queryByText(/inactiv/i)).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    expect(screen.getByText(/inactiv/i)).toBeInTheDocument();
    expect(onIdle).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(onIdle).toHaveBeenCalledTimes(1);
  });
});