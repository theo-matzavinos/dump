---
title: "Τι γίνεται όταν κάνεις κλικ: HTML, το DOM και η συμπεριφορά του browser"
description: "Ακολούθησε μια μικρή φόρμα εργασιών από το HTML στο ζωντανό DOM, μέσα από τη διάδοση των events και τις προεπιλεγμένες ενέργειες, και μετά φτιάξε την ίδια αλληλεπίδραση σε Angular."
pubDate: "2026-10-01"
updatedDate: "2026-11-24"
tags:
  - html
  - dom
  - events
  - angular
audience:
  - frontend
---

Προσθέτεις έναν click handler στο κουμπί μιας φόρμας. Ο handler τρέχει. Μετά όλη η σελίδα φορτώνει ξανά ούτως ή άλλως. Ένας listener που έβαλες στη φόρμα τρέχει όταν κάποιος πατά το κουμπί μέσα της. Τα DevTools δείχνουν το input με `value="Read the DOM"`. Το πλαίσιο στην οθόνη όμως γράφει ξεκάθαρα κάτι άλλο.

Καθένα από αυτά έρχεται από διαφορετικό επίπεδο του browser:

- το HTML που έγραψες
- τα ζωντανά αντικείμενα που φτιάχνει ο browser από αυτό
- τα events που ταξιδεύουν μέσα από αυτά τα αντικείμενα

Αυτό το άρθρο φτιάχνει μια μικρή φόρμα εργασιών, πρώτα με σκέτο HTML και JavaScript και μετά σε Angular. Στην πορεία, το άρθρο παρακολουθεί κάθε επίπεδο στη δουλειά. Στο τέλος, και οι τρεις εκπλήξεις έχουν μια απλή εξήγηση.

Για να ακολουθήσεις, πρέπει να αναγνωρίζεις τα tags του HTML και τα βασικά της JavaScript (μεταβλητές, συναρτήσεις, αντικείμενα). Το [άρθρο για τις στρατηγικές απόδοσης](/dump/blog/html-rendering-methods/) εξηγεί από πού έρχεται το HTML μιας σελίδας. Αυτό εδώ ξεκινά από τη στιγμή που αυτό το HTML φτάνει στον browser. Δεν υπάρχει backend: οι εργασίες υπάρχουν μόνο όσο είναι ανοιχτή η σελίδα.

Το παράδειγμα σε Angular χρησιμοποιεί Angular 22.2. Όλα τα παραδείγματα χρησιμοποιούν συνηθισμένα εμφωλευμένα elements. Το Shadow DOM αλλάζει κάποιους από τους κανόνες των events και δεν καλύπτεται εδώ.

## Περιεχόμενα {#contents}

