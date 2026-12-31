# feed-merge

[![CI](https://github.com/huliwangye-source/feedmerge/actions/workflows/ci.yml/badge.svg)](https://github.com/huliwangye-source/feedmerge/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/feed-merge.svg)](https://www.npmjs.com/package/feed-merge)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Merge multiple RSS 2.0 / Atom feeds into one clean RSS 2.0 stream — from the command line, with zero dependencies.**

```bash
npx feed-merge https://a.dev/feed.xml https://b.dev/feed -o merged.xml
```

## Why

Most feed mergers are hosted services: you paste your sources into someone's web app and hope it stays up. `feed-merge` runs the merge locally — pipe it into cron, a static site generator, or your own reader. No accounts, no API keys, no rate limits.

- **Zero dependencies** — one small file, nothing to audit, nothing to break
- **Deduplication** — the same story syndicated to two feeds appears once (first occurrence wins)
- **Keyword filtering** — keep or drop entries by title/summary match
- **Date-sorted output** — newest first (or `asc`, or `none` to preserve input order)
- **Valid RSS 2.0 out** — CDATA-safe titles/descriptions, proper entity escaping, RFC 822 dates

## Install

```bash
npm install -g feed-merge   # or just: npx feed-merge ...
```

Requires Node 18+ (uses global `fetch`).

## Usage

```
feed-merge <url>... [options]

  -o, --out <file>         Write result to a file (default: stdout)
  -l, --limit <n>          Keep at most <n> items
  -i, --include <a,b,c>    Keep only items matching ANY of these keywords
  -x, --exclude <a,b,c>    Drop items matching ANY of these keywords
  -t, --title <t>          Output channel title
  -s, --site <url>         Output channel link
  -d, --description <d>    Output channel description
      --sort <desc|asc>    Sort order by date (default: desc)
```

### Examples

Merge two blogs into one file:

```bash
feed-merge https://blog1.dev/feed.xml https://blog2.dev/feed.xml -o merged.xml
```

A noise-free "reading list" feed: exclude sponsored posts, cap at 50 items:

```bash
feed-merge https://hnrss.org/frontpage https://feeds.bbci.co.uk/news/rss.xml \
  -x "sponsored,deal" -l 50 -t "My Reading List"
```

Keep only posts about a topic:

```bash
feed-merge https://a.dev/feed https://b.dev/feed -i "homeassistant,rss"
```

Cron job that rebuilds a merged feed every hour:

```
0 * * * * feed-merge https://a.dev/feed https://b.dev/feed -o /var/www/merged.xml
```

## Programmatic API

```js
const { fetchFeed, mergeFeeds, toRss } = require('feed-merge');

const feeds = await Promise.all([
  fetchFeed('https://a.dev/feed.xml'),
  fetchFeed('https://b.dev/feed.xml'),
]);
const items = mergeFeeds(feeds, { exclude: ['sponsored'], limit: 50 });
const xml = toRss({ title: 'Merged' }, items);
```

## Notes & limits

- The built-in parser extracts what a merger needs (title, link, id, date, summary) from well-formed RSS 2.0 and Atom documents. It is not a full XML parser and does not validate — malformed feeds will produce partial results.
- Deduplication keys on the entry link (query string and fragment stripped), falling back to `<guid>`/`<id>`.
- Sorting treats undated entries as oldest.

## No-install web version

Prefer a browser? The same merge and keyword-mute functionality runs free on [RSSFeedX](https://rssfeedx.com/tools/feed-merge/) — [Feed Filter](https://rssfeedx.com/tools/feed-filter/) adds keyword/domain muting and per-feed export.

## License

[MIT](LICENSE)
