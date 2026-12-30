# Harish Portfolio

Personal portfolio website for Harish, hosted on Vercel from this repository
(live at https://onlyharish.com). Pushing to `main` redeploys it
automatically.

## How to add a blog post

Each post is one Markdown file. No code changes needed.

1. Copy `content/blog/_template.md` to `content/blog/<slug>.md`.
   The slug becomes the web address: `/blog/<slug>/`
   (for example `content/blog/retention-basics.md` goes live at
   `/blog/retention-basics/`).
2. Fill in the fields at the top of the file: title, slug, date
   (YYYY-MM-DD), description, standfirst, category, emoji and tags.
   The template explains each one.
3. Write the post in Markdown below the fields. Headings (`##`), bold,
   links, lists, checklists (`- [ ] item`) and pull-quotes (`> line`)
   are all supported - the template has a cheat sheet.
4. Change `draft: true` to `draft: false`.
5. Commit and push - or just send the file (or even just a topic) to Muse
   and ask for it to be published.

Vercel then rebuilds the site automatically. The post appears at its own
`/blog/<slug>/` page and as a card on the Writing page, newest first.
The sitemap and RSS feed update themselves too.

To edit a post, change its Markdown file and push again. To unpublish,
set `draft: true`.

House rules for copy: British English, no em dashes (use a hyphen),
plain "AI" in most body text, and "Gen AI" (two words) where
generative AI specifically matters. "GenAI" (one word) is kept only
in the retained feature and blog post titles, slugs, tags, keywords
and other search metadata. The contact email is hello@onlyharish.com,
kept behind the "Email me" call to action rather than shown as text.

## Rebuild

`node scripts/build-blog.mjs` regenerates the blog, the case studies,
the sitemap and the RSS feed, and refreshes the homepage Writing and
Selected Work cards.

## How it works

- `index.html` - the homepage (single file, exported from Muse)
- `assets/` - homepage images, externalised from inline base64
- `content/blog/*.md` - one file per blog post
- `content/work/*.md` - one file per case study, generated to `/work/<slug>/`
  with cards injected into the homepage Selected Work view between the
  `WORK_POSTS_START` / `WORK_POSTS_END` markers
- `scripts/build-blog.mjs` - dependency-free Node script Vercel runs on
  every deploy. It generates each post page, the blog index, sitemap and
  RSS feed, reusing the homepage design, and injects the Writing-page
  cards into `index.html` between the `BLOG_POSTS_START` / `BLOG_POSTS_END`
  markers.
- Each post can have a social preview banner (1200x630) shown when its
  link is shared on LinkedIn and other platforms. Banners live as base64
  in `scripts/og-banners.mjs`, keyed by post slug, and are written to
  `og/<slug>.jpg` at build time. Posts without a banner fall back to the
  portrait image. Ask Muse to create a banner for a new post.
- Generated files (`blog/`, `work/`, `og/`, `sitemap.xml`, `feed.xml`, `og-image.jpg`) are
  gitignored because Vercel regenerates them on each build.
- When a custom domain is attached, set `SITE_URL` in Vercel to the new
  domain (for example `https://onlyharish.com`) and every canonical,
  sitemap, feed and social URL follows it.

## Publish gate (decisions recorded 2026-12-31)

Do not publish to production until outstanding factual claims are confirmed.

- Individual contribution: do not assume solo ownership of the three initiatives. The split between strategy, execution and shared team responsibilities still needs confirmation. My Role sections use softened contribution language and remain flagged as unconfirmed.
- Attribution: retain reporting periods and performance-review references. Attribution methodology and conversion window are unconfirmed. Do not describe figures as incremental or independently attributable.
- Metric overlap: overlap between dunning, lifecycle journeys and IAM/Push is unconfirmed, as is whether reclaimed and net-new subscriptions are mutually exclusive. Keep figures separate, never publish a combined total.
- Technology: Iterable is the primary marketing automation platform, but do not attribute it to every case study. Confirm the platform per initiative before naming it. Do not invent touch counts, testing details or implementation specifics.
- AI feature: "How I Use AI in Marketing Operations" stays in Selected Work for now, as a distinct working-method feature, not a quantified case study.
- Mobile QA: phone-based visual review is still pending and must not be marked complete until tested on a real device, especially splash, diagrams, dual-metric presentation and dark/light themes.

