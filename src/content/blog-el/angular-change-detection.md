---
title: "Change detection στην Angular, από τις ειδοποιήσεις στις ενημερώσεις του DOM"
description: "Ακολούθησε τον αριθμό των εργασιών που απομένουν σε ένα task board, από τον κώδικά σου ως την οθόνη: τι λέει στην Angular να κοιτάξει, ποια components ελέγχει, και γιατί ένας timer ή μια εργασία που άλλαξε επιτόπου μπορεί να αφήσει στη σελίδα την παλιά τιμή."
pubDate: "2026-04-28"
updatedDate: "2026-11-24"
tags:
  - angular
  - change-detection
  - signals
  - performance
audience:
  - frontend
---

Το task board σου δείχνει «Remaining tasks: 3». Πατάς ένα κουμπί που ολοκληρώνει μια εργασία. Ο μετρητής πέφτει στο 2. Μετά αλλάζεις αυτόν τον handler ώστε ο μετρητής να πέφτει ένα δευτερόλεπτο αργότερα, όπως θα γινόταν αφού ένας server επιβεβαιώσει την αποθήκευση. Τώρα ο μετρητής μένει στο 3. Δείχνει τη σωστή τιμή μόνο όταν πατήσεις ξανά κάποιο κουμπί.

Η ανάθεση είναι ίδια και στους δύο handlers, οπότε γιατί η σελίδα ενημερώνεται στη μία περίπτωση και όχι στην άλλη; Η απάντηση βρίσκεται σε όσα κάνει η Angular από τη στιγμή που ο κώδικάς σου αλλάζει μια τιμή μέχρι να τη δείξει ο browser. Στο τέλος αυτού του άρθρου θα μπορείς να κοιτάς μια παλιά τιμή στην οθόνη και να λες ποιο βήμα έλειψε.

