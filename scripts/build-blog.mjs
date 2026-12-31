#!/usr/bin/env node
/*
 * Dependency-free blog builder for Harish's portfolio.
 *
 * Reads content/blog/*.md (one Markdown file per post) and
 * content/work/*.md (one Markdown file per case study) and generates:
 *   blog/<slug>/index.html   one page per published post
 *   blog/index.html          blog index
 *   work/<slug>/index.html   one page per published case study
 *   work/index.html          selected work index
 *   sitemap.xml, feed.xml, robots.txt, og-image.jpg
 * and injects Writing-page cards into index.html between the
 * BLOG_POSTS_START / BLOG_POSTS_END markers and Selected Work cards
 * between the WORK_POSTS_START / WORK_POSTS_END markers.
 *
 * Rebuild everything with: node scripts/build-blog.mjs
 *
 * Design is reused from index.html at build time (styles, header, footer),
 * so the blog always matches the homepage. Set SITE_URL in Vercel when a
 * custom domain is attached; every absolute URL follows it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OG_BANNERS } from './og-banners.mjs';
import { animatedBanner } from './animated-banners.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_URL = (process.env.SITE_URL || 'https://onlyharish.com').replace(/\/+$/, '');
const indexPath = path.join(root, 'index.html');
const contentDir = path.join(root, 'content', 'blog');
const workContentDir = path.join(root, 'content', 'work');

/* Image assets are stored as base64 text in assets-src/ so the repository
 * stays text-only; materialise them into assets/ for serving. */
