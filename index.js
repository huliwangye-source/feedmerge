#!/usr/bin/env node
'use strict';

const { fetchFeed, mergeFeeds, toRss } = require('./lib/merge');

const HELP = `feedmerge — merge multiple RSS/Atom feeds into one RSS 2.0 stream.

Usage:
  feedmerge <url>... [options]

Options:
  -o, --out <file>         Write result to a file (default: stdout)
  -l, --limit <n>          Keep at most <n> items (default: no limit)
  -i, --include <a,b,c>    Keep only items matching ANY of these keywords
  -x, --exclude <a,b,c>    Drop items matching ANY of these keywords
  -t, --title <t>          Output channel title
  -s, --site <url>         Output channel link
  -d, --description <d>    Output channel description
      --sort <desc|asc>    Sort order by date (default: desc)
  -h, --help               Show this help

Examples:
  feedmerge https://a.dev/feed.xml https://b.dev/feed -o merged.xml
  feedmerge https://a.dev/feed -x "sponsored,deal" -l 50
  feedmerge https://a.dev/feed https://b.dev/feed -t "My Reading List" | feedmerge -h >/dev/null
`;

function parseArgs(argv) {
  const opts = { _: [], include: [], exclude: [], sort: 'desc', limit: 0 };
  const need = (i, name) => {
    if (i + 1 >= argv.length) {
      console.error(`Missing value for ${name}`);
      process.exit(2);
    }
    return argv[i + 1];
  };
  const splitList = (s) => s.split(',').map((k) => k.trim()).filter(Boolean);

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h': case '--help': console.log(HELP); process.exit(0); break;
      case '-o': case '--out': opts.out = need(i, a); i++; break;
      case '-l': case '--limit': opts.limit = parseInt(need(i, a), 10) || 0; i++; break;
      case '-i': case '--include': opts.include = splitList(need(i, a)); i++; break;
      case '-x': case '--exclude': opts.exclude = splitList(need(i, a)); i++; break;
      case '-t': case '--title': opts.title = need(i, a); i++; break;
      case '-s': case '--site': opts.site = need(i, a); i++; break;
      case '-d': case '--description': opts.description = need(i, a); i++; break;
      case '--sort': opts.sort = need(i, a); i++; break;
      default:
        if (a.startsWith('-')) { console.error(`Unknown option: ${a}`); process.exit(2); }
        opts._.push(a);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts._.length === 0) { console.log(HELP); process.exit(0); }

  const feeds = await Promise.all(opts._.map((u) => fetchFeed(u)));
  const items = mergeFeeds(feeds, {
    include: opts.include,
    exclude: opts.exclude,
    limit: opts.limit,
    sort: opts.sort,
  });

  const xml = toRss(
    { title: opts.title, link: opts.site, description: opts.description },
    items
  );

  if (opts.out) {
    const fs = require('fs');
    fs.writeFileSync(opts.out, xml, 'utf8');
    console.error(`Wrote ${items.length} items to ${opts.out}`);
  } else {
    process.stdout.write(xml);
  }
}

main().catch((err) => {
  console.error('feedmerge:', err.message);
  process.exit(1);
});
