---
title: "Φτιάξε τα δικά σου signals: computed"
description: "Πρόσθεσε το computed σε signal και effect φτιαγμένα με το χέρι, και δες γιατί μια εγγραφή πρέπει να σημαδέψει ό,τι εξαρτάται από αυτή πριν τρέξει οποιοδήποτε effect."
pubDate: "2026-12-08T10:00:00Z"
tags:
  - javascript
  - angular
  - signals
audience:
  - frontend
---

Ένα computed signal είναι ένα signal που η τιμή του βγαίνει από άλλα signals, όπως το πλήθος των εργασιών που απομένουν, που βγαίνει από τη λίστα εργασιών. Αυτό το άρθρο προσθέτει το `computed` στα `signal` και `effect` που φτιάχνει το [Φτιάξε τα δικά σου signals: signal και effect](/dump/blog/make-your-own-signals-signal-and-effect/), με μικρά βήματα. Μετά συγκρίνει το αποτέλεσμα με την υλοποίηση της ίδιας της Angular στο `@angular/core` 22.3.2.

Ξεκίνα από τα ολόκληρα `signal` και `effect` εκείνου του άρθρου στο `signals.js`, και τρέξε κάθε βήμα με τον ίδιο τρόπο: `node signals.js` με Node.js 22 ή νεότερο, ή την κονσόλα των εργαλείων για προγραμματιστές του browser. Το τελευταίο βήμα χρησιμοποιεί τα microtasks από το [Μηχανές και runtimes της JavaScript: τι συμβαίνει όταν τρέχει ο κώδικάς σου](/dump/blog/javascript-engines-and-runtimes/#tasks-microtasks-and-rendering).

## Περιεχόμενα {#contents}

1. [Παραγωγή μιας τιμής με ένα effect](#deriving-a-value-with-an-effect)
2. [Ένα signal που διαβάζει άλλα signals](#a-signal-that-reads-other-signals)
3. [Υπολογισμός όταν το διαβάσει κάποιος](#computing-when-someone-reads-it)
4. [Σημάδεμα όλων πριν τρέξουν τα effects](#marking-everything-before-running-effects)
5. [Ένα computed που βγαίνει ίδιο](#a-computed-that-comes-out-the-same)
6. [Δύο εγγραφές, ένα τρέξιμο](#two-writes-one-run)
7. [Πώς το κάνει η Angular](#how-angular-does-the-same-thing)
8. [Τι έφτιαξες](#what-you-built)

## Παραγωγή μιας τιμής με ένα effect {#deriving-a-value-with-an-effect}

Τα εργαλεία του πρώτου άρθρου μπορούν ήδη να παράγουν μια τιμή. Ένα effect διαβάζει τα signals από τα οποία βγαίνει η τιμή και γράφει το αποτέλεσμα σε ένα άλλο signal:

```js
function computed(fn) {
  const result = signal(undefined);
  effect(() => {
    result.set(fn());
  });
  return result;
}
```

Πρόσθεσέ το κάτω από το `effect`, και από κάτω αυτό:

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

Η πρώτη γραμμή είναι σωστή. Η προσθήκη μιας εργασίας τυπώνει δύο γραμμές, και η πρώτη τους είναι λάθος: η λίστα δεν είχε ποτέ δύο εργασίες με δύο να απομένουν. Δες τι γίνεται:

1. Το `tasks.update(...)` αποθηκεύει τη νέα λίστα και τρέχει τους subscribers του `tasks` με τη σειρά. Πρώτο έρχεται το effect μέσα στο `remaining` και μετά το effect μέσα στο `total`.
2. Το effect μέσα στο `remaining` υπολογίζει `2` και κάνει `set` το `remaining`. Αυτό το `set` τρέχει αμέσως το effect που τυπώνει.
3. Το effect που τυπώνει διαβάζει το `remaining`, που είναι `2`, και το `total`, που είναι ακόμα `2`. Το effect μέσα στο `total` δεν έχει τρέξει ακόμα. Έτσι τυπώνει `2 of 2 left`.
4. Το effect μέσα στο `total` κάνει το `total` `3`. Αυτό ξανατρέχει το effect που τυπώνει, που τυπώνει `2 of 3 left`.

Μια στιγμή σαν το βήμα 3 λέγεται **glitch**: ο κώδικας βλέπει μια παράγωγη τιμή που έχει ήδη ενημερωθεί και μια άλλη που είναι ακόμα παλιά. Σε ένα template, ένα glitch μπορεί να δείξει για μια στιγμή λάθος αριθμό. Σε ένα effect που αποθηκεύει δεδομένα ή στέλνει ένα request, κάνει αυτή τη δουλειά με λάθος τιμή.

Η αιτία είναι ότι το `set` τρέχει κάθε subscriber επιτόπου. Το effect που τυπώνει τρέχει ενώ η εγγραφή ακόμα ειδοποιεί τους άλλους subscribers. Για να διορθωθεί αυτό χρειάζεται ένα `computed` που είναι ταυτόχρονα αναγνώστης και signal, και μια εγγραφή που ειδοποιεί όλους πριν τρέξει οποιοδήποτε effect.

## Ένα signal που διαβάζει άλλα signals {#a-signal-that-reads-other-signals}

Ένα `computed` διαβάζει signals, όπως ένα effect. Άρα πρέπει να είναι ο τρέχων αναγνώστης όσο τρέχει η συνάρτησή του. Το διαβάζουν επίσης, όπως ένα signal. Άρα χρειάζεται δικούς του subscribers. Ο κώδικας του πρώτου άρθρου κάνει ήδη και τις δύο δουλειές, αλλά μέσα στα `signal` και `effect`. Μετάφερε κάθε δουλειά σε μια συνάρτηση που μπορεί να καλεί και το `computed`:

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

Τι να προσέξεις:

- Το `currentEffect` είναι τώρα `currentReader`, επειδή αυτός που διαβάζει μπορεί να είναι ένα computed. Αντικατάστησε το παλιό `let currentEffect = null;` με αυτόν τον κώδικα.
- Το `track` παίρνει μια πηγή (source): ένα αντικείμενο με ένα σύνολο `subscribers`. Ένα signal είναι πηγή, και ένα computed θα είναι κι αυτό. Έτσι το `dependencies` κρατά τώρα πηγές αντί για τα σύνολα `subscribers` τους.
- Το `runAsReader` επιστρέφει ό,τι επιστρέφει το `fn`, επειδή ένα computed χρειάζεται το αποτέλεσμα.
- Το `runAsReader` επαναφέρει τον προηγούμενο αναγνώστη αντί να βάζει `null`. Ένα effect που διαβάζει ένα computed είναι ο τρέχων αναγνώστης όταν το computed ξεκινά τη συνάρτησή του. Όταν επιστρέψει η συνάρτηση του computed, το effect πρέπει να ξαναγίνει ο τρέχων αναγνώστης. Αλλιώς το `track` δεν θα κατέγραφε το effect ως subscriber του computed, ούτε οποιουδήποτε άλλου διαβάζει το effect μετά από αυτό.

Το `signal` κρατά τους subscribers του σε ένα αντικείμενο, ώστε να τους φτάνει το `track`. Το `effect` αναθέτει το τρέξιμό του στο `runAsReader`. Αντικατάστησε και τα δύο με αυτές τις εκδοχές:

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

Συμπεριφέρονται όπως πριν. Το παράδειγμα της προηγούμενης ενότητας τυπώνει ακόμα τις ίδιες τρεις γραμμές, μαζί με το glitch.

## Υπολογισμός όταν το διαβάσει κάποιος {#computing-when-someone-reads-it}

Τώρα το `computed` μπορεί να είναι πηγή και αναγνώστης χωρίς ένα effect ή ένα signal μέσα του. Αντικατάστησε το `computed` της πρώτης ενότητας με αυτό:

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

Τι να προσέξεις:

- Το `thisComputed` έχει `subscribers`, όπως ένα signal, και `dependencies`, όπως ένα effect.
- Το `dirty` σημαίνει ότι η αποθηκευμένη τιμή μπορεί να είναι παλιά. Ξεκινά ως `true`, επειδή δεν έχει υπολογιστεί τίποτα ακόμα.
- Το `run` είναι αυτό που καλεί ένα signal στους subscribers του μετά από μια εγγραφή. Το `run` ενός effect καλεί τη συνάρτησή του. Το `run` ενός computed μόνο βάζει το `dirty` και μεταφέρει το νέο στους δικούς του subscribers.
- Το `read` καλεί το `fn` μόνο όταν η τιμή είναι dirty. Αλλιώς επιστρέφει την αποθηκευμένη τιμή. Ένα computed που δεν το διαβάζει κανείς δεν τρέχει ποτέ τη συνάρτησή του.

Τρέξε ξανά το παράδειγμα της πρώτης ενότητας. Τυπώνει ακόμα `2 of 2 left` και μετά `2 of 3 left`. Να γιατί:

1. Το `tasks` έχει δύο subscribers, το `remaining` και το `total`. Καλεί το `run` τους έναν έναν, πρώτα του `remaining`.
2. Το `run` του `remaining` βάζει το `dirty` και τρέχει τους δικούς του subscribers. Το effect που τυπώνει είναι ο μόνος, οπότε τρέχει αμέσως.
3. Το effect που τυπώνει διαβάζει το `remaining`. Το `remaining` είναι dirty, οπότε ξαναϋπολογίζει `2`.
4. Το effect που τυπώνει διαβάζει το `total`. Το `tasks` δεν έχει καλέσει ακόμα το `run` του `total`, οπότε το `total` δεν είναι dirty και επιστρέφει το αποθηκευμένο `2`.

Κάθε computed είναι σωστό μόλις μάθει ότι είναι dirty. Το πρόβλημα είναι ότι το effect τρέχει πριν το μάθει το `total`.

## Σημάδεμα όλων πριν τρέξουν τα effects {#marking-everything-before-running-effects}

Η διόρθωση είναι να χωριστεί μια εγγραφή σε δύο περάσματα:

1. Σημάδεψε κάθε subscriber ως dirty, και κάθε subscriber αυτών των subscribers, χωρίς να τρέξεις τίποτα.
2. Τρέξε κάθε effect που σημαδεύτηκε.

Μέχρι να τρέξει οποιοδήποτε effect, κάθε computed που εξαρτάται από την εγγραφή ξέρει ήδη ότι είναι dirty. Τα effects μπαίνουν σε ένα σύνολο όσο περιμένουν:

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

Στο `signal`, το `set` σημαδεύει τους subscribers του και μετά τρέχει τα effects. Αντικατάστησε το `read.set` με αυτή την εκδοχή:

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

Στο `computed`, αντικατάστησε το `run` με το `markDirty`. Βάζει ακόμα το `dirty` και μεταφέρει το νέο. Τώρα καλεί στους subscribers του το `markDirty` αντί για το `run`:

```js
markDirty() {
  dirty = true;
  for (const subscriber of thisComputed.subscribers) {
    subscriber.markDirty();
  }
},
```

Στο `effect`, πρόσθεσε μια μέθοδο `markDirty` δίπλα στο `run`. Προσθέτει το effect στο σύνολο και αφήνει το τρέξιμο στο `runEffects`:

```js
markDirty() {
  effectsToRun.add(thisEffect);
},
```

Τρέξε ξανά το παράδειγμα. Η προσθήκη μιας εργασίας τυπώνει τώρα μία γραμμή, `2 of 3 left`.

```mermaid
sequenceDiagram
    participant T as tasks
    participant R as remaining
    participant To as total
    participant E as effect που τυπώνει
    T->>R: markDirty()
    R->>E: markDirty(), μπαίνει στο effectsToRun
    T->>To: markDirty()
    To->>E: markDirty(), είναι ήδη στο effectsToRun
    Note over T,E: το σημάδεμα τελείωσε, runEffects()
    E->>R: το remaining() ξαναϋπολογίζει: 2
    E->>To: το total() ξαναϋπολογίζει: 3
```

Τι να προσέξεις:

- Οι βρόχοι σημαδέματος διατρέχουν απευθείας τους `subscribers`, χωρίς αντίγραφο. Το σημάδεμα δεν προσθέτει ούτε αφαιρεί τίποτα σε κανένα σύνολο `subscribers`, οπότε ο ατέρμονος βρόχος του πρώτου άρθρου δεν μπορεί να συμβεί.
- Το `effectsToRun` είναι ένα `Set`, οπότε ένα effect που σημαδεύτηκε και μέσω του `remaining` και μέσω του `total` τρέχει μία φορά.
- Το `runEffects` αντιγράφει το σύνολο και το αδειάζει πριν τρέξει οτιδήποτε. Ένα effect που γράφει ένα signal ενώ τρέχει σημαδεύει effects στο άδειο σύνολο. Η κλήση `runEffects` εκείνης της εγγραφής τα τρέχει.

## Ένα computed που βγαίνει ίδιο {#a-computed-that-comes-out-the-same}

Πρόσθεσε ένα δεύτερο effect που διαβάζει μόνο το `total` και μετά ολοκλήρωσε μια εργασία:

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

Η ολοκλήρωση μιας εργασίας αφήνει το πλήθος των εργασιών στο 2. Το `total` σημαδεύεται ως dirty παρ' όλα αυτά, επειδή διαβάζει το `tasks` και το `tasks` άλλαξε. Έτσι το δεύτερο effect τρέχει και τυπώνει ξανά `2 tasks`. Για να παραλείψει αυτό το τρέξιμο, το effect πρέπει να μάθει, πριν τρέξει, αν το `total` βγήκε πραγματικά διαφορετικό.

Μια **έκδοση** (version) είναι ένας αριθμός που ένα signal ή ένα computed αυξάνει κάθε φορά που αλλάζει η τιμή του. Ένας αναγνώστης αποθηκεύει την έκδοση κάθε πηγής που διάβασε. Πριν ξανατρέξει ένα effect, φέρνει κάθε πηγή στην τρέχουσα κατάσταση και συγκρίνει εκδόσεις. Αν δεν άλλαξε καμία, παραλείπει το τρέξιμο.

Το `dependencies` γίνεται ένα `Map`, μια συλλογή που κρατά μια τιμή για κάθε κλειδί. Τα κλειδιά του είναι οι πηγές, και κάθε τιμή είναι η έκδοση που είδε ο αναγνώστης. Στο `track`, αντικατάστησε το `currentReader.dependencies.add(source);` με:

```js
currentReader.dependencies.set(source, source.version);
```

Στο `runAsReader`, διάτρεξε τα κλειδιά του map:

```js
for (const source of reader.dependencies.keys()) {
  source.subscribers.delete(reader);
}
```

Μετά πρόσθεσε μια συνάρτηση που ελέγχει τις πηγές ενός αναγνώστη:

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

Το `source.refresh()` φέρνει ένα computed στην τρέχουσα κατάσταση, ώστε η έκδοσή του να είναι σωστή πριν από τη σύγκριση. Ένα signal είναι πάντα στην τρέχουσα κατάσταση, οπότε το `refresh` του δεν κάνει τίποτα. Στο `signal`, πρόσθεσε το `thisSignal.version += 1;` στο `read.set`, αμέσως μετά το `value = newValue;`. Μετά αντικατάστησε το `thisSignal` με αυτή την εκδοχή:

```js
const thisSignal = {
  subscribers: new Set(),
  version: 0,
  refresh() {},
};
```

Το `computed` μεταφέρει τον επανυπολογισμό του από το `read` στο `refresh`. Αντικατάστησέ το με αυτή την εκδοχή:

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

Τι να προσέξεις:

- Η έκδοση `0` σημαίνει ότι το computed δεν έχει υπολογίσει ποτέ. Έτσι το πρώτο `refresh` καλεί πάντα το `fn` και αποθηκεύει το αποτέλεσμα.
- Μετά από αυτό, ένα dirty computed ελέγχει πρώτα τις δικές του πηγές. Ένα computed που διαβάζει ένα άλλο computed παραλείπει τη συνάρτησή του όταν το computed που διαβάζει βγήκε ίδιο.
- Όταν το `fn` επιστρέφει μια τιμή που το `Object.is` βρίσκει ίδια, η έκδοση μένει εκεί που ήταν. Αυτό επιτρέπει στους αναγνώστες αυτού του computed να παραλείψουν τη δουλειά τους.
- Το `read` κάνει refresh πριν από το `track`, οπότε ο αναγνώστης καταγράφει την έκδοση που ταιριάζει με την τιμή που παίρνει.

Στο `effect`, το `run` ελέγχει πριν τρέξει. Το πρώτο τρέξιμο δεν έχει τι να ελέγξει, επειδή το effect δεν έχει ακόμα εξαρτήσεις. Έτσι το `effect` καλεί απευθείας το `runAsReader` για εκείνο:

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

Τρέξε ξανά το παράδειγμα. Η ολοκλήρωση της εργασίας τυπώνει μόνο `0 of 2 left`. Δες πώς το δεύτερο effect παραλείπει το τρέξιμό του:

1. Το πρώτο effect τρέχει και διαβάζει το `total`. Το `total` είναι dirty, οπότε ξαναϋπολογίζει `2`. Είναι ο ίδιος αριθμός, οπότε η έκδοσή του μένει εκεί που ήταν.
2. Το δεύτερο effect ζητά από το `total` να κάνει refresh. Το `total` είναι ήδη στην τρέχουσα κατάσταση, οπότε δεν γίνεται τίποτα.
3. Το δεύτερο effect συγκρίνει εκδόσεις. Το `total` έχει την έκδοση που είδε το effect την προηγούμενη φορά, οπότε το effect παραλείπει το τρέξιμό του.

## Δύο εγγραφές, ένα τρέξιμο {#two-writes-one-run}

Δύο εγγραφές στη σειρά τρέχουν ακόμα ένα effect δύο φορές. Γύρνα στο παράδειγμα της πρώτης ενότητας και αντικατάστησε την τελευταία του γραμμή με αυτές τις δύο:

```js
tasks.update((list) => [...list, { title: "Review the draft", done: false }]);
tasks.update((list) => [...list, { title: "Ship it", done: false }]);
// 2 of 3 left
// 3 of 4 left
```

Την πρώτη από αυτές τις δύο γραμμές δεν τη χρειαζόταν κανείς. Και οι δύο εγγραφές γίνονται πριν προλάβει οποιοσδήποτε άλλος κώδικας να δει το αποτέλεσμα. Έτσι τα effects μπορούν να περιμένουν να τελειώσει ο τρέχων κώδικας και μετά να τρέξουν μία φορά.

Ένα **microtask** είναι ένα callback που η JavaScript τρέχει μόλις τελειώσει ο τρέχων κώδικας, πριν χειριστεί timers ή είσοδο του χρήστη. Το `queueMicrotask(callback)` προσθέτει ένα. Όταν σημαδευτεί το πρώτο effect, το `markDirty` βάζει το `runEffects` στην ουρά ως microtask. Τα επόμενα effects απλώς μπαίνουν στο σύνολο. Αντικατάστησε το `markDirty` στο `effect` με αυτή την εκδοχή:

```js
markDirty() {
  if (effectsToRun.size === 0) {
    queueMicrotask(runEffects);
  }
  effectsToRun.add(thisEffect);
},
```

Μετά αφαίρεσε τη γραμμή `runEffects();` από το `read.set` στο `signal`.

Τρέξε ξανά το παράδειγμα. Οι δύο εγγραφές τυπώνουν μία γραμμή, `3 of 4 left`, αφού τρέξει όλο το υπόλοιπο αρχείο. Τα effects τρέχουν τώρα λίγο μετά την εγγραφή αντί για κατά τη διάρκειά της. Ένα `console.log` αμέσως μετά από μια εγγραφή τυπώνει πριν από κάθε effect που σημάδεψε εκείνη η εγγραφή.

<details>
<summary>Ολόκληρα τα <code>signal</code>, <code>computed</code> και <code>effect</code></summary>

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

## Πώς το κάνει η Angular {#how-angular-does-the-same-thing}

Το πρώτο άρθρο έδειξε τα ονόματα της Angular. Ένα signal είναι **producer**. Οτιδήποτε διαβάζει signals και πρέπει να μαθαίνει για αλλαγές είναι **consumer**. Ένα computed είναι και τα δύο. Τα κομμάτια αυτού του άρθρου αντιστοιχούν στα signal primitives της Angular έτσι:

| Αυτό το άρθρο | Angular 22.3.2 |
| --- | --- |
| `computed` με `dirty` και αποθηκευμένη τιμή | `COMPUTED_NODE`, που ξεκινά με την τιμή `UNSET` και το `dirty` σε `true` |
| το `markDirty` που μεταφέρει το νέο | `producerNotifyConsumers`, που καλεί το `consumerMarkDirty` σε κάθε consumer |
| `version` και `dependenciesChanged` | ένα `version` σε κάθε node, και το `consumerPollProducersForChange` |
| `refresh` | `producerUpdateValueVersion` |
| ένα effect που παραλείπει το τρέξιμό του | `runEffect`, που ελέγχει τους producers του πριν τρέξει |

Ο σχεδιασμός είναι ο ίδιος: μια εγγραφή σημαδεύει, και η ανάγνωση φέρνει τα computed στην τρέχουσα κατάσταση. Η Angular επίσης συγκρίνει μια τιμή που ξαναϋπολογίστηκε με `Object.is` από προεπιλογή. Όταν η τιμή βγαίνει ίδια, η έκδοση μένει εκεί που ήταν.

Υπάρχουν τέσσερις διαφορές που αξίζει να ξέρεις:

- **Η Angular παραλείπει consumers που είναι ήδη dirty.** Το πέρασμα σημαδέματός της σημαδεύει μόνο έναν consumer που δεν είναι ακόμα dirty. Έτσι μια δεύτερη εγγραφή πριν τρέξει οτιδήποτε δεν σημαδεύει τίποτα καινούργιο. Αυτό το άρθρο σημαδεύει το ίδιο computed ξανά σε κάθε εγγραφή.
- **Η Angular κρατά ένα computed εγγεγραμμένο μόνο όσο το διαβάζει κάτι live.** Live consumer είναι ένα effect, ένα template, ή ένα computed που το διαβάζει ένας live consumer. Ένα computed που το διαβάζει μόνο ένας click handler δεν είναι στις λίστες subscribers των πηγών του, οπότε οι εγγραφές δεν το σημαδεύουν. Όταν το διαβάσει κάποιος, ελέγχει αντί γι' αυτό τις εκδόσεις των πηγών του. Σε αυτό το άρθρο, ένα computed κάνει subscribe στις πηγές του κάθε φορά που τρέχει τη συνάρτησή του, όποιος κι αν το διαβάζει. Μένει εγγεγραμμένο μετά από αυτό.
- **Η Angular εντοπίζει κύκλους.** Όσο ένα computed τρέχει τη συνάρτησή του, η Angular βάζει την τιμή του σε `COMPUTING`. Ένα computed που διαβάζει τον εαυτό του, άμεσα ή μέσω άλλων computed signals, βρίσκει αυτή την τιμή και πετά σφάλμα. Σε development mode, το μήνυμά του είναι `Detected cycle in computations.`
- **Η Angular τρέχει τα effects κατά το change detection.** Ένα root effect, που δημιουργείται έξω από κάθε component, πηγαίνει στον effect scheduler της Angular όταν σημαδευτεί. Λέει επίσης στον change detection scheduler της Angular ότι υπάρχει δουλειά. Το effect τρέχει μετά κατά το [change detection](/dump/blog/angular-change-detection/), πριν ελεγχθεί οποιοδήποτε component. Τα templates είναι κι αυτά consumers. Έτσι μια εγγραφή σε ένα signal που διαβάζει ένα template σημαδεύει το view εκείνου του component για έλεγχο.

Το `computed` της Angular χειρίζεται επίσης σφάλματα που πετιούνται μέσα στη συνάρτηση: αποθηκεύει το σφάλμα και το ξαναπετά σε κάθε ανάγνωση μέχρι να αλλάξει μια πηγή. Αυτό το άρθρο το αφήνει έξω, μαζί με τα `untracked`, τις cleanup συναρτήσεις των effects, το `linkedSignal` και το `resource`.

## Τι έφτιαξες {#what-you-built}

Το glitch ερχόταν από effects που έτρεχαν στη μέση μιας εγγραφής. Το effect που τυπώνει διάβασε το `total` πριν το `total` μάθει για την αλλαγή. Τώρα μια εγγραφή μόνο σημαδεύει κάθε computed και effect που εξαρτάται από αυτή. Τα σημαδεμένα effects τρέχουν μετά, σε ένα microtask, οπότε πολλές εγγραφές στη σειρά μοιράζονται ένα τρέξιμο. Κάθε computed ξαναϋπολογίζει όταν το διαβάσει κάποιος, οπότε ένα effect βλέπει πάντα τιμές στην τρέχουσα κατάσταση. Οι εκδόσεις επιτρέπουν σε ένα effect να παραλείψει ένα τρέξιμο όταν ό,τι διάβασε βγήκε ίδιο.

Έλεγξε τον εαυτό σου:

1. Το `remaining` διαβάζεται μία φορά. Μετά το `tasks` αλλάζει τρεις φορές, ενώ κανείς δεν διαβάζει το `remaining`. Πόσες φορές τρέχει η συνάρτηση μέσα στο `remaining`;
2. Με τον ολοκληρωμένο κώδικα, ένα effect τυπώνει `${remaining()} of ${total()} left` και προσθέτεις μια εργασία. Μπορεί να τυπώσει `2 of 2 left`;
3. Ένα effect διαβάζει μόνο το `total`. Μια εγγραφή ολοκληρώνει μια εργασία χωρίς να προσθέσει ή να αφαιρέσει καμία. Τυπώνει ξανά το effect;

Απαντήσεις:

1. Μία, για την πρώτη ανάγνωση. Μια εγγραφή μόνο σημαδεύει το `remaining` ως dirty. Η συνάρτησή του ξανατρέχει την επόμενη φορά που θα το διαβάσει κάτι.
2. Όχι. Η εγγραφή σημαδεύει τα `remaining`, `total` και το effect πριν τρέξει το effect. Όταν το effect διαβάσει το `total`, το `total` είναι dirty και ξαναϋπολογίζει `3`.
3. Όχι. Πριν τρέξει, το effect ζητά από το `total` να κάνει refresh. Το `total` ξαναϋπολογίζει τον ίδιο αριθμό, οπότε η έκδοσή του μένει ίδια. Το effect βλέπει την έκδοση που διάβασε την προηγούμενη φορά και παραλείπει το τρέξιμό του.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Angular: signals, μαζί με τα computed signals](https://angular.dev/guide/signals)
- [Angular: τα effects και πότε τρέχουν](https://angular.dev/guide/signals/effect)
- [Κώδικας της Angular: ο γράφος των signals, με τα `producerNotifyConsumers` και `consumerPollProducersForChange`](https://github.com/angular/angular/blob/v22.3.2/packages/core/primitives/signals/src/graph.ts)
- [Κώδικας της Angular: `COMPUTED_NODE`](https://github.com/angular/angular/blob/v22.3.2/packages/core/primitives/signals/src/computed.ts)
- [Κώδικας της Angular: `runEffect`](https://github.com/angular/angular/blob/v22.3.2/packages/core/primitives/signals/src/effect.ts)
- [MDN: `queueMicrotask()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/queueMicrotask)
- [MDN: `Map`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map)
