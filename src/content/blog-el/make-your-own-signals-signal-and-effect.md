---
title: "Φτιάξε τα δικά σου signals: signal και effect"
description: "Φτιάξε τα signal και effect σε απλή JavaScript για να δεις πώς ένα effect βρίσκει ποια signals διαβάζει, χωρίς να του τα δηλώσει κανείς."
pubDate: "2026-12-08T09:00:00Z"
tags:
  - javascript
  - angular
  - signals
audience:
  - frontend
---

Ένα signal είναι μια τιμή που φυλάσσεται μέσα σε ένα closure: μια συνάρτηση που κρατά την τιμή σε μια μεταβλητή που μόνο αυτή, και λίγες βοηθητικές συναρτήσεις, μπορούν να φτάσουν. Αυτό το άρθρο φτιάχνει τα `signal` και `effect` όπως της Angular, ξεκινώντας από εκεί, σε απλή JavaScript και με μικρά βήματα. Μετά συγκρίνει το αποτέλεσμα με την υλοποίηση της ίδιας της Angular στο `@angular/core` 22.3.2. Οι παράγωγες τιμές με `computed` είναι εκτός θέματος.

Για να τρέξεις ένα βήμα, βάλε τον κώδικά του στο `signals.js` και τρέξε `node signals.js` με Node.js 22 ή νεότερο, ή επικόλλησέ τον στην κονσόλα των εργαλείων για προγραμματιστές του browser σου. Τα σχόλια που ξεκινούν με `//` δείχνουν τι τυπώνει κάθε γραμμή. Θα χρειαστείς τα closures και το `Object.is` από το [Τι αλλάζει πραγματικά όταν αλλάζεις μια μεταβλητή;](/dump/blog/values-references-and-identity/).

## Περιεχόμενα {#contents}

