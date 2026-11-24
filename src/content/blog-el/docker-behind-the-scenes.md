---
title: "Το Docker στο παρασκήνιο: images, containers και τι μπορούν να δουν"
description: "Φτιάξε μια μικρή εφαρμογή χαιρετισμού με Angular, nginx, ένα Node API και PostgreSQL, και δες γιατί ένα σβησμένο αρχείο πιάνει ακόμα χώρο, γιατί ένα container σταματά μόνο του, και γιατί το localhost σημαίνει κάτι άλλο μέσα σε ένα container."
pubDate: "2026-10-08T11:00:00Z"
updatedDate: "2026-11-24"
tags:
  - docker
  - tooling
  - fundamentals
audience:
  - frontend
  - backend
---

Τρία πράγματα μπερδεύουν σχεδόν όλους την πρώτη φορά που χρησιμοποιούν Docker:

- Σβήνεις ένα αρχείο 4 MB σε ένα Dockerfile. Το image είναι ακόμα 4 MB μεγαλύτερο.
- Ξεκινάς ένα container. Τυπώνει ένα μήνυμα. Μετά σταματά.
- Η εφαρμογή σου απαντά στο `localhost` στον browser. Μέσα σε ένα container όμως, το `localhost` δείχνει κάπου εντελώς αλλού.

Μοιάζουν με τρεις άσχετες παραξενιές. Βγαίνουν όμως από έναν σχεδιασμό. Το Docker κρατά αυτά τα πράγματα χωριστά:

- τα αρχεία που χρειάζεται ένα πρόγραμμα
- το πρόγραμμα που τρέχει
- το δίκτυο και την αποθήκευση που βλέπει αυτό το πρόγραμμα

Το καθένα έχει τη δική του διάρκεια ζωής. Αυτό το άρθρο φτιάχνει μια μικρή εφαρμογή και κάνει καθένα από τα τρία να συμβεί στο μηχάνημά σου, ώστε να βλέπεις την αιτία αντί να αποστηθίζεις έναν κανόνα.

Η εφαρμογή δείχνει `Hello, World!` και σε αφήνει να αποθηκεύσεις ένα άλλο όνομα. Έχει τέσσερα μέρη:

- Η Angular τρέχει στον browser.
- Ο nginx σερβίρει τα αρχεία που βγάζει το build της Angular.
- Ένα μικρό Node API διαβάζει και αποθηκεύει το όνομα.
- Η PostgreSQL το αποθηκεύει.

Κάθε server τρέχει στο δικό του container.

## Περιεχόμενα {#contents}

