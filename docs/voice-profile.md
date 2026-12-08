# Voice profile

Guesses about how loozo wants article prose to read, each tested by pairwise judgments. The two versions in a pair differ in one thing, and loozo doesn't see which version is the published one. A guess counts as supported after three consistent judgments and rejected after three against it. The rules agents follow stay in `AGENTS.md`, and a guess moves there only when loozo approves it.

## Guesses

### Split a sentence that carries two ideas

**Status:** supported, 4 of 4. Promoted to `AGENTS.md` on 2026-11-24.

When a sentence chains a second clause onto the first with a comma, end the first idea and start a new sentence for the second.

> `Program.cs`'s top-level code. That code runs on a thread of its own inside the test process, with the environment set to `Development`.

instead of

> `Program.cs`'s top-level code, on a thread of its own inside the test process, with the environment set to `Development`.

### State the point instead of asking a rhetorical question

**Status:** supported, 3 of 3. Promoted to `AGENTS.md` on 2026-11-24.

At the end of an opening or a section, say what comes next or what the cause is instead of asking a question. A short recap of the problem is fine, as long as it is its own sentence.

> So the test written for exactly this case passed while the case failed. The handler test never sent a request, so the header binding never ran, and a test that sends a real request would have caught it.

instead of

> So the test written for exactly this case passed while the case failed. Why, and what kind of test would have failed?

### Use a list for three or more parallel items

**Status:** supported, 10 of 10. Promoted to `AGENTS.md` on 2026-11-24, with the prerequisites rule reworded to match.

Three or more items or steps go in a list, even when each item is only a few words. This includes the prerequisites, the setup note's versions, a sequence of steps, and an enumeration inside a numbered step, which becomes a nested list. Round 5 held it for an article opening made of several short lists, a three-noun subject before a definition, the list of what an article builds, and a reader scenario as numbered steps.

### Name a thing first, then gloss it briefly

**Status:** leaning supported, 2 of 3.

Put the name first and a short description after it, as in "`TestServer`, an in-memory server with no port" or "Ryuk, a second container". The one judgment against it compared a longer sentence with a shorter one, so sentence length may have decided it. This works at the level of a phrase. `AGENTS.md`'s rule to explain the mechanism before the terminology is about the order of a whole explanation, so the two don't conflict.

### End a section on what's at stake, not on a signpost

**Status:** leaning, 1 of 1.

When a section hands over to the next one, say why the next topic matters instead of announcing it.

> What `app.CreateClient()` starts, and what it replaces, sets the limits of what these tests can prove.

instead of

> The next section looks at what `app.CreateClient()` starts.

### Skip warm-up builds

**Status:** leaning, 1 of 1.

Build the version the article is about from the start, instead of first building a simpler version that only exists to show the problem. From loozo's comment on the signals draft ("do we need an observer pattern intro?"). Offered a shrunk version that shows only the usage and the problem, loozo picked dropping the warm-up entirely. That pick says nothing yet about whether a short motivation snippet is fine.

### Start building right away in a build-your-own article

**Status:** leaning, 2 of 2.

Open with what the thing is and start building it, without a puzzle, a long prerequisites list, or setup steps. From the signals draft on 2026-12-08: loozo rejected the opening (code first, then a puzzle, a three-item prerequisites list, and numbered run steps) with "i like none of this". loozo then pointed at their own earlier tutorial, which opens with "a signal is, at its core, a closure over a value", and picked its shape for the draft. Confound: the rejection gave no reason, so the puzzle, the prerequisites, and the setup weren't judged separately.

## Judgments

All from "Two tasks, one key, every test green: testing an ASP.NET Core API from the outside", collected on 2026-11-24 through the question tool. Round 4 compared alternatives for passages the pilot revision was unsure about. Its stakes pair compared two statements, not a statement against the published question. Round 5, after the rollout, compared rewrites the implementers had marked uncertain in the component composition article against its published text.

