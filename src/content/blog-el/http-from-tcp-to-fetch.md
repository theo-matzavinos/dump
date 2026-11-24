---
title: "Το HTTP από το TCP ως το fetch: μηνύματα, συνδέσεις και CORS"
description: "Ακολούθησε ένα request του task board από τα bytes του TCP στα μηνύματα του HTTP και στο fetch, μάθε γιατί οι browsers μπλοκάρουν κάποιες cross-origin απαντήσεις, και βρες ποιο επίπεδο χάλασε όταν ένα request αποτυγχάνει."
pubDate: "2026-09-30T12:00:00Z"
updatedDate: "2026-11-24"
tags:
  - http
  - networking
  - fetch
  - cors
audience:
  - frontend
  - backend
---

Πατάς Save στο task board και η κονσόλα λέει ότι το request απέτυχε. Αυτή η μία γραμμή μπορεί να κρύβει τέσσερα διαφορετικά προβλήματα:

1. Ο browser δεν συνδέθηκε ποτέ με τον server.
2. Ο server απάντησε, αλλά με status σφάλματος όπως το `500`.
3. Ο server απάντησε `201 Created`, αλλά ο browser δεν έδωσε την απάντηση στη JavaScript σου. Αυτό είναι σφάλμα CORS.
4. Η απάντηση έφτασε, αλλά το `response.json()` δεν μπόρεσε να αναλύσει το body της ως JSON.

Το καθένα θέλει διαφορετική διόρθωση, οπότε η πρώτη δουλειά είναι να βρεις ποιο επίπεδο χάλασε. Αυτό το άρθρο ανεβαίνει αυτά τα επίπεδα με τη σειρά:

- πώς ταξιδεύουν τα bytes ανάμεσα σε δύο μηχανήματα
- πώς το HTTP μετατρέπει αυτά τα bytes σε requests και απαντήσεις
- τι προσθέτει από πάνω ο browser όταν καλείς το `fetch`

Ένα request διατρέχει όλο το άρθρο: το task board στο `https://app.example.com` αποθηκεύει μια νέα εργασία σε ένα API στο `https://api.example.com`. Το σχήμα `Task` (`id`, `title`, `done`) είναι αυτό που χρησιμοποιούν τα άρθρα για το task board, ξεκινώντας από το [HTML, το DOM και τα events](/dump/blog/html-dom-and-events/).

Για να ακολουθήσεις τον κώδικα, πρέπει να έχεις καλέσει το `fetch` με `async` και `await`. Τα ακατέργαστα μηνύματα χρησιμοποιούν HTTP/1.1, γιατί η μορφή κειμένου του διαβάζεται εύκολα. Τα όρια συνδέσεων και η διάταξη των DevTools διαφέρουν από browser σε browser. Γι' αυτό το Network panel στα DevTools του browser σου είναι το σημείο όπου επιβεβαιώνεις τι έγινε στην πραγματικότητα.

## Περιεχόμενα {#contents}

