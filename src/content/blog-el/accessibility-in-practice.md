---
title: "Πώς κάνεις προσβάσιμη όλη την αλληλεπίδραση"
description: "Ακολούθησε μία εργασία από ένα κουμπί Edit με όνομα, μέσα από έναν modal editor και μηνύματα σφάλματος και κατάστασης, ως ένα λογικό σημείο για το focus μετά από κάθε ενέργεια."
pubDate: "2026-10-06T10:00:00Z"
updatedDate: "2026-11-24"
tags:
  - accessibility
  - angular
audience:
  - frontend
---

Κάποιος χρησιμοποιεί τη λίστα εργασιών μόνο με πληκτρολόγιο και screen reader. Πατά Tab και φτάνει σε ένα κουμπί. Ο screen reader, ρυθμισμένος στα αγγλικά, λέει «button», αλλά όχι τι κάνει. Το πατά παρ' όλα αυτά. Ανοίγει ένας editor. Το focus όμως μένει στη λίστα πίσω από τον editor. Διαγράφει την εργασία από τον editor. Το κουμπί από το οποίο ξεκίνησε εξαφανίζεται. Το focus πέφτει πίσω στην αρχή της σελίδας. Κάθε screenshot αυτής της διεπαφής φαίνεται μια χαρά. Για τον χρήστη, όμως, η αλληλεπίδραση απέτυχε.

Γι' αυτό αυτό το άρθρο ελέγχει ένα πράγμα: μπορεί κάποιος να φτάσει ως το τέλος μιας εργασίας, από το να βρει το σωστό control μέχρι να ξέρει πού κατέληξε; Το άρθρο φτιάχνει τρεις από τις ενέργειες της λίστας εργασιών:

- επεξεργασία τίτλου
- διαγραφή εργασίας
- ολοκλήρωση εργασίας

Το άρθρο ελέγχει κάθε βήμα στην πορεία.

