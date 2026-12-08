import { mkdir, rm, writeFile, readFile } from 'node:fs/promises';

const site = 'https://novaos-original.github.io/buildwitheli-media/';
const supabaseUrl = 'https://xtchvetdluriblzyknhp.supabase.co';
const publishableKey = 'sb_publishable_x09bPZTKwfqbMeYJh7llWQ_5IWavdcK';

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const stripMarkup = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const slugSafe = value => /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{8}$/i.test(value) ? value : null;

const response = await fetch(
  supabaseUrl + '/rest/v1/bwm_posts?select=slug,title,excerpt,body,category,type,cover_image_url,published_at,status&status=eq.PUBLISHED&order=published_at.desc',
  { headers: { apikey: publishableKey, Authorization: 'Bearer ' + publishableKey } }
);
if (!response.ok) throw new Error('Could not fetch published stories for sitemap: HTTP ' + response.status);
const posts = (await response.json()).filter(post => slugSafe(post.slug));

await rm('public/story', { recursive: true, force: true });
const urls = [{ loc: site }];
const fallbackStories = posts.slice(0, 12).map(post => {
  const url = site + 'story/' + encodeURIComponent(post.slug) + '/';
  const title = escapeHtml(post.title || 'BUILDWITHELI MEDIA story');
  const excerpt = escapeHtml(stripMarkup(post.excerpt || post.body).slice(0, 220) || 'Read this story on BUILDWITHELI MEDIA.');
  return '<li><article><h3><a href="' + url + '">' + title + '</a></h3><p>' + excerpt + '</p><p>' + escapeHtml(post.category || 'Stories') + '</p></article></li>';
}).join('\n');
const fallback = `<main class="seo-fallback" aria-label="BUILDWITHELI MEDIA homepage">
  <header><a class="seo-brand" href="${site}">BUILDWITHELI MEDIA</a></header>
  <section>
    <p class="seo-eyebrow">THE CREATOR JOURNAL</p>
    <h1>Independent voices. Thoughtful stories.</h1>
    <p class="seo-intro">A home for original perspectives, useful ideas and video stories from creators building something meaningful. Read approved articles and vlogs, discover Ghanaian creators, and share original perspectives.</p>
    <h2>Latest approved stories</h2>
    ${fallbackStories ? '<ul>' + fallbackStories + '</ul>' : '<p>New stories from independent creators will appear here after editorial approval.</p>'}
  </section>
</main>`;
const indexHtml = await readFile('index.html', 'utf8');
const marker = /<!-- SEO_FALLBACK_START -->[\s\S]*?<!-- SEO_FALLBACK_END -->/;
if (!marker.test(indexHtml)) throw new Error('Homepage SEO fallback markers are missing from index.html.');
await writeFile('index.html', indexHtml.replace(marker, '<!-- SEO_FALLBACK_START -->\n' + fallback + '\n<!-- SEO_FALLBACK_END -->'));

for (const post of posts) {
  const slug = post.slug;
  const url = site + 'story/' + encodeURIComponent(slug) + '/';
  const title = escapeHtml(post.title || 'BUILDWITHELI MEDIA story');
  const descriptionSource = stripMarkup(post.excerpt || post.body).replace(/\\s+/g, ' ').trim() || 'Read this story on BUILDWITHELI MEDIA.';
  const descriptionChars = Array.from(descriptionSource);
  const clippedDescription = descriptionChars.slice(0, 154).join('');
  const wordBoundary = clippedDescription.lastIndexOf(' ');
  const plainDescription = descriptionChars.length > 155
    ? (wordBoundary > 120 ? clippedDescription.slice(0, wordBoundary) : clippedDescription).trimEnd() + '…'
    : descriptionSource;
  const description = escapeHtml(plainDescription);
  const body = escapeHtml(post.body || '').replace(/\r?\n/g, '<br>');
  const image = post.cover_image_url ? '<meta property="og:image" content="' + escapeHtml(post.cover_image_url) + '">' : '';
  const publishedAt = post.published_at && Number.isFinite(Date.parse(post.published_at))
    ? new Date(post.published_at).toISOString()
    : null;
  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title || 'BUILDWITHELI MEDIA story',
    description: plainDescription,
    ...(publishedAt ? { datePublished: publishedAt } : {}),
    mainEntityOfPage: url,
    publisher: { '@type': 'Organization', name: 'BUILDWITHELI MEDIA', url: site },
    ...(post.cover_image_url ? { image: [post.cover_image_url] } : {})
  };
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | BUILDWITHELI MEDIA</title><meta name="description" content="${description}">
<link rel="canonical" href="${url}"><meta name="robots" content="index,follow">
<meta property="og:type" content="article"><meta property="og:site_name" content="BUILDWITHELI MEDIA"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${url}">${image}
<meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${JSON.stringify(article).replace(/</g,'\\u003c')}</script>
<style>body{margin:0;background:#080b12;color:#f4f5f2;font:17px/1.85 system-ui,sans-serif}.wrap{max-width:800px;margin:0 auto;padding:36px 22px 80px}.brand{color:#c6f36b;font-weight:800;letter-spacing:.12em;text-decoration:none;font-size:13px}.tag{margin-top:55px;color:#c6f36b;font-size:11px;letter-spacing:.16em}h1{font-size:clamp(36px,7vw,64px);line-height:1.08;letter-spacing:-.05em}p{color:#d4dbe1}.excerpt{color:#aab5bf;font-size:19px}.cover{width:100%;max-height:460px;object-fit:cover;border-radius:12px}.back{display:inline-block;margin-top:38px;color:#c6f36b}</style></head>
<body><main class="wrap"><a class="brand" href="${site}">BUILDWITHELI MEDIA</a><div class="tag">${escapeHtml(post.type || 'ARTICLE')} · ${escapeHtml(post.category || 'STORIES')}</div><h1>${title}</h1><p class="excerpt">${description}</p>${post.cover_image_url ? '<img class="cover" src="' + escapeHtml(post.cover_image_url) + '" alt="' + title + '" loading="eager">' : ''}<article><p>${body}</p></article><a class="back" href="${site}">← Explore more stories</a></main></body></html>`;
  const dir = 'public/story/' + slug;
  await mkdir(dir, { recursive: true });
  await writeFile(dir + '/index.html', html);
  urls.push({ loc: url, lastmod: publishedAt });
}
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map(({ loc, lastmod }) => '  <url><loc>' + escapeHtml(loc) + '</loc>' + (lastmod ? '<lastmod>' + lastmod + '</lastmod>' : '') + '</url>').join('\n') +
  '\n</urlset>\n';
await writeFile('public/sitemap.xml', xml);
console.log('Generated sitemap with ' + urls.length + ' URLs and ' + posts.length + ' published story pages, plus a static homepage fallback.');
