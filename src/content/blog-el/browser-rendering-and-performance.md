---
title: "Από τις αλλαγές στο DOM στα pixels: τι κάνει πραγματικά ο browser"
description: "Ακολούθησε μια ενημέρωση εργασίας μέσα από style, layout, paint, rasterization και compositing, και μετά χρησιμοποίησε μια πραγματική καταγραφή για να βρεις το forced layout και να το διορθώσεις χωρίς να αλλάξει το αποτέλεσμα."
pubDate: "2026-10-07T10:00:00Z"
updatedDate: "2026-11-24"
tags:
  - browser
  - rendering
  - performance
  - javascript
  - angular
audience:
  - frontend
---

Σε μια λίστα εργασιών κάνεις μικρές αλλαγές:

- ανοίγεις τις λεπτομέρειες μιας εργασίας
- τη σημειώνεις ως ολοκληρωμένη
- ανοίγεις τον editor της

Η JavaScript μπορεί να αλλάζει μόνο ένα attribute. Ο browser όμως πρέπει ακόμα να βρει τι σημαίνει αυτή η αλλαγή για τη σελίδα που βλέπεις. Από αυτή τη δουλειά προέρχονται πολλά προβλήματα επιδόσεων στην απόδοση (render) της σελίδας.

Αυτό το άρθρο ακολουθεί μια μικρή λίστα εργασιών από μια αλλαγμένη τιμή στο DOM μέχρι τα pixels στην οθόνη. Θα πρέπει να αναγνωρίζεις:

- ένα element της HTML
- μια δήλωση CSS όπως το `color: red;`
- μια συνάρτηση της JavaScript

Δες το [άρθρο για το DOM και τα events](/dump/blog/html-dom-and-events/) για αυτά τα κομμάτια και τα [βασικά του layout στη CSS](/dump/blog/css-layout-fundamentals/) για το πώς τα κουτιά πιάνουν χώρο. Η ίδια η δουλειά της απόδοσης εξηγείται εδώ βήμα βήμα.

Η σελίδα που τρέχεις χρειάζεται μόνο έναν browser. Τα βήματα καταγραφής χρησιμοποιούν το panel Performance σε έναν browser βασισμένο στο Chromium, όπως ο Chrome ή ο Edge. Το παράδειγμα σε Angular χρησιμοποιεί Angular 22.2.1 με TypeScript 6.0.3.

## Περιεχόμενα {#contents}

