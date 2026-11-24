---
title: "Γιατί μια αποθηκευμένη αλλαγή μπορεί να χαθεί: transactions, isolation και ταυτόχρονες αλλαγές στην PostgreSQL"
description: "Κάνε τις αλλαγές στη βάση όλες ή καμία, δες τι βλέπουν τα transactions που τρέχουν ταυτόχρονα, σταμάτα τις χαμένες ενημερώσεις με ατομικά updates, row locks ή retries, και κάνε μια αλλαγή πάνω σε παλιά δεδομένα να παίρνει 412 Precondition Failed με μια στήλη version και ETags."
pubDate: "2026-10-19T14:00:00Z"
updatedDate: "2026-11-24"
tags:
  - postgresql
  - ef-core
  - http
  - concurrency
audience:
  - backend
---

Η Alice και ο Bob ανοίγουν και οι δύο την εργασία 41 στον editor του task board. Ο τίτλος είναι «Write the API docs #41», με προθεσμία στις 17 Ιανουαρίου. Η Alice τη μετονομάζει σε «Write the API reference» και αποθηκεύει. Ο Bob, που έχει ακόμα ανοιχτό τον editor, αλλάζει μόνο την προθεσμία σε 1 Φεβρουαρίου και αποθηκεύει. Και οι δύο παίρνουν `204 No Content`. Μετά, όποιος φορτώσει την εργασία βλέπει αυτό:

```text
{"id":41,"title":"Write the API docs #41","done":false,"dueOn":"2027-02-01"}
```

Την προθεσμία του Bob, και τον παλιό τίτλο. Η μετονομασία της Alice χάθηκε. Τίποτα δεν απέτυχε. Δεν υπήρξε exception ούτε status σφάλματος. Το log δείχνει δύο επιτυχημένα updates:

```sql
UPDATE tasks SET title = @p0
WHERE id = @p1;

UPDATE tasks SET due_on = @p0, title = @p1
WHERE id = @p2;
```

Ο editor στέλνει ολόκληρη την εργασία σε κάθε αποθήκευση, μαζί με τον τίτλο και την προθεσμία, όπως κάνει το `toTaskUpdate` στο [άρθρο για τις απαντήσεις του API και τα μοντέλα του UI](/dump/blog/api-responses-to-ui-models/). Το request του Bob μετέφερε τον τίτλο όπως ήταν όταν τον φόρτωσε. Σε σύγκριση με τη γραμμή μετά την αποθήκευση της Alice, αυτός ο παλιός τίτλος μετράει ως αλλαγή. Ο Bob διάβασε την εργασία όταν άνοιξε τον editor, πριν ξεκινήσει το request της αποθήκευσης. Ένα transaction δεν μπορεί να καλύψει αυτό το κενό, γιατί ένα transaction δεν πρέπει ποτέ να μένει ανοιχτό όσο ένας άνθρωπος πληκτρολογεί. Αυτό που το σταματά είναι ένα version στη γραμμή:

- Κάθε εγγραφή στη γραμμή αυξάνει το version.
- Στην αποθήκευση, ο editor στέλνει πίσω το version που είχε φορτώσει όταν άνοιξε την εργασία.
- Η εντολή που γράφει ελέγχει αυτό το version.

Για να φτάσεις εκεί, πρέπει πρώτα να καταλάβεις τι κάνουν οι βάσεις δεδομένων όταν τρέχουν πολλές δουλειές ταυτόχρονα.

Θα χρειαστείς:

- [το άρθρο για την SQL](/dump/blog/sql-indexes-and-parameters/) για το psql, τη βάση του task board και τις παραμέτρους
- [το άρθρο για το EF Core](/dump/blog/ef-core-behind-the-scenes/) για το change tracking, τι στέλνει το `SaveChanges` και το `ExecuteUpdate`
- [το άρθρο για την αναμονή χωρίς μπλοκάρισμα](/dump/blog/aspnet-core-async-and-the-thread-pool/) για το `await`
- [το άρθρο για το caching](/dump/blog/caching-static-files-and-requests/) για τα ETags

