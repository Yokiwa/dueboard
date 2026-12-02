import { AuthError, getHtml, NetworkError } from '../http';
import { createLimiter } from '../limit';
import type { Connector, ConnectorResult, RawItem } from '../../core/types';
import { GS_BASE, GradescopeParseError, type GradescopeParser } from './parse';

export interface GradescopeOptions {
  parser: GradescopeParser;
  fetchImpl?: typeof fetch;
  concurrency?: number;
  retries?: number;
  backoffMs?: number;
}

const LOGIN_FORM = /<form[^>]+action="\/login"/i;

export function createGradescopeConnector(opts: GradescopeOptions): Connector {
  const limit = createLimiter(Math.max(1, Math.floor(opts.concurrency ?? 4)));
  const retries = Math.max(0, Math.floor(opts.retries ?? 2));
  const backoffMs = Math.max(0, opts.backoffMs ?? 250);

  async function page(url: string): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      try {
        const html = await limit(() => getHtml(url, opts.fetchImpl));
        if (LOGIN_FORM.test(html)) throw new AuthError(`${url}: login form`);
        return html;
      } catch (error) {
        const transient = error instanceof NetworkError &&
          (error.status === undefined || error.status === 429 || (typeof error.status === 'number' && error.status >= 500));
        if (!transient || attempt >= retries) throw error;
        await new Promise(resolve => setTimeout(resolve, backoffMs * 2 ** attempt));
      }
    }
  }

  async function fetchAll(): Promise<ConnectorResult> {
    try {
      const courses = await Promise.resolve(opts.parser.home(await page(`${GS_BASE}/account`)));
      const items: RawItem[] = [];
      const partial: string[] = [];
      // The account page just answered, so the session is fine: one course refusing the student (an instructor closed
      // it after the term) is that course's failure. Only when every course refuses has the session itself ended.
      let refused: AuthError | null = null;
      let refusals = 0;
      await Promise.all(
        courses.map(async (c) => {
          try {
            const html = await page(`${GS_BASE}/courses/${c.sourceCourseId}`);
            items.push(...(await Promise.resolve(opts.parser.course(html, c.sourceCourseId))));
          } catch (e) {
            if (e instanceof AuthError) {
              refused = e;
              refusals += 1;
            }
            partial.push(c.sourceCourseId);
          }
        }),
      );
      if (refused && refusals === courses.length) throw refused;
      partial.sort();
      return { ok: true, courses, items, links: [], partial };
    } catch (e) {
      if (e instanceof AuthError) return { ok: false, reason: 'not_logged_in', detail: e.message };
      if (e instanceof GradescopeParseError || (e as Error)?.name === 'GradescopeParseError') {
        return { ok: false, reason: 'parse_error', detail: (e as Error).message };
      }
      return { ok: false, reason: 'network', detail: String(e) };
    }
  }

  return { id: 'gradescope', fetchAll };
}
