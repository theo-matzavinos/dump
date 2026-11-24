---
title: "Τι αλλάζει πραγματικά όταν αλλάζεις μια μεταβλητή;"
description: "Ακολούθησε μια εργασία μέσα από ανάθεση, επιτόπια αλλαγή, αντιγραφή και callbacks για να καταλάβεις ποιες τιμές είναι ανεξάρτητες και ποια αντικείμενα μοιράζονται ακόμα."
pubDate: "2026-10-02T10:00:00Z"
updatedDate: "2026-11-24"
tags:
  - javascript
  - typescript
  - angular
audience:
  - frontend
---

Πατάς μια εργασία σε μια λίστα για να την επιλέξεις. Ανοίγει ένα πλαϊνό πάνελ. Αλλάζεις εκεί τον τίτλο της εργασίας. Μετά πατάς «Ακύρωση». Η λίστα δείχνει ήδη τον νέο τίτλο, αν και δεν αποθήκευσες ποτέ τίποτα.

Η επιλογή της εργασίας δεν έφτιαξε αντίγραφο. Η λίστα και το πάνελ κρατούσαν όλη την ώρα το ίδιο αντικείμενο, οπότε μια αλλαγή μέσα από το ένα ήταν αλλαγή και για τα δύο. Αυτό το άρθρο σε μαθαίνει να ξεχωρίζεις αυτές τις περιπτώσεις: πότε μια μεταβλητή σου δίνει το δικό σου αντίγραφο από κάτι, και πότε σου δίνει πρόσβαση σε κάτι που χρησιμοποιεί και άλλος κώδικας.

Για να ακολουθήσεις, θα χρειαστείς βασική JavaScript:

- μεταβλητές
- αντικείμενα
- συναρτήσεις

Τα παραδείγματα χρησιμοποιούν τα δεδομένα εργασιών πίσω από τη φόρμα εργασιών του άρθρου [HTML, DOM και events](/dump/blog/html-dom-and-events/). Δεν υπάρχει όμως νέα σελίδα να φτιάξεις. Η τελευταία ενότητα συνδέει τους ίδιους κανόνες με τα signals και τα inputs των components της Angular, με Angular 22.2.

Για να δοκιμάσεις ένα παράδειγμα JavaScript:

1. Άνοιξε τα εργαλεία για προγραμματιστές του browser σου.
2. Διάλεξε **Console**.
3. Επικόλλησε το κομμάτι κώδικα.
4. Τρέξ' το.

Φόρτωσε ξανά τη σελίδα ανάμεσα στα παραδείγματα, ώστε το καθένα να ξεκινά από την αρχή. Το `console.log(...)` τυπώνει τις τιμές που του δίνεις. Τα σχόλια που ξεκινούν με `//` δείχνουν τι πρέπει να δεις. Τα παραδείγματα της ενότητας για την Angular είναι αντίθετα TypeScript για ένα project Angular. Εκείνη η ενότητα λέει πώς τα τρέχεις.

## Περιεχόμενα {#contents}