Θα χρειαστείς το [άρθρο για τη σύνθεση components](/dump/blog/angular-component-composition/) για τα `input()` και `output()` της Angular, και για το πώς η σελίδα και ο editor της εργασίας μοιράζονται τα δεδομένα της εργασίας. Τα παραδείγματα χρησιμοποιούν Angular 22.2.1 και το [στήσιμο Tailwind 4 και τη σκούρα και ανοιχτή παλέτα του άρθρου για το styling](/dump/blog/frontend-evolution-styling/#define-the-shared-palette-once). Μπορείς να προσπεράσεις τα μεγάλα strings `class="…"`, επειδή ελέγχουν μόνο την εμφάνιση. Η ενότητα [Αντίθεση, μέγεθος στόχων και zoom](#contrast-target-size-and-zoom) εξηγεί τα λίγα που μετράνε εδώ.

## Περιεχόμενα {#contents}

1. [Τι παίρνει ένας screen reader από τη σελίδα](#what-a-screen-reader-gets-from-the-page)
2. [Χρησιμοποίησε το native element που ταιριάζει στη δουλειά](#use-the-native-element-for-the-job)
3. [Χρήση της σελίδας μόνο με πληκτρολόγιο](#using-the-page-with-only-a-keyboard)
4. [Πού πηγαίνει το focus μετά από κάθε ενέργεια](#where-focus-goes-after-each-action)
5. [Κείμενο βοήθειας, σφάλματα και μηνύματα κατάστασης](#help-text-errors-and-status-messages)
6. [Επεξεργασία μιας εργασίας σε modal dialog](#edit-a-task-in-a-modal-dialog)
7. [Αντίθεση, μέγεθος στόχων και zoom](#contrast-target-size-and-zoom)
8. [Συναρμολόγηση της σελίδας](#put-the-page-together)
9. [Δοκίμασε όλες τις ενέργειες με το πληκτρολόγιο](#walk-the-whole-task-with-a-keyboard)

## Τι παίρνει ένας screen reader από τη σελίδα {#what-a-screen-reader-gets-from-the-page}

Φαντάσου ένα κουμπί σχεδιασμένο σαν μολύβι. Ένας άνθρωπος που βλέπει, βλέπει το σχέδιο και μαντεύει «επεξεργασία αυτής της εργασίας». Ένας screen reader δεν μπορεί να δει το σχέδιο, οπότε αυτή η εικασία δεν φτάνει ποτέ στον χρήστη του.

Ένας screen reader είναι ένα είδος **υποστηρικτικής τεχνολογίας** (assistive technology): λογισμικό ή υλικό που επιτρέπει στους ανθρώπους να χρησιμοποιούν έναν υπολογιστή με τρόπους άλλους από το να κοιτάζουν την οθόνη και να χρησιμοποιούν ποντίκι. Το λογισμικό φωνητικού ελέγχου είναι ένα άλλο είδος, που επιτρέπει σε κάποιον να πει «κάνε κλικ στο Edit». Οι συσκευές switch είναι ένα τρίτο, που επιτρέπουν σε κάποιον να χειρίζεται τα πάντα με ένα ή δύο κουμπιά.

Αυτά τα προγράμματα δεν διαβάζουν pixels ή HTML. Κάνουν στο λειτουργικό σύστημα ερωτήσεις όπως:

- «τι υπάρχει στην οθόνη;»
- «τι έχει το focus;»
- «πώς λέγεται αυτό το πράγμα;»

Η διεπαφή του λειτουργικού συστήματος που απαντά σε αυτές τις ερωτήσεις είναι ένα **accessibility API**. Για μια ιστοσελίδα, τις απαντήσεις τις δίνει ο browser. Τις φτιάχνει από το **accessibility tree**: μια απλοποιημένη εκδοχή του DOM. Το δέντρο κρατά τα χρήσιμα κομμάτια, όπως κουμπιά, επικεφαλίδες, κείμενο και πεδία φόρμας. Το δέντρο αφήνει έξω elements που υπάρχουν μόνο για τη διάταξη.

Άρα η ίδια σελίδα υπάρχει σε τρεις μορφές:

- Η **οπτική διεπαφή** είναι ό,τι ζωγραφίζει ο browser: κείμενο, χρώματα, θέσεις και σχήματα.
- Το **DOM** είναι η ζωντανή δομή από elements και κείμενο με την οποία δουλεύουν η JavaScript και η Angular.
- Το **accessibility tree** είναι ό,τι παίρνει η υποστηρικτική τεχνολογία, μέσω του accessibility API.

Για κάθε control σε αυτό το δέντρο, τρεις ιδιότητες μετράνε περισσότερο:

| Ιδιότητα        | Η ερώτηση που απαντά           | Παράδειγμα από τις εργασίες     |
| --------------- | ------------------------------ | ------------------------------- |
| Ρόλος (role)    | Τι είδους πράγμα είναι αυτό;   | Κουμπί, checkbox ή πεδίο κειμένου |
| Accessible name | Ποιο πράγμα ή ποια ενέργεια είναι; | «Edit Read the DOM article»  |
| Κατάσταση (state) | Σε ποια κατάσταση βρίσκεται τώρα; | Checkbox τσεκαρισμένο· input μη έγκυρο |

### Πώς προκύπτει το accessible name {#accessible-names}

Το **accessible name** είναι η ετικέτα που υπολογίζει ο browser για ένα element. Ένας screen reader το διαβάζει φωναχτά. Το λογισμικό φωνητικού ελέγχου το περιμένει να ακούσει. Το κείμενο ενός κουμπιού γίνεται συνήθως το όνομά του. Ένα `<label>` συνδεδεμένο με ένα πεδίο κειμένου γίνεται το όνομα εκείνου του πεδίου.

Όταν δεν υπάρχει κατάλληλο κείμενο, το ARIA μπορεί να δώσει ένα. Το **ARIA** (Accessible Rich Internet Applications) είναι ένα σύνολο από attributes του HTML, που τα περισσότερα ξεκινούν με `aria-`, και αλλάζουν τι αναφέρει το accessibility tree για ένα element. Δεν αλλάζουν το πώς φαίνεται ή συμπεριφέρεται το element. Δύο από αυτά ορίζουν το όνομα:

| Attribute         | Από πού έρχεται το όνομα                           |
| ----------------- | -------------------------------------------------- |
| `aria-label`      | Από κείμενο γραμμένο κατευθείαν στο attribute      |
| `aria-labelledby` | Από το κείμενο άλλων elements, που τα δείχνεις με τα IDs τους |

Για παράδειγμα, αυτό το dialog παίρνει το όνομά του από την επικεφαλίδα του:

```html
<dialog aria-labelledby="example-heading">
  <h2 id="example-heading">Edit task title</h2>
  <!-- Editor controls would go here. -->
</dialog>
```

Ένας screen reader ανακοινώνει το dialog ως «Edit task title, dialog». Το `aria-label="Edit task title"` θα του έδινε το ίδιο όνομα. Τότε όμως η επικεφαλίδα και το attribute είναι δύο αντίγραφα του ίδιου κειμένου, που μπορεί να ξεσυγχρονιστούν. Όταν ορατό κείμενο λέει ήδη το σωστό, δείξε σε αυτό με το `aria-labelledby`. Για πεδία φόρμας, χρησιμοποίησε ένα native `<label>`.

Το πώς εκφωνείται ένα όνομα εξαρτάται από τον screen reader και τις ρυθμίσεις του. Το όνομα είναι η πληροφορία. Η ακριβής πρόταση δεν εξαρτάται από σένα.

Ένα κουμπί που έχει μόνο εικονίδιο και δεν έχει όνομα ανακοινώνεται σκέτο ως «button». Το εικονίδιο φαίνεται προφανές στην οθόνη. Ο browser όμως δεν έχει τρόπο να μετατρέψει ένα σχέδιο σε όνομα. Αν δώσεις όνομα στο κουμπί, διορθώνεις αυτό το ένα πρόβλημα. Το υπόλοιπο άρθρο καλύπτει τι πρέπει ακόμα να ελεγχθεί:

- το πληκτρολόγιο
- η ανατροφοδότηση
- το focus

## Χρησιμοποίησε το native element που ταιριάζει στη δουλειά {#use-the-native-element-for-the-job}

Διάλεξε το element του HTML που ταιριάζει με αυτό που κάνει το control:

- Ένα `<button>` εκτελεί μια ενέργεια.
- Ένα `<a href="…">` πηγαίνει σε άλλη τοποθεσία.
- Ένα `<input type="checkbox">` είναι μια επιλογή, τσεκαρισμένη ή όχι.
- Ένα `<label>` δίνει όνομα στο control του. Ένα κλικ στο label ενεργοποιεί επίσης το control.

Αυτά τα elements έρχονται με συμπεριφορά, όχι μόνο με ρόλο. Σε ένα κουμπί φτάνεις με Tab και το πατάς με Enter ή Space. Ένα checkbox αναφέρει αν είναι τσεκαρισμένο. Ένα link μπορεί να ανοίξει σε νέα καρτέλα.

Ένα `<div>` που δέχεται κλικ δεν παίρνει τίποτα από αυτά. Το `role="button"` κάνει το accessibility tree να το λέει κουμπί. Στο `<div>` όμως εξακολουθείς να μη φτάνεις με Tab. Το Enter και το Space εξακολουθούν να μην κάνουν τίποτα. Το [άρθρο για το HTML και τα events](/dump/blog/html-dom-and-events/) δείχνει πώς δουλεύουν αυτές οι native συμπεριφορές.

### Ξεκίνα με ορατά labels {#start-with-visible-labels}

Δώσε σε κάθε πεδίο ένα ορατό label, συνδεδεμένο με τιμές `for` και `id` που ταιριάζουν:

```html
<label for="task-title">Task title</label>
<input id="task-title" name="title" type="text" required />
<button type="submit">Add task</button>
```

Ένα placeholder δεν μπορεί να αντικαταστήσει το label. Εξαφανίζεται μόλις κάποιος αρχίσει να πληκτρολογεί, οπότε θα έπρεπε να θυμάται τι έγραφε.

### Δώσε στις επαναλαμβανόμενες ενέργειες όνομα με βάση την εργασία τους {#name-repeated-actions-after-their-task}

Κάθε γραμμή έχει ένα κουμπί Edit. Αν το καθένα λέγεται μόνο «Edit», ένας χρήστης screen reader που περνά από τα κουμπιά ακούει «Edit, button» ξανά και ξανά. Τίποτα δεν του λέει ποια εργασία επεξεργάζεται το καθένα. Γι' αυτό το Angular template της σελίδας δίνει σε κάθε κουμπί ένα όνομα που περιλαμβάνει την εργασία:

```html
<button type="button" [attr.aria-label]="'Edit ' + task.title">Edit</button>
```

Το κουμπί δείχνει ακόμα «Edit». Το accessible name του όμως είναι «Edit Read the DOM article». Το όνομα ξεκινά σκόπιμα με την ορατή λέξη. Κάποιος που χρησιμοποιεί φωνητικό έλεγχο λέει αυτό που βλέπει: «κάνε κλικ στο Edit». Αυτό δουλεύει μόνο αν το ορατό κείμενο είναι μέρος του ονόματος.

Αν προσθέσεις ένα εικονίδιο δίπλα στο κείμενο, σημάδεψε ένα καθαρά διακοσμητικό SVG με `aria-hidden="true"`, ώστε να μην προσθέτει τίποτα στο όνομα. Αν το εικονίδιο είναι το μόνο πράγμα μέσα στο κουμπί, το κουμπί χρειάζεται ένα `aria-label`.

### Και η δομή είναι πληροφορία {#structure-is-information-too}

Τρία είδη elements περιγράφουν πώς είναι οργανωμένη η σελίδα:

- οι επικεφαλίδες, όπως τα `<h1>` και `<h2>`
- οι λίστες, όπως το `<ul>`
- τα landmarks, όπως το `<main>`

Οι χρήστες screen reader πηδούν ανάμεσα σε επικεφαλίδες και landmarks με τον τρόπο που οι άνθρωποι που βλέπουν σαρώνουν τη σελίδα με το μάτι. Γι' αυτό χρησιμοποίησε αυτά τα πραγματικά elements αντί για elements `<div>` με styling.

Χρησιμοποίησε το ARIA μόνο για πράγματα που το HTML δεν μπορεί ήδη να πει. Ένα `<span role="checkbox" aria-checked="true">` αναφέρεται ως τσεκαρισμένο checkbox. Αυτό όμως είναι το μόνο που κάνει το ARIA. Το ARIA δεν προσθέτει συμπεριφορά, και αυτό αφήνει τρία κενά:

- Στο span δεν φτάνεις με Tab.
- Το πάτημα του Space δεν το αλλάζει.
- Το `aria-checked` μένει `"true"` εκτός αν το αλλάξει ο κώδικάς σου.

Ένα πραγματικό `<input type="checkbox">` χειρίζεται το πληκτρολόγιο και αναφέρει μόνο του αν είναι τσεκαρισμένο. Η ενημέρωση της εγγραφής της εργασίας είναι ακόμα δουλειά του κώδικά σου, και αυτό κάνει ο handler `(change)` πιο κάτω σε αυτό το άρθρο.

## Χρήση της σελίδας μόνο με πληκτρολόγιο {#using-the-page-with-only-a-keyboard}

Το **focus** του πληκτρολογίου σημαδεύει το ένα element που δέχεται τα πατήματα πλήκτρων. Το focus είναι ξεχωριστό από την ολοκλήρωση ή την επιλογή μιας εργασίας. Ένα checkbox μπορεί να έχει το focus είτε είναι τσεκαρισμένο είτε όχι. Στη JavaScript, το `document.activeElement` είναι το element που έχει το focus αυτή τη στιγμή.

Τα native controls δουλεύουν ήδη με το πληκτρολόγιο:

| Control    | Αλληλεπίδραση με το πληκτρολόγιο                                        |
| ---------- | ----------------------------------------------------------------------- |
| Κουμπί     | Φτάνεις με Tab· το πατάς με Enter ή Space                               |
| Checkbox   | Φτάνεις με Tab· το αλλάζεις με Space                                    |
| Πεδίο κειμένου | Πληκτρολογείς· μέσα σε φόρμα, το Enter μπορεί να την υποβάλει       |
| Select     | Αλλάζεις την επιλογή με τα βελάκια· το ακριβές popup διαφέρει ανά πλατφόρμα |

Το Tab κινείται προς τα εμπρός στα controls της σελίδας με τη σειρά. Το Shift+Tab κινείται προς τα πίσω. Τα native controls είναι σε αυτή τη σειρά χωρίς κανένα επιπλέον attribute.

Το attribute `tabindex` την αλλάζει:

- Το `tabindex="0"` προσθέτει στη σειρά του Tab ένα element που κανονικά δεν παίρνει focus, στη θέση του μέσα στο έγγραφο.
- Το `tabindex="-1"` κρατά ένα element έξω από τη σειρά του Tab, αλλά αφήνει τον κώδικα να καλέσει το `focus()` πάνω του. Αυτό είναι χρήσιμο για μια επικεφαλίδα όπου θέλεις να μεταφέρεις το focus.
- Μια θετική τιμή τραβά το element μπροστά από όλα τα άλλα στη σειρά του Tab. Απόφυγέ την, γιατί κάνει τη σειρά να πηδά από σημείο σε σημείο. Η διόρθωση της σειράς στο HTML είναι σχεδόν πάντα η πραγματική λύση.

Ένα `<div>` που παίρνει focus με `tabindex="0"` εξακολουθεί να μην είναι κουμπί. Το Enter και το Space δεν κάνουν τίποτα μέχρι να γράψεις κι αυτόν τον κώδικα. Τα custom widgets, όπως τα menus και τα grids, έχουν καθιερωμένα μοτίβα πληκτρολογίου, που τα περιγράφει ο [ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/). Ακολούθησέ τα αντί να εφευρίσκεις δικά σου πλήκτρα.

Μερικοί ακόμα κανόνες κρατούν προβλέψιμη τη χρήση του πληκτρολογίου:

- Κράτα τη σειρά στο HTML ίδια με τη σειρά που εμφανίζονται τα πράγματα στην οθόνη. Αν η CSS μετακινεί οπτικά τα controls, το Tab ακολουθεί ακόμα το HTML.
- Δείξε πού είναι το focus. Τα παραδείγματα χρησιμοποιούν κλάσεις `focus-visible:outline-*` για ένα καθαρό περίγραμμα.
- Μη βάζεις ποτέ μια ενέργεια μόνο πίσω από το hover του ποντικιού. Οι χρήστες πληκτρολογίου δεν μπορούν να κάνουν hover.

Οι ρυθμίσεις του browser και του λειτουργικού συστήματος μπορούν να αλλάξουν ποια controls επισκέπτεται το Tab, οπότε κάνε δοκιμές με τους browsers και τις ρυθμίσεις που υποστηρίζεις. Μην προσπαθήσεις να το αντισταθμίσεις με θετικές τιμές `tabindex`.

## Πού πηγαίνει το focus μετά από κάθε ενέργεια {#where-focus-goes-after-each-action}

Όταν μια ενέργεια αφαιρεί ή καλύπτει το element που έχει το focus, ο browser δεν αποφασίζει πού πρέπει να συνεχίσει ο χρήστης. Αν δεν αποφασίσει ούτε ο κώδικάς σου, το focus μπορεί να καταλήξει στο `<body>`. Ένας χρήστης πληκτρολογίου πρέπει τότε να πατά ξανά Tab από την κορυφή της σελίδας. Γι' αυτό αποφάσισε έναν προορισμό για κάθε ενέργεια:

```text
Edit button → title field inside the modal editor
Save, Cancel, or Escape → the Edit button that opened it
Delete edited task → filter control, because that Edit button is removed
Complete a task hidden by the current filter → filter control
```

Το φίλτρο είναι καλός προορισμός εδώ επειδή δεν φεύγει ποτέ. Επιτρέπει επίσης σε κάποιον να δείξει περισσότερες εργασίες. Μια άλλη διεπαφή θα μπορούσε λογικά να διαλέξει την επόμενη γραμμή, ή ένα κουμπί Add.

Ένα κλικ στο Edit ανοίγει τον editor του τίτλου σε ένα modal dialog, που το φτιάχνει η [ενότητα για το dialog](#edit-a-task-in-a-modal-dialog). Ο browser χειρίζεται ήδη τις δύο πρώτες γραμμές του πίνακα για ένα modal dialog. Όταν ανοίγει το dialog, ο browser μεταφέρει το focus μέσα του. Όταν κλείνει το dialog, ο browser μεταφέρει το focus πίσω στο element που το είχε πριν ανοίξει. Το component της σελίδας, το `TaskPage`, χειρίζεται τα υπόλοιπα. Αυτές είναι οι τρεις μέθοδοί του που μετακινούν το focus. Η [πλήρης σελίδα](#put-the-page-together) έρχεται αργότερα.

Πρώτα, η έναρξη μιας επεξεργασίας:

```ts
startEditing(id: number, opener: HTMLButtonElement) {
  opener.focus();
  this.editingId.set(id);
}
```

Η σελίδα δίνει focus στο κουμπί Edit πριν δημιουργήσει τον editor, επειδή το κουμπί που έχει το focus όταν ανοίγει το dialog είναι εκεί όπου ο browser στέλνει πίσω το focus. Ένα κλικ σε κουμπί συνήθως του δίνει focus, αλλά όχι σε κάθε browser. Ο Safari, για παράδειγμα, δεν δίνει focus σε ένα κουμπί όταν κάνεις κλικ πάνω του. Χωρίς αυτή τη γραμμή, ένας χρήστης του Safari που πάτησε Edit θα κατέληγε κάπου αλλού μετά το Cancel. Στο Save, η κλήση `close()` του editor επιστρέφει το focus στο κουμπί Edit πριν η σελίδα ενημερώσει τον τίτλο. Οι γραμμές παρακολουθούνται με το `task.id`, οπότε η Angular κρατά την ίδια γραμμή και το ίδιο κουμπί όταν αλλάζει ο τίτλος. Γι' αυτό το focus που επιστρέφει έχει κάπου να μείνει.

Μετά, η ολοκλήρωση μιας εργασίας:

```ts
setDone(task: Task, done: boolean, filterSelect: HTMLSelectElement) {
  const updated = this.tasks().map((current) => {
    if (current.id === task.id) {
      return { ...current, done };
    }
    return current;
  });
  this.tasks.set(updated);

  const hiddenByActiveFilter = this.filter() === "active" && done;
  const hiddenByCompletedFilter = this.filter() === "completed" && !done;
  if (hiddenByActiveFilter || hiddenByCompletedFilter) {
    filterSelect.focus();
  }
  this.status.set(`Completion updated. Remaining tasks: ${this.remaining()}.`);
}
```

Το focus μετακινείται μόνο όταν το τρέχον φίλτρο ετοιμάζεται να αφαιρέσει τη γραμμή, και μαζί της το checkbox που έχει το focus. Με το φίλτρο All, το checkbox μένει, οπότε και το focus μένει πάνω του.

Τέλος, η διαγραφή μιας εργασίας:

```ts
removeTask(task: Task, filterSelect: HTMLSelectElement) {
  const kept = this.tasks().filter((current) => current.id !== task.id);
  this.tasks.set(kept);
  if (this.editingId() === task.id) {
    this.editingId.set(undefined);
  }
  filterSelect.focus();
  this.status.set(`Deleted "${task.title}". Remaining tasks: ${this.remaining()}.`);
}
```

Η διαγραφή αφαιρεί πάντα τη γραμμή, οπότε το focus μετακινείται πάντα στο φίλτρο. Το focus μετακινείται πριν η Angular ενημερώσει τη σελίδα και αφαιρέσει τη γραμμή, οπότε δεν προσγειώνεται ποτέ σε element που ετοιμάζεται να εξαφανιστεί. Η ίδια μέθοδος τρέχει για το κουμπί Delete στη γραμμή και για το κουμπί Delete στον editor.

Όλα τα υπόλοιπα αφήνουν το focus όπου είναι. Η αλλαγή του φίλτρου κρατά το focus στο select. Η ενημέρωση του count ή ενός μηνύματος κατάστασης δεν το μετακινεί ποτέ.

## Κείμενο βοήθειας, σφάλματα και μηνύματα κατάστασης {#help-text-errors-and-status-messages}

Ο χρήστης πρέπει να καταλαβαίνει ότι η εργασία ολοκληρώθηκε ακόμα κι αν δεν βλέπει τη γραμμή που διαγράφει τον τίτλο. Η τσεκαρισμένη κατάσταση του checkbox το λέει στο accessibility tree. Η σελίδα δείχνει επίσης τη λέξη «Completed» ή «Active» ως κείμενο σε κάθε γραμμή, ώστε να μη βασίζεται μόνο στο χρώμα ή στη γραμμή που διαγράφει τον τίτλο.

### Σύνδεσε τη βοήθεια και τα σφάλματα με το πεδίο {#connect-help-and-errors-to-the-field}

Το όνομα ενός πεδίου λέει τι είναι. Μερικές φορές χρειάζεται επίσης οδηγίες, ή ένα μήνυμα σφάλματος μετά από μια αποθήκευση που απέτυχε. Αυτό το επιπλέον κείμενο είναι το **accessible description** του πεδίου. Οι screen readers συνήθως το διαβάζουν μετά το όνομα και τον ρόλο, για παράδειγμα «Task title (required), edit text, Enter a title for the task.»

Το `aria-describedby` φτιάχνει την περιγραφή από άλλα elements, που τα παραθέτεις με τα IDs τους χωρισμένα με κενά. Αυτό είναι ένα πεδίο μετά από μια υποβολή που απέτυχε:

```html
<label for="example-title">Task title (required)</label>
<p id="example-title-hint">Enter a title for the task.</p>
<input
  id="example-title"
  name="title"
  type="text"
  required
  aria-invalid="true"
  aria-describedby="example-title-hint example-title-error"
/>
<p id="example-title-error" aria-live="polite">Enter a task title, not just spaces.</p>
```

Τι να προσέξεις:

- Το όνομα, «Task title (required)», έρχεται από το label. Η περιγραφή συνδυάζει την υπόδειξη και το μήνυμα σφάλματος, με τη σειρά που παρατίθενται τα IDs.
- Το `aria-invalid="true"` λέει στον screen reader ότι η τιμή απέτυχε στο validation. Το attribute δεν λέει τι πήγε στραβά. Αυτό το κάνει το μήνυμα σφάλματος.
- Δεν αρκεί να βάλεις το σφάλμα δίπλα στο πεδίο. Αν το `aria-describedby` του πεδίου δεν περιλαμβάνει το ID του σφάλματος, ένας screen reader δεν συνδέει τα δύο.
- Κράτα το ID της υπόδειξης όταν προσθέτεις το ID του σφάλματος. Αν μια υλοποίηση δημιουργεί την παράγραφο του σφάλματος μόνο όταν υπάρχει σφάλμα, πρέπει επίσης να προσθέτει και να αφαιρεί αυτό το ID.

Μια περιγραφή διαβάζεται όταν κάποιος μετακινείται στο πεδίο. Δεν διαβάζεται απαραίτητα όταν αλλάζει ενώ ο χρήστης είναι ήδη εκεί. Γι' αυτό υπάρχει το `aria-live="polite"` στην παράγραφο του σφάλματος: ζητά από τον screen reader να διαβάσει το νέο κείμενο όταν εμφανιστεί.

Στα παραδείγματα, μια υποβολή που αποτυγχάνει:

- δείχνει το σφάλμα
- ορίζει το `aria-invalid`
- βάζει το focus στο πεδίο

Η πληκτρολόγηση καθαρίζει ξανά το σφάλμα και το `aria-invalid`. Μη σημαδεύεις ως μη έγκυρο ένα πεδίο που ο χρήστης δεν έχει πειράξει, πριν προσπαθήσει να υποβάλει τη φόρμα.

Οι φόρμες χρησιμοποιούν `novalidate`, που απενεργοποιεί τα αυτόματα μπαλονάκια validation του browser, ώστε τα παραδείγματα να δείχνουν το δικό τους κείμενο σφάλματος κάτω από το πεδίο. Το `required` μένει, οπότε το πεδίο αναφέρει ακόμα ότι είναι υποχρεωτικό. Ο κώδικας της υποβολής απορρίπτει επίσης τίτλους που αποτελούνται μόνο από κενά. Το [άρθρο για τις φόρμες](/dump/blog/forms-and-validation/) εξηγεί το validation αναλυτικά.

### Μηνύματα κατάστασης χωρίς μετακίνηση του focus {#status-messages-without-moving-focus}

Μετά από μια επιτυχημένη αποθήκευση, το «Task title saved.» εμφανίζεται σε ένα **live region**: ένα element του οποίου το κείμενο, όταν αλλάζει, το διαβάζει ένας screen reader χωρίς να χρειάζεται ο χρήστης να μετακινηθεί εκεί.

Η σελίδα χρησιμοποιεί `role="status"` για το live region της. Αυτός ο ρόλος είναι **polite**: ο screen reader περιμένει μέχρι να τελειώσει ό,τι διαβάζει εκείνη τη στιγμή. Όταν το κείμενο κατάστασης αλλάζει από «Completion updated. Remaining tasks: 2.» σε «Completion updated. Remaining tasks: 1.», άλλαξε μόνο ο αριθμός. Το `aria-atomic="true"` λέει στον screen reader να ξαναδιαβάσει όλο το μήνυμα αντί για σκέτο «1». Το `role="status"` το υπονοεί ήδη αυτό. Η σελίδα ορίζει όμως ρητά το `aria-atomic` έτσι κι αλλιώς.

Για ένα μήνυμα που θέλει αμέσως προσοχή, υπάρχει το `role="alert"`, που διακόπτει. Κράτα το για επείγοντα προβλήματα, όχι για counts ή επιτυχίες. Τα σφάλματα του τίτλου χρησιμοποιούν κι αυτά polite ανακοινώσεις. Ακολουθούν την υποβολή που έκανε ο ίδιος ο χρήστης, οπότε δεν υπάρχει τίποτα να διακοπεί.

Η σελίδα έχει ένα status region. Τα μηνύματά του περιλαμβάνουν το count των εργασιών που απομένουν όταν άλλαξε το count. Αν όλη η λίστα εργασιών ήταν live region, θα διαβαζόταν κάθε γραμμή που αλλάζει. Ένα δεύτερο live region πάνω στο count θα ανακοίνωνε την ίδια αλλαγή δύο φορές.

Οι screen readers και οι browsers διαφέρουν στο πότε και πώς διαβάζουν τα live regions. Η επανάληψη ίδιου κειμένου μπορεί να μην ανακοινωθεί ξανά. Κράτα το region στη σελίδα από την αρχή και άλλαζε μόνο το κείμενό του. Μετά άκου τι ανακοινώνεται πραγματικά πριν προσθέσεις κάτι πιο περίπλοκο.

## Επεξεργασία μιας εργασίας σε modal dialog {#edit-a-task-in-a-modal-dialog}

Στο άρθρο για τη σύνθεση, ο editor ήταν μέρος της σελίδας. Μπορούσες να συνεχίσεις να αλλάζεις το φίλτρο όσο ήταν ανοιχτός. Αυτός είναι ένας **non-modal** editor. Αυτός εδώ είναι **modal**: όσο είναι ανοιχτός, η υπόλοιπη σελίδα δεν μπορεί να χρησιμοποιηθεί μέχρι να κλείσει. Ο modal editor δείχνει καθαρά το focus να μπαίνει στον editor και να βγαίνει από αυτόν. Δεν είναι όμως αυτόματα καλύτερος. Ένας editor μέσα στη σελίδα είναι επίσης μια καλή επιλογή.

### Τι σου δίνει το showModal() {#what-showmodal-gives-you}

Η κλήση του `showModal()` σε ένα element `<dialog>` που βρίσκεται στη σελίδα κάνει τρία πράγματα:

- Ζωγραφίζει το dialog πάνω από όλα τα άλλα, σε ένα επίπεδο που το διαχειρίζεται ο browser και λέγεται **top layer**.
- Κάνει το υπόλοιπο έγγραφο **inert**: τίποτα πίσω από το dialog δεν μπορεί να δεχτεί κλικ, να πάρει focus ή να βρεθεί στο accessibility tree. Το Tab και το Shift+Tab μένουν μέσα στο dialog και στα controls του ίδιου του browser.
- Μεταφέρει το focus μέσα στο dialog. Αν ένα element μέσα του έχει το attribute `autofocus`, εκείνο το element παίρνει το focus. Ένας σύντομος editor τίτλου πρέπει να ξεκινά από το πεδίο του τίτλου. Ένα μεγάλο dialog μπορεί να ξεκινά από την επικεφαλίδα του, ώστε να μην παραλείπεται η εισαγωγή.

Όταν κλείνει το dialog, ο browser βάζει το focus πίσω στο element που το είχε όταν έτρεξε το `showModal()`.

Το πάτημα του Escape κλείνει επίσης ένα modal dialog. Πριν το κλείσει, ο browser πυροδοτεί ένα event `cancel` στο dialog. Η κλήση του `event.preventDefault()` μέσα στον handler αυτού του event εμποδίζει τον browser να κλείσει αυτόματα το dialog. Έτσι ο editor μπορεί να χειριστεί το Escape με τον ίδιο κώδικα που χρησιμοποιεί για το κουμπί Cancel. Αυτός ο κώδικας κλείνει το dialog και λέει επίσης στη σελίδα ότι η επεξεργασία τελείωσε.

Το `show()` και το attribute `open` εμφανίζουν επίσης ένα dialog, αλλά ως non-modal. Η σελίδα από πίσω μένει χρησιμοποιήσιμη και τίποτα δεν γίνεται inert. Μόνο το `showModal()` κάνει όλα τα παραπάνω. Και το attribute `aria-modal="true"` λέει μόνο στο accessibility tree ότι ένα dialog είναι modal. Το attribute δεν κάνει τίποτα inert ούτε μετακινεί το focus. Το `showModal()` αναφέρει ήδη το dialog ως modal, οπότε ο editor δεν χρειάζεται `role="dialog"` ή `aria-modal`.

Το `showModal()` χειρίζεται το inert φόντο και την επιστροφή του focus. Εσύ πρέπει ακόμα:

- να δώσεις όνομα στο dialog
- να διαλέξεις ποιο control παίρνει πρώτο το focus
- να δώσεις στο dialog ένα ορατό κουμπί Cancel
- να το δοκιμάσεις με screen reader

### Το component του editor {#the-editor-component}

Ο editor χρησιμοποιεί το ίδιο interface `Task` με τα προηγούμενα άρθρα, στο `task.ts`:

```ts
export interface Task {
  id: number;
  title: string;
  done: boolean;
}
```

Ο editor μπαίνει στο `task-editor.ts`. Κρατά τον πρόχειρο τίτλο και το native dialog. Η σελίδα κρατά τις εργασίες της λίστας και αποφασίζει αν υπάρχει editor. Αυτός είναι ο editor σε τρία κομμάτια, χωρίς τις κλάσεις του styling. Το πλήρες αρχείο έρχεται μετά από αυτά.

Πρώτα, το dialog και το πεδίο του τίτλου, από το template του editor:

```html
<dialog #dialogElement aria-labelledby="editor-heading" (cancel)="cancelFromBrowser($event)">
  <h2 id="editor-heading">Edit task title</h2>
  <form novalidate (submit)="submitTitle($event, titleInput)">
    <label for="draft-title">New task title (required)</label>
    <p id="draft-hint">Save accepts the title. Cancel discards this edit.</p>
    <input
      #titleInput
      id="draft-title"
      name="title"
      type="text"
      required
      autofocus
      aria-describedby="draft-hint draft-error"
      [attr.aria-invalid]="error() !== ''"
      [value]="draftTitle()"
      (input)="draftTitle.set(titleInput.value); error.set('')"
    />
    <p id="draft-error" aria-live="polite">{{ error() }}</p>
    <!-- Save, Cancel, and Delete buttons -->
  </form>
</dialog>
```

Τι να προσέξεις:

- **Ονόματα και περιγραφές.** Η επικεφαλίδα δίνει όνομα στο dialog μέσω του `aria-labelledby`. Το πεδίο παίρνει το δικό του όνομα από το label του. Το πεδίο παίρνει τις παραγράφους της υπόδειξης και του σφάλματος ως περιγραφή του, όπως στην προηγούμενη ενότητα.
- **Αρχικό focus.** Το `autofocus` κάνει το πεδίο του τίτλου το control που παίρνει το focus όταν ανοίγει το dialog.
- **Escape.** Το `(cancel)` τρέχει το `cancelFromBrowser` όταν ο browser πυροδοτεί το event `cancel`.

Τα κουμπιά στο τέλος της φόρμας:

```html
<button type="submit">Save title</button>
<button type="button" (click)="dismiss()">Cancel</button>
<button type="button" (click)="dialogElement.close(); deleteRequested.emit()">
  Delete edited task
</button>
```

Μετά, τα inputs, τα outputs και η κατάσταση της κλάσης, και ο κώδικας που ανοίγει το dialog:

```ts
readonly task = input.required<Task>();
readonly titleSubmitted = output<string>();
readonly cancelled = output<void>();
readonly deleteRequested = output<void>();
readonly error = signal("");
readonly draftTitle = linkedSignal<Task, string>({
  source: this.task,
  computation: (task, previous) => {
    if (previous?.source.id === task.id) {
      return previous.value;
    }

    return task.title;
  },
});
readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>("dialogElement");

constructor() {
  afterNextRender(() => {
    this.dialog().nativeElement.showModal();
  });
}
```

Τι να προσέξεις:

- **Άνοιγμα.** Το `viewChild.required(...)` βρίσκει το `<dialog>` στο template του editor. Το `afterNextRender` τρέχει το callback του αφού η Angular βάλει το template στη σελίδα, οπότε το `showModal()` τρέχει σε ένα element που υπάρχει. Το `afterNextRender` δεν τρέχει κατά το server-side rendering, και αυτό είναι εντάξει για ένα dialog που ανοίγει μόνο μετά από κλικ.
- **Το πρόχειρο.** Το `linkedSignal` δημιουργεί ένα signal στο οποίο μπορείς να γράψεις, όπως σε ένα `signal`. Η Angular το ξαναϋπολογίζει και όταν αλλάζει το `source` του. Η πληκτρολόγηση γράφει στο `draftTitle`. Όταν η σελίδα περνά ένα νέο αντικείμενο `task`, η Angular καλεί το `computation` με τη νέα εργασία και το `previous`. Το `previous` περιέχει την προηγούμενη εργασία και τον προηγούμενο πρόχειρο τίτλο. Αν το ID είναι ίδιο, η σελίδα απλώς αντικατέστησε το αντικείμενο (για παράδειγμα, επειδή άλλαξε το `done`), οπότε το πρόχειρο κρατά ό,τι πληκτρολογήθηκε. Μια διαφορετική εργασία ξεκινά νέο πρόχειρο από τον τίτλο της.

Τέλος, οι μέθοδοι που κλείνουν το dialog:

```ts
submitTitle(event: SubmitEvent, inputElement: HTMLInputElement) {
  event.preventDefault();
  const title = this.draftTitle().trim();

  if (title === "") {
    this.error.set("Enter a task title, not just spaces.");
    inputElement.focus();
    return;
  }

  this.dialog().nativeElement.close();
  this.titleSubmitted.emit(title);
}

dismiss() {
  this.dialog().nativeElement.close();
  this.cancelled.emit();
}

cancelFromBrowser(event: Event) {
  event.preventDefault();
  this.dismiss();
}
```

Τι να προσέξεις:

- **Σφάλματα.** Ένας τίτλος που αποτελείται μόνο από κενά ορίζει το `error`, που γεμίζει την παράγραφο του σφάλματος και ορίζει το `aria-invalid`. Το focus γυρίζει στο πεδίο.
- **Κλείσιμο πριν ειδοποιηθεί η σελίδα.** Το Save, το Cancel και το Delete καλούν το καθένα πρώτα το `close()` και μόνο μετά κάνουν emit ένα output. Όσο το dialog είναι ακόμα στη σελίδα, το κλείσιμό του αφήνει τον browser να τερματίσει την modal κατάσταση και να επιστρέψει το focus στο κουμπί Edit. Μετά η σελίδα αφαιρεί τον editor. Αν η σελίδα αφαιρούσε το dialog όσο ήταν ακόμα ανοιχτό, αυτό το βήμα του κλεισίματος δεν θα έτρεχε. Έτσι το focus δεν θα γύριζε στο κουμπί Edit.
- **Escape.** Το `cancelFromBrowser` εμποδίζει τον browser να κλείσει αυτόματα το dialog και καλεί το `dismiss()`. Έτσι το Escape κλείνει το dialog και ο editor στέλνει στη σελίδα το `cancelled`. Το Escape κλείνει πάντα τον editor. Το Escape δεν αποθηκεύει ποτέ το πρόχειρο.
- **Delete.** Η διαγραφή κλείνει κι αυτή πρώτα το dialog. Ο προορισμός του focus της όμως είναι το φίλτρο, επειδή το `removeTask` αφαιρεί τη γραμμή που έχει μέσα το κουμπί Edit.

<details>
<summary>Το πλήρες <code>task-editor.ts</code></summary>

```ts
import {
  Component,
  ElementRef,
  afterNextRender,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from "@angular/core";
import type { Task } from "./task";

@Component({
  selector: "task-editor",
  template: `
    <dialog
      #dialogElement
      class="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-line bg-surface p-4 text-foreground backdrop:bg-black/60"
      aria-labelledby="editor-heading"
      (cancel)="cancelFromBrowser($event)"
    >
      <h2 id="editor-heading" class="mb-4 text-xl font-semibold">Edit task title</h2>
      <form class="space-y-3" novalidate (submit)="submitTitle($event, titleInput)">
        <label for="draft-title" class="block font-medium">New task title (required)</label>
        <p id="draft-hint" class="text-muted">Save accepts the title. Cancel discards this edit.</p>
        <input
          #titleInput
          id="draft-title"
          name="title"
          type="text"
          required
          autofocus
          aria-describedby="draft-hint draft-error"
          [attr.aria-invalid]="error() !== ''"
          class="block min-h-11 w-full min-w-0 rounded-lg border border-muted bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          [value]="draftTitle()"
          (input)="draftTitle.set(titleInput.value); error.set('')"
        />
        <p id="draft-error" class="min-h-6 break-words text-accent" aria-live="polite">
          {{ error() }}
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            type="submit"
            class="min-h-11 rounded-lg bg-accent px-4 py-2 font-medium text-page focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Save title
          </button>
          <button
            type="button"
            class="min-h-11 rounded-lg border border-line px-4 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            (click)="dismiss()"
          >
            Cancel
          </button>
          <button
            type="button"
            class="min-h-11 rounded-lg border border-line px-4 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            (click)="dialogElement.close(); deleteRequested.emit()"
          >
            Delete edited task
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class TaskEditor {
  readonly task = input.required<Task>();
  readonly titleSubmitted = output<string>();
  readonly cancelled = output<void>();
  readonly deleteRequested = output<void>();
  readonly error = signal("");
  readonly draftTitle = linkedSignal<Task, string>({
    source: this.task,
    computation: (task, previous) => {
      if (previous?.source.id === task.id) {
        return previous.value;
      }

      return task.title;
    },
  });
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>("dialogElement");

  constructor() {
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
    });
  }

  submitTitle(event: SubmitEvent, inputElement: HTMLInputElement) {
    event.preventDefault();
    const title = this.draftTitle().trim();

    if (title === "") {
      this.error.set("Enter a task title, not just spaces.");
      inputElement.focus();
      return;
    }

    this.dialog().nativeElement.close();
    this.titleSubmitted.emit(title);
  }

  dismiss() {
    this.dialog().nativeElement.close();
    this.cancelled.emit();
  }

  cancelFromBrowser(event: Event) {
    event.preventDefault();
    this.dismiss();
  }
}
```


</details>

Αν έχεις δει παλιότερο κώδικα για modals, μπορεί να θυμάσαι τρία κομμάτια του:

- έναν keydown listener για το Escape
- έναν βρόχο που βάζει `aria-hidden` σε ό,τι βρίσκεται πίσω από το modal
- κώδικα που πιάνει το Tab στο τελευταίο κουμπί και πηδά πίσω στο πρώτο

Το `showModal()` κάνει και τα τρία, οπότε κανένας από αυτούς τους κώδικες δεν εμφανίζεται εδώ.

## Αντίθεση, μέγεθος στόχων και zoom {#contrast-target-size-and-zoom}

Η προσβασιμότητα καλύπτει περισσότερα από τους screen readers. Ένας χρήστης πληκτρολογίου πρέπει να βλέπει πού είναι το focus. Κάποιος που χρησιμοποιεί μεγαλύτερο κείμενο χρειάζεται controls που εξακολουθούν να χωράνε. Κάποιος με περιορισμένη ακρίβεια στα χέρια χρειάζεται στόχους αρκετά μεγάλους για να τους πετυχαίνει.

Το παράδειγμα κρατά τα σκούρα και ανοιχτά χρώματα του άρθρου για το styling και ελέγχει αυτά:

- Αυτά χρειάζονται αρκετή αντίθεση **και στα δύο** themes, ακόμα κι όταν το χρώμα τους λέγεται `muted`:
  - το κείμενο
  - τα περιγράμματα που δείχνουν πού είναι ένα control
  - τα περιγράμματα του focus
- Το checkbox και το κείμενο «Completed» δείχνουν ότι η εργασία ολοκληρώθηκε. Ο χρήστης μπορεί να το καταλάβει και χωρίς το χρώμα ή τη γραμμή που διαγράφει τον τίτλο.
- Οι κλάσεις `focus-visible:outline-*` ζωγραφίζουν ένα ορατό περίγραμμα γύρω από ό,τι έχει το focus του πληκτρολογίου.
- Η αναδίπλωση, το `min-w-0` και το `break-words` αφήνουν τους μεγάλους τίτλους εργασιών να αναδιπλώνονται σε στενές οθόνες αντί να σπρώχνουν τη διάταξη στο πλάι.
- Το `min-h-11` κάνει τα κουμπιά τουλάχιστον 2.75rem ψηλά. Κάθε checkbox βρίσκεται μέσα στο label του, οπότε δέχεται κλικ ολόκληρο το label, όχι μόνο το μικρό κουτάκι.
- Το dialog έχει μέγιστο πλάτος και κάνει κάθετο scroll όταν το περιεχόμενό του δεν χωρά, οπότε το Save και το Cancel μένουν προσβάσιμα με μεγάλο κείμενο.

Οι Web Content Accessibility Guidelines (WCAG) 2.2 ορίζουν ελάχιστο μέγεθος στόχου 24 × 24 CSS pixels, με κάποιες εξαιρέσεις. Ορίζουν επίσης ένα αυστηρότερο, ενισχυμένο επίπεδο στα 44 × 44 CSS pixels. Αυτά είναι δύο διαφορετικά κριτήρια. Το ελάχιστο είναι ένα κατώτατο όριο, όχι στόχος σχεδιασμού, οπότε στόχευε σε μεγέθη που είναι άνετα στη χρήση.

Τα CSS pixels είναι μονάδες διάταξης. Το φυσικό τους μέγεθος εξαρτάται από την οθόνη, οπότε κάνε δοκιμές σε πραγματικές συσκευές αν είναι μέρος αυτών που υποστηρίζεις.

Κάνε δοκιμές με το zoom του browser και με ρυθμίσεις για μεγαλύτερο κείμενο, όχι μόνο με ένα στενότερο παράθυρο. Ψάξε για:

- labels που κόβονται
- κουμπιά στα οποία δεν μπορείς να φτάσεις
- οριζόντιο scroll

Το [άρθρο για τη διάταξη με CSS](/dump/blog/css-layout-fundamentals/) εξηγεί τα μεγέθη πίσω από αυτές τις αποτυχίες.

## Συναρμολόγηση της σελίδας {#put-the-page-together}

Το component της σελίδας, το `TaskPage`, κρατά:

- τις εργασίες της λίστας
- το φίλτρο
- ποια εργασία επεξεργάζεται ο χρήστης
- το μήνυμα κατάστασης

Το `TaskPage` κάνει render:

- τη φόρμα προσθήκης
- το φίλτρο
- τη λίστα
- τον editor, όταν είναι ανοιχτός

Το `TaskPage` περιλαμβάνει επίσης τις τρεις μεθόδους για το focus από πριν. Αποθήκευσε το component στο `task-page.ts`, δίπλα στο `task.ts` και στο `task-editor.ts`.

<details>
<summary>Το πλήρες <code>task-page.ts</code></summary>

```ts
import { Component, computed, signal } from "@angular/core";
import type { Task } from "./task";
import { TaskEditor } from "./task-editor";

@Component({
  selector: "task-page",
  imports: [TaskEditor],
  template: `
    <main class="mx-auto max-w-2xl px-4 py-8">
      <h1 class="mb-6 text-3xl font-semibold">Task notes</h1>
      <form class="mb-6 space-y-2" novalidate (submit)="addTask($event, titleInput)">
        <label for="task-title" class="block font-medium">Task title (required)</label>
        <p id="task-hint" class="text-muted">Enter a title, then add it to the list.</p>
        <div class="flex flex-wrap gap-2">
          <input
            #titleInput
            id="task-title"
            name="title"
            type="text"
            required
            aria-describedby="task-hint task-error"
            [attr.aria-invalid]="addError() !== ''"
            class="min-h-11 min-w-0 grow basis-48 rounded-lg border border-muted bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            (input)="addError.set('')"
          />
          <button
            type="submit"
            class="min-h-11 rounded-lg bg-accent px-4 py-2 font-medium text-page focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Add task
          </button>
        </div>
        <p id="task-error" class="min-h-6 break-words text-accent" aria-live="polite">
          {{ addError() }}
        </p>
      </form>

      <label for="task-filter" class="mb-2 block font-medium">Show tasks</label>
      <select
        #filterSelect
        id="task-filter"
        class="min-h-11 rounded-lg border border-muted bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        [value]="filter()"
        (change)="setFilter(filterSelect.value)"
      >
        <option value="all">All</option>
        <option value="active">Active</option>
        <option value="completed">Completed</option>
      </select>
      <p class="my-4">Remaining tasks: {{ remaining() }}</p>
      <p id="task-status" class="mb-4 min-h-6 break-words" role="status" aria-atomic="true">
        {{ status() }}
      </p>
      <ul class="space-y-3" role="list">
        @for (task of visibleTasks(); track task.id) {
          <li class="rounded-lg border border-line bg-surface p-3">
            <div class="flex flex-wrap items-start gap-3">
              <label class="flex min-h-11 min-w-0 grow basis-48 items-start gap-3 py-2">
                <input
                  #checkbox
                  type="checkbox"
                  class="mt-1 size-5 shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  [checked]="task.done"
                  (change)="setDone(task, checkbox.checked, filterSelect)"
                />
                <span
                  class="min-w-0 break-words"
                  [class.line-through]="task.done"
                  [class.text-muted]="task.done"
                  >{{ task.title }}</span
                >
              </label>
              <div class="flex flex-wrap gap-2">
                <button
                  #editButton
                  type="button"
                  class="min-h-11 rounded-lg border border-line px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  [attr.aria-label]="'Edit ' + task.title"
                  (click)="startEditing(task.id, editButton)"
                >
                  Edit
                </button>
                <button
                  type="button"
                  class="min-h-11 rounded-lg border border-line px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  [attr.aria-label]="'Delete ' + task.title"
                  (click)="removeTask(task, filterSelect)"
                >
                  Delete
                </button>
              </div>
            </div>
            @if (task.done) {
              <p class="text-sm text-muted">Completed</p>
            } @else {
              <p class="text-sm text-muted">Active</p>
            }
          </li>
        }
      </ul>
      <p class="text-muted" [hidden]="visibleTasks().length > 0">No tasks to show.</p>

      @if (editingTask(); as task) {
        <task-editor
          [task]="task"
          (titleSubmitted)="renameTask(task.id, $event)"
          (cancelled)="editingId.set(undefined)"
          (deleteRequested)="removeTask(task, filterSelect)"
        />
      }
    </main>
  `,
})
export class TaskPage {
  readonly tasks = signal<Task[]>([
    { id: 1, title: "Read the DOM article", done: false },
    { id: 2, title: "Review the CSS layout", done: false },
  ]);
  readonly filter = signal<"all" | "active" | "completed">("all");
  readonly editingId = signal<number | undefined>(undefined);
  readonly addError = signal("");
  readonly status = signal("");
  private nextId = 3;

  readonly remaining = computed(() => {
    let count = 0;
    for (const task of this.tasks()) {
      if (!task.done) {
        count++;
      }
    }
    return count;
  });

  readonly visibleTasks = computed(() => {
    const visible: Task[] = [];
    for (const task of this.tasks()) {
      if (this.filter() === "active" && task.done) {
        continue;
      }
      if (this.filter() === "completed" && !task.done) {
        continue;
      }
      visible.push(task);
    }
    return visible;
  });

  readonly editingTask = computed(() => {
    for (const task of this.tasks()) {
      if (task.id === this.editingId()) {
        return task;
      }
    }
    return undefined;
  });

  addTask(event: SubmitEvent, inputElement: HTMLInputElement) {
    event.preventDefault();
    const title = inputElement.value.trim();
    if (title === "") {
      this.addError.set("Enter a task title, not just spaces.");
      inputElement.focus();
      return;
    }

    this.tasks.set([...this.tasks(), { id: this.nextId++, title, done: false }]);
    this.addError.set("");
    inputElement.value = "";
    inputElement.focus();
    this.status.set(`Task added. Remaining tasks: ${this.remaining()}.`);
  }

  setFilter(value: string) {
    if (value !== "all" && value !== "active" && value !== "completed") {
      throw new Error("Unknown task filter.");
    }
    this.filter.set(value);
    this.status.set(`Tasks shown: ${this.visibleTasks().length}.`);
  }

  setDone(task: Task, done: boolean, filterSelect: HTMLSelectElement) {
    const updated = this.tasks().map((current) => {
      if (current.id === task.id) {
        return { ...current, done };
      }
      return current;
    });
    this.tasks.set(updated);

    const hiddenByActiveFilter = this.filter() === "active" && done;
    const hiddenByCompletedFilter = this.filter() === "completed" && !done;
    if (hiddenByActiveFilter || hiddenByCompletedFilter) {
      filterSelect.focus();
    }
    this.status.set(`Completion updated. Remaining tasks: ${this.remaining()}.`);
  }

  startEditing(id: number, opener: HTMLButtonElement) {
    opener.focus();
    this.editingId.set(id);
  }

  renameTask(id: number, title: string) {
    const updated = this.tasks().map((task) => {
      if (task.id === id) {
        return { ...task, title };
      }
      return task;
    });
    this.tasks.set(updated);
    this.editingId.set(undefined);
    this.status.set("Task title saved.");
  }

  removeTask(task: Task, filterSelect: HTMLSelectElement) {
    const kept = this.tasks().filter((current) => current.id !== task.id);
    this.tasks.set(kept);
    if (this.editingId() === task.id) {
      this.editingId.set(undefined);
    }
    filterSelect.focus();
    this.status.set(`Deleted "${task.title}". Remaining tasks: ${this.remaining()}.`);
  }
}
```

</details>

Τι να προσέξεις στα κομμάτια που δεν έχεις δει ακόμα:

- Ο editor υπάρχει μόνο όσο το `editingTask()` επιστρέφει μια εργασία. Η ανάθεση `undefined` στο `editingId` τον αφαιρεί, αφού ο editor έχει ήδη κλείσει το dialog του.
- Η λίστα κρατά το `role="list"` επειδή το Tailwind αφαιρεί τις κουκκίδες των λιστών. Ο Safari σκόπιμα σταματά σε κάποιες περιπτώσεις να αναφέρει ως λίστα ένα `<ul>` χωρίς κουκκίδες. Ένας ρητός ρόλος το κρατά λίστα.
- Το `addTask` και το `setFilter` γράφουν στο ίδιο signal `status` με τις μεθόδους για το focus, οπότε κάθε ενέργεια βγάζει ένα μήνυμα στο ένα status region.

Ξεκίνα τη σελίδα από το `main.ts`:

```ts
import { bootstrapApplication } from "@angular/platform-browser";
import { TaskPage } from "./task-page";

bootstrapApplication(TaskPage);
```

Το `index.html` που φιλοξενεί την εφαρμογή χρειάζεται ένα element `<task-page></task-page>`. Το αρχείο χρειάζεται επίσης τρία πράγματα από το άρθρο για το styling:

- το βασικό αρχείο CSS από το παράδειγμα για το styling
- τα attributes του εγγράφου για τη σκούρα προεπιλογή
- τις κλάσεις του body

Μέσα σε ένα Angular template μπορείς να γράψεις `<task-editor />`. Στο αρχείο HTML που διαβάζει απευθείας ο browser όμως, ένα custom element χρειάζεται το tag κλεισίματός του. Οι εργασίες ζουν στη μνήμη, οπότε ένα reload της σελίδας τις επαναφέρει στην αρχή.

## Δοκίμασε όλες τις ενέργειες με το πληκτρολόγιο {#walk-the-whole-task-with-a-keyboard}

Άφησε στην άκρη το ποντίκι και πέρασε από κάθε ενέργεια:

1. Πήγαινε με Tab στο πεδίο του τίτλου. Υπέβαλε έναν κενό τίτλο, και μετά έναν που αποτελείται από κενά. Έλεγξε ότι:
   - εμφανίζεται το σφάλμα
   - το πεδίο αναφέρει ότι δεν είναι έγκυρο
   - το σφάλμα διαβάζεται ως μέρος της περιγραφής του
   - το focus μένει στο πεδίο
2. Πληκτρολόγησε έναν τίτλο και πάτα Enter. Έλεγξε ότι:
   - εμφανίζεται η εργασία
   - το μήνυμα κατάστασης το λέει
   - το focus μένει στο πεδίο του τίτλου
3. Πήγαινε με Tab σε ένα checkbox και πάτα Space. Έλεγξε ότι:
   - το checkbox είναι τσεκαρισμένο
   - η γραμμή λέει «Completed»
   - το count των εργασιών που απομένουν μειώθηκε
4. Πήγαινε με Tab στο κουμπί Edit μιας εργασίας και πάτα Enter. Έλεγξε ότι:
   - το dialog ανακοινώνεται με το όνομά του
   - το focus είναι στο πεδίο του τίτλου του
   - τίποτα πίσω από το dialog δεν παίρνει focus όταν περνάς μέσα από αυτό με Tab και Shift+Tab
5. Άλλαξε τον τίτλο και πάτα Escape. Έλεγξε ότι:
   - ο τίτλος δεν άλλαξε
   - το dialog έφυγε
   - το focus είναι πίσω στο κουμπί Edit
   - το πρόχειρο ξεκινά από τον αποθηκευμένο τίτλο όταν ανοίγεις ξανά τον editor
6. Άλλαξε τον τίτλο και αποθήκευσέ τον. Έλεγξε ότι ο τίτλος άλλαξε και ότι το focus είναι πίσω στο κουμπί Edit της ίδιας γραμμής.
7. Άνοιξε τον editor και διάγραψε την εργασία του. Έλεγξε ότι το focus είναι στο φίλτρο, όχι χαμένο, και ότι η υπόλοιπη σελίδα δουλεύει ξανά.
8. Διάλεξε το φίλτρο Active και ολοκλήρωσε μια εργασία. Έλεγξε ότι:
   - η γραμμή της εξαφανίζεται
   - το μήνυμα κατάστασης το αναφέρει
   - το focus μετακινείται στο φίλτρο
9. Κάνε το αντίθετο με το Completed: ξετσέκαρε μια ολοκληρωμένη εργασία.

### Έλεγξε περισσότερα από το screenshot {#inspect-more-than-the-screenshot}

Άνοιξε τον accessibility inspector του browser σου (στον Chromium και στον Firefox, είναι μέρος των εργαλείων για developers). Έλεγξε τι υπολόγισε πραγματικά ο browser για κάθε control:

- τον ρόλο του
- το όνομά του
- την κατάστασή του
- την περιγραφή του

Έλεγξε επίσης ότι:

- κάθε ID στα `aria-labelledby` και `aria-describedby` υπάρχει
- το ανοιχτό dialog έχει όνομα και είναι modal
- τα controls πίσω από το dialog λείπουν από το accessibility tree όσο αυτό είναι ανοιχτό

Οι αυτόματοι έλεγχοι μπορούν να βρουν:

- controls χωρίς όνομα
- αναφορές σε IDs που λείπουν
- κάποια προβλήματα αντίθεσης

Οι αυτόματοι έλεγχοι δεν μπορούν να πουν:

- αν ένα μήνυμα βοηθά
- αν το focus προσγειώνεται κάπου λογικά
- αν η εργασία στο σύνολό της βγάζει νόημα

Μια καθαρή αναφορά είναι καλό σημάδι, όχι απόδειξη.

Ένα πέρασμα με πληκτρολόγιο και ο accessibility inspector δεν δείχνουν τι λέει πραγματικά ένας screen reader, οπότε επανάλαβε το πέρασμα με έναν screen reader και τον browser που έχουν οι χρήστες σου.

## Τελικός έλεγχος {#closing-check}

1. Γιατί το `role="button"` δεν μετατρέπει ένα `<div>` που δέχεται κλικ σε κουμπί;
2. Γιατί η σελίδα δίνει focus στο κουμπί Edit πριν ανοίξει τον editor;
3. Γιατί η διαγραφή της εργασίας που επεξεργάζεσαι στέλνει το focus στο φίλτρο, ενώ το Cancel το στέλνει πίσω στο κουμπί Edit;

Έλεγξε τον συλλογισμό σου:

- Ο ρόλος αλλάζει μόνο τι αναφέρει το accessibility tree. Στο `<div>` εξακολουθείς να μη φτάνεις με Tab ούτε να το πατάς με Enter ή Space μέχρι να γράψεις μόνος σου αυτή τη συμπεριφορά.
- Το dialog επιστρέφει το focus σε ό,τι είχε το focus όταν άνοιξε. Δεν δίνει κάθε browser focus σε ένα κουμπί όταν κάνεις κλικ, οπότε αν του δώσεις πρώτα focus, το κουμπί Edit γίνεται ο προορισμός επιστροφής παντού.
- Το Cancel αφήνει το κουμπί Edit στη θέση του, οπότε το focus μπορεί να γυρίσει σε αυτό. Η διαγραφή αφαιρεί τη γραμμή και το κουμπί Edit της, οπότε ο χρήστης χρειάζεται άλλο σημείο για να συνεχίσει, και το φίλτρο είναι πάντα εκεί.

Αυτό φέρνει το άρθρο πίσω στην ερώτηση της αρχής: μπορεί κάποιος να ολοκληρώσει την εργασία, να καταλάβει το αποτέλεσμα, και να συνεχίσει από ένα λογικό σημείο χωρίς να χρησιμοποιήσει ποντίκι;

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [WAI: εισαγωγή στην προσβασιμότητα στο web](https://www.w3.org/WAI/fundamentals/accessibility-intro/)
- [WAI-ARIA APG: accessible names και descriptions](https://www.w3.org/WAI/ARIA/apg/practices/names-and-descriptions/)
- [WAI-ARIA APG: σχεδιασμός διεπαφής πληκτρολογίου](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/)
- [WAI-ARIA APG: το μοτίβο του modal dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
- [HTML Standard: το element dialog](https://html.spec.whatwg.org/multipage/interactive-elements.html#the-dialog-element)
- [MDN: το element dialog](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog)
- [MDN: το element button, μαζί με το κλικ και το focus](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/button#clicking_and_focus)
- [WAI-ARIA: ο ρόλος status](https://www.w3.org/TR/wai-aria-1.2/#status)
- [WCAG: κατανόηση των μηνυμάτων κατάστασης](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
- [WCAG: κατανόηση του label in name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html)
- [WCAG: κατανόηση του focus visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html)
- [WCAG: κατανόηση του reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)
- [WCAG: κατανόηση του ελάχιστου μεγέθους στόχου](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- [WCAG: σύνδεση σφαλμάτων validation και μη έγκυρης κατάστασης](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA21)
- [Angular: εξαρτημένη εγγράψιμη κατάσταση με linkedSignal](https://angular.dev/guide/signals/linked-signal)
- [Angular: χρήση DOM APIs και render callbacks](https://angular.dev/guide/components/dom-apis)