| Round | Passage | Guess tested | Picked |
| --- | --- | --- | --- |
| 1 | Step 3, `TestServer` | Name first | Name first (published) |
| 1 | Step 1, entry point | Split | Split |
| 1 | End of the opening | Statement | Statement |
| 1 | Prerequisites | List | List |
| 2 | Ryuk paragraph | Name first | Mechanism first, then a new sentence naming Ryuk (published, shorter) |
| 2 | Testcontainers module | Split | Split |
| 2 | End of the database section | Statement | Statement |
| 2 | Worker test steps | List | List |
| 3 | Ryuk, same length | Name first | Name first |
| 3 | `MigrateAsync` check | Split | Split |
| 3 | Start of "Back to the key" | Statement | Neither. A follow-up picked a short recap split into separate sentences |
| 3 | Behaviors only a request reaches | List | List, with one-word items |
| 4 | Setup note's versions | List | List |
| 4 | Ryuk setup | List | Three numbered steps |
| 4 | Enumeration inside factory step 4 | List | Nested list |
| 4 | End of "Sending the request instead" | Stakes over signpost | Stakes |
| 5 | Composition opening, several lists in a row | List | Lists |
| 5 | Three-noun subject before a definition | List | List |
| 5 | What the article builds | List | List |
| 5 | Reader scenario | List | Numbered steps |
| signals review | "A value with a list of listeners", make your own signals draft, 2026-12-08 | Skip warm-up builds | Drop the section entirely (over shrinking it to the usage, or keeping it) |
| signals review | Opening, make your own signals draft, 2026-12-08 | Start building right away | Rejected the puzzle opening, then picked the shape of loozo's seegnals tutorial |
| signals review | Rewritten opening and "A value in a closure", make your own signals draft, 2026-12-08 | Start building right away | Approved as shown |
| signals review | "Letting the read record the reader", make your own signals draft, 2026-12-08 | none (split sentences already applied) | Approved as shown |
| signals review | "An effect that runs again", make your own signals draft, 2026-12-08 | none | Approved as shown |
| signals review | "Skipping writes that change nothing", make your own signals draft, 2026-12-08 | none | Approved as shown |
| signals review | "Dependencies that change between runs", make your own signals draft, 2026-12-08 | none (split sentences already applied) | Approved as shown |
| signals review | "How Angular does the same thing", make your own signals draft, 2026-12-08 | none (split sentences and term definitions already applied) | Approved as shown |
| signals review | "What you built", make your own signals draft, 2026-12-08 | none (split sentence and a concrete noun already applied) | Approved as shown |
| signals review | "Sources and further reading", make your own signals draft, 2026-12-08 | none | Approved as shown |
| computed review | Opening and "Deriving a value with an effect", make your own signals computed draft, 2026-12-08 | Start building right away | Approved as shown |
| computed review | "A signal that reads other signals", make your own signals computed draft, 2026-12-08 | Say what it is before what it isn't (negation already reworded) | Approved as shown |
| computed review | "Computing when someone reads it", make your own signals computed draft, 2026-12-08 | none (negation reworded, split sentences and a numbered glitch walkthrough already applied) | Approved as shown |
| computed review | "Marking everything before running effects", make your own signals computed draft, 2026-12-08 | none (two negations reworded and two split sentences already applied) | Approved as shown |
| computed review | "A computed that comes out the same", make your own signals computed draft, 2026-12-08 | none (negations reworded, `Map` defined, split instruction and a traced numbered walkthrough already applied) | Approved as shown |
| computed review | "Two writes, one run", make your own signals computed draft, 2026-12-08 | none (ambiguous "first line" already clarified) | Approved as shown |
| computed review | "How Angular does the same thing", make your own signals computed draft, 2026-12-08 | none (slogan bullet lead, vague actor and split sentences already fixed, with three accuracy fixes) | Approved as shown |
| computed review | "What you built", make your own signals computed draft, 2026-12-08 | none (split sentences and a recap accuracy fix already applied) | Approved as shown |
| computed review | "Sources and further reading", make your own signals computed draft, 2026-12-08 | none | Approved as shown |
