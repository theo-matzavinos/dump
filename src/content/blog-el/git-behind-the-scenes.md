---
title: "Το Git στο παρασκήνιο: αντικείμενα, snapshots και δείκτες που μετακινούνται"
description: "Φτιάξε ένα πρόχειρο repository με δύο αρχεία μιας εφαρμογής εργασιών και δες ποιες εντολές του Git αποθηκεύουν νέα snapshots και ποιες απλώς μετακινούν ονόματα: staging, branches, merge, rebase, συγχρονισμός και αναίρεση."
pubDate: "2026-10-08T10:00:00Z"
updatedDate: "2026-11-24"
tags:
  - git
  - tooling
  - fundamentals
audience:
  - frontend
  - backend
---

Κάνε αυτά τα τρία βήματα:

1. Κάνε stage ένα αρχείο.
2. Άλλαξέ το ακόμα μία φορά.
3. Τρέξε `git status`.

Το Git δείχνει τώρα το ίδιο αρχείο δύο φορές, μία με staged αλλαγές και μία με αλλαγές που δεν είναι staged. Κρατά δύο εκδοχές του αρχείου ταυτόχρονα. Μοιάζει με σφάλμα. Προκύπτει όμως κατευθείαν από τον τρόπο που το Git αποθηκεύει τη δουλειά σου. Ο ίδιος σχεδιασμός εξηγεί γιατί η δημιουργία ενός branch είναι στιγμιαία ακόμα και σε τεράστιο repository. Εξηγεί επίσης γιατί ένα rebase πάνω σε διαφορετική βάση μπορεί να δώσει νέα IDs στα commits σου, ακόμα κι όταν ο κώδικας φαίνεται ίδιος.

Το Git αποθηκεύει snapshots που δεν αλλάζουν ποτέ. Κρατά επίσης ονόματα, όπως τα branches, που δείχνουν σε αυτά τα snapshots. Σχεδόν κάθε εντολή είτε αποθηκεύει κάτι νέο είτε μετακινεί ένα όνομα. Αυτό το άρθρο φτιάχνει ένα μικροσκοπικό πρόχειρο repository με δύο αρχεία μιας εφαρμογής εργασιών και παρακολουθεί και τα δύο να συμβαίνουν, μία εντολή τη φορά.

Θα χρειαστείς το Git και ένα terminal συμβατό με Bash: Bash σε Linux ή macOS, ή Git Bash σε Windows. Τα αποτελέσματα που φαίνονται προέρχονται από το Git 2.55. Δεν υπάρχει εφαρμογή για build ούτε server για να ξεκινήσεις.

## Περιεχόμενα {#contents}

