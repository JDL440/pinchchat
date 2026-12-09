import { describe, it, expect } from 'vitest';
import { parseHalCard, parseMessageSegments, cardActionToMessage } from '../halCard';

const fence = (body: string) => '```hal-card\n' + body + '\n```';
const cardJson = (obj: unknown) => JSON.stringify(obj);

describe('parseHalCard — valid cards', () => {
  it('parses an options card', () => {
    const card = parseHalCard(cardJson({ v: 1, type: 'options', prompt: 'Which day?', options: ['Tue', 'Wed'] }));
    expect(card).toEqual({ v: 1, type: 'options', prompt: 'Which day?', options: ['Tue', 'Wed'] });
  });

  it('parses an approval card', () => {
    const card = parseHalCard(
      cardJson({ v: 1, type: 'approval', title: 'Send email?', detail: 'To the whole team' }),
    );
    expect(card).toEqual({ v: 1, type: 'approval', title: 'Send email?', detail: 'To the whole team' });
  });

  it('parses an agenda card', () => {
    const card = parseHalCard(
      cardJson({
        v: 1,
        type: 'agenda',
        title: 'Today',
        items: [
          { time: '9:00 AM', title: 'Standup' },
          { time: '1:00 PM', title: 'Dentist' },
        ],
      }),
    );
    expect(card).toMatchObject({ type: 'agenda', title: 'Today' });
    expect(card?.type === 'agenda' && card.items).toHaveLength(2);
  });

  it('parses a file card', () => {
    const card = parseHalCard(
      cardJson({ v: 1, type: 'file', name: 'report.pdf', size: '12 KB', url: 'https://x/report.pdf' }),
    );
    expect(card).toEqual({ v: 1, type: 'file', name: 'report.pdf', size: '12 KB', url: 'https://x/report.pdf' });
  });

  it('parses an image card', () => {
    const card = parseHalCard(cardJson({ v: 1, type: 'image', url: 'https://x/pic.png', caption: 'A pic' }));
    expect(card).toEqual({ v: 1, type: 'image', url: 'https://x/pic.png', caption: 'A pic' });
  });

  it('parses a list card', () => {
    const card = parseHalCard(cardJson({ v: 1, type: 'list', title: 'Groceries', items: ['Milk', 'Eggs'] }));
    expect(card).toEqual({ v: 1, type: 'list', title: 'Groceries', items: ['Milk', 'Eggs'] });
  });

  it('parses a link card with a label', () => {
    const card = parseHalCard(
      cardJson({
        v: 1,
        type: 'link',
        title: 'Connect Google Calendar',
        url: 'https://link.robinsonpod.com/?session_token=abc',
        label: 'Connect',
      }),
    );
    expect(card).toEqual({
      v: 1,
      type: 'link',
      title: 'Connect Google Calendar',
      url: 'https://link.robinsonpod.com/?session_token=abc',
      label: 'Connect',
    });
  });

  it('parses a link card without a label', () => {
    const card = parseHalCard(
      cardJson({ v: 1, type: 'link', title: 'Docs', url: 'https://example.com/docs' }),
    );
    expect(card).toEqual({ v: 1, type: 'link', title: 'Docs', url: 'https://example.com/docs' });
  });
});

describe('parseHalCard — invalid cards stay plain text', () => {
  it('rejects malformed JSON', () => {
    expect(parseHalCard('{not json')).toBeNull();
  });

  it('rejects a wrong protocol version', () => {
    expect(parseHalCard(cardJson({ v: 2, type: 'options', options: ['A', 'B'] }))).toBeNull();
    expect(parseHalCard(cardJson({ type: 'options', options: ['A', 'B'] }))).toBeNull();
  });

  it('rejects an unknown type', () => {
    expect(parseHalCard(cardJson({ v: 1, type: 'poll', options: ['A', 'B'] }))).toBeNull();
  });

  it('rejects non-object JSON', () => {
    expect(parseHalCard('"options"')).toBeNull();
    expect(parseHalCard('[1,2]')).toBeNull();
  });

  it('rejects options cards outside the 2–4 choice range', () => {
    expect(parseHalCard(cardJson({ v: 1, type: 'options', options: ['Only'] }))).toBeNull();
    expect(parseHalCard(cardJson({ v: 1, type: 'options', options: ['1', '2', '3', '4', '5'] }))).toBeNull();
    expect(parseHalCard(cardJson({ v: 1, type: 'options', options: ['A', 42] }))).toBeNull();
  });

  it('rejects an approval card without a title', () => {
    expect(parseHalCard(cardJson({ v: 1, type: 'approval', detail: 'details' }))).toBeNull();
  });

  it('rejects an agenda card with a malformed item', () => {
    expect(
      parseHalCard(cardJson({ v: 1, type: 'agenda', items: [{ title: 'No time' }] })),
    ).toBeNull();
    expect(parseHalCard(cardJson({ v: 1, type: 'agenda', items: [] }))).toBeNull();
  });

  it('rejects a file card without a name and an image card without a url', () => {
    expect(parseHalCard(cardJson({ v: 1, type: 'file', size: 10 }))).toBeNull();
    expect(parseHalCard(cardJson({ v: 1, type: 'image', alt: 'no url' }))).toBeNull();
  });

  it('rejects a list card with no items', () => {
    expect(parseHalCard(cardJson({ v: 1, type: 'list', items: [] }))).toBeNull();
  });

  it('rejects a link card with a non-http(s) URL', () => {
    expect(
      parseHalCard(cardJson({ v: 1, type: 'link', title: 'X', url: 'javascript:alert(1)' })),
    ).toBeNull();
    expect(
      parseHalCard(cardJson({ v: 1, type: 'link', title: 'X', url: 'data:text/html,<b>hi</b>' })),
    ).toBeNull();
    expect(parseHalCard(cardJson({ v: 1, type: 'link', title: 'X', url: 'ftp://x/file' }))).toBeNull();
  });

  it('rejects a link card with a missing or empty title', () => {
    expect(parseHalCard(cardJson({ v: 1, type: 'link', url: 'https://x' }))).toBeNull();
    expect(parseHalCard(cardJson({ v: 1, type: 'link', title: '', url: 'https://x' }))).toBeNull();
    expect(parseHalCard(cardJson({ v: 1, type: 'link', title: '   ', url: 'https://x' }))).toBeNull();
  });

  it('rejects a link card with a missing or malformed URL', () => {
    expect(parseHalCard(cardJson({ v: 1, type: 'link', title: 'X' }))).toBeNull();
    expect(parseHalCard(cardJson({ v: 1, type: 'link', title: 'X', url: '' }))).toBeNull();
    expect(parseHalCard(cardJson({ v: 1, type: 'link', title: 'X', url: 'not a url' }))).toBeNull();
    expect(parseHalCard(cardJson({ v: 1, type: 'link', title: 'X', url: 'example.com/path' }))).toBeNull();
  });
});

