# Article audience and explanations

- Write articles so entry-level and junior engineers can follow them. Do not assume Angular experience or seniority implies knowledge of JavaScript, browser behavior, or underlying web fundamentals.
- Explain the concrete mechanism step by step before introducing terminology or framework APIs. Make prerequisites explicit, define unfamiliar terms without relying on other unexplained terms, and simplify the explanation without sacrificing technical accuracy.
- State prerequisites as what to read for what ("X for Y"), not only as links, in a list when there are three or more. Define each term once, at first use; link to the article that teaches it instead of re-teaching it.
- Link only to articles that already exist. Don't mention articles that aren't written yet ("a later article covers this"); state what's out of scope without promising where it's covered. This applies to outlines too.
- Show the smallest working version before edge cases, validation, or hardening.

# Article voice

- Write in a neutral casual voice: use contractions, address the reader as "you", and connect ideas with "so", "but", "that's why". No first person and no anecdotes.
- Say what something is and does before what it isn't. Use a negation only to correct a misconception readers plausibly hold, and name that misconception first.
- Name the concrete actor (the page component, the browser's cache, the root injector) instead of abstract nouns such as owner, consumer, contract, boundary, or responsibility.
- Use plain topic headings that say what the section covers, not "X, not Y" slogans.
- Vary openings; don't reuse the three-mysteries-plus-bolded-thesis template. Close by answering whatever question or problem the opening raised.
- Write words out instead of slash compounds such as "correct/drop".
- Keep authoring and verification notes out of article prose. Give one setup and versions note per article, and state scope limits once.
- Keep one idea per sentence. When a comma chains a second idea onto the first, end the sentence and start a new one.
- End an opening or a section by stating the cause, what comes next, or what's at stake, not with a rhetorical question. A question the next sentence answers stays. A closing that restates the opening's question becomes a short recap split into sentences.
- Put three or more parallel items or steps in a list, even when each is a few words. Examples introduced by "such as" stay inline; they illustrate a claim rather than list items to check.
- When splitting a sentence or making a list, keep each condition, qualifier and cause with what it qualifies, and number only steps whose order the original fixes. A numbered procedure includes every step a reader must do, such as waiting for a result or saving a file.
- The rules above that come from tested judgments, and guesses not yet promoted, are recorded with their evidence in `docs/voice-profile.md`.

# Article structure

- Use the task board as the running example where the topic allows, and keep code style consistent across the series.
- Use plain Docker and Docker Compose commands and terms for containers. Don't mention Podman or use Podman-only options (such as `podman run` or the `Z` volume label), even when the examples were measured through Podman.
- Show code in small slices, each followed by what to notice. Link or collapse full files instead of dumping long listings, and keep styling classes out of examples that aren't about styling.
- Keep the Contents list. Limit closing quizzes to three or four questions that test the article's main point.
- When an article is published on a day that already has one, give its `pubDate` a UTC time one hour after that day's latest, starting at `09:00:00Z`. Articles with the same `pubDate` sort by file name instead of publication order.

# Greek translations

- Greek articles live in `src/content/blog-el/`, one per English article with the same file name. Follow `docs/translation-el.md` for frontmatter, heading ids, links, what stays in English and the term glossary.
