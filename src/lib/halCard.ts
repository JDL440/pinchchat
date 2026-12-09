/**
 * hal-card protocol v1 (see CLIENT-SPEC.md).
 *
 * An agent embeds cards in a message as fenced blocks:
 *
 * ```hal-card
 * {"v":1,"type":"options","prompt":"Which day?","options":["Tue","Wed"]}
 * ```
 *
 * Parsing is strict: version must be 1, the type must be known, and each
 * type's required fields must be present and well-typed. Anything invalid
 * is left as plain text so a malformed card degrades to a code block
 * instead of breaking the message.
 */

export interface OptionsCard {
  v: 1;
  type: 'options';
  prompt?: string;
  options: string[];
}

export interface ApprovalCard {
  v: 1;
  type: 'approval';
  title: string;
  detail?: string;
  approveLabel?: string;
  denyLabel?: string;
}

export interface AgendaItem {
  time: string;
  title: string;
}

export interface AgendaCard {
  v: 1;
  type: 'agenda';
  title?: string;
  items: AgendaItem[];
}

export interface FileCard {
  v: 1;
  type: 'file';
  name: string;
  size?: string | number;
  url?: string;
}

export interface ImageCard {
  v: 1;
  type: 'image';
  url: string;
  alt?: string;
  caption?: string;
}

export interface ListCard {
  v: 1;
  type: 'list';
  title?: string;
  items: string[];
}

export interface LinkCard {
  v: 1;
  type: 'link';
  title: string;
  url: string;
  label?: string;
}

export type HalCard =
  | OptionsCard
  | ApprovalCard
  | AgendaCard
  | FileCard
  | ImageCard
  | ListCard
  | LinkCard;

export type MessageSegment =
  | { kind: 'text'; text: string }
  | { kind: 'card'; card: HalCard; raw: string };

/** Actions a user can take on a rendered card */
export type HalCardAction =
  | { kind: 'option'; value: string }
  | { kind: 'approval'; approved: boolean; title: string };

/** The chat message sent when a card action is taken */
export function cardActionToMessage(action: HalCardAction): string {
  if (action.kind === 'option') return action.value;
  return action.approved ? `Approved: ${action.title}` : `Denied: ${action.title}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function optString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function reqString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function stringArray(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  if (!value.every((v) => typeof v === 'string' && v.trim().length > 0)) return null;
  return value as string[];
}

/** A non-empty string that parses as an http(s) URL; anything else is null. */
function httpUrl(value: unknown): string | null {
  const url = reqString(value);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** Validate a parsed JSON value as a hal-card; returns null when invalid. */
export function validateHalCard(value: unknown): HalCard | null {
  if (!isRecord(value)) return null;
  if (value.v !== 1) return null;

  switch (value.type) {
    case 'options': {
      const options = stringArray(value.options);
      // Protocol v1: 2–4 choices
      if (!options || options.length < 2 || options.length > 4) return null;
      const card: OptionsCard = { v: 1, type: 'options', options };
      const prompt = optString(value.prompt);
      if (prompt) card.prompt = prompt;
      return card;
    }
    case 'approval': {
      const title = reqString(value.title);
      if (!title) return null;
      const card: ApprovalCard = { v: 1, type: 'approval', title };
      const detail = optString(value.detail);
      if (detail) card.detail = detail;
      const approveLabel = optString(value.approveLabel);
      if (approveLabel) card.approveLabel = approveLabel;
      const denyLabel = optString(value.denyLabel);
      if (denyLabel) card.denyLabel = denyLabel;
      return card;
    }
    case 'agenda': {
      if (!Array.isArray(value.items) || value.items.length === 0) return null;
      const items: AgendaItem[] = [];
      for (const item of value.items) {
        if (!isRecord(item)) return null;
        const time = reqString(item.time);
        const title = reqString(item.title);
        if (!time || !title) return null;
        items.push({ time, title });
      }
      const card: AgendaCard = { v: 1, type: 'agenda', items };
      const title = optString(value.title);
      if (title) card.title = title;
      return card;
    }
    case 'file': {
      const name = reqString(value.name);
      if (!name) return null;
      const card: FileCard = { v: 1, type: 'file', name };
      if (typeof value.size === 'string' || typeof value.size === 'number') card.size = value.size;
      const url = optString(value.url);
      if (url) card.url = url;
      return card;
    }
    case 'image': {
      const url = reqString(value.url) ?? reqString(value.src);
      if (!url) return null;
      const card: ImageCard = { v: 1, type: 'image', url };
      const alt = optString(value.alt);
      if (alt) card.alt = alt;
      const caption = optString(value.caption);
      if (caption) card.caption = caption;
      return card;
    }
    case 'list': {
      const items = stringArray(value.items);
      if (!items) return null;
      const card: ListCard = { v: 1, type: 'list', items };
      const title = optString(value.title);
      if (title) card.title = title;
      return card;
    }
    case 'link': {
      const title = reqString(value.title);
      if (!title) return null;
      const url = httpUrl(value.url);
      if (!url) return null;
      const card: LinkCard = { v: 1, type: 'link', title, url };
      const label = optString(value.label);
      if (label) card.label = label;
      return card;
    }
    default:
      return null;
  }
}

/** Parse the JSON body of a hal-card fence; null when invalid. */
export function parseHalCard(raw: string): HalCard | null {
  try {
    return validateHalCard(JSON.parse(raw));
  } catch {
    return null;
  }
}

const FENCE_RE = /```hal-card[ \t]*\r?\n([\s\S]*?)```/g;

/**
 * Split message markdown into text and card segments. Valid hal-card
 * fences become card segments; invalid ones stay in the surrounding text
 * untouched. Empty text segments are dropped.
 */
export function parseMessageSegments(text: string): MessageSegment[] {
  const segments: MessageSegment[] = [];
  let lastIndex = 0;

  const pushText = (chunk: string) => {
    if (chunk.trim().length > 0) segments.push({ kind: 'text', text: chunk });
  };

  for (const match of text.matchAll(FENCE_RE)) {
    const raw = match[1].trim();
    const card = parseHalCard(raw);
    if (!card) continue; // Leave invalid fences in the text flow
    pushText(text.slice(lastIndex, match.index));
    segments.push({ kind: 'card', card, raw });
    lastIndex = match.index + match[0].length;
  }
  pushText(text.slice(lastIndex));

  if (segments.length === 0 && text.trim().length > 0) {
    return [{ kind: 'text', text }];
  }
  return segments;
}