Τα παραδείγματα χρησιμοποιούν Angular 22.2.1 σε νέο project. Δύο από τις προεπιλογές της μετράνε εδώ: η εφαρμογή δεν φορτώνει μια βιβλιοθήκη που λέγεται Zone.js, και τα components χρησιμοποιούν μια στρατηγική ελέγχου που λέγεται `OnPush`. Και οι δύο εξηγούνται στην πορεία. Η [ενότητα για τις εκδόσεις](#angular-versions-and-defaults) στο τέλος λέει πότε ήρθε η κάθε προεπιλογή.

Θα χρειαστείς [το task board σε Angular από το άρθρο για τη συμπεριφορά](/dump/blog/frontend-evolution-behavior/) για τα βασικά των Angular components:

- μια κλάση component
- το template του
- interpolation με `{{ }}`
- event bindings με `(click)`

## Περιεχόμενα {#contents}

1. [Τι συμβαίνει ανάμεσα στον κώδικά σου και την οθόνη](#what-happens-between-your-code-and-the-screen)
2. [Ένας timer που αφήνει τον μετρητή με παλιά τιμή](#a-timer-that-leaves-the-count-stale)
3. [Πώς περνάς μια τροποποιημένη εργασία σε ένα TaskRow](#passing-a-changed-task-to-a-taskrow)
4. [Components με OnPush και Eager](#onpush-and-eager-components)
5. [Πώς τα signals λένε στην Angular τι άλλαξε](#how-signals-tell-angular-what-changed)
6. [Observables και AsyncPipe](#observables-and-asyncpipe)
7. [Σημάδεμα ενός view με markForCheck](#marking-a-view-with-markforcheck)
8. [Πώς προγραμματίζουν ελέγχους οι εφαρμογές με Zone.js](#how-zonejs-based-apps-schedule-checks)
9. [Αποσφαλμάτωση μιας παλιάς τιμής](#debugging-a-stale-value)
10. [Εκδόσεις και προεπιλογές της Angular](#angular-versions-and-defaults)
11. [Γιατί ο μετρητής έμεινε πίσω](#why-the-count-stayed-stale)

## Τι συμβαίνει ανάμεσα στον κώδικά σου και την οθόνη {#what-happens-between-your-code-and-the-screen}

Όταν αλλάζεις μια μεταβλητή της JavaScript, αλλάζεις μόνο μια τιμή στη μνήμη:

```ts
let remaining = 3;
remaining -= 1;
```

Ο αριθμός `2` υπάρχει πλέον στη μνήμη. Η σελίδα όμως λέει ακόμα 3. Η σελίδα σχεδιάζεται από το **DOM**, το ζωντανό δέντρο αντικειμένων του browser για τα elements και το κείμενο της σελίδας (το καλύπτει το [άρθρο για το DOM και τα events](/dump/blog/html-dom-and-events/)). Κάτι πρέπει να αντιγράψει τη νέα τιμή στο DOM.

Στην Angular, αυτό το κάτι δουλεύει ανά component. Όταν η Angular εμφανίζει ένα component για πρώτη φορά, φτιάχνει ένα αντίγραφο του template του που λέγεται **view**. Το view περιλαμβάνει τους κόμβους που δημιούργησε η Angular στο DOM και τα δεδομένα που κρατά για να τους ενημερώνει. Κάθε έκφραση στο template που το αποτέλεσμά της μπαίνει στη σελίδα ή σε ένα θυγατρικό component είναι ένα **binding**. Το `{{ remaining }}` είναι binding, και το ίδιο είναι το `[task]="task"`. Για κάθε binding, η Angular καταγράφει το αποτέλεσμα που χρησιμοποίησε την τελευταία φορά.

Τα views σχηματίζουν ένα δέντρο που αντιστοιχεί στα components σου:

```text
TaskPage view
  ├── TaskRow view (task 1)
  └── TaskRow view (task 2)
```

Το **change detection** είναι ο τρόπος με τον οποίο η Angular φέρνει αυτά τα views στην τρέχουσα κατάσταση. Διασχίζει το δέντρο από την κορυφή. Μία διάσχιση λέγεται **πέρασμα** (pass). Για κάθε view που ελέγχει σε ένα πέρασμα, ξανατρέχει κάθε έκφραση binding και συγκρίνει κάθε αποτέλεσμα με το καταγεγραμμένο. Μόνο τα αποτελέσματα που διαφέρουν γράφονται στους υπάρχοντες κόμβους του DOM, οπότε ένας έλεγχος που δεν βρίσκει διαφορές δεν γράφει τίποτα. Η Angular κρατά τους κόμβους που δημιούργησε και τους αλλάζει επιτόπου αντί να ξαναχτίζει το HTML.

Αυτή είναι όλη η διαδρομή από την ανάθεσή σου μέχρι τα pixels:

```mermaid
flowchart LR
    S[Ο κώδικάς σου αλλάζει μια τιμή] --> N[Κάτι ειδοποιεί την Angular]
    N --> C[Η Angular ελέγχει τα views]
    C --> U[Η Angular γράφει τα αλλαγμένα αποτελέσματα στο DOM]
    U --> P[Ο browser ζωγραφίζει]
```

Στις περισσότερες περιπτώσεις όπου η οθόνη δείχνει παλιά τιμή, λείπει αυτό που δείχνει το πρώτο βέλος. Η Angular δεν παρακολουθεί τις μεταβλητές σου, οπότε μια ανάθεση από μόνη της δεν ειδοποιεί κανέναν. Κάτι πρέπει να πει στην Angular «ίσως υπάρχει δουλειά». Το μεγαλύτερο μέρος αυτού του άρθρου αφορά το τι μετράει ως τέτοια ειδοποίηση.

Τα άλλα βέλη έχουν τις δικές τους λεπτομέρειες:

- Πολλές ειδοποιήσεις που φτάνουν κοντά η μία στην άλλη μοιράζονται έναν έλεγχο.
- Η Angular συγκρίνει τα νέα αποτελέσματα των bindings με αυτά που κατέγραψε, οπότε δεν χρειάζεται ποτέ να διαβάσει πίσω το DOM.
- Το γράψιμο στο DOM δεν ζωγραφίζει ακόμα τίποτα. Ο browser ζωγραφίζει αφού τελειώσει η JavaScript σου, οπότε κώδικας που τρέχει πολλή ώρα μπορεί να καθυστερήσει αυτό που βλέπεις. Το [άρθρο για τις μηχανές και τα runtimes της JavaScript](/dump/blog/javascript-engines-and-runtimes/) εξηγεί πότε παίρνει ο browser αυτή την ευκαιρία.

## Ένας timer που αφήνει τον μετρητή με παλιά τιμή {#a-timer-that-leaves-the-count-stale}

Αυτό είναι το σενάριο της αρχής ως component. Η κλήση `setTimeout` παίζει τον ρόλο ενός server που επιβεβαιώνει την αποθήκευση ένα δευτερόλεπτο αργότερα:

```ts
import { Component } from "@angular/core";

@Component({
  selector: "task-board",
  template: `
    <button type="button" (click)="completeNow()">Complete a task now</button>
    <button type="button" (click)="completeLater()">Complete a task in 1 second</button>
    <p>Remaining tasks: {{ remaining }}</p>
  `,
})
export class TaskBoard {
  remaining = 3;

  completeNow(): void {
    this.remaining -= 1;
  }

  completeLater(): void {
    setTimeout(() => {
      this.remaining -= 1;
    }, 1000);
  }
}
```

Πρόσεξε ότι το `remaining` είναι ένα απλό πεδίο της κλάσης και ότι και οι δύο handlers του αφαιρούν 1. Φόρτωσε ξανά τη σελίδα και δοκίμασε αυτά τα βήματα με τη σειρά:

| Βήμα | `remaining` στη μνήμη | Η σελίδα δείχνει |
| --- | --- | --- |
| Η σελίδα φορτώνει | `3` | 3 |
| Πάτα **Complete a task in 1 second** και περίμενε 2 δευτερόλεπτα | `2` | 3 |
| Πάτα **Complete a task now** | `1` | 1 |

Ο μετρητής πηδάει κατευθείαν από το 3 στο 1. Η τιμή ήταν ήδη 2 στη μνήμη. Το δεύτερο κλικ έκανε την Angular να ξανακοιτάξει.

### Γιατί το κλικ δουλεύει {#why-the-click-works}

Για κάθε listener που γράφεις σε ένα template, όπως το `(click)`, η Angular βάζει δικό της κώδικα γύρω του. Όταν συμβαίνει το event, αυτός ο κώδικας σημαδεύει το view του component ως **dirty**, μια ένδειξη που σημαίνει «έλεγξε αυτό το view στο επόμενο πέρασμα». Σημαδεύει επίσης κάθε view από πάνω του, ώστε το πέρασμα να φτάσει σε αυτό από την κορυφή. Μετά προγραμματίζει έναν έλεγχο και καλεί τον handler σου. Ο έλεγχος τρέχει λίγο αφού επιστρέψει ο handler σου, οπότε βλέπει ό,τι άλλαξε ο handler.

Άρα το κλικ στο **Complete a task in 1 second** ειδοποίησε όντως την Angular. Αυτός ο έλεγχος όμως έτρεξε αμέσως μετά το κλικ, ένα ολόκληρο δευτερόλεπτο πριν ο timer αλλάξει το `remaining`. Γι' αυτό δεν βρήκε τίποτα καινούργιο. Όταν τρέχει το callback του timer, τίποτα δεν ειδοποιεί την Angular. Η σελίδα συνεχίζει να δείχνει 3 μέχρι το επόμενο κλικ.

### Γιατί οι παλιότερες εφαρμογές Angular δεν είχαν ποτέ αυτό το πρόβλημα {#why-older-angular-apps-never-had-this-problem}

Αν έχεις δουλέψει σε εφαρμογή Angular που δημιουργήθηκε πριν από την έκδοση 21, timers σαν αυτόν μάλλον ενημέρωναν κανονικά τη σελίδα. Αυτές οι εφαρμογές φορτώνουν το **Zone.js**, μια βιβλιοθήκη που τυλίγει APIs του browser όπως το `setTimeout`, τα promises και τους event listeners. Επίσης ρυθμίζουν την Angular να το χρησιμοποιεί. Έτσι η Angular μαθαίνει για τα callbacks που τρέχουν μέσα στη zone της, μαζί και για έναν timer που ξεκίνησε από έναν click handler. Η Angular τρέχει έναν έλεγχο μετά από καθένα. Τα components τους ελέγχονταν επίσης σε κάθε πέρασμα από προεπιλογή. Αρκούσε να τελειώσει το callback του timer.

Οι νέες εφαρμογές δεν χρησιμοποιούν το Zone.js για change detection, οπότε την ειδοποίηση τη δίνεις εσύ. Η [ενότητα για το Zone.js](#how-zonejs-based-apps-schedule-checks) έχει τις λεπτομέρειες.

### Διόρθωση του μετρητή με ένα signal {#fixing-the-count-with-a-signal}

Ένα **signal** είναι ένας φορέας τιμής της Angular που ξέρει ποιος τον διαβάζει. Το διαβάζεις καλώντας το, όπως στο `remaining()`. Το αλλάζεις με `.set(...)` ή `.update(...)`. Το [άρθρο για τις τιμές](/dump/blog/values-references-and-identity/#connect-the-model-to-angular) τα συστήνει. Αυτό είναι το board με το `remaining` ως signal:

```ts
import { Component, signal } from "@angular/core";

@Component({
  selector: "task-board",
  template: `
    <button type="button" (click)="completeNow()">Complete a task now</button>
    <button type="button" (click)="completeLater()">Complete a task in 1 second</button>
    <p>Remaining tasks: {{ remaining() }}</p>
  `,
})
export class TaskBoard {
  readonly remaining = signal(3);

  completeNow(): void {
    this.remaining.update((count) => count - 1);
  }

  completeLater(): void {
    setTimeout(() => {
      this.remaining.update((count) => count - 1);
    }, 1000);
  }
}
```

Τώρα η αλλαγή του timer εμφανίζεται μετά από ένα δευτερόλεπτο. Όσο η Angular αποτιμούσε το template, πρόσεξε την ανάγνωση του `remaining()` και κατέγραψε ότι αυτό το view εξαρτάται από εκείνο το signal. Όταν ο timer γράφει νέα τιμή, το signal σημαδεύει το view ως dirty και προγραμματίζει έλεγχο. Η ίδια η εγγραφή είναι η ειδοποίηση.

## Πώς περνάς μια τροποποιημένη εργασία σε ένα TaskRow {#passing-a-changed-task-to-a-taskrow}

Η δεύτερη συνηθισμένη περίπτωση όπου η οθόνη δείχνει παλιά τιμή είναι όταν ένα γονικό component περνά ένα αντικείμενο σε ένα θυγατρικό component. Αυτό το παράδειγμα χρησιμοποιεί το σχήμα `Task` από το [άρθρο για τη σύνθεση components](/dump/blog/angular-component-composition/). Αποθήκευσέ το στο `task.ts`:

```ts
export interface Task {
  id: number;
  title: string;
  done: boolean;
}
```

Η γραμμή εδώ έχει κρατήσει μόνο τον τίτλο, ώστε το παράδειγμα να μείνει στις ενημερώσεις. Αποθήκευσέ τη στο `task-row.ts`:

```ts
import { Component, input } from "@angular/core";
import type { Task } from "./task";

@Component({
  selector: "task-row",
  template: `<p>{{ task().title }}</p>`,
})
export class TaskRow {
  readonly task = input.required<Task>();
}
```

Η σελίδα κρατά τις εργασίες σε ένα signal και δίνει δύο τρόπους να μετονομάσεις την πρώτη εργασία:

```ts
import { Component, signal } from "@angular/core";
import type { Task } from "./task";
import { TaskRow } from "./task-row";

@Component({
  selector: "task-page",
  imports: [TaskRow],
  template: `
    <button type="button" (click)="renameByChangingObject()">Rename by changing the object</button>
    <button type="button" (click)="renameWithNewObject()">Rename with a new object</button>
    @for (task of tasks(); track task.id) {
      <task-row [task]="task" />
    }
  `,
})
export class TaskPage {
  readonly tasks = signal<Task[]>([
    { id: 1, title: "Read the DOM article", done: false },
    { id: 2, title: "Review the CSS layout", done: false },
  ]);

  renameByChangingObject(): void {
    this.tasks()[0].title = "Read the values article";
  }

  renameWithNewObject(): void {
    this.tasks.update((tasks) => {
      const renamed: Task[] = [];

      for (const task of tasks) {
        if (task.id !== 1) {
          renamed.push(task);
          continue;
        }

        renamed.push({ ...task, title: "Read the values article" });
      }

      return renamed;
    });
  }
}
```

Πρόσεξε τη διαφορά ανάμεσα στις δύο μεθόδους. Η πρώτη αλλάζει την ιδιότητα `title` μέσα στο υπάρχον αντικείμενο της εργασίας. Η δεύτερη φτιάχνει νέο πίνακα με νέο αντικείμενο για την εργασία 1 και αφήνει το αντικείμενο της εργασίας 2 όπως ήταν.

Φόρτωσε ξανά τη σελίδα πριν δοκιμάσεις κάθε κουμπί:

| Κουμπί | Πρώτη εργασία στη μνήμη | Η πρώτη γραμμή δείχνει |
| --- | --- | --- |
| **Rename by changing the object** | «Read the values article» | «Read the DOM article» |
| **Rename with a new object** | «Read the values article» | «Read the values article» |

Δες τι γίνεται μετά το **Rename by changing the object**. Το κλικ σημαδεύει το view του `TaskPage` ως dirty, οπότε η Angular το ελέγχει. Αυτός ο έλεγχος φτάνει στο binding `[task]="task"` της πρώτης γραμμής και το αποτιμά. Πριν δώσει μια τιμή στο input ενός παιδιού, η Angular τη συγκρίνει με την τιμή που πέρασε την προηγούμενη φορά. Για τη σύγκριση χρησιμοποιεί το `Object.is()`, που για αντικείμενα δουλεύει όπως το `===`: είναι το ίδιο αντικείμενο στη μνήμη; Το [άρθρο για τις τιμές και την ταυτότητα](/dump/blog/values-references-and-identity/) εξηγεί αναλυτικά αυτό το είδος ισότητας.

Είναι το ίδιο αντικείμενο, απλώς με μια αλλαγμένη ιδιότητα, οπότε η Angular δεν περνά νέο input. Τίποτα δεν σημάδεψε τη γραμμή ως dirty, οπότε η Angular την προσπερνά. Η γραμμή συνεχίζει να δείχνει τον παλιό τίτλο.

Μετά το **Rename with a new object**, το binding βγάζει ένα διαφορετικό αντικείμενο. Έτσι η Angular:

1. περνά το νέο input
2. σημαδεύει τη γραμμή ως dirty
3. ελέγχει τη γραμμή

Η γραμμή δείχνει τον νέο τίτλο.

Αυτό μπορεί να μοιάζει σαν η Angular να απαγορεύει την επιτόπια αλλαγή αντικειμένων. Η Angular την επιτρέπει. Η αλλαγή όμως δεν μετράει ως νέο input. Αν κάτι άλλο κάνει αργότερα την Angular να ελέγξει τη γραμμή, όπως ένα κλικ σε κουμπί μέσα στη γραμμή, η γραμμή ξαναδιαβάζει το `task().title` και δείχνει ό,τι έχει το αντικείμενο εκείνη τη στιγμή.

## Components με OnPush και Eager {#onpush-and-eager-components}

Η γραμμή της προηγούμενης ενότητας προσπεράστηκε. Αυτό σημαίνει ότι η Angular δεν έτρεξε καθόλου τα bindings της, οπότε το DOM κράτησε το παλιό κείμενο. Η Angular μπορεί να προσπεράσει ένα component έτσι εξαιτίας της **στρατηγικής change detection** του, μιας ρύθμισης ανά component με δύο τιμές.

Το `OnPush`, η προεπιλογή από την Angular 22, αφήνει την Angular να προσπερνά ένα view εκτός αν κάτι το έχει σημαδέψει ως dirty. Αυτά είναι όσα το κάνουν:

- ένα input δεμένο στο template παίρνει νέα τιμή, με σύγκριση μέσω `Object.is()`·
- τρέχει ένας event listener στο template του view, ή σε ένα component μέσα σε αυτό·
- ένα signal που διαβάζει το template του παίρνει νέα τιμή·
- κώδικας καλεί το `markForCheck()` γι' αυτό, όπως δείχνει η [ενότητα για το `AsyncPipe`](#observables-and-asyncpipe).

Το `Eager` σημαίνει ότι η Angular ελέγχει το view κάθε φορά που ένα πέρασμα φτάνει σε αυτό, είτε κάτι το σημάδεψε είτε όχι. Το επιλέγεις ανά component:

```ts
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { Task } from "./task";

@Component({
  selector: "task-row",
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<p>{{ task().title }}</p>`,
})
export class TaskRow {
  readonly task = input.required<Task>();
}
```

Με αυτή τη γραμμή, το **Rename by changing the object** ενημερώνει αμέσως τον τίτλο:

1. Το κλικ κάνει την Angular να ελέγξει το `TaskPage`.
2. Το πέρασμα συνεχίζει μέσα στη γραμμή.
3. Μια γραμμή με `Eager` τρέχει τα bindings της και διαβάζει τον αλλαγμένο τίτλο.

Ακούγεται βολικό. Το `Eager` όμως αποφασίζει μόνο τι γίνεται όταν ένα πέρασμα φτάσει σε ένα view: η Angular το ελέγχει. Δεν δημιουργεί ειδοποιήσεις, οπότε ο timer από το πρώτο παράδειγμα θα άφηνε και ένα board με `Eager` με παλιά τιμή σε εφαρμογή χωρίς Zone.js. Το κόστος του είναι ότι σε κάθε πέρασμα η Angular ξανατρέχει τα bindings όλων των views με `Eager` στα οποία φτάνει, οπότε η προεπιλογή `OnPush` ταιριάζει συνήθως καλύτερα. Αντικατέστησε τα αντικείμενα αντί να τα αλλάζεις επιτόπου, και τα inputs κάνουν την ειδοποίηση.

Πριν από την Angular 22, η eager στρατηγική λεγόταν `Default`. Αυτό το όνομα δουλεύει ακόμα. Είναι όμως ένα deprecated ψευδώνυμο του `Eager`.

Δύο ακόμα λεπτομέρειες εξηγούν όσα βλέπεις σε μεγαλύτερα δέντρα components:

- Ο έλεγχος ενός γονέα δεν αναγκάζει τα παιδιά του με `OnPush` να ανανεωθούν. Η Angular ελέγχει ένα θυγατρικό view με `OnPush` μόνο αν είναι dirty. Στο παράδειγμα, τίποτα δεν σημάδεψε τη γραμμή ως dirty, γι' αυτό η Angular την προσπέρασε.
- Όταν αλλάζει ένα signal που το διαβάζει μόνο το template ενός παιδιού, η Angular περνά από τους προγόνους του παιδιού για να φτάσει σε αυτό χωρίς να ξανατρέξει τα bindings των προγόνων. Ένα κλικ ή το `markForCheck()` σημαδεύει και τους προγόνους ως dirty, οπότε αυτά τα περάσματα ελέγχουν και τους προγόνους.

## Πώς τα signals λένε στην Angular τι άλλαξε {#how-signals-tell-angular-what-changed}

Η διόρθωση του timer δούλεψε επειδή το template διάβαζε ένα signal. Η Angular παρακολουθεί τις αναγνώσεις signals μέσα σε ένα **reactive context**, δηλαδή κώδικα που τρέχει η Angular ενώ καταγράφει ποια signals διαβάζει. Reactive contexts είναι μεταξύ άλλων:

- η απόδοση (render) ενός template
- το `computed()`
- το `effect()`

Αναγνώσεις signals οπουδήποτε αλλού δεν δημιουργούν εξάρτηση. Αν ένας click handler ή ένα callback του `setTimeout` διαβάσει ένα signal, δεν καταγράφεται τίποτα. Αυτός ο κώδικας δεν θα ξανατρέξει όταν αλλάξει το signal. Η παρακολούθηση είναι επίσης σύγχρονη: σε μια `async` συνάρτηση, οι αναγνώσεις μετά από ένα `await` δεν παρακολουθούνται.

### Παραγωγή του μετρητή με computed {#deriving-the-count-with-computed}

Σε ένα πραγματικό task board, ο μετρητής βγαίνει από τις εργασίες αντί να ζει σε δικό του πεδίο. Το `computed()` φτιάχνει ένα signal μόνο για ανάγνωση από έναν υπολογισμό:

```ts
import { Component, computed, signal } from "@angular/core";
import type { Task } from "./task";

@Component({
  selector: "task-board",
  template: `
    <button type="button" (click)="completeLater(1)">Complete the first task in 1 second</button>
    <p>Remaining tasks: {{ remaining() }}</p>
  `,
})
export class TaskBoard {
  readonly tasks = signal<Task[]>([
    { id: 1, title: "Read the DOM article", done: false },
    { id: 2, title: "Review the CSS layout", done: false },
    { id: 3, title: "Try the change detection examples", done: false },
  ]);

  readonly remaining = computed(() => {
    let count = 0;

    for (const task of this.tasks()) {
      if (!task.done) {
        count += 1;
      }
    }

    return count;
  });

  completeLater(id: number): void {
    setTimeout(() => {
      this.tasks.update((tasks) => {
        const updated: Task[] = [];

        for (const task of tasks) {
          if (task.id !== id) {
            updated.push(task);
            continue;
          }

          updated.push({ ...task, done: true });
        }

        return updated;
      });
    }, 1000);
  }
}
```

Η σελίδα δείχνει 3. Ένα δευτερόλεπτο μετά το κλικ, δείχνει 2. Ακολούθησε την αλυσίδα:

1. Το template διαβάζει το `remaining()`.
2. Το `remaining` διαβάζει το `tasks()`.
3. Ο timer γράφει νέο πίνακα στο `tasks`, κάτι που σημαδεύει το `remaining` ως ξεπερασμένο.
4. Επειδή το template εξαρτάται από το `remaining`, και το view του σημαδεύεται ως dirty.
5. Ο επόμενος έλεγχος διαβάζει τον ξαναϋπολογισμένο μετρητή.

Μια τιμή `computed()` είναι lazy και cached. Ο υπολογισμός της τρέχει την πρώτη φορά που κάτι τη διαβάζει. Οι επόμενες αναγνώσεις ξαναχρησιμοποιούν το αποτέλεσμα μέχρι να αλλάξει ένα signal που διάβασε. Το `computed()` παρακολουθεί επίσης μόνο τα signals που διάβασε ο υπολογισμός την τελευταία φορά που έτρεξε, οπότε ένα signal μέσα σε ένα `if` που ο υπολογισμός δεν έτρεξε δεν είναι ακόμα εξάρτηση.

Για μια τιμή που προκύπτει από άλλα signals, χρησιμοποίησε το `computed()`. Ένα `effect()` που αντιγράφει τιμές σε άλλο εγγράψιμο signal κάνει την ίδια δουλειά με περισσότερους τρόπους να ξεσυγχρονιστεί. Τα effects είναι για παρενέργειες όπως το logging ή η κλήση μιας βιβλιοθήκης εκτός Angular.

### Αλλαγή ενός αντικειμένου μέσα σε signal {#changing-an-object-inside-a-signal}

Τα signals χρησιμοποιούν την ίδια σύγκριση `Object.is()` με τα inputs. Μια εγγραφή ειδοποιεί κάποιον μόνο όταν η νέα τιμή είναι διαφορετική τιμή:

```ts
import { signal } from "@angular/core";
import type { Task } from "./task";

const task = signal<Task>({ id: 1, title: "Read the DOM article", done: false });

task().done = true; // Changes the object, but tells no one.
task.set(task()); // Same object, so the signal treats it as unchanged.

task.update((current) => ({ ...current, done: true })); // New object: readers are notified.
```

Είναι πάλι το πρόβλημα του input. Ένα signal κρατά μια αναφορά στο αντικείμενο, οπότε η αλλαγή μιας ιδιότητας μέσα του δεν είναι εγγραφή στο signal. Γι' αυτό τα παραπάνω παραδείγματα φτιάχνουν νέους πίνακες και νέα αντικείμενα με το `update()`. Μπορείς να δώσεις σε ένα signal δική σου συνάρτηση `equal` που αλλάζει ποιες εγγραφές μετράνε ως αλλαγές. Η προεπιλογή όμως είναι το `Object.is()`.

## Observables και AsyncPipe {#observables-and-asyncpipe}

Αυτή η ενότητα χρησιμοποιεί το RxJS, τη βιβλιοθήκη που χρησιμοποιεί η Angular για ροές τιμών. Ένα **observable** είναι ένα αντικείμενο που παραδίδει τιμές στο πέρασμα του χρόνου σε όποιον κάνει subscribe σε αυτό. Το `HttpClient` της Angular, για παράδειγμα, επιστρέφει ένα για κάθε request. Ένα `$` στο τέλος ενός ονόματος, όπως στο `tasks$`, είναι μια συνηθισμένη σύμβαση που δείχνει ότι πρόκειται για observable.

Όταν ένα observable παραδίδει μια τιμή, αυτό από μόνο του δεν ειδοποιεί την Angular. Σε ένα template, αυτό το κάνει για σένα το `AsyncPipe`:

```ts
import { AsyncPipe } from "@angular/common";
import { Component } from "@angular/core";
import { delay, of } from "rxjs";
import type { Task } from "./task";
import { TaskRow } from "./task-row";

const startingTasks: Task[] = [
  { id: 1, title: "Read the DOM article", done: false },
  { id: 2, title: "Review the CSS layout", done: false },
];

@Component({
  selector: "task-list",
  imports: [AsyncPipe, TaskRow],
  template: `
    @if (tasks$ | async; as tasks) {
      @for (task of tasks; track task.id) {
        <task-row [task]="task" />
      }
    } @else {
      <p>Loading tasks…</p>
    }
  `,
})
export class TaskList {
  readonly tasks$ = of(startingTasks).pipe(delay(1000));
}
```

Το `of(startingTasks)` φτιάχνει ένα observable που παραδίδει τον πίνακα μία φορά. Το `delay(1000)` τον κρατά πίσω για ένα δευτερόλεπτο, στη θέση μιας απάντησης από server. Η σελίδα δείχνει «Loading tasks…» και μετά τις δύο γραμμές.

Το `tasks$ | async` κάνει subscribe στο observable την πρώτη φορά που η Angular ελέγχει το view. Μέχρι να φτάσει μια τιμή, επιστρέφει `null`, οπότε εμφανίζεται το κλαδί `@else`. Όταν φτάσει ο πίνακας, το pipe τον αποθηκεύει και καλεί το `markForCheck()` στο view, κάτι που το σημαδεύει ως dirty και προγραμματίζει έλεγχο. Όταν καταστρέφεται το view, το pipe κάνει unsubscribe. Το `AsyncPipe` δέχεται και promises.

Αν κάνεις subscribe μόνος σου μέσα στην κλάση και αναθέσεις το αποτέλεσμα σε ένα απλό πεδίο, τίποτα δεν ειδοποιεί την Angular, οπότε η σελίδα συνεχίζει να δείχνει «Loading tasks…» ακριβώς όπως στο παράδειγμα με τον timer. Θα έπρεπε επίσης να κάνεις unsubscribe μόνος σου όταν καταστρέφεται το component. Για observables που χρησιμοποιούνται σε κώδικα component, το `toSignal()` από το `@angular/core/rxjs-interop` κάνει subscribe για σένα και σου δίνει ένα signal:

```ts
readonly tasks = toSignal(of(startingTasks).pipe(delay(1000)));
```

Το template τότε διαβάζει το `tasks()`, που είναι `undefined` μέχρι να φτάσει ο πίνακας. Κάλεσε το `toSignal()` σε έναν initializer πεδίου σαν αυτόν, όχι μέσα σε μέθοδο, γιατί χρειάζεται το injection context του component για να κάνει unsubscribe όταν καταστραφεί το component. Το [άρθρο για το dependency injection](/dump/blog/angular-dependency-injection/) εξηγεί τα injection contexts.

## Σημάδεμα ενός view με markForCheck {#marking-a-view-with-markforcheck}

Μερικές φορές δεν μπορείς να χρησιμοποιήσεις αμέσως ένα signal, για παράδειγμα σε ένα παλιότερο component που κρατά απλά πεδία. Μπορείς και πάλι να ειδοποιήσεις μόνος σου την Angular. Αυτό είναι το πρώτο `TaskBoard` με το απλό πεδίο `remaining`, συν μία γραμμή στο callback του timer:

```ts
import { ChangeDetectorRef, Component, inject } from "@angular/core";

@Component({
  selector: "task-board",
  template: `
    <button type="button" (click)="completeLater()">Complete a task in 1 second</button>
    <p>Remaining tasks: {{ remaining }}</p>
  `,
})
export class TaskBoard {
  private readonly changeDetector = inject(ChangeDetectorRef);
  remaining = 3;

  completeLater(): void {
    setTimeout(() => {
      this.remaining -= 1;
      this.changeDetector.markForCheck();
    }, 1000);
  }
}
```

Ο μετρητής τώρα ενημερώνεται μετά από ένα δευτερόλεπτο. Το `ChangeDetectorRef` σου δίνει πρόσβαση στις μεθόδους που ελέγχουν το view αυτού του component. Το `markForCheck()` σημαδεύει το view και τους προγόνους του ως dirty και προγραμματίζει έλεγχο. Είναι το ίδιο που κάνει για σένα ένας click listener. Πρόσεξε ότι το `inject()` τρέχει σε έναν initializer πεδίου, γιατί το `inject()` δουλεύει μόνο όσο η Angular δημιουργεί το component, όχι αργότερα μέσα στο callback του timer.

Το `ChangeDetectorRef` έχει επίσης το `detectChanges()`. Τα δύο ονόματα μπερδεύονται εύκολα:

| Μέθοδος | Τι κάνει |
| --- | --- |
| `markForCheck()` | Σημαδεύει το view ως dirty ώστε να το ελέγξει το επόμενο προγραμματισμένο πέρασμα |
| `detectChanges()` | Ελέγχει αυτό το view και τα παιδιά του αμέσως |

Για μια παλιά τιμή, συνήθως θέλεις το `markForCheck()`. Είναι δελεαστικό να δεις το `detectChanges()` ως πιο δυνατή εκδοχή. Το `detectChanges()` όμως κάνει άλλη δουλειά: τρέχει έναν έλεγχο επί τόπου, έξω από τον κανονικό προγραμματισμό της Angular. Η τεκμηρίωση της Angular το συνδυάζει με το `detach()`, που βγάζει ένα view από τα κανονικά περάσματα ώστε να αποφασίζεις εσύ πότε ακριβώς ανανεώνεται. Ένα detached view μένει ανέλεγκτο στα κανονικά περάσματα, ακόμα κι όταν είναι σημαδεμένο ως dirty.

## Πώς προγραμματίζουν ελέγχους οι εφαρμογές με Zone.js {#how-zonejs-based-apps-schedule-checks}

Οι εφαρμογές που είναι ρυθμισμένες για change detection με Zone.js προγραμματίζουν ελέγχους διαφορετικά από τα παραπάνω παραδείγματα. Το Zone.js τυλίγει τα ασύγχρονα APIs του browser, όπως τους timers, τα promises και τους event listeners. Το Zone.js θυμάται επίσης ποια zone προγραμμάτισε κάθε callback. Η Angular τρέχει τους event handlers και τον κώδικα των components σου μέσα στη δική της zone, που λέγεται Angular zone, οπότε ένας timer ή ένα promise που προγραμματίστηκε από αυτόν τον κώδικα τρέχει κι αυτό το callback του εκεί. Όταν τελειώνει η δουλειά μέσα στην Angular zone, η Angular τρέχει ένα πέρασμα change detection.

Δεν αρκεί να φορτωθεί η βιβλιοθήκη Zone.js. Μια εφαρμογή με Angular 21 ή νεότερη μένει zoneless, ακόμα κι όταν κάποια άλλη βιβλιοθήκη φορτώνει το Zone.js, εκτός αν οι providers της περιλαμβάνουν το `provideZoneChangeDetection()`.

Γι' αυτό ο timer με το απλό πεδίο δούλευε στις παλιότερες εφαρμογές:

1. Το callback του timer τελείωνε μέσα στην Angular zone.
2. Η Angular έτρεχε ένα πέρασμα.
3. Με τη στρατηγική `Default` που χρησιμοποιούσαν αυτές οι εφαρμογές, η Angular έλεγχε κάθε component στο οποίο έφτανε το πέρασμα.

Το Zone.js όμως λέει στην Angular μόνο ότι κάποιο callback στη zone της τελείωσε. Δεν ξέρει αν άλλαξε κάτι, οπότε οι εφαρμογές μπορεί να τρέχουν περάσματα που δεν βρίσκουν τίποτα καινούργιο. Επίσης δεν αλλάζει τον τρόπο που δουλεύει το `OnPush`. Ένα component με `OnPush` που δεν το σημάδεψε τίποτα ως dirty προσπερνιέται ακόμα και σε πέρασμα που ξεκίνησε από τη zone, οπότε ένα component με `OnPush`, ένα απλό πεδίο και έναν timer μένει με παλιά τιμή ακόμα και με Zone.js.

Για δουλειά που τρέχει πολύ συχνά, όπως ένας handler για `mousemove`, οι εφαρμογές με zone μπορούν να καλέσουν το `NgZone.runOutsideAngular()` ώστε εκείνο το callback να μην πυροδοτεί περάσματα. Σε εφαρμογή χωρίς Zone.js, δεν υπάρχει zone για να βγεις ή να μπεις. Εκεί, το `NgZone.run()` δεν δίνει ειδοποίηση.

Αυτά δουλεύουν και στις εφαρμογές με zone:

- τα signals
- το `AsyncPipe`
- το `markForCheck()`

Άρα η μετάβαση μιας εφαρμογής εκτός Zone.js δεν απαιτεί να ξαναγράψεις κάθε πεδίο ως signal. Σημαίνει να εξασφαλίσεις ότι κάθε διαδρομή ενημέρωσης δίνει μία από αυτές τις ειδοποιήσεις. Οι reactive forms θέλουν προσοχή σε αυτή τη μετάβαση. Οι αλλαγές από κώδικα, όπως το `setValue()`, ενημερώνουν τη φόρμα. Δεν προγραμματίζουν όμως έλεγχο από μόνες τους. Διάβαζε τις τιμές της φόρμας που χρειάζεται το template μέσα από ένα signal, ή σημάδευε το view όταν αλλάζει η φόρμα.

## Αποσφαλμάτωση μιας παλιάς τιμής {#debugging-a-stale-value}

Όταν η σελίδα δείχνει μια παλιά τιμή, ακολούθησέ τη μέσα από τα ίδια βήματα με το διάγραμμα στην αρχή:

1. **Άλλαξε πραγματικά η τιμή;** Κάνε log ή επιθεώρησέ την. Βεβαιώσου ότι κοιτάς το ίδιο instance του component ή του service που χρησιμοποιεί το template.
2. **Τι ειδοποίησε την Angular;** Ονόμασέ το:
   - ένας listener στο template
   - μια εγγραφή σε signal που διαβάζει το template
   - το `AsyncPipe`
   - μια νέα τιμή input
   - το `markForCheck()`

   Σε εφαρμογή χωρίς Zone.js, το τέλος ενός timer ή ενός promise δεν μετράει.
3. **Επιτρέπεται να ελεγχθεί το view;** Για ένα component με `OnPush`, έλεγξε αν το input του πήρε πράγματι νέο αντικείμενο ή αν κάποιος κώδικας άλλαξε επιτόπου το παλιό.
4. **Διαβάζει το template το signal;** Ένα signal που διαβάζεται σε έναν click handler ή σε ένα service δεν κάνει το template να εξαρτάται από αυτό. Ούτε η αλλαγή ενός αντικειμένου μέσα σε signal ειδοποιεί κανέναν.
5. **Είναι το view ακόμα attached και ζωντανό;** Ένα detached view ή ένα component που έχει καταστραφεί δεν συμμετέχει στα κανονικά περάσματα.
6. **Άλλαξε το αποτέλεσμα του binding;** Ένας έλεγχος που βγάζει το ίδιο αποτέλεσμα δεν γράφει τίποτα στο DOM.
7. **Παίρνει ο browser την ευκαιρία να ζωγραφίσει;** Αν ένα κομμάτι JavaScript που τρέχει πολλή ώρα μπλοκάρει το main thread, το DOM μπορεί να έχει ήδη τη νέα τιμή ενώ η οθόνη δείχνει ακόμα την παλιά.

Τα tests μπορούν να κρύψουν το βήμα 2. Αν ένα test καλεί το `fixture.detectChanges()` μετά από κάθε ανάθεση, επιβάλλει έναν έλεγχο που η πραγματική εφαρμογή δεν παίρνει ποτέ. Έτσι το test περνάει ενώ η σελίδα μένει με παλιά τιμή. Το `TestBed` της Angular τρέχει χωρίς Zone.js από προεπιλογή. Το `await fixture.whenStable()` περιμένει τους ελέγχους που προγραμματίζει η ίδια η Angular, οπότε δοκιμάζει την ίδια διαδρομή ειδοποίησης με την εφαρμογή.

## Εκδόσεις και προεπιλογές της Angular {#angular-versions-and-defaults}

Παλιότερα άρθρα και codebases λένε συχνά «default change detection» για δύο διαφορετικά πράγματα: τον προγραμματισμό ελέγχων μέσω Zone.js, και τον έλεγχο κάθε component σε κάθε πέρασμα. Οι νεότερες εκδόσεις της Angular άλλαξαν αυτές τις προεπιλογές ξεχωριστά:

| Έκδοση | Αλλαγή |
| --- | --- |
| Angular v20 | Οι εφαρμογές μπορούν να αφήσουν το Zone.js με το `provideZonelessChangeDetection()` |
| Angular v21 | Οι νέες εφαρμογές τρέχουν χωρίς Zone.js από προεπιλογή |
| Angular v22 | Αλλάζει η προεπιλεγμένη στρατηγική (δες παρακάτω) |

Στην Angular v22:

- Προεπιλογή είναι το `OnPush`.
- Όταν ένα πέρασμα φτάνει σε ένα view με `Eager`, η Angular το ελέγχει.
- Το `Default` μένει ως deprecated ψευδώνυμο του `Eager`.

Όταν λοιπόν διαβάζεις παλιότερο κώδικα ή απαντήσεις στο διαδίκτυο, ρώτα ποιο από τα δύο εννοούν. Υπάρχουν ακόμα και τα δύο. Συνδυάζονται: μια εφαρμογή με zone μπορεί να έχει components με `OnPush`, και μια εφαρμογή χωρίς Zone.js μπορεί να έχει components με `Eager`.

## Γιατί ο μετρητής έμεινε πίσω {#why-the-count-stayed-stale}

Το board της αρχής είχε μία ανάθεση σε δύο handlers. Ο click handler δούλεψε επειδή ο κώδικας της Angular γύρω από τον listener σημάδεψε το view ως dirty και προγραμμάτισε έναν έλεγχο που έτρεξε μετά τον handler. Το callback του timer έτρεξε ένα δευτερόλεπτο αργότερα χωρίς τίποτα να ειδοποιήσει την Angular, οπότε η νέα τιμή έμενε στη μνήμη μέχρι το επόμενο κλικ.

Κάθε διόρθωση σε αυτό το άρθρο δίνει μια ειδοποίηση με διαφορετικό τρόπο:

- μια εγγραφή σε signal
- ένα νέο αντικείμενο input
- το `AsyncPipe`
- το `markForCheck()`

Όταν μια τιμή στην οθόνη είναι παλιά, ρώτα τι είπε στην Angular να κοιτάξει, και αν το view που την κρατά επιτρεπόταν να ελεγχθεί.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Angular: προεπιλογές χωρίς zone και απαιτήσεις ειδοποίησης](https://angular.dev/guide/zoneless)
- [Angular: παράλειψη υποδέντρων components](https://angular.dev/best-practices/skipping-subtrees)
- [Angular: signals, reactive contexts και ισότητα](https://angular.dev/guide/signals)
- [Angular: AsyncPipe](https://angular.dev/api/common/AsyncPipe)
- [Angular: ChangeDetectorRef](https://angular.dev/api/core/ChangeDetectorRef)
- [Angular: συνεργασία RxJS και signals](https://angular.dev/ecosystem/rxjs-interop)
- [Angular v22.2.1: η προεπιλογή OnPush, το Eager και το deprecated ψευδώνυμο Default](https://github.com/angular/angular/blob/fb7711f87d293ba1a282f21d0e9c1ef651c1b343/packages/core/src/change_detection/constants.ts)
