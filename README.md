# Harish Portfolio

Personal portfolio website for Harish, hosted on Vercel from this repository
(live at https://onlyharish.vercel.app). Pushing to `main` redeploys it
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
and plain "AI" in the body text.

## How it works

- `index.html` - the homepage (single self-contained file, exported from Muse)
- `content/blog/*.md` - one file per blog post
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
- Generated files (`blog/`, `og/`, `sitemap.xml`, `feed.xml`, `og-image.jpg`) are
  gitignored because Vercel regenerates them on each build.
- When a custom domain is attached, set `SITE_URL` in Vercel to the new
  domain (for example `https://onlyharish.com`) and every canonical,
  sitemap, feed and social URL follows it.
