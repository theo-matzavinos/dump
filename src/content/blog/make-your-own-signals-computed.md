---
title: "Make your own signals: computed"
description: "Add computed to a hand-built signal and effect, and see why a write has to mark everything that depends on it before any effect runs."
pubDate: "2026-12-08T10:00:00Z"
draft: true
tags:
  - javascript
  - angular
  - signals
audience:
  - frontend
---

A computed signal is a signal whose value comes from other signals, such as the number of tasks left, which comes from the task list. This article adds `computed` to the `signal` and `effect` built in [Make your own signals: signal and effect](/dump/blog/make-your-own-signals-signal-and-effect/), one small step at a time. Then it compares the result with Angular's own implementation in `@angular/core` 22.3.2.

Start from that article's complete `signal` and `effect` in `signals.js`, and run each step the same way: `node signals.js` with Node.js 22 or later, or the browser's developer tools console. The last step uses microtasks from [JavaScript engines and runtimes: what happens when your code runs](/dump/blog/javascript-engines-and-runtimes/#tasks-microtasks-and-rendering).

## Contents

1. [Deriving a value with an effect](#deriving-a-value-with-an-effect)
2. [A signal that reads other signals](#a-signal-that-reads-other-signals)
3. [Computing when someone reads it](#computing-when-someone-reads-it)
4. [Marking everything before running effects](#marking-everything-before-running-effects)
5. [A computed that comes out the same](#a-computed-that-comes-out-the-same)
6. [Two writes, one run](#two-writes-one-run)
7. [How Angular does the same thing](#how-angular-does-the-same-thing)
8. [What you built](#what-you-built)

## Deriving a value with an effect

The tools from the first article can already derive a value. An effect reads the signals the value comes from and writes the result into another signal:

```js
function computed(fn) {
  const result = signal(undefined);
  effect(() => {
    result.set(fn());
  });
  return result;
}
```

Add it below `effect`, and this below it:

```js
const tasks = signal([
  { title: "Read the DOM article", done: true },
  { title: "Write the signals article", done: false },
]);
const remaining = computed(() => tasks().filter((task) => !task.done).length);
const total = computed(() => tasks().length);

effect(() => {
  console.log(`${remaining()} of ${total()} left`);
}); // 1 of 2 left

tasks.update((list) => [...list, { title: "Review the draft", done: false }]);
// 2 of 2 left
// 2 of 3 left
```

The first line is right. Adding a task logs two lines, and the first of them is wrong: the list never had two tasks with two left. Here's what happens:

1. `tasks.update(...)` stores the new list and runs the subscribers of `tasks` in order. The effect inside `remaining` comes first, then the effect inside `total`.
2. The effect inside `remaining` computes `2` and sets `remaining`. That `set` runs the logging effect right away.
3. The logging effect reads `remaining`, which is `2`, and `total`, which is still `2`. The effect inside `total` hasn't run yet. So it logs `2 of 2 left`.
4. The effect inside `total` sets `total` to `3`. That runs the logging effect again, which logs `2 of 3 left`.

A moment like step 3 is called a **glitch**: code sees one derived value that's already updated and another that's still old. In a template, a glitch can show a wrong number for a moment. In an effect that saves data or sends a request, it does that with a wrong value.

The cause is that `set` runs every subscriber on the spot. The logging effect runs while the write is still telling the other subscribers about it. Fixing that takes a `computed` that's a reader and a signal at once, and a write that tells everyone before running any effect.

## A signal that reads other signals

A `computed` reads signals, the way an effect does. So it has to be the current reader while its function runs. It's also read, the way a signal is. So it needs its own subscribers. The first article's code already does both jobs, but inside `signal` and `effect`. Move each job into a function that `computed` can call too:

```js
let currentReader = null;

function track(source) {
  if (currentReader !== null) {
    source.subscribers.add(currentReader);
    currentReader.dependencies.add(source);
  }
}

function runAsReader(reader, fn) {
  for (const source of reader.dependencies) {
    source.subscribers.delete(reader);
  }
  reader.dependencies.clear();

  const previousReader = currentReader;
  currentReader = reader;
  try {
    return fn();
  } finally {
    currentReader = previousReader;
  }
}
```

What to notice:

- `currentEffect` is now `currentReader`, because a computed can be the one reading. Replace the old `let currentEffect = null;` with this code.
- `track` takes a source: an object with a `subscribers` set. A signal is a source, and a computed will be one too. So `dependencies` now holds sources instead of their `subscribers` sets.
- `runAsReader` returns what `fn` returns, because a computed needs the result.
- `runAsReader` restores the previous reader instead of setting `null`. An effect that reads a computed is the current reader when the computed starts its function. When the computed's function returns, the effect has to be the current reader again. Otherwise `track` wouldn't record the effect as a subscriber of the computed, or of anything the effect reads after it.

`signal` keeps its subscribers in an object, so `track` can reach them. `effect` hands its run to `runAsReader`. Replace both with these versions:

```js
function signal(initialValue) {
  let value = initialValue;
  const thisSignal = { subscribers: new Set() };

  function read() {
    track(thisSignal);
    return value;
  }

  read.set = (newValue) => {
    if (Object.is(value, newValue)) {
      return;
    }
    value = newValue;
    for (const subscriber of [...thisSignal.subscribers]) {
      subscriber.run();
    }
  };

  read.update = (updateValue) => {
    read.set(updateValue(value));
  };

  return read;
}

function effect(fn) {
  const thisEffect = {
    dependencies: new Set(),
    run() {
      runAsReader(thisEffect, fn);
    },
  };

  thisEffect.run();
}
```

They behave the same as before. The example from the previous section still logs the same three lines, glitch included.

## Computing when someone reads it

Now `computed` can be a source and a reader without an effect or a signal inside it. Replace the `computed` from the first section with this one:

```js
function computed(fn) {
  let value;
  let dirty = true;
  const thisComputed = {
    subscribers: new Set(),
    dependencies: new Set(),
    run() {
      dirty = true;
      for (const subscriber of [...thisComputed.subscribers]) {
        subscriber.run();
      }
    },
  };

  function read() {
    if (dirty) {
      value = runAsReader(thisComputed, fn);
      dirty = false;
    }
    track(thisComputed);
    return value;
  }

  return read;
}
```

What to notice:

- `thisComputed` has `subscribers`, like a signal, and `dependencies`, like an effect.
- `dirty` means the stored value might be out of date. It starts as `true`, because nothing has been computed yet.
- `run` is what a signal calls on its subscribers after a write. An effect's `run` calls its function. A computed's `run` only sets `dirty` and passes the news on to the computed's own subscribers.
- `read` calls `fn` only when the value is dirty. Otherwise it returns the stored value. A computed that nobody reads never runs its function.

Run the example from the first section again. It still logs `2 of 2 left`, then `2 of 3 left`. Here's why:

1. `tasks` has two subscribers, `remaining` and `total`. It calls `run` on them one at a time, `remaining` first.
2. The `run` of `remaining` sets `dirty` and runs its own subscribers. The logging effect is the only one, so it runs right away.
3. The logging effect reads `remaining`. `remaining` is dirty, so it recomputes `2`.
4. The logging effect reads `total`. `tasks` hasn't called `run` on `total` yet, so `total` isn't dirty and returns its stored `2`.

Each computed is correct as soon as it knows it's dirty. The problem is that the effect runs before `total` knows.

## Marking everything before running effects

The fix is to split a write into two passes:

1. Mark every subscriber dirty, and every subscriber of those subscribers, without running anything.
2. Run every effect that got marked.

By the time any effect runs, every computed that depends on the write already knows it's dirty. Effects go into a set while they wait:

```js
const effectsToRun = new Set();

function runEffects() {
  const effects = [...effectsToRun];
  effectsToRun.clear();
  for (const effect of effects) {
    effect.run();
  }
}
```

In `signal`, `set` marks its subscribers, then runs the effects. Replace `read.set` with this version:

```js
read.set = (newValue) => {
  if (Object.is(value, newValue)) {
    return;
  }
  value = newValue;
  for (const subscriber of thisSignal.subscribers) {
    subscriber.markDirty();
  }
  runEffects();
};
```

In `computed`, replace `run` with `markDirty`. It still sets `dirty` and passes the news on. It now calls `markDirty` on its subscribers instead of `run`:

```js
markDirty() {
  dirty = true;
  for (const subscriber of thisComputed.subscribers) {
    subscriber.markDirty();
  }
},
```

In `effect`, add a `markDirty` method next to `run`. It adds the effect to the set and leaves the running to `runEffects`:

```js
markDirty() {
  effectsToRun.add(thisEffect);
},
```

Run the example again. Adding a task now logs one line, `2 of 3 left`.

```mermaid
sequenceDiagram
    participant T as tasks
    participant R as remaining
    participant To as total
    participant E as logging effect
    T->>R: markDirty()
    R->>E: markDirty(), added to effectsToRun
    T->>To: markDirty()
    To->>E: markDirty(), already in effectsToRun
    Note over T,E: marking is done, runEffects()
    E->>R: remaining() recomputes: 2
    E->>To: total() recomputes: 3
```

What to notice:

- The marking loops go over `subscribers` directly, without a copy. Marking adds and removes nothing in any `subscribers` set, so the endless loop from the first article can't happen.
- `effectsToRun` is a `Set`, so an effect marked through both `remaining` and `total` runs once.
- `runEffects` copies the set and clears it before running anything. An effect that writes a signal while it runs marks effects into the cleared set. That write's own `runEffects` call runs them.

## A computed that comes out the same

Add a second effect that only reads `total`, then finish a task:

```js
const tasks = signal([
  { title: "Read the DOM article", done: true },
  { title: "Write the signals article", done: false },
]);
const remaining = computed(() => tasks().filter((task) => !task.done).length);
const total = computed(() => tasks().length);

effect(() => {
  console.log(`${remaining()} of ${total()} left`);
}); // 1 of 2 left

effect(() => {
  console.log(`${total()} tasks`);
}); // 2 tasks

tasks.update((list) => [list[0], { ...list[1], done: true }]);
// 0 of 2 left
// 2 tasks
```

Finishing a task leaves the number of tasks at 2. `total` gets marked dirty anyway, because it reads `tasks` and `tasks` changed. So the second effect runs and logs `2 tasks` again. To skip that run, the effect has to find out whether `total` really came out different before it runs.

A **version** is a number that a signal or a computed increments each time its value changes. A reader stores the version of each source it read. Before an effect runs again, it brings each source up to date and compares versions. If none changed, it skips the run.

`dependencies` becomes a `Map`, a collection that stores a value for each key. Its keys are the sources, and each value is the version the reader saw. In `track`, replace `currentReader.dependencies.add(source);` with:

```js
currentReader.dependencies.set(source, source.version);
```

In `runAsReader`, loop over the map's keys:

```js
for (const source of reader.dependencies.keys()) {
  source.subscribers.delete(reader);
}
```

Then add a function that checks a reader's sources:

```js
function dependenciesChanged(reader) {
  for (const [source, seenVersion] of reader.dependencies) {
    source.refresh();
    if (source.version !== seenVersion) {
      return true;
    }
  }
  return false;
}
```

`source.refresh()` brings a computed up to date, so its version is current before the comparison. A signal is always up to date, so its `refresh` does nothing. In `signal`, add `thisSignal.version += 1;` to `read.set`, right after `value = newValue;`. Then replace `thisSignal` with this version:

```js
const thisSignal = {
  subscribers: new Set(),
  version: 0,
  refresh() {},
};
```

`computed` moves its recomputing from `read` into `refresh`. Replace it with this version:

```js
function computed(fn) {
  let value;
  let dirty = true;
  const thisComputed = {
    subscribers: new Set(),
    dependencies: new Map(),
    version: 0,
    markDirty() {
      dirty = true;
      for (const subscriber of thisComputed.subscribers) {
        subscriber.markDirty();
      }
    },
    refresh() {
      if (!dirty) {
        return;
      }
      dirty = false;
      if (thisComputed.version > 0 && !dependenciesChanged(thisComputed)) {
        return;
      }
      const newValue = runAsReader(thisComputed, fn);
      if (thisComputed.version === 0 || !Object.is(value, newValue)) {
        value = newValue;
        thisComputed.version += 1;
      }
    },
  };

  function read() {
    thisComputed.refresh();
    track(thisComputed);
    return value;
  }

  return read;
}
```

What to notice:

- Version `0` means the computed has never computed. So the first `refresh` always calls `fn` and stores the result.
- After that, a dirty computed first checks its own sources. A computed that reads another computed skips its function when the computed it reads came out the same.
- When `fn` returns a value that `Object.is` says is the same, the version stays where it was. That's what lets the readers of this computed skip their work.
- `read` refreshes before `track`, so the reader records the version that matches the value it gets.

In `effect`, `run` checks before it runs. The first run has nothing to check, because the effect has no dependencies yet. So `effect` calls `runAsReader` directly for that one:

```js
function effect(fn) {
  const thisEffect = {
    dependencies: new Map(),
    markDirty() {
      effectsToRun.add(thisEffect);
    },
    run() {
      if (dependenciesChanged(thisEffect)) {
        runAsReader(thisEffect, fn);
      }
    },
  };

  runAsReader(thisEffect, fn);
}
```

Run the example again. Finishing the task logs `0 of 2 left` only. Here's how the second effect skips its run:

1. The first effect runs and reads `total`. `total` is dirty, so it recomputes `2`. That's the same number, so its version stays where it was.
2. The second effect asks `total` to refresh. `total` is already up to date, so nothing happens.
3. The second effect compares versions. `total` has the version the effect saw last time, so the effect skips its run.

## Two writes, one run

Two writes in a row still run an effect twice. Go back to the example from the first section and replace its last line with these two:

```js
tasks.update((list) => [...list, { title: "Review the draft", done: false }]);
tasks.update((list) => [...list, { title: "Ship it", done: false }]);
// 2 of 3 left
// 3 of 4 left
```

Nobody needed the first of those two lines. Both writes happen before any other code could look at the result. So the effects can wait until the current code finishes, and then run once.

A **microtask** is a callback that JavaScript runs as soon as the current code finishes, before it handles timers or user input. `queueMicrotask(callback)` adds one. When the first effect gets marked, `markDirty` queues `runEffects` as a microtask. Later effects only join the set. Replace `markDirty` in `effect` with this version:

```js
markDirty() {
  if (effectsToRun.size === 0) {
    queueMicrotask(runEffects);
  }
  effectsToRun.add(thisEffect);
},
```

Then remove the `runEffects();` line from `read.set` in `signal`.

Run the example again. The two writes log one line, `3 of 4 left`, after the rest of the file has run. Effects now run a moment after the write instead of during it. A `console.log` right after a write prints before any effect that write marked.

<details>
<summary>The complete <code>signal</code>, <code>computed</code>, and <code>effect</code></summary>

```js
let currentReader = null;
const effectsToRun = new Set();

function track(source) {
  if (currentReader !== null) {
    source.subscribers.add(currentReader);
    currentReader.dependencies.set(source, source.version);
  }
}

function runAsReader(reader, fn) {
  for (const source of reader.dependencies.keys()) {
    source.subscribers.delete(reader);
  }
  reader.dependencies.clear();

  const previousReader = currentReader;
  currentReader = reader;
  try {
    return fn();
  } finally {
    currentReader = previousReader;
  }
}

function dependenciesChanged(reader) {
  for (const [source, seenVersion] of reader.dependencies) {
    source.refresh();
    if (source.version !== seenVersion) {
      return true;
    }
  }
  return false;
}

function runEffects() {
  const effects = [...effectsToRun];
  effectsToRun.clear();
  for (const effect of effects) {
    effect.run();
  }
}

function signal(initialValue) {
  let value = initialValue;
  const thisSignal = {
    subscribers: new Set(),
    version: 0,
    refresh() {},
  };

  function read() {
    track(thisSignal);
    return value;
  }

  read.set = (newValue) => {
    if (Object.is(value, newValue)) {
      return;
    }
    value = newValue;
    thisSignal.version += 1;
    for (const subscriber of thisSignal.subscribers) {
      subscriber.markDirty();
    }
  };

  read.update = (updateValue) => {
    read.set(updateValue(value));
  };

  return read;
}

function computed(fn) {
  let value;
  let dirty = true;
  const thisComputed = {
    subscribers: new Set(),
    dependencies: new Map(),
    version: 0,
    markDirty() {
      dirty = true;
      for (const subscriber of thisComputed.subscribers) {
        subscriber.markDirty();
      }
    },
    refresh() {
      if (!dirty) {
        return;
      }
      dirty = false;
      if (thisComputed.version > 0 && !dependenciesChanged(thisComputed)) {
        return;
      }
      const newValue = runAsReader(thisComputed, fn);
      if (thisComputed.version === 0 || !Object.is(value, newValue)) {
        value = newValue;
        thisComputed.version += 1;
      }
    },
  };

  function read() {
    thisComputed.refresh();
    track(thisComputed);
    return value;
  }

  return read;
}

function effect(fn) {
  const thisEffect = {
    dependencies: new Map(),
    markDirty() {
      if (effectsToRun.size === 0) {
        queueMicrotask(runEffects);
      }
      effectsToRun.add(thisEffect);
    },
    run() {
      if (dependenciesChanged(thisEffect)) {
        runAsReader(thisEffect, fn);
      }
    },
  };

  runAsReader(thisEffect, fn);
}
```

</details>

## How Angular does the same thing

The first article introduced Angular's names. A signal is a **producer**. Anything that reads signals and needs to know about changes is a **consumer**. A computed is both. The pieces of this article map onto Angular's signal primitives like this:

| This article | Angular 22.3.2 |
| --- | --- |
| `computed` with `dirty` and a stored value | `COMPUTED_NODE`, which starts with the value `UNSET` and `dirty` set to `true` |
| `markDirty` passing the news on | `producerNotifyConsumers`, which calls `consumerMarkDirty` on each consumer |
| `version` and `dependenciesChanged` | a `version` on every node, and `consumerPollProducersForChange` |
| `refresh` | `producerUpdateValueVersion` |
| an effect that skips its run | `runEffect`, which polls its producers before running |

The design is the same: a write marks, and reading brings computed values up to date. Angular also compares a recomputed value with `Object.is` by default. When the value comes out the same, the version stays where it was.

There are four differences worth knowing:

- **Angular skips consumers that are already dirty.** Its marking pass only marks a consumer that isn't dirty yet. So a second write before anything runs marks nothing new. This article marks the same computed again on every write.
- **Angular keeps a computed subscribed only while something live reads it.** A live consumer is an effect, a template, or a computed that a live consumer reads. A computed that's only read from a click handler isn't in its sources' subscriber lists, so writes don't mark it. When it's read, it checks its sources' versions instead. In this article, a computed subscribes to its sources each time it runs its function, whoever reads it. It stays subscribed after that.
- **Angular detects cycles.** While a computed runs its function, Angular sets its value to `COMPUTING`. A computed that reads itself, directly or through other computed signals, finds that value and throws an error. In development mode, its message is `Detected cycle in computations.`
- **Angular runs effects during change detection.** A root effect, which is created outside any component, goes to Angular's effect scheduler when it's marked. It also tells Angular's change detection scheduler that there's work to do. The effect then runs during [change detection](/dump/blog/angular-change-detection/), before any component is checked. Templates are consumers too. So a write to a signal that a template reads marks that component's view for checking.

Angular's `computed` also handles errors thrown inside the function: it stores the error and throws it again on each read until a source changes. This article leaves that out, along with `untracked`, effect cleanup functions, `linkedSignal`, and `resource`.

## What you built

The glitch came from effects running in the middle of a write. The logging effect read `total` before `total` knew about the change. Now a write only marks every computed and effect that depends on it. The marked effects run afterward, in one microtask, so several writes in a row share one run. Each computed recomputes when it's read, so an effect only ever sees values that are up to date. Versions let an effect skip a run when everything it read came out the same.

Check yourself:

1. `remaining` is read once. Then `tasks` changes three times while nothing reads `remaining`. How many times does the function inside `remaining` run?
2. With the complete code, an effect logs `${remaining()} of ${total()} left`, and you add a task. Can it log `2 of 2 left`?
3. An effect reads only `total`. A write finishes a task without adding or removing any. Does the effect log again?

Answers:

1. Once, for the first read. A write only marks `remaining` dirty. Its function runs again the next time something reads it.
2. No. The write marks `remaining`, `total`, and the effect before the effect runs. When the effect reads `total`, `total` is dirty and recomputes `3`.
3. No. Before running, the effect asks `total` to refresh. `total` recomputes the same number, so its version stays the same. The effect sees the version it read last time and skips its run.

## Sources and further reading

- [Angular: signals, including computed signals](https://angular.dev/guide/signals)
- [Angular: effects and when they run](https://angular.dev/guide/signals/effect)
- [Angular source: the signal graph, including `producerNotifyConsumers` and `consumerPollProducersForChange`](https://github.com/angular/angular/blob/v22.3.2/packages/core/primitives/signals/src/graph.ts)
- [Angular source: `COMPUTED_NODE`](https://github.com/angular/angular/blob/v22.3.2/packages/core/primitives/signals/src/computed.ts)
- [Angular source: `runEffect`](https://github.com/angular/angular/blob/v22.3.2/packages/core/primitives/signals/src/effect.ts)
- [MDN: `queueMicrotask()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/queueMicrotask)
- [MDN: `Map`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map)
