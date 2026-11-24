---
title: "Από την αλλαγή elements στη διαχείριση της κατάστασης της εφαρμογής"
description: "Φτιάξε την ίδια λίστα εργασιών με native JavaScript, jQuery και Angular για να δεις ποιος κρατά σε συμφωνία το count, τις γραμμές και το φίλτρο."
pubDate: "2026-10-02T11:00:00Z"
updatedDate: "2026-11-24"
tags:
  - javascript
  - jquery
  - angular
audience:
  - frontend
---

Τσεκάρεις το checkbox μιας εργασίας. Η γραμμή πάνω από τη λίστα όμως λέει ακόμα «Remaining tasks: 2». Γυρνάς το φίλτρο στο Active. Η ολοκληρωμένη εργασία είναι ακόμα εκεί. Κάθε κομμάτι έκανε τη δική του δουλειά. Ο browser τσέκαρε το checkbox. Το script ενημέρωσε το αντικείμενο της εργασίας. Τίποτα όμως δεν ενημέρωσε το count ή τη φιλτραρισμένη λίστα, οπότε η σελίδα τώρα διαφωνεί με τον εαυτό της.

Αυτό το bug διατρέχει όλο το άρθρο:

> Όταν μια ενέργεια επηρεάζει πολλά μέρη της διεπαφής, ποιος τα κρατά συνεπή;

Θα φτιάξεις την ίδια μικρή λίστα εργασιών τρεις φορές:

- με τις μεθόδους DOM του ίδιου του browser
- με jQuery
- με Angular

Κάθε εκδοχή διορθώνει το bug. Η καθεμία βάζει τον κώδικα της διόρθωσης σε διαφορετικό σημείο.

Θα χρειαστείς [το άρθρο για την HTML, το DOM και τα events](/dump/blog/html-dom-and-events/) για τα βασικά:

- τι είναι ένα element
- τι είναι μια ιδιότητα (property)
- τι είναι ένας event listener

Το κομμάτι της Angular στηρίζεται επίσης στο [άρθρο για τις τιμές, τις αναφορές και την ταυτότητα](/dump/blog/values-references-and-identity/) για την ταυτότητα, που τη χρησιμοποιεί ένα signal για να καταλάβει αν πήρε διαφορετικό πίνακα. Το κείμενο εξηγεί κι αυτή την ιδέα.

Μια σημείωση πριν ξεκινήσεις. Οι τρεις εκδοχές δεν είναι στάδια όπου κάθε εργαλείο αντικαθιστά το προηγούμενο. Πολύς καλός κώδικας σήμερα είναι απλή JavaScript. Πολλές εφαρμογές που δουλεύουν τρέχουν ακόμα jQuery. Η σύγκριση δείχνει ποια δουλειά αναλαμβάνει κάθε εργαλείο και ποια αφήνει σε σένα. Εδώ, **native** σημαίνει ότι χρησιμοποιείς μόνο ό,τι δίνει ο browser, χωρίς καμία πρόσθετη βιβλιοθήκη. Τα παραδείγματα δεν έχουν server, οπότε τίποτα δεν επιζεί μετά από reload. Ελέγχθηκαν με jQuery 4.0.0 και Angular 22.2.1 σε Chromium.

## Περιεχόμενα {#contents}

