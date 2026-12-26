'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseFeed, mergeFeeds, toRss, decodeEntities, extractLink } = require('../lib/merge');

const RSS1 = `<?xml version="1.0"?>
<rss version="2.0"><channel>
  <title>Blog A</title>
  <link>https://a.example.com/</link>
  <description>Feed A</description>
  <item>
    <title><![CDATA[Alpha post &amp; news]]></title>
    <link>https://a.example.com/alpha</link>
    <guid>https://a.example.com/alpha</guid>
    <pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate>
    <description><![CDATA[First <b>post</b> with &lt;html&gt;]]></description>
  </item>
  <item>
    <title>Duplicate everywhere</title>
    <link>https://shared.example.com/dup</link>
    <guid>tag:a,2026:dup</guid>
    <pubDate>Mon, 21 Dec 2026 09:00:00 GMT</pubDate>
    <description>sponsored deal of the day</description>
  </item>
</channel></rss>`;

const ATOM1 = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Blog B</title>
  <link rel="self" href="https://b.example.com/feed"/>
  <link rel="alternate" href="https://b.example.com/"/>
  <entry>
    <title>Beta note</title>
    <link rel="alternate" href="https://b.example.com/beta"/>
    <id>tag:b,2026:beta</id>
    <updated>Wed, 23 Dec 2026 08:30:00 GMT</updated>
    <summary>A quiet note</summary>
  </entry>
  <entry>
    <title>Shared duplicate</title>
    <link rel="alternate" href="https://shared.example.com/dup"/>
    <id>tag:b,2026:dup</id>
    <updated>Sun, 20 Dec 2026 12:00:00 GMT</updated>
    <summary>Same story, different site</summary>
  </entry>
</feed>`;

test('parseFeed handles RSS 2.0', () => {
  const feed = parseFeed(RSS1);
  assert.equal(feed.type, 'rss');
  assert.equal(feed.title, 'Blog A');
  assert.equal(feed.link, 'https://a.example.com/');
  assert.equal(feed.items.length, 2);
  assert.equal(feed.items[0].title, 'Alpha post & news');
  assert.equal(feed.items[0].summary, 'First post with <html>');
  assert.equal(feed.items[0].date, Date.parse('Tue, 22 Dec 2026 10:00:00 GMT'));
});

test('parseFeed handles Atom', () => {
  const feed = parseFeed(ATOM1);
  assert.equal(feed.type, 'atom');
  assert.equal(feed.title, 'Blog B');
  assert.equal(feed.link, 'https://b.example.com/');
  assert.equal(feed.items.length, 2);
  assert.equal(feed.items[0].link, 'https://b.example.com/beta');
  assert.equal(feed.items[0].date, Date.parse('Wed, 23 Dec 2026 08:30:00 GMT'));
});

test('mergeFeeds dedupes by link and sorts newest first', () => {
  const items = mergeFeeds([parseFeed(RSS1), parseFeed(ATOM1)]);
  // 4 raw items, one shared link dropped
  assert.equal(items.length, 3);
  assert.equal(items[0].title, 'Beta note');
  assert.equal(items[1].title, 'Alpha post & news');
  assert.equal(items[2].title, 'Duplicate everywhere'); // dedupe keeps first-seen (RSS)
});

test('mergeFeeds supports include/exclude keyword filters', () => {
  const feeds = [parseFeed(RSS1), parseFeed(ATOM1)];
  const kept = mergeFeeds(feeds, { include: ['quiet'] });
  assert.equal(kept.length, 1);
  assert.equal(kept[0].title, 'Beta note');

  const clean = mergeFeeds(feeds, { exclude: ['sponsored', 'deal'] });
  assert.ok(clean.every((i) => !/sponsored|deal/i.test(i.title + ' ' + i.summary)));
  assert.equal(clean.length, 2);
});

test('mergeFeeds respects limit and asc order', () => {
  const feeds = [parseFeed(RSS1), parseFeed(ATOM1)];
  const asc = mergeFeeds(feeds, { sort: 'asc' });
  assert.equal(asc[0].title, 'Duplicate everywhere');
  assert.equal(mergeFeeds(feeds, { limit: 2 }).length, 2);
});

test('toRss emits valid RSS 2.0 with escaped entities', () => {
  const items = mergeFeeds([parseFeed(RSS1), parseFeed(ATOM1)]);
  const xml = toRss({ title: 'Merged', link: 'https://x.example.com/' }, items);
  assert.match(xml, /<rss version="2\.0">/);
  assert.match(xml, /<title><!\[CDATA\[Alpha post & news\]\]><\/title>/);
  assert.match(xml, /<link>https:\/\/a\.example\.com\/alpha<\/link>/);
  assert.match(xml, /<pubDate>Tue, 22 Dec 2026 10:00:00 GMT<\/pubDate>/);
  // Balanced document
  assert.equal(xml.split('<item>').length - 1, items.length);
  assert.ok(xml.trim().endsWith('</rss>'));
});

test('decodeEntities handles numeric refs', () => {
  assert.equal(decodeEntities('&#65;&#x42;&amp;'), 'AB&');
});

test('extractLink prefers atom rel=alternate', () => {
  const block = '<link rel="self" href="https://x/feed"/><link rel="alternate" href="https://x/"/>';
  assert.equal(extractLink(block), 'https://x/');
});
