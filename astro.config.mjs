// @ts-check

import mdx from "@astrojs/mdx";
import { parseFrontmatter } from "@astrojs/markdown-remark";
import sitemap from "@astrojs/sitemap";
import { defineConfig, fontProviders } from "astro/config";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import remarkMermaid from "./src/plugins/remark-mermaid.mjs";
import remarkGreekArticles, { rehypeGreekCodeLabels } from "./src/plugins/remark-greek-articles.mjs";
import rehypeScrollableTables from "./src/plugins/rehype-scrollable-tables.mjs";

// Published Greek articles, by file name. Greek markdown links to these go to the Greek
// version. Passing the list as a plugin option also makes Astro re-render cached markdown
// when a translation is added, published or removed.
const greekArticles = new URL("./src/content/blog-el/", import.meta.url);
const translatedSlugs = [];
// Git drops the folder when it's empty, so a checkout without translations has none.
/** @type {import("node:fs").Dirent[]} */
let greekEntries = [];
if (existsSync(greekArticles)) {
  greekEntries = readdirSync(greekArticles, { withFileTypes: true });
}
for (const entry of greekEntries) {
  if (!entry.isFile() || !entry.name.endsWith(".md")) {
    continue;
  }

  const source = readFileSync(new URL(encodeURIComponent(entry.name), greekArticles), "utf8");
  const { frontmatter } = parseFrontmatter(source);

  // Astro would use a frontmatter slug as the article id, splitting the Greek routes from
  // the file names this list and the English pairing rely on.
  if ("slug" in frontmatter) {
    throw new Error(`src/content/blog-el/${entry.name}: remove "slug"; the file name is the article id`);
  }

  if (frontmatter.draft !== true) {
    translatedSlugs.push(entry.name.slice(0, -3));
  }
}
translatedSlugs.sort();

// https://astro.build/config
export default defineConfig({
  site: "https://theo-matzavinos.github.io",
  base: "/dump",
  integrations: [mdx(), sitemap()],
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Atkinson",
      cssVariable: "--font-sans",
      fallbacks: ["Avenir Next", "Segoe UI", "sans-serif"],
      options: {
        variants: [
          {
            src: ["./src/assets/fonts/atkinson-regular.woff"],
            weight: 400,
            style: "normal",
          },
          {
            src: ["./src/assets/fonts/atkinson-bold.woff"],
            weight: 700,
            style: "normal",
          },
        ],
      },
    },
  ],
  markdown: {
    remarkPlugins: [[remarkGreekArticles, { translatedSlugs }], remarkMermaid],
    rehypePlugins: [rehypeScrollableTables, rehypeGreekCodeLabels],
    shikiConfig: {
      themes: {
        light: "github-light",
        dark: "github-dark-dimmed",
      },
      wrap: false,
      transformers: [
        {
          pre(node) {
            node.properties.tabIndex = 0;
            node.properties.role = "region";
            node.properties.ariaLabel = "Code example";
          },
        },
      ],
    },
  },
});
