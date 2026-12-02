import type { CheckAnswer } from '../../core/types';
import type { FoundDue } from '../finders/types';
import type { VisitMessage } from '../messages';
import type { PageSample } from '../runner';
import type { LaunchStep } from '../../core/assignmentLaunch';

export interface FrameLaunch {
  title: string;
  pearsonId?: string;
}

/** A title the frame host listed on a page, with the key it is known by. */
export interface ListedTitle {
  key: string;
  title: string;
}

/** What the frame host is asked to read in one iframe. */
export interface FrameVisitRequest {
  token: string;
  url: string;
  mode: 'due' | 'session' | 'syllabus' | 'check' | 'launch';
  launch?: FrameLaunch;
  platform?: string;
  titles?: ListedTitle[];
  helloMs?: number;
  readMs?: number;
}

/** What a frame reader is told to do once the frame host has answered its hello. */
export interface FrameConfig {
  mode: FrameVisitRequest['mode'];
  platform?: string;
  allowOpen: boolean;
  titles: ListedTitle[];
  launch?: FrameLaunch;
}

export interface Listed {
  key: string;
  found: FoundDue;
}

export interface FrameResult {
  status: 'found' | 'checked' | 'none' | 'text' | 'landed' | 'blocked' | 'signed_out' | 'assignment' | 'assignment_closed';
  /** The verified destination, returned only to the user-initiated launcher. */
  assignmentUrl?: string;
  host?: string;
  landed?: string;
  found?: FoundDue;
  /** Rendered Pearson assignment table; transient, not a log entry. */
  sessionHtml?: string;
  /** Whether the page showed the work done (check mode; or found together with the date in due mode). */
  check?: CheckAnswer;
  lines?: string[];
  listed: Listed[];
  frames: { url: string; top: boolean }[];
  clicked: string[];
  pages: PageSample[];
}

/** The only thing that travels by postMessage: the nonce. Everything else goes by runtime messaging. */
export type HelloPost = { dueboard: 'hello'; nonce: string };

/** The frame host's answer to a valid hello, so the reader knows it is inside the frame host and not a website. */
export type AckPost = { dueboard: 'ack'; nonce: string };

export type ReaderMessage =
  /** Answered with FrameConfig | null. */
  | { type: 'frameConfig'; nonce: string }
  | { type: 'frameLaunchStep'; nonce: string; step: LaunchStep; frameUrl: string }
  | { type: 'frameLaunchReady'; nonce: string; url: string }
  | { type: 'frameLaunchLink'; nonce: string; frameUrl: string; url: string; via: 'anchor' | 'wiley-anchor' | 'wiley-popup' }
  | { type: 'framePearsonHomework'; nonce: string; frameUrl: string; access: 'available' | 'closed' }
  | { type: 'frameMessage'; nonce: string; message: VisitMessage | { type: 'visitListed'; listed: Listed[] } };

const NONCE = /^[0-9a-f]{32}$/;

export const isHelloPost = (v: unknown): v is HelloPost => {
  const o = v as { dueboard?: unknown; nonce?: unknown } | null;
  return !!o && typeof o === 'object' && o.dueboard === 'hello' && typeof o.nonce === 'string' && NONCE.test(o.nonce);
};

export const isReaderMessage = (v: unknown): v is ReaderMessage => {
  const o = v as { type?: unknown; nonce?: unknown; message?: unknown } | null;
  if (!o || typeof o !== 'object' || typeof o.nonce !== 'string' || !NONCE.test(o.nonce)) return false;
  if (o.type === 'frameConfig') return true;
  if (o.type === 'frameLaunchStep' || o.type === 'frameLaunchReady' || o.type === 'frameLaunchLink' || o.type === 'framePearsonHomework') return true;
  return o.type === 'frameMessage' && !!o.message && typeof o.message === 'object' && typeof (o.message as { type?: unknown }).type === 'string';
};

export const isAckPost = (v: unknown): v is AckPost => {
  const o = v as { dueboard?: unknown; nonce?: unknown } | null;
  return !!o && typeof o === 'object' && o.dueboard === 'ack' && typeof o.nonce === 'string' && NONCE.test(o.nonce);
};
