---
title: "Πώς χωρίζεις μια σελίδα εργασιών σε Angular components"
description: "Αποφάσισε ποιο component κρατά κάθε κομμάτι κατάστασης, σύνδεσε components με typed inputs και outputs, κράτα ζωντανό ένα πρόχειρο επεξεργασίας με το linkedSignal, και βάλε το περιεχόμενο της σελίδας μέσα σε ένα πλαίσιο ενότητας με content projection."
pubDate: "2026-10-06T09:00:00Z"
updatedDate: "2026-11-24"
tags:
  - angular
  - components
audience:
  - frontend
---

Το task board μπορεί:

- να προσθέτει εργασίες
- να ολοκληρώνει εργασίες
- να φιλτράρει εργασίες

Τώρα χρειάζεται έναν τρόπο να μετονομάζεις μία. Ας πούμε ότι:

1. πατάς «Edit» σε μια εργασία
2. γράφεις μισό νέο τίτλο
3. τσεκάρεις το checkbox αυτής της εργασίας, ή αλλάζεις το φίλτρο ώστε η εργασία να βγει από τη λίστα

Πρέπει να επιβιώσει ο μισογραμμένος τίτλος σου; Και αν πατήσεις «Cancel» αντί γι' αυτό, πρέπει να επιστρέψει ο παλιός τίτλος;

Αν χωρίσεις το markup σε περισσότερα αρχεία, αυτό από μόνο του δεν απαντά σε αυτά τα ερωτήματα. Η απάντηση έρχεται όταν αποφασίσεις τρία πράγματα για κάθε κομμάτι δεδομένων:

- ποιο component το κρατά
- ποιο component επιτρέπεται να το αλλάξει
- πόσο ζει

Αυτό το άρθρο περνά από αυτές τις αποφάσεις ενώ φτιάχνει:

- μια γραμμή εργασίας που αναφέρει τα κλικ στη σελίδα
- έναν editor που κρατά ένα ημιτελές πρόχειρο
- ένα μικρό πλαίσιο γύρω από περιεχόμενο που δίνει η σελίδα

Θα χρειαστείς το [άρθρο για το styling](/dump/blog/frontend-evolution-styling/) για το task board και το component `TaskRow` του, την αφετηρία εδώ. Θα χρειαστείς επίσης το [άρθρο για τη συμπεριφορά](/dump/blog/frontend-evolution-behavior/) για τα signals (`signal` και `computed`) που χρησιμοποιεί ο κώδικας της κατάστασης. Τα παραδείγματα χρησιμοποιούν Angular 22.2.1. Αφήνουν έξω τις περισσότερες κλάσεις του Tailwind ώστε ο κώδικας των components να διαβάζεται εύκολα. Αν ακολουθείς το setup του άρθρου για το styling, κράτα τις κλάσεις του στα αντίστοιχα elements.

## Περιεχόμενα {#contents}