1. [Bytes ανάμεσα σε δύο μηχανήματα](#bytes-between-two-machines)
2. [Τα μηνύματα του HTTP](#http-messages)
3. [Methods και status codes](#methods-and-status-codes)
4. [Headers](#headers)
5. [Συνδέσεις, HTTP/2 και HTTP/3](#connections-http2-and-http3)
6. [Από το fetch στο HTTP](#from-fetch-to-http)
7. [Γιατί οι browsers περιορίζουν τις cross-origin απαντήσεις](#why-browsers-limit-cross-origin-responses)
8. [CORS χωρίς preflight](#cors-without-preflight)
9. [CORS με preflight](#cors-with-preflight)
10. [Credentials και headers που μπορεί να διαβάσει η JavaScript](#credentials-and-exposed-headers)
11. [Μια λίστα για debugging](#a-debugging-checklist)

## Bytes ανάμεσα σε δύο μηχανήματα {#bytes-between-two-machines}

Τα δίκτυα μεταφέρουν δεδομένα σε μικρά κομμάτια που λέγονται **πακέτα** (packets). Στη διαδρομή, τα πακέτα μπορεί:

- να χαθούν
- να φτάσουν πάνω από μία φορά
- να φτάσουν με λάθος σειρά

Το **TCP** (Transmission Control Protocol) τα κρύβει αυτά από τα προγράμματα. Το TCP:

- αριθμεί τα bytes
- ξαναστέλνει ό,τι χάνεται
- δίνει στο πρόγραμμα που λαμβάνει μία ενιαία ροή, με τα bytes στη σειρά που στάλθηκαν

Αν το TCP δεν μπορεί να ανακάμψει, αναφέρει ότι η σύνδεση απέτυχε.

Για να συνδεθεί, ένα πρόγραμμα χρειάζεται δύο αριθμούς για την άλλη πλευρά. Μια **διεύθυνση IP** διαλέγει το μηχάνημα. Ένα **port** διαλέγει το πρόγραμμα σε εκείνο το μηχάνημα. Οι servers HTTPS ακούνε συνήθως στο port `443`. Και η δική σου πλευρά παίρνει ένα port, που το διαλέγει το λειτουργικό σύστημα για όσο κρατά η σύνδεση. Έτσι μια σύνδεση μοιάζει με αυτό:

```text
client:  192.0.2.10:54321
server:  198.51.100.20:443
```

Αυτές οι διευθύνσεις προέρχονται από περιοχές δεσμευμένες για τεκμηρίωση, οπότε δεν δείχνουν σε πραγματικά μηχανήματα.

Πριν συνδεθεί, ο browser χρειάζεται συνήθως το **DNS** (Domain Name System) για να μετατρέψει ένα όνομα όπως το `api.example.com` σε διεύθυνση IP. Μετά το TCP ανοίγει τη σύνδεση με μια ανταλλαγή τριών μηνυμάτων που λέγεται handshake:

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: SYN
    S-->>C: SYN + ACK
    C->>S: ACK
    Note over C,S: Η σύνδεση TCP άνοιξε
```

Για ένα URL `https`, ακολουθεί ένα ακόμα βήμα. Το **TLS** (Transport Layer Security) κρυπτογραφεί τη σύνδεση και επιτρέπει στον browser να ελέγξει ότι ο server είναι πράγματι ο `api.example.com`. Μόνο τότε αρχίζουν να ρέουν δεδομένα HTTP. Μια απάντηση DNS από την cache ή μια σύνδεση που είναι ήδη ανοιχτή αφήνει τον browser να παραλείψει κάποια από αυτά τα βήματα.

Όταν η σύνδεση ανοίξει, οποιαδήποτε πλευρά μπορεί να στείλει bytes. Το TCP όμως υπόσχεται μόνο τη σειρά. Δεν ξέρει πού τελειώνει ένα request του HTTP και πού αρχίζει το επόμενο. Αν ο αποστολέας γράψει δύο κομμάτια δεδομένων, ο παραλήπτης μπορεί να τα πάρει σε μία ανάγνωση ή σε τρεις. Εγγυημένη είναι μόνο η σειρά. Γι' αυτό το HTTP πρέπει να σημαδεύει μόνο του τα όρια των μηνυμάτων του. Αυτό είναι το επόμενο επίπεδο.

## Τα μηνύματα του HTTP {#http-messages}

Ένα μήνυμα HTTP/1.1 είναι κείμενο με τέσσερα μέρη:

- μια αρχική γραμμή
- γραμμές headers
- μια κενή γραμμή
- ένα προαιρετικό body

### Ένα request {#a-request}

Όταν το task board φορτώνει τις εργασίες του, ο browser στέλνει κάτι σαν αυτό:

```http
GET /api/tasks HTTP/1.1
Host: api.example.com
Accept: application/json

```

Η πρώτη γραμμή έχει τρία πράγματα:

- τη method, `GET`, που λέει τι θέλεις να γίνει·
- το path, `/api/tasks`, που λέει σε τι θέλεις να γίνει·
- την έκδοση του πρωτοκόλλου, `HTTP/1.1`.

Ο `Host` ονομάζει το site που ζητάς. Το HTTP/1.1 τον απαιτεί. Μία διεύθυνση IP μπορεί να σερβίρει πολλά sites, οπότε η διεύθυνση μόνη της δεν αρκεί για να διαλέξει ένα.

Οι γραμμές σε αυτά τα παραδείγματα τελειώνουν με απλές αλλαγές γραμμής για να διαβάζονται εύκολα. Στην πραγματική μετάδοση, το HTTP/1.1 τελειώνει κάθε γραμμή με δύο χαρακτήρες, ένα carriage return και ένα line feed (CRLF). Η κενή γραμμή τελειώνει τους headers, ακόμα κι όταν δεν ακολουθεί body.

### Το request του παραδείγματος: αποθήκευση μιας εργασίας {#the-running-request-saving-a-task}

Η αποθήκευση μιας νέας εργασίας στέλνει body:

```http
POST /api/tasks HTTP/1.1
Host: api.example.com
Content-Type: application/json
Content-Length: 47

{"title":"Write the HTTP article","done":false}
```

Ο `Content-Type` λέει ότι το body είναι JSON. Ο `Content-Length` λέει πόσα bytes θα διαβαστούν μετά την κενή γραμμή. Εδώ είναι ακριβώς τα 47 bytes του JSON, χωρίς αλλαγή γραμμής στο τέλος.

Αυτός ο αριθμός μετρά **bytes**, όχι χαρακτήρες ενός string της JavaScript. Τα δύο συμπίπτουν για τα βασικά αγγλικά γράμματα, τα ψηφία και τα σημεία στίξης, αλλά όχι πέρα από αυτά. Στο UTF-8, τη συνηθισμένη κωδικοποίηση κειμένου στο web, το `é` πιάνει δύο bytes:

```js
"é".length;                           // 1 character
new TextEncoder().encode("é").length; // 2 bytes in UTF-8
```

Οι headers απλώς περιγράφουν το body. Δεν κάνουν έγκυρο το περιεχόμενό του, οπότε ο server πρέπει ακόμα να ελέγξει την εργασία και να αποφασίσει αν αυτός που καλεί επιτρέπεται να τη δημιουργήσει.

### Η απάντηση {#the-response}

Αν ο server δεχτεί την εργασία, απαντά:

```http
HTTP/1.1 201 Created
Content-Type: application/json
Content-Length: 55

{"id":42,"title":"Write the HTTP article","done":false}
```

Η πρώτη γραμμή έχει τρία πράγματα:

- την έκδοση
- το status code, `201`
- ένα σύντομο κείμενο που λέγεται reason phrase

Ο κώδικας πρέπει να ελέγχει τον αριθμό. Η φράση είναι μόνο για ανθρώπους που διαβάζουν το μήνυμα.

### Πού τελειώνει ένα μήνυμα {#where-a-message-ends}

Μία σύνδεση μπορεί να μεταφέρει πολλά μηνύματα, οπότε ο παραλήπτης πρέπει να ξέρει πού σταματά κάθε body. Το HTTP/1.1 το κάνει με έναν από δύο συνηθισμένους τρόπους.

Με τον **`Content-Length`**, ο παραλήπτης διαβάζει ακριβώς τόσα bytes, όπως στα παραπάνω παραδείγματα.

Με το **chunked transfer coding**, ο αποστολέας δεν χρειάζεται να ξέρει το μήκος από πριν. Στέλνει το body σε κομμάτια, και πριν από το καθένα γράφει το μέγεθός του σε δεκαεξαδικό. Τελειώνει με ένα κομμάτι μηδενικού μεγέθους:

```http
HTTP/1.1 200 OK
Content-Type: text/plain
Transfer-Encoding: chunked

5
hello
0

```

Κάποιες απαντήσεις δεν έχουν ποτέ body:

- οτιδήποτε απαντά σε ένα request `HEAD`
- ένα `204 No Content`
- ένα `304 Not Modified`

Ένα μήνυμα επίσης δεν πρέπει ποτέ να έχει και `Content-Length` και `Transfer-Encoding`. Αν ένας **proxy** (ένας server που κάθεται στη μέση και προωθεί requests) εμπιστεύεται τον έναν και ο server πίσω του εμπιστεύεται τον άλλον, διαφωνούν για το πού τελειώνει ένα request και πού αρχίζει το επόμενο. Οι επιτιθέμενοι εκμεταλλεύονται ακριβώς αυτό. Δεν θα το συναντήσεις από το `fetch`, γιατί ο browser γράφει μόνος του αυτούς τους headers.

## Methods και status codes {#methods-and-status-codes}

Η method λέει τι προορίζεται να κάνει το request. Αυτές είναι όσες θα βλέπεις πιο συχνά:

| Method | Τι ζητά |
| --- | --- |
| GET | Διάβασε τα δεδομένα σε αυτό το URL χωρίς να αλλάξεις τίποτα |
| HEAD | Ό,τι και το GET, αλλά στείλε πίσω μόνο τους headers |
| POST | Επεξεργάσου το body του request· συχνά «δημιούργησε ένα νέο αντικείμενο», αλλά μπορεί να είναι οτιδήποτε |
| PUT | Αντικατέστησε ό,τι υπάρχει σε αυτό το URL με το body του request |
| PATCH | Άλλαξε ένα μέρος από ό,τι υπάρχει σε αυτό το URL |
| DELETE | Σβήσε ό,τι υπάρχει σε αυτό το URL |
| OPTIONS | Ρώτα τι επιτρέπεται σε αυτό το URL· οι browsers το χρησιμοποιούν για το CORS preflight |

Δύο ιδιότητες μετράνε όταν αποφασίζεις αν είναι ασφαλές να ξαναδοκιμάσεις ένα request που απέτυχε:

- Οι **safe** methods μόνο διαβάζουν. Το GET και το HEAD είναι safe. Ο server μπορεί πάλι να γράψει μια γραμμή στο log, αλλά το request δεν ζητά αλλαγή.
- Οι **idempotent** methods έχουν το ίδιο αποτέλεσμα είτε τις στείλεις μία φορά είτε πέντε. Το PUT και το DELETE είναι idempotent. Αν αντικαταστήσεις την εργασία 42 με τα ίδια δεδομένα δύο φορές, μένει η ίδια εργασία. Αν τη σβήσεις δύο φορές, μένει πάλι σβησμένη. Το δεύτερο DELETE μπορεί να απαντήσει `404` αντί για `204`, αλλά η τελική κατάσταση είναι η ίδια.

Το POST δεν είναι idempotent. Αν στείλεις δύο φορές το request αποθήκευσης, μπορεί να δημιουργηθούν δύο εργασίες. Θυμήσου το για την ενότητα για το CORS. Εκεί, ένα request μπορεί να πετύχει στον server ακόμα κι αν ο κώδικάς σου βλέπει σφάλμα.

Το `fetch` αρνείται να στείλει body με GET ή HEAD, οπότε μη σχεδιάζεις API που περιμένει κάτι τέτοιο.

### Οικογένειες status {#status-families}

Το πρώτο ψηφίο του status code σου λέει την οικογένεια:

| Οικογένεια | Σημασία | Παραδείγματα |
| --- | --- | --- |
| 1xx | Πληροφοριακό, στέλνεται πριν από την πραγματική απάντηση | `100 Continue` |
| 2xx | Δούλεψε | `200 OK`, `201 Created`, `204 No Content` |
| 3xx | Κοίτα αλλού, ή χρησιμοποίησε ό,τι έχεις ήδη | `301`, `302`, `304 Not Modified` |
| 4xx | Κάτι δεν πάει καλά με το request | `400`, `401`, `403`, `404` |
| 5xx | Ο server απέτυχε | `500`, `502`, `503` |

Δεν σε στέλνει κάθε 3xx σε άλλο URL. Το `304` λέει στον browser ότι το αντίγραφο που έχει στην cache ισχύει ακόμα. Το [άρθρο για το caching](/dump/blog/caching-static-files-and-requests/) εξηγεί πώς δουλεύει αυτό. Το `401` σημαίνει ότι στο request λείπουν έγκυρα credentials για authentication. Το `403` σημαίνει ότι ο server κατάλαβε το request αλλά το αρνείται. Τα δικαιώματα που λείπουν είναι ένας πιθανός λόγος.

## Headers {#headers}

Οι headers διαβάζονται πιο εύκολα όταν τους ομαδοποιείς κατά την ερώτηση που απαντούν:

| Ομάδα | Παραδείγματα | Ερώτηση που απαντούν |
| --- | --- | --- |
| Περιγραφή του body | `Content-Type`, `Content-Encoding` | Τι είναι αυτό το body και πώς είναι κωδικοποιημένο; |
| Διαπραγμάτευση | `Accept`, `Accept-Encoding` | Ποιες μορφές ή κωδικοποιήσεις μπορεί να χειριστεί ο client; |
| Πλαισίωση | `Content-Length`, `Transfer-Encoding` | Πού τελειώνει αυτό το body του HTTP/1.1; |
| Caching | `Cache-Control`, `ETag`, `If-None-Match` | Μπορεί μια αποθηκευμένη απάντηση να ξαναχρησιμοποιηθεί ή να ξαναελεγχθεί; |
| Ταυτότητα | `Authorization`, `Cookie`, `Set-Cookie` | Ποιος κάνει αυτό το request, και σε ποιο session ανήκει; |
| Cross-origin κοινή χρήση | `Origin`, `Access-Control-*` | Μπορεί η JavaScript του browser να διαβάσει αυτή την απάντηση από άλλο origin; |

Δύο ζευγάρια μπερδεύονται συχνά. Ο `Accept: application/json` ζητά απάντηση σε JSON, ενώ ο `Content-Type: application/json` περιγράφει το body του μηνύματος που τον μεταφέρει. Και ο `Content-Encoding: gzip` σημαίνει ότι το body είναι συμπιεσμένο, ενώ ο `Transfer-Encoding: chunked` περιγράφει πώς χωρίζεται για να σταλεί. Μια απάντηση μπορεί να έχει και τα δύο.

## Συνδέσεις, HTTP/2 και HTTP/3 {#connections-http2-and-http3}

Το άνοιγμα μιας σύνδεσης κοστίζει:

- μια αναζήτηση DNS
- ένα handshake του TCP
- ένα στήσιμο του TLS

Γι' αυτό το HTTP/1.1 κρατά τις συνδέσεις ανοιχτές από προεπιλογή και στέλνει το επόμενο request μέσα από την ίδια:

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    Note over B,S: Ανοιχτή σύνδεση
    B->>S: Request 1
    S-->>B: Απάντηση 1
    B->>S: Request 2
    S-->>B: Απάντηση 2
    Note over B,S: Ξαναχρησιμοποιείται μέχρι να την κλείσει μία από τις δύο πλευρές
```

Δεν χρειάζεσαι header `Connection: keep-alive` γι' αυτό. Είναι η προεπιλογή του HTTP/1.1. Ένας header `Connection: close` λέει ότι η σύνδεση θα κλείσει μετά από αυτή την απάντηση.

Μη βασίζεσαι όμως στο ότι μια σύνδεση θα μείνει ανοιχτή. Οι servers κλείνουν τις αδρανείς συνδέσεις μετά από λίγα δευτερόλεπτα. Οι proxies τις ρίχνουν όταν έχουν φόρτο. Ο browser απλώς ανοίγει νέα όταν τη χρειάζεται.

### Γιατί το HTTP/1.1 στέλνει τις απαντήσεις μία μία {#why-http11-cant-interleave-responses}

Σε μία σύνδεση HTTP/1.1, οι απαντήσεις γυρίζουν μία μία, με τη σειρά των requests. Μια αργή απάντηση καθυστερεί ό,τι βρίσκεται πίσω της. Γι' αυτό οι browsers ανοίγουν πολλές συνδέσεις προς τον ίδιο server και μοιράζουν τα requests ανάμεσά τους. Συχνά θα ακούσεις «έξι συνδέσεις ανά host». Αυτό κάνουν συνήθως οι browsers. Είναι όμως επιλογή του browser, και τα ακριβή όρια διαφέρουν.

Το HTTP/2 το διορθώνει με **multiplexing**:

- Το HTTP/2 χωρίζει κάθε request και κάθε απάντηση σε μικρά δυαδικά frames.
- Σημειώνει σε κάθε frame σε ποια ανταλλαγή ανήκει.
- Στην ίδια σύνδεση, ανάμεσα στα frames μιας ανταλλαγής μπορεί να στείλει frames από άλλες ανταλλαγές.

Μια αργή απάντηση δεν μπλοκάρει πια τις άλλες.

Το HTTP/2 όμως τρέχει ακόμα πάνω σε TCP. Αν χαθεί ένα πακέτο, το TCP κρατά πίσω κάθε byte μετά από αυτό μέχρι να φτάσει η επαναποστολή, οπότε όλες οι ανταλλαγές στην ίδια σύνδεση περιμένουν μαζί.

Το HTTP/3 αντικαθιστά το TCP με το **QUIC**, ένα πρωτόκολλο μεταφοράς χτισμένο πάνω στο UDP (ένα απλούστερο πρωτόκολλο που στέλνει πακέτα χωρίς να εγγυάται τη σειρά παράδοσης ή να ξαναστέλνει όσα χάνονται). Το QUIC έχει ενσωματωμένη την κρυπτογράφηση του TLS. Επίσης παρακολουθεί ξεχωριστά τα bytes κάθε ανταλλαγής, οπότε μια ανταλλαγή δεν περιμένει τα bytes που λείπουν από μια άλλη. Ένα μόνο πακέτο όμως μπορεί να μεταφέρει δεδομένα για πολλές ανταλλαγές. Έτσι αν χαθεί εκείνο το πακέτο, καθυστερεί κάθε ανταλλαγή που τα δεδομένα της μετέφερε. Όλες οι ανταλλαγές μοιράζονται επίσης ακόμα τα όρια της σύνδεσης για το πόσο γρήγορα μπορεί να στέλνει.

| Έκδοση | Τρέχει πάνω σε | Πώς μοιράζονται οι ανταλλαγές μια σύνδεση |
| --- | --- | --- |
| HTTP/1.1 | TCP | Μία απάντηση τη φορά, με τη σειρά |
| HTTP/2 | TCP | Τα frames από διαφορετικές ανταλλαγές μοιράζονται τη σύνδεση, αλλά ένα χαμένο πακέτο τις σταματά όλες |
| HTTP/3 | QUIC πάνω σε UDP | Τα frames από διαφορετικές ανταλλαγές μοιράζονται τη σύνδεση, και ένα χαμένο πακέτο σταματά μόνο τις ανταλλαγές που τα δεδομένα τους μετέφερε |

Και τα τρία κρατούν ίδια:

- τις methods
- τα status codes
- τους headers

Ούτε η κλήση `fetch` σου αλλάζει. Ο browser και ο server διαλέγουν μια έκδοση που υποστηρίζουν και οι δύο. Για να δεις ποια χρησιμοποίησε ένα request, ενεργοποίησε τη στήλη Protocol στο Network panel. Τα μηνύματα κειμένου σε αυτό το άρθρο είναι HTTP/1.1. Μια καταγραφή HTTP/2 ή HTTP/3 φαίνεται διαφορετική στη μετάδοση, παρόλο που σημαίνει το ίδιο πράγμα.

## Από το fetch στο HTTP {#from-fetch-to-http}

Αυτό είναι το request αποθήκευσης από το task board:

```js
async function createTask(title) {
  const response = await fetch("https://api.example.com/api/tasks", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ title, done: false }),
  });

  if (!response.ok) {
    throw new Error(`Saving the task failed: ${response.status}`);
  }

  return response.json();
}
```

Κάθε μέρος της κλήσης καταλήγει στο μήνυμα που είδες νωρίτερα:

- το URL δίνει τον host και το path, `/api/tasks`·
- το `method` γίνεται η method στην πρώτη γραμμή·
- το `headers` προσθέτει τους headers που επιτρέπεται να ορίσεις·
- το `body` γίνεται το body.

Τα υπόλοιπα τα προσθέτει ο browser. Ο κώδικάς σου δεν μπορεί να ορίσει μόνος του αυτούς τους headers:

- `Host`
- `Content-Length`
- `Cookie`

Αυτούς τους γράφει ο browser. Ο browser επίσης:

- διαλέγει HTTP/1.1, HTTP/2 ή HTTP/3
- χειρίζεται τις συνδέσεις
- χειρίζεται το caching

Αυτή η συνάρτηση περιμένει μια επιτυχημένη απάντηση να έχει body σε JSON. Ένα API που απαντά `204 No Content` χρειάζεται διαφορετική διαδρομή για την επιτυχία, γιατί η ανάγνωση ενός κενού body ως JSON πετά σφάλμα.

### Πότε κάνει resolve το promise του fetch {#when-the-fetch-promise-resolves}

Το `fetch` κάνει resolve μόλις φτάσουν το status και οι headers, συχνά πριν φτάσει ολόκληρο το body. Μετά το `response.json()` διαβάζει το υπόλοιπο body και το αναλύει, οπότε είναι κι αυτό ασύγχρονο. Το `response.json()` μπορεί επίσης να αποτύχει από μόνο του. Αυτή είναι η αποτυχία 4 από την αρχή.

Το `response.ok` είναι `true` για τα status από `200` ως `299`. Ένα `404` ή ένα `500` κάνει πάλι **resolve** το promise. Ο server απάντησε, οπότε ο κώδικάς σου είναι αυτός που πρέπει να ελέγξει το status. Το promise κάνει **reject** όταν δεν υπάρχει καθόλου απάντηση που μπορεί να χρησιμοποιηθεί. Μια σύνδεση που απέτυχε ή ένας έλεγχος CORS που απέτυχε κάνει reject με `TypeError`. Ένα request που ακύρωσες με ένα `AbortController` κάνει reject με `AbortError`.

Το body φτάνει σε κομμάτια, οπότε διαβάζεται μόνο μία φορά. Αν καλέσεις το `response.json()` και μετά το `response.text()` στην ίδια απάντηση, η δεύτερη κλήση αποτυγχάνει. Αν δύο κομμάτια κώδικα χρειάζονται πραγματικά το body, κάλεσε το `response.clone()` πριν το διαβάσεις.

### Το HttpClient της Angular {#angulars-httpclient}

Το `HttpClient` της Angular πατά στον ίδιο μηχανισμό. Στην τρέχουσα Angular χρησιμοποιεί το `fetch` από προεπιλογή, οπότε όλα σε αυτό το άρθρο ισχύουν και γι' αυτό. Η διαφορά είναι ο τρόπος που φτάνουν τα σφάλματα. Το `HttpClient` στέλνει και ένα `500` και ένα request που έκανε reject στο κανάλι σφαλμάτων του observable ως `HttpErrorResponse`. Ένα σφάλμα του server κρατά το status του, όπως το `500`. Μια αποτυχία σύνδεσης ή CORS έχει status `0`, γιατί καμία απάντηση που μπορεί να διαβαστεί δεν έφτασε ποτέ στον κώδικά σου.

## Γιατί οι browsers περιορίζουν τις cross-origin απαντήσεις {#why-browsers-limit-cross-origin-responses}

Αυτό είναι το πρόβλημα από το οποίο προστατεύει ο browser. Είσαι συνδεδεμένος στην τράπεζά σου σε μια καρτέλα. Σε άλλη καρτέλα ανοίγεις ένα τυχαίο site, και η JavaScript του καλεί `fetch("https://bank.example/api/balance")`. Ο browser σου κρατά τα **cookies** της τράπεζας: μικρές τιμές που ένας server ζητά από τον browser να αποθηκεύσει και να τις στέλνει πίσω αυτόματα στα επόμενα requests. Με τα cookies η τράπεζα θυμάται ότι είσαι συνδεδεμένος. Αν ο browser τα επισύναπτε και έδινε την απάντηση στον κώδικα εκείνου του site, το site θα μπορούσε να διαβάσει το υπόλοιπό σου.

Γι' αυτό οι browsers επιβάλλουν τη **same-origin policy**: η JavaScript μιας σελίδας μπορεί να διαβάζει ελεύθερα απαντήσεις από το δικό της origin, αλλά από προεπιλογή δεν μπορεί να διαβάζει απαντήσεις από άλλα origins.

Ένα **origin** είναι τρία μέρη ενός URL μαζί:

- το scheme
- ο host
- το port

Για παράδειγμα:

```text
https://app.example.com
https://app.example.com:443    → same origin as above (443 is the https default)
http://app.example.com         → different scheme
https://api.example.com        → different host
https://app.example.com:8443   → different port
```

Το path δεν μετράει: το `/api/tasks` και το `/settings` στο ίδιο origin είναι το ίδιο origin.

Το task board στο `https://app.example.com` και το API του στο `https://api.example.com` έχουν διαφορετικούς hosts, οπότε είναι διαφορετικά origins. Το **CORS** (Cross-Origin Resource Sharing) είναι ο τρόπος με τον οποίο το API χαλαρώνει την policy για το task board. Το API προσθέτει headers στην απάντηση που λένε «το `https://app.example.com` μπορεί να το διαβάσει αυτό».

Ο έλεγχος γίνεται μέσα στον browser. Αυτοί οι clients τον αγνοούν εντελώς:

- το curl
- το Postman
- άλλοι servers

Επειδή ελέγχει μόνο ο browser, το CORS δεν προστατεύει το API σου. Ο καθένας έξω από έναν browser μπορεί ακόμα να το καλέσει, οπότε το API χρειάζεται ακόμα το δικό του authentication.

Η ενσωμάτωση δουλεύει διαφορετικά από την ανάγνωση. Μια σελίδα μπορεί να δείξει μια εικόνα από άλλο origin σε ένα tag `<img>` χωρίς κανέναν header του CORS. Η JavaScript της όμως ακόμα δεν μπορεί να διαβάσει τα bytes της εικόνας. Έτσι το «εμφανίζεται σε ένα tag `<img>`» δεν σημαίνει ότι το `fetch` μπορεί να διαβάσει το ίδιο URL. Το [άρθρο για το πώς ο browser αποδίδει τη σελίδα](/dump/blog/browser-rendering-and-performance/) εξηγεί πώς φορτώνει μια σελίδα τους υπόλοιπους πόρους της.

## CORS χωρίς preflight {#cors-without-preflight}

Κάποια cross-origin requests φεύγουν αμέσως. Αυτά λέγονται συχνά **simple requests**. Ένα simple request:

- χρησιμοποιεί GET, HEAD ή POST
- έχει μόνο λίγους επιτρεπόμενους headers
- αν υπάρχει body, έχει μία από αυτές τις τιμές `Content-Type`:
  - `text/plain`
  - `application/x-www-form-urlencoded`
  - `multipart/form-data`

(Το standard έχει μερικούς ακόμα κανόνες για τις τιμές των headers, αλλά αυτός είναι ο πυρήνας.)

Η φόρτωση της λίστας εργασιών είναι ένα τέτοιο request:

```js
const response = await fetch("https://api.example.com/api/tasks");
```

Ο browser στέλνει το GET αμέσως και προσθέτει έναν header `Origin` που λέει από πού ήρθε το request:

```http
GET /api/tasks HTTP/1.1
Host: api.example.com
Origin: https://app.example.com

```

Για να αφήσει το task board να διαβάσει την απάντηση, το API περιλαμβάνει:

```http
Access-Control-Allow-Origin: https://app.example.com
Vary: Origin
```

Ο `Vary: Origin` λέει στις caches ότι η απάντηση εξαρτάται από τον header `Origin`, ώστε ένα αντίγραφο που φτιάχτηκε για ένα origin να μην ξαναχρησιμοποιείται για άλλο. Το API πρέπει να στέλνει πίσω ένα origin μόνο αφού το ελέγξει απέναντι στη δική του λίστα επιτρεπόμενων origins. Αν αντιγράφει στην απάντηση όποιο `Origin` φτάνει, επιτρέπει σε κάθε site.

Μια δημόσια απάντηση που μπορεί να διαβάσει οποιοδήποτε site, χωρίς cookies, μπορεί να χρησιμοποιήσει αντί γι' αυτό ένα wildcard:

```http
Access-Control-Allow-Origin: *
```

Τώρα το κομμάτι που ξαφνιάζει τον κόσμο. Αν ο server παραλείψει τον `Access-Control-Allow-Origin`, το GET έγινε κανονικά. Ο server:

1. το έλαβε
2. έτρεξε τον κώδικά του
3. έστειλε πίσω ένα `200` με τη λίστα εργασιών

Ο browser έλαβε κι αυτός εκείνη την απάντηση. Ο browser απλώς δεν τη δίνει στον κώδικά σου. Το promise του `fetch` κάνει reject με `TypeError`. Η κονσόλα δείχνει σφάλμα CORS. Ένα σφάλμα CORS δεν σημαίνει ότι ο server δεν είδε ποτέ το request σου.

Το ίδιο ισχύει για ένα POST που μετράει ως simple request. Αν το task board έστελνε τη νέα εργασία ως `text/plain`:

1. Ο browser θα το έστελνε χωρίς να ρωτήσει πρώτα.
2. Ο server θα δημιουργούσε την εργασία.
3. Μόνο τότε ο browser θα έκρυβε την απάντηση.

Αυτή η σειρά είναι ο λόγος που το CORS δεν είναι πλήρης άμυνα απέναντι στο **CSRF** (cross-site request forgery: ένα άλλο site βάζει τον browser σου να στείλει, με τα cookies σου, ένα request που αλλάζει κατάσταση). Ο browser μπλοκάρει την ανάγνωση, όχι την αποστολή.

## CORS με preflight {#cors-with-preflight}

Το `createTask` στέλνει `Content-Type: application/json`. Αυτό δεν είναι ένα από τα simple content types. Methods όπως το PUT και το PATCH, και headers όπως ο `Authorization`, βγάζουν επίσης ένα request από την κατηγορία των simple requests.

Για αυτά τα requests, ο browser ζητά άδεια πριν στείλει οτιδήποτε. Αυτή η ερώτηση λέγεται **preflight**. Χρησιμοποιεί τη method OPTIONS στο ίδιο path:

```http
OPTIONS /api/tasks HTTP/1.1
Host: api.example.com
Origin: https://app.example.com
Access-Control-Request-Method: POST
Access-Control-Request-Headers: content-type

```

Πρόσεξε τι αναφέρεται: η method που θέλει να χρησιμοποιήσει το `createTask`, και ο ένας header που δεν είναι στη λίστα του browser με τους simple headers. Ο `Accept` είναι σε εκείνη τη λίστα, οπότε δεν εμφανίζεται.

Το API δίνει την άδεια με:

```http
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: https://app.example.com
Access-Control-Allow-Methods: POST
Access-Control-Allow-Headers: Content-Type
Access-Control-Max-Age: 600
Vary: Origin

```

Μετά ο browser στέλνει το πραγματικό POST από πριν. Η απάντησή του χρειάζεται τον **δικό της** header `Access-Control-Allow-Origin`. Η άδεια στην απάντηση του OPTIONS δεν κάνει αναγνώσιμη την απάντηση του POST.

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server του API
    B->>S: OPTIONS /api/tasks: ζητά άδεια για POST με JSON από αυτό το origin
    S-->>B: 204 με τους headers που επιτρέπουν το request
    B->>S: POST /api/tasks με το body σε JSON
    S-->>B: 201 Created με Access-Control-Allow-Origin
    Note over B: Δίνει την απάντηση στο createTask
```

Αυτό δίνει δύο διαφορετικούς τρόπους αποτυχίας:

- **Το preflight αποτυγχάνει:** ο browser δεν στέλνει ποτέ το POST. Δεν δημιουργείται εργασία.
- **Στην απάντηση του POST λείπει ο `Access-Control-Allow-Origin`:** ο server έχει ήδη δημιουργήσει την εργασία, αλλά το `createTask` βλέπει ένα promise που έκανε reject.

Και τα δύο φαίνονται ίδια στον κώδικά σου: ένα `TypeError`. Η δεύτερη περίπτωση είναι ο λόγος που δεν πρέπει να ξαναδοκιμάζεις στα τυφλά ένα POST που απέτυχε. Η πρώτη απόπειρα μπορεί να πέτυχε. Αν πέτυχε, μια νέα δοκιμή δημιουργεί δεύτερο αντίγραφο της εργασίας.

Ο `Access-Control-Max-Age: 600` αφήνει τον browser να κρατήσει την άδεια στην cache για ως 600 δευτερόλεπτα. Οι browsers εφαρμόζουν επίσης τα δικά τους ανώτατα όρια. Οπότε μην περιμένεις ένα request OPTIONS πριν από κάθε αποθήκευση. Το preflight δεν κουβαλά ποτέ cookies, οπότε ένα API που απαιτεί συνδεδεμένο session για να απαντήσει στο OPTIONS εμποδίζει το πραγματικό request να σταλεί ποτέ.

## Credentials και headers που μπορεί να διαβάσει η JavaScript {#credentials-and-exposed-headers}

Αν το API ξέρει ποιος είναι συνδεδεμένος μέσω ενός cookie, τα requests του task board πρέπει να το κουβαλούν. Από προεπιλογή, το `fetch` στέλνει cookies μόνο στο δικό του origin. Για να τα στείλεις μαζί με ένα cross-origin request, ζήτα το:

```js
const response = await fetch("https://api.example.com/api/tasks", {
  credentials: "include",
});
```

Αυτό απλώς επιτρέπει στον browser να στείλει cookies που θα έστελνε έτσι κι αλλιώς. Οι ρυθμίσεις του ίδιου του cookie ισχύουν ακόμα. Ένα cookie με `SameSite=Lax` ή `SameSite=Strict` δεν στέλνεται όταν ένα `fetch` έρχεται από διαφορετικό **site** (σε γενικές γραμμές, διαφορετικό καταχωρισμένο domain όπως το `example.com`). Το `app.example.com` και το `api.example.com` είναι διαφορετικά origins αλλά το ίδιο site, οπότε το `SameSite` δεν τα μπλοκάρει. Οι browsers περιορίζουν επίσης τα third-party cookies, δηλαδή τα cookies για site διαφορετικό από αυτό στη γραμμή διευθύνσεων.

Για ένα request με `credentials: "include"`, το API πρέπει να δηλώσει ρητά στην απάντηση το origin και ότι επιτρέπει requests με credentials:

```http
Access-Control-Allow-Origin: https://app.example.com
Access-Control-Allow-Credentials: true
Vary: Origin
```

Το wildcard `*` δεν επιτρέπεται εδώ, ακόμα κι αν έτυχε να μη σταλεί κανένα cookie. Όταν ένα request με credentials χρειάζεται preflight, και η απάντηση του preflight χρειάζεται `Access-Control-Allow-Credentials: true`.

Ένα token που βάζεις μόνος σου σε έναν header `Authorization` είναι άλλο πράγμα. Το `credentials: "include"` δεν το επισυνάπτει. Το επισυνάπτει ο κώδικάς σου. Επειδή ο `Authorization` προκαλεί preflight, το API πρέπει να τον επιτρέψει στον `Access-Control-Allow-Headers`. Ο `Authorization` πρέπει να αναφέρεται ρητά. Το Fetch standard εξαιρεί τον `Authorization` από το `*`, ανεξάρτητα από το credentials mode. Κάποιοι browsers δέχονται πάντως το wildcard γι' αυτόν. Για ένα request JSON που κουβαλά token, η απάντηση του preflight χρειάζεται:

```http
Access-Control-Allow-Headers: Authorization, Content-Type
```

### Ποιους headers της απάντησης μπορεί να διαβάσει η JavaScript; {#which-response-headers-can-javascript-read}

Ακόμα κι όταν το CORS επιτρέπει την απάντηση, ο κώδικάς σου μπορεί από προεπιλογή να διαβάσει μόνο μια μικρή λίστα από headers της απάντησης, όπως ο `Content-Type` και ο `Content-Length`. Αν το API στέλνει δικό του header, για παράδειγμα έναν cursor για την επόμενη σελίδα εργασιών, πρέπει να δηλώσει ότι η JavaScript μπορεί να τον διαβάσει:

```http
Access-Control-Expose-Headers: X-Next-Cursor
X-Next-Cursor: page-2
```

Τότε ο κώδικάς σου μπορεί να τον διαβάσει:

```js
const nextCursor = response.headers.get("X-Next-Cursor");
```

Ο `Set-Cookie` δεν διαβάζεται ποτέ από τη JavaScript, ακόμα κι αν το API τον αναφέρει. Ο browser χειρίζεται μόνος του τα cookies.

### Γιατί το no-cors δεν βοηθά {#why-no-cors-doesnt-help}

Το `mode: "no-cors"` ακούγεται σαν τρόπος να απενεργοποιήσεις το CORS, αλλά κάνει το αντίθετο. Περιορίζει τι μπορεί να περιέχει το request. Επιστρέφει επίσης μια **opaque** απάντηση, που έχει:

- status `0`
- κανέναν header που διαβάζεται
- κανένα body που διαβάζεται

Για μια κλήση σε API που χρειάζεται JSON, το `no-cors` είναι άχρηστο.

Οι πραγματικές διορθώσεις είναι να ρυθμίσεις τους headers του CORS στο API, ή να κάνεις το request same-origin βάζοντας στο δικό σου origin έναν proxy που προωθεί στο API. Ο dev server της Angular είναι ένα συνηθισμένο παράδειγμα τέτοιου proxy. Για να τον χρησιμοποιήσεις, κάνε την επιλογή `proxyConfig` του target `serve` στο `angular.json` να δείχνει σε ένα αρχείο όπως το `src/proxy.conf.json`. Με ένα αρχείο σαν αυτό, ο dev server προωθεί τα requests για το `/api`:

```json
{
  "/api/**": {
    "target": "http://localhost:3000",
    "secure": false
  }
}
```

Τότε το task board καλεί το `/api/tasks` στο δικό του origin, το `http://localhost:4200`. Ο dev server περνά το request στο `http://localhost:3000`. Ο browser μιλά πάντα με ένα μόνο origin, οπότε το CORS δεν εμφανίζεται ποτέ. Αυτό καλύπτει μόνο την ανάπτυξη. Σε production, ένας server ή ένας proxy στο ίδιο origin πρέπει να κάνει την ίδια δουλειά, αλλιώς το API χρειάζεται πραγματικούς headers του CORS.

## Μια λίστα για debugging {#a-debugging-checklist}

Πίσω στη γραμμή της κονσόλας από την αρχή. Δούλεψε από έξω προς τα μέσα. Κάθε βήμα δείχνει σε μία από τις τέσσερις αποτυχίες:

1. **Έγινε καθόλου request;** *(Αποτυχία 1: δεν έγινε ποτέ σύνδεση.)* Έλεγξε:
   - το URL
   - το DNS
   - τη σύνδεση
   - το TLS
   - αν το request ακυρώθηκε

   Μια cache ή ένας service worker μπορεί επίσης να απαντήσει χωρίς να αγγίξει το δίκτυο.
2. **Υπήρξε preflight, και πέρασε;** *(Αποτυχία 3.)* Αν το request OPTIONS απέτυχε, διόρθωσε πρώτα το status της απάντησης και τους headers με τους οποίους το API επιτρέπει το request. Το POST δεν έγινε ποτέ.
3. **Έφτασε το πραγματικό request στον server;** Έλεγξε τα logs του server. Ένα σφάλμα CORS δεν αποδεικνύει ότι ο server δεν έκανε τίποτα.
4. **Ποιο ήταν το status;** *(Αποτυχία 2: status σφάλματος.)* Το `fetch` κάνει resolve για `4xx` και `5xx`, οπότε κοίτα το `response.status`.
5. **Μπορούσε ο κώδικάς σου να διαβάσει την απάντηση;** *(Αποτυχία 3: CORS.)* Σύγκρινε:
   - το origin
   - το credentials mode
   - τους headers `Access-Control-*`, και στις απαντήσεις σφάλματος
6. **Ήταν το body αυτό που περίμενε ο κώδικας που το διαβάζει;** *(Αποτυχία 4: ανάλυση.)* Ψάξε για:
   - κενό body
   - μια σελίδα σφάλματος σε HTML
   - JSON με συντακτικό λάθος
   - ένα body που είχε ήδη διαβαστεί
7. **Πού πήγε ο χρόνος;** Η προβολή του timing στο Network panel ξεχωρίζει:
   - την αναμονή για σύνδεση
   - την αναμονή για τον server
   - το κατέβασμα

   Ένα αργό request δεν σημαίνει αυτόματα αργή JavaScript. Μια γρήγορη απάντηση δεν σημαίνει ότι το UI τη χειρίστηκε γρήγορα.

Αν το curl πετυχαίνει ενώ ο browser αποτυγχάνει, έμαθες ότι ο server δουλεύει, όχι ότι οι headers του CORS είναι σωστοί. Το curl δεν εφαρμόζει το CORS ούτε τους κανόνες του browser για τα cookies.

Έτσι, όταν το Save αποτυγχάνει, το «το request απέτυχε» παύει να είναι όλη η ιστορία:

- Το Network panel σου λέει αν το request έφυγε και ποιο status γύρισε.
- Η κονσόλα σου λέει αν το CORS μπλόκαρε την ανάγνωση.
- Το `response.json()` σου λέει αν το body μπορούσε να χρησιμοποιηθεί.

Βρες το επίπεδο που χάλασε, και η διόρθωση ανήκει σε εκείνο το επίπεδο.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [RFC 9110: η σημασιολογία του HTTP](https://www.rfc-editor.org/rfc/rfc9110.html)
- [RFC 9112: σύνταξη μηνυμάτων, πλαισίωση και συνδέσεις του HTTP/1.1](https://www.rfc-editor.org/rfc/rfc9112.html)
- [RFC 9113: HTTP/2](https://www.rfc-editor.org/rfc/rfc9113.html)
- [RFC 9114: HTTP/3](https://www.rfc-editor.org/rfc/rfc9114.html)
- [Fetch standard: το πρωτόκολλο CORS](https://fetch.spec.whatwg.org/#http-cors-protocol)
- [Fetch standard: credentials](https://fetch.spec.whatwg.org/#credentials)
- [MDN: Cross-Origin Resource Sharing](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)
- [MDN: Same-origin policy](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy)
- [Angular: στήσιμο του HttpClient](https://angular.dev/guide/http/setup)
- [Angular: proxy προς έναν backend server](https://angular.dev/tools/cli/serve)