const assetsSrcDir = path.join(root, 'assets-src');
if (fs.existsSync(assetsSrcDir)) {
  const assetsDir = path.join(root, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  for (const name of fs.readdirSync(assetsSrcDir)) {
    if (!name.endsWith('.b64')) continue;
    const b64 = fs.readFileSync(path.join(assetsSrcDir, name), 'utf8');
    fs.writeFileSync(path.join(assetsDir, name.slice(0, -4)), Buffer.from(b64, 'base64'));
  }
}

const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escXml = esc;
const slugify = (s = '') => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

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


/* ---------------- journey diagrams (illustrative, anonymised) ---------------- */
const jdBox = (x, y, w, h, lines, cls = '') =>
  `<g class="jd-node ${cls}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16"/>` +
  lines.map((line, i) => `<text x="${x + w / 2}" y="${y + h / 2 + (i - (lines.length - 1) / 2) * 20 + 5}" text-anchor="middle">${line}</text>`).join('') +
  `</g>`;
const jdArrow = (x1, y1, x2, y2, cls = '') =>
  `<path class="jd-arrow ${cls}" d="M${x1} ${y1} L${x2} ${y2}" marker-end="url(#jd-head)"/>`;
const jdFigure = (label, viewBox, inner, caption) => `<figure class="journey-diagram">
          <svg viewBox="${viewBox}" role="img" aria-label="${label}" focusable="false">
            <defs><marker id="jd-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path class="jd-head" d="M0 0L10 5L0 10z"/></marker></defs>
            ${inner}
          </svg>
          <figcaption>${caption}</figcaption>
        </figure>`;
const DIAGRAMS = {
  dunning: () => jdFigure(
    'Illustrative dunning journey: a payment fails at renewal, a reminder sequence runs across mobile and web, the subscriber updates their payment, and the renewal is recovered. Recovering at any point exits the journey immediately, with no more reminders after recovery.',
    '0 0 360 478',
    [
      jdBox(45, 10, 270, 60, ['Payment failure', 'at renewal']),
      jdArrow(180, 70, 180, 98),
      jdBox(45, 100, 270, 60, ['Reminder sequence', 'mobile and web']),
      jdArrow(180, 160, 180, 188),
      jdBox(45, 190, 270, 60, ['Payment updated', 'by the subscriber']),
      jdArrow(180, 250, 180, 278),
      jdBox(45, 280, 270, 60, ['Renewal recovered'], 'jd-end'),
      jdArrow(315, 130, 340, 130, 'jd-dashed'),
      jdArrow(340, 130, 340, 402, 'jd-dashed'),
      jdArrow(340, 402, 318, 402, 'jd-dashed'),
      jdBox(45, 372, 270, 60, ['Recovered earlier?', 'Exit journey at once'], 'jd-exit'),
      `<text class="jd-note" x="180" y="462" text-anchor="middle">No reminders after recovery</text>`,
    ].join('\n            '),
    'Illustrative, anonymised example of the dunning payment recovery journey.'
  ),
  lifecycle: () => jdFigure(
    'Illustrative lifecycle journeys in three separate paths: onboarding takes a new account through an onboarding sequence to first value; voluntary win-back gives people who chose to leave a reason to return so they rejoin; involuntary win-back helps people whose payment failed to restart without friction so the subscription is recovered.',
    '0 0 360 584',
    [
      `<rect class="jd-lane-bg" x="8" y="8" width="344" height="188" rx="20"/>`,
      `<text class="jd-lane" x="20" y="36">ONBOARDING</text>`,
      jdBox(20, 48, 142, 56, ['Account', 'created']),
      jdArrow(162, 76, 194, 76),
      jdBox(198, 48, 142, 56, ['Onboarding', 'sequence']),
      jdArrow(269, 104, 269, 126),
      jdBox(198, 128, 142, 56, ['First value', 'reached'], 'jd-end'),
      `<rect class="jd-lane-bg" x="8" y="208" width="344" height="188" rx="20"/>`,
      `<text class="jd-lane" x="20" y="236">VOLUNTARY WIN-BACK</text>`,
      jdBox(20, 248, 142, 56, ['Chooses', 'to leave']),
      jdArrow(162, 276, 194, 276),
      jdBox(198, 248, 142, 56, ['Reason to', 'return']),
      jdArrow(269, 304, 269, 326),
      jdBox(198, 328, 142, 56, ['Rejoins'], 'jd-end'),
      `<rect class="jd-lane-bg" x="8" y="408" width="344" height="172" rx="20"/>`,
      `<text class="jd-lane" x="20" y="436">INVOLUNTARY WIN-BACK</text>`,
      jdBox(20, 448, 142, 56, ['Payment', 'fails']),
      jdArrow(162, 476, 194, 476),
      jdBox(198, 448, 142, 56, ['Friction-free', 'restart']),
      jdArrow(269, 504, 269, 522),
      jdBox(198, 524, 142, 48, ['Recovered'], 'jd-end'),
    ].join('\n            '),
    'Illustrative, anonymised example of the onboarding and win-back journeys.'
  ),
  'iam-push': () => jdFigure(
    'Illustrative coordinated upsell journey: an in-app message carries the offer in context while a push notification acts as a timely prompt. Both channels share audience and suppression rules, so converting in either channel stops communication in both.',
    '0 0 360 444',
    [
      jdBox(14, 10, 158, 76, ['In-app message', 'offer in context']),
      jdBox(188, 10, 158, 76, ['Push notification', 'timely prompt']),
      jdArrow(93, 86, 148, 120),
      jdArrow(267, 86, 212, 120),
      jdBox(45, 122, 270, 62, ['Shared audience and', 'suppression rules']),
      jdArrow(180, 184, 180, 212),
      jdBox(45, 214, 270, 62, ['Converts in', 'either channel']),
      jdArrow(180, 276, 180, 304),
      jdBox(45, 306, 270, 62, ['Both channels stop', 'after conversion'], 'jd-end'),
      `<text class="jd-note" x="180" y="402" text-anchor="middle">One conversation, not two campaigns</text>`,
      `<text class="jd-note" x="180" y="428" text-anchor="middle">No repeat messaging after conversion</text>`,
    ].join('\n            '),
    'Illustrative, anonymised example of the coordinated in-app and push journey.'
  ),
};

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
    const diagram = line.trim().match(/^\{\{diagram:([a-z-]+)\}\}$/);
    if (diagram) {
      if (!DIAGRAMS[diagram[1]]) throw new Error(`Unknown diagram "${diagram[1]}"`);
      out.push(DIAGRAMS[diagram[1]]());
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


/* ---------------- case studies ---------------- */
function loadWork() {
  if (!fs.existsSync(workContentDir)) return [];
  const studies = [];
  const seen = new Set();
  for (const file of fs.readdirSync(workContentDir).sort()) {
    if (!file.endsWith('.md') || file.startsWith('_')) continue;
    const raw = fs.readFileSync(path.join(workContentDir, file), 'utf8');
    const { data, body } = parseFrontmatter(raw, file);
    if (data.draft === true) continue;
    for (const field of ['title', 'slug', 'description']) {
      if (!data[field]) throw new Error(`${file}: frontmatter field "${field}" is required`);
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug)) {
      throw new Error(`${file}: slug "${data.slug}" must be lowercase words separated by hyphens`);
    }
    if (seen.has(data.slug)) throw new Error(`${file}: duplicate slug "${data.slug}"`);
    seen.add(data.slug);
    studies.push({
      ...data,
      body,
      html: markdownToHtml(body),
      order: Number(data.order) || 99,
      tags: String(data.tags || '').split(',').map((t) => t.trim()).filter(Boolean),
      url: `${SITE_URL}/work/${data.slug}/`,
      path: `/work/${data.slug}/`,
    });
  }
  studies.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  return studies;
}

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function prettyDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/* ---------------- design extraction from index.html ---------------- */
const indexHtml = fs.readFileSync(indexPath, 'utf8');
const styles = [...indexHtml.matchAll(/<style[^>]*>[\s\S]*?<\/style>/g)].map((m) => m[0]).join('\n');
const themeInit = (indexHtml.match(/<script>\s*\(function\(\)\{\s*var mq[\s\S]*?<\/script>/) || [''])[0];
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
    .replace(/href="#writing"/g, 'href="/blog/"')
    .replace(/href="#(focus|work|experience|about|contact)"/g, 'href="/$1/"');
}
function extractHeader(currentLabel, currentNav = 'writing') {
  let header = (indexHtml.match(/<header[^>]*id="site-header"[\s\S]*?<\/header>/) || [''])[0];
  header = header.replace(/\s+hidden(?=[\s>])/, '');
  header = header.replace(/<span id="section-name">[^<]*<\/span>/, `<span id="section-name">${currentLabel}</span>`);
  header = header.replace(
    new RegExp(`(<a href="/${currentNav === 'writing' ? 'blog' : currentNav}/" data-nav="${currentNav}")`),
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
      var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      function doToggle(){
        if (!reducedMotion) {
          document.documentElement.classList.add("theme-animating");
          setTimeout(function(){ document.documentElement.classList.remove("theme-animating"); }, 420);
        }
        document.documentElement.setAttribute("data-theme", next);
        syncToggle();
      }
      if (btn.classList.contains("about-portrait-btn") && !reducedMotion && !btn.classList.contains("nudging")) {
        var bubble = btn.querySelector(".nudge-bubble");
        if (bubble) bubble.textContent = next === "dark" ? "Okay, okay... lights out" : "I'm up, I'm up!";
        btn.classList.add("nudging", next === "dark" ? "nudge-sleep" : "nudge-wake");
        setTimeout(doToggle, 620);
        setTimeout(function(){ btn.classList.remove("nudging","nudge-sleep","nudge-wake"); }, 1500);
      } else if (!btn.classList.contains("nudging")) {
        doToggle();
      }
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
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var revealEls = document.querySelectorAll(
    ".journey-diagram, .prose h2, .more-post, .post-cta, .takeaway, .author-line, .work-card, .post-entry"
  );
  if (reducedMotion || !("IntersectionObserver" in window)) {
    revealEls.forEach(function(el){ el.classList.add("reveal", "in"); });
  } else {
    revealEls.forEach(function(el, i){
      el.classList.add("reveal");
      el.style.setProperty("--d", (Math.min(i % 4, 3) * 0.07) + "s");
    });
    var revealIO = new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          revealIO.unobserve(entry.target);
          setTimeout(function(){ entry.target.style.removeProperty("--d"); }, 1000);
        }
      });
    }, { threshold: 0.1, rootMargin: "0px 0px -6% 0px" });
    revealEls.forEach(function(el){ revealIO.observe(el); });
  }
})();
</script>`;

function pageShell({ title, description, canonical, type = 'website', jsonLd = '', body, image = null, imageAlt = 'Portrait of Harish', sectionLabel = 'Writing', currentNav = 'writing', extraScript = '' }) {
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
${extractHeader(sectionLabel, currentNav)}
<main>
${body}
</main>
${extractFooter()}
${pageScript}
${extraScript}
</body>
</html>
`;
}

