---
title: "Πώς ελέγχεις τι κάνει ο κώδικάς σου από έξω"
description: "Γράψε tests στην Angular που αποτυγχάνουν όταν χαλάει το κουμπί Save και συνεχίζουν να περνούν όταν μετονομάζεις μια private μέθοδο: έλεγξε μια συνάρτηση, ένα component, ένα HTTP request και έναν πραγματικό browser μέσα από όσα δείχνει το καθένα προς τα έξω."
pubDate: "2026-10-08T09:00:00Z"
updatedDate: "2026-11-24"
tags:
  - angular
  - testing
audience:
  - frontend
  - backend
---

Υπάρχει ένας γρήγορος τρόπος να μάθεις αν τα tests σου προστατεύουν κάτι. Χάλασε τον κώδικα επίτηδες και τρέξε τα. Αποσύνδεσε το κουμπί Save από τη φόρμα του, ώστε το κλικ πάνω του να μην κάνει τίποτα. Αν όλα τα tests περνούν ακόμα, κανένα δεν παρακολουθούσε το κουμπί Save. Μετά δοκίμασε το αντίθετο. Δώσε σε μια private μέθοδο ένα πιο καθαρό όνομα χωρίς να αλλάξεις τι κάνει η σελίδα. Αν τώρα αποτυγχάνουν tests, έλεγχαν πώς είναι γραμμένος ο κώδικας αντί για το τι κάνει.

Τα χρήσιμα tests αποτυγχάνουν μετά την πρώτη αλλαγή και περνούν μετά τη δεύτερη. Το καταφέρνουν επειδή ελέγχουν μόνο όσα μπορεί να παρατηρήσει κάποιος που χρησιμοποιεί τον κώδικα που ελέγχεται:

- τι επιστρέφει μια συνάρτηση
- τι βλέπει ένας άνθρωπος στην οθόνη
- ποιο request φεύγει προς τον server

Αυτή η ματιά από έξω είναι αυτό που σημαίνει σε αυτό το άρθρο η _παρατηρήσιμη συμπεριφορά_ (observable behavior). Δεν έχει καμία σχέση με τον τύπο `Observable` του RxJS.

Το παράδειγμα είναι ένας μικρός editor σε Angular που αλλάζει τον τίτλο μιας εργασίας. Θα τον ελέγξεις σε τέσσερα επίπεδα:

- μια απλή συνάρτηση
- ένα component που έχει γίνει render
- το HTTP request που στέλνει
- έναν πραγματικό browser

Στο τέλος θα χαλάσεις τον κώδικα επίτηδες και θα δεις ποια tests το καταλαβαίνουν.

Θα χρειαστείς βασικές γνώσεις TypeScript, και το [άρθρο για τα components](/dump/blog/angular-component-composition/) για τα εξής στα Angular components:

- inputs
- outputs
- signals

Τα παραδείγματα χρησιμοποιούν:

- Angular 22.2.1
- `@testing-library/dom` 10.4.2
- Playwright 1.64.1

Αυτά είναι τα εργαλεία ελέγχου που εμπλέκονται:

- Το **Vitest** είναι ο test runner. Ένα τρέξιμο έχει τρία βήματα:
  1. Το Vitest βρίσκει τα αρχεία σου `*.spec.ts`.
  2. Τρέχει κάθε test.
  3. Αναφέρει ποια απέτυχαν.

  Τα νέα projects του Angular CLI περιλαμβάνουν το Vitest. Το `ng test` το τρέχει.
- Το **jsdom** δίνει στο Vitest ένα προσομοιωμένο `document` του browser μέσα στο Node.js, ώστε τα components να γίνονται render χωρίς πραγματικό browser. Δεν υπολογίζει layout, οπότε δεν μπορεί να σου πει πού εμφανίζεται κάτι στην οθόνη. Τα νέα Angular projects το χρησιμοποιούν από προεπιλογή.
- Το **Testing Library** (`@testing-library/dom`) βρίσκει τα elements όπως τα βρίσκει ένας άνθρωπος:
  - από την ετικέτα τους
  - από τον ρόλο τους, όπως «button»
  - από το κείμενό τους

  Εγκατέστησέ το με `npm install --save-dev @testing-library/dom`.
- Το **Playwright** ανοίγει έναν πραγματικό browser και τον ελέγχει από ένα test. Είναι ξεχωριστό εργαλείο με δικές του ρυθμίσεις. Το `npm init playwright@latest` το προσθέτει σε ένα project.

Κάθε αρχείο test χρησιμοποιεί δύο συναρτήσεις από τον runner. Το `it(name, fn)` καταχωρεί ένα test. Ο runner καλεί το `fn` και σημειώνει το test ως αποτυχημένο αν οτιδήποτε μέσα του πετάξει exception. Το `expect(actual)` ξεκινά έναν έλεγχο, οπότε το `expect(result).toBe("Done")` πετά exception όταν το `result` δεν είναι `"Done"`. Ένας τέτοιος έλεγχος λέγεται **assertion**. Το Playwright ονομάζει τη δική του εκδοχή `test` αντί για `it`. Δουλεύει με τον ίδιο τρόπο.

## Περιεχόμενα {#contents}

