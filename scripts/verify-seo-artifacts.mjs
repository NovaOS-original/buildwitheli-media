import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const site = 'https://novaos-original.github.io/buildwitheli-media/';
const dist = 'dist';
const read = path => readFileSync(join(dist, path), 'utf8');

assert.ok(existsSync(join(dist, 'index.html')), 'Built homepage is missing.');
assert.ok(existsSync(join(dist, 'robots.txt')), 'robots.txt was not copied into the deployment.');
assert.ok(existsSync(join(dist, 'sitemap.xml')), 'sitemap.xml was not copied into the deployment.');

const homepage = read('index.html');
assert.match(homepage, /<link rel="canonical" href="https:\/\/novaos-original\.github\.io\/buildwitheli-media\/"\s*\/>?/i, 'Homepage canonical URL is missing or incorrect.');
assert.match(homepage, /<meta name="robots" content="index,follow/i, 'Homepage must remain indexable.');
assert.match(homepage, /<main class="seo-fallback"[^>]*>/i, 'Static homepage fallback is missing.');
assert.match(homepage, /<h1>Independent voices\. Thoughtful stories\.<\/h1>/i, 'Static homepage fallback needs a crawlable H1.');
assert.doesNotMatch(homepage, /<a[^>]+href=["']\/["']/i, 'Homepage must not link to the GitHub Pages host root.');


const preview = read('app.html');
assert.match(preview, /<meta name="robots" content="noindex,follow"\s*\/>?/i, 'The duplicate platform preview page must not be indexed.');

const robots = read('robots.txt');
assert.match(robots, new RegExp('^Sitemap: ' + site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 'sitemap\\.xml$', 'm'), 'robots.txt must reference the canonical sitemap URL.');

const sitemap = read('sitemap.xml');
assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/i, 'Sitemap XML declaration is missing.');
assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/, 'Sitemap namespace is missing.');

const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
assert.ok(locations.length > 0, 'Sitemap must contain at least the homepage URL.');
assert.ok(locations.includes(site), 'Sitemap must include the canonical homepage.');
assert.equal(new Set(locations).size, locations.length, 'Sitemap contains duplicate URLs.');

for (const location of locations) {
  const parsed = new URL(location);
  assert.equal(parsed.origin, new URL(site).origin, 'Sitemap URL must use the verified GitHub Pages origin.');
  assert.ok(location.startsWith(site), 'Sitemap URL is outside the canonical project site path.');
  assert.equal(parsed.search, '', 'Sitemap URL must not include a query string.');
  assert.equal(parsed.hash, '', 'Sitemap URL must not include a fragment.');

  if (location === site) continue;
  const match = location.match(/^https:\/\/novaos-original\.github\.io\/buildwitheli-media\/story\/([a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{8})\/$/i);
  assert.ok(match, 'Unexpected non-story URL in sitemap: ' + location);
  assert.ok(homepage.includes('href="' + location + '"'), 'Static homepage fallback must link to every published sitemap story: ' + location);
  const pagePath = 'story/' + match[1] + '/index.html';
  assert.ok(existsSync(join(dist, pagePath)), 'Sitemap story has no generated HTML page: ' + location);
  const article = read(pagePath);
  assert.match(article, new RegExp('<link rel="canonical" href="' + location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'), 'Story canonical URL does not match its sitemap URL.');
  assert.match(article, /<meta name="robots" content="index,follow">/, 'Published story must be indexable.');
  const description = article.match(/<meta name="description" content="([^"]*)">/i)?.[1] || '';
  assert.ok(description.length > 0 && description.length <= 160, 'Published story meta description must be between 1 and 160 characters.');
  assert.match(article, /<script type="application\/ld\+json">/, 'Published story is missing Article structured data.');
}
console.log('SEO artifact check passed: ' + locations.length + ' canonical URLs, robots.txt and static story pages verified.');