1. [Ξεχώρισε το όνομα από την τιμή](#separate-the-name-from-the-value)
2. [Μετά την ανάθεση, δύο μεταβλητές οδηγούν στο ίδιο αντικείμενο](#assigning-an-object-shares-it)
3. [Ακολούθησε την τιμή μέσα από μια κλήση συνάρτησης](#follow-the-value-through-a-function-call)
4. [Σύγκρινε αντικείμενα με βάση την ταυτότητα ή το περιεχόμενο](#compare-objects-by-identity-or-by-contents)
5. [Ένα shallow copy μοιράζεται ακόμα τα εσωτερικά αντικείμενα](#a-shallow-copy-still-shares-nested-objects)
6. [Οι συναρτήσεις διαβάζουν τις μεταβλητές όταν τρέχουν](#functions-read-variables-when-they-run)
7. [Σύνδεσε το μοντέλο με την Angular](#connect-the-model-to-angular)
8. [Πίσω στο κουμπί «Ακύρωση»](#back-to-the-cancel-button)

## Ξεχώρισε το όνομα από την τιμή {#separate-the-name-from-the-value}

Μια μεταβλητή είναι ένα όνομα που η JavaScript συνδέει με μια τιμή. Αυτή η σύνδεση λέγεται **binding**.

```js
let title = "Read the DOM article";
console.log(title); // Read the DOM article

title = "Read the CSS article";
console.log(title); // Read the CSS article
```

Το `let` δημιουργεί ένα binding στο οποίο μπορείς αργότερα να αναθέσεις άλλη τιμή. Η δεύτερη ανάθεση αλλάζει ποιο string σου δίνει το `title`. Το πρώτο string υπάρχει ακόμα, αμετάβλητο. Απλώς το `title` δεν οδηγεί πια σε αυτό.

### Κάποιες τιμές δεν αλλάζουν επιτόπου {#some-values-cant-be-edited-in-place}

Αυτές είναι **primitive τιμές** (primitive values):

- οι αριθμοί
- τα strings
- τα booleans `true` και `false`

Οι primitive τιμές είναι αμετάβλητες (immutable): από τη στιγμή που υπάρχει μία, το περιεχόμενό της δεν αλλάζει ποτέ.

Για παράδειγμα, όταν ζητάς από ένα string μια εκδοχή με κεφαλαία, παίρνεις ένα δεύτερο string:

```js
const title = "read the dom article";
const uppercaseTitle = title.toUpperCase();

console.log(title); // read the dom article
console.log(uppercaseTitle); // READ THE DOM ARTICLE
```

Το `toUpperCase()` επιστρέφει νέο κείμενο και αφήνει το αρχικό ανέγγιχτο. Μπορείς να κρατήσεις το αποτέλεσμα σε άλλη μεταβλητή, όπως εδώ, ή να το αναθέσεις σε μια μεταβλητή που δηλώθηκε με `let`.

Τα αντικείμενα δουλεύουν αλλιώς. Ένα αντικείμενο κρατά **ιδιότητες** (properties) με ονόματα. Αυτές μπορείς να τις αλλάξεις. Τα άγκιστρα παρακάτω δημιουργούν ένα αντικείμενο. Το `title` είναι όνομα ιδιότητας. Το string μετά την άνω και κάτω τελεία είναι η τιμή της.

### Τι προστατεύει το const {#what-const-protects}

```js
const task = { title: "Read the DOM article" };

task.title = "Read the CSS article";
console.log(task.title); // Read the CSS article
```

Η τελεία στο `task.title` διαλέγει την ιδιότητα `title` του αντικειμένου. Η ανάθεση αλλάζει αυτή την ιδιότητα. Η μεταβλητή `task` οδηγεί ακόμα στο ίδιο αντικείμενο, οπότε το `const` το επιτρέπει.

Το να δώσεις στη μεταβλητή άλλη τιμή είναι διαφορετική λειτουργία. Αυτό το παράδειγμα αποτυγχάνει επίτηδες:

```js
const task = { title: "Read the DOM article" };

task = { title: "Read the CSS article" }; // TypeError: cannot reassign const
```

Άρα το `const` δεν σε αφήνει να δώσεις άλλη τιμή στη μεταβλητή. Μόνο αυτό κάνει. Οι ιδιότητες του αντικειμένου μένουν επεξεργάσιμες.

Και οι πίνακες είναι αντικείμενα. Ένας πίνακας κρατά τιμές σε αριθμημένες θέσεις. Μπορείς:

- να αλλάξεις την τιμή σε μια θέση
- να προσθέσεις στοιχεία
- να αφαιρέσεις στοιχεία

## Μετά την ανάθεση, δύο μεταβλητές οδηγούν στο ίδιο αντικείμενο {#assigning-an-object-shares-it}

Ξεκίνα με αριθμούς:

```js
let count = 1;
let savedCount = count;

count = 2;

console.log(count); // 2
console.log(savedCount); // 1
```

Όταν όρισες το `savedCount`, πήρε την τιμή `1`. Δεν συνεχίζει να παρακολουθεί το `count`, οπότε όταν δίνεις αργότερα την τιμή `2` στο `count`, το `savedCount` μένει `1`.

Τώρα κάνε το ίδιο με ένα αντικείμενο:

```js
const task = { title: "Read the DOM article" };
const selectedTask = task;

selectedTask.title = "Read the CSS article";

console.log(task.title); // Read the CSS article
console.log(selectedTask.title); // Read the CSS article
```

Η ανάθεση δεν δημιούργησε δεύτερη εργασία. Και οι δύο μεταβλητές σου δίνουν πρόσβαση στο ίδιο αντικείμενο.

Πριν από την αλλαγή:

```text
task ──────────┐
               ├──→ object A { title: "Read the DOM article" }
selectedTask ──┘
```

Μετά την αλλαγή:

```text
task ──────────┐
               ├──→ object A { title: "Read the CSS article" }
selectedTask ──┘
```

Η αλλαγή ενός υπάρχοντος αντικειμένου λέγεται **mutation**. Υπάρχει ένα αντικείμενο πριν από το mutation και το ίδιο αντικείμενο μετά από αυτό, οπότε όταν διαβάζεις τον τίτλο μέσα από οποιαδήποτε από τις δύο μεταβλητές, βλέπεις την αλλαγή. Αυτό ακριβώς έγινε με το πλαϊνό πάνελ στην αρχή.

Αυτή η σχέση λέγεται **κοινή αναφορά** (shared reference): δύο τιμές που οδηγούν στο ίδιο αντικείμενο. Τα βέλη δείχνουν αυτή τη σχέση, όχι το πώς ο browser οργανώνει τα πράγματα στη μνήμη.

Πρόσεξε ότι το `selectedTask` οδηγεί στο αντικείμενο, όχι στη μεταβλητή `task`. Αυτή η διαφορά μετράει μόλις δώσεις νέα τιμή σε μία από τις δύο μεταβλητές.

### Μια νέα τιμή αλλάζει μόνο μία μεταβλητή {#reassigning-changes-only-one-variable}

Σύγκρινε το mutation με την αντικατάσταση της επιλογής:

```js
const task = { title: "Read the DOM article" };
let selectedTask = task;

selectedTask = { title: "Write the values article" };

console.log(task.title); // Read the DOM article
console.log(selectedTask.title); // Write the values article
```

Αυτή τη φορά ο κώδικας δημιούργησε ένα δεύτερο αντικείμενο και το ανέθεσε στο `selectedTask`:

```text
task ───────────→ object A { title: "Read the DOM article" }

selectedTask ───→ object B { title: "Write the values article" }
```

Μόνο το `selectedTask` άλλαξε το πού οδηγεί. Το `task` οδηγεί ακόμα στο αντικείμενο A. Το αντικείμενο A δεν άλλαξε.

**Η ανάθεση αντιγράφει την τιμή. Για ένα αντικείμενο, αυτή η τιμή είναι πρόσβαση στο ίδιο αντικείμενο.** Δεύτερο αντικείμενο παίρνεις μόνο όταν κάποιος κώδικας δημιουργήσει ένα.

## Ακολούθησε την τιμή μέσα από μια κλήση συνάρτησης {#follow-the-value-through-a-function-call}

Μια κλήση συνάρτησης δουλεύει με τον ίδιο τρόπο. Η τιμή που περνάς είναι ένα **όρισμα** (argument). Το όνομα που χρησιμοποιεί η συνάρτηση γι' αυτή είναι μια **παράμετρος** (parameter).

### Μια παράμετρος μπορεί να φτάσει στο αντικείμενο του καλούντα {#a-parameter-can-reach-the-callers-object}

```js
function completeTask(taskToComplete) {
  taskToComplete.done = true;
}

const task = { id: 1, done: false };
completeTask(task);

console.log(task.done); // true
```

Ακολούθησε την κλήση βήμα βήμα:

1. Η JavaScript αποτιμά το `task` για να πάρει την τρέχουσα τιμή του.
2. Δίνει αυτή την τιμή στην παράμετρο της συνάρτησης, το `taskToComplete`.
3. Και τα δύο ονόματα οδηγούν τώρα στο ίδιο αντικείμενο.
4. Η συνάρτηση αναθέτει `true` στην ιδιότητα `done` αυτού του αντικειμένου.
5. Μετά την κλήση, η ανάγνωση του `task.done` δείχνει την αλλαγμένη ιδιότητα.

Κατά τη διάρκεια της κλήσης, η σχέση είναι:

```text
caller's task ───────────────┐
                             ├──→ object A { id: 1, done: true }
parameter taskToComplete ───┘
```

Η συνάρτηση δεν άγγιξε ποτέ τη μεταβλητή του καλούντα. Άλλαξε το αντικείμενο στο οποίο οδηγούν και τα δύο ονόματα.

### Η ανάθεση στην παράμετρο αλλάζει μόνο τη δική της τιμή {#reassigning-a-parameter-stays-inside-the-function}

```js
function replaceTask(taskToReplace) {
  taskToReplace = { id: 2, done: true };
  console.log(taskToReplace.id); // 2
}

const task = { id: 1, done: false };
replaceTask(task);

console.log(task.id); // 1
console.log(task.done); // false
```

Το `taskToReplace` είναι το δικό binding της συνάρτησης. Όταν του αναθέτεις άλλο αντικείμενο, αλλάζει μόνο αυτό το binding:

```text
caller's task ──────────────→ object A { id: 1, done: false }

parameter taskToReplace ────→ object B { id: 2, done: true }
```

Ίσως έχεις ακούσει ότι η JavaScript περνά τα αντικείμενα «by reference». Πιο ακριβές είναι ότι **η JavaScript περνά κάθε όρισμα by value**, μαζί και τα αντικείμενα. Η παράμετρος παίρνει ένα αντίγραφο της τιμής. Για ένα αντικείμενο, αυτή η τιμή οδηγεί στο αντικείμενο του καλούντα, οπότε η συνάρτηση μπορεί να το αλλάξει. Αν όμως μέσα στη συνάρτηση δώσεις στην παράμετρο ένα νέο αντικείμενο, μόνο η παράμετρος οδηγεί πλέον σε αυτό.

### Επίστρεψε καλύτερα μια αντικατάσταση {#return-a-replacement-instead}

Αν μια συνάρτηση πρέπει να φτιάξει νέα εργασία, ας την επιστρέψει, και ο κώδικας που την κάλεσε ας αποθηκεύσει το αποτέλεσμα σε μεταβλητή:

```js
function makeCompletedTask(taskToRead) {
  return { id: taskToRead.id, done: true };
}

let task = { id: 1, done: false };
task = makeCompletedTask(task);

console.log(task.id); // 1
console.log(task.done); // true
```

Το `return` δίνει πίσω το νέο αντικείμενο ως αποτέλεσμα της κλήσης. Η ανάθεση έξω από τη συνάρτηση αντικαθιστά την τιμή του καλούντα.

Και τα δύο στυλ είναι εντάξει. Το bug είναι η έκπληξη. Αν μια συνάρτηση αλλάζει το αντικείμενο που της δίνεις, το όνομά της πρέπει να το λέει, όπως το `completeTask(task)`. Αν επιστρέφει νέο αντικείμενο, όπως το `makeCompletedTask(task)`, ο καλών πρέπει να χρησιμοποιήσει το αποτέλεσμα.

## Σύγκρινε αντικείμενα με βάση την ταυτότητα ή το περιεχόμενο {#compare-objects-by-identity-or-by-contents}

Δύο αντικείμενα μπορεί να μοιάζουν ίδια και να είναι παρόλα αυτά δύο ξεχωριστά αντικείμενα:

```js
const task = { id: 1, title: "Read the DOM article" };
const selectedTask = task;
const fetchedTask = { id: 1, title: "Read the DOM article" };

console.log(task === selectedTask); // true
console.log(task === fetchedTask); // false
console.log(task.id === fetchedTask.id); // true
console.log(task.title === fetchedTask.title); // true
```

Το `===` είναι ο τελεστής αυστηρής ισότητας της JavaScript. Για δύο αντικείμενα, ρωτά αν και οι δύο τιμές οδηγούν στο **ίδιο αντικείμενο**. Δεν κοιτάζει τις ιδιότητές τους.

Κάθε έκφραση `{ ... }` δημιουργεί το δικό της αντικείμενο. Το `selectedTask = task` δεν δημιούργησε κανένα:

```text
task ──────────┐
               ├──→ object A { id: 1, title: "Read the DOM article" }
selectedTask ──┘

fetchedTask ───────→ object B { id: 1, title: "Read the DOM article" }
```

Άρα υπάρχουν τρεις διαφορετικές ερωτήσεις που μπορεί να κάνεις:

- **Είναι το ίδιο αντικείμενο;** Αυτό απαντά το `===`. Εδώ, το `task === fetchedTask` είναι false.
- **Είναι η ίδια εργασία μέσα στην εφαρμογή;** Αν οι εργασίες ξεχωρίζουν με το `id`, οι ίδιες τιμές `id` λένε ναι.
- **Ταιριάζει το περιεχόμενο;** Σύγκρινε τα πεδία που σε ενδιαφέρουν. Εδώ, ταιριάζουν και τα δύο πεδία. Μια πραγματική σύγκριση πρέπει να αποφασίσει ποια πεδία μετράνε και πώς συγκρίνονται τα εσωτερικά αντικείμενα.

Μια εργασία που μόλις φορτώθηκε από έναν server μπορεί να είναι η ίδια εργασία μέσα στην εφαρμογή χωρίς να είναι το ίδιο αντικείμενο της JavaScript. Ένα ίδιο `id` δεν κάνει το `===` true.

## Ένα shallow copy μοιράζεται ακόμα τα εσωτερικά αντικείμενα {#a-shallow-copy-still-shares-nested-objects}

Ας πούμε ότι μια εργασία έχει έναν ιδιοκτήτη (owner). Θέλεις ένα πρόχειρό της για να το επεξεργαστείς. Η σύνταξη `{ ...task }` λέγεται **object spread**: δημιουργεί ένα νέο αντικείμενο και αντιγράφει μέσα του κάθε ιδιότητα του `task`.

```js
const task = {
  id: 1,
  title: "Read the DOM article",
  owner: { name: "Alex" },
};

const draft = { ...task };

console.log(task === draft); // false
console.log(task.owner === draft.owner); // true

draft.owner.name = "Sam";

console.log(task.owner.name); // Sam
console.log(draft.owner.name); // Sam
```

Το πρόχειρο είναι νέο αντικείμενο. Η τιμή όμως που αντέγραψε για το `owner` δίνει πρόσβαση στο ίδιο αντικείμενο του ιδιοκτήτη:

```text
task  ───→ object A ── owner ──┐
                              ├──→ owner object { name: "Alex" }
draft ───→ object B ── owner ──┘
```

Αυτό είναι ένα **shallow copy** (ρηχό αντίγραφο): το εξωτερικό αντικείμενο είναι νέο, αλλά το αρχικό και το αντίγραφο οδηγούν ακόμα στα ίδια εσωτερικά αντικείμενα.

Άρα όταν ορίζεις το `draft.title`, αλλάζεις μια ιδιότητα στο αντικείμενο B. Η αρχική εργασία κρατά τον τίτλο της. Όταν ορίζεις το `draft.owner.name`, ακολουθείς την τιμή `owner`, που είναι κοινή, και αλλάζεις το ένα αντικείμενο του ιδιοκτήτη στο οποίο οδηγούν και οι δύο εργασίες.

### Ένας νέος πίνακας μπορεί να περιέχει ακόμα τα αρχικά αντικείμενα εργασιών {#a-new-array-can-still-contain-the-original-task-objects}

Το array spread, `[...tasks]`, δημιουργεί νέο πίνακα με τις ίδιες τιμές. Αν μια τιμή οδηγεί σε αντικείμενο, και οι δύο πίνακες οδηγούν στο ίδιο αντικείμενο:

```js
const task = { id: 1, done: false };
const tasks = [task];
const copiedTasks = [...tasks];

copiedTasks[0].done = true;

console.log(tasks === copiedTasks); // false
console.log(tasks[0] === copiedTasks[0]); // true
console.log(tasks[0].done); // true

copiedTasks.push({ id: 2, done: false });

console.log(tasks.length); // 1
console.log(copiedTasks.length); // 2
```

Οι αγκύλες δημιουργούν έναν πίνακα. Το παράδειγμα χρησιμοποιεί επίσης:

- το `[0]`, που διαβάζει το πρώτο στοιχείο του πίνακα
- το `push(...)`, που προσθέτει ένα στοιχείο στο τέλος
- το `length`, το πλήθος των στοιχείων

Οι δύο πίνακες είναι ξεχωριστά αντικείμενα, οπότε όταν κάνεις push στον έναν, ο άλλος μένει με ένα στοιχείο. Τα πρώτα τους στοιχεία όμως είναι το ίδιο αντικείμενο εργασίας, οπότε μια αλλαγή σε αυτή την εργασία φαίνεται μέσα από τους δύο πίνακες. Η αντιγραφή ενός πίνακα αντιγράφει τη λίστα των τιμών του. Δεν αντιγράφει τα αντικείμενα στα οποία οδηγούν αυτές οι τιμές.

### Αντίγραψε τη διαδρομή που πρέπει να είναι ανεξάρτητη {#copy-the-path-that-must-be-independent}

Αν η αλλαγή του ονόματος του ιδιοκτήτη πρέπει να αφήσει ανέγγιχτη την αρχική εργασία, δημιούργησε νέο αντικείμενο για την εργασία και νέο αντικείμενο για τον ιδιοκτήτη:

```js
const task = {
  id: 1,
  title: "Read the DOM article",
  owner: { name: "Alex" },
  labels: ["frontend"],
};

const draft = {
  ...task,
  owner: { ...task.owner, name: "Sam" },
};

console.log(task.owner.name); // Alex
console.log(draft.owner.name); // Sam
console.log(task === draft); // false
console.log(task.owner === draft.owner); // false
console.log(task.labels === draft.labels); // true
```

Διάβασε την κατασκευή από μέσα προς τα έξω:

1. Το `{ ...task.owner, name: "Sam" }` δημιουργεί νέο αντικείμενο για τον ιδιοκτήτη. Το `name` μετά το spread αντικαθιστά την τιμή που αντιγράφηκε.
2. Το `{ ...task, owner: ... }` δημιουργεί νέο αντικείμενο εργασίας. Το `owner` μετά το spread αντικαθιστά την τιμή που αντιγράφηκε για αυτή την ιδιότητα.
3. Η αρχική εργασία οδηγεί ακόμα στο αρχικό αντικείμενο του ιδιοκτήτη.

```text
task  ───→ object A ── owner ───→ owner A { name: "Alex" }
draft ───→ object B ── owner ───→ owner B { name: "Sam" }

object A ── labels ──┐
                     ├──→ one labels array ["frontend"]
object B ── labels ──┘
```

Αυτή η κατασκευή αντέγραψε μόνο τη διαδρομή ως την ιδιότητα που αλλάζει. Το `labels` είναι ακόμα κοινό. Αν το πρόχειρο πρέπει να επιτρέπει και αλλαγές στις ετικέτες, χρειάζεται δικό του αντίγραφο και αυτός ο πίνακας.

Το μοίρασμα δεν είναι πρόβλημα από μόνο του. Κοινά δεδομένα που δεν αλλάζει κανείς είναι εντάξει. Γλιτώνουν αντιγραφές. Το bug είναι ένα επεξεργάσιμο πρόχειρο που τελικά μοιράζεται κάτι με την αποθηκευμένη εργασία.

### Τι προστατεύουν τα const, readonly και Object.freeze {#what-const-readonly-and-objectfreeze-protect}

Ίσως ελπίζεις ότι κάποια από αυτές τις λέξεις-κλειδιά θα σταματούσε τις κατά λάθος αλλαγές. Η καθεμιά προστατεύει λιγότερα από όσα υπονοεί το όνομά της:

- **Το `const`** δεν σε αφήνει να δώσεις άλλη τιμή στη μεταβλητή. Οι ιδιότητες του αντικειμένου μένουν επεξεργάσιμες.
- **Το `readonly` της TypeScript**, όπως στο `readonly owner: Owner`, κάνει τον type checker να απορρίπτει κώδικα που δίνει νέα τιμή σε αυτή την ιδιότητα. Είναι μόνο έλεγχος κατά τη μεταγλώττιση. Η JavaScript που τρέχει δεν έχει κανένα κλείδωμα. Το `task.owner.name` μπορεί ακόμα να αλλάξει.
- **Το `Object.freeze(task)`** μπλοκάρει τις αλλαγές στις ιδιότητες της ίδιας της εργασίας όσο τρέχει ο κώδικας. Οι αναθέσεις αγνοούνται, ή πετούν σφάλμα σε κώδικα με strict mode, όπως τα modules. Το `Object.freeze` όμως είναι ρηχό, οπότε το `task.owner` είναι ξεχωριστό αντικείμενο και μένει επεξεργάσιμο.
- **Το spread** σου δίνει νέο αντικείμενο, σε βάθος ενός επιπέδου.

Κανένα από αυτά δεν φτάνει αυτόματα στα εσωτερικά αντικείμενα. Αν μια αλλαγή πρέπει να μείνει απομονωμένη, αντίγραψε τη διαδρομή ως αυτή.

## Οι συναρτήσεις διαβάζουν τις μεταβλητές όταν τρέχουν {#functions-read-variables-when-they-run}

Μια συνάρτηση μπορεί να χρησιμοποιεί μεταβλητές από τον κώδικα γύρω από το σημείο όπου γράφτηκε. Τις διαβάζει όταν τρέχει, όχι όταν δημιουργείται.

### Διάβασε την επιλογή όταν τρέχει η συνάρτηση {#read-the-selection-when-the-function-runs}

Η παρακάτω συνάρτηση είναι μια **arrow function**, ένας σύντομος τρόπος να γράψεις συνάρτηση. Το `() => { ... }` δημιουργεί μια συνάρτηση χωρίς παραμέτρους. Το `return` δίνει πίσω το αποτέλεσμά της όταν καλείται.

```js
let selectedTask = { title: "Read the DOM article" };

const readSelectedTitle = () => {
  return selectedTask.title;
};

console.log(readSelectedTitle()); // Read the DOM article

selectedTask = { title: "Read the CSS article" };

console.log(readSelectedTitle()); // Read the CSS article
```

Υπάρχουν δύο ξεχωριστές στιγμές:

1. Όταν δημιουργείται η συνάρτηση, αποκτά πρόσβαση στη μεταβλητή `selectedTask` από τον κώδικα γύρω από τον ορισμό της.
2. Η κλήση της συνάρτησης τρέχει το σώμα της. Η κλήση διαβάζει την τρέχουσα τιμή αυτής της μεταβλητής και μετά τον τίτλο εκείνου του αντικειμένου.

Το `selectedTask` πήρε νέα τιμή ανάμεσα στις κλήσεις, οπότε η δεύτερη κλήση φτάνει στο νέο αντικείμενο.

Το **scope** είναι το μέρος του κώδικα όπου μπορείς να χρησιμοποιήσεις ένα όνομα. Η JavaScript αποφασίζει σε ποια μεταβλητή αναφέρεται ένα όνομα από το σημείο όπου γράφτηκε η συνάρτηση, όχι από το ποιος την καλεί. Αυτός ο κανόνας λέγεται **lexical scope**. Μια συνάρτηση που κρατά πρόσβαση στις μεταβλητές γύρω από το σημείο όπου γράφτηκε λέγεται **closure**.

Ένα **callback** είναι μια συνάρτηση που δίνεις σε άλλο κώδικα για να την καλέσει αργότερα, όπως ένας event listener. Αν περάσεις το `readSelectedTitle` ως callback, δεν αλλάζει τίποτα. Η συνάρτηση διαβάζει ακόμα το `selectedTask` όταν τρέχει το σώμα της, όποτε κι αν γίνει αυτό. Αυτά τα παραδείγματα καλούν τις συναρτήσεις απευθείας, ώστε η σειρά να ακολουθείται εύκολα.

### Κράτα επίτηδες μια συγκεκριμένη εργασία {#save-a-particular-task-on-purpose}

Μερικές φορές χρειάζεσαι το αντίθετο: μια λειτουργία που ξεκίνησε για την εργασία A πρέπει να συνεχίσει να χρησιμοποιεί την εργασία A, ακόμα κι αφού αλλάξει η επιλογή.

```js
const firstTask = { title: "Read the DOM article" };
const secondTask = { title: "Read the CSS article" };
let selectedTask = firstTask;

const taskForLater = selectedTask;
const titleForLater = selectedTask.title;

const readCapturedTitle = () => {
  return taskForLater.title;
};

selectedTask = secondTask;
firstTask.title = "Read the revised DOM article";

console.log(selectedTask.title); // Read the CSS article
console.log(readCapturedTitle()); // Read the revised DOM article
console.log(titleForLater); // Read the DOM article
```

Οι τρεις αναγνώσεις σημαίνουν διαφορετικά πράγματα:

- Το `selectedTask.title` ακολουθεί την τρέχουσα επιλογή.
- Το `taskForLater.title` ακολουθεί το συγκεκριμένο αντικείμενο που κρατήθηκε νωρίτερα. Η αλλαγή της επιλογής δεν μετακινεί το `taskForLater`. Οι αλλαγές όμως σε εκείνο το αντικείμενο φαίνονται ακόμα.
- Το `titleForLater` είναι το string όπως ήταν. Μια μεταγενέστερη αλλαγή στον τίτλο του αντικειμένου δεν το αλλάζει.

```text
selectedTask ───→ task B { title: "Read the CSS article" }

taskForLater ───→ task A { title: "Read the revised DOM article" }

titleForLater ──→ "Read the DOM article"
```

Αν κρατήσεις το αντικείμενο, δεν κρατάς το πώς ήταν. Αν χρειάζεσαι τον τίτλο όπως ήταν όταν πάτησε ο χρήστης, κράτα εκείνη τη στιγμή τον τίτλο, ή ένα αντίγραφο της εργασίας.

Καμία από τις δύο συμπεριφορές δεν είναι σωστή γενικά. Το «χρησιμοποίησε ό,τι είναι επιλεγμένο όταν τρέξει αυτό» και το «τελείωσε τη δουλειά για την εργασία με την οποία ξεκίνησε» είναι δύο διαφορετικές απαιτήσεις. Ο κώδικας πρέπει να ταιριάζει με αυτή που έχεις.

### Μια συνάρτηση που επιστρέφεται κρατά τις μεταβλητές της {#a-returned-function-keeps-its-variables}

Μια συνάρτηση που επιστρέφεται από μια άλλη συνάρτηση κρατά πρόσβαση στην παράμετρο της εξωτερικής συνάρτησης:

```js
function makeTaskReader(taskToRead) {
  return () => {
    return taskToRead.title;
  };
}

const task = { title: "Read the DOM article" };
const readTitle = makeTaskReader(task);

console.log(readTitle()); // Read the DOM article

task.title = "Read the CSS article";
console.log(readTitle()); // Read the CSS article
```

Το `makeTaskReader` έχει ήδη τελειώσει όταν καλείς το `readTitle`. Η συνάρτηση που επιστράφηκε έχει ακόμα πρόσβαση στο `taskToRead` εκείνης της κλήσης, που οδηγεί στο κοινό αντικείμενο εργασίας. Τίποτα δεν αντιγράφηκε, οπότε κάθε κλήση διαβάζει τον τρέχοντα τίτλο του αντικειμένου.

## Σύνδεσε το μοντέλο με την Angular {#connect-the-model-to-angular}

Η Angular τρέχει πάνω στην ίδια JavaScript, οπότε όλα τα παραπάνω ισχύουν ακόμα. Ένα γονικό και ένα θυγατρικό component μπορούν να μοιράζονται ένα αντικείμενο εργασίας. Το αρχικό αντικείμενο και το αντίγραφο με spread οδηγούν ακόμα στο ίδιο αντικείμενο για τον ιδιοκτήτη.

Για αυτή την ενότητα, πρέπει να ξέρεις τι είναι ένα component και το template του. Ένα **signal** είναι ένα αντικείμενο της Angular που κρατά μία τιμή και καταλαβαίνει πότε του δίνεις νέα:

- Το `signal(...)` δημιουργεί ένα signal με αρχική τιμή. Όταν το καλείς, όπως στο `task()`, διαβάζεις την τρέχουσα τιμή.
- Το `.set(...)` του δίνει νέα τιμή.
- Το `.update(...)` καλεί τη συνάρτησή σου με την τρέχουσα τιμή και αποθηκεύει ό,τι επιστρέψει η συνάρτηση.
- Το `computed(...)` δημιουργεί μια τιμή που υπολογίζεται από άλλα signals. Θυμάται την τελευταία του απάντηση. Ξανατρέχει μόνο όταν ένα signal που διάβασε πάρει νέα τιμή.

### Τα signals συγκρίνουν τιμές με Object.is {#signals-compare-values-with-objectis}

Όταν δίνεις μια τιμή σε ένα signal, ελέγχει αν αυτή η τιμή διαφέρει από αυτή που κρατά. Από προεπιλογή χρησιμοποιεί το `Object.is(oldValue, newValue)`, ένα τεστ ισότητας της JavaScript που για αντικείμενα δουλεύει όπως το `===`. Για αντικείμενα, το `Object.is` ρωτά αν και οι δύο τιμές οδηγούν στο ίδιο αντικείμενο και αγνοεί τις ιδιότητές τους. (Διαφέρει από το `===` μόνο για δύο ειδικούς αριθμούς: το `Object.is(NaN, NaN)` είναι true και το `Object.is(0, -0)` είναι false.)

Άρα όταν γράφεις ξανά το ίδιο αντικείμενο σε ένα signal, αυτό δεν μετράει ως αλλαγή, ακόμα κι αν άλλαξες το αντικείμενο στο μεταξύ. Για να το δεις, επικόλλησε αυτό στην αρχή του `src/main.ts` σε ένα project Angular και κοίτα την κονσόλα του browser. Τα `signal` και `computed` δουλεύουν οπουδήποτε, όχι μόνο μέσα σε components.

```ts
import { computed, signal } from "@angular/core";

const task = signal({
  title: "Read the DOM article",
  owner: { name: "Alex" },
});

const title = computed(() => {
  return task().title;
});

console.log(title()); // Read the DOM article: calculate and cache it.

task().title = "Read the CSS article";

console.log(task().title); // Read the CSS article: the object changed.
console.log(title()); // Read the DOM article: the cached result remains.

task.set(task());
console.log(title()); // Read the DOM article: same object value.

task.update((current) => {
  return { ...current, title: "Read the CSS article" };
});

console.log(title()); // Read the CSS article: recomputed after replacement.
```

Ακολούθησε τις λειτουργίες μία μία:

1. Την πρώτη φορά που καλείς το `title()`, το `computed` υπολογίζει και αποθηκεύει τον αρχικό τίτλο.
2. Το `task().title = ...` αλλάζει επιτόπου το αντικείμενο μέσα στο signal χωρίς να δίνει νέα τιμή στο signal. Αν διαβάσεις απευθείας το `task().title`, βλέπεις την αλλαγή. Το `title` όμως, που είναι `computed`, δεν βλέπει αλλαγή στο signal. Γι' αυτό επιστρέφει την αποθηκευμένη τιμή.
3. Το `task.set(task())` γράφει πίσω το ίδιο αντικείμενο. Το `Object.is` λέει ότι είναι η ίδια τιμή, οπότε ούτε αυτό είναι αλλαγή. Το `title` ακόμα δεν ξανατρέχει.
4. Το `update` επιστρέφει νέο αντικείμενο. Αυτό είναι διαφορετική τιμή, οπότε το signal το μετράει ως αλλαγή. Την επόμενη φορά που καλείς το `title()`, το `computed` υπολογίζει ξανά τον τίτλο.

Το νέο αντικείμενο από το βήμα 4 οδηγεί ακόμα στο ίδιο αντικείμενο `owner` με το παλιό, ακριβώς όπως το shallow copy νωρίτερα. Μπορείς επίσης να δώσεις σε ένα signal δική σου συνάρτηση ισότητας. Αυτό το άρθρο όμως μένει στην προεπιλογή.

Άρα η επιτόπια αλλαγή ενημερώνει τα δεδομένα του αντικειμένου. Όσα διαβάζουν το signal, όπως το `title`, ξαναϋπολογίζονται μόνο αφού δώσεις στο signal νέα τιμή.

### Τα inputs παίρνουν το ίδιο αντικείμενο {#inputs-receive-the-same-object}

Τα inputs των components ακολουθούν τον ίδιο κανόνα. Αυτό είναι ένα θυγατρικό component που παίρνει μια εργασία μέσα από ένα input και δείχνει μια σύνοψή της. Το `input.required<Task>()` δηλώνει ένα input που πρέπει να δώσει το γονικό component. Το θυγατρικό component το διαβάζει σαν signal, με `task()`. Τα backticks στο `summary` φτιάχνουν ένα template literal: ένα string όπου το `${...}` βάζει μέσα μια τιμή.

```ts
import { Component, computed, input } from "@angular/core";

export interface Task {
  id: number;
  title: string;
  done: boolean;
}

@Component({
  selector: "task-summary",
  template: `<p>{{ summary() }}</p>`,
})
export class TaskSummary {
  readonly task = input.required<Task>();

  readonly summary = computed(() => {
    return `Selected: ${this.task().title}`;
  });
}
```

Το γονικό component κρατά την επιλεγμένη εργασία σε ένα signal και έχει δύο τρόπους να τη μετονομάσει. Το `imports: [TaskSummary]` επιτρέπει στο template του να χρησιμοποιεί το `<task-summary>`. Το `[task]="selectedTask()"` δίνει στο input `task` του θυγατρικού component ό,τι επιστρέφει το `selectedTask()`:

```ts
import { Component, signal } from "@angular/core";

import { Task, TaskSummary } from "./task-summary";

@Component({
  selector: "task-details",
  imports: [TaskSummary],
  template: `
    <task-summary [task]="selectedTask()" />
    <button type="button" (click)="renameInPlace()">Rename in place</button>
    <button type="button" (click)="renameWithCopy()">Rename with a copy</button>
  `,
})
export class TaskDetails {
  readonly selectedTask = signal<Task>({ id: 1, title: "Read the DOM article", done: false });

  renameInPlace(): void {
    this.selectedTask().title = "Read the CSS article";
  }

  renameWithCopy(): void {
    this.selectedTask.update((task) => {
      return { ...task, title: "Read the CSS article" };
    });
  }
}
```

Για να το δοκιμάσεις, αποθήκευσε το θυγατρικό component ως `task-summary.ts` και το γονικό δίπλα του. Μετά πρόσθεσε το `TaskDetails` στα `imports` ενός component σε ένα project Angular, όπως το root component που φτιάχνει το `ng new`, και κάνε render το `<task-details />` από εκείνο το component.

Πάτα **Rename in place** και η σύνοψη λέει ακόμα «Selected: Read the DOM article». Το γονικό component άλλαξε το αντικείμενο. Το `selectedTask()` όμως επιστρέφει ακόμα το ίδιο αντικείμενο. Έτσι, όταν η Angular αποτιμά το `[task]="selectedTask()"`:

1. συγκρίνει την παλιά και τη νέα τιμή με το `Object.is`
2. τις βρίσκει ίσες
3. δεν ενημερώνει το input του θυγατρικού component

Το `summary` του θυγατρικού component δεν ξανατρέχει ποτέ.

Φόρτωσε ξανά τη σελίδα και πάτα **Rename with a copy**. Αυτή τη φορά:

1. Το `update` αποθηκεύει νέο αντικείμενο.
2. Το binding βλέπει διαφορετική τιμή.
3. Το input `task` του θυγατρικού component παίρνει αυτή την τιμή.
4. Το `summary` ξανατρέχει: «Selected: Read the CSS article».

Το πότε και πώς η Angular ελέγχει τα bindings και ενημερώνει τη σελίδα το εξηγεί το άρθρο [Change detection στην Angular, από τις ειδοποιήσεις στις ενημερώσεις του DOM](/dump/blog/angular-change-detection/). Ο κανόνας που προσθέτει αυτό το άρθρο είναι ότι η Angular βλέπει την αντικατάσταση ενός αντικειμένου. Την επιτόπια αλλαγή του συνήθως δεν τη βλέπει.

## Πίσω στο κουμπί «Ακύρωση» {#back-to-the-cancel-button}

Στην αρχή, όταν επέλεξες μια εργασία και την άλλαξες σε ένα πλαϊνό πάνελ, άλλαξε η λίστα. Η «Ακύρωση» δεν μπορούσε να αναιρέσει την αλλαγή. Τώρα μπορείς να πεις γιατί. Η επιλογή ανέθεσε στο πάνελ το ίδιο αντικείμενο εργασίας, οπότε οι αλλαγές του πάνελ ήταν mutations της εργασίας που έδειχνε η λίστα.

Η διόρθωση είναι να δώσεις στο πάνελ το δικό του αντίγραφο όταν ξεκινά η επεξεργασία, όπως `const draft = { ...task };`. Με αυτό το αντίγραφο:

- Οι αλλαγές αλλάζουν το πρόχειρο.
- Με την «Ακύρωση» πετάς το πρόχειρο.
- Με την «Αποθήκευση» αντικαθιστάς την εργασία στη λίστα με το πρόχειρο.

Αν το πάνελ μπορεί να αλλάξει και εσωτερικά αντικείμενα, όπως το αντικείμενο του ιδιοκτήτη, αντίγραψε και αυτά.

Έλεγξε τον εαυτό σου:

1. `selectedTask = task` και μετά `selectedTask.title = "Edited"`: τι διαβάζει το `task.title`;
2. Μια συνάρτηση αναθέτει νέο αντικείμενο στην παράμετρο της εργασίας: άλλαξε η μεταβλητή του καλούντα;
3. Αν κάνεις `draft = { ...task }` και μετά αλλάξεις το `draft.owner.name`, αλλάζει και το όνομα του ιδιοκτήτη στην αρχική εργασία;
4. Μια εργασία μέσα σε signal αλλάζει επιτόπου και μετά περνά ίδια στο `.set()`: ξαναϋπολογίζει ένα `computed` που τη διαβάζει;

Απαντήσεις:

1. `"Edited"`. Και οι δύο μεταβλητές οδηγούν σε ένα αντικείμενο, και η αλλαγή άλλαξε αυτό το αντικείμενο.
2. Όχι. Αν δώσεις νέα τιμή στην παράμετρο, αλλάζει μόνο το binding της συνάρτησης. Αν ο καλών πρέπει να πάρει νέα εργασία, η συνάρτηση την επιστρέφει και ο καλών την αποθηκεύει σε μεταβλητή.
3. Ναι. Το spread έφτιαξε νέο εξωτερικό αντικείμενο. Η ιδιότητα `owner` όμως οδηγεί ακόμα στο ίδιο αντικείμενο. Αντίγραψε και το αντικείμενο του ιδιοκτήτη για να μείνει η αλλαγή μόνο στο πρόχειρο.
4. Όχι. Το `Object.is` συγκρίνει τις δύο τιμές και βρίσκει το ίδιο αντικείμενο και στις δύο. Γι' αυτό το `computed` συνεχίζει να επιστρέφει την τιμή που είχε αποθηκεύσει. Δώσε καλύτερα στο signal νέο αντικείμενο.

Όταν δεν είσαι σίγουρος τι θα αλλάξει μια λειτουργία, σχεδίασε τα βέλη πριν και μετά από αυτή, όπως στα παραπάνω διαγράμματα. Αυτό το μικρό διάγραμμα συνήθως απαντά την ερώτηση πιο γρήγορα από το να τα σκέφτεσαι όλα ως «αλλαγή κατάστασης».

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [MDN: τύποι δεδομένων και δομές της JavaScript](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Data_structures)
- [MDN: συναρτήσεις και πέρασμα ορισμάτων](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions)
- [MDN: συγκρίσεις ισότητας και ταυτότητα](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Equality_comparisons_and_sameness)
- [MDN: σύνταξη spread και shallow copies](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Spread_syntax)
- [MDN: closures](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures)
- [MDN: `Object.freeze()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/freeze)
- [TypeScript Handbook: ιδιότητες readonly](https://www.typescriptlang.org/docs/handbook/2/objects.html#readonly-properties)
- [Angular: signals, υπολογισμένες τιμές και ισότητα](https://angular.dev/guide/signals)
- [Angular: παραλαβή δεδομένων με input properties](https://angular.dev/guide/components/inputs)
- [ECMAScript: αποτίμηση ορισμάτων](https://tc39.es/ecma262/#sec-runtime-semantics-argumentlistevaluation)
- [ECMAScript: αντιγραφή τιμών ιδιοτήτων](https://tc39.es/ecma262/#sec-copydataproperties)
- [ECMAScript: δημιουργία συναρτήσεων και το scope γύρω τους](https://tc39.es/ecma262/#sec-runtime-semantics-instantiatearrowfunctionexpression)
