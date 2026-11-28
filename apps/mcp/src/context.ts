import { Feed, FeedUnavailable } from './feed.ts'

export interface ServerDeps {
  fetch: typeof fetch
  now: () => Date
  /** Where relative Scan paths resolve. */
  cwd: string
  feedUrl: string
  /** Per-request timeout for the feed and OSV.dev. Default 10 s. */
  timeoutMs?: number
  /** Reads a dependency file as UTF-8. Default: the file system. */
  readFile?: (path: string) => Promise<string>
}

/** What every tool gets: the shared feed and the outside world. */
export interface ToolContext {
  deps: ServerDeps
  feed: Feed
}

// One feed per deps object: the HTTP test handler calls the server factory once per request, and
// every instance must share the cache.
const feeds = new WeakMap<ServerDeps, Feed>()
export function feedOf(deps: ServerDeps): Feed {
  let feed = feeds.get(deps)
  if (!feed) feeds.set(deps, (feed = new Feed(deps)))
  return feed
}

/** A failure to read the feed, as a tool result the model can act on. */
export function unreachable(err: unknown) {
  if (!(err instanceof FeedUnavailable)) throw err
  return { content: [{ type: 'text' as const, text: err.message }], isError: true }
}