function postEntry(post, index) {
  const pv = index % 2 === 0 ? 'pv-1' : 'pv-2';
  const category = String(post.category || 'Blog').toUpperCase();
  const excerpt = post.excerpt || post.description || post.standfirst || '';
  const visual = animatedBanner(post.slug, category.toUpperCase(), post.title) || (OG_BANNERS[post.slug]
    ? `<div class="post-visual post-visual-img"><img src="/og/${post.slug}.jpg" alt="" loading="lazy" width="1200" height="630" /></div>`
    : `<div class="post-visual ${pv}"><span class="emo" aria-hidden="true">${esc(post.emoji || '✉️')}</span><span class="vlabel">BLOG · ${esc(category)}</span></div>`);
  return `        <a class="post-entry" href="${post.path}" data-category="${esc(slugify(post.category || 'blog'))}">
          ${visual}
          <time datetime="${esc(post.date)}">${prettyDate(post.date)} · ${esc(post.readTime)}</time>
          <h3>${esc(post.title)}</h3>
          <p>${esc(excerpt)}</p>
          <span class="read">Read the post <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
        </a>`;
}


function workEntry(study) {
  const isFeature = study.kind === 'feature';
  const category = String(study.category || 'Selected work');
  const excerpt = study.excerpt || study.description || '';
  const metric = (num, lab) => num ? `<span class="work-metric"><span class="num">${esc(num)}</span><span class="lab">${esc(lab || '')}</span></span>` : '';
  return `        <a class="work-card${isFeature ? ' work-card--feature' : ''}" href="${study.path}" aria-label="${isFeature ? 'Read how I work' : 'Read the case study'}: ${esc(study.title)}">
          <p class="work-cat">${esc(category)}</p>
          <h3>${esc(study.title)}</h3>
          <p class="work-desc">${esc(excerpt)}</p>
          <span class="work-metrics${study.metric2 ? ' work-metrics--dual' : ''}"${study.metric2 ? ' aria-label="Two reported outcomes for 2025, shown separately"' : ''}>${metric(study.metric, study.metricLabel)}${metric(study.metric2, study.metric2Label)}</span>
          <span class="read">${isFeature ? 'Read how I work' : 'Read the case study'} <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
        </a>`;
}