1. [Τι πρέπει να κάνει ο editor](#what-the-editor-should-do)
2. [Έλεγχος μιας συνάρτησης απευθείας](#testing-a-function-directly)
3. [Το παράδειγμα: μια σελίδα εργασίας και ένας editor](#the-example-a-task-page-and-editor)
4. [Έλεγχος μέσα από το UI](#testing-through-the-ui)
5. [Έλεγχος του HTTP request](#testing-the-http-request)
6. [Έλεγχος σε πραγματικό browser](#checking-in-a-real-browser)
7. [Πώς λέγονται αυτά τα tests](#what-to-call-these-tests)
8. [Πιάνει το test το bug;](#does-the-test-catch-the-bug)

## Τι πρέπει να κάνει ο editor {#what-the-editor-should-do}

Ο editor δείχνει τον τίτλο μιας εργασίας σε ένα πεδίο κειμένου, με κουμπιά Save και Cancel. Η σελίδα γύρω του δείχνει τον **αποθηκευμένο τίτλο**, δηλαδή την εκδοχή που έχει επιβεβαιώσει ο server. Αυτός ο πίνακας είναι όλα όσα πρέπει να κάνει σωστά ο editor. Αυτά θα ελέγξουν τα tests:

| Περίπτωση                     | Τι πρέπει να γίνει                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Η αποθήκευση πετυχαίνει       | Ο τίτλος φεύγει προς τον server χωρίς κενά γύρω του. Η σελίδα και το πεδίο δείχνουν και τα δύο τον τίτλο που επιστρέφει ο server. |
| Ο τίτλος είναι άδειος ή έχει μόνο κενά | Εμφανίζεται μήνυμα σφάλματος. Δεν στέλνεται request. Ο αποθηκευμένος τίτλος μένει ίδιος.                            |
| Η αποθήκευση αποτυγχάνει      | Το κείμενο που πληκτρολογήθηκε μένει στο πεδίο. Ο αποθηκευμένος τίτλος μένει ίδιος. Ένα μήνυμα λέει να ξαναδοκιμάσεις.        |
| Cancel                        | Το πεδίο γυρίζει στον πιο πρόσφατο αποθηκευμένο τίτλο και δεν στέλνεται request.                                               |

Η γραμμή της επιτυχίας λέει «τον τίτλο που επιστρέφει ο server» επίτηδες. Ένας server μπορεί να αλλάξει αυτό που αποθηκεύει, για παράδειγμα κάνοντας κεφαλαίο το πρώτο γράμμα. Γι' αυτό η σελίδα πρέπει να δείχνει την εκδοχή του server αντί να υποθέτει ότι κρατήθηκε το δικό της κείμενο.

Κάθε είδος λάθους πιάνεται πιο φθηνά σε διαφορετικό επίπεδο:

- **Τα κενά δεν αφαιρούνται:** κάλεσε τη συνάρτηση που τα αφαιρεί.
- **Το κουμπί Save δεν είναι συνδεδεμένο με τίποτα:** κάνε render το component και πάτα το κουμπί.
- **Ο τίτλος στέλνεται με λάθος όνομα ιδιότητας:** εξέτασε το HTTP request.
- **Το Enter δεν κάνει submit, το focus χάνεται ή το layout χαλάει:** χρησιμοποίησε πραγματικό browser.

Το υπόλοιπο άρθρο τα παίρνει ένα ένα.

## Έλεγχος μιας συνάρτησης απευθείας {#testing-a-function-directly}

Ξεκίνα από το μικρότερο κομμάτι. Αποθήκευσε το `task.ts`:

```ts
export interface Task {
  id: number;
  title: string;
}

export function normalizeTitle(value: string): string | undefined {
  const title = value.trim();

  if (title === "") {
    return undefined;
  }

  return title;
}
```

Ο editor χρειάζεται μόνο το ID και τον τίτλο μιας εργασίας, οπότε αυτό το `Task` παραλείπει τη σημαία `done` που χρησιμοποιούν άλλα άρθρα της σειράς. Το `normalizeTitle` αφαιρεί τα κενά και από τις δύο άκρες. Αν δεν μείνει τίποτα, επιστρέφει `undefined`, που σημαίνει «δεν υπάρχει χρήσιμος τίτλος».

Ο κώδικας που χρησιμοποιεί το `normalizeTitle` το καλεί απευθείας, οπότε το ίδιο κάνει και το test. Αποθήκευσε το `task.spec.ts`:

```ts
import { expect, it } from "vitest";
import { normalizeTitle } from "./task";

it("rejects a title made only of whitespace", () => {
  const result = normalizeTitle("   ");

  expect(result).toBeUndefined();
});

it("returns the text without surrounding whitespace", () => {
  const result = normalizeTitle("  Review the pull request  ");

  expect(result).toBe("Review the pull request");
});
```

Κάθε test καλεί τη συνάρτηση όπως την καλεί ο πραγματικός κώδικας και ελέγχει μόνο τι επιστρέφει. Ο εσωτερικός τρόπος που δουλεύει το `normalizeTitle` μπορεί να αλλάξει ελεύθερα χωρίς να χαλάσει κανένα από τα δύο tests.

Το αναμενόμενο string είναι γραμμένο με το χέρι. Αν το υπολόγιζες καλώντας ξανά το `normalizeTitle`, το test θα συμφωνούσε δύο φορές με το ίδιο bug.

## Το παράδειγμα: μια σελίδα εργασίας και ένας editor {#the-example-a-task-page-and-editor}

Δύο components μοιράζονται τη δουλειά. Η σελίδα κρατά την αποθηκευμένη εργασία. Ο editor κρατά το κείμενο που πληκτρολογείται, που λέγεται **πρόχειρο** (draft). Μόνο μια επιβεβαιωμένη αποθήκευση κάνει το πρόχειρο νέα αποθηκευμένη εργασία:

```text
TaskPage
  owns the saved task
      │                          ▲
      │ [task], [persist]        │ (saved) with the server's task
      ▼                          │
TaskEditor
  owns the draft title
  Save   → persist(id, title) → succeeds → report (saved)
                              → fails    → keep the draft
  Cancel → put the saved title back in the draft
```

Αποθήκευσε τον editor στο `task-editor.ts`:

```ts
import { Component, input, linkedSignal, output, signal } from "@angular/core";
import { normalizeTitle } from "./task";
import type { Task } from "./task";

@Component({
  selector: "task-editor",
  template: `
    <form novalidate (submit)="save($event, titleInput)">
      <label for="draft-title">Task title (required)</label>
      <p id="title-help">Use more than whitespace.</p>
      <input
        #titleInput
        id="draft-title"
        type="text"
        required
        [value]="draftTitle()"
        [readonly]="busy()"
        aria-describedby="title-help title-error"
        [attr.aria-invalid]="titleError() !== ''"
        (input)="draftTitle.set(titleInput.value); titleError.set(''); status.set('')"
      />
      <p id="title-error" aria-live="polite">{{ titleError() }}</p>
      <button type="submit" [disabled]="busy()">Save task</button>
      <button type="button" [disabled]="busy()" (click)="cancel(titleInput)">Cancel</button>
      <p role="status">{{ status() }}</p>
    </form>
  `,
})
export class TaskEditor {
  readonly task = input.required<Task>();
  readonly persist = input.required<(id: number, title: string) => Promise<Task>>();
  readonly saved = output<Task>();

  readonly draftTitle = linkedSignal(() => this.task().title);
  readonly titleError = signal("");
  readonly status = signal("");
  readonly busy = signal(false);

  async save(event: SubmitEvent, titleInput: HTMLInputElement) {
    event.preventDefault();

    const title = normalizeTitle(this.draftTitle());
    if (title === undefined) {
      this.titleError.set("Enter a task title, not just spaces.");
      this.status.set("Nothing saved. Correct the title.");
      titleInput.focus();
      return;
    }

    this.busy.set(true);
    this.status.set("Saving…");
    try {
      const confirmed = await this.persist()(this.task().id, title);
      this.saved.emit(confirmed);
      this.draftTitle.set(confirmed.title);
      this.status.set("Task saved.");
    } catch {
      this.status.set("Not saved. Your draft is kept. Try Save again.");
    } finally {
      this.busy.set(false);
      titleInput.focus();
    }
  }

  cancel(titleInput: HTMLInputElement) {
    this.draftTitle.set(this.task().title);
    this.titleError.set("");
    this.status.set("Edits cancelled. Saved task unchanged.");
    titleInput.focus();
  }
}
```

Αν η σύνταξη του template είναι καινούργια για σένα:

- Το `[value]="draftTitle()"` ορίζει την ιδιότητα `value` του input.
- Το `[attr.aria-invalid]` ορίζει αντίθετα ένα attribute της HTML.
- Το `(input)="…"` τρέχει κώδικα σε κάθε event `input`.
- Το `#titleInput` δίνει όνομα στο element `<input>`, ώστε το template να μπορεί να το περάσει στα `save` και `cancel`.
- Το `{{ status() }}` δείχνει κείμενο.

Στην κλάση:

- Ένα **signal** κρατά μια τιμή και λέει στην Angular πότε αλλάζει. Το καλείς για να το διαβάσεις, όπως στο `busy()`, και χρησιμοποιείς το `.set()` για να το αλλάξεις.
- Το `input.required<Task>()` είναι δεδομένα που πρέπει να περάσει η σελίδα. Το `output<Task>()` είναι ένα event που ο editor αναφέρει πίσω στη σελίδα.
- Το `persist` είναι ένα input που η τιμή του είναι μια συνάρτηση: η λειτουργία της αποθήκευσης. Το `this.persist()` διαβάζει το input και σου δίνει αυτή τη συνάρτηση. Το δεύτερο ζευγάρι παρενθέσεων την καλεί με το ID και τον τίτλο. Ο editor δεν ξέρει αν αυτή η συνάρτηση μιλά με κάποιον server, οπότε ένα test μπορεί να του δώσει μια ψεύτικη.
- Το `linkedSignal(() => this.task().title)` δημιουργεί ένα signal που ξεκινά ως ο τίτλος της εργασίας και ξεκινά από την αρχή κάθε φορά που η σελίδα περνά διαφορετική εργασία. Στο ενδιάμεσο, η πληκτρολόγηση το αλλάζει με `.set()`.

Η αποθήκευση παίρνει χρόνο, γιατί το request πρέπει να φτάσει στον server και να γυρίσει. Ένα **promise** είναι ένα αντικείμενο για ένα αποτέλεσμα που δεν είναι ακόμα έτοιμο. Αργότερα είτε κάνει _resolve_ με μια τιμή είτε κάνει _reject_ με ένα σφάλμα. Το `persist` επιστρέφει ένα τέτοιο. Μέσα σε μια `async` συνάρτηση, το `await` σταματά προσωρινά αυτή τη συνάρτηση μέχρι να ολοκληρωθεί το promise. Η υπόλοιπη σελίδα συνεχίζει να δουλεύει στο μεταξύ. Αν το promise κάνει reject, το `await` πετά exception, οπότε το `save` πηγαίνει στο `catch` και δείχνει το μήνυμα αποτυχίας. Το `finally` τρέχει μετά από οποιοδήποτε αποτέλεσμα, οπότε το πεδίο και τα κουμπιά ξεκλειδώνουν πάντα.

Μερικές λεπτομέρειες της φόρμας μετράνε για τα tests αργότερα:

- Το `preventDefault()` σταματά την κανονική υποβολή φόρμας του browser, που θα φόρτωνε νέα σελίδα. Το `novalidate` απενεργοποιεί τα αναδυόμενα μηνύματα επικύρωσης του ίδιου του browser, ώστε ο editor να δείχνει το δικό του μήνυμα σφάλματος.
- Επειδή η φόρμα έχει κουμπί submit, το Enter στο πεδίο του τίτλου την υποβάλλει. Το Cancel είναι `type="button"`, οπότε δεν υποβάλλει ποτέ.
- Όσο τρέχει μια αποθήκευση, και τα δύο κουμπιά είναι απενεργοποιημένα. Ένα απενεργοποιημένο κουμπί submit εμποδίζει επίσης το Enter να υποβάλει τη φόρμα, οπότε δεν μπορεί να ξεκινήσει δεύτερη αποθήκευση.
- Μετά από κάθε αποτέλεσμα, ο editor γυρίζει το focus στο πεδίο του τίτλου, ώστε όσοι χρησιμοποιούν πληκτρολόγιο να μένουν εκεί που δούλευαν.
- Η ετικέτα δίνει στο πεδίο το όνομά του. Το `aria-describedby` συνδέει το κείμενο βοήθειας και το κείμενο σφάλματος, ώστε οι αναγνώστες οθόνης (screen readers) να τα διαβάζουν μαζί με το πεδίο. Το `aria-invalid` σημαδεύει το πεδίο όσο φαίνεται ένα σφάλμα. Το `aria-live="polite"` στην παράγραφο του σφάλματος και το `role="status"` στην παράγραφο της κατάστασης κάνουν τους αναγνώστες οθόνης να ανακοινώνουν αυτά τα μηνύματα όταν αλλάζουν. Το [άρθρο για την προσβασιμότητα](/dump/blog/accessibility-in-practice/) τα καλύπτει σε περισσότερο βάθος. Δίνουν επίσης στα tests κάτι σταθερό για να ψάχνουν: το πεδίο από την ετικέτα του, το μήνυμα από τον ρόλο του.

Η σελίδα κρατά την αποθηκευμένη εργασία και δίνει στον editor την πραγματική λειτουργία αποθήκευσης. Αποθήκευσε το `task-page.ts`:

```ts
import { Component, inject, signal } from "@angular/core";
import type { Task } from "./task";
import { TaskEditor } from "./task-editor";
import { TaskGateway } from "./task-gateway";

@Component({
  selector: "task-page",
  imports: [TaskEditor],
  template: `
    <main>
      <h1>Task notes</h1>
      <h2>Saved task</h2>
      <p data-testid="saved-title">{{ task().title }}</p>
      <h2>Edit task</h2>
      <task-editor [task]="task()" [persist]="persist" (saved)="task.set($event)" />
    </main>
  `,
})
export class TaskPage {
  readonly task = signal<Task>({ id: 41, title: "Read the DOM article" });
  readonly persist = inject(TaskGateway).save;
}
```

Το `inject(TaskGateway)` ζητά από την Angular το service `TaskGateway`, την κλάση που στέλνει το HTTP request. Ο κώδικάς του έρχεται στην ενότητα [Έλεγχος του HTTP request](#testing-the-http-request). Προς το παρόν, το μόνο που μετράει είναι ότι το `save(id, title)` του επιστρέφει ένα `Promise<Task>`. Η Angular δίνει στη σελίδα το service της, αντί να το δημιουργεί η ίδια η σελίδα. Γι' αυτό ένα test μπορεί να πει στην Angular να δώσει κάτι άλλο. Το [άρθρο για το dependency injection](/dump/blog/angular-dependency-injection/) εξηγεί πώς δουλεύει αυτό.

Το `data-testid="saved-title"` σημαδεύει την παράγραφο που δείχνει τον αποθηκευμένο τίτλο. Μια απλή παράγραφος δεν έχει ετικέτα ή ρόλο για να την ψάξεις, οπότε το test ID δίνει στα tests έναν τρόπο να τη βρίσκουν που δεν θα χαλάσει αν αλλάξει το markup γύρω της. Οι άνθρωποι δεν βλέπουν ποτέ το test ID. Δεν αντικαθιστά μια ετικέτα.

## Έλεγχος μέσα από το UI {#testing-through-the-ui}

Ένα test του component θα μπορούσε να μπει μέσα στον editor και να καλέσει απευθείας το `save()`. Αυτό το test θα περνούσε ακόμα κι αν το κουμπί Save δεν ήταν καθόλου συνδεδεμένο με το `save`, που είναι ακριβώς το bug της αρχής. Γι' αυτό ένα test του UI κάνει ό,τι κάνει ένας άνθρωπος:

1. Πληκτρολογεί στο πεδίο.
2. Πατά το κουμπί.
3. Διαβάζει τι υπάρχει στην οθόνη.

Το test χρειάζεται όμως να ελέγχει ένα πράγμα: αν η αποθήκευση πετυχαίνει. Έναν ζωντανό server δεν μπορείς να τον κάνεις να αποτύχει όποτε θέλεις. Και ο server δεν είναι το θέμα αυτού του test. Γι' αυτό το test αντικαθιστά μόνο τη λειτουργία της αποθήκευσης. Όλα αυτά μένουν πραγματικά:

- η σελίδα
- ο editor
- η επικύρωση
- τα bindings του template
- το output `saved`

Ένα τέτοιο υποκατάστατο λέγεται **test double**. Θα ακούσεις επίσης αυτές τις λέξεις:

- fake
- stub
- mock
- spy

Οι ομάδες χρησιμοποιούν αυτές τις λέξεις λίγο διαφορετικά. Η καθεμία όμως σημαίνει κάτι που παίρνει τη θέση ενός κομματιού από το οποίο εξαρτάται ο κώδικας.

Αποθήκευσε το `task-page.spec.ts`:

```ts
import { TestBed } from "@angular/core/testing";
import { getByLabelText, getByRole, getByTestId, getByText, waitFor } from "@testing-library/dom";
import { expect, it, vi } from "vitest";
import { TaskGateway } from "./task-gateway";
import { TaskPage } from "./task-page";

it("keeps the typed title and the saved title when saving fails", async () => {
  const save = vi.fn(async (_id: number, _title: string) => {
    throw new Error("Controlled save failure");
  });
  TestBed.configureTestingModule({
    providers: [{ provide: TaskGateway, useValue: { save } }],
  });

  const fixture = TestBed.createComponent(TaskPage);
  await fixture.whenStable();
  const view: HTMLElement = fixture.nativeElement;
  const titleInput = getByLabelText<HTMLInputElement>(view, "Task title (required)");
  const saveButton = getByRole(view, "button", { name: "Save task" });
  const savedTitle = getByTestId(view, "saved-title");
  const feedback = getByRole(view, "status");

  titleInput.value = "Review the pull request";
  titleInput.dispatchEvent(new Event("input", { bubbles: true }));
  await fixture.whenStable();
  saveButton.click();
  await waitFor(() => {
    expect(feedback.textContent).toBe("Not saved. Your draft is kept. Try Save again.");
  });

  expect(save).toHaveBeenCalledExactlyOnceWith(41, "Review the pull request");
  expect(titleInput.value).toBe("Review the pull request");
  expect(savedTitle.textContent).toBe("Read the DOM article");
});
```

Αυτό κάνει η προετοιμασία:

- Το `vi.fn(...)` δημιουργεί το test double. Το Vitest βάζει δικό του κώδικα γύρω από τη συνάρτηση που του δίνεις και καταγράφει κάθε κλήση, ώστε το test να μπορεί να τις ελέγξει αργότερα. Η συνάρτηση που του έδωσες είναι `async`, οπότε ένα exception μέσα της κάνει reject το promise της. Αυτό ακριβώς βλέπει ο editor όταν αποτυγχάνει ένα request. Οι παράμετροι με την κάτω παύλα αγνοούνται. Δίνουν στο fake το ίδιο σχήμα με το πραγματικό `save`.
- Το `providers` λέει στην Angular: κάθε φορά που κάτι ζητά το `TaskGateway`, δώσε αντί γι' αυτό το `{ save }`. Έτσι το `inject(TaskGateway).save` της σελίδας παίρνει το fake.
- Το `TestBed.createComponent(TaskPage)` κάνει render τη σελίδα με το πραγματικό της template μέσα στο jsdom. Το **fixture** που επιστρέφει δίνει στο test το element που έγινε render ως `fixture.nativeElement`. Το `await fixture.whenStable()` περιμένει μέχρι η Angular να τελειώσει τη δουλειά που εκκρεμεί, μαζί και το render.
- Τρεις συναρτήσεις από το Testing Library βρίσκουν τα elements:
  - Το `getByLabelText` βρίσκει το πεδίο από την ετικέτα του.
  - Το `getByRole` βρίσκει το κουμπί από τον ρόλο και το όνομά του.
  - Το `getByTestId` βρίσκει τον αποθηκευμένο τίτλο από το test ID του.

  Τίποτα δεν εξαρτάται από κλάσεις CSS ή από το πώς είναι φωλιασμένα τα elements.

Μετά το test ενεργεί σαν άνθρωπος:

- Η ανάθεση στο `titleInput.value` αλλάζει το πεδίο. Δεν πυροδοτεί όμως event, οπότε ο listener `(input)` της Angular δεν το μαθαίνει ποτέ. Η αποστολή ενός event `input` κάνει ό,τι θα έκανε ένα πάτημα πλήκτρου. Το `bubbles: true` το κάνει να ανεβαίνει μέσα από τα γονικά elements, όπως ένα πραγματικό event input.
- Το δεύτερο `await fixture.whenStable()` δίνει στην Angular χρόνο να κάνει render το πρόχειρο που πληκτρολόγησε το test. Το test πατά το κουμπί αφού τελειώσει αυτό το render. Αυτό κλείνει ένα κενό όπου θα μπορούσε να κρυφτεί ένα bug. Η Angular θυμάται την τελευταία τιμή που έγραψε μέσω του `[value]`. Γράφει ξανά στο πεδίο μόνο όταν η τιμή του binding διαφέρει από εκείνη που θυμάται. Το test άλλαξε το πεδίο απευθείας, οπότε χωρίς αυτή την αναμονή η Angular θυμάται ακόμα το `Read the DOM article`. Φαντάσου τώρα έναν χαλασμένο editor που επαναφέρει το πρόχειρο στο `Read the DOM article` όταν αποτυγχάνει η αποθήκευση. Η Angular θα έβλεπε την ίδια τιμή που θυμάται και θα παρέλειπε την εγγραφή. Το κείμενο που πληκτρολογήθηκε θα έμενε στο πεδίο, οπότε το test θα περνούσε παρά το bug. Μετά την αναμονή, η Angular θυμάται το πρόχειρο που πληκτρολογήθηκε. Μια επαναφορά είναι τότε πραγματική αλλαγή που φτάνει στο πεδίο.
- Το `saveButton.click()` υποβάλλει τη φόρμα μέσω του πραγματικού binding `(submit)`.

Μετά το κλικ, το test πρέπει να περιμένει. Το reject του fake και το νέο render της Angular γίνονται λίγο αργότερα, οπότε ένας έλεγχος αμέσως μετά θα έβλεπε την παλιά οθόνη. Ένα συνηθισμένο λάθος είναι η αναμονή για σταθερό χρόνο, όπως 500 ms. Σε γρήγορο μηχάνημα χάνει χρόνο. Σε πιο αργό μπορεί να μην είναι αρκετή. Έτσι καταλήγει ένα test να αποτυγχάνει πού και πού στο CI (continuous integration), τον server που τρέχει αυτόματα τα tests σου σε κάθε push.

Το `waitFor` από το Testing Library περιμένει μια συνθήκη αντί για σταθερό χρόνο. Τρέχει το callback. Αν το callback πετάξει exception, το `waitFor` ξαναδοκιμάζει λίγο μετά, μέχρι το callback να περάσει ή να λήξει μια προθεσμία (ένα δευτερόλεπτο από προεπιλογή). Έτσι τελειώνει μόλις εμφανιστεί το μήνυμα αποτυχίας. Αν το μήνυμα δεν εμφανιστεί ποτέ, αποτυγχάνει με το σφάλμα του ίδιου του assertion. Το αναμενόμενο κείμενο μένει ακριβές. Η αναμονή αλλάζει μόνο το _πότε_ τρέχει ο έλεγχος.

Οι τρεις τελευταίες γραμμές ελέγχουν την υπόλοιπη γραμμή της αποτυχίας από [τον πίνακα](#what-the-editor-should-do):

- Το `toHaveBeenCalledExactlyOnceWith` ελέγχει τα δεδομένα που έφυγαν από το UI: μία κλήση, με ID 41 και τον τίτλο που πληκτρολογήθηκε. Αυτά θα λάμβανε ο server, οπότε αξίζει να ελεγχθούν. Το ποια private βοηθητική συνάρτηση έτρεξε μέσα στο `save` δεν αξίζει.
- Το πεδίο κρατά ακόμα το κείμενο που πληκτρολογήθηκε. Ο αποθηκευμένος τίτλος δεν έχει αλλάξει. Αν έλεγχες μόνο την κλήση, θα σου ξέφευγε ένας editor που στέλνει τα σωστά δεδομένα και μετά σβήνει το πρόχειρο όταν αποτυγχάνει η αποθήκευση.

Αυτό το test δείχνει πώς συμπεριφέρεται το UI _όταν_ αποτυγχάνει η αποθήκευση. Δεν μπορεί να δείξει ότι ένας πραγματικός server αποτυγχάνει ή πετυχαίνει με τον τρόπο που το κάνει το fake.

Οι γραμμές του κενού τίτλου και του Cancel παίρνουν από ένα test η καθεμία, στο ίδιο αρχείο κάτω από το πρώτο:

```ts
it("shows an error and sends nothing when the title is only spaces", async () => {
  const save = vi.fn(async (id: number, title: string) => ({ id, title }));
  TestBed.configureTestingModule({
    providers: [{ provide: TaskGateway, useValue: { save } }],
  });

  const fixture = TestBed.createComponent(TaskPage);
  await fixture.whenStable();
  const view: HTMLElement = fixture.nativeElement;
  const titleInput = getByLabelText<HTMLInputElement>(view, "Task title (required)");
  const feedback = getByRole(view, "status");

  titleInput.value = "   ";
  titleInput.dispatchEvent(new Event("input", { bubbles: true }));
  await fixture.whenStable();
  getByRole(view, "button", { name: "Save task" }).click();
  await waitFor(() => {
    expect(feedback.textContent).toBe("Nothing saved. Correct the title.");
  });

  getByText(view, "Enter a task title, not just spaces.");
  expect(titleInput.getAttribute("aria-invalid")).toBe("true");
  expect(save).not.toHaveBeenCalled();
  expect(getByTestId(view, "saved-title").textContent).toBe("Read the DOM article");
});

it("puts the saved title back on Cancel without saving", async () => {
  const save = vi.fn(async (id: number, title: string) => ({ id, title }));
  TestBed.configureTestingModule({
    providers: [{ provide: TaskGateway, useValue: { save } }],
  });

  const fixture = TestBed.createComponent(TaskPage);
  await fixture.whenStable();
  const view: HTMLElement = fixture.nativeElement;
  const titleInput = getByLabelText<HTMLInputElement>(view, "Task title (required)");
  const feedback = getByRole(view, "status");

  titleInput.value = "Half-typed title";
  titleInput.dispatchEvent(new Event("input", { bubbles: true }));
  await fixture.whenStable();
  getByRole(view, "button", { name: "Cancel" }).click();
  await waitFor(() => {
    expect(feedback.textContent).toBe("Edits cancelled. Saved task unchanged.");
  });

  expect(titleInput.value).toBe("Read the DOM article");
  expect(save).not.toHaveBeenCalled();
});
```

Και τα δύο ακολουθούν τα ίδια βήματα με το test της αποτυχίας, οπότε εδώ είναι μόνο ό,τι είναι καινούργιο:

- Αυτή τη φορά το fake πετυχαίνει, όπως θα πετύχαινε ένας server που δουλεύει. Κανένα από τα δύο tests δεν περιμένει να κληθεί.
- Το `getByText` πετά exception όταν κανένα element δεν δείχνει ακριβώς αυτό το κείμενο, οπότε εκείνη η γραμμή είναι έλεγχος από μόνη της. Ελέγχει ότι το μήνυμα σφάλματος είναι στην οθόνη.
- Το `not.toHaveBeenCalled()` ελέγχει ότι δεν ξεκίνησε καμία αποθήκευση. Τρέχει αφού έχει εμφανιστεί το μήνυμα κατάστασης, οπότε ο editor έχει ήδη τελειώσει την αντίδρασή του στο κλικ.

## Έλεγχος του HTTP request {#testing-the-http-request}

Το fake στο test του UI παρέλειψε εντελώς το HTTP request. Γι' αυτό ένα ξεχωριστό test ελέγχει τι στέλνει το `TaskGateway` και πώς διαβάζει την απάντηση. Αποθήκευσε το `task-gateway.ts`:

```ts
import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { firstValueFrom } from "rxjs";
import type { Task } from "./task";

@Injectable({ providedIn: "root" })
export class TaskGateway {
  private readonly http = inject(HttpClient);

  readonly save = async (id: number, title: string): Promise<Task> => {
    const request = this.http.put<unknown>(`/api/tasks/${id}`, { title });
    const incoming = await firstValueFrom(request);

    // typeof null is also "object", so null needs its own check.
    const isObject = typeof incoming === "object" && incoming !== null;
    if (!isObject || !("id" in incoming) || !("title" in incoming)) {
      throw new Error("Invalid task confirmation");
    }

    // Check the type first: trim() only exists on strings.
    if (typeof incoming.title !== "string" || incoming.title.trim() === "") {
      throw new Error("Invalid task confirmation");
    }

    if (incoming.id !== id) {
      throw new Error("Invalid task confirmation");
    }

    return { id, title: incoming.title };
  };
}
```

Τι να προσέξεις:

- Το `save` είναι μια arrow function αποθηκευμένη σε μια ιδιότητα, αντί για κανονική μέθοδο. Γι' αυτό η σελίδα μπορεί να κρατήσει τη συνάρτηση `inject(TaskGateway).save` ξεχωριστά και να την καλέσει αργότερα. Μια arrow function κρατά το `this` να δείχνει στο gateway. Μια κανονική μέθοδος που περνιέται έτσι θα έχανε το `this` και θα αποτύγχανε όταν έφτανε στο `this.http`.
- Το `this.http.put(...)` δεν στέλνει ακόμα τίποτα. Επιστρέφει ένα observable του RxJS που περιγράφει το request. Το request ξεκινά μόλις κάποιος κάνει subscribe στο observable. Το `firstValueFrom` κάνει το subscribe και σου δίνει ένα promise για την πρώτη απάντηση. Αν το request αποτύχει, αυτό το promise κάνει reject.
- Το `unknown` λέει ότι τίποτα στην απάντηση δεν θεωρείται ακόμα αξιόπιστο. Οι έλεγχοι εξασφαλίζουν ότι ο server έστειλε ένα αντικείμενο με το σωστό `id` και έναν τίτλο σε μορφή string που περιέχει κάτι πέρα από κενά. Για οποιαδήποτε άλλη απάντηση, το gateway πετά exception. Ο editor το δείχνει αυτό ως «Not saved». Ένας τύπος της TypeScript από μόνος του δεν θα έλεγχε τίποτα όσο τρέχει η εφαρμογή. Το [άρθρο για τις απαντήσεις των APIs και τα μοντέλα του UI](/dump/blog/api-responses-to-ui-models/) εξηγεί γιατί.

Το `HttpTestingController` της Angular πιάνει τα requests που γίνονται με το `HttpClient` και αφήνει το test να τους απαντήσει, χωρίς να εμπλέκεται δίκτυο. Αποθήκευσε το `task-gateway.spec.ts`:

```ts
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { expect, it } from "vitest";
import { TaskGateway } from "./task-gateway";

it("sends the title and returns the server's confirmed task", async () => {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const gateway = TestBed.inject(TaskGateway);
  const http = TestBed.inject(HttpTestingController);

  const saving = gateway.save(41, "review the pull request");
  const request = http.expectOne({ method: "PUT", url: "/api/tasks/41" });
  expect(request.request.body).toEqual({ title: "review the pull request" });

  request.flush({ id: 41, title: "Review the pull request" });
  const confirmed = await saving;
  expect(confirmed).toEqual({ id: 41, title: "Review the pull request" });
  http.verify();
});
```

Τι να προσέξεις:

- Το `provideHttpClient()` ρυθμίζει το `HttpClient`. Το `provideHttpClientTesting()` αντικαθιστά το κομμάτι που θα χρησιμοποιούσε το δίκτυο. Κράτα τα με αυτή τη σειρά. Ο provider του testing αντικαθιστά κομμάτια του κανονικού, οπότε πρέπει να έρχεται δεύτερος.
- Το `expectOne` βρίσκει το ένα request με αυτή τη μέθοδο και αυτό το URL, και αποτυγχάνει αν δεν υπάρχει ακριβώς ένα. Μετά το test ελέγχει το body. Ο server διαβάζει το `{ title: ... }`, οπότε μια μετονομασία αυτής της ιδιότητας θα χάλαγε τον server, ενώ το UI θα φαινόταν μια χαρά.
- Το `flush` στέλνει την ψεύτικη απάντηση. Εδώ ο server απαντά με έναν τίτλο με κεφαλαίο πρώτο γράμμα. Το test ελέγχει ότι το gateway επιστρέφει την εκδοχή του server.
- Το test κάνει await το `saving` μόνο μετά το `flush`. Αν το έκανε await νωρίτερα, θα κολλούσε, γιατί το request περιμένει ακριβώς την απάντηση που το test δεν έχει στείλει ακόμα.
- Το `verify()` αποτυγχάνει αν έχει μείνει σε εκκρεμότητα κάποιο request που δεν αντιστοιχίστηκε σε κανένα `expectOne`, όπως ένα επιπλέον request που το test δεν περίμενε. Ένα request που ταίριαξε αλλά δεν πήρε ποτέ `flush` δεν μετράει. Σε ένα αρχείο με πολλά tests, βάλ' το στο `afterEach`, ώστε να τρέχει ακόμα κι όταν αποτύχει ένα προηγούμενο assertion.

Οι απαντήσεις αποτυχίας και οι κακοσχηματισμένες απαντήσεις παίρνουν tests με το ίδιο ύφος, όπου σε ενδιαφέρουν.

Αυτό το test δείχνει ότι το gateway στέλνει ό,τι πρέπει να στέλνει. Δεν μπορεί να δείξει ότι ο server στην παραγωγή δέχεται αυτό το body. Αυτό μπορεί να το δείξει μόνο ένα test που μιλά με πραγματικό server.

## Έλεγχος σε πραγματικό browser {#checking-in-a-real-browser}

Το jsdom χειρίζεται καλά αυτά:

- τα bindings
- τα events
- το κείμενο

Το jsdom όμως δεν υπολογίζει layout, οπότε δεν μπορεί να δείξει αν η φόρμα χωράει σε στενή οθόνη ή πού καταλήγει ορατά το focus. Το jsdom επίσης παραλείπει κάποια εγγενή συμπεριφορά του browser, οπότε δεν μπορεί να δείξει αν το Enter κάνει πράγματι submit.

Για αυτά, τρέξε την πραγματική εφαρμογή σε πραγματικό browser με το Playwright.

Αυτό το test εξακολουθεί να υποκαθιστά ένα πράγμα: την απάντηση του server. Το test ορίζει αυτή την απάντηση. Το `page.route` του Playwright πιάνει το request της αποθήκευσης μέσα στον browser και στέλνει την απάντηση που όρισε το test. Όλα τα άλλα είναι πραγματικά, μαζί με:

- την εφαρμογή Angular
- το `HttpClient`
- τους ελέγχους του gateway

Το test υποθέτει τρία πράγματα:

- η εφαρμογή δείχνει το `TaskPage` στο `/tasks`
- οι providers της εφαρμογής περιλαμβάνουν το `provideHttpClient()`, γιατί το `TaskGateway` χρειάζεται το `HttpClient`
- η ρύθμιση `baseURL` του Playwright δείχνει στον development server σου

Αποθήκευσε το `task-workflow.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

test("shows the title the server confirmed, not the typed draft", async ({ page }) => {
  await page.route("**/api/tasks/41", async (route) => {
    const request = route.request();
    const payload: unknown = request.postDataJSON();
    expect(request.method()).toBe("PUT");
    expect(payload).toEqual({ title: "review the pull request" });
    await route.fulfill({
      status: 200,
      json: { id: 41, title: "Review the pull request" },
    });
  });
  await page.goto("/tasks");

  const titleInput = page.getByLabel("Task title (required)");
  const saveButton = page.getByRole("button", { name: "Save task", exact: true });
  const savedTitle = page.getByTestId("saved-title");
  const feedback = page.getByRole("status");

  await titleInput.fill("  review the pull request  ");
  await saveButton.click();

  await expect(feedback).toHaveText("Task saved.");
  await expect(savedTitle).toHaveText("Review the pull request");
  await expect(titleInput).toHaveValue("Review the pull request");
});
```

Τι να προσέξεις:

- Το callback του `page.route` τρέχει για κάθε request που ταιριάζει. Ελέγχει τη μέθοδο και το body. Μετά το `fulfill` στέλνει πίσω μια απάντηση με έναν τίτλο με κεφαλαίο πρώτο γράμμα. Αν αποτύχει ένας από τους ελέγχους του, το Playwright αναφέρει αυτή την αποτυχία και το test αποτυγχάνει.
- Το `fill` πληκτρολογεί το κείμενο, μαζί με τα κενά, και πυροδοτεί τα events input που ακούει η Angular. Μετά το route επιβεβαιώνει ότι τα κενά αφαιρέθηκαν πριν από την αποστολή.
- Τα `getByLabel`, `getByRole` και `getByTestId` είναι οι εκδοχές του Playwright για τα queries του Testing Library που είδες νωρίτερα.
- Το `await expect(locator).toHaveText(...)` ξαναδοκιμάζει μέχρι το element να έχει αυτό το κείμενο ή να λήξει το προεπιλεγμένο timeout των πέντε δευτερολέπτων. Είναι η ίδια αναμονή βάσει συνθήκης με το `waitFor`, ενσωματωμένη στο assertion. Το await στο `saveButton.click()` περιμένει μόνο το ίδιο το κλικ, όχι να τελειώσει η αποθήκευση.

Οι δύο τελευταίοι έλεγχοι είναι η γραμμή της επιτυχίας από τον πίνακα. Η σελίδα και το πεδίο δείχνουν και τα δύο το `Review the pull request`, την εκδοχή του server, αντί για το `review the pull request` που πληκτρολογήθηκε.

Οι εκδοχές των υπόλοιπων γραμμών για τον browser ακολουθούν το ίδιο μοτίβο. Για την περίπτωση της αποτυχίας, απάντησε με status σφάλματος και έλεγξε ότι το κείμενο που πληκτρολογήθηκε είναι ακόμα εκεί μόλις εμφανιστεί το μήνυμα αποτυχίας. Για κενό τίτλο και για το Cancel, μέτρα τα requests που βλέπει το route. Έλεγξε τον αριθμό μόνο αφού εμφανιστεί το ορατό αποτέλεσμα. Ένας αριθμός που μετρήθηκε πριν τελειώσει η αλληλεπίδραση αποδεικνύει πολύ λίγα.

Ένας πραγματικός browser σου επιτρέπει επίσης να ελέγξεις το πληκτρολόγιο:

- Το Enter στο πεδίο του τίτλου πρέπει να κάνει submit.
- Το Tab πρέπει να φτάνει και στα δύο κουμπιά.
- Το Space στο Cancel πρέπει να ακυρώνει χωρίς αποθήκευση.
- Το focus πρέπει να γυρίζει στο πεδίο μετά από κάθε αποτέλεσμα.

Το layout χρειάζεται δικούς του ελέγχους, όπως μεγάλους τίτλους, ένα viewport πλάτους 320 pixels και μεγεθυμένο κείμενο.

Ένα screenshot μπορεί να αποκαλύψει ένα πρόβλημα στο layout, αλλά δεν μπορεί να σου πει αν δούλεψε η αποθήκευση.

## Πώς λέγονται αυτά τα tests {#what-to-call-these-tests}

Έχεις δει τώρα τέσσερα αρχεία tests, οπότε αυτό είναι το λεξιλόγιο που χρησιμοποιεί ο κόσμος γι' αυτά. Οι ονομασίες περιγράφουν πόσος πραγματικός κώδικας τρέχει σε ένα test. Είναι θολές, οπότε όταν έχει σημασία, πες ακριβώς τι είναι πραγματικό και τι ψεύτικο.

| Ονομασία              | Σημασία                                                                | Σε αυτό το άρθρο                                                                 |
| --------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Unit test             | Ένα μικρό κομμάτι, ελεγμένο μόνο του                                   | Το `task.spec.ts` καλεί απευθείας το `normalizeTitle`                            |
| Component test        | Ένα component που έχει γίνει render, που το χειρίζεσαι μέσα από το template του | Το `task-page.spec.ts`                                                  |
| Integration test      | Πολλά πραγματικά κομμάτια που δουλεύουν μαζί                           | Πάλι το `task-page.spec.ts`: η σελίδα, ο editor και η επικύρωση είναι πραγματικά· η αποθήκευση είναι ψεύτικη |
| End-to-end (E2E) test | Μια ολόκληρη ροή μέσα από όλο το σύστημα σε λειτουργία, μαζί με τον πραγματικό server | Κανένα από αυτά                                                   |

Το `task-gateway.spec.ts` βρίσκεται ανάμεσα στο unit και στο integration. Το gateway και το πραγματικό `HttpClient` της Angular τρέχουν, με το δίκτυο αντικατεστημένο. Το `task-workflow.spec.ts` τρέχει σε πραγματικό browser. Το Playwright όμως δίνει την απάντηση που ορίζει το test αντί για τον server. Έτσι το test καλύπτει ολόκληρο το frontend και τίποτα πίσω από αυτό. Το Playwright λέγεται συχνά εργαλείο E2E. Ένα test όμως γίνεται end-to-end μόνο όταν συμμετέχει ο πραγματικός server. Το πού τρέχει ένα test, στο jsdom ή σε πραγματικό browser, και το πόσο από το σύστημα είναι πραγματικό είναι ξεχωριστές επιλογές.

Ένα **contract test** ελέγχει ότι ένας client και ένας πραγματικός server συμφωνούν στη μορφή των requests και των απαντήσεων. Το `task-gateway.spec.ts` ελέγχει μόνο την πλευρά του client, οπότε δεν μπορεί να καταλάβει αν ο server αλλάξει αυτό που δέχεται.

Κάποιες ονομασίες περιγράφουν αντίθετα τον σκοπό ενός test:

- Ένα **smoke test** είναι ένας γρήγορος έλεγχος ότι η πιο σημαντική διαδρομή δουλεύει καν, συνήθως αμέσως μετά από ένα build ή ένα deployment. Το test της αποθήκευσης στον browser θα μπορούσε να παίξει αυτόν τον ρόλο.
- Ένα **regression test** εμποδίζει ένα bug που διορθώθηκε να επιστρέψει. Αν κάποιος είχε βγάλει κάποτε έναν editor που έσβηνε το πρόχειρο όταν αποτύγχανε η αποθήκευση, το test του UI παραπάνω θα ήταν το regression test για εκείνο το bug.

Ένα test μπορεί να είναι πολλά από αυτά ταυτόχρονα. Δεν υπάρχει υποχρεωτικός αριθμός ή αναλογία για το καθένα.

## Πιάνει το test το bug; {#does-the-test-catch-the-bug}

Ένα test που περνά σου λέει μόνο ότι οι έλεγχοί του ίσχυσαν αυτή τη φορά. Για να μάθεις αν θα έπιανε το bug που υποτίθεται ότι πιάνει, κάνε ό,τι πρότεινε η αρχή. Χάλασε τον κώδικα επίτηδες σε ένα πρόχειρο αντίγραφο και τρέξε τα tests. Αυτό γίνεται με τα τέσσερα αρχεία tests αυτού του άρθρου:

| Αλλαγή στον κώδικα                                             | Τι γίνεται                                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------------- |
| Αφαίρεσε το `(submit)="save($event, titleInput)"` από τη φόρμα | Αποτυγχάνουν τα tests του UI για αποτυχία αποθήκευσης και κενό τίτλο, και το test του browser |
| Κάνε emit τον τίτλο που πληκτρολογήθηκε αντί για την εργασία που επιβεβαίωσε ο server | Αποτυγχάνει το test του browser: η σελίδα δείχνει `review the pull request` |
| Επανάφερε το πρόχειρο στον αποθηκευμένο τίτλο μέσα στο `catch` | Αποτυγχάνει το test του UI για αποτυχία αποθήκευσης, γιατί το κείμενο που πληκτρολογήθηκε χάθηκε |
| Στείλε `{ name: title }` αντί για `{ title }`                  | Αποτυγχάνουν το test του gateway και το test του browser            |
| Μετονόμασε τα `draftTitle`, `busy` και `titleError` μέσα στον editor | Όλα τα tests περνούν ακόμα                                    |

Η τελευταία γραμμή μετράει όσο και οι υπόλοιπες. Μια μετονομασία που δεν αλλάζει τίποτα από όσα βλέπει ένας άνθρωπος ή ο κώδικας που καλεί αυτό το κομμάτι δεν πρέπει να χαλάει τίποτα.

Τα εργαλεία που αυτοματοποιούν αυτή την ιδέα λέγονται εργαλεία **mutation testing**. Το Stryker είναι ένα τέτοιο για JavaScript και TypeScript. Ένα εργαλείο mutation testing:

1. κάνει μόνο του πολλές μικρές αλλαγές, όπως να γυρίσει το `===` σε `!==`
2. τρέχει τα tests σου πάνω σε κάθε αλλαγμένη εκδοχή
3. αναφέρει κάθε αλλαγή που δεν έπιασε κανένα test

Το χάλασμα του κώδικα με το χέρι, όπως στον πίνακα, είναι η ίδια ιδέα στραμμένη σε μία συγκεκριμένη ανησυχία. Δεν χρειάζεται επιπλέον εργαλείο.

Το **coverage** είναι διαφορετική μέτρηση. Αναφέρει ποιες γραμμές έτρεξαν κατά τα tests. Ένα test που φτάνει στο block `catch` αλλά δεν ελέγχει ποτέ το πρόχειρο καλύπτει παρ' όλα αυτά εκείνο το block. Αυτό το test εξακολουθεί να χάνει το bug που σβήνει το πρόχειρο. Το coverage είναι καλό για να βρίσκεις κώδικα που δεν αγγίζει κανένα test, αλλά δεν μπορεί να σου πει αν οι έλεγχοι είναι καλοί.

Δύο συνήθειες κρατούν τα tests αξιόπιστα:

- Κάθε test ετοιμάζει τη δική του κατάσταση:
  - τη δική του εργασία
  - το δικό του fake
  - τις δικές του απαντήσεις

  Η Angular επαναφέρει το `TestBed` ανάμεσα στα tests. Το Playwright δίνει σε κάθε test ένα καινούργιο browser context με δικά του cookies και δική του αποθήκευση. Κανένα από τα δύο δεν επαναφέρει δεδομένα σε πραγματικό κοινόχρηστο server, οπότε ένα test που βασίζεται στο ότι έτρεξε πρώτα ένα άλλο test θα χαλάσει μόλις αλλάξει η σειρά.
- Ονόμαζε τα tests με βάση το αποτέλεσμα. Όταν το «keeps the typed title and the saved title when saving fails» γίνει κόκκινο, το όνομά του σου λέει τι χάλασε. Ένα test με όνομα «καλεί τη συνάρτηση αποθήκευσης μία φορά» δεν σου λέει.

Σβήσε ή ξαναγράψε ένα test όταν η συντήρησή του κοστίζει περισσότερο από τα bugs που θα έπιανε. Περισσότερα tests που περνούν δεν σημαίνουν αυτόματα καλύτερη ανατροφοδότηση.

## Τελικός έλεγχος {#closing-check}

Πίσω στις δύο αλλαγές της αρχής. Η αποσύνδεση του κουμπιού Save έκανε τρία tests να αποτύχουν. Η μετονομασία των εσωτερικών του editor δεν χάλασε κανένα. Αυτό είναι το αποτέλεσμα που θέλεις. Τρεις ερωτήσεις σε φέρνουν εκεί:

1. **Τι μπορεί να δει κάποιος έξω από τον κώδικα;** Ονόμασε:
   - τα δεδομένα που δίνεις στον κώδικα
   - την ενέργεια
   - το ορατό αποτέλεσμα, μαζί με το τι πρέπει να γίνει όταν κάτι αποτυγχάνει
2. **Ποια αλλαγή πρέπει να κάνει αυτό το test να αποτύχει;** Το test πρέπει να αποτυγχάνει σε καθεμία από αυτές τις περιπτώσεις:
   - ένα χαλασμένο binding
   - ένα λάθος body στο request
   - ένα χαμένο πρόχειρο
   - ο λάθος τίτλος στην οθόνη

   Η μετονομασία μιας private μεθόδου πρέπει να αφήνει το test να περνά.
3. **Τι αποδεικνύει ένα test που περνά, και τι όχι;** Μια ψεύτικη απάντηση του server αποδεικνύει πώς χειρίζεται το frontend αυτή την απάντηση, όχι ότι ο server δουλεύει. Το jsdom αποδεικνύει ότι τα bindings και τα events δουλεύουν, όχι ότι δουλεύει το layout ή η εγγενής συμπεριφορά του πληκτρολογίου.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Angular: επισκόπηση του testing](https://angular.dev/guide/testing)
- [Angular: βασικά του testing για components](https://angular.dev/guide/testing/components-basics)
- [Angular: testing για HTTP requests](https://angular.dev/guide/http/testing)
- [Vitest: συναρτήσεις mock](https://vitest.dev/api/mock)
- [Testing Library: αναζήτηση elements](https://testing-library.com/docs/queries/about)
- [Testing Library: αναμονή για ασύγχρονα αποτελέσματα](https://testing-library.com/docs/dom-testing-library/api-async/)
- [Playwright: εγκατάσταση](https://playwright.dev/docs/intro)
- [Playwright: καλές πρακτικές](https://playwright.dev/docs/best-practices)
- [Playwright: αυτόματες επαναλήψεις των assertions](https://playwright.dev/docs/test-assertions)
- [Playwright: τα contexts του browser](https://playwright.dev/docs/browser-contexts)
- [Playwright: δρομολόγηση δικτύου](https://playwright.dev/docs/network)
- [Stryker: τι είναι το mutation testing](https://stryker-mutator.io/docs/)
