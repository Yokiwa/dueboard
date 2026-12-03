/*
 * The website's stand-in for `wxt/browser` (site.config.ts aliases it here). The real src/storage/store.ts runs on this
 * in-memory storage, so the demo uses the extension's own logic; nothing is saved and nothing reaches an extension.
 */

type Listener = (changes: Record<string, { newValue?: unknown; oldValue?: unknown }>, area: string) => void;

const data = new Map<string, unknown>();
const listeners = new Set<Listener>();
const copy = <T>(v: T): T => (v === undefined ? v : (structuredClone(v) as T));

function emit(changes: Record<string, { newValue?: unknown; oldValue?: unknown }>) {
  if (Object.keys(changes).length === 0) return;
  for (const l of [...listeners]) l(changes, 'local');
}

const local = {
  async get(keys?: string | string[] | Record<string, unknown> | null): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    if (keys === null || keys === undefined) {
      for (const [k, v] of data) out[k] = copy(v);
      return out;
    }
    const wanted = typeof keys === 'string' ? { [keys]: undefined } : Array.isArray(keys) ? Object.fromEntries(keys.map((k) => [k, undefined])) : keys;
    for (const [k, fallback] of Object.entries(wanted)) {
      if (data.has(k)) out[k] = copy(data.get(k));
      else if (fallback !== undefined) out[k] = fallback;
    }
    return out;
  },
  async set(items: Record<string, unknown>): Promise<void> {
    const changes: Record<string, { newValue?: unknown; oldValue?: unknown }> = {};
    for (const [k, v] of Object.entries(items)) {
      const old = data.get(k);
      data.set(k, copy(v));
      changes[k] = old === undefined ? { newValue: copy(v) } : { oldValue: old, newValue: copy(v) };
    }
    emit(changes);
  },
  async remove(keys: string | string[]): Promise<void> {
    const changes: Record<string, { oldValue?: unknown }> = {};
    for (const k of typeof keys === 'string' ? [keys] : keys) {
      if (!data.has(k)) continue;
      changes[k] = { oldValue: data.get(k) };
      data.delete(k);
    }
    emit(changes);
  },
  async clear(): Promise<void> {
    data.clear();
  },
};

const known = {
  storage: {
    local,
    session: local,
    onChanged: {
      addListener: (l: Listener) => void listeners.add(l),
      removeListener: (l: Listener) => void listeners.delete(l),
      hasListener: (l: Listener) => listeners.has(l),
    },
  },
  runtime: {
    getURL: (path: string) => path,
    sendMessage: async (_message?: unknown) => null,
  },
  permissions: {
    contains: async (_query?: unknown) => false,
    request: async () => false,
    getAll: async () => ({ origins: [], permissions: [] }),
  },
};

/** Any API not listed above: every property exists, and calling one resolves undefined. */
function inert(target: object = function () {}): unknown {
  return new Proxy(target, {
    get(t, prop) {
      if (prop === 'then') return undefined;
      const own = (t as Record<PropertyKey, unknown>)[prop];
      if (own !== undefined) return own;
      return inert();
    },
    apply: () => Promise.resolve(undefined),
  });
}

function wrap<T extends object>(obj: T): T {
  return new Proxy(obj, {
    get(t, prop) {
      if (prop === 'then') return undefined;
      const v = (t as Record<PropertyKey, unknown>)[prop];
      if (v === undefined) return inert();
      return typeof v === 'object' && v !== null ? wrap(v) : v;
    },
  });
}

export const browser = wrap(known) as typeof known;
export default browser;
