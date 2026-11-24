---
title: "Γιατί οι χρήστες βλέπουν ακόμα την παλιά έκδοση αφού κάνεις deploy"
description: "Μάθε πώς το caching του browser αποφασίζει πότε ένα αποθηκευμένο αντίγραφο μπορεί να ξαναχρησιμοποιηθεί, πώς το ελέγχουν τα ETags, και πώς τα ονόματα αρχείων με hash και το HTML που ελέγχεται πάντα κάνουν τους browsers των χρηστών να φορτώνουν τα νέα αρχεία μετά από κάθε deployment."
pubDate: "2026-10-07T11:00:00Z"
updatedDate: "2026-11-24"
tags:
  - http
  - caching
  - browser
audience:
  - frontend
  - backend
---

Κάνεις deploy μια διόρθωση. Ένα μέλος της ομάδας σου ανοίγει την εφαρμογή και βλέπει ακόμα το bug. Πατάει Ctrl+Shift+R. Το bug εξαφανίζεται.

Αυτό που έγινε είναι ότι ο browser του κράτησε ένα αντίγραφο του παλιού αρχείου JavaScript. Ο server είχε πει στον browser ότι μπορούσε να ξαναχρησιμοποιήσει αυτό το αντίγραφο. Αυτό το άρθρο εξηγεί:

- ποιος αποφασίζει για πόσο ένα αποθηκευμένο αντίγραφο μπορεί να ξαναχρησιμοποιείται
- πώς ο browser ελέγχει αν το αντίγραφό του είναι ακόμα τρέχον
- πώς οι browsers των χρηστών φορτώνουν τα νέα αρχεία μετά από ένα deployment, χωρίς να χρειαστεί κανείς να κάνει hard reload

Θα χρειαστείς το [άρθρο για το HTTP](/dump/blog/http-from-tcp-to-fetch/) για το τι είναι:

- ένα URL
- ένα HTTP request
- ένα HTTP response

Ένα response έχει **headers**, που το περιγράφουν και λένε πώς επιτρέπεται να το χειριστεί κανείς. Έχει επίσης ένα **body**, που περιέχει το HTML, τη JavaScript, το JSON ή άλλο περιεχόμενο. Η πρακτική ενότητα στο τέλος χρησιμοποιεί έναν μικρό server σε Node.js και τα DevTools ενός browser βασισμένου στο Chromium, όπως το Chrome ή το Edge.

## Περιεχόμενα {#contents}