/* ---------------- build ---------------- */
const posts = loadPosts();
const studies = loadWork();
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


// case study pages
const workDir = path.join(root, 'work');
if (!workDir.startsWith(root + path.sep)) throw new Error('Refusing to clean outside project root');
fs.rmSync(workDir, { recursive: true, force: true });
fs.mkdirSync(workDir, { recursive: true });
for (const [index, study] of studies.entries()) {
  const other = studies[(index + 1) % studies.length];
  const jsonLd = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Article',
          headline: study.title,
          description: study.description,
          author: { '@type': 'Person', name: 'Harish Kandhasamy', alternateName: 'Harish', url: `${SITE_URL}/` },
          mainEntityOfPage: study.url,
          url: study.url,
          image: `${SITE_URL}/og-image.jpg`,
          keywords: study.tags.join(', '),
          articleSection: study.category || 'Selected work',
          inLanguage: 'en',
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: 'Selected work', item: `${SITE_URL}/work/` },
            { '@type': 'ListItem', position: 3, name: study.title, item: study.url },
          ],
        },
      ],
    },
    null,
    2
  );
  const metricHtml = study.metric
    ? `<div class="work-metrics case-metric${study.metric2 ? ' work-metrics--dual' : ''}"${study.metric2 ? ' aria-label="Two reported outcomes for 2025, shown separately"' : ''}><span class="work-metric"><span class="num">${esc(study.metric)}</span><span class="lab">${esc(study.metricLabel || '')}</span></span>${study.metric2 ? `<span class="work-metric"><span class="num">${esc(study.metric2)}</span><span class="lab">${esc(study.metric2Label || '')}</span></span>` : ''}</div>`
    : '';
  const body = `<section class="page">
  <div class="wrap">
    <a class="back-link" href="/#work">&lsaquo; Back to selected work</a>
    <article itemscope itemtype="https://schema.org/Article">
      <header class="post-head">
        <div class="tags" aria-label="${study.kind === 'feature' ? 'Working method topics' : 'Case study topics'}">${study.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        <h1 itemprop="headline">${esc(study.title)}</h1>
        ${study.excerpt ? `<p class="post-standfirst" itemprop="description">${esc(study.excerpt)}</p>` : ''}
        ${metricHtml}
        <div class="author-line">
          ${avatarImg.replace('alt=""', 'alt="Portrait of Harish"')}
          <div class="who"><strong itemprop="author">Harish</strong><span>Senior Associate, Marketing Operations</span></div>
        </div>
      </header>
      <div class="prose" itemprop="articleBody">
        ${study.html}
      </div>
    </article>
    <div class="post-cta">
      <h2>Always up for a good conversation</h2>
      <p>If this work brought an idea to mind, or you are thinking about lifecycle journeys, automation or Gen AI workflows, I would be glad to hear from you.</p>
      <div class="cta-row">
        <a class="pill-btn" href="mailto:${mailtoBase}?subject=${encodeURIComponent('Hello Harish')}">Email me</a>
        <a class="ghost-btn" href="/#focus">Explore what I work on</a>
      </div>
    </div>
    ${
      other && other.slug !== study.slug
        ? `<nav class="more-post" aria-label="More selected work">
      <p class="section-label">More selected work</p>
      <a href="${other.path}">${esc(other.title)} <span aria-hidden="true">&rarr;</span></a>
    </nav>`
        : ''
    }
  </div>
</section>`;
  const dir = path.join(workDir, study.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    pageShell({
      title: `${study.title} | Harish`,
      description: study.description,
      canonical: study.url,
      type: 'article',
      jsonLd,
      body,
      sectionLabel: 'Work',
      currentNav: 'work',
    })
  );
  console.log(`built ${study.path}`);
}