1. [Μια τιμή μέσα σε closure](#a-value-in-a-closure)
2. [Η ανάγνωση καταγράφει ποιος διαβάζει](#letting-the-read-record-the-reader)
3. [Ένα effect που ξανατρέχει](#an-effect-that-runs-again)
4. [Παράλειψη εγγραφών που δεν αλλάζουν τίποτα](#skipping-writes-that-change-nothing)
5. [Εξαρτήσεις που αλλάζουν από τρέξιμο σε τρέξιμο](#dependencies-that-change-between-runs)
6. [Πώς το κάνει η Angular](#how-angular-does-the-same-thing)
7. [Τι έφτιαξες](#what-you-built)

## Μια τιμή μέσα σε closure {#a-value-in-a-closure}

Το `signal` παίρνει μια αρχική τιμή και επιστρέφει μια συνάρτηση που τη διαβάζει. Αυτή η συνάρτηση παίρνει επίσης τις μεθόδους `set` και `update`, που τη γράφουν:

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

Τι να προσέξεις:

- Το `value` είναι τοπική μεταβλητή του `signal`. Τα `read`, `set` και `update` είναι closures: συναρτήσεις που κρατούν πρόσβαση στις μεταβλητές γύρω τους αφού επιστρέψει το `signal`. Έτσι κάθε signal έχει τη δική του τιμή.
- Στη JavaScript μια συνάρτηση είναι αντικείμενο, οπότε το `read.set = ...` της προσθέτει μια μέθοδο. Γι' αυτό διαβάζεις με `tasks()` και γράφεις με `tasks.set(...)`, με την ίδια μορφή που έχουν τα signals της Angular.
- Το `update` καλεί τη συνάρτησή σου με την τρέχουσα τιμή και κάνει `set` ό,τι επιστρέψει αυτή.

Προς το παρόν ένα signal είναι μόνο ένα δοχείο. Μια εγγραφή αλλάζει την τιμή, αλλά κανένα άλλο κομμάτι του προγράμματος δεν το μαθαίνει.

## Η ανάγνωση καταγράφει ποιος διαβάζει {#letting-the-read-record-the-reader}

Για να πει σε κάποιον για μια εγγραφή, το signal χρειάζεται μια λίστα με αυτούς που πρέπει να ειδοποιήσει. Ο κώδικας που ενδιαφέρεται για ένα signal το διαβάζει, οπότε η ανάγνωση μπορεί να προσθέσει στη λίστα αυτόν που διαβάζει. Το signal χρειάζεται μόνο να ξέρει ποιος διαβάζει. Μια μεταβλητή έξω από κάθε συνάρτηση μπορεί να το μεταφέρει:

```js
let currentEffect = null;
```

Το `currentEffect` κρατά τον κώδικα που τρέχει και θέλει να μαθαίνει για αλλαγές, ή `null` όταν δεν τρέχει τέτοιος κώδικας. Αυτός ο κώδικας είναι ένα effect, που το φτιάχνει το επόμενο βήμα. Κάθε κώδικας στο αρχείο βλέπει το `currentEffect`, μαζί και η συνάρτηση ανάγνωσης μέσα σε κάθε signal.

Η ανάγνωση προσθέτει το `currentEffect` στους subscribers του signal. Το `set` τρέχει κάθε subscriber:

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

Τι να προσέξεις:

- Το `subscribers` είναι ένα `Set`, μια συλλογή που κρατά κάθε στοιχείο το πολύ μία φορά. Κώδικας που διαβάζει το `tasks()` δύο φορές σε ένα τρέξιμο κάνει subscribe μόνο μία φορά.
- Κάθε subscriber είναι ένα αντικείμενο με μέθοδο `run`. Το `set` την καλεί αφού αποθηκεύσει τη νέα τιμή.

## Ένα effect που ξανατρέχει {#an-effect-that-runs-again}

Ένα **effect** είναι μια συνάρτηση που τρέχει μία φορά αμέσως και μετά ξανατρέχει κάθε φορά που αλλάζει ένα signal που διάβασε. Το `effect` τυλίγει τη συνάρτησή σου σε ένα αντικείμενο με μέθοδο `run`. Το `run` ορίζει το `currentEffect` πριν καλέσει τη συνάρτησή σου και το καθαρίζει μετά:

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

Βάλε το `currentEffect`, το τελευταίο `signal` και το `effect` στην αρχή του `signals.js`, και από κάτω αυτό:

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

Τίποτα σε αυτόν τον κώδικα δεν λέει στο effect ότι εξαρτάται από το `tasks`. Δεν υπάρχει λίστα εξαρτήσεων ούτε κλήση `subscribe`. Η ανάγνωση του `tasks()` κατέγραψε το effect όσο αυτό έτρεχε.

### Μια ανάγνωση και μια εγγραφή βήμα βήμα {#following-one-read-and-one-write}

Δες τι γίνεται όταν τρέχει αυτό το παράδειγμα:

1. Το `effect(...)` φτιάχνει το αντικείμενο του effect και καλεί το `run`.
2. Το `run` ορίζει το `currentEffect` σε αυτό το αντικείμενο.
3. Η συνάρτησή σου καλεί το `tasks()`. Η ανάγνωση βλέπει ότι το `currentEffect` δεν είναι `null` και προσθέτει το effect στους `subscribers` του `tasks`.
4. Η συνάρτησή σου τυπώνει `1 left` και επιστρέφει. Το `run` ξαναβάζει το `currentEffect` σε `null`.
5. Το `tasks.update(...)` φτιάχνει έναν νέο πίνακα και τον περνά στο `set`.
6. Το `set` αποθηκεύει τον πίνακα και καλεί το `run` σε κάθε subscriber. Το effect είναι ο μόνος.
7. Το effect ξανατρέχει. Διαβάζει το `tasks()`, που το προσθέτει ξανά στους `subscribers`. Το `Set` το έχει ήδη, οπότε δεν αλλάζει τίποτα. Μετά τυπώνει `2 left`.

```mermaid
sequenceDiagram
    participant E as effect
    participant C as currentEffect
    participant T as signal tasks
    E->>C: γίνεται αυτό το effect
    E->>T: tasks()
    T->>C: ρωτά ποιος διαβάζει
    T->>T: προσθέτει το effect στους subscribers
    E->>C: ξαναγίνεται null
    Note over T: αργότερα, tasks.update(...)
    T->>E: run()
```

Όλο το κόλπο είναι το βήμα 3. Μια ανάγνωση κάνει subscribe μόνο όσο το `currentEffect` δείχνει σε ένα effect. Αναγνώσεις οπουδήποτε αλλού, όπως σε έναν click handler ή σε ένα callback του `setTimeout`, βλέπουν `null` και δεν κάνουν subscribe τίποτα. Η Angular έχει τον ίδιο κανόνα. Μόνο αναγνώσεις που γίνονται ενώ η Angular παρακολουθεί, όπως σε ένα template ή σε ένα effect, δημιουργούν εξάρτηση.

## Παράλειψη εγγραφών που δεν αλλάζουν τίποτα {#skipping-writes-that-change-nothing}

Προς το παρόν κάθε κλήση του `set` τρέχει κάθε subscriber, ακόμα κι όταν η τιμή δεν άλλαξε. Το `tasks.set(tasks())` αποθηκεύει ξανά τον ίδιο πίνακα και παρ' όλα αυτά κάνει το effect να τυπώσει. Η διόρθωση είναι να συγκρίνεις την παλιά με τη νέα τιμή πριν ειδοποιήσεις οποιονδήποτε. Το `Object.is` είναι η ίδια σύγκριση που χρησιμοποιεί η Angular από προεπιλογή. Αντικατάστησε το `read.set` στο `signal` με αυτή την εκδοχή:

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

Για αντικείμενα και πίνακες, το `Object.is` ρωτά αν και οι δύο τιμές είναι το ίδιο αντικείμενο. Δεν κοιτά τι έχουν μέσα. Αυτό έχει συνέπεια για κώδικα που αλλάζει μια εργασία επιτόπου:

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

Τι να προσέξεις:

- Το `tasks()[1].done = true` δεν καλεί ποτέ το `set`. Το signal δεν μπορεί να ξέρει ότι άλλαξε κάτι μέσα στον πίνακά του, οπότε το count μένει με παλιά τιμή.
- Το `update` επιστρέφει έναν νέο πίνακα με ένα νέο αντικείμενο για την εργασία που ολοκληρώθηκε. Το `Object.is` βλέπει διαφορετική τιμή, οπότε το effect τρέχει και τυπώνει το σωστό count.

Είναι ο ίδιος κανόνας που δείχνει το [άρθρο για τις τιμές](/dump/blog/values-references-and-identity/#signals-compare-values-with-objectis) για την Angular. Όταν δίνεις σε ένα signal νέα τιμή, ειδοποιείται ο κώδικας που το διαβάζει. Όταν αλλάζεις ένα αντικείμενο μέσα του, δεν ειδοποιείται.

## Εξαρτήσεις που αλλάζουν από τρέξιμο σε τρέξιμο {#dependencies-that-change-between-runs}

Ένα effect δεν διαβάζει πάντα τα ίδια signals. Αυτό εδώ κρύβει το count πίσω από έναν διακόπτη:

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

Η τελευταία γραμμή τυπώνει `Count hidden` δεύτερη φορά. Να γιατί:

1. Το πρώτο τρέξιμο διάβασε και το `showCount` και το `tasks`, οπότε και τα δύο signals πρόσθεσαν το effect στους subscribers τους.
2. Το δεύτερο τρέξιμο διάβασε μόνο το `showCount`, επειδή το `if` παρέλειψε το κομμάτι που διαβάζει το `tasks`.
3. Το `tasks` είχε ακόμα το effect στους subscribers του από το πρώτο τρέξιμο. Τίποτα δεν το αφαίρεσε ποτέ.

Έτσι το effect τρέχει κάθε φορά που αλλάζει το `tasks`, αν και το αποτέλεσμά του δεν εξαρτάται πια από το `tasks`. Σε αυτό το παράδειγμα κοστίζει ένα παραπάνω log. Με μια αργή συνάρτηση ή πολλά effects, είναι χαμένη δουλειά σε κάθε εγγραφή.

Η διόρθωση είναι να ξεχνάς τις παλιές εξαρτήσεις πριν από κάθε τρέξιμο και να αφήνεις το τρέξιμο να καταγράψει τις τρέχουσες. Για να αφαιρέσει τον εαυτό του, το effect πρέπει να ξέρει σε ποια signals έχει κάνει subscribe. Έτσι κάθε ανάγνωση λέει επίσης στο effect για το σύνολο `subscribers` του signal. Αντικατάστησε το `read` στο `signal` με αυτή την εκδοχή:

```js
function read() {
  if (currentEffect !== null) {
    subscribers.add(currentEffect);
    currentEffect.dependencies.add(subscribers);
  }
  return value;
}
```

Πριν τρέξει τη συνάρτησή σου, το effect αφαιρεί τον εαυτό του από κάθε σύνολο όπου βρίσκεται και αδειάζει τη λίστα του:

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

Τι να προσέξεις:

- Το `dependencies` κρατά τα σύνολα `subscribers` των signals που διάβασε το τελευταίο τρέξιμο. Όταν το effect αφαιρεί τον εαυτό του από καθένα, κάνει unsubscribe.
- Μετά τον καθαρισμό, το τρέξιμο διαβάζει signals όπως πριν, οπότε οι νέες εξαρτήσεις καταγράφονται από την αρχή.
- Τα `try` και `finally` καθαρίζουν το `currentEffect` ακόμα κι αν η συνάρτησή σου πετάξει σφάλμα. Χωρίς αυτά, ένα effect που απέτυχε θα έμενε το τρέχον. Τότε κάθε επόμενη ανάγνωση οπουδήποτε στο πρόγραμμα θα το έκανε subscribe.

### Αλλαγή ενός Set ενώ το διατρέχεις {#changing-a-set-while-looping-over-it}

Με αυτή την αλλαγή, το `set` μπορεί να μπει σε ατέρμονο βρόχο. Ένας βρόχος `for...of` πάνω σε ένα `Set` επισκέπτεται στοιχεία που προστίθενται κατά τη διάρκεια του βρόχου, μαζί και ένα στοιχείο που αφαιρέθηκε και ξαναμπήκε. Αυτό ακριβώς κάνει ένα effect που τρέχει στο σύνολο `subscribers`: σβήνει τον εαυτό του και μετά η ανάγνωση τον ξαναπροσθέτει. Αυτός ο βρόχος δείχνει το ίδιο με ένα string και σταματά μόνος του μετά από πέντε γύρους:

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

Χωρίς το `break`, δεν τελειώνει ποτέ. Μέσα στο `set`, θα έτρεχε το effect ξανά και ξανά. Η διόρθωση είναι να διατρέχει το `set` ένα αντίγραφο, ώστε οι αλλαγές στο πραγματικό σύνολο να μην επηρεάζουν τον βρόχο:

```js
for (const subscriber of [...subscribers]) {
  subscriber.run();
}
```

Με τις τρεις αλλαγές στη θέση τους, το παράδειγμα με τον διακόπτη τυπώνει `1 left` και `Count hidden`. Η γραμμή `tasks.update(...)` δεν τυπώνει τίποτα. Πρόσθεσε αυτές τις δύο γραμμές στο τέλος. Το effect ξαναπιάνει το `tasks` μόλις το διαβάσει:

```js
showCount.set(true); // 2 left

tasks.update((list) => [...list, { title: "Ship it", done: false }]); // 3 left
```

<details>
<summary>Ολόκληρα τα <code>signal</code> και <code>effect</code></summary>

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

## Πώς το κάνει η Angular {#how-angular-does-the-same-thing}

Τα signals της Angular ζουν στα signal primitives του `@angular/core`. Τα ονόματα διαφέρουν, αλλά ο σχεδιασμός είναι αυτός που μόλις έφτιαξες. Η Angular λέει ένα signal **producer**, επειδή παράγει τιμές. Λέει **consumer** οτιδήποτε διαβάζει signals και πρέπει να μαθαίνει για αλλαγές. Τα effects και τα templates των components είναι και τα δύο consumers.

| Αυτό το άρθρο | Angular 22.3.2 |
| --- | --- |
| `currentEffect` | ο ενεργός consumer, που ορίζεται με το `setActiveConsumer` |
| `subscribers.add(currentEffect)` στην ανάγνωση | `producerAccessed`, που συνδέει τον producer με τον ενεργό consumer |
| το ξέχασμα των παλιών εξαρτήσεων πριν από ένα τρέξιμο | `finalizeConsumerAfterComputation`, που αφαιρεί τις συνδέσεις που το τρέξιμο δεν ξαναδιάβασε |
| `Object.is` στο `set` | `defaultEquals`, που είναι το `Object.is`, και ελέγχεται στο `signalSetFn` |

Η Angular αφαιρεί τις παλιές εξαρτήσεις μετά το τρέξιμο αντί για πριν. Όταν ένα τρέξιμο διαβάζει τα ίδια signals με την ίδια σειρά όπως την προηγούμενη φορά, η Angular ξαναχρησιμοποιεί τις υπάρχουσες συνδέσεις αντί να τις αφαιρέσει και να τις ξαναπροσθέσει. Μετά το τρέξιμο, αφαιρεί τις συνδέσεις που το τρέξιμο δεν έφτασε. Το αποτέλεσμα είναι το ίδιο με αυτό το άρθρο: μετά από κάθε τρέξιμο, ο consumer εξαρτάται μόνο από ό,τι διάβασε εκείνο το τρέξιμο.

Υπάρχουν τρεις διαφορές που αξίζει να ξέρεις:

- **Η Angular προγραμματίζει τα effects αντί να τα τρέχει επιτόπου.** Μια εγγραφή σημαδεύει το effect ως dirty, που σημαίνει ότι πρέπει να ξανατρέξει. Η εγγραφή λέει επίσης στην Angular ότι υπάρχει δουλειά. Το effect τρέχει αργότερα, κατά το [change detection](/dump/blog/angular-change-detection/). Τα root effects, που δημιουργούνται έξω από κάθε component, όπως σε ένα service, τρέχουν πριν ελεγχθεί οποιοδήποτε component. Τα effects ενός component τρέχουν πριν ελεγχθεί το δικό τους component. Έτσι δύο εγγραφές στη σειρά τρέχουν ένα effect της Angular μία φορά, όχι δύο.
- **Η Angular δεν τρέχει τίποτα ενώ ειδοποιεί.** Σε αυτό το άρθρο, το `set` καλεί το `run` μέσα στον βρόχο του, οπότε τα effects τρέχουν στη μέση της εγγραφής. Το πέρασμα ειδοποίησης της Angular μόνο σημαδεύει consumers ως dirty. Αν διαβάσεις ένα signal κατά τη διάρκεια αυτού του περάσματος, πετιέται σφάλμα.
- **Κάθε signal της Angular κρατά έναν αριθμό έκδοσης.** Μια εγγραφή που αλλάζει την τιμή τον αυξάνει. Ένας consumer θυμάται την έκδοση που διάβασε τελευταία. Έτσι η Angular μπορεί να ελέγξει αν κάτι άλλαξε πραγματικά πριν ξανατρέξει δουλειά.

## Τι έφτιαξες {#what-you-built}

Το effect ενημερωνόταν χωρίς καμία λίστα εξαρτήσεων, επειδή την εγγραφή στη λίστα την έκανε η ανάγνωση. Όσο τρέχει ένα effect, είναι το τρέχον effect. Κάθε signal που διαβάζει το βλέπει και το προσθέτει στους subscribers του. Μια μεταγενέστερη εγγραφή τρέχει ακριβώς αυτούς τους subscribers. Όταν το effect αφαιρεί τον εαυτό του από τους subscribers των παλιών του signals πριν από κάθε τρέξιμο, αυτά τα σύνολα μένουν σωστά ακόμα κι όταν διαβάζει διαφορετικά signals σε διαφορετικά τρεξίματα.

Έλεγξε τον εαυτό σου:

1. Ένα callback του `setTimeout` διαβάζει το `tasks()`. Ένα μεταγενέστερο `tasks.set(...)` τρέχει αυτό το callback;
2. Ένα effect τυπώνει το count που απομένει. Μετά τρέχει το `tasks()[0].done = false`. Τυπώνει ξανά το effect;
3. Ένα effect διαβάζει το `showCount` και, μόνο όσο αυτό είναι `true`, το `tasks`. Μετά το `showCount.set(false)`, μια εγγραφή στο `tasks` τρέχει το effect;

Απαντήσεις:

1. Όχι. Όταν τρέχει το callback, το `currentEffect` είναι `null`, οπότε η ανάγνωση δεν κάνει subscribe τίποτα. Μόνο αναγνώσεις κατά το τρέξιμο ενός effect κάνουν subscribe.
2. Όχι. Ο κώδικας αλλάζει ένα αντικείμενο μέσα στον πίνακα χωρίς να καλέσει το `set`, οπότε το signal ποτέ δεν συγκρίνει ούτε ειδοποιεί. Αντικατάστησε καλύτερα τον πίνακα με `update`.
3. Όχι. Το τρέξιμο μετά το `showCount.set(false)` ξεκίνησε αφαιρώντας το effect από τους subscribers κάθε signal. Μετά διάβασε μόνο το `showCount`, οπότε το `tasks` δεν έχει πια το effect στους subscribers του.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Angular: signals](https://angular.dev/guide/signals)
- [Angular: τα effects και πότε τρέχουν](https://angular.dev/guide/signals/effect)
- [Κώδικας της Angular: ο γράφος των signals, με τα `producerAccessed` και `finalizeConsumerAfterComputation`](https://github.com/angular/angular/blob/v22.3.2/packages/core/primitives/signals/src/graph.ts)
- [Κώδικας της Angular: `signalSetFn`](https://github.com/angular/angular/blob/v22.3.2/packages/core/primitives/signals/src/signal.ts)
- [MDN: `Set`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Set)
- [MDN: `Object.is()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/is)
- [MDN: closures](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures)