1. [Τι κάνει ήδη ο browser](#what-the-browser-already-does)
2. [Φτιάξε μια γραμμή εργασίας με μεθόδους DOM](#build-one-task-row-with-dom-methods)
3. [Η ίδια γραμμή με jQuery](#the-same-row-with-jquery)
4. [Κράτα σε συμφωνία το count, τις γραμμές και το φίλτρο](#keep-the-count-rows-and-filter-in-agreement)
5. [Περιέγραψε το view με Angular](#describe-the-view-with-angular)
6. [Τι αναλαμβάνει η Angular και τι όχι](#what-angular-takes-over-and-what-it-doesnt)
7. [Πού ταιριάζουν οι single-page applications](#where-single-page-applications-fit)
8. [Σύγκριση των τριών εκδοχών](#compare-the-three-versions)

## Τι κάνει ήδη ο browser {#what-the-browser-already-does}

Πριν γράψεις καθόλου JavaScript, ο browser ξέρει ήδη να:

- Ακολουθεί έναν σύνδεσμο προς άλλη σελίδα.
- Αφήνει κάποιον να πληκτρολογεί σε ένα input και να μετακινείται ανάμεσα στα controls με το πληκτρολόγιο.
- Τσεκάρει και ξετσεκάρει ένα checkbox.
- Ελέγχει τα υποχρεωτικά πεδία μιας φόρμας και την υποβάλλει.

Ένας server μπορεί να χτίσει ολόκληρη εφαρμογή μόνο με αυτά τα κομμάτια:

1. Στέλνει HTML με συνδέσμους και φόρμες.
2. Δέχεται κάθε φόρμα που υποβάλλεται.
3. Αποθηκεύει τα δεδομένα.
4. Απαντά με μια νέα σελίδα.

Η JavaScript μπορεί μετά να βελτιώσει ένα κομμάτι αυτής της σελίδας, για παράδειγμα να προσθέτει μια εργασία χωρίς να φορτώνει νέα σελίδα. Δεν χρειάζεται να αναλάβει όλα τα υπόλοιπα.

### Η λίστα εργασιών που θα φτιάξεις {#the-task-list-youll-build}

Το παράδειγμα υποστηρίζει τέσσερις λειτουργίες:

1. Προσθήκη εργασίας.
2. Σήμανση μιας εργασίας ως ολοκληρωμένης, ή ξανά ως ενεργής.
3. Εμφάνιση όλων, των ενεργών ή των ολοκληρωμένων εργασιών.
4. Εμφάνιση του πόσες εργασίες είναι ακόμα ενεργές, όποιο φίλτρο κι αν είναι επιλεγμένο.

Αυτό είναι το HTML που μοιράζονται η native εκδοχή και η εκδοχή με jQuery. Η εκδοχή με Angular περιγράφει την ίδια δομή στο template της.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Task notes</title>
  </head>
  <body>
    <main>
      <h1>Task notes</h1>

      <form id="task-form" method="get">
        <label for="task-title">Task title</label>
        <input id="task-title" name="title" type="text" required />
        <button type="submit">Add task</button>
      </form>

      <label for="task-filter">Show tasks</label>
      <select id="task-filter">
        <option value="all">All</option>
        <option value="active">Active</option>
        <option value="completed">Completed</option>
      </select>

      <p id="remaining-count" aria-live="polite"></p>
      <ul id="task-list"></ul>
      <p id="empty-message">No tasks to show.</p>
    </main>
    <!-- Load one implementation here, after the controls. -->
  </body>
</html>
```

Τι να προσέξεις:

- Κάθε `<label>` δίνει όνομα στο control του. Έτσι ο screen reader ανακοινώνει το όνομα «Task title» μαζί με τον τύπο του πεδίου, αντί να ανακοινώνει μόνο ότι είναι πεδίο κειμένου.
- Το `aria-live="polite"` στο count ζητά από τους screen readers να διαβάζουν φωναχτά το νέο του κείμενο όταν αλλάζει, χωρίς να διακόπτουν ό,τι διαβάζουν ήδη. Το [άρθρο για την προσβασιμότητα](/dump/blog/accessibility-in-practice/) καλύπτει αυτά τα live regions.
- Χωρίς καθόλου JavaScript, η υποβολή αυτής της φόρμας ξαναφορτώνει την ίδια σελίδα με το `?title=…` προσθεμένο στη διεύθυνση. Δεν υπάρχει εδώ server που να αποθηκεύει εργασίες, οπότε κάθε script παρακάτω σταματά αυτή την υποβολή και χειρίζεται μόνο του τη νέα εργασία.

## Φτιάξε μια γραμμή εργασίας με μεθόδους DOM {#build-one-task-row-with-dom-methods}

Για να φτιάξεις μια γραμμή εργασίας, ζητάς από τον browser να δημιουργήσει τα elements και να προσθέσει έναν listener:

```js
const task = { title: "Read the DOM article", done: false };
const list = document.querySelector("#task-list");
const remainingCount = document.querySelector("#remaining-count");

const row = document.createElement("li");
const label = document.createElement("label");
const checkbox = document.createElement("input");
checkbox.type = "checkbox";

const title = document.createElement("span");
title.textContent = task.title;

label.append(checkbox, " ", title);
row.append(label);
list.append(row);
remainingCount.textContent = "Remaining tasks: 1";

checkbox.addEventListener("change", () => {
  task.done = checkbox.checked;
});
```

Ακολούθησε τις λειτουργίες:

1. Το `querySelector` βρίσκει ένα element που υπάρχει ήδη στη σελίδα.
2. Το `createElement` δημιουργεί ένα νέο element που δεν είναι ακόμα στη σελίδα.
3. Η ανάθεση στο `textContent` βάζει τον τίτλο ως απλό κείμενο. Αν ένας τίτλος περιέχει `<em>`, η σελίδα δείχνει αυτούς τους χαρακτήρες αντί να τους κάνει HTML.
4. Το `append` βάζει τα νέα elements το ένα μέσα στο άλλο και τελικά μέσα στη λίστα. Το string `" "` γίνεται ένα κενό ανάμεσα στο checkbox και τον τίτλο.
5. Ο listener διαβάζει την ιδιότητα `checked` του checkbox και την αντιγράφει στο αντικείμενο της εργασίας.

Ο browser τσεκάρει και ξετσεκάρει το κουτί μόνος του. Ο handler σου απλώς αντιγράφει αυτή την επιλογή στα δεδομένα σου.

Κώδικας σαν αυτόν είναι **imperative** (προστακτικός): απαριθμεί τα βήματα που πρέπει να γίνουν:

1. Φτιάξε αυτό το element.
2. Βάλε μέσα αυτό το κείμενο.
3. Πρόσθεσε αυτή τη γραμμή.
4. Σύνδεσε αυτόν τον handler.

Για μια μικρή βελτίωση, διαβάζεται και συντηρείται εύκολα.

Για να το δοκιμάσεις, αποθήκευσε το script ως `tasks.js` δίπλα στο αρχείο HTML και αντικατέστησε το σχόλιο στο τέλος του `<body>` με:

```html
<script type="module" src="./tasks.js"></script>
```

Το `type="module"` φορτώνει το αρχείο ως module της JavaScript. Ένα module τρέχει αφού ο browser διαβάσει ολόκληρο το έγγραφο HTML, οπότε τα elements που ψάχνει το script υπάρχουν ήδη. Οι μεταβλητές του ανώτερου επιπέδου ενός module μένουν επίσης μέσα σε εκείνο το αρχείο αντί να γίνονται globals. Οι browsers που βασίζονται στο Chromium αρνούνται να φορτώσουν ένα module script σε σελίδα που άνοιξε κατευθείαν από τον δίσκο (μια διεύθυνση `file://`). Γι' αυτό σέρβιρε τον φάκελο με έναν μικρό τοπικό server, όπως το `python3 -m http.server`, και άνοιξε τη διεύθυνση που τυπώνει.

Τώρα τσέκαρε το κουτί. Το `task.done` αλλάζει. Το count όμως λέει ακόμα ότι μένει μία εργασία. Το φίλτρο δεν κάνει ακόμα τίποτα. Αυτό το κενό είναι σκόπιμο: η δημιουργία μιας γραμμής δεν είναι το ίδιο με την υλοποίηση όλης της αλληλεπίδρασης.

## Η ίδια γραμμή με jQuery {#the-same-row-with-jquery}

Για χρόνια, οι browsers διαφωνούσαν σε λεπτομέρειες του DOM. Οι τυπικές μέθοδοι του DOM ήταν φλύαρες. Η jQuery έδωσε στους developers έναν σύντομο και συνεπή τρόπο να:

- βρίσκουν elements
- τα αλλάζουν
- χειρίζονται events

Όλα περνούν από τη συνάρτηση `$`. Το `$("#task-list")` βρίσκει τα elements που ταιριάζουν και επιστρέφει ένα **αντικείμενο jQuery**: ένα αντικείμενο που κρατά αυτά τα elements και έχει μεθόδους για να τα αλλάζεις.

Αυτή είναι η ίδια ημιτελής γραμμή με jQuery:

```js
const task = { title: "Read the DOM article", done: false };
const $list = $("#task-list");
const $remainingCount = $("#remaining-count");

const $row = $("<li>");
const $label = $("<label>");
const $checkbox = $("<input>").prop("type", "checkbox");
const $title = $("<span>").text(task.title);

$label.append($checkbox, " ", $title);
$row.append($label);
$list.append($row);
$remainingCount.text("Remaining tasks: 1");

$checkbox.on("change", () => {
  task.done = $checkbox.prop("checked");
});
```

Τι να προσέξεις:

- Το `$` με ένα string HTML όπως το `"<li>"` δημιουργεί νέο element αντί να βρει κάποιο.
- Το `$` στην αρχή ενός ονόματος μεταβλητής είναι μόνο συνήθεια ονοματοδοσίας. Σου θυμίζει ότι η τιμή είναι αντικείμενο jQuery.
- Κάθε μέθοδος κάνει μία δουλειά:
  - Το `.text(...)` ορίζει το περιεχόμενο κειμένου.
  - Το `.prop(...)` διαβάζει ή γράφει μια ιδιότητα του DOM όπως το `checked`.
  - Το `.on(...)` προσθέτει έναν event handler.
  - Το `.append(...)` προσθέτει περιεχόμενο.

Ο κώδικας είναι πιο σύντομος. Το count όμως είναι ακόμα λάθος αφού τσεκάρεις το κουτί. Τίποτα δεν είπε στη jQuery να το αλλάξει. Η jQuery κάνει κάθε λειτουργία στο DOM πιο εύκολη. Δεν αποφασίζει όμως:

- Ποιο αντικείμενο αναπαριστά μια εργασία.
- Αν η ολοκλήρωση μιας εργασίας αλλάζει το count.
- Αν η εργασία μένει ορατή με το φίλτρο Active.
- Τι γίνεται όταν η αποθήκευση μιας εργασίας αποτυγχάνει.

Αυτές οι αποφάσεις ανήκουν στον κώδικα της εφαρμογής σου, όποιο εργαλείο κι αν εκτελεί τις λειτουργίες στο DOM.

## Κράτα σε συμφωνία το count, τις γραμμές και το φίλτρο {#keep-the-count-rows-and-filter-in-agreement}

Γύρνα στο checkbox. Η ολοκλήρωση μιας εργασίας επηρεάζει τουλάχιστον τρία πράγματα στη σελίδα:

```text
checkbox activation
       ↓
task.done changes
       ├──→ row checkbox reflects completion
       ├──→ remaining count excludes this task
       └──→ Active filter no longer shows this row
```

Αν ενημερώσεις μόνο ένα από αυτά, η σελίδα διαφωνεί με τον εαυτό της. Όσο προσθέτεις περισσότερους τρόπους να αλλάζει μια εργασία, όπως διαγραφή ή μετονομασία, αποκτάς περισσότερα σημεία όπου μπορεί να ξεχαστεί μία από αυτές τις ενημερώσεις. Αυτό είναι πρόβλημα συντονισμού. Οι πιο σύντομες κλήσεις στο DOM δεν το διορθώνουν.

### Διάλεξε ένα σημείο για να αποθηκεύεις κάθε τιμή {#pick-one-place-to-store-each-value}

Αυτή τη στιγμή, το «είναι αυτή η εργασία ολοκληρωμένη;» ζει σε δύο σημεία: στην ιδιότητα `checked` του checkbox και στο `task.done`. Αν μπορούν να διαφωνήσουν, πρέπει να αποφασίσεις ποιο από τα δύο πιστεύεις. Αυτό που πιστεύεις είναι η **πηγή αλήθειας** (source of truth). Όλα τα υπόλοιπα, όπως το count ή το αν μια γραμμή είναι ορατή, υπολογίζονται από αυτήν.

Διάφορες επιλογές μπορούν να δουλέψουν. Μια πολύ μικρή σελίδα θα μπορούσε να μετράει τα τσεκαρισμένα κουτιά στο DOM και να μη χρησιμοποιεί καθόλου αντικείμενα εργασιών. Αυτό που μετράει είναι ότι κάθε τιμή έχει ακριβώς ένα σημείο από το οποίο τη διαβάζεις.

Στα πλήρη παραδείγματα:

- Οι εγγραφές των εργασιών και το επιλεγμένο φίλτρο ζουν σε μεταβλητές της JavaScript. Αυτές είναι η πηγή αλήθειας.
- Αυτά υπολογίζονται από αυτές:
  - τα checkboxes
  - η ορατότητα των γραμμών
  - το κείμενο του count
- Ο τίτλος που κάποιος πληκτρολογεί ακόμα μένει στο input μέχρι να τον υποβάλει. Μόνο τότε γίνεται εγγραφή εργασίας.

### Μία συνάρτηση render για όλη τη λίστα {#one-render-function-for-the-whole-list}

Μπορείς να διορθώσεις το bug με απλή JavaScript. Κάθε handler αλλάζει τα δεδομένα και μετά καλεί μία συνάρτηση `render()` που φέρνει κάθε μέρος της σελίδας που επηρεάζεται στην τρέχουσα κατάσταση.

Η πλήρης native εκδοχή αντικαθιστά το σύντομο script. Έρχεται σε τρία κομμάτια. Βάλε τα στο `tasks.js` με αυτή τη σειρά.

Το πρώτο κομμάτι έχει:

- τα elements
- την κατάσταση
- μια συνάρτηση που φτιάχνει μία γραμμή

```js
const form = document.querySelector("#task-form");
const titleInput = document.querySelector("#task-title");
const filterSelect = document.querySelector("#task-filter");
const list = document.querySelector("#task-list");
const remainingCount = document.querySelector("#remaining-count");
const emptyMessage = document.querySelector("#empty-message");

const tasks = [];
const rows = new Map();
let nextId = 1;
let filter = "all";

function createRow(task) {
  const element = document.createElement("li");
  const label = document.createElement("label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  const title = document.createElement("span");
  title.textContent = task.title;

  label.append(checkbox, " ", title);
  element.append(label);

  checkbox.addEventListener("change", () => {
    task.done = checkbox.checked;
    render();

    if (element.hidden) {
      filterSelect.focus();
    }
  });

  return { element, checkbox };
}
```

Τι να προσέξεις:

- Τα `tasks` και `filter` είναι η πηγή αλήθειας.
- Ένα **Map** αποθηκεύει τιμές και τις βρίσκει με βάση τα κλειδιά τους. Το `rows` αντιστοιχίζει το ID κάθε εργασίας στο `<li>` και στο checkbox εκείνης της εργασίας, ώστε η `render()` να βρίσκει μια υπάρχουσα γραμμή αντί να φτιάχνει νέα. Το `rows` θυμάται μόνο elements. Δεν κρατά δικό του αντίγραφο των δεδομένων της εργασίας.
- Ο handler του checkbox αλλάζει το `task.done` και μετά καλεί την `render()`. Δεν αγγίζει ο ίδιος το count ή το φίλτρο.
- Αν η ολοκλήρωση μιας εργασίας κρύβει τη γραμμή της (για παράδειγμα όταν είναι επιλεγμένο το φίλτρο Active), το checkbox που είχε το focus του πληκτρολογίου εξαφανίζεται. Ο handler μεταφέρει το focus στο φίλτρο, ώστε ένας χρήστης πληκτρολογίου να μη μείνει πάνω σε ένα control που χάθηκε.

Μετά, η συνάρτηση που φέρνει τη σελίδα στην τρέχουσα κατάσταση:

```js
function render() {
  let remaining = 0;
  let visibleCount = 0;
  filterSelect.value = filter;

  for (const task of tasks) {
    let row = rows.get(task.id);
    if (row === undefined) {
      row = createRow(task);
      rows.set(task.id, row);
      list.append(row.element);
    }

    if (!task.done) {
      remaining += 1;
    }

    let visible = true;
    if (filter === "active") {
      visible = !task.done;
    } else if (filter === "completed") {
      visible = task.done;
    }

    row.checkbox.checked = task.done;
    row.element.hidden = !visible;
    if (visible) {
      visibleCount += 1;
    }
  }

  remainingCount.textContent = "Remaining tasks: " + remaining;
  emptyMessage.hidden = visibleCount > 0;
}
```

Τι να προσέξεις:

- Το count υπολογίζεται από **όλες** τις εργασίες, πριν εφαρμοστεί το φίλτρο. Η αλλαγή φίλτρου δεν αλλάζει το πόσες εργασίες απομένουν.
- Κάθε γραμμή φτιάχνεται μία φορά, την πρώτη φορά που η `render()` βλέπει την εργασία της, και μετά ξαναχρησιμοποιείται. Έτσι ένα checkbox μένει το ίδιο element, και κρατά το focus του πληκτρολογίου, όσο η γραμμή του είναι ορατή.
- Οι γραμμές που αποκλείει το φίλτρο μένουν στη λίστα με το attribute `hidden`. Ο browser κρύβει τα elements με `hidden` εφαρμόζοντας `display: none`. Αν γράψεις αργότερα CSS που ορίζει `display` στις γραμμές, αυτός ο κανόνας υπερισχύει του `hidden`. Γι' αυτό βεβαιώσου ότι οι κρυμμένες γραμμές εξακολουθούν να εξαφανίζονται.

Τέλος, οι handlers για τη φόρμα και το φίλτρο:

```js
titleInput.addEventListener("input", () => {
  titleInput.setCustomValidity("");
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = titleInput.value.trim();

  if (title === "") {
    titleInput.setCustomValidity("Enter a task title, not just spaces.");
    titleInput.reportValidity();
    return;
  }

  const task = { id: nextId, title, done: false };
  nextId += 1;
  tasks.push(task);
  render();

  titleInput.value = "";
  titleInput.focus();
});

filterSelect.addEventListener("change", () => {
  const value = filterSelect.value;
  if (value !== "all" && value !== "active" && value !== "completed") {
    throw new Error("Unknown task filter");
  }

  filter = value;
  render();
});

render();
```

Τι να προσέξεις:

- Το `event.preventDefault()` σταματά την υποβολή της φόρμας από τον ίδιο τον browser, δηλαδή το reload της σελίδας που περιγράφηκε πριν.
- Το `required` απορρίπτει ήδη έναν κενό τίτλο. Ένας τίτλος μόνο με κενά όμως περνά. Το `trim()` αφαιρεί τα κενά γύρω από το κείμενο. Αν δεν μείνει τίποτα, το `setCustomValidity` σημειώνει το input ως άκυρο με εκείνο το μήνυμα. Μετά το `reportValidity` δείχνει το συνηθισμένο συννεφάκι validation του browser. Η πληκτρολόγηση καθαρίζει ξανά το μήνυμα, οπότε η επόμενη προσπάθεια ελέγχεται από την αρχή.
- Κάθε handler ακολουθεί το ίδιο μοτίβο: αλλάζει το `tasks` ή το `filter`, και μετά καλεί την `render()`.

Αυτό το μοτίβο είναι η διόρθωση για το bug της αρχής. Η `render()` είναι ο μόνος κώδικας που γράφει:

- το count
- τα checkboxes
- ποιες γραμμές είναι ορατές

Έτσι δεν μπορούν να ξεσυγχρονιστούν.

Η `render()` όμως είναι ένας μικρός renderer γραμμένος για τρεις λειτουργίες:

- προσθήκη εργασίας
- σήμανση μιας εργασίας ως ολοκληρωμένης ή ξανά ως ενεργής
- φιλτράρισμα της λίστας

Οι handlers εκτελούν αυτές τις λειτουργίες. Η `render()` ενημερώνει τη σελίδα μετά από την καθεμία. Η διαγραφή μιας εργασίας θα χρειαζόταν κώδικα που αφαιρεί τη γραμμή της και την εγγραφή της στο `rows`. Η μετονομασία θα χρειαζόταν κώδικα που ανανεώνει το κείμενο του τίτλου.

### Η εκδοχή με jQuery {#the-jquery-version}

Η jQuery μπορεί να ακολουθήσει το ίδιο σχέδιο. Αυτά μένουν ίδια:

- τα δεδομένα
- το map `rows`
- η σειρά των λειτουργιών

Αυτό είναι το `createRow` με jQuery:

```js
function createRow(task) {
  const $element = $("<li>");
  const $label = $("<label>");
  const $checkbox = $("<input>").prop("type", "checkbox");
  const $title = $("<span>").text(task.title);

  $label.append($checkbox, " ", $title);
  $element.append($label);

  $checkbox.on("change", () => {
    task.done = $checkbox.prop("checked");
    render();

    const rowHidden = $element.prop("hidden");
    if (rowHidden) {
      $filterSelect[0].focus();
    }
  });

  return { $element, $checkbox };
}
```

Το υπόλοιπο script κάνει τις ίδιες αντικαταστάσεις:

| Native                                         | jQuery                                          |
| ---------------------------------------------- | ----------------------------------------------- |
| `document.querySelector("#task-list")`         | `$("#task-list")`                               |
| `row.checkbox.checked = task.done`             | `row.$checkbox.prop("checked", task.done)`      |
| `row.element.hidden = !visible`                | `row.$element.prop("hidden", !visible)`         |
| `remainingCount.textContent = text`            | `$remainingCount.text(text)`                    |
| `filterSelect.value` και `titleInput.value`    | `$filterSelect.val()` και `$titleInput.val()`   |
| `form.addEventListener("submit", handler)`     | `$form.on("submit", handler)`                   |
| `titleInput.reportValidity()`                  | `$titleInput[0].reportValidity()`               |

Το `.val()` διαβάζει την τιμή ενός input ή ενός select. Το `.val(newValue)` τη γράφει. Η jQuery δεν έχει μεθόδους για τα `setCustomValidity` και `reportValidity`, οπότε ο κώδικας τα καλεί, μαζί με το `focus()`, πάνω στο ίδιο το element του DOM. Το `[0]` παίρνει αυτό το element: το πρώτο element του DOM μέσα στο αντικείμενο jQuery. Το αντικείμενο jQuery και το element είναι δύο διαφορετικά αντικείμενα.

<details>
<summary>Το πλήρες <code>tasks.js</code> με jQuery</summary>

```js
const $form = $("#task-form");
const $titleInput = $("#task-title");
const $filterSelect = $("#task-filter");
const $list = $("#task-list");
const $remainingCount = $("#remaining-count");
const $emptyMessage = $("#empty-message");

const tasks = [];
const rows = new Map();
let nextId = 1;
let filter = "all";

function createRow(task) {
  const $element = $("<li>");
  const $label = $("<label>");
  const $checkbox = $("<input>").prop("type", "checkbox");
  const $title = $("<span>").text(task.title);

  $label.append($checkbox, " ", $title);
  $element.append($label);

  $checkbox.on("change", () => {
    task.done = $checkbox.prop("checked");
    render();

    const rowHidden = $element.prop("hidden");
    if (rowHidden) {
      $filterSelect[0].focus();
    }
  });

  return { $element, $checkbox };
}

function render() {
  let remaining = 0;
  let visibleCount = 0;
  $filterSelect.val(filter);

  for (const task of tasks) {
    let row = rows.get(task.id);
    if (row === undefined) {
      row = createRow(task);
      rows.set(task.id, row);
      $list.append(row.$element);
    }

    if (!task.done) {
      remaining += 1;
    }

    let visible = true;
    if (filter === "active") {
      visible = !task.done;
    } else if (filter === "completed") {
      visible = task.done;
    }

    row.$checkbox.prop("checked", task.done);
    row.$element.prop("hidden", !visible);
    if (visible) {
      visibleCount += 1;
    }
  }

  $remainingCount.text("Remaining tasks: " + remaining);
  $emptyMessage.prop("hidden", visibleCount > 0);
}

$titleInput.on("input", () => {
  $titleInput[0].setCustomValidity("");
});

$form.on("submit", (event) => {
  event.preventDefault();
  const title = $titleInput.val().trim();

  if (title === "") {
    $titleInput[0].setCustomValidity("Enter a task title, not just spaces.");
    $titleInput[0].reportValidity();
    return;
  }

  const task = { id: nextId, title, done: false };
  nextId += 1;
  tasks.push(task);
  render();

  $titleInput.val("");
  $titleInput[0].focus();
});

$filterSelect.on("change", () => {
  const value = $filterSelect.val();
  if (value !== "all" && value !== "active" && value !== "completed") {
    throw new Error("Unknown task filter");
  }

  filter = value;
  render();
});

render();
```

</details>

Για να το τρέξεις:

1. Κατέβασε το build της jQuery 4.0.0 για browsers.
2. Αποθήκευσέ το δίπλα στη σελίδα ως `jquery.min.js`.
3. Φόρτωσέ το πριν από το script σου, γιατί ο κώδικάς σου καλεί το `$` μόλις τρέξει:

```html
<script src="./jquery.min.js"></script>
<script type="module" src="./tasks.js"></script>
```

Άρα η jQuery αλλάζει τον τρόπο που κάθε γραμμή κώδικα μιλά στον browser. Αυτά είναι ακόμα δικός σου κώδικας:

- τα δεδομένα
- οι κανόνες ενημέρωσης
- η `render()`

Εσύ κρατάς ακόμα σε συμφωνία:

- το count
- τα checkboxes
- τις ορατές γραμμές

## Περιέγραψε το view με Angular {#describe-the-view-with-angular}

Δες τι πρέπει να δείχνει η σελίδα για οποιαδήποτε λίστα εργασιών:

- Μία γραμμή για κάθε εργασία που ταιριάζει με το επιλεγμένο φίλτρο.
- Ένα checkbox που είναι τσεκαρισμένο όταν το `done` εκείνης της εργασίας είναι `true`.
- Ένα count των εργασιών που δεν έχουν ολοκληρωθεί.
- Ένα μήνυμα για κενή λίστα όταν δεν είναι ορατή καμία γραμμή.

Στη native εκδοχή, αυτοί οι κανόνες είναι σκορπισμένοι μέσα στην `render()` ως εγγραφές στο DOM. Η Angular σε αφήνει να τους γράψεις μία φορά, ως περιγραφή της σελίδας. Τις εγγραφές στο DOM τις κάνει για σένα. Αυτό είναι το **declarative rendering** (δηλωτική απόδοση): περιγράφεις πώς πρέπει να είναι η σελίδα για τα τρέχοντα δεδομένα. Το framework αποφασίζει ποιες αλλαγές θα κάνει στο DOM ώστε η σελίδα να δείχνει τα τρέχοντα δεδομένα.

Τρεις λέξεις της Angular εμφανίζονται από εδώ και πέρα:

- Ένα **template** είναι το κείμενο που μοιάζει με HTML και περιγράφει τη σελίδα, με θέσεις για δεδομένα.
- Ένα **component** είναι μια κλάση TypeScript μαζί με το template της. Παρακάτω, είναι η κλάση `TaskBoard`.
- Το **view** είναι το πραγματικό DOM που χτίζει η Angular από το template.

Το declarative rendering δεν σημαίνει ότι δεν τρέχει κώδικας βήμα βήμα. Η Angular καλεί ακόμα μεθόδους του DOM όπως το `createElement` στο παρασκήνιο. Οι event handlers σου είναι ακόμα συνηθισμένος κώδικας βήμα βήμα. Αυτό που αλλάζει είναι ποιος γράφει τον κώδικα που κρατά τη σελίδα σε συμφωνία με τα δεδομένα.

### Σύνταξη template που θα δεις {#template-syntax-youll-see}

- Το `{{ remaining() }}` βάζει μια τιμή μέσα σε κείμενο.
- Το `[checked]="task.done"` κρατά την ιδιότητα `checked` του checkbox ίση με το `task.done`.
- Το `(change)="..."` τρέχει τον κώδικα μέσα στα εισαγωγικά όταν το element πυροδοτεί ένα event `change`.
- Το `@for (task of visibleTasks(); track task.id)` επαναλαμβάνει μια γραμμή για κάθε εργασία. Το `track task.id` λέει στην Angular ποια γραμμή ανήκει σε ποια εργασία.
- Το `#titleInput` δίνει στο element του input ένα όνομα που μπορεί να χρησιμοποιήσει άλλος κώδικας στο template, για παράδειγμα για να περάσει το element σε μια μέθοδο.

### Signals {#signals}

Το component αποθηκεύει τα δεδομένα του σε signals. Ένα **signal** είναι ένας φορέας που κρατά μια τιμή. Το διαβάζεις καλώντας το, όπως στο `tasks()`. Το αλλάζεις με `.set(newValue)` ή `.update(fn)`, όπου η `fn` παίρνει την τρέχουσα τιμή και επιστρέφει την επόμενη. Η Angular θυμάται ποια μέρη του template διαβάζουν κάθε signal και ενημερώνει αυτά τα μέρη όταν αλλάζει το signal.

Το `computed(...)` φτιάχνει ένα signal μόνο για ανάγνωση που η τιμή του υπολογίζεται από άλλα signals. Το `remaining` παρακάτω διαβάζει το `tasks()`, οπότε η Angular το ξαναϋπολογίζει όταν αλλάζει το `tasks`. Αλλιώς η Angular ξαναχρησιμοποιεί το τελευταίο αποτέλεσμα.

### Τι θα δεις στην TypeScript {#what-youll-see-in-the-typescript}

- Το `type TaskFilter = "all" | "active" | "completed"` είναι ένα **union type**: ένα `TaskFilter` μπορεί να είναι μόνο ένα από αυτά τα τρία strings.
- Το `interface Task { ... }` απαριθμεί τα πεδία που έχει κάθε αντικείμενο εργασίας. Τύποι σαν αυτούς υπάρχουν μόνο για τον compiler της TypeScript. Αφαιρούνται από τη JavaScript που τρέχει ο browser.
- Το `signal<Task[]>([])` φτιάχνει ένα signal που κρατά έναν πίνακα εργασιών και ξεκινά άδειο. Ο τύπος μέσα στις γωνιακές αγκύλες λέει τι κρατά το signal.
- Το `@Component({ ... })` είναι ένας **decorator**: συνδέει τον selector και το template με την κλάση που ακολουθεί.
- Το `this` μέσα σε μια μέθοδο σημαίνει το instance του component, οπότε το `this.tasks` είναι το signal `tasks` του component.
- Το `...` είναι το **spread syntax**. Το `[...current, task]` φτιάχνει νέο πίνακα με κάθε στοιχείο του `current` και μετά το `task`. Το `{ ...task, done }` φτιάχνει νέο αντικείμενο με όλες τις ιδιότητες του `task` και μετά ορίζει το `done` στη νέα τιμή.

Το spread μετράει εδώ γιατί ένα signal αποφασίζει αν άλλαξε η τιμή του συγκρίνοντας την παλιά και τη νέα τιμή με το `Object.is`, που ελέγχει αν είναι το ίδιο αντικείμενο, όχι αν έχει το ίδιο περιεχόμενο. Ένας νέος πίνακας μετράει ως αλλαγή. Αν αντί γι' αυτό έκανες push στον υπάρχοντα πίνακα, το signal θα κρατούσε ακόμα τον ίδιο πίνακα. Η Angular δεν θα ενημέρωνε τίποτα. Το [άρθρο για τις τιμές](/dump/blog/values-references-and-identity/#connect-the-model-to-angular) εξηγεί βήμα βήμα γιατί.

### Το component του task board {#the-task-board-component}

Το component ζει σε ένα αρχείο, το `task-board.ts`. Εδώ είναι σε τρία κομμάτια, και μετά από το καθένα τι να προσέξεις. Το πλήρες αρχείο ακολουθεί.

Πρώτα, τα δεδομένα. Αυτά είναι μέλη της κλάσης `TaskBoard`:

```ts
readonly tasks = signal<Task[]>([]);
readonly filter = signal<TaskFilter>("all");
private nextId = 1;

readonly remaining = computed(() => {
  let count = 0;
  for (const task of this.tasks()) {
    if (!task.done) {
      count += 1;
    }
  }
  return count;
});

readonly visibleTasks = computed(() => {
  const visible: Task[] = [];
  const filter = this.filter();

  for (const task of this.tasks()) {
    if (filter === "active" && task.done) {
      continue;
    }
    if (filter === "completed" && !task.done) {
      continue;
    }
    visible.push(task);
  }

  return visible;
});
```

Τι να προσέξεις:

- Τα `tasks` και `filter` είναι η πηγή αλήθειας, όπως ακριβώς ο πίνακας `tasks` και η μεταβλητή `filter` στη native εκδοχή.
- Τα `remaining` και `visibleTasks` έχουν τους ίδιους κανόνες με τη native `render()`: μετρούν τις εργασίες που δεν έχουν ολοκληρωθεί, και μετά διαλέγουν τις εργασίες που δείχνει το φίλτρο. Μόνο όμως υπολογίζουν τιμές. Κανένα από τα δύο δεν αγγίζει το DOM.

Μετά, το κομμάτι του template που δείχνει το φίλτρο και τη λίστα:

```html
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

<p id="remaining-count" aria-live="polite">Remaining tasks: {{ remaining() }}</p>
<ul id="task-list">
  @for (task of visibleTasks(); track task.id) {
    <li>
      <label>
        <input
          #checkbox
          type="checkbox"
          [checked]="task.done"
          (change)="setDone(task, checkbox.checked, filterSelect)"
        />
        <span>{{ task.title }}</span>
      </label>
    </li>
  }
</ul>
<p id="empty-message" [hidden]="visibleTasks().length > 0">No tasks to show.</p>
```

Τι να προσέξεις:

- Είναι το ίδιο HTML με πριν, συν bindings. Στο αρχείο, βρίσκεται στο string `template` του `@Component({ ... })`.
- Αυτά γράφονται μία φορά, ως εκφράσεις που διαβάζουν signals:
  - το count
  - οι γραμμές
  - το `checked` κάθε checkbox
  - το μήνυμα για κενή λίστα

  Τίποτα στο component δεν τα ξαναγράφει.
- Το `(change)` του checkbox περνά τρία πράγματα στο `setDone`:
  - την εργασία
  - τη νέα τιμή `checked` του checkbox
  - το element `<select>`, μέσω του ονόματός του `#filterSelect`

Τέλος, η μέθοδος που τρέχει όταν αλλάζει ένα checkbox:

```ts
setDone(taskToChange: Task, done: boolean, filterSelect: HTMLSelectElement): void {
  this.tasks.update((current) => {
    const next: Task[] = [];
    for (const task of current) {
      if (task.id === taskToChange.id) {
        next.push({ ...task, done });
      } else {
        next.push(task);
      }
    }
    return next;
  });

  const hideActiveTask = this.filter() === "active" && done;
  const hideCompletedTask = this.filter() === "completed" && !done;
  if (hideActiveTask || hideCompletedTask) {
    filterSelect.focus();
  }
}
```

Τι να προσέξεις:

- Το `setDone` φτιάχνει νέο πίνακα και αντικαθιστά την εργασία που άλλαξε με ένα νέο αντικείμενο που φτιάχνεται με `{ ...task, done }`. Αυτός ο νέος πίνακας είναι αυτό που λέει στο signal `tasks` ότι κάτι άλλαξε.
- Αν το τρέχον φίλτρο πρόκειται να αφαιρέσει τη γραμμή, η μέθοδος μεταφέρει το focus στο φίλτρο, όπως έκανε ο native handler. Όταν τρέχει αυτό, η Angular δεν έχει ενημερώσει ακόμα τη σελίδα, οπότε η γραμμή είναι ακόμα στην οθόνη. Επίσης δεν υπάρχει ένδειξη `hidden` για να ελέγξεις, όπως έκανε ο native κώδικας. Αντί γι' αυτό, η μέθοδος το συμπεραίνει από το φίλτρο και τη νέα τιμή του `done`.
- Τα `addTask` και `setFilter` ακολουθούν την ίδια ιδέα. Το `addTask` αποθηκεύει το `[...current, task]`. Το `setFilter` καλεί το `this.filter.set(value)`. Κανένα από τα δύο δεν ενημερώνει το ίδιο τη σελίδα.

<details>
<summary>Το πλήρες <code>task-board.ts</code></summary>

```ts
import { Component, computed, signal } from "@angular/core";

type TaskFilter = "all" | "active" | "completed";

interface Task {
  id: number;
  title: string;
  done: boolean;
}

@Component({
  selector: "task-board",
  template: `
    <main>
      <h1>Task notes</h1>

      <form id="task-form" (submit)="addTask($event, titleInput)">
        <label for="task-title">Task title</label>
        <input
          #titleInput
          id="task-title"
          name="title"
          type="text"
          required
          (input)="titleInput.setCustomValidity('')"
        />
        <button type="submit">Add task</button>
      </form>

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

      <p id="remaining-count" aria-live="polite">Remaining tasks: {{ remaining() }}</p>
      <ul id="task-list">
        @for (task of visibleTasks(); track task.id) {
          <li>
            <label>
              <input
                #checkbox
                type="checkbox"
                [checked]="task.done"
                (change)="setDone(task, checkbox.checked, filterSelect)"
              />
              <span>{{ task.title }}</span>
            </label>
          </li>
        }
      </ul>
      <p id="empty-message" [hidden]="visibleTasks().length > 0">No tasks to show.</p>
    </main>
  `,
})
export class TaskBoard {
  readonly tasks = signal<Task[]>([]);
  readonly filter = signal<TaskFilter>("all");
  private nextId = 1;

  readonly remaining = computed(() => {
    let count = 0;
    for (const task of this.tasks()) {
      if (!task.done) {
        count += 1;
      }
    }
    return count;
  });

  readonly visibleTasks = computed(() => {
    const visible: Task[] = [];
    const filter = this.filter();

    for (const task of this.tasks()) {
      if (filter === "active" && task.done) {
        continue;
      }
      if (filter === "completed" && !task.done) {
        continue;
      }
      visible.push(task);
    }

    return visible;
  });

  addTask(event: Event, titleInput: HTMLInputElement): void {
    event.preventDefault();
    const title = titleInput.value.trim();

    if (title === "") {
      titleInput.setCustomValidity("Enter a task title, not just spaces.");
      titleInput.reportValidity();
      return;
    }

    const task: Task = { id: this.nextId, title, done: false };
    this.nextId += 1;
    this.tasks.update((current) => {
      return [...current, task];
    });

    titleInput.value = "";
    titleInput.focus();
  }

  setFilter(value: string): void {
    if (value !== "all" && value !== "active" && value !== "completed") {
      throw new Error("Unknown task filter");
    }
    this.filter.set(value);
  }

  setDone(taskToChange: Task, done: boolean, filterSelect: HTMLSelectElement): void {
    this.tasks.update((current) => {
      const next: Task[] = [];
      for (const task of current) {
        if (task.id === taskToChange.id) {
          next.push({ ...task, done });
        } else {
          next.push(task);
        }
      }
      return next;
    });

    const hideActiveTask = this.filter() === "active" && done;
    const hideCompletedTask = this.filter() === "completed" && !done;
    if (hideActiveTask || hideCompletedTask) {
      filterSelect.focus();
    }
  }
}
```

</details>

Για να το κάνεις root component της εφαρμογής, ξεκίνα το από το `main.ts`. **Bootstrapping** σημαίνει ότι ζητάς από την Angular να ξεκινήσει την εφαρμογή και να δημιουργήσει εκείνο το πρώτο component:

```ts
import { bootstrapApplication } from "@angular/platform-browser";
import { TaskBoard } from "./task-board";

bootstrapApplication(TaskBoard);
```

Το `index.html` της σελίδας χρειάζεται ένα element `<task-board></task-board>`. Η Angular αποδίδει (render) το component μέσα του. Σε μια υπάρχουσα εφαρμογή, κάνε αντί γι' αυτό import το `TaskBoard` σε ένα γονικό component και χρησιμοποίησε το `<task-board />` στο template του γονικού.

### Ακολούθησε μια ολοκλήρωση μέσα στον κώδικα {#follow-one-completion-through-the-code}

Αυτό συμβαίνει όταν τσεκάρεις το κουτί μιας εργασίας:

1. Το binding `(change)` καλεί το `setDone(task, checkbox.checked, filterSelect)`.
2. Το `setDone` φτιάχνει νέο πίνακα. Η εργασία που άλλαξε γίνεται νέο αντικείμενο με τη νέα τιμή `done`. Κάθε άλλη εργασία είναι το ίδιο αντικείμενο με πριν.
3. Το `this.tasks.update(...)` αποθηκεύει αυτόν τον πίνακα. Είναι διαφορετικός πίνακας από τον παλιό, οπότε το signal καταγράφει αλλαγή. Η Angular σημειώνει ότι τα `remaining` και `visibleTasks`, που διαβάζουν και τα δύο το `tasks()`, χρειάζονται νέο υπολογισμό.
4. Μετά η Angular ενημερώνει τη σελίδα:
   - Ξαναϋπολογίζει τα `remaining` και `visibleTasks`.
   - Ξαναγράφει το κείμενο «Remaining tasks».
   - Ενημερώνει τη λίστα. Με το φίλτρο Active, αφαιρεί το `<li>` της ολοκληρωμένης εργασίας.

Πρόσεξε τι δεν υπάρχει στο component: κανένα `querySelector` για την παράγραφο του count, και κανένα map με elements γραμμών. Το count γράφεται μία φορά στο template. Το `track task.id` κάνει τη δουλειά που έκανε το map `rows`. Ακόμα κι όταν μια εργασία αντικαθίσταται από νέο αντικείμενο, το ID της μένει ίδιο, οπότε η Angular κρατά την υπάρχουσα γραμμή εκείνης της εργασίας και την ενημερώνει αντί να ξαναχτίσει τη λίστα.

Το DOM καταλήγει λίγο διαφορετικό από τη native εκδοχή. Η native εκδοχή και η εκδοχή με jQuery κρατούν στη λίστα τις γραμμές που αποκλείει το φίλτρο και τις κρύβουν. Η Angular τις αφαιρεί και τις ξαναφτιάχνει όταν το φίλτρο αλλάξει πίσω. Αυτό που βλέπει ο χρήστης είναι το ίδιο.

Οι handlers καλούν ακόμα απευθείας μεθόδους του DOM:

- `focus()`
- `setCustomValidity()`
- `reportValidity()`

Αυτό είναι εντάξει. Η Angular δεν έχει σύνταξη template για τη μεταφορά του focus ή για την εμφάνιση του συννεφακιού validation του browser. Ο γενικός κανόνας είναι να αφήνεις ήσυχα τα μέρη που περιγράφει το template:

- τις γραμμές
- τα checkboxes
- το κείμενο του count

Αν τα αλλάξεις με το χέρι, η Angular δεν μαθαίνει για την αλλαγή. Τότε η σελίδα και τα signals μπορούν να διαφωνήσουν ξανά.

## Τι αναλαμβάνει η Angular και τι όχι {#what-angular-takes-over-and-what-it-doesnt}

Η Angular χρησιμοποιεί το template για να κρατά τη σελίδα σε συμφωνία με τις τιμές των signals:

- ενημερώνει το κείμενο
- ενημερώνει τις ιδιότητες
- συνδέει τους event listeners
- ενημερώνει τις γραμμές του `@for`

Ο κώδικάς σου ορίζει ακόμα:

- τι είναι μια εργασία
- πώς δουλεύει το φίλτρο
- τι σημαίνει η ολοκλήρωση μιας εργασίας

Η Angular αναλαμβάνει επίσης την αφαίρεση όσων δημιούργησε από το template. Ένα component δημιουργείται όταν εμφανίζεται στη σελίδα και καταστρέφεται όταν αφαιρείται. Η Angular αφαιρεί τους event listeners του template του όταν καταστρέφεται το component. Ό,τι ξεκινάς μόνος σου, όπως έναν timer με `setInterval` ή έναν listener στο `window`, συνεχίζει να τρέχει μέχρι να το σταματήσεις. Με το `DestroyRef` μπορείς να σταματήσεις τον timer ή να αφαιρέσεις τον listener όταν η Angular καταστρέψει το component. Ο [οδηγός για τον κύκλο ζωής](https://angular.dev/guide/components/lifecycle) δείχνει πώς.

Στη native εκδοχή και στην εκδοχή με jQuery δεν χρειάζεται ποτέ να αφαιρέσεις τις γραμμές ή τους listeners, γιατί ζουν όσο είναι ανοιχτή η σελίδα. Αν τις έκανες widgets που προστίθενται και αφαιρούνται πολλές φορές σε μία σελίδα, θα έπρεπε να αφαιρείς μόνος σου τους listeners τους και τις εγγραφές τους στο `rows`. Το κρύψιμο μιας γραμμής δεν κάνει κανένα από τα δύο.

Η βοήθεια της Angular έχει κόστος:

- μια εξάρτηση
- ένα βήμα build
- σύνταξη template
- κανόνες για το πώς τα signals αντιλαμβάνονται τις αλλαγές

Αν παραβείς αυτούς τους κανόνες, για παράδειγμα αλλάζοντας ένα αντικείμενο μέσα σε signal αντί να το αντικαταστήσεις, η οθόνη δείχνει πάλι παλιά τιμή. Το [άρθρο για το change detection στην Angular](/dump/blog/angular-change-detection/) καλύπτει πώς αποφασίζει η Angular τι θα ενημερώσει.

## Πού ταιριάζουν οι single-page applications {#where-single-page-applications-fit}

Και οι τρεις εκδοχές προσθέτουν συμπεριφορά σε μία σελίδα. Καμία δεν χρειάζεται να αλλάξει ό,τι υπάρχει στη γραμμή διευθύνσεων.

Μια **single-page application (SPA)** πάει πιο πέρα. Ο browser φορτώνει ένα έγγραφο. Η JavaScript σου χειρίζεται τη μετακίνηση ανάμεσα στις οθόνες. Όταν κάποιος πατά έναν σύνδεσμο μέσα στην εφαρμογή, ένας **router**, δηλαδή κώδικας που αντιστοιχίζει διευθύνσεις σε οθόνες, αλλάζει την οθόνη επιτόπου αντί να αφήσει τον browser να φορτώσει νέα σελίδα.

Σε μια SPA ο κώδικάς σου πρέπει να παίρνει περισσότερες αποφάσεις. Φαντάσου ότι το task board γίνεται μία οθόνη στο `/tasks`, δίπλα σε μια οθόνη ρυθμίσεων στο `/settings`. Κάποιος:

1. διαλέγει το φίλτρο Completed
2. ανοίγει την οθόνη ρυθμίσεων
3. πατά το κουμπί επιστροφής του browser

Όταν ο χρήστης επιστρέψει στο task board, πρέπει να είναι ακόμα επιλεγμένο το φίλτρο Completed; Με τις συνηθισμένες σελίδες, αυτό το απαντούν μαζί ο browser και ο server. Σε μια SPA, πρέπει να το απαντήσει ο κώδικάς σου, για παράδειγμα βάζοντας το φίλτρο στη διεύθυνση ως `/tasks?filter=completed`. Το [άρθρο για τα URLs ως κατάσταση της εφαρμογής](/dump/blog/urls-as-application-state/) καλύπτει αυτή την επιλογή. Το ίδιο ισχύει για:

- τις καταστάσεις φόρτωσης
- το πού πηγαίνει το focus μετά από αλλαγή οθόνης
- ποιοι timers σταματούν όταν φεύγει μια οθόνη

Η χρήση της Angular δεν κάνει ένα site SPA. Μπορείς να βάλεις ένα Angular component σε μία συνηθισμένη σελίδα που αποδίδεται στον server. Μπορείς επίσης να φτιάξεις πλοήγηση στον client χωρίς Angular. Για το πώς παράγεται το πρώτο HTML μιας σελίδας, δες το [άρθρο για το από πού έρχεται το HTML](/dump/blog/html-rendering-methods/).

## Σύγκριση των τριών εκδοχών {#compare-the-three-versions}

|                                           | Native JavaScript                     | jQuery                                    | Angular                                         |
| ----------------------------------------- | ------------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| Πού ζουν οι εργασίες                      | Ένας πίνακας `tasks` στο script σου   | Ένας πίνακας `tasks` στο script σου       | Ένα signal `tasks` στο component                |
| Ποιος γράφει το count και τις γραμμές στη σελίδα | Η `render()` σου, με μεθόδους DOM | Η `render()` σου, με μεθόδους jQuery | Η Angular, από το template                      |
| Τι πρέπει να μάθει ένας συνάδελφος        | Τις μεθόδους DOM και την `render()` σου | Τις μεθόδους της jQuery και την `render()` σου | Templates, signals, και πώς ξεκινούν τα components |
| Τι χρειάζεται για να προσθέσεις διαγραφή εργασίας | Αφαίρεση και της γραμμής και της εγγραφής της στο `rows` | Αφαίρεση και της γραμμής και της εγγραφής της στο `rows` | Αφαίρεση της εργασίας από τον πίνακα `tasks` |

Τρία μέρη της σελίδας πρέπει να μένουν συνεπή:

- το count
- οι γραμμές
- το φίλτρο

Με native JavaScript και jQuery, τα κρατά συνεπή η συνάρτηση `render()` σου. Αυτή τη συνάρτηση τη γράφεις εσύ. Με την Angular, περιγράφεις αυτές τις σχέσεις μία φορά στο template. Η Angular κρατά τη σελίδα ενημερωμένη με βάση το template. Και στις τρεις εκδοχές ο κώδικάς σου αγγίζει ακόμα το DOM. Με jQuery ή native JavaScript, μία κλήση στη `render()` στο κατάλληλο σημείο αρκεί για να μένουν απόλυτα συνεπή το count, οι γραμμές και το φίλτρο. Η διαφορά είναι πού ζει ο κώδικας του συντονισμού και ποιος τον συντηρεί.

## Τελικός έλεγχος {#closing-check}

1. Ένας handler σε jQuery αλλάζει ένα αντικείμενο εργασίας, αλλά το count των εργασιών που απομένουν μένει με παλιά τιμή. Τι λείπει;
2. Μια native εφαρμογή καλεί μία συνάρτηση `render()` μετά από κάθε αλλαγή. Χρειάζεται framework για να μένει συνεπής;
3. Γιατί το `setDone` της Angular φτιάχνει νέο πίνακα αντί να αλλάξει το `task.done` στο υπάρχον αντικείμενο;

Έλεγξε τη σκέψη σου:

- Ένας κανόνας που υπολογίζει το count από τις εργασίες, και κώδικας που τον τρέχει μετά την αλλαγή. Η jQuery εκτελεί μόνο τις λειτουργίες στο DOM που της ζητάς.
- Όχι. Ένας renderer που τον καλεί κάθε handler την κρατά συνεπή. Ένα framework αξίζει το κόστος του όταν υπάρχουν αρκετά μέρη της διεπαφής που επαναλαμβάνονται και επηρεάζουν το ένα το άλλο, ώστε να κοστίζει να γράφεις και να συντηρείς τη `render()` με το χέρι.
- Το signal συγκρίνει την παλιά και τη νέα τιμή με βάση την ταυτότητα. Ένας νέος πίνακας λέει στην Angular ότι το `tasks` άλλαξε. Η αλλαγή μιας ιδιότητας μέσα στον ίδιο πίνακα δεν θα το έλεγε.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [jQuery: επισκόπηση της βιβλιοθήκης](https://jquery.com/)
- [jQuery: event handlers με το on](https://api.jquery.com/on/)
- [jQuery: ιδιότητες του DOM με το prop](https://api.jquery.com/prop/)
- [jQuery: περιεχόμενο κειμένου](https://api.jquery.com/text/)
- [jQuery: τιμές των inputs](https://api.jquery.com/val/)
- [jQuery: αναβάθμιση στην 4.0 και οι αλλαγές στην υποστήριξη browsers](https://jquery.com/upgrade-guide/4.0/)
- [MDN: modules της JavaScript](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules)
- [MDN: spread syntax](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Spread_syntax)
- [Angular: bindings στο template](https://angular.dev/guide/templates/binding)
- [Angular: επαναλαμβανόμενα views και tracking](https://angular.dev/guide/templates/control-flow)
- [Angular: signals και παράγωγες τιμές](https://angular.dev/guide/signals)
- [Angular: κύκλος ζωής και καταστροφή των components](https://angular.dev/guide/components/lifecycle)
- [MDN: constraint validation](https://developer.mozilla.org/en-US/docs/Web/HTML/Guides/Constraint_validation)
- [MDN: το attribute hidden και το display](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/hidden)