1. [Αποφάσισε ποιο component κρατά κάθε κομμάτι κατάστασης](#decide-which-component-holds-each-piece-of-state)
2. [Πέρασε μια εργασία στη γραμμή με ένα input](#pass-a-task-into-the-row-with-an-input)
3. [Ενημέρωσε τη σελίδα για την αλλαγή στο checkbox με ένα output](#report-the-checkbox-with-an-output)
4. [Επεξεργασία, διαγραφή και λεπτομέρειες στη γραμμή](#add-editing-deleting-and-details-to-the-row)
5. [Κράτα έναν ημιτελή τίτλο σε έναν editor](#keep-an-unfinished-title-in-an-editor)
6. [Το περιεχόμενο της σελίδας μέσα σε ένα πλαίσιο ενότητας](#wrap-page-content-with-a-section-frame)
7. [Συναρμολόγηση της σελίδας](#put-the-page-together)
8. [Πότε να βγάλεις ένα component](#when-to-extract-a-component)

## Αποφάσισε ποιο component κρατά κάθε κομμάτι κατάστασης {#decide-which-component-holds-each-piece-of-state}

Πριν γράψεις οποιοδήποτε component, κατέγραψε τα δεδομένα με τα οποία δουλεύει η σελίδα:

- τις ίδιες τις εργασίες. Κάθε εργασία έχει:
  - ένα `id`
  - ένα `title`
  - ένα flag `done`
- την επιλογή του φίλτρου, με τις εξής δυνατές τιμές:
  - όλες οι εργασίες
  - ενεργές εργασίες
  - ολοκληρωμένες εργασίες
- ποια εργασία επεξεργάζεται κάποιος, αν επεξεργάζεται κάποια
- τον τίτλο που γράφει κάποιος αλλά δεν έχει αποθηκεύσει ακόμα
- αν είναι ανοιχτές οι επιπλέον λεπτομέρειες μιας γραμμής

Όλα αυτά διαβάζουν από τις ίδιες εργασίες:

- η λίστα
- το φίλτρο
- το count των εργασιών που απομένουν

Αυτές οι εργασίες είναι οι **αποδεκτές εργασίες** (accepted tasks): η τρέχουσα αποθηκευμένη εκδοχή κάθε εργασίας, σε αντίθεση με μια επεξεργασία που είναι ακόμα σε εξέλιξη.

Δες πού ζει κάθε κομμάτι στη σελίδα αυτού του άρθρου. Ένα βέλος σημαίνει ότι το γονικό component περνά μια εργασία στο θυγατρικό. Το «reports» σημαίνει ότι το θυγατρικό λέει στο γονικό ότι συνέβη κάτι. Το γονικό αποφασίζει τι θα κάνει γι' αυτό.

```text
TaskPage
  holds the accepted tasks, the filter, and which task is being edited
      │
      ├── task → TaskRow
      │           holds whether its details are expanded
      │           reports completion, edit, and delete clicks
      │
      └── task → TaskEditor
                  holds the unfinished title draft
                  reports a saved title or a cancel
```

Ένας χρήσιμος πρακτικός κανόνας: βάλε κάθε κομμάτι κατάστασης στο χαμηλότερο component που βρίσκεται πάνω από όλα τα components που το διαβάζουν και ζει τουλάχιστον όσο χρειάζεται να διατηρηθεί η κατάσταση. Να πώς εφαρμόζεται:

- **Το count και η φιλτραρισμένη λίστα** υπολογίζονται από τις εργασίες με `computed`, οπότε δεν υπάρχει ξεχωριστό αντίγραφο που κάθε αλλαγή πρέπει να θυμηθεί να ενημερώσει.
- **Ποια εργασία επεξεργάζεται κάποιος** ζει στη σελίδα. Το φίλτρο μπορεί να βγάλει μια γραμμή από τη λίστα. Μια γραμμή που βγαίνει καταστρέφεται μαζί με ό,τι κρατά. Ο editor πρέπει να μείνει ανοιχτός όταν συμβεί αυτό, οπότε η σελίδα κρατά την επιλογή.
- **Ο ημιτελής τίτλος** ζει στον editor. Επιτρέπεται να διαφέρει από τον αποδεκτό τίτλο όσο γράφεις. Γίνεται αποδεκτός τίτλος μόνο όταν πατήσεις «Save title». Ο editor δημιουργείται όταν ξεκινά η επεξεργασία και καταστρέφεται όταν τελειώνει, που είναι ακριβώς όσο πρέπει να ζει το πρόχειρο.
- **Το αν οι λεπτομέρειες είναι ανοιχτές** ζει στη γραμμή. Μόνο η γραμμή το διαβάζει. Δεν πειράζει αν χαθεί όταν η γραμμή εξαφανιστεί.

Ο κοινός τύπος της εργασίας είναι αυτός που το άρθρο για το styling μετέφερε στο `task.ts`:

```ts
export interface Task {
  id: number;
  title: string;
  done: boolean;
}
```

## Πέρασε μια εργασία στη γραμμή με ένα input {#pass-a-task-into-the-row-with-an-input}

Ένα component είναι **γονικό** ενός άλλου όταν χρησιμοποιεί στο template του το tag εκείνου του άλλου component. Το template της σελίδας θα περιέχει το `<task-row>`, οπότε η σελίδα είναι το γονικό της γραμμής. Η γραμμή είναι το **θυγατρικό** της.

Η γραμμή του άρθρου για το styling έχει ήδη ένα input και ένα output. Αυτή η ενότητα και η επόμενη την ξαναχτίζουν ένα κομμάτι τη φορά, ώστε να δεις τι κάνει το καθένα.

Η γραμμή χρειάζεται ένα πράγμα από τη σελίδα: την εργασία που θα δείξει. Ένα **input** είναι μια τιμή με όνομα που ένα γονικό component περνά σε ένα θυγατρικό. Αυτή είναι η πιο μικρή εκδοχή της γραμμής:

```ts
import { Component, input } from "@angular/core";
import type { Task } from "./task";

@Component({
  selector: "task-row",
  template: `
    <label>
      <input type="checkbox" [checked]="task().done" />
      <span>{{ task().title }}</span>
    </label>
  `,
})
export class TaskRow {
  readonly task = input.required<Task>();
}
```

Και έτσι περνά η σελίδα μια εργασία, μέσα στο loop `@for` της πάνω στις ορατές εργασίες:

```html
<task-row [task]="task" />
```

Πρόσεξε τρία πράγματα:

- Το `input.required<Task>()` δηλώνει ένα input με όνομα `task` που κρατά ένα `Task`. Το «required» σημαίνει ότι η σελίδα πρέπει να περνά μια εργασία σε κάθε `<task-row>` μέσω του `[task]`. Αν αφήσεις έξω το `[task]`, το template δεν κάνει compile.
- Ένα input είναι ένα signal μόνο για ανάγνωση, οπότε η γραμμή το διαβάζει καλώντας το: `task().title`.
- Στο `[task]="task"`, η αριστερή πλευρά είναι το όνομα του input της γραμμής. Η δεξιά πλευρά είναι η μεταβλητή του loop της σελίδας. Το `/>` στο τέλος κλείνει το tag μονομιάς, κάτι που η Angular επιτρέπει για tags components.

Η γραμμή τώρα δείχνει τη σωστή κατάσταση του checkbox. Αν όμως τσεκάρεις το checkbox, αλλάζει μόνο το checkbox στην οθόνη. Τίποτα δεν ενημερώνει τη σελίδα, οπότε η τιμή `done` της εργασίας και το count μένουν ίδια. Η επόμενη ενότητα το διορθώνει.

### Η γραμμή παίρνει το αντικείμενο της σελίδας, όχι αντίγραφο {#the-row-gets-the-pages-object-not-a-copy}

Το signal του input δεν έχει μέθοδο `set`, οπότε η γραμμή δεν μπορεί να αντικαταστήσει την εργασία που της δόθηκε. Μπορεί όμως ακόμα να αλλάξει τα πεδία αυτής της εργασίας. Η ανάθεση `this.task().title = "x"` μέσα στη γραμμή κάνει κανονικά compile. Αυτή η ανάθεση αλλάζει το ίδιο αντικείμενο που κρατά η σελίδα στον πίνακα `tasks`, γιατί όταν περνάς ένα αντικείμενο σε ένα input περνάς μια αναφορά σε αυτό, όχι ένα αντίγραφο. Το [άρθρο για τις τιμές και την ταυτότητα](/dump/blog/values-references-and-identity/) εξηγεί γιατί μια τέτοια αλλαγή ξεφεύγει και από τα signals της σελίδας.

Γι' αυτό η γραμμή ακολουθεί έναν κανόνα που η Angular δεν επιβάλλει: διαβάζει την εργασία και αναφέρει τι έκανε ο χρήστης. Η σελίδα είναι το μόνο component που αλλάζει εργασίες. Η σελίδα το κάνει αντικαθιστώντας αντικείμενα εργασιών.

## Ενημέρωσε τη σελίδα για την αλλαγή στο checkbox με ένα output {#report-the-checkbox-with-an-output}

Ένα **output** είναι ένα event με όνομα που ένα θυγατρικό component στέλνει στο γονικό του. Πρόσθεσε ένα στη γραμμή και κάνε το emit όταν αλλάζει το checkbox:

```ts
import { Component, input, output } from "@angular/core";
import type { Task } from "./task";

@Component({
  selector: "task-row",
  template: `
    <label>
      <input
        #checkbox
        type="checkbox"
        [checked]="task().done"
        (change)="doneChange.emit(checkbox.checked)"
      />
      <span>{{ task().title }}</span>
    </label>
  `,
})
export class TaskRow {
  readonly task = input.required<Task>();
  readonly doneChange = output<boolean>();
}
```

Η σελίδα ακούει με παρενθέσεις, την ίδια σύνταξη που χρησιμοποιεί για native events όπως το `(change)`:

```html
<task-row [task]="task" (doneChange)="setDone(task, $event, filterSelect)" />
```

Αυτό συμβαίνει όταν τσεκάρεις το checkbox:

1. Ο browser πυροδοτεί ένα event `change` στο native checkbox.
2. Το binding `(change)` της γραμμής τρέχει το `doneChange.emit(checkbox.checked)`. Το `#checkbox` δίνει όνομα στο native element του input, ώστε το template να μπορεί να διαβάσει την ιδιότητά του `checked`.
3. Η Angular καλεί τον listener `(doneChange)` της σελίδας. Εκεί, το `$event` είναι το boolean που έκανε emit η γραμμή, όχι ένα native `Event` του DOM.
4. Η μέθοδος `setDone` της σελίδας, ίδια όπως ήταν στο board, αντικαθιστά εκείνη την εργασία με ένα νέο αντικείμενο. Αντιγράφει στο νέο αντικείμενο την τιμή `done` που έστειλε η γραμμή.
5. Το signal `tasks` αλλάζει, οπότε ενημερώνονται το count και η φιλτραρισμένη λίστα. Η γραμμή παίρνει το νέο αντικείμενο εργασίας μέσα από το input της.

Το `emit()` ειδοποιεί μόνο τη σελίδα για την αλλαγή. Αν η σελίδα δεν άκουγε το `(doneChange)`, το βήμα 4 δεν θα γινόταν ποτέ. Το checkbox θα έδειχνε τσεκαρισμένο, αλλά η τιμή `done` της εργασίας και το count θα έμεναν ίδια.

### Τα outputs δεν κάνουν bubble {#outputs-dont-bubble}

Αν έχεις δουλέψει με events του DOM, μπορεί να περιμένεις να πιάσεις το output κάθε γραμμής σε ένα element που τις περιέχει, όπως ένα `click` ανεβαίνει (bubble) από ένα κουμπί στο γονικό του `<ul>`. Τα outputs της Angular δεν κάνουν bubble. Ένα `(doneChange)` στο `<ul>` δεν πυροδοτείται ποτέ. Ακούς πάνω στο ίδιο το element `<task-row>`.

Αυτό σημαίνει επίσης ότι ένα component που βρίσκεται ανάμεσα στη σελίδα και τη γραμμή πρέπει να δηλώσει δικό του output και να το κάνει ξανά emit κάθε φορά που πυροδοτείται το output της γραμμής. Αν το κάνεις μία φορά, δεν πειράζει. Αν όμως ένα component στη μέση δεν κάνει τίποτα άλλο από το να περνά inputs προς τα κάτω και outputs προς τα πάνω, αξίζει να αναρωτηθείς αν πρέπει να υπάρχει καν. Ένα τέτοιο component προσθέτει ένα αρχείο χωρίς να μειώνει τη δουλειά του γονικού.

## Επεξεργασία, διαγραφή και λεπτομέρειες στη γραμμή {#add-editing-deleting-and-details-to-the-row}

Η γραμμή χρειάζεται τρεις ακόμα αλληλεπιδράσεις:

- ένα κουμπί «Edit»
- ένα κουμπί «Delete»
- ένα κουμπί «Details» που δείχνει το ID της εργασίας

Αυτή είναι η τελική γραμμή, αποθηκευμένη στο `task-row.ts`:

```ts
import { Component, input, output, signal } from "@angular/core";
import type { Task } from "./task";

@Component({
  selector: "task-row",
  template: `
    <label>
      <input
        #checkbox
        type="checkbox"
        [checked]="task().done"
        (change)="doneChange.emit(checkbox.checked)"
      />
      <span>{{ task().title }}</span>
    </label>
    <button
      type="button"
      [disabled]="!canEdit()"
      [attr.aria-label]="'Edit ' + task().title"
      (click)="editRequested.emit()"
    >
      Edit
    </button>
    <button
      type="button"
      [attr.aria-expanded]="detailsOpen()"
      [attr.aria-controls]="'task-details-' + task().id"
      (click)="toggleDetails()"
    >
      Details
    </button>
    <button
      type="button"
      [attr.aria-label]="'Delete ' + task().title"
      (click)="deleteRequested.emit()"
    >
      Delete
    </button>
    <p [id]="'task-details-' + task().id" [hidden]="!detailsOpen()">
      Task identifier: {{ task().id }}
    </p>
  `,
})
export class TaskRow {
  readonly task = input.required<Task>();
  readonly canEdit = input(true);
  readonly doneChange = output<boolean>();
  readonly editRequested = output<void>();
  readonly deleteRequested = output<void>();
  readonly detailsOpen = signal(false);

  toggleDetails(): void {
    this.detailsOpen.set(!this.detailsOpen());
  }
}
```

Τι να προσέξεις:

- **Το `canEdit` έχει προεπιλεγμένη τιμή.** Το `input(true)` δηλώνει ένα προαιρετικό input που ξεκινά ως `true`. Η σελίδα περνά `false` όσο είναι ανοιχτός ένας editor, κάτι που απενεργοποιεί κάθε κουμπί «Edit», ώστε να μπορείς να επεξεργάζεσαι μόνο μία εργασία τη φορά.
- **Τα `editRequested` και `deleteRequested` δεν μεταφέρουν τιμή.** Το `output<void>()` σημαίνει ότι το `emit()` δεν στέλνει τίποτα. Η σελίδα ξέρει ήδη ποια εργασία δείχνει κάθε γραμμή, γιατί απέδωσε τη γραμμή από τη δική της μεταβλητή του loop.
- **Το `detailsOpen` μένει στη γραμμή.** Το κλικ στο «Details» αλλάζει ένα signal μέσα στη γραμμή. Η σελίδα δεν το μαθαίνει ποτέ, γιατί κανείς άλλος δεν χρειάζεται να το ξέρει.
- **Κάποια bindings χρησιμοποιούν `attr.`** Τα `[checked]` και `[disabled]` ορίζουν ιδιότητες στο element του DOM. Το `[attr.aria-label]` ορίζει αντί γι' αυτό ένα attribute της HTML, που είναι ο τρόπος με τον οποίο γράφονται οι τιμές ARIA.
- **Τα attributes ARIA περιγράφουν τα κουμπιά στους screen readers.** Σε κάθε γραμμή υπάρχει ένα κουμπί «Edit». Με το `aria-label` ο screen reader ανακοινώνει σε ποια εργασία αντιστοιχεί το κουμπί, για παράδειγμα «Edit Read the DOM article». Το `aria-expanded` λέει στους screen readers αν οι λεπτομέρειες φαίνονται αυτή τη στιγμή. Το `aria-controls` δείχνει στο `id` της παραγράφου που το κουμπί «Details» εμφανίζει ή κρύβει.

Η σελίδα τώρα αποδίδει κάθε γραμμή έτσι:

```html
<task-row
  [task]="task"
  [canEdit]="editingId() === undefined"
  (doneChange)="setDone(task, $event, filterSelect)"
  (editRequested)="startEditing(task.id)"
  (deleteRequested)="removeTask(task.id, filterSelect)"
/>
```

Αυτά είναι νέα μέλη της σελίδας:

- `editingId`
- `startEditing`
- `removeTask`

Η [Συναρμολόγηση της σελίδας](#put-the-page-together) τα προσθέτει.

## Κράτα έναν ημιτελή τίτλο σε έναν editor {#keep-an-unfinished-title-in-an-editor}

Ο πιο απλός τρόπος να μετονομάσεις μια εργασία θα ήταν να γράφεις κατευθείαν στο `title` του αντικειμένου της εργασίας. Τότε όμως κάθε πάτημα πλήκτρου θα άλλαζε αμέσως την αποδεκτή εργασία. Με το κουμπί «Cancel» δεν θα μπορούσες να επαναφέρεις τον προηγούμενο τίτλο.

Γι' αυτό ο editor κρατά ένα ξεχωριστό string, το **πρόχειρο** (draft), και αλλάζει μόνο αυτό. Το κλικ στο «Save title» στέλνει το πρόχειρο στη σελίδα. Το κλικ στο «Cancel» δεν στέλνει τίποτα. Η σελίδα μένει το μόνο component που αλλάζει εργασίες.

Αυτή είναι η διάρκεια ζωής που πρέπει να έχουν ο editor και το πρόχειρό του:

1. Το κλικ στο «Edit» δημιουργεί έναν editor και ξεκινά το πρόχειρό του από τον τίτλο εκείνης της εργασίας.
2. Η πληκτρολόγηση αλλάζει το πρόχειρο, όχι την αποδεκτή εργασία.
3. Το τσεκάρισμα του checkbox της εργασίας ή η αλλαγή του φίλτρου αφήνει ίδιο το πρόχειρο.
4. Το «Save title» ενημερώνει τον αποδεκτό τίτλο και κλείνει τον editor. Το «Cancel» τον κλείνει χωρίς να ενημερώσει τίποτα.
5. Το κλείσιμο καταστρέφει τον editor. Μια νέα επεξεργασία δημιουργεί έναν καινούργιο editor με καινούργιο πρόχειρο.

### Ξεκίνα το πρόχειρο με linkedSignal {#start-the-draft-with-linkedsignal}

Το πρόχειρο πρέπει να ξεκινά από τον τίτλο της εργασίας. Πρέπει επίσης να αλλάζει καθώς γράφεις. Σε ένα απλό `computed` δεν μπορείς να γράψεις. Ένα απλό `signal` δεν ξέρει τίποτα για την εργασία. Το `linkedSignal` είναι και τα δύο: εγγράψιμο όπως ένα `signal`, και παράγεται από την εργασία όπως ένα `computed`. Γράφεις σε αυτό με `set`. Η Angular το ξαναϋπολογίζει από άλλα signals κάθε φορά που αλλάζουν. Ένας νέος υπολογισμός αντικαθιστά ό,τι γράφτηκε τελευταίο.

Αυτή είναι η πρώτη εκδοχή του editor, αποθηκευμένη στο `task-editor.ts`:

```ts
import { Component, input, linkedSignal, output } from "@angular/core";
import type { Task } from "./task";

@Component({
  selector: "task-editor",
  template: `
    <form (submit)="submitTitle($event, titleInput)">
      <label for="draft-title">New task title</label>
      <input
        #titleInput
        id="draft-title"
        name="title"
        type="text"
        required
        [value]="draftTitle()"
        (input)="draftTitle.set(titleInput.value); titleInput.setCustomValidity('')"
      />
      <button type="submit">Save title</button>
      <button type="button" (click)="cancelled.emit()">Cancel</button>
    </form>
  `,
})
export class TaskEditor {
  readonly task = input.required<Task>();
  readonly titleSubmitted = output<string>();
  readonly cancelled = output<void>();
  readonly draftTitle = linkedSignal(() => this.task().title);

  submitTitle(event: SubmitEvent, titleInput: HTMLInputElement): void {
    event.preventDefault();
    const title = this.draftTitle().trim();

    if (title === "") {
      titleInput.setCustomValidity("Enter a task title.");
      titleInput.reportValidity();
      return;
    }

    this.titleSubmitted.emit(title);
  }
}
```

Τι να προσέξεις:

- Το `linkedSignal(() => this.task().title)` ξεκινά το πρόχειρο από τον τίτλο της εργασίας. Το `linkedSignal` ξαναϋπολογίζει το πρόχειρο κάθε φορά που αλλάζει το `task`.
- Το `[value]="draftTitle()"` βάζει το πρόχειρο στο πεδίο κειμένου. Το binding `(input)` αποθηκεύει την τρέχουσα τιμή του πεδίου με `draftTitle.set(...)` κάθε φορά που αλλάζει το κείμενο.
- Το «Save title» κάνει emit το πρόχειρο χωρίς τα κενά στις άκρες μέσω του `titleSubmitted`. Το «Cancel» κάνει emit το `cancelled` χωρίς τιμή.
- Ο έλεγχος για κενό τίτλο χρησιμοποιεί την ίδια επικύρωση του browser με τη φόρμα προσθήκης του board. Το [άρθρο για τις φόρμες](/dump/blog/forms-and-validation/) καλύπτει αναλυτικά την επικύρωση.

### Το τσεκάρισμα του checkbox σβήνει το πρόχειρο {#ticking-the-checkbox-wipes-the-draft}

Αυτή η εκδοχή έχει ένα bug. Δοκίμασέ το:

1. Άνοιξε τον editor για το «Read the DOM article».
2. Άλλαξε το πεδίο σε «Διάβασε τις σημειώσεις για το DOM».
3. Τσέκαρε το checkbox αυτής της εργασίας στη λίστα.

Το πεδίο πηδάει πίσω στο «Read the DOM article». Να γιατί:

1. Η γραμμή κάνει emit το `doneChange`. Το `setDone` της σελίδας αντικαθιστά την εργασία με ένα νέο αντικείμενο, `{ ...task, done: true }`.
2. Η σελίδα περνά την εργασία που επεξεργάζεσαι στο input `task` του editor, οπότε ο editor παίρνει αυτό το νέο αντικείμενο.
3. Το `draftTitle` διαβάζει το `this.task()`, οπότε ξαναϋπολογίζεται. Επιστρέφει το `title` του νέου αντικειμένου, που είναι ο αποδεκτός τίτλος. Ό,τι έγραψες χάθηκε.

Το πρόχειρο πρέπει να ξεκινά από την αρχή μόνο όταν ο editor περνά σε άλλη εργασία. Όταν η ίδια εργασία επιστρέφει ως νέο αντικείμενο, το πρόχειρο πρέπει να κρατά ό,τι έγραψες.

### Κράτα το πρόχειρο για την ίδια εργασία {#keep-the-draft-for-the-same-task}

Η μεγαλύτερη μορφή του `linkedSignal` δέχεται ένα αντικείμενο με δύο ιδιότητες. Το `source` είναι το signal που παρακολουθεί η Angular. Η συνάρτηση `computation` παίρνει τη νέα τιμή του source και το όρισμα `previous`. Όταν υπάρχει, το `previous` κρατά την προηγούμενη τιμή του source και την πιο πρόσφατη τιμή του προχείρου. Αντικατέστησε τη γραμμή του `draftTitle` με αυτό:

```ts
readonly draftTitle = linkedSignal<Task, string>({
  source: this.task,
  computation: (task, previous) => {
    if (previous !== undefined && previous.source.id === task.id) {
      return previous.value;
    }

    return task.title;
  },
});
```

Το όρισμα `previous` έχει δύο πεδία:

- Το `previous.source` είναι η εργασία που είδε ο υπολογισμός την προηγούμενη φορά.
- Το `previous.value` είναι η τρέχουσα τιμή του προχείρου, μαζί με ό,τι έγραψες με `set`.

Στον πρώτο υπολογισμό απ' όλους δεν υπάρχει προηγούμενη φορά, οπότε το `previous` είναι `undefined`. Το κομμάτι `<Task, string>` δίνει τον τύπο του source και τον τύπο του προχείρου. Η Angular χρειάζεται να είναι γραμμένοι και οι δύο όταν ο υπολογισμός χρησιμοποιεί το `previous`.

Αυτό είναι το ίδιο σενάριο με τη διόρθωση, βήμα βήμα:

1. Πατάς «Edit». Η σελίδα δημιουργεί τον editor και περνά στο input `task` του το αντικείμενο της εργασίας με τίτλο «Read the DOM article».
2. Το template διαβάζει το `draftTitle()` για πρώτη φορά. Το `previous` είναι `undefined`, οπότε ο υπολογισμός επιστρέφει το `task.title`, «Read the DOM article».
3. Αλλάζεις το πεδίο σε «Διάβασε τις σημειώσεις για το DOM». Κάθε αλλαγή στο πεδίο καλεί το `draftTitle.set(...)` με ολόκληρο το νέο κείμενο.
4. Τσεκάρεις το checkbox. Η σελίδα αντικαθιστά την εργασία. Το input `task` του editor παίρνει το νέο αντικείμενο. Ο υπολογισμός τρέχει ξανά: το `previous.source.id` είναι `1` και το `task.id` είναι `1`, οπότε επιστρέφει το `previous.value`, «Διάβασε τις σημειώσεις για το DOM». Το πρόχειρό σου επιβιώνει.
5. Πατάς «Save title». Ο editor κάνει emit το «Διάβασε τις σημειώσεις για το DOM». Η σελίδα μετονομάζει την εργασία. Η εργασία κρατά το `done: true`, γιατί η σελίδα αντιγράφει την τρέχουσα εργασία και αντικαθιστά μόνο τον τίτλο της.

### Μία επεξεργασία τη φορά {#one-edit-at-a-time}

Αν το input `task` του editor περνούσε σε μια εργασία με διαφορετικό ID, ο υπολογισμός θα ξεκινούσε ένα νέο πρόχειρο από τον τίτλο εκείνης της εργασίας. Αυτό θα πετούσε σιωπηλά μια ημιτελή επεξεργασία. Γι' αυτό η σελίδα το αποτρέπει: όσο είναι ανοιχτός ένας editor, το κουμπί «Edit» κάθε γραμμής είναι απενεργοποιημένο μέσω του `canEdit`.

Όταν πατάς «Save title» ή «Cancel», η σελίδα καταστρέφει τον editor. Ένα νέο κλικ στο «Edit» δημιουργεί έναν νέο editor του οποίου το πρόχειρο ξεκινά από τον αποδεκτό τίτλο, ακόμα και για την ίδια εργασία.

Αυτός ο κανόνας αρκεί εδώ, γιατί τίποτα άλλο δεν αλλάζει έναν τίτλο όσο γράφεις. Μια σελίδα που έπαιρνε επίσης αλλαγές τίτλων από έναν server θα χρειαζόταν δικό της κανόνα για το τι γίνεται σε ένα πρόχειρο όταν συμβαίνει αυτό.

### Πόσο ζει κάθε κομμάτι κατάστασης {#how-long-each-piece-of-state-lives}

Η γραμμή και ο editor ζουν για διαφορετικό χρονικό διάστημα:

- Η λίστα αποδίδει τις γραμμές με `@for (...; track task.id)`. Επειδή οι γραμμές αντιστοιχίζονται με βάση το ID, μια γραμμή κρατά το instance της, και τις ανοιχτές λεπτομέρειές της, όταν η σελίδα αντικαθιστά την εργασία της με ένα νέο αντικείμενο που έχει το ίδιο ID.
- Όταν το φίλτρο βγάζει μια εργασία από την ορατή λίστα, η γραμμή της καταστρέφεται. Αν η εργασία ξαναφανεί, δημιουργείται νέα γραμμή. Στη νέα γραμμή, οι λεπτομέρειες είναι πάλι κλειστές.
- Ο editor βρίσκεται έξω από τη φιλτραρισμένη λίστα, οπότε το φιλτράρισμα δεν τον καταστρέφει ποτέ. Το πρόχειρο επιβιώνει.

Όλη αυτή η κατάσταση βρίσκεται στη μνήμη. Αν φορτώσεις ξανά τη σελίδα, ξεκινά από την αρχή με τις δύο εργασίες του δείγματος.

### Μετακίνησε το focus στον editor {#move-focus-into-the-editor}

Όταν εμφανίζεται ο editor, οι χρήστες του πληκτρολογίου και των screen readers πρέπει να καταλήγουν στο πεδίο κειμένου του αντί να πρέπει να το βρουν. Αυτό θέλει τρία ακόμα κομμάτια της Angular:

- `ElementRef`
- `afterNextRender`
- `viewChild`

Πρόσθεσέ τα στη λίστα των imports του editor. Μετά πρόσθεσε αυτά τα μέλη στην κλάση:

```ts
readonly titleInput = viewChild.required<ElementRef<HTMLInputElement>>("titleInput");

constructor() {
  afterNextRender(() => {
    const inputElement = this.titleInput().nativeElement;
    inputElement.focus();
  });
}
```

Τι κάνει το καθένα:

- Το `viewChild.required(...)` βρίσκει το element με το σημάδι `#titleInput` στο template του ίδιου του editor. Επιστρέφει ένα `ElementRef`, ένα μικρό αντικείμενο που κρατά το πραγματικό `<input>` στην ιδιότητα `nativeElement`.
- Ο constructor τρέχει όταν η Angular δημιουργεί το instance του editor. Εκείνη τη στιγμή, η Angular δεν έχει δημιουργήσει ακόμα τα elements του template, οπότε δεν υπάρχει input για να πάρει focus.
- Το `afterNextRender` καταχωρεί ένα callback που τρέχει μία φορά, αφού η Angular τελειώσει την επόμενη ενημέρωση της σελίδας. Μέχρι να τρέξει το callback, η Angular έχει ήδη δημιουργήσει το input. Η Angular χρειάζεται να κληθεί το `afterNextRender` όσο δημιουργεί το component, γι' αυτό η κλήση βρίσκεται στον constructor.

## Το περιεχόμενο της σελίδας μέσα σε ένα πλαίσιο ενότητας {#wrap-page-content-with-a-section-frame}

Η λίστα εργασιών και ο editor χρειάζονται και οι δύο το ίδιο πλαίσιο: ένα header με έναν τίτλο από τη μία πλευρά και μερικές ενέργειες από την άλλη, και μετά το κύριο περιεχόμενο. Θα μπορούσες να φτιάξεις αυτό το πλαίσιο με inputs για:

- το κείμενο του τίτλου
- το επίπεδο του τίτλου
- τις ετικέτες των κουμπιών
- τους handlers των κουμπιών

Τότε όμως το πλαίσιο θα κατέληγε να ξαναφτιάχνει markup που η σελίδα μπορεί ήδη να γράψει.

Αντί γι' αυτό, η σελίδα γράφει κανονικό markup ανάμεσα στο tag που ανοίγει και στο tag που κλείνει το πλαίσιο. Το πλαίσιο σημειώνει πού πηγαίνει αυτό το markup. Η Angular το λέει αυτό **content projection**. Αποθήκευσε το πλαίσιο στο `task-section.ts`:

```ts
import { Component, input } from "@angular/core";

@Component({
  selector: "task-section",
  template: `
    <section [attr.aria-labelledby]="labelledBy()">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <ng-content select="[data-section-heading]" />
        <div>
          <ng-content select="[data-section-actions]" />
        </div>
      </header>
      <ng-content />
    </section>
  `,
})
export class TaskSection {
  readonly labelledBy = input.required<string>();
}
```

Το header κρατά τις κλάσεις του Tailwind, γιατί η τοποθέτηση του τίτλου και των ενεργειών δίπλα δίπλα είναι όλη η δουλειά του πλαισίου.

Έτσι το χρησιμοποιεί η σελίδα για τον editor:

```html
@if (editingTask(); as task) {
  <task-section labelledBy="editor-heading">
    <h2 data-section-heading id="editor-heading">Edit task {{ task.id }}</h2>
    <button data-section-actions type="button" (click)="removeTask(task.id, filterSelect)">
      Delete task
    </button>
    <task-editor
      [task]="task"
      (titleSubmitted)="renameTask(task.id, $event, filterSelect)"
      (cancelled)="closeEditor(filterSelect)"
    />
  </task-section>
}
```

Τι να προσέξεις:

- **Κάθε `<ng-content>` είναι ένα slot.** Το `select` δέχεται έναν CSS selector. Το `[data-section-heading]` ταιριάζει σε elements που έχουν αυτό το attribute. Έτσι το `<h2>` μπαίνει στο slot του τίτλου και το κουμπί μπαίνει στο slot των ενεργειών. Τα ονόματα `data-section-*` είναι δικά αυτού του παραδείγματος. Οποιοδήποτε attribute θα δούλευε.
- **Ό,τι δεν ταιριάζει σε κανένα `select` μπαίνει στο απλό `<ng-content />`.** Εδώ αυτό είναι ο editor.
- **Το `<ng-content>` δεν είναι element.** Η Angular το αντικαθιστά στο build με το περιεχόμενο του projection, οπότε δεν προσθέτει τίποτα στο DOM. Το `<header>` και το `<div>` των ενεργειών έρχονται από το δικό του template του πλαισίου.
- **Το `labelledBy="editor-heading"` δεν έχει αγκύλες**, οπότε περνά στο input το απλό string `editor-heading`. Το πλαίσιο το βάζει στο `aria-labelledby`, που λέει στους screen readers να ονομάσουν την ενότητα με το κείμενο του τίτλου που έχει αυτό το `id`.
- **Το `@if (editingTask(); as task)`** αποδίδει το block μόνο όσο κάποιος επεξεργάζεται μια εργασία. Το `as task` δίνει όνομα σε αυτή την εργασία ώστε να μπορεί να τη χρησιμοποιήσει το block.

### Το markup του projection χρησιμοποιεί τα δεδομένα και τις μεθόδους της σελίδας {#projected-markup-uses-the-pages-data-and-methods}

Το κουμπί «Delete task» αποδίδεται μέσα στο `TaskSection`. Είναι όμως γραμμένο στο template της σελίδας. Άρα τα `task.id` και `removeTask(...)` έρχονται από τη σελίδα. Το `TaskSection` δεν έχει `task` ούτε μέθοδο `removeTask`. Δεν τα χρειάζεται. Το ίδιο ισχύει για το `{{ task.id }}` στον τίτλο.

Όταν διαβάζεις ένα template, το component που περιέχει κάποιο περιεχόμενο δεν είναι απαραίτητα αυτό που δίνει τα δεδομένα και τους handlers του. Δες σε ποιο template είναι γραμμένο το markup.

Η Angular δημιουργεί πάντα το περιεχόμενο του projection, ακόμα κι αν το πλαίσιο κρύβει το `<ng-content>` του. Γι' αυτό η σελίδα βάζει ολόκληρη την ενότητα μέσα στο δικό της `@if`. Όταν δεν επεξεργάζεσαι καμία εργασία, ο editor δεν δημιουργείται καθόλου. Το κλείσιμο του editor τον καταστρέφει μαζί με το πρόχειρό του.

## Συναρμολόγηση της σελίδας {#put-the-page-together}

Η σελίδα είναι το board από το άρθρο για το styling με μερικές προσθήκες, μετονομασμένο σε `TaskPage` στο `task-page.ts`. Αυτή είναι η αρχή της κλάσης, με το template να λείπει μέχρι πιο κάτω:

```ts
import { Component, computed, signal } from "@angular/core";
import type { Task } from "./task";
import { TaskEditor } from "./task-editor";
import { TaskRow } from "./task-row";
import { TaskSection } from "./task-section";

type TaskFilter = "all" | "active" | "completed";

@Component({
  selector: "task-page",
  imports: [TaskEditor, TaskRow, TaskSection],
  template: `...`,
})
export class TaskPage {
  readonly tasks = signal<Task[]>([
    { id: 1, title: "Read the DOM article", done: false },
    { id: 2, title: "Review the CSS layout", done: false },
  ]);
  readonly filter = signal<TaskFilter>("all");
  readonly editingId = signal<number | undefined>(undefined);
  private nextId = 3;

  readonly editingTask = computed(() => {
    const id = this.editingId();
    for (const task of this.tasks()) {
      if (task.id === id) {
        return task;
      }
    }
    return undefined;
  });

  // remaining, visibleTasks, addTask, setFilter, and setDone stay as they were in the board.
}
```

Τι είναι καινούργιο:

- Η σελίδα ξεκινά με δύο εργασίες δείγματος, ώστε οι γραμμές και ο editor να έχουν κάτι να δείξουν. Το `nextId` ξεκινά μετά από αυτές.
- Το `editingId` κρατά το ID της εργασίας που επεξεργάζεσαι, ή `undefined` όταν δεν επεξεργάζεσαι καμία.
- Το `editingTask` ψάχνει αυτό το ID στις τρέχουσες εργασίες. Κάθε φορά που η σελίδα αντικαθιστά την εργασία, το `editingTask` επιστρέφει το νέο αντικείμενο, και έτσι το παίρνει το input `task` του editor.

Μετά πρόσθεσε τις μεθόδους που καλούν τα outputs της γραμμής και του editor:

```ts
startEditing(id: number): void {
  this.editingId.set(id);
}

renameTask(id: number, title: string, filterSelect: HTMLSelectElement): void {
  this.tasks.update((current) => {
    const next: Task[] = [];
    for (const task of current) {
      if (task.id === id) {
        next.push({ ...task, title });
      } else {
        next.push(task);
      }
    }
    return next;
  });

  this.closeEditor(filterSelect);
}

closeEditor(filterSelect: HTMLSelectElement): void {
  this.editingId.set(undefined);
  filterSelect.focus();
}

removeTask(id: number, filterSelect: HTMLSelectElement): void {
  this.tasks.update((current) => {
    const next: Task[] = [];
    for (const task of current) {
      if (task.id !== id) {
        next.push(task);
      }
    }
    return next;
  });

  if (this.editingId() === id) {
    this.editingId.set(undefined);
  }
  filterSelect.focus();
}
```

Τι να προσέξεις:

- Το `renameTask` αντιγράφει την τρέχουσα εργασία με `...task` και αντικαθιστά μόνο το `title`, οπότε μια εργασία που τσέκαρες όσο την επεξεργαζόσουν μένει ολοκληρωμένη.
- Η διαγραφή της εργασίας που επεξεργάζεσαι κλείνει και τον editor, ώστε ένα πρόχειρο να μην μπορεί ποτέ να αποθηκευτεί σε μια εργασία που η σελίδα έχει αφαιρέσει.
- Όλα αυτά αφαιρούν το κουμπί που μόλις πατήθηκε, είτε μαζί με τη γραμμή του είτε μαζί με τον editor:
  - «Save title»
  - «Cancel»
  - «Delete» ή «Delete task»

  Η μετακίνηση του focus στο φίλτρο κρατά τους χρήστες του πληκτρολογίου σε ένα χρήσιμο σημείο, αντί το focus να χαθεί στην κορυφή της σελίδας.

Το template έχει δύο ενότητες μέσα στο `<main>`. Η πρώτη είναι η λίστα εργασιών, τώρα μέσα στο `<task-section>` με το φίλτρο ως ενέργειά της:

```html
<main>
  <task-section labelledBy="tasks-heading">
    <h1 data-section-heading id="tasks-heading">Task notes</h1>
    <div data-section-actions>
      <label for="task-filter">Show tasks</label>
      <select
        #filterSelect
        id="task-filter"
        [value]="filter()"
        (change)="setFilter(filterSelect.value)"
      >
        <option value="all">All</option>
        <option value="active">Active</option>
        <option value="completed">Completed</option>
      </select>
    </div>

    <!-- The add-task form from the board goes here, unchanged. -->

    <p aria-live="polite">Remaining tasks: {{ remaining() }}</p>
    @if (editingTask()) {
      <p>Save or cancel the current edit before starting another.</p>
    }
    <ul id="task-list" role="list">
      @for (task of visibleTasks(); track task.id) {
        <li>
          <task-row
            [task]="task"
            [canEdit]="editingId() === undefined"
            (doneChange)="setDone(task, $event, filterSelect)"
            (editRequested)="startEditing(task.id)"
            (deleteRequested)="removeTask(task.id, filterSelect)"
          />
        </li>
      }
    </ul>
    <p [hidden]="visibleTasks().length > 0">No tasks to show.</p>
  </task-section>
```

Η δεύτερη είναι η ενότητα του editor από [Το περιεχόμενο της σελίδας μέσα σε ένα πλαίσιο ενότητας](#wrap-page-content-with-a-section-frame). Βάλ' τη μετά την ενότητα της λίστας και μετά κλείσε το `</main>`. Επειδή η ενότητα του editor βρίσκεται έξω από το loop `@for`, το φιλτράρισμα της λίστας δεν την αγγίζει ποτέ.

Το `#filterSelect` δηλώνεται μέσα στην πρώτη ενότητα, αλλά η ενότητα του editor μπορεί ακόμα να το χρησιμοποιήσει. Ένα template reference που δηλώνεται έξω από οποιοδήποτε block `@if` ή `@for` είναι ορατό παντού σε εκείνο το template, και μέσα σε αυτά τα blocks. Το markup ανάμεσα στα tags ενός component, όπως το περιεχόμενο του `<task-section>`, μετράει ακόμα ως μέρος του template της σελίδας.

Τέλος, στο entry point της εφαρμογής, κάνε bootstrap το `TaskPage` αντί για το `TaskBoard`. Στη σελίδα που φιλοξενεί την εφαρμογή, άλλαξε το `<task-board></task-board>` σε `<task-page></task-page>`. Το entry point γίνεται:

```ts
import { bootstrapApplication } from "@angular/platform-browser";
import { TaskPage } from "./task-page";

await bootstrapApplication(TaskPage);
```

### Μία αποθήκευση βήμα βήμα {#trace-one-save}

Αυτή είναι ολόκληρη η μετονομασία, από το κλικ μέχρι την ενημερωμένη λίστα:

```text
Edit button → row emits editRequested
            → page sets editingId
            → @if creates the editor → first draftTitle() read starts the draft
Typing      → editor changes draftTitle only
Save title  → editor emits titleSubmitted(string)
            → page replaces the task with a renamed copy
            → page clears editingId
            → @if destroys the editor; the row receives the renamed task
```

Το πλαίσιο της ενότητας δεν αποφασίζει τίποτα σε όλη τη διαδρομή. Η γραμμή και ο editor αναφέρουν τι έκανε ο χρήστης. Η σελίδα αλλάζει τις εργασίες.

## Πότε να βγάλεις ένα component {#when-to-extract-a-component}

Ένα αρχείο που μεγαλώνει είναι λόγος να ρίξεις μια ματιά, όχι λόγος να το χωρίσεις. Αν βγάλεις ένα κομμάτι template σε δικό του component, μερικές φορές η σελίδα γίνεται πιο εύκολη στην παρακολούθηση. Άλλες φορές απλώς σημαίνει ότι πηγαινοέρχεσαι ανάμεσα σε τρία αρχεία για να ακολουθήσεις ένα κλικ. Αυτά τα ερωτήματα σε βοηθούν να καταλάβεις ποιο από τα δύο ισχύει:

- **Μπορείς να πεις σε μία πρόταση τι μπαίνει και τι βγαίνει;** Για τη γραμμή, μπαίνει μια εργασία. Η γραμμή αναφέρει αυτά που κάνει ο χρήστης:
  - τσεκάρει ή ξετσεκάρει την εργασία
  - ζητά να την επεξεργαστεί
  - ζητά να τη διαγράψει

  Αν ένας διαχωρισμός θα χρειαζόταν να περάσεις μέσα ολόκληρο το γονικό component, ή μια μακριά λίστα από άσχετα flags, είναι σε λάθος σημείο.
- **Ανήκουν μαζί τα κομμάτια του;** Ο editor έχει τέσσερα κομμάτια που δημιουργούνται μαζί, χρησιμοποιούνται μαζί και καταστρέφονται μαζί:
  - το πρόχειρο
  - το πεδίο κειμένου
  - το κουμπί «Save title»
  - το κουμπί «Cancel»

  Αυτή η κοινή διάρκεια ζωής είναι καλός λόγος για ένα component, παρόλο που φαίνεται μόνο ένας editor κάθε φορά.
- **Χειρίζεται κάτι ώστε να μη χρειάζεται να το κάνει το γονικό;** Η γραμμή χειρίζεται εξ ολοκλήρου το άνοιγμα και κλείσιμο των λεπτομερειών της. Ένα component που μόνο περνά inputs προς τα κάτω και outputs προς τα πάνω προσθέτει ένα αρχείο χωρίς να μειώνει τη δουλειά του γονικού.
- **Μπορείς ακόμα να ακολουθήσεις μία λειτουργία;** Ακολούθησε ένα κλικ, όπως η διαδρομή παραπάνω ακολουθεί μια αποθήκευση. Έλεγξε τι χρειάζεται για να βρεις:
  - ποιο component διαβάζει τα δεδομένα
  - ποιο τα αλλάζει
  - ποιο αποφασίζει

  Αν αυτό σημαίνει να ανοίξεις πολλά components που απλώς περνούν πράγματα παρακάτω, ο διαχωρισμός έκανε το feature πιο δύσκολο στην παρακολούθηση.

Ένα component που μόνο προσθέτει λίγο padding συνήθως αποτυγχάνει σε αυτά τα ερωτήματα, οπότε ένα `<div>` με μια κλάση είναι πιο καθαρό. Αξίζει να προσέχεις το markup που επαναλαμβάνεται. Λίγη επανάληψη όμως δεν πειράζει μέχρι να δεις τι πραγματικά μοιράζονται τα κομμάτια που επαναλαμβάνονται.

Όταν components μακριά το ένα από το άλλο στο δέντρο χρειάζονται πραγματικά την ίδια κατάσταση ενός feature, το να την περνάς μέσα από κάθε component ανάμεσά τους γίνεται κουραστικό. Το dependency injection της Angular μπορεί αντί γι' αυτό να δώσει σε αυτά τα components ένα κοινό αντικείμενο. Το [άρθρο για το dependency injection](/dump/blog/angular-dependency-injection/) εξηγεί πώς. Τα γονικά και τα θυγατρικά components αυτής της σελίδας συνδέονται απευθείας, οπότε αρκούν τα inputs και τα outputs.

Αυτό απαντά και στο ερώτημα της αρχής. Ο μισογραμμένος τίτλος σου επιβιώνει όταν τσεκάρεις το checkbox, γιατί το `draftTitle` κρατά την τιμή του όσο το ID της εργασίας μένει ίδιο. Επιβιώνει σε μια αλλαγή φίλτρου, γιατί ο editor ζει έξω από τη φιλτραρισμένη λίστα. Και το «Cancel» φέρνει πίσω τον παλιό τίτλο, γιατί η πληκτρολόγηση άλλαζε πάντα μόνο το πρόχειρο του editor. Η εργασία της σελίδας δεν άλλαξε μέχρι να πατήσεις «Save title».

## Τελικός έλεγχος {#closing-check}

1. Γιατί η σελίδα, και όχι η γραμμή, κρατά ποια εργασία επεξεργάζεσαι;
2. Η γραμμή κάνει emit το `doneChange`, αλλά η σελίδα δεν έχει listener `(doneChange)`. Τι γίνεται στην εργασία και στο count;
3. Γιατί το `linkedSignal(() => this.task().title)` χάνει το πρόχειρό σου όταν τσεκάρεις το checkbox, και τι συγκρίνει η διορθωμένη εκδοχή;
4. Το κουμπί «Delete task» του projection καλεί το `removeTask(task.id, ...)`. Από πού έρχονται τα `task` και `removeTask`;

Έλεγξε τον συλλογισμό σου:

- Το φίλτρο μπορεί να καταστρέψει τη γραμμή. Ο editor πρέπει να μείνει ανοιχτός όταν συμβεί αυτό, οπότε η επιλογή ζει στη σελίδα, που ζει περισσότερο από κάθε γραμμή.
- Δεν αλλάζει τίποτα. Το checkbox δείχνει τσεκαρισμένο, αλλά μόνο ένας listener στη σελίδα μπορεί να αντικαταστήσει την εργασία, οπότε το `done` και το count μένουν ίδια.
- Το τσεκάρισμα του checkbox δίνει στον editor ένα νέο αντικείμενο εργασίας, και η απλή εκδοχή ξαναϋπολογίζει από αυτό, επιστρέφοντας τον αποδεκτό τίτλο. Η διορθωμένη εκδοχή συγκρίνει το `previous.source.id` με το `id` της νέας εργασίας και κρατά το `previous.value` όταν ταιριάζουν.
- Από τη σελίδα. Το κουμπί είναι γραμμένο στο template της σελίδας, οπότε χρησιμοποιεί τη μεταβλητή του `@if` της σελίδας και τη μέθοδο της σελίδας, παρόλο που αποδίδεται μέσα στο `TaskSection`.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Angular: inputs των components](https://angular.dev/guide/components/inputs)
- [Angular: custom events με outputs](https://angular.dev/guide/components/outputs)
- [Angular: content projection](https://angular.dev/guide/components/content-projection)
- [Angular: εξαρτημένη εγγράψιμη κατάσταση με linkedSignal](https://angular.dev/guide/signals/linked-signal)
- [Angular: κύκλος ζωής των components και render callbacks](https://angular.dev/guide/components/lifecycle)
- [Angular: queries και template references](https://angular.dev/guide/components/queries)
- [Angular: χρήση των DOM APIs](https://angular.dev/guide/components/dom-apis)
- [Angular: control flow και ταυτότητα με tracking](https://angular.dev/guide/templates/control-flow)
- [Angular: ιεραρχικό dependency injection](https://angular.dev/guide/di/hierarchical-dependency-injection)
