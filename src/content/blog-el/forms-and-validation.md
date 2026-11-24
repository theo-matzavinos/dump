---
title: "Φόρμες και έλεγχος εγκυρότητας: drafts, σφάλματα και αποθήκευση"
description: "Φτιάξε έναν editor εργασιών που κρατά το draft της επεξεργασίας χωριστά από τα αποθηκευμένα δεδομένα, δείχνει τα σφάλματα τη σωστή στιγμή και χειρίζεται μια αποθήκευση που μπορεί να αποτύχει, ξεκινώντας από μια απλή φόρμα HTML και καταλήγοντας στο Zod και στις Signal Forms της Angular."
pubDate: "2026-10-06T11:00:00Z"
updatedDate: "2026-11-24"
tags:
  - angular
  - forms
audience:
  - frontend
---

Κάποιος ανοίγει τον editor εργασιών για να διορθώσει ένα τυπογραφικό λάθος σε έναν τίτλο. Όσο ακόμα πληκτρολογεί, δεν πρέπει να εμφανίζεται κόκκινο σφάλμα κάτω από το πεδίο. Αν σβήσει τον τίτλο και πατήσει Tab, πρέπει να εμφανιστεί ένα σφάλμα που του λέει τι να γράψει. Αν ο τίτλος είναι σωστός αλλά το δίκτυο πέσει στη μέση της αποθήκευσης, ο editor πρέπει να κρατήσει το κείμενό του. Πρέπει να πει ότι η αποθήκευση απέτυχε και να του επιτρέψει να ξαναδοκιμάσει χωρίς να ξαναγράψει τίποτα. Και αν πατήσει Discard, ο τίτλος πρέπει να γυρίσει σε ό,τι είχε αποθηκευτεί, παρόλο που πληκτρολογούσε για αρκετή ώρα.

Καθεμία από αυτές τις στιγμές εξαρτάται από μια διαφορετική πληροφορία:

- το κείμενο που επεξεργάζεται
- αν αυτό το κείμενο περνά τους κανόνες
- πώς έχει αλληλεπιδράσει μέχρι τώρα με το πεδίο
- τι έγινε στην τελευταία αποθήκευση

Οι φόρμες γίνονται μπερδεμένες όταν αυτές οι πληροφορίες ανακατεύονται. Για παράδειγμα, το «ο τίτλος δεν είναι έγκυρος» αντιμετωπίζεται ως «δείξε το σφάλμα τώρα», ή το «το request τελείωσε» ως «η εργασία αποθηκεύτηκε».

Αυτό το άρθρο φτιάχνει αυτόν τον editor βήμα βήμα. Ξεκινά από όσα κάνει μόνη της μια απλή φόρμα HTML. Μετά προσθέτει:

- ένα draft για την επεξεργασία
- την κατάσταση των πεδίων
- κανόνες εγκυρότητας
- μια αποθήκευση που μπορεί να αποτύχει

Το άρθρο τελειώνει συνδέοντας όλα αυτά με τις Signal Forms της Angular.

Θα χρειαστείς:

- βασικό HTML και events του DOM, με το [άρθρο για το DOM](/dump/blog/html-dom-and-events/) για τις προεπιλεγμένες ενέργειες στις οποίες βασίζεται αυτό το άρθρο
- promises με `async` και `await`
- το [Πώς χωρίζεις μια σελίδα εργασιών σε Angular components](/dump/blog/angular-component-composition/) για τον editor εργασιών που επεκτείνει αυτό το άρθρο, και για αυτά τα κομμάτια της Angular που χρησιμοποιούνται εδώ:
  - τα signals
  - τα `input` και `output`
  - το draft με `linkedSignal`

Ο κώδικας χρησιμοποιεί:

