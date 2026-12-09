/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HalCard } from '../HalCard';

describe('HalCard', () => {
  it('renders an options card and sends the tapped option', () => {
    const onAction = vi.fn();
    render(
      <HalCard
        card={{ v: 1, type: 'options', prompt: 'Which day?', options: ['Tue', 'Wed'] }}
        onAction={onAction}
      />,
    );
    expect(screen.getByText('Which day?')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Wed' }));
    expect(onAction).toHaveBeenCalledWith({ kind: 'option', value: 'Wed' });
  });

  it('renders an approval card with Approve and Deny actions', () => {
    const onAction = vi.fn();
    render(
      <HalCard
        card={{ v: 1, type: 'approval', title: 'Send email?', detail: 'To the whole team' }}
        onAction={onAction}
      />,
    );
    expect(screen.getByText('Send email?')).toBeDefined();
    expect(screen.getByText('To the whole team')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(onAction).toHaveBeenCalledWith({ kind: 'approval', approved: true, title: 'Send email?' });
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));
    expect(onAction).toHaveBeenCalledWith({ kind: 'approval', approved: false, title: 'Send email?' });
  });

  it('renders an agenda card', () => {
    render(
      <HalCard
        card={{
          v: 1,
          type: 'agenda',
          title: 'Today',
          items: [{ time: '9:00 AM', title: 'Standup' }],
        }}
      />,
    );
    expect(screen.getByText('Today')).toBeDefined();
    expect(screen.getByText('9:00 AM')).toBeDefined();
    expect(screen.getByText('Standup')).toBeDefined();
  });

  it('renders a file card with a formatted size and download link', () => {
    render(
      <HalCard
        card={{ v: 1, type: 'file', name: 'report.pdf', size: 2048, url: 'https://x/report.pdf' }}
      />,
    );
    expect(screen.getByText('report.pdf')).toBeDefined();
    expect(screen.getByText('2.0 KB')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Download report.pdf' })).toBeDefined();
  });

  it('renders a list card', () => {
    render(<HalCard card={{ v: 1, type: 'list', title: 'Groceries', items: ['Milk', 'Eggs'] }} />);
    expect(screen.getByText('Groceries')).toBeDefined();
    expect(screen.getByText('Milk')).toBeDefined();
    expect(screen.getByText('Eggs')).toBeDefined();
  });

  it('renders an image card with its caption', () => {
    render(
      <HalCard card={{ v: 1, type: 'image', url: 'https://x/pic.png', caption: 'Sunset' }} />,
    );
    expect(screen.getByText('Sunset')).toBeDefined();
  });

  it('renders a link card with title, hostname, and an external anchor', () => {
    const onAction = vi.fn();
    render(
      <HalCard
        card={{
          v: 1,
          type: 'link',
          title: 'Connect Google Calendar',
          url: 'https://link.robinsonpod.com/?session_token=abc',
          label: 'Connect',
        }}
        onAction={onAction}
      />,
    );
    expect(screen.getByText('Connect Google Calendar')).toBeDefined();
    expect(screen.getByText('link.robinsonpod.com')).toBeDefined();
    const anchor = screen.getByRole('link', { name: 'Connect' });
    expect(anchor.getAttribute('href')).toBe('https://link.robinsonpod.com/?session_token=abc');
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(anchor.getAttribute('rel')).toBe('noreferrer');
    // Link cards navigate; they never send a chat message.
    expect(onAction).not.toHaveBeenCalled();
  });

  it('renders a link card with the default label when none is given', () => {
    render(<HalCard card={{ v: 1, type: 'link', title: 'Docs', url: 'https://example.com/docs' }} />);
    expect(screen.getByText('Docs')).toBeDefined();
    expect(screen.getByText('example.com')).toBeDefined();
    const anchor = screen.getByRole('link', { name: 'Open' });
    expect(anchor.getAttribute('href')).toBe('https://example.com/docs');
  });
});
