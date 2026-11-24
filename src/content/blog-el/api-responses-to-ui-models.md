---
title: "Μία εργασία, διαφορετικά μοντέλα: από τις γραμμές της βάσης δεδομένων στο interface"
description: "Ακολούθησε μία εργασία από τις γραμμές της βάσης δεδομένων, μέσα από μια απάντηση JSON και ένα ελεγμένο μοντέλο του frontend, μέχρι τη γραμμή και τον editor που τη δείχνουν, και μετά στείλε πίσω μια αλλαγή και έλεγξε την απάντηση του server."
pubDate: "2026-10-06T12:00:00Z"
updatedDate: "2026-11-24"
tags:
  - typescript
  - angular
  - api
audience:
  - frontend
  - backend
---

Η γραμμή της εργασίας στην οθόνη γράφει «Assigned to Mina Patel». Η γραμμή της βάσης δεδομένων πίσω της δεν περιέχει καθόλου αυτό το όνομα, μόνο `assignee_id: 7`. Ο editor της ίδιας εργασίας δεν δείχνει κι αυτός το όνομα. Προσφέρει μια επιλογή για να κρατήσεις ή να αφαιρέσεις την ανάθεση. Άρα η ίδια εργασία έχει ήδη διαφορετικό σχήμα σε καθένα από αυτά τα σημεία.

Είναι δελεαστικό να γράψεις ένα interface `Task` και να το χρησιμοποιείς παντού, από τη βάση δεδομένων μέχρι το template. Αυτό το άρθρο ακολουθεί μία εργασία από τη βάση δεδομένων ως την οθόνη και πίσω. Δείχνει το σχήμα που παίρνει η εργασία σε κάθε βήμα, και τι πάει στραβά όταν το σχήμα ενός βήματος περνά στο επόμενο.

Θα χρειαστείς:

- το [άρθρο για τη σύνθεση components](/dump/blog/angular-component-composition/) για τα `input`, `signal`, `computed` και `linkedSignal`
- το [άρθρο για τις φόρμες](/dump/blog/forms-and-validation/) για την ιδέα ενός πρόχειρου επεξεργασίας που κρατιέται χωριστά από τα αποδεκτά δεδομένα, και για μια πρώτη ματιά στα schemas του Zod
- βασικά `async` και `await`

Ο κώδικας του client χρησιμοποιεί:

- Angular 22.2.1
- TypeScript 6.0.3
- Zod 4.6.5

Οι εγγραφές της βάσης δεδομένων και του backend είναι σκίτσα για την εξήγηση, όχι κώδικας για να τρέξεις. Ο client μιλά με έναν ψεύτικο server που ζει στη μνήμη, οπότε τίποτα δεν περνά από το δίκτυο και τίποτα δεν αποθηκεύεται.

## Περιεχόμενα {#contents}

