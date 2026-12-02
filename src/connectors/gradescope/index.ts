import { AuthError, getHtml } from '../http';
import { createLimiter } from '../limit';
import type { Connector, ConnectorResult, RawItem } from '../../core/types';
import { GS_BASE, GradescopeParseError, type GradescopeParser } from './parse';

export interface GradescopeOptions {
  parser: GradescopeParser;
  fetchImpl?: typeof fetch;
  /** Max concurrent HTTP requests. Default 4. */
  concurrency?: number;
  /** Max retries per page on transient failure. Default 2. */
  retries?: number;
  /** Base backoff in ms (doubles per retry). Default 250. */
  backoffMs?: number;
}

const LOGIN_FORM = /<form[^>]+action="\/login"/i;

/**
 * Bounded-concurrency map. Runs at most `n` tasks in flight at once,
 * preserving output order. Used as the pool that the limiter sits on top of,
 * so the limiter never sees more than `n` pending requests either.
 */
async function mapLimit<T, R>(
  xs: readonly T[],
  n: number,
  fn: (x: T, idx: number) => Promise<R>,
): Promise<R[]> {
  if (xs.length === 0) return [];
  const out = new Array<R>(xs.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(n, xs.length) },
    async () => {
      while (true) {
        const idx = next++;
        if (idx >= xs.length) return;
        out[idx] = await fn(xs[idx], idx);
      }
    },
  );
  await Promise.all(workers);
  return out;
}

export function createGradescopeConnector(opts: GradescopeOptions): Connector {
  const concurrency = Math.max(1, opts.concurrency ?? 4);
  const retries = Math.max(0, opts.retries ?? 2);
  const backoffMs = Math.max(0, opts.backoffMs ?? 250);

  // One limiter per connector. All page() calls funnel through it, so the
  // total in-flight count against Gradescope is bounded by `concurrency`
  // regardless of how many fan-outs we do internally.
  const limit = createLimiter(concurrency);

  // ---- Single-page fetch with auth detection + bounded retry ----
  async function fetchPage(url: string): Promise<string> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const html = await limit(() => getHtml(url, opts.fetchImpl));
        if (LOGIN_FORM.test(html)) {
          // Auth errors are not transient — fail fast, don't retry.
          throw new AuthError(`${url}: login form`);
        }
        return html;
      } catch (err) {
        if (err instanceof AuthError) throw err;
        lastErr = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, backoffMs * 2 ** attempt));
        }
      }
    }
    throw lastErr;
  }

  // ---- Fetch one page and parse it, in one round trip ----
  async function fetchAndParse(url: string): Promise<RawItem[]> {
    const html = await fetchPage(url);
    // Parser is CPU-bound; wrap so a parse failure is distinguishable.
    try {
      const parsed = opts.parser.parse(html);
      return parsed.items;
    } catch (err) {
      if (err instanceof GradescopeParseError) throw err;
      throw new GradescopeParseError(
        `${url}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // ---- Discover pagination from the first page, then fan out ----
  async function fetchAll(): Promise<RawItem[]> {
    const firstHtml = await fetchPage(GS_BASE);

    // ASSUMPTION: parser.parse(html) returns { items, nextPages?: string[] }
    // If your parser instead returns a `totalPages` count or a `hasNext`
    // cursor, adapt `pageUrls` below — the concurrency strategy is the same.
    const first = opts.parser.parse(firstHtml);

    const pageUrls = first.nextPages ?? [];
    const items: RawItem[] = [...first.items];

    if (pageUrls.length === 0) return items;

    // Fan out ALL pages in parallel through mapLimit; the limiter caps
    // real in-flight requests at `concurrency`, so this is safe.
    const rest = await mapLimit(pageUrls, concurrency, fetchAndParse);

    for (const chunk of rest) {
      // push in chunks to avoid `items.push(...bigArray)` stack issues
      for (const it of chunk) items.push(it);
    }
    return items;
  }

  return {
    async fetch(): Promise<ConnectorResult> {
      try {
        const items = await fetchAll();
        return { ok: true, items };
      } catch (err) {
        if (err instanceof AuthError) throw err;
        if (err instanceof GradescopeParseError) {
          return { ok: false, error: err.message, items: [] };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          items: [],
        };
      }
    },
  };
}
