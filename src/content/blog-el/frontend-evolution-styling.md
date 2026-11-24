---
title: "Components + Tailwind: τι κερδίζεις και τι πληρώνεις"
description: "Όταν πρέπει να αλλάξεις την εμφάνιση μιας γραμμής εργασίας, πού πηγαίνεις και τι άλλο αλλάζει; Σύγκρινε απλό CSS, Sass, βιβλιοθήκες UI και τα styles των Angular components, και μετά δες τι κάνουν πιο εύκολο τα Angular components με Tailwind και τι κοστίζουν."
pubDate: "2026-10-02T12:00:00Z"
updatedDate: "2026-11-24"
tags:
  - css
  - tailwind
  - angular
audience:
  - frontend
---

Φαντάσου ότι ένας designer ζητά δύο αλλαγές στο task board από το [μέρος 1: συμπεριφορά](/dump/blog/frontend-evolution-behavior/). Κάθε γραμμή εργασίας χρειάζεται περισσότερο χώρο στο εσωτερικό της. Οι ολοκληρωμένες εργασίες πρέπει να δείχνουν τελειωμένες, ενώ οι τίτλοι τους μένουν ευανάγνωστοι. Μετά έρχεται και τρίτο αίτημα: το board πρέπει να προσφέρει ανοιχτό θέμα εκτός από το σκούρο.

Καμία από αυτές δεν αγγίζει τα δεδομένα των εργασιών. Είναι αλλαγές παρουσίασης. Όλες θέτουν το ίδιο ερώτημα:

> Όταν πρέπει να αλλάξεις την εμφάνιση κάποιου πράγματος, πού πηγαίνεις, και τι άλλο αλλάζει μαζί του;

Αυτό το άρθρο απαντά σε αυτό το ερώτημα για:

- απλό CSS
- Sass
- μια βιβλιοθήκη UI
- τα styles των Angular components

Μετά αφιερώνει τον περισσότερο χρόνο του σε έναν συνδυασμό: Angular components με styles από utility classes του Tailwind. Θα δεις ποιες αλλαγές κάνει πιο εύκολες αυτός ο συνδυασμός, και τι πληρώνεις γι' αυτό.

Θα χρειαστείς το task board σε Angular από το μέρος 1 για τα παραδείγματα κώδικα. Διάβασε πρώτα το [άρθρο για το layout στο CSS](/dump/blog/css-layout-fundamentals/) για το flexbox και τις μονάδες `rem`, αν είναι καινούργια για σένα, γιατί τα παραδείγματα βασίζονται και στα δύο. Ο κώδικας χρησιμοποιεί Angular 22.2.1 και Tailwind CSS 4.3.3.

## Περιεχόμενα {#contents}

