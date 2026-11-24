---
title: "Το URL είναι μέρος της κατάστασης της εφαρμογής σου"
description: "Κράτα την αναζήτηση, το φίλτρο, την ταξινόμηση και τη σελίδα μιας λίστας εργασιών στο URL, ώστε η ανανέωση, τα αντιγραμμένα links και το κουμπί Πίσω να δείχνουν όλα την ίδια εικόνα, με το input binding του Angular Router και signals."
pubDate: "2026-10-07T09:00:00Z"
updatedDate: "2026-11-24"
tags:
  - angular
  - typescript
audience:
  - frontend
---

Διαλέγεις «Open» στο φίλτρο κατάστασης μιας λίστας εργασιών. Η διεύθυνση αλλάζει σε `/tasks?status=open`. Μετά πατάς Πίσω. Η διεύθυνση γυρίζει σε `/tasks`. Η λίστα όμως δείχνει ακόμα μόνο τις ανοιχτές εργασίες. Το φίλτρο δείχνει ακόμα «Open». Μια ανανέωση της σελίδας ή ένα link που στέλνεις σε έναν συνάδελφο μπορεί να στραβώσει με παρόμοιο τρόπο και να δείξει διαφορετική λίστα από αυτή που κοιτούσες.

Αυτό το άρθρο φτιάχνει μια λίστα εργασιών όπου η διεύθυνση και η οθόνη δεν μπορούν να διαφωνήσουν. Το τελικό παράδειγμα είναι μια σταθερή λίστα στη μνήμη με:

- ένα πεδίο αναζήτησης
- ένα φίλτρο κατάστασης
- ταξινόμηση
- σελίδες

Αν ανοίξεις το `/tasks?status=open&q=report&sort=due&page=2`, βλέπεις τη σελίδα 2 των ανοιχτών εργασιών που ο τίτλος τους περιέχει «report», ταξινομημένων κατά ημέρα λήξης. Οι εγγραφές των εργασιών είναι γραμμένες μέσα στον κώδικα και δεν υπάρχει backend. Έτσι το URL επαναφέρει ρυθμίσεις, όχι αποθηκευμένες εγγραφές. Αυτά μένουν εκτός θέματος:

- η φόρτωση δεδομένων από server
- τα route guards
- οι ρυθμίσεις του deployment

Ο κώδικας χρησιμοποιεί Angular 22.2.1 και TypeScript 6.0.3 με αυστηρό έλεγχο των templates. Για να τον τρέξεις, θα χρειαστείς βασική TypeScript και ένα project του Angular CLI. Τα signals και τα APIs του router εξηγούνται εκεί που εμφανίζονται πρώτη φορά. Το styling λείπει από τα παραδείγματα. Άλλα άρθρα της σειράς καλύπτουν τα υπόλοιπα:

