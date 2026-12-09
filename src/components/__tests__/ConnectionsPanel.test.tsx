/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConnectionsPanel } from '../ConnectionsPanel';
import type { Connection } from '../../lib/connections';

const connA: Connection = { id: 'a', name: 'Hal', url: 'wss://hal', token: 'ta', authMode: 'token' };
const connB: Connection = { id: 'b', name: 'House', url: 'wss://house', token: 'tb', authMode: 'token' };

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(
    'pod_connections',
    JSON.stringify({ connections: [connA, connB], activeId: 'a' }),
  );
});

describe('ConnectionsPanel', () => {
  it('lists connections and marks the active one connected', () => {
    render(
      <ConnectionsPanel status="connected" isConnecting={false} connectError={null} onConnect={vi.fn()} />,
    );
    expect(screen.getByText('Hal')).toBeDefined();
    expect(screen.getByText('House')).toBeDefined();
    expect(screen.getByText('Connected')).toBeDefined();
    expect(screen.getByText('Saved')).toBeDefined();
  });

  it('surfaces a missing-scope rejection as "permissions pending" with an explanation', () => {
    render(
      <ConnectionsPanel
        status="disconnected"
        isConnecting={false}
        connectError="missing scope: operator.read"
        onConnect={vi.fn()}
      />,
    );
    expect(screen.getByText('Connected — permissions pending')).toBeDefined();
    expect(screen.getByText(/missing operator permissions/)).toBeDefined();
  });

  it('connects via onConnect when switching to a saved connection', () => {
    const onConnect = vi.fn();
    render(
      <ConnectionsPanel status="connected" isConnecting={false} connectError={null} onConnect={onConnect} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Connect to House' }));
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(onConnect.mock.calls[0][0]).toMatchObject({ id: 'b', url: 'wss://house', token: 'tb' });
    // Switch persisted
    const stored = JSON.parse(localStorage.getItem('pod_connections')!);
    expect(stored.activeId).toBe('b');
  });

  it('adds a connection through the form and connects when it becomes active', () => {
    localStorage.clear();
    const onConnect = vi.fn();
    render(
      <ConnectionsPanel status="disconnected" isConnecting={false} connectError={null} onConnect={onConnect} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add connection' }));
    fireEvent.change(screen.getByLabelText('Connection name'), { target: { value: 'New Hal' } });
    fireEvent.change(screen.getByLabelText('Gateway URL'), { target: { value: 'wss://new' } });
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: 'tok-new' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add connection' }));
    expect(screen.getByText('New Hal')).toBeDefined();
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(onConnect.mock.calls[0][0]).toMatchObject({ url: 'wss://new', token: 'tok-new' });
  });

  it('surfaces a pairing state with the approve command and request id', () => {
    render(
      <ConnectionsPanel
        status="pairing"
        isConnecting={false}
        connectError={null}
        pairingRequestId="req-9"
        onConnect={vi.fn()}
      />,
    );
    expect(screen.getByText('Pairing approval needed')).toBeDefined();
    expect(screen.getByText(/waiting for an operator to approve/)).toBeDefined();
    expect(screen.getByText(/openclaw devices approve req-9/)).toBeDefined();
  });

  it('deletes a connection from the list', () => {
    render(
      <ConnectionsPanel status="connected" isConnecting={false} connectError={null} onConnect={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete connection House' }));
    expect(screen.queryByText('House')).toBeNull();
  });
});