// selected work index
const workIndexJsonLd = JSON.stringify(
  {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: 'Selected work | Harish',
        description: 'Selected case studies from Harish on subscription renewal automation, lifecycle journeys and in-app and push upsell, plus how he uses GenAI in marketing operations.',
        url: `${SITE_URL}/work/`,
        inLanguage: 'en',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Selected work', item: `${SITE_URL}/work/` },
        ],
      },
    ],
  },
  null,
  2
);
const workIndexBody = `<section class="page">
  <div class="wrap">
    <a class="back-link" href="/#work">&lsaquo; Back to selected work</a>
    <h1 class="page-title">Selected work</h1>
    <div class="fade-in">
      <p class="lede">A closer look at the work behind the journeys: renewal and dunning automation, lifecycle journeys, coordinated in-app and push campaigns, plus how I use Gen AI in marketing operations. Each case study covers the context, my role, the approach and what I learned.</p>
      <div class="work-list">
${studies.map((study) => workEntry(study)).join('\n\n')}
      </div>
    </div>
  </div>
</section>`;
fs.writeFileSync(
  path.join(workDir, 'index.html'),
  pageShell({
    title: 'Selected Work | Harish',
    description: 'Selected case studies from Harish on subscription renewal automation, lifecycle journeys and in-app and push upsell, plus how he uses GenAI in marketing operations.',
    canonical: `${SITE_URL}/work/`,
    jsonLd: workIndexJsonLd,
    body: workIndexBody,
    sectionLabel: 'Work',
    currentNav: 'work',
  })
);