Το [άρθρο για το HTTP, από το TCP ως το fetch](/dump/blog/http-from-tcp-to-fetch/) καλύπτει τα status codes και το CORS. Το [άρθρο για τις φόρμες και το validation](/dump/blog/forms-and-validation/) καλύπτει τι κάνει ο editor όταν μια αποθήκευση αποτυγχάνει.

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Ένα transaction: όλα ή τίποτα](#a-transaction-all-of-it-or-none-of-it)
3. [Transactions από τη C#](#transactions-from-c)
4. [Τι βλέπουν τα άλλα transactions](#what-other-transactions-see)
5. [Χαμένες ενημερώσεις μέσα σε ένα request](#lost-updates-inside-one-request)
6. [Τέσσερις τρόποι να σταματήσεις μια χαμένη ενημέρωση](#four-ways-to-stop-a-lost-update)
7. [Serializable, όταν ο κανόνας καλύπτει πολλές γραμμές](#serializable-when-the-rule-covers-several-rows)
8. [Κράτα τα transactions σύντομα](#keep-transactions-short)
9. [Αλλαγές που απλώνονται σε δύο requests](#edits-that-span-two-requests)
10. [Optimistic concurrency με το EF Core](#optimistic-concurrency-with-ef-core)
11. [Το version φτάνει στον client ως ETag](#the-version-reaches-the-client-as-an-etag)
12. [Πίσω στον τίτλο που χάθηκε](#back-to-the-vanished-title)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK
- Npgsql.EntityFrameworkCore.PostgreSQL 10.0.3 (που φέρνει το EF Core 10.0.4)
- EFCore.NamingConventions 10.0.1
- Npgsql.DependencyInjection 10.0.3
- PostgreSQL 18.6 με τη βάση, τα αρχικά δεδομένα και το index `(assignee_id, due_on)` από το άρθρο για την SQL

Το API είναι αυτό του άρθρου για το EF Core, με το ίδιο `TaskBoardDb`. Οι σημειώσεις για τον SQL Server και τη MySQL βασίζονται στην τεκμηρίωσή τους.

Αυτά είναι εκτός του θέματος αυτού του άρθρου:

- η αλλαγή του σχήματος μιας βάσης που είναι σε λειτουργία
- τα retries γενικά
- το authentication

Οι εργασίες χρειάζονται μία ακόμα στήλη, που την εξηγούν επόμενες ενότητες. Προστίθεται μία φορά με:

```sql
alter table tasks add column version integer not null default 1;
```

Σε ένα εκατομμύριο γραμμές αυτό πήρε περίπου ένα millisecond, γιατί η PostgreSQL αποθηκεύει την προεπιλεγμένη τιμή μία φορά αντί να ξαναγράψει κάθε γραμμή. Το entity `TaskItem` παίρνει μια αντίστοιχη ιδιότητα, `public int Version { get; set; }`.

Αρκετές επιδείξεις χρειάζονται δύο sessions της βάσης που τρέχουν δίπλα δίπλα. Άνοιξε δύο παράθυρα τερματικού και τρέξε το psql στο καθένα. Ονόμασέ τα **A** και **B**. Τα χρονοδιαγράμματα του άρθρου δείχνουν τι κάνει κάθε παράθυρο, με τη σειρά, από πάνω προς τα κάτω.

## Ένα transaction: όλα ή τίποτα {#a-transaction-all-of-it-or-none-of-it}

Όταν απενεργοποιείς έναν χρήστη, οι ανοιχτές εργασίες του περνούν σε κάποιον άλλον. Αυτό είναι δύο εντολές: σημειώνεις τον χρήστη ως ανενεργό και μετά αναθέτεις αλλού τις εργασίες του. Τρέξε τες στο psql, με ένα λάθος στη δεύτερη, τον χρήστη 5000, που δεν υπάρχει:

```sql
update users set active = false where id = 13;
update tasks set assignee_id = 5000 where assignee_id = 13 and not done;
```

```text
UPDATE 1
ERROR:  insert or update on table "tasks" violates foreign key constraint "tasks_assignee_id_fkey"
DETAIL:  Key (assignee_id)=(5000) is not present in table "users".
```

Η δεύτερη εντολή απέτυχε, αλλά η πρώτη είχε ήδη αποθηκευτεί. Ο χρήστης 13 είναι τώρα ανενεργός και έχει ακόμα 192 ανοιχτές εργασίες, δηλαδή ακριβώς την κατάσταση που η απενεργοποίηση έπρεπε να αποτρέψει. Στο psql, και στους περισσότερους drivers βάσεων δεδομένων, κάθε εντολή που στέλνεις μόνη της αποθηκεύεται μόλις πετύχει. Αυτό λέγεται **autocommit**.

Βάλε τις ίδιες εντολές ανάμεσα σε `begin` και `commit`:

```sql
begin;
update users set active = false where id = 13;
update tasks set assignee_id = 5000 where assignee_id = 13 and not done;
select active from users where id = 13;
commit;
```

```text
BEGIN
UPDATE 1
ERROR:  insert or update on table "tasks" violates foreign key constraint "tasks_assignee_id_fkey"
DETAIL:  Key (assignee_id)=(5000) is not present in table "users".
ERROR:  current transaction is aborted, commands ignored until end of transaction block
ROLLBACK
```

Μετά το σφάλμα, η PostgreSQL αρνείται κάθε επόμενη εντολή. Το `commit` απαντά `ROLLBACK`. Ο χρήστης 13 είναι ακόμα ενεργός, και τίποτα δεν άλλαξε.

Αυτό είναι ένα **transaction**: μια ομάδα εντολών που η βάση εφαρμόζει ολόκληρη ή καθόλου. Το `begin` ξεκινά ένα. Το **`commit`** κάνει όλες τις αλλαγές του μόνιμες μονομιάς. Το **`rollback`** τις πετάει όλες. Τα άλλα sessions δεν βλέπουν ποτέ μισό transaction. Αυτή η ιδιότητα του «όλα ή τίποτα» λέγεται **ατομικότητα** (atomicity).

## Transactions από τη C# {#transactions-from-c}

Με το Npgsql, ένα transaction ανήκει σε μία σύνδεση:

1. Ανοίγεις μια σύνδεση.
2. Ξεκινάς ένα transaction πάνω της.
3. Τρέχεις κάθε εντολή στην ίδια σύνδεση.

```csharp
app.MapPost("/users/{id:int}/deactivate", async (int id, int moveTo, NpgsqlDataSource dataSource, CancellationToken cancellationToken) =>
{
    await using var connection = await dataSource.OpenConnectionAsync(cancellationToken);
    await using var transaction = await connection.BeginTransactionAsync(cancellationToken);

    await using var deactivate = new NpgsqlCommand("update users set active = false where id = $1", connection, transaction);
    deactivate.Parameters.Add(new() { Value = id });
    await deactivate.ExecuteNonQueryAsync(cancellationToken);

    await using var move = new NpgsqlCommand("update tasks set assignee_id = $1 where assignee_id = $2 and not done", connection, transaction);
    move.Parameters.Add(new() { Value = moveTo });
    move.Parameters.Add(new() { Value = id });
    var moved = await move.ExecuteNonQueryAsync(cancellationToken);

    await transaction.CommitAsync(cancellationToken);
    return Results.Ok(new { moved });
});
```

Τι να προσέξεις:

- **Και οι δύο εντολές χρησιμοποιούν το ίδιο `connection` και το ίδιο `transaction`.** Το `dataSource.CreateCommand`, που χρησιμοποιεί το άρθρο για την SQL, δανείζεται άλλη σύνδεση από το pool για κάθε εντολή, οπότε εντολές που φτιάχνονται έτσι δεν μπορούν να μοιραστούν ένα transaction.
- **Δεν υπάρχει `catch`.** Με `moveTo=5000`, η δεύτερη εντολή πετάει exception, οπότε το `CommitAsync` δεν τρέχει ποτέ. Καθώς το exception βγαίνει από τον handler, το `await using` κάνει dispose το transaction. Όταν γίνεται dispose ένα transaction που δεν έγινε commit, στέλνεται `ROLLBACK`. Το log της PostgreSQL το δείχνει. Το request παίρνει `500`, και ο χρήστης 13 μένει ενεργός.
- **Το Npgsql το ξεκινά με `BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED`**, παρόλο που ο κώδικας δεν διάλεξε επίπεδο. Η επόμενη ενότητα εξηγεί τι σημαίνει αυτό.

Χωρίς το transaction, ο ίδιος κώδικας με `moveTo=5000` επιστρέφει επίσης `500`. Αφήνει όμως τον χρήστη 13 ανενεργό με 192 ανοιχτές εργασίες, όπως στο παράδειγμα με το psql.

Αν μια σύνδεση επιστρέψει στο pool με ένα transaction ακόμα ανοιχτό, το Npgsql κάνει rollback. Μέχρι όμως να κλείσει ή να επιστραφεί η σύνδεση, το transaction μένει ανοιχτό. Κρατά όσες γραμμές κλείδωσε, όπως δείχνει η ενότητα [Κράτα τα transactions σύντομα](#keep-transactions-short). Κάνε πάντα dispose τις συνδέσεις και τα transactions με `await using`.

### Transactions με το EF Core {#transactions-with-ef-core}

Το άρθρο για το EF Core έδειξε ότι το `SaveChanges` βάζει ήδη πολλές εντολές σε ένα transaction. Το `ExecuteUpdate` όμως τρέχει αμέσως, σε δική του εντολή, έξω από κάθε `SaveChanges`. Αυτή είναι η απενεργοποίηση με το EF Core:

```csharp
var user = await db.Users.SingleAsync(u => u.Id == id, cancellationToken);
user.Active = false;
await db.SaveChangesAsync(cancellationToken);

var moved = await db.Tasks
    .Where(t => t.AssigneeId == id && !t.Done)
    .ExecuteUpdateAsync(s => s.SetProperty(t => t.AssigneeId, moveTo), cancellationToken);
```

Με `moveTo=5000`, ο χρήστης αποθηκεύεται ως ανενεργός και η μεταφορά αποτυγχάνει: η ίδια μισοτελειωμένη κατάσταση. Για να γίνουν μία μονάδα, ξεκίνα μόνος σου ένα transaction στο context:

```csharp
await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

var user = await db.Users.SingleAsync(u => u.Id == id, cancellationToken);
user.Active = false;
await db.SaveChangesAsync(cancellationToken);

var moved = await db.Tasks
    .Where(t => t.AssigneeId == id && !t.Done)
    .ExecuteUpdateAsync(s => s.SetProperty(t => t.AssigneeId, moveTo), cancellationToken);

await transaction.CommitAsync(cancellationToken);
```

Τώρα μια αποτυχία στη μεταφορά αναιρεί και την απενεργοποίηση. Με έναν πραγματικό χρήστη για παραλήπτη, και οι 192 εργασίες μεταφέρονται και ο χρήστης απενεργοποιείται μαζί. Ό,τι στέλνει το context ανάμεσα στο `BeginTransactionAsync` και το `CommitAsync` ανήκει σε αυτό το transaction. Μέσα στο transaction, το EF Core δημιουργεί ένα `SAVEPOINT "__EFSavePoint"` πριν από κάθε `SaveChanges`. Αυτό είναι ένα σημάδι στο οποίο μπορεί να επιστρέψει με rollback. Θα το δεις στο log της PostgreSQL.

## Τι βλέπουν τα άλλα transactions {#what-other-transactions-see}

Ένα transaction δεν μπορεί να βλέπει τη δουλειά που άλλα transactions, που τρέχουν ταυτόχρονα, δεν έχουν τελειώσει. Αλλιώς τίποτα δεν θα ήταν «όλα ή τίποτα». Η PostgreSQL το χειρίζεται αυτό με το **multiversion concurrency control**, που συνήθως συντομεύεται σε **MVCC**. Ένα `UPDATE` δεν γράφει πάνω σε μια γραμμή επιτόπου. Γράφει μια νέα εκδοχή της γραμμής. Κάθε transaction διαβάζει τις εκδοχές που είχαν γίνει commit όταν πάρθηκε το τρέχον **snapshot** του, δηλαδή η εικόνα των δεδομένων που βλέπει. Όπως το λέει η τεκμηρίωση της PostgreSQL, «η ανάγνωση δεν μπλοκάρει ποτέ την εγγραφή και η εγγραφή δεν μπλοκάρει ποτέ την ανάγνωση».

Δες το να συμβαίνει. Το παράθυρο A αλλάζει τον τίτλο της εργασίας 41 και δεν κάνει ακόμα commit:

| Παράθυρο A | Παράθυρο B |
|---|---|
| `begin;` | |
| `update tasks set title = 'Write the API docs, part 2' where id = 41;` | |
| | `select title from tasks where id = 41;` → `Write the API docs #41`, αμέσως |
| | `update tasks set due_on = due_on + 7 where id = 41;` … περιμένει |
| `commit;` | … `UPDATE 1`, μετά από 2,6 s |
| | `select title, due_on from tasks where id = 41;` → `Write the API docs, part 2 \| 2027-01-24` |

Τι να προσέξεις:

- **Το `select` του B δεν περίμενε.** Είδε την πιο πρόσφατη εκδοχή που είχε γίνει commit για αυτή τη γραμμή, με τον παλιό τίτλο, γιατί το A δεν είχε κάνει commit την αλλαγή του.
- **Το `update` του B περίμενε.** Ένα transaction που αλλάζει μια γραμμή παίρνει ένα **row lock** πάνω της, που το κρατά μέχρι να τελειώσει. Ένα δεύτερο transaction που γράφει στην ίδια γραμμή περιμένει αυτό το lock. Το update του B τελείωσε 2,6 δευτερόλεπτα αργότερα, μόλις το A έκανε commit.
- **Το update του B κράτησε τον τίτλο του A.** Το `due_on = due_on + 7` εφαρμόστηκε στη γραμμή όπως την άφησε το A, όχι στην εκδοχή που έβλεπε πριν το B.

### Πότε παίρνει ένα transaction το snapshot του {#when-a-transaction-takes-its-snapshot}

Ένα transaction συχνά τρέχει περισσότερες από μία εντολές. Ανάμεσα σε αυτές τις εντολές, άλλα transactions συνεχίζουν να κάνουν commit. Έτσι προκύπτει ένα ερώτημα: βλέπει η δεύτερη εντολή σου όσα έκαναν commit οι άλλοι μετά την πρώτη; Η απάντηση εξαρτάται από το πότε το transaction σου παίρνει το snapshot του. Αυτό το αποφασίζει το **isolation level** του.

Να μια περίπτωση όπου μετράει. Μια σύνοψη για τον χρήστη 7 δείχνει την επικεφαλίδα «160 ανοιχτές εργασίες» και από κάτω τη λίστα αυτών των εργασιών. Χρειάζονται δύο queries:

```sql
select count(*) from tasks where assignee_id = 7 and not done;
select id, title from tasks where assignee_id = 7 and not done order by due_on;
```

Στο μεταξύ, κάποιος άλλος σημειώνει μία από τις εργασίες του χρήστη 7 ως ολοκληρωμένη.

### Read Committed: νέο snapshot για κάθε εντολή {#read-committed-a-fresh-snapshot-for-every-statement}

Στο **Read Committed**, κάθε εντολή παίρνει νέο snapshot όταν ξεκινά, οπότε βλέπει ό,τι έγινε commit πριν από εκείνη τη στιγμή. Το Read Committed είναι η προεπιλογή της PostgreSQL, και το επίπεδο που ζητά το Npgsql.

| Παράθυρο A | Παράθυρο B |
|---|---|
| `begin;` | |
| `select count(*) … and not done;` → `160` | |
| | `update tasks set done = true where id = 4869;` → `UPDATE 1` |
| `select id, title … and not done order by due_on;` → `(159 rows)` | |
| `commit;` | |

Η επικεφαλίδα λέει 160, και η λίστα έχει 159. Κάθε query ήταν σωστό για τη στιγμή που έτρεξε. Απλώς έτρεξαν σε διαφορετικές στιγμές, με το commit του B ανάμεσα. Όταν διαβάζεις τα ίδια δεδομένα δύο φορές στο ίδιο transaction και παίρνεις διαφορετικές απαντήσεις, αυτό λέγεται **non-repeatable read**.

Αυτό συνήθως είναι αποδεκτό, γι' αυτό το Read Committed είναι η προεπιλογή. Ένα request που τρέχει μία εντολή, ή που οι εντολές του δεν χρειάζεται να συμφωνούν μεταξύ τους, βλέπει πάντα τα πιο πρόσφατα δεδομένα που έχουν γίνει commit.

### Repeatable Read: ένα snapshot για όλο το transaction {#repeatable-read-one-snapshot-for-the-whole-transaction}

Στο **Repeatable Read**, το transaction παίρνει το snapshot του στην πρώτη του εντολή και το κρατά μέχρι να τελειώσει. Κάθε εντολή βλέπει τα δεδομένα όπως ήταν εκείνη τη στιγμή, συν τις αλλαγές του ίδιου του transaction:

| Παράθυρο A | Παράθυρο B |
|---|---|
| `begin isolation level repeatable read;` | |
| `select count(*) … and not done;` → `160` | |
| | `update tasks set done = true where id = 4869;` → `UPDATE 1` |
| `select id, title … and not done order by due_on;` → `(160 rows)` | |
| `commit;` | |

Το count και η λίστα συμφωνούν, γιατί και τα δύο διαβάζουν το ίδιο snapshot. Η αλλαγή του B δεν χάνεται: το A τη βλέπει στο επόμενο transaction του. Στη C#, ζήτα το επίπεδο όταν ξεκινάς το transaction:

```csharp
await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellationToken);
var openCount = await db.Tasks.CountAsync(t => t.AssigneeId == userId && !t.Done, cancellationToken);
var openTasks = await db.Tasks
    .Where(t => t.AssigneeId == userId && !t.Done)
    .OrderBy(t => t.DueOn)
    .Select(t => new OpenTask(t.Id, t.Title, t.DueOn))
    .ToListAsync(cancellationToken);
await transaction.CommitAsync(cancellationToken);
```

Το `IsolationLevel` έρχεται από το `System.Data`.

Το κόστος φαίνεται όταν ένα transaction με Repeatable Read γράφει. Μέχρι τότε το snapshot του μπορεί να έχει μείνει πίσω. Αν το transaction προσπαθήσει να ενημερώσει μια γραμμή που άλλο transaction άλλαξε και έκανε commit αφού πάρθηκε το snapshot, η PostgreSQL αρνείται αντί να γράψει πάνω σε μια αλλαγή που το transaction δεν είδε ποτέ. Η ενότητα [Repeatable Read και retry](#repeatable-read-and-retry) δείχνει αυτό το σφάλμα και πώς το χειρίζεσαι. Ένα transaction που μόνο διαβάζει δεν το παίρνει ποτέ.

| | Read Committed | Repeatable Read |
|---|---|---|
| Πότε παίρνεται το snapshot | στην αρχή κάθε εντολής | στην πρώτη εντολή του transaction |
| Δύο queries στο ίδιο transaction | μπορεί να δουν διαφορετικά δεδομένα | βλέπουν τα ίδια δεδομένα |
| Update σε γραμμή που άλλο transaction άλλαξε και έκανε commit στο μεταξύ | περιμένει το lock της, μετά ενημερώνει την πιο πρόσφατη εκδοχή | περιμένει το lock της, μετά αποτυγχάνει με `40001` |
| Προεπιλογή στα | PostgreSQL, SQL Server | MySQL |

Η PostgreSQL δέχεται και το όνομα Read Uncommitted, αλλά το χειρίζεται ως Read Committed: δεν δείχνει ποτέ αλλαγές που δεν έχουν γίνει commit. Το αυστηρότερο επίπεδο, το Serializable, έχει [δική του ενότητα](#serializable-when-the-rule-covers-several-rows).

**SQL Server:** το Read Committed του χρησιμοποιεί locks για την ανάγνωση από προεπιλογή, οπότε μια ανάγνωση περιμένει ένα transaction που γράφει και δεν έχει κάνει commit, αντί να δει την παλιά εκδοχή. Με την επιλογή βάσης `READ_COMMITTED_SNAPSHOT` ενεργή, συμπεριφέρεται όπως η PostgreSQL. Αυτή η επιλογή είναι ενεργή από προεπιλογή στο Azure SQL Database και ανενεργή από προεπιλογή στον ίδιο τον SQL Server. Η μηχανή InnoDB της **MySQL** έχει προεπιλογή το Repeatable Read. Το Repeatable Read της συμπεριφέρεται διαφορετικά όταν γράφει, όπως δείχνουν οι διορθώσεις για τις χαμένες ενημερώσεις.

## Χαμένες ενημερώσεις μέσα σε ένα request {#lost-updates-inside-one-request}

Το board έχει ένα κουμπί αναβολής που μεταθέτει την προθεσμία μιας εργασίας μία εβδομάδα αργότερα:

```csharp
app.MapPost("/tasks/{id:int}/postpone", async (int id, TaskBoardDb db, CancellationToken cancellationToken) =>
{
    var task = await db.Tasks.SingleAsync(t => t.Id == id, cancellationToken);
    await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken); // stands in for slow work
    task.DueOn = task.DueOn!.Value.AddDays(7);
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(new { task.DueOn });
});
```

Το `Task.Delay` παίζει τον ρόλο οποιασδήποτε αργής δουλειάς ανάμεσα στην ανάγνωση και την εγγραφή, ώστε το πρόβλημα να φαίνεται εύκολα. Πάτα γρήγορα δύο φορές το κουμπί αναβολής, ώστε τα δύο requests να σταλούν ταυτόχρονα:

```text
{"dueOn":"2027-01-24"} [200] after 2.03s
{"dueOn":"2027-01-24"} [200] after 2.03s
```

Έγιναν δύο αναβολές, αλλά η προθεσμία πήγε μία εβδομάδα αργότερα, όχι δύο. Και τα δύο requests:

1. διάβασαν 17 Ιανουαρίου
2. πρόσθεσαν επτά μέρες
3. έγραψαν 24 Ιανουαρίου

Η δεύτερη εγγραφή αντικατέστησε την πρώτη. Αυτό είναι μια **χαμένη ενημέρωση** (lost update): δύο ακολουθίες ανάγνωσης, αλλαγής και εγγραφής επικαλύπτονται, και η μία εξαφανίζεται σιωπηλά.

Μια συνηθισμένη πεποίθηση είναι ότι αν βάλεις τη δουλειά σε transaction, αυτό δεν συμβαίνει. Βάλε το σώμα του handler ανάμεσα σε `BeginTransactionAsync` και `CommitAsync` και δοκίμασε ξανά. Και τα δύο requests επιστρέφουν πάλι `2027-01-24`. Η προθεσμία μετατέθηκε και πάλι μόνο κατά μία εβδομάδα. Στο psql το χρονοδιάγραμμα είναι ξεκάθαρο:

| Παράθυρο A | Παράθυρο B |
|---|---|
| `begin;` | `begin;` |
| `select due_on …` → `2027-01-17` | `select due_on …` → `2027-01-17` |
| `update tasks set due_on = '2027-01-24' …` | |
| `commit;` | |
| | `update tasks set due_on = '2027-01-24' …` → `UPDATE 1` |
| | `commit;` |

Στο Read Committed, η ανάγνωση μιας γραμμής δεν την κλειδώνει. Τίποτα δεν συγκρίνει την τιμή που διάβασε το B με την τιμή πάνω στην οποία γράφει. Κάθε transaction ήταν απόλυτα ατομικό. Απλώς και τα δύο υπολόγισαν την απάντησή τους από την ίδια παλιά τιμή.

Ένα `lock` της C# γύρω από τον handler, σαν αυτό που χρησιμοποίησε το `TaskStore` στο [άρθρο για το dependency injection](/dump/blog/aspnet-core-dependency-injection/), θα έβαζε τα δύο requests σε σειρά μέσα σε μία διεργασία. Ένα πραγματικό API όμως συχνά τρέχει σε πολλούς servers που μοιράζονται μία βάση. Ένα lock σε μία διεργασία δεν βλέπει requests που χειρίζεται μια άλλη.

## Τέσσερις τρόποι να σταματήσεις μια χαμένη ενημέρωση {#four-ways-to-stop-a-lost-update}

### Άφησε τη βάση να κάνει τον υπολογισμό {#let-the-database-do-the-arithmetic}

Η αναβολή δεν χρειάζεται καθόλου να διαβάσει την ημερομηνία στη C#. Μία εντολή μπορεί να υπολογίσει τη νέα τιμή από την τρέχουσα:

```sql
update tasks set due_on = due_on + 7 where id = 41;
```

Με το EF Core, το `ExecuteUpdate` μπορεί να αναφερθεί στην τρέχουσα τιμή της στήλης:

```csharp
var changed = await db.Tasks
    .Where(t => t.Id == id)
    .ExecuteUpdateAsync(s => s.SetProperty(t => t.DueOn, t => t.DueOn!.Value.AddDays(7)), cancellationToken);
```

που στέλνει `SET due_on = t.due_on + 7`. Δύο τέτοια ταυτόχρονα καταλήγουν στις 31 Ιανουαρίου, δύο εβδομάδες αργότερα. Στο psql, το δεύτερο update περιμένει το row lock του πρώτου, και μετά:

| Παράθυρο A | Παράθυρο B |
|---|---|
| `begin;` | |
| `update … set due_on = due_on + 7 … returning due_on;` → `2027-01-24` | |
| | `update … set due_on = due_on + 7 … returning due_on;` … περιμένει |
| `commit;` | … → `2027-01-31` |

Όταν το update του B πάρει το lock, η PostgreSQL ξαναδιαβάζει τη γραμμή όπως την έκανε commit το A και εφαρμόζει το `+ 7` σε αυτήν. Αυτή είναι η πιο απλή διόρθωση όποτε η αλλαγή μπορεί να γραφτεί ως μία εντολή.

### Κλείδωσε τη γραμμή όταν τη διαβάζεις {#lock-the-row-while-reading}

Όταν η λογική πρέπει να γίνει στη C#, πάρε το row lock όταν διαβάζεις αντί για όταν γράφεις. Το `select … for update` διαβάζει τη γραμμή και την κλειδώνει σαν να επρόκειτο να ενημερωθεί:

| Παράθυρο A | Παράθυρο B |
|---|---|
| `begin;` | `begin;` |
| `select due_on … for update;` → `2027-01-17` | |
| | `select due_on … for update;` … περιμένει |
| `update … set due_on = '2027-01-24' …` | |
| `commit;` | … → `2027-01-24`, μετά από 2,9 s |
| | `update … set due_on = '2027-01-31' …` |
| | `commit;` |

Η ανάγνωση του B περίμενε μέχρι να τελειώσει το A, οπότε το B ξεκίνησε από το αποτέλεσμα του A. Με το EF Core, διάβασε την εργασία μέσω `FromSql` μέσα σε ένα transaction:

```csharp
await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
var task = await db.Tasks
    .FromSql($"select * from tasks where id = {id} for update")
    .SingleAsync(cancellationToken);
await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken); // stands in for slow work
task.DueOn = task.DueOn!.Value.AddDays(7);
await db.SaveChangesAsync(cancellationToken);
await transaction.CommitAsync(cancellationToken);
```

Δύο requests ταυτόχρονα, με τον χρόνο μετρημένο από τη στιγμή που στέλνονται: το πρώτο επιστρέφει `2027-01-24` μετά από 2 δευτερόλεπτα και το δεύτερο `2027-01-31` μετά από 4 δευτερόλεπτα. Το δεύτερο περίμενε το lock του πρώτου. Το κλείδωμα επηρεάζει μόνο άλλες αναγνώσεις που κλειδώνουν και εγγραφές: ένα απλό `select` της ίδιας γραμμής εξακολουθεί να μην περιμένει. Όταν κλειδώνεις έτσι, πριν μάθεις αν θα αγγίξει κανείς άλλος τη γραμμή, αυτό λέγεται **pessimistic locking**.

Η **MySQL** έχει το ίδιο `select … for update`. Ο **SQL Server** δεν έχει `for update` στο `select`. Χρησιμοποιεί αντί γι' αυτό το table hint `UPDLOCK`.

### Repeatable Read και retry {#repeatable-read-and-retry}

Στο Repeatable Read, η PostgreSQL δεν αφήνει ένα transaction να γράψει πάνω σε μια γραμμή που άλλαξε αφού πάρθηκε το snapshot του:

| Παράθυρο A | Παράθυρο B |
|---|---|
| `begin isolation level repeatable read;` | `begin isolation level repeatable read;` |
| `select due_on …` → `2027-01-17` | `select due_on …` → `2027-01-17` |
| `update … set due_on = '2027-01-24' …` | |
| | `update … set due_on = '2027-01-24' …` … περιμένει |
| `commit;` | `ERROR:  40001: could not serialize access due to concurrent update` |

Το transaction του B είναι νεκρό και πρέπει να γίνει rollback. Ο κωδικός σφάλματος, `40001`, σημαίνει **serialization failure**: το transaction δεν μπορεί να εφαρμοστεί χωρίς να παραβιάσει το isolation level του. Αν το τρέξεις ξανά από την αρχή, συνήθως θα πετύχει. Γι' αυτό αυτή η διόρθωση χρειάζεται ένα retry loop.

Με το EF Core 10 και τον provider Npgsql 10.0.3, το `40001` δεν φτάνει ως έχει. Το `SaveChangesAsync` πετάει ένα `InvalidOperationException`: «An exception has been raised that is likely due to a transient failure.» Αυτό το exception περιέχει ένα `DbUpdateException`, που περιέχει το `PostgresException` με `SqlState` `40001`. Το `GetBaseException()` επιστρέφει το πιο εσωτερικό exception, το `PostgresException`:

```csharp
static bool IsSerializationFailure(Exception exception)
{
    return exception.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure };
}
```

```csharp
for (var attempt = 1; ; attempt++)
{
    try
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellationToken);
        var task = await db.Tasks.SingleAsync(t => t.Id == id, cancellationToken);
        await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken); // stands in for slow work
        task.DueOn = task.DueOn!.Value.AddDays(7);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Results.Ok(new { task.DueOn, attempt });
    }
    catch (Exception exception) when (IsSerializationFailure(exception) && attempt < 3)
    {
        db.ChangeTracker.Clear();
    }
}
```

Τι να προσέξεις:

- **Ολόκληρο το transaction τρέχει ξανά**, μαζί με την ανάγνωση. Αν ξανατρέξεις μόνο το `SaveChanges`, θα γράψει την ίδια παλιά τιμή.
- **Το `ChangeTracker.Clear()`** ξεχνά το entity με την παλιά τιμή. Χωρίς αυτό, το identity map από το άρθρο για το EF Core θα έδινε πίσω το παλιό αντικείμενο στην επόμενη ανάγνωση.
- **Το `attempt < 3`** σταματά μετά από τρεις προσπάθειες. Η τρίτη αποτυχία φτάνει στον καλούντα ως `500`.

Δύο requests ταυτόχρονα, με τον χρόνο μετρημένο από τη στιγμή που στέλνονται: το πρώτο επιστρέφει `{"dueOn":"2027-01-24","attempt":1}` μετά από 2 δευτερόλεπτα και το δεύτερο `{"dueOn":"2027-01-31","attempt":2}` μετά από 4 δευτερόλεπτα.

Το Repeatable Read της **MySQL** δεν βγάζει αυτό το σφάλμα: στο `UPDATE`, η MySQL χρησιμοποιεί την πιο πρόσφατη εκδοχή που έχει γίνει commit για τη συγκεκριμένη γραμμή, οπότε η χαμένη ενημέρωση περνά σιωπηλά. Το Repeatable Read του **SQL Server** χρησιμοποιεί locks αντί για snapshots. Δύο transactions που διαβάζουν και μετά ενημερώνουν την ίδια γραμμή μπορεί να πέσουν σε deadlock, που ο SQL Server το λύνει κάνοντας το ένα από τα δύο να αποτύχει με το σφάλμα 1205.

### Έλεγξε ένα version όταν γράφεις {#check-a-version-when-writing}

Η τέταρτη διόρθωση δεν κλειδώνει ούτε περιμένει. Καταγράφει σε ποια εκδοχή της γραμμής βασίστηκε μια αλλαγή, και γράφει μόνο αν η γραμμή είναι ακόμα σε εκείνη την εκδοχή. Ο έλεγχος του version είναι αυτός που διορθώνει και το πρόβλημα της αρχής, γι' αυτό παίρνει δικές του ενότητες, ξεκινώντας από την ενότητα [Αλλαγές που απλώνονται σε δύο requests](#edits-that-span-two-requests).

| Διόρθωση | Τι βιώνει το δεύτερο request | Χρειάζεται retry |
|---|---|---|
| Ατομικό `UPDATE` | περιμένει το row lock, μετά χτίζει πάνω στην πρώτη αλλαγή | Όχι |
| `select … for update` | η ανάγνωσή του περιμένει, μετά βλέπει την πρώτη αλλαγή | Όχι |
| Repeatable Read | αποτυγχάνει με `40001`, πετυχαίνει στην επόμενη προσπάθεια | Ναι |
| Έλεγχος version | ενημερώνει μηδέν γραμμές | Το αποφασίζει ο καλών |

## Serializable, όταν ο κανόνας καλύπτει πολλές γραμμές {#serializable-when-the-rule-covers-several-rows}

Το board έχει έναν κανόνα: κανείς δεν παίρνει περισσότερες από τρεις ανοιχτές εργασίες. Το endpoint που αναθέτει μια νέα εργασία μετράει πρώτα:

```csharp
await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
var open = await db.Tasks.CountAsync(t => t.AssigneeId == id && !t.Done, cancellationToken);
if (open >= 3)
{
    return Results.Conflict("This person already has three open tasks.");
}

await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken); // stands in for slow work
db.Tasks.Add(new TaskItem { Title = title, AssigneeId = id, Version = 1 });
await db.SaveChangesAsync(cancellationToken);
await transaction.CommitAsync(cancellationToken);
return Results.Ok();
```

Ο χρήστης 1001 έχει δύο ανοιχτές εργασίες. Δύο requests τρέχουν ταυτόχρονα, και το καθένα:

1. μετρά δύο ανοιχτές εργασίες
2. προσθέτει μία νέα εργασία
3. επιστρέφει `200`

Ο χρήστης 1001 έχει τώρα τέσσερις. Καμία γραμμή δεν ενημερώθηκε δύο φορές, οπότε δεν υπάρχει row lock για να περιμένει κανείς και τίποτα για να πιάσει το Repeatable Read. Στο psql, δύο transactions με Repeatable Read που κάνουν το ίδιο κάνουν επίσης και τα δύο commit, και αφήνουν τέσσερις.

Το υψηλότερο isolation level, το **Serializable**, το πιάνει. Η PostgreSQL παρακολουθεί τι διάβασε κάθε transaction. Αν το αποτέλεσμα δεν θα μπορούσε να έχει βγει τρέχοντας τα transactions το ένα μετά το άλλο, η PostgreSQL κάνει το ένα από αυτά να αποτύχει. Ξεκίνα το transaction με `BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken)`, και το δεύτερο request παίρνει `500`, με αυτό στο log:

```text
Npgsql.PostgresException (0x80004005): 40001: could not serialize access due to read/write dependencies among transactions
```

Στο psql, το σφάλμα έρχεται στο δεύτερο `commit`, με μια υπόδειξη: «The transaction might succeed if retried.» Όταν τρέξει ξανά, το transaction μετράει τις τρεις εργασίες που υπάρχουν πλέον και αρνείται. Αυτό είναι ο κανόνας που δουλεύει.

Κάποιοι πιστεύουν ότι το Serializable είναι απλώς ένα πιο αργό Read Committed. Αυτό που αλλάζει είναι ποια transactions αποτυγχάνουν. Κάθε transaction σε αυτό το επίπεδο μπορεί να πάρει `40001` και χρειάζεται το retry loop της προηγούμενης ενότητας. Η PostgreSQL πρέπει επίσης να είναι προσεκτική σχετικά με το από ποιες γραμμές εξαρτάται ένα transaction. Στο psql, δύο transactions με Serializable που μετρούσαν και πρόσθεταν για διαφορετικούς χρήστες, τον 1001 και τον 1002, συγκρούστηκαν παρ' όλα αυτά, και το ένα απέτυχε. Χρησιμοποίησέ το όπου ένας κανόνας απλώνεται σε πολλές γραμμές, και κράτα αυτά τα transactions μικρά.

## Κράτα τα transactions σύντομα {#keep-transactions-short}

Ένα transaction κρατά τη σύνδεσή του, και κάθε row lock που παίρνει, μέχρι να κάνει commit ή rollback. Βάλε την καθυστέρηση των δύο δευτερολέπτων της αναβολής με κλείδωμα μέσα στο transaction, εκεί όπου σε πραγματικό κώδικα μπορεί να βρίσκεται μια κλήση σε άλλο service. Μετά στείλε τρία requests ταυτόχρονα:

```text
request 2: 200 after 2.00s
request 3: 200 after 4.01s
request 1: 200 after 6.01s
```

Έτρεξαν το ένα μετά το άλλο, και το καθένα περίμενε το lock του προηγούμενου. Ένα δευτερόλεπτο μετά, το view `pg_stat_activity` της PostgreSQL, που απαριθμεί κάθε session, έδειχνε αυτό:

```text
        state        | wait_event_type |  wait_event
---------------------+-----------------+---------------
 active              | Lock            | transactionid
 active              | Lock            | tuple
 idle in transaction | Client          | ClientRead
```

Ένα session κρατά το lock και κάθεται σε κατάσταση **idle in transaction**. Η PostgreSQL περιμένει την εφαρμογή να στείλει την επόμενη εντολή. Στο μεταξύ, η εφαρμογή περιμένει την αργή της κλήση. Τα άλλα δύο sessions περιμένουν το lock εκείνου του session. Όπως έδειξε το [άρθρο για το async](/dump/blog/aspnet-core-async-and-the-thread-pool/), ένα `await` επιστρέφει το thread, αλλά δεν επιστρέφει τη σύνδεση ούτε το lock.

Γι' αυτό, μέσα σε ένα transaction κάνε μόνο δουλειά στη βάση. Κάνε αυτά πριν από το `BeginTransactionAsync` ή μετά το `CommitAsync`:

- κλήσεις σε άλλα services
- αποστολή emails
- αργούς υπολογισμούς

Και μην περιμένεις ποτέ έναν άνθρωπο όσο ένα transaction είναι ανοιχτό.

## Αλλαγές που απλώνονται σε δύο requests {#edits-that-span-two-requests}

Πίσω στην Alice και τον Bob. Η αλλαγή τους δεν είναι μια ανάγνωση και μια εγγραφή μέσα σε ένα request. Το request του Bob φόρτωσε την εργασία όταν άνοιξε τον editor. Η αποθήκευσή του είναι ξεχωριστό request, ίσως λεπτά αργότερα. Αυτό αποκλείει τις προηγούμενες διορθώσεις.

Ίσως σκεφτείς ότι ο editor θα μπορούσε να κλειδώσει τη γραμμή όταν ανοίγει. Ένα `GET` και ένα `PUT` όμως είναι ξεχωριστά requests, με ξεχωριστές συνδέσεις και transactions. Η προηγούμενη ενότητα έδειξε γιατί ένα transaction δεν πρέπει ποτέ να περιμένει έναν άνθρωπο να τελειώσει την πληκτρολόγηση. Άλλοι υποθέτουν ότι το EF Core ήδη προστατεύει από αυτό, αφού το `SaveChanges` στέλνει μόνο τις στήλες που άλλαξαν. Το EF Core όντως συγκρίνει, αλλά με τη γραμμή όπως είναι τώρα. Ο παλιός τίτλος του Bob διαφέρει από τον νέο τίτλο της Alice, οπότε μετράει ως αλλαγή και στέλνεται.

Αυτό που χρειάζεται είναι ένας τρόπος να καταλάβεις, τη στιγμή της αποθήκευσης, ότι τα δεδομένα στα οποία βασίστηκε η αλλαγή του Bob έχουν αλλάξει από τότε που τα φόρτωσε. Γι' αυτό υπάρχει η στήλη `version`. Κάθε εγγραφή στη γραμμή αυξάνει την τιμή αυτής της στήλης. Κάθε αλλαγή λέει από ποιο version ξεκίνησε:

```sql
update tasks set title = $1, due_on = $2, version = version + 1
where id = $3 and version = $4
returning version;
```

Αν η εργασία είναι ακόμα στο version που φόρτωσε ο editor, το update ταιριάζει σε μία γραμμή και το `returning` στέλνει πίσω το νέο version. Αν κάποιος αποθήκευσε στο μεταξύ, το `version = $4` δεν ταιριάζει σε τίποτα. Το update αλλάζει μηδέν γραμμές. Μηδέν γραμμές μπορεί επίσης να σημαίνει ότι η εργασία διαγράφηκε, οπότε έλεγξε αν υπάρχει ακόμα για να ξεχωρίσεις το «δεν βρέθηκε» από το «άλλαξε».

Αυτή η προσέγγιση λέγεται **optimistic concurrency**. Δεν κλειδώνει τίποτα και υποθέτει ότι οι συγκρούσεις είναι σπάνιες. Ελέγχει όμως την τελευταία στιγμή και αρνείται την εγγραφή όταν έγινε σύγκρουση. Το optimistic concurrency παραμένει ασφαλές όταν δύο updates με έλεγχο version φτάνουν την ίδια στιγμή:

| Παράθυρο A | Παράθυρο B |
|---|---|
| `begin;` | |
| `update tasks set title = 'Write the API docs, part 2', version = version + 1 where id = 41 and version = 1;` → `UPDATE 1` | |
| | `update tasks set title = 'Document the API', version = version + 1 where id = 41 and version = 1;` … περιμένει |
| `commit;` | … → `UPDATE 0`, μετά από 2,6 s |

Στο Read Committed, το B πέρασε από τέσσερα βήματα:

1. Περίμενε το row lock του A.
2. Ξαναέλεγξε το `where` του πάνω στη γραμμή που έκανε commit το A.
3. Βρήκε version 2.
4. Δεν ενημέρωσε τίποτα.

Ο **SQL Server** ελέγχει τη συνθήκη με τον ίδιο τρόπο. Ένα `UPDATE` εκεί διαλέγει τις γραμμές του από τα πιο πρόσφατα δεδομένα που έχουν γίνει commit, ακόμα και με το `READ_COMMITTED_SNAPSHOT` ενεργό. Έτσι ένα update με έλεγχο version δουλεύει χωρίς αυστηρότερο isolation level.

## Optimistic concurrency με το EF Core {#optimistic-concurrency-with-ef-core}

Το EF Core κάνει τον έλεγχο του version για σένα μόλις σημειώσεις την ιδιότητα ως **concurrency token**:

```csharp
protected override void OnModelCreating(ModelBuilder modelBuilder)
{
    modelBuilder.Entity<TaskItem>().Property(t => t.CreatedAt).HasDefaultValueSql("now()");
    modelBuilder.Entity<TaskItem>().Property(t => t.Version).IsConcurrencyToken();
}
```

Αν βάλεις `[ConcurrencyCheck]` στην ιδιότητα, κάνει το ίδιο. Από εκεί και πέρα, κάθε `UPDATE` που στέλνει το EF Core για μια εργασία περιλαμβάνει στο `WHERE` το version που φόρτωσε:

```sql
UPDATE tasks SET due_on = @p0, title = @p1, version = @p2
WHERE id = @p3 AND version = @p4;
```

Το EF Core συγκρίνει, αλλά δεν αυξάνει το version για σένα. Αυτή είναι δουλειά του κώδικά σου, με `task.Version++` πριν την αποθήκευση. Αν το `UPDATE` δεν αλλάξει καμία γραμμή, το `SaveChanges` πετάει `DbUpdateConcurrencyException`:

```text
The database operation was expected to affect 1 row(s), but actually affected 0 row(s); data may have been modified or deleted since entities were loaded.
```

Μια φυσική υπόθεση είναι ότι αρκεί να φορτώσεις την εργασία και να συγκρίνεις το version της στη C#. Βάλε μια παύση δύο δευτερολέπτων ανάμεσα σε αυτή τη σύγκριση και το `SaveChanges`. Μετά στείλε τις αποθηκεύσεις της Alice και του Bob την ίδια στιγμή, και τις δύο με βάση το version 1. Και οι δύο περνούν τη σύγκριση στη C#, γιατί και οι δύο φόρτωσαν το version 1. Το `UPDATE` της Alice τρέχει πρώτο και παίρνει `204`. Το `UPDATE` του Bob, με `WHERE … AND version = 1`, δεν ταιριάζει σε τίποτα, οπότε το EF Core πετάει exception. Μόνο ο έλεγχος μέσα στο `UPDATE` είναι αξιόπιστος, γιατί μόνο εκεί ο έλεγχος και η εγγραφή γίνονται σε ένα βήμα.

### Κάθε εγγραφή πρέπει να αυξάνει το version {#every-write-must-increase-the-version}

Το version δουλεύει μόνο αν κάθε αλλαγή στη γραμμή το αυξάνει, μαζί και οι εγγραφές που δεν περνούν από το change tracking. Η ατομική αναβολή από πριν δεν το αυξάνει. Γι' αυτό αυτή η σειρά γεγονότων πάει στραβά:

1. Ένας editor φορτώνει την εργασία 44 στο version 1.
2. Η αναβολή τρέχει με `ExecuteUpdate` και μεταθέτει την προθεσμία στις 24 Ιανουαρίου χωρίς να αγγίξει το version.
3. Ο editor αποθηκεύει τον νέο τίτλο της εργασίας και στέλνει «version 1», το version που είχε φορτώσει.

Το αποτέλεσμα:

```text
editor saves the title with If-Match "1": 204
{"id":44,"title":"Plan the release notes properly","done":true,"dueOn":"2027-01-17","version":2}
```

Ο έλεγχος πέρασε. Η παλιά προθεσμία του editor αναίρεσε την αναβολή. Αύξησε το version και στο μαζικό update:

```csharp
var changed = await db.Tasks
    .Where(t => t.Id == id)
    .ExecuteUpdateAsync(s => s
        .SetProperty(t => t.DueOn, t => t.DueOn!.Value.AddDays(7))
        .SetProperty(t => t.Version, t => t.Version + 1), cancellationToken);
```

Έτσι, η ίδια αποθήκευση με παλιά δεδομένα απορρίπτεται, και η αναβολή μένει.

Η PostgreSQL έχει επίσης μια κρυφή στήλη συστήματος, το `xmin`, που αλλάζει μόνη της σε κάθε εγγραφή. Το Npgsql μπορεί να τη χρησιμοποιήσει ως concurrency token αντί για μια στήλη που συντηρείς εσύ. Το `xmin` υπάρχει μόνο στην PostgreSQL, οπότε δεν μεταφέρεται σε άλλες βάσεις. Το αντίστοιχο του **SQL Server** είναι μια στήλη `rowversion`. Μια απλή ακέραια στήλη που συντηρείς εσύ δουλεύει το ίδιο σε κάθε μηχανή.

## Το version φτάνει στον client ως ETag {#the-version-reaches-the-client-as-an-etag}

Ο editor πρέπει να στείλει πίσω το version που φόρτωσε. Το HTTP έχει ήδη θέση γι' αυτό. Το [άρθρο για το caching](/dump/blog/caching-static-files-and-requests/) χρησιμοποίησε ένα **ETag**, μια ετικέτα για μία εκδοχή μιας απάντησης, ώστε ο browser να μπορεί να ζητήσει «στείλ' το μόνο αν άλλαξε» με το `If-None-Match`. Η ίδια ετικέτα δουλεύει και προς την άλλη κατεύθυνση: ένα request με **`If-Match`** λέει «κάν' το μόνο αν το τρέχον ETag είναι ακόμα αυτό».

Το endpoint `GET` στέλνει το version ως ETag:

```csharp
app.MapGet("/tasks/{id:int}", async (int id, TaskBoardDb db, HttpContext context, CancellationToken cancellationToken) =>
{
    var task = await db.Tasks
        .Where(t => t.Id == id)
        .Select(t => new TaskDetails(t.Id, t.Title, t.Done, t.DueOn, t.Version))
        .SingleOrDefaultAsync(cancellationToken);
    if (task is null)
    {
        return Results.NotFound();
    }

    context.Response.Headers.ETag = $"\"{task.Version}\"";
    return Results.Ok(task);
});
```

Ένα ETag γράφεται σε διπλά εισαγωγικά, οπότε το version 3 γίνεται `"3"`. Εδώ το version υπάρχει και στο σώμα JSON, κάτι που δεν βλάπτει. Το header είναι αυτό που χρησιμοποιεί το HTTP.

Το endpoint `PUT` προστατεύει την αποθήκευση με τρεις τρόπους:

1. Απαιτεί `If-Match`.
2. Το ελέγχει.
3. Αφήνει το concurrency token να πιάσει ό,τι συμβεί μετά τον έλεγχο.

Αυτό είναι το endpoint:

```csharp
app.MapPut("/tasks/{id:int}", async (int id, TaskEdit edit, HttpContext context, TaskBoardDb db, CancellationToken cancellationToken) =>
{
    var ifMatch = context.Request.GetTypedHeaders().IfMatch;
    if (ifMatch.Count == 0)
    {
        return Results.Problem("Send the task's ETag in an If-Match header.", statusCode: StatusCodes.Status428PreconditionRequired);
    }

    var task = await db.Tasks.SingleOrDefaultAsync(t => t.Id == id, cancellationToken);
    if (task is null)
    {
        return Results.NotFound();
    }

    var current = new EntityTagHeaderValue($"\"{task.Version}\"");
    if (!Matches(ifMatch, current))
    {
        return Results.Problem("The task changed after you loaded it. Load it again and reapply your edit.", statusCode: StatusCodes.Status412PreconditionFailed);
    }

    task.Title = edit.Title;
    task.DueOn = edit.DueOn;
    task.Version++;

    try
    {
        await db.SaveChangesAsync(cancellationToken);
    }
    catch (DbUpdateConcurrencyException)
    {
        return Results.Problem("The task changed after you loaded it. Load it again and reapply your edit.", statusCode: StatusCodes.Status412PreconditionFailed);
    }

    context.Response.Headers.ETag = $"\"{task.Version}\"";
    return Results.NoContent();
});

static bool Matches(IList<EntityTagHeaderValue> ifMatch, EntityTagHeaderValue current)
{
    foreach (var tag in ifMatch)
    {
        if (tag.Equals(EntityTagHeaderValue.Any) || tag.Compare(current, useStrongComparison: true))
        {
            return true;
        }
    }

    return false;
}
```

Το `TaskEdit` είναι `public record TaskEdit(string Title, DateOnly? DueOn);`. Το `EntityTagHeaderValue` έρχεται από το `Microsoft.Net.Http.Headers`. Τι να προσέξεις:

- **Το `GetTypedHeaders().IfMatch`** διαβάζει το header σε μια λίστα, γιατί το `If-Match` μπορεί να μεταφέρει πολλές ετικέτες.
- **Χωρίς `If-Match`, η απάντηση είναι `428 Precondition Required`.** Αν δεχόταν μια αποθήκευση χωρίς αυτό, θα επέστρεφε το «κερδίζει η τελευταία εγγραφή» για κάθε client που ξεχνά το header.
- **Αν ο έλεγχος του `If-Match` με το τρέχον ETag αποτύχει, η απάντηση είναι `412 Precondition Failed`,** πριν γραφτεί οτιδήποτε. Το `catch` για το `DbUpdateConcurrencyException` καλύπτει μια αποθήκευση που φτάνει ανάμεσα σε αυτόν τον έλεγχο και το `UPDATE`.
- **Το `Results.Problem`** στέλνει μια σύντομη εξήγηση σε JSON, ώστε ο client να ξεχωρίζει τις δύο περιπτώσεις.
- **Η απάντηση μεταφέρει το νέο ETag**, ώστε ο editor να συνεχίσει τις αλλαγές χωρίς να ξαναφορτώσει.

Αυτό είναι το σενάριο της αρχής, ξανά, απέναντι σε αυτό το endpoint:

```bash
curl -i http://localhost:5000/tasks/41
```

```text
HTTP/1.1 200 OK
ETag: "1"
```

Η Alice αποθηκεύει με `If-Match: "1"`:

```bash
curl -i -X PUT -H 'Content-Type: application/json' -H 'If-Match: "1"' \
  -d '{"title":"Write the API reference","dueOn":"2027-01-17"}' http://localhost:5000/tasks/41
```

```text
HTTP/1.1 204 No Content
ETag: "2"
```

Ο Bob αποθηκεύει την προθεσμία του, ακόμα με το `"1"` που φόρτωσε:

```text
HTTP/1.1 412 Precondition Failed
Content-Type: application/problem+json

{"type":"https://tools.ietf.org/html/rfc9110#section-15.5.13","title":"Precondition Failed","status":412,"detail":"The task changed after you loaded it. Load it again and reapply your edit."}
```

Χωρίς καθόλου `If-Match`:

```text
HTTP/1.1 428 Precondition Required
Content-Type: application/problem+json

{"title":"Precondition Required","status":428,"detail":"Send the task's ETag in an If-Match header."}
```

Ο editor του Bob ξαναφορτώνει και παίρνει τον τίτλο της Alice και `ETag: "2"`. Ο editor αποθηκεύει ξανά την προθεσμία του με `If-Match: "2"`. Αυτή η αποθήκευση παίρνει `204` και `ETag: "3"`, και η εργασία έχει και τις δύο αλλαγές.

Μερικές λεπτομέρειες του `If-Match` που το endpoint χειρίζεται μέσω του `Matches`:

| Τιμή `If-Match` | Αποτέλεσμα | Γιατί |
|---|---|---|
| `"3"` στο version 3 | ταιριάζει | η ίδια ετικέτα |
| `W/"3"` | `412` | το `W/` σημειώνει μια **weak** (ασθενή) ετικέτα, και το `If-Match` δέχεται μόνο ακριβή ταιριάσματα με ισχυρή σύγκριση (strong comparison) |
| `"1", "3"` | ταιριάζει | μια λίστα ταιριάζει αν ταιριάζει οποιαδήποτε ετικέτα της |
| `*` | ταιριάζει | «όποιο κι αν είναι το τρέχον version», οπότε προστατεύει μόνο από εργασία που λείπει |
| `3`, χωρίς εισαγωγικά | `428` | δεν είναι έγκυρη ετικέτα, οπότε το header διαβάζεται ως κενό |

### Από τον browser {#from-the-browser}

Αν ο editor τρέχει σε άλλο origin, ισχύει το CORS, όπως εξηγεί το [άρθρο για το HTTP, από το TCP ως το fetch](/dump/blog/http-from-tcp-to-fetch/). Δύο μέρη της πολιτικής μετράνε εδώ. Το `ETag` δεν είναι από τα headers απάντησης που μπορεί να διαβάσει ένα script από προεπιλογή, οπότε το API πρέπει να το εκθέσει. Χωρίς αυτό, το `response.headers.get("ETag")` επιστρέφει `null` στον browser. Και το `If-Match` δεν είναι από τα headers που ο browser στέλνει χωρίς να ρωτήσει πρώτα το API. Έτσι, για ένα `PUT` που το μεταφέρει, ο browser στέλνει πρώτα ένα preflight. Στην απάντηση του preflight, το API πρέπει να επιτρέψει το header `If-Match`. Χωρίς αυτό, ο browser δεν στέλνει ποτέ το `PUT`. Στο ASP.NET Core:

```csharp
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins("http://localhost:4200")
        .WithMethods("GET", "PUT")
        .WithHeaders("Content-Type", "If-Match")
        .WithExposedHeaders("ETag")));
```

και `app.UseCors();` μετά το `builder.Build()`.

### Τι κάνει ο client με ένα 412 {#what-the-client-does-on-412}

Ένα `412` σημαίνει ότι κάποιος άλλος αποθήκευσε πρώτος. Ο editor δεν πρέπει να πετάξει τη δουλειά του ανθρώπου. Ούτε πρέπει να ξαναστείλει αυτόματα με το νέο ETag, γιατί αυτό είναι ακριβώς η αντικατάσταση που ο έλεγχος υπάρχει για να αποτρέψει. Αντί γι' αυτό:

1. Κράτα το πρόχειρο, όπως κάνει ο editor στο [άρθρο για τις φόρμες και το validation](/dump/blog/forms-and-validation/) όταν μια αποθήκευση αποτυγχάνει.
2. Φόρτωσε την τρέχουσα εργασία.
3. Δείξε τι άλλαξε.
4. Άφησε τον άνθρωπο να εφαρμόσει ξανά την αλλαγή του.

## Πίσω στον τίτλο που χάθηκε {#back-to-the-vanished-title}

Ο τίτλος της Alice χάθηκε επειδή η αποθήκευση του Bob χτίστηκε πάνω σε δεδομένα που ήταν ήδη παλιά πριν ξεκινήσει το request του. Κάθε `UPDATE` ήταν σωστό, οπότε κανένα transaction ή isolation level δεν θα μπορούσε να δει το πρόβλημα. Τα transactions προστατεύουν τη δουλειά μέσα σε ένα request. Αυτή η σύγκρουση απλώθηκε σε δύο requests και δύο ανθρώπους. Αυτό που τη σταματά είναι ένα version στη γραμμή:

1. που στέλνεται στον editor ως ETag
2. που στέλνεται πίσω ως `If-Match`
3. που ελέγχεται στην ίδια εντολή που γράφει

Η αποθήκευση του Bob τότε παίρνει `412`. Ο editor του ξαναφορτώνει, και επιζούν και οι δύο αλλαγές.

1. **Βάλε τις εντολές που πρέπει να πετύχουν μαζί** σε ένα transaction, σε μία σύνδεση, και κάνε το dispose με `await using`.
2. **Μη διαβάζεις, υπολογίζεις και γράφεις** όταν ένα `UPDATE` μπορεί να κάνει τον υπολογισμό.
3. **Όταν η λογική πρέπει να τρέξει στη C#,** κλείδωσε τη γραμμή με `for update`, ή χρησιμοποίησε Repeatable Read με retry loop.
4. **Κράτα στα transactions μόνο δουλειά στη βάση**, και κράτα τα σύντομα.
5. **Για αλλαγές που απλώνονται σε πολλά requests:**
   - δώσε στη γραμμή ένα version
   - αύξανέ το σε κάθε εγγραφή
   - στείλ' το ως ETag
   - απαίτησε `If-Match`

## Έλεγξε την κατανόησή σου {#check-your-understanding}

1. **Δύο requests φορτώνουν το καθένα την εργασία 41 σε Read Committed, προσθέτουν επτά μέρες στην προθεσμία της και αποθηκεύουν, ταυτόχρονα. Ποια είναι η τελική ημερομηνία, και γιατί;** Μία εβδομάδα αργότερα, όχι δύο. Και τα δύο διαβάζουν την ίδια ημερομηνία, και στο Read Committed η ανάγνωση δεν κλειδώνει, οπότε η δεύτερη εγγραφή αντικαθιστά την πρώτη: μια χαμένη ενημέρωση.
2. **Ποια από αυτές τις διορθώσεις χρειάζεται retry loop;**
   - ένα ατομικό `UPDATE`
   - το `select … for update`
   - το Repeatable Read
   - το Serializable

   Το Repeatable Read και το Serializable. Εντοπίζουν τη σύγκρουση κάνοντας ένα transaction να αποτύχει με `40001`. Οι άλλες δύο κάνουν αντί γι' αυτό το δεύτερο transaction να περιμένει.
3. **Γιατί ένα row lock που παίρνεται κατά τον χειρισμό του `GET` δεν μπορεί να προστατεύσει το `PUT` που έρχεται αργότερα;** Το lock ανήκει σε ένα transaction, και το transaction του `GET` τελειώνει μαζί με το request του. Αν το κρατούσες ανοιχτό μέχρι να αποθηκεύσει ο άνθρωπος, θα κρατούσες μια σύνδεση και ένα lock για λεπτά και θα μπλόκαρες όλους τους άλλους.
4. **Ένας client στέλνει `If-Match: "4"`, και η εργασία είναι στο version 5. Τι πρέπει να κάνει ο server, και τι ο client;** Ο server απαντά `412 Precondition Failed` χωρίς να αποθηκεύσει. Ο client:
   1. κρατά το πρόχειρο του ανθρώπου
   2. ξαναφορτώνει την εργασία
   3. δείχνει τι άλλαξε
   4. τον αφήνει να εφαρμόσει ξανά την αλλαγή του

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- Τεκμηρίωση της PostgreSQL 18: [transactions](https://www.postgresql.org/docs/18/tutorial-transactions.html), [εισαγωγή στο MVCC](https://www.postgresql.org/docs/18/mvcc-intro.html), [transaction isolation](https://www.postgresql.org/docs/18/transaction-iso.html), [ρητό κλείδωμα](https://www.postgresql.org/docs/18/explicit-locking.html), [χειρισμός serialization failures](https://www.postgresql.org/docs/18/mvcc-serialization-failure-handling.html).
- [Npgsql: transactions](https://www.npgsql.org/doc/basic-usage.html#basic-transactions) και [concurrency tokens στον provider του EF Core](https://www.npgsql.org/efcore/modeling/concurrency.html).
- Τεκμηρίωση του EF Core: [transactions](https://learn.microsoft.com/en-us/ef/core/saving/transactions) και [χειρισμός συγκρούσεων concurrency](https://learn.microsoft.com/en-us/ef/core/saving/concurrency).
- [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html): ETag, `If-Match` και `412 Precondition Failed`. [RFC 6585](https://www.rfc-editor.org/rfc/rfc6585.html#section-3): `428 Precondition Required`.
- SQL Server: [οδηγός για το κλείδωμα των transactions και το row versioning](https://learn.microsoft.com/en-us/sql/relational-databases/sql-server-transaction-locking-and-row-versioning-guide?view=sql-server-ver17). MySQL 8.4: [isolation levels των transactions](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) και [αναγνώσεις με κλείδωμα](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html).