1. [Τρεις αλλαγές σε μία λίστα εργασιών](#three-changes-to-one-task-list)
2. [Πρώτα αλλάζει το DOM, τα pixels έρχονται αργότερα](#the-dom-changes-first-pixels-come-later)
3. [Από τις αλλαγμένες τιμές στα pixels](#from-changed-values-to-pixels)
4. [Τρεις αλλαγές στην ίδια γραμμή, βήμα βήμα](#follow-three-changes-to-the-same-row)
5. [Γιατί η μετακίνηση με transform μπορεί να κοστίζει λιγότερο](#why-moving-with-transform-can-cost-less)
6. [Όταν η ανάγνωση ενός μεγέθους βάζει τον browser να δουλέψει](#when-reading-a-size-makes-the-browser-work)
7. [Κατέγραψε μία αλληλεπίδραση πριν τη βελτιστοποιήσεις](#record-one-interaction-before-optimizing-it)
8. [Γιατί ένας αργός handler κάνει το animation να κολλάει](#why-a-slow-handler-makes-animation-stutter)
9. [Τα layers και το compositor thread](#layers-and-the-compositor-thread)
10. [Η δουλειά του browser σε σχέση με την Angular](#connect-the-browser-work-back-to-angular)
11. [Τι κάνεις με όλα αυτά](#what-to-do-with-this)

## Τρεις αλλαγές σε μία λίστα εργασιών {#three-changes-to-one-task-list}

Αυτά είναι τρία μικρά πράγματα που κάνει μια λίστα εργασιών:

- **Άνοιγμα μιας γραμμής:** μια κρυφή παράγραφος γίνεται ορατή. Η γραμμή ψηλώνει, οπότε κάθε γραμμή από κάτω της κατεβαίνει.
- **Εμφάνιση του editor με ολίσθηση:** το panel του editor μετακινείται λίγο μέχρι την τελική του θέση καθώς εμφανίζεται.
- **Μέτρηση μιας γραμμής:** αμέσως μετά την εμφάνιση της παραγράφου, ο κώδικας ζητά το νέο ύψος της γραμμής.

Καθεμία θέτει ένα ερώτημα:

1. Γιατί μια μικρή αλλαγή στο DOM μπορεί να προκαλέσει αργή οπτική ενημέρωση;
2. Γιατί η μετακίνηση του editor με `transform` κοστίζει συνήθως λιγότερο από τη μετακίνηση με `top` ή `left`;
3. Γιατί μια γραμμή κώδικα που απλώς _διαβάζει_ ένα ύψος μπορεί να βάλει τον browser να δουλέψει;

Αν μετρήσεις πόσες γραμμές JavaScript τρέχουν, δεν απαντάς σε κανένα. Πρέπει να ακολουθήσεις:

- ποια αποθηκευμένα αποτελέσματα έπαψαν να ισχύουν μετά την αλλαγή
- τι πρέπει να ξαναϋπολογίσει ο browser
- τι μπορεί να ξαναχρησιμοποιήσει ο browser

## Πρώτα αλλάζει το DOM, τα pixels έρχονται αργότερα {#the-dom-changes-first-pixels-come-later}

Ένας **event handler** είναι μια συνάρτηση που καλεί ο browser όταν συμβεί κάτι, όπως ένα κλικ. Ας πούμε ότι ο handler του κουμπιού ανοίγματος τρέχει αυτή τη γραμμή:

```js
details.hidden = false;
```

Το DOM αλλάζει αμέσως: αν η επόμενη γραμμή διαβάσει το `details.hidden`, παίρνει `false`. Στην οθόνη όμως δεν έχει εμφανιστεί ακόμα τίποτα καινούργιο. Ο browser πρώτα τελειώνει την εκτέλεση της JavaScript σου. Αργότερα, στην επόμενη ευκαιρία του να ενημερώσει την οθόνη (συνήθως συγχρονισμένη με την ανανέωση της οθόνης), βρίσκει τι σημαίνει οπτικά το αλλαγμένο DOM και σχεδιάζει το αποτέλεσμα. Αν ο handler σου έκανε πολλές αλλαγές, ο browser μπορεί να τις χειριστεί όλες σε αυτή τη μία ενημέρωση.

Frameworks όπως η Angular προσθέτουν ένα βήμα στην αρχή. Ο κώδικάς σου αλλάζει τα δεδομένα της εφαρμογής. Μετά η Angular γράφει τις αντίστοιχες τιμές στο DOM. Από εκεί και πέρα, ο browser κάνει ακριβώς την ίδια δουλειά απόδοσης που θα έκανε για JavaScript γραμμένη με το χέρι.

Άρα υπάρχουν ξεχωριστά ορόσημα:

1. Ο event handler σου αλλάζει δεδομένα ή το DOM.
2. Αν χρησιμοποιείς framework, αυτό ενημερώνει το DOM ώστε να ταιριάζει με τα δεδομένα.
3. Ο browser βρίσκει για την αλλαγμένη σελίδα:
   - τα styles
   - τα μεγέθη
   - τις θέσεις
   - το σχέδιο
4. Η οθόνη δείχνει τα νέα pixels.

Όταν τελειώσει το βήμα 1 ή 2, ο browser _μπορεί_ να ξεκινήσει την υπόλοιπη δουλειά. Αυτό δεν σημαίνει ότι ο χρήστης βλέπει το αποτέλεσμα.

Αυτό ισχύει όπως κι αν έφτασε αρχικά το HTML. Όλα αυτά καταλήγουν σε DOM και CSS που ο browser πρέπει να μετατρέψει σε pixels:

- στατικά αρχεία
- HTML που αποδόθηκε στον server
- HTML που έφτιαξε JavaScript στον client

Οι [τρόποι παράδοσης του HTML](/dump/blog/html-rendering-methods/) και το [change detection της Angular](/dump/blog/angular-change-detection/) εξηγούν πώς φτάνουν το HTML και οι ενημερώσεις του framework.

## Από τις αλλαγμένες τιμές στα pixels {#from-changed-values-to-pixels}

Πάρε πάλι την παράγραφο με τις λεπτομέρειες. Πριν εμφανιστεί, ο browser απαντά σε μια σειρά από όλο και πιο συγκεκριμένα ερωτήματα:

- ποιες τιμές CSS ισχύουν
- πού μπαίνουν τα κουτιά
- τι πρέπει να σχεδιαστεί
- ποια pixels πρέπει να συνδυαστούν

Αυτό είναι ένα απλοποιημένο διάγραμμα αυτής της δουλειάς. Μια συγκεκριμένη ενημέρωση δεν χρειάζεται πάντα κάθε βήμα:

```mermaid
flowchart LR
    D[Αλλαγές σε DOM και CSS] --> S[Style: οι τιμές CSS που ισχύουν]
    S --> L[Layout: μεγέθη και θέσεις κουτιών]
    L --> P[Paint: οδηγίες σχεδίασης]
    P --> R[Rasterization: οι οδηγίες γίνονται pixels]
    R --> C[Compositing: συνδυασμός περιεχομένου και εφέ]
    C --> V[Εμφάνιση στην οθόνη]
```

### Style: ποιες τιμές ισχύουν; {#style-which-values-apply}

Ο browser αντιστοιχίζει τους κανόνες CSS στα elements και βρίσκει ποιες δηλώσεις κερδίζουν, μαζί με τις τιμές που κληρονομούνται από τα γονικά elements. Για παράδειγμα, ο τίτλος της εργασίας μπορεί τώρα να παίρνει το χρώμα των ολοκληρωμένων εργασιών. Η παράγραφος με τις λεπτομέρειες δεν παίρνει πια `display: none` από το attribute `hidden`.

Αυτό το βήμα λέγεται **style calculation** ή **style recalculation**. Κάποιες τιμές δεν μπορούν να ολοκληρωθούν ακόμα. Ένα `width: 50%` δεν μπορεί να γίνει πλάτος σε pixels μέχρι ο browser να ξέρει πόσο φαρδύ είναι το γονικό element. Το πλάτος του γονικού element αποφασίζεται στο επόμενο βήμα.

### Layout: πόσο μεγάλο, και πού; {#layout-how-big-and-where}

Ο browser υπολογίζει το μέγεθος και τη θέση κάθε κουτιού από τρία δεδομένα:

- τα styles
- το περιεχόμενο
- τον διαθέσιμο χώρο

Η αναδίπλωση του κειμένου επηρεάζει το ύψος. Μια ψηλότερη γραμμή αλλάζει το πού μπαίνουν οι γραμμές από κάτω της.

Αυτό το βήμα είναι το **layout**, που κάποια εργαλεία το λένε **reflow**. Αφορά μόνο τη γεωμετρία, όχι τα χρώματα. Και επειδή τα κουτιά επηρεάζουν το ένα το άλλο, ένα αλλαγμένο element μπορεί να σημαίνει ότι ξαναϋπολογίζονται κι άλλα εκτός από το ίδιο:

- το γονικό του
- τα παιδιά του
- τα γειτονικά του

### Paint: τι πρέπει να σχεδιαστεί; {#paint-what-should-be-drawn}

Μετά, ο browser καταγράφει οδηγίες σχεδίασης με τη σειρά που πρέπει να εκτελεστούν. Για μία γραμμή εργασίας, αυτή η λίστα μπορεί να λέει: «στρογγυλεμένο ορθογώνιο στο (10, 20), 200 × 40, σκούρο γκρι· κείμενο 'Εργασία 1' στο (16, 32), ανοιχτό γκρι». Αυτό το βήμα είναι το **paint**. Η λίστα οδηγιών που καταγράφεται είναι μια **display list**. Το paint δεν παράγει ακόμα κανένα pixel. Περιγράφει μόνο πώς πρέπει να είναι τα pixels.

### Rasterization: οι οδηγίες σχεδίασης γίνονται pixels {#rasterization-turn-drawing-instructions-into-pixels}

Το **rasterization** περνά από αυτές τις οδηγίες σχεδίασης και αποφασίζει το χρώμα κάθε πραγματικού pixel. Το rasterization γίνεται σε μικρότερα κομμάτια που λέγονται **tiles**. Το κείμενο και οι εικόνες μπορεί να χρειαστούν επιπλέον δουλειά στην πορεία.

Ο browser μπορεί να κρατήσει τα pixels που πέρασαν από rasterization και να τα ξαναχρησιμοποιήσει. Αυτή η επαναχρησιμοποίηση εξαρτάται από το **raster scale**: το μέγεθος στο οποίο έγινε το rasterization του περιεχομένου. Αν κάτι που πέρασε από rasterization σε κανονικό μέγεθος πάρει `transform: scale(2)`, τα υπάρχοντα pixels του δεν δίνουν αρκετή λεπτομέρεια στο μεγαλύτερο μέγεθος. Θα φαίνονταν θολά, οπότε ο browser μπορεί να το περάσει ξανά από rasterization στη μεγαλύτερη κλίμακα.

### Compositing: συνδυασμός των κομματιών που αποδόθηκαν {#compositing-combine-the-rendered-pieces}

Τέλος, ο browser παίρνει τα κομμάτια που πέρασαν από rasterization και τα συνδυάζει για να φτιάξει την εικόνα που δείχνει η οθόνη. Καθώς τα συνδυάζει, εφαρμόζει:

- τις θέσεις τους
- το clipping
- τη διαφάνεια
- κάποια άλλα εφέ

Αυτό το βήμα συνδυασμού είναι το **compositing**. Επειδή το compositing δουλεύει με pixels που υπάρχουν ήδη, μπορεί να μετακινήσει ένα κομμάτι ή να αλλάξει τη διαφάνειά του χωρίς να το ξαναπεράσει από paint ή rasterization.

Οι πραγματικές μηχανές χωρίζουν αυτή τη δουλειά σε περισσότερα βήματα από αυτά τα πέντε. Η [αρχιτεκτονική RenderingNG](https://developer.chrome.com/docs/chromium/renderingng-architecture) του Chromium περιγράφει επιπλέον στάδια όπως τα pre-paint, layerization, commit και activation. Τα πέντε βήματα εδώ είναι ένα μοντέλο για μάθηση, αρκετά ακριβές για να σκέφτεσαι τις επιδόσεις.

Το σημαντικό είναι ότι οι browsers κρατούν τα αποτελέσματα κάθε βήματος και καταγράφουν ποια αποθηκευμένα αποτελέσματα έπαψαν να ισχύουν μετά από μια αλλαγή. Έτσι μπορούν να παραλείπουν τα βήματα που δεν χρειάζονται και να επαναλαμβάνουν τα υπόλοιπα μόνο στο τμήμα της σελίδας που επηρεάστηκε.

## Τρεις αλλαγές στην ίδια γραμμή, βήμα βήμα {#follow-three-changes-to-the-same-row}

Η δουλειά που χρειάζεται μια αλλαγή εξαρτάται από το τι γίνεται πραγματικά διαφορετικό στη σελίδα:

| Αλλαγή σε αυτή τη λίστα εργασιών | Τι γίνεται διαφορετικό | Δουλειά που περιμένεις |
| --- | --- | --- |
| Εμφάνιση μιας παραγράφου με λεπτομέρειες | Το ύψος της γραμμής και οι θέσεις των επόμενων γραμμών | Style, layout, και ξανά σχεδίαση του περιεχομένου που επηρεάστηκε |
| Αλλαγή μόνο του χρώματος του τίτλου | Η εμφάνιση, όχι το κείμενο ή οι διαστάσεις του | Style και ξανά paint του τίτλου· κανονικά κανένα layout για μια σκέτη αλλαγή χρώματος |
| Animation του `transform` και του `opacity` του editor | Η θέση όπου σχεδιάζεται και η διαφάνεια | Προετοιμασία και σχεδίαση μία φορά, και μετά πιθανώς μόνο compositing σε κάθε βήμα |

Πρόσεχε τα ονόματα. Μια αλλαγή στο font-size μοιάζει με μικρή ρύθμιση στο styling. Το μεγαλύτερο κείμενο όμως μπορεί να αναδιπλωθεί διαφορετικά και να αλλάξει το ύψος της γραμμής. Μια κλάση με όνομα που παραπέμπει σε χρώμα μπορεί να ορίζει και το πάχος του border. Τα utility-class frameworks όπως το Tailwind δουλεύουν με τον ίδιο τρόπο. Μια utility class είναι κανονική CSS, οπότε μια utility για χρώμα και μια utility για ύψος ζητούν από τον browser διαφορετική δουλειά. Έλεγξε τι ορίζει πραγματικά μια αλλαγή.

## Γιατί η μετακίνηση με transform μπορεί να κοστίζει λιγότερο {#why-moving-with-transform-can-cost-less}

Αυτός είναι ο πρακτικός κανόνας: κάνε animation στα `transform` και `opacity` όταν θέλεις να:

- μετακινήσεις κάτι στην οθόνη
- αλλάξεις τη διαφάνειά του
- αλλάξεις την κλίμακά του

Μη χρησιμοποιείς γι' αυτό τα `top`, `left`, `width` ή `height`.

Η αλλαγή του `top` ή του `height` αλλάζει τη γεωμετρία, οπότε κάθε βήμα του animation μπορεί να χρειαστεί ξανά layout και paint. Ένα `transform` αλλάζει το πού _σχεδιάζει_ ο browser ένα κουτί που έχει ήδη περάσει από layout. Το `opacity` αλλάζει πόσο διάφανο είναι. Έτσι ο browser μπορεί συχνά να κρατήσει το περιεχόμενο που έχει ήδη περάσει από paint και rasterization, και σε κάθε βήμα να κάνει μόνο compositing σε νέα θέση ή διαφάνεια.

Η μόνη επιφύλαξη είναι το «συχνά». Ο browser αποφασίζει κατά περίπτωση. Πράγματα όπως η αλλαγή κλίμακας σε νέο raster scale ή η εμφάνιση νέου περιεχομένου μπορούν να ξαναφέρουν δουλειά. Αν ένα animation κολλάει, κατέγραψέ το με τα βήματα που ακολουθούν σε αυτό το άρθρο αντί να υποθέτεις.

Το υπόλοιπο αυτής της ενότητας εξηγεί τι αλλάζει ένα transform στη σελίδα, κάτι που μετράει μόλις χρησιμοποιήσεις ένα.

### Τι αλλάζει ένα transform και τι αφήνει ίδιο {#what-a-transform-changes-and-what-it-leaves-alone}

Ξεκίνα με δύο γραμμές, την A και μετά τη B. Στο **normal flow**, την προεπιλεγμένη διάταξη, κάθε block πιάνει χώρο. Η B ξεκινά εκεί που τελειώνει ο χώρος της A. Ο browser αποφασίζει πρώτα το μέγεθος και τη θέση της A, και μετά πού μπαίνει η B.

Η αλλαγή του `height` της A αλλάζει το μέγεθός της στο layout, οπότε η B κατεβαίνει. Ένα transform αλλάζει μόνο τον τρόπο που σχεδιάζεται η A. Η A κρατά τον αρχικό της χώρο, οπότε η B μένει εκεί που ήταν.

Ακολουθεί μια συγκεκριμένη σύγκριση. Η A ξεκινά με 200 × 40 CSS pixels, με τη B ακριβώς από κάτω της και χωρίς margins ή κενά. Ένα **CSS pixel** είναι η μονάδα που χρησιμοποιεί η CSS για το layout της σελίδας. Σε οθόνες υψηλής πυκνότητας, ένα CSS pixel καλύπτει πολλά φυσικά pixels. Το παράδειγμα χρησιμοποιεί `transform-origin: top left`, οπότε η αλλαγή κλίμακας μεγαλώνει την A από την πάνω αριστερή γωνία της αντί από το κέντρο της.

| Αλλαγή στην A | Χώρος που πιάνει η A στο normal flow | Πώς σχεδιάζεται η A | Η κορυφή της B, μετρημένη από την κορυφή της A |
| --- | --- | --- | --- |
| Καμία αλλαγή | 200 × 40 CSS px | 200 × 40 CSS px | 40 CSS px |
| `height: 80px` | 200 × 80 CSS px | 200 × 80 CSS px | 80 CSS px |
| `width: 400px` | 400 × 40 CSS px | 400 × 40 CSS px | 40 CSS px· εδώ το ύψος είναι σταθερό |
| `transform: translateY(24px)` | 200 × 40 CSS px | Ίδιο μέγεθος, σχεδιασμένη 24 CSS px πιο κάτω | 40 CSS px |
| `transform: scale(2)` | 200 × 40 CSS px | 400 × 80 CSS px | 40 CSS px |
| `transform: scale(0.5)` | 200 × 40 CSS px | 100 × 20 CSS px | 40 CSS px |

Τι να προσέξεις:

- **Με `scale(2)`, η A σχεδιάζεται και μέσα στον χώρο που καταλαμβάνει η B, χωρίς να τη σπρώχνει προς τα κάτω.** Ένα κουτί με transform μπορεί να επικαλύπτει τα γειτονικά του. Το κουτί μπορεί επίσης να κάνει έναν container να ξεχειλίσει, οπότε μπορεί να αλλάξουν το clipping ή οι scrollbars.
- **Με `scale(0.5)`, η B δεν ανεβαίνει** για να γεμίσει τον χώρο που τώρα μοιάζει άδειος.
- **Η αλλαγή κλίμακας δεν είναι το ίδιο με το να δώσεις στο κείμενο περισσότερο χώρο.** Ένα φαρδύτερο κουτί αφήνει το κείμενο να αναδιπλωθεί σε λιγότερες γραμμές. Η αλλαγή κλίμακας μεγεθύνει τις γραμμές που είχαν ήδη περάσει από layout.

### Τα `top` και `left` μετακινούν κουτιά με position {#top-and-left-move-positioned-boxes}

Τα `top` και `left` δουλεύουν μόνο σε elements με `position` διαφορετικό από το προεπιλεγμένο `static`. Το τι κάνουν εξαρτάται από αυτό το mode. Το `position: relative; top: 24px` σχεδιάζει το κουτί 24 pixels πιο κάτω και κρατά τον αρχικό του χώρο, οπότε η B δεν μετακινείται. Το `position: absolute` βγάζει το κουτί εντελώς από το normal flow, οπότε τα άλλα κουτιά αγνοούν το μέγεθός του. Τα [βασικά του layout στη CSS](/dump/blog/css-layout-fundamentals/) καλύπτουν αυτά τα modes στην ενότητα για το positioning.

Άρα το «τα γειτονικά κουτιά δεν μετακινήθηκαν» δεν σου λέει αν έτρεξε layout. Ένα animation στο `top` ή στο `left` ζητά ακόμα από τον browser να ξαναϋπολογίσει τη θέση του κουτιού σε κάθε βήμα. Ένα animation στο `transform` συχνά όχι.

Μια συνηθισμένη πεποίθηση είναι ότι τα CSS animations είναι πάντα φθηνά και τα JavaScript animations πάντα ακριβά. Αυτό που μετράει είναι ποια ιδιότητα αλλάζει. Ένα CSS animation στο `height` ζητά ακόμα layout σε κάθε βήμα. Η JavaScript που ενημερώνει ένα `transform` όχι.

## Όταν η ανάγνωση ενός μεγέθους βάζει τον browser να δουλέψει {#when-reading-a-size-makes-the-browser-work}

Ας πούμε ότι ο browser έχει ήδη περάσει από layout μια κλειστή γραμμή και ξέρει το ύψος της. Τώρα ο handler σου εμφανίζει τις λεπτομέρειες και διαβάζει αμέσως το `row.offsetHeight`:

1. Η εγγραφή κάνει το αποθηκευμένο layout να μην αντιστοιχεί πια στο DOM.
2. Η ανάγνωση ζητά το **τρέχον** ύψος, όχι το ύψος από την τελευταία φορά που ενημερώθηκε η οθόνη.
3. Για να δώσει σωστή απάντηση, ο browser πρέπει να τρέξει style και layout εκείνη τη στιγμή, πριν συνεχίσει η JavaScript σου.

Αυτό είναι το **forced synchronous layout**: μια ανάγνωση αναγκάζει τον browser να κάνει layout αμέσως, χωρίς να περιμένει την επόμενη ενημέρωση της οθόνης. Η ανάγνωση ενός μεγέθους δεν είναι ακριβή από μόνη της. Αν το layout είναι ήδη ενημερωμένο, ο browser απλώς επιστρέφει την αποθηκευμένη τιμή. Το πρόβλημα έρχεται όταν γράφεις, μετά διαβάζεις, μετά ξαναγράφεις μέσα σε ένα loop.

Το `offsetHeight` επιστρέφει έναν ακέραιο αριθμό CSS pixels για το ύψος του element, μαζί με το padding και τα borders αλλά χωρίς τα margins. Το `offsetHeight` αγνοεί τα transforms. Το `getBoundingClientRect()` επιστρέφει ένα ορθογώνιο μετρημένο από το **viewport**, την ορατή περιοχή της σελίδας. Αυτό το ορθογώνιο περιλαμβάνει την επίδραση των transforms και μπορεί να έχει δεκαδικά. Τα δύο APIs απαντούν σε διαφορετικά ερωτήματα, αλλά και τα δύο μπορούν να επιβάλουν layout.

### Δύο τρόποι να ανοίξεις και να μετρήσεις κάθε γραμμή {#two-ways-to-expand-and-measure-every-row}

Η σελίδα του demo έχει 24 γραμμές εργασιών. Και τα δύο κουμπιά της εμφανίζουν κάθε παράγραφο με λεπτομέρειες και μετά χρειάζονται το ύψος κάθε γραμμής **αφού ανοίξουν** οι λεπτομέρειές της. Η μόνη διαφορά είναι η σειρά των αναγνώσεων και των εγγραφών.

Η πρώτη εκδοχή διαβάζει κάθε ύψος αμέσως μετά την εμφάνιση των λεπτομερειών της αντίστοιχης γραμμής:

```js
function expandInterleaved() {
  const heights = [];

  for (const row of rows) {
    row.details.hidden = false;
    heights.push(row.element.offsetHeight);
  }

  return heights;
}
```

Τι να προσέξεις: κάθε ανάγνωση του `offsetHeight` έρχεται μετά από μια εγγραφή που έκανε το αποθηκευμένο layout να μην αντιστοιχεί πια στο DOM, οπότε ο browser πρέπει να τρέξει layout 24 φορές, μία ανά γραμμή. Είναι σκόπιμα αναποτελεσματικός κώδικας για εκπαιδευτικούς σκοπούς.

Η δεύτερη εκδοχή κάνει πρώτα όλες τις εγγραφές και μετά όλες τις αναγνώσεις:

```js
function expandBatched() {
  for (const row of rows) {
    row.details.hidden = false;
  }

  const heights = [];

  for (const row of rows) {
    heights.push(row.element.offsetHeight);
  }

  return heights;
}
```

Τι να προσέξεις: η πρώτη ανάγνωση επιβάλλει ακόμα layout, γιατί τα νέα ύψη δεν υπάρχουν ακόμα. Αυτό το ένα layout όμως καλύπτει και τις 24 αλλαγές, οπότε οι άλλες 23 αναγνώσεις το ξαναχρησιμοποιούν.

Η σελίδα επίσης βάζει τη δουλειά κάθε κουμπιού ανάμεσα σε marks του **User Timing**. Το `performance.mark()` καταγράφει μια χρονοσφραγίδα με όνομα. Το `performance.measure()` καταγράφει ένα διάστημα με όνομα ανάμεσα σε δύο marks. Και τα δύο εμφανίζονται στο panel Performance του browser, οπότε μπορείς να βρεις το άνοιγμα των γραμμών σε μια καταγραφή. Δείχνουν πότε έτρεξε ο κώδικας, όχι πότε εμφανίστηκαν τα pixels του.

### Δοκίμασε ολόκληρη τη σελίδα {#try-the-full-page}

Αποθήκευσε τα τρία αρχεία παρακάτω στον ίδιο φάκελο:

- `index.html`
- `rendering.css`
- `rendering.js`

Μετά άνοιξε το `index.html` σε έναν browser βασισμένο στο Chromium. Δεν υπάρχει βήμα build. Εκτός από τα δύο κουμπιά ανοίγματος, η σελίδα έχει ένα checkbox ολοκλήρωσης και έναν editor για κάθε εργασία, που χρησιμοποιούνται και τα δύο αργότερα σε αυτό το άρθρο. Έχει επίσης επιλογή θέματος. Ο editor εμφανίζεται με ολίσθηση μέσα από ένα σύντομο animation σε `transform` και `opacity`, που απενεργοποιείται όταν το λειτουργικό σύστημα ζητά μειωμένη κίνηση.

<details>
<summary>Ολόκληρο το <code>index.html</code></summary>

```html
<!doctype html>
<html lang="en" data-theme="dark">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Task rendering comparison</title>
    <link rel="stylesheet" href="./rendering.css" />
    <script src="./rendering.js" defer></script>
  </head>
  <body>
    <main class="page">
      <h1>Task rendering comparison</h1>
      <p>Expand details and measure the new row heights. Reload before comparing runs.</p>
      <label for="theme">Theme</label>
      <select id="theme">
        <option value="dark">Dark</option>
        <option value="light">Light</option>
      </select>
      <div class="controls">
        <button id="interleaved" type="button">Expand: interleaved (inefficient)</button>
        <button id="batched" type="button">Expand: batched</button>
        <button id="collapse" type="button">Collapse details</button>
      </div>
      <p id="measurement" role="status">No expanded heights measured yet.</p>
      <section id="editor" class="editor" aria-labelledby="editor-heading" hidden>
        <h2 id="editor-heading">Edit task title</h2>
        <form id="editor-form">
          <label for="editor-title">Title</label>
          <input id="editor-title" name="title" required />
          <div class="controls">
            <button type="submit">Save title</button>
            <button id="close-editor" type="button">Cancel</button>
          </div>
        </form>
      </section>
      <ul id="tasks" class="task-list" role="list"></ul>
      <template id="task-template">
        <li class="task-row">
          <div class="task-line">
            <span class="task-title"></span>
            <label class="completion">
              <input type="checkbox" />
              Done <span class="completion-name visually-hidden"></span>
            </label>
            <button class="edit" type="button">Edit</button>
          </div>
          <p class="task-details" hidden>
            Check the task's expected result, record what changed, and explain the next step.
          </p>
        </li>
      </template>
    </main>
  </body>
</html>
```

</details>

<details>
<summary>Ολόκληρο το <code>rendering.css</code></summary>

```css
:root {
  color-scheme: dark;
  --page: #111417;
  --surface: #181d21;
  --text: #f3efe8;
  --muted: #b8b0a5;
  --accent: #ff9b6d;
  --line: rgba(203, 221, 230, 0.18);
}

:root[data-theme="light"] {
  color-scheme: light;
  --page: #f4efe8;
  --surface: #fbf7f2;
  --text: #201916;
  --muted: #66564d;
  --accent: #a34d2d;
  --line: rgba(71, 52, 39, 0.2);
}

* {
  box-sizing: border-box;
}

[hidden] {
  display: none !important;
}

body {
  margin: 0;
  background: var(--page);
  color: var(--text);
  font:
    1.1875rem/1.5 system-ui,
    sans-serif;
}

.page {
  width: min(100% - 2rem, 48rem);
  margin: 2rem auto;
}

h1 {
  font-size: 1.75rem;
}

h2 {
  font-size: 1.25rem;
}

button,
input,
select {
  max-width: 100%;
  font: inherit;
  color: inherit;
  accent-color: var(--accent);
}

button,
input:not([type="checkbox"]),
select {
  border: 1px solid var(--muted);
  border-radius: 0.3rem;
  background: var(--surface);
  padding: 0.4rem 0.6rem;
}

button {
  cursor: pointer;
  white-space: normal;
}

:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.controls,
.task-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.controls {
  margin-block: 1rem;
}

.task-list {
  display: grid;
  gap: 0.75rem;
  padding: 0;
  list-style: none;
}

.task-row,
.editor {
  padding: 1rem;
  border: 1px solid var(--line);
  border-radius: 0.4rem;
  background: var(--surface);
}

.task-title {
  flex: 1 1 14rem;
  min-width: 0;
}

.task-title,
#measurement {
  overflow-wrap: anywhere;
}

.completion {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.is-done .task-title {
  color: var(--accent);
}

.task-details {
  margin: 1rem 0 0;
  color: var(--muted);
}

#editor-title {
  display: block;
  width: 100%;
}

.editor:not([hidden]) {
  animation: editor-enter 180ms ease-out;
}

@keyframes editor-enter {
  from {
    transform: translateY(0.5rem);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .editor:not([hidden]) {
    animation: none;
  }
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
```

</details>

<details>
<summary>Ολόκληρο το <code>rendering.js</code></summary>

Το `template.content.firstElementChild.cloneNode(true)` αντιγράφει το markup της γραμμής από το element `<template>`. Ένα `<template>` κρατά HTML που ο browser κάνει parse αλλά δεν εμφανίζει, οπότε το script μπορεί να βγάλει 24 αντίγραφα της ίδιας γραμμής.

```js
const list = document.querySelector("#tasks");
const template = document.querySelector("#task-template");
const measurement = document.querySelector("#measurement");
const editor = document.querySelector("#editor");
const editorTitle = document.querySelector("#editor-title");
const rows = [];
let editingRow = null;

for (let index = 0; index < 24; index += 1) {
  const element = template.content.firstElementChild.cloneNode(true);
  const title = element.querySelector(".task-title");
  const completionName = element.querySelector(".completion-name");
  const editButton = element.querySelector(".edit");
  const checkbox = element.querySelector('input[type="checkbox"]');
  const details = element.querySelector(".task-details");
  const text = `Task ${index + 1}: inspect the expanded row`;

  title.textContent = text;
  completionName.textContent = text;
  editButton.setAttribute("aria-label", `Edit ${text}`);

  const row = { element, title, completionName, editButton, details };
  rows.push(row);
  list.append(element);

  checkbox.addEventListener("change", () => {
    element.classList.toggle("is-done", checkbox.checked);
  });

  editButton.addEventListener("click", () => {
    editingRow = row;
    editorTitle.value = title.textContent;
    editor.hidden = false;
    editorTitle.focus();
  });
}

// Deliberately inefficient: each height read follows a write that makes layout out of date.
function expandInterleaved() {
  const heights = [];

  for (const row of rows) {
    row.details.hidden = false;
    heights.push(row.element.offsetHeight);
  }

  return heights;
}

// Batched: reveal every row first, then read every expanded height.
function expandBatched() {
  for (const row of rows) {
    row.details.hidden = false;
  }

  const heights = [];

  for (const row of rows) {
    heights.push(row.element.offsetHeight);
  }

  return heights;
}

function expandAndReport(expand, name) {
  performance.mark(`${name}:start`);
  const heights = expand();
  performance.mark(`${name}:end`);
  performance.measure(name, `${name}:start`, `${name}:end`);

  let total = 0;

  for (const height of heights) {
    total += height;
  }

  measurement.textContent = `${heights.length} expanded rows. Heights (CSS px): ${heights.join(", ")}. Sum of row heights: ${total} CSS px (excluding list gaps).`;
}

document.querySelector("#interleaved").addEventListener("click", () => {
  expandAndReport(expandInterleaved, "expand-interleaved");
});

document.querySelector("#batched").addEventListener("click", () => {
  expandAndReport(expandBatched, "expand-batched");
});

document.querySelector("#collapse").addEventListener("click", () => {
  for (const row of rows) {
    row.details.hidden = true;
  }

  measurement.textContent = "Details collapsed. No expanded heights measured yet.";
});

function closeEditor() {
  editor.hidden = true;
  editingRow.editButton.focus();
  editingRow = null;
}

document.querySelector("#editor-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = editorTitle.value;
  editingRow.title.textContent = text;
  editingRow.completionName.textContent = text;
  editingRow.editButton.setAttribute("aria-label", `Edit ${text}`);
  closeEditor();
});

document.querySelector("#close-editor").addEventListener("click", closeEditor);

document.querySelector("#theme").addEventListener("change", (event) => {
  document.documentElement.dataset.theme = event.target.value;
});
```

</details>

Η γραμμή κατάστασης αναφέρει το άθροισμα των υψών των γραμμών. Αφήνει έξω τα κενά ανάμεσα στις γραμμές, οπότε δεν είναι το ύψος ολόκληρης της λίστας. Τα marks του User Timing περικλείουν μόνο το άνοιγμα των γραμμών και τις αναγνώσεις, όχι την ενημέρωση του κειμένου κατάστασης που ακολουθεί.

### Γιατί αυτό το batching κρατά το ίδιο αποτέλεσμα {#why-this-batching-keeps-the-same-result}

Μια βελτιστοποίηση πρέπει να μετρά το ίδιο πράγμα με τον κώδικα που αντικαθιστά. Και στις δύο εκδοχές, κάθε ύψος διαβάζεται αφού γίνουν ορατές οι λεπτομέρειες της αντίστοιχης γραμμής. Σε αυτό το layout, το άνοιγμα των λεπτομερειών μιας γραμμής μπορεί να σπρώξει μια άλλη γραμμή πιο κάτω στη σελίδα χωρίς να αλλάξει το ύψος της. Έτσι, αν τα εμφανίσεις όλα πρώτα, παίρνεις τα ίδια 24 ύψη.

Αυτός ο συλλογισμός εξαρτάται από το layout. Η αλλαγή της σειράς μπορεί να αλλάξει τις απαντήσεις σε οποιαδήποτε από αυτές τις περιπτώσεις:

- Μετρούσες θέσεις αντί για ύψη.
- Οι γραμμές μοιράζονταν ένα grid με ίσα ύψη.
- Η αλλαγή μιας γραμμής μπορούσε να αλλάξει το διαθέσιμο πλάτος μιας άλλης.

Το batching είναι ασφαλές μόνο όταν δεν αλλάζει την κατάσταση που μετράς.

Ο γενικός κανόνας:

- Αν χρειάζεσαι την **παλιά** γεωμετρία, διάβασέ την πριν κάνεις τις αλλαγές.
- Αν χρειάζεσαι τη **νέα** γεωμετρία, κάνε πρώτα όλες τις αλλαγές και δέξου το ένα layout που επιβάλλει η πρώτη ανάγνωση.

Ένα loop που εναλλάσσει ανάγνωση, εγγραφή, ανάγνωση, εγγραφή και επιβάλλει layout κάθε φορά λέγεται **layout thrashing**.

## Κατέγραψε μία αλληλεπίδραση πριν τη βελτιστοποιήσεις {#record-one-interaction-before-optimizing-it}

Χρησιμοποίησε τη σελίδα του demo για να επιβεβαιώσεις ότι η εκδοχή που εναλλάσσει εγγραφές και αναγνώσεις επιβάλλει πράγματι layout μία φορά ανά γραμμή. Να καταγράφεις μία αλληλεπίδραση κάθε φορά, ώστε να μην ανακατεύεται άλλη δουλειά.

1. Φόρτωσε ξανά τη σελίδα ώστε να ξεκινά με:
   - 24 κλειστές γραμμές
   - τον editor κλειστό
   - τίποτα σημειωμένο ως ολοκληρωμένο
2. Κράτα ίδια και στις δύο εκτελέσεις:
   - το μέγεθος του παραθύρου
   - το zoom
   - το θέμα
3. Άνοιξε τα DevTools και διάλεξε το panel **Performance**. Πάτα το κουμπί καταγραφής.
4. Πάτα μία φορά το **Expand: interleaved (inefficient)** και μετά σταμάτα την καταγραφή.
5. Βρες το `expand-interleaved` στο track **Timings**. Από κάτω του, στο track **Main**, θα δεις τον click handler με πολλές μικρές εγγραφές **Recalculate Style** και **Layout** μέσα του. Τα ονόματα των εγγραφών μπορεί να διαφέρουν λίγο ανάμεσα σε εκδόσεις του browser.
6. Πάτα μία από τις εγγραφές Layout και κοίτα το stack trace της στο panel λεπτομερειών κάτω κάτω. Δείχνει την ανάγνωση του `offsetHeight` στο `expandInterleaved`. Το sidebar **Insights** μπορεί επίσης να τη σημειώσει ως forced reflow.
7. Φόρτωσε ξανά τη σελίδα και επανάλαβε με το **Expand: batched**. Έλεγξε ότι η γραμμή κατάστασης δείχνει τα ίδια ύψη με πριν.

Σε καταγραφή στον Chromium 152 με viewport 960 × 800 CSS pixels, η δουλειά μέσα στα δύο marks του ανοίγματος έδειχνε έτσι:

| Μέσα στα marks του ανοίγματος | Εναλλαγή εγγραφών και αναγνώσεων | Εγγραφές και αναγνώσεις σε ομάδες |
| --- | --- | --- |
| Ενημερώσεις style (`UpdateLayoutTree` στο raw trace) | 24 | 1 |
| Εγγραφές `Layout` | 24 | 1 |
| Μετρημένα ύψη γραμμών με ανοιχτές λεπτομέρειες | 24 τιμές των 122 CSS px | Οι ίδιες 24 τιμές |
| Άθροισμα υψών γραμμών, χωρίς τα κενά | 2928 CSS px | 2928 CSS px |

Τα ύψη και οι χρόνοι σου θα διαφέρουν ανάλογα με:

- τις γραμματοσειρές σου
- το μέγεθος του παραθύρου σου
- το μηχάνημά σου

Το μοτίβο που ψάχνεις όμως είναι το ίδιο: μία εκτέλεση layout ανά γραμμή όταν εναλλάσσεις εγγραφές και αναγνώσεις, και μία εκτέλεση layout συνολικά όταν κάνεις πρώτα όλες τις εγγραφές. Κάθε καταγραφή δείχνει επίσης ένα ακόμα Layout μετά τα marks. Είναι ο browser που κάνει layout για το ενημερωμένο κείμενο κατάστασης. Αυτό το Layout δεν είναι μέρος της σύγκρισης.

Διόρθωσε την αιτία που δείχνει η καταγραφή και μετά κατέγραψε ξανά την ίδια αλληλεπίδραση. Πρόσεξε ώστε μια γρηγορότερη εκδοχή να κάνει ακόμα την ίδια δουλειά. Η καταγραφή μπορεί να δείξει μικρότερο χρόνο αν αφαιρέσεις το κείμενο των λεπτομερειών ή αν μετρήσεις άλλη κατάσταση. Το προϊόν όμως δεν γίνεται καθόλου καλύτερο.

## Γιατί ένας αργός handler κάνει το animation να κολλάει {#why-a-slow-handler-makes-animation-stutter}

Μια οθόνη που ανανεώνεται στα 60 Hz, 60 φορές το δευτερόλεπτο, δείχνει νέα εικόνα περίπου κάθε 16,7 ms. Στα 120 Hz, είναι περίπου κάθε 8,3 ms. Αν ο browser θέλει μια νέα εικόνα έτοιμη για την επόμενη ανανέωση, ό,τι χρειάζεται για να την παράγει πρέπει να χωρέσει σε αυτό το διάστημα. Αυτό περιλαμβάνει τη JavaScript σου και τη δική του δουλειά για style, layout και paint.

Ένα **thread** είναι μια σειρά δουλειάς που τρέχει ένα βήμα τη φορά. Κάθε σελίδα έχει ένα **main thread**, που:

- τρέχει τη JavaScript σου
- χειρίζεται τα events
- κάνει το μεγαλύτερο μέρος της δουλειάς για style, layout και paint

Όσο τρέχει μια συνάρτηση JavaScript, το main thread δεν μπορεί να κάνει τίποτα άλλο, ούτε απόδοση.

Ο browser χρησιμοποιεί όντως άλλα threads για κάποια δουλειά απόδοσης. Κάθε ενημέρωση όμως που χρειάζεται το main thread πρέπει να περιμένει μέχρι να τελειώσει η JavaScript σου.

### Ένας απασχολημένος handler μπορεί να καθυστερήσει πολλές ενημερώσεις {#one-busy-handler-can-delay-several-updates}

Φαντάσου μια οθόνη στα 60 Hz και έναν handler που ξεκινά τη χρονική στιγμή μηδέν και κρατά το main thread απασχολημένο με υπολογισμούς για 55 ms. Ένα animation στη σελίδα χρειάζεται νέα θέση από τη JavaScript σε κάθε ανανέωση. Αυτό το χρονολόγιο είναι παράδειγμα, όχι μέτρηση:

```text
0 ms       Handler starts.
16.7 ms    Still busy: no new position from JavaScript.
33.3 ms    Still busy: no new position from JavaScript.
50.0 ms    Still busy: no new position from JavaScript.
55 ms      Handler ends; the remaining rendering work can start.
66.7 ms    Next refresh the update can aim for.
```

Η οθόνη συνεχίζει να δείχνει την τελευταία εικόνα σε αυτές τις ανανεώσεις, οπότε το animation παγώνει στη θέση του. Στο πρώτο frame που σχεδιάζεται με νέα θέση animation, ένα animation βασισμένο στον χρόνο πηδάει μπροστά για να καλύψει τον χρόνο που πέρασε. Τέτοιες άνισες και καθυστερημένες ενημερώσεις κάνουν την κίνηση να κολλάει. Αυτό το ορατό κόλλημα λέγεται **jank**.

Ο browser μπορεί να χάσει μια ανανέωση ακόμα κι αν ο handler τρέξει για λιγότερο από 16,7 ms. Αυτό μπορεί να συμβεί αν ο handler ξεκινήσει αργά ή αφήσει πολύ λίγο χρόνο για την υπόλοιπη δουλειά. Άρα ένας γρήγορος handler από μόνος του δεν αποδεικνύει ότι η οθόνη ενημερώθηκε γρήγορα. Ένας μέσος όρος frames ανά δευτερόλεπτο μπορεί επίσης να κρύψει μερικά μεγάλα κενά.

Για το πώς τα tasks, τα microtasks και η απόδοση παίρνουν σειρά στο main thread, δες τις [μηχανές και τα runtimes της JavaScript](/dump/blog/javascript-engines-and-runtimes/).

## Τα layers και το compositor thread {#layers-and-the-compositor-thread}

Φαντάσου ότι ο browser κρατά τα pixels του editor, που έχουν περάσει από rasterization, χωριστά από την υπόλοιπη σελίδα. Τότε μπορεί να μετακινήσει τον editor ή να αλλάξει τη διαφάνειά του κάνοντας compositing αυτών των pixels σε νέα θέση, χωρίς να ξαναπεράσει κάθε γράμμα από paint. Αυτό το κομμάτι που κρατιέται χωριστά είναι ένα **composited layer**.

Ο browser κάνει compositing σε ένα ξεχωριστό **compositor thread**. Ένα CSS animation σε `transform` ή `opacity` που τρέχει ήδη μπορεί να περάσει σε αυτό το thread. Τότε το animation συνεχίζει να κινείται ακόμα κι όταν ένας JavaScript handler που τρέχει πολλή ώρα μπλοκάρει το main thread. Αυτός είναι ο δεύτερος λόγος που τα `transform` και `opacity` είναι καλές επιλογές για animation. Δεν πληροί όμως κάθε animation τις προϋποθέσεις, οπότε έλεγξε την καταγραφή αν ένα animation που τρέχει κολλάει ακόμα.

### Ένα animation που το οδηγεί η JavaScript χρειάζεται ακόμα το main thread {#javascript-driven-animation-still-needs-the-main-thread}

Ένα animation που χρησιμοποιεί JavaScript για να υπολογίσει κάθε νέα τιμή του `transform` χρειάζεται αυτή η JavaScript να τρέξει στο main thread σε κάθε βήμα. Άρα ένας handler που τρέχει πολλή ώρα το μπλοκάρει ακόμα, παρόλο που η ιδιότητα είναι φθηνή στην απόδοση. Ο editor του demo το αποφεύγει αυτό. Ο click handler του απλώς εμφανίζει το panel. Από εκεί και πέρα, κάθε βήμα το παράγει ένα CSS animation.

Όταν οδηγείς ένα animation από τη JavaScript, χρησιμοποίησε το `requestAnimationFrame()`. Τρέχει το callback σου λίγο πριν την επόμενη απόδοση του browser, γι' αυτό είναι το σωστό σημείο για να ορίσεις την επόμενη τιμή του animation. Χρησιμοποίησε τη χρονοσφραγίδα που περνά στο callback σου για να υπολογίσεις πόσο έπρεπε να έχει προχωρήσει το animation, αντί να μετακινείς σταθερό αριθμό pixels σε κάθε κλήση. Το callback όμως τρέχει στο ίδιο main thread. Άρα 55 ms δουλειάς μέσα του μπλοκάρουν ακόμα για 55 ms. Μια εγγραφή που ακολουθείται από ανάγνωση μεγέθους μέσα του επιβάλλει ακόμα layout.

### Τα elements, τα stacking contexts και τα layers είναι διαφορετικά πράγματα {#elements-stacking-contexts-and-layers-are-different-things}

Τρεις δομές μπερδεύονται εύκολα:

- Ένα **DOM element** είναι ένα node στο document, όπως ένα κουμπί ή μια παράγραφος.
- Ένα **stacking context** είναι μια ομάδα elements που η CSS στοιβάζει μαζί όταν το περιεχόμενο επικαλύπτεται. Ιδιότητες όπως το `transform`, το `opacity` κάτω από 1 και ένα element με position και `z-index` δημιουργούν ένα. Το `z-index` ταξινομεί elements μόνο μέσα στο ίδιο stacking context. Γι' αυτό το `z-index: 9999` μερικές φορές δεν φέρνει ένα dropdown μπροστά. Το dropdown είναι παγιδευμένο μέσα στο stacking context ενός γονικού element, που είναι το ίδιο στοιβαγμένο κάτω από κάτι άλλο.
- Ένα **composited layer** είναι ένα από τα κομμάτια στα οποία ο browser αποφασίζει μόνος του να χωρίσει το περιεχόμενο που αποδόθηκε, ώστε να κάνει compositing στο καθένα χωριστά.

Δεν υπάρχει ένα layer ανά element. Ούτε η δημιουργία ενός stacking context εγγυάται δικό του layer. Ο browser αποφασίζει πώς ομαδοποιεί το περιεχόμενο. Αυτές οι αποφάσεις μπορεί να αλλάξουν καθώς αλλάζουν η σελίδα και τα animations της.

### Και τα layers κοστίζουν μνήμη και δουλειά {#layers-cost-memory-and-work-too}

Κάθε layer προσθέτει κόστος:

- τα pixels του πιάνουν μνήμη
- το rasterization κάθε layer θέλει δουλειά
- ο compositor πρέπει να συνδυάσει όλα τα layers

Τα μεγάλα layers και οι οθόνες υψηλής πυκνότητας κάνουν καθένα από αυτά ακριβότερο. Η χρήση της GPU για compositing δεν κάνει δωρεάν τα επιπλέον layers.

Το `will-change: transform` λέει στον browser ότι ένα element είναι πιθανό να αλλάξει, κάτι που μπορεί να τον κάνει να ετοιμάσει ένα layer από πριν. Το `will-change: transform` κρατά επίσης αυτούς τους πόρους δεσμευμένους. Αυτή η δήλωση δημιουργεί επίσης ένα stacking context. Γι' αυτό μην το προσθέτεις σε κάθε γραμμή εργασίας. Ξεκίνα χωρίς αυτό. Δοκίμασέ το σε ένα συγκεκριμένο element μόνο όταν μια καταγραφή δείχνει ένα πρόβλημα που θα μπορούσε να διορθώσει. Η σελίδα του demo δεν το χρειάζεται.

### Έλεγξε τη σχεδίαση και τα layers στα DevTools {#check-drawing-and-layers-in-devtools}

Όταν υποψιάζεσαι τη σχεδίαση και όχι το layout, έλεγξέ τη απευθείας:

- **Paint flashing:** άνοιξε το command menu των DevTools (Ctrl+Shift+P, ή Cmd+Shift+P στο macOS) και τρέξε το **Show Rendering**. Ενεργοποίησε το **Paint flashing**. Άλλαξε το checkbox μιας εργασίας στη σελίδα του demo. Αναβοσβήνει πράσινη μόνο η περιοχή που ξαναπέρασε από paint, οπότε βλέπεις ότι μια αλλαγή χρώματος δεν ξαναπερνά από paint κάθε γραμμή. Το paint flashing δείχνει πού έγινε paint, όχι πόση ώρα πήρε.
- **Τα layers του editor:** κατέγραψε το άνοιγμα του editor στο panel Performance. Θα δεις δουλειά για style, layout και paint όταν εμφανίζεται, και μετά τα βήματα του animation. Το panel **Layers** (στο μενού «More tools» των DevTools) δείχνει ποια layers υπάρχουν και γιατί δημιουργήθηκε το καθένα.

Η λέξη `transform` στη CSS σου, ή μια καταγραφή χωρίς εμφανείς εγγραφές Layout, δεν αποδεικνύει ότι ένα animation τρέχει ολόκληρο στον compositor. Αυτό το επιβεβαιώνεις στα panels Performance και Layers.

## Η δουλειά του browser σε σχέση με την Angular {#connect-the-browser-work-back-to-angular}

Σε μια εφαρμογή Angular, μια καταγραφή επιδόσεων μπορεί να δείξει δύο είδη κόστους:

- **Δουλειά της Angular:**
  - προγραμματισμός ενημερώσεων
  - αποτίμηση των bindings του template
  - έλεγχος των components
  - αλλαγή τιμών στο DOM
- **Δουλειά του browser:** ο browser αντιδρά στις αλλαγές στο DOM και στη CSS με:
  - style
  - layout
  - σχεδίαση

Και τα δύο μετράνε. Διορθώνονται όμως με διαφορετικό τρόπο.

Μη διαβάζεις μεγέθη μέσα σε εκφράσεις του template. Ένα **binding** συνδέει μια τιμή στο template, όπως το `{{ title }}` ή το `[hidden]="..."`, με το DOM. Η Angular ξαναποτιμά τα bindings κάθε φορά που ελέγχει το component. Μια μέθοδος που διαβάζει το `offsetHeight` από ένα binding μπορεί να επιβάλει layout σε κάθε έλεγχο.

Χρησιμοποίησε το `@for (...; track task.id)` ώστε η Angular να μπορεί να αντιστοιχίσει κάθε εργασία στο υπάρχον element της στο DOM αντί να ξαναδημιουργεί γραμμές. Αυτό μειώνει τη δουλειά της Angular και τις αλλαγές στο DOM. Το tracking δεν κάνει φθηνότερο το layout μιας γραμμής που είναι πραγματικά ψηλότερη.

### Μέτρα αφού η Angular ενημερώσει το DOM {#measure-after-angular-has-updated-the-dom}

Αυτό είναι το άνοιγμα με όλες τις εγγραφές πρώτα, ως Angular component. Χρησιμοποιεί τρία κομμάτια της Angular:

- Ένα **signal** κρατά μια τιμή και λέει στην Angular πότε αλλάζει, ώστε η Angular να ενημερώσει τα σημεία του template που τη διαβάζουν. Το `signal(false)` δημιουργεί ένα. Το `expanded()` το διαβάζει. Το `expanded.set(true)` το αλλάζει.
- Το `viewChildren("row")` επιστρέφει ένα signal που περιέχει κάθε element του template σημειωμένο με `#row`. Καθένα δίνεται μέσα σε ένα `ElementRef`. Η ιδιότητα `nativeElement` του `ElementRef` είναι το πραγματικό element του DOM.
- Το `afterNextRender` τρέχει ένα callback μία φορά, αφού η Angular ενημερώσει την επόμενη φορά το DOM. Η φάση του `read` είναι για ανάγνωση μεγεθών, οπότε η Angular ομαδοποιεί αυτές τις αναγνώσεις αντί να τις ανακατεύει με εγγραφές στο DOM.

Αποθήκευσέ το ως `task-rows.ts` σε μια εφαρμογή Angular, και πρόσθεσε το προηγούμενο `rendering.css` ως global stylesheet:

```ts
import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChildren,
} from "@angular/core";

@Component({
  selector: "task-rows",
  template: `
    <main class="page">
      <h1>Measure expanded task rows</h1>
      <button type="button" (click)="expandAndMeasure()">Expand and measure</button>
      <p role="status">{{ measurement() }}</p>
      <ul class="task-list" role="list">
        @for (task of tasks; track task.id) {
          <li #row class="task-row">
            <span class="task-title">{{ task.title }}</span>
            <p class="task-details" [hidden]="!expanded()">
              Check the expected result and record the next step.
            </p>
          </li>
        }
      </ul>
    </main>
  `,
})
export class TaskRows {
  readonly tasks = [
    { id: 1, title: "Inspect the row's expanded height" },
    { id: 2, title: "Compare the same geometry after batching" },
  ];
  readonly expanded = signal(false);
  readonly measurement = signal("No expanded heights measured yet.");
  readonly rows = viewChildren<ElementRef<HTMLLIElement>>("row");
  private readonly injector = inject(Injector);

  expandAndMeasure(): void {
    this.expanded.set(true);

    afterNextRender(
      {
        read: () => {
          const heights: number[] = [];

          for (const row of this.rows()) {
            heights.push(row.nativeElement.offsetHeight);
          }

          this.measurement.set(`Expanded heights (CSS px): ${heights.join(", ")}`);
        },
      },
      { injector: this.injector },
    );
  }
}
```

Τι να προσέξεις:

- Το `expandAndMeasure()` αλλάζει το signal `expanded` και μετά ζητά μια μέτρηση μετά την επόμενη απόδοση. Εδώ «απόδοση» σημαίνει ότι η Angular έχει γράψει τις νέες τιμές στο DOM. Ο browser δεν έχει απαραίτητα περάσει τίποτα από paint ακόμα. Η πρώτη ανάγνωση του `offsetHeight` επιβάλλει ακόμα ένα layout, ακριβώς όπως η εκδοχή σε JavaScript που κάνει πρώτα όλες τις εγγραφές.
- Το αποτέλεσμα μπαίνει σε ένα άλλο signal, το `measurement`, που το εμφανίζει το template.

Το `afterNextRender` χρειάζεται ένα **injection context**. Αυτό είναι το χρονικό παράθυρο μέσα στο οποίο η Angular μπορεί να δώσει τις εξαρτήσεις ενός component. Το injection context είναι διαθέσιμο όσο η Angular δημιουργεί το component, μεταξύ άλλων στον constructor και στους initializers των πεδίων. Το context καλύπτει επίσης μερικά ακόμα σημεία, όπως τις factory functions των providers. Ένας click handler τρέχει αργότερα, έξω από αυτό το παράθυρο. Γι' αυτό το component αποθηκεύει τον `Injector` του σε έναν initializer πεδίου και τον περνά ρητά στο `afterNextRender`. Το [άρθρο για το dependency injection](/dump/blog/angular-dependency-injection/) εξηγεί αναλυτικά τους injectors.

Τα render callbacks όπως το `afterNextRender` δεν τρέχουν στο server-side rendering ή στο prerendering, οπότε αυτή η μέτρηση γίνεται μόνο στον browser.

Για να ξεκινήσει η εφαρμογή, το `main.ts` κάνει bootstrap το component:

```ts
import { bootstrapApplication } from "@angular/platform-browser";
import { TaskRows } from "./task-rows";

bootstrapApplication(TaskRows).catch((error: unknown) => {
  console.error(error);
});
```

Το `index.html` της εφαρμογής περιέχει το `<task-rows></task-rows>` εκεί που πρέπει να εμφανιστεί το component.

Αν ένα πραγματικό feature πρέπει να αντιδρά κάθε φορά που αλλάζει το μέγεθος ενός element, και όχι μία φορά μετά από ένα κλικ, κοίτα το `ResizeObserver` αντί να διαβάζεις μεγέθη σε κάθε έλεγχο της Angular.

## Τι κάνεις με όλα αυτά {#what-to-do-with-this}

Πίσω στα τρία ερωτήματα της αρχής:

1. **Μια μικρή αλλαγή στο DOM μπορεί να είναι αργή** επειδή ο browser μπορεί να χρειαστεί να ξανακάνει τα παρακάτω για ό,τι επηρεάζει η αλλαγή:
   - style
   - layout
   - paint
   - rasterization
   - compositing

   Αυτό μπορεί να είναι πολύ περισσότερο από το ένα element που άγγιξες.
2. **Το `transform` συνήθως κοστίζει λιγότερο από το `top` ή το `left`** επειδή αλλάζει το πού σχεδιάζεται περιεχόμενο που έχει ήδη περάσει από paint, οπότε ο browser μπορεί συχνά να παραλείψει το layout και το paint και να κάνει μόνο compositing. Ένα CSS animation σε `transform` ή `opacity` που τρέχει μπορεί μάλιστα να συνεχίσει στο compositor thread όσο το main thread είναι απασχολημένο.
3. **Η ανάγνωση ενός ύψους μπορεί να βάλει τον browser να δουλέψει** επειδή ο browser πρέπει να σου δώσει την τρέχουσα απάντηση, οπότε τρέχει αμέσως όποιο style και layout εκκρεμεί.

Στην πράξη, όλα αυτά καταλήγουν σε τρεις συνήθειες:

- Μη διαβάζεις μεγέθη αμέσως μετά από εγγραφή στο DOM μέσα σε ένα loop. Κάνε όλες τις εγγραφές και μετά όλες τις αναγνώσεις.
- Κάνε animation στα `transform` και `opacity`, όχι στα `top`, `left`, `width` ή `height`.
- Κατέγραψε την αλληλεπίδραση στο panel Performance πριν βελτιστοποιήσεις. Κατέγραψέ τη ξανά μετά, για να ελέγξεις ότι η διόρθωση δούλεψε και ότι το αποτέλεσμα δεν άλλαξε.

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Ποιο βήμα υπολογίζει το νέο ύψος της γραμμής με τις ανοιχτές λεπτομέρειες;** Το layout. Στα επόμενα βήματα:
   - το paint περιγράφει τι θα σχεδιαστεί
   - το rasterization το μετατρέπει σε pixels
   - το compositing συνδυάζει τα κομμάτια
2. **Γιατί το loop που εναλλάσσει εγγραφές και αναγνώσεις τρέχει layout 24 φορές, ενώ το loop που κάνει πρώτα όλες τις εγγραφές μόνο μία;** Στο πρώτο loop, κάθε ανάγνωση ύψους έρχεται αμέσως μετά από μια εγγραφή που έκανε το αποθηκευμένο layout να μην αντιστοιχεί πια στο DOM. Στο δεύτερο loop, η πρώτη ανάγνωση τρέχει ένα layout για όλες τις αλλαγές και οι υπόλοιπες αναγνώσεις το ξαναχρησιμοποιούν.
3. **Θα μπορούσε η εκδοχή που κάνει πρώτα όλες τις εγγραφές να διαβάσει όλα τα ύψη πριν εμφανίσει τις λεπτομέρειες;** Όχι. Χρειάζεται τα ύψη των γραμμών με ανοιχτές λεπτομέρειες, οπότε μια νωρίτερη ανάγνωση θα μετρούσε λάθος κατάσταση αντί να κάνει την ίδια μέτρηση γρηγορότερα.
4. **Γιατί ένα animation σε `transform` που το οδηγεί η JavaScript μπορεί να κολλάει όσο τρέχει ένας handler που αργεί;** Η JavaScript που υπολογίζει κάθε βήμα χρειάζεται το main thread, που ο handler το χρησιμοποιεί ακόμα. Μια φθηνή ιδιότητα δεν βγάζει αυτή τη JavaScript από το main thread.

## Πηγές {#references}

- [Η αρχιτεκτονική RenderingNG του Chromium](https://developer.chrome.com/docs/chromium/renderingng-architecture): τα στάδια του pipeline απόδοσης του Chromium και πώς παραλείπει τη δουλειά που δεν χρειάζεται.
- [web.dev: Αποφυγή μεγάλων, σύνθετων layouts και layout thrashing](https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing): το forced synchronous layout και τα loops ανάγνωσης και εγγραφής.
- [Η προδιαγραφή CSSOM View](https://drafts.csswg.org/cssom-view/#dom-htmlelement-offsetheight), [MDN: `offsetHeight`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/offsetHeight) και [MDN: `getBoundingClientRect()`](https://developer.mozilla.org/en-US/docs/Web/API/Element/getBoundingClientRect): τι επιστρέφει κάθε API μεγέθους.
- [Η προδιαγραφή CSS Transforms](https://drafts.csswg.org/css-transforms-1/#transform-rendering) και [MDN: stacking contexts στη CSS](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Stacking_context): πώς τα transforms επηρεάζουν τη σχεδίαση αλλά όχι το layout, και πώς τα stacking contexts ταξινομούν το περιεχόμενο που επικαλύπτεται.
- [WHATWG HTML: ενημέρωση της απόδοσης](https://html.spec.whatwg.org/multipage/webappapis.html#update-the-rendering) και [MDN: `requestAnimationFrame()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame): πότε κάνει απόδοση ο browser και πότε τρέχουν τα callbacks των animations.
- [web.dev: animations με καλές επιδόσεις](https://web.dev/articles/animations-guide), [MDN: `will-change`](https://developer.mozilla.org/en-US/docs/Web/CSS/will-change) και [MDN: μειωμένη κίνηση](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion): η επιλογή ιδιοτήτων για animation, το κόστος του `will-change` και ο σεβασμός της μειωμένης κίνησης.
- [Οδηγός για το panel Performance στα Chrome DevTools](https://developer.chrome.com/docs/devtools/performance/reference), [Εργαλεία απόδοσης (render)](https://developer.chrome.com/docs/devtools/rendering/performance) και [Το panel Layers](https://developer.chrome.com/docs/devtools/layers): καταγραφή, paint flashing και επιθεώρηση των layers.
- [Angular: DOM APIs](https://angular.dev/guide/components/dom-apis), [`afterNextRender`](https://angular.dev/api/core/afterNextRender), [signals](https://angular.dev/guide/signals) και [ροή ελέγχου στο template](https://angular.dev/guide/templates/control-flow): τα render callbacks και οι φάσεις τους, τα signals και οι γραμμές με tracking.