// inject Writing and Work cards into homepage + keep canonical/og:url on SITE_URL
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
const workStartMarker = '<!-- WORK_POSTS_START -->';
const workEndMarker = '<!-- WORK_POSTS_END -->';
if (!home.includes(workStartMarker) || !home.includes(workEndMarker)) {
  throw new Error('index.html is missing the WORK_POSTS markers');
}
const workEntries = studies.map((study) => workEntry(study)).join('\n\n');
home = home.replace(
  new RegExp(`${workStartMarker}[\\s\\S]*?${workEndMarker}`),
  `${workStartMarker}\n${workEntries}\n        ${workEndMarker}`
);
home = home.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${SITE_URL}/$2`);
home = home.replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${SITE_URL}/$2`);
home = home.replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${SITE_URL}/og-image.jpg$2`);
if (home !== indexHtml) fs.writeFileSync(indexPath, home);


// indexable section pages: same content as homepage views, own URLs
const SECTION_PAGES = [
  { slug: 'focus', label: 'Focus', title: 'Focus Areas | Harish - Lifecycle Marketing and Marketing Automation', description: 'Harish works across marketing automation, lifecycle marketing, email marketing, Gen AI workflows, CRM and personalisation, and workflow integrations, with a five-stage lifecycle journey explorer.' },
  { slug: 'experience', label: 'Experience', title: 'Experience | Harish - Marketing Operations and Lifecycle Marketing', description: 'Harish is a Senior Associate in Marketing Operations at epocrates, an athenahealth company, promoted in November 2024, after Happiest Health, Unacademy and CodeChef, and Fuego Systems.' },
  { slug: 'about', label: 'About', title: 'About Harish | Marketing Operations and Lifecycle Marketing', description: 'About Harish Kandhasamy, a Bengaluru-based marketing operations and lifecycle marketing professional who builds automated journeys, campaigns and practical AI workflows.' },
  { slug: 'contact', label: 'Contact', title: 'Contact Harish | Always Up for a Good Conversation', description: 'Contact Harish Kandhasamy to talk lifecycle journeys, marketing automation, AI workflows or ideas. Email, LinkedIn and Instagram links.' },
];
// Anchor on the JS marker (followed by `var carousel`), not the identical CSS
// comment earlier in the file: matching the CSS comment embedded the rest of
// index.html (a duplicate hidden page) inside the /focus/ script, which made
// the journey line compute its width over 10 tabs instead of 5.
const focusScriptMatch = home.match(/\/\* ---------- cover-flow carousel ---------- \*\/\s+var carousel[\s\S]*?(?=\/\* ---------- writing filter ---------- \*\/)/);
const focusScript = focusScriptMatch
  ? `<script>\n(function(){\n  "use strict";\n  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;\n${focusScriptMatch[0]}})();\n</script>`
  : '';
for (const page of SECTION_PAGES) {
  const sectionMatch = home.match(new RegExp(`<section class="page" id="view-${page.slug}"[\\s\\S]*?</section>`));
  if (!sectionMatch) throw new Error(`index.html is missing the ${page.slug} section`);
  let body = sectionMatch[0]
    .replace(/\s+hidden(?=[\s>])/, '')
    .replace(/<h2 class="page-title"/, '<h1 class="page-title"')
    .replace(/(<h1 class="page-title"[^>]*>[^<]*)<\/h2>/, '$1</h1>');
  body = homeLinks(body);
  const canonical = `${SITE_URL}/${page.slug}/`;
  const pageType = page.slug === 'about' ? 'ProfilePage' : page.slug === 'contact' ? 'ContactPage' : 'WebPage';
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': pageType, '@id': `${canonical}#webpage`, url: canonical, name: page.title, description: page.description, isPartOf: { '@id': `${SITE_URL}/#website` }, about: { '@id': `${SITE_URL}/#person` } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: page.label, item: canonical },
      ] },
    ],
  }, null, 2);
  const dir = path.join(root, page.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), pageShell({
    title: page.title,
    description: page.description,
    canonical,
    jsonLd,
    body,
    sectionLabel: page.label,
    currentNav: page.slug,
    extraScript: page.slug === 'focus' ? focusScript : '',
  }));
  console.log(`built /${page.slug}/`);
}