1. [Ξεκίνα με μια απλή φόρμα HTML](#start-with-a-plain-html-form)
2. [Ο browser φτιάχνει ένα ζωντανό δέντρο αντικειμένων](#the-browser-builds-a-live-object-tree)
3. [Τα events αναφέρουν τι συνέβη](#events-report-what-happened)
4. [Τα events ταξιδεύουν προς τα κάτω και πίσω προς τα πάνω στο δέντρο](#events-travel-down-and-back-up-the-tree)
5. [Ακύρωση της προεπιλεγμένης ενέργειας του browser](#cancel-the-browsers-default-action)
6. [Άφησε τη λίστα να χειρίζεται τα κλικ στις γραμμές της](#let-the-list-handle-clicks-on-its-rows)
7. [Πώς σταματάς ένα event πριν ταξιδέψει παραπέρα](#stop-an-event-from-traveling-further)
8. [Η ίδια φόρμα σε Angular](#the-same-form-in-angular)
9. [Πίσω στις τρεις εκπλήξεις](#back-to-the-three-surprises)

## Ξεκίνα με μια απλή φόρμα HTML {#start-with-a-plain-html-form}

Φτιάξε έναν νέο φάκελο και αποθήκευσε αυτό ως `index.html` μέσα του:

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
        <input id="task-title" name="title" type="text" value="Read the DOM" required />
        <button id="add-task" type="submit">
          <span id="add-label">Add task</span>
        </button>
      </form>
      <ul id="task-list"></ul>
    </main>
  </body>
</html>
```

Μετά σέρβιρε τον φάκελο με έναν μικρό τοπικό web server. Μέσα από τον φάκελο, τρέξε:

```sh
npx serve .
```

Το `npx` έρχεται μαζί με το Node.js. Την πρώτη φορά, ζητά να κατεβάσει το πακέτο `serve` (απάντησε `y`). Μετά το `serve` τυπώνει τη διεύθυνση που πρέπει να ανοίξεις, συνήθως `http://localhost:3000`. Αν έχεις Python, το `python3 -m http.server 8000` κάνει την ίδια δουλειά στο `http://localhost:8000`. Άφησε τον server να τρέχει όσο δουλεύεις με το άρθρο. Τα επόμενα παραδείγματα φορτώνουν ένα JavaScript module. Ο browser δεν φορτώνει modules σε μια σελίδα που άνοιξε κατευθείαν από τον δίσκο, οπότε είναι πιο εύκολο να σερβίρεις τη σελίδα από την αρχή.

### Τα elements έρχονται με συμπεριφορά {#elements-come-with-behavior}

Ένα **element** είναι ένα κομμάτι του εγγράφου, όπως η φόρμα ή το input. Τα **attributes** του το ρυθμίζουν. Καθένα από αυτά κάνει διαφορετική δουλειά:

- `type="text"`
- `name="title"`
- `required`

Τα elements μπορούν να περιέχουν κείμενο και άλλα elements. Εδώ, το κουμπί περιέχει ένα `span`, που περιέχει το κείμενο «Add task».

Όταν διαλέγεις ένα element, διαλέγεις μια συμπεριφορά, όχι μόνο μια εμφάνιση:

- Ένα link με `href` σε πηγαίνει σε άλλη διεύθυνση όταν το ενεργοποιείς.
- Ένα κουμπί μπορεί να πάρει το focus του πληκτρολογίου. Το Enter ή το Space το πατάει.
- Μια φόρμα ομαδοποιεί controls και ξέρει πώς να στείλει τις τιμές τους κάπου.
- Ένα label δίνει όνομα σε ένα control. Όταν το `for` του label ταιριάζει με το `id` του input, τα δύο συνδέονται, οπότε ένα κλικ στο «Task title» δίνει focus στο input.

Το input έχει και `id` και `name`. Τα χρησιμοποιούν διαφορετικά πράγματα. Το `id` είναι ο τρόπος με τον οποίο η σελίδα βρίσκει το element. Όλα αυτά το χρησιμοποιούν:

- το `for` του label
- το `querySelector` στη JavaScript
- οι selectors της CSS

Το `name` είναι το κλειδί που χρησιμοποιεί ο browser όταν στέλνει τις τιμές της φόρμας. Μπορείς να μετονομάσεις το ένα χωρίς να αγγίξεις το άλλο.

Τώρα πάτα Add task και κοίτα τη γραμμή διευθύνσεων. Με το `npx serve`, αλλάζει από

```text
http://localhost:3000/
```

σε

```text
http://localhost:3000/?title=Read+the+DOM
```

Η φόρμα δεν έχει attribute `action`, οπότε ο browser τη στέλνει στην τρέχουσα σελίδα. Με `method="get"`, ο browser βάζει την τιμή κάθε control που έχει όνομα στη διεύθυνση, μετά από ένα `?`. Αυτό το κομμάτι είναι το **query string**. Σε αυτό, το `title` είναι το `name` του input. Το `Read+the+DOM` είναι η τιμή του (ένα κενό γίνεται `+`). Ο browser φορτώνει ξανά τη σελίδα σε εκείνη τη διεύθυνση. (Με Python, το ίδιο γίνεται στη θύρα 8000.) Το input δείχνει ξανά την αρχική του τιμή επειδή φορτώθηκε ξανά η ίδια η σελίδα.

Τίποτα από αυτά δεν πρόσθεσε εργασία στη λίστα. Ο browser έκανε ό,τι κάνουν οι φόρμες από προεπιλογή: υπέβαλε τη φόρμα. Την προσθήκη ενός στοιχείου στη λίστα θα τη γράψεις μόνος σου σε λίγο.

Άδειασε το input και ξαναδοκίμασε. Αυτή τη φορά ο browser αρνείται να υποβάλει τη φόρμα και δείχνει ένα μήνυμα δίπλα στο πεδίο, εξαιτίας του `required`. Το validation έχει κι άλλες πλευρές. Αυτό που μετράει εδώ όμως είναι ότι το HTML σού δίνει συμπεριφορά που δουλεύει πριν γράψεις οποιαδήποτε JavaScript.

Αν φτιάξεις το ίδιο κουμπί από ένα `<div>`, τα χάνεις όλα αυτά:

- Ένα `<div>` δεν παίρνει το focus του πληκτρολογίου.
- Το Enter και το Space δεν το πατάνε.
- Ένα κλικ πάνω του δεν υποβάλλει τη φόρμα.

Θα έπρεπε να γράψεις μόνος σου το καθένα από αυτά.

## Ο browser φτιάχνει ένα ζωντανό δέντρο αντικειμένων {#the-browser-builds-a-live-object-tree}

Το HTML φτάνει ως κείμενο. Ο browser διαβάζει το markup και φτιάχνει ένα δέντρο αντικειμένων που η JavaScript μπορεί να διαβάσει και να αλλάξει. Από το markup, ο browser διαβάζει:

- τα tags
- τα attributes
- την εμφώλευση

Το διάβασμα του markup και το χτίσιμο του δέντρου λέγονται μαζί **parsing**. Τα αντικείμενα ακολουθούν ένα πρότυπο που λέγεται **Document Object Model**, ή **DOM**.

Ένα **node** είναι ένα αντικείμενο σε αυτό το δέντρο. Όλα αυτά είναι nodes:

- το ίδιο το έγγραφο
- κάθε element
- κάθε κομμάτι κειμένου

```mermaid
flowchart LR
    A[Αρχικό κείμενο HTML] --> B[Parsing από τον browser]
    B --> C[Ζωντανό δέντρο DOM]
    D[JavaScript] -->|διαβάζει και αλλάζει| C
    E[Αλληλεπίδραση χρήστη] -->|αλλάζει την κατάσταση των controls| C
```

Ένα απλοποιημένο κομμάτι του δέντρου μοιάζει έτσι:

```text
document
└─ html
   └─ body
      └─ main
         ├─ h1
         │  └─ #text "Task notes"
         ├─ form
         │  ├─ label
         │  ├─ input
         │  └─ button
         │     └─ span
         │        └─ #text "Add task"
         └─ ul
```

Το πραγματικό δέντρο περιέχει επίσης:

- το head
- το doctype
- text nodes για τα κενά ανάμεσα στα tags

Η φόρμα είναι ο **γονέας** (parent) του κουμπιού: το element που βρίσκεται αμέσως γύρω του. Το input και το κουμπί είναι **αδέλφια** (siblings) επειδή έχουν τον ίδιο γονέα. Το span είναι **παιδί** (child) του κουμπιού. Αυτά τα elements είναι οι **πρόγονοι** (ancestors) του span:

- το κουμπί
- η φόρμα
- το element main
- το element body
- το element html

Για να τους βρεις, ξεκίνα από το span και ακολούθησε τους γονείς προς τα πάνω.

Άνοιξε τα εργαλεία για developers του browser σου (**DevTools**, συνήθως με F12) και βρες την καρτέλα Console. Τρέχει JavaScript πάνω στη σελίδα που είναι ανοιχτή. Άλλαξε την επικεφαλίδα:

```js
document.querySelector("h1").textContent = "Tasks for today";
```

Το `querySelector("h1")` βρίσκει το πρώτο element `h1`. Ένας selector όπως το `"#task-title"` βρίσκει το element που έχει `id` ίσο με `task-title`. Η ανάθεση στο `textContent` αντικαθιστά το κείμενο του element στο ζωντανό δέντρο. Η σελίδα ενημερώνεται για να ταιριάζει.

Το `index.html` σου γράφει ακόμα «Task notes». Το DOM είναι το αντίγραφο εργασίας της σελίδας που κρατά ο browser. Το View Source δείχνει το αρχείο HTML όπως κατέβηκε. Το panel Elements στα DevTools δείχνει το τρέχον δέντρο. Το αρχείο και το δέντρο μπορεί επίσης να διαφέρουν όταν ο browser διορθώνει λάθος εμφώλευση κατά το parsing.

### Τα attributes και οι ιδιότητες κρατούν διαφορετική κατάσταση {#attributes-and-properties-hold-different-state}

Ένα **attribute** γράφεται στο markup, όπως το `value="Read the DOM"`. Μια **ιδιότητα** (property) είναι μια τιμή στο αντικείμενο της JavaScript, που τη διαβάζεις ή τη γράφεις με σύνταξη όπως `input.value`. Τα ονόματα ταιριάζουν. Σε ένα input κειμένου όμως, κρατούν διαφορετικά πράγματα.

Δοκίμασε αυτό στην κονσόλα:

```js
const titleInput = document.querySelector("#task-title");

titleInput.value = "Inspect event propagation";

console.log(titleInput.getAttribute("value")); // "Read the DOM"
console.log(titleInput.value); // "Inspect event propagation"
```

Σε ένα input κειμένου:

- Το **attribute** `value` είναι η αρχική τιμή, αυτή που δείχνει το input όταν φορτώνει η σελίδα.
- Η **ιδιότητα** `.value` είναι ό,τι υπάρχει στο πλαίσιο αυτή τη στιγμή.

Η πληκτρολόγηση αλλάζει την ιδιότητα και αφήνει το attribute όπως είναι. Οπότε αν διαβάσεις το attribute για να μάθεις τι πληκτρολόγησε ο χρήστης, παίρνεις την αρχική τιμή. Αυτή είναι η τρίτη έκπληξη της αρχής. Το panel Elements δείχνει attributes. Το πλαίσιο δείχνει την ιδιότητα.

Μια λεπτομέρεια: σε ένα input που μόλις φορτώθηκε, τα δύο μοιάζουν συνδεδεμένα. Φόρτωσε ξανά τη σελίδα και τρέξε `document.querySelector("#task-title").setAttribute("value", "x")`. Το πλαίσιο δείχνει «x». Μόλις όμως ο χρήστης αλλάξει το πεδίο, ή κώδικας αναθέσει στο `.value`, η σύνδεση σπάει. Μετά από αυτό, η αλλαγή του attribute αλλάζει μόνο την αρχική τιμή. Το πλαίσιο κρατά το κείμενό του. Άρα διάβαζε το `.value` για ό,τι υπάρχει στο πλαίσιο. Αντιμετώπιζε το attribute ως την προεπιλογή.

Επίσης, η ανάθεση στο `.value` από JavaScript δεν πυροδοτεί event `input`. Η αλλαγή μιας τιμής και η ανακοίνωση ότι άλλαξε είναι ξεχωριστά πράγματα. Τα events είναι ο τρόπος με τον οποίο ο browser ανακοινώνει τι συνέβη.

## Τα events αναφέρουν τι συνέβη {#events-report-what-happened}

Όταν κάτι συμβαίνει στη σελίδα, όπως ένα κλικ ή μια αλλαγή σε ένα input, ο browser δημιουργεί ένα **αντικείμενο event** που το περιγράφει.

Ένας **event listener** είναι μια συνάρτηση που δίνεις στον browser. Του ζητάς να την καλέσει όταν ένα συγκεκριμένο είδος event φτάσει σε ένα συγκεκριμένο element. Το `addEventListener` καταχωρεί έναν:

```js
document.querySelector("#task-title").addEventListener("input", (event) => {
  console.log(event.type, event.currentTarget.value);
});
```

Επικόλλησέ το στην κονσόλα και πληκτρολόγησε στο πεδίο. Κάθε πάτημα πλήκτρου κάνει log το `input` και το τρέχον κείμενο του πλαισίου.

Το `(event) => { ... }` είναι μια **arrow function**: ένας σύντομος τρόπος να γράψεις μια συνάρτηση. Το κομμάτι στις παρενθέσεις είναι η παράμετρός της. Το κομμάτι στα άγκιστρα είναι το σώμα της. Δεν την καλείς εσύ. Ο browser την καλεί κάθε φορά που φτάνει ένα event `input` και της περνά το αντικείμενο event ως `event`. Το `event.currentTarget` είναι το element στο οποίο έβαλες τον listener, εδώ το input. Μια επόμενη ενότητα δείχνει πότε σε βοηθά να διαβάζεις το `event.currentTarget`.

Τρία είδη events μετράνε για τη φόρμα εργασιών:

- Το **`click`** πυροδοτείται όταν ενεργοποιείται το κουμπί. Αυτό περιλαμβάνει:
  - ένα κλικ με το ποντίκι
  - ένα άγγιγμα
  - το πάτημα του Enter ή του Space όσο το κουμπί έχει το focus
- Το **`input`** πυροδοτείται όταν ο χρήστης αλλάζει το κείμενο του input με:
  - πληκτρολόγηση
  - επικόλληση
  - διαγραφή
- Το **`submit`** πυροδοτείται στη φόρμα όταν ο browser ετοιμάζεται να την υποβάλει. Έρχεται αφού περάσουν οι ενσωματωμένοι έλεγχοι του browser, όπως το `required`. Αυτοί οι έλεγχοι λέγονται **native constraint validation**.

### Άκου το event submit της φόρμας {#listen-for-the-forms-submit-event}

Το «πρόσθεσε αυτή την εργασία» είναι κάτι που κάνει η φόρμα. Υπάρχουν πολλοί τρόποι να ξεκινήσει:

- ένα κλικ στο Add task
- το πάτημα του Enter στο πεδίο κειμένου
- κώδικας που καλεί το `form.requestSubmit()`

Το event `submit` πυροδοτείται στη φόρμα σε όλες αυτές τις περιπτώσεις.

Το `submit` επίσης περιμένει τους ελέγχους του browser. Αν το πεδίο είναι άδειο, το `required` μπλοκάρει την υποβολή και το `submit` δεν πυροδοτείται ποτέ. Ένας click listener στο κουμπί τρέχει σε κάθε κλικ, μαζί και σε αυτά όπου το πεδίο είναι άδειο και δεν υποβάλλεται τίποτα. Γι' αυτό ο κώδικας που προσθέτει μια εργασία ανήκει σε έναν listener για `submit`.

(Υπάρχει και το `form.submit()`. Αυτό όμως παρακάμπτει το event `submit` και τους ελέγχους validation. Χρησιμοποίησε το `requestSubmit()` όταν θέλεις την κανονική διαδρομή.)

Η προσθήκη ενός listener δεν εμποδίζει τον browser να υποβάλει τη φόρμα. Επικόλλησε αυτό και μετά πάτα Add task:

```js
document.querySelector("#task-form").addEventListener("submit", (event) => {
  console.log("Submitting", event.type);
});
```

Το μήνυμα αναβοσβήνει στην κονσόλα. Η σελίδα φορτώνει ξανά ούτως ή άλλως. Αυτή είναι η πρώτη έκπληξη της αρχής. Για να κρατήσεις τα μηνύματα της κονσόλας μετά από ένα reload, ενεργοποίησε το «Preserve log» στις ρυθμίσεις της Console. Ένα reload αφαιρεί επίσης κάθε listener που πρόσθεσες από την κονσόλα. Αυτό βολεύει: φόρτωνε ξανά τη σελίδα ανάμεσα στα πειράματα ώστε να μη μαζεύονται παλιοί listeners.

## Τα events ταξιδεύουν προς τα κάτω και πίσω προς τα πάνω στο δέντρο {#events-travel-down-and-back-up-the-tree}

Κάνεις κλικ στο κείμενο «Add task». Αυτό το κείμενο είναι μέσα στο span, οπότε το span είναι το **target**: το element πάνω στο οποίο έγινε το κλικ.

Το span έχει γύρω του προγόνους. Από τον πιο κοντινό προς τα έξω, είναι:

1. το κουμπί
2. η φόρμα
3. το element main
4. το element body
5. το element html
6. το document

Αυτά τα αντικείμενα σχηματίζουν μια διαδρομή από το document μέχρι το span. Ο browser ξέρει ήδη το target, οπότε δεν το ψάχνει στο δέντρο. Απλώς διασχίζει αυτή τη διαδρομή.

Διασχίζει τη διαδρομή **προς τα κάτω μέχρι το span και μετά πίσω προς τα πάνω**:

1. **Προς τα κάτω στο δέντρο, η φάση capturing.** Ξεκινώντας από το document, ο browser επισκέπτεται τα `html` → `body` → `main` → `form` → `button`, με αυτή τη σειρά. Σε καθένα, τρέχει τους listeners που καταχωρήθηκαν για τη διαδρομή προς τα κάτω.
2. **Στο span, η φάση target.** Ο browser φτάνει στο element που πατήθηκε και τρέχει τους listeners του.
3. **Πίσω προς τα πάνω στο δέντρο, η φάση bubbling.** Τα events `click` κάνουν bubble, οπότε ο browser επισκέπτεται τα `button` → `form` → `main` → `body` → `html` → το document. Σε καθένα, τρέχει τους listeners που καταχωρήθηκαν για τη διαδρομή προς τα πάνω.

```text
Down:  document → html → body → main → form → button
                                                   ↓
Target:                                          span
                                                   ↑
Up:    document ← html ← body ← main ← form ← button
```

Αυτή η διάσχιση λέγεται **event propagation** (διάδοση του event). Συμμετέχουν μόνο τα αντικείμενα πάνω στη διαδρομή. Ο browser δεν περνά ούτε από το input δίπλα στο κουμπί ούτε από τη λίστα εργασιών. Ένα αντικείμενο μπορεί να είναι στη διαδρομή ακόμα κι αν δεν έχει listener.

Είναι ένα κλικ, που κάνει και τις δύο διαδρομές. Το target του μένει το span σε όλη τη διάρκεια. Η φόρμα και το κουμπί δεν δημιουργούν δικά τους κλικ. Αυτή είναι η δεύτερη έκπληξη της αρχής. Ένας listener στη φόρμα τρέχει για ένα κλικ στο κουμπί επειδή η φόρμα είναι πάνω στη διαδρομή του κλικ. Το «capture» εδώ απλώς ονομάζει τη διαδρομή προς τα κάτω. Η λέξη δεν σημαίνει ότι κάτι πιάνει ή σταματά το κλικ. Το «bubble» ονομάζει τη διαδρομή προς τα πάνω.

Η πλήρης διαδρομή ξεκινά ένα βήμα νωρίτερα, στο `window`, το αντικείμενο που αναπαριστά την καρτέλα του browser γύρω από το document. Οι capture listeners του `window` τρέχουν πριν από αυτούς του document. Οι bubbling listeners του `window` τρέχουν τελευταίοι.

### Διάλεξε σε ποια διαδρομή συμμετέχει ένας listener {#choose-which-trip-a-listener-joins}

Όταν προσθέτεις έναν listener σε έναν πρόγονο, διαλέγεις πότε τρέχει:

- Πέρασε `{ capture: true }` και τρέχει **στη διαδρομή προς τα κάτω**, πριν από τους listeners του target.
- Παράλειψε αυτή την επιλογή και τρέχει **στη διαδρομή προς τα πάνω**, μετά τους listeners του target (για events που κάνουν bubble).

Κάθε listener τρέχει μία φορά ανά event, στη διαδρομή όπου συμμετέχει. Αν θέλεις να ακούσεις το event και προς τις δύο κατευθύνσεις, πρόσθεσε δύο listeners.

Τα περισσότερα events κάνουν bubble, αλλά όχι όλα. Το `focus`, για παράδειγμα, δεν κάνει. Ένας capture listener σε έναν πρόγονο το ακούει παρ' όλα αυτά, γιατί η διαδρομή προς τα κάτω γίνεται έτσι κι αλλιώς.

### Δες ένα κλικ να πηγαίνει κάτω και να γυρίζει πάνω {#watch-one-click-go-down-and-back-up}

Μέχρι εδώ επικολλούσες κώδικα στην κονσόλα. Για τα μεγαλύτερα παραδείγματα, βάλε τον κώδικα σε αρχείο. Φτιάξε το `app.js` δίπλα στο `index.html` και πρόσθεσε αυτή τη γραμμή ακριβώς πριν από το `</body>`:

```html
<script type="module" src="./app.js"></script>
```

Το `type="module"` φορτώνει το `app.js` ως JavaScript module. Ένα module script τρέχει αφού ο browser κάνει parse όλη τη σελίδα, οπότε τα elements υπάρχουν ήδη όταν ο κώδικάς σου τα αναζητά. Οι browsers φέρνουν τα modules με αυστηρότερους ελέγχους ασφαλείας από τα κανονικά scripts. Στον Chrome, μια σελίδα που άνοιξε από διεύθυνση `file://` αποτυγχάνει σε αυτούς τους ελέγχους, οπότε το module δεν φορτώνει ποτέ. Γι' αυτό σερβίρεις τον φάκελο.

Βάλε αυτό στο `app.js` και μετά φόρτωσε ξανά τη σελίδα:

```js
const span = document.querySelector("#add-label");
const form = document.querySelector("#task-form");

document.addEventListener(
  "click",
  () => {
    console.log("document: capture — on the way down");
  },
  { capture: true },
);

span.addEventListener("click", () => {
  console.log("span: target — reached the clicked element");
});

document.addEventListener("click", () => {
  console.log("document: bubble — back at the document");
});

// Keep the page open; cancellation is explained later in the article.
form.addEventListener("submit", (event) => {
  event.preventDefault();
});
```

Κάνε κλικ στο κείμενο του κουμπιού, που είναι μέσα στο span. Θα πρέπει να δεις:

```text
document: capture — on the way down
span: target — reached the clicked element
document: bubble — back at the document
```

Ο πρώτος listener του document τρέχει πριν από αυτόν του span επειδή συμμετέχει στη διαδρομή προς τα κάτω. Ο δεύτερος listener του τρέχει μετά από αυτόν του span επειδή συμμετέχει στη διαδρομή προς τα πάνω. Και οι δύο βλέπουν το ίδιο κλικ, σε διαφορετικά σημεία της διαδρομής. Ο listener για `submit` στο τέλος εμποδίζει τη σελίδα να φορτώσει ξανά, ώστε να μπορείς να διαβάσεις το log. Η ενότητα για τις προεπιλεγμένες ενέργειες εξηγεί πώς.

### Πρόσθεσε listeners κατά μήκος της διαδρομής {#add-listeners-along-the-path}

Τώρα αντικατέστησε το `app.js` με αυτή τη μεγαλύτερη εκδοχή. Προσθέτει listeners στη φόρμα και στο κουμπί, ώστε να δεις περισσότερο από τη διαδρομή.

Μια λεπτομέρεια για το target: πρώτα τρέχουν οι capture listeners του ίδιου του span και μετά οι υπόλοιποι listeners του. Και οι δύο ομάδες τρέχουν στη φάση target. Μέσα σε κάθε ομάδα, οι listeners τρέχουν με τη σειρά που τους πρόσθεσες.

```js
const form = document.querySelector("#task-form");
const button = document.querySelector("#add-task");
const label = document.querySelector("#add-label");

function logEvent(location, event) {
  console.log(location, {
    phase: event.eventPhase,
    target: event.target.id,
    currentTarget: event.currentTarget.id,
  });
}

form.addEventListener(
  "click",
  (event) => {
    logEvent("form capture", event);
  },
  { capture: true },
);

button.addEventListener(
  "click",
  (event) => {
    logEvent("button capture", event);
  },
  { capture: true },
);

label.addEventListener(
  "click",
  (event) => {
    logEvent("span capture", event);
  },
  { capture: true },
);

label.addEventListener("click", (event) => {
  logEvent("span non-capture", event);
});

button.addEventListener("click", (event) => {
  logEvent("button bubble", event);
});

form.addEventListener("click", (event) => {
  logEvent("form bubble", event);
});

// Keep the page open while inspecting clicks.
form.addEventListener("submit", (event) => {
  event.preventDefault();
});
```

Φόρτωσε ξανά τη σελίδα και κάνε κλικ στο **κείμενο** του κουμπιού, όχι στο padding γύρω του. Τα logs, σε μορφή πίνακα, είναι:

```text
location          phase  target      currentTarget
form capture      1      add-label   task-form
button capture    1      add-label   add-task
span capture      2      add-label   add-label
span non-capture  2      add-label   add-label
button bubble     3      add-label   add-task
form bubble       3      add-label   task-form
```

Το `eventPhase` είναι:

- `1` στη διαδρομή προς τα κάτω
- `2` στο target
- `3` στη διαδρομή προς τα πάνω

Αν κάνεις κλικ στο padding του κουμπιού, target γίνεται το κουμπί. Οι listeners του span δεν τρέχουν καθόλου.

### Δύο διαφορετικά targets {#two-different-targets}

Το log δείχνει δύο ιδιότητες που μπερδεύονται εύκολα:

- Το **`target`** είναι το element πάνω στο οποίο έγινε το κλικ. Είναι το span σε κάθε γραμμή.
- Το **`currentTarget`** είναι το element του οποίου ο listener τρέχει αυτή τη στιγμή. Μέσα στους listeners της φόρμας, είναι η φόρμα. Μέσα σε αυτούς του κουμπιού, είναι το κουμπί.

Χρησιμοποίησε το `currentTarget` όταν θέλεις το element στο οποίο έβαλες τον listener. Χρησιμοποίησε το `target` όταν ένας listener σε έναν πρόγονο χρειάζεται να ξέρει ποιο element μέσα του πατήθηκε. Αυτή τη δεύτερη περίπτωση τη χρειάζεται η λίστα εργασιών, δύο ενότητες πιο κάτω.

## Ακύρωση της προεπιλεγμένης ενέργειας του browser {#cancel-the-browsers-default-action}

Έχεις δει τώρα τα δύο μισά της πρώτης έκπληξης. Ο click handler έτρεξε. Μετά ο browser έκανε ό,τι κάνουν οι φόρμες: υπέβαλε τη φόρμα, και αυτό φόρτωσε ξανά τη σελίδα. Αυτή η ενσωματωμένη αντίδραση είναι η **προεπιλεγμένη ενέργεια** (default action) του event. Η μετάβαση μέσω ενός link και η υποβολή μιας φόρμας είναι και οι δύο προεπιλεγμένες ενέργειες.

Αντικατέστησε το `app.js` με ένα script που προσθέτει εργασίες:

```js
const form = document.querySelector("#task-form");
const input = document.querySelector("#task-title");
const list = document.querySelector("#task-list");

form.addEventListener("submit", (event) => {
  event.preventDefault();

  const title = input.value.trim();
  if (title === "") {
    return;
  }

  const item = document.createElement("li");
  item.textContent = title;

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.textContent = "Remove";
  item.append(" ", removeButton);

  list.append(item);

  input.value = "";
});
```

Φόρτωσε ξανά τη σελίδα και πρόσθεσε μερικές εργασίες. Για την καθεμία:

- η εργασία εμφανίζεται στη λίστα με ένα κουμπί Remove
- το πεδίο αδειάζει
- η σελίδα δεν φορτώνει ξανά

(Τα κουμπιά Remove δεν κάνουν τίποτα ακόμα. Στην επόμενη ενότητα θα τα κάνεις να αφαιρούν εργασίες.)

Αυτά κάνει ο listener, με τη σειρά:

1. Το `event.preventDefault()` λέει στον browser να παραλείψει την προεπιλεγμένη ενέργεια γι' αυτό το event. Για ένα event `submit`, αυτό σημαίνει ότι η φόρμα δεν στέλνεται και η σελίδα δεν φορτώνει ξανά.
2. Το `input.value.trim()` διαβάζει ό,τι υπάρχει στο πλαίσιο και αφαιρεί τα κενά και από τις δύο άκρες. Αν δεν μείνει τίποτα, ο listener σταματά. Το `required` μόνο του θα δεχόταν έναν τίτλο φτιαγμένο από κενά.
3. Αυτές οι γραμμές φτιάχνουν τη γραμμή της λίστας:
   - Το `document.createElement("li")` φτιάχνει ένα νέο στοιχείο λίστας.
   - Το `textContent` βάζει τον τίτλο μέσα του.
   - Το `append` προσθέτει ένα κενό και ένα κουμπί `type="button"` μετά τον τίτλο.

   Το `type="button"` μετράει: ο προεπιλεγμένος τύπος ενός κουμπιού μέσα σε φόρμα είναι `submit`.
4. Το `list.append(item)` προσθέτει το στοιχείο στο τέλος της λίστας. Η τελευταία γραμμή αδειάζει το πεδίο.

Το script αναθέτει στο `textContent` αντί για το `innerHTML` επειδή ο τίτλος μιας εργασίας είναι κείμενο. Αν κάποιος πληκτρολογήσει `<strong>Read</strong>`, πρέπει να δει αυτούς τους χαρακτήρες, όχι έντονο κείμενο. Το `innerHTML` θα μετέτρεπε τον τίτλο σε elements.

Το `preventDefault()` ακυρώνει μόνο την προεπιλεγμένη ενέργεια. Το event `submit` διανύει ακόμα ολόκληρη τη διαδρομή του, οπότε ένας listener σε έναν πρόγονο το ακούει κανονικά. Το `event.cancelable` σου λέει αν ο browser σού επιτρέπει να ακυρώσεις την προεπιλεγμένη ενέργεια αυτού του event. Το `event.defaultPrevented` σου λέει αν κάποιος listener την έχει ήδη ακυρώσει.

Το κλικ και το submit είναι ξεχωριστά events. Η ακύρωση του κλικ του κουμπιού θα εμπόδιζε επίσης εκείνο το κλικ να υποβάλει τη φόρμα. Το `form.requestSubmit()` από κώδικα όμως δεν κάνει κλικ σε τίποτα και θα υπέβαλλε κανονικά τη φόρμα. Όλα αυτά πυροδοτούν το event `submit`:

- ένα κλικ στο κουμπί
- το πάτημα του Enter στο πεδίο
- το `requestSubmit()`

Άρα το event `submit` είναι το σημείο όπου ακυρώνεις την υποβολή. (Το `form.submit()` είναι η εξαίρεση που είδες νωρίτερα: παρακάμπτει εντελώς το `submit`, οπότε κανένας listener δεν μπορεί να το ακυρώσει.)

Ένα reload της σελίδας αδειάζει ακόμα τη λίστα. Το script αλλάζει το ζωντανό DOM, όχι το `index.html` σου και όχι μια βάση δεδομένων.

## Άφησε τη λίστα να χειρίζεται τα κλικ στις γραμμές της {#let-the-list-handle-clicks-on-its-rows}

Κάθε νέα γραμμή παίρνει ένα κουμπί Remove. Θα μπορούσες να προσθέτεις έναν click listener σε κάθε κουμπί καθώς το δημιουργείς. Μπορείς όμως και να προσθέσεις έναν listener στη λίστα και να αφήσεις τα κλικ να κάνουν bubble μέχρι αυτήν. Όταν ένας listener σε έναν γονέα χειρίζεται events από τους απογόνους του, αυτό λέγεται **event delegation**.

Πρόσθεσε αυτό στο τέλος του `app.js`:

```js
list.addEventListener("click", (event) => {
  const removeButton = event.target.closest("button");
  if (removeButton === null) {
    return;
  }

  removeButton.closest("li").remove();
});
```

Δοκίμασέ το:

1. Φόρτωσε ξανά τη σελίδα.
2. Πρόσθεσε δύο ή τρεις εργασίες.
3. Αφαίρεσε μία.

Το κουμπί κάθε γραμμής δουλεύει, μαζί και σε γραμμές που δεν υπήρχαν όταν προστέθηκε αυτός ο listener. Αυτό είναι το κέρδος του delegation. Ένα κλικ σε οποιοδήποτε κουμπί Remove κάνει bubble μέχρι τη λίστα, όπου και όποτε κι αν δημιουργήθηκε εκείνο το κουμπί.

Ο listener τρέχει για κάθε κλικ μέσα στη λίστα, οπότε πρώτα ελέγχει τι πατήθηκε:

- Το `event.target` είναι το element πάνω στο οποίο έγινε το κλικ. Μπορεί να είναι το κουμπί Remove, ή μπορεί να είναι το `li` αν πάτησες το κείμενο του τίτλου.
- Το `closest("button")` ελέγχει εκείνο το element και μετά τους γονείς του, και επιστρέφει το πρώτο που ταιριάζει με τον selector. Αν το κλικ έπεσε στο κουμπί, ή σε κάτι μέσα στο κουμπί (όπως ένα εικονίδιο που θα προστεθεί αργότερα), παίρνεις το κουμπί. Αν έπεσε στον τίτλο, δεν υπάρχει κουμπί στον δρόμο προς τα πάνω, οπότε παίρνεις `null` και ο listener σταματά.
- Το `removeButton.closest("li")` βρίσκει τη γραμμή του κουμπιού. Το `remove()` βγάζει αυτή τη γραμμή από το δέντρο.

Το delegation βασίζεται στη διαδρομή προς τα πάνω, οπότε δουλεύει με events που κάνουν bubble, όπως τα `click`, `input` και `submit`.

## Πώς σταματάς ένα event πριν ταξιδέψει παραπέρα {#stop-an-event-from-traveling-further}

Το `event.stopPropagation()` τερματίζει τη διαδρομή του event: δεν τρέχει κανένας listener στο υπόλοιπο της διαδρομής. Οι άλλοι listeners στο element που χειρίζεται το event εκείνη τη στιγμή τρέχουν κανονικά. Το `event.stopImmediatePropagation()` σταματά κι αυτούς.

Είναι δελεαστικό να καταφύγεις στο `stopPropagation()` όταν ένα κλικ κάνει κάτι απρόσμενο. Δοκίμασε λοιπόν αν θα είχε σταματήσει το reload της σελίδας από την αρχή. Αντικατέστησε το `app.js` με αυτό το πείραμα:

```js
const button = document.querySelector("#add-task");
const form = document.querySelector("#task-form");

button.addEventListener("click", (event) => {
  console.log("A");
  event.stopPropagation();
});

button.addEventListener("click", () => {
  console.log("B");
});

form.addEventListener("click", () => {
  console.log("C");
});

form.addEventListener("submit", (event) => {
  console.log("submit still happened");
  event.preventDefault();
});
```

Τρέξε το πείραμα:

1. Φόρτωσε ξανά τη σελίδα.
2. Βεβαιώσου ότι το input δεν είναι άδειο.
3. Πάτα Add task.

Θα πρέπει να δεις:

```text
A
B
submit still happened
```

Ο A εμπόδισε το κλικ να φτάσει στη φόρμα, οπότε ο C δεν έτρεξε ποτέ. Ο B έτρεξε κανονικά, επειδή είναι στο ίδιο κουμπί με τον A.

Τώρα άλλαξε το `stopPropagation()` σε `stopImmediatePropagation()` και ξαναδοκίμασε:

```text
A
submit still happened
```

Αυτή τη φορά παραλείπεται και ο B. Και στις δύο εκδοχές όμως, η υποβολή της φόρμας ξεκίνησε κανονικά. Το πάτημα του κουμπιού ξεκινά την υποβολή ως προεπιλεγμένη ενέργειά του. Μετά ο browser πυροδοτεί ένα ξεχωριστό event, το `submit`, στη φόρμα. Το σταμάτημα της διαδρομής του κλικ δεν το ακυρώνει αυτό. Εδώ, μόνο το `preventDefault()` του listener για `submit` κρατά τη σελίδα ανοιχτή. Σβήσε αυτόν τον listener και η σελίδα φορτώνει ξανά και στις δύο εκδοχές.

(Μια λεπτομέρεια αν ποτέ σταματήσεις τη διάδοση στο target: οι capture listeners του target και οι υπόλοιποι listeners του τρέχουν ως δύο ξεχωριστές ομάδες. Το `stopPropagation()` σε έναν από τους capture listeners του span αφήνει τους υπόλοιπους capture listeners του να τρέξουν. Αυτή η κλήση όμως παραλείπει τους άλλους listeners του span και ό,τι υπάρχει στη διαδρομή προς τα πάνω.)

Αν πιάσεις τον εαυτό σου να προσθέτει `stopPropagation()` για να εξαφανίσει ένα bug, έλεγξε πρώτα δύο πράγματα: σε ποιο element είναι ο listener, και αν εννοούσες `preventDefault()`. Συνήθως αυτή είναι η πραγματική διόρθωση.

## Η ίδια φόρμα σε Angular {#the-same-form-in-angular}

Η Angular φτιάχνει το ίδιο είδος DOM και χρησιμοποιεί τα events του ίδιου του browser. Αυτό που αλλάζει είναι ο τρόπος που περιγράφεις τη σελίδα. Αντί να δημιουργείς και να προσθέτεις elements μόνος σου, κρατάς τα δεδομένα στο component. Αφήνεις την Angular να κρατά τα elements συγχρονισμένα με αυτά τα δεδομένα.

Αυτό το παράδειγμα κρατά αυτά τα δεδομένα σε δύο **signals**. Ένα signal είναι ένα αντικείμενο της Angular που κρατά μία τιμή:

- Το `signal("Read the DOM")` δημιουργεί ένα με αρχική τιμή.
- Η κλήση του, όπως `draft()`, διαβάζει την τρέχουσα τιμή του.
- Το `draft.set("")` αντικαθιστά την τιμή.
- Το `tasks.update(...)` καλεί μια συνάρτηση με την τρέχουσα τιμή και αποθηκεύει ό,τι επιστρέψει.

Όταν ένα signal που χρησιμοποιεί το template παίρνει νέα τιμή, η Angular ενημερώνει τα κομμάτια της σελίδας που εξαρτώνται από αυτό.

Το template χρησιμοποιεί λίγα κομμάτια σύνταξης. Καθένα αντιστοιχεί σε κάτι που έχεις ήδη κάνει με το χέρι:

- Το **`(submit)="addTask($event)"`** προσθέτει έναν listener για το native event `submit` της φόρμας, όπως το `addEventListener("submit", ...)`.
- Το **`$event`** είναι το αντικείμενο event του browser, που περνά στο `addTask`.
- Το **`[value]="draft()"`** θέτει από το signal την ιδιότητα `.value` του input, όχι το attribute `value`.
- Το **`(input)="..."`** ακούει το native event `input` και αντιγράφει το κείμενο του πλαισίου στο signal.
- Το **`#titleInput`** δίνει όνομα στο element του input, ώστε το template να διαβάζει κατευθείαν το `titleInput.value`.
- Το **`@for`** επαναλαμβάνει το `li` για κάθε εργασία. Η Angular δημιουργεί και αφαιρεί τα στοιχεία της λίστας, όπως έκαναν νωρίτερα το `createElement` και το `remove()`. Το `track task.id` λέει στην Angular ποιο στοιχείο ανήκει σε ποια εργασία.

Αυτό είναι το component:

```ts
import { Component, signal } from "@angular/core";

type Task = {
  id: number;
  title: string;
};

@Component({
  selector: "task-notes",
  template: `
    <h1>Task notes</h1>
    <form (submit)="addTask($event)">
      <label for="task-title">Task title</label>
      <input
        #titleInput
        id="task-title"
        name="title"
        type="text"
        required
        [value]="draft()"
        (input)="draft.set(titleInput.value)"
      />
      <button type="submit"><span>Add task</span></button>
    </form>
    <ul>
      @for (task of tasks(); track task.id) {
        <li>{{ task.title }}</li>
      }
    </ul>
  `,
})
export class TaskNotes {
  readonly draft = signal("Read the DOM");
  readonly tasks = signal<Task[]>([]);

  private nextId = 1;

  addTask(event: Event): void {
    event.preventDefault();

    const title = this.draft().trim();
    if (title === "") {
      return;
    }

    const task: Task = { id: this.nextId, title };
    this.nextId += 1;

    this.tasks.update((tasks) => [...tasks, task]);
    this.draft.set("");
  }
}
```

Το `addTask` ακολουθεί τα ίδια βήματα με το απλό script:

1. Ακυρώνει την υποβολή.
2. Αφαιρεί τα κενά από την αρχή και το τέλος του τίτλου.
3. Προσθέτει την εργασία.

Το `[...tasks, task]` δημιουργεί έναν νέο πίνακα που περιέχει τις υπάρχουσες εργασίες και μετά τη νέα. Το `update` αποθηκεύει αυτόν τον πίνακα στο signal. Μετά η Angular προσθέτει το αντίστοιχο `li`.

Για να το δοκιμάσεις, πρόσθεσε το `TaskNotes` στον πίνακα `imports` ενός component σε ένα υπάρχον project Angular (όπως το root component που δημιουργεί το `ng new`) και βάλε το `<task-notes />` στο template εκείνου του component. Το παράδειγμα σκόπιμα δεν χρησιμοποιεί το πακέτο φορμών της Angular, ώστε να βλέπεις κατευθείαν τα native events.

Πρόσεξε ότι το `addTask` καλεί ακόμα το `preventDefault()`. Όταν γράφεις `(submit)`, προσθέτεις έναν listener, όπως έκανε το `addEventListener`. Ένας listener μόνος του δεν ακυρώνει την προεπιλεγμένη ενέργεια. Χωρίς αυτή τη γραμμή, η σελίδα θα φόρτωνε ξανά όπως πριν.

Οι κανόνες του browser ισχύουν ακόμα από κάτω. Ένα κλικ στο span στέλνει ακόμα ένα native κλικ προς τα κάτω μέχρι το span. Το κλικ γυρίζει προς τα πάνω μέσα από:

- το κουμπί
- τη φόρμα
- το **host element** του component (το element `<task-notes>` μέσα στο οποίο η Angular κάνει render το template)

Ο έλεγχος `required` τρέχει ακόμα πριν πυροδοτηθεί το `submit`, επειδή τίποτα δεν τον αντικατέστησε.

Το πώς αποφασίζει η Angular πότε να ενημερώσει τη σελίδα αφού αλλάξει ένα signal είναι ξεχωριστό θέμα, που το καλύπτει το [άρθρο για το change detection](/dump/blog/angular-change-detection/).

### Native events και outputs των components {#native-events-and-component-outputs}

Το `(click)` σε ένα κουμπί ακούει το event click του browser. Ένα component μπορεί επίσης να ορίσει δικά του events, που λέγονται **outputs**, όπως «προστέθηκε μια εργασία». Ένα γονικό component τα ακούει με τις ίδιες παρενθέσεις, για παράδειγμα `(taskAdded)="save($event)"`. Εκεί όμως, το `$event` είναι όποια τιμή έστειλε το component, όχι ένα αντικείμενο `Event` του browser.

Η σύνταξη είναι ίδια. Τα outputs όμως δεν ταξιδεύουν μέσα από το DOM. Το output το λαμβάνει μόνο το γονικό component που δήλωσε το binding `(taskAdded)` στο θυγατρικό component. Δεν υπάρχει capture ούτε bubbling. Το [άρθρο για τη σύνθεση components](/dump/blog/angular-component-composition/) καλύπτει τον σχεδιασμό των inputs και των outputs.

## Πίσω στις τρεις εκπλήξεις {#back-to-the-three-surprises}

Αυτές είναι οι τρεις εκπλήξεις της αρχής, τώρα με τις αιτίες τους:

- **Η σελίδα φόρτωσε ξανά παρόλο που ο click handler έτρεξε.** Ο handler σου έτρεξε. Μετά ο browser έκανε την προεπιλεγμένη ενέργειά του για ένα κουμπί submit: υπέβαλε τη φόρμα. Η κλήση του `stopPropagation()` δεν το αλλάζει αυτό. Κάλεσε το `preventDefault()` στο event `submit` της φόρμας.
- **Ένας listener στη φόρμα έτρεξε για ένα κλικ στο κουμπί.** Η φόρμα είναι πρόγονος του κουμπιού, οπότε είναι πάνω στη διαδρομή του κλικ. Το κλικ κάνει bubble μέσα από αυτήν αφού φτάσει στο κουμπί. Το `event.target` σου λέει τι πατήθηκε στην πραγματικότητα.
- **Τα DevTools έδειχναν `value="Read the DOM"` ενώ το πλαίσιο έδειχνε κάτι άλλο.** Το panel Elements δείχνει το attribute `value`, που είναι η αρχική τιμή. Το πλαίσιο δείχνει την ιδιότητα `.value`, που είναι ό,τι πληκτρολόγησε ο χρήστης.

Έλεγξε τον εαυτό σου:

1. Ένας listener στο κουμπί καλεί το `stopPropagation()`. Με έναν έγκυρο τίτλο στο πεδίο, υποβάλλει ακόμα τη φόρμα ένα κλικ στο κουμπί;
2. Κάνεις κλικ στο κείμενο «Add task». Τι είναι το `target` και το `currentTarget` μέσα σε έναν listener της φόρμας;
3. Μια γραμμή εργασίας προστίθεται αφού καταχωρήθηκε ο click listener της λίστας. Χειρίζεται ο listener τα κλικ στο κουμπί Remove εκείνης της γραμμής;
4. Πληκτρολογείς έναν νέο τίτλο. Τον επιστρέφει το `getAttribute("value")`;

Απαντήσεις:

1. Ναι. Το σταμάτημα της διάδοσης εμποδίζει μόνο άλλους listeners να ακούσουν το κλικ. Η υποβολή είναι η προεπιλεγμένη ενέργεια, και μόνο το `preventDefault()` την ακυρώνει.
2. Το `target` είναι το span, επειδή εκεί έγινε το κλικ. Το `currentTarget` είναι η φόρμα, επειδή εκεί βρίσκεται ο listener που τρέχει.
3. Ναι. Το κλικ κάνει bubble από το νέο κουμπί μέχρι τη λίστα, από όπου κι αν ήρθε το κουμπί.
4. Όχι. Η πληκτρολόγηση αλλάζει την ιδιότητα `.value`. Το attribute κρατά την αρχική τιμή.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [WHATWG HTML: υποβολή φόρμας και έμμεση υποβολή](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#form-submission)
- [WHATWG HTML: το element input και η τιμή του](https://html.spec.whatwg.org/multipage/input.html#the-input-element)
- [WHATWG DOM: αποστολή events και κλήση listeners](https://dom.spec.whatwg.org/#dispatching-events)
- [WHATWG DOM: `preventDefault`, `stopPropagation` και `stopImmediatePropagation`](https://dom.spec.whatwg.org/#interface-event)
- [MDN: JavaScript modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules)
- [Angular: signals](https://angular.dev/guide/signals)
- [Angular: event listeners στα templates](https://angular.dev/guide/templates/event-listeners)
- [Angular: outputs των components](https://angular.dev/guide/components/outputs)