1. [Το Git και οι υπηρεσίες φιλοξενίας](#git-and-hosting-services)
2. [Φτιάξε ένα πρόχειρο repository](#create-a-throwaway-repository)
3. [Τα αντικείμενα που αποθηκεύει το Git](#the-objects-git-stores)
4. [Τα commits συνδέουν τα snapshots σε ιστορικό](#commits-link-snapshots-into-history)
5. [Το working tree, το index και το HEAD](#the-working-tree-the-index-and-head)
6. [Branches και tags](#branches-and-tags)
7. [Merge](#merging)
8. [Cherry-pick, rebase και squash](#cherry-pick-rebase-and-squash)
9. [Remotes, fetch, pull και push](#remotes-fetch-pull-and-push)
10. [Push που απορρίπτονται και κοινό ιστορικό](#rejected-pushes-and-shared-history)
11. [Αναίρεση αλλαγών](#undoing-changes)
12. [Πώς προβλέπεις τι θα κάνει μια εντολή](#predicting-what-a-command-will-do)

## Το Git και οι υπηρεσίες φιλοξενίας {#git-and-hosting-services}

Όταν αλλάζεις ένα αρχείο, αλλάζει αυτό το αρχείο στον δίσκο. Το Git μπορεί επίσης να καταγράφει εκδοχές των αρχείων που επιλέγεις στη δική του αποθήκευση. Αυτή η αποθήκευση, μαζί με το αποθηκευμένο ιστορικό και τα ονόματα που δείχνουν μέσα του, είναι ένα **repository**, ή «repo» για συντομία.

Σε ένα συνηθισμένο repository, τα αρχεία που αλλάζεις βρίσκονται δίπλα σε έναν κρυφό φάκελο `.git` που κρατά την αποθήκευση του Git. Όλα σε αυτό το άρθρο τρέχουν πάνω σε αυτόν τον φάκελο. Έτσι, όλα αυτά δουλεύουν χωρίς σύνδεση στο δίκτυο:

- η δημιουργία commits
- η ανάγνωση του ιστορικού
- η δημιουργία branches

Το GitHub και παρόμοιες υπηρεσίες φιλοξενούν repositories και προσθέτουν λειτουργίες όπως το code review και τον έλεγχο πρόσβασης. Το Git όμως δεν τις χρειάζεται. Ένα **remote** είναι απλώς ένα άλλο repository με το οποίο το δικό σου μπορεί να ανταλλάσσει δεδομένα. Μπορεί να βρίσκεται σε άλλο μηχάνημα ή σε άλλο φάκελο στο ίδιο μηχάνημα. Τα παραδείγματα με remote παρακάτω χρησιμοποιούν έναν φάκελο στο ίδιο μηχάνημα, οπότε δουλεύουν χωρίς λογαριασμό πουθενά.

## Φτιάξε ένα πρόχειρο repository {#create-a-throwaway-repository}

Τρέξε αυτά τα παραδείγματα μόνο στον νέο φάκελο που δημιουργείται παρακάτω, ποτέ σε repository με δουλειά που θέλεις να κρατήσεις. Τα επόμενα βήματα πετάνε αλλαγές και ξαναγράφουν branches επίτηδες.

Τρέξε τα blocks του shell με τη σειρά, στο ίδιο terminal. Μερικά υποτίθεται ότι αποτυγχάνουν. Αυτά είναι σημειωμένα ως **Αναμενόμενη αποτυχία**, οπότε συνέχισε με το επόμενο block. Αν οτιδήποτε άλλο βγάλει σφάλμα, σταμάτα και έλεγξε τι πήγε στραβά. Τα blocks που φαίνονται ως απλό κείμενο είναι διαγράμματα ή περιεχόμενο του editor, όχι εντολές.

Κάθε μήνυμα commit ξεκινά με ένα γράμμα, όπως `A: Start task app`, ώστε να το αντιστοιχίζεις με τα διαγράμματα.

```bash
sandbox=$(mktemp -d "${TMPDIR:-/tmp}/git-scenes.XXXXXX")
cd "$sandbox"
export GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL=/dev/null
export GIT_CEILING_DIRECTORIES="$sandbox"
export GIT_AUTHOR_NAME="Git Example"
export GIT_AUTHOR_EMAIL="git-example@example.invalid"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME"
export GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"

git init --template= -b main task-app
cd task-app
git config gc.auto 0
git config maintenance.auto false

cat > tasks.txt <<'EOF'
Read Git
EOF
cat > app.js <<'EOF'
const heading = "Tasks";
EOF

git add tasks.txt app.js
git commit -m "A: Start task app"
git tag start
pwd
git status --short
```

Οι δύο πρώτες γραμμές κάνουν τρία πράγματα:

1. Δημιουργούν έναν νέο άδειο φάκελο με μοναδικό όνομα.
2. Θυμούνται τη διαδρομή του στη μεταβλητή `sandbox`.
3. Μπαίνουν μέσα του.

Οι γραμμές `export` κάνουν αυτό το ένα terminal να αγνοεί τις προσωπικές σου ρυθμίσεις του Git και να χρησιμοποιεί ένα επινοημένο όνομα και email για τα commits. Έτσι το πείραμα δεν μπορεί να αγγίξει τις πραγματικές σου ρυθμίσεις. Κλείσε το terminal όταν τελειώσεις, και αυτές οι ρυθμίσεις εξαφανίζονται.

Το `git init` δημιουργεί το repository. Το `--template=` παραλείπει την αντιγραφή των αρχικών αρχείων του Git, όπως τα δείγματα hook scripts. Οι δύο γραμμές `git config` απενεργοποιούν τον αυτόματο καθαρισμό του Git, ώστε τίποτα να μη συμμαζευτεί στη μέση του πειράματος.

Οι γραμμές ανάμεσα σε κάθε `<<'EOF'` και `EOF` είναι το περιεχόμενο του αρχείου, αυτούσιο. Το `>` γράφει ένα αρχείο και αντικαθιστά ό,τι υπήρχε. Το `>>`, που χρησιμοποιείται αργότερα, προσθέτει στο τέλος του.

Το `git add` αντιγράφει το τρέχον περιεχόμενο κάθε αρχείου στο **index**, τη λίστα του Git με όσα θα μπουν στο επόμενο commit. Ένα αρχείο που υπάρχει στο index είναι **tracked**. Ένα αρχείο που υπάρχει μόνο στον δίσκο και δεν προστέθηκε ποτέ είναι untracked. Το Git το αφήνει έξω από τα commits. Μετά, το `git commit` αποθηκεύει ό,τι κρατά το index. Το `-m` δίνει το μήνυμα χωρίς να ανοίξει editor.

Το `git tag start` δίνει σε αυτό το πρώτο commit ένα όνομα που μένει στη θέση του, ώστε τα επόμενα παραδείγματα να ξεκινούν από εκεί. Το άδειο αποτέλεσμα του `git status --short` σημαίνει ότι αυτά τα τρία συμφωνούν:

- το index
- τα αρχεία στον δίσκο
- το commit

Το άδειο αποτέλεσμα σημαίνει επίσης ότι δεν υπάρχει untracked αρχείο να αναφερθεί.

## Τα αντικείμενα που αποθηκεύει το Git {#the-objects-git-stores}

Το Git κρατά τα πάντα ως **αντικείμενα** (objects). Υπάρχουν τέσσερα είδη:

| Αντικείμενο   | Τι καταγράφει                                                                   |
| ------------- | ------------------------------------------------------------------------------- |
| Blob          | Το περιεχόμενο ενός αρχείου, χωρίς το όνομά του                                 |
| Tree          | Μια λίστα φακέλου: ονόματα, modes αρχείων και τα IDs των blobs ή των θυγατρικών trees |
| Commit        | Το ID ενός root tree, τα IDs των γονικών commits, τον author, τον committer και το μήνυμα |
| Annotated tag | Το ID ενός αντικειμένου-στόχου, ένα όνομα tag, τον tagger, ένα μήνυμα και προαιρετικά μια υπογραφή |

Ο author είναι αυτός που έγραψε αρχικά μια αλλαγή. Ο committer είναι αυτός που κατέγραψε αυτό το commit. Για τον καθένα, το commit κρατά:

- ένα όνομα
- ένα email
- μια χρονοσφραγίδα

Αυτά είναι **μεταδεδομένα** (metadata): πληροφορίες για το commit και όχι περιεχόμενο αρχείων. Το **root tree** ενός commit περιγράφει τον φάκελο κορυφής του snapshot του. Οι υποφάκελοι εμφανίζονται μέσα του ως θυγατρικά trees.

Κάθε αντικείμενο έχει ένα **object ID**. Το Git το υπολογίζει περνώντας αυτά από μια συνάρτηση hash:

- τον τύπο του αντικειμένου
- το μέγεθός του
- το περιεχόμενό του

Μια συνάρτηση hash είναι ένας υπολογισμός που μετατρέπει οποιαδήποτε bytes σε ένα αποτύπωμα σταθερού μήκους. Η αποθήκευση αντικειμένων κάτω από τέτοια IDs λέγεται **content-addressed storage**. Το Git βρίσκει τα αντικείμενα από ένα ID που φτιάχνεται από τα δεδομένα τους, και όχι από έναν αριθμό έκδοσης.

Από αυτό προκύπτουν δύο πράγματα. Το ίδιο περιεχόμενο παίρνει πάντα το ίδιο ID, οπότε ένα αρχείο που δεν αλλάζει αποθηκεύεται μία φορά και ξαναχρησιμοποιείται από κάθε snapshot που το περιέχει. Και οποιαδήποτε αλλαγή βγάζει διαφορετικό ID, είτε αλλάζει:

- ένα αρχείο
- μια εγγραφή ενός tree
- ένας γονέας
- ένα μήνυμα

Έτσι το Git δεν επεξεργάζεται ποτέ ένα υπάρχον αντικείμενο. Γράφει ένα νέο. Τα IDs σου δεν θα ταιριάζουν με κανενός άλλου, γιατί τα commits περιέχουν τις δικές σου χρονοσφραγίδες. Γι' αυτό τα παραδείγματα ζητούν πάντα από το Git να βρει ονόματα, αντί να επικολλούν IDs.

### Επιθεώρησε τα αντικείμενα {#inspect-the-objects}

```bash
git cat-file -t HEAD
git cat-file -p HEAD
git cat-file -p 'HEAD^{tree}'
git cat-file -t HEAD:tasks.txt
git cat-file -p HEAD:tasks.txt
```

Το `HEAD` σημαίνει «το commit στο οποίο βρίσκεσαι αυτή τη στιγμή». Θα δεις αργότερα ότι συνήθως δείχνει σε ένα όνομα branch, που με τη σειρά του δείχνει σε ένα commit. Το `-t` τυπώνει τον τύπο ενός αντικειμένου. Το `-p` τυπώνει το περιεχόμενό του σε αναγνώσιμη μορφή. Το `HEAD^{tree}` ζητά το root tree εκείνου του commit. Το `HEAD:tasks.txt` ζητά το αντικείμενο που είναι αποθηκευμένο σε εκείνη τη διαδρομή μέσα στο snapshot του.

Διάβασε το αποτέλεσμα από έξω προς τα μέσα:

1. Το commit A έχει:
   - μια γραμμή `tree`
   - γραμμές `author` και `committer`
   - το μήνυμα

   Είναι το πρώτο commit, οπότε δεν έχει γραμμή `parent`.
2. Το tree δείχνει τα `app.js` και `tasks.txt`, το καθένα με:
   - ένα mode, όπου το `100644` σημαίνει ένα συνηθισμένο αρχείο που δεν είναι εκτελέσιμο
   - τη λέξη `blob`
   - ένα object ID
3. Το blob περιέχει το `Read Git` και μια αλλαγή γραμμής. Το όνομα `tasks.txt` δεν είναι μέσα του. Αυτό το όνομα το έδωσε το tree.

```text
commit A --> root tree T
             |-- app.js    --> blob J: const heading = "Tasks";
             `-- tasks.txt --> blob K: Read Git
```

Ένα snapshot καλύπτει μόνο τα tracked αρχεία. Το Git καταγράφει αν κάθε αρχείο είναι εκτελέσιμο. Δεν αποθηκεύει όμως:

- ιδιοκτήτες
- δικαιώματα πέρα από αυτό
- χρονοσφραγίδες αρχείων

Αν ακολουθήσεις τη διαδρομή commit → tree → blob, παίρνεις τα αρχεία όπως ήταν. Αυτό δεν σημαίνει ότι κάθε commit αποθηκεύει ολόκληρο αντίγραφο κάθε αρχείου στον δίσκο. Το Git ξαναχρησιμοποιεί τα αντικείμενα που δεν άλλαξαν και συμπιέζει τα υπόλοιπα σε [packfiles](https://git-scm.com/docs/gitformat-pack), οπότε 100 commits δεν πιάνουν χώρο για 100 αντίγραφα.

## Τα commits συνδέουν τα snapshots σε ιστορικό {#commits-link-snapshots-into-history}

Ένα κανονικό commit δείχνει στο commit πριν από αυτό, τον **γονέα** του (parent). Ένα merge commit μπορεί να έχει πολλούς γονείς. Αν ακολουθήσεις τους συνδέσμους προς τους γονείς από commit σε commit, παίρνεις τον γράφο του ιστορικού.

Οι σύνδεσμοι δείχνουν μόνο προς τα πίσω, προς παλιότερα commits, και δεν κάνουν ποτέ κύκλο. Ένας τέτοιος γράφος λέγεται **κατευθυνόμενος άκυκλος γράφος** (directed acyclic graph), ή DAG. Η καταγωγή προκύπτει από αυτούς τους συνδέσμους προς τους γονείς, όχι από τις χρονοσφραγίδες των commits.

Δύο διαφορετικά commits μπορούν να δείχνουν ακριβώς στο ίδιο root tree. Αυτό το block καταγράφει επίτηδες ένα δεύτερο commit χωρίς να αλλάξει κανένα αρχείο:

```bash
git commit --allow-empty -m "B: Record a checkpoint"
git rev-parse 'start^{tree}' 'HEAD^{tree}'
git rev-parse start HEAD
git cat-file -p HEAD
```

Το `rev-parse` μετατρέπει ονόματα σε object IDs. Το `--allow-empty` επιτρέπει ένα commit χωρίς αλλαγές. Τα δύο IDs των trees είναι ίσα. Τα IDs των commits όμως διαφέρουν: το B έχει διαφορετικό μήνυμα και καταγράφει το A ως γονέα του.

```text
A -- B  (main)
|    |
T    T  (same root tree)
```

Άρα το «τα αρχεία φαίνονται ίδια» δεν σημαίνει «αυτά είναι τα ίδια commits». Κράτα το στο μυαλό σου για το rebase αργότερα.

## Το working tree, το index και το HEAD {#the-working-tree-the-index-and-head}

Όταν ετοιμάζεις μια αλλαγή, το Git κρατά ξεχωριστά τρεις εκδοχές των αρχείων σου:

- **Working tree:** τα αρχεία στον δίσκο που αλλάζεις.
- **Index**, που λέγεται και **staging area:** η λίστα με τα περιεχόμενα αρχείων που θα μπουν στο επόμενο commit.
- **Commit του HEAD:** το snapshot που έκανες commit ή checkout τελευταίο.

Το `git add` αντιγράφει στο index το περιεχόμενο ενός αρχείου εκείνη τη στιγμή. Αν αλλάξεις το αρχείο μετά, το index δεν ενημερώνεται. Αυτό ακριβώς συνέβη στο αρχείο της αρχής που εμφανίστηκε δύο φορές. Αυτό το block κάνει stage μία εκδοχή του `tasks.txt` και μετά το αλλάζει ξανά:

```bash
printf 'Read Git\nTry staging\n' > tasks.txt
git add tasks.txt
printf 'Read Git\nTry staging\nNot staged yet\n' > tasks.txt

git status --short
git diff -- tasks.txt
git diff --cached -- tasks.txt
git ls-files --stage
git cat-file -p :tasks.txt
```

Το `git status --short` δείχνει `MM tasks.txt`. Το πρώτο `M` λέει ότι το index διαφέρει από το HEAD. Το δεύτερο λέει ότι το working tree διαφέρει από το index.

Τα δύο diffs απαντούν σε διαφορετικές ερωτήσεις:

| Σύγκριση             | Εντολή              | Αλλαγή που φαίνεται εδώ    |
| -------------------- | ------------------- | -------------------------- |
| Index → working tree | `git diff`          | Προσθέτει το `Not staged yet` |
| HEAD → index         | `git diff --cached` | Προσθέτει το `Try staging`    |

Το `--` χωρίζει τις επιλογές από τις διαδρομές αρχείων. Το `ls-files --stage` δείχνει τις εγγραφές του index. Το `:tasks.txt` επιλέγει το blob που κρατά το index για εκείνη τη διαδρομή, το οποίο τελειώνει στο `Try staging`.

```text
HEAD:          Read Git
Index:         Read Git / Try staging
Working tree:  Read Git / Try staging / Not staged yet
```

Τώρα κάνε commit μόνο όσα είναι staged και μετά πέτα την αλλαγή που περίσσεψε:

```bash
git commit -m "C: Add staging exercise"
git cat-file -p HEAD:tasks.txt
git diff -- tasks.txt
git restore -- tasks.txt
git status --short
```

Το commit C καταγράφει το index, οπότε το `Not staged yet` μένει unstaged αλλαγή και μετά. Το `git restore -- tasks.txt` αντιγράφει την εκδοχή του index πάνω στο αρχείο εργασίας. Έτσι πετά εκείνη τη γραμμή χωρίς να δημιουργήσει commit. Το repository είναι πάλι καθαρό. (Το `git commit -a` και παρόμοιες συντομεύσεις κάνουν stage τα αρχεία για σένα. Αυτά τα παραδείγματα τις αποφεύγουν, ώστε οι τρεις εκδοχές να μένουν ορατές. Δες το [git-add](https://git-scm.com/docs/git-add).)

## Branches και tags {#branches-and-tags}

Ένα branch είναι ένα όνομα που δείχνει σε ένα commit, την **κορυφή** του (tip). Η δημιουργία ενός branch δεν αντιγράφει αρχεία ούτε ιστορικό. Απλώς γράφει ένα νέο όνομα για ένα υπάρχον commit. Γι' αυτό η δημιουργία ενός branch είναι στιγμιαία σε repository κάθε μεγέθους. Όταν κάνεις commit ενώ βρίσκεσαι σε ένα branch, το Git μετακινεί το όνομα αυτού του branch στο νέο commit.

Αυτά τα ονόματα είναι **αναφορές** (references), ή **refs**. Το πλήρες όνομα του τοπικού branch `main` είναι `refs/heads/main`. Το `HEAD` συνήθως δείχνει σε ένα όνομα branch. Το όνομα του branch δείχνει σε ένα commit.

Αυτό το block δημιουργεί ονόματα χωρίς να αλλάξει αρχεία ή branch:

```bash
git branch experiment
git tag checkpoint
git tag -a v0-demo -m "Demonstration snapshot"
git symbolic-ref HEAD
git rev-parse main experiment checkpoint
git cat-file -t checkpoint
git cat-file -t v0-demo
git cat-file -p v0-demo
```

Και τα τρία αυτά ονόματα αντιστοιχούν στο C:

- `main`
- `experiment`
- `checkpoint`

Το `git branch experiment` δεν σε μετέφερε στο νέο branch. Το `symbolic-ref HEAD` τυπώνει `refs/heads/main`.

Το lightweight tag `checkpoint` δείχνει κατευθείαν στο commit. Το annotated tag `v0-demo` δείχνει σε ένα ξεχωριστό αντικείμενο tag, που δείχνει στο commit και κουβαλά το μήνυμα. Τα tags είναι φτιαγμένα για να μένουν στη θέση τους: όταν κάνεις commit, το branch σου προχωρά, αλλά τα tags μένουν στο παλιό commit. Μπορείς να μετακινήσεις ένα tag με το ζόρι. Αυτό όμως είναι σπάνιο. Ένα tag που μετακινήθηκε μπερδεύει όποιον το έχει ήδη κάνει fetch. Δες το [git-tag](https://git-scm.com/docs/git-tag).

```text
HEAD --> main ----------> commit C --> tree
         experiment ----> commit C
         checkpoint ----> commit C
         v0-demo --> tag object -----> commit C
```

### Detached HEAD {#detached-head}

Μπορείς να κάνεις checkout ένα commit χωρίς να διαλέξεις branch. Τότε το `HEAD` δείχνει κατευθείαν σε ένα commit, κάτι που το Git ονομάζει **detached HEAD**. Μπορείς ακόμα να κάνεις commit. Όταν το κάνεις όμως, προχωρά μόνο το `HEAD`. Κανένα branch δεν το ακολουθεί.

```bash
git switch --detach start
git commit --allow-empty -m "D: Detached experiment"
detached_commit=$(git rev-parse HEAD)
git branch detached-work
git switch main
```

Το `git branch detached-work` δίνει όνομα στο commit D πριν το αφήσεις. Χωρίς όνομα, το D εξακολουθεί να είναι αποθηκευμένο. Τίποτα όμως από όσα κοιτάς συνήθως δεν οδηγεί πια σε αυτό. Η μεταβλητή του shell `detached_commit` κρατά το ID του D, ώστε η [ενότητα για την αναίρεση](#undoing-changes) να μπορεί να σβήσει το όνομα και να ξαναβρεί το D.

## Merge {#merging}

Όλα τα επόμενα παραδείγματα ξεκινούν νέα branches από το tag `start`, ώστε το ιστορικό του `main` παραπάνω να μείνει όπως είναι. Από εδώ και πέρα εμφανίζονται πολλά ονόματα. Αν χάσεις κάποιο, γύρνα σε αυτόν τον πίνακα, που δείχνει σε ποιο commit δείχνει κάθε branch ή tag:

| Branch               | Δείχνει στο | Τι κρατά                                                        |
| -------------------- | ----------- | --------------------------------------------------------------- |
| `start` (tag)        | A           | Το πρώτο snapshot                                               |
| `ff-main`            | F           | Μετακινήθηκε μπροστά στο commit του `ff-feature`                |
| `ff-feature`         | F           | Μια αλλαγή στην επικεφαλίδα                                     |
| `feature`            | Q, μετά Q′  | Δύο commits στη λίστα εργασιών, πρώτα P και μετά Q              |
| `feature-original`   | Q           | Η κορυφή του feature πριν από το rebase, κρατημένη για σύγκριση |
| `heading`            | R           | Μια διαφορετική αλλαγή στην επικεφαλίδα, μόνη της               |
| `integration`        | M           | Το merge των `feature` και `heading`                            |
| `conflict-main`      | H, μετά MC  | Μια αναδιατύπωση της πρώτης εργασίας και μετά η επίλυση του conflict |
| `conflict-target`    | H           | Η ίδια αναδιατύπωση, κρατημένη για το conflict του rebase       |
| `conflict-feature`   | I           | Μια διαφορετική αναδιατύπωση της ίδιας γραμμής                  |
| `picked`             | P′          | Μόνο η αλλαγή του P, αντιγραμμένη πάνω στο R                    |
| `replay-conflict`    | I           | Ένα αντίγραφο του `conflict-feature` για ένα rebase που εγκαταλείπεται |
| `squashed`           | S           | Τα P και Q ενωμένα σε ένα commit                                |
| `squash-integration` | SM          | Το αποτέλεσμα του feature προστέθηκε πάνω στο R ως ένα commit   |

### Fast-forward {#fast-forward}

```bash
git switch -c ff-main start
git switch -c ff-feature
printf 'const heading = "Task list";\n' > app.js
git add app.js
git commit -m "F: Clarify heading"
git switch ff-main
git merge --ff-only ff-feature
git log --graph --oneline --decorate -3
```

Πριν από το merge, το `ff-main` δείχνει στο A. Το A είναι ο γονέας του F. Το `ff-main` δεν έχει δικά του commits μετά το A, οπότε το merge απλώς μετακινεί το `ff-main` μπροστά στο F και ενημερώνει το index και τα αρχεία εργασίας. Δεν δημιουργείται νέο commit. Αυτή η μετακίνηση ενός branch προς τα μπροστά λέγεται **fast-forward**.

```text
Before: A (ff-main) -- F (ff-feature)
After:  A ----------- F (ff-main, ff-feature)
```

Το `--ff-only` λέει στο Git να κάνει fast-forward ή να αρνηθεί. Στο `git log`:

- Το `--graph` σχεδιάζει τους συνδέσμους προς τους γονείς.
- Το `--oneline` συντομεύει κάθε εγγραφή.
- Το `--decorate` δείχνει ποια ονόματα δείχνουν πού.

### Δύο branches που άλλαξαν και τα δύο {#two-branches-that-both-changed}

Τώρα και τα δύο branches παίρνουν τις δικές τους αλλαγές μετά το A. Το branch των εργασιών προσθέτει το P και μετά το Q. Το branch της επικεφαλίδας προσθέτει το R. Το συνδυασμένο αποτέλεσμα θα είναι το M.

```bash
git switch -c feature start
printf 'Read Git\nMark a task done\n' > tasks.txt
git add tasks.txt
git commit -m "P: Add completion task"
printf 'Review history\n' >> tasks.txt
git add tasks.txt
git commit -m "Q: Add review task"
git branch feature-original

git switch -c integration start
printf 'const heading = "Task list";\n' > app.js
git add app.js
git commit -m "R: Use clearer heading"
git branch heading

git merge-base integration feature
git diff start heading -- app.js tasks.txt
git diff start feature-original -- app.js tasks.txt
git merge -m "M: Merge task list and heading" feature
git cat-file -p HEAD
git cat-file -p HEAD:tasks.txt
git cat-file -p HEAD:app.js
```

Τα `feature-original` και `heading` είναι επιπλέον ονόματα. Κρατούν τα Q και R εύκολα προσβάσιμα αφού τα `feature` και `integration` προχωρήσουν.

Λίγο πριν από το merge, το Git συγκρίνει τρία snapshots:

| Snapshot                      | Όνομα                                         | `app.js`                       | `tasks.txt`                                              |
| ----------------------------- | --------------------------------------------- | ------------------------------ | -------------------------------------------------------- |
| A, το κοινό σημείο εκκίνησης  | `start`                                       | `const heading = "Tasks";`     | `Read Git`                                               |
| R, η κορυφή του τρέχοντος branch | `heading` (και `integration` πριν από το merge) | `const heading = "Task list";` | `Read Git`                                               |
| Q, η κορυφή του άλλου branch  | `feature-original` (και `feature`)            | `const heading = "Tasks";`     | `Read Git`<br />`Mark a task done`<br />`Review history` |

Το πρώτο `git diff` συγκρίνει το A με το R: αλλάζει μόνο το `app.js`. Το δεύτερο συγκρίνει το A με το Q: αλλάζει μόνο το `tasks.txt`, που κερδίζει δύο γραμμές. Το snapshot του Q περιέχει ήδη τη γραμμή του P, γιατί το Q χτίστηκε πάνω στο P.

Το Git συνδυάζει αυτές τις καταστάσεις των αρχείων βήμα βήμα:

1. Για το `app.js`, το Q ταιριάζει με το A και το R το άλλαξε, οπότε το αποτέλεσμα παίρνει το `const heading = "Task list";` του R.
2. Για το `tasks.txt`, το R ταιριάζει με το A και το Q το άλλαξε, οπότε το αποτέλεσμα παίρνει τη λίστα τριών γραμμών του Q.
3. Το Git ολοκληρώνει το merge:
   - Αποθηκεύει αυτά τα δύο αρχεία ως root tree του M.
   - Ενημερώνει το index και τα αρχεία εργασίας ώστε να ταιριάζουν.
   - Μετακινεί το `integration` στο M.

Το κοινό σημείο εκκίνησης είναι το **merge base**. Το `git merge-base` τυπώνει το ID του A. Εδώ κάθε αρχείο άλλαξε μόνο από τη μία πλευρά, οπότε το Git τα συνδύασε αυτόματα. Και οι αλλαγές σε διαφορετικά σημεία του ίδιου αρχείου συνήθως συνδυάζονται χωρίς πρόβλημα.

Το M έχει δύο γονείς, πρώτα το R και δεύτερο το Q. Το `cat-file` τους δείχνει με αυτή τη σειρά. Το A ήταν μόνο το σημείο σύγκρισης. Είναι ήδη πρόγονος και των δύο.

```text
A --> P --> Q (feature, feature-original)
|           |
v           v
R --------> M (integration)
(heading)
```

Αυτό είναι ένα **three-way merge**: μία βάση, το A, και δύο κορυφές, τα R και Q. Το Git δεν ξαναπαίζει το P και μετά το Q πάνω στο R. Συγκρίνει τα τελικά snapshots. Τα αρχικά P και Q μένουν στο ιστορικό μέσω του δεύτερου γονέα του M. Δες το [git-merge: merge με νέο commit](https://git-scm.com/docs/git-merge#_true_merge).

### Conflicts στο merge {#merge-conflicts}

Αυτή τη φορά και τα δύο branches αντικαθιστούν τη γραμμή `Read Git` του A, το καθένα με διαφορετικό τρόπο, οπότε το Git δεν μπορεί να διαλέξει για σένα.

```bash
git switch -c conflict-main start
printf 'Read Git carefully\n' > tasks.txt
git add tasks.txt
git commit -m "H: Emphasize careful reading"
git branch conflict-target

git switch -c conflict-feature start
printf 'Read Git objects\n' > tasks.txt
git add tasks.txt
git commit -m "I: Focus on objects"
git switch conflict-main
```

**Αναμενόμενη αποτυχία:** ένα conflict περιεχομένου στο `tasks.txt`.

```bash
git merge conflict-feature
```

Το Git σταματά χωρίς να φτιάξει merge commit. Το `conflict-main` δείχνει ακόμα στο H και το `conflict-feature` στο I. Δες τι υπάρχει τώρα στο αρχείο και στο index:

```bash
cat tasks.txt
git status --short
git ls-files --unmerged
git show :1:tasks.txt
git show :2:tasks.txt
git show :3:tasks.txt
```

Το αρχείο εργασίας περιέχει conflict markers:

```text
<<<<<<< HEAD
Read Git carefully
=======
Read Git objects
>>>>>>> conflict-feature
```

Το κομμάτι ανάμεσα στο `<<<<<<< HEAD` και το `=======` είναι η εκδοχή του τρέχοντος branch σου. Το κομμάτι μετά το `=======` και πριν από το `>>>>>>> conflict-feature` είναι η εκδοχή του αρχείου στο branch που κάνεις merge. Το `git status --short` δείχνει `UU`: unmerged και από τις δύο πλευρές.

Στο μεταξύ, το index κρατά τρεις αριθμημένες εκδοχές του αρχείου αντί για τη συνηθισμένη μία εγγραφή (που είναι το stage 0):

- Το stage 1 είναι το merge base, το A: `Read Git`.
- Το stage 2 είναι το **«ours»**, η εκδοχή του αρχείου στο branch όπου βρίσκεσαι: το `Read Git carefully` του H.
- Το stage 3 είναι το **«theirs»**, η εκδοχή του αρχείου στο branch που κάνεις merge: το `Read Git objects` του I.

Εντολές όπως το `git checkout --ours` και το `git checkout --theirs` χρησιμοποιούν αυτά τα ονόματα. Για να λύσεις το conflict:

1. Γράψε το αποτέλεσμα που θέλεις πραγματικά.
2. Κάνε stage το αρχείο με το περιεχόμενο που διάλεξες.
3. Κάνε commit.

Αυτό το block κάνει και τα τρία:

```bash
printf 'Read Git objects carefully\n' > tasks.txt
git add tasks.txt
git commit -m "MC: Combine reading instructions"
git cat-file -p HEAD
```

Το `git add` αντικαθιστά τις τρεις αριθμημένες εγγραφές με το περιεχόμενο που διάλεξες. Το commit καταγράφει το MC με γονείς τα H και I. Το Git ξέρει μόνο ότι σημείωσες το αρχείο ως λυμένο. Το αν το συνδυασμένο αποτέλεσμα δουλεύει πραγματικά το ελέγχεις εσύ, τρέχοντας την εφαρμογή ή τα tests της.

## Cherry-pick, rebase και squash {#cherry-pick-rebase-and-squash}

Ένα merge κρατά και τα δύο ιστορικά συνδεδεμένα μέσω των συνδέσμων προς τους γονείς. Οι εντολές αυτής της ενότητας ξαναχρησιμοποιούν αλλαγές αλλά καταγράφουν διαφορετικούς γονείς, οπότε βγάζουν νέα commits.

### Cherry-pick {#cherry-pick}

Ένα commit αποθηκεύει ένα snapshot. Αν όμως το συγκρίνεις με τον γονέα του, παίρνεις την αλλαγή που έφερε. Ένα **cherry-pick** παίρνει αυτή την αλλαγή και την εφαρμόζει πάνω στο commit στο οποίο βρίσκεσαι.

```bash
git switch -c picked heading
git cherry-pick feature-original~1
git rev-parse 'feature-original~1' HEAD
git cat-file -p HEAD
git cat-file -p HEAD:tasks.txt
git cat-file -p HEAD:app.js
```

Το `~1` σημαίνει «έναν γονέα πίσω», οπότε το `feature-original~1` είναι το P. Το cherry-pick δημιουργεί ένα νέο commit με γονέα το R. Στο snapshot του θα δεις την πιο σαφή επικεφαλίδα του R και τη γραμμή `Mark a task done` από το P. Η γραμμή `Review history` από το Q λείπει.

Το αρχικό P μένει ανέγγιχτο. Το νέο commit παίρνει διαφορετικό ID, γιατί ο γονέας του και το tree του διαφέρουν. Τα διαγράμματα ονομάζουν το νέο commit P′ (P τονούμενο). Το μήνυμά του ξεκινά ακόμα με `P:`, γιατί το cherry-pick κρατά το αρχικό μήνυμα. Δες το [git-cherry-pick](https://git-scm.com/docs/git-cherry-pick).

### Rebase {#rebase}

Ένα **rebase** κάνει το ίδιο για μια σειρά από commits και μετά μετακινεί το branch. Το rebase του `feature` πάνω στο `heading` γίνεται σε τρία βήματα:

1. Εφαρμόζει την αλλαγή του P μετά το R.
2. Εφαρμόζει την αλλαγή του Q μετά από αυτό.
3. Μετακινεί το `feature` στο τελευταίο νέο commit.

```bash
git switch feature
git rebase heading
git rev-parse feature-original feature
git log --graph --oneline --decorate feature feature-original heading
git cat-file -p HEAD
git cat-file -p HEAD:tasks.txt
git cat-file -p HEAD:app.js
```

```text
Before:
A --> P --> Q (feature, feature-original)
|
v
R (heading)

After:
A --> P --> Q (feature-original)
|
v
R (heading) --> P′ --> Q′ (feature)
```

Το P′ έχει γονέα το R και το Q′ έχει γονέα το P′, οπότε και τα δύο παίρνουν νέα IDs. Τα μηνύματά τους μένουν ίδια. Αν επικολλήσεις αυτά τα blocks γρήγορα, το P′ μπορεί να έχει το ίδιο ID με το προηγούμενο cherry-pick. Σε αυτή την περίπτωση, οι δύο λειτουργίες έβγαλαν ακριβώς τα ίδια δεδομένα commit, μαζί και τη χρονοσφραγίδα. Γι' αυτό το log δείχνει το P′ και ως `picked`. Το τελικό snapshot έχει και τις δύο αλλαγές στις εργασίες και την αλλαγή στην επικεφαλίδα. Τα P και Q υπάρχουν ακόμα, χωρίς αλλαγές. Το `feature-original` τα κρατά ορατά. Αυτό είναι το τρίτο αίνιγμα της αρχής. Ένα rebase δίνει στα commits νέα IDs, γιατί γράφει νέα commits με νέους γονείς. Τα παλιά μένουν εκεί που ήταν. (Αν η αλλαγή ενός commit υπάρχει ήδη στη νέα βάση, το rebase το παραλείπει αντί να το αντιγράψει. Δες το [git-rebase](https://git-scm.com/docs/git-rebase).)

Και ένα rebase μπορεί να βγάλει conflict. Μια αλλαγή που είχε νόημα μετά το A μπορεί να μην εφαρμόζεται μετά από ένα άλλο commit που ξανάγραψε την ίδια γραμμή. Αυτό το block φτιάχνει ένα πρόχειρο αντίγραφο του branch με το conflict:

```bash
git switch -c replay-conflict conflict-feature
```

**Αναμενόμενη αποτυχία:** το I ξαναπαίζεται πάνω στο H, που ξανάγραψε την ίδια γραμμή.

```bash
git rebase conflict-target
```

Το Git σταματά στη μέση, με το ίδιο είδος markers στο `tasks.txt`. Αυτή τη φορά, κοίτα ποια πλευρά είναι ποια:

```bash
git show :2:tasks.txt
git show :3:tasks.txt
git status --short
git rebase --abort
git rev-parse replay-conflict conflict-feature
git status --short
```

Το stage 2, το «ours», είναι τώρα το `Read Git carefully` του H. Το stage 3, το «theirs», είναι το `Read Git objects` του I. Σε ένα rebase, τα ours και theirs αντιστρέφονται σε σχέση με ένα merge. Το «ours» είναι η εκδοχή από το branch που διάλεξες ως νέα βάση του rebase. Το «theirs» είναι η εκδοχή από το δικό σου commit που εφαρμόζει εκείνη τη στιγμή το Git. Τα ονόματα αντιστρέφονται, γιατί το Git πρώτα κάνει checkout τη νέα βάση και μετά εφαρμόζει τα commits σου πάνω της, ένα ένα.

Για να ολοκληρώσεις ένα πραγματικό rebase, θα έκανες τα εξής:

1. Θα άλλαζες το αρχείο και θα το αποθήκευες.
2. Θα έκανες `git add` το αρχείο.
3. Θα έτρεχες `git rebase --continue`.

Εδώ, το `git rebase --abort` επαναφέρει το branch ακριβώς εκεί που ήταν. Γι' αυτό τα δύο IDs που τυπώνονται μετά είναι ίσα και το status είναι καθαρό.

### Squash {#squash}

Το **squash** ενώνει πολλά commits σε ένα. Αντί για το P και μετά το Q, ένα branch μπορεί να έχει ένα μόνο commit S. Το snapshot του S περιέχει και τις δύο αλλαγές, και ο γονέας του είναι το A.

```bash
git switch -c squashed feature-original
git reset --soft start
git commit -m "S: Add task checklist"
git rev-parse 'feature-original^{tree}' 'squashed^{tree}'
git cat-file -p HEAD
```

Το `git reset --soft start` μετακινεί το branch `squashed` πίσω στο A, αλλά αφήνει το snapshot του Q στο index. Το commit αυτού του index καταγράφει το S, με μοναδικό γονέα το A. Τα δύο IDs των trees ταιριάζουν. Το S όμως είναι νέο commit, ούτε το P ούτε το Q.

```text
A --> P --> Q (feature-original)
|
v
S (squashed)
```

Από το `squashed`, το ιστορικό δεν δείχνει πια τα P και Q ως ξεχωριστά βήματα. Βρίσκονται όμως ακόμα στο repository, γιατί το `feature-original` δείχνει σε αυτά.

Ο πιο συνηθισμένος τρόπος για squash είναι ένα interactive rebase. Σε ένα branch με τα P και Q μετά το `start`, το `git rebase -i start` ανοίγει μια λίστα με commits στον editor σου. Άφησε την πρώτη γραμμή ως `pick` και άλλαξε τη δεύτερη σε `squash`, για να ενώσεις το Q μέσα στο P. Μετά το Git ζητά το συνδυασμένο μήνυμα. Το `fixup` ενώνει κι αυτό το commit, αλλά πετά το μήνυμά του. Η λίστα μοιάζει με αυτή, με τα πραγματικά IDs που σου δείχνει το Git:

```text
pick <ID-of-P> P: Add completion task
squash <ID-of-Q> Q: Add review task
```

Το **squash merge** είναι κάτι διαφορετικό με παρόμοιο όνομα. Το `git merge --squash` ετοιμάζει το συνδυασμένο αποτέλεσμα ενός merge στο index και στο working tree σου. Δεν κάνει όμως commit και δεν καταγράφει το άλλο branch ως γονέα:

```bash
git switch -c squash-integration heading
git merge --squash feature-original
git status --short
git rev-parse HEAD heading
git diff --cached
git commit -m "SM: Integrate task checklist"
git cat-file -p HEAD
git rev-parse 'integration^{tree}' 'squash-integration^{tree}'
```

Πριν από το commit, το HEAD δείχνει ακόμα στο R. Μετά, το SM έχει μοναδικό γονέα το R, παρόλο που το tree του ταιριάζει με το κανονικό merge M. Οι αλλαγές στις εργασίες λοιπόν υπάρχουν. Το ιστορικό όμως δεν έχει σύνδεσμο που να δείχνει ότι το Q έγινε merge. Ένα επόμενο merge του ίδιου branch δεν μπορεί να χρησιμοποιήσει αυτόν τον σύνδεσμο που λείπει για να καταλάβει τι έχει ήδη ενσωματωθεί.

## Remotes, fetch, pull και push {#remotes-fetch-pull-and-push}

Τρία ονόματα που μοιάζουν περιγράφουν διαφορετικά πράγματα:

| Όνομα                                  | Πού βρίσκεται και τι σημαίνει                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| `sync`                                 | Ένα τοπικό branch στο `task-app`                                                     |
| `main` στο άλλο repository             | Ένα branch αποθηκευμένο σε εκείνο το repository                                      |
| `origin/main` στο `task-app`           | Μια **remote-tracking αναφορά**: καταγράφει σε ποιο commit έδειχνε εκείνο το branch όταν το είδε τελευταία φορά το `task-app` |

Το `origin/main` είναι μια αποθηκευμένη σημείωση που ενημερώνεται όταν κάνεις fetch, οπότε μπορεί να είναι παλιά. Το `origin` είναι απλώς το σύντομο όνομα που δίνεις στη θέση του άλλου repository.

Η προετοιμασία παρακάτω χρησιμοποιεί μόνο repositories μέσα στο `sandbox`. Το `shared.git` είναι ένα **bare repository**: αποθήκευση και αναφορές του Git χωρίς αρχεία εργασίας για επεξεργασία. Αυτό κρατούν συνήθως οι servers. Το `shared.git` παίζει τον ρόλο του remote. Ένα δεύτερο clone, το `peer`, παίζει τον ρόλο ενός άλλου ατόμου στην ομάδα σου.

```bash
git init --bare --template= -b main "$sandbox/shared.git"
git remote add origin "$sandbox/shared.git"
git push origin start:refs/heads/main
git fetch origin
git switch -c sync --track origin/main
git clone --template= "$sandbox/shared.git" "$sandbox/peer"
git -C "$sandbox/peer" config gc.auto 0
git -C "$sandbox/peer" config maintenance.auto false
```

Το `start:refs/heads/main` είναι ένα **refspec**, γραμμένο ως `source:destination`. Σημαίνει «στείλε το δικό μου `start` και ονόμασέ το `main` εκεί». Έτσι το push αντιγράφει στο `shared.git` τα αντικείμενα που χρειάζεται το `start` και βάζει το branch `main` του να δείχνει στο A. Το push δεν στέλνει κανένα από τα branches ή τα tags των πειραμάτων. Το `-C` τρέχει μια εντολή του Git σε άλλο φάκελο χωρίς να αλλάξει τον τρέχοντα φάκελο του shell σου.

Το `git fetch` κατεβάζει αντικείμενα και ενημερώνει τις remote-tracking αναφορές, όπως το `origin/main`. Το `--track` κάνει το `origin/main` **upstream** του `sync`. Το upstream είναι το branch με το οποίο το `git status` συγκρίνει το `sync`, και αυτό από το οποίο ενσωματώνει αλλαγές ένα απλό `git pull`. Ένα απλό `git push` είναι άλλη ιστορία. Από προεπιλογή κάνει push μόνο σε upstream με το ίδιο όνομα. Τα `sync` και `main` διαφέρουν, οπότε τα παραδείγματα γράφουν πάντα ρητά την αντιστοίχιση του push, όπως το `sync:refs/heads/main`.

Τώρα το peer αλλάζει το κοινό branch, ενώ το terminal σου μένει στο `task-app`:

```bash
printf 'const heading = "Remote tasks";\n' > "$sandbox/peer/app.js"
git -C "$sandbox/peer" add app.js
git -C "$sandbox/peer" commit -m "N: Update shared heading"
git -C "$sandbox/peer" push origin main:refs/heads/main

git rev-parse sync origin/main
git fetch origin
git rev-parse sync origin/main
git show HEAD:app.js
git show origin/main:app.js
```

Πριν από το fetch, το `origin/main` του `task-app` δείχνει ακόμα στο A, παρόλο που το peer έχει ήδη κάνει push. Μετά το fetch, το `origin/main` δείχνει στο N του peer. Όλα αυτά όμως είναι ακόμα στο A:

- το `sync`
- το HEAD
- το index
- τα αρχεία σου

Οι δύο εντολές `show` τυπώνουν `Tasks` και `Remote tasks`. Με την προεπιλεγμένη αντιστοίχιση fetch αυτού του remote, ένα fetch ενημερώνει μόνο όσα ξέρεις για το remote και αφήνει ήσυχα τα δικά σου branches. Δες το [git-fetch](https://git-scm.com/docs/git-fetch).

### Pull και push {#pull-and-push}

Το `git pull` τρέχει ένα fetch και μετά ενσωματώνει όσα έφερε στο τρέχον branch σου. Ανάλογα με τις επιλογές και τις ρυθμίσεις, αυτή η ενσωμάτωση μπορεί να είναι:

- ένα fast-forward
- ένα merge
- ένα rebase

Γι' αυτό αξίζει να λες ποιο από αυτά θέλεις.

```bash
git pull --ff-only origin main
printf 'Read Git\nSynchronize tasks\n' > tasks.txt
git add tasks.txt
git commit -m "W: Add synchronization task"
git push origin sync:refs/heads/main
git -C "$sandbox/shared.git" rev-parse refs/heads/main
git rev-parse sync
git -C "$sandbox/peer" show HEAD:tasks.txt
```

Το pull μπορεί να κάνει fast-forward, γιατί το `sync` δεν έχει ακόμα δικά του commits. Έτσι το pull μετακινεί το `sync` στο N και ενημερώνει τα αρχεία σου. Μετά καταγράφεις το W πάνω στο N. Το push ζητά από το `shared.git` να μετακινήσει το `main` του στο W. Τα δύο IDs που τυπώνονται ταιριάζουν.

Το push όμως δεν αγγίζει τον φάκελο του peer. Η τελευταία εντολή του block τυπώνει ακόμα μόνο `Read Git`. Το peer πρέπει να κάνει fetch και να ενσωματώσει για να δει το W. Δες το [git-pull](https://git-scm.com/docs/git-pull) και το [git-push](https://git-scm.com/docs/git-push).

Στο μεταξύ, το peer κάνει commit κάτι δικό του, ακόμα με βάση το N:

```bash
printf 'const filter = "all";\n' >> "$sandbox/peer/app.js"
git -C "$sandbox/peer" add app.js
git -C "$sandbox/peer" commit -m "X: Add task filter"
```

**Αναμενόμενη αποτυχία:** το push του peer απορρίπτεται.

```bash
git -C "$sandbox/peer" push origin main:refs/heads/main
```

Το Git τυπώνει `! [rejected] main -> main (fetch first)`. Το X του peer έχει γονέα το N. Το κοινό `main` όμως έχει ήδη προχωρήσει στο W. Αν το `main` μετακινούνταν στο X, το W θα έφευγε από το κοινό branch, οπότε το `shared.git` αρνείται οτιδήποτε δεν είναι fast-forward. Ούτε το κοινό branch ούτε το branch του peer μετακινήθηκαν.

## Push που απορρίπτονται και κοινό ιστορικό {#rejected-pushes-and-shared-history}

Ένα push που απορρίπτεται όπως αυτό είναι από τις πιο συνηθισμένες στιγμές με το Git σε μια ομάδα. Το Git το αρνήθηκε, γιατί η μετακίνηση του κοινού branch στο X δεν θα ήταν fast-forward. Αυτό το είδος απόρριψης διορθώνεται πάντα με τα ίδια τρία βήματα:

1. Κάνε fetch.
2. Ενσωμάτωσε τα commits σου με όσα υπάρχουν εκεί.
3. Κάνε ξανά push.

```bash
git -C "$sandbox/peer" fetch origin
git -C "$sandbox/peer" rebase origin/main
git -C "$sandbox/peer" push origin main:refs/heads/main
git -C "$sandbox/peer" log --oneline -3
git -C "$sandbox/peer" show HEAD:app.js
git -C "$sandbox/peer" show HEAD:tasks.txt
```

Το fetch φέρνει το W στο peer. Το rebase ξαναπαίζει το X πάνω στο W ως νέο commit, το X′, που έχει και τη γραμμή του φίλτρου και την εργασία του W. Τώρα το `main` στο `shared.git` μπορεί να κάνει fast-forward από το W στο X′, οπότε το push πετυχαίνει. Το log δείχνει το X′, μετά το W, μετά το N.

Και το `git merge origin/main` δουλεύει ως μεσαίο βήμα. Κρατά το X όπως είναι και προσθέτει ένα merge commit με γονείς τα X και W. Αυτό το merge commit μπορεί να γίνει push με τον ίδιο τρόπο.

Το rebase ήταν εντάξει εδώ, γιατί το X δεν είχε φύγει ποτέ από το peer, οπότε κανείς άλλος δεν είχε χτίσει πάνω του. Τα προβλήματα ξεκινούν όταν ξαναγράφεις commits που έχουν ήδη άλλοι. Ας πούμε ότι το `task-app` έκανε τώρα amend ή rebase το W σε W′. Το X′ του peer έχει ακόμα γονέα το παλιό W, γιατί οι γονείς ενός commit δεν αλλάζουν ποτέ. Ένα push του W′ θα απορριπτόταν για τον ίδιο λόγο με πριν. Αν το επέβαλλες με `git push --force`, το κοινό `main` θα έδειχνε στο W′ και θα έβγαζε από εκείνο το branch και το W και το X′ του peer. Το peer θα έπρεπε μετά να ξεμπερδέψει δύο εκδοχές της ίδιας δουλειάς.

Ο πρακτικός κανόνας λοιπόν: κάνε ελεύθερα rebase και squash στα δικά σου commits μέχρι να τα κάνεις push. Από τη στιγμή που άλλοι μπορεί να έχουν χτίσει πάνω τους, πρόσθεσε νέα commits ή κάνε merge. Καθένα από αυτά καταγράφει το ιστορικό διαφορετικά:

- το merge
- το rebase
- το squash

Το ποιος έχει ήδη χτίσει πάνω σε αυτό το ιστορικό μετράει περισσότερο από κάθε κανόνα «πάντα merge» ή «πάντα rebase».

## Αναίρεση αλλαγών {#undoing-changes}

Η «αναίρεση» μπορεί να σημαίνει:

- να πετάξεις μια αλλαγή σε αρχείο
- να βγάλεις περιεχόμενο από το stage
- να μετακινήσεις ένα branch
- να καταγράψεις μια αλλαγή που αντιστρέφει μια παλιότερη

Το καθένα αγγίζει διαφορετικό κομμάτι από όσα έχεις δει μέχρι τώρα.

Όλα παρακάτω μένουν μέσα στο πρόχειρο repository. Σε ένα πραγματικό repository, το `git restore` και το `git reset --hard` πετάνε δουλειά που το Git μπορεί να μην έχει κρατήσει πουθενά. Το `reset --hard` μπορεί επίσης να αντικαταστήσει untracked αρχεία που βρίσκονται στον δρόμο του. Γι' αυτό αποθήκευσε πρώτα ό,τι είναι σημαντικό.

### Επαναφορά αρχείων χωρίς μετακίνηση branch {#restore-files-without-moving-a-branch}

Αυτό το block ξεκινά ένα καθαρό branch `undo` και φτιάχνει ξανά μια staged και μια unstaged εκδοχή:

```bash
git switch -c undo start
printf 'Read Git\nPrepared task\n' > tasks.txt
git add tasks.txt
printf 'Temporary edit\n' >> tasks.txt

git restore -- tasks.txt
git cat-file -p :tasks.txt
git restore --staged -- tasks.txt
git status --short
git restore --source=HEAD --staged --worktree -- tasks.txt
git status --short
```

Βήμα βήμα:

1. Το σκέτο `git restore` αντιγράφει την εκδοχή του index πάνω στο αρχείο εργασίας, κάτι που αφαιρεί μόνο το `Temporary edit`.
2. Το `git restore --staged` αντιγράφει την εκδοχή του HEAD στο index. Το αρχείο εργασίας έχει ακόμα το `Prepared task`, που τώρα είναι unstaged αλλαγή.
3. Το `--source=HEAD --staged --worktree` αντιγράφει την εκδοχή του HEAD και στα δύο, οπότε όλα γυρίζουν στο `Read Git`.

Καμία από αυτές δεν μετακινεί το branch `undo` ούτε δημιουργεί commit. Δες το [git-restore](https://git-scm.com/docs/git-restore).

### Το reset μετακινεί την κορυφή του branch {#reset-moves-the-branch-tip}

Όταν του δώσεις ένα commit, το `git reset` μετακινεί το τρέχον branch σε αυτό το commit. Ανάλογα με το mode, ενημερώνει επίσης το index και το working tree:

| Mode                | Κορυφή του branch | Index             | Working tree                                        |
| ------------------- | ----------------- | ----------------- | --------------------------------------------------- |
| `--soft`            | Commit-στόχος     | Αμετάβλητο        | Αμετάβλητο                                          |
| `--mixed` (προεπιλογή) | Commit-στόχος  | Snapshot-στόχος   | Αμετάβλητο                                          |
| `--hard`            | Commit-στόχος     | Snapshot-στόχος   | Snapshot-στόχος, οι αλλαγές στα tracked αρχεία χάνονται |

```bash
printf 'Read Git\nSaved task\n' > tasks.txt
git add tasks.txt
git commit -m "U: Save an undo example"
git branch undo-original

git reset --soft start
git status --short
git diff --cached

git reset --mixed start
git status --short
git diff

git reset --hard start
git status --short
```

Βήμα βήμα:

1. Μετά το soft reset, το `undo` δείχνει στο A. Το περιεχόμενο του U όμως είναι ακόμα στο index και στο working tree, οπότε εμφανίζεται ως staged. Είναι το ίδιο κόλπο που χρησιμοποίησε το παράδειγμα του squash.
2. Το mixed reset μετά βάζει το index στο A και αφήνει ήσυχο το αρχείο εργασίας, οπότε το `Saved task` γίνεται unstaged αλλαγή.
3. Το hard reset κάνει το index και τα tracked αρχεία να ταιριάζουν με το A και πετά εκείνη την αλλαγή.

Το branch έδειχνε ήδη στο A για το mixed και το hard reset. Αυτά τα δύο resets άλλαξαν παρ' όλα αυτά το index και τα αρχεία.

Τίποτα από αυτά δεν έσβησε το U. Το `undo-original` δείχνει ακόμα σε αυτό. Ένα reset με διαδρομή, όπως το `git reset -- tasks.txt`, είναι διαφορετικό: βγάζει μόνο εκείνο το αρχείο από το stage και δεν μετακινεί το branch. Δες το [git-reset](https://git-scm.com/docs/git-reset).

### Το revert καταγράφει μια αντίθετη αλλαγή {#revert-records-an-opposite-change}

```bash
git switch -c inverse undo-original
git revert --no-edit HEAD
git rev-parse 'HEAD^{tree}' 'start^{tree}'
git log --oneline -3
git cat-file -p HEAD
```

Το `git revert` δημιουργεί ένα νέο commit που αναιρεί την αλλαγή του U, με το μήνυμα `Revert "U: Save an undo example"`. Το `--no-edit` δέχεται αυτό το μήνυμα χωρίς να ανοίξει editor. Ο γονέας του νέου commit είναι το U, οπότε το U μένει στο ιστορικό. Εδώ το tree του νέου commit ταιριάζει με το A. Το revert προσθέτει ιστορικό αντί να το ξαναγράφει, γι' αυτό είναι η ασφαλής αναίρεση για commits που έχεις ήδη κάνει push. Το revert ενός παλιότερου commit μπορεί να βγάλει conflict με μεταγενέστερες αλλαγές στις ίδιες γραμμές. Δες το [git-revert](https://git-scm.com/docs/git-revert).

### Βρες χαμένα commits με το reflog {#find-lost-commits-with-the-reflog}

Το Git καταγράφει κάθε μετακίνηση των τοπικών σου αναφορών σε ένα **reference log**, ή **reflog**:

- κάθε commit
- κάθε reset
- κάθε αλλαγή branch

Το reflog ανήκει σε αυτό το ένα repository. Τα push δεν το στέλνουν πουθενά.

Θυμάσαι το commit D από την ενότητα για το detached HEAD; Σβήσε το όνομα του branch του:

```bash
git branch -D detached-work
git cat-file -t "$detached_commit"
git reflog | grep "D: Detached"
git branch detached-again "$detached_commit"
```

Το `git branch -D` τυπώνει `Deleted branch detached-work (was …)` με το σύντομο ID του D. Η διαγραφή ενός branch αφαιρεί το όνομα, όχι το commit, οπότε το `cat-file` αναφέρει ακόμα `commit`. Στην πραγματικότητα δεν θα έχεις μεταβλητή του shell. Το reflog του HEAD όμως θυμάται τη δημιουργία του D. Το `grep` βρίσκει εκείνη τη γραμμή, που έχει μέσα το ID. Το `git branch detached-again` δίνει ξανά όνομα στο D.

Το reflog βρίσκει επίσης commits από τα οποία απομακρύνθηκε ένα branch με reset:

```bash
git switch -c recovery undo-original
printf 'Read Git\nRecover this commit\n' > tasks.txt
git add tasks.txt
git commit -m "L: Commit worth recovering"
printf 'Never staged or committed\n' >> tasks.txt

git reset --hard start
git reflog show recovery
git branch recovered 'recovery@{1}'
git show recovered:tasks.txt
```

Αμέσως μετά το reset, το `recovery@{1}` σημαίνει «εκεί που έδειχνε το `recovery` μία μετακίνηση πριν», δηλαδή το L. Το `git branch recovered` δίνει στο L ένα μόνιμο όνομα χωρίς να αλλάξει αυτό που έχεις κάνει checkout. Σε μια πραγματική ανάκτηση, διάβασε το reflog και διάλεξε τη σωστή εγγραφή, γιατί κάθε νέα μετακίνηση αλλάζει τους αριθμούς.

Το ανακτημένο αρχείο περιέχει το `Recover this commit` αλλά όχι το `Never staged or committed`. Το Git δεν κατέγραψε ποτέ εκείνη την τελευταία γραμμή πουθενά, οπότε τίποτα δεν μπορεί να τη φέρει πίσω.

Ένα αντικείμενο είναι **reachable** όταν μπορείς να φτάσεις σε αυτό από κάποια αναφορά ακολουθώντας:

- γονείς
- trees
- στόχους tags

Το Git κρατά τα reachable αντικείμενα. Οι εγγραφές του reflog κρατούν ζωντανά και τα commits που εγκαταλείφθηκαν πρόσφατα. Τα unreachable αντικείμενα σβήνονται κάποια στιγμή από το **garbage collection**, τον καθαρισμό αποθήκευσης του Git. Από προεπιλογή, το Git κρατά τις εγγραφές του reflog από 30 έως 90 ημέρες. Αντιμετώπισέ το όμως ως «μάλλον είναι ακόμα εκεί», όχι ως εγγύηση. Το Git δεν μπορεί να ανακτήσει καθόλου αυτά:

- αλλαγές που δεν έκανες ποτέ stage ή commit
- untracked αρχεία
- έναν φάκελο `.git` που σβήστηκε

Η [τεκμηρίωση του reflog](https://git-scm.com/docs/git-reflog) και οι [σημειώσεις για το garbage collection](https://git-scm.com/docs/git-gc#_notes) καλύπτουν τις λεπτομέρειες.

## Πώς προβλέπεις τι θα κάνει μια εντολή {#predicting-what-a-command-will-do}

Πριν τρέξεις μια εντολή του Git που δεν ξέρεις, συνήθως μπορείς να προβλέψεις το αποτέλεσμά της αν ρωτήσεις:

1. **Δημιουργεί αντικείμενα;** Μπορεί να δημιουργήσει:
   - ένα νέο snapshot
   - νέα commits με διαφορετικούς γονείς
   - τίποτα απολύτως
2. **Ποια ονόματα μετακινούνται;** Μπορεί να μετακινήσει:
   - το branch σου
   - το HEAD
   - μια remote-tracking αναφορά όπως το `origin/main`
   - ένα branch σε άλλο repository
3. **Τι γίνεται με το index και τα αρχεία σου;** Μπορεί:
   - να μείνουν όπως είναι
   - να ετοιμαστούν για commit
   - να αντικατασταθούν εν μέρει
   - να πεταχτούν

Εδώ λύνονται και τα αινίγματα της αρχής. Το αρχείο εμφανίστηκε δύο φορές στο `git status`, γιατί το index και το working tree είναι ξεχωριστά αντίγραφα. Το `git add` ενημέρωσε μόνο το ένα από αυτά. Η δημιουργία ενός branch είναι στιγμιαία, γιατί γράφει ένα όνομα για ένα υπάρχον commit αντί να αντιγράφει οτιδήποτε. Και τα commits που ξαναπαίχτηκαν εδώ πήραν νέα IDs, γιατί άλλαξαν οι γονείς τους. Το rebase έγραψε νέα commits και άφησε τα παλιά ανέγγιχτα, μέχρι να μη δείχνει πια τίποτα σε αυτά.

Αυτές οι σελίδες του Git περιγράφουν το ίδιο μοντέλο σε περισσότερο βάθος:

- το [tutorial για τα αντικείμενα και το index](https://git-scm.com/docs/gittutorial-2)
- το [γλωσσάριο](https://git-scm.com/docs/gitglossary)
- η [αναφορά για τη δομή του repository](https://git-scm.com/docs/gitrepository-layout)
