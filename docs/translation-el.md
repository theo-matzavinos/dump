# Greek translations

Greek articles live in `src/content/blog-el/` and are published under `/dump/el/blog/<slug>/`.
Each one translates the English article with the same file name in `src/content/blog/`.

## Files and frontmatter

- Use the English file name. The file name is the article id that pairs the two versions.
- Never set `slug` in the frontmatter. The build fails if a Greek file has one.
- Translate `title` and `description`. Copy `pubDate`, `updatedDate`, `tags` and `audience` from the English file.
- Mark an unfinished translation `draft: true`. Drafts aren't built, and other Greek articles keep linking to the English version until the draft is published.
- The build fails if a Greek article has no published English article with the same id.

## Headings and links

- End every heading with the English heading's id: `## Ένας timer που αφήνει τον μετρητή με παλιά τιμή {#a-timer-that-leaves-the-count-stale}`. The build removes the suffix and uses it as the id, so `#anchor` links work the same in both languages. Take the ids from the built English page (`<h2 id="…">`).
- Keep in-article links (`#…`) and links to other articles (`/dump/blog/<slug>/#…`) exactly as in the English text. The build points a link to the Greek article when one is published, and leaves it pointing to the English article otherwise.
- `pnpm dev` reads the list of published translations once, when it starts. After you add, remove, publish or unpublish a translation, restart it so links point to the right version. In dev, drafts also show up in the Greek index and the language switch. A production build, and a dev server started after the change, never link to a draft. If you delete the last Greek file while keeping the folder, dev can keep showing it after a restart; delete `node_modules/.astro/data-store.json` and restart.

## What to translate

Translate:

- prose, list items and table text
- headings, and link text
- Mermaid labels
- image alt text

Keep exactly as in the English article:

- code blocks and inline code
- identifiers, file names, CLI output and URLs
- tag values
- text the running example displays, also where prose or a table quotes it, such as «Remaining tasks: 3» or the **Complete a task now** button. Readers compare the article with what they see on screen.

## Quotations

- Quotes from normative specs (RFCs, W3C and WHATWG specs, OAuth and OpenID Connect specs, and similar standards) stay in English inside «», so MUST and SHOULD keep their exact meaning. The Greek prose around them explains the quote, as the English does.
- Quotes from vendor docs, guides, books and blog posts are translated into Greek inside «». Identifiers inside them stay as written.

## Voice

- Address the reader in the singular («Πατάς», «Ακολούθησε»), matching the casual "you" of the English articles.
- Follow the English voice rules in `AGENTS.md` where they carry over: one idea per sentence, lists for three or more items, no first person.
- Use «» for quotations and `;` as the question mark.
- Write precomposed (NFC) Greek characters. The Greek font subset doesn't include combining accents.

## Terms

Keep an English technical term in Latin script when Greek developers say it in English. Use Greek where Greek developers do. Borrowed terms take the gender Greek developers use.

This glossary comes from the `angular-change-detection` pilot. Settled by loozo on 2026-11-24.

| English | Greek text uses | Gender | Note |
| --- | --- | --- | --- |
| Angular | Angular | feminine | «η Angular», «της Angular» |
| component | component | neuter | «το component», «τα components» |
| template | template | neuter | |
| view | view | neuter | «το view», «τα views» |
| binding | binding | neuter | |
| change detection | change detection | neuter | «το change detection» |
| signal | signal | neuter | |
| input | input | neuter | the component input |
| observable | observable | neuter | |
| pipe | pipe | neuter | |
| effect | effect | neuter | |
| callback | callback | neuter | |
| promise | promise | neuter | |
| handler | handler | masculine | «ο handler» |
| listener | listener | masculine | «ο event listener» |
| timer | timer | masculine | «ο timer» |
| zone (Zone.js) | zone | neuter | «το zone», «το Angular zone» |
| browser | browser | masculine | |
| server | server | masculine | |
| request | request | neuter | |
| header | header | neuter | «το header», «τα headers», also the JWT header |
| status code | status code | neuter | |
| cache | cache | feminine | «η cache» |
| assignee | assignee | masculine | «ο assignee», «οι assignees»; the person a task is assigned to |
| task board | task board | neuter | the running example's name |
| injection context | injection context | neuter | |
| reactive context | reactive context | neuter | |
| dirty | dirty | — | «σημαδεύει το view ως dirty» |
| deprecated | deprecated | — | |
| pass (change detection) | πέρασμα | neuter | «(pass)» on first use |
| check | έλεγχος | masculine | |
| task | εργασία | feminine | in prose; the `Task` type stays English |
| count (remaining) | count | neuter | «το count πέφτει στο 2» |
| stale value | παλιά τιμή | feminine | «μένει με παλιά τιμή» |
| notify, notification | ειδοποιώ, ειδοποίηση | feminine | |
| subscribe, unsubscribe | κάνει subscribe, κάνει unsubscribe | — | |
| element (DOM) | element | neuter | |
| node (DOM) | node | neuter | «τα nodes του DOM» |
| debugging | debugging | neuter | «το debugging» |