1. [Απλό CSS με ονόματα κλάσεων BEM](#plain-css-with-bem-class-names)
2. [Το Sass παράγει το CSS για σένα](#sass-generates-the-css-for-you)
3. [Bootstrap και Angular Material](#bootstrap-and-angular-material)
4. [Τα Angular components κρατούν τη γραμμή σε ένα σημείο](#angular-components-keep-the-row-in-one-place)
5. [Οι utility classes του Tailwind](#tailwind-utility-classes)
6. [Όρισε μία φορά την κοινή παλέτα](#define-the-shared-palette-once)
7. [Μια γραμμή εργασίας φτιαγμένη από utilities](#a-task-row-built-from-utilities)
8. [Τι κοστίζει ο συνδυασμός](#what-the-pairing-costs)
9. [Πού πηγαίνει κάθε αλλαγή στα styles](#where-each-styling-change-goes)

## Απλό CSS με ονόματα κλάσεων BEM {#plain-css-with-bem-class-names}

Ένα όνομα κλάσης συνδέει ένα element με τους κανόνες CSS που αναφέρουν αυτή την κλάση. Αυτό είναι το HTML μιας γραμμής της λίστας για μια ολοκληρωμένη εργασία, όπως αποδίδεται στη σελίδα:

```html
<li>
  <label class="task-row task-row--completed">
    <input class="task-row__checkbox" type="checkbox" checked />
    <span class="task-row__title">Read the DOM article</span>
  </label>
</li>
```

Και αυτό είναι ένα stylesheet γι' αυτήν:

```css
.task-row {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.75rem;
  border: 1px solid #52616c;
  border-radius: 0.5rem;
  background: #181d21;
  color: #f3efe8;
}

.task-row__checkbox {
  flex-shrink: 0;
  width: 1rem;
  height: 1rem;
  margin-top: 0.25rem;
  accent-color: #ff9b6d;
}

.task-row__title {
  min-width: 0;
  overflow-wrap: anywhere;
}

.task-row--completed .task-row__title {
  color: #b8b0a5;
  text-decoration: line-through;
}

.task-row__checkbox:focus-visible {
  outline: 2px solid #ff9b6d;
  outline-offset: 2px;
}
```

Πρόσεξε τον τέταρτο κανόνα. Ένα κενό ανάμεσα σε δύο selectors σημαίνει «μέσα σε», οπότε το `.task-row--completed .task-row__title` ταιριάζει σε έναν τίτλο που βρίσκεται μέσα στη γραμμή μιας ολοκληρωμένης εργασίας. Έτσι φτάνει η κατάσταση «ολοκληρωμένη» στον τίτλο. Η κλάση της κατάστασης μπαίνει στη γραμμή. Ο κανόνας τη συνδέει με τον τίτλο.

Και ο τρίτος και ο τέταρτος κανόνας ταιριάζουν στον τίτλο μιας ολοκληρωμένης εργασίας. Όταν δύο κανόνες ορίζουν την ίδια ιδιότητα στο ίδιο element, ο browser πρέπει να διαλέξει έναν. Το σύνολο των κανόνων με τους οποίους διαλέγει λέγεται **cascade**. Ένας από αυτούς τους κανόνες είναι το specificity: ένας selector με δύο κλάσεις κερδίζει έναν selector με μία, όπου κι αν βρίσκεται ο καθένας μέσα στο αρχείο. Άρα αν το `.task-row__title` όριζε κι αυτό ένα `color`, το γκρι του κανόνα για τις ολοκληρωμένες εργασίες θα κέρδιζε ακόμα στους τίτλους των ολοκληρωμένων εργασιών.

Ο τίτλος μιας ολοκληρωμένης εργασίας κρατά το κείμενό του, και ο browser σχεδιάζει μια γραμμή πάνω στο κείμενο. Έτσι η ολοκλήρωση δεν φαίνεται μόνο από το χρώμα. Ο τίτλος μπορεί επίσης να αναδιπλωθεί (`overflow-wrap: anywhere`) αντί να κάνει τη γραμμή φαρδύτερη από τη λίστα.

Αυτό είναι ένα στιγμιότυπο. Στο πραγματικό board, ο κώδικας πρέπει να κρατά την κλάση `task-row--completed` σε συμφωνία με την τιμή `done` της εργασίας, όπως το μέρος 1 κρατούσε το count των εργασιών που απομένουν σε συμφωνία με τις εργασίες.

Τα ονόματα των κλάσεων ακολουθούν το **BEM**, συντομογραφία του Block, Element, Modifier:

- Το `task-row` είναι το block: ένα κομμάτι του interface που έχει νόημα από μόνο του.
- Το `task-row__title` είναι ένα element: ένα μέρος αυτού του block. Εδώ το «element» είναι ρόλος στην ονοματοδοσία του BEM, οπότε δεν σημαίνει element του HTML.
- Το `task-row--completed` είναι ένα modifier: μια παραλλαγή ή μια κατάσταση του block.

Πού πηγαίνεις λοιπόν για τις τρεις αλλαγές;

- **Περισσότερος χώρος:**
  1. Άνοιξε το stylesheet.
  2. Βρες το `.task-row`.
  3. Άλλαξε τα `gap` και `padding`.

  Αλλάζει κάθε element με αυτή την κλάση. Για να ξέρεις τι άλλο αλλάζει, ψάχνεις το HTML για `task-row` και ελπίζεις ότι κανείς δεν ξαναχρησιμοποίησε την κλάση για κάτι άλλο.
- **Εμφάνιση ολοκληρωμένης εργασίας:** άλλαξε τον τέταρτο κανόνα. Η κλάση που τον ενεργοποιεί βρίσκεται στο markup, οπότε η συνθήκη και η παρουσίαση βρίσκονται σε διαφορετικά αρχεία.
- **Ανοιχτό θέμα:** τα χρώματα είναι επαναλαμβανόμενες τιμές hex, οπότε είτε κυνηγάς την καθεμία είτε τις αντικαθιστάς πρώτα με κοινές μεταβλητές CSS.

Τα ονόματα BEM κάνουν αυτή την αναζήτηση πιο εύκολη, γιατί το `task-row__title` σου λέει πού ανήκει το element. Ο browser όμως δεν επιβάλλει τη σύμβαση. Ένας κανόνας όπως το `.sidebar span { color: red; }` σε κάποιο άλλο αρχείο φτάνει ακόμα στον τίτλο, αν η γραμμή καταλήξει μέσα σε ένα sidebar.

## Το Sass παράγει το CSS για σένα {#sass-generates-the-css-for-you}

Ένας **preprocessor** είναι ένα πρόγραμμα που τρέχει πριν σερβιριστεί το site σου και μετατρέπει μια άλλη γλώσσα σε απλό CSS. Οι browsers διαβάζουν μόνο CSS, οπότε αυτό που παίρνουν στην πράξη είναι η έξοδος του preprocessor. Το **Sass** είναι ο πιο διαδεδομένος. Το **SCSS** είναι η σύνταξή του που μοιάζει με CSS, και αποθηκεύεται συνήθως σε αρχεία `.scss`.

Έστω ότι η γραμμή χρειάζεται δύο παραλλαγές απόστασης. Αντί να γράψεις δύο σχεδόν ίδιους κανόνες, ο κώδικας Sass μπορεί να απαριθμήσει τις παραλλαγές μία φορά και να παράγει έναν κανόνα για την καθεμία:

```scss
$densities: (
  compact: 0.5rem,
  comfortable: 0.75rem,
);

@each $name, $padding in $densities {
  .task-row--#{$name} {
    padding: $padding;
  }
}
```

Το `$densities` είναι ένα map που αντιστοιχίζει κάθε όνομα σε μια τιμή. Το `@each` επαναλαμβάνει το block μία φορά για κάθε ζευγάρι. Το `#{$name}` βάζει το όνομα μέσα στον selector. Η έξοδος είναι συνηθισμένο CSS:

```css
.task-row--compact {
  padding: 0.5rem;
}

.task-row--comfortable {
  padding: 0.75rem;
}
```

Άρα το Sass σε γλιτώνει από πληκτρολόγηση. Δεν αλλάζει τον τρόπο που ο browser εφαρμόζει τα styles, γιατί μέχρι να δει ο browser οτιδήποτε, είναι απλό CSS με τους ίδιους selectors και το ίδιο cascade. Για τις τρεις αλλαγές, πηγαίνεις στο ίδιο σημείο με πριν. Αλλάζουν τα ίδια πράγματα.

Το σύγχρονο CSS έχει επίσης καλύψει δύο από τους κλασικούς λόγους ύπαρξης του Sass: με τα custom properties ορίζεις τιμές όπως τα χρώματα σε ένα σημείο και τις χρησιμοποιείς αλλού, και το nesting ομαδοποιεί selectors που σχετίζονται. Γι' αυτό χρησιμοποίησε το Sass όταν χρειάζεσαι τις επιπλέον δυνατότητές του, όπως τους βρόχους και τα mixins, και όχι από συνήθεια.

## Bootstrap και Angular Material {#bootstrap-and-angular-material}

Μια βιβλιοθήκη UI σου δίνει ένα έτοιμο σύνολο σχεδιαστικών αποφάσεων, ώστε να μη σχεδιάζεις κάθε control από το μηδέν.

Με το Bootstrap 5.3, μια γραμμή εργασίας μπορεί να χρησιμοποιεί τις κλάσεις του ίδιου του Bootstrap:

```html
<li class="list-group-item bg-body-tertiary text-body">
  <label class="d-flex align-items-start gap-3 p-2">
    <input class="form-check-input flex-shrink-0" type="checkbox" checked />
    <span class="text-break text-decoration-line-through">Read the DOM article</span>
  </label>
</li>
```

Αυτό προϋποθέτει ότι το stylesheet του Bootstrap είναι φορτωμένο και ότι η γραμμή βρίσκεται σε μια λίστα με `class="list-group"`. Για το dark mode, το Bootstrap 5.3 διαβάζει το `data-bs-theme="dark"` στο element `<html>`. Κλάσεις όπως η `bg-body-tertiary` αλλάζουν στα σκούρα χρώματά τους.

Το Angular Material πάει πιο μακριά. Παρέχει Angular components που υλοποιούν controls και την αλληλεπίδρασή τους, με styles που ακολουθούν το Material Design της Google. Το προσαρμόζεις μέσα από το theming API του. Το theming API ορίζει αυτά για όλα τα components του Material μαζί:

- τα χρώματα
- την τυπογραφία
- την πυκνότητα (τις αποστάσεις μέσα στα components)

Ο [οδηγός για το theming](https://material.angular.dev/guide/theming) δείχνει το στήσιμο.

Πού πηγαίνεις λοιπόν;

- **Περισσότερος χώρος** και **ανοιχτό θέμα:** αλλάζεις μια ρύθμιση που υποστηρίζει η βιβλιοθήκη, όπως μια μεταβλητή Sass ή μια μεταβλητή CSS του Bootstrap, ή μια τιμή του theme του Material. Αυτή είναι η κανονική χρήση. Αλλάζει κάθε control που διαβάζει τη ρύθμιση.
- **Εμφάνιση ολοκληρωμένης εργασίας:** εύκολη, αν η βιβλιοθήκη έχει μια κλάση γι' αυτό, όπως η `text-decoration-line-through` του Bootstrap.

Το πρόβλημα ξεκινά όταν το design σου δεν ταιριάζει με αυτό της βιβλιοθήκης. Με το Tailwind, που καλύπτεται παρακάτω, ξεκινάς από μια λευκή σελίδα και φτιάχνεις την εμφάνιση που σχεδίασε ο designer σου. Με μια βιβλιοθήκη ξεκινάς από τη δική της εμφάνιση και την προσαρμόζεις. Αν το design σου είναι κοντά, αυτό είναι προβάδισμα. Αν απέχει πολύ, ξοδεύεις τον χρόνο σου στο να παρακάμπτεις τα styles της βιβλιοθήκης. Η τεκμηρίωση του Angular Material χαρακτηρίζει την εσωτερική δομή HTML και τις κλάσεις CSS των components του ιδιωτικές λεπτομέρειες υλοποίησης, οπότε ένας selector που φτάνει μέσα σε αυτά μπορεί να σπάσει όταν αναβαθμίσεις τη βιβλιοθήκη.

Το Bootstrap έχει επίσης **utility classes**: κλάσεις που η καθεμία κάνει μία μικρή δουλειά στα styles. Για παράδειγμα, η `d-flex` ορίζει `display: flex`, και η `gap-3` ορίζει την απόσταση ανάμεσα στα flex items. Άρα το να δίνεις styles σε ένα element βάζοντας πάνω του μικρές κλάσεις δεν είναι κάτι μοναδικό στο Tailwind.

## Τα Angular components κρατούν τη γραμμή σε ένα σημείο {#angular-components-keep-the-row-in-one-place}

Όλες οι προσεγγίσεις μέχρι εδώ μοιράζονται styles. Μια κοινή κλάση CSS δίνει σε κάθε γραμμή τις ίδιες δηλώσεις. Κάθε λίστα όμως έχει ακόμα το δικό της αντίγραφο από:

- το HTML της γραμμής
- το label του checkbox της γραμμής
- τον χειρισμό των events της γραμμής

Άλλαξε ένα αντίγραφο και τα άλλα αρχίζουν να διαφέρουν.

Ένα Angular **component** τα βάζει όλα αυτά σε ένα σημείο. Το board αποδίδει ένα `<task-row>` για κάθε εργασία. Όλα προέρχονται από την ίδια υλοποίηση:

```text
TaskBoard
  keeps the tasks, the filter, and the remaining count
       ↓ passes one task
TaskRow
  renders the checkbox and title, with their styles
       ↑ reports the new done value
TaskBoard
  updates its task list
```

Η γραμμή απλώς δείχνει την εργασία που παίρνει. Η λίστα των εργασιών ζει ακόμα στο board. Το board αποφασίζει τι γίνεται όταν αλλάζει ένα checkbox.

Έτσι ξέρεις από πριν τι θα επηρεάσει κάθε αλλαγή. Όταν αλλάζεις το component της γραμμής, αλλάζουν όλα τα instances του. Αυτός είναι ο σκοπός. Αν μία οθόνη χρειάζεται πραγματικά διαφορετική γραμμή, πρόσθεσε στο component μια ρητή παραλλαγή, αντί να αλλάζεις την εμφάνισή της με κανόνες από ένα stylesheet κάπου αλλού.

Φτιάξε components για πράγματα που έχουν όνομα στο προϊόν σου, όπως μια γραμμή εργασίας. Ένα γενικό component «κουτί με padding και περίγραμμα» με δώδεκα επιλογές τείνει να γίνεται πιο δύσκολο να το αλλάξεις από το CSS που αντικατέστησε.

### Τα styles ενός component μένουν μαζί του {#component-styles-stay-with-the-component}

Τα components δεν χρειάζονται το Tailwind για να κρατούν τα styles τοπικά. Ένα Angular component μπορεί να έχει το δικό του CSS στο `styles`. Μπορεί επίσης να το έχει σε ξεχωριστό αρχείο δίπλα στο component και να δηλώνει αυτό το αρχείο με το `styleUrl`. Αυτό είναι ένα μικροσκοπικό component, ξεχωριστό από το task board, που δείχνει τι κάνει η Angular με αυτό το CSS:

```ts
import { Component } from "@angular/core";

@Component({
  selector: "task-title",
  template: `<span class="title">Read the DOM article</span>`,
  styles: `
    .title {
      font-weight: 600;
    }
  `,
})
export class TaskTitle {}
```

Ένας global κανόνας `.title` θα ταίριαζε σε κάθε element με αυτή την κλάση οπουδήποτε στη σελίδα. Η Angular περιορίζει αυτόν εδώ χωρίς μεγαλύτερο όνομα κλάσης:

1. Προσθέτει ένα attribute που παράγει η ίδια σε κάθε element του template του component. Η κλάση `title` μένει όπως είναι.
2. Ξαναγράφει τον selector του CSS του component ώστε να απαιτεί κι αυτό το attribute.
3. Ο browser εφαρμόζει τον κανόνα μόνο στα elements που έχουν και την κλάση και το attribute.

Το markup που αποδίδεται μοιάζει περίπου έτσι, με το `example` στη θέση του αναγνωριστικού που παράγει η Angular:

```html
<task-title _nghost-example>
  <span class="title" _ngcontent-example>Read the DOM article</span>
</task-title>
```

Και ο κανόνας γίνεται:

```css
.title[_ngcontent-example] {
  font-weight: 600;
}
```

Στο CSS, το `[x]` σημαίνει «έχει ένα attribute με όνομα x». Άρα αυτός ο κανόνας ταιριάζει στα elements με την κλάση `title` *και* το attribute `_ngcontent-example`. Μόνο τα elements του template αυτού του component έχουν αυτό το attribute. (Το `_nghost-example` σημαδεύει το ίδιο το element `<task-title>` του component. Μπορείς να το αγνοήσεις εδώ.) Η Angular το λέει αυτό **emulated view encapsulation**. Είναι η προεπιλογή.

Η προστασία δουλεύει μόνο προς τη μία κατεύθυνση. Ο κανόνας `.title` του component δεν θα διαρρεύσει προς άλλα components. Αν όμως κάποιος γράψει `.title { color: red; }` στο global `styles.css`, αυτό φτάνει ακόμα σε αυτό το span, γιατί το span έχει ακόμα `class="title"`.

Άρα με components, η απάντηση στο «πού πηγαίνεις;» γίνεται «στο αρχείο του component». Η αλλαγή φτάνει σε κάθε instance αυτού του component. Τα components σου δίνουν αυτή την **τοπικότητα** (locality) και αυτή την επαναχρησιμοποίηση, με ή χωρίς Tailwind. Τοπικότητα σημαίνει ότι ο κώδικας που αλλάζεις βρίσκεται δίπλα στο πράγμα που επηρεάζει. Αυτό που μένει είναι ό,τι βρίσκεται μέσα στο component. Ακόμα:

- δίνεις ονόματα σε κλάσεις
- κρατάς το CSS σε συμφωνία με το template
- επαναλαμβάνεις τιμές όπως το `#52616c` σε πολλά components, εκτός αν τις μοιραστείς με κάποιον τρόπο

Αυτό είναι το κομμάτι που αλλάζει το Tailwind.

## Οι utility classes του Tailwind {#tailwind-utility-classes}

Το Tailwind είναι χτισμένο γύρω από τις utility classes. Δίνεις styles σε ένα element βάζοντας πάνω του αρκετές από αυτές, που η καθεμία κάνει μία δουλειά, όπως να ορίσει padding ή να κάνει το element flex container. Το Tailwind σαρώνει τα αρχεία του κώδικά σου για τα ονόματα κλάσεων που χρησιμοποιείς και παράγει CSS μόνο για αυτές τις κλάσεις.

Αυτό είναι το εξωτερικό μιας γραμμής εργασίας:

```html
<label class="flex items-start gap-3 rounded-lg border p-3">
  <!-- The checkbox and title go here. -->
</label>
```

Κάθε κλάση αντιστοιχεί σε ένα μικρό κομμάτι CSS:

- Η `flex` ορίζει `display: flex`.
- Η `items-start` ορίζει `align-items: flex-start`, ώστε το checkbox και ο τίτλος να στοιχίζονται στην κορυφή αντί να τεντώνονται στο ίδιο ύψος.
- Η `gap-3` βάζει απόσταση τριών μονάδων της κλίμακας αποστάσεων ανάμεσα στα flex items.
- Η `p-3` προσθέτει padding τριών μονάδων της κλίμακας αποστάσεων.
- Η `rounded-lg` χρησιμοποιεί τη μεγάλη ακτίνα γωνίας του Tailwind.
- Η `border` προσθέτει περίγραμμα 1px.

Η κλίμακα αποστάσεων του Tailwind έχει μονάδα `0.25rem` από προεπιλογή, οπότε τρεις μονάδες είναι `0.75rem`. Το `rem` μετριέται από το μέγεθος γραμματοσειράς του element `<html>`. Με το προεπιλεγμένο μέγεθος του browser, `16px`, αυτό κάνει `12px`. Αυτό είναι περίπου το CSS που παράγει το Tailwind για τις δύο κλάσεις απόστασης:

```css
.gap-3 {
  gap: calc(var(--spacing) * 3);
}

.p-3 {
  padding: calc(var(--spacing) * 3);
}
```

Το `--spacing` είναι μια μεταβλητή CSS που κρατά τη μονάδα της κλίμακας αποστάσεων. Είναι ακόμα απλό CSS. Ο browser κάνει τα παρακάτω ακριβώς όπως τα έκανε για το stylesheet με BEM:

- στήνει τη διάταξη των flex items
- υπολογίζει τα `rem`
- τρέχει το cascade

Το Tailwind γράφει αυτό το CSS για σένα από τα ονόματα των κλάσεων.

Πρόσεξε τι λείπει από το παράδειγμα: τα χρώματα. Η γραμμή χρειάζεται τρία χρώματα που αλλάζουν όλα μαζί με το θέμα:

- ένα χρώμα επιφάνειας
- ένα χρώμα κειμένου
- ένα χρώμα περιγράμματος

Αυτά έρχονται από μια παλέτα που ορίζεις μία φορά.

## Όρισε μία φορά την κοινή παλέτα {#define-the-shared-palette-once}

Για να στήσεις το Tailwind σε ένα project Angular, ακολούθησε τον [οδηγό εγκατάστασης του Tailwind για την Angular](https://tailwindcss.com/docs/installation/framework-guides/angular). Προσθέτει τα πακέτα και μια γραμμή `@import "tailwindcss";` στο global stylesheet σου, συνήθως το `src/styles.css`.

Πριν από την ίδια την παλέτα, δύο όροι του CSS. Ένα **custom property** είναι μια μεταβλητή CSS: ένα όνομα που ξεκινά με `--` και κρατά μια τιμή, που τη διαβάζεις με `var(...)`. Τα custom properties κληρονομούνται, οπότε μια τιμή που ορίζεται στο element `<html>` της ρίζας είναι διαθέσιμη σε κάθε element μέσα του. Ένα **design token** είναι μια σχεδιαστική απόφαση με όνομα, όπως το `--color-surface: #181d21`. Ο κώδικας χρησιμοποιεί το όνομα, οπότε αν αλλάξεις την τιμή σε ένα σημείο, αλλάζει παντού όπου χρησιμοποιείται το όνομα.

Το block `@theme` του Tailwind μετατρέπει τα tokens σε utilities. Όταν δηλώσεις μια μεταβλητή με όνομα `--color-surface`, το Tailwind μπορεί να παράγει κλάσεις όπως οι `bg-surface`, `text-surface` και `border-surface`. Καθεμία από αυτές διαβάζει το `var(--color-surface)`.

Αυτό είναι ολόκληρο το `styles.css`:

```css
@import "tailwindcss";

@theme {
  --color-page: #111417;
  --color-surface: #181d21;
  --color-foreground: #f3efe8;
  --color-muted: #b8b0a5;
  --color-line: #52616c;
  --color-accent: #ff9b6d;
  --color-accent-strong: #ffb38d;
}

:root {
  color-scheme: dark;
}

:root[data-theme="light"] {
  --color-page: #f4efe8;
  --color-surface: #fbf7f2;
  --color-foreground: #201916;
  --color-muted: #66564d;
  --color-line: #8a7568;
  --color-accent: #a34d2d;
  --color-accent-strong: #7e3417;
  color-scheme: light;
}
```

Οι τιμές του `@theme` είναι η σκούρα παλέτα, που είναι η προεπιλογή. Ο δεύτερος κανόνας αντικαθιστά τις ίδιες μεταβλητές όταν το element `<html>` έχει `data-theme="light"`. Το `color-scheme` λέει στον browser ποιο θέμα πρέπει να χρησιμοποιούν τα εγγενή controls του, όπως το checkbox και το select.

Στο `src/index.html`:

- βάλε `data-theme="dark"` στο `<html>`
- βάλε `class="bg-page font-sans text-foreground"` στο `<body>`
- κράτα το element `<task-board></task-board>` από το μέρος 1

Τώρα ακολούθησε ένα χρώμα από μια κλάση μέχρι την τιμή του:

```text
bg-surface on the row
        ↓
generated rule: background-color: var(--color-surface)
        ↓
--color-surface inherited from <html>
        ↓
#181d21 when dark, #fbf7f2 when light
```

Άρα αν αλλάξεις το `data-theme` του `<html>` σε `light`, αλλάζουν αυτά σε κάθε γραμμή, χωρίς να αγγίξεις ούτε μία λίστα κλάσεων:

- το φόντο
- το περίγραμμα
- το κείμενο
- το περίγραμμα που δείχνει πού βρίσκεται το focus

Το πώς διαλέγει ο χρήστης θέμα, και αν αποθηκεύεται αυτή η επιλογή, είναι ξεχωριστή δουλειά. Αυτό το παράδειγμα απλώς έχει το σκούρο ως προεπιλογή.

Το Tailwind έχει επίσης ένα πρόθεμα `dark:`. Με το `bg-white dark:bg-gray-900` βάζεις και τις δύο κλάσεις σε κάθε element που θέλεις να αλλάζει χρώμα. Το χρώμα της κλάσης με το πρόθεμα εφαρμόζεται όταν ισχύει η συνθήκη `dark:`. Οι ρόλοι χρωμάτων με όνομα, όπως το `surface`, κρατούν αντίθετα αυτό το ζευγάρι σε ένα σημείο. Και τα δύο δουλεύουν με το Tailwind. Αυτό το άρθρο χρησιμοποιεί τους ρόλους χρωμάτων.

Ένα όνομα όπως το `muted` δεν ελέγχει την αντίθεση για σένα, οπότε έλεγξε ότι το κείμενο μένει ευανάγνωστο και τα περιγράμματα που δείχνουν το focus μένουν ορατά και στα δύο θέματα.

## Μια γραμμή εργασίας φτιαγμένη από utilities {#a-task-row-built-from-utilities}

Τώρα βάλε μαζί τα utilities και την παλέτα σε ένα component για τη γραμμή.

Πρώτα, μετακίνησε το interface `Task` έξω από το `TaskBoard`, σε δικό του αρχείο, το `task.ts`, ώστε να το μοιράζονται το board και η γραμμή:

```ts
export interface Task {
  id: number;
  title: string;
  done: boolean;
}
```

Η γραμμή χρειάζεται δύο συνδέσεις με το board. Ένα **input** περνά δεδομένα μέσα σε ένα component, ώστε το board να μπορεί να δώσει στη γραμμή μια εργασία. Ένα **output** επιτρέπει σε ένα component να εκπέμπει δικό του event, ώστε η γραμμή να μπορεί να πει στο board ότι άλλαξε το checkbox. Η γραμμή δεν αλλάζει ποτέ η ίδια την εργασία. Αναφέρει την επιλογή. Το board ενημερώνει τη λίστα του.

Αποθήκευσε αυτό ως `task-row.ts`:

```ts
import { Component, computed, input, output } from "@angular/core";
import type { Task } from "./task";

@Component({
  selector: "task-row",
  host: { class: "block" },
  template: `
    <label
      class="flex items-start gap-3 rounded-lg border border-line bg-surface p-3 text-foreground"
    >
      <input
        #checkbox
        class="mt-1 size-4 shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        type="checkbox"
        [checked]="task().done"
        (change)="doneChange.emit(checkbox.checked)"
      />
      <span class="min-w-0 break-words" [class]="completedClasses()">
        {{ task().title }}
      </span>
    </label>
  `,
})
export class TaskRow {
  readonly task = input.required<Task>();
  readonly doneChange = output<boolean>();

  readonly completedClasses = computed(() => {
    if (this.task().done) {
      return "line-through text-muted";
    }
    return "";
  });
}
```

Τι να προσέξεις:

- Το `input.required<Task>()` σημαίνει ότι το board πρέπει να περάσει μια εργασία. Αν το ξεχάσεις, είναι σφάλμα compile. Όταν καλείς το `task()`, διαβάζεις την τρέχουσα εργασία.
- Όταν αλλάζει το checkbox, το `doneChange.emit(checkbox.checked)` στέλνει `true` ή `false` στο board.
- Το label χρησιμοποιεί τώρα την παλέτα:
  - `border-line`
  - `bg-surface`
  - `text-foreground`
- Το span έχει πάντα `min-w-0 break-words`, ώστε οι μεγάλοι τίτλοι να αναδιπλώνονται. Το binding `[class]` της Angular προσθέτει `line-through text-muted` όταν η εργασία είναι ολοκληρωμένη. Το `computed` ξαναϋπολογίζει αυτή τη λίστα κλάσεων κάθε φορά που αλλάζει το `task()`.
- Το `focus-visible:outline-2` χρησιμοποιεί ένα **variant**. Το κομμάτι πριν από το `:` είναι μια συνθήκη. Το utility μετά από αυτό ισχύει μόνο όταν ισχύει η συνθήκη. Εδώ το περίγραμμα εμφανίζεται μόνο όταν το checkbox έχει focus από το πληκτρολόγιο.
- Το `accent-accent` φαίνεται περίεργο, αλλά είναι δύο ονόματα. Το `accent-` είναι το utility για την ιδιότητα `accent-color` του CSS. Το `accent` είναι το χρώμα της παλέτας. Το `accent-accent` χρωματίζει το εγγενές checkbox, που εξακολουθεί να δίνει τη δική του υποστήριξη πληκτρολογίου.
- Το `host: { class: "block" }` βάζει την κλάση `block` στο ίδιο το element `<task-row>`. Αυτό το element είναι ακόμα μέσα στη σελίδα και παίρνει μέρος στη διάταξη, οπότε χρειάζεται μια τιμή display όπως κάθε άλλο element.

### Κάνε τις τρεις αλλαγές {#make-the-three-changes}

Τώρα απάντησε στο ερώτημα της αρχής γι' αυτή τη γραμμή.

**Περισσότερος χώρος:** άνοιξε το `task-row.ts` και άλλαξε το `gap-3` σε `gap-4` και το `p-3` σε `p-4`. Το καθένα γίνεται `1rem`. Δεν χρειάστηκε να:

- ψάξεις για έναν selector
- ελέγξεις ποιος άλλος χρησιμοποιεί μια κλάση
- προσθέσεις έναν κανόνα που παρακάμπτει άλλον

Αλλάζει κάθε γραμμή στο board, επειδή όλες προέρχονται από αυτό το component. Τίποτα άλλο δεν αλλάζει, επειδή άλλαξες τη λίστα κλάσεων μόνο στο template αυτού του component.

Αντικατέστησε την παλιά κλάση αντί να προσθέσεις τη νέα. Αν η λίστα περιέχει και το `p-3` και το `p-4`, το να βάλεις το `p-4` τελευταίο δεν το κάνει να κερδίσει. Ο browser αγνοεί τη σειρά των ονομάτων μέσα στο attribute `class`. Αποφασίζει η σειρά των κανόνων που παράγονται στο stylesheet. Αυτή τη σειρά δεν την ελέγχεις από το template.

**Εμφάνιση ολοκληρωμένης εργασίας:** η συνθήκη και η παρουσίασή της βρίσκονται μαζί στο `completedClasses`. Για να αλλάξεις την εμφάνιση μιας ολοκληρωμένης εργασίας, αλλάζεις αυτό το ένα string.

Γράφε κάθε όνομα κλάσης ολόκληρο. Το Tailwind βρίσκει τις κλάσεις διαβάζοντας τα αρχεία του κώδικά σου ως απλό κείμενο, οπότε βλέπει το `"line-through text-muted"` και παράγει και τις δύο. Δεν τρέχει ποτέ τον κώδικά σου, οπότε κάτι όπως το `"text-" + colorName` δεν παράγει κανένα CSS. Το Tailwind επίσης παραλείπει τα αρχεία που αναφέρονται στο `.gitignore`, οπότε κλάσεις που είναι γραμμένες μόνο σε αγνοημένα αρχεία δεν θα παραχθούν ούτε αυτές.

**Ανοιχτό θέμα:** έχει ήδη γίνει, μέσω της παλέτας. Η γραμμή δεν χρειάζεται δεύτερο σύνολο κλάσεων.

### Χρησιμοποίησε τη γραμμή στο board {#use-the-row-in-the-board}

Στο `task-board.ts`:

1. Σβήσε τη δήλωση του interface `Task` και κάνε import το ίδιο interface από το `./task`.
2. Κάνε import το `TaskRow` από το `./task-row`.
3. Πρόσθεσε `imports: [TaskRow]` στα metadata του `@Component`.

Το board κρατά αυτά από το μέρος 1:

- τα signals του
- τις computed τιμές του
- τις μεθόδους του

Στο template, το markup της γραμμής που επαναλαμβανόταν γίνεται ένα element:

```html
<ul id="task-list" class="space-y-2" role="list">
  @for (task of visibleTasks(); track task.id) {
    <li>
      <task-row [task]="task" (doneChange)="setDone(task, $event, filterSelect)"></task-row>
    </li>
  }
</ul>
```

Το `$event` κρατά ό,τι εξέπεμψε το output. Επειδή η γραμμή εκπέμπει boolean, το `$event` εδώ είναι `true` ή `false`, η ίδια τιμή που περνούσε το παλιό template ως `checkbox.checked`. Γι' αυτό το `setDone` δουλεύει χωρίς αλλαγές:

- αντικαθιστά την εργασία
- το count ενημερώνεται
- το focus μεταφέρεται στο φίλτρο αν εξαφανιστεί η γραμμή

Η `space-y-2` προσθέτει απόσταση ανάμεσα στα στοιχεία της λίστας. Το `role="list"` μένει στο `<ul>` για έναν λόγο που καλύπτεται στο [Τι κοστίζει ο συνδυασμός](#what-the-pairing-costs).

Το υπόλοιπο template του board παίρνει utility classes με τον ίδιο τρόπο:

<details>
<summary>Ολόκληρο το template του board</summary>

```html
<main class="mx-auto max-w-2xl px-4 py-8">
  <h1 class="mb-6 text-3xl font-semibold">Task notes</h1>

  <form id="task-form" class="mb-6 space-y-2" (submit)="addTask($event, titleInput)">
    <label for="task-title" class="block font-medium">Task title</label>
    <div class="flex flex-wrap gap-2">
      <input
        #titleInput
        id="task-title"
        name="title"
        type="text"
        required
        class="min-w-0 grow basis-48 rounded-lg border border-muted bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        (input)="titleInput.setCustomValidity('')"
      />
      <button
        type="submit"
        class="rounded-lg bg-accent px-4 py-2 font-medium text-page hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Add task
      </button>
    </div>
  </form>

  <label for="task-filter" class="mb-2 block font-medium">Show tasks</label>
  <select
    #filterSelect
    id="task-filter"
    class="rounded-lg border border-muted bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    [value]="filter()"
    (change)="setFilter(filterSelect.value)"
  >
    <option value="all">All</option>
    <option value="active">Active</option>
    <option value="completed">Completed</option>
  </select>

  <p id="remaining-count" class="my-4" aria-live="polite">Remaining tasks: {{ remaining() }}</p>
  <ul id="task-list" class="space-y-2" role="list">
    @for (task of visibleTasks(); track task.id) {
      <li>
        <task-row [task]="task" (doneChange)="setDone(task, $event, filterSelect)"></task-row>
      </li>
    }
  </ul>
  <p id="empty-message" class="text-muted" [hidden]="visibleTasks().length > 0">
    No tasks to show.
  </p>
</main>
```

Στο input του τίτλου:

- η `basis-48` δίνει στο πεδίο αρχικό πλάτος `12rem` μέσα στο flex container
- η `grow` του επιτρέπει να πάρει τον χώρο που περισσεύει

Στο γονικό element του input, η `flex-wrap` μεταφέρει το κουμπί στην επόμενη γραμμή όταν δεν χωρούν και τα δύο.

</details>

Η συμπεριφορά του board δεν άλλαξε. Οι κανόνες για τις εργασίες από το μέρος 1 αποφασίζουν ακόμα τι γίνεται. Το template παίρνει τώρα την εμφάνισή του από utilities. Η γραμμή κάθε εργασίας έρχεται από ένα component αντί για markup που επαναλαμβάνεται μέσα στο template.

## Τι κοστίζει ο συνδυασμός {#what-the-pairing-costs}

### Τα templates γίνονται πιο πυκνά {#templates-get-denser}

Η λίστα κλάσεων της γραμμής είναι πολύ μεγαλύτερη από το `class="task-row"`. Η πληροφορία που παλιότερα βρισκόταν πίσω από ένα όνομα σε ένα stylesheet είναι τώρα πάνω στο element. Πρέπει ακόμα να τη διαβάσεις. Βοηθά να σπας τα attributes σε πολλές γραμμές. Βοηθά επίσης να μεταφέρεις ένα κομμάτι που επαναλαμβάνεται σε ένα component. Αν κρύψεις κάθε μεγάλη λίστα κλάσεων πίσω από ένα αόριστο component που απλώς τυλίγει άλλα, η πληροφορία απλώς μετακινείται κάπου όπου είναι πιο δύσκολο να τη βρεις.

### Μαθαίνεις ένα λεξιλόγιο και ένα εργαλείο {#you-learn-a-vocabulary-and-a-tool}

Η ομάδα σου πρέπει να μάθει:

- πώς αντιστοιχούν τα ονόματα των utilities σε CSS
- πώς δουλεύουν τα variants
- πώς βρίσκει το Tailwind τα ονόματα κλάσεων στα αρχεία του κώδικα

Μερικές λεπτομέρειες παγιδεύουν πολλούς:

- Τα παραδείγματα χρησιμοποιούν Tailwind 4, που ρυθμίζεται μέσα στο CSS με το `@theme`. Οι παλιότερες εκδόσεις και πολλά tutorials χρησιμοποιούν αντί γι' αυτό ένα αρχείο ρυθμίσεων σε JavaScript.
- Το Tailwind 4 στοχεύει σε σύγχρονους browsers. Δες τη [σελίδα συμβατότητάς του](https://tailwindcss.com/docs/compatibility) αν χρειάζεται να υποστηρίξεις παλιότερους.
- Το Tailwind 4 δεν είναι σχεδιασμένο για να χρησιμοποιείται μαζί με Sass, Less ή Stylus. Αν ένα project χρησιμοποιεί ήδη πολύ το Sass, αυτό είναι κόστος μετάβασης.
- Το `@import "tailwindcss"` περιλαμβάνει το **Preflight**, ένα σύνολο βασικών styles που αντικαθιστά προεπιλεγμένα styles του browser. Για παράδειγμα, οι επικεφαλίδες χάνουν το προεπιλεγμένο μέγεθός τους και οι λίστες χάνουν τις κουκκίδες τους. Γι' αυτό το template του board ορίζει ρητά το μέγεθος της επικεφαλίδας του. Γι' αυτό επίσης η λίστα κρατά το `role="list"`: μερικοί browsers σταματούν να ανακοινώνουν μια λίστα στους screen readers μόλις αφαιρεθούν οι κουκκίδες της.

### Η συνέπεια θέλει ακόμα πειθαρχία {#consistency-still-takes-discipline}

Όταν χρησιμοποιείς `p-3` και `gap-3`, παίρνεις τιμές από την κοινή κλίμακα αποστάσεων, κάτι που κάνει εύκολη την επαναχρησιμοποίηση καθιερωμένων τιμών. Η κλίμακα δεν αποφασίζει ποια απόσταση ταιριάζει στη γραμμή εργασίας. Αυτό είναι ακόμα σχεδιαστική απόφαση.

Το Tailwind δέχεται επίσης τιμές μιας χρήσης μέσα σε αγκύλες, όπως το `p-[13px]`. Αυτό είναι χρήσιμο ως διέξοδος. Σημαίνει όμως ότι η εγκατάσταση του Tailwind δεν επιβάλλει από μόνη της συνέπεια. Αν συνεχίζουν να εμφανίζονται τιμές μιας χρήσης, το design χρειάζεται μια νέα κοινή τιμή. Αυτή είναι μια συζήτηση που πρέπει να κάνεις με τον designer.

### Η γνώση του CSS χρειάζεται ακόμα {#css-knowledge-is-still-required}

Αυτές οι κλάσεις βοηθούν μόνο αν καταλαβαίνεις το πρόβλημα διάταξης που λύνουν:

- `flex`
- `min-w-0`
- `break-words`

Ένα όνομα κλάσης δεν θα σου πει γιατί ένας τίτλος ξεχειλίζει ή γιατί κερδίζει ένας άλλος κανόνας. Επίσης τα utilities είναι global κανόνες CSS από το `styles.css`, οπότε φτάνουν στα elements κάθε component, όπως κάθε άλλος global κανόνας.

### Η προσβασιμότητα έρχεται από το HTML και τη συμπεριφορά {#accessibility-comes-from-html-and-behavior}

Το Tailwind δίνει styles στα elements. Όλα αυτά έρχονται από το HTML και από τη συμπεριφορά που μεταφέρθηκε από το μέρος 1:

- η υποστήριξη πληκτρολογίου του checkbox
- το label του checkbox
- ο έλεγχος εγκυρότητας της φόρμας
- η μετακίνηση του focus
- η ανακοίνωση στους screen readers όταν αλλάζει το count των εργασιών που απομένουν

Ένα δικό σου control χρειάζεται ακόμα δική του δουλειά για συμπεριφορά και προσβασιμότητα, ή μια βιβλιοθήκη controls που τα παρέχει. Μπορείς να χρησιμοποιείς μαζί το Tailwind για την παρουσίαση και μια βιβλιοθήκη για τα σύνθετα controls.

### Το απλό CSS έχει ακόμα θέση {#plain-css-still-has-a-place}

Αυτά μπορούν να ζουν σε ένα stylesheet:

- ένα animation με όνομα
- ένας περίπλοκος selector
- ένας κανόνας που είναι απλώς πιο καθαρός ως CSS

Τα utilities μπορούν να είναι η προεπιλογή χωρίς να είναι το μόνο εργαλείο.

## Πού πηγαίνει κάθε αλλαγή στα styles {#where-each-styling-change-goes}

Πίσω στο ερώτημα της αρχής. Ο πίνακας δείχνει πού πηγαίνεις σε κάθε προσέγγιση, και τι άλλο αλλάζει μαζί:

| Προσέγγιση | Πού κάνεις την αλλαγή | Τι άλλο αλλάζει |
| --- | --- | --- |
| Απλό CSS με BEM | Ένα κοινό stylesheet | Ό,τι χρησιμοποιεί την κλάση, που το βρίσκεις με αναζήτηση |
| Sass | Τον κώδικα Sass αυτού του stylesheet | Τα ίδια με το απλό CSS |
| Bootstrap ή Material | Μια ρύθμιση που υποστηρίζεται ή μια τιμή του theme | Κάθε control που τη διαβάζει |
| Styles των Angular components | Το αρχείο του component | Κάθε instance αυτού του component |
| Component με Tailwind | Το element στο template του component | Κάθε instance αυτού του component |
| Κοινή παλέτα του Tailwind | Ένα block στο `styles.css` | Κάθε element που χρησιμοποιεί αυτό το χρώμα |

Τα components σου δίνουν το «ένα σημείο» και την προβλέψιμη εμβέλεια. Το Tailwind προσθέτει τα υπόλοιπα:

- **Τοπικότητα:** η δομή και η παρουσίασή της βρίσκονται στις ίδιες γραμμές του ίδιου αρχείου.
- **Επαναχρησιμοποίηση μέσα από components:** η γραμμή εργασίας μοιράζεται περισσότερα από έναν κανόνα CSS:
  - το markup της
  - το label της
  - το event που εκπέμπει
  - την εμφάνισή της
- **Λιγότερη διαχείριση selectors:**
  - κανένα όνομα κλάσης για να επινοήσεις
  - κανένας selector για να ψάξεις
  - κανένας κανόνας που παρακάμπτει άλλον και εξαρτάται από έναν πρόγονο
- **Συνεπείς σχεδιαστικές τιμές:** οι αποστάσεις έρχονται από μία κλίμακα και τα χρώματα από μία παλέτα, οπότε το ανοιχτό θέμα ήταν ένα μόνο block CSS.
- **Έλεγχος της εμφάνισης:** φτιάχνεις το design που σου δόθηκε αντί να αναπλάθεις το design μιας βιβλιοθήκης.
- **Πιο γρήγορες αλλαγές:** για περισσότερο χώρο άλλαξες δύο ονόματα κλάσεων σε ένα αρχείο.

Το πληρώνεις με:

- πιο πυκνά templates
- ένα λεξιλόγιο και ένα εργαλείο build για να μάθεις
- συνέπεια που εξαρτάται ακόμα από την ομάδα σου

Αν αυτά τα κόστη είναι μεγαλύτερα από τα οφέλη, για παράδειγμα σε ένα project χτισμένο πάνω στο Material ή με πολύ CSS components που ήδη δουλεύει, ταιριάζει καλύτερα ένας διαφορετικός συνδυασμός.

## Τελικός έλεγχος {#closing-check}

1. Ένας designer θέλει περισσότερο padding σε κάθε γραμμή εργασίας. Με components και Tailwind, πού κάνεις αυτή την αλλαγή, και ποια elements επηρεάζει;
2. Γιατί μια κοινή κλάση CSS δεν αντικαθιστά ένα component για τη γραμμή εργασίας;
3. Γιατί η αλλαγή του `data-theme` σε `light` αλλάζει την εμφάνιση κάθε γραμμής χωρίς να αλλάξεις καμία λίστα κλάσεων;
4. Ποια κομμάτια της συμπεριφοράς και της προσβασιμότητας της γραμμής εργασίας δεν τα έδωσε το Tailwind;

Έλεγξε το σκεπτικό σου:

- Αλλάζεις το `p-3` σε `p-4` στο template του component της γραμμής. Αλλάζει κάθε γραμμή εργασίας στη σελίδα, επειδή όλες προέρχονται από αυτό το component, και τίποτα έξω από αυτό δεν αλλάζει.
- Μια κοινή κλάση μοιράζεται μόνο δηλώσεις CSS. Το component μοιράζεται επίσης το HTML της γραμμής, το label του checkbox και το event που αναφέρει μια αλλαγή στο board.
- Τα utilities όπως το `bg-surface` διαβάζουν μεταβλητές CSS όπως το `--color-surface`. Το ανοιχτό θέμα αντικαθιστά αυτές τις μεταβλητές στο `<html>`, και κάθε element κληρονομεί τις νέες τιμές.
- Το εγγενές checkbox, το label του, η ενεργοποίηση από το πληκτρολόγιο, οι ενημερώσεις των εργασιών από το board, η μετακίνηση του focus και η ανακοίνωση του count στους screen readers όταν αλλάζει έρχονται όλα από το HTML και από τη συμπεριφορά του μέρους 1.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [BEM: επίσημες συμβάσεις ονοματοδοσίας και εναλλακτικές (πηγή)](https://raw.githubusercontent.com/bem/bem-method/78e5d110a237df0c3841a9ae48d3d760cd970c36/method/naming-convention/naming-convention.en.md)
- [Sass: επανάληψη styles με το each](https://sass-lang.com/documentation/at-rules/control/each/)
- [Bootstrap 5.3: προσαρμογή](https://getbootstrap.com/docs/5.3/customize/overview/)
- [Bootstrap 5.3: χρωματικά θέματα](https://getbootstrap.com/docs/5.3/customize/color-modes/)
- [Angular Material: theming και παρακάμψεις που υποστηρίζονται](https://material.angular.dev/guide/theming)
- [Angular: styles των components και εμβέλειά τους](https://angular.dev/guide/components/styling)
- [Angular: inputs των components](https://angular.dev/guide/components/inputs)
- [Angular: outputs των components](https://angular.dev/guide/components/outputs)
- [Tailwind: σύνθεση utility classes](https://tailwindcss.com/docs/styling-with-utility-classes)
- [Tailwind: μεταβλητές του theme](https://tailwindcss.com/docs/theme)
- [Tailwind: εντοπισμός κλάσεων στον κώδικα](https://tailwindcss.com/docs/detecting-classes-in-source-files)
- [Tailwind: σκούρο θέμα](https://tailwindcss.com/docs/dark-mode)
- [Tailwind: Preflight](https://tailwindcss.com/docs/preflight)
- [Tailwind: συμβατότητα και preprocessors](https://tailwindcss.com/docs/compatibility)
