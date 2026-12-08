---
title: "Make your own signals: signal and effect"
description: "Build signal and effect in plain JavaScript to see how an effect finds out which signals it reads, without anyone listing them."
pubDate: "2026-12-08T09:00:00Z"
draft: true
tags:
  - javascript
  - angular
  - signals
audience:
  - frontend
---

A signal is a value kept in a closure: a function that holds the value in a variable that only it, and a few helper functions, can reach. This article builds Angular-style `signal` and `effect` from that starting point in plain JavaScript, one small step at a time. Then it compares the result with Angular's own implementation in `@angular/core` 22.3.2. Derived values with `computed` are out of scope.

To run a step, put its code in `signals.js` and run `node signals.js` with Node.js 22 or later, or paste it into your browser's developer tools console. Comments starting with `//` show what each line logs. You'll need closures and `Object.is` from [What actually changes when you change a variable?](/dump/blog/values-references-and-identity/).

## Contents

1. [A value in a closure](#a-value-in-a-closure)
2. [Letting the read record the reader](#letting-the-read-record-the-reader)
3. [An effect that runs again](#an-effect-that-runs-again)
4. [Skipping writes that change nothing](#skipping-writes-that-change-nothing)
5. [Dependencies that change between runs](#dependencies-that-change-between-runs)
6. [How Angular does the same thing](#how-angular-does-the-same-thing)
7. [What you built](#what-you-built)

## A value in a closure

`signal` takes a starting value and returns a function that reads it. That function also gets `set` and `update` methods that write it:

```js
function signal(initialValue) {
  let value = initialValue;

  function read() {
    return value;
  }

  read.set = (newValue) => {
    value = newValue;
  };

  read.update = (updateValue) => {
    read.set(updateValue(value));
  };

  return read;
}

const tasks = signal([
  { title: "Read the DOM article", done: true },
  { title: "Write the signals article", done: false },
]);

console.log(tasks().length); // 2
tasks.update((list) => [...list, { title: "Review the draft", done: false }]);
console.log(tasks().length); // 3
```

What to notice:

- `value` is a local variable of `signal`. `read`, `set`, and `update` are closures: functions that keep access to the variables around them after `signal` returns. So every signal gets its own value.
- In JavaScript, a function is an object, so `read.set = ...` attaches a method to it. That's why you read with `tasks()` and write with `tasks.set(...)`, the same shape as Angular's signals.
- `update` calls your function with the current value and sets whatever that function returns.

So far a signal is only a container. A write changes the value, but nothing else in the program finds out.

## Letting the read record the reader

To tell someone about a write, the signal needs a list of who to tell. The code that cares about a signal reads it, so the read can add the reader to that list. The signal only needs to know who's reading. A variable outside every function can carry that:

```js
let currentEffect = null;
```

`currentEffect` holds the code that's running and wants to hear about changes, or `null` when none is running. That code is an effect, which the next step builds. Any code in the file can see `currentEffect`, including the read function inside every signal.

The read adds `currentEffect` to the signal's subscribers. `set` runs each subscriber:

```js
function signal(initialValue) {
  let value = initialValue;
  const subscribers = new Set();

  function read() {
    if (currentEffect !== null) {
      subscribers.add(currentEffect);
    }
    return value;
  }

  read.set = (newValue) => {
    value = newValue;
    for (const subscriber of subscribers) {
      subscriber.run();
    }
  };

  read.update = (updateValue) => {
    read.set(updateValue(value));
  };

  return read;
}
```

What to notice:

- `subscribers` is a `Set`, a collection that holds each item at most once. Code that reads `tasks()` twice in one run is still subscribed once.
- Each subscriber is an object with a `run` method. `set` calls it after storing the new value.

## An effect that runs again

An **effect** is a function that runs once right away and then runs again whenever a signal it read changes. `effect` wraps your function in an object with a `run` method. `run` sets `currentEffect` before calling your function and clears it afterward:

```js
function effect(fn) {
  const thisEffect = {
    run() {
      currentEffect = thisEffect;
      fn();
      currentEffect = null;
    },
  };

  thisEffect.run();
}
```

Put `currentEffect`, the last `signal`, and `effect` at the top of `signals.js`, and this below them:

```js
const tasks = signal([
  { title: "Read the DOM article", done: true },
  { title: "Write the signals article", done: false },
]);

effect(() => {
  const remaining = tasks().filter((task) => !task.done).length;
  console.log(`${remaining} left`);
}); // 1 left

tasks.update((list) => [...list, { title: "Review the draft", done: false }]); // 2 left
```

Nothing in this code tells the effect that it depends on `tasks`. There's no list of dependencies and no `subscribe` call. The read of `tasks()` recorded the effect while it ran.

### Following one read and one write

Here's what happens when that example runs:

1. `effect(...)` creates the effect object and calls `run`.
2. `run` sets `currentEffect` to that effect object.
3. Your function calls `tasks()`. The read sees that `currentEffect` isn't `null` and adds the effect to the `subscribers` of `tasks`.
4. Your function logs `1 left` and returns. `run` sets `currentEffect` back to `null`.
5. `tasks.update(...)` builds a new array and passes it to `set`.
6. `set` stores the array and calls `run` on each subscriber. The effect is the only one.
7. The effect runs again. It reads `tasks()`, which adds it to `subscribers` again. The `Set` already holds it, so nothing changes. Then it logs `2 left`.

```mermaid
sequenceDiagram
    participant E as effect
    participant C as currentEffect
    participant T as tasks signal
    E->>C: set to this effect
    E->>T: tasks()
    T->>C: who's reading?
    T->>T: add the effect to subscribers
    E->>C: set back to null
    Note over T: later, tasks.update(...)
    T->>E: run()
```

Step 3 is the whole trick. A read only subscribes while `currentEffect` points at an effect. Reads anywhere else, such as in a click handler or a `setTimeout` callback, see `null` and subscribe nothing. Angular has the same rule. Only reads made while Angular is tracking, such as in a template or an effect, create a dependency.

## Skipping writes that change nothing

Right now every `set` call runs every subscriber, even when the value didn't change. `tasks.set(tasks())` stores the same array again and still makes the effect log. The fix is to compare the old and new value before notifying anyone. `Object.is` is the same comparison Angular uses by default. Replace `read.set` in `signal` with this version:

```js
read.set = (newValue) => {
  if (Object.is(value, newValue)) {
    return;
  }
  value = newValue;
  for (const subscriber of subscribers) {
    subscriber.run();
  }
};
```

For objects and arrays, `Object.is` asks whether both values are the same object. It doesn't look at what's inside them. That has a consequence for code that edits a task in place:

```js
const tasks = signal([
  { title: "Read the DOM article", done: true },
  { title: "Write the signals article", done: false },
]);

effect(() => {
  const remaining = tasks().filter((task) => !task.done).length;
  console.log(`${remaining} left`);
}); // 1 left

tasks.set(tasks()); // Same array: nothing logs.

tasks()[1].done = true; // Changes the task, but nothing logs.

tasks.update((list) => [list[0], { ...list[1], done: true }]); // 0 left
```

What to notice:

- `tasks()[1].done = true` never calls `set`. The signal can't know that something inside its array changed, so the count stays stale.
- `update` returns a new array with a new object for the finished task. `Object.is` sees a different value, so the effect runs and logs the correct count.

This is the same rule the [values article](/dump/blog/values-references-and-identity/#signals-compare-values-with-objectis) shows for Angular. Giving a signal a new value notifies the code that reads it. Editing an object inside it doesn't.

## Dependencies that change between runs

An effect doesn't always read the same signals. This one hides the count behind a toggle:

```js
const tasks = signal([
  { title: "Read the DOM article", done: true },
  { title: "Write the signals article", done: false },
]);
const showCount = signal(true);

effect(() => {
  if (showCount()) {
    const remaining = tasks().filter((task) => !task.done).length;
    console.log(`${remaining} left`);
  } else {
    console.log("Count hidden");
  }
}); // 1 left

showCount.set(false); // Count hidden

tasks.update((list) => [...list, { title: "Review the draft", done: false }]); // Count hidden, again
```

The last line logs `Count hidden` a second time. Here's why:

1. The first run read both `showCount` and `tasks`, so both signals added the effect to their subscribers.
2. The second run only read `showCount`, because the `if` skipped the branch that reads `tasks`.
3. `tasks` still had the effect in its subscribers from the first run. Nothing ever removed it.

So the effect runs whenever `tasks` changes even though its result doesn't depend on `tasks` anymore. In this example that costs one extra log. With a slow function or many effects, it's wasted work on every write.

The fix is to forget the old dependencies before each run and let the run record the current ones. To remove itself, the effect has to know which signals it's subscribed to. So each read also tells the effect about the signal's `subscribers` set. Replace `read` in `signal` with this version:

```js
function read() {
  if (currentEffect !== null) {
    subscribers.add(currentEffect);
    currentEffect.dependencies.add(subscribers);
  }
  return value;
}
```

Before running your function, the effect removes itself from every set it's in and clears its list:

```js
function effect(fn) {
  const thisEffect = {
    dependencies: new Set(),
    run() {
      for (const subscribers of thisEffect.dependencies) {
        subscribers.delete(thisEffect);
      }
      thisEffect.dependencies.clear();

      currentEffect = thisEffect;
      try {
        fn();
      } finally {
        currentEffect = null;
      }
    },
  };

  thisEffect.run();
}
```

What to notice:

- `dependencies` holds the `subscribers` sets of the signals the last run read. Removing the effect from each one is how it unsubscribes.
- After the cleanup, the run reads signals as before, so the new dependencies get recorded from scratch.
- `try` and `finally` clear `currentEffect` even if your function throws. Without them, a failed effect would stay current. Every later read anywhere in the program would then subscribe it.

### Changing a Set while looping over it

With that change, `set` can loop forever. A `for...of` loop over a `Set` visits items that get added during the loop, including an item that was removed and added back. That's exactly what a running effect does to the `subscribers` set: it deletes itself, then the read adds it back. This loop shows the same thing with a string and stops itself after five rounds:

```js
const items = new Set(["effect"]);
let rounds = 0;

for (const item of items) {
  items.delete(item);
  items.add(item);
  rounds += 1;
  if (rounds === 5) {
    console.log("Still looping after 5 rounds");
    break;
  }
}
```

Without the `break`, it never ends. In `set`, it would run the effect again and again. The fix is to loop over a copy in `set`, so changes to the real set don't affect the loop:

```js
for (const subscriber of [...subscribers]) {
  subscriber.run();
}
```

With all three changes in place, the toggle example logs `1 left` and `Count hidden`. The `tasks.update(...)` line logs nothing. Add these two lines at the end. The effect picks `tasks` up again as soon as it reads it:

```js
showCount.set(true); // 2 left

tasks.update((list) => [...list, { title: "Ship it", done: false }]); // 3 left
```

<details>
<summary>The complete <code>signal</code> and <code>effect</code></summary>

```js
let currentEffect = null;

function signal(initialValue) {
  let value = initialValue;
  const subscribers = new Set();

  function read() {
    if (currentEffect !== null) {
      subscribers.add(currentEffect);
      currentEffect.dependencies.add(subscribers);
    }
    return value;
  }

  read.set = (newValue) => {
    if (Object.is(value, newValue)) {
      return;
    }
    value = newValue;
    for (const subscriber of [...subscribers]) {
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
      for (const subscribers of thisEffect.dependencies) {
        subscribers.delete(thisEffect);
      }
      thisEffect.dependencies.clear();

      currentEffect = thisEffect;
      try {
        fn();
      } finally {
        currentEffect = null;
      }
    },
  };

  thisEffect.run();
}
```

</details>

## How Angular does the same thing

Angular's signals live in `@angular/core`'s signal primitives. The names differ, but the design is the one you just built. Angular calls a signal a **producer**, because it produces values. It calls anything that reads signals and needs to know about changes a **consumer**. Effects and component templates are both consumers.

| This article | Angular 22.3.2 |
| --- | --- |
| `currentEffect` | the active consumer, set with `setActiveConsumer` |
| `subscribers.add(currentEffect)` in the read | `producerAccessed`, which links the producer and the active consumer |
| forgetting old dependencies before a run | `finalizeConsumerAfterComputation`, which drops links the run didn't read again |
| `Object.is` in `set` | `defaultEquals`, which is `Object.is`, checked in `signalSetFn` |

Angular removes stale dependencies after the run instead of before it. When a run reads the same signals in the same order as last time, Angular reuses the existing links instead of removing and re-adding them. After the run, it drops the links the run didn't reach. The result is the same as in this article: after each run, the consumer depends only on what that run read.

There are three differences worth knowing:

- **Angular schedules effects instead of running them on the spot.** A write marks the effect as dirty, which means it needs to run again. The write also tells Angular there's work to do. The effect runs later, during [change detection](/dump/blog/angular-change-detection/). Root effects, which are created outside any component, such as in a service, run before any component is checked. Component effects run before their own component is checked. So two writes in a row run an Angular effect once, not twice.
- **Angular doesn't run anything while it notifies.** In this article, `set` calls `run` inside its loop, so effects run in the middle of the write. Angular's notification pass only marks consumers dirty. Reading a signal during that pass throws an error.
- **Every Angular signal keeps a version number.** A write that changes the value increments it. A consumer remembers the version it last read. That lets Angular check whether something really changed before rerunning work.

## What you built

The effect updated without any list of dependencies because the read did the subscribing. While an effect runs, it's the current effect. Every signal it reads sees that and adds it to its subscribers. A later write runs exactly those subscribers. Removing the effect from its old signals' subscribers before each run keeps those sets accurate when the effect reads different signals on different runs.

Check yourself:

1. A `setTimeout` callback reads `tasks()`. Does a later `tasks.set(...)` run that callback?
2. An effect logs the remaining count. Then `tasks()[0].done = false` runs. Does the effect log again?
3. An effect reads `showCount` and, only while it's `true`, `tasks`. After `showCount.set(false)`, does a write to `tasks` run the effect?

Answers:

1. No. When the callback runs, `currentEffect` is `null`, so the read subscribes nothing. Only reads during an effect's run subscribe.
2. No. The code changes an object inside the array without calling `set`, so the signal never compares or notifies. Replace the array with `update` instead.
3. No. The run after `showCount.set(false)` started by removing the effect from every signal's subscribers. It then read only `showCount`, so `tasks` no longer has the effect in its subscribers.

## Sources and further reading

- [Angular: signals](https://angular.dev/guide/signals)
- [Angular: effects and when they run](https://angular.dev/guide/signals/effect)
- [Angular source: the signal graph, including `producerAccessed` and `finalizeConsumerAfterComputation`](https://github.com/angular/angular/blob/v22.3.2/packages/core/primitives/signals/src/graph.ts)
- [Angular source: `signalSetFn`](https://github.com/angular/angular/blob/v22.3.2/packages/core/primitives/signals/src/signal.ts)
- [MDN: `Set`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Set)
- [MDN: `Object.is()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/is)
- [MDN: closures](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures)