- την [κοινή παλέτα του άρθρου για το styling](/dump/blog/frontend-evolution-styling/#define-the-shared-palette-once) για να ταιριάξει η λίστα με την υπόλοιπη σειρά
- το [άρθρο για την προσβασιμότητα](/dump/blog/accessibility-in-practice/) για τα native controls και τα μηνύματα κατάστασης που χρησιμοποιούνται εδώ
- το [άρθρο για τις φόρμες](/dump/blog/forms-and-validation/) για το γιατί μια φόρμα κρατά ξεχωριστό πρόχειρο

## Περιεχόμενα {#contents}

1. [Γιατί το παλιό φίλτρο μένει στην οθόνη](#why-the-old-filter-stays-on-screen)
2. [Τα μέρη μιας διεύθυνσης](#read-the-parts-of-an-address)
3. [Τι ανήκει στο URL](#decide-what-belongs-in-the-url)
4. [Ο μικρότερος κύκλος που δουλεύει](#build-the-smallest-working-loop)
5. [Έλεγχος κάθε τιμής που δίνει το URL](#check-every-value-the-url-supplies)
6. [Φιλτράρισμα, ταξινόμηση και σελιδοποίηση των εργασιών](#filter-sort-and-paginate-the-tasks)
7. [Ένα πρόχειρο αναζήτησης δίπλα στην εφαρμοσμένη αναζήτηση](#keep-a-search-draft-next-to-the-applied-search)
8. [Η πλήρης λίστα εργασιών](#build-the-full-task-list)
9. [Ένα ιστορικό με βήματα που έχουν νόημα](#make-history-describe-meaningful-steps)
10. [Έλεγχος ανανέωσης, Πίσω και αντιγραμμένων links](#check-refresh-back-and-copied-links)
11. [Τι διόρθωσε τα τρία bugs](#what-fixed-the-three-bugs)

## Γιατί το παλιό φίλτρο μένει στην οθόνη {#why-the-old-filter-stays-on-screen}

Μια συνηθισμένη πρώτη εκδοχή κρατά το φίλτρο σε ένα πεδίο του component (μια ιδιότητα της κλάσης του component). Διαβάζει τη διεύθυνση μία φορά, όταν ξεκινά το component:

```ts
export class TaskList {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  status = "all";

  ngOnInit() {
    this.status = this.route.snapshot.queryParamMap.get("status") ?? "all";
  }

  changeStatus(status: string) {
    this.status = status;
    this.router.navigate(["/tasks"], { queryParams: { status } });
  }
}
```

Το `inject(ActivatedRoute)` ζητά από την Angular ένα αντικείμενο που περιγράφει το τρέχον route. Το `inject(Router)` ζητά τον router, που αλλάζει τη διεύθυνση. Το `ngOnInit` είναι μια μέθοδος που καλεί η Angular μία φορά αφού δημιουργήσει το component. Το `get("status")` επιστρέφει `null` όταν η διεύθυνση δεν έχει `status`. Τότε το `??` πέφτει στο `"all"`.

Φαίνεται σωστό. Τα περισσότερα δουλεύουν. Όταν διαλέγεις «Open», ορίζεται το πεδίο και η διεύθυνση αλλάζει σε `/tasks?status=open`. Αν ανοίξεις αυτή τη διεύθυνση σε νέα καρτέλα, τρέχει το `ngOnInit`, που διαβάζει το `status=open`. Έτσι και η νέα καρτέλα δείχνει τις ανοιχτές εργασίες.

Το πρόβλημα εμφανίζεται με το Πίσω:

1. Ο browser γυρίζει τη διεύθυνση σε `/tasks`.
2. Ο router της Angular βλέπει ότι το `/tasks` και το `/tasks?status=open` χρησιμοποιούν το ίδιο route. Διαφέρει μόνο το κομμάτι μετά το `?`, οπότε κρατά στην οθόνη το ίδιο αντικείμενο `TaskList` αντί να φτιάξει νέο.
3. Το `ngOnInit` τρέχει μία φορά ανά αντικείμενο component, οπότε δεν ξανατρέχει.
4. Το `snapshot` είναι ένα αντίγραφο των τιμών του route τη στιγμή που το διαβάζεις. Δεν ενημερώνεται αργότερα.
5. Τίποτα δεν ξαναδιαβάζει τη διεύθυνση, οπότε το `status` μένει `"open"`.

Οι προηγούμενες εκδοχές του ίδιου component έχουν συχνά άλλα δύο bugs. Αν το `changeStatus` απλώς ορίζει το πεδίο και δεν κάνει ποτέ πλοήγηση, η διεύθυνση δεν περιέχει ποτέ το φίλτρο. Μια ανανέωση ξεκινά την εφαρμογή από την αρχή, οπότε η παλιά τιμή του πεδίου χάνεται. Ένα αντιγραμμένο link αντιγράφει μόνο το κείμενο της διεύθυνσης, όχι τις μεταβλητές στη μνήμη του browser σου. Έτσι όποιος το ανοίξει βλέπει όλες τις εργασίες.

Και τα τρία bugs έχουν την ίδια αιτία: δύο σημεία ισχυρίζονται το καθένα ότι ξέρουν το τρέχον φίλτρο. Η διεύθυνση λέει ένα πράγμα και ένα πεδίο του component λέει άλλο. Όταν διαφωνούν, η οθόνη είναι λάθος. Η διόρθωση είναι να αφαιρέσεις το δεύτερο σημείο. Το URL γίνεται το μόνο μέρος όπου ζει το φίλτρο. Η οθόνη διαβάζει από αυτό κάθε φορά που αλλάζει το URL, είτε η αλλαγή ήρθε από ένα select, είτε από ένα link, μια ανανέωση ή το Πίσω:

```text
URL → check the values → controls and visible tasks
 ↑
user picks an option → ask the router to navigate to the new URL
```

Το βέλος πηγαίνει μόνο προς μία κατεύθυνση. Όταν διαλέγεις μια επιλογή, η οθόνη δεν αλλάζει απευθείας. Η επιλογή αλλάζει το URL. Η οθόνη ακολουθεί το URL.

## Τα μέρη μιας διεύθυνσης {#read-the-parts-of-an-address}

Αυτή είναι μια πλήρης διεύθυνση χωρισμένη στα μέρη της:

```text
https://example.test/tasks?status=open&q=report&sort=due&page=2#results
                    └─┬──┘└─────────────────┬─────────────────┘└──┬───┘
                     path                 query                fragment
```

- Το **path**, `/tasks`, λέει ποια σελίδα της εφαρμογής θα εμφανιστεί. Ένα route όπως το `/tasks/41` θα μπορούσε να δείχνει μία εργασία.
- Το **query** ξεκινά μετά το `?`. Περιέχει **query parameters**: ζεύγη `name=value` χωρισμένα με `&`. Εδώ διαλέγουν ποιες εργασίες δείχνει η λίστα. Κάθε τιμή φτάνει ως κείμενο, οπότε το `page=2` σου δίνει το string `"2"`, όχι τον αριθμό 2.
- Το **fragment** ξεκινά μετά το `#`. Οι browsers το χρησιμοποιούν για να κάνουν scroll σε ένα element της σελίδας, όπως ένα με `id="results"`. Ο browser δεν στέλνει το fragment στον server. Αυτό το παράδειγμα δεν το χρησιμοποιεί.

Ο browser μπορεί να χωρίσει μια διεύθυνση σε αυτά τα μέρη. Δεν ξέρει όμως τι σημαίνουν για την εφαρμογή σου. Δεν ξέρει ότι το «open» είναι κατάσταση εργασίας ή ότι η αλλαγή του φίλτρου πρέπει να σε γυρίσει στη σελίδα 1. Αυτό το αποφασίζει ο κώδικάς σου.

Χαρακτήρες όπως το `&`, το `=`, το `#` και τα κενά έχουν ειδική σημασία σε μια διεύθυνση. Γι' αυτό οι τιμές που τους περιέχουν χρειάζονται **κωδικοποίηση** (encoding): ο χαρακτήρας αντικαθίσταται από ένα σύμβολο ποσοστού και τον κωδικό του χαρακτήρα. Υπόθεσε ότι το κείμενο αναζήτησης είναι `A&B`. Αν το κολλήσεις μόνος σου στη διεύθυνση, παίρνεις `?q=A&B`. Ο browser το διαβάζει ως δύο parameters: το `q` με τιμή `A`, και μια κενή parameter με όνομα `B`. Ένας builder για URLs γράφει αντί γι' αυτό `?q=A%26B`, όπου το `%26` είναι το κωδικοποιημένο `&`. Όταν η εφαρμογή διαβάζει τη διεύθυνση, αποκωδικοποιεί το `%26` πίσω σε `&`. Ο router της Angular κάνει αυτή την κωδικοποίηση και αποκωδικοποίηση για σένα, αρκεί να του δίνεις τις τιμές ως τιμές αντί να φτιάχνεις μόνος σου το string της διεύθυνσης.

Μια κοινή διεύθυνση σημαίνει «εφάρμοσε αυτές τις ρυθμίσεις στα δεδομένα που υπάρχουν τώρα». Δεν παγώνει τις εγγραφές. Σε μια πραγματική εφαρμογή, κάποιος μπορεί να ολοκληρώσει ή να σβήσει μια εργασία. Τότε το ίδιο URL δείχνει διαφορετικά αποτελέσματα.

## Τι ανήκει στο URL {#decide-what-belongs-in-the-url}

Για κάθε κομμάτι κατάστασης, κάνε τρεις ερωτήσεις:

- Πρέπει η αντιγραφή της διεύθυνσης να κρατά αυτή την επιλογή;
- Πρέπει ένας σελιδοδείκτης να την επαναφέρει την επόμενη εβδομάδα;
- Πρέπει το Πίσω να την αναιρεί;

Αν οι απαντήσεις είναι ναι, η κατάσταση ανήκει στο URL.

Αυτό ισχύει για επιλογές που ο χρήστης έχει ολοκληρώσει. Αυτές λέγονται **εφαρμοσμένες** επιλογές. Ο χρήστης εφάρμοσε μια επιλογή όταν:

- διάλεξε μια επιλογή σε ένα select
- ακολούθησε ένα link σελίδας
- πάτησε Apply στην αναζήτηση

Το κείμενο που ο χρήστης γράφει ακόμα στο πεδίο αναζήτησης δεν έχει εφαρμοστεί ακόμα.

| Είδος κατάστασης | Πού ζει | Γιατί |
| --- | --- | --- |
| Εφαρμοσμένη αναζήτηση, φίλτρο κατάστασης, ταξινόμηση, σελίδα, επιλεγμένη εργασία | Το URL | Το άνοιγμα της διεύθυνσης πρέπει να την επαναφέρει |
| Κείμενο αναζήτησης που γράφεται ακόμα, ανοιχτό μενού, hover | Το component | Είναι ημιτελής ή προσωρινή, όχι μια εικόνα που θα μοιραζόταν κανείς |
| Εγγραφές εργασιών | Δεδομένα της εφαρμογής, συνήθως φορτωμένα από server | Ένα φίλτρο διαλέγει ποιες εγγραφές θα φανούν· δεν τις κρατά |
| Θέμα ή προτιμώμενη πυκνότητα | Ένας χώρος αποθήκευσης προτιμήσεων όπως το `localStorage` | Πρέπει να διαρκεί σε πολλές διευθύνσεις και επισκέψεις |

Αυτές είναι κρίσεις, όχι σταθερή λίστα. Μια ανοιγμένη ενότητα μπορεί να ανήκει στο URL, αν είναι χρήσιμο να κάνεις link κατευθείαν σε αυτή.

Τα URLs είναι επίσης ορατό κείμενο. Καταλήγουν:

- στο ιστορικό του browser
- στα logs των servers
- σε εργαλεία analytics
- σε screenshots
- σε μηνύματα chat

Κράτα αυτά έξω από τα URLs:

- απόρρητες τιμές
- credentials
- ευαίσθητες αναζητήσεις

Η κωδικοποίηση απλώς κάνει τους χαρακτήρες ασφαλείς για μεταφορά. Ο καθένας μπορεί να τους αποκωδικοποιήσει.

## Ο μικρότερος κύκλος που δουλεύει {#build-the-smallest-working-loop}

Ξεκίνα μόνο με το φίλτρο κατάστασης. Χρειάζεσαι τέσσερα μικρά αρχεία:

- τα δεδομένα των εργασιών
- το component της λίστας εργασιών
- ένα root component
- το αρχείο εκκίνησης (bootstrap)

Αποθήκευσε το `tasks.ts`. Όλες οι εγγραφές είναι φανταστικές και σταθερές. Οι ημέρες λήξης γράφονται ως κείμενο `YYYY-MM-DD`, οπότε η σύγκρισή τους ως κείμενο τις ταξινομεί και κατά ημερομηνία.

```ts
export interface Task {
  readonly id: number;
  readonly title: string;
  readonly done: boolean;
  readonly due: string;
}

export const tasks: readonly Task[] = [
  { id: 1, title: "Prepare report outline", done: false, due: "2026-10-01" },
  { id: 2, title: "Check report figures", done: false, due: "2026-10-02" },
  { id: 3, title: "Review report citations", done: false, due: "2026-10-03" },
  { id: 4, title: "Write report summary", done: false, due: "2026-10-04" },
  {
    id: 5,
    title:
      "Review the quarterly report with the accessibility and customer-support teams before approval",
    done: false,
    due: "2026-10-05",
  },
  { id: 6, title: "Proofread report appendix", done: false, due: "2026-10-06" },
  { id: 7, title: "Share report agenda", done: false, due: "2026-10-07" },
  { id: 8, title: "Archive previous report", done: true, due: "2026-09-30" },
  { id: 9, title: "Read the DOM article", done: false, due: "2026-10-08" },
  { id: 10, title: "Check A&B + café ✓ <strong>report</strong>", done: false, due: "2026-10-09" },
];
```

Ο τίτλος της εργασίας 10 περιέχει χαρακτήρες που χρειάζονται κωδικοποίηση και κείμενο που μοιάζει με HTML. Υπάρχει για να ελέγξεις την αναζήτηση αργότερα.

### Ο router ορίζει τα inputs του component {#let-the-router-set-component-inputs}

Το component χρειάζεται την τιμή `status` από το URL. Ο router της Angular μπορεί να του τη δώσει απευθείας. Αποθήκευσε το `main.ts`:

```ts
import { bootstrapApplication } from "@angular/platform-browser";
import { provideRouter, withComponentInputBinding } from "@angular/router";
import type { Routes } from "@angular/router";
import { TaskApp } from "./task-app";
import { TaskList } from "./task-list";

const routes: Routes = [
  { path: "tasks", component: TaskList },
  { path: "", pathMatch: "full", redirectTo: "tasks" },
];

bootstrapApplication(TaskApp, {
  providers: [provideRouter(routes, withComponentInputBinding())],
});
```

Τι να προσέξεις:

- Το route για το `/tasks` δείχνει το `TaskList`. Το κενό path κάνει redirect στο `/tasks`.
- Το `withComponentInputBinding()` λέει στον router να αντιγράφει τις τιμές του route, μαζί και τις query parameters, στα inputs του component του route που έχουν το ίδιο όνομα. Με αυτό, το `?status=open` ορίζει ένα input με όνομα `status` σε `"open"`. Όταν η διεύθυνση δεν έχει `status`, ο router ορίζει αυτό το input σε `undefined`. Ο router το κάνει σε κάθε πλοήγηση, μαζί και στο Πίσω. Το κάνει ακόμα κι όταν κρατά το ίδιο αντικείμενο component.

Αποθήκευσε το `task-app.ts`. Το `<router-outlet />` του είναι το σημείο όπου ο router βάζει το component του τρέχοντος route:

```ts
import { Component } from "@angular/core";
import { RouterOutlet } from "@angular/router";

@Component({
  selector: "task-app",
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
export class TaskApp {}
```

Στο `src/index.html` που δημιουργεί το CLI, αντικατέστησε το root element μέσα στο `<body>` με `<task-app></task-app>`. Κράτα το `<base href="/">` του. Ο router το χρησιμοποιεί για να βρίσκει τις διευθύνσεις. Μια εφαρμογή που σερβίρεται από υποφάκελο χρειάζεται αντίστοιχο base.

### Ανάγνωση του URL μέσα από signals {#read-the-url-through-signals}

Το component χρησιμοποιεί δύο συναρτήσεις για signals. Ένα **signal** είναι μια τιμή που τη διαβάζεις καλώντας την σαν συνάρτηση, για παράδειγμα `this.status()`. Όταν ένα template ή ένα `computed` διαβάζει ένα signal, η Angular το θυμάται. Όταν αλλάζει το signal, η Angular ξαναϋπολογίζει το `computed` και ενημερώνει το template.

Το `input()` φτιάχνει ένα signal μόνο για ανάγνωση, που το ορίζει κάτι έξω από το component. Εδώ το ορίζει ο router:

```ts
readonly status = input<string>();
```

Το `computed()` φτιάχνει ένα signal μόνο για ανάγνωση, που η τιμή του βγαίνει από άλλα signals. Ξαναϋπολογίζεται όταν αλλάζουν εκείνα:

```ts
readonly selectedStatus = computed(() => {
  const status = this.status();
  if (status === "open" || status === "completed") {
    return status;
  }
  return "all";
});
```

Το `selectedStatus` μετατρέπει το ακατέργαστο κείμενο σε μία από τρεις γνωστές τιμές. Μια κατάσταση που λείπει ή είναι άγνωστη δείχνει όλες τις εργασίες.

### Αποθήκευση του ελάχιστου component {#save-the-minimal-component}

Αποθήκευσε το `task-list.ts`:

```ts
import { Component, computed, inject, input } from "@angular/core";
import { Router } from "@angular/router";
import { tasks } from "./tasks";
import type { Task } from "./tasks";

@Component({
  selector: "task-list",
  template: `
    <label for="task-status">Completion status</label>
    <select
      #statusSelect
      id="task-status"
      [value]="selectedStatus()"
      (change)="changeStatus(statusSelect.value)"
    >
      <option value="all">All</option>
      <option value="open">Open</option>
      <option value="completed">Completed</option>
    </select>

    <ul>
      @for (task of visibleTasks(); track task.id) {
        <li>{{ task.title }}</li>
      }
    </ul>
  `,
})
export class TaskList {
  private readonly router = inject(Router);
  readonly status = input<string>();

  readonly selectedStatus = computed(() => {
    const status = this.status();
    if (status === "open" || status === "completed") {
      return status;
    }
    return "all";
  });

  readonly visibleTasks = computed(() => {
    const status = this.selectedStatus();
    const visible: Task[] = [];
    for (const task of tasks) {
      const matches =
        status === "all" || (status === "open" && !task.done) || (status === "completed" && task.done);
      if (matches) {
        visible.push(task);
      }
    }
    return visible;
  });

  changeStatus(status: string) {
    this.router.navigate(["/tasks"], { queryParams: { status } });
  }
}
```

Τι να προσέξεις:

- Το `[value]="selectedStatus()"` ορίζει το select από το URL. Το select δεν αποφασίζει ποτέ μόνο του την τιμή του.
- Το `#statusSelect` δίνει όνομα στο select element, ώστε το `(change)` να περνά την τρέχουσα τιμή του στο `changeStatus`.
- Το `changeStatus` απλώς ζητά από τον router να κάνει πλοήγηση. Δεν ορίζει κανένα πεδίο. Το `navigate` περνά το `status` ως τιμή, οπότε ο router το κωδικοποιεί.
- Το `visibleTasks` διατρέχει τις σταθερές εγγραφές και κρατά όσες ταιριάζουν. Το `@for` επαναλαμβάνει το `<li>` για καθεμία. Το `track task.id` λέει στην Angular πώς να ξεχωρίζει τις εργασίες.

Ακολούθησε μία αλλαγή μέσα στον κύκλο:

1. Διαλέγεις «Open». Το `changeStatus("open")` ζητά από τον router να πάει στο `/tasks?status=open`.
2. Ο router ενημερώνει τη διεύθυνση και προσθέτει μια καταχώριση στο ιστορικό. Κρατά το ίδιο `TaskList` και ορίζει το input του `status` σε `"open"`.
3. Το `selectedStatus` και το `visibleTasks` ξαναϋπολογίζονται. Η Angular ενημερώνει το select και τη λίστα.
4. Πατάς Πίσω. Ο browser επαναφέρει το `/tasks`. Ο router ορίζει το `status` σε `undefined` στο ίδιο component. Το `selectedStatus` γίνεται `"all"`, οπότε η λίστα δείχνει όλες τις εργασίες.
5. Πατάς Μπροστά για να γυρίσεις στο `/tasks?status=open` και ανανεώνεις τη σελίδα. Ή επικολλάς αυτή τη διεύθυνση σε νέα καρτέλα. Η εφαρμογή ξεκινά. Ο router ταιριάζει το `/tasks?status=open` και δημιουργεί το `TaskList`. Ο router ορίζει επίσης το `status` σε `"open"`.

Αυτή είναι όλη η ιδέα. Το component δεν αποθηκεύει ποτέ το ίδιο το φίλτρο, οπότε δεν υπάρχει τίποτα που να μείνει με παλιά τιμή.

Γι' αυτό επίσης η προεπιλογή ζει στο `selectedStatus` αντί για το `input("all")`. Όταν η διεύθυνση χάνει το `status`, ο router ορίζει το input σε `undefined`, και αυτό αντικαθιστά οποιαδήποτε αρχική τιμή του έδωσες. Μια προεπιλογή πρέπει να εφαρμόζεται κάθε φορά που διαβάζεται η τιμή.

Αν προτιμάς να διαβάζεις μόνος σου το route, το `ActivatedRoute` έχει επίσης το `queryParamMap`, ένα Observable του RxJS που στέλνει νέα τιμή σε κάθε αλλαγή. Το input binding δίνει τις ίδιες ενημερώσεις χωρίς κώδικα για subscriptions.

## Έλεγχος κάθε τιμής που δίνει το URL {#check-every-value-the-url-supplies}

Ο ελάχιστος κύκλος εμπιστεύεται το URL περισσότερο απ' όσο πρέπει. Ο καθένας μπορεί:

- να αλλάξει μια διεύθυνση
- να ανοίξει έναν σελιδοδείκτη από παλιότερη έκδοση της εφαρμογής
- να επικολλήσει ένα link με τυπογραφικό λάθος

Χειρίσου τις τιμές του query όπως θα χειριζόσουν μια απάντηση από server: ως εξωτερική είσοδο που χρειάζεται έλεγχο.

Μια έκπληξη είναι τα επαναλαμβανόμενα κλειδιά. Το `?status=open&status=all` φτάνει ως ο πίνακας `["open", "all"]`, όχι ως string. Το ελάχιστο component δήλωσε `input<string>()`. Η TypeScript όμως δεν μπορεί να ελέγξει τι βάζει εκεί ο router την ώρα που τρέχει η εφαρμογή. Ούτε το `this.status() as string` θα βοηθούσε. Το `as` απλώς λέει στον compiler να σταματήσει να διαμαρτύρεται. Την ώρα που τρέχει η εφαρμογή θα είχες ακόμα πίνακα. Γι' αυτό ο parser παρακάτω δίνει σε κάθε ακατέργαστη τιμή τον τύπο `unknown`. Τότε η TypeScript δεν σε αφήνει να χρησιμοποιήσεις την τιμή μέχρι ο κώδικας να ελέγξει τι είναι.

### Πρώτα οι κανόνες {#choose-the-rules-first}

Η πολιτική είναι ανεκτική αλλά ορατή:

- Μια τιμή που λείπει δεν είναι λάθος. Αν λείπει μια τιμή, ο parser χρησιμοποιεί την προεπιλογή χωρίς μήνυμα.
- Αν μια τιμή είναι μη έγκυρη, ο parser χρησιμοποιεί την προεπιλογή μόνο για το συγκεκριμένο πεδίο. Τα άλλα πεδία κρατούν τις τιμές τους. Ένα σύντομο μήνυμα λέει τι άλλαξε.
- Τα κλειδιά που δεν ξέρει η εφαρμογή αγνοούνται. Εξαφανίζονται την επόμενη φορά που η εφαρμογή φτιάχνει ένα URL.

Αυτό μετράει ως μη έγκυρο για κάθε κλειδί:

| Κλειδί | Προεπιλογή όταν λείπει | Αποδεκτές τιμές | Μη έγκυρες τιμές |
| --- | --- | --- | --- |
| `status` | `all` | `all`, `open`, `completed` | Κενό ή οποιαδήποτε άλλη λέξη |
| `q` | Κενή αναζήτηση | Μία γραμμή κειμένου· τα κενά και στις δύο άκρες αφαιρούνται | Αλλαγή γραμμής μέσα στο κείμενο |
| `sort` | `due` | `due`, `title` | Κενό ή οποιαδήποτε άλλη λέξη |
| `page` | `1` | Ένας ακέραιος από το 1 και πάνω, γραμμένος χωρίς μηδενικά μπροστά | Κενό, `0`, αρνητικός, δεκαδικός, αριθμός σε εκθετική γραφή όπως το `1e2`, μηδενικό μπροστά, ή πολύ μεγάλος |

Κάθε κλειδί που εμφανίζεται πάνω από μία φορά είναι επίσης μη έγκυρο, ακόμα κι αν οι τιμές συμφωνούν.

«Πολύ μεγάλος» σημαίνει πέρα από τους **safe integers** της JavaScript: τους ακέραιους που ένας αριθμός της JavaScript μπορεί να αποθηκεύσει ακριβώς. Ο μεγαλύτερος είναι το `Number.MAX_SAFE_INTEGER`, 9.007.199.254.740.991. Πέρα από αυτόν, κοντινοί αριθμοί δεν ξεχωρίζουν, οπότε το `9007199254740992` και το `9007199254740993` γίνονται ο ίδιος αριθμός.

Ο κανόνας της αναζήτησης χρειάζεται την κωδικοποίηση για να εξηγηθεί. Το `q=re%0Aport` αποκωδικοποιείται σε «re», μια αλλαγή γραμμής και «port»: το `%0A` είναι το κωδικοποιημένο line feed. Το `%0D` είναι το κωδικοποιημένο carriage return. Το πεδίο αναζήτησης είναι ένα πεδίο κειμένου μίας γραμμής. Όταν ο κώδικας ορίζει την τιμή του, ο browser αφαιρεί τις αλλαγές γραμμής. Έτσι το πεδίο θα έδειχνε `report`, ενώ το φίλτρο θα έψαχνε κείμενο με αλλαγή γραμμής μέσα του. Η απόρριψη των αλλαγών γραμμής κρατά το πεδίο και το φίλτρο σε συμφωνία.

### Ο parser {#write-the-parser}

Αποθήκευσε το `task-view.ts`. Αυτά τα τέσσερα κομμάτια, με τη σειρά, αποτελούν το αρχείο. Πρώτα οι τύποι:

```ts
export type Status = "all" | "open" | "completed";
export type Sort = "due" | "title";

export interface ViewState {
  status: Status;
  q: string;
  sort: Sort;
  page: number;
}

export interface RawView {
  status: unknown;
  q: unknown;
  sort: unknown;
  page: unknown;
}

export interface InterpretedView {
  view: ViewState;
  issues: string[];
}
```

Το `ViewState` είναι αυτό που χρειάζεται η λίστα: τέσσερις ελεγμένες τιμές. Το `RawView` είναι αυτό που δίνει ο router: τέσσερις τιμές άγνωστου τύπου. Το `InterpretedView` συνδυάζει τις ελεγμένες ρυθμίσεις της λίστας με τα μηνύματα που θα εμφανιστούν.

Μετά, μια βοηθητική συνάρτηση που δέχεται ένα string:

```ts
function singleText(value: unknown, key: string, issues: string[]): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string") {
    issues.push(`${key}: use one text value; the default is shown.`);
    return undefined;
  }

  return value;
}
```

Το `singleText` ξεχωρίζει μια τιμή που λείπει από μια μη έγκυρη. Αν λείπει η τιμή, το `singleText` επιστρέφει `undefined` χωρίς μήνυμα. Αν ο router έδωσε τιμή που δεν είναι string, όπως τον πίνακα από ένα επαναλαμβανόμενο κλειδί, το `singleText` προσθέτει πρώτα ένα μήνυμα.

Μετά ο ίδιος ο parser:

```ts
export function interpretView(raw: RawView): InterpretedView {
  const issues: string[] = [];
  const view: ViewState = { status: "all", q: "", sort: "due", page: 1 };
  const status = singleText(raw.status, "status", issues);
  const q = singleText(raw.q, "q", issues);
  const sort = singleText(raw.sort, "sort", issues);
  const page = singleText(raw.page, "page", issues);

  if (status !== undefined) {
    if (status === "all" || status === "open" || status === "completed") {
      view.status = status;
    } else {
      issues.push("status: choose all, open, or completed; all is shown.");
    }
  }

  if (q !== undefined) {
    const search = q.trim();
    if (/[\r\n]/.test(search)) {
      issues.push("q: use a single-line search; the empty search is shown.");
    } else {
      view.q = search;
    }
  }

  if (sort !== undefined) {
    if (sort === "due" || sort === "title") {
      view.sort = sort;
    } else {
      issues.push("sort: choose due or title; due is shown.");
    }
  }

  if (page !== undefined) {
    const number = Number(page);
    const positiveDecimal = /^[1-9]\d*$/.test(page);
    if (positiveDecimal && Number.isSafeInteger(number)) {
      view.page = number;
    } else {
      issues.push("page: use a positive safe whole number without leading zeros; page 1 is shown.");
    }
  }

  return { view, issues };
}
```

Τι να προσέξεις:

- Το `view` ξεκινά με όλες τις προεπιλογές. Κάθε πεδίο αλλάζει μόνο όταν η τιμή του περνά τον έλεγχο.
- Πρώτα αφαιρούνται τα κενά από τις άκρες της αναζήτησης, οπότε οι αλλαγές γραμμής ακριβώς στις άκρες απλώς φεύγουν. Μετά το `/[\r\n]/` ψάχνει για carriage return ή line feed που έμεινε μέσα στο κείμενο.
- Το `/^[1-9]\d*$/` σημαίνει «ένα ψηφίο από το 1 ως το 9, μετά οποιοσδήποτε αριθμός ψηφίων, και τίποτε άλλο». Απορρίπτει τα `0`, `01`, `-1`, `1.5` και `1e2`.
- Το `Number(page)` μόνο του δεν αρκεί. Το `Number("")` είναι `0`. Το `Number("1e2")` είναι `100`. Άρα η μετατροπή κειμένου σε αριθμό δεν είναι το ίδιο με τον έλεγχό του. Μετά το `Number.isSafeInteger` απορρίπτει τους αριθμούς που είναι πολύ μεγάλοι.

Τέλος, η συνάρτηση που μετατρέπει τις ρυθμίσεις της λίστας πίσω σε τιμές του query:

```ts
export function viewQuery(view: ViewState): Record<string, string> {
  const query: Record<string, string> = {};

  if (view.status !== "all") {
    query["status"] = view.status;
  }
  if (view.q !== "") {
    query["q"] = view.q;
  }
  if (view.sort !== "due") {
    query["sort"] = view.sort;
  }
  if (view.page !== 1) {
    query["page"] = String(view.page);
  }

  return query;
}
```

Το `viewQuery` παίρνει ένα ελεγμένο `ViewState` και μπορεί να γράψει μόνο τα τέσσερα υποστηριζόμενα κλειδιά. Παραλείπει όσα έχουν την προεπιλεγμένη τιμή, κάτι που κρατά τις διευθύνσεις σύντομες: το προεπιλεγμένο URL είναι σκέτο `/tasks`. Επιστρέφει τιμές για να τις κωδικοποιήσει ο router. Πέρνα το κείμενο της αναζήτησης όπως είναι. Αν το κωδικοποιήσεις πρώτα μόνος σου, ο router το κωδικοποιεί ξανά. Έτσι το `A%26B` γίνεται `A%2526B`.

Ο router μπορεί επίσης να αλλάξει τον τρόπο που γράφεται μια διεύθυνση χωρίς να αλλάξει τις τιμές της. Στην πρώτη πλοήγηση, για παράδειγμα, ξαναγράφει το `page=%30` ως `page=0` (το `%30` είναι το κωδικοποιημένο `0`). Ξαναγράφει επίσης το `q=report+outline` ως `q=report%20outline`, γιατί ένα `+` σε query σημαίνει κενό. Ο parser βλέπει τις ίδιες αποκωδικοποιημένες τιμές και στις δύο περιπτώσεις.

Το [άρθρο για τις απαντήσεις των APIs](/dump/blog/api-responses-to-ui-models/#checking-the-response-at-runtime) εφαρμόζει την ίδια ιδέα στο JSON από έναν server. Η δήλωση ενός τύπου δεν ελέγχει τα δεδομένα, οπότε οι εξωτερικές τιμές περνούν από έλεγχο πριν τις χρησιμοποιήσει η εφαρμογή.

## Φιλτράρισμα, ταξινόμηση και σελιδοποίηση των εργασιών {#filter-sort-and-paginate-the-tasks}

Με ένα ελεγμένο `ViewState`, η επιλογή των ορατών εργασιών είναι απλή δουλειά με δεδομένα. Πρόσθεσε αυτό στο `tasks.ts`:

```ts
import type { ViewState } from "./task-view";

export interface TaskResults {
  total: number;
  pageCount: number;
  visible: readonly Task[];
}

export function projectTasks(records: readonly Task[], view: ViewState): TaskResults {
  const matching: Task[] = [];
  const search = view.q.toLowerCase();

  for (const task of records) {
    const matchesStatus =
      view.status === "all" ||
      (view.status === "open" && !task.done) ||
      (view.status === "completed" && task.done);
    const matchesSearch = task.title.toLowerCase().includes(search);

    if (matchesStatus && matchesSearch) {
      matching.push(task);
    }
  }

  matching.sort((left, right) => {
    if (view.sort === "title") {
      return left.title.localeCompare(right.title, "en") || left.id - right.id;
    }
    return left.due.localeCompare(right.due) || left.id - right.id;
  });

  const pageSize = 3;
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  if (view.page > pageCount) {
    return { total: matching.length, pageCount, visible: [] };
  }

  const start = (view.page - 1) * pageSize;
  return {
    total: matching.length,
    pageCount,
    visible: matching.slice(start, start + pageSize),
  };
}
```

Βάλε τη γραμμή `import` στην αρχή του αρχείου, πάνω από το `Task`.

Τι να προσέξεις:

- Ο βρόχος αντιγράφει τις εγγραφές που ταιριάζουν σε νέο πίνακα, οπότε η ταξινόμηση εκείνου του πίνακα αφήνει ανέγγιχτη τη σταθερή λίστα `tasks`.
- Η αναζήτηση είναι ένας απλός έλεγχος «ο τίτλος περιέχει αυτό το κείμενο» που δεν κάνει διάκριση πεζών και κεφαλαίων.
- Το `localeCompare` επιστρέφει `0` όταν δύο τίτλοι ή δύο ημερομηνίες είναι ίσοι. Τότε το `||` πέφτει στη διαφορά των IDs, οπότε οι ισοπαλίες ταξινομούνται πάντα με τον ίδιο τρόπο.
- Οι σελίδες κόβονται **μετά** το φιλτράρισμα και την ταξινόμηση, τρεις εργασίες ανά σελίδα.
- Μια έγκυρη σελίδα μπορεί να είναι πέρα από την τελευταία σελίδα, όπως το `page=500`. Η συνάρτηση κρατά αυτή τη σελίδα και επιστρέφει κενή λίστα. Έτσι η οθόνη μπορεί να το πει και να προσφέρει ένα link πίσω στη σελίδα 1. Η οθόνη δεν δείχνει σιωπηλά τη σελίδα 1 ενώ η διεύθυνση λέει 500.

## Ένα πρόχειρο αναζήτησης δίπλα στην εφαρμοσμένη αναζήτηση {#keep-a-search-draft-next-to-the-applied-search}

Το select της κατάστασης εφαρμόζει μια επιλογή μόλις τη διαλέξεις. Το πεδίο αναζήτησης δεν μπορεί να δουλέψει έτσι. Αν κάθε πάτημα πλήκτρου έκανε πλοήγηση, η πληκτρολόγηση του «report» θα δημιουργούσε καταχωρίσεις ιστορικού για «r», «re», «rep» και ούτω καθεξής. Γι' αυτό το πεδίο κρατά ένα **πρόχειρο** (draft). Μόνο το Apply βάζει την αναζήτηση στο URL.

Το πρόχειρο πρέπει να ακολουθεί την εφαρμοσμένη αναζήτηση. Όταν το Πίσω αλλάζει το `q` του URL, το πεδίο πρέπει να δείχνει την αναζήτηση που επανήλθε. Το πεδίο όμως δεν πρέπει να χάνει αυτό που γράφεις όταν αλλάζει μόνο η κατάσταση ή η ταξινόμηση. Το `linkedSignal` καλύπτει και τα δύο. Σε αυτό το απόσπασμα, το `this.view()` είναι το ελεγμένο `ViewState` που φτιάχνει από το URL το πλήρες component της επόμενης ενότητας:

```ts
readonly searchDraft = linkedSignal<string, string>({
  source: () => this.view().q,
  computation: (q, previous) => {
    if (previous?.source === q) {
      return previous.value;
    }
    return q;
  },
});
```

Ένα `linkedSignal` είναι ένα signal στο οποίο μπορείς να ορίσεις τιμή με `.set()`, όπως σε μια μεταβλητή. Η τιμή του επίσης ξαναϋπολογίζεται όταν αλλάζει κάποιο από τα signals που διαβάζει το `source`. Εδώ το `source` διαβάζει την εφαρμοσμένη αναζήτηση από το URL. Κάθε φορά που ξαναϋπολογίζεται, το `computation` παίρνει το νέο `q` και το `previous`. Το `previous` κρατά δύο τιμές. Το `previous.source` κρατά την προηγούμενη τιμή του `source`, δηλαδή την προηγούμενη εφαρμοσμένη αναζήτηση. Το `previous.value` κρατά την τρέχουσα τιμή του signal. Την πρώτη φορά δεν υπάρχει προηγούμενη τιμή, οπότε το `previous` είναι `undefined`. Το `previous?.source` το χειρίζεται αυτό. Το `?.` διαβάζει το `source` μόνο όταν υπάρχει το `previous`. Αλλιώς δίνει `undefined` αντί να πετάξει σφάλμα.

Ο έλεγχος ισότητας μετράει, γιατί ο υπολογισμός μπορεί να τρέξει ακόμα κι όταν το `q` δεν άλλαξε. Το `view()` ξαναϋπολογίζεται όποτε αλλάζει οποιαδήποτε τιμή του query, οπότε η επιλογή νέας κατάστασης ξανατρέχει τον υπολογισμό με το ίδιο `q`. Σε αυτή την περίπτωση η συνάρτηση επιστρέφει το `previous.value`, που είναι το ημιτελές κείμενό σου.

Αυτή είναι η πολιτική ως ένα παράδειγμα βήμα προς βήμα, ξεκινώντας από το `/tasks?q=report`:

1. Το πεδίο δείχνει «report».
2. Γράφεις μέχρι το πεδίο να λέει «report fig», χωρίς να πατήσεις Apply. Το URL και η λίστα δεν αλλάζουν.
3. Διαλέγεις «Open». Το URL παίρνει `status=open`. Το `q` όμως είναι ακόμα `report`, οπότε το πεδίο κρατά το «report fig».
4. Πατάς Apply. Το `q` του URL γίνεται `report fig`. Το πεδίο συνεχίζει να το δείχνει.
5. Πατάς Πίσω. Το `q` του URL είναι πάλι `report`, οπότε το πεδίο επανέρχεται σε «report».

Το πεδίο κρατά το ημιτελές κείμενο όσο η εφαρμοσμένη αναζήτηση μένει ίδια. Το πεδίο επανέρχεται στην εφαρμοσμένη αναζήτηση κάθε φορά που εκείνη αλλάζει. Τα πρόχειρα δεν αποθηκεύονται ανά καταχώριση ιστορικού, οπότε αν πας πάλι Μπροστά δεν επιστρέφει κείμενο που δεν εφάρμοσες ποτέ.

## Η πλήρης λίστα εργασιών {#build-the-full-task-list}

Το πλήρες component συνδυάζει τρία κομμάτια:

- τον parser
- τα αποτελέσματα των εργασιών
- το πρόχειρο της αναζήτησης

Το component είναι μεγάλο, οπότε εδώ εμφανίζεται σε κομμάτια. Το πλήρες αρχείο βρίσκεται στο τέλος αυτής της ενότητας.

### Ελεγμένες ρυθμίσεις από το URL {#read-the-url-into-one-checked-view}

```ts
export class TaskList {
  readonly status = input<unknown>();
  readonly q = input<unknown>();
  readonly sort = input<unknown>();
  readonly page = input<unknown>();
  private readonly router = inject(Router);

  readonly interpreted = computed(() =>
    interpretView({
      status: this.status(),
      q: this.q(),
      sort: this.sort(),
      page: this.page(),
    }),
  );
  readonly view = computed(() => this.interpreted().view);
  readonly results = computed(() => projectTasks(tasks, this.view()));
```

Τι να προσέξεις:

- Υπάρχει ένα input για κάθε κλειδί του query, με τύπο `unknown`, γιατί ο router μπορεί να βάλει εκεί οτιδήποτε.
- Το `interpreted` τρέχει τον parser όποτε αλλάζει οποιοδήποτε input. Το `view` και το `results` προκύπτουν από αυτό.
- Το component μπορεί μόνο να διαβάζει αυτά τα signals. Για να αλλάξεις τις ρυθμίσεις της λίστας, πρέπει να αλλάξεις το URL.

### Πλοήγηση αντί για ανάθεση σε πεδία {#navigate-instead-of-setting-fields}

```ts
  async applySearch(event: SubmitEvent) {
    event.preventDefault();
    const q = this.searchDraft().trim();
    const current = this.view();
    if (q === current.q) {
      this.searchDraft.set(q);
      return;
    }

    await this.navigate({ ...current, q, page: 1 });
  }

  async changeStatus(status: string) {
    if (status !== "all" && status !== "open" && status !== "completed") {
      throw new Error("Unknown task status from control.");
    }
    await this.navigate({ ...this.view(), status, page: 1 });
  }

  async changeSort(sort: string) {
    if (sort !== "due" && sort !== "title") {
      throw new Error("Unknown task sort from control.");
    }
    await this.navigate({ ...this.view(), sort, page: 1 });
  }

  pageQuery(page: number) {
    return viewQuery({ ...this.view(), page });
  }
```

Τι να προσέξεις:

- Το `{ ...current, q, page: 1 }` χρησιμοποιεί **object spread**. Αντιγράφει κάθε πεδίο του `current` σε ένα νέο αντικείμενο και μετά ορίζει το `q` και το `page`, αντικαθιστώντας τις τιμές που αντιγράφηκαν. Τα άλλα πεδία μένουν όπως ήταν.
- Η αλλαγή της αναζήτησης, της κατάστασης ή της ταξινόμησης σε στέλνει στη σελίδα 1, γιατί η σελίδα 2 μιας διαφορετικής λίστας δεν είναι το ίδιο σημείο. Τα links των σελίδων αλλάζουν μόνο τη σελίδα.
- Κάθε handler φτιάχνει ένα πλήρες `ViewState` από τις τρέχουσες ελεγμένες ρυθμίσεις της λίστας, ποτέ από το ακατέργαστο URL. Έτσι τα άγνωστα κλειδιά και οι μη έγκυρες τιμές φεύγουν από την επόμενη διεύθυνση.
- Αν εφαρμόσεις την ίδια αναζήτηση που είναι ήδη εφαρμοσμένη, δεν γίνεται πλοήγηση. Απλώς τακτοποιείται το πεδίο, για παράδειγμα αφαιρούνται τα κενά που πρόσθεσες στις άκρες.
- Η τιμή ενός select έχει τύπο `string`. Οι έλεγχοι `if` τη στενεύουν σε `Status` ή `Sort` χωρίς assertion με `as`. Οποιαδήποτε άλλη τιμή σημαίνει ότι το template έχει bug, οπότε ο handler πετά σφάλμα.

Όλη η πλοήγηση περνά από μία μέθοδο:

```ts
  readonly navigationMessage = signal("");

  async navigate(view: ViewState, replaceUrl = false) {
    this.navigationMessage.set("");
    const navigated = await this.router.navigate(["/tasks"], {
      queryParams: viewQuery(view),
      replaceUrl,
    });
    if (!navigated) {
      this.navigationMessage.set("The address didn't change, so the list is the same.");
    }
  }
}
```

Το `signal("")` φτιάχνει ένα εγγράψιμο signal με αρχική τιμή. Το `.set()` την αλλάζει.

Το `router.navigate` επιστρέφει ένα **Promise**: ένα αντικείμενο που παραδίδει το αποτέλεσμά του αργότερα. Το `await` σταματά αυτή τη μέθοδο μέχρι να τελειώσει ο router, ενώ η σελίδα συνεχίζει να ανταποκρίνεται. Το αποτέλεσμα είναι `true` όταν η πλοήγηση πέτυχε και `false` όταν δεν έγινε, για παράδειγμα όταν η νέα διεύθυνση είναι ίδια με την τρέχουσα. Τίποτα στην οθόνη δεν αλλάζει μέχρι ο router να ορίσει τα νέα inputs, γιατί η οθόνη διαβάζει μόνο το URL. Το `replaceUrl` καλύπτεται στην [ενότητα για το ιστορικό](#make-history-describe-meaningful-steps).

### Σύνδεση των controls {#bind-the-controls}

Η φόρμα αναζήτησης του template:

```html
<form (submit)="applySearch($event)">
  <label for="task-search">Search task titles</label>
  <input
    #searchInput
    id="task-search"
    name="q"
    type="text"
    [value]="searchDraft()"
    (input)="searchDraft.set(searchInput.value)"
  />
  <button type="submit">Apply search</button>
</form>
```

Τι να προσέξεις:

- Η πληκτρολόγηση πυροδοτεί το `input`, που αντιγράφει το κείμενο του πεδίου στο πρόχειρο. Το `[value]` βάζει το πρόχειρο πίσω στο πεδίο όταν αυτό επανέρχεται.
- Αν πατήσεις Enter στο πεδίο, η φόρμα υποβάλλεται, οπότε και το Enter και το κουμπί καλούν το `applySearch`.
- Το `event.preventDefault()` στο `applySearch` σταματά τη δική του υποβολή φόρμας του browser, που θα φόρτωνε νέα σελίδα.

Τα δύο selects ακολουθούν το ίδιο μοτίβο με τον ελάχιστο κύκλο και τώρα διαβάζουν από το `view()`:

```html
<label for="task-status">Completion status</label>
<select
  #statusSelect
  id="task-status"
  [value]="view().status"
  (change)="changeStatus(statusSelect.value)"
>
  <option value="all">All</option>
  <option value="open">Open</option>
  <option value="completed">Completed</option>
</select>

<label for="task-sort">Sort tasks</label>
<select
  #sortSelect
  id="task-sort"
  [value]="view().sort"
  (change)="changeSort(sortSelect.value)"
>
  <option value="due">Due day</option>
  <option value="title">Title</option>
</select>
```

### Εμφάνιση του τι περιείχε το URL {#show-what-the-url-contained}

```html
<section aria-labelledby="url-heading">
  <h2 id="url-heading">URL check</h2>
  <div role="status" aria-atomic="true">
    @for (issue of interpreted().issues; track issue) {
      <p>{{ issue }}</p>
    }
    <p>{{ navigationMessage() }}</p>
  </div>
  <button type="button" (click)="navigate(view(), true)">Clean up URL</button>
  <p>Replaces this history entry with the address of the view shown above.</p>
</section>
```

Τα μηνύματα του parser εμφανίζονται εδώ. Το `role="status"` κάνει τους screen readers να ανακοινώνουν νέο κείμενο στο element χωρίς να μετακινούν το focus. Το `aria-atomic="true"` τους κάνει να διαβάζουν ολόκληρο το element αντί μόνο για το κομμάτι που άλλαξε.

Με το «Clean up URL», ο router αλλάζει τη διεύθυνση ώστε να αντιστοιχεί στις ελεγμένες ρυθμίσεις της λίστας. Αυτή η διεύθυνση παραλείπει:

- τις μη έγκυρες τιμές
- τα άγνωστα κλειδιά
- τις προεπιλογές

Το δεύτερο όρισμα της κλήσης `navigate`, το `true`, ορίζει το `replaceUrl`.

### Εμφάνιση των αποτελεσμάτων και των links των σελίδων {#show-the-results-and-page-links}

```html
<section id="results" aria-labelledby="results-heading">
  <h2 id="results-heading">Results</h2>
  <p role="status" aria-atomic="true">
    Applied search: "{{ view().q }}". {{ results().total }} matching tasks. Page
    {{ view().page }} of {{ results().pageCount }}.
  </p>
  <ul>
    @for (task of results().visible; track task.id) {
      <li>
        <h3>{{ task.title }}</h3>
        @if (task.done) {
          <p>Completed</p>
        } @else {
          <p>Open</p>
        }
        <p>Due <time [attr.datetime]="task.due">{{ task.due }}</time></p>
      </li>
    }
  </ul>
  @if (results().total === 0) {
    <p>No matching tasks. Change the search or status, or show all tasks.</p>
    <a routerLink="/tasks">Show all tasks</a>
  } @else if (view().page > results().pageCount) {
    <p>This page is past the last page of results.</p>
  }
  <nav aria-label="Task result pages">
    @if (view().page > 1) {
      <a routerLink="/tasks" [queryParams]="pageQuery(1)">First page</a>
    }
    @if (view().page > 1 && view().page <= results().pageCount) {
      <a routerLink="/tasks" [queryParams]="pageQuery(view().page - 1)">Previous page</a>
    }
    @if (view().page < results().pageCount) {
      <a routerLink="/tasks" [queryParams]="pageQuery(view().page + 1)">Next page</a>
    }
  </nav>
</section>
<a routerLink="/tasks">Reset view</a>
```

Τι να προσέξεις:

- Το `{{ task.title }}` και το `{{ view().q }}` εισάγουν κείμενο, όχι HTML. Το `<strong>` της εργασίας 10 εμφανίζεται με τις γωνιακές αγκύλες όπως είναι.
- Ένα κενό αποτέλεσμα αναζήτησης και μια σελίδα πέρα από το τέλος παίρνουν διαφορετικά μηνύματα. Μια σελίδα πέρα από το τέλος προσφέρει το «First page», που κάνει πλοήγηση στη σελίδα 1 αντί να τη δείξει σιωπηλά.
- Το `[attr.datetime]` ορίζει το attribute `datetime` του element `<time>`, που δίνει την ημέρα λήξης σε μορφή που διαβάζουν οι μηχανές.
- Τα links των σελίδων είναι πραγματικά elements `<a>` με `RouterLink`. Το `[queryParams]` δίνει τις τιμές του query κάθε link από το `pageQuery`. Η Angular συμπληρώνει το `href` τους και χειρίζεται τα κλικ μέσα στην εφαρμογή. Σε αντίθεση με ένα `<div>` που απλώς δέχεται κλικ, τα links αφήνουν ακόμα τον κόσμο:
  - να τα αντιγράψει
  - να τα ανοίξει σε νέα καρτέλα
  - να τα ακολουθήσει με το πλήκτρο Enter
- Το «Reset view» πηγαίνει στο σκέτο `/tasks`. Ο router ορίζει και τα τέσσερα inputs σε `undefined`. Ο parser πέφτει σε όλες τις προεπιλογές.

<details>
<summary>Το πλήρες <code>task-list.ts</code></summary>

```ts
import { Component, computed, inject, input, linkedSignal, signal } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { interpretView, viewQuery } from "./task-view";
import type { ViewState } from "./task-view";
import { projectTasks, tasks } from "./tasks";

@Component({
  selector: "task-list",
  imports: [RouterLink],
  template: `
    <main>
      <h1>Task list</h1>

      <form (submit)="applySearch($event)">
        <label for="task-search">Search task titles</label>
        <input
          #searchInput
          id="task-search"
          name="q"
          type="text"
          [value]="searchDraft()"
          (input)="searchDraft.set(searchInput.value)"
        />
        <button type="submit">Apply search</button>
      </form>

      <label for="task-status">Completion status</label>
      <select
        #statusSelect
        id="task-status"
        [value]="view().status"
        (change)="changeStatus(statusSelect.value)"
      >
        <option value="all">All</option>
        <option value="open">Open</option>
        <option value="completed">Completed</option>
      </select>

      <label for="task-sort">Sort tasks</label>
      <select
        #sortSelect
        id="task-sort"
        [value]="view().sort"
        (change)="changeSort(sortSelect.value)"
      >
        <option value="due">Due day</option>
        <option value="title">Title</option>
      </select>

      <section aria-labelledby="url-heading">
        <h2 id="url-heading">URL check</h2>
        <div role="status" aria-atomic="true">
          @for (issue of interpreted().issues; track issue) {
            <p>{{ issue }}</p>
          }
          <p>{{ navigationMessage() }}</p>
        </div>
        <button type="button" (click)="navigate(view(), true)">Clean up URL</button>
        <p>Replaces this history entry with the address of the view shown above.</p>
      </section>

      <section id="results" aria-labelledby="results-heading">
        <h2 id="results-heading">Results</h2>
        <p role="status" aria-atomic="true">
          Applied search: "{{ view().q }}". {{ results().total }} matching tasks. Page
          {{ view().page }} of {{ results().pageCount }}.
        </p>
        <ul>
          @for (task of results().visible; track task.id) {
            <li>
              <h3>{{ task.title }}</h3>
              @if (task.done) {
                <p>Completed</p>
              } @else {
                <p>Open</p>
              }
              <p>Due <time [attr.datetime]="task.due">{{ task.due }}</time></p>
            </li>
          }
        </ul>
        @if (results().total === 0) {
          <p>No matching tasks. Change the search or status, or show all tasks.</p>
          <a routerLink="/tasks">Show all tasks</a>
        } @else if (view().page > results().pageCount) {
          <p>This page is past the last page of results.</p>
        }
        <nav aria-label="Task result pages">
          @if (view().page > 1) {
            <a routerLink="/tasks" [queryParams]="pageQuery(1)">First page</a>
          }
          @if (view().page > 1 && view().page <= results().pageCount) {
            <a routerLink="/tasks" [queryParams]="pageQuery(view().page - 1)">Previous page</a>
          }
          @if (view().page < results().pageCount) {
            <a routerLink="/tasks" [queryParams]="pageQuery(view().page + 1)">Next page</a>
          }
        </nav>
      </section>
      <a routerLink="/tasks">Reset view</a>
    </main>
  `,
})
export class TaskList {
  readonly status = input<unknown>();
  readonly q = input<unknown>();
  readonly sort = input<unknown>();
  readonly page = input<unknown>();
  private readonly router = inject(Router);

  readonly interpreted = computed(() =>
    interpretView({
      status: this.status(),
      q: this.q(),
      sort: this.sort(),
      page: this.page(),
    }),
  );
  readonly view = computed(() => this.interpreted().view);
  readonly results = computed(() => projectTasks(tasks, this.view()));
  readonly searchDraft = linkedSignal<string, string>({
    source: () => this.view().q,
    computation: (q, previous) => {
      if (previous?.source === q) {
        return previous.value;
      }
      return q;
    },
  });
  readonly navigationMessage = signal("");

  async applySearch(event: SubmitEvent) {
    event.preventDefault();
    const q = this.searchDraft().trim();
    const current = this.view();
    if (q === current.q) {
      this.searchDraft.set(q);
      return;
    }

    await this.navigate({ ...current, q, page: 1 });
  }

  async changeStatus(status: string) {
    if (status !== "all" && status !== "open" && status !== "completed") {
      throw new Error("Unknown task status from control.");
    }
    await this.navigate({ ...this.view(), status, page: 1 });
  }

  async changeSort(sort: string) {
    if (sort !== "due" && sort !== "title") {
      throw new Error("Unknown task sort from control.");
    }
    await this.navigate({ ...this.view(), sort, page: 1 });
  }

  pageQuery(page: number) {
    return viewQuery({ ...this.view(), page });
  }

  async navigate(view: ViewState, replaceUrl = false) {
    this.navigationMessage.set("");
    const navigated = await this.router.navigate(["/tasks"], {
      queryParams: viewQuery(view),
      replaceUrl,
    });
    if (!navigated) {
      this.navigationMessage.set("The address didn't change, so the list is the same.");
    }
  }
}
```

</details>

Το `main.ts` και το `task-app.ts` μένουν όπως ήταν στον ελάχιστο κύκλο.

## Ένα ιστορικό με βήματα που έχουν νόημα {#make-history-describe-meaningful-steps}

Ο browser κρατά μια λίστα από **καταχωρίσεις ιστορικού** για κάθε καρτέλα, μία για κάθε διεύθυνση που επισκέφτηκες. Το Πίσω και το Μπροστά κινούνται μέσα σε αυτή τη λίστα. Όταν ακολουθείς ένα συνηθισμένο link, ο browser φορτώνει ένα νέο έγγραφο από τον server. Ένας router στην πλευρά του client, όπως αυτός της Angular, αλλάζει αντί γι' αυτό τη διεύθυνση και την οθόνη μέσα στη σελίδα που έχει ήδη φορτωθεί. Έτσι τα εσωτερικά links και οι αλλαγές στα selects εδώ δεν κατεβάζουν άλλο έγγραφο HTML. Το άνοιγμα ενός link σε νέα καρτέλα, ή μια ανανέωση, φορτώνει ακόμα το έγγραφο.

Ένας router μπορεί να αλλάξει το ιστορικό με δύο τρόπους:

- Το **push** προσθέτει νέα καταχώριση. Χρησιμοποίησέ το για μια επιλογή που ο χρήστης θα ήθελε να αναιρεί το Πίσω, όπως ένα νέο φίλτρο.
- Το **replace** αντικαθιστά την τρέχουσα καταχώριση. Χρησιμοποίησέ το όταν αλλάζει η διεύθυνση αλλά όχι η εικόνα, όπως όταν καθαρίζεις μια διεύθυνση με λάθη.

Το `router.navigate` κάνει push από προεπιλογή. Το `replaceUrl: true` το κάνει να κάνει replace. Γι' αυτό το «Clean up URL» περνά `true`. Το κουμπί αλλάζει το `?status=open&page=01&color=red` σε `?status=open`, που δείχνει την ίδια λίστα. Άρα το Πίσω δεν πρέπει να σταματά στην εκδοχή με τα λάθη. Το «First page» είναι ένα κανονικό link που κάνει push, γιατί η μετάβαση από τη σελίδα 500 στη σελίδα 1 είναι πραγματική αλλαγή εικόνας.

Όταν πατάς Πίσω ή Μπροστά, ο router της Angular παρατηρεί την αλλαγή της διεύθυνσης και τρέχει τα ίδια βήματα με κάθε άλλη πλοήγηση, μαζί και τον ορισμό των inputs του component. Έτσι το component δεν χρειάζεται επιπλέον κώδικα για το ιστορικό.

Ο browser μπορεί επίσης να αποθηκεύσει μια τιμή μαζί με κάθε καταχώριση ιστορικού, που λέγεται `history.state`. Οι routers τη χρησιμοποιούν για επιπλέον λεπτομέρειες της πλοήγησης. Το `history.state` δεν είναι μέρος της διεύθυνσης, οπότε κανένα από αυτά δεν μπορεί να το επαναφέρει:

- ένα αντιγραμμένο link
- ένας σελιδοδείκτης
- μια νέα καρτέλα

Γι' αυτό οι επιλογές που μοιράζεσαι, όπως τα φίλτρα, δεν πρέπει να εξαρτώνται από αυτό.

Μία ακόμα απαίτηση βρίσκεται έξω από την εφαρμογή. Όταν ανανεώνεις το `/tasks?status=open`, ο browser ζητά από τον server το `/tasks`, όχι το `/`. Ο server πρέπει να απαντήσει σε αυτό το request με το `index.html` της εφαρμογής. Αλλιώς η ανανέωση δείχνει τη σελίδα 404 του server πριν καν ξεκινήσει η Angular. Τα links μέσα στην εφαρμογή συνεχίζουν να δουλεύουν. Ο [οδηγός deployment της Angular](https://angular.dev/tools/cli/deployment#routed-apps-must-fall-back-to-indexhtml) δείχνει πώς ρυθμίζονται οι συνηθισμένοι servers. Το `ng serve` το κάνει ήδη αυτό στη διάρκεια της ανάπτυξης.

## Έλεγχος ανανέωσης, Πίσω και αντιγραμμένων links {#check-refresh-back-and-copied-links}

Μια διεύθυνση μπορεί να μοιραστεί μόνο αν κάθε τρόπος να φτάσεις σε αυτή δείχνει την ίδια εικόνα. Τρέξε την εφαρμογή και έλεγξε τον καθένα:

1. **Απευθείας πληκτρολόγηση:** άνοιξε το `/tasks?status=open&q=report&sort=due&page=2`. Έλεγξε ότι:
   - το φίλτρο κατάστασης δείχνει «Open»
   - το πεδίο ταξινόμησης δείχνει «Due day»
   - η σύνοψη δείχνει την εφαρμοσμένη αναζήτηση «report»
   - η λίστα δείχνει τις εργασίες 4, 5 και 6
   - υπάρχουν τρεις σελίδες, γιατί οκτώ ανοιχτές εργασίες περιέχουν «report»
2. **Νέα καρτέλα και ανανέωση:** άνοιξε την ίδια διεύθυνση σε νέα καρτέλα και μετά ανανέωσε τη σελίδα. Εμφανίζονται οι ίδιες ρυθμίσεις και εργασίες.
3. **Πρόχειρο:** γράψε στο πεδίο αναζήτησης χωρίς να εφαρμόσεις την αναζήτηση. Έλεγξε ότι δεν αλλάζουν:
   - η διεύθυνση
   - η λίστα
   - το ιστορικό
4. **Εφαρμογή:** πάτα Enter. Η διεύθυνση παίρνει την αναζήτηση χωρίς τα κενά στις άκρες και χάνει το `page`. Αν πατήσεις ξανά Enter με το ίδιο κείμενο, δεν προστίθεται καταχώριση στο ιστορικό.
5. **Selects και links σελίδων:** από τη σελίδα 2, άλλαξε την κατάσταση ή την ταξινόμηση. Η σελίδα επανέρχεται στο 1. Η εφαρμοσμένη αναζήτηση μένει. Ακολούθησε καθένα από αυτά τα links και έλεγξε ότι η διεύθυνσή του, όπως φαίνεται όταν περνάς το ποντίκι από πάνω ή όταν την αντιγράφεις, ταιριάζει με το πού πηγαίνει:
   - Next
   - Previous
   - First page
6. **Πίσω και Μπροστά:** γύρνα πίσω βήμα βήμα μέσα από αυτές τις αλλαγές. Το πεδίο αναζήτησης ακολουθεί την πολιτική του πρόχειρου από το παράδειγμα βήμα προς βήμα. Σε κάθε βήμα, συμφωνούν:
   - η διεύθυνση
   - τα selects
   - η σύνοψη
   - η λίστα
7. **Τιμές που αφαιρέθηκαν:** από μια διεύθυνση με φίλτρα, ακολούθησε το Reset view. Και οι τέσσερις ρυθμίσεις επιστρέφουν στις προεπιλογές τους χωρίς να ξαναφορτωθεί η σελίδα.
8. **Μη έγκυρες τιμές:** κάθε μη έγκυρο πεδίο δείχνει την προεπιλογή του και ένα μήνυμα. Τα άλλα πεδία κρατούν τις τιμές τους. Δοκίμασε:
   - `status=Open`
   - `status=open&status=all`
   - σελίδα `0`
   - σελίδα `01`
   - σελίδα `1e2`
   - σελίδα `9007199254740992`
   - `q=re%0Aport`, που αφήνει κενά και το πεδίο αναζήτησης και την εφαρμοσμένη αναζήτηση στη σύνοψη
9. **Clean up URL:** από την τελευταία μη έγκυρη διεύθυνση, πάτα Clean up URL. Έλεγξε ότι:
   - η διεύθυνση χάνει τις μη έγκυρες τιμές
   - τα μηνύματα εξαφανίζονται
   - το Πίσω προσπερνά την παλιά εκδοχή
10. **Ειδικοί χαρακτήρες:** εφάρμοσε την αναζήτηση `A&B + café ✓ <strong>report</strong>`. Έλεγξε ότι:
    - η διεύθυνση την κωδικοποιεί ως μία τιμή `q`
    - η ανανέωση ή η αντιγραφή του link φέρνει πίσω το ίδιο κείμενο
    - η εργασία 10 ταιριάζει
    - ο τίτλος της εργασίας 10 δείχνει τα tags `<strong>` όπως είναι
11. **Κενές σελίδες και σελίδες πέρα από το τέλος:** άνοιξε το `/tasks` με μόνο το `q=zzz` στο query, δηλαδή μια αναζήτηση για `zzz`. Έλεγξε ότι η σελίδα λέει πως καμία εργασία δεν ταιριάζει. Μετά άνοιξε το `/tasks` με μόνο το `page=500` στο query. Έλεγξε ότι η σελίδα λέει πως είναι πέρα από την τελευταία σελίδα και ότι προσφέρει το First page.

## Τι διόρθωσε τα τρία bugs {#what-fixed-the-three-bugs}

Όλα τα bugs της αρχής προέρχονταν από ένα πεδίο του component που κρατούσε το δικό του αντίγραφο του φίλτρου.

- Το **Πίσω** δουλεύει τώρα, γιατί ο router ορίζει τα inputs του component σε κάθε πλοήγηση, ακόμα κι όταν κρατά το ίδιο component. Τίποτα δεν διαβάζει τη διεύθυνση μόνο μία φορά στο `ngOnInit`, οπότε τίποτα δεν μένει με παλιά τιμή.
- Η **ανανέωση** δουλεύει, γιατί το φίλτρο ζει στη διεύθυνση, που επιβιώνει από μια ανανέωση. Ο router τη διαβάζει ξανά όταν ξεκινά η εφαρμογή.
- Τα **αντιγραμμένα links** δουλεύουν, γιατί η διεύθυνση κρατά κάθε εφαρμοσμένη επιλογή, κωδικοποιημένη από τον router ώστε να φτάνει ακέραιη.

Τα υπόλοιπα κάνουν αυτόν τον κύκλο ασφαλή για να βασίζεσαι πάνω του:

- ένας parser που χειρίζεται τις τιμές του query ως εξωτερική είσοδο
- επαναφορά στη σελίδα 1 όταν αλλάζει το φίλτρο
- ένα πρόχειρο αναζήτησης που δεν κάνει ποτέ πλοήγηση μόνο του
- replace αντί για push όταν αλλάζει μόνο ο τρόπος που γράφεται η διεύθυνση

## Τελικός έλεγχος {#closing-check}

1. Γιατί το Πίσω αφήνει ένα φίλτρο με παλιά τιμή όταν το component διαβάζει το `snapshot` στο `ngOnInit`;
2. Γιατί το πεδίο αναζήτησης κρατά ένα πρόχειρο αντί να κάνει πλοήγηση σε κάθε πάτημα πλήκτρου;
3. Γιατί ένα `page` που λείπει αντιμετωπίζεται διαφορετικά από το `page=0`;
4. Πότε πρέπει μια πλοήγηση να κάνει replace στην καταχώριση ιστορικού αντί να κάνει push μια νέα;

Έλεγξε τη σκέψη σου:

- Ο router κρατά το ίδιο αντικείμενο component όταν αλλάζει μόνο το query, οπότε το `ngOnInit` δεν ξανατρέχει. Και ένα snapshot είναι αντίγραφο που δεν ενημερώνεται ποτέ.
- Το ημιτελές κείμενο δεν είναι εφαρμοσμένη επιλογή. Μια πλοήγηση ανά πάτημα πλήκτρου θα γέμιζε το ιστορικό με μισές αναζητήσεις, οπότε το Πίσω θα αναιρούσε πληκτρολόγηση αντί για αλλαγές εικόνας.
- Μια τιμή που λείπει είναι φυσιολογική. Αν λείπει μια τιμή, ο parser χρησιμοποιεί την προεπιλογή χωρίς μήνυμα. Το `page=0` είναι μια τιμή που έδωσε κάποιος και που παραβιάζει τον κανόνα για τον αριθμό της σελίδας. Ο parser χρησιμοποιεί την προεπιλογή και προσθέτει ένα μήνυμα.
- Κάνε replace όταν η εικόνα μένει ίδια και αλλάζει μόνο η διεύθυνση, όπως όταν καθαρίζεις ένα URL με λάθη. Κάνε push όταν ο χρήστης κάνει μια επιλογή που πρέπει να αναιρεί το Πίσω.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [HTML Standard: τα πεδία κειμένου μίας γραμμής αφαιρούν τις αλλαγές γραμμής από την τιμή τους](<https://html.spec.whatwg.org/multipage/input.html#text-(type=text)-state-and-search-state-(type=search)>)
- [MDN: τα μέρη ενός URL και η ασφαλής κατασκευή του](https://developer.mozilla.org/en-US/docs/Web/API/URL)
- [MDN: fragments](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment)
- [MDN: URLSearchParams και επαναλαμβανόμενα κλειδιά](https://developer.mozilla.org/en-US/docs/Web/API/URLSearchParams)
- [MDN: ιστορικό της συνεδρίας, push και replace](https://developer.mozilla.org/en-US/docs/Web/API/History_API/Working_with_the_History_API)
- [Angular: πλοήγηση με links και με τον Router](https://angular.dev/guide/routing/navigate-to-routes)
- [Angular: ανάγνωση της κατάστασης του route και snapshots](https://angular.dev/guide/routing/read-route-state)
- [Angular: component input binding](https://angular.dev/api/router/withComponentInputBinding)
- [Angular: RouterLink](https://angular.dev/api/router/RouterLink)
- [Angular: navigation extras και replaceUrl](https://angular.dev/api/router/NavigationExtras)
- [Angular: τα αποτελέσματα του Router.navigate](https://angular.dev/api/router/Router)
- [Angular: σερβίρισμα της εφαρμογής για deep links](https://angular.dev/tools/cli/deployment#routed-apps-must-fall-back-to-indexhtml)
- [Angular: signals και computed τιμές](https://angular.dev/guide/signals)
- [Angular: linkedSignal](https://angular.dev/guide/signals/linked-signal)
