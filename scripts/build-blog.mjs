#!/usr/bin/env node
/*
 * Dependency-free blog builder for Harish's portfolio.
 *
 * Reads content/blog/*.md (one Markdown file per post) and generates:
 *   blog/<slug>/index.html   one page per published post
 *   blog/index.html          blog index
 *   sitemap.xml, feed.xml, robots.txt, og-image.jpg
 * and injects Writing-page cards into index.html between the
 * BLOG_POSTS_START / BLOG_POSTS_END markers.
 *
 * Design is reused from index.html at build time (styles, header, footer),
 * so the blog always matches the homepage. Set SITE_URL in Vercel when a
 * custom domain is attached; every absolute URL follows it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OG_BANNERS } from './og-banners.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_URL = (process.env.SITE_URL || 'https://onlyharish.vercel.app').replace(/\/+$/, '');
const indexPath = path.join(root, 'index.html');
const contentDir = path.join(root, 'content', 'blog');

const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escXml = esc;

/* ---------------- frontmatter ---------------- */
function parseFrontmatter(raw, file) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing frontmatter block`);
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const i = line.indexOf(':');
    if (i === -1) continue;
    const key = line.slice(0, i).trim();
    let value = line.slice(i + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      try {
        value = JSON.parse(value.startsWith("'") ? JSON.stringify(value.slice(1, -1)) : value);
      } catch {
        value = value.slice(1, -1);
      }
    }
    if (value === 'true') value = true;
    else if (value === 'false') value = false;
    data[key] = value;
  }
  return { data, body: m[2].trim() };
}

/* ---------------- markdown ---------------- */
function inline(text) {
  const codeSpans = [];
  let t = esc(text);
  t = t.replace(/`([^`]+)`/g, (_, c) => {
    codeSpans.push(c);
    return `\u0000${codeSpans.length - 1}\u0000`;
  });
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => `<img src="${src}" alt="${alt}" loading="lazy" />`);
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const external = /^https?:\/\//.test(href) && !href.startsWith(SITE_URL);
    return `<a href="${href}"${external ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`;
  });
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  t = t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codeSpans[Number(i)]}</code>`);
  return t;
}

function markdownToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const isBlockStart = (line) =>
    /^#{1,6}\s/.test(line) ||
    /^\s*[-*]\s+/.test(line) ||
    /^\s*\d+[.)]\s+/.test(line) ||
    /^>\s?/.test(line) ||
    /^---+$/.test(line.trim()) ||
    /^```/.test(line);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || /^<!--/.test(line.trim())) {
      // skip blanks and HTML comments (possibly multi-line)
      if (/^<!--/.test(line.trim()) && !line.includes('-->')) {
        while (i < lines.length && !lines[i].includes('-->')) i++;
      }
      i++;
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = Math.min(Math.max(heading[1].length, 2), 4);
      out.push(`<h${level}>${inline(heading[2].trim())}</h${level}>`);
      i++;
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      out.push('<hr />');
      i++;
      continue;
    }
    if (/^```/.test(line)) {
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<div class="takeaway"><p>${inline(buf.join(' '))}</p></div>`);
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i++].replace(/^\s*[-*]\s+/, ''));
      }
      const checklist = items.every((item) => /^\[[ xX]\]\s+/.test(item));
      const lis = items
        .map((item) => `<li>${inline(item.replace(/^\[[ xX]\]\s+/, ''))}</li>`)
        .join('\n          ');
      out.push(checklist ? `<ul class="checklist">\n          ${lis}\n        </ul>` : `<ul>\n          ${lis}\n        </ul>`);
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''));
      }
      out.push(`<ol>\n          ${items.map((item) => `<li>${inline(item)}</li>`).join('\n          ')}\n        </ol>`);
      continue;
    }
    const buf = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) buf.push(lines[i++].trim());
    out.push(`<p>${inline(buf.join(' '))}</p>`);
  }
  return out.join('\n        ');
}