1. [Πριν ξεκινήσεις](#before-you-start)
2. [Το πρώτο σου Dockerfile και τι καταγράφει](#your-first-dockerfile-and-what-it-records)
3. [Ένα container τρέχει μία κύρια διεργασία](#a-container-runs-one-main-process)
4. [Στήσε την εφαρμογή χαιρετισμού](#set-up-the-greeting-app)
5. [Διάλεξε τι βλέπει το build](#choose-what-the-build-can-see)
6. [Κάνε build το frontend σε δύο στάδια](#build-the-frontend-in-two-stages)
7. [Πώς αποφασίζει η build cache τι θα ξανατρέξει](#how-the-build-cache-decides-what-to-rerun)
8. [Τρέξε τα τρία services με το Compose](#run-the-three-services-with-compose)
9. [Τι σημαίνει το localhost μέσα σε ένα container](#what-localhost-means-inside-a-container)
10. [Πού πηγαίνουν όσα γράφει ένα container](#where-a-containers-writes-go)
11. [Τιμές του build και τιμές της εκτέλεσης](#build-time-values-and-runtime-values)
12. [Τα τρία μυστήρια, εξηγημένα](#the-three-mysteries-explained)
13. [Καθάρισμα](#clean-up)
14. [Πηγές και περισσότερο διάβασμα](#sources-and-further-reading)

## Πριν ξεκινήσεις {#before-you-start}

Θα χρειαστείς:

- Docker με Compose να τρέχει σε αυτόν τον υπολογιστή: Docker Desktop σε Windows ή macOS, αφημένο στην προεπιλεγμένη λειτουργία Linux containers, ή Docker Engine με το plugin του Compose σε Linux ή μέσα σε WSL
- πρόσβαση δικτύου στο Docker Hub και στο npm
- μερικά GB ελεύθερο χώρο στον δίσκο

Η εντολή `docker` είναι μόνο client. Στέλνει requests στον **daemon** του Docker, την υπηρεσία παρασκηνίου που κάνει build τα images και τρέχει τα containers. Ο daemon ψάχνει τους φακέλους που μοιράζεσαι με τα containers στο δικό του μηχάνημα. Έτσι ένα setup του Docker που δείχνει σε απομακρυσμένο server δεν θα βρει τα αρχεία του εργαστηρίου. Ο daemon του Docker Desktop τρέχει σε μια εικονική μηχανή στον υπολογιστή σου. Το Desktop μοιράζεται τους φακέλους σου μαζί της. Τρέξε `docker version` και `docker compose version` για να ελέγξεις ότι απαντούν και οι δύο.

Δεν χρειάζεσαι εγκατεστημένα Node ή Angular, γιατί κάθε εργαλείο build τρέχει μέσα σε container. Αυτά είναι τα εργαλεία build:

- Το Node τρέχει JavaScript έξω από browser.
- Το npm είναι ο package manager του Node.
- Το Angular CLI είναι το εργαλείο γραμμής εντολών που δημιουργεί και κάνει build τα projects της Angular.

Το κομμάτι του δικτύου υποθέτει ότι ξέρεις τι είναι μια θύρα (port) και ένα origin. Το [HTTP από το TCP ως το fetch](/dump/blog/http-from-tcp-to-fetch/) εξηγεί και τα δύο.

Το εργαστήριο χρησιμοποιεί:

- `node:24.21.0-bookworm-slim`
- `nginx:1.30.5-alpine`
- `postgres:17.11-bookworm`
- Angular CLI 22.2.1
- τον client βάσης δεδομένων `pg` 8.23.1

Όλα εδώ είναι demo για εκμάθηση:

- Το API δεν έχει authentication.
- Ο κωδικός της βάσης είναι δημόσια τιμή για demo.
- Τίποτα δεν κρατιέται σε backup.

Μην το κάνεις deploy.

### Διάλεξε shell {#pick-your-shell}

Χρησιμοποίησε PowerShell στα Windows. Χρησιμοποίησε bash σε Linux, macOS ή μέσα σε WSL (το περιβάλλον Linux που είναι ενσωματωμένο στα Windows). Το macOS ανοίγει zsh από προεπιλογή, οπότε γράψε πρώτα `bash` για να ξεκινήσεις μια συνεδρία bash.

Οι περισσότερες εντολές παρακάτω δουλεύουν αυτούσιες και στα δύο shells, οπότε εμφανίζονται μία φορά. Όπου τα shells διαφέρουν, για παράδειγμα στο πώς μια μεγάλη εντολή συνεχίζει στην επόμενη γραμμή, θα δεις ένα block για bash και μετά ένα block για PowerShell. Τρέχε τις εντολές μία μία στο ίδιο παράθυρο τερματικού. Κράτα αυτό το παράθυρο ανοιχτό μέχρι το τέλος, γιατί κρατά τις μεταβλητές του εργαστηρίου. Αν μια εντολή αποτύχει και το κείμενο δεν είπε ότι θα αποτύχει, σταμάτα και διάβασε το σφάλμα.

### Φόρτωσε τα βοηθητικά του εργαστηρίου {#load-the-lab-helpers}

Ένα μικρό βοηθητικό script στήνει το εργαστήριο και καθαρίζει μετά από αυτό. Όταν το φορτώνεις, δημιουργεί έναν νέο φάκελο εργαστηρίου με τυχαίο όνομα μέσα στον φάκελο προσωρινών αρχείων σου και μεταφέρει το τερματικό σου εκεί. Ελέγχει ότι:

- το Docker απαντά
- η θύρα 8080 είναι ελεύθερη
- τίποτα στο Docker δεν χρησιμοποιεί ήδη το όνομα του εργαστηρίου

Μετά ορίζει τέσσερις μεταβλητές που χρησιμοποιούν οι εντολές:

- `$lab` (το τυχαίο όνομα)
- `$lab_dir`
- `$lab_share`
- `$lab_user`

Στο τέλος, μία εντολή αφαιρεί ό,τι δημιούργησε το εργαστήριο, αφού ελέγξει ότι κάθε στοιχείο προήλθε πράγματι από το εργαστήριο.

Για να το φορτώσεις:

1. Κατέβασε το [lab-helpers.sh](/dump/downloads/docker-lab/lab-helpers.sh) για bash ή το [lab-helpers.ps1](/dump/downloads/docker-lab/lab-helpers.ps1) για PowerShell.
2. Διάβασέ το πριν το τρέξεις.
3. Άνοιξε ένα τερματικό στον φάκελο όπου το αποθήκευσες.
4. Φόρτωσέ το.

Στο bash, το `source` τρέχει το αρχείο μέσα στην τρέχουσα συνεδρία σου, οπότε οι μεταβλητές που ορίζει μένουν διαθέσιμες:

```bash
source ./lab-helpers.sh
```

Στο PowerShell, την ίδια δουλειά κάνει η τελεία στην αρχή, και αυτό λέγεται dot-sourcing. Σε πολλά desktop μηχανήματα με Windows, η execution policy του PowerShell μπλοκάρει τα αρχεία script. Όπου επιτρέπει τα τοπικά scripts, μπορεί ακόμα να μπλοκάρει όσα κατέβηκαν από το διαδίκτυο. Γι' αυτό επίτρεψε πρώτα τα scripts για αυτό το παράθυρο:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
. .\lab-helpers.ps1
```

Το `-Scope Process`:

- αλλάζει τη ρύθμιση μόνο για αυτό το παράθυρο του PowerShell
- δεν χρειάζεται δικαιώματα διαχειριστή
- χάνεται όταν κλείσεις το παράθυρο

Αν ο οργανισμός σου ορίζει την policy μέσω Group Policy, αυτή η εντολή δεν μπορεί να την παρακάμψει.

Το βοηθητικό script τυπώνει τη διαδρομή του φακέλου του εργαστηρίου. Άνοιξε αυτόν τον φάκελο στον editor σου. Τα blocks που έχουν από πάνω μια διαδρομή αρχείου, όπως το `layers/Dockerfile`, είναι αρχεία που αποθηκεύεις εκεί. Αν αργότερα το Docker αναφέρει ότι αυτή η διαδρομή δεν είναι κοινόχρηστη, πρόσθεσέ τη στις ρυθμίσεις File sharing του Docker Desktop. Αν η θύρα 8080 είναι πιασμένη, το βοηθητικό script το λέει και σου εξηγεί πώς να διαλέξεις άλλη θύρα. Χρησιμοποίησε αυτή τη θύρα όπου το άρθρο λέει 8080.

## Το πρώτο σου Dockerfile και τι καταγράφει {#your-first-dockerfile-and-what-it-records}

Ένα πρόγραμμα server χρειάζεται κάτι παραπάνω από το δικό του αρχείο πηγαίου κώδικα. Χρειάζεται:

- ένα runtime όπως το Node
- μερικές βιβλιοθήκες
- ίσως αρχεία ρυθμίσεων

Το Docker πακετάρει όλα αυτά τα αρχεία, μαζί με μερικές ρυθμίσεις όπως το ποια εντολή θα εκτελέσει το Docker όταν ξεκινά ένα container, σε ένα **image**. Ένα image είναι κάτι που φτιάχνεται και αποθηκεύεται, σαν ένα αρχείο που συγκεντρώνει τα αρχεία ενός μικρού συστήματος Linux. Από μόνο του δεν τρέχει τίποτα.

Το πώς φτιάχνεται ένα image το περιγράφεις σε ένα **Dockerfile**. Αποθήκευσε αυτό:

Αρχείο: `layers/Dockerfile`

```dockerfile
FROM node:24.21.0-bookworm-slim
RUN head -c 4M /dev/urandom > /large.bin
RUN rm /large.bin
CMD ["sh", "-c", "if [ -e /large.bin ]; then echo 'File is present'; else echo 'File is absent'; fi"]
```

Διάβασέ το γραμμή γραμμή:

1. Το `FROM` ξεκινά από ένα υπάρχον image, εδώ το επίσημο image του Node που βασίζεται σε Debian Linux.
2. Το πρώτο `RUN` εκτελεί μια εντολή κατά το build. Γράφει περίπου 4 MB τυχαία bytes στο `/large.bin`.
3. Το δεύτερο `RUN` σβήνει αυτό το αρχείο.
4. Το `CMD` καταγράφει την εντολή που θα εκτελέσει αργότερα ένα container όταν ξεκινήσει. Τίποτα δεν την τρέχει κατά το build.

Τώρα κάνε το build. Το `--label` προσθέτει στο image μια σημείωση όνομα-τιμή, εδώ `docker-lab=` και μετά το όνομα του εργαστηρίου. Η εντολή καθαρισμού ελέγχει αυτό το label πριν αφαιρέσει οτιδήποτε. Το `-t` δίνει όνομα στο image. Το τελευταίο όρισμα, `layers`, είναι ο φάκελος του οποίου τα αρχεία μπορεί να χρησιμοποιήσει το build:

```sh
docker build --label "docker-lab=$lab" -t "$lab-layers" layers
```

Κάθε `RUN` καταγράφει τι άλλαξε: «πρόσθεσε το `/large.bin`» για το πρώτο, «έσβησε το `/large.bin`» για το δεύτερο. Κάθε καταγεγραμμένο σύνολο αλλαγών είναι ένα **layer**. Ένα image είναι μια διατεταγμένη στοίβα από layers συν ένα μικρό αρχείο ρυθμίσεων που κρατά πράγματα όπως το `CMD`. Για να δείξει σε ένα container τα αρχεία του, το Docker εφαρμόζει τα layers με τη σειρά. Ένα μεταγενέστερο layer μπορεί να κρύψει ένα αρχείο. Δεν μπορεί όμως να γυρίσει πίσω και να αλλάξει ένα προηγούμενο layer. Έτσι τα 4 MB μένουν μέσα στο image, παρόλο που κανένα container δεν θα τα δει ποτέ.

Το `docker image history` δείχνει τα βήματα και πόσα πρόσθεσε το καθένα:

```sh
docker image history "$lab-layers"
```

Συντομευμένη έξοδος, με το πιο πρόσφατο βήμα πρώτο:

```text
CREATED BY                                      SIZE
CMD ["sh" "-c" "if [ -e /large.bin ]; then e…   0B
RUN /bin/sh -c rm /large.bin # buildkit         0B
RUN /bin/sh -c head -c 4M /dev/urandom > /la…   4.19MB
```

Το βήμα της διαγραφής δεν προσθέτει τίποτα. Το βήμα που δημιούργησε το αρχείο κρατά ακόμα τα 4,19 MB του. Το `CMD` αλλάζει μόνο μια ρύθμιση, οπότε δεν προσθέτει κι αυτό αρχεία. Αυτό είναι το πρώτο μυστήριο: όταν σβήνεις ένα αρχείο σε μεταγενέστερο βήμα, το κρύβεις αλλά δεν αφαιρείς τα bytes του. Αν δημιουργείς και σβήνεις τα προσωρινά αρχεία μέσα στο ίδιο `RUN`, μένουν έξω από το image. Και επειδή τα προηγούμενα layers κρατούν τα πάντα, μην αντιγράφεις ποτέ έναν κωδικό ή ένα κλειδί σε ένα image με σκοπό να τα σβήσεις αργότερα. Όποιος έχει το image μπορεί να διαβάσει το προηγούμενο layer.

Από πού ήρθε το `node:24.21.0-bookworm-slim`; Το Docker το κατέβασε από το Docker Hub, ένα **registry**: έναν server που αποθηκεύει images ώστε να μπορούν να τα κατεβάσουν άλλα μηχανήματα. Σε αυτό το όνομα, το `node` είναι το repository του image. Το `24.21.0-bookworm-slim` είναι το **tag** του. Ένα tag είναι μια ετικέτα που ο εκδότης μπορεί να μετακινήσει σε άλλο περιεχόμενο αργότερα. Το `latest` είναι απλώς ένα ακόμα tag. Για να κλειδώσεις ακριβές περιεχόμενο, μπορείς να αναφερθείς σε ένα image με το **digest** του, ένα αποτύπωμα `sha256:` που υπολογίζεται από το ίδιο το περιεχόμενο.

## Ένα container τρέχει μία κύρια διεργασία {#a-container-runs-one-main-process}

Ένα **container** είναι αυτό που δημιουργεί το Docker όταν θέλεις να τρέξεις ένα image. Συνδυάζει τα αρχεία του image με τις δικές του ρυθμίσεις, όπως μεταβλητές περιβάλλοντος, συνδέσεις δικτύου και αποθήκευση, συν έναν ιδιωτικό χώρο για τα αρχεία που γράφει. Όταν ξεκινάς το container, ξεκινά μία κύρια **διεργασία** (process), δηλαδή ένα πρόγραμμα που τρέχει. Το Docker ξεκινά αυτή τη διεργασία εκτελώντας την εντολή που ορίζει το `CMD` του image, εκτός αν του δώσεις άλλη εντολή.

Τρέξε το image που μόλις έφτιαξες. Το `--name` δίνει στο container ένα όνομα που μπορείς να χρησιμοποιήσεις αργότερα. Το `--label` το σημαδεύει ως κομμάτι του εργαστηρίου, όπως και το image:

```sh
docker run --name "$lab-exit" --label "docker-lab=$lab" "$lab-layers"
```

Τυπώνει `File is absent`. Μετά η εντολή επιστρέφει. Τώρα ρώτα το Docker για την κατάσταση του container:

```sh
docker container inspect --format '{{.State.Status}} {{.State.ExitCode}}' "$lab-exit"
```

Τυπώνει `exited 0`. Το container υπάρχει ακόμα. Είναι όμως σταματημένο. Η κύρια διεργασία του τύπωσε μία γραμμή και τελείωσε. Ένα container τρέχει μόνο όσο τρέχει η κύρια διεργασία του. Αυτό είναι το δεύτερο μυστήριο. Ο κωδικός εξόδου `0` σημαίνει ότι η εντολή πέτυχε. Δεν σημαίνει ότι κάτι τρέχει ακόμα.

Άρα ένα container που πρέπει να συνεχίζει να εξυπηρετεί χρειάζεται μια κύρια διεργασία που συνεχίζει να τρέχει στο προσκήνιο, όπως ένας web server που περιμένει requests. Γι' αυτό το image του nginx που θα φτιάξεις αργότερα τρέχει τον nginx με `daemon off;`. Αυτή η ρύθμιση κρατά τον nginx στο προσκήνιο, αντί να μεταφερθεί μόνος του στο παρασκήνιο και να αφήσει την κύρια διεργασία να τελειώσει. Το `docker run --detach` σου επιστρέφει το τερματικό αμέσως. Δεν κρατά όμως ζωντανή μια σύντομη εντολή.

Αυτές είναι οι λειτουργίες από τις οποίες περνά ένα container:

| Λειτουργία | Τι κάνει |
| --- | --- |
| Δημιουργία (create) | Φτιάχνει ένα container από ένα image και ρυθμίσεις, χωρίς να ξεκινήσει την κύρια διεργασία του |
| Εκκίνηση (start) | Ξεκινά την κύρια διεργασία αυτού του container |
| Διακοπή (stop) | Ζητά από την κύρια διεργασία να τελειώσει, και την αναγκάζει να τελειώσει αν δεν το κάνει μέσα σε ένα χρονικό όριο |
| Επανεκκίνηση (restart) | Σταματά και ξεκινά το ίδιο container, χωρίς να ξαναφτιάξει το image του |
| Αφαίρεση (remove) | Σβήνει το container και τα ιδιωτικά του αρχεία· το image μένει |

Ένα container δεν είναι εικονική μηχανή. Οι διεργασίες του τρέχουν απευθείας στον **πυρήνα** (kernel) Linux του host. Ο πυρήνας είναι το κομμάτι του λειτουργικού συστήματος που διαχειρίζεται:

- τις διεργασίες
- τη μνήμη
- τα αρχεία
- την πρόσβαση στο δίκτυο

Το Docker ζητά από τον πυρήνα να δώσει σε αυτές τις διεργασίες τη δική τους εικόνα για:

- τα αρχεία
- το δίκτυο
- τα IDs των διεργασιών

Το Docker ζητά επίσης από τον πυρήνα να περιορίσει τους πόρους που χρησιμοποιούν αυτές οι διεργασίες. Τα macOS και Windows δεν έχουν πυρήνα Linux για να τον μοιραστούν, οπότε εκεί το Docker Desktop τρέχει μια μικρή εικονική μηχανή Linux. Τα containers σου τρέχουν μέσα σε αυτή την εικονική μηχανή.

## Στήσε την εφαρμογή χαιρετισμού {#set-up-the-greeting-app}

Πάμε τώρα στην πραγματική εφαρμογή. Το Angular CLI δημιουργεί τις ρυθμίσεις του project, οπότε τρέξε το μέσα σε ένα container του Node αντί να το εγκαταστήσεις:

Στο bash:

```bash
docker run --rm --user "$lab_user" --env HOME=/tmp --env NG_CLI_ANALYTICS=false \
  --mount "type=bind,src=$lab_dir,dst=/lab" --workdir /lab \
  node:24.21.0-bookworm-slim \
  npx --yes --package=@angular/cli@22.2.1 ng new web --directory web \
  --minimal --routing=false --ssr=false --style=css --skip-tests \
  --skip-git --skip-install --defaults --package-manager=npm --ai-config=none
```

Στο PowerShell:

```powershell
docker run --rm --user "$lab_user" --env HOME=/tmp --env NG_CLI_ANALYTICS=false `
  --mount "type=bind,src=$lab_dir,dst=/lab" --workdir /lab `
  node:24.21.0-bookworm-slim `
  npx --yes --package=@angular/cli@22.2.1 ng new web --directory web `
  --minimal --routing=false --ssr=false --style=css --skip-tests `
  --skip-git --skip-install --defaults --package-manager=npm --ai-config=none
```

Οι επιλογές του Docker πριν από το όνομα του image κάνουν το setup:

- Το `--mount "type=bind,src=$lab_dir,dst=/lab"` κάνει τον φάκελο του εργαστηρίου σου να εμφανίζεται στο `/lab` μέσα στο container. Έτσι τα αρχεία που γράφει εκεί το CLI καταλήγουν στον φάκελο του εργαστηρίου σου. Αυτό είναι ένα **bind mount**. Η ενότητα [Πού πηγαίνουν όσα γράφει ένα container](#where-a-containers-writes-go) εξηγεί σωστά τα mounts.
- Το `--workdir /lab` ξεκινά την εντολή σε αυτόν τον φάκελο.
- Το `--user "$lab_user"` τρέχει την εντολή ως τον δικό σου χρήστη σε Linux και macOS, ώστε τα αρχεία που δημιουργεί να ανήκουν σε σένα. Στα Windows, το βοηθητικό script το ορίζει σε `0:0`, τον χρήστη root με τον οποίο τρέχουν ούτως ή άλλως αυτά τα images, γιατί εκεί την ιδιοκτησία των αρχείων τη χειρίζεται το Docker Desktop.
- Το `--env` ορίζει μεταβλητές περιβάλλοντος για την εντολή. Το npm παίρνει έναν προσωρινό φάκελο home. Το CLI παραλείπει την ερώτηση για τα analytics χρήσης.
- Το `--rm` αφαιρεί το container όταν τελειώσει η εντολή. Τα αρχεία που έγραψε μέσω του mount μένουν.

Ό,τι υπάρχει μετά το όνομα του image είναι η εντολή που θα τρέξει. Το `ng new` δημιουργεί ένα ελάχιστο project της Angular στο `web`, με:

- κανένα test
- κανένα routing
- κανένα server-side rendering
- καμία εγκατεστημένη εξάρτηση ακόμα

Μετά κάνε αυτές τις αλλαγές:

- Αντικατάστησε το `web/src/main.ts` που δημιουργήθηκε.
- Πρόσθεσε τις ρυθμίσεις του nginx.
- Πρόσθεσε τα αρχεία του API.

Δεν χρειάζεται να διαβάσεις προσεκτικά τον κώδικα TypeScript και JavaScript. Η σημείωση μετά από αυτόν λέει τι μετράει για το Docker.

Αρχείο: `web/src/main.ts`

<details>
<summary>Δείξε το component της Angular</summary>

```typescript
import { Component, signal } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";

@Component({
  selector: "app-root",
  template: `
    <main>
      @if (name() !== "") {
        <h1>Hello, {{ name() }}!</h1>
      }
      <form (submit)="save($event, nameInput.value)">
        <label for="name">Name</label>
        <input #nameInput id="name" required maxlength="80" [value]="name()" />
        <button type="submit">Save</button>
      </form>
      <p role="status">{{ status() }}</p>
    </main>
  `,
})
class Greeting {
  readonly name = signal("");
  readonly status = signal("Loading the saved name…");

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    const response = await fetch("/api/name");
    if (!response.ok) {
      this.status.set("Could not load the name.");
      return;
    }
    const name = await response.text();
    this.name.set(name);
    this.status.set("");
  }

  async save(event: Event, proposedName: string): Promise<void> {
    event.preventDefault();
    const response = await fetch("/api/name", { method: "PUT", body: proposedName });
    if (!response.ok) {
      this.status.set("Could not save the name.");
      return;
    }
    const name = await response.text();
    this.name.set(name);
    this.status.set("Name saved.");
  }
}

bootstrapApplication(Greeting).catch((error: unknown) => {
  console.error(error);
});
```

</details>

Αρχείο: `web/nginx.conf`

```nginx
server {
    listen 80;
    root /usr/share/nginx/html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://api:3000;
    }
}
```

Αρχείο: `api/package.json`

```json
{
  "name": "api",
  "private": true,
  "type": "module",
  "dependencies": {
    "pg": "8.23.1"
  }
}
```

Αρχείο: `api/server.mjs`

<details>
<summary>Δείξε το Node API</summary>

```javascript
import { createServer } from "node:http";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

await pool.query("CREATE TABLE IF NOT EXISTS greeting (id integer PRIMARY KEY, name text NOT NULL)");
await pool.query("INSERT INTO greeting (id, name) VALUES (1, 'World') ON CONFLICT (id) DO NOTHING");

async function handle(request, response) {
  if (request.method === "GET" && request.url === "/api/name") {
    const result = await pool.query("SELECT name FROM greeting WHERE id = 1");
    response.end(result.rows[0].name);
    return;
  }

  if (request.method === "PUT" && request.url === "/api/name") {
    const chunks = [];
    for await (const chunk of request) {
      chunks.push(chunk);
    }
    const name = Buffer.concat(chunks).toString("utf8").trim();
    if (name.length === 0 || name.length > 80) {
      response.statusCode = 400;
      response.end("Use a name of 1 to 80 characters.");
      return;
    }
    const result = await pool.query("UPDATE greeting SET name = $1 WHERE id = 1 RETURNING name", [name]);
    response.end(result.rows[0].name);
    return;
  }

  if (request.method === "GET" && request.url === "/api/message") {
    response.end(process.env.SERVICE_MESSAGE ?? "No message set");
    return;
  }

  if (request.method === "GET" && request.url === "/health") {
    await pool.query("SELECT 1");
    response.end("Ready");
    return;
  }

  response.statusCode = 404;
  response.end("Not found");
}

const server = createServer(async (request, response) => {
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  try {
    await handle(request, response);
  } catch (error) {
    console.error(error);
    response.statusCode = 503;
    response.end("Database unavailable");
  }
});

server.listen(3000, "0.0.0.0");

// `docker stop` sends SIGTERM. Node doesn't exit on it by default when it's
// the container's main process, so close the server and the pool here.
process.on("SIGTERM", () => {
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
});
```

</details>

Τι μετράει για το Docker σε αυτά τα αρχεία:

- Ο κώδικας της Angular καλεί το σχετικό URL `/api/name`. Ο browser στέλνει αυτό το request στον ίδιο host και στην ίδια θύρα που σέρβιραν τη σελίδα. Το block `location /api/` του nginx το προωθεί στο `http://api:3000`, το container του API.
- Το API διαβάζει τα `DATABASE_URL` και `SERVICE_MESSAGE` από το περιβάλλον του, ώστε να μπορεί να τα ορίσει το Docker όταν δημιουργεί το container.
- Στην εκκίνηση, το API δημιουργεί τον πίνακά του αν λείπει και βάζει το `World` μόνο αν δεν υπάρχει ακόμα γραμμή. Δεν αντικαθιστά ποτέ ένα αποθηκευμένο όνομα.
- Το API ακούει στο `0.0.0.0` και χειρίζεται το σήμα διακοπής. Και τα δύο ξαναεμφανίζονται στην ενότητα για το δίκτυο.

Τέλος, δημιούργησε ένα lockfile για κάθε project. Ένα **lockfile** (`package-lock.json`) καταγράφει την ακριβή έκδοση κάθε πακέτου, μαζί με τα πακέτα από τα οποία εξαρτώνται τα πακέτα σου, ώστε κάθε επόμενη εγκατάσταση να παίρνει το ίδιο σύνολο:

Στο bash:

```bash
docker run --rm --user "$lab_user" --env HOME=/tmp \
  --mount "type=bind,src=$lab_dir,dst=/lab" --workdir /lab \
  node:24.21.0-bookworm-slim \
  sh -c 'cd web && npm install --package-lock-only && cd ../api && npm install --package-lock-only'
```

Στο PowerShell:

```powershell
docker run --rm --user "$lab_user" --env HOME=/tmp `
  --mount "type=bind,src=$lab_dir,dst=/lab" --workdir /lab `
  node:24.21.0-bookworm-slim `
  sh -c 'cd web && npm install --package-lock-only && cd ../api && npm install --package-lock-only'
```

Το κείμενο σε μονά εισαγωγικά μετά το `sh -c` είναι ένα string εντολής για το shell του Linux μέσα στο container. Έτσι τα `&&` και `cd` του ανήκουν σε εκείνο το shell, όχι στο δικό σου.

## Διάλεξε τι βλέπει το build {#choose-what-the-build-can-see}

Το `docker build` δεν παίρνει πρόσβαση σε όλο τον δίσκο σου. Το τελευταίο όρισμα ονομάζει έναν φάκελο. Τα αρχεία του είναι το **build context**: τα μόνα αρχεία που μπορούν να αντιγράψουν στο image οι εντολές `COPY` του Dockerfile. Στο πρώτο build, το context ήταν το `layers`. Για το frontend θα είναι το `web`, οπότε ο διπλανός φάκελος `api` δεν είναι καθόλου μέρος εκείνου του build.

Ένα αρχείο `.dockerignore` στη ρίζα του build context αφαιρεί διαδρομές από το context πριν τις δει το build. Το `node_modules` μετράει περισσότερο από όλα. Αν αντιγράφονταν από τον υπολογιστή σου, η αποστολή αυτών των εξαρτήσεων στο build θα ήταν αργή. Θα μπορούσαν επίσης να αντικαταστήσουν τα πακέτα Linux που εγκαθιστά το `npm ci` μέσα στο build. Αν αφήσεις έξω τα αρχεία `.env`, τα τοπικά secrets μένουν έξω από το image. Το Docker δεν διαβάζει το `.gitignore` για αυτό.

Αρχείο: `web/.dockerignore`

```text
node_modules
dist
.angular
.env
.env.*
```

Αρχείο: `api/.dockerignore`

```text
node_modules
.env
.env.*
```

Όταν αγνοείς ένα αρχείο, απλώς το κρατάς έξω από το build. Μένει στον φάκελο του εργαστηρίου σου.

## Κάνε build το frontend σε δύο στάδια {#build-the-frontend-in-two-stages}

Ο nginx δεν τρέχει TypeScript. Το build της Angular μετατρέπει τον πηγαίο κώδικα σε απλά αρχεία. Η έξοδος περιλαμβάνει:

- αρχεία JavaScript
- αρχεία HTML
- αρχεία CSS

Ο nginx στέλνει αυτά τα αρχεία στον browser, που τρέχει τη JavaScript. Άρα το build χρειάζεται:

- το Node
- το npm
- τον compiler της Angular

Το σερβίρισμα όμως χρειάζεται μόνο τον nginx και τα αρχεία εξόδου. Ένα **multi-stage build** χρησιμοποιεί ένα στάδιο (stage) για κάθε δουλειά:

Αρχείο: `web/Dockerfile`

```dockerfile
FROM node:24.21.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ARG BUILD_LABEL=no-label
RUN echo "$BUILD_LABEL" > dist/web/browser/build-label.txt

FROM nginx:1.30.5-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/web/browser/ /usr/share/nginx/html/
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

Τι να προσέξεις:

- Το πρώτο `FROM` ξεκινά ένα stage με όνομα `build`. Το `WORKDIR /app` κάνει το `/app` τρέχοντα φάκελο για τις εντολές που ακολουθούν.
- Το `COPY package.json package-lock.json ./` αντιγράφει αυτά τα δύο αρχεία από το build context στο `/app`. Στο `COPY . .`, η πρώτη τελεία σημαίνει «ό,τι έμεινε στο context» και η δεύτερη «ο τρέχων φάκελος στο image».
- Το `npm ci` εγκαθιστά ακριβώς ό,τι γράφει το lockfile. Το `npm run build` τρέχει το build της Angular, που γράφει τα αρχεία του browser στο `dist/web/browser/`.
- Το δεύτερο `FROM` ξεκινά ένα καινούργιο stage από το image του nginx. Το `COPY --from=build` αντιγράφει μόνο τα αρχεία του build από το πρώτο stage. Το τελικό image παίρνει τον nginx και αυτά τα αρχεία. Αυτά μένουν πίσω στο stage `build`:
  - το Node
  - το `node_modules`
  - ο πηγαίος κώδικας
- Το `EXPOSE 80` απλώς τεκμηριώνει σε ποια θύρα ακούει ο nginx. Δεν κάνει τη θύρα προσβάσιμη από τον υπολογιστή σου.
- Το `ARG BUILD_LABEL` ξαναεμφανίζεται στην ενότητα [Τιμές του build και τιμές της εκτέλεσης](#build-time-values-and-runtime-values).

Το API τρέχει JavaScript στον server, οπότε το image του κρατά το Node και χρειάζεται μόνο ένα stage. Το `--omit=dev` παραλείπει πακέτα που χρειάζονται μόνο κατά την ανάπτυξη:

Αρχείο: `api/Dockerfile`

```dockerfile
FROM node:24.21.0-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.mjs ./
EXPOSE 3000
CMD ["node", "server.mjs"]
```

## Πώς αποφασίζει η build cache τι θα ξανατρέξει {#how-the-build-cache-decides-what-to-rerun}

Και τα δύο Dockerfiles αντιγράφουν τα αρχεία των πακέτων και εγκαθιστούν τις εξαρτήσεις πριν αντιγράψουν τον υπόλοιπο πηγαίο κώδικα. Η σειρά μετράει εξαιτίας της **build cache**. Για κάθε βήμα, ο builder του Docker κοιτάζει την εντολή και τις εισόδους της, όπως τα αρχεία που αντιγράφει ένα `COPY`, συν το αποτέλεσμα του προηγούμενου βήματος. Αν έχει ήδη τρέξει ακριβώς αυτό το βήμα με ακριβώς αυτές τις εισόδους, ξαναχρησιμοποιεί το αποθηκευμένο αποτέλεσμα αντί να το ξανατρέξει. Αυτό είναι ένα cache hit. Αν άλλαξε οτιδήποτε, ξανατρέχει το βήμα, μαζί με κάθε βήμα μετά από αυτό στο ίδιο stage.

Πες ότι το Dockerfile αντέγραφε τα πάντα πρώτα:

```dockerfile
COPY . .
RUN npm ci
RUN npm run build
```

Τότε η διόρθωση ενός τυπογραφικού λάθους σε ένα component θα άλλαζε την είσοδο του `COPY . .`. Έτσι το αργό `npm ci` θα ξανάτρεχε, παρόλο που καμία εξάρτηση δεν άλλαξε. Αν αντιγράφεις πρώτα τα `package.json` και `package-lock.json`, μόνο μια αλλαγή σε αυτά τα δύο αρχεία ξανατρέχει την εγκατάσταση.

Δες το να συμβαίνει. Το `--progress=plain` τυπώνει κάθε βήμα. Το tag μετά την άνω και κάτω τελεία (`:1`, `:2`, `:3`) κρατά χωριστό το image κάθε build, ώστε να τα βρει αργότερα ο καθαρισμός:

```sh
docker build --progress=plain --label "docker-lab=$lab" -t "$lab-web:1" web
```

Το πρώτο build τρέχει κάθε βήμα, οπότε το `npm ci` παίρνει λίγη ώρα. Τώρα:

1. Άνοιξε το `web/src/styles.css` στον editor σου.
2. Πρόσθεσε μια γραμμή όπως `/* cache demo */`.
3. Αποθήκευσέ το.
4. Κάνε ξανά build:

```sh
docker build --progress=plain --label "docker-lab=$lab" -t "$lab-web:2" web
```

Συντομευμένη έξοδος (οι αριθμοί των βημάτων και οι χρόνοι διαφέρουν):

```text
#9 [build 3/7] COPY package.json package-lock.json ./
#9 CACHED
#10 [build 4/7] RUN npm ci
#10 CACHED
#11 [build 5/7] COPY . .
#11 DONE 0.1s
#12 [build 6/7] RUN npm run build
#12 DONE 2.5s
```

Το `CACHED` σημαίνει ότι ο builder ξαναχρησιμοποίησε το προηγούμενο αποτέλεσμα. Η εγκατάσταση ξαναχρησιμοποιήθηκε. Ξανάτρεξαν μόνο τα βήματα από το `COPY . .` και μετά. Στη συνέχεια:

1. Άνοιξε το `web/package.json`.
2. Πρόσθεσε `"description": "Greeting demo",` στη γραμμή μετά το `"name": "web",`.
3. Αποθήκευσέ το.
4. Κάνε build τρίτη φορά:

```sh
docker build --progress=plain --label "docker-lab=$lab" -t "$lab-web:3" web
```

Αυτή τη φορά ξανατρέχουν και το `COPY package.json package-lock.json ./` και το `RUN npm ci`, παρόλο που δεν άλλαξε καμία έκδοση εξάρτησης. Ο builder συγκρίνει το περιεχόμενο των αρχείων, όχι το νόημα της αλλαγής.

Εδώ υπάρχει μια παγίδα: η cache δεν ξέρει τίποτα για τον χρόνο. Αν το `npm ci` έτρεξε την προηγούμενη εβδομάδα και το lockfile δεν έχει αλλάξει, το Docker ξαναχρησιμοποιεί το αποτέλεσμα της προηγούμενης εβδομάδας χωρίς να ρωτήσει τίποτα το npm. Συνήθως αυτό θέλεις, γιατί αυτός είναι ο λόγος ύπαρξης του lockfile. Αν θέλεις παρ' όλα αυτά να ξανατρέξει κάθε βήμα, πρόσθεσε `--no-cache`. Αν θέλεις μια νεότερη έκδοση του base image κάτω από το ίδιο tag, πρόσθεσε `--pull`. Είναι χωριστά flags γιατί λύνουν χωριστά προβλήματα.

Αυτή η cache ανήκει στον builder του Docker. Δεν έχει καμία σχέση με την cache λήψεων του npm ή με την HTTP cache του browser.

## Τρέξε τα τρία services με το Compose {#run-the-three-services-with-compose}

Αν ξεκινάς τρία containers με το χέρι, χρειάζεσαι τρεις μεγάλες εντολές `docker run`, συν ένα δίκτυο και ένα volume. Το **Docker Compose** διαβάζει ένα αρχείο που τα περιγράφει όλα και δημιουργεί τους αντίστοιχους πόρους του Docker. Αποθήκευσέ το στον ίδιο τον φάκελο του εργαστηρίου:

Αρχείο: `compose.yaml`

```yaml
services:
  web:
    build:
      context: ./web
      args:
        BUILD_LABEL: "${BUILD_LABEL:-first-build}"
      labels:
        docker-lab: "${COMPOSE_PROJECT_NAME}"
    ports:
      - "127.0.0.1:${WEB_PORT:-8080}:80"
    environment:
      BROWSER_GREETING: "${BROWSER_GREETING:-Hello}"
    depends_on:
      api:
        condition: service_healthy
  api:
    build:
      context: ./api
      labels:
        docker-lab: "${COMPOSE_PROJECT_NAME}"
    environment:
      DATABASE_URL: "postgres://demo:demo-only-password@db:5432/greetings"
      SERVICE_MESSAGE: "${SERVICE_MESSAGE:-Set when this container was created}"
    depends_on:
      db:
        condition: service_healthy
    healthcheck:
      test:
        [
          "CMD",
          "node",
          "-e",
          "fetch('http://127.0.0.1:3000/health').then((response) => { if (!response.ok) { process.exit(1); } }, () => process.exit(1))",
        ]
      interval: 2s
      retries: 15
  db:
    image: postgres:17.11-bookworm
    environment:
      POSTGRES_USER: demo
      POSTGRES_PASSWORD: demo-only-password
      POSTGRES_DB: greetings
    volumes:
      - dbdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U demo -d greetings"]
      interval: 2s
      retries: 15
volumes:
  dbdata:
```

Τι να προσέξεις:

- Κάθε στοιχείο κάτω από το `services` γίνεται ένα container. Τα `web` και `api` έχουν ενότητα `build`, οπότε το Compose φτιάχνει τα images τους από εκείνους τους φακέλους. Το `db` χρησιμοποιεί το επίσημο image της PostgreSQL όπως είναι.
- Το `${WEB_PORT:-8080}` διαβάζει τη μεταβλητή περιβάλλοντος `WEB_PORT` από το τερματικό σου, με προεπιλογή το `8080`. Οι άλλες τιμές `${...}` δουλεύουν με τον ίδιο τρόπο.
- Το `ports` συνδέει τη θύρα 8080 του υπολογιστή σου με τη θύρα 80 του `web`. Μόνο το `web` έχει τέτοια ρύθμιση, οπότε καμία θύρα του υπολογιστή σου δεν οδηγεί στο API ή στη βάση δεδομένων.
- Το `environment` ορίζει μεταβλητές περιβάλλοντος μέσα σε κάθε container. Έτσι παίρνει το API το `DATABASE_URL` του.
- Το `volumes` δίνει στη βάση δεδομένων έναν επώνυμο χώρο αποθήκευσης, το `dbdata`, που εξηγείται στην ενότητα [Πού πηγαίνουν όσα γράφει ένα container](#where-a-containers-writes-go).
- Το βοηθητικό script όρισε το `COMPOSE_PROJECT_NAME` στο όνομα του εργαστηρίου, οπότε ό,τι δημιουργεί το Compose ξεκινά με αυτό το όνομα. Το `build.labels` δίνει στα δύο images που φτιάχνονται το ίδιο label `docker-lab` με τα προηγούμενα builds σου.

Ένα container βάσης δεδομένων μπορεί να τρέχει ενώ η PostgreSQL ακόμα ετοιμάζεται, οπότε το «ξεκίνησε» δεν σημαίνει «είναι έτοιμο». Ένα **health check** είναι μια εντολή που τρέχει το Docker μέσα στο container κάθε λίγα δευτερόλεπτα. Το container μετράει ως healthy μόλις αυτή πετύχει. Το `pg_isready` ρωτά αν η PostgreSQL δέχεται συνδέσεις. Ο έλεγχος του API ζητά το δικό του URL `/health`, που τρέχει ένα μικρό query στη βάση. Το `condition: service_healthy` κάνει το Compose να περιμένει το health check αυτής της εξάρτησης πριν ξεκινήσει το επόμενο service. Άρα η σειρά είναι:

1. `db`
2. `api`
3. `web`

Κάνε build τα images και ξεκίνα τα πάντα. Το `-f compose.yaml` ονομάζει ρητά το αρχείο του εργαστηρίου. Το Compose διαβάζει επίσης μια μεταβλητή περιβάλλοντος `COMPOSE_FILE`, που μπορεί να την έχει αφήσει στο τερματικό σου κάποιο άλλο project. Το `-f` εξασφαλίζει ότι αυτές οι εντολές χρησιμοποιούν το αρχείο του εργαστηρίου. Κάθε εντολή Compose σε αυτό το άρθρο περιλαμβάνει το `-f`. Οι άλλες τρεις επιλογές:

- Το `--build` φτιάχνει πρώτα τα images `web` και `api`.
- Το `--detach` σου επιστρέφει το τερματικό.
- Το `--wait` περιμένει μέχρι τα services να τρέχουν και να είναι healthy.

```sh
docker compose -f compose.yaml up --build --detach --wait
```

Άνοιξε το `http://127.0.0.1:8080` στον browser σου. Η σελίδα λέει `Hello, World!`. Δοκίμασε να αποθηκεύσεις ένα όνομα:

1. Γράψε ένα όνομα.
2. Πάτα **Save**.
3. Περίμενε να εμφανιστεί το `Name saved.`.
4. Ανανέωσε τη σελίδα.

Το όνομα επιστρέφει από τη βάση δεδομένων. Στα εργαλεία προγραμματιστή του browser, το πάνελ Network δείχνει τα requests `GET` και `PUT` να πηγαίνουν στο `127.0.0.1:8080/api/name`, την ίδια διεύθυνση που σέρβιρε τη σελίδα.

## Τι σημαίνει το localhost μέσα σε ένα container {#what-localhost-means-inside-a-container}

Ακολούθησε ένα request. Όταν ο browser φορτώνει το `http://127.0.0.1:8080`, η σύνδεση ξεκινά στον υπολογιστή σου. Όταν ο nginx προωθεί το `/api/name`, μια νέα σύνδεση ξεκινά μέσα στο container `web`. Όταν το API στέλνει query στην PostgreSQL, μια ακόμα σύνδεση ξεκινά μέσα στο `api`.

```text
Browser on your computer
  GET /                -> 127.0.0.1:8080 -> web:80 -> Angular's files
  runs the downloaded JavaScript
  GET or PUT /api/name -> 127.0.0.1:8080 -> web:80
                                             |
                                    nginx forwards to api:3000
                                             |
                                    API queries db:5432
                                             |
                                    named volume: dbdata
```

Κάθε container παίρνει το δικό του setup δικτύου: τις δικές του διευθύνσεις δικτύου και το δικό του `localhost`. Μέσα σε ένα container, το `localhost` (η διεύθυνση `127.0.0.1`) σημαίνει εκείνο το container και τίποτα άλλο. Δες το από μέσα από το `web`. Το `docker compose exec` τρέχει μια επιπλέον εντολή στο container ενός service που τρέχει. Το `wget -qO-` κατεβάζει ένα URL και το τυπώνει:

```sh
docker compose -f compose.yaml exec web wget -qO- http://localhost:3000/api/name
```

Αυτό αποτυγχάνει με `Connection refused`. Είναι αναμενόμενο, γιατί τίποτα δεν ακούει στη θύρα 3000 μέσα στο `web`. Τώρα ζήτα το API με το όνομα του service του:

```sh
docker compose -f compose.yaml exec web wget -qO- http://api:3000/api/name
```

Αυτό τυπώνει το αποθηκευμένο όνομα. Το Compose έβαλε τα τρία services σε ένα ιδιωτικό δίκτυο και έδωσε σε αυτό το δίκτυο **DNS**, μια αναζήτηση ονομάτων που μετατρέπει ονόματα services όπως το `api` και το `db` σε διευθύνσεις των containers. Αυτό είναι το τρίτο μυστήριο. Το `localhost` σημαίνει πάντα το μηχάνημα ή το container όπου ξεκινά η σύνδεση. Γι' αυτό το API συνδέεται στο `db`, όχι στο `localhost`. Και ο nginx προωθεί στο `api`.

Αυτά τα ονόματα services υπάρχουν μόνο στο δίκτυο του Compose, οπότε ο browser δεν μπορεί να τα χρησιμοποιήσει. Δεν το χρειάζεται. Ο κώδικας της Angular καλεί το σχετικό URL `/api/name`, που πηγαίνει στο ίδιο origin με τη σελίδα. Από εκεί το προωθεί ο nginx. Το στοιχείο `ports` στο `compose.yaml` **δημοσιεύει** (publishes) μια θύρα: το Docker ακούει στο `127.0.0.1:8080` στον υπολογιστή σου και περνά αυτές τις συνδέσεις στη θύρα 80 μέσα στο `web`. Με το Docker Desktop, το δίκτυο του Compose ζει μέσα στην εικονική μηχανή Linux του Desktop. Έτσι από macOS ή Windows φτάνεις σε ένα container μέσω μιας δημοσιευμένης θύρας. Το Docker Engine σε Linux διαφέρει. Εκεί, το δίκτυο του Compose είναι μια γέφυρα (bridge) πάνω στον ίδιο τον host. Έτσι τα προγράμματα του host μπορούν επίσης να συνδεθούν κατευθείαν στη διεύθυνση ενός container, για παράδειγμα στη θύρα 3000 του API, χωρίς καμία δημοσιευμένη θύρα. Οι δημοσιευμένες θύρες εξακολουθούν να καθορίζουν σε τι μπορούν να φτάσουν άλλα μηχανήματα.

Η πλευρά που ακούει έχει τη δική της εκδοχή του ίδιου κανόνα. Ένας server διαλέγει σε ποιες από τις διευθύνσεις του δέχεται συνδέσεις. Το API καλεί `server.listen(3000, "0.0.0.0")`. Το `0.0.0.0` σημαίνει κάθε διεύθυνση που έχει το container, μαζί και τη διεύθυνσή του στο δίκτυο του Compose. Αν άκουγε αντί γι' αυτό στο `127.0.0.1`, θα δεχόταν συνδέσεις μόνο από μέσα από το δικό του container. Το health check του, που τρέχει μέσα στο `api`, θα περνούσε κανονικά. Κάθε request από τον nginx όμως θα έπαιρνε `Connection refused`. Αυτό το λάθος είναι συνηθισμένος λόγος για τον οποίο ένας server σε container δουλεύει στα δικά του logs και αποτυγχάνει για όλους τους άλλους.

## Πού πηγαίνουν όσα γράφει ένα container {#where-a-containers-writes-go}

Ξεκίνα με την εγγραφή ενός αρχείου. Πες ότι ένα πρόγραμμα σε ένα container γράφει το `/tmp/note` και τίποτα δεν είναι mounted σε αυτή τη διαδρομή. Τα bytes πηγαίνουν στο ιδιωτικό **writable layer** εκείνου του container, που κάθεται πάνω από τα layers του image. Το ίδιο το image δεν αλλάζει ποτέ.

Ξεκίνα δύο containers από το ίδιο image και γράψε μια σημείωση στο πρώτο. Το `sleep 3600` δίνει σε κάθε container μια κύρια διεργασία που περιμένει μία ώρα. Το `docker exec` τρέχει μια επιπλέον εντολή σε ένα container που τρέχει:

```sh
docker run --detach --name "$lab-a" --label "docker-lab=$lab" node:24.21.0-bookworm-slim sleep 3600
docker run --detach --name "$lab-b" --label "docker-lab=$lab" node:24.21.0-bookworm-slim sleep 3600
docker exec "$lab-a" sh -c 'echo private A > /tmp/note'
docker exec "$lab-b" cat /tmp/note
```

Η τελευταία εντολή αποτυγχάνει με `No such file or directory`. Αυτό ακριβώς είναι το ζητούμενο: το `b` έχει το δικό του writable layer και δεν βλέπει τη σημείωση του `a`. Τώρα κάνε restart το `a` και διάβασε ξανά τη σημείωσή του:

```sh
docker restart "$lab-a"
docker exec "$lab-a" cat /tmp/note
```

Το restart μπορεί να πάρει περίπου 10 δευτερόλεπτα. Το `docker restart` στέλνει πρώτα στην κύρια διεργασία ένα σήμα διακοπής που λέγεται SIGTERM. Το `sleep`, όταν τρέχει ως κύρια διεργασία ενός container, το αγνοεί. Έτσι το Docker περιμένει το χρονικό του όριο και μετά αναγκάζει το `sleep` να σταματήσει. Γι' αυτό και το API χειρίζεται μόνο του το SIGTERM. Μετά το restart, η σημείωση είναι ακόμα εκεί: η διακοπή και η εκκίνηση κρατούν το writable layer. Η αφαίρεση του container σβήνει το writable layer. Ένα νέο container από το ίδιο image ξεκινά χωρίς τη σημείωση.

### Bind mounts {#bind-mounts}

Ένα **mount** κάνει μια διαδρομή μέσα στο container να οδηγεί σε αποθήκευση έξω από το writable layer του container. Ένα bind mount χρησιμοποιεί έναν φάκελο που διαλέγεις εσύ στο μηχάνημα όπου τρέχει ο daemon του Docker, που σε αυτό το εργαστήριο είναι ο υπολογιστής σου. Στο `--mount "type=bind,src=$lab_share,dst=/shared"`, το `src` είναι ο φάκελος στον υπολογιστή σου (ο φάκελος `share` του εργαστηρίου) και το `dst` είναι το σημείο όπου τον βλέπουν τα προγράμματα μέσα στο container. Υπάρχει ένα σύνολο αρχείων και δύο διαδρομές προς αυτά. Τίποτα δεν αντιγράφεται πέρα δώθε.

Οι εντολές του setup βασίστηκαν ήδη σε αυτό. Το project της Angular και τα lockfiles εμφανίστηκαν στον φάκελο του εργαστηρίου σου, παρόλο που το `--rm` αφαίρεσε τα containers που τα έγραψαν. Δοκίμασέ το απευθείας. Μετά δοκίμασε την ίδια εγγραφή μέσα από ένα read-only mount:

Στο bash:

```bash
docker run --rm --user "$lab_user" --mount "type=bind,src=$lab_share,dst=/shared" \
  node:24.21.0-bookworm-slim sh -c 'echo from container > /shared/note'
cat share/note
docker run --rm --mount "type=bind,src=$lab_share,dst=/shared,readonly" \
  node:24.21.0-bookworm-slim sh -c 'echo replaced > /shared/note'
```

Στο PowerShell:

```powershell
docker run --rm --user "$lab_user" --mount "type=bind,src=$lab_share,dst=/shared" `
  node:24.21.0-bookworm-slim sh -c 'echo from container > /shared/note'
cat share/note
docker run --rm --mount "type=bind,src=$lab_share,dst=/shared,readonly" `
  node:24.21.0-bookworm-slim sh -c 'echo replaced > /shared/note'
```

Το `cat share/note` τυπώνει `from container`. Το αρχείο βρίσκεται στον υπολογιστή σου. Ζει περισσότερο από το container που το έγραψε. Η τελευταία εντολή αποτυγχάνει με `Read-only file system`, όπως αναμενόταν. Η σημείωση κρατά το κείμενό της. Ένα bind mount χωρίς `readonly` αφήνει το container να δημιουργεί, να αλλάζει και να σβήνει αρχεία σε εκείνον τον φάκελο. Γι' αυτό κάνε mount μόνο τον φάκελο που χρειάζεται πραγματικά ένα container, ποτέ τον φάκελο home σου.

Ένα mount κρύβει επίσης ό,τι είχε το image σε εκείνη τη διαδρομή. Αν έκανες mount το `share` στο `/usr/local/bin`, το container θα έβλεπε εκεί τη σημείωσή σου αντί για το πρόγραμμα `node` του image. Το image περιέχει ακόμα το `node`. Απλώς αυτό το container δεν μπορεί να το δει σε εκείνη τη διαδρομή.

### Volumes με όνομα {#named-volumes}

Η PostgreSQL αποθηκεύει γραμμές γράφοντας τα δικά της αρχεία βάσης δεδομένων. Αυτά τα αρχεία πρέπει να επιβιώνουν όταν αντικαθίσταται το container, χωρίς να διαλέγεις εσύ φάκελο για αυτά. Ένα **volume με όνομα** (named volume) είναι αποθήκευση που δημιουργεί και διαχειρίζεται το Docker κάτω από ένα όνομα. Στο `compose.yaml`, το `dbdata:/var/lib/postgresql/data` συνδέει το volume `dbdata` στη διαδρομή όπου το image της PostgreSQL 17 κρατά τα δεδομένα του. Το Compose δίνει στο πραγματικό volume όνομα από το project, οπότε ξεκινά με το όνομα του εργαστηρίου σου. Με το Docker Desktop, τα αρχεία ζουν μέσα στην εικονική μηχανή Linux του, όχι σε κάποιον φάκελο που θα άνοιγες για να τα δεις.

Η αποθήκευση ενός ονόματος ακολουθεί αυτή τη διαδρομή:

```text
Save in the browser
  -> nginx forwards PUT /api/name
  -> the API updates the row in PostgreSQL
  -> PostgreSQL writes its files under /var/lib/postgresql/data
  -> those writes go to the dbdata volume
```

Δοκίμασέ το. Αποθήκευσε ένα νέο όνομα στον browser. Μετά αφαίρεσε και τα τρία containers και το δίκτυο με το `down`. Το `down` κρατά τα volumes με όνομα, εκτός αν προσθέσεις `--volumes`:

```sh
docker compose -f compose.yaml down
docker volume ls --filter "name=$lab"
```

Τα containers έχουν φύγει. Το volume εμφανίζεται ακόμα στη λίστα. Δημιούργησε καινούργια containers:

```sh
docker compose -f compose.yaml up --detach --wait
```

Ανανέωσε τη σελίδα και το αποθηκευμένο όνομά σου είναι ακόμα εκεί. Ο κώδικας της εκκίνησης δεν μπορεί να το εξηγήσει αυτό, γιατί βάζει το `World` μόνο όταν λείπει η γραμμή. Το νέο container `db` βρήκε τα παλιά αρχεία της βάσης στο volume.

| Αποθήκευση | Διακοπή και εκκίνηση του container | Αφαίρεση του container |
| --- | --- | --- |
| Layers του image | Μένουν ίδια | Μένουν ίδια· το image είναι ακόμα εκεί |
| Writable layer του container | Μένει | Σβήνεται |
| Φάκελος με bind mount | Μένει | Μένει στον υπολογιστή σου |
| Volume με όνομα | Μένει | Μένει μέχρι να αφαιρέσεις το volume |

## Τιμές του build και τιμές της εκτέλεσης {#build-time-values-and-runtime-values}

Κάποιες τιμές καθορίζονται όταν γίνεται build ένα image. Άλλες διαβάζονται όταν ξεκινά ένα container.

Το `ARG BUILD_LABEL` στο Dockerfile του web είναι ένα **build argument**: μια τιμή που είναι διαθέσιμη μόνο όσο γίνεται build το image. Το Compose πέρασε το `first-build` μέσω του `build.args`. Ένα βήμα `RUN` το έγραψε στο `build-label.txt`, που είναι πλέον μέρος του image. Οι μεταβλητές περιβάλλοντος κάτω από το `environment` στο `compose.yaml` είναι τιμές εκτέλεσης. Το Docker τις ορίζει όταν δημιουργεί ένα container. Φτάνουν μόνο στα προγράμματα που τις διαβάζουν πράγματι.

Άλλαξε και τις τρεις τιμές στο τερματικό σου:

Στο bash:

```bash
export SERVICE_MESSAGE='Changed without a rebuild'
export BROWSER_GREETING='Howdy'
export BUILD_LABEL='changed-without-a-build'
```

Στο PowerShell:

```powershell
$env:SERVICE_MESSAGE = 'Changed without a rebuild'
$env:BROWSER_GREETING = 'Howdy'
$env:BUILD_LABEL = 'changed-without-a-build'
```

Μετά τρέξε ξανά το `up`. Το Compose βλέπει ότι άλλαξαν οι ρυθμίσεις των `api` και `web` και αντικαθιστά αυτά τα δύο containers. Δεν ξαναφτιάχνει images που υπάρχουν ήδη:

```sh
docker compose -f compose.yaml up --detach --wait
```

Έλεγξε κάθε τιμή:

- Το `http://127.0.0.1:8080/api/message` δείχνει `Changed without a rebuild`. Το API διαβάζει το `SERVICE_MESSAGE` όταν τρέχει. Το νέο του container πήρε τη νέα τιμή.
- Το `http://127.0.0.1:8080/build-label.txt` δείχνει ακόμα `first-build`. Αυτό το αρχείο γράφτηκε κατά το build. Τίποτα δεν ξαναφτιάχτηκε.
- Η σελίδα λέει ακόμα `Hello, …`, όχι `Howdy`. Αν τρέξεις `docker compose -f compose.yaml exec web printenv BROWSER_GREETING`, τυπώνει `Howdy`. Το container του nginx έχει τη μεταβλητή. Ο nginx όμως μόνο στέλνει αρχεία. Ο browser δεν βλέπει ποτέ το περιβάλλον του server. Η λέξη `Hello` είναι μεταγλωττισμένη μέσα στη JavaScript της Angular. Για να πάρει ο browser μια τιμή την ώρα της εκτέλεσης, η εφαρμογή πρέπει να τη ζητήσει με fetch, όπως ζητά το όνομα.

## Τα τρία μυστήρια, εξηγημένα {#the-three-mysteries-explained}

Κάθε μυστήριο προήλθε από το ότι δύο χωριστά πράγματα αντιμετωπίστηκαν ως ένα.

- **Το σβησμένο αρχείο έπιανε ακόμα χώρο** γιατί ένα image είναι μια στοίβα από layers, και ένα layer καταγράφει μόνο αλλαγές. Το `docker image history` έδειξε το βήμα που πρόσθεσε 4,19 MB. Το μεταγενέστερο βήμα της διαγραφής απλώς έκρυψε το αρχείο.
- **Το container σταμάτησε μόνο του** γιατί ένα container τρέχει ακριβώς όσο τρέχει η κύρια διεργασία του. Το `docker container inspect` ανέφερε `exited 0` αφού η εντολή τύπωσε τη γραμμή της. Αυτά κράτησαν τα containers τους σε λειτουργία, γιατί οι κύριες διεργασίες τους συνέχισαν να τρέχουν:
  - ο nginx
  - το API
  - το `sleep`
- **Το `localhost` σήμαινε κάτι άλλο** γιατί κάθε container έχει το δικό του setup δικτύου. Από μέσα από το `web`, το `localhost:3000` απέρριψε τη σύνδεση και το `api:3000` απάντησε. Ο browser έφτασε στην εφαρμογή μόνο μέσω της δημοσιευμένης θύρας.

Το αποθηκευμένο όνομα ακολουθεί την ίδια ιδέα. Επιβίωσε στα νέα containers γιατί ζει σε ένα volume, που έχει τη δική του διάρκεια ζωής. Έτσι, όταν το Docker σε εκπλήσσει, ρώτα με ποιο από αυτά έχεις να κάνεις:

- το image
- τη διεργασία του container
- το δίκτυο και την αποθήκευση που βλέπει το container

## Καθάρισμα {#clean-up}

Η εντολή καθαρισμού αφαιρεί τους πόρους του Docker που δημιούργησε το εργαστήριο:

- τα containers του
- το δίκτυό του
- το volume του
- τα images του

Μετά από αυτό, η εντολή καθαρισμού σβήνει τον φάκελο του εργαστηρίου. Πριν σβήσει οτιδήποτε, δείχνει όλα όσα σκοπεύει να αφαιρέσει και ελέγχει κάθε στοιχείο:

- Ο φάκελος του εργαστηρίου πρέπει να είναι αυτός που δημιούργησε το βοηθητικό script.
- Τα containers των πειραμάτων και τα ακριβή tags των images που έφτιαξε το άρθρο πρέπει να έχουν το label `docker-lab` αυτού του εργαστηρίου.
- Τα containers, το δίκτυο και το volume του project του Compose πρέπει να έχουν τα ονόματα που τους έδωσε το Compose.

Αν αποτύχει οποιοσδήποτε έλεγχος, ή αν το Docker αναφέρει σφάλμα όσο ελέγχει, η εντολή καθαρισμού σταματά πριν σβήσει οτιδήποτε και σου λέει τι να ελέγξεις. Αφαιρεί τα images με βάση το tag, οπότε ένα image που έχει και δικό σου tag το κρατά. Οι διαγραφές όμως δεν αναιρούνται. Αν το ίδιο το Docker αποτύχει στη μέση, ό,τι έχει ήδη αφαιρεθεί μένει αφαιρεμένο. Γι' αυτό διόρθωσε το σφάλμα και τρέξε ξανά την εντολή για να ολοκληρωθεί.

Στο bash:

```bash
lab_cleanup
```

Στο PowerShell:

```powershell
Remove-DockerLab
```

Αν ο καθαρισμός αρνηθεί ένα container ή ένα image που ξέρεις ότι δημιούργησες σε αυτό το εργαστήριο, για παράδειγμα ένα που δημιουργήθηκε χωρίς την επιλογή `--label`, αυτό που λείπει είναι το label. Για να το καθαρίσεις:

1. Έλεγξέ το με `docker container inspect` ή `docker image inspect` και το όνομα από το μήνυμα.
2. Αφαίρεσέ το μόνος σου με `docker container rm --force` ή `docker image rm` και αυτό το όνομα.
3. Τρέξε ξανά την εντολή καθαρισμού.

Ο καθαρισμός αφήνει επίσης ήσυχα τα images χωρίς tag. Αν ξανάκανες build με το ίδιο tag, για παράδειγμα τρέχοντας `up --build` δύο φορές, το παλιότερο image έχασε το όνομά του. Ο καθαρισμός δεν μπορεί να το αφαιρέσει με ασφάλεια ως image του εργαστηρίου. Το label δεν το αποδεικνύει, γιατί ένα image που φτιάχτηκε με `FROM` από ένα image του εργαστηρίου κληρονομεί κι αυτό το label του εργαστηρίου. Το `docker image ls --filter dangling=true` δείχνει τα images χωρίς tag. Το `docker image rm` ακολουθούμενο από ένα ID image αφαιρεί ένα που είσαι σίγουρος ότι δεν χρειάζεσαι.

Τα base images που κατέβασε το εργαστήριο μένουν, γιατί μπορεί να τα χρησιμοποιούν άλλα projects στο μηχάνημά σου. Ψάξε για αυτά στο `docker image ls`:

- `node`
- `nginx`
- `postgres`

Αφαίρεσε με `docker image rm` όσα δεν χρειάζεται τίποτα άλλο. Μένει επίσης η build cache του Docker. Το `docker builder prune` την καθαρίζει, αλλά για κάθε project στο μηχάνημά σου, όχι μόνο για αυτό το εργαστήριο.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Docker: build contexts και `.dockerignore`](https://docs.docker.com/build/concepts/context/)
- [Docker: οι εντολές του Dockerfile](https://docs.docker.com/reference/dockerfile/)
- [Docker: ακύρωση της build cache](https://docs.docker.com/build/cache/invalidation/)
- [Docker: multi-stage builds](https://docs.docker.com/build/building/multi-stage/)
- [Docker Compose: δίκτυο](https://docs.docker.com/compose/how-tos/networking/)
- [Docker Compose: σειρά εκκίνησης και ετοιμότητα](https://docs.docker.com/compose/how-tos/startup-order/)
- [Docker: bind mounts](https://docs.docker.com/engine/storage/bind-mounts/)
- [Docker: volumes](https://docs.docker.com/engine/storage/volumes/)
- [Microsoft: σχετικά με τις execution policies](https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/about_execution_policies)
