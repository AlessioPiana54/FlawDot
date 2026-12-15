// Writes test/fixtures/site-64 and test/fixtures/site-spa: a small site of 64 pages in 9 templates, as files. Run it
// again (node make-site-64.mjs) only to change the site: the files are in git, and the tests read them.
//
//   /  /pricing  /about  /contact                      4 pages, 4 templates
//   /blog and /blog/post-1 .. post-18                  19 pages, 2 templates (/blog, /blog/:slug)
//   /products and /products/1 .. 22                    23 pages, 2 templates (/products, /products/:id)
//   /docs/<18 names>                                   18 pages, 1 template (/docs/:slug)
//
// "{{ORIGIN}}" in a file is replaced by the address of the server (or of the site in memory) when it is served.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const site = join(here, "site-64");
const spa = join(here, "site-spa");

const DOCS = [
  "getting-started",
  "installation",
  "configuration",
  "usage",
  "api",
  "cli",
  "plugins",
  "themes",
  "deploy",
  "security",
  "faq",
  "troubleshooting",
  "changelog",
  "migration",
  "testing",
  "performance",
  "accessibility",
  "contributing",
];
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const POSTS = range(18).map((n) => `post-${String(n)}`);
const PRODUCTS = range(22);

const NAV = [
  ["/", "Home"],
  ["/pricing", "Pricing"],
  ["/about", "About"],
  ["/contact", "Contact"],
  ["/blog", "Blog"],
  ["/products", "Products"],
  ["/docs/getting-started", "Docs"],
];
const a = (href, text) => `<a href="${href}">${text}</a>`;
const nav = NAV.map(([href, text]) => a(href, text)).join(" ");

function page(title, main) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body>
<header><nav>${nav}</nav></header>
<main>
${main}
</main>
<footer>${a("/", "Home")} <small>FlawDot fixture site</small></footer>
</body>
</html>
`;
}

const files = new Map();
const add = (path, body) => files.set(path, body);

// The pages of the root.
add(
  "index.html",
  page(
    "Home",
    `<h1>Home</h1>
<p>Variants of one page, and links that must not be followed:</p>
<ul>
<li>${a("/pricing?utm_source=x&amp;fbclid=y#top", "pricing with tracking")}</li>
<li>${a("/about/", "about with a slash")}</li>
<li>${a("#main", "this page")}</li>
<li>${a("mailto:hi@example.com", "mail")}</li>
<li>${a("/files/brochure.pdf", "a file")}</li>
<li>${a("https://other.example/", "another site")}</li>
<li>${a("//cdn.example.net/x", "a scheme-relative address")}</li>
<li>${a("javascript:void(0)", "a script")}</li>
</ul>`,
  ),
);
add("pricing.html", page("Pricing", "<h1>Pricing</h1>"));
add("about.html", page("About", "<h1>About</h1>"));
add(
  "contact.html",
  page(
    "Contact",
    `<h1>Contact</h1>\n<form action="/contact/send" method="post"><input name="email"></form>`,
  ),
);

// The blog: an index with all the posts, and posts that link to the previous and the next one.
add(
  "blog/index.html",
  page(
    "Blog",
    `<h1>Blog</h1>\n<ul>\n${POSTS.map((slug) => `<li>${a(`/blog/${slug}`, slug)}</li>`).join("\n")}\n</ul>`,
  ),
);
POSTS.forEach((slug, i) => {
  const links = [a("/blog", "All posts")];
  if (i > 0) links.push(a(`/blog/${POSTS[i - 1]}`, "Previous"));
  if (i < POSTS.length - 1) links.push(a(`/blog/${POSTS[i + 1]}`, "Next"));
  add(
    `blog/${slug}.html`,
    page(slug, `<article><h1>${slug}</h1><p>${links.join(" ")}</p></article>`),
  );
});

// The products: numbers.
add(
  "products/index.html",
  page(
    "Products",
    `<h1>Products</h1>\n<ul>\n${PRODUCTS.map((n) => `<li>${a(`/products/${String(n)}`, `Product ${String(n)}`)}</li>`).join("\n")}\n</ul>`,
  ),
);
for (const n of PRODUCTS) {
  const links = [a("/products", "All products")];
  if (n > 1) links.push(a(`/products/${String(n - 1)}`, "Previous"));
  if (n < PRODUCTS.length) links.push(a(`/products/${String(n + 1)}`, "Next"));
  add(
    `products/${String(n)}.html`,
    page(
      `Product ${String(n)}`,
      `<h1>Product ${String(n)}</h1><p>${links.join(" ")}</p><form><button>Buy</button></form>`,
    ),
  );
}

// The docs: a sidebar that lists all of them (there is no index page).
for (const name of DOCS) {
  const sidebar = `<aside><ul>${DOCS.map((d) => `<li>${a(`/docs/${d}`, d)}</li>`).join("")}</ul></aside>`;
  add(`docs/${name}.html`, page(name, `${sidebar}<article><h1>${name}</h1></article>`));
}

// The sitemaps: an index, a sitemap of the pages with some variants and a location on another origin, and a sitemap of the content.
const loc = (path) => `<url><loc>{{ORIGIN}}${path}</loc></url>`;
const urlset = (body) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
add(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<sitemap><loc>{{ORIGIN}}/sitemap-pages.xml</loc></sitemap>
<sitemap><loc>{{ORIGIN}}/sitemap-content.xml</loc></sitemap>
<sitemap><loc>https://www.example.org/sitemap-extra.xml</loc></sitemap>
</sitemapindex>
`,
);
add(
  "sitemap-pages.xml",
  urlset(
    [
      loc("/"),
      loc("/pricing"),
      `<url><loc>{{ORIGIN}}/pricing?utm_source=newsletter</loc></url>`,
      loc("/about"),
      loc("/contact"),
      loc("/blog"),
      loc("/products"),
      ...DOCS.map((d) => loc(`/docs/${d}`)),
      `<url><loc>https://www.example.org/pricing</loc></url>`,
    ].join("\n"),
  ),
);
add(
  "sitemap-content.xml",
  urlset(
    [
      ...POSTS.map((s) => loc(`/blog/${s}`)),
      ...PRODUCTS.map((n) => loc(`/products/${String(n)}`)),
    ].join("\n"),
  ),
);
add("robots.txt", `User-agent: *\nDisallow: /docs/\n\nSitemap: {{ORIGIN}}/sitemap.xml\n`);

rmSync(site, { recursive: true, force: true });
for (const [path, body] of files) {
  const target = join(site, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, body);
}

// A single-page app: an empty root and a script, no links and no sitemap.
rmSync(spa, { recursive: true, force: true });
mkdirSync(spa, { recursive: true });
writeFileSync(
  join(spa, "index.html"),
  `<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><title>App</title></head>\n<body><div id="app"></div><script src="/app.js"></script></body>\n</html>\n`,
);
console.log(`site-64: ${String(files.size)} files`);