- Angular 22.2.1 με Signal Forms
- Zod 4.6.5
- το [στήσιμο του Tailwind και την παλέτα από το άρθρο για τα styles](/dump/blog/frontend-evolution-styling/#define-the-shared-palette-once)

Τα κομμάτια κώδικα παραλείπουν τις κλάσεις του Tailwind. Τα πλήρη αρχεία τις περιλαμβάνουν, και μπορείς να αγνοήσεις εκεί τα strings `class="…"`. Για να μείνει το παράδειγμα εστιασμένο, έχει:

- μία εργασία
- κανέναν πραγματικό server (στη θέση του μια σύντομη προσομοίωση αποθήκευσης)
- κανέναν χειρισμό για δύο αποθηκεύσεις που τρέχουν ταυτόχρονα για την ίδια εργασία

Αν φορτώσεις ξανά τη σελίδα, όλα ξεκινούν από την αρχή.

## Περιεχόμενα {#contents}

1. [Τι κάνει μια απλή φόρμα HTML](#what-a-plain-html-form-does)
2. [Το draft και η αποθηκευμένη εργασία](#the-draft-and-the-accepted-task)
3. [Τι παρακολουθεί μια φόρμα για κάθε πεδίο](#what-a-form-tracks-for-each-field)
4. [Περιγραφή των κανόνων με ένα schema](#describing-the-rules-with-a-schema)
5. [Έλεγχος στον client και στον server](#checking-on-the-client-and-on-the-server)
6. [Η ροή της αποθήκευσης](#the-save-workflow)
7. [Ο editor με Signal Forms](#building-the-editor-with-signal-forms)
8. [Το focus μετά από Save και Discard](#focus-after-saving-and-discarding)
9. [Δοκιμή του editor](#trying-the-editor)
10. [Περισσότερες περιπτώσεις για μεγαλύτερες φόρμες](#going-further)

## Τι κάνει μια απλή φόρμα HTML {#what-a-plain-html-form-does}

Αυτή είναι η πιο μικρή φόρμα που ζητά τον τίτλο μιας εργασίας:

```html
<form>
  <label for="native-title">Task title (required)</label>
  <input id="native-title" name="title" type="text" required />
  <button type="submit">Save task</button>
</form>
```

Ένα κλικ στο Save, ή το Enter όσο το πεδίο κειμένου έχει το focus, κάνει **submit** τη φόρμα. Το submit έχει μια ενσωματωμένη προεπιλεγμένη ενέργεια, οπότε ο browser κάνει όλα αυτά χωρίς καθόλου JavaScript:

1. Ελέγχει τους ενσωματωμένους περιορισμούς, όπως το `required`. Αν κάποιο πεδίο δεν περνά έναν από αυτούς τους ελέγχους, ο browser σταματά την υποβολή της φόρμας. Δείχνει ένα μικρό συννεφάκι με μήνυμα δίπλα στο πεδίο και μεταφέρει εκεί το focus.
2. Αλλιώς μαζεύει κάθε πεδίο που έχει `name` σε ζευγάρια όπως το `title=Read+the+DOM+article`.
3. Στέλνει αυτά τα ζευγάρια στο URL του attribute `action` της φόρμας και φορτώνει την απάντηση ως νέα σελίδα. Χωρίς `action`, χρησιμοποιεί το URL της τρέχουσας σελίδας, οπότε η σελίδα ξαναφορτώνεται με το `?title=…` προσθεμένο στη διεύθυνση.

Πολλά websites αποθηκεύουν ακόμα δεδομένα έτσι, με πλήρη φόρτωση σελίδας σε κάθε αποθήκευση. Ένας editor σε Angular αποθηκεύει με JavaScript και μένει στην ίδια σελίδα, οπότε η πλοήγηση του browser πρέπει να απενεργοποιηθεί.

Υπάρχει και δεύτερο πρόβλημα. Σε ένα πεδίο κειμένου, το `required` απορρίπτει μόνο το κενό string. Ένας τίτλος από τρία κενά δεν είναι κενό string, οπότε το `required` τον δέχεται. Η εργασία χρειάζεται έναν αυστηρότερο κανόνα: πρέπει να μένει κάποιο κείμενο αφού αφαιρεθούν οι χαρακτήρες κενού (whitespace) και από τις δύο άκρες. Θα θέλεις επίσης να αποφασίζεις εσύ πότε εμφανίζονται τα μηνύματα και πώς δείχνουν, αντί να παίρνεις τα συννεφάκια του browser.

Γι' αυτό ο editor σε αυτό το άρθρο αλλάζει τη φόρμα με δύο τρόπους. Ο καθένας κάνει διαφορετική δουλειά:

```html
<form novalidate>
```

```js
const form = document.querySelector("form");

form.addEventListener("submit", (event) => {
  event.preventDefault();
  console.log("Save with JavaScript:", form.elements.title.value);
});
```

- Το `novalidate` απενεργοποιεί τους αυτόματους ελέγχους και τα συννεφάκια του browser όταν γίνεται submit η φόρμα, γιατί ο editor θα τρέξει τους δικούς του κανόνες και θα δείξει τα δικά του μηνύματα.
- Το `event.preventDefault()` ακυρώνει την προεπιλεγμένη ενέργεια του event `submit`, οπότε ο browser δεν στέλνει τα δεδομένα και δεν φορτώνει νέα σελίδα. Η JavaScript σου αποφασίζει τι σημαίνει αποθήκευση.

Μόνο με το `novalidate`, ο browser θα φόρτωνε ακόμα την απάντηση ως νέα σελίδα. Μόνο με το `preventDefault()`, ο browser θα έλεγχε ακόμα το `required` πριν πυροδοτήσει το `submit`. Έτσι για έναν κενό τίτλο θα έδειχνε το συννεφάκι του. Ο handler σου δεν θα έτρεχε καθόλου. Γι' αυτό ο editor χρησιμοποιεί και τα δύο.

Όταν ακούς το event `submit` της φόρμας αντί για το event `click` του κουμπιού, πιάνεις επίσης το Enter από το πεδίο του τίτλου. Το Enter σε ένα `<textarea>` πολλών γραμμών εξακολουθεί να βάζει νέα γραμμή, που είναι αυτό που θέλεις για μια περιγραφή.

Όταν απενεργοποιηθούν οι έλεγχοι του browser, ο editor πρέπει να αντικαταστήσει όλα όσα έκαναν:

- να τρέχει τους κανόνες
- να δείχνει χρήσιμα μηνύματα δίπλα στα σωστά πεδία
- να μεταφέρει το focus στο πρόβλημα

Το υπόλοιπο άρθρο φτιάχνει αυτά τα κομμάτια.

## Το draft και η αποθηκευμένη εργασία {#the-draft-and-the-accepted-task}

Όταν κάποιος πληκτρολογεί στο πεδίο του τίτλου, ο browser αλλάζει πρώτα το κείμενο του πεδίου. Μετά ο κώδικας της εφαρμογής διαβάζει αυτό το κείμενο και το αποθηκεύει κάπου. Το πού το αποθηκεύει μετράει.

Το page component κρατά την **αποθηκευμένη εργασία**: την εκδοχή που έχει αποθηκευτεί και που δείχνει η υπόλοιπη σελίδα. Αν κάθε πάτημα πλήκτρου έγραφε κατευθείαν σε αυτή την εργασία, η σελίδα θα έδειχνε μισογραμμένους τίτλους. Και το Discard δεν θα είχε πού να γυρίσει.

Γι' αυτό ο editor κρατά ένα ξεχωριστό **draft**: ένα αντίγραφο των τιμών που επεξεργάζεσαι και που αλλάζει όταν πληκτρολογείς. Μόνο μια επιβεβαιωμένη αποθήκευση αντιγράφει τις τιμές του draft στην αποθηκευμένη εργασία.

```text
TaskPage holds the accepted Task
  │
  └── task input → TaskEditor holds a { title, description } draft
                      ↑ typing updates this draft only
                      │
                      └── saved output, after a confirmed save → page replaces its accepted values

Discard → copy the current accepted values back into the draft
          clear the field history; leave the accepted task alone
```

Αποθήκευσε τους κοινούς τύπους στο `task.ts`:

```ts
export interface Task {
  id: number;
  title: string;
  description: string;
  done: boolean;
}

export interface TaskDraft {
  title: string;
  description: string;
}

export interface TaskEdits extends TaskDraft {
  id: number;
}
```

Τι να προσέξεις:

- Το `TaskDraft` κρατά μόνο όσα σε αφήνει να αλλάξεις ο editor. Δεν έχει `id` ή `done`, οπότε ο editor δεν μπορεί να τα αλλάξει κατά λάθος.
- Το `TaskEdits` ξαναπροσθέτει το `id`. Το output `saved` του editor στέλνει ένα τέτοιο μετά από μια επιτυχημένη αποθήκευση. Η σελίδα το χρησιμοποιεί για να ενημερώσει την εργασία της, κρατώντας το `done` όπως ήταν.
- Η περιγραφή είναι προαιρετική με την έννοια ότι μπορεί να μείνει κενή. Το draft έχει πάντα ιδιότητα `description`. Μια κενή περιγραφή είναι το κενό string `""`.

Ο editor μένει στη σελίδα μετά το Save και μετά το Discard. Γι' αυτό, όταν πατάς Discard, ο editor δεν μπορεί να βασιστεί στο ότι η Angular θα καταστρέψει το component και θα χαθεί η κατάστασή του. Ο editor πρέπει να βάλει σκόπιμα τις αποθηκευμένες τιμές πίσω στο draft και να μηδενίσει το ιστορικό των πεδίων. Η επόμενη ενότητα εξηγεί τι είναι αυτό το ιστορικό.

## Τι παρακολουθεί μια φόρμα για κάθε πεδίο {#what-a-form-tracks-for-each-field}

Μια βιβλιοθήκη φορμών κρατά μερικές ενδείξεις (flags) για κάθε πεδίο, δίπλα στην τιμή του. Ακολούθησε έναν χρήστη στο πεδίο του τίτλου για να δεις τι σημαίνει η καθεμία.

Έστω ότι ο αποθηκευμένος τίτλος είναι «Read the DOM article»:

```text
Open the editor:        Read the DOM article      valid, untouched, not dirty
Click in, select all,
type "Review the DOM article":                    valid, dirty
Type the original back: Read the DOM article      valid, still dirty
Press Tab to leave:                               valid, dirty, touched
Clear the field:        (empty)                   invalid, dirty, touched
```

Αυτό άλλαξε σε κάθε βήμα:

- Τα **valid** και **invalid** περιγράφουν την τρέχουσα τιμή. Η φόρμα ξαναελέγχει τους κανόνες κάθε φορά που αλλάζει η τιμή, οπότε η απάντηση είναι πάντα ενημερωμένη.
- Το **dirty** γίνεται true όταν ο χρήστης αλλάζει την τιμή μέσα από το πεδίο. Αν ο χρήστης ξαναγράψει το αρχικό κείμενο, το dirty μένει true. Dirty σημαίνει «επεξεργάστηκε κάποια στιγμή». Το dirty μένει true μέχρι να κάνει ο κώδικας reset το πεδίο. Ένα πεδίο που δεν είναι dirty λέγεται **pristine**.
- Το **touched** γίνεται true όταν ο χρήστης φεύγει από το πεδίο. Η απομάκρυνση του focus από ένα element λέγεται **blur**, οπότε touched συνήθως σημαίνει «το πεδίο έχει χάσει το focus του τουλάχιστον μία φορά».

Οι ενδείξεις είναι ανεξάρτητες, οπότε ένα πεδίο μπορεί να βρίσκεται σε οποιονδήποτε συνδυασμό. Ένας κενός τίτλος σε μια ολοκαίνουργια εργασία είναι invalid πριν κάνει κανείς κλικ μέσα του. Ο κανόνας ήδη αποτυγχάνει, αλλά το πεδίο είναι untouched. Γι' αυτό το «invalid» δεν μπορεί να είναι το σήμα για να εμφανιστεί ένα σφάλμα. Το επόμενο κομμάτι αυτής της ενότητας ασχολείται με αυτό το timing.

Το dirty είναι ιστορικό με τον ίδιο τρόπο. Αν χρειάζεσαι να ξέρεις «θα άλλαζε αυτή την εργασία μια αποθήκευση;», σύγκρινε τις τιμές του draft με τις τιμές της αποθηκευμένης εργασίας. Το dirty δεν μπορεί να απαντήσει σε αυτό, γιατί καταγράφει μόνο ότι έγινε μια επεξεργασία.

Δύο ακόμα κομμάτια κατάστασης εμφανίζονται κατά την αποθήκευση:

- Το **submitting** είναι true όσο τρέχει μια αποθήκευση. Το submitting γίνεται false όταν τελειώνει η αποθήκευση, είτε πέτυχε είτε όχι. Γι' αυτό ο editor χρειάζεται επίσης ένα ξεχωριστό μήνυμα που λέει ποιο από τα δύο έγινε.
- Το **pending** είναι true όσο ένας ασύγχρονος κανόνας, όπως το «ρώτα τον server αν αυτό το όνομα είναι πιασμένο», περιμένει ακόμα απάντηση. Όσο ένας έλεγχος είναι pending, το πεδίο δεν είναι ακόμα valid. Αν δεν έχει αποτύχει κανένας άλλος έλεγχος, δεν είναι ούτε invalid. Οι κανόνες αυτού του editor είναι όλοι σύγχρονοι, οπότε τα πεδία του δεν είναι ποτέ pending.

Το **reset** ενός πεδίου καθαρίζει τις ενδείξεις touched και dirty. Ένα reset μπορεί επίσης να αντικαταστήσει την τιμή του πεδίου. Ο editor κάνει reset μετά από μια επιβεβαιωμένη αποθήκευση και μετά το Discard. Μετά από μια αποτυχημένη αποθήκευση, ο editor αφήνει τα πάντα όπως είναι.

### Πότε δείχνεις ένα σφάλμα {#when-to-show-an-error}

Το αν αποτυγχάνει ένας κανόνας και το πότε εμφανίζεται το μήνυμά του είναι δύο ξεχωριστές αποφάσεις. Αν τις ανακατέψεις, καταλήγεις να αλλάζεις τους κανόνες μόνο και μόνο για να κρύψεις ένα μήνυμα που εμφανίζεται πολύ νωρίς. Αυτός ο editor ακολουθεί αυτή την πολιτική:

- Έλεγχε τις τιμές κάθε φορά που αλλάζουν.
- Δείξε τα σφάλματα ενός πεδίου μόλις το πεδίο γίνει touched.
- Όταν ο χρήστης κάνει submit, σημείωσε κάθε πεδίο ως touched, ώστε τα σφάλματα να εμφανιστούν ακόμα και για πεδία που δεν επισκέφτηκε ποτέ.
- Δείξε αμέσως μια απόρριψη του τίτλου από τον server, και κράτα την μέχρι να αλλάξει ο τίτλος.

Άρα στο παραπάνω παράδειγμα, το σφάλμα για τον κενό τίτλο εμφανίζεται στο τελευταίο βήμα, επειδή το πεδίο ήταν ήδη touched. Σε μια ολοκαίνουργια εργασία, θα εμφανιζόταν όταν ο χρήστης φύγει από το πεδίο ή πατήσει Save.

## Περιγραφή των κανόνων με ένα schema {#describing-the-rules-with-a-schema}

Οι κανόνες της εργασίας είναι λίγοι. Ο τίτλος πρέπει να περιέχει κάτι περισσότερο από χαρακτήρες κενού. Η περιγραφή μπορεί να είναι κενή ή να λείπει, αλλά αν υπάρχει πρέπει να είναι κείμενο. Ένα **schema** είναι ένα αντικείμενο που περιγράφει το αναμενόμενο σχήμα κάποιων δεδομένων και τους ελέγχους που πρέπει να περνούν. Αυτό το άρθρο χρησιμοποιεί τη βιβλιοθήκη Zod για να γράψει ένα, στο `task-schema.ts`:

```ts
import { z } from "zod";

export const taskSchema = z.object({
  title: z.string({ error: "Enter a task title as text." }).refine(
    (title) => {
      return title.trim() !== "";
    },
    { error: "Enter a task title, not just spaces." },
  ),
  description: z.string({ error: "Enter the description as text." }).optional(),
});
```

Τι να προσέξεις:

- Το `z.object(...)` ελέγχει τις ιδιότητες ενός αντικειμένου. Το `z.string(...)` ελέγχει ότι μια τιμή είναι κείμενο. Η επιλογή `error` ορίζει το μήνυμα γι' αυτόν τον έλεγχο.
- Το `.refine(...)` προσθέτει έναν δικό σου έλεγχο. Εδώ αποτυγχάνει όταν το `title.trim()` είναι κενό string. Το `trim()` επιστρέφει ένα νέο string χωρίς χαρακτήρες κενού στις άκρες. Το `trim()` δεν αλλάζει το ίδιο το `title`.
- Το `.optional()` επιτρέπει επίσης η περιγραφή να λείπει ή να είναι `undefined`. Ένα κενό string είναι ήδη έγκυρο κείμενο, οπότε ο editor μπορεί να συνεχίσει να στέλνει `""`.

Μπορείς να τρέξεις το schema μόνο του για να δεις τι δέχεται. Αποθήκευσε αυτούς τους ελέγχους στο `check-schema.ts`:

```ts
import { taskSchema } from "./task-schema";

const blankDescription = taskSchema.safeParse({ title: "Read the DOM article", description: "" });
const absentDescription = taskSchema.safeParse({ title: "Read the DOM article" });
const blankTitle = taskSchema.safeParse({ title: "   ", description: "" });
const nonTextDescription = taskSchema.safeParse({ title: "Read the DOM article", description: 42 });

console.log(blankDescription.success); // true
console.log(absentDescription.success); // true
console.log(blankTitle.success); // false
console.log(nonTextDescription.success); // false
```

Όταν τα δεδομένα αποτυγχάνουν, το `safeParse` επιστρέφει ένα αντικείμενο αποτελέσματος αντί να κάνει `throw` ένα σφάλμα. Όταν το `success` είναι false, το `error` του αποτελέσματος κρατά μια λίστα από **issues**. Κάθε issue έχει ένα μήνυμα και ένα path, όπως το `["title"]`, που λέει ποια ιδιότητα απέτυχε.

### Πώς διαβάζει η Angular ένα schema του Zod {#how-angular-reads-a-zod-schema}

Ο κώδικας φορμών της Angular χρειάζεται να ζητήσει από ένα schema τα issues του. Υπάρχουν αρκετές βιβλιοθήκες για schemas, η καθεμία με το δικό της API. Η Angular δεν μπορεί να γράψει adapter για την καθεμία. Το **Standard Schema** λύνει αυτό το πρόβλημα: είναι ένα μικρό κοινό interface που υλοποιούν το Zod και άλλες βιβλιοθήκες. Κάθε συμβατό schema εκθέτει την ίδια συνάρτηση ελέγχου. Αυτή η συνάρτηση επιστρέφει είτε την τιμή που ελέγχθηκε είτε μια λίστα από issues με μηνύματα και paths.

Η συνάρτηση `validateStandardSchema` της Angular καλεί αυτό το interface και συνδέει κάθε issue με το αντίστοιχο πεδίο της φόρμας. Θα τη δεις αργότερα στον editor. Τον έλεγχο τον κάνει το Zod. Το Standard Schema είναι μόνο η μορφή της συνεννόησης ανάμεσα στο Zod και στην Angular.

## Έλεγχος στον client και στον server {#checking-on-the-client-and-on-the-server}

Οι έλεγχοι του editor τρέχουν στον browser, στη συσκευή του χρήστη, που λέγεται **client**. Αυτό τους κάνει γρήγορους και χρήσιμους. Οποιοσδήποτε όμως μπορεί να τους παρακάμψει. Κάποιος μπορεί να αλλάξει τη σελίδα με τα developer tools, ή να στείλει ένα request με άλλο πρόγραμμα. Το αντίγραφο των κανόνων που έχει η σελίδα μπορεί επίσης να είναι παλιό. Γι' αυτό ένας πραγματικός server ξαναελέγχει κάθε εισερχόμενο request πριν δεχτεί τα δεδομένα. Ο server ελέγχει επίσης τα δικαιώματα και οτιδήποτε άλλο ξέρει μόνο ο ίδιος.

Γι' αυτό ένας τίτλος μπορεί να περάσει κάθε έλεγχο στον browser και να αποτύχει παρόλα αυτά η αποθήκευσή του. Ο editor πρέπει να χειριστεί δύο είδη αποτυχίας:

- Ο server απάντησε και απέρριψε τον τίτλο. Ο χρήστης πρέπει να αλλάξει τον τίτλο.
- Το request δεν πήρε ποτέ απάντηση, για παράδειγμα επειδή έπεσε το δίκτυο. Ο τίτλος μπορεί να είναι σωστός. Ο χρήστης πρέπει να ξαναδοκιμάσει.

Αυτό το άρθρο δεν έχει server, οπότε το `demo-save.ts` προσομοιώνει έναν σε τρία βήματα:

1. Περιμένει λίγο.
2. Ελέγχει με το ίδιο schema. Αν το payload αποτύχει στον έλεγχο, επιστρέφει αμέσως απόρριψη του τίτλου.
3. Για ένα payload που περνά, διαλέγει ένα από τρία αποτελέσματα, με βάση ένα select στη σελίδα που υπάρχει μόνο για το demo:
   - επιτυχία
   - απόρριψη του τίτλου
   - μια αποτυχία δικτύου

```ts
import type { TaskDraft } from "./task";
import { taskSchema } from "./task-schema";

export type SaveOutcome = "success" | "field-error" | "network-error";

export type SaveResult =
  { kind: "saved"; value: TaskDraft } | { kind: "field-error"; message: string };

export class DemoNetworkError extends Error {}

export async function saveTaskDraft(payload: TaskDraft, outcome: SaveOutcome): Promise<SaveResult> {
  // Simulation only: no HTTP request or persistence.
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 600);
  });

  const checked = taskSchema.safeParse(payload);
  if (!checked.success) {
    return {
      kind: "field-error",
      message: "The simulated receiver rejected the task. Enter a nonblank title.",
    };
  }

  if (outcome === "network-error") {
    throw new DemoNetworkError("The simulated request could not reach the receiver.");
  }

  if (outcome === "field-error") {
    return {
      kind: "field-error",
      message: "The simulated receiver rejected this title. Change it, then save again.",
    };
  }

  return {
    kind: "saved",
    value: { title: payload.title.trim(), description: payload.description },
  };
}
```

Τι να προσέξεις:

- Η γραμμή `await new Promise(...)` απλώς περιμένει 600 χιλιοστά του δευτερολέπτου, όπως θα έκανε ένα αργό request. Το `setTimeout` καλεί το `resolve` μετά την καθυστέρηση, κάτι που ολοκληρώνει το promise.
- Μια απόρριψη **επιστρέφεται** ως `{ kind: "field-error", message }`, γιατί ο server απάντησε: είπε όχι. Σε μια αποτυχία δικτύου, η συνάρτηση κάνει **`throw`** ένα `DemoNetworkError`, γιατί δεν υπάρχει καμία απάντηση. Με τον ίδιο τρόπο, αν το `fetch` δεν μπορεί να φτάσει στον server, απορρίπτεται το promise που επιστρέφει. Το `class DemoNetworkError extends Error {}` φτιάχνει έναν τύπο σφάλματος με όνομα, ώστε ο editor να μπορεί αργότερα να αναγνωρίσει ακριβώς αυτή την αποτυχία με `instanceof`.
- Όταν η αποθήκευση πετύχει, ο προσομοιωμένος server αφαιρεί τους χαρακτήρες κενού από τις δύο άκρες του τίτλου πριν τον δεχτεί και επιστρέφει τις τιμές που δέχτηκε. Το schema μόνο ελέγχει. Η μετατροπή των δεδομένων στη μορφή που αποθηκεύεις, όπως η αφαίρεση των χαρακτήρων κενού από τις άκρες, είναι ξεχωριστό βήμα που εδώ το κάνει ο server.
- Ένας πραγματικός server θα δεχόταν άγνωστα δεδομένα από το δίκτυο και θα χρειαζόταν να τα ελέγξει όλα. Ο τύπος του draft ορίζει δύο πεδία, και τα δύο strings. Αυτή η βοηθητική συνάρτηση δέχεται μόνο αυτό το draft, γιατί υπάρχει για να δείξει την πλευρά του editor.

Και στις δύο περιπτώσεις αποτυχίας ο editor κρατά το draft. Μετά από μια απόρριψη, ο χρήστης αλλάζει τον τίτλο και αποθηκεύει ξανά. Μετά από μια αποτυχία δικτύου, μπορεί να πατήσει ξανά Save με το ίδιο κείμενο.

## Η ροή της αποθήκευσης {#the-save-workflow}

Αυτά είναι όλα όσα γίνονται αφού γίνει submit η φόρμα:

```text
Submit
  → mark every field touched and check the rules
  → if a rule fails: skip saving and focus the first field with an error
  → otherwise: capture the payload and the selected simulated outcome
  → lock the fields, Discard, and Save while the request runs
  → wait for the result
       ├── title rejection: keep the draft, show the message on the title, focus the title
       ├── network failure: keep the draft, show retry guidance, focus the title
       └── success: send the confirmed edits to the page, reset the draft to them
  → unlock everything and leave focus somewhere useful
```

Μερικά βήματα χρειάζονται εξήγηση.

**Κράτα ένα αντίγραφο του payload.** Το **payload** είναι τα δεδομένα που στέλνονται με ένα request. Ο editor αντιγράφει το draft σε ένα νέο αντικείμενο πριν αρχίσει να περιμένει. Αν ξαναδιάβαζε το draft μετά την αναμονή, θα μπορούσε να πάρει κείμενο που πληκτρολογήθηκε στο μεταξύ και να το θεωρήσει ως αυτό που στάλθηκε.

**Κλείδωσε τη φόρμα όσο αποθηκεύει.** Ο τίτλος και η περιγραφή γίνονται μόνο για ανάγνωση όσο τρέχει το request. Τα Save και Discard απενεργοποιούνται. Έτσι το draft και το payload μένουν ίδια. Το κλείδωμα εμποδίζει επίσης να ξεκινήσει δεύτερη αποθήκευση. Επιπλέον, ο κώδικας της αποθήκευσης επιστρέφει νωρίς αν τρέχει ήδη μια αποθήκευση. Το κουμπί απενεργοποιείται μόνο αφού η Angular ενημερώσει τη σελίδα, οπότε αυτός ο έλεγχος σταματά ένα δεύτερο submit που φτάνει πριν από αυτό.

**Άφησε το Save να πατιέται όταν υπάρχουν σφάλματα.** Πολλές φόρμες κάνουν γκρι το Save μέχρι να είναι όλα έγκυρα. Αυτή δεν το κάνει, γιατί ένα απενεργοποιημένο κουμπί δεν μπορεί να πει σε κανέναν *τι* είναι λάθος. Όταν πατάς Save, ο editor δείχνει τα σφάλματα και μεταφέρει το focus στο πρώτο πεδίο με σφάλμα. Ο κώδικας της αποθήκευσης αρνείται ακόμα τα μη έγκυρα δεδομένα, οπότε τίποτα μη έγκυρο δεν φτάνει στον server.

**Κάνε reset μόνο μετά από επιτυχία.** Σε επιτυχία, οι επιβεβαιωμένες τιμές γίνονται και η αποθηκευμένη εργασία της σελίδας και το νέο draft του editor. Σε αποτυχία, δεν αλλάζει κανένα από τα δύο. Το «το request τελείωσε» δεν αρκεί για να γίνει reset η φόρμα. Αρκεί μόνο το «το request πέτυχε».

## Ο editor με Signal Forms {#building-the-editor-with-signal-forms}

Η Angular έχει τρία APIs για φόρμες:

- τις reactive forms
- τις template-driven forms
- τις Signal Forms

Αυτό το άρθρο χρησιμοποιεί τις **Signal Forms**, από το `@angular/forms/signals`, γιατί χτίζουν τη φόρμα απευθείας πάνω σε ένα signal που κρατά το draft.

Πριν από τα ονόματα του API, δες τι γίνεται όταν κάποιος πληκτρολογεί «R» στο πεδίο του τίτλου, αφού έχουν συνδεθεί όλα:

```text
You type "R" in the title input
  → the FormField directive hears the input's "input" event
  → it writes the new text into draft().title and marks the title dirty
  → editorForm.title().errors() re-runs the schema check on the new value
  → Angular re-renders the template, showing or hiding the error
```

Το υπόλοιπο αυτής της ενότητας φτιάχνει κάθε κομμάτι αυτής της αλυσίδας στο `task-editor.ts`. Ολόκληρο το αρχείο βρίσκεται στο τέλος της ενότητας.

### Το draft και η φόρμα {#the-draft-and-the-form}

```ts
export class TaskEditor {
  readonly task = input.required<Task>();
  readonly saveOutcome = input.required<SaveOutcome>();
  readonly saved = output<TaskEdits>();
  readonly status = signal("");
  private readonly injector = inject(Injector);

  readonly draft = linkedSignal<Task, TaskDraft>({
    source: this.task,
    computation: (task, previous) => {
      if (previous?.source.id === task.id) {
        return previous.value;
      }

      return { title: task.title, description: task.description };
    },
  });
```

Τι να προσέξεις:

- Το `task` είναι η αποθηκευμένη εργασία από τη σελίδα. Το `saveOutcome` είναι η τιμή του select του demo. Το output `saved` στέλνει τις επιβεβαιωμένες αλλαγές πίσω στη σελίδα. Το `status` κρατά το μήνυμα που εμφανίζεται κάτω από τα κουμπιά.
- Το `draft` είναι ένα `linkedSignal`: ένα εγγράψιμο signal που ξαναϋπολογίζεται όταν αλλάζει το `source` του. Όταν η σελίδα στέλνει μια εργασία με νέο ID, το draft ξεκινά από την αρχή από αυτή την εργασία. Όταν η σελίδα αντικαθιστά την εργασία αλλά το ID μένει ίδιο, το draft κρατά το τρέχον κείμενο. Το [άρθρο για τη σύνθεση components](/dump/blog/angular-component-composition/) εξηγεί αναλυτικά αυτόν τον κανόνα για το ίδιο ID.
- Το `this.task` περνιέται χωρίς να κληθεί. Η Angular δημιουργεί πρώτα το instance του component και του δίνει μετά τις τιμές των inputs. Αν καλούσες το `this.task()` όσο δημιουργείται το instance, η Angular θα έκανε `throw` ένα σφάλμα για το required input. Το `linkedSignal` το διαβάζει αργότερα, όταν κάτι διαβάσει πρώτη φορά το draft.

Μετά έρχεται η ίδια η φόρμα:

```ts
  readonly editorForm = form(this.draft, (path) => {
    validateStandardSchema(path, taskSchema);
    metadata(path.title, REQUIRED, () => true);
    readonly(path.title, { when: ({ stateOf }) => stateOf(path).submitting() });
    readonly(path.description, { when: ({ stateOf }) => stateOf(path).submitting() });
  });
```

Το `form(this.draft, rules)` επιστρέφει ένα **field tree**: ένα αντικείμενο με το ίδιο σχήμα με το draft, όπου κάθε ιδιότητα είναι ένα πεδίο. Το `editorForm.title` είναι το πεδίο του τίτλου. Αν το καλέσεις, `editorForm.title()`, παίρνεις την κατάσταση αυτού του πεδίου, που περιλαμβάνει:

- `value()`
- `errors()`
- `valid()`
- `invalid()`
- `touched()`
- `dirty()`

Αν καλέσεις το `editorForm()`, παίρνεις την κατάσταση ολόκληρης της φόρμας, μαζί με το `submitting()`. Το `submitting()` και οι ιδιότητες της κατάστασης κάθε πεδίου είναι signals, οπότε τα διαβάζεις καλώντας τα. Όταν γράφεις σε ένα πεδίο, γράφεις μέσα στο signal `draft`, οπότε το draft και η φόρμα συμφωνούν πάντα.

Το δεύτερο όρισμα απαριθμεί τους κανόνες, και χρησιμοποιεί το `path` για να δείχνει τα πεδία:

- Το `validateStandardSchema(path, taskSchema)` τρέχει το schema του Zod σε όλο το draft και συνδέει κάθε issue με το πεδίο του.
- Το `metadata(path.title, REQUIRED, () => true)` σημειώνει τον τίτλο ως υποχρεωτικό, οπότε η Angular προσθέτει στο πεδίο το εγγενές attribute `required`. Οι screen readers ανακοινώνουν αυτό το attribute. Όλο τον έλεγχο τον κάνει το schema. Τα schemas του Zod δεν κουβαλούν τέτοια metadata, γι' αυτό δηλώνεται χωριστά.
- Οι δύο κλήσεις `readonly(...)` κάνουν και τα δύο πεδία μόνο για ανάγνωση όποτε η φόρμα είναι σε submitting. Αυτό είναι το κλείδωμα από τη ροή.

### Σύνδεση των πεδίων {#connecting-the-inputs}

Αυτό είναι το κομμάτι του template για τον τίτλο, χωρίς κλάσεις για styles:

```html
<form novalidate (submit)="save($event)">
  <label for="draft-title">Task title (required)</label>
  <p id="title-help">Use a title containing more than whitespace.</p>
  <input
    id="draft-title"
    type="text"
    [formField]="editorForm.title"
    aria-describedby="title-help title-error"
    [attr.aria-invalid]="showTitleErrors() && editorForm.title().invalid()"
  />
  <p id="title-error" aria-live="polite">
    @if (showTitleErrors()) {
      @for (error of editorForm.title().errors(); track error) {
        <span>{{ error.message }}</span>
      }
    }
  </p>
```

Τι να προσέξεις:

- Το `<form>` έχει `novalidate` και καλεί το `save($event)` στο `submit`, τα ίδια δύο κομμάτια από την ενότητα για την απλή φόρμα HTML.
- Το `[formField]="editorForm.title"` χρησιμοποιεί το directive `FormField` για να συνδέσει το πεδίο κειμένου με το πεδίο του τίτλου. Το directive γράφει το κείμενο που πληκτρολογείς στο πεδίο και το σημειώνει ως dirty και touched τις σωστές στιγμές. Ορίζει επίσης την τιμή του πεδίου κειμένου και τα attributes `required` και `readonly` από την κατάσταση του πεδίου. Επειδή το directive τα χειρίζεται όλα αυτά, δεν προσθέτεις δικά σου `[value]`, `(input)`, `[readonly]` ή `required` στο ίδιο πεδίο.
- Η παράγραφος του σφάλματος δείχνει τα μηνύματα του πεδίου μόνο όταν το `showTitleErrors()` είναι true. Αυτή είναι η πολιτική εμφάνισης. Το επόμενο κομμάτι κώδικα την ορίζει.
- Τα `aria-describedby`, `aria-invalid` και `aria-live` συνδέουν το κείμενο βοήθειας και το σφάλμα με το πεδίο για τους screen readers. Το [άρθρο για την προσβασιμότητα](/dump/blog/accessibility-in-practice/) εξηγεί αυτό το μοτίβο. Το μόνο καινούργιο είναι ότι το `aria-invalid` ακολουθεί τον ίδιο έλεγχο `showTitleErrors()`, οπότε η μη έγκυρη κατάσταση που βλέπουν οι τεχνολογίες προσβασιμότητας ακολουθεί την ίδια συνθήκη με το ορατό σφάλμα.

Το πεδίο της περιγραφής χρησιμοποιεί το ίδιο μοτίβο με `[formField]="editorForm.description"`. Το πεδίο της περιγραφής δείχνει τα σφάλματά του μόλις το `editorForm.description().touched()` γίνει true. Τα κουμπιά και το μήνυμα κατάστασης ολοκληρώνουν τη φόρμα:

```html
  <button type="submit" [disabled]="editorForm().submitting()">Save task</button>
  <button type="button" [disabled]="editorForm().submitting()" (click)="discard()">
    Discard edits
  </button>
  <p id="save-status" role="status" aria-atomic="true">{{ status() }}</p>
</form>
```

Και τα δύο κουμπιά είναι απενεργοποιημένα μόνο όσο τρέχει μια αποθήκευση. Το Discard είναι `type="button"`, οπότε ένα κλικ πάνω του δεν κάνει submit τη φόρμα.

### Πότε δείχνει ο τίτλος τα σφάλματά του {#when-the-title-shows-its-errors}

```ts
  readonly showTitleErrors = computed(() => {
    const field = this.editorForm.title();
    if (field.touched()) {
      return true;
    }

    for (const error of field.errors()) {
      if (error.kind === "server") {
        return true;
      }
    }
    return false;
  });
```

Αυτό το signal `computed` είναι η πολιτική εμφάνισης για τον τίτλο. Είναι true μόλις το πεδίο γίνει touched. Αυτό καλύπτει και το «έφυγε από το πεδίο» και το «πάτησε Save», γιατί το submit σημειώνει κάθε πεδίο ως touched. Το signal είναι επίσης true όσο ο τίτλος έχει ένα σφάλμα τύπου `"server"`. Αυτό είναι το kind που δίνει ο editor στην απόρριψη από τον προσομοιωμένο server. Αυτή η συνθήκη κρατά μια απόρριψη ορατή ακόμα και αφού ένα reset καθαρίσει την ένδειξη touched, μια περίπτωση που καλύπτεται στο [Περισσότερες περιπτώσεις για μεγαλύτερες φόρμες](#going-further).

### Αποθήκευση {#saving}

Η μέθοδος `save` χρησιμοποιεί τη συνάρτηση `submit` των Signal Forms. Δίνεις στο `submit` τη φόρμα και δύο callbacks. Μετά το `submit` τρέχει τους ελέγχους για σένα:

1. Σημειώνει κάθε πεδίο που μπορεί να αλλάξει ως touched.
2. Αν η φόρμα δεν είναι έγκυρη, καλεί το callback `onInvalid` σου και σταματά.
3. Αλλιώς κάνει το `submitting()` true. Καλεί το callback `action` σου και το περιμένει.
4. Αν το `action` επιστρέψει ένα αντικείμενο σφάλματος, το `submit` συνδέει αυτό το σφάλμα με το πεδίο που ονομάζει. Όταν το `action` τελειώσει ή κάνει `throw`, το `submitting()` γυρίζει σε false.

```ts
  async save(event: SubmitEvent) {
    event.preventDefault();
    if (this.editorForm().submitting()) {
      return;
    }

    let confirmed: TaskDraft | undefined;
    this.status.set("");
    try {
      await submit(this.editorForm, {
        ignoreValidators: "none",
        onInvalid: () => {
          this.status.set("Check the fields below. Nothing was saved.");
        },
        action: async (fields) => {
          const payload = { ...this.draft() };
          const taskId = this.task().id;
          const outcome = this.saveOutcome();
          this.status.set("Saving… Editing is paused.");

          const result = await saveTaskDraft(payload, outcome);
          if (result.kind === "field-error") {
            this.status.set("Not saved. Correct the title, then save again.");
            return { kind: "server", message: result.message, fieldTree: fields.title };
          }

          this.saved.emit({ id: taskId, ...result.value });
          confirmed = result.value;
          this.status.set("Task saved. The accepted title has been trimmed.");
          return undefined;
        },
      });
```

Τι να προσέξεις:

- Το `event.preventDefault()` σταματά την πλοήγηση του browser. Η πρόωρη επιστροφή αγνοεί ένα δεύτερο submit όσο τρέχει ένα. Οι Signal Forms αρνούνται επίσης να ξεκινήσουν δεύτερο `submit` για την ίδια φόρμα. Η πρόωρη επιστροφή όμως εμποδίζει να αντικατασταθούν το μήνυμα κατάστασης και το focus.
- Το `ignoreValidators: "none"` λέει στο `submit` να τρέξει το `action` μόνο όταν έχουν περάσει όλοι οι κανόνες. Από προεπιλογή, το `submit` θα έτρεχε το `action` και όσο κάποιοι κανόνες είναι ακόμα pending. Αυτός ο editor δεν έχει κανόνες σε pending. Η αυστηρότερη ρύθμιση όμως ταιριάζει με τη ροή: αποθήκευσε μόνο δεδομένα που ξέρεις ότι είναι έγκυρα.
- Μέσα στο `action`, οι πρώτες τρεις γραμμές είναι το βήμα της ροής που κρατά τα δεδομένα της αποθήκευσης. Κρατούν τις εξής τιμές πριν από το `await`:
  - το payload
  - το ID της εργασίας
  - το αποτέλεσμα που έχει ήδη επιλεγεί στο select
- Μια απόρριψη επιστρέφει `{ kind: "server", message, fieldTree: fields.title }`. Το `submit` το προσθέτει στα `errors()` του τίτλου, οπότε το template το δείχνει όπως κάθε άλλο σφάλμα του τίτλου. Οι Signal Forms αφαιρούν αυτόματα αυτό το σφάλμα μόλις αλλάξει η τιμή του τίτλου.
- Σε επιτυχία, το `saved.emit(...)` στέλνει τις επιβεβαιωμένες αλλαγές στη σελίδα. Το `confirmed` τις θυμάται για το reset παρακάτω. Η επιστροφή `undefined` λέει στο `submit` ότι δεν υπάρχουν σφάλματα για να συνδέσει.

Σε μια αποτυχία δικτύου, ο κώδικας της αποθήκευσης κάνει `throw` ένα `DemoNetworkError`. Το σφάλμα περνά μέσα από το `submit` και καταλήγει στο block `catch`:

```ts
    } catch (error: unknown) {
      if (!(error instanceof DemoNetworkError)) {
        throw error;
      }
      this.status.set("Not saved: simulated network failure. Your draft is kept. Try Save again.");
    } finally {
      afterNextRender(
        () => {
          if (confirmed !== undefined) {
            this.editorForm.title().focusBoundControl();
            this.editorForm().reset(confirmed);
            return;
          }

          const errors = this.editorForm().errorSummary();
          if (errors.length > 0) {
            errors[0].fieldTree().focusBoundControl();
            return;
          }
          this.editorForm.title().focusBoundControl();
        },
        { injector: this.injector },
      );
    }
  }
```

Τι να προσέξεις:

- Η αποτυχία δικτύου γίνεται ένα μήνυμα κατάστασης για όλη τη φόρμα. Ο τίτλος δεν παίρνει σφάλμα, γιατί δεν φταίει τίποτα στον τίτλο. Ο χρήστης μπορεί να πατήσει ξανά Save με το ίδιο κείμενο.
- Για κάθε άλλο σφάλμα, ο κώδικας κάνει ξανά `throw`. Ένα bug στον κώδικα δεν πρέπει να εμφανίζεται στον χρήστη ως «αποτυχία δικτύου».
- Το block `finally` τρέχει σε κάθε περίπτωση. Το `afterNextRender` περιμένει μέχρι η Angular να ενημερώσει τη σελίδα, οπότε τα πεδία έχουν ξεκλειδώσει και τα μηνύματα σφάλματος έχουν αποδοθεί πριν μετακινηθεί το focus. Το `afterNextRender` χρειάζεται το `injector`, γιατί οι συναρτήσεις της Angular σαν αυτή μπορούν να βρουν μόνες τους τον injector του component μόνο όσο δημιουργείται η κλάση. Το `save` τρέχει πολύ αργότερα. Η επόμενη ενότητα εξηγεί πού πηγαίνει το focus.
- Σε επιτυχία, το `reset(confirmed)` βάζει τις επιβεβαιωμένες τιμές στο draft και καθαρίζει τα touched και dirty. Το reset τρέχει αφού το focus μεταφερθεί στον τίτλο. Όταν το focus φεύγει από την περιγραφή, η περιγραφή κάνει blur. Αν το reset έτρεχε πρώτο, αυτό το blur θα σημείωνε αμέσως ξανά την περιγραφή ως touched.

### Πώς πετάς τις αλλαγές {#discarding}

```ts
  discard() {
    if (this.editorForm().submitting()) {
      return;
    }

    const accepted = this.task();
    this.editorForm().reset({ title: accepted.title, description: accepted.description });
    this.status.set("Draft restored to the current accepted values.");
    this.editorForm.title().focusBoundControl();
  }
}
```

Το Discard διαβάζει την **τρέχουσα** αποθηκευμένη εργασία της σελίδας, οπότε μετά από μια επιτυχημένη αποθήκευση επαναφέρει τις αποθηκευμένες τιμές, όχι την εργασία-δείγμα με την οποία ξεκίνησε η σελίδα. Το `reset(...)` αντικαθιστά το draft και καθαρίζει το ιστορικό των πεδίων σε ένα βήμα. Η πληκτρολόγηση και το Discard δεν αλλάζουν ποτέ την αποθηκευμένη εργασία, γιατί η πληκτρολόγηση έγραφε πάντα μόνο στο draft.

Αυτά είναι τα πλήρη αρχεία για τον editor και τη σελίδα:

<details>
<summary>Ολόκληρο το <code>task-editor.ts</code></summary>

```ts
import {
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from "@angular/core";
import {
  FormField,
  REQUIRED,
  form,
  metadata,
  readonly,
  submit,
  validateStandardSchema,
} from "@angular/forms/signals";
import { DemoNetworkError, saveTaskDraft } from "./demo-save";
import type { SaveOutcome } from "./demo-save";
import type { Task, TaskDraft, TaskEdits } from "./task";
import { taskSchema } from "./task-schema";

@Component({
  selector: "task-editor",
  host: { class: "block min-w-0" },
  imports: [FormField],
  template: `
    <form class="space-y-3" novalidate (submit)="save($event)">
      <label for="draft-title" class="block font-medium">Task title (required)</label>
      <p id="title-help" class="text-muted">Use a title containing more than whitespace.</p>
      <input
        id="draft-title"
        type="text"
        [formField]="editorForm.title"
        aria-describedby="title-help title-error"
        [attr.aria-invalid]="showTitleErrors() && editorForm.title().invalid()"
        class="block min-h-11 w-full min-w-0 rounded-lg border border-muted bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      />
      <p id="title-error" class="min-h-6 break-words text-accent" aria-live="polite">
        @if (showTitleErrors()) {
          @for (error of editorForm.title().errors(); track error) {
            <span class="block">{{ error.message }}</span>
          }
        }
      </p>

      <label for="draft-description" class="block font-medium">Description (optional)</label>
      <p id="description-help" class="text-muted">Leave this blank if the task needs no notes.</p>
      <textarea
        id="draft-description"
        rows="3"
        [formField]="editorForm.description"
        aria-describedby="description-help description-error"
        [attr.aria-invalid]="
          editorForm.description().touched() && editorForm.description().invalid()
        "
        class="block min-h-11 w-full min-w-0 resize-y rounded-lg border border-muted bg-surface px-3 py-2 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      ></textarea>
      <p id="description-error" class="min-h-6 break-words text-accent" aria-live="polite">
        @if (editorForm.description().touched()) {
          @for (error of editorForm.description().errors(); track error) {
            <span class="block">{{ error.message }}</span>
          }
        }
      </p>

      <div class="flex flex-wrap gap-2">
        <button
          type="submit"
          [disabled]="editorForm().submitting()"
          class="min-h-11 min-w-0 max-w-full rounded-lg bg-accent px-4 py-2 font-medium text-page [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
        >
          Save task
        </button>
        <button
          type="button"
          [disabled]="editorForm().submitting()"
          (click)="discard()"
          class="min-h-11 min-w-0 max-w-full rounded-lg border border-line px-4 py-2 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
        >
          Discard edits
        </button>
      </div>
      <p id="save-status" class="min-h-6 break-words" role="status" aria-atomic="true">
        {{ status() }}
      </p>
    </form>
  `,
})
export class TaskEditor {
  readonly task = input.required<Task>();
  readonly saveOutcome = input.required<SaveOutcome>();
  readonly saved = output<TaskEdits>();
  readonly status = signal("");
  private readonly injector = inject(Injector);

  readonly draft = linkedSignal<Task, TaskDraft>({
    source: this.task,
    computation: (task, previous) => {
      if (previous?.source.id === task.id) {
        return previous.value;
      }

      return { title: task.title, description: task.description };
    },
  });

  readonly editorForm = form(this.draft, (path) => {
    validateStandardSchema(path, taskSchema);
    metadata(path.title, REQUIRED, () => true);
    readonly(path.title, { when: ({ stateOf }) => stateOf(path).submitting() });
    readonly(path.description, { when: ({ stateOf }) => stateOf(path).submitting() });
  });

  readonly showTitleErrors = computed(() => {
    const field = this.editorForm.title();
    if (field.touched()) {
      return true;
    }

    for (const error of field.errors()) {
      if (error.kind === "server") {
        return true;
      }
    }
    return false;
  });

  async save(event: SubmitEvent) {
    event.preventDefault();
    if (this.editorForm().submitting()) {
      return;
    }

    let confirmed: TaskDraft | undefined;
    this.status.set("");
    try {
      await submit(this.editorForm, {
        ignoreValidators: "none",
        onInvalid: () => {
          this.status.set("Check the fields below. Nothing was saved.");
        },
        action: async (fields) => {
          const payload = { ...this.draft() };
          const taskId = this.task().id;
          const outcome = this.saveOutcome();
          this.status.set("Saving… Editing is paused.");

          const result = await saveTaskDraft(payload, outcome);
          if (result.kind === "field-error") {
            this.status.set("Not saved. Correct the title, then save again.");
            return { kind: "server", message: result.message, fieldTree: fields.title };
          }

          this.saved.emit({ id: taskId, ...result.value });
          confirmed = result.value;
          this.status.set("Task saved. The accepted title has been trimmed.");
          return undefined;
        },
      });
    } catch (error: unknown) {
      if (!(error instanceof DemoNetworkError)) {
        throw error;
      }
      this.status.set("Not saved: simulated network failure. Your draft is kept. Try Save again.");
    } finally {
      afterNextRender(
        () => {
          if (confirmed !== undefined) {
            this.editorForm.title().focusBoundControl();
            this.editorForm().reset(confirmed);
            return;
          }

          const errors = this.editorForm().errorSummary();
          if (errors.length > 0) {
            errors[0].fieldTree().focusBoundControl();
            return;
          }
          this.editorForm.title().focusBoundControl();
        },
        { injector: this.injector },
      );
    }
  }

  discard() {
    if (this.editorForm().submitting()) {
      return;
    }

    const accepted = this.task();
    this.editorForm().reset({ title: accepted.title, description: accepted.description });
    this.status.set("Draft restored to the current accepted values.");
    this.editorForm.title().focusBoundControl();
  }
}
```

</details>

### Το page component {#the-page-component}

Το page component κρατά την αποθηκευμένη εργασία και το select του demo. Αυτά είναι τα κομμάτια που μετράνε εδώ:

```ts
export class TaskPage {
  readonly task = signal<Task>({
    id: 1,
    title: "Read the DOM article",
    description: "Note how a native form submits.",
    done: false,
  });
  readonly saveOutcome = signal<SaveOutcome>("success");

  setSaveOutcome(value: string) {
    if (value !== "success" && value !== "field-error" && value !== "network-error") {
      throw new Error("Unknown simulated save outcome.");
    }
    this.saveOutcome.set(value);
  }

  acceptEdits(edits: TaskEdits) {
    this.task.update((current) => {
      return { ...current, title: edits.title, description: edits.description };
    });
  }
}
```

Τι να προσέξεις:

- Το template χρησιμοποιεί τον editor ως `<task-editor [task]="task()" [saveOutcome]="saveOutcome()" (saved)="acceptEdits($event)" />`, οπότε η σελίδα μαθαίνει μόνο για επιβεβαιωμένες αποθηκεύσεις, ποτέ για μεμονωμένα πατήματα πλήκτρων.
- Το `acceptEdits` φτιάχνει ένα νέο αντικείμενο εργασίας από το τρέχον, οπότε τα `id` και `done` μένουν όπως ήταν.
- Ένα element `<select>` σου δίνει πάντα string. Το `setSaveOutcome` ελέγχει το string πριν το αποθηκεύσει ως `SaveOutcome`. Ένα type assertion όπως το `value as SaveOutcome` απλώς θα έκανε το TypeScript να σωπάσει. Το assertion δεν θα έλεγχε τίποτα.
- Όταν ξεκινά μια αποθήκευση, ο editor κρατά την τιμή που έχει ήδη επιλεγεί. Αν αλλάξεις το select όσο τρέχει η αποθήκευση, η νέα επιλογή επηρεάζει μόνο την επόμενη αποθήκευση.

<details>
<summary>Ολόκληρο το <code>task-page.ts</code></summary>

```ts
import { Component, signal } from "@angular/core";
import type { SaveOutcome } from "./demo-save";
import type { Task, TaskEdits } from "./task";
import { TaskEditor } from "./task-editor";

@Component({
  selector: "task-page",
  imports: [TaskEditor],
  template: `
    <main class="mx-auto max-w-2xl px-4 py-8">
      <h1 class="mb-6 text-3xl font-semibold [overflow-wrap:anywhere]">Task notes</h1>
      <section
        aria-labelledby="accepted-heading"
        class="mb-6 rounded-lg border border-line bg-surface p-4"
      >
        <h2 id="accepted-heading" class="mb-3 text-xl font-semibold [overflow-wrap:anywhere]">
          Accepted task
        </h2>
        <p id="accepted-title" class="font-medium [overflow-wrap:anywhere]">{{ task().title }}</p>
        <p id="accepted-description" class="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
          {{ task().description }}
        </p>
        @if (task().done) {
          <p class="mt-2 text-muted">Completed</p>
        } @else {
          <p class="mt-2 text-muted">Active</p>
        }
      </section>

      <label for="demo-outcome" class="mb-2 block font-medium">Next save result (demo only)</label>
      <select
        #outcomeSelect
        id="demo-outcome"
        aria-describedby="demo-help"
        [value]="saveOutcome()"
        (change)="setSaveOutcome(outcomeSelect.value)"
        class="mb-2 block min-h-11 w-full min-w-0 max-w-full rounded-lg border border-muted bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <option value="success">Success</option>
        <option value="field-error">Title rejection</option>
        <option value="network-error">Network failure</option>
      </select>
      <p id="demo-help" class="mb-6 text-muted">
        Simulates a 600 ms request. Nothing is sent or stored.
      </p>

      <section aria-labelledby="editor-heading">
        <h2 id="editor-heading" class="mb-4 text-xl font-semibold">Edit task {{ task().id }}</h2>
        <task-editor [task]="task()" [saveOutcome]="saveOutcome()" (saved)="acceptEdits($event)" />
      </section>
    </main>
  `,
})
export class TaskPage {
  readonly task = signal<Task>({
    id: 1,
    title: "Read the DOM article",
    description: "Note how a native form submits.",
    done: false,
  });
  readonly saveOutcome = signal<SaveOutcome>("success");

  setSaveOutcome(value: string) {
    if (value !== "success" && value !== "field-error" && value !== "network-error") {
      throw new Error("Unknown simulated save outcome.");
    }
    this.saveOutcome.set(value);
  }

  acceptEdits(edits: TaskEdits) {
    this.task.update((current) => {
      return { ...current, title: edits.title, description: edits.description };
    });
  }
}
```

</details>

Κάνε bootstrap την εφαρμογή στο `main.ts`:

```ts
import { bootstrapApplication } from "@angular/platform-browser";
import { TaskPage } from "./task-page";

bootstrapApplication(TaskPage);
```

Στη σελίδα HTML που φιλοξενεί την εφαρμογή, αντικατέστησε το προηγούμενο element της σελίδας με `<task-page></task-page>`. Κράτα αυτά:

- το αρχείο CSS από το άρθρο για τα styles
- το `data-theme="dark"` στο `<html>`
- το `class="bg-page font-sans text-foreground"` στο `<body>`

Η εφαρμογή αποτελείται από έξι αρχεία:

- `task.ts`
- `task-schema.ts`
- `demo-save.ts`
- `task-editor.ts`
- `task-page.ts`
- `main.ts`

Το `check-schema.ts` υπάρχει μόνο για να δοκιμάσεις το schema μόνο του.

## Το focus μετά από Save και Discard {#focus-after-saving-and-discarding}

Το [άρθρο για την προσβασιμότητα](/dump/blog/accessibility-in-practice/) καλύπτει αναλυτικά αυτά:

- τα labels
- το κείμενο βοήθειας
- τη σύνδεση των σφαλμάτων με τα πεδία
- τις live regions

Δύο πράγματα αφορούν ειδικά αυτόν τον editor: πού πηγαίνει το focus μετά από κάθε ενέργεια, και τι κάνει το κλείδωμα μόνο για ανάγνωση κατά την αποθήκευση.

**Focus.** Το `focusBoundControl()` μεταφέρει το focus του πληκτρολογίου στο πεδίο κειμένου που είναι συνδεδεμένο με ένα πεδίο της φόρμας. Ο editor το χρησιμοποιεί ώστε μετά από κάθε ενέργεια το focus να καταλήγει στο πεδίο που μάλλον χρειάζεται μετά ο χρήστης:

| Μετά από… | Το focus πηγαίνει |
| --- | --- |
| Ένα submit με κανόνες που αποτυγχάνουν | Στο πρώτο πεδίο με σφάλμα, από το `errorSummary()` |
| Μια απόρριψη του τίτλου | Στον τίτλο, που τώρα δείχνει το μήνυμα του server |
| Μια αποτυχία δικτύου | Στον τίτλο, ώστε το Enter να αποθηκεύει ξανά |
| Μια επιτυχημένη αποθήκευση | Στον τίτλο, έτοιμο για την επόμενη αλλαγή |
| Discard | Στον τίτλο |

Το `errorSummary()` απαριθμεί τα σφάλματα ενός πεδίου και όλων όσων περιέχει, με τη σειρά των πεδίων, οπότε το `errors[0]` ανήκει στο πρώτο πεδίο που χρειάζεται διόρθωση. Αυτός είναι ένας editor μέσα στη σελίδα, οπότε το focus μένει στην κανονική σειρά της σελίδας. Δεν υπάρχει dialog ούτε focus trap.

**Το κλείδωμα μόνο για ανάγνωση.** Όσο γίνεται η αποθήκευση, και τα δύο πεδία είναι μόνο για ανάγνωση. Ο χρήστης μπορεί ακόμα να τους δώσει focus, να επιλέξει κείμενο και να τα διαβάσει. Δεν μπορεί όμως να τα αλλάξει. Μια λεπτομέρεια μπορεί να σε εκπλήξει: στις Signal Forms, ένα πεδίο μόνο για ανάγνωση δεν μετράει στην κατάσταση του γονέα του. Έτσι, όσο τρέχει μια αποθήκευση, το `valid()` της φόρμας αγνοεί και τα δύο πεδία. Αυτό είναι εντάξει εδώ, γιατί ο editor έλεγξε την εγκυρότητα πριν ξεκινήσει η αποθήκευση. Ο editor δεν ξανακοιτάζει την εγκυρότητα μέχρι να τελειώσει η αποθήκευση.

## Δοκιμή του editor {#trying-the-editor}

Τρέξε την εφαρμογή και ακολούθησε αυτά τα βήματα. Το καθένα ελέγχει μία ιδέα από το άρθρο.

1. Άνοιξε τη σελίδα. Το draft ταιριάζει με την αποθηκευμένη εργασία. Δεν εμφανίζεται κανένα σφάλμα.
2. Γράψε έναν διαφορετικό τίτλο, και μετά ξαναγράψε τον αρχικό. Η πληκτρολόγηση δεν αλλάζει ποτέ την αποθηκευμένη εργασία. Ο τίτλος μένει dirty μέχρι ένα reset.
3. Σβήσε τον τίτλο, ή γράψε μόνο κενά, και πάτα Tab. Το σφάλμα εμφανίζεται. Μετά φόρτωσε ξανά τη σελίδα και σβήσε τον τίτλο χωρίς να φύγεις από το πεδίο. Πάτα Enter. Το σφάλμα εμφανίζεται και τίποτα δεν αποθηκεύεται.
4. Άφησε την περιγραφή κενή και αποθήκευσε έναν τίτλο με κενά και στις δύο άκρες. Έλεγξε ότι:
   - ο αποθηκευμένος τίτλος δεν έχει χαρακτήρες κενού στις άκρες
   - η περιγραφή μένει κενή
   - το draft γίνεται reset στις αποθηκευμένες τιμές, με τον τίτλο χωρίς χαρακτήρες κενού στις άκρες
5. Διάλεξε «Title rejection» και αποθήκευσε. Έλεγξε ότι:
   - το draft διατηρείται
   - η αποθηκευμένη εργασία δεν αλλάζει
   - ο τίτλος δείχνει το μήνυμα του server
   - αν πατήσεις ξανά Save με τον ίδιο τίτλο, δεν ξεκινά αποθήκευση, και το μήνυμα κατάστασης σου ζητά να ελέγξεις τα πεδία
   - αν αλλάξεις τον τίτλο, το μήνυμα εξαφανίζεται
6. Διάλεξε «Network failure» και αποθήκευσε. Έλεγξε ότι:
   - το μήνυμα κατάστασης προτείνει να ξαναδοκιμάσεις
   - ο τίτλος δεν δείχνει σφάλμα
   - αν πατήσεις ξανά Save με το ίδιο κείμενο, τρέχει νέα αποθήκευση
7. Έλεγξε ότι τίποτα δεν αλλάζει μέχρι να τελειώσει μια αποθήκευση που τρέχει, και ότι τρέχει μόνο μία αποθήκευση. Όσο τρέχει μια αποθήκευση, δοκίμασε:
   - να πληκτρολογήσεις
   - να πατήσεις Discard
   - να πατήσεις ξανά Save
8. Άλλαξε και τα δύο πεδία, και μετά πάτα Discard. Το draft γυρίζει στην τρέχουσα αποθηκευμένη εργασία, μαζί με όποιον τίτλο αποθηκεύτηκε στο βήμα 4.
9. Επανάλαβε μερικά βήματα μόνο με το πληκτρολόγιο:
   - Enter στον τίτλο για αποθήκευση
   - Tab και Shift+Tab για μετακίνηση
   - Space για να πατήσεις τα κουμπιά

## Περισσότερες περιπτώσεις για μεγαλύτερες φόρμες {#going-further}

Αυτές οι λεπτομέρειες δεν χωρούσαν στην κύρια διαδρομή, αλλά θα τις συναντήσεις σε μεγαλύτερες φόρμες.

- **Κανόνες που συγκρίνουν πεδία.** Μερικοί κανόνες εξαρτώνται από περισσότερα από ένα πεδία, όπως το «η περιγραφή είναι υποχρεωτική όταν η εργασία είναι σημειωμένη ως επείγουσα». Το schema μπορεί να τους εκφράσει με ένα refinement σε όλο το αντικείμενο που ονομάζει ένα πεδίο στο `path` του issue του. Μετά το `validateStandardSchema` δείχνει το σφάλμα σε αυτό το πεδίο.
- **Transforms στο schema.** Το Zod μπορεί να μετατρέπει τιμές, για παράδειγμα να αφαιρεί τους χαρακτήρες κενού από τις άκρες ενός string όσο το κάνει parse. Το `validateStandardSchema` διαβάζει μόνο τα issues από το schema και δεν γράφει ποτέ τη μετατρεμμένη τιμή πίσω στο draft. Γι' αυτό ο προσομοιωμένος server αφαιρεί τους χαρακτήρες κενού από τις άκρες του τίτλου στον δικό του κώδικα.
- **Reset και σφάλματα του server.** Το `reset(value)` καθαρίζει τα touched και dirty αλλά αφήνει στη θέση του ένα σφάλμα του server. Το σφάλμα του server εξαφανίζεται μόνο όταν αλλάξει η τιμή του πεδίου. Έτσι, αν το Discard επαναφέρει έναν τίτλο διαφορετικό από αυτόν που απορρίφθηκε, το σφάλμα φεύγει. Αν επαναφέρει τον ίδιο τίτλο που απορρίφθηκε, το σφάλμα μένει. Το `showTitleErrors` το κρατά ορατό, παρόλο που το touched είναι ξανά false.
- **`FormRoot`.** Οι Signal Forms έχουν επίσης ένα directive `FormRoot`. Όταν γράφεις `<form [formRoot]="editorForm">`, το directive προσθέτει το `novalidate` και καλεί το `preventDefault()`. Τρέχει επίσης το `submit` με επιλογές που περνάς στο `form()` όταν φτιάχνεις τη φόρμα. Αυτός ο editor χειρίζεται μόνος του το `submit`, ώστε όλη η αποθήκευση, μαζί με το focus, να φαίνεται σε μία μέθοδο. Χρησιμοποίησε μία προσέγγιση ανά φόρμα, ποτέ και τις δύο.

## Τελικός έλεγχος {#closing-check}

Η αρχή ζητούσε έναν editor που περιμένει πριν δείξει σφάλματα, αντέχει μια αποτυχημένη αποθήκευση και μπορεί να πετάξει τις αλλαγές. Το πετυχαίνει κρατώντας χωριστά το κείμενο, τους κανόνες, το ιστορικό της αλληλεπίδρασης και το αποτέλεσμα της αποθήκευσης. Η πληκτρολόγηση αλλάζει μόνο το draft, οπότε το Discard και οι αποτυχημένες αποθηκεύσεις αφήνουν ανέγγιχτη την αποθηκευμένη εργασία. Οι κανόνες ελέγχουν την τιμή συνέχεια, ενώ το touched αποφασίζει πότε βλέπει ο χρήστης το αποτέλεσμα. Και κάθε αποθήκευση τελειώνει με ένα ρητό αποτέλεσμα, οπότε μια απόρριψη, μια αποτυχία δικτύου και μια επιτυχία παίρνουν η καθεμία τη δική της απόκριση.

1. Ο τίτλος μιας νέας εργασίας είναι κενός και invalid, αλλά δεν φαίνεται κανένα σφάλμα. Γιατί, και τι κάνει το σφάλμα να εμφανιστεί;
2. Γιατί δουλεύει το Discard παρόλο που ο χρήστης πληκτρολογούσε για αρκετή ώρα, και γιατί το dirty μένει true αφού ξαναγράψει τον αρχικό τίτλο;
3. Ένας τίτλος περνά κάθε έλεγχο στον browser, αλλά η αποθήκευση αποτυγχάνει. Τι πρέπει να κρατήσει ο editor, και σε τι πρέπει να διαφέρει μια απόρριψη του τίτλου από μια αποτυχία δικτύου;

Έλεγξε το σκεπτικό σου:

- Το invalid περιγράφει την τιμή. Το touched περιγράφει τι έχει κάνει ο χρήστης. Ο κανόνας αποτυγχάνει αμέσως, αλλά ο editor δείχνει σφάλματα μόνο μόλις το πεδίο γίνει touched, κάτι που συμβαίνει όταν ο χρήστης φεύγει από το πεδίο ή πατά Save.
- Η πληκτρολόγηση αλλάζει μόνο το draft, οπότε η αποθηκευμένη εργασία είναι ακόμα εκεί για να αντιγραφεί πίσω στο draft. Το dirty καταγράφει ότι έγινε μια επεξεργασία, και μόνο ένα reset το καθαρίζει. Δεν συγκρίνει ποτέ τιμές.
- Την τελική απόφαση την παίρνει ο server, οπότε οι έλεγχοι στον client δεν μπορούν να υποσχεθούν επιτυχία. Ο editor κρατά το draft και στις δύο περιπτώσεις. Μια απόρριψη συνδέει το μήνυμα του server με τον τίτλο μέχρι να αλλάξει ο τίτλος. Μια αποτυχία δικτύου δείχνει ένα μήνυμα για όλη τη φόρμα και αφήνει τον χρήστη να ξαναδοκιμάσει με το ίδιο κείμενο.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Angular: επισκόπηση των Signal Forms](https://angular.dev/guide/forms/signals/overview)
- [Angular: μοντέλα φορμών και field trees](https://angular.dev/guide/forms/signals/models)
- [Angular: διαχείριση της κατάστασης των πεδίων](https://angular.dev/guide/forms/signals/field-state-management)
- [Angular: έλεγχος εγκυρότητας και ενσωμάτωση schemas](https://angular.dev/guide/forms/signals/validation)
- [Angular: υποβολή φόρμας](https://angular.dev/guide/forms/signals/form-submission)
- [Angular: metadata πεδίων](https://angular.dev/guide/forms/signals/field-metadata)
- [Zod: το API των schemas](https://zod.dev/api)
- [Standard Schema: κοινά interfaces](https://standardschema.dev/)
- [MDN: το element form](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/form)
- [MDN: έλεγχος εγκυρότητας φορμών στον client](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Form_validation)
- [WCAG: σύνδεση των σφαλμάτων εγκυρότητας και της μη έγκυρης κατάστασης](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA21)
