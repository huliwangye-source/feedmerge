'use strict';

/**
 * feedmerge core — zero-dependency RSS 2.0 / Atom parsing, merging and output.
 *
 * The parser is intentionally small: it extracts the handful of fields a
 * merger actually needs (title, link, id, date, summary) from well-formed
 * RSS 2.0 and Atom documents. It is not a general-purpose XML parser.
 */

const ENTITIES = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&nbsp;': ' ',
  '&amp;': '&',
};

/** Decode the XML entities that commonly appear in feed text. */
function decodeEntities(str) {
  if (!str) return '';
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (m) => ENTITIES[m]);
}

/** Strip CDATA wrappers and XML comments. */
function stripCDATA(str) {
  if (!str) return '';
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
}

/** Get the raw (entity-encoded) text of the first <tag> occurrence inside a block. */
function tagRaw(block, names) {
  for (const name of names) {
    const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i');
    const m = block.match(re);
    if (m) return stripCDATA(m[1]);
  }
  return '';
}

/** Plain-text summary: strip HTML tags first, THEN decode entities. */
function summaryText(block, names) {
  return decodeEntities(tagRaw(block, names).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
}

/** Resolve the best link out of RSS <link> or Atom <link href=...> tags. */
function extractLink(block) {
  // Atom: prefer rel="alternate", fall back to any <link href>.
  const atomLinks = [...block.matchAll(/<link\b([^>]*)>/gi)];
  for (const attrs of atomLinks) {
    if (/\brel\s*=\s*["']alternate["']/i.test(attrs[1])) {
      const href = attrs[1].match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (href) return decodeEntities(href[1]);
    }
  }
  for (const attrs of atomLinks) {
    if (/\/>/i.test(attrs[0]) || !attrs[0].includes('</link>')) {
      const href = attrs[1].match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (href) return decodeEntities(href[1]);
    }
  }
  // RSS: <link>text</link>
  return decodeEntities(tagRaw(block, ['link']));
}

/** Best-effort date: pubDate / published / updated / dc:date. */
function extractDate(block) {
  const raw = decodeEntities(tagRaw(block, ['pubDate', 'published', 'updated', 'dc:date']));
  if (!raw) return null;
  const ts = Date.parse(raw);
  return Number.isNaN(ts) ? null : ts;
}

/** Parse an RSS 2.0 or Atom document into a normalized feed object. */
function parseFeed(xml) {
  const src = stripCDATA(xml).replace(/^\uFEFF/, '').trim();
  const isAtom = /<feed[\s>]/i.test(src) && !/<rss[\s>]/i.test(src);

  const channelBlock = isAtom
    ? src
    : (src.match(/<channel[\s>][\s\S]*?<\/channel>/i) || [src])[0];

  const feed = {
    type: isAtom ? 'atom' : 'rss',
    title: decodeEntities(tagRaw(channelBlock, ['title'])),
    link: extractLink(channelBlock.replace(/<item[\s>][\s\S]*?<\/item>/gi, '')),
    items: [],
  };

  const itemRe = isAtom
    ? /<entry[\s>][\s\S]*?<\/entry>/gi
    : /<item[\s>][\s\S]*?<\/item>/gi;

  for (const block of src.match(itemRe) || []) {
    feed.items.push({
      title: decodeEntities(tagRaw(block, ['title'])),
      link: extractLink(block),
      id: decodeEntities(tagRaw(block, ['guid', 'id'])) || extractLink(block),
      date: extractDate(block),
      summary: summaryText(block, ['description', 'summary', 'content:encoded', 'content']),
    });
  }
  return feed;
}

/** Match a keyword list (case-insensitive) against title + summary. */
function matchesKeywords(item, keywords) {
  const hay = `${item.title} ${item.summary}`.toLowerCase();
  return keywords.some((k) => hay.includes(k.toLowerCase()));
}

/**
 * Merge parsed feeds into one deduplicated, sorted item list.
 *
 * @param {Array<object>} feeds   Results of parseFeed()
 * @param {object}        [opts]  { include: string[], exclude: string[], limit: number, sort: 'desc'|'asc'|'none' }
 */
function mergeFeeds(feeds, opts = {}) {
  const { include = [], exclude = [], limit = 0, sort = 'desc' } = opts;
  const seen = new Set();
  const items = [];

  for (const feed of feeds) {
    for (const item of feed.items) {
      const key = (item.link || item.id || '').replace(/[#?].*$/, '').toLowerCase();
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      items.push(item);
    }
  }

  let out = items;
  if (include.length) out = out.filter((i) => matchesKeywords(i, include));
  if (exclude.length) out = out.filter((i) => !matchesKeywords(i, exclude));

  if (sort !== 'none') {
    const dir = sort === 'asc' ? 1 : -1;
    out = [...out].sort((a, b) => {
      const da = a.date || 0;
      const db = b.date || 0;
      if (da !== db) return (da - db) * dir;
      return a.title.localeCompare(b.title);
    });
  }
  return limit > 0 ? out.slice(0, limit) : out;
}

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function cdata(str) {
  return `<![CDATA[${String(str || '').replace(/]]>/g, ']]&gt;')}]]>`;
}

function rfc822(ts) {
  if (!ts) return '';
  return new Date(ts).toUTCString();
}

/** Serialize normalized items into a valid RSS 2.0 document. */
function toRss(channel, items) {
  const parts = [];
  parts.push('<?xml version="1.0" encoding="UTF-8"?>');
  parts.push('<rss version="2.0">');
  parts.push('<channel>');
  parts.push(`  <title>${esc(channel.title || 'Merged Feed')}</title>`);
  if (channel.link) parts.push(`  <link>${esc(channel.link)}</link>`);
  parts.push(`  <description>${esc(channel.description || 'Merged with feedmerge')}</description>`);
  parts.push(`  <generator>feedmerge</generator>`);
  parts.push(`  <lastBuildDate>${rfc822(Date.now())}</lastBuildDate>`);
  for (const item of items) {
    parts.push('  <item>');
    parts.push(`    <title>${cdata(item.title || item.link || 'Untitled')}</title>`);
    if (item.link) parts.push(`    <link>${esc(item.link)}</link>`);
    parts.push(`    <guid isPermaLink="${item.link && item.id === item.link ? 'true' : 'false'}">${esc(item.id || item.link || '')}</guid>`);
    if (item.date) parts.push(`    <pubDate>${rfc822(item.date)}</pubDate>`);
    if (item.summary) parts.push(`    <description>${cdata(item.summary)}</description>`);
    parts.push('  </item>');
  }
  parts.push('</channel>');
  parts.push('</rss>');
  return parts.join('\n') + '\n';
}

/** Fetch a feed URL and parse it. Returns the parsed feed. */
async function fetchFeed(url, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(url, {
    headers: {
      'User-Agent': 'feedmerge/1.0 (+https://github.com/rssfeedx/feedmerge)',
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
    },
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  }
  return parseFeed(await res.text());
}

module.exports = { parseFeed, mergeFeeds, toRss, fetchFeed, decodeEntities, extractLink };