/* ---------------- posts ---------------- */
function loadPosts() {
  if (!fs.existsSync(contentDir)) return [];
  const posts = [];
  const seen = new Set();
  for (const file of fs.readdirSync(contentDir).sort()) {
    if (!file.endsWith('.md') || file.startsWith('_')) continue;
    const raw = fs.readFileSync(path.join(contentDir, file), 'utf8');
    const { data, body } = parseFrontmatter(raw, file);
    if (data.draft === true) continue;
    for (const field of ['title', 'slug', 'date', 'description']) {
      if (!data[field]) throw new Error(`${file}: frontmatter field "${field}" is required`);
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug)) {
      throw new Error(`${file}: slug "${data.slug}" must be lowercase words separated by hyphens`);
    }
    if (seen.has(data.slug)) throw new Error(`${file}: duplicate slug "${data.slug}"`);
    seen.add(data.slug);
    const words = body.replace(/[#>*`\-]/g, ' ').split(/\s+/).filter(Boolean).length;
    const readTime =
      data.readTime && String(data.readTime).trim()
        ? /^\d+$/.test(String(data.readTime).trim())
          ? `${data.readTime} min read`
          : String(data.readTime).trim()
        : `${Math.max(1, Math.ceil(words / 200))} min read`;
    posts.push({
      ...data,
      body,
      html: markdownToHtml(body),
      readTime,
      tags: String(data.tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      url: `${SITE_URL}/blog/${data.slug}/`,
      path: `/blog/${data.slug}/`,
    });
  }
  posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.title.localeCompare(b.title)));
  return posts;
}

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function prettyDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/* ---------------- design extraction from index.html ---------------- */
const indexHtml = fs.readFileSync(indexPath, 'utf8');
const styles = [...indexHtml.matchAll(/<style[^>]*>[\s\S]*?<\/style>/g)].map((m) => m[0]).join('\n');
const themeInit = (indexHtml.match(/<script>\s*\(function\(\)\{\s*var theme[\s\S]*?<\/script>/) || [''])[0];
const fontLinks = [...indexHtml.matchAll(/<link[^>]+fonts\.(?:googleapis|gstatic)\.com[^>]*>/g)]
  .map((m) => m[0])
  .join('\n');
const favicon = (indexHtml.match(/<link rel="icon"[^>]*>/) || [''])[0];
const ogImageData = (indexHtml.match(/property="og:image" content="(data:image\/[a-z]+;base64,[^"]+)"/) || [])[1];
const mailtoBase = (indexHtml.match(/mailto:([^?"']+)/) || [])[1] || '';
const avatarImg = (indexHtml.match(/<a class="avatar-link"[^>]*>\s*(<img[^>]*>)/) || [])[1] || '';

function homeLinks(html) {
  return html
    .replace(/href="#top"/g, 'href="/"')
    .replace(/href="#(focus|experience|writing|about|contact)"/g, 'href="/#$1"');
}
function extractHeader(currentLabel) {
  let header = (indexHtml.match(/<header[^>]*id="site-header"[\s\S]*?<\/header>/) || [''])[0];
  header = header.replace(/\s+hidden(?=[\s>])/, '');
  header = header.replace(/<span id="section-name">[^<]*<\/span>/, `<span id="section-name">${currentLabel}</span>`);
  header = header.replace(
    /(<a href="#writing" data-nav="writing")/,
    '$1 aria-current="page"'
  );
  return homeLinks(header);
}
function extractFooter() {
  let footer = (indexHtml.match(/<footer[^>]*id="site-footer"[\s\S]*?<\/footer>/) || [''])[0];
  footer = footer.replace(/\s+hidden(?=[\s>])/, '');
  footer = footer.replace(
    '<span id="footer-year"></span>',
    `<span id="footer-year">${new Date().getFullYear()}</span>`
  );
  return homeLinks(footer);
}

const pageScript = `<script>
(function(){
  "use strict";
  var year = document.getElementById("footer-year");
  if (year) year.textContent = new Date().getFullYear();
  function syncToggle(){
    var dark = document.documentElement.getAttribute("data-theme") === "dark";
    document.querySelectorAll("[data-theme-toggle]").forEach(function(btn){
      btn.setAttribute("aria-pressed", dark ? "true" : "false");
      btn.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
    });
  }
  document.querySelectorAll("[data-theme-toggle]").forEach(function(btn){
    btn.addEventListener("click", function(){
      var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { window.localStorage.setItem("harish-theme", next); } catch(e) {}
      syncToggle();
    });
  });
  syncToggle();
  var sectionBtn = document.getElementById("section-btn");
  var dropdown = document.getElementById("dropdown");
  function closeDropdown(){
    if (!dropdown) return;
    dropdown.classList.remove("open");
    if (sectionBtn) sectionBtn.setAttribute("aria-expanded", "false");
  }
  if (sectionBtn && dropdown) {
    sectionBtn.addEventListener("click", function(e){
      e.stopPropagation();
      var open = dropdown.classList.toggle("open");
      sectionBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("click", function(e){
      if (!dropdown.contains(e.target)) closeDropdown();
    });
    document.addEventListener("keydown", function(e){
      if (e.key === "Escape") closeDropdown();
    });
  }
  document.querySelectorAll(".fade-in").forEach(function(el){
    requestAnimationFrame(function(){
      requestAnimationFrame(function(){ el.classList.add("in"); });
    });
  });
})();
</script>`;

function pageShell({ title, description, canonical, type = 'website', jsonLd = '', body, image = null, imageAlt = 'Portrait of Harish' }) {
  const ogImage = image || `${SITE_URL}/og-image.jpg`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="light dark" />
<meta name="description" content="${esc(description)}" />
<meta name="robots" content="index, follow" />
<link rel="canonical" href="${esc(canonical)}" />
<meta property="og:type" content="${type}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${esc(canonical)}" />
<meta property="og:image" content="${ogImage}" />
<meta property="og:image:alt" content="${esc(imageAlt)}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:type" content="image/jpeg" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${ogImage}" />
<link rel="alternate" type="application/rss+xml" title="Harish - Blog" href="${SITE_URL}/feed.xml" />
${favicon}
<title>${esc(title)}</title>
<meta name="theme-color" content="#34146e" />
${themeInit}
${fontLinks}
${styles}
${jsonLd ? `<script type="application/ld+json">\n${jsonLd}\n</script>` : ''}
</head>
<body>
${extractHeader('Writing')}
<main>
${body}
</main>
${extractFooter()}
${pageScript}
</body>
</html>
`;
}

function postEntry(post, index) {
  const pv = index % 2 === 0 ? 'pv-1' : 'pv-2';
  const category = String(post.category || 'Blog').toUpperCase();
  const excerpt = post.excerpt || post.description || post.standfirst || '';
  const visual = OG_BANNERS[post.slug]
    ? `<div class="post-visual post-visual-img"><img src="/og/${post.slug}.jpg" alt="" loading="lazy" width="1200" height="630" /></div>`
    : `<div class="post-visual ${pv}"><span class="emo" aria-hidden="true">${esc(post.emoji || '✉️')}</span><span class="vlabel">BLOG · ${esc(category)}</span></div>`;
  return `        <a class="post-entry" href="${post.path}">
          ${visual}
          <time datetime="${esc(post.date)}">${prettyDate(post.date)} · ${esc(post.readTime)}</time>
          <h3>${esc(post.title)}</h3>
          <p>${esc(excerpt)}</p>
          <span class="read">Read the post <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
        </a>`;
}

/* ---------------- build ---------------- */
const posts = loadPosts();
const blogDir = path.join(root, 'blog');
if (!blogDir.startsWith(root + path.sep)) throw new Error('Refusing to clean outside project root');
fs.rmSync(blogDir, { recursive: true, force: true });
fs.mkdirSync(blogDir, { recursive: true });

// og image extracted from the homepage portrait so social cards get a real URL
if (ogImageData) {
  const base64 = ogImageData.split(',')[1];
  fs.writeFileSync(path.join(root, 'og-image.jpg'), Buffer.from(base64, 'base64'));
}

// per-post social preview banners: og/<slug>.jpg (1200x630)
const ogDir = path.join(root, 'og');
fs.rmSync(ogDir, { recursive: true, force: true });
fs.mkdirSync(ogDir, { recursive: true });
for (const [slug, base64] of Object.entries(OG_BANNERS)) {
  fs.writeFileSync(path.join(ogDir, `${slug}.jpg`), Buffer.from(base64, 'base64'));
}
const postImage = (post) =>
  OG_BANNERS[post.slug] ? `${SITE_URL}/og/${post.slug}.jpg` : `${SITE_URL}/og-image.jpg`;

for (const [index, post] of posts.entries()) {
  const other = posts.find((p) => p.slug !== post.slug);
  const subject = encodeURIComponent(post.emailSubject || 'Hello Harish');
  const jsonLd = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: post.title,
      description: post.description,
      datePublished: post.date,
      author: { '@type': 'Person', name: 'Harish Kandhasamy', alternateName: 'Harish', url: `${SITE_URL}/` },
      mainEntityOfPage: post.url,
      url: post.url,
      image: postImage(post),
      keywords: post.tags.join(', '),
      articleSection: post.category || 'Blog',
      inLanguage: 'en',
    },
    null,
    2
  );
  const body = `<section class="page">
  <div class="wrap">
    <a class="back-link" href="/#writing">&lsaquo; Back to writing</a>
    <article itemscope itemtype="https://schema.org/BlogPosting">
      <header class="post-head">
        <div class="tags" aria-label="Article topics">${post.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        <h1 itemprop="headline">${esc(post.title)}</h1>
        ${post.standfirst ? `<p class="post-standfirst" itemprop="description">${esc(post.standfirst)}</p>` : ''}
        <div class="author-line">
          ${avatarImg.replace('alt=""', 'alt="Portrait of Harish"')}
          <div class="who"><strong itemprop="author">Harish</strong><span>Senior Associate, Marketing Operations</span></div>
          <div class="meta"><time datetime="${esc(post.date)}" itemprop="datePublished">${prettyDate(post.date)}</time><br />${esc(post.readTime)}</div>
        </div>
      </header>
      ${OG_BANNERS[post.slug] ? `<figure class="post-banner"><img src="/og/${post.slug}.jpg" alt="${esc(post.title)} - article banner" width="1200" height="630" /></figure>` : ''}
      <div class="prose" itemprop="articleBody">
        ${post.html}
      </div>
    </article>
    <div class="post-cta">
      <h2>${esc(post.ctaHeading || 'Enjoyed this? Let’s keep the conversation going')}</h2>
      <p>${esc(post.ctaText || 'I write about lifecycle marketing, automation and email. If this piece brought an idea to mind, I would be glad to hear it.')}</p>
      <div class="cta-row">
        <a class="pill-btn" href="mailto:${mailtoBase}?subject=${subject}">Email me</a>
        <a class="ghost-btn" href="/#focus">Explore what I work on</a>
      </div>
    </div>
    ${
      other
        ? `<nav class="more-post" aria-label="More from the blog">
      <p class="section-label">More from the blog</p>
      <a href="${other.path}">${esc(other.title)} <span aria-hidden="true">&rarr;</span></a>
    </nav>`
        : ''
    }
  </div>
</section>`;
  const dir = path.join(blogDir, post.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    pageShell({
      title: `${post.title} | Harish`,
      description: post.description,
      canonical: post.url,
      type: 'article',
      jsonLd,
      body,
      image: postImage(post),
      imageAlt: `${post.title} - article banner`,
    })
  );
  console.log(`built ${post.path}`);
}

// blog index
const blogIndexBody = `<section class="page">
  <div class="wrap">
    <h1 class="page-title">Notes on the work</h1>
    <div class="fade-in">
      <p class="lede">I write about the parts of marketing I keep coming back to: customer journeys, retention, email, automation and the ways AI is changing how we work.</p>
      <div class="post-list">
${posts.map((post, i) => postEntry(post, i)).join('\n\n')}
      </div>
    </div>
  </div>
</section>`;
fs.writeFileSync(
  path.join(blogDir, 'index.html'),
  pageShell({
    title: 'Blog | Harish',
    description:
      'Ideas and practical notes from Harish on lifecycle marketing, retention, email, marketing automation and the evolving role of AI.',
    canonical: `${SITE_URL}/blog/`,
    body: blogIndexBody,
  })
);

// inject Writing cards into homepage + keep canonical/og:url on SITE_URL
let home = indexHtml;
const startMarker = '<!-- BLOG_POSTS_START -->';
const endMarker = '<!-- BLOG_POSTS_END -->';
if (!home.includes(startMarker) || !home.includes(endMarker)) {
  throw new Error('index.html is missing the BLOG_POSTS markers');
}
const entries = posts.map((post, i) => postEntry(post, i)).join('\n\n');
home = home.replace(
  new RegExp(`${startMarker}[\\s\\S]*?${endMarker}`),
  `${startMarker}\n${entries}\n        ${endMarker}`
);
home = home.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${SITE_URL}/$2`);
home = home.replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${SITE_URL}/$2`);
home = home.replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${SITE_URL}/og-image.jpg$2`);
if (home !== indexHtml) fs.writeFileSync(indexPath, home);

// sitemap, feed, robots
const latest = posts.length ? posts[0].date : new Date().toISOString().slice(0, 10);
const urls = [
  { loc: `${SITE_URL}/`, lastmod: latest },
  { loc: `${SITE_URL}/blog/`, lastmod: latest },
  ...posts.map((p) => ({ loc: p.url, lastmod: p.date })),
];
fs.writeFileSync(
  path.join(root, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${escXml(u.loc)}</loc><lastmod>${u.lastmod}</lastmod></url>`)
    .join('\n')}\n</urlset>\n`
);
fs.writeFileSync(
  path.join(root, 'feed.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>Harish - Blog</title>\n    <link>${SITE_URL}/blog/</link>\n    <description>Practical notes from Harish on lifecycle marketing, marketing automation, email and AI.</description>\n    <language>en</language>\n    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml" />\n${posts
    .map(
      (p) => `    <item>\n      <title>${escXml(p.title)}</title>\n      <link>${escXml(p.url)}</link>\n      <guid isPermaLink="true">${escXml(p.url)}</guid>\n      <pubDate>${new Date(`${p.date}T09:00:00Z`).toUTCString()}</pubDate>\n      <description>${escXml(p.description)}</description>\n    </item>`
    )
    .join('\n')}\n  </channel>\n</rss>\n`
);
fs.writeFileSync(
  path.join(root, 'robots.txt'),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
);

console.log(`blog build complete: ${posts.length} post(s), site ${SITE_URL}`);