describe('parseMessageSegments', () => {
  it('returns a single text segment when there is no card', () => {
    expect(parseMessageSegments('Just a message')).toEqual([{ kind: 'text', text: 'Just a message' }]);
  });

  it('returns no segments for empty text', () => {
    expect(parseMessageSegments('')).toEqual([]);
    expect(parseMessageSegments('   ')).toEqual([]);
  });

  it('extracts a card surrounded by text', () => {
    const text = `Pick a day:\n${fence(cardJson({ v: 1, type: 'options', options: ['Tue', 'Wed'] }))}\nThanks!`;
    const segments = parseMessageSegments(text);
    expect(segments.map((s) => s.kind)).toEqual(['text', 'card', 'text']);
    expect(segments[0].kind === 'text' && segments[0].text).toContain('Pick a day:');
    expect(segments[2].kind === 'text' && segments[2].text).toContain('Thanks!');
    const cardSeg = segments[1];
    expect(cardSeg.kind === 'card' && cardSeg.card.type).toBe('options');
  });

  it('extracts multiple cards from one message', () => {
    const text = [
      fence(cardJson({ v: 1, type: 'list', items: ['One', 'Two'] })),
      'and then:',
      fence(cardJson({ v: 1, type: 'approval', title: 'Proceed?' })),
    ].join('\n');
    const segments = parseMessageSegments(text);
    expect(segments.map((s) => s.kind)).toEqual(['card', 'text', 'card']);
    expect(segments[0].kind === 'card' && segments[0].card.type).toBe('list');
    expect(segments[2].kind === 'card' && segments[2].card.type).toBe('approval');
  });

  it('leaves an invalid card fence as plain text', () => {
    const text = `Look:\n${fence('{broken json')}`;
    const segments = parseMessageSegments(text);
    expect(segments).toHaveLength(1);
    expect(segments[0].kind).toBe('text');
    expect(segments[0].kind === 'text' && segments[0].text).toContain('hal-card');
  });

  it('leaves a wrong-version card fence as plain text', () => {
    const text = fence(cardJson({ v: 99, type: 'options', options: ['A', 'B'] }));
    const segments = parseMessageSegments(text);
    expect(segments).toHaveLength(1);
    expect(segments[0].kind).toBe('text');
  });

  it('extracts a link card from a message', () => {
    const text = `Tap to connect:\n${fence(
      cardJson({
        v: 1,
        type: 'link',
        title: 'Connect Google Calendar',
        url: 'https://link.robinsonpod.com/?session_token=abc',
        label: 'Connect',
      }),
    )}`;
    const segments = parseMessageSegments(text);
    expect(segments.map((s) => s.kind)).toEqual(['text', 'card']);
    const cardSeg = segments[1];
    expect(cardSeg.kind === 'card' && cardSeg.card.type).toBe('link');
  });

  it('leaves a link card fence with a javascript: URL as plain text', () => {
    const text = fence(cardJson({ v: 1, type: 'link', title: 'X', url: 'javascript:alert(1)' }));
    const segments = parseMessageSegments(text);
    expect(segments).toHaveLength(1);
    expect(segments[0].kind).toBe('text');
    expect(segments[0].kind === 'text' && segments[0].text).toContain('hal-card');
  });

  it('does not treat other code fences as cards', () => {
    const text = '```js\nconst x = 1;\n```';
    const segments = parseMessageSegments(text);
    expect(segments).toEqual([{ kind: 'text', text }]);
  });
});

describe('cardActionToMessage', () => {
  it('sends the chosen option text', () => {
    expect(cardActionToMessage({ kind: 'option', value: 'Wed' })).toBe('Wed');
  });

  it('sends approval outcomes with the card title', () => {
    expect(cardActionToMessage({ kind: 'approval', approved: true, title: 'Send email?' })).toBe(
      'Approved: Send email?',
    );
    expect(cardActionToMessage({ kind: 'approval', approved: false, title: 'Send email?' })).toBe(
      'Denied: Send email?',
    );
  });
});