1. [Από πού έρχεται το παλιό αντίγραφο](#where-the-old-copy-comes-from)
2. [Για πόσο μένει φρέσκο ένα αποθηκευμένο αντίγραφο](#how-long-a-saved-copy-stays-fresh)
3. [Έλεγχος ενός ληγμένου αντιγράφου με ETag](#checking-a-stale-copy-with-an-etag)
4. [Οι κλήσεις fetch() έχουν την ίδια μεταχείριση](#fetch-calls-get-the-same-treatment)
5. [Τα directives του Cache-Control που θα χρησιμοποιήσεις](#the-cache-control-directives-youll-use)
6. [Βγάλε τα αλλαγμένα αρχεία σε νέα URLs](#ship-changed-files-under-new-urls)
7. [Πώς το νέο HTML οδηγεί τον browser στα νέα αρχεία](#how-new-html-points-the-browser-to-new-files)
8. [Deploy χωρίς να χαλάσουν οι ανοιχτές καρτέλες](#deploy-without-breaking-open-tabs)
9. [Σερβίρισμα ενός ληγμένου αντιγράφου με έλεγχο στο παρασκήνιο](#serve-a-stale-copy-while-checking-in-the-background)
10. [Δες το caching να συμβαίνει στα DevTools](#watch-the-caching-happen-in-devtools)
11. [Άλλες caches που πρέπει να ξέρεις](#other-caches-to-know-about)
12. [Debugging του «Βλέπω ακόμα την παλιά έκδοση»](#debugging-i-still-see-the-old-version)

## Από πού έρχεται το παλιό αντίγραφο {#where-the-old-copy-comes-from}

Όταν ο browser σου κατεβάζει το `/assets/tasks.js`, μπορεί να αποθηκεύσει το response, και τα headers και το body, στο μηχάνημά σου. Την επόμενη φορά που μια σελίδα ζητήσει το ίδιο URL, ο browser ελέγχει αν έχει αποθηκευμένο response γι' αυτό και αν ο server επέτρεψε να ξαναχρησιμοποιηθεί. Αν ισχύουν και τα δύο, χρησιμοποιεί το αποθηκευμένο αντίγραφο αντί να κατεβάσει ξανά το αρχείο. Αυτός ο χώρος αποθήκευσης είναι η **HTTP cache** του browser.

Ένα response μπορεί να αποθηκευτεί σε περισσότερα από ένα σημεία:

```text
Browser HTTP cache  →  CDN cache, if there is one  →  your server
used only by you       shared by many users            where the response comes from
```

Ένα **CDN** (content delivery network) είναι ένα σύνολο από servers τοποθετημένους κοντά στους χρήστες. Μπορεί να κρατά το δικό του αντίγραφο ενός response και να το δίνει σε όποιον το ζητήσει. Κάθε προφίλ του browser έχει τη δική του HTTP cache (ένα ιδιωτικό παράθυρο παίρνει μια ξεχωριστή, προσωρινή). Όταν κάποιος λέει «η cache», αξίζει να ρωτήσεις ποια από αυτές εννοεί.

Ένα cache hit στον browser μπορεί να παρακάμψει εντελώς το δίκτυο. Ένα cache hit στο CDN σημαίνει ακόμα ένα request και ένα response μέσα από το δίκτυο. Απλώς η διαδρομή είναι πιο σύντομη από το να φτάσει ως τον server σου.

## Για πόσο μένει φρέσκο ένα αποθηκευμένο αντίγραφο {#how-long-a-saved-copy-stays-fresh}

Ο server σου αποφασίζει για πόσο μπορεί να ξαναχρησιμοποιείται ένα αποθηκευμένο αντίγραφο με το header `Cache-Control` του response. Ας πούμε ότι στέλνει το `/assets/tasks.js` με:

```http
Cache-Control: max-age=60
```

Αυτό σημαίνει «μπορείς να το ξαναχρησιμοποιείς για 60 δευτερόλεπτα χωρίς να με ρωτήσεις». Όσο ένα αποθηκευμένο αντίγραφο βρίσκεται μέσα σε αυτόν τον χρόνο, είναι **φρέσκο** (fresh). Μετά από αυτόν, είναι **ληγμένο** (stale). Ένα ληγμένο αντίγραφο παραμένει αποθηκευμένο, αλλά ο browser πρέπει να ρωτήσει τον server πριν το ξαναχρησιμοποιήσει.

Έτσι φαίνεται αυτό όταν κάνεις deploy στη μέση:

```text
12:00:00  The browser downloads tasks.js with max-age=60.
12:00:20  You deploy a new tasks.js. Nobody tells the browser.
12:00:30  The page asks for tasks.js again. The copy is 30 seconds old,
          so it's still fresh: the browser reuses the old file
          without sending any request.
12:01:00  The copy turns 60 seconds old and becomes stale.
12:01:05  The page asks again. Now the browser checks with the server
          and finds out about the new file.
```

Άρα «φρέσκο» σημαίνει μόνο ότι ο server επέτρεψε την επαναχρησιμοποίηση για τόσο χρόνο. Δεν σημαίνει ότι το αρχείο στον server δεν άλλαξε. Αυτό έπαθε το μέλος της ομάδας σου στην αρχή. Το αντίγραφό του ήταν ακόμα φρέσκο, οπότε ο browser του δεν ρώτησε ποτέ.

Τα 60 δευτερόλεπτα μετράνε από τη στιγμή που ο server σου δημιούργησε το response, όχι από τη στιγμή που το έλαβε ο browser. Αν ένα CDN κράτησε το response για 20 δευτερόλεπτα πριν το προωθήσει, στέλνει ένα header `Age: 20`. Έτσι στον browser μένουν μόνο 40 δευτερόλεπτα φρεσκάδας.

Ένας browser μπορεί επίσης να σβήσει νωρίτερα αποθηκευμένα αντίγραφα για να ελευθερώσει χώρο. Ένας μεγάλος χρόνος φρεσκάδας επιτρέπει την επαναχρησιμοποίηση, αλλά δεν εγγυάται ότι το αντίγραφο θα μείνει αποθηκευμένο.

## Έλεγχος ενός ληγμένου αντιγράφου με ETag {#checking-a-stale-copy-with-an-etag}

Θα ήταν σπατάλη να κατεβάζεις ξανά ολόκληρο ένα αρχείο μόνο για να μάθεις ότι δεν άλλαξε. Γι' αυτό οι servers μπορούν να βάζουν σε κάθε response μια ετικέτα έκδοσης. Ο browser χρησιμοποιεί αυτή την ετικέτα για να ρωτήσει «έχω ακόμα την τρέχουσα έκδοση;»

Αυτή η ετικέτα είναι το **ETag**, συντομογραφία του entity tag. Είναι ένα header του response με τιμή που διαλέγει ο server. Η τιμή μπορεί να είναι:

- ένα όνομα έκδοσης
- ένα αποτύπωμα των bytes του αρχείου
- οτιδήποτε άλλο αλλάζει κάθε φορά που αλλάζει το περιεχόμενο σε εκείνο το URL

### Ακολούθησε ένα έγγραφο HTML και στις δύο εκβάσεις {#follow-one-html-document-through-both-outcomes}

Αυτές είναι ανταλλαγές HTTP/1.1, χωρίς τα headers που δεν σχετίζονται. Κάθε body HTML έχει κοπεί στη μία γραμμή που μετράει: το script που φορτώνει.

Πρώτα, ο browser ζητά το `/index.html`. Ο server:

- στέλνει το έγγραφο
- επιτρέπει στον browser να το αποθηκεύσει
- απαιτεί έλεγχο πριν από κάθε επαναχρησιμοποίηση (αυτό σημαίνει το `no-cache`, περισσότερα παρακάτω)
- επισυνάπτει ένα ETag

Αυτό είναι το response:

```http
HTTP/1.1 200 OK
Content-Type: text/html
Cache-Control: no-cache
ETag: "html-v7"

<script type="module" src="/assets/tasks.a1b2.js"></script>
```

Ο browser αποθηκεύει το body και την ετικέτα. Την επόμενη φορά που χρειάζεται το `/index.html`, στέλνει ένα **conditional request**: ένα request που ζητά το body μόνο αν ισχύει μια συνθήκη. Το `If-None-Match` σημαίνει «στείλε μου το περιεχόμενο μόνο αν το ETag του δεν ταιριάζει πια με αυτό»:

```http
GET /index.html HTTP/1.1
Host: example.test
If-None-Match: "html-v7"
```

**Αν το έγγραφο δεν έχει αλλάξει,** η ετικέτα ταιριάζει ακόμα. Ο server απαντά χωρίς body:

```http
HTTP/1.1 304 Not Modified
Cache-Control: no-cache
ETag: "html-v7"
```

Το `304 Not Modified` λέει στον browser να χρησιμοποιήσει το body που έχει ήδη αποθηκεύσει. Ο browser ενημερώνει τα αποθηκευμένα headers και δείχνει το αποθηκευμένο έγγραφο.

**Αν το έγγραφο έχει αλλάξει,** για παράδειγμα επειδή ένα deployment το έβαλε να φορτώνει νέο script, ο server έχει διαφορετική ετικέτα. Το ίδιο conditional request παίρνει τώρα ολόκληρο το νέο έγγραφο:

```http
HTTP/1.1 200 OK
Content-Type: text/html
Cache-Control: no-cache
ETag: "html-v8"

<script type="module" src="/assets/tasks.c3d4.js"></script>
```

Ο browser αντικαθιστά το αποθηκευμένο έγγραφο και την ετικέτα. Το νέο HTML αναφέρει το URL ενός διαφορετικού script, οπότε ο browser ζητά μετά αυτό το νέο script. Έτσι ένα deployment φτάνει σε έναν browser. Το υπόλοιπο άρθρο χτίζει πάνω σε αυτό.

Ένας έλεγχος κοστίζει ακόμα ένα request και ένα response. Γλιτώνει το κατέβασμα του body όταν δεν άλλαξε τίποτα, όχι το ίδιο το round trip.

Ένας παλιότερος validator δουλεύει με τον ίδιο τρόπο με ημερομηνίες. Ο server στέλνει `Last-Modified`, και ο browser ρωτά με `If-Modified-Since`. Όταν ένα request περιέχει και `If-None-Match` και `If-Modified-Since`, ο server ακολουθεί το `If-None-Match`.

## Οι κλήσεις fetch() έχουν την ίδια μεταχείριση {#fetch-calls-get-the-same-treatment}

Ο browser χρησιμοποιεί την HTTP cache και για τα requests που κάνει η JavaScript σου με `fetch()`. Ένα response JSON από ένα API ακολουθεί τους ίδιους κανόνες φρεσκάδας και ETag με το HTML παραπάνω.

Πάρε ένα request για τις ανοιχτές εργασίες. Ένα σχετικό URL όπως το `/tasks?filter=open` πηγαίνει στο ίδιο **origin** με τη σελίδα. Ένα URL έχει το ίδιο origin με τη σελίδα όταν ταιριάζουν και τα τρία:

- το scheme (`http` ή `https`)
- το hostname
- το port

```js
const response = await fetch("/tasks?filter=open");
const tasks = await response.json();
```

Δεν γράφεις κανέναν κώδικα για ETag. Όταν ο browser αποθηκεύει ένα response του API που έχει ETag, αποθηκεύει μαζί και την ετικέτα. Όταν αυτό το αποθηκευμένο response χρειαστεί αργότερα έλεγχο, ο browser στέλνει μόνος του το `If-None-Match` με την ετικέτα. Αν ο server απαντήσει `304`, ο browser δίνει στον κώδικά σου το αποθηκευμένο body. Σε αυτή την περίπτωση ο κώδικάς σου βλέπει το `response.status` ως `200`, και το `response.json()` κάνει parse το αποθηκευμένο body κανονικά.

Κάθε κλήση του `response.json()` φτιάχνει νέο πίνακα. Η HTTP cache αποθηκεύει responses, όχι τους πίνακες που έφτιαξε ο κώδικάς σου από αυτά. Γι' αυτό ένα νεότερο response δεν ενημερώνει ποτέ έναν πίνακα ή μια λίστα που είναι ήδη στην οθόνη.

Μπορείς επίσης να πεις σε μία μόνο κλήση `fetch()` πώς να χρησιμοποιήσει την HTTP cache, με την επιλογή `cache`:

| Επιλογή `cache` | Τι κάνει ο browser για εκείνο το request                                  |
| -------------- | ----------------------------------------------------------------------- |
| `default`      | Ακολουθεί τους κανονικούς κανόνες φρεσκάδας και ETag                             |
| `no-cache`     | Ρωτά τον server πριν χρησιμοποιήσει ένα αποθηκευμένο αντίγραφο, ακόμα και φρέσκο      |
| `reload`       | Αγνοεί κάθε αποθηκευμένο αντίγραφο και κατεβάζει ξανά, μετά αποθηκεύει το νέο response |
| `no-store`     | Αγνοεί κάθε αποθηκευμένο αντίγραφο και δεν αποθηκεύει ούτε το νέο response         |

Για παράδειγμα, το `fetch("/tasks?filter=open", { cache: "no-cache" })` στέλνει ένα conditional request κάθε φορά που ο browser έχει αποθηκευμένο αντίγραφο με ETag.

## Τα directives του Cache-Control που θα χρησιμοποιήσεις {#the-cache-control-directives-youll-use}

Τώρα που είδες τη φρεσκάδα και τον έλεγχο, αυτές είναι οι τιμές του `Cache-Control` που στέλνει πιο συχνά ένας server. Ένα response μπορεί να συνδυάζει πολλές, χωρισμένες με κόμματα.

| Οδηγία (directive) | Τι λέει στις caches                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `max-age=60` | Το response μένει φρέσκο για 60 δευτερόλεπτα αφού το δημιούργησε ο server                                                   |
| `no-cache`   | Οι caches μπορούν να το αποθηκεύσουν, αλλά πρέπει να ρωτήσουν τον server πριν από κάθε επαναχρησιμοποίηση                                                  |
| `no-store`   | Οι caches δεν πρέπει να το αποθηκεύσουν καθόλου                                                                                         |
| `private`    | Μόνο ο browser του ίδιου του χρήστη μπορεί να το αποθηκεύσει, όχι μια κοινόχρηστη cache όπως ένα CDN                                              |
| `public`     | Οι κοινόχρηστες caches μπορούν να το αποθηκεύσουν, ακόμα και σε περιπτώσεις όπου κανονικά δεν θα το έκαναν, όπως requests με header `Authorization` |
| `immutable`  | Το περιεχόμενο σε αυτό το URL δεν θα αλλάξει όσο είναι φρέσκο, οπότε ο browser δεν χρειάζεται να το ελέγξει                         |

Το όνομα `no-cache` μπερδεύει πολύ κόσμο. Το directive `no-cache` επιτρέπει την αποθήκευση και απαιτεί έλεγχο. Το `no-store` είναι αυτό που απαγορεύει την αποθήκευση. Κανένα από τα δύο δεν σβήνει αντίγραφα που αποθηκεύτηκαν νωρίτερα με διαφορετική πολιτική.

Αν ένα response δεν έχει καθόλου header `Cache-Control`, οι browsers μπορεί να το ξαναχρησιμοποιούν για λίγο, με μια εκτιμώμενη διάρκεια ζωής βασισμένη στην ημερομηνία `Last-Modified` του. Αυτό λέγεται **heuristic freshness**. Είναι συχνή αιτία απρόσμενης επαναχρησιμοποίησης, οπότε βάζε `Cache-Control` σε κάθε response.

Για HTML ή δεδομένα που αφορούν τον συνδεδεμένο χρήστη, μια καλή προεπιλογή είναι το `private, no-cache`. Με αυτό:

- ο browser μπορεί να κρατήσει αντίγραφο
- ένα CDN δεν θα κρατήσει
- ο browser ρωτά τον server πριν από κάθε επαναχρησιμοποίηση

Όταν το response δεν πρέπει να αποθηκευτεί πουθενά, χρησιμοποίησε `no-store`. Αυτά τα headers ελέγχουν μόνο το caching. Ο server σου πρέπει ακόμα να ελέγχει ποιος επιτρέπεται να δει τα δεδομένα.

## Βγάλε τα αλλαγμένα αρχεία σε νέα URLs {#ship-changed-files-under-new-urls}

Τα **static assets** είναι τα αρχεία που φορτώνει η εφαρμογή:

- JavaScript
- CSS
- εικόνες
- γραμματοσειρές

Τα static assets αλλάζουν μόνο όταν κάνεις deploy, οπότε θα ήθελες οι browsers να τα κρατούν για πολύ καιρό. Ένας μεγάλος χρόνος φρεσκάδας όμως προκαλεί ακριβώς το bug της αρχής.

### Γιατί πάει στραβά ένα αρχείο με σταθερό όνομα και μεγάλο χρόνο φρεσκάδας {#why-a-long-lived-file-with-a-fixed-name-goes-wrong}

Ας πούμε ότι ο server στέλνει το `/assets/tasks.js` με φρεσκάδα ενός έτους. Αύριο κάνεις deploy μια νέα έκδοση στο ίδιο URL. Ένας browser που έχει ήδη φρέσκο αντίγραφο συνεχίζει να χρησιμοποιεί το χθεσινό script χωρίς να επικοινωνήσει με τον server σου. Ένα νέο ETag στον server δεν μπορεί να βοηθήσει, επειδή ο browser δεν ρωτά.

Αν έκλεινες το caching, θα το διόρθωνες, αλλά τότε κάθε επίσκεψη θα κατέβαζε ξανά τα πάντα.

### Δώσε σε κάθε έκδοση ενός αρχείου το δικό της URL {#give-each-version-of-a-file-its-own-url}

Ο browser βρίσκει τα αποθηκευμένα responses με βάση το URL (και τη μέθοδο του request). Έτσι, για την cache, αυτές είναι τέσσερις ξεχωριστές καταχωρήσεις:

```text
/assets/tasks.js
/assets/tasks.js?v=123
/assets/tasks.js?v=124
/assets/tasks.a1b2.js
```

Αυτό σου δίνει μια καλύτερη οργάνωση για αρχεία που αλλάζουν μόνο σε deployment:

1. Δώσε σε κάθε έκδοση ενός αρχείου το δικό της URL.
2. Μην αλλάζεις ποτέ το περιεχόμενο σε ένα URL αφού δημοσιευτεί.
3. Άφησε τους browsers και τα CDNs να κρατούν αυτά τα αρχεία για πολύ καιρό.
4. Όταν αλλάζει ένα αρχείο, ενημέρωσε το HTML ή το CSS που το αναφέρει ώστε να χρησιμοποιεί το νέο URL.

Αυτό είναι το **cache busting**. Όταν αλλάζει το περιεχόμενο, ο browser ζητά διαφορετικό URL αντί να ξαναελέγξει το ίδιο. Δεν σβήνει το παλιό αποθηκευμένο αντίγραφο. Απλώς ο browser, αφού χρησιμοποιεί πλέον το νέο URL, σταματά να ζητά το παλιό.

Ο συνηθισμένος τρόπος να φτιάξεις αυτά τα URLs είναι ένα **content hash**. Ένα hash είναι ένα σύντομο αποτύπωμα που υπολογίζεται από τα bytes ενός αρχείου. Αν αλλάξεις έναν χαρακτήρα στο αρχείο, αλλάζει το αποτύπωμα. Αν αφήσεις το αρχείο όπως είναι, μένει ίδιο. Βάλε το αποτύπωμα στο όνομα του αρχείου, και το όνομα αλλάζει ακριβώς όταν αλλάζει το περιεχόμενο.

Το build της Angular το κάνει ήδη αυτό. Σε ένα project που δημιουργήθηκε με `ng new`, η ρύθμιση για production βάζει την επιλογή build `outputHashing` σε `"all"`. Έτσι το `ng build` γράφει στο `dist/` αρχεία με ονόματα όπως `main-<hash>.js`, `chunk-<hash>.js` και `styles-<hash>.css`.

Το `index.html` που παράγεται κρατά το απλό του όνομα και αναφέρει τα αρχεία με hash.

Δουλεύουν και άλλοι τρόποι να βάλεις μια έκδοση στο URL, με διαφορετικά υπέρ και κατά:

| Τεχνική                       | Παλιό URL → νέο URL                                                         | Τι να προσέξεις                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Content hash στο όνομα του αρχείου   | `tasks.a1b2.js` → `tasks.c3d4.js`                                         | Το build πρέπει να ενημερώνει κάθε αναφορά. Τα αρχεία που δεν άλλαξαν κρατούν τα ονόματά τους, οπότε οι browsers κρατούν τα αντίγραφά τους.                                 |
| Αριθμός release σε όνομα ή φάκελο | `tasks.v123.js` → `tasks.v124.js`, ή `/v123/tasks.js` → `/v124/tasks.js` | Διαβάζεται εύκολα, αλλά κάθε αρχείο παίρνει νέο URL σε κάθε release, ακόμα κι αυτά που δεν άλλαξαν.                                                         |
| Έκδοση σε query parameter    | `tasks.js?v=123` → `tasks.js?v=124`                                       | Ο server συνήθως αγνοεί το `v` και σερβίρει όποιο `tasks.js` είναι τρέχον, οπότε παλιές σελίδες που ζητούν `?v=123` παίρνουν το νέο αρχείο. Κάποια CDNs είναι επίσης ρυθμισμένα να αγνοούν τα query strings. |

Δύο προσεγγίσεις μοιάζουν με cache busting αλλά δεν δουλεύουν:

- **`tasks.js#v=124`:** το κομμάτι μετά το `#` είναι fragment. Ο browser δεν το στέλνει ποτέ στον server, οπότε το URL του request δεν αλλάζει.
- **Μια τυχαία τιμή ή ένα timestamp σε κάθε request:** κάθε request παίρνει νέο URL, οπότε τίποτα δεν ξαναχρησιμοποιείται ποτέ. Μια τιμή που αλλάζει μία φορά ανά release είναι εντάξει. Μια τιμή που αλλάζει σε κάθε request κλείνει το caching.

### Στείλε αυτά τα αρχεία με μεγάλο χρόνο φρεσκάδας {#send-a-long-lived-policy-with-those-files}

Για αρχεία που το URL τους αλλάζει κάθε φορά που αλλάζει το περιεχόμενό τους, οι servers συνήθως στέλνουν:

```http
Cache-Control: public, max-age=31536000, immutable
```

Αυτό το header δίνει:

- φρεσκάδα ενός έτους (31.536.000 δευτερόλεπτα)
- άδεια στα CDNs να μοιράζονται το αρχείο
- μια υπόσχεση ότι το περιεχόμενο σε αυτό το URL δεν θα αλλάξει

Αυτό το header πρέπει να το στείλει ο server σου ή το CDN σου. Ένα όνομα αρχείου με hash από μόνο του δεν το ορίζει, οπότε έλεγξε τα πραγματικά headers των responses του hosting σου.

Μη χρησιμοποιείς αυτή την πολιτική για εξατομικευμένο περιεχόμενο. Θυμήσου επίσης ότι οι browsers μπορούν ακόμα να σβήσουν νωρίτερα αποθηκευμένα αντίγραφα ή να τα παρακάμψουν σε ένα αναγκαστικό reload.

Τα ETags και το cache busting λύνουν διαφορετικά προβλήματα, οπότε δουλεύουν μαζί:

- Ένα **ETag** ελέγχει αν το αποθηκευμένο αντίγραφο στο **ίδιο URL** είναι ακόμα τρέχον.
- Το **cache busting** στέλνει τον browser σε **διαφορετικό URL** όταν αλλάζει το περιεχόμενο.

## Πώς το νέο HTML οδηγεί τον browser στα νέα αρχεία {#how-new-html-points-the-browser-to-new-files}

Μετά από ένα deployment, ο browser δεν ψάχνει στον server για νέα ονόματα αρχείων. Τα βρίσκει διαβάζοντας το HTML (και το CSS) που φορτώνει. Ας πούμε ότι άλλαξε μόνο η JavaScript:

```text
Old HTML → tasks.a1b2.js + tasks.e5f6.css
New HTML → tasks.c3d4.js + tasks.e5f6.css
```

Το νέο URL του script φέρνει τον νέο κώδικα. Το stylesheet κράτησε το URL του, οπότε ο browser συνεχίζει να χρησιμοποιεί το αποθηκευμένο αντίγραφό του. Αν αλλάξει μια γραμματοσειρά ή μια εικόνα:

1. Παίρνει κι αυτή νέο URL.
2. Αλλάζει το stylesheet που την αναφέρει.
3. Έτσι αλλάζει και το όνομα με hash του ίδιου του stylesheet.

Αυτό σημαίνει ότι το HTML είναι το μόνο αρχείο που πρέπει να ελέγχεται κάθε φορά. Για ένα `index.html` σε σταθερό URL που είναι ίδιο για κάθε χρήστη, στείλε:

```http
Cache-Control: no-cache
ETag: "html-v8"
```

Ο browser μπορεί να αποθηκεύσει το HTML, αλλά το ελέγχει πριν από κάθε χρήση. Αν δεν άλλαξε τίποτα, παίρνει ένα γρήγορο `304`. Αν έκανες deploy, παίρνει το νέο HTML και, μέσα από αυτό, τα νέα ονόματα αρχείων. Αν το HTML είναι εξατομικευμένο, πρόσθεσε `private`.

Άρα το μοτίβο για ένα frontend σε production είναι:

- HTML με `no-cache`
- assets με hash, με μεγάλο `max-age` και `immutable`

## Deploy χωρίς να χαλάσουν οι ανοιχτές καρτέλες {#deploy-without-breaking-open-tabs}

Ένα deployment αλλάζει τα αρχεία στον server. Δεν ξαναφορτώνει καμία καρτέλα που έχουν ήδη ανοιχτή οι χρήστες. Αυτές οι καρτέλες συνεχίζουν να τρέχουν τον παλιό κώδικα. Οι εφαρμογές Angular φορτώνουν κάθε lazy-loaded route από το δικό του αρχείο chunk, μόνο όταν ο χρήστης πλοηγηθεί σε αυτό για πρώτη φορά. Αυτό συμβαίνει αν ένα deployment σβήσει τα παλιά αρχεία:

```text
09:00  A user opens the app. The browser loads index.html, which loads
       main-OLD.js. main-OLD.js knows that the task details route
       lives in chunk-OLD.js, but doesn't load it yet.
10:00  You deploy. The server now has index.html, main-NEW.js, and
       chunk-NEW.js. The old files are deleted.
10:05  The user, still in the same tab, opens a task's details.
       main-OLD.js requests chunk-OLD.js.
       The server answers 404 Not Found.
       The route fails to load.
```

Στο Chromium η κονσόλα δείχνει `TypeError: Failed to fetch dynamically imported module:` και μετά το URL του chunk. Οι εφαρμογές που γίνονται build με webpack, μαζί και τα projects Angular που χρησιμοποιούν ακόμα τον παλιότερο builder `browser` βασισμένο στο webpack, αναφέρουν την ίδια αποτυχία ως `ChunkLoadError`.

Για να το αποφύγεις:

- **Κράτα τα παλιά αρχεία assets διαθέσιμα για λίγο μετά από κάθε deploy**, μαζί και τα αρχεία που θα χρειαζόσουν για ένα rollback. Επειδή κάθε έκδοση έχει τα δικά της ονόματα αρχείων, τα παλιά και τα νέα αρχεία μπορούν να υπάρχουν δίπλα δίπλα.
- **Ανέβασε τα νέα assets πριν βγει live το νέο HTML.** Αλλιώς ένας browser θα μπορούσε να πάρει νέο HTML που δείχνει σε αρχεία που δεν υπάρχουν ακόμα.
- **Να περιμένεις ότι θα υπάρχουν παλιές καρτέλες.** Κάποιες εφαρμογές πιάνουν αυτό το σφάλμα φόρτωσης και ξαναφορτώνουν τη σελίδα, και έτσι η καρτέλα φέρνει το νέο `index.html`.

Ένα purge στο CDN σβήνει τα αποθηκευμένα αντίγραφα μόνο από εκείνο το CDN. Δεν μπορεί να σβήσει αντίγραφα στους browsers των χρηστών ούτε να αλλάξει κώδικα που τρέχει ήδη σε μια ανοιχτή καρτέλα.

## Σερβίρισμα ενός ληγμένου αντιγράφου με έλεγχο στο παρασκήνιο {#serve-a-stale-copy-while-checking-in-the-background}

Καμιά φορά ένα λίγο παλιό response είναι αποδεκτό αν σημαίνει ότι δεν περιμένεις. Το directive `stale-while-revalidate` το επιτρέπει:

```http
Cache-Control: max-age=60, stale-while-revalidate=300
```

Αυτό ορίζει δύο χρονικά παράθυρα, που μετράνε από τη στιγμή που ο server δημιούργησε το response:

```text
Age 0 to 60 seconds      → fresh: reuse without asking
Age 60 to 360 seconds    → stale, but reuse it right away and
                            check with the server in the background
After 360 seconds        → check with the server first, then respond
```

Κατά το δεύτερο παράθυρο, ένα request παίρνει αμέσως το αποθηκευμένο αντίγραφο. Η cache αρχίζει να ρωτά τον server στο παρασκήνιο. Ο έλεγχος στο παρασκήνιο γίνεται μόνο όταν φτάσει ένα request μέσα σε αυτό το παράθυρο. Μόλις ο έλεγχος πετύχει, τα επόμενα requests παίρνουν το ανανεωμένο αντίγραφο. Μέχρι τότε, κι άλλα requests μπορεί να πάρουν το ληγμένο αντίγραφο. Αν ο έλεγχος αποτύχει, τίποτα δεν ανανεώνεται. Δεν υποστηρίζουν όλες οι caches αυτό το directive. Η HTTP cache του Chromium το υποστηρίζει.

Το ανανεωμένο αντίγραφο δεν αλλάζει τίποτα από όσα είναι ήδη στην οθόνη. Ούτε αντικαθιστά κώδικα που τρέχει σε μια ανοιχτή καρτέλα. Αν η εφαρμογή σου δείχνει δεδομένα από ένα API και αργότερα θέλει νεότερα δεδομένα, πρέπει να τα ζητήσει ξανά.

Χρησιμοποίησέ το μόνο όπου δεν βλάπτει να φαίνεται λίγο παλιό περιεχόμενο. Δεδομένα όπως τα δικαιώματα και οι τιμές συνήθως χρειάζονται φρέσκια απάντηση.

## Δες το caching να συμβαίνει στα DevTools {#watch-the-caching-happen-in-devtools}

Αυτός ο μικρός server σε Node.js στέλνει τις δύο πολιτικές αυτού του άρθρου: `no-cache` για τη σελίδα και φρεσκάδα ενός έτους με `immutable` για ό,τι βρίσκεται στο `assets/`. Υπολογίζει το ETag κάθε αρχείου από ένα hash των bytes του. Επίσης τυπώνει κάθε request που δέχεται, ώστε να βλέπεις πότε ο browser δεν ρώτησε καθόλου.

Φτιάξε έναν φάκελο με τρία αρχεία:

- `server.mjs`
- `index.html`
- `assets/tasks-v1.js`

Το κομμάτι του `server.mjs` που μετράει για το caching είναι το πώς απαντά σε ένα request για ένα αρχείο που βρήκε:

```js
const hash = createHash("sha256").update(body).digest("base64url");
const etag = `"${hash.slice(0, 16)}"`;
const headers = { "Cache-Control": policy.cacheControl, ETag: etag };

if (ifNoneMatch === etag) {
  response.writeHead(304, headers).end();
  return;
}

response.writeHead(200, { ...headers, "Content-Type": policy.type }).end(body);
```

Τι να προσέξεις:

- Το `policy.cacheControl` είναι `no-cache` για τη σελίδα στο `/` και `public, max-age=31536000, immutable` για τα αρχεία στο `assets/`.
- Το ETag είναι οι πρώτοι 16 χαρακτήρες ενός hash των bytes του αρχείου, μέσα σε διπλά εισαγωγικά. Αν αλλάξεις το αρχείο, αλλάζει και το ETag.
- Όταν το header `If-None-Match` του request ταιριάζει με το τρέχον ETag, ο server στέλνει `304` με τα headers του caching και χωρίς body. Αλλιώς στέλνει `200` με το body. Οι πραγματικοί servers χειρίζονται επίσης λίστες από ETags και ασθενή ETags (weak ETags), κάτι που αυτό το demo παραλείπει.

Το υπόλοιπο αρχείο:

- διαβάζει το request
- διαλέγει μια πολιτική για το URL
- διαβάζει το αρχείο
- καταγράφει κάθε request

<details>
<summary>Ολόκληρο το <code>server.mjs</code></summary>

```js
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

function policyFor(pathname) {
  if (pathname === "/") {
    return { file: "index.html", type: "text/html; charset=utf-8", cacheControl: "no-cache" };
  }

  if (/^\/assets\/[\w-]+\.js$/.test(pathname)) {
    return {
      file: `.${pathname}`,
      type: "text/javascript",
      cacheControl: "public, max-age=31536000, immutable",
    };
  }

  return null;
}

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  const ifNoneMatch = request.headers["if-none-match"] ?? "";
  console.log(request.method, pathname, ifNoneMatch);

  const policy = policyFor(pathname);
  if (policy === null) {
    response.writeHead(404).end();
    return;
  }

  let body;
  try {
    body = await readFile(policy.file);
  } catch {
    response.writeHead(404).end();
    return;
  }

  const hash = createHash("sha256").update(body).digest("base64url");
  const etag = `"${hash.slice(0, 16)}"`;
  const headers = { "Cache-Control": policy.cacheControl, ETag: etag };

  if (ifNoneMatch === etag) {
    response.writeHead(304, headers).end();
    return;
  }

  response.writeHead(200, { ...headers, "Content-Type": policy.type }).end(body);
});

server.listen(8080, "127.0.0.1", () => {
  console.log("Open http://localhost:8080/");
});
```

</details>

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="color-scheme" content="dark light" />
    <title>Cache demo</title>
    <script type="module" src="/assets/tasks-v1.js"></script>
  </head>
  <body>
    <h1>Tasks</h1>
    <p id="version"></p>
  </body>
</html>
```

`assets/tasks-v1.js`:

```js
document.querySelector("#version").textContent = "Script version 1";
```

Το `-v1` στο όνομα του αρχείου παίζει τον ρόλο του content hash που θα πρόσθετε ένα πραγματικό build.

Τρέξε `node server.mjs` σε εκείνο τον φάκελο. Τα παρακάτω βήματα υποθέτουν ότι ο browser ξεκινά χωρίς τίποτα αποθηκευμένο για αυτό το site. Οι καρτέλες στο ίδιο προφίλ του browser μοιράζονται μία HTTP cache, οπότε δεν αρκεί μια νέα καρτέλα. Αντί γι' αυτό, κάνε τα εξής μία φορά:

1. Κλείσε κάθε ιδιωτικό παράθυρο.
2. Άνοιξε ένα νέο (Ctrl+Shift+N σε Chrome και Edge, Cmd+Shift+N σε macOS).

Τα ιδιωτικά παράθυρα μοιράζονται μια ξεχωριστή HTTP cache που ξεκινά άδεια και πετιέται όταν κλείσει το τελευταίο ιδιωτικό παράθυρο. Από κει και πέρα, άφησε το caching ενεργό.

Στο ιδιωτικό παράθυρο:

1. Άνοιξε τα DevTools.
2. Διάλεξε το πάνελ **Network**.
3. Βεβαιώσου ότι το **Disable cache** στην κορυφή του πάνελ είναι **ξετσεκαρισμένο**. Αυτό το checkbox κλείνει την HTTP cache του browser όσο είναι ανοιχτά τα DevTools.

Τώρα ακολούθησε αυτά τα βήματα και σύγκρινε όσα δείχνουν τα DevTools με όσα τυπώνει ο server στο τερματικό του:

1. **Πρώτη επίσκεψη.** Πήγαινε στο `http://localhost:8080/` σε εκείνο το παράθυρο. Και το `/` και το `/assets/tasks-v1.js` δείχνουν status `200`. Το τερματικό τυπώνει μία γραμμή για το καθένα. Κάνε κλικ σε μια γραμμή και άνοιξε την καρτέλα **Headers** της για να δεις τα headers `Cache-Control` και `ETag` του response.
2. **Κανονικό reload.** Πάτα Ctrl+R (Cmd+R σε macOS). Η γραμμή του `/` δείχνει `304`. Τα headers του request της περιλαμβάνουν το `If-None-Match`. Το τερματικό τυπώνει `GET /` με την ετικέτα. Η γραμμή του script λέει ότι ήρθε από την cache του browser (η στήλη **Size** δείχνει μια ένδειξη όπως `(memory cache)`). Το τερματικό δεν τυπώνει τίποτα γι' αυτό, επειδή ο browser δεν ρώτησε.
3. **Ζήτα έλεγχο από τη JavaScript.** Στο πάνελ **Console**, τρέξε:

   ```js
   const response = await fetch("/", { cache: "no-cache" });
   response.status;
   ```

   Η κονσόλα δείχνει `200`. Η νέα γραμμή στο πάνελ Network δείχνει `304`. Ο browser έλαβε ένα `304` χωρίς body και έδωσε στον κώδικά σου το αποθηκευμένο body ως κανονικό `200`.

4. **Κάνε deploy.**
   1. Αντίγραψε το `assets/tasks-v1.js` στο `assets/tasks-v2.js`.
   2. Άλλαξε το κείμενό του σε `"Script version 2"` και αποθήκευσέ το.
   3. Άλλαξε το URL του script στο `index.html` σε `/assets/tasks-v2.js` και αποθήκευσέ το.
   4. Σβήσε το `assets/tasks-v1.js`.
   5. Κάνε κανονικό reload.

   Το `/` επιστρέφει τώρα `200` με νέο ETag. Ο browser ζητά το `tasks-v2.js`. Η σελίδα δείχνει «Script version 2».
5. **Ζήτα ένα chunk που λείπει, όπως θα έκανε μια παλιά ανοιχτή καρτέλα.** Μια παλιά καρτέλα που ζητά ένα αρχείο chunk το οποίο έσβησε ένα deployment παίρνει την ίδια απάντηση με ένα request για αρχείο που δεν υπήρξε ποτέ. Στην κονσόλα, τρέξε `await import("/assets/details-v1.js")`. Το πάνελ Network δείχνει `404`. Η κονσόλα δείχνει `TypeError: Failed to fetch dynamically imported module`. Αυτό είναι το χαλασμένο lazy route από την ενότητα για το deployment. Αν έκανες import το `/assets/tasks-v1.js`, θα δούλευε ακόμα σε αυτόν τον browser, παρόλο που το έσβησες. Ο browser αποθήκευσε φρέσκο αντίγραφο στο βήμα 1 και δεν ρωτά τον server.
6. **Hard reload.** Πάτα Ctrl+Shift+R (Cmd+Shift+R σε macOS). Κάθε request δείχνει τώρα `200`. Κανένα δεν έχει `If-None-Match`, επειδή ένα hard reload αγνοεί τα αποθηκευμένα αντίγραφα.

Για να ξανατρέξεις τα βήματα:

1. Επανάφερε το αρχικό `index.html` και το `assets/tasks-v1.js`.
2. Κλείσε κάθε ιδιωτικό παράθυρο.
3. Ξεκίνα από ένα νέο.

## Άλλες caches που πρέπει να ξέρεις {#other-caches-to-know-about}

Η HTTP cache του browser δεν είναι το μόνο σημείο από όπου μπορεί να έρθει μια παλιά έκδοση:

- **Ένα CDN** κρατά τα δικά του αντίγραφα, ακολουθώντας τις δικές του ρυθμίσεις. Αν είναι ρυθμισμένο να αγνοεί τα query strings, η αλλαγή του `?v=` δεν αλλάζει αυτό που σερβίρει. Τα responses που σερβίρονται από την cache ενός CDN έχουν συχνά ένα header `Age`.
- **Responses που διαφέρουν ανάλογα με ένα header του request.** Αν το `/labels.json` επιστρέφει αγγλικά ή ελληνικά ανάλογα με το header `Accept-Language` του request, ο server στέλνει `Vary: Accept-Language`. Τότε οι caches κρατούν ξεχωριστό αντίγραφο για κάθε γλώσσα. Άρα το URL δεν είναι πάντα ολόκληρο το κλειδί αναζήτησης.
- **Service workers και το Cache API.** Ένας service worker είναι ένα script που μπορεί να απαντά μόνο του στα requests της σελίδας, συχνά από αποθήκευση που διαχειρίζεται με το Cache API. Αυτή η αποθήκευση δεν ακολουθεί το `Cache-Control`. Ο service worker απαντά πριν εμπλακεί η HTTP cache. Στα DevTools, το πάνελ **Application** δείχνει τους service workers. Το πάνελ Network σημαδεύει τα responses που ήρθαν από έναν service worker.
- **Δεδομένα που κρατά ήδη η εφαρμογή σου.** Το state που χτίστηκε από ένα παλιότερο response, όπως πίνακες ή signals, μένει όπως είναι μέχρι ο κώδικάς σου να κάνει ξανά fetch.
- **Η back-forward cache.** Όταν ο χρήστης πατά το κουμπί «Πίσω», ο browser μπορεί να επαναφέρει ένα στιγμιότυπο ολόκληρης της προηγούμενης σελίδας αντί να τη φορτώσει ξανά, οπότε το `Cache-Control` του HTML δεν παίζει ρόλο.

## Debugging του «Βλέπω ακόμα την παλιά έκδοση» {#debugging-i-still-see-the-old-version}

Όταν κάποιος αναφέρει παλιά συμπεριφορά μετά από ένα deploy, πέρασε αυτά με τη σειρά:

1. **Είναι η καρτέλα παλιότερη από το deploy;** Ένα deployment δεν ξαναφορτώνει τις ανοιχτές καρτέλες. Ζήτα από όποιον το ανέφερε να κάνει κανονικό reload (όχι hard reload) και να ελέγξει ξανά.
2. **Ποιο HTML χρησιμοποίησε ο browser;** Στο πάνελ Network, διάλεξε το request του εγγράφου και έλεγξε:
   - το status του
   - το `ETag` του
   - στην καρτέλα **Response**, ποια ονόματα αρχείων script και stylesheet αναφέρει

   Αν τα ονόματα αρχείων είναι τα παλιά, το πρόβλημα είναι το HTML, όχι τα assets.
3. **Ελέγχεται το HTML;** Το `Cache-Control` του πρέπει να είναι `no-cache` (ή `private, no-cache`). Ένα `max-age`, ή η απουσία `Cache-Control`, αφήνει τον browser να ξαναχρησιμοποιεί παλιό HTML χωρίς να ρωτήσει.
4. **Σερβίρει ένα CDN παλιό HTML;** Ψάξε για header `Age` ή για ένα header κατάστασης cache του CDN στο response του εγγράφου. Αν το CDN έχει το παλιό αντίγραφο, κάνε purge ή διόρθωσε τους κανόνες caching του για το HTML.
5. **Αλλάζουν τα URLs των assets όταν αλλάζει το περιεχόμενό τους;** Αν ένα αρχείο που άλλαξε κράτησε το όνομά του και έχει μεγάλο `max-age`, οι browsers κρατούν το παλιό αντίγραφο μέχρι να λήξει.
6. **Απαντά ένας service worker;** Έλεγξε το πάνελ Application. Αν υπάρχει καταχωρημένος, αυτός αποφασίζει τι παίρνει η σελίδα, ανεξάρτητα από το HTTP caching.
7. **Αποτυγχάνουν requests με `404`;** Αν παλιές καρτέλες ζητούν αρχεία chunk που σβήστηκαν, το deployment αφαίρεσε τα παλιά assets πολύ νωρίς.

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Εμποδίζει το `Cache-Control: no-cache` τον browser να αποθηκεύσει ένα response;** Όχι. Ο browser μπορεί να το αποθηκεύσει, αλλά πρέπει να ρωτήσει τον server πριν από κάθε επαναχρησιμοποίηση. Το `no-store` είναι αυτό που απαγορεύει την αποθήκευση.
2. **Αλλάζεις το `tasks.js` στον server, και το ETag του αλλάζει. Γιατί ένας browser με φρέσκο αντίγραφο συνεχίζει να τρέχει το παλιό script;** Όσο το αντίγραφο είναι φρέσκο, ο browser δεν επικοινωνεί καθόλου με τον server, οπότε δεν βλέπει ποτέ το νέο ETag.
3. **Γιατί το `index.html` παίρνει `no-cache` ενώ τα assets με hash παίρνουν φρεσκάδα ενός έτους με `immutable`;** Ο browser βρίσκει τα τρέχοντα ονόματα αρχείων μέσα στο HTML, οπότε το HTML πρέπει να ελέγχεται κάθε φορά. Το URL ενός asset με hash αλλάζει κάθε φορά που αλλάζει το περιεχόμενό του, οπότε ένα αποθηκευμένο αντίγραφο σε εκείνο το URL δεν μπορεί ποτέ να είναι ξεπερασμένο.
4. **Γιατί να κρατάς τα παλιά αρχεία assets μετά από ένα deployment;** Οι ανοιχτές καρτέλες τρέχουν ακόμα τον παλιό κώδικα και μπορεί να ζητήσουν παλιά αρχεία chunk, για παράδειγμα όταν ο χρήστης ανοίξει ένα lazy-loaded route. Αν σβήσεις αυτά τα αρχεία, το route αποτυγχάνει με `404`.

## Αναφορές {#references}

- [MDN: caching στο HTTP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching): ιδιωτικές και κοινόχρηστες caches, φρεσκάδα, έλεγχος, cache busting, και HTML σε σχέση με τα assets.
- [MDN: Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control): κάθε directive και τι κάνει.
- [MDN: ETag](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/ETag) και [If-None-Match](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/If-None-Match): ετικέτες έκδοσης και conditional requests.
- [MDN: Request.cache](https://developer.mozilla.org/en-US/docs/Web/API/Request/cache): η επιλογή `cache` του `fetch()`.
- [MDN: Vary](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Vary) και [Cache API](https://developer.mozilla.org/en-US/docs/Web/API/Cache): responses που εξαρτώνται από τα headers του request, και αποθήκευση που διαχειρίζονται scripts.
- [Angular CLI: `ng build`](https://angular.dev/cli/build): η επιλογή `output-hashing`.
- [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111.html): οι κανόνες του HTTP caching για αποθήκευση, φρεσκάδα, ηλικία και έλεγχο.
- [RFC 9110 §15.4.5](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5): το response `304 Not Modified`.
- [RFC 5861 §3](https://www.rfc-editor.org/rfc/rfc5861.html#section-3): `stale-while-revalidate`.
- [RFC 8246 §2](https://www.rfc-editor.org/rfc/rfc8246.html#section-2): `immutable`.
