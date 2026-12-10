/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThinkingBlock } from '../ThinkingBlock';

describe('ThinkingBlock', () => {
  it('starts collapsed and expands on click', () => {
    render(<ThinkingBlock text="some reasoning" />);
    expect(screen.queryByText('some reasoning')).toBeNull();
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('some reasoning')).toBeTruthy();
  });

  it('keeps its open state across remounts when given a stable id (streaming rebuilds)', () => {
    const first = render(<ThinkingBlock id="msg-1:thinking:0" text="live reasoning" />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('live reasoning')).toBeTruthy();
    first.unmount();
    // Simulate the block list being rebuilt mid-stream: a fresh mount with
    // the same id must come back open, not snapped shut.
    render(<ThinkingBlock id="msg-1:thinking:0" text="live reasoning, more deltas" />);
    expect(screen.getByText('live reasoning, more deltas')).toBeTruthy();
  });

  it('a different id starts collapsed', () => {
    render(<ThinkingBlock id="msg-2:thinking:0" text="other reasoning" />);
    expect(screen.queryByText('other reasoning')).toBeNull();
  });
});