// sitemap, feed, robots
const allDates = [...posts.map((p) => p.date), ...studies.map((s) => s.date)].filter(Boolean).sort();
const latest = allDates.length ? allDates[allDates.length - 1] : new Date().toISOString().slice(0, 10);
const urls = [
  { loc: `${SITE_URL}/`, lastmod: latest },
  { loc: `${SITE_URL}/blog/`, lastmod: latest },
  ...SECTION_PAGES.map((p) => ({ loc: `${SITE_URL}/${p.slug}/`, lastmod: latest })),
  ...posts.map((p) => ({ loc: p.url, lastmod: p.date })),
  { loc: `${SITE_URL}/work/`, lastmod: studies.length ? studies[0].date || latest : latest },
  ...studies.map((s) => ({ loc: s.url, lastmod: s.date || latest })),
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
  `User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nAllow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: ChatGPT-User\nAllow: /\n\nUser-agent: ClaudeBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /\n\nUser-agent: Google-Extended\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
);
fs.writeFileSync(
  path.join(root, 'llms.txt'),
  `# Harish Kandhasamy\n\n> Marketing Operations. Lifecycle Thinking. Intelligent Automation. Harish is a Senior Associate in Marketing Operations at epocrates, an athenahealth company, based in Bengaluru, with 5+ years across lifecycle marketing, email marketing, marketing automation, CRM and personalisation, AI workflows and workflow integrations. Tools include Iterable, WebEngage, MoEngage, Mailchimp, Zapier, n8n, ChatGPT, Claude, Gemini and Muse.\n\n## Selected Work\n\n${studies.map((s) => `- [${s.title}](${s.url}): ${s.description}`).join('\n')}\n\n## Writing\n\n${posts.map((p) => `- [${p.title}](${p.url}): ${p.description}`).join('\n')}\n\n## Key pages\n\n- [Homepage](${SITE_URL}/): positioning, focus areas, lifecycle journey explorer, experience, writing, about and contact.\n- [Selected Work](${SITE_URL}/work/): case studies and AI working method.\n- [Blog](${SITE_URL}/blog/): articles on lifecycle marketing, automation, email and AI.\n- [Focus](${SITE_URL}/focus/): focus areas and lifecycle journey explorer.\n- [Experience](${SITE_URL}/experience/): career history and athenahealth progression.\n- [About](${SITE_URL}/about/): background, tools and personal interests.\n- [Contact](${SITE_URL}/contact/): email, LinkedIn and Instagram.\n\n## Contact\n\n- Email: hello@onlyharish.com\n- LinkedIn: https://www.linkedin.com/in/harishkandhasamy\n- Instagram: https://www.instagram.com/harish_kandhasamy\n`
);

console.log(`build complete: ${posts.length} post(s), ${studies.length} case study page(s), site ${SITE_URL}`);