1. [Ακολούθησε μία εργασία από τη βάση δεδομένων ως την οθόνη](#follow-one-task-from-the-database-to-the-screen)
2. [Τι φτάνει: κείμενο JSON](#what-arrives-json-text)
3. [Δύο είδη ημερομηνιών](#two-kinds-of-dates)
4. [Έλεγχος της απάντησης κατά την εκτέλεση](#checking-the-response-at-runtime)
5. [Το `null`, η απουσία και το κενό σημαίνουν διαφορετικά πράγματα](#null-missing-and-empty-mean-different-things)
6. [Mapping της απάντησης στο `Task` του frontend](#mapping-the-response-into-the-frontend-task)
7. [Διαμόρφωση της εργασίας για τη γραμμή](#shaping-the-task-for-the-row)
8. [Αποστολή μιας αλλαγής πίσω](#sending-an-edit-back)
9. [Τα components της Angular](#the-angular-components)

## Ακολούθησε μία εργασία από τη βάση δεδομένων ως την οθόνη {#follow-one-task-from-the-database-to-the-screen}

Ξεκίνα από εκεί όπου αποθηκεύεται η εργασία. Μια βάση δεδομένων κρατά τις εργασίες σε έναν πίνακα και τους χρήστες σε άλλον, οπότε η γραμμή της εργασίας κρατά μόνο το ID του υπευθύνου:

```text
Task row:
  task_id:       41
  title_text:    "Review the CSS layout"
  completed:     false
  assignee_id:   7
  due_date:      2026-10-06                 (calendar date)
  created_at:    2026-10-06 00:30:00 UTC    (instant)

User row:
  user_id:       7
  display_name:  "Mina Patel"
```

Πρόσεξε δύο πράγματα. Πρώτον, το `assignee_id: 7` δείχνει στη γραμμή του χρήστη με `user_id` 7. Ένας αποθηκευμένος δείκτης σαν αυτόν λέγεται **foreign key**. Η εργασία αναφέρεται στον χρήστη αντί να αντιγράφει το όνομά του σε κάθε εργασία. Δεύτερον, η εργασία έχει δύο διαφορετικά είδη ημερομηνίας. Το `due_date` είναι μια μέρα στο ημερολόγιο. Η εργασία λήγει στις 6 Οκτωβρίου, όπου κι αν βρίσκεσαι. Το `created_at` είναι μια **χρονική στιγμή** (instant), μία ακριβής στιγμή στον χρόνο. Η [ενότητα για τις ημερομηνίες](#two-kinds-of-dates) δείχνει γιατί μετράει αυτή η διαφορά.

Ο κώδικας του backend διαβάζει αυτές τις γραμμές και φτιάχνει κάτι πιο κοντά στο πώς μιλούν οι άνθρωποι για την εργασία: «η εργασία 41, ανατεθειμένη στη Mina Patel, λήγει στις 6 Οκτωβρίου».

```text
Task record in the backend:
  id:          41
  title:       "Review the CSS layout"
  completion:  "open"
  assignee:    { id: 7, name: "Mina Patel" }
  dueDate:     CalendarDate(2026, 10, 6)
  createdAt:   Instant(2026-10-06T00:30:00Z)
```

Τα `CalendarDate(...)` και `Instant(...)` είναι συμβολισμός για «μια μέρα του ημερολογίου» και «μια στιγμή», όχι κάποια συγκεκριμένη βιβλιοθήκη. Ο υπεύθυνος είναι τώρα ένα εσωτερικό αντικείμενο με όνομα αντί για σκέτο ID. Ένα σχήμα σαν αυτό, χτισμένο γύρω από τις έννοιες της ίδιας της εφαρμογής αντί για τους πίνακες της βάσης δεδομένων, λέγεται συχνά **domain model**. «Domain» σημαίνει το αντικείμενο με το οποίο ασχολείται η εφαρμογή, εδώ οι εργασίες και οι άνθρωποι στους οποίους ανατίθενται. Το domain model είναι συνήθως απλά δεδομένα. Είναι επίσης το σημείο όπου ζουν οι κανόνες του backend, όπως το τι πρέπει να ισχύει πριν μπορέσει να ολοκληρωθεί μια εργασία.

Η κατασκευή ενός σχήματος από ένα άλλο με αυτόν τον τρόπο λέγεται **mapping**. Ένας mapper μπορεί:

- να διαλέγει πεδία
- να τα μετονομάζει
- να τα συνδυάζει
- να μετατρέπει τους τύπους τους

Ένας mapper δεν χρειάζεται να αντιγράφει κάθε ιδιότητα. Γι' αυτό επίσης τα ονόματα των στηλών της βάσης δεδομένων δεν χρειάζεται να φτάνουν στο frontend. Αν κάποιος μετονομάσει το `title_text`, αλλάζει μόνο ο mapper του backend. Το frontend συνεχίζει να παίρνει `title`.

Από την εγγραφή του backend, η εργασία συνεχίζει το ταξίδι της:

```text
Database rows
        ↕  backend code maps rows to records
Backend domain model
        ↕  backend code builds the response
JSON response (a DTO)
        ↓  frontend checks it, then maps it
Frontend Task
        ↓  each component derives what it shows
Row view model and editor draft
```

Μια αλλαγή ταξιδεύει πίσω την ίδια διαδρομή:

1. Το πρόχειρο του editor γίνεται ένα request ενημέρωσης.
2. Ο server την εφαρμόζει.
3. Η απάντηση του server είναι άλλη μια απάντηση JSON που το frontend ελέγχει με τον ίδιο τρόπο.

Το υπόλοιπο άρθρο χτίζει το μισό αυτής της διαδρομής που αφορά το frontend. Κάθε όνομα στο διάγραμμα εξηγείται στο βήμα όπου εμφανίζεται.

## Τι φτάνει: κείμενο JSON {#what-arrives-json-text}

Αυτό είναι το body της απάντησης που παίρνει το frontend όταν ζητά την εργασία 41:

```json
{
  "task_id": 41,
  "title": "Review the CSS layout",
  "status": "open",
  "assignee": {
    "user_id": 7,
    "display_name": "Mina Patel"
  },
  "due_on": "2026-10-06",
  "created_at": "2026-10-06T00:30:00Z"
}
```

Αυτό είναι κείμενο, μια σειρά χαρακτήρων στο body μιας απάντησης HTTP. Έχει σχήμα φτιαγμένο για αυτό το ένα request:

- ονόματα πεδίων σε snake_case
- μια λέξη για την κατάσταση αντί για boolean
- το όνομα του υπευθύνου μέσα, ώστε το frontend να μη χρειάζεται δεύτερο request για να το βρει

Ένα αντικείμενο με τα πεδία που χρειάζονται δύο προγράμματα για μια συγκεκριμένη ανταλλαγή λέγεται **data transfer object**, ή **DTO**. Το request ενημέρωσης πιο κάτω στο άρθρο είναι ένα διαφορετικό DTO με διαφορετικά πεδία, γιατί κάνει άλλη δουλειά.

Το backend και το frontend συμφωνούν στο τι σημαίνει κάθε πεδίο. Σε αυτό το παράδειγμα:

- Αυτά τα πεδία υπάρχουν πάντα:
  - `task_id`
  - `title`
  - `status`
  - `due_on`
  - `created_at`
- Το `status` είναι είτε `"open"` είτε `"completed"`.
- Το `due_on` είναι μια ημερομηνία ημερολογίου, ή `null` όταν η εργασία δεν έχει ημερομηνία λήξης.
- Το `created_at` είναι μια χρονική στιγμή με ρητή αναφορά ώρας, όπως το `Z` εδώ.
- Το `assignee` μπορεί να είναι:
  - ένα αντικείμενο
  - `null`
  - εντελώς απόν

  Αυτά τα τρία σημαίνουν διαφορετικά πράγματα, που τα καλύπτει [η δική τους ενότητα](#null-missing-and-empty-mean-different-things).

Η μετατροπή τιμών σε κείμενο ώστε να σταλούν ή να αποθηκευτούν λέγεται **serialization**. Η μετατροπή του κειμένου ξανά σε τιμές λέγεται **parsing**. Το JSON έχει αυτές τις τιμές και τίποτα άλλο:

- αντικείμενα
- πίνακες
- strings
- αριθμούς
- booleans
- `null`

Το JSON δεν έχει τύπο ημερομηνίας, οπότε μια ημερομηνία πρέπει να ταξιδέψει ως string. Τίποτα μέσα στο JSON δεν λέει ποια strings είναι ημερομηνίες.

Μπορείς να το δεις στη JavaScript. Αποθήκευσε αυτόν τον έλεγχο ως `wire-check.ts` και τρέξ' τον με `node wire-check.ts`. Το Node.js 22.18 και νεότερο μπορεί να τρέξει απευθείας αρχεία TypeScript αφαιρώντας πρώτα τους τύπους.

```ts
const encoded = JSON.stringify({
  created_at: new Date("2026-10-06T00:30:00Z"),
  assignee_id: undefined,
});

const decoded: unknown = JSON.parse(encoded);

console.log(encoded);
// {"created_at":"2026-10-06T00:30:00.000Z"}
console.log(decoded);
// { created_at: '2026-10-06T00:30:00.000Z' }
console.log(JSON.stringify({ assignee_id: null }));
// {"assignee_id":null}
```

Πρόσεξε τρία πράγματα στην έξοδο:

- Το `JSON.stringify` μετέτρεψε το `Date` σε string. Το κάνει καλώντας τη μέθοδο `toJSON()` της ημερομηνίας, που γράφει τη χρονική στιγμή σε μορφή ISO.
- Το `JSON.parse` επέστρεψε ένα απλό αντικείμενο με `created_at` που είναι string. Το parsing δεν μετατρέπει ποτέ από μόνο του strings πίσω σε αντικείμενα `Date`.
- Το `assignee_id: undefined` εξαφανίστηκε. Το `undefined` δεν είναι τιμή του JSON, οπότε το `JSON.stringify` παραλείπει κάθε ιδιότητα αντικειμένου που το κρατά. Μέσα σε πίνακα θα έγραφε αντί γι' αυτό `null`. Μια ιδιότητα με τιμή `null` επιβιώνει, όπως δείχνει η τελευταία γραμμή.

Έχει σημασία και η δήλωση τύπου `decoded: unknown`. Το `JSON.parse` επιστρέφει `any`, έναν τύπο που σε αφήνει να διαβάσεις οποιαδήποτε ιδιότητα χωρίς παράπονο. Το **`unknown`** είναι το αντίθετο. Η TypeScript αφήνει την τιμή να υπάρχει, αλλά δεν σε αφήνει να διαβάσεις το `decoded.created_at` μέχρι ο κώδικάς σου να ελέγξει τι είναι στην πράξη η τιμή. Αυτός είναι ο σωστός τύπος για οτιδήποτε έρχεται από έξω από το πρόγραμμά σου.

## Δύο είδη ημερομηνιών {#two-kinds-of-dates}

Η εργασία λήγει στις 6 Οκτωβρίου. Δεν λήγει τα μεσάνυχτα σε κάποια συγκεκριμένη πόλη. Λήγει εκείνη τη μέρα για όλους. Η ώρα δημιουργίας της είναι κάτι άλλο. Η δημιουργία έγινε σε μία ακριβή στιγμή. Άνθρωποι σε διαφορετικά μέρη γράφουν αυτή τη στιγμή ως διαφορετικές ώρες ρολογιού.

Τρεις όροι περιγράφουν τις χρονικές στιγμές:

- Το **UTC** είναι το ρολόι αναφοράς από το οποίο μετριούνται οι ζώνες ώρας. Το `Z` στο τέλος του `2026-10-06T00:30:00Z` σημαίνει «αυτή η ώρα ρολογιού είναι σε UTC».
- Ένα **offset ζώνης ώρας** (time-zone offset), όπως το `+09:00`, λέει ότι η γραμμένη ώρα ρολογιού είναι εννιά ώρες μπροστά από το UTC. Άρα τα `2026-10-06T09:30:00+09:00` και `2026-10-06T00:30:00Z` είναι η ίδια χρονική στιγμή.
- Μια **ζώνη ώρας** (time zone), όπως η `America/Los_Angeles` ή η `Asia/Tokyo`, είναι το πλήρες σύνολο κανόνων ενός τόπου, μαζί με τις αλλαγές της θερινής ώρας, για τη μετατροπή μιας χρονικής στιγμής σε τοπική ώρα ρολογιού και μέρα ημερολογίου. Ένα offset σου λέει μόνο τη διαφορά από το UTC σε μία στιγμή.

Ένα `Date` της JavaScript κρατά μια χρονική στιγμή και τίποτα άλλο: ένα πλήθος χιλιοστών του δευτερολέπτου από την αρχή του 1970 σε UTC. Δεν θυμάται ποιο offset χρησιμοποίησε το αρχικό string. Ούτε μπορεί να κρατήσει «6 Οκτωβρίου» χωρίς να διαλέξει μια στιγμή. Από αυτή την επιλογή στιγμής προέρχεται ένα κλασικό bug με τις ημερομηνίες λήξης. Αποθήκευσε αυτό ως `dates-check.ts` και τρέξ' το με τον ίδιο τρόπο:

```ts
const naiveDue = new Date("2026-10-06");

console.log(
  new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "medium",
  }).format(naiveDue),
);
// Oct 5, 2026 — wrong for a task due on October 6.

console.log(
  new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    dateStyle: "medium",
  }).format(naiveDue),
);
// Oct 6, 2026 — the bug can be hidden in another zone.
```

Για ένα string μόνο με ημερομηνία, όπως το `"2026-10-06"`, η JavaScript διαλέγει ως στιγμή τα μεσάνυχτα UTC. Το Λος Άντζελες είναι επτά ώρες πίσω από το UTC τον Οκτώβριο, οπότε εκείνη τη στιγμή εκεί είναι ακόμα το βράδυ της 5ης Οκτωβρίου. Στο Λος Άντζελες ο formatter εμφανίζει «Oct 5, 2026». Το Τόκιο είναι μπροστά από το UTC, οπότε εκεί εμφανίζεται «Oct 6, 2026» και το bug δεν φαίνεται. Αν παρέλειπες το `timeZone`, ο formatter θα χρησιμοποιούσε όποια ζώνη έχει ρυθμισμένη ο υπολογιστής, οπότε το bug θα εμφανιζόταν σε κάποιους ανθρώπους και σε άλλους όχι.

Γι' αυτό αυτό το παράδειγμα κρατά την ημερομηνία λήξης ως το string `YYYY-MM-DD`:

- στην εργασία του frontend
- στον editor
- στο request ενημέρωσης

Μόνο η ώρα δημιουργίας γίνεται `Date`. Όταν η γραμμή χρειάζεται μια ευανάγνωστη ημερομηνία λήξης, μορφοποιεί το string σε UTC, την ίδια ζώνη που χρησιμοποίησε η JavaScript για το parsing, οπότε η μέρα δεν μπορεί να μετακινηθεί. Θα δεις αυτή τη βοηθητική συνάρτηση στην [ενότητα για τη γραμμή](#shaping-the-task-for-the-row).

## Έλεγχος της απάντησης κατά την εκτέλεση {#checking-the-response-at-runtime}

Ας πούμε ότι ο server αρχίζει να στέλνει `"status": "waiting"`, αλλά το frontend ξέρει μόνο τα `"open"` και `"completed"`. Ένα interface της TypeScript δεν θα το πιάσει αυτό. Οι τύποι υπάρχουν μόνο όσο γίνεται η μεταγλώττιση του κώδικά σου. Η JavaScript που τρέχει στον browser δεν έχει ίχνος τους, οπότε τίποτα δεν συγκρίνει την απάντηση με το interface σου.

Το `HttpClient` της Angular δουλεύει με τον ίδιο τρόπο. Όταν γράφεις

```ts
this.http.get<TaskDto>("/api/tasks/41");
```

το κομμάτι `<TaskDto>` είναι ένα όρισμα τύπου (generic type argument). Με αυτό λες στην TypeScript «εμπιστέψου με, αυτή η απάντηση είναι `TaskDto`». Η τεκμηρίωση της Angular το λέει type assertion. Το `HttpClient` κάνει parsing του JSON, αλλά δεν ελέγχει ότι το αποτέλεσμα ταιριάζει με τον τύπο. Αν ο server στείλει `"waiting"`, ο κώδικάς σου παίρνει `"waiting"`, με τύπο σαν να μην μπορούσε να συμβεί αυτό. Το παράδειγμα αυτού του άρθρου χρησιμοποιεί έναν ψεύτικο server αντί για το `HttpClient`, ώστε να μπορείς να το τρέξεις χωρίς RxJS ή στήσιμο HTTP. Το παράδειγμα όμως χειρίζεται την απάντηση του ψεύτικου server ακριβώς όπως θα χειριζόταν μια απάντηση από το `HttpClient`: ως `unknown` μέχρι να ελεγχθεί.

Για να ελέγξεις πραγματικά μια τιμή, χρειάζεσαι κώδικα που τρέχει. Ένα **schema** είναι ένα αντικείμενο που περιγράφει το σχήμα που περιμένεις και μπορεί να ελέγξει μια τιμή απέναντι σε αυτή την περιγραφή κατά την εκτέλεση. Αυτό το παράδειγμα χρησιμοποιεί το [Zod](https://zod.dev/), τη βιβλιοθήκη schemas από το άρθρο για τις φόρμες.

Δημιούργησε το `task-models.ts` και ξεκίνα με το schema για την απάντηση:

```ts
import { z } from "zod";

const idSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const nonBlankTextSchema = z.string().refine((value) => {
  return value.trim() !== "";
});

export const calendarDateSchema = z.iso.date().brand<"CalendarDate">();

export const taskResponseSchema = z.object({
  task_id: idSchema,
  title: nonBlankTextSchema,
  status: z.enum(["open", "completed"]),
  assignee: z
    .object({
      user_id: idSchema,
      display_name: nonBlankTextSchema,
    })
    .nullable()
    .optional(),
  due_on: calendarDateSchema.nullable(),
  created_at: z.iso.datetime({ offset: true }),
});

export type TaskDto = z.infer<typeof taskResponseSchema>;
export type CalendarDate = z.infer<typeof calendarDateSchema>;
```

Τι να προσέξεις:

- Το `idSchema` δέχεται μόνο ακέραιους θετικούς αριθμούς έως το `Number.MAX_SAFE_INTEGER`, που είναι 2^53 − 1. Πάνω από αυτό, οι αριθμοί της JavaScript δεν μπορούν να αναπαραστήσουν ακριβώς κάθε ακέραιο, οπότε δύο διαφορετικά IDs θα μπορούσαν να γίνουν ο ίδιος αριθμός.
- Το `.refine` προσθέτει σε ένα schema μια δική σου συνθήκη. Εδώ το string πρέπει να περιέχει κάτι άλλο εκτός από κενά, οπότε το `"   "` αποτυγχάνει.
- Το `z.enum(["open", "completed"])` δέχεται ακριβώς αυτά τα δύο strings. Το `"waiting"` αποτυγχάνει.
- Το `.nullable()` επιτρέπει το `null`. Το `.optional()` επιτρέπει στην ιδιότητα να λείπει. Το `assignee` χρησιμοποιεί και τα δύο, γιατί και οι δύο περιπτώσεις σημαίνουν κάτι.
- Το `z.iso.date()` δέχεται μια πραγματική ημερομηνία ημερολογίου `YYYY-MM-DD`, οπότε το `2026-02-30` αποτυγχάνει. Το `z.iso.datetime({ offset: true })` δέχεται ημερομηνία και ώρα που τελειώνει σε `Z` ή σε offset όπως το `+09:00`. Απορρίπτει μία χωρίς καμία αναφορά ώρας, όπως το `2026-10-06T00:30:00`, που αλλιώς η JavaScript θα το διάβαζε ως τοπική ώρα σε όποιον υπολογιστή τρέχει τον κώδικα.
- Το `.brand<"CalendarDate">()` δίνει στα ελεγμένα strings ημερολογίου δικό τους τύπο TypeScript, το `CalendarDate`. Κατά την εκτέλεση η τιμή είναι ακόμα ένα απλό string, αλλά η TypeScript δεν δέχεται ένα συνηθισμένο string εκεί όπου περιμένει `CalendarDate`. Άρα ο τρόπος να πάρεις ένα είναι να περάσεις ένα string από το schema.
- Το `z.infer` φτιάχνει τον τύπο TypeScript από το schema. Επειδή το `TaskDto` προέρχεται από το ίδιο αντικείμενο που κάνει τον έλεγχο, ο τύπος και οι έλεγχοι δεν μπορούν να αποκλίνουν.

Αν ο server προσθέσει ένα πεδίο που αυτό το frontend δεν ξέρει, το `z.object` το αφήνει έξω από το ελεγμένο αποτέλεσμα. Άρα τα νέα πεδία δεν χαλάνε το frontend, αλλά ούτε και τρυπώνουν μέσα του.

## Το `null`, η απουσία και το κενό σημαίνουν διαφορετικά πράγματα {#null-missing-and-empty-mean-different-things}

Το πεδίο `assignee` μπορεί να φτάσει με τρεις έγκυρους τρόπους, συν έναν άκυρο:

| Στην απάντηση | Τι σημαίνει σε αυτό το παράδειγμα | Τι κρατά το frontend |
| --- | --- | --- |
| Καμία ιδιότητα `assignee` | Ο server δεν έστειλε πληροφορίες για την ανάθεση | `{ kind: "omitted" }` |
| `"assignee": null` | Η εργασία δεν έχει υπεύθυνο | `{ kind: "unassigned" }` |
| Ένα αντικείμενο υπευθύνου | Αυτό το άτομο έχει την ανάθεση | `{ kind: "assigned", user: ... }` |
| `"assignee": ""` | Δεν είναι έγκυρη απάντηση | Το schema την απορρίπτει |

Ας πούμε ότι το `dto` κρατά μια απάντηση που πέρασε το schema. Ο δελεαστικός τρόπος να κάνεις το `assignee` της ετικέτα είναι μία γραμμή:

```ts
const assigneeLabel = dto.assignee?.display_name ?? "Unassigned";
```

Το `?.`, που λέγεται optional chaining, επιστρέφει `undefined` αντί να πετάξει σφάλμα όταν το `dto.assignee` είναι `null` ή `undefined`. Το `??`, που λέγεται nullish coalescing, αντικαθιστά μετά το `null` ή το `undefined` με `"Unassigned"`. Η γραμμή δεν κρασάρει ποτέ, και γι' αυτό φαίνεται σωστή. Μετατρέπει όμως και το `null` και την ιδιότητα που λείπει σε «Unassigned». Ένα `assignee` που λείπει δεν σημαίνει ότι η εργασία δεν έχει υπεύθυνο. Σημαίνει ότι ο server δεν συμπεριέλαβε αυτή την πληροφορία. Ένας server μπορεί, για παράδειγμα, να παραλείπει τις αναθέσεις για όσους δεν επιτρέπεται να τις βλέπουν. Αν δείξεις τότε «Unassigned», μπορεί να δώσεις στον χρήστη λάθος πληροφορία.

Γι' αυτό το frontend κρατά και τις τρεις περιπτώσεις. Η γραμμή δείχνει «Assignment not included» όταν το πεδίο λείπει. Τα `?.` και `??` είναι χρήσιμοι τελεστές, αλλά δεν μπορούν να ξέρουν τι σημαίνει μια τιμή που λείπει. Αυτό πρέπει να αποφασιστεί πρώτα, και μετά να γραφτεί στους τύπους.

Τα κενά strings θέλουν την ίδια προσοχή. Ένας κενός τίτλος είναι άκυρος. Το schema τον απορρίπτει. Αργότερα όμως, στον editor, ένα κενό πεδίο ημερομηνίας λήξης είναι ο τρόπος με τον οποίο ένα άτομο λέει «χωρίς ημερομηνία λήξης». Το ίδιο `""` σημαίνει διαφορετικά πράγματα σε διαφορετικά πεδία, οπότε η σημασία κάθε πεδίου πρέπει να αποφασιστεί ξεχωριστά.

## Mapping της απάντησης στο `Task` του frontend {#mapping-the-response-into-the-frontend-task}

Τώρα δώσε στο frontend τον δικό του τύπο εργασίας. Πρόσθεσε τον τύπο της ανάθεσης στο `task-models.ts`, κάτω από το schema:

```ts
export type Assignment =
  | { kind: "omitted" }
  | { kind: "unassigned" }
  | { kind: "assigned"; user: { id: number; name: string } };
```

Αυτό είναι ένα **tagged union**: ένας τύπος που είναι ένα από διάφορα σχήματα αντικειμένων, όπου κάθε σχήμα έχει μια ιδιότητα `kind` με το δικό του σταθερό string. Αν ισχύει το `assignment.kind === "assigned"`, η TypeScript ξέρει ότι το αντικείμενο έχει το τρίτο σχήμα, οπότε εκεί το `assignment.user` υπάρχει. Χωρίς αυτόν τον έλεγχο, η ανάγνωση του `user` είναι σφάλμα μεταγλώττισης, και αυτό ακριβώς σε εμποδίζει να διαβάσεις όνομα από μια εργασία χωρίς υπεύθυνο.

Μετά πρόσθεσε την ίδια την εργασία και τη συνάρτηση που κάνει mapping μιας ελεγμένης απάντησης σε αυτή:

```ts
export interface Task {
  id: number;
  title: string;
  done: boolean;
  assignment: Assignment;
  dueDate: CalendarDate | null;
  createdAt: Date;
}

export function toTask(dto: TaskDto): Task {
  let assignment: Assignment;

  if (dto.assignee === undefined) {
    assignment = { kind: "omitted" };
  } else if (dto.assignee === null) {
    assignment = { kind: "unassigned" };
  } else {
    assignment = {
      kind: "assigned",
      user: { id: dto.assignee.user_id, name: dto.assignee.display_name },
    };
  }

  return {
    id: dto.task_id,
    title: dto.title,
    done: dto.status === "completed",
    assignment,
    dueDate: dto.due_on,
    createdAt: new Date(dto.created_at),
  };
}
```

Τι να προσέξεις:

- Το `toTask` μετονομάζει το `task_id` σε `id` και μετατρέπει τη λέξη της κατάστασης στο boolean `done`. Το υπόλοιπο frontend μπορεί να ρωτά `task.done` χωρίς να ξέρει ποιες λέξεις χρησιμοποιεί ο server.
- Η αλυσίδα των `if` ελέγχει για ιδιότητα που λείπει πριν από το `null`, οπότε οι τρεις περιπτώσεις του πίνακα μένουν χωριστές.
- Το `dueDate` μένει το ελεγμένο string ημερολογίου. Το `createdAt` γίνεται `Date` επειδή το `toTask` καλεί το `new Date(...)`. Το JSON δεν το κάνει ποτέ αυτό για σένα.
- Το `Task` είναι το δικό του **application model** του frontend: το σχήμα με το οποίο δουλεύει το υπόλοιπο frontend. Δεν είναι αντίγραφο του domain model του backend. Κρατά μόνο όσα χρειάζεται αυτός ο client.

Τέλος, πρόσθεσε τη μία συνάρτηση από την οποία περνά κάθε απάντηση:

```ts
export type DecodedTask = { kind: "valid"; task: Task } | { kind: "invalid" };

export function decodeTask(incoming: unknown): DecodedTask {
  const checked = taskResponseSchema.safeParse(incoming);

  if (!checked.success) {
    return { kind: "invalid" };
  }

  return { kind: "valid", task: toTask(checked.data) };
}
```

Το `safeParse` επιστρέφει ένα αντικείμενο αποτελέσματος αντί να πετάξει σφάλμα όταν τα δεδομένα αποτυγχάνουν στην επικύρωση. Είναι είτε `{ success: true, data }` με τα ελεγμένα δεδομένα με τύπο, είτε `{ success: false, error }` με μια λίστα από όσα απέτυχαν. Το `decodeTask` δέχεται `unknown`, οπότε μπορείς να του δώσεις το ακατέργαστο JSON μετά το parsing. Το `decodeTask` επιστρέφει άλλο ένα tagged union: ένα `Task`, ή ένα σκέτο «invalid». Μια άκυρη απάντηση δεν γίνεται κανένα από αυτά:

- κενός τίτλος
- «Unassigned»
- η σημερινή ημερομηνία

Αντί γι' αυτό, η σελίδα δείχνει ότι κάτι πήγε στραβά. Μια πραγματική εφαρμογή θα έκανε επίσης log το `checked.error` κάπου χρήσιμο για debugging, χωρίς να δείχνει αυτές τις λεπτομέρειες στη σελίδα.

Για την απάντηση στην αρχή του άρθρου, το `decodeTask` επιστρέφει αυτή την εργασία:

```text
Frontend Task:
  id:          41
  title:       "Review the CSS layout"
  done:        false
  assignment:  { kind: "assigned", user: { id: 7, name: "Mina Patel" } }
  dueDate:     "2026-10-06"               (checked calendar string)
  createdAt:   Date for 2026-10-06T00:30:00Z
```

## Διαμόρφωση της εργασίας για τη γραμμή {#shaping-the-task-for-the-row}

Η γραμμή στην οθόνη χρειάζεται κείμενο:

- «Active»
- «Assigned to Mina Patel»
- «Due Oct 6, 2026»

Τα δεδομένα που ετοιμάζονται έτσι για ένα κομμάτι της οθόνης λέγονται **view model**. Το view model της γραμμής προκύπτει από το `Task`. Είναι χρήσιμο μόνο στο component που το δείχνει.

Θα χτίσεις το `task-presentation.ts` σε αυτή και στην επόμενη ενότητα. Κάθε κομμάτι μπαίνει στο ίδιο αρχείο. Ξεκίνα με τον formatter της ημερομηνίας λήξης που υποσχέθηκε η ενότητα για τις ημερομηνίες:

```ts
import type { CalendarDate, Task } from "./task-models";

export function formatCalendarDate(value: CalendarDate, locale: string): string {
  // A date-only string parses as UTC midnight, so format it in UTC too.
  const utcMidnight = new Date(value);

  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    dateStyle: "medium",
  }).format(utcMidnight);
}
```

Το `Date` εδώ υπάρχει μόνο για τη μορφοποίηση. Το parsing και η μορφοποίησή του γίνονται στην ίδια ζώνη, οπότε η μέρα του ημερολογίου επιστρέφει αμετάβλητη. Η συνάρτηση παραλείπει σκόπιμα την παράμετρο για τη ζώνη ώρας. Μια ημερομηνία λήξης είναι η ίδια μέρα για όλους, οπότε η ζώνη αυτού που τη βλέπει δεν πρέπει να την αλλάζει.

Μετά πρόσθεσε το view model της γραμμής και τη συνάρτηση που το παράγει:

```ts
export interface TaskRowModel {
  title: string;
  completionLabel: string;
  assigneeLabel: string;
  dueLabel: string;
  createdLabel: string;
}

export function toTaskRow(task: Task): TaskRowModel {
  let completionLabel = "Active";
  let assigneeLabel: string;
  let dueLabel = "No due date";

  if (task.done) {
    completionLabel = "Completed";
  }

  if (task.assignment.kind === "omitted") {
    assigneeLabel = "Assignment not included";
  } else if (task.assignment.kind === "unassigned") {
    assigneeLabel = "Unassigned";
  } else {
    assigneeLabel = `Assigned to ${task.assignment.user.name}`;
  }

  if (task.dueDate !== null) {
    dueLabel = `Due ${formatCalendarDate(task.dueDate, "en-US")}`;
  }

  const created = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(task.createdAt);

  return {
    title: task.title,
    completionLabel,
    assigneeLabel,
    dueLabel,
    createdLabel: `Created ${created} (America/Los_Angeles)`,
  };
}
```

Τι να προσέξεις:

- Κάθε ετικέτα αποφασίζεται εδώ, οπότε το template της γραμμής απλώς δείχνει strings. Για να αλλάξεις τη διατύπωση ή τη μορφή της ημερομηνίας, αλλάζεις αυτή τη συνάρτηση, όχι τα δεδομένα της εργασίας.
- Οι έλεγχοι του `kind` είναι το tagged union στην πράξη. Στην τελευταία περίπτωση, η TypeScript ξέρει ότι υπάρχει το `task.assignment.user`.
- Οι ετικέτες χρησιμοποιούν `en-US`. Η ώρα δημιουργίας εμφανίζεται στη ζώνη του Λος Άντζελες, με το όνομα της ζώνης στην οθόνη. Έτσι η έξοδος είναι ίδια όπου κι αν το τρέξεις. Ένα πραγματικό προϊόν διαλέγει το δικό του locale. Συνήθως δείχνει τη ζώνη αυτού που βλέπει τη σελίδα, παραλείποντας το `timeZone`.
- Η χρονική στιγμή της δημιουργίας μπορεί να πέφτει σε διαφορετικές μέρες για διαφορετικούς ανθρώπους. Το 00:30 UTC στις 6 Οκτωβρίου είναι 17:30 στις 5 Οκτωβρίου στο Λος Άντζελες και 09:30 στις 6 Οκτωβρίου στο Τόκιο. Είναι η ίδια στιγμή, όχι μια προθεσμία που μετακινήθηκε, οπότε το `Date` είναι ο σωστός τύπος γι' αυτή.

## Αποστολή μιας αλλαγής πίσω {#sending-an-edit-back}

Ο editor χρειάζεται άλλο ένα σχήμα. Η γραμμή χρειάζεται έτοιμες ετικέτες. Ο editor χρειάζεται το μισοτελειωμένο κείμενο του ατόμου, που μπορεί να είναι άκυρο για λίγο, συν μια επιλογή για το τι θα αλλάξει. Αυτό είναι το **πρόχειρο** (draft), που το [άρθρο για τις φόρμες](/dump/blog/forms-and-validation/) κρατά χωριστά από την αποδεκτή εργασία. Πρόσθεσέ το στο `task-presentation.ts`:

```ts
export interface TaskDraft {
  title: string;
  done: boolean;
  dueText: string;
  assigneeAction: "keep" | "clear";
}

export function toTaskDraft(task: Task): TaskDraft {
  let dueText = "";

  if (task.dueDate !== null) {
    dueText = task.dueDate;
  }

  return { title: task.title, done: task.done, dueText, assigneeAction: "keep" };
}
```

Το `dueText` είναι απλό `string` γιατί, όσο κάποιος γράφει, μπορεί να είναι `"2026-10-"`. Ένα κενό `dueText` σημαίνει «χωρίς ημερομηνία λήξης». Το `assigneeAction` είναι μια επιλογή και όχι ένα άτομο. Αυτός ο editor μπορεί να κρατήσει τον υπεύθυνο ή να τον αφαιρέσει, αλλά δεν μπορεί να διαλέξει κάποιον άλλο.

Το request ενημέρωσης είναι διαφορετικό DTO από την απάντηση. Δεν μεταφέρει το όνομα του υπευθύνου ή την ώρα δημιουργίας. Μεταφέρει μόνο τις αλλαγές που πρέπει να κάνει ο server. Σε αυτό το παράδειγμα, μια ιδιότητα που λείπει και το `null` σημαίνουν πάλι διαφορετικά πράγματα:

| Στο request ενημέρωσης | Τι σημαίνει σε αυτό το παράδειγμα |
| --- | --- |
| Μια ιδιότητα λείπει | Άφησε εκείνο το πεδίο όπως είναι |
| `"assignee_id": null` | Αφαίρεσε την ανάθεση |
| `"due_on": null` | Αφαίρεσε την ημερομηνία λήξης |
| Νέος τίτλος, νέα κατάσταση ή νέα ημερομηνία ημερολογίου | Αντικατέστησε εκείνο το πεδίο |
| `"title": null` ή `"title": ""` | Άκυρο· μια εργασία έχει πάντα τίτλο |

Άρα αυτά τα δύο requests κάνουν διαφορετικά πράγματα:

```json
{ "title": "Review the mapping" }
```

```json
{ "title": "Review the mapping", "assignee_id": null }
```

Το πρώτο αλλάζει τον τίτλο και αφήνει την ανάθεση όπως είναι. Το δεύτερο αφαιρεί επίσης την ανάθεση.

Τώρα πρόσθεσε τον έλεγχο του πρόχειρου και τη συνάρτηση που φτιάχνει το request. Αυτά τα imports μπαίνουν στην αρχή του `task-presentation.ts`, δίπλα στο υπάρχον:

```ts
import { z } from "zod";
import { calendarDateSchema, nonBlankTextSchema } from "./task-models";
```

Και αυτό μπαίνει στο τέλος του αρχείου:

```ts
export const draftSchema = z.object({
  title: nonBlankTextSchema,
  done: z.boolean(),
  dueText: z.union([z.literal(""), calendarDateSchema]),
  assigneeAction: z.enum(["keep", "clear"]),
});

export type CheckedDraft = z.infer<typeof draftSchema>;

export interface UpdateTaskDto {
  title?: string;
  status?: "open" | "completed";
  due_on?: CalendarDate | null;
  assignee_id?: null;
}

export function toTaskUpdate(draft: CheckedDraft): UpdateTaskDto {
  let status: "open" | "completed" = "open";
  let dueOn: CalendarDate | null = null;

  if (draft.done) {
    status = "completed";
  }

  if (draft.dueText !== "") {
    dueOn = draft.dueText;
  }

  const request: UpdateTaskDto = {
    title: draft.title,
    status,
    due_on: dueOn,
  };

  if (draft.assigneeAction === "clear") {
    request.assignee_id = null;
  }

  return request;
}
```

Τι να προσέξεις:

- Το `draftSchema` ελέγχει το πρόχειρο πριν σταλεί οτιδήποτε. Ελέγχει ότι ο τίτλος δεν είναι κενός, και ότι το `dueText` είναι είτε κενό είτε πραγματική ημερομηνία ημερολογίου. Ο τύπος του αποτελέσματός του, το `CheckedDraft`, έχει `dueText: "" | CalendarDate`, οπότε το `toTaskUpdate` δεν μπορεί να πάρει ημερομηνία που δεν έχει ελεγχθεί.
- Το `toTaskUpdate` απαριθμεί ακριβώς τι στέλνεται. Αυτά στέλνονται κάθε φορά:
  - ο τίτλος
  - η κατάσταση
  - η ημερομηνία λήξης

  Το `assignee_id: null` στέλνεται μόνο όταν το άτομο διάλεξε «Clear». Με το «Keep», η ιδιότητα δεν προστίθεται ποτέ, οπότε λείπει από το JSON.
- Ένα κενό `dueText` γίνεται `due_on: null`, που αφαιρεί την ημερομηνία λήξης.
- Το ID της εργασίας δεν είναι στο body. Ένας πραγματικός server θα το έπαιρνε από το URL του request. Ο editor δεν επιτρέπει αλλαγές στην ώρα δημιουργίας, οπότε δεν τη στέλνει ποτέ στο request. Οι ετικέτες της γραμμής και το αν οι λεπτομέρειες της γραμμής είναι ανοιχτές ή κλειστές δεν πλησιάζουν ποτέ το request.

Εδώ θα πονούσε ένα κοινό σχήμα παντού:

- Αν το API έδειχνε απευθείας τις στήλες της βάσης δεδομένων, η μετονομασία του `title_text` θα χαλούσε κάθε client.
- Αν τα components διάβαζαν `status === "completed"` σε όλο το frontend, μια αλλαγή στις λέξεις κατάστασης του server θα τα άγγιζε όλα.
- Αν ετικέτες όπως το «Due Oct 6, 2026» αποθηκεύονταν στην εργασία, η αλλαγή της μορφής της ημερομηνίας θα σήμαινε αλλαγή των δεδομένων.
- Αν ο editor έστελνε όλη του την κατάσταση, κείμενα βοήθειας και ενδείξεις της οθόνης θα εμφανίζονταν ως πεδία του request.

### Η απάντηση του server είναι άλλη μια απάντηση για έλεγχο {#the-servers-reply-is-another-response-to-check}

Ο server μπορεί να μην αποθηκεύσει το request ακριβώς όπως στάλθηκε. Θα μπορούσε να αφαιρέσει τα κενά από την αρχή και το τέλος του τίτλου ή να εφαρμόσει έναν δικό του κανόνα. Γι' αυτό η σελίδα αντικαθιστά την εργασία της μόνο με ό,τι στέλνει πίσω ο server. Αυτή η απάντηση είναι πάλι JSON από έξω από το πρόγραμμα. Η απάντηση περνά από το `decodeTask`, ακριβώς όπως η πρώτη απάντηση.

Για να το δοκιμάσεις χωρίς backend, αποθήκευσε έναν ψεύτικο server στο `fake-server.ts`:

```ts
import { taskResponseSchema } from "./task-models";
import type { UpdateTaskDto } from "./task-presentation";

const initialResponse = `{
  "task_id": 41,
  "title": "Review the CSS layout",
  "status": "open",
  "assignee": { "user_id": 7, "display_name": "Mina Patel" },
  "due_on": "2026-10-06",
  "created_at": "2026-10-06T00:30:00Z"
}`;

let responseText = initialResponse;

export function fetchTask(): unknown {
  return JSON.parse(responseText);
}

export async function sendUpdate(request: UpdateTaskDto): Promise<unknown> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 300);
  });

  const current = taskResponseSchema.parse(fetchTask());
  const next = { ...current };

  if (request.title !== undefined) {
    next.title = request.title.trim();
  }

  if (request.status !== undefined) {
    next.status = request.status;
  }

  if (request.due_on !== undefined) {
    next.due_on = request.due_on;
  }

  if (request.assignee_id === null) {
    next.assignee = null;
  }

  responseText = JSON.stringify(next);

  return fetchTask();
}
```

Τι να προσέξεις:

- Ο ψεύτικος server κρατά την εργασία ως κείμενο JSON στη μνήμη. Αν φορτώσεις ξανά τη σελίδα, η εργασία επανέρχεται στις αρχικές τιμές της.
- Το `sendUpdate`:
  - περιμένει 300 χιλιοστά του δευτερολέπτου για να μιμηθεί μια καθυστέρηση δικτύου
  - εφαρμόζει το request πεδίο προς πεδίο
  - αφαιρεί τα κενά από την αρχή και το τέλος του τίτλου, όπως θα μπορούσε να κάνει ένας πραγματικός server
- Το `sendUpdate` επιστρέφει JSON μόλις περασμένο από parsing με τύπο `unknown`, οπότε η σελίδα πρέπει να ελέγξει την απάντηση πριν τη χρησιμοποιήσει.
- Διαβάζει το δικό του αποθηκευμένο κείμενο με το `parse`, που πετά σφάλμα για άκυρα δεδομένα αντί να επιστρέψει αποτέλεσμα. Αυτό είναι εντάξει για δεδομένα που έγραψε ο ίδιος ο ψεύτικος server.

Ο ψεύτικος server παραλείπει όλα όσα κάνει ένας πραγματικός server, όπως τον έλεγχο δικαιωμάτων, την επικύρωση του request ή την αποθήκευση σε βάση δεδομένων.

## Τα components της Angular {#the-angular-components}

Τρία components δείχνουν και επεξεργάζονται την εργασία:

- η γραμμή
- ο editor
- η σελίδα που κρατά και τα δύο

Τα components χρησιμοποιούν αυτά τα APIs όπως στο [άρθρο για τη σύνθεση](/dump/blog/angular-component-composition/):

- `input`
- `signal`
- `computed`
- `linkedSignal`

Τα παραδείγματα παραλείπουν τις κλάσεις styling, οπότε εμφανίζονται με τα προεπιλεγμένα styles του browser.

### Η γραμμή {#the-row}

Αποθήκευσε τη γραμμή στο `task-row.ts`:

```ts
import { Component, computed, input, signal } from "@angular/core";
import type { Task } from "./task-models";
import { toTaskRow } from "./task-presentation";

@Component({
  selector: "task-row",
  template: `
    <article aria-labelledby="task-title">
      <h3 id="task-title">{{ row().title }}</h3>
      <p>{{ row().completionLabel }}</p>
      <p>{{ row().assigneeLabel }}</p>
      <p>{{ row().dueLabel }}</p>
      <button
        type="button"
        [attr.aria-expanded]="detailsOpen()"
        aria-controls="task-created"
        (click)="detailsOpen.set(!detailsOpen())"
      >
        Creation details
      </button>
      <p id="task-created" [hidden]="!detailsOpen()">{{ row().createdLabel }}</p>
    </article>
  `,
})
export class TaskRow {
  readonly task = input.required<Task>();
  readonly row = computed(() => toTaskRow(this.task()));
  readonly detailsOpen = signal(false);
}
```

Τι να προσέξεις:

- Η γραμμή παίρνει ένα ελεγμένο `Task`, ποτέ το JSON, οπότε δεν μπορεί να δει τα ονόματα πεδίων ή τις λέξεις κατάστασης του server.
- Το `row` είναι ένα computed signal πάνω στο `toTaskRow`, οπότε οι ετικέτες ξαναϋπολογίζονται κάθε φορά που η σελίδα δίνει στη γραμμή νέα εργασία.
- Το `detailsOpen` ανήκει μόνο σε αυτή τη γραμμή. Δεν είναι μέρος του `Task`. Δεν μπαίνει ποτέ σε request.

### Ο editor {#the-editor}

Ο editor είναι επίτηδες πιο απλός από αυτόν του άρθρου για τις φόρμες. Ελέγχει το πρόχειρο όταν πατάς Save. Σβήνει το μήνυμα σφάλματος ενός πεδίου όταν αλλάζει εκείνο το πεδίο. Δεν παρακολουθεί ποια πεδία έχεις επισκεφτεί. Ούτε χρησιμοποιεί το API Signal Forms από εκείνο το άρθρο.

Η ημερομηνία λήξης χρησιμοποιεί ένα απλό πεδίο κειμένου. Ένας date picker, το `<input type="date">`, είναι πιο φιλικός. Αναφέρει όμως μια μισογραμμένη ημερομηνία ως κενό string, την ίδια τιμή με ένα πεδίο που καθαρίστηκε. Για να τα ξεχωρίσεις χρειάζεται επιπλέον κώδικας που είναι εκτός του θέματος αυτού του άρθρου. Με ένα πεδίο κειμένου, το string στο πεδίο και το string στο πρόχειρο είναι πάντα ίδια.

Ο editor ζει σε δύο αρχεία: την κλάση στο `task-editor.ts`, και το template της στο `task-editor.html`, στο οποίο δείχνει η κλάση με το `templateUrl`. Το template είναι αρκετά μεγάλο ώστε ένα ξεχωριστό αρχείο να διαβάζεται πιο εύκολα. Τα κομμάτια παρακάτω δείχνουν τα μέρη που μετράνε για αυτό το άρθρο. Τα πλήρη αρχεία ακολουθούν.

#### Δέσιμο του πρόχειρου με τα πεδία {#binding-the-draft-to-the-fields}

Το πρόχειρο ξεκινά από την εργασία και αλλάζει καθώς γράφεις:

```ts
  readonly task = input.required<Task>();
  readonly draft = linkedSignal(() => toTaskDraft(this.task()));

  setTitle(title: string) {
    this.draft.update((draft) => ({ ...draft, title }));
    this.titleError.set("");
    this.status.set("");
  }
```

Κάθε πεδίο στο template διαβάζει την τιμή του από το πρόχειρο και γράφει πίσω σε αυτό:

```html
  <input
    #titleInput
    id="draft-title"
    name="title"
    type="text"
    required
    [value]="draft().title"
    [readonly]="busy()"
    aria-describedby="title-help title-error"
    [attr.aria-invalid]="titleError() !== ''"
    (input)="setTitle(titleInput.value)"
  />
```

Τι να προσέξεις:

- Το `draft` είναι ένα `linkedSignal`: ένα signal στο οποίο μπορείς να γράψεις, και που επανέρχεται στο `toTaskDraft(this.task())` κάθε φορά που η σελίδα περνά νέα εργασία. Εδώ η σελίδα αντικαθιστά την εργασία μόνο μετά από επιβεβαιωμένη αποθήκευση. Αυτή είναι ακριβώς η στιγμή που το πρόχειρο πρέπει να επανέλθει στις επιβεβαιωμένες τιμές, οπότε αυτή η απλή μορφή αρκεί. Το άρθρο για τη σύνθεση δείχνει έναν αυστηρότερο κανόνα επαναφοράς για σελίδες όπου η εργασία μπορεί να αλλάξει ενώ κάποιος ακόμα την επεξεργάζεται.
- Το `[value]` δείχνει τον τίτλο του πρόχειρου. Το `(input)` στέλνει κάθε πάτημα πλήκτρου στο `setTitle`, που ενημερώνει το πρόχειρο και σβήνει το παλιό μήνυμα σφάλματος του τίτλου. Η γραμμή συνεχίζει να δείχνει την αποδεκτή εργασία, γιατί η πληκτρολόγηση γράφει μόνο στο πρόχειρο.
- Τα άλλα πεδία ακολουθούν το ίδιο μοτίβο:
  - το checkbox με το `setDone`
  - το πεδίο της ημερομηνίας λήξης με το `setDue`
  - το select της ανάθεσης με το `setAssignment`

  Ένα `<select>` σου δίνει πάντα string, οπότε το `setAssignment` ελέγχει ότι είναι `"keep"` ή `"clear"` πριν το αποθηκεύσει.
- Το `aria-describedby` συνδέει το πεδίο με το κείμενο βοήθειας και σφάλματός του. Το `aria-invalid` το σημαδεύει όσο εμφανίζεται σφάλμα. Το [άρθρο για την προσβασιμότητα](/dump/blog/accessibility-in-practice/) εξηγεί αυτά τα attributes.

#### Έλεγχος του πρόχειρου στο Save {#checking-the-draft-on-save}

Το `save` ξεκινά περνώντας το πρόχειρο από το `draftSchema`:

```ts
    const checked = draftSchema.safeParse(this.draft());

    this.titleError.set("");
    this.dueError.set("");

    if (!checked.success) {
      for (const issue of checked.error.issues) {
        if (issue.path[0] === "title") {
          this.titleError.set("Enter a task title, not just spaces.");
        }

        if (issue.path[0] === "dueText") {
          this.dueError.set("Write a real date as YYYY-MM-DD, or leave it blank.");
        }
      }

      this.status.set("Check the fields. Nothing was sent.");
      afterNextRender(
        () => {
          if (this.titleError() !== "") {
            titleInput.focus();

            return;
          }

          dueInput.focus();
        },
        { injector: this.injector },
      );

      return;
    }
```

Τι να προσέξεις:

- Τίποτα δεν στέλνεται μέχρι να περάσει το πρόχειρο. Το `path` κάθε προβλήματος ονομάζει το πεδίο που απέτυχε, οπότε ο editor μπορεί να βάλει ένα μήνυμα δίπλα στο σωστό πεδίο.
- Το `afterNextRender` τρέχει το callback του αφού η Angular ενημερώσει την επόμενη φορά τη σελίδα, οπότε το focus πηγαίνει στο πρώτο πεδίο με πρόβλημα μόλις το κείμενο του σφάλματος εμφανιστεί στην οθόνη. Το `afterNextRender` συνήθως βρίσκει μόνο του τον injector της Angular, αλλά μόνο όσο δημιουργείται το component. Το `save` τρέχει πολύ αργότερα. Γι' αυτό το component κρατά τον injector του από το `inject(Injector)` και τον περνά.

#### Αποστολή του πρόχειρου στη σελίδα {#sending-the-draft-to-the-page}

Όταν το πρόχειρο περνά, ο editor το δίνει στη σελίδα:

```ts
  readonly submitDraft = input.required<(draft: CheckedDraft) => Promise<DecodedTask>>();
```

```ts
    this.busy.set(true);
    this.status.set("Saving…");

    try {
      const result = await this.submitDraft()(checked.data);

      if (result.kind === "invalid") {
        this.status.set("The server's reply failed its checks. The task wasn't updated; your draft is kept.");

        return;
      }

      this.status.set("Saved. The form now shows what the server confirmed.");
    } finally {
      this.busy.set(false);
      afterNextRender(
        () => {
          titleInput.focus();
        },
        { injector: this.injector },
      );
    }
```

Τι να προσέξεις:

- Το `submitDraft` είναι ένα input που κρατά μια συνάρτηση. Στο `this.submitDraft()(checked.data)`, το πρώτο `()` διαβάζει το input, που επιστρέφει τη συνάρτηση. Το δεύτερο `(checked.data)` την καλεί. Η σελίδα αποφασίζει τι σημαίνει αποθήκευση. Ο editor μόνο καλεί τη συνάρτηση και διαβάζει το αποτέλεσμα.
- Το `checked.data` είναι `CheckedDraft`, οπότε η σελίδα μπορεί να πάρει μόνο πρόχειρο που πέρασε το schema.
- Μια άκυρη απάντηση αφήνει το πρόχειρο όπως είναι, οπότε δεν χάνεται τίποτα από όσα έγραψες. Μια έγκυρη απάντηση κάνει τη σελίδα να αντικαταστήσει την εργασία της. Το `linkedSignal` τότε επαναφέρει το πρόχειρο στις επιβεβαιωμένες τιμές.
- Όσο το `busy` είναι true:
  - τα πεδία κειμένου είναι `readonly`
  - το checkbox είναι απενεργοποιημένο
  - το select είναι απενεργοποιημένο
  - τα κουμπιά είναι απενεργοποιημένα

  Ένα πρόωρο return με `if (this.busy())` στην αρχή του `save` μπλοκάρει μια δεύτερη αποθήκευση. Το `finally` ξεκλειδώνει τη φόρμα ακόμα κι αν το `submitDraft` πετάξει σφάλμα. Ένα απρόσμενο σφάλμα δεν αναφέρεται ως άκυρη απάντηση.

Το Discard αντιγράφει την τρέχουσα εργασία της σελίδας πίσω στο πρόχειρο, οπότε μετά από μια επιτυχημένη αποθήκευση επαναφέρει τις αποθηκευμένες τιμές, όχι την εργασία με την οποία ξεκίνησε η σελίδα. Αν πατήσεις Enter στο πεδίο του τίτλου, η φόρμα υποβάλλεται, όπως κάθε native φόρμα.

Αυτά είναι τα πλήρη αρχεία του editor:

<details>
<summary>Ολόκληρο το <code>task-editor.ts</code></summary>

```ts
import {
  Component,
  Injector,
  afterNextRender,
  inject,
  input,
  linkedSignal,
  signal,
} from "@angular/core";
import type { DecodedTask, Task } from "./task-models";
import { draftSchema, toTaskDraft } from "./task-presentation";
import type { CheckedDraft } from "./task-presentation";

@Component({
  selector: "task-editor",
  templateUrl: "./task-editor.html",
})
export class TaskEditor {
  readonly task = input.required<Task>();
  readonly submitDraft = input.required<(draft: CheckedDraft) => Promise<DecodedTask>>();
  readonly busy = signal(false);
  readonly titleError = signal("");
  readonly dueError = signal("");
  readonly status = signal("");
  private readonly injector = inject(Injector);

  readonly draft = linkedSignal(() => toTaskDraft(this.task()));

  setTitle(title: string) {
    this.draft.update((draft) => ({ ...draft, title }));
    this.titleError.set("");
    this.status.set("");
  }

  setDone(done: boolean) {
    this.draft.update((draft) => ({ ...draft, done }));
    this.status.set("");
  }

  setDue(dueText: string) {
    this.draft.update((draft) => ({ ...draft, dueText }));
    this.dueError.set("");
    this.status.set("");
  }

  setAssignment(value: string) {
    if (value !== "keep" && value !== "clear") {
      throw new Error("Unknown assignment action.");
    }

    this.draft.update((draft) => ({ ...draft, assigneeAction: value }));
    this.status.set("");
  }

  async save(event: SubmitEvent, titleInput: HTMLInputElement, dueInput: HTMLInputElement) {
    event.preventDefault();

    if (this.busy()) {
      return;
    }

    const checked = draftSchema.safeParse(this.draft());

    this.titleError.set("");
    this.dueError.set("");

    if (!checked.success) {
      for (const issue of checked.error.issues) {
        if (issue.path[0] === "title") {
          this.titleError.set("Enter a task title, not just spaces.");
        }

        if (issue.path[0] === "dueText") {
          this.dueError.set("Write a real date as YYYY-MM-DD, or leave it blank.");
        }
      }

      this.status.set("Check the fields. Nothing was sent.");
      afterNextRender(
        () => {
          if (this.titleError() !== "") {
            titleInput.focus();

            return;
          }

          dueInput.focus();
        },
        { injector: this.injector },
      );

      return;
    }

    this.busy.set(true);
    this.status.set("Saving…");

    try {
      const result = await this.submitDraft()(checked.data);

      if (result.kind === "invalid") {
        this.status.set("The server's reply failed its checks. The task wasn't updated; your draft is kept.");

        return;
      }

      this.status.set("Saved. The form now shows what the server confirmed.");
    } finally {
      this.busy.set(false);
      afterNextRender(
        () => {
          titleInput.focus();
        },
        { injector: this.injector },
      );
    }
  }

  discard(titleInput: HTMLInputElement) {
    this.draft.set(toTaskDraft(this.task()));
    this.titleError.set("");
    this.dueError.set("");
    this.status.set("Draft restored to the current task.");
    titleInput.focus();
  }
}
```

</details>

<details>
<summary>Ολόκληρο το <code>task-editor.html</code></summary>

```html
<form novalidate (submit)="save($event, titleInput, dueInput)">
  <label for="draft-title">Task title (required)</label>
  <p id="title-help">Use more than spaces. The server trims spaces from the ends.</p>
  <input
    #titleInput
    id="draft-title"
    name="title"
    type="text"
    required
    [value]="draft().title"
    [readonly]="busy()"
    aria-describedby="title-help title-error"
    [attr.aria-invalid]="titleError() !== ''"
    (input)="setTitle(titleInput.value)"
  />
  <p id="title-error" aria-live="polite">{{ titleError() }}</p>

  <label>
    <input
      #doneInput
      type="checkbox"
      name="done"
      [checked]="draft().done"
      [disabled]="busy()"
      (change)="setDone(doneInput.checked)"
    />
    Completed
  </label>

  <label for="draft-due">Due date (optional)</label>
  <p id="due-help">Write it as YYYY-MM-DD, for example 2026-10-06. Leave it blank to clear it.</p>
  <input
    #dueInput
    id="draft-due"
    name="due"
    type="text"
    [value]="draft().dueText"
    [readonly]="busy()"
    aria-describedby="due-help due-error"
    [attr.aria-invalid]="dueError() !== ''"
    (input)="setDue(dueInput.value)"
  />
  <p id="due-error" aria-live="polite">{{ dueError() }}</p>

  <label for="draft-assignment">Assignment change</label>
  <p id="assignment-help">Keep leaves the assignee alone. Clear removes the assignee.</p>
  <select
    #assignmentInput
    id="draft-assignment"
    name="assignment"
    aria-describedby="assignment-help"
    [value]="draft().assigneeAction"
    [disabled]="busy()"
    (change)="setAssignment(assignmentInput.value)"
  >
    <option value="keep">Keep</option>
    <option value="clear">Clear</option>
  </select>

  <p>
    <button type="submit" [disabled]="busy()">Save task</button>
    <button type="button" [disabled]="busy()" (click)="discard(titleInput)">Discard edits</button>
  </p>
  <p role="status" aria-atomic="true">{{ status() }}</p>
</form>
```

</details>

### Η σελίδα {#the-page}

Αποθήκευσε τη σελίδα στο `task-page.ts`:

```ts
import { Component, signal } from "@angular/core";
import { fetchTask, sendUpdate } from "./fake-server";
import { decodeTask } from "./task-models";
import type { DecodedTask, Task } from "./task-models";
import { toTaskUpdate } from "./task-presentation";
import type { CheckedDraft } from "./task-presentation";
import { TaskEditor } from "./task-editor";
import { TaskRow } from "./task-row";

@Component({
  selector: "task-page",
  imports: [TaskRow, TaskEditor],
  template: `
    <main>
      <h1>One task, different models</h1>
      @if (task(); as accepted) {
        <section aria-labelledby="accepted-heading">
          <h2 id="accepted-heading">Accepted task</h2>
          <task-row [task]="accepted" />
        </section>
        <section aria-labelledby="editor-heading">
          <h2 id="editor-heading">Edit draft</h2>
          <task-editor [task]="accepted" [submitDraft]="submitDraft" />
        </section>
      } @else {
        <p role="alert">The server's first response failed its checks, so no task was loaded.</p>
      }
    </main>
  `,
})
export class TaskPage {
  readonly task = signal<Task | undefined>(undefined);

  constructor() {
    const result = decodeTask(fetchTask());

    if (result.kind === "valid") {
      this.task.set(result.task);
    }
  }

  readonly submitDraft = async (draft: CheckedDraft): Promise<DecodedTask> => {
    const request = toTaskUpdate(draft);
    const incoming = await sendUpdate(request);
    const result = decodeTask(incoming);

    if (result.kind === "valid") {
      this.task.set(result.task);
    }

    return result;
  };
}
```

Τι να προσέξεις:

- Η σελίδα αποθηκεύει ένα ελεγμένο `Task`, όχι το JSON και όχι τις ετικέτες. Είναι το μόνο σημείο που αντικαθιστά την αποδεκτή εργασία.
- Η πρώτη απάντηση περνά από το `decodeTask` στον constructor. Αν είναι άκυρη, η σελίδα δείχνει σφάλμα αντί για μια μισογεμάτη εργασία.
- Το `submitDraft`:
  1. φτιάχνει το request
  2. το στέλνει
  3. ελέγχει την απάντηση με το ίδιο `decodeTask`
  4. αντικαθιστά την εργασία μόνο όταν η απάντηση είναι έγκυρη

  Το `submitDraft` είναι arrow function ώστε το `this` να σημαίνει ακόμα τη σελίδα όταν το καλεί ο editor.
- Υπάρχει μία εργασία και τίποτα άλλο δεν την αλλάζει. Ο ψεύτικος server δεν αποτυγχάνει ποτέ να απαντήσει. Μια πραγματική κλήση με `HttpClient` χρειάζεται επίσης χειρισμό για σφάλματα δικτύου.

### Αποθήκευση και εκτέλεση του client {#save-and-run-the-client}

Για να τρέξεις τον client:

1. Δημιούργησε μια εφαρμογή Angular 22.2.1 με `ng new`.
2. Εγκατάστησε το Zod με `npm install zod@4.6.5`.
3. Αποθήκευσε αυτά τα αρχεία στο `src/`, το ένα δίπλα στο άλλο:
   1. `task-models.ts`
   2. `task-presentation.ts`
   3. `fake-server.ts`
   4. `task-row.ts`
   5. `task-editor.ts` και `task-editor.html`
   6. `task-page.ts`
   7. `main.ts`, αντικαθιστώντας αυτό που δημιουργήθηκε με αυτό:

```ts
import { bootstrapApplication } from "@angular/platform-browser";
import { TaskPage } from "./task-page";

bootstrapApplication(TaskPage);
```

4. Στο `src/index.html`, αντικατέστησε το `<app-root></app-root>` που δημιουργήθηκε με `<task-page></task-page>`.
5. Τρέξε `npx ng serve`.
6. Άνοιξε τη διεύθυνση που τυπώνει.

Οι δύο έλεγχοι από πριν, τα `wire-check.ts` και `dates-check.ts`, δεν είναι μέρος της εφαρμογής, οπότε κράτα τους έξω από το `src/`.

### Ακολούθησε μία αλλαγή {#trace-one-edit}

```text
Typing        → editor draft changes; the row still shows the accepted task
Save          → check the draft → build the update request
              → fake server applies it and replies with JSON
              → check the reply → map it to a frontend Task
              → page replaces the accepted Task
              → row recalculates its labels; editor resets to the confirmed values
```

Δοκίμασε μια αλλαγή με:

- έναν τίτλο με κενά και στις δύο άκρες
- διαφορετική ημερομηνία λήξης
- τσεκαρισμένο το «Completed»
- την επιλογή «Clear» στην ανάθεση

Πριν αποθηκεύσεις, η γραμμή περιγράφει ακόμα την παλιά εργασία. Μετά την αποθήκευση, η γραμμή δείχνει:

- τον τίτλο χωρίς τα κενά στις άκρες
- τη νέα μέρα
- «Completed»
- «Unassigned»

Η επιλογή ανάθεσης του editor είναι πάλι στο «Keep».

Μερικά ακόμα πράγματα να δοκιμάσεις:

- Άνοιξε το «Creation details», και μετά άλλαξε και αποθήκευσε. Οι λεπτομέρειες μένουν ανοιχτές, γιατί αυτή η κατάσταση ανήκει στη γραμμή. Αυτή η κατάσταση δεν εμφανίζεται ποτέ σε request.
- Αποθήκευσε με κενό τίτλο, ή με `2026-02-30` ως ημερομηνία λήξης. Παίρνεις ένα μήνυμα και το focus πηγαίνει στο πεδίο. Η γραμμή δεν αλλάζει.
- Στο `fake-server.ts`, άλλαξε την τελευταία γραμμή του `sendUpdate` σε `return { ...next, status: "waiting" };` και αποθήκευσε το αρχείο. Έπειτα κάνε μια αλλαγή στη φόρμα και πάτα «Save task». Αυτό βλέπεις:
  - ο editor δείχνει ότι η απάντηση του server δεν πέρασε τους ελέγχους
  - η γραμμή κρατά την παλιά εργασία
  - το πρόχειρό σου μένει

  Ο ψεύτικος server όμως αποθήκευσε την αλλαγή. Άρα μια κακή απάντηση δεν σου λέει ότι η αποθήκευση απέτυχε. Σου λέει ότι η σελίδα δεν μπορεί να χρησιμοποιήσει με ασφάλεια ό,τι επέστρεψε.
- Στο `initialResponse`, αφαίρεσε την ιδιότητα `assignee`, και μετά όρισέ τη σε `null`. Η γραμμή δείχνει «Assignment not included» και μετά «Unassigned».

## Τελικός έλεγχος {#closing-check}

1. Γιατί το `http.get<TaskDto>(...)` δεν σε προστατεύει από το `"status": "waiting"`;
2. Γιατί το frontend κρατά τρεις περιπτώσεις ανάθεσης αντί να γράψει `dto.assignee?.display_name ?? "Unassigned"`;
3. Γιατί η ημερομηνία λήξης μένει string ενώ το `createdAt` γίνεται `Date`;
4. Γιατί η σελίδα τρέχει το `decodeTask` στην απάντηση μιας ενημέρωσης, ενώ το request το έφτιαξε η ίδια;

Έλεγξε τον συλλογισμό σου:

1. Το όρισμα τύπου `<TaskDto>` λειτουργεί ως type assertion, και η TypeScript το χρησιμοποιεί μόνο κατά τη μεταγλώττιση. Το `HttpClient` κάνει parsing του JSON χωρίς να το ελέγχει, οπότε μόνο κώδικας που τρέχει κατά την εκτέλεση, όπως ένα schema του Zod, μπορεί να απορρίψει το `"waiting"`.
2. Αν λείπει το `assignee`, ο server δεν έστειλε πληροφορίες για την ανάθεση, ενώ το `null` σημαίνει ότι η εργασία δεν έχει υπεύθυνο. Η μία γραμμή εμφανίζει «Unassigned» και στις δύο περιπτώσεις, κάτι που είναι λάθος αν η εργασία έχει υπεύθυνο.
3. Μια ημερομηνία λήξης είναι μια μέρα του ημερολογίου, ίδια για όλους. Αν τη μετατρέψεις σε `Date`, διαλέγεις μια στιγμή, και η μορφοποίηση αυτής της στιγμής σε άλλη ζώνη μπορεί να δείξει λάθος μέρα. Η ώρα δημιουργίας είναι πράγματι μία στιγμή, οπότε της ταιριάζει ένα `Date`.
4. Η απάντηση είναι JSON από έξω από το πρόγραμμα, και ο server μπορεί να έχει αλλάξει τα δεδομένα, για παράδειγμα αφαιρώντας τα κενά από την αρχή και το τέλος του τίτλου. Μόνο μια ελεγμένη απάντηση πρέπει να αντικαθιστά την αποδεκτή εργασία.

Ποιο σχήμα είναι λοιπόν η εργασία; Καθένα από αυτά, για τον κώδικα που το διαβάζει:

- η γραμμή της βάσης δεδομένων για την αποθήκευση
- το DTO της απάντησης για το ταξίδι προς το frontend
- το `Task` του frontend για τη λογική της εφαρμογής
- το view model της γραμμής και το πρόχειρο για την οθόνη

**Οι πίνακες της βάσης δεδομένων δεν χρειάζεται να γίνουν η απάντηση του API, και η απάντηση του API δεν χρειάζεται να γίνει το μοντέλο του frontend.** Όταν δύο βήματα τυχαίνει να χρειάζονται τα ίδια πεδία, ένα κοινό σχήμα είναι εντάξει. Κράτα τους ελέγχους και το mapping στο σημείο όπου τα δεδομένα μπαίνουν στο frontend, και κάθε σχήμα μπορεί να αλλάζει χωρίς να παρασύρει τα άλλα.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Angular: HTTP requests και η προειδοποίηση για τον generic τύπο](https://angular.dev/guide/http/making-requests)
- [Angular: signals και υπολογισμένες τιμές](https://angular.dev/guide/signals)
- [Angular: εξαρτημένη κατάσταση με linkedSignal](https://angular.dev/guide/signals/linked-signal)
- [Angular: APIs του DOM και callbacks απόδοσης](https://angular.dev/guide/components/dom-apis)
- [Zod: parsing, safeParse και τύποι που προκύπτουν](https://zod.dev/basics)
- [Zod: το API των schemas, έλεγχοι ISO, refinements και brands](https://zod.dev/api)
- [MDN: JSON.stringify και η παράλειψη ιδιοτήτων αντικειμένων](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify)
- [MDN: JSON.parse](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/parse)
- [MDN: Date, χρονικές στιγμές και parsing ημερομηνιών χωρίς ώρα](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date)
- [MDN: Intl.DateTimeFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat)
- [Node.js: εκτέλεση αρχείων TypeScript](https://nodejs.org/api/typescript.html)
