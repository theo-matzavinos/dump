---
title: "Δύο εκδόσεις, μία βάση: αλλαγή του schema χωρίς να σπάσει η εφαρμογή που τρέχει"
description: "Γιατί ένα migration που είναι σωστό για τον νέο κώδικα σπάει την έκδοση που τρέχει ακόμα, πώς χωρίζεις μια αλλαγή που σπάει τη συμβατότητα σε releases expand, migrate και contract με EF Core migrations, και πώς τρέχεις κάθε migration σε μια ζωντανή βάση PostgreSQL χωρίς να κολλήσει το API."
pubDate: "2026-10-20T12:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - ef-core
  - postgresql
audience:
  - backend
---

Το task board αποκτά μια στήλη «Σε εξέλιξη». Μέχρι τώρα μια εργασία ήταν είτε ανοιχτή είτε ολοκληρωμένη, και αυτό αποθηκευόταν σε ένα boolean `done`. Έτσι η αλλαγή αντικαθιστά το `done` με ένα `status` που έχει τρεις τιμές:

- προς εκτέλεση
- σε εξέλιξη
- ολοκληρωμένη

Η αλλαγή βγαίνει σε τρία βήματα:

1. Αλλάζεις το entity.
2. Το EF Core παράγει ένα migration.
3. Το deployment εφαρμόζει το migration λίγα δευτερόλεπτα πριν ξεκινήσει η νέα έκδοση της εφαρμογής, ενώ η τρέχουσα έκδοση απαντά ακόμα σε requests.

Από εκείνη τη στιγμή, κάθε request για εργασίες προς την τρέχουσα έκδοση αποτυγχάνει με `500`. Η νέα έκδοση ξεκινά και δουλεύει. Κάθε εργασία που ήταν ολοκληρωμένη όμως φαίνεται τώρα «Προς εκτέλεση»: και οι 799.521.

Το migration έκανε ακριβώς ό,τι χρειαζόταν ο νέος κώδικας. Έτρεξε όμως ενώ η τρέχουσα έκδοση, που διαβάζει ακόμα το `done`, εξυπηρετούσε requests. Επιπλέον το EF Core μετέτρεψε την αλλαγή σε διαγραφή της στήλης `done` και προσθήκη της στήλης `status`, οπότε τίποτα δεν μετέφερε τις παλιές τιμές. Ο πιο απλός ασφαλής τρόπος να κάνεις την ίδια αλλαγή θέλει τέσσερα releases. Το καθένα δουλεύει με την έκδοση που τρέχει ακόμα δίπλα του.

Θα χρειαστείς:

- το [EF Core στο παρασκήνιο](/dump/blog/ef-core-behind-the-scenes/) για το `DbContext`, το change tracking και το τι στέλνει το `SaveChanges`
- το [άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/) για τα transactions, τα locks, τη στήλη version και το `412` που προκύπτει από αυτή
- το [άρθρο για την SQL](/dump/blog/sql-indexes-and-parameters/), που έφτιαξε τη βάση και εξηγεί τους πίνακες και τα indexes

## Περιεχόμενα {#contents}

1. [Στήσε το παράδειγμα](#set-up-the-example)
2. [Migrations: αλλαγές του schema ως κώδικας](#migrations-schema-changes-as-code)
3. [Η αλλαγή που σπάει την έκδοση που τρέχει](#the-change-that-breaks-the-running-version)
4. [Expand, migrate, contract](#expand-migrate-contract)
5. [Release 1: πρόσθεσε το status και γράφε τιμές και στις δύο στήλες](#release-1-add-the-status-and-write-both-columns)
6. [Release 2: αντίγραψε τα δεδομένα και διάβαζε πλέον το status](#release-2-copy-the-data-and-switch-reads)
7. [Releases 3 και 4: σταμάτα να χρησιμοποιείς το done και μετά σβήσ' το](#releases-3-and-4-stop-using-done-then-drop-it)
8. [Πώς τρέχεις ένα migration ενώ η εφαρμογή εξυπηρετεί requests](#running-a-migration-against-the-live-app)
9. [Χωρίς EF Core migrations](#without-ef-core-migrations)
10. [Πίσω στη στήλη «Σε εξέλιξη»](#back-to-the-in-progress-column)

## Στήσε το παράδειγμα {#set-up-the-example}

Τα παραδείγματα τρέχουν στο περιβάλλον `Production` και χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- EF Core 10.0.4 μέσω Npgsql.EntityFrameworkCore.PostgreSQL 10.0.3
- EFCore.NamingConventions 10.0.1
- το εργαλείο `dotnet-ef` 10.0.4
- PostgreSQL 18.6

Ο κώδικας είναι το task board οργανωμένο σε slices από το τέλος του [άρθρου για τα idempotency keys](/dump/blog/idempotency-keys-and-repeated-requests/), χωρίς την τεχνητή καθυστέρηση τριών δευτερολέπτων που είχε εκεί. Το [άρθρο για την οργάνωση σε layers και σε slices](/dump/blog/layered-and-sliced-code-organization/) και το [άρθρο για τα endpoints](/dump/blog/resource-style-and-action-style-endpoints/) συγκρίνουν τη δομή του και το στυλ των endpoints του με τις εναλλακτικές.

Η βάση είναι το εκατομμύριο εργασίες του άρθρου για την SQL, μαζί με τις στήλες που πρόσθεσαν μεταγενέστερα άρθρα. Μέχρι τώρα, κάθε τέτοια αλλαγή ήταν ένα SQL script στον φάκελο `db/` του repository, όπως το `db/002-add-priority.sql`, που κάποιος έτρεχε με το χέρι.

Για να παίξουν τον ρόλο ενός deployment, δύο αντίγραφα της εφαρμογής τρέχουν ταυτόχρονα στην ίδια βάση, ένα στο port 5080 και ένα στο port 5081. Έτσι βλέπεις τι συμβαίνει ενώ και η παλιά και η νέα έκδοση εξυπηρετούν requests.

Αυτά είναι εκτός του σκοπού αυτού του άρθρου:

- η αφαίρεση πεδίων από το API
- οι πλατφόρμες deployment
- τα εργαλεία που ξαναγράφουν πολύ μεγάλους πίνακες online
- παραδείγματα για SQL Server ή MySQL που μπορείς να τρέξεις

## Migrations: αλλαγές του schema ως κώδικας {#migrations-schema-changes-as-code}

Ένα **migration** είναι μια κλάση C# με δύο μεθόδους. Η `Up` αλλάζει το schema. Η `Down` αναιρεί την αλλαγή. Το EF Core το παράγει συγκρίνοντας το τρέχον model σου, δηλαδή τις κλάσεις των entities και τη ρύθμισή τους, με ένα snapshot του model που αποθηκεύτηκε όταν δημιουργήθηκε το προηγούμενο migration. Κάθε βάση καταγράφει τα migrations που έχουν ήδη εφαρμοστεί σε έναν πίνακα που λέγεται `__EFMigrationsHistory`, οπότε το EF Core ξέρει ποια εκκρεμούν ακόμα.

Η εντολή `dotnet ef` δημιουργεί και εφαρμόζει migrations. Εγκατάστησέ την ως local tool, ώστε το repository να ορίζει συγκεκριμένη έκδοση. Πρόσθεσε επίσης στο project το πακέτο για το design time:

```bash
dotnet new tool-manifest
dotnet tool install dotnet-ef --version 10.0.4
dotnet add TaskBoard package Microsoft.EntityFrameworkCore.Design --version 10.0.4
```

Το πρώτο migration περιγράφει τη βάση όπως είναι ήδη. Συνήθως λέγεται **baseline**:

```bash
dotnet ef migrations add Baseline --project TaskBoard
```

Αυτό γράφει τρία αρχεία στο `TaskBoard/Migrations/`:

- Το `20261020133632_Baseline.cs`, 100 γραμμές, που η `Up` του δημιουργεί κάθε πίνακα.
- Το `20261020133632_Baseline.Designer.cs`, το model όπως ήταν όταν δημιουργήθηκε αυτό το migration.
- Το `TaskBoardDbModelSnapshot.cs`, το τελευταίο model. Το επόμενο `migrations add` συγκρίνει το τρέχον model με αυτό.

Ένα κομμάτι της `Up`:

```csharp
migrationBuilder.CreateTable(
    name: "tasks",
    columns: table => new
    {
        id = table.Column<int>(type: "integer", nullable: false)
            .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
        title = table.Column<string>(type: "text", nullable: false),
        done = table.Column<bool>(type: "boolean", nullable: false),
        // …
```

Τι να προσέξεις:

- Το timestamp στο όνομα του αρχείου ορίζει τη σειρά των migrations. Το όνομα της κλάσης ακολουθεί.
- Τα ονόματα των στηλών είναι σε snake_case επειδή το model χρησιμοποιεί το EFCore.NamingConventions.
- Η `Up` δημιουργεί τους πίνακες, κάτι σωστό για μια άδεια βάση και λάθος για αυτή. Το `dotnet ef database update` στην υπάρχουσα βάση αποτυγχάνει με `42P07: relation "users" already exists`.

Άρα το baseline πρέπει να καταγραφεί ως εφαρμοσμένο χωρίς να τρέξει. Η τεκμηρίωση του EF Core δεν έχει διαδικασία γι' αυτό. Το πιο κοντινό είναι ένα βήμα στις συμβουλές της για το squashing των migrations: «Βάλε μία γραμμή στο ιστορικό των migrations». Οι στήλες του πίνακα είναι κι αυτές σε snake_case εδώ:

```sql
create table if not exists "__EFMigrationsHistory" (
    migration_id character varying(150) not null,
    product_version character varying(32) not null,
    constraint pk___ef_migrations_history primary key (migration_id)
);

insert into "__EFMigrationsHistory" (migration_id, product_version)
values ('20261020133632_Baseline', '10.0.4');
```

Μετά από αυτό, το `dotnet ef migrations list` δείχνει το baseline ως εφαρμοσμένο. Το επόμενο migration είναι το πρώτο που τρέχει.

### Όταν το model και η βάση διαφωνούν {#when-the-model-and-the-database-disagree}

Το baseline περιγράφει αυτό που λέει το model, και αυτό δεν είναι ακριβώς ό,τι δημιούργησαν τα scripts που γράφτηκαν με το χέρι. Αν χτίσεις μια βάση από τα migrations και τη συγκρίνεις με την πραγματική, με `pg_dump --schema-only` και στις δύο, βλέπεις τις διαφορές:

| | Πραγματική βάση | Χτισμένη από το baseline |
|---|---|---|
| Ονόματα primary keys | `tasks_pkey` | `pk_tasks` |
| Defaults στα `done`, `version`, `tags`, `priority`, `active` | ναι | κανένα |
| Στήλες identity | `generated always` | `generated by default` |
| Μοναδικό email | `users_email_key` | λείπει |
| Index για τις εργασίες ενός ατόμου | `(assignee_id, due_on)` | `ix_tasks_assignee_id` μόνο στο `assignee_id` |

Αυτό έχει δύο συνέπειες. Μια βάση που χτίζεται από τα migrations, για tests ή για ένα νέο περιβάλλον, δεν είναι ίδια με τη βάση του production. Επίσης, ένα μεταγενέστερο migration που αναφέρεται σε κάτι με το όνομα που του έδωσε το EF Core αποτυγχάνει στο production. Η αλλαγή του foreign key του assignee σε `ON DELETE SET NULL` παρήγαγε `ALTER TABLE tasks DROP CONSTRAINT fk_tasks_users_assignee_id;`. Αυτή η εντολή δούλεψε στη βάση που χτίστηκε από τα migrations. Στην πραγματική απέτυχε με `42704: constraint "fk_tasks_users_assignee_id" of relation "tasks" does not exist`. Αν συγκρίνεις τις δύο εξόδους του `pg_dump` πριν βασιστείς στο baseline, βλέπεις τι πρέπει να διορθώσεις. Μπορείς είτε να ρυθμίσεις το model ώστε να ταιριάζει είτε να αλλάξεις τα migrations που παράχθηκαν.

## Η αλλαγή που σπάει την έκδοση που τρέχει {#the-change-that-breaks-the-running-version}

Ο νέος κώδικας αντικαθιστά το `bool Done` του entity με ένα status:

```csharp
public enum TaskItemStatus
{
    Todo,
    InProgress,
    Done,
}

public class TaskItem
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public TaskItemStatus Status { get; set; }
    // …
}
```

Το enum λέγεται `TaskItemStatus` για τον ίδιο λόγο που το entity λέγεται `TaskItem`: το .NET έχει ήδη ένα `System.Threading.Tasks.TaskStatus`. Το EF Core αποθηκεύει το enum ως ακέραιο, όπως το `priority`. Τα endpoints διαβάζουν και γράφουν το `Status`. Ένα νέο `POST /tasks/{id}/start` μεταφέρει μια εργασία στην κατάσταση «Σε εξέλιξη».

Όταν παράγεις το migration, τυπώνεται μια προειδοποίηση:

```bash
dotnet ef migrations add ReplaceDoneWithStatus --project TaskBoard
```

```text
An operation was scaffolded that may result in the loss of data. Please review the migration for accuracy.
```

```csharp
protected override void Up(MigrationBuilder migrationBuilder)
{
    migrationBuilder.DropColumn(
        name: "done",
        table: "tasks");

    migrationBuilder.AddColumn<int>(
        name: "status",
        table: "tasks",
        type: "integer",
        nullable: false,
        defaultValue: 0);
}
```

Το EF Core βλέπει μια ιδιότητα που αφαιρέθηκε και μια ιδιότητα που προστέθηκε. Δεν μπορεί να ξέρει ότι η μία αντικαθιστά την άλλη. Γι' αυτό σβήνει το `done` και προσθέτει το `status` με την προεπιλεγμένη τιμή `0`, δηλαδή `Todo`, σε κάθε γραμμή.

Αυτά είναι τα αποτελέσματα όταν το migration εφαρμόζεται ενώ η τρέχουσα έκδοση τρέχει στο port 5080 και η νέα ξεκινά στο port 5081, με ένα request κάθε είδους πριν και μετά:

| | `GET /tasks/{id}` | `GET /tasks?done=false` | `POST /tasks` | `POST /tasks/{id}/complete` |
|---|---|---|---|---|
| Τρέχουσα έκδοση, πριν | `200` | `200` | `201` | `204` |
| Νέα έκδοση, πριν | `500` | `500` | `500` | `500` |
| Τρέχουσα έκδοση, μετά | `500` | `500` | `500` | `500` |
| Νέα έκδοση, μετά | `200` | `200` | `201` | `204` |

Το log της τρέχουσας έκδοσης δείχνει γιατί:

```text
fail: Microsoft.EntityFrameworkCore.Query[10100]
      Npgsql.PostgresException (0x80004005): 42703: column t.done does not exist
```

Τι να προσέξεις:

- Πριν από το migration, η νέα έκδοση αποτυγχάνει επειδή το `status` δεν υπάρχει ακόμα. Μετά από αυτό, η τρέχουσα έκδοση αποτυγχάνει επειδή το `done` δεν υπάρχει πια. Καμία σειρά ανάμεσα στο «migrate» και στο «start» δεν αποφεύγει ένα διάστημα όπου μία από τις δύο είναι χαλασμένη.
- Η εργασία 4 ήταν ολοκληρωμένη. Μετά το migration διαβάζεται ως `{"done":false,"status":"Todo"}`, όπως κάθε άλλη εργασία. Τα δεδομένα χάθηκαν, δεν κρύφτηκαν.
- Η μετονομασία μιας στήλης έχει το ίδιο πρόβλημα, χωρίς την απώλεια δεδομένων. Η μετονομασία του `Done` σε `IsDone` παράγει `ALTER TABLE tasks RENAME COLUMN done TO is_done;` χωρίς προειδοποίηση. Η τρέχουσα έκδοση αποτυγχάνει με το ίδιο `42703`.

Η παλιά και η νέα έκδοση τρέχουν ταυτόχρονα σχεδόν σε κάθε deployment:

- Ένα **rolling deployment** αντικαθιστά τα instances της εφαρμογής ένα ένα, οπότε κάποια τρέχουν την παλιά έκδοση ενώ άλλα τρέχουν τη νέα.
- Ένα **blue-green deployment** ξεκινά τη νέα έκδοση δίπλα στην παλιά και γυρίζει την κίνηση σε αυτή μόλις είναι έτοιμη.
- Ακόμα και με ένα μόνο instance, το migration τρέχει πρώτο και η παλιά έκδοση συνεχίζει να εξυπηρετεί requests μέχρι να γίνει restart.

Άρα το schema μετά από κάθε migration πρέπει να δουλεύει με δύο εκδόσεις του κώδικα: αυτή που τρέχει ακόμα και αυτή που πρόκειται να ξεκινήσει.

## Expand, migrate, contract {#expand-migrate-contract}

Η λύση είναι να μην κάνεις ποτέ μια αλλαγή που δεν μπορεί να χειριστεί η έκδοση που τρέχει. Η περιγραφή του Danilo Sato στο site του Martin Fowler της δίνει όνομα: «Το parallel change, γνωστό και ως expand and contract, είναι ένα μοτίβο για να κάνεις με ασφάλεια σε ένα interface αλλαγές που σπάνε τη συμβατότητα προς τα πίσω, χωρίζοντας την αλλαγή σε τρεις ξεχωριστές φάσεις: expand, migrate και contract». Το άρθρο του Pramod Sadalage για τον εξελικτικό σχεδιασμό βάσεων δεδομένων περιγράφει το μεσαίο κομμάτι ως «μια μεταβατική φάση», «ένα χρονικό διάστημα κατά το οποίο η βάση υποστηρίζει ταυτόχρονα και τον παλιό τρόπο πρόσβασης και τους νέους».

Για το task board, αυτό σημαίνει τέσσερα releases:

| Release | Migration, τρέχει πριν ξεκινήσει το release | Ο κώδικας διαβάζει | Ο κώδικας γράφει | Τρέχει δίπλα σε |
|---|---|---|---|---|
| 1 | πρόσθεσε το `status` | `done` | `done` και `status` | την τρέχουσα έκδοση |
| 2 | αντίγραψε το `done` στο `status` | `status` | `done` και `status` | το release 1 |
| 3 | δώσε στο `done` μια προεπιλεγμένη τιμή | `status` | `status` | το release 2 |
| 4 | σβήσε το `done` | `status` | `status` | το release 3 |

Ένας κανόνας αποφασίζει τη χρονική σειρά: το migration ενός release τρέχει αφού το προηγούμενο release έχει αντικαταστήσει όλα τα instances της παλιότερης έκδοσης, και πριν ξεκινήσει το νέο release. Έτσι κάθε migration πρέπει να δουλεύει μόνο με δύο εκδόσεις του κώδικα, την προηγούμενη και τη δική του.

## Release 1: πρόσθεσε το status και γράφε τιμές και στις δύο στήλες {#release-1-add-the-status-and-write-both-columns}

Το release 1 προσθέτει το `Status` στο entity και κρατά το `Done`. Το migration που παράγεται είναι μόνο η νέα στήλη. Είναι ασφαλές να εφαρμόσεις αυτό το migration ενώ τρέχει η τρέχουσα έκδοση:

```csharp
migrationBuilder.AddColumn<int>(
    name: "status",
    table: "tasks",
    type: "integer",
    nullable: false,
    defaultValue: 0);
```

Η τρέχουσα έκδοση δεν ξέρει για το `status`, οπότε το αγνοεί. Όταν εισάγει μια εργασία, η PostgreSQL συμπληρώνει την προεπιλεγμένη τιμή.

Ο κώδικας συνεχίζει να διαβάζει το `done` και αρχίζει να γράφει τιμές και στις δύο στήλες. Η ολοκλήρωση μιας εργασίας ορίζει και τις δύο:

```csharp
.ExecuteUpdateAsync(s => s
    .SetProperty(t => t.Done, true)
    .SetProperty(t => t.Status, TaskItemStatus.Done)
    .SetProperty(t => t.CompletedAt, now)
    .SetProperty(t => t.Version, t => t.Version + 1), cancellationToken);
```

και η επεξεργασία ορίζει το `Status` κάθε φορά που ολοκληρώνει ή ξανανοίγει μια εργασία:

```csharp
if (completing)
{
    task.Status = TaskItemStatus.Done;
    task.CompletedAt = now;
}

if (reopening)
{
    task.Status = TaskItemStatus.Todo;
    task.CompletedAt = null;
}
```

Με το migration του release 1 εφαρμοσμένο και τις δύο εκδόσεις να τρέχουν:

```text
current version completes task 1    done=true   status=0
release 1 completes task 6          done=true   status=2
current version reopens task 6      done=false  status=2
tasks where done and status disagree: 799,522
```

Τι να προσέξεις:

- Η τρέχουσα έκδοση αλλάζει ακόμα το `done` χωρίς να αγγίζει το `status`, οπότε εμφανίζονται νέες ασυμφωνίες όσο τρέχει.
- Γι' αυτό το release 1 συνεχίζει να διαβάζει το `done`: το status δεν είναι ακόμα αξιόπιστο.
- Για τον ίδιο λόγο, η αντιγραφή των δεδομένων τώρα θα ήταν άσκοπη. Πρέπει να περιμένει μέχρι να μη μείνει κανένα instance της τρέχουσας έκδοσης.

## Release 2: αντίγραψε τα δεδομένα και διάβαζε πλέον το status {#release-2-copy-the-data-and-switch-reads}

Μόλις όλα τα instances τρέχουν το release 1, κάθε instance γράφει τιμές και στις δύο στήλες. Το migration του release 2 μεταφέρει τις παλιές τιμές. Το model δεν αλλάζει, οπότε το `dotnet ef migrations add BackfillTaskStatus` παράγει μια άδεια `Up`. Την εντολή τη γράφεις εσύ:

```csharp
protected override void Up(MigrationBuilder migrationBuilder)
{
    // status: 0 = Todo, 2 = Done
    migrationBuilder.Sql("""
        update tasks
        set status = case when done then 2 else 0 end, version = version + 1
        where status <> case when done then 2 else 0 end;
        """);
}
```

Τι να προσέξεις:

- Η εντολή χρησιμοποιεί σκέτους αριθμούς αντί για το `TaskItemStatus`. Η τεκμηρίωση του EF Core λέει: «Μη χρησιμοποιείς το τρέχον DbContext ή τους CLR τύπους των entities για να μεταφέρεις δεδομένα σε ένα migration». Το enum μπορεί να αλλάξει αργότερα. Το migration πρέπει να κάνει το ίδιο πράγμα όποτε κι αν τρέξει.
- Η πρόταση `where` παραλείπει τις γραμμές όπου το `status` έχει ήδη τη σωστή τιμή χάρη στο release 1.
- Η εντολή τελειώνει με τον χαρακτήρα `;`. Το `dotnet ef database update` και τα bundles δουλεύουν και χωρίς αυτόν. Ένα idempotent script όμως, που περιγράφεται παρακάτω, βάζει κάθε εντολή μέσα σε ξεχωριστό block. Χωρίς τον χαρακτήρα `;`, αυτό το script απέτυχε με `syntax error at or near "END"`.
- Επίσης προσθέτει ένα στο `version`. Η επόμενη υποενότητα δείχνει γιατί.

### Η επεξεργασία που πέφτει πάνω στην αντιγραφή {#the-edit-that-lands-during-the-copy}

Το release 1 τρέχει ακόμα όσο γίνεται η αντιγραφή. Σε ένα καθαρό αντίγραφο της βάσης, το `update` πήρε από 8 έως 15 δευτερόλεπτα για 799.522 γραμμές. Κάθε γραμμή που αλλάζει μένει κλειδωμένη μέχρι να γίνει commit.

Ας πούμε ότι κάποιος που χρησιμοποιεί το release 1 ξανανοίγει την εργασία 3, που είναι ολοκληρωμένη, κατά τη διάρκεια της αντιγραφής. Το release 1 φόρτωσε την εργασία πριν φτάσει σε αυτή η αντιγραφή, οπότε είδε `done=true, status=0`. Το ξανάνοιγμα ορίζει `Done = false` και `Status = Todo`. Το `Status` όμως είναι ήδη `Todo` σε αυτό που φόρτωσε το release 1, οπότε [το change tracking του EF Core](/dump/blog/ef-core-behind-the-scenes/#change-tracking-and-what-savechanges-sends) το αφήνει έξω από το `UPDATE`. Αυτό το `UPDATE` περιμένει το lock που κρατά η αντιγραφή στη γραμμή, και μετά τρέχει:

```text
copy without the version bump    PUT /tasks/3: 204 after 2.26 s    done=false  status=2
copy with the version bump       PUT /tasks/3: 412 after 2.33 s    done=true   status=2
```

Χωρίς την αύξηση του version, η αντιγραφή όρισε `status=2` και μετά το ξανάνοιγμα όρισε `done=false`. Έτσι οι δύο στήλες της ίδιας εργασίας διαφωνούν: το `status` τη δείχνει ολοκληρωμένη, ενώ το `done` λέει `false`. Με την αύξηση, το `UPDATE … WHERE version = 1` της επεξεργασίας δεν ταιριάζει πια με τη γραμμή, οπότε το EF Core αναφέρει [ένα concurrency conflict](/dump/blog/transactions-and-concurrent-edits/#optimistic-concurrency-with-ef-core). Το endpoint απαντά `412`. Το άτομο ξαναφορτώνει και ξανανοίγει την εργασία. Το κόστος είναι ότι το `ETag` κάθε εργασίας αλλάζει μία φορά, οπότε όποιος είχε ανοιχτή μια εργασία κατά την αντιγραφή παίρνει ένα `412` στην επόμενη αποθήκευση.

Ένα query επιβεβαιώνει την αντιγραφή:

```sql
select count(*) from tasks where done <> (status = 2);
```

Επέστρεψε `0` μετά την αντιγραφή.

### Ανάγνωση του status {#reading-the-status}

Ο κώδικας του release 2 διαβάζει το `Status` και γράφει ακόμα το `Done`, επειδή το διαβάζει το release 1. Τα responses κρατούν το `done`, που τώρα υπολογίζεται από το status, και προσθέτουν το `status`. Έτσι οι API clients που φτιάχτηκαν για τα παλιότερα responses συνεχίζουν να δουλεύουν:

```csharp
public record TaskDetails(int Id, string Title, bool Done, TaskItemStatus Status, DateOnly? DueOn, TaskPriority Priority, DateTime? CompletedAt, string[] Tags, int Version);

.Select(t => new TaskDetails(t.Id, t.Title, t.Status == TaskItemStatus.Done, t.Status, t.DueOn, t.Priority, t.CompletedAt, t.Tags, t.Version))
```

Η νέα ενέργεια γράφει μόνο το status:

```csharp
var changed = await db.Tasks
    .Where(t => t.Id == id && t.Status == TaskItemStatus.Todo)
    .ExecuteUpdateAsync(s => s
        .SetProperty(t => t.Status, TaskItemStatus.InProgress)
        .SetProperty(t => t.Version, t => t.Version + 1), cancellationToken);
```

Με τις δύο εκδόσεις να τρέχουν:

```text
release 2 starts task 13       done=false  status=1    release 1 reads done: false
release 1 completes task 22    done=true   status=2    release 2 reads status: Done
release 2 completes task 13    done=true   status=2    release 1 reads done: true
```

Μια εργασία σε εξέλιξη δεν είναι ολοκληρωμένη, οπότε το release 1 τη δείχνει ως ανοιχτή. Αυτό είναι σωστό για μια έκδοση που δεν ξέρει για την κατάσταση «Σε εξέλιξη».

### Αντιγραφή σε παρτίδες {#copying-in-batches}

Σε έναν πολύ μεγαλύτερο πίνακα, το ένα `update` μπορεί να φτάσει το command timeout του migration, που είναι το default του Npgsql, 30 δευτερόλεπτα. Με `Command Timeout=5` στο connection string:

1. Η αντιγραφή απέτυχε μετά από πέντε δευτερόλεπτα.
2. Το transaction έκανε rollback.
3. Ο πίνακας του ιστορικού δεν κατέγραψε το migration, οπότε η επόμενη εκτέλεση ξεκίνησε από την αρχή.

Αν ορίσεις `Command Timeout=0` στο connection string του bundle, που εξηγείται παρακάτω, το όριο φεύγει. Η εναλλακτική είναι μια procedure που αντιγράφει 10.000 γραμμές τη φορά και κάνει commit μετά από κάθε παρτίδα. Η procedure πήρε 3,5 δευτερόλεπτα εδώ και κρατά το lock κάθε γραμμής μόνο για την παρτίδα της. Το EF Core όμως εκτελεί κάθε migration μέσα σε transaction. Μια procedure που κάνει commit αποτυγχάνει μέσα σε transaction με `invalid transaction termination`, οπότε η κλήση της `migrationBuilder.Sql` χρειάζεται `suppressTransaction: true`.

## Releases 3 και 4: σταμάτα να χρησιμοποιείς το done και μετά σβήσ' το {#releases-3-and-4-stop-using-done-then-drop-it}

Το release 3 αφαιρεί το `Done` από το entity και σταματά να το γράφει. Όταν παράγεις το migration, βγαίνει ένα `DropColumn("done")`. Το release 2 όμως τρέχει ακόμα και γράφει ακόμα το `done`, οπότε η στήλη πρέπει να μείνει. Αντικατέστησε την `Up` που παράχθηκε με:

```csharp
protected override void Up(MigrationBuilder migrationBuilder)
{
    // The code no longer writes done, so new rows need the column's default.
    // The column itself is dropped by the next release, once no running version reads it.
    migrationBuilder.Sql("alter table tasks alter column done set default false;");
}
```

Τι να προσέξεις:

- Το release 3 εισάγει εργασίες χωρίς `done`. Η στήλη είναι `NOT NULL`. Σε μια βάση χτισμένη από τα migrations, που δεν έχει προεπιλεγμένη τιμή, το `POST /tasks` του release 3 απαντούσε `500` με `23502: null value in column "done" of relation "tasks" violates not-null constraint` μέχρι να τρέξει αυτό το migration, και μετά `201`.
- Η πραγματική βάση έχει ήδη `default false` από το αρχικό script. Αυτή είναι ξανά η διαφορά ανάμεσα στην πραγματική βάση και στη βάση που χτίζεται από τα migrations, που είδες στην ενότητα για το baseline. Αν γράψεις το migration για τη βάση που χτίζουν τα migrations, δουλεύουν και τα δύο είδη βάσης.

Με τα δύο releases να τρέχουν, το release 3 δημιουργεί και ολοκληρώνει μια εργασία: `done=false, status=2`. Το release 2 διαβάζει το status, οπότε δείχνει την εργασία ως ολοκληρωμένη.

Το release 4 δεν αλλάζει κώδικα. Το migration του σβήνει τη στήλη. Αφού το model δεν έχει πια `Done`, το `dotnet ef migrations add DropTaskDone` παράγει ένα άδειο migration που το συμπληρώνεις:

```csharp
protected override void Up(MigrationBuilder migrationBuilder)
{
    migrationBuilder.DropColumn(name: "done", table: "tasks");
}

protected override void Down(MigrationBuilder migrationBuilder)
{
    migrationBuilder.AddColumn<bool>(name: "done", table: "tasks", type: "boolean", nullable: false, defaultValue: false);
}
```

Όταν εφαρμόζεται ενώ τρέχει το release 3, το migration δεν αλλάζει τίποτα για το release 3:

- `GET 200`
- `start 204`
- `create 201`

Αν όμως έτρεχε ακόμα το release 2, οι αναγνώσεις του θα συνέχιζαν να δουλεύουν. Η ολοκλήρωση μιας εργασίας θα απαντούσε `500` με `42703: column "done" of relation "tasks" does not exist`, επειδή το release 2 γράφει ακόμα το `done`. Από αυτό προστατεύει ο ένας κανόνας: το migration του release 4 περιμένει μέχρι το release 3 να έχει αντικαταστήσει πλήρως το release 2.

Η `Down` επαναφέρει τη στήλη αλλά όχι τα δεδομένα. Όταν έγινε revert στο release 4, και οι 799.520 ολοκληρωμένες εργασίες έμειναν με `done=false`. Ένα down migration επαναφέρει τη δομή του schema. Γι' αυτό, μετά από ένα βήμα contract, ο μόνος ασφαλής τρόπος να διορθώσεις κάτι είναι ένα νέο migration προς τα εμπρός.

Τα τέσσερα releases είναι η πιο απλή εκδοχή, όχι η μόνη. Ένα **trigger**, μια συνάρτηση που τρέχει η βάση σε κάθε insert ή update, μπορεί να κρατά συγχρονισμένα το `done` και το `status`. Ο κατάλογος του Scott Ambler με refactorings βάσεων δεδομένων το περιγράφει ως χρήση «ενός trigger για την αντιγραφή δεδομένων από τη μία στήλη στην άλλη κατά τη μεταβατική περίοδο». Με το trigger, η εφαρμογή δεν χρειάζεται να γράφει και τις δύο στήλες. Αυτό το trigger όμως είναι γραμμένο σε PL/pgSQL. Σε SQL Server και MySQL χρειάζεται διαφορετική υλοποίηση. Επίσης το release 4 δεν χρειάζεται κώδικα, οπότε το migration του μπορεί να βγει με όποιο release για feature ακολουθεί.

## Πώς τρέχεις ένα migration ενώ η εφαρμογή εξυπηρετεί requests {#running-a-migration-against-the-live-app}

Το migration κάθε release πρέπει να τρέξει μία φορά, αφού το προηγούμενο release έχει αντικαταστήσει όλα τα instances της παλιότερης έκδοσης και πριν ξεκινήσει το νέο. Αυτό είναι ένα βήμα στο pipeline του deployment. Αυτό το βήμα χρειάζεται ένα πρόγραμμα που εφαρμόζει το migration.

### Ένα bundle ανά release {#a-bundle-per-release}

Ένα **migration bundle** είναι ένα εκτελέσιμο που εφαρμόζει τα migrations που εκκρεμούν, χτισμένο από το commit του release:

```bash
dotnet ef migrations bundle --project TaskBoard -o efbundle
./efbundle --connection "Host=db;Username=…;Database=taskboard;Options=-c lock_timeout=2s"
```

Η τεκμηρίωση του EF Core το προτείνει: «Για αυτοματοποιημένο deployment, χρησιμοποίησε ένα migration bundle. … Χρησιμοποίησε αντί γι' αυτό ένα SQL script όταν το SQL πρέπει να ελεγχθεί, να τροποποιηθεί, να αρχειοθετηθεί ή να δοθεί σε έναν DBA πριν εφαρμοστεί».

Τι να προσέξεις:

- Το bundle είναι 35 MB και χρειάζεται το runtime του .NET στο μηχάνημα που το τρέχει.
- Ξεκινά το host της εφαρμογής για να δημιουργήσει το `DbContext`, οπότε χρειάζεται το `appsettings.json` της εφαρμογής στον φάκελο εργασίας του, ακόμα και με `--connection`. Χωρίς αυτό το αρχείο, το bundle απέτυχε με `Unable to create a 'DbContext' of type 'TaskBoardDb'. The exception 'Value cannot be null. (Parameter 'Host')' was thrown`.
- Η επιλογή `lock_timeout` εξηγείται παρακάτω.

Οι άλλες επιλογές:

- Το `dotnet ef migrations script --idempotent` γράφει ένα αρχείο SQL που ελέγχει τον πίνακα του ιστορικού πριν από κάθε migration, για να το ελέγξει και να το τρέξει ένας άνθρωπος. Εδώ έτρεξε δύο φορές στη σειρά χωρίς σφάλματα, με την επιφύλαξη για τον χαρακτήρα `;` που αναφέρθηκε παραπάνω.
- Το `dotnet ef database update` στο pipeline χρειάζεται εκεί το SDK και τον πηγαίο κώδικα.
- Το `Database.Migrate()` στην εκκίνηση κάνει κάθε instance της εφαρμογής runner των migrations.

### Ένας runner {#one-runner}

Η τεκμηρίωση του EF Core προειδοποιεί: «μην κάνεις κάθε αντίγραφο της εφαρμογής να τρέχει migrations από το entrypoint του». Το EF Core 9 πρόσθεσε ένα lock γι' αυτό, που κατά την τεκμηρίωση «κρατιέται για όλη τη διάρκεια της εκτέλεσης των migrations». Με το Npgsql 10.0.3, το lock παίρνεται για κάθε migration ξεχωριστά. Ένας runner διαβάζει τη λίστα των migrations που εκκρεμούν μόνο μία φορά, αφού πάρει το lock για πρώτη φορά. Δύο bundles ξεκίνησαν με διαφορά ενός δευτερολέπτου, με τρία migrations που το καθένα παίρνει δύο δευτερόλεπτα:

```text
runner 1    applied SlowA, SlowB, then failed: 42P07: relation "slowc" already exists
runner 2    applied SlowC
```

Ο δεύτερος runner πήρε το lock ανάμεσα σε δύο migrations του πρώτου και εφάρμοσε το τελευταίο. Έτσι ο πρώτος runner προσπάθησε να το εφαρμόσει ξανά. Όταν ξεκίνησαν με διαφορά τριών δευτερολέπτων, πέτυχαν και οι δύο. Αυτό εξαρτάται από τον χρονισμό, οπότε το pipeline τρέχει ένα bundle, μία φορά.

Το pipeline μπορεί επίσης να σταματήσει ένα release που ξέχασε ένα migration. Το `dotnet ef migrations has-pending-model-changes` τερματίζει με `1` και τυπώνει `Changes have been made to the model since the last migration. Add a new migration.` όταν το model διαφέρει από το snapshot. Αλλιώς τερματίζει με `0`. Τα tests που χτίζουν τη βάση τους πρέπει κι αυτά να χρησιμοποιούν τα migrations. Η τεκμηρίωση του EF Core λέει: «Αν χρησιμοποιείς Migrations, μη χρησιμοποιείς το EnsureCreatedAsync για να αρχικοποιήσεις το schema».

### Όταν ένα migration του 1 ms κολλάει το API {#when-a-1-ms-migration-stalls-the-api}

Το migration του release 1 είναι ένα `ALTER TABLE … ADD COLUMN` με σταθερή προεπιλεγμένη τιμή, που η PostgreSQL το εφαρμόζει χωρίς να ξαναγράψει τον πίνακα. Παίρνει περίπου ένα millisecond. Κάθε `ALTER TABLE` όμως χρειάζεται πρώτα ένα lock `ACCESS EXCLUSIVE` στον πίνακα, το μόνο lock που συγκρούεται με τις απλές αναγνώσεις. Η PostgreSQL δίνει τα locks με τη σειρά που ζητήθηκαν.

Γι' αυτό μετράει η σειρά των γεγονότων:

1. Ένα transaction διαβάζει από τον `tasks` και μένει ανοιχτό για οκτώ δευτερόλεπτα. Μπορεί να είναι ένα report, ένα αργό request ή η συνεδρία `psql` κάποιου.
2. Ένα δευτερόλεπτο αργότερα, το `ALTER TABLE` του migration ζητά το lock του και περιμένει εκείνο το transaction.
3. Ένα δευτερόλεπτο μετά, η εφαρμογή δέχεται δύο συνηθισμένα requests `GET /tasks/{id}`. Τα `SELECT` τους μπαίνουν στην ουρά πίσω από το `ALTER` που περιμένει.

```text
GET /tasks/1 answered 200 after 6.03s
GET /tasks/2 answered 200 after 6.03s
```

Το `pg_stat_activity` έδειξε το `ALTER` και τα δύο `SELECT` να περιμένουν στο `Lock:relation`. Κάθε request που αγγίζει τον `tasks` περιμένει μέχρι να τελειώσει το μεγάλο transaction και να ολοκληρωθεί το `ALTER`.

Το **`lock_timeout`** βάζει όριο στο πόσο περιμένει μια εντολή για ένα lock. Με `set lock_timeout = '2s'` πριν από το `ALTER`, το `ALTER` τα παράτησε με `canceling statement due to lock timeout`. Οι αναγνώσεις απάντησαν μετά από 1,00 s αντί για 6,03 s. Για ένα bundle, το `Options=-c lock_timeout=2s` στο connection string το ορίζει για κάθε εντολή. Με το ίδιο ανοιχτό transaction, το bundle τερμάτισε με `1` μετά από 2,7 s και `55P03`, χωρίς αλλαγή στον πίνακα του ιστορικού. Μια νέα εκτέλεση αφού τελείωσε το transaction εφάρμοσε το migration. Ένα migration που αποτυγχάνει και μπορείς απλώς να το ξανατρέξεις είναι καλύτερο από ένα API που σταματά να απαντά.

Πόσο κρατά το lock του κάθε είδος αλλαγής στον πίνακα με το εκατομμύριο εργασίες:

| Αλλαγή | Lock | Χρόνος σε 1.000.000 γραμμές |
|---|---|---|
| Προσθήκη στήλης με σταθερή προεπιλεγμένη τιμή | `ACCESS EXCLUSIVE` | περίπου 2 ms |
| Μετονομασία ή διαγραφή στήλης | `ACCESS EXCLUSIVE` | κάτω από 1 ms |
| Προσθήκη στήλης με volatile προεπιλεγμένη τιμή όπως το `clock_timestamp()` | `ACCESS EXCLUSIVE`, ξαναγράφει τον πίνακα | 2,9 έως 3,9 s |
| Αλλαγή στήλης από `integer` σε `bigint` | `ACCESS EXCLUSIVE`, ξαναγράφει τον πίνακα | 3,4 έως 4,0 s |
| `SET NOT NULL` | `ACCESS EXCLUSIVE`, διαβάζει κάθε γραμμή | 0,7 έως 0,9 s |
| Προσθήκη foreign key | `SHARE ROW EXCLUSIVE`, μπλοκάρει τις εγγραφές | 0,1 έως 0,5 s |
| Προσθήκη με `NOT VALID`, μετά `VALIDATE CONSTRAINT` | το `VALIDATE` παίρνει `SHARE UPDATE EXCLUSIVE`, που επιτρέπει αναγνώσεις και εγγραφές | κάτω από 1 ms, μετά 0,1 έως 0,6 s |
| `CREATE INDEX` | `SHARE`, μπλοκάρει τις εγγραφές | 0,2 έως 0,8 s |
| `CREATE INDEX CONCURRENTLY` | επιτρέπει αναγνώσεις και εγγραφές | 0,4 έως 1,4 s, δεν μπορεί να τρέξει μέσα σε transaction |

Τι να προσέξεις:

- Μια αλλαγή που ξαναγράφει τον πίνακα μπλοκάρει κάθε request για όσο κρατά το ξαναγράψιμο, πέρα από την ουρά των locks.
- Το `NOT VALID` προσθέτει ένα constraint χωρίς να ελέγξει τις υπάρχουσες γραμμές. Το `VALIDATE CONSTRAINT` τις ελέγχει αργότερα με ένα lock που δεν μπλοκάρει την εφαρμογή.
- Το EF Core τρέχει κάθε migration σε ένα transaction, οπότε ένα concurrent index θέλει ειδικό χειρισμό. Το `IsCreatedConcurrently()` του Npgsql το τρέχει έξω από το transaction. Ένα idempotent script όμως απέτυχε με `CREATE INDEX CONCURRENTLY cannot be executed from a function`.

Οι άλλες βάσεις διαφέρουν σε σημεία που μετράνε εδώ:

- Ο **SQL Server** μπορεί να κάνει rollback σε DDL μέσα σε transaction, όπως η PostgreSQL. Η τεκμηρίωση του `ALTER TABLE` του αναφέρει το ίδιο πρόβλημα με την ουρά: «το lock Sch-M μπλοκάρει όλα τα άλλα transactions που περιμένουν πίσω από αυτό το lock όταν προσπελάζουν τον ίδιο πίνακα». Το `SET LOCK_TIMEOUT` έχει default `-1`, που «δηλώνει ότι δεν υπάρχει χρονικό όριο (δηλαδή περιμένει για πάντα)». Οι online λειτουργίες σε indexes δεν είναι διαθέσιμες σε κάθε edition.
- Στη **MySQL** οι εντολές DDL «τερματίζουν αυτόματα κάθε ενεργό transaction στην τρέχουσα συνεδρία, σαν να είχες κάνει COMMIT», οπότε ένα migration με πολλές εντολές που αποτυγχάνει στη μέση μένει μισο-εφαρμοσμένο. Το `lock_wait_timeout` της για τα metadata locks έχει default 31.536.000 δευτερόλεπτα, έναν χρόνο. Για το EF Core 10, το `MySql.EntityFrameworkCore` της Oracle έχει release. Το τελευταίο του Pomelo είναι το 9.0.0.

## Χωρίς EF Core migrations {#without-ef-core-migrations}

Κάποιες ομάδες κρατούν το schema τους σε SQL scripts και παράγουν τις κλάσεις των entities από τη βάση με `dotnet ef dbcontext scaffold`, κάτι που συχνά λέγεται database-first. Τα τέσσερα releases δουλεύουν με τον ίδιο τρόπο. Αλλάζουν μόνο τα εργαλεία.

### SQL scripts με έναν runner {#sql-scripts-with-a-runner}

Το DbUp είναι μια βιβλιοθήκη που τρέχει τα SQL scripts ενός φακέλου με τη σειρά των ονομάτων τους. Το DbUp καταγράφει το καθένα σε έναν πίνακα-ημερολόγιο, τον `schemaversions`, οπότε τρέχει μόνο τα νέα. Μια μικρή εφαρμογή κονσόλας το τρέχει στο pipeline:

```csharp
var upgrader = DeployChanges.To
    .PostgresqlDatabase(connectionString)
    .WithScriptsFromFileSystem(scriptsFolder)
    .WithTransactionPerScript()
    .LogToConsole()
    .Build();

var result = upgrader.PerformUpgrade();
```

Τα scripts που έχουν ήδη τρέξει με το χέρι πρέπει να καταγραφούν χωρίς να ξανατρέξουν, και αυτό το κάνει μία φορά το `upgrader.MarkAsExecuted()`. Μετά από αυτό, κάθε release προσθέτει το script του:

```sql
-- 004-add-task-status.sql
set local lock_timeout = '2s';
alter table tasks add column status integer not null default 0; -- 0 = Todo, 1 = InProgress, 2 = Done
```

```sql
-- 005-copy-done-into-status.sql
update tasks
set status = case when done then 2 else 0 end, version = version + 1
where status <> case when done then 2 else 0 end;
```

```sql
-- 007-drop-done.sql
set local lock_timeout = '2s';
alter table tasks drop column done;
```

Τι να προσέξεις:

- Το release 3 δεν χρειάζεται script εδώ: ο πραγματικός πίνακας έχει ήδη `default false` στο `done`.
- Το `set local` ισχύει μόνο για το transaction του script. Με ένα ανοιχτό transaction, το script 004 απέτυχε μετά από 2,8 s με `55P03`. Το DbUp δεν το κατέγραψε.
- Τη δεύτερη φορά που το DbUp έλεγξε τον φάκελο του release 4 για νέα scripts, τύπωσε `No new scripts need to be executed`.

### Κλάσεις entities από scaffolding {#scaffolded-entity-classes}

Το scaffolding ξαναπαράγει τις κλάσεις των entities από τους πίνακες. Κατά το release 3, το `done` υπάρχει ακόμα, οπότε ένα νέο scaffolding ξαναβάζει το `public bool Done { get; set; }` στην κλάση `Task` που παράγεται. Με αυτή την ιδιότητα πίσω, το EF Core ξανακάνει select και ξαναγράφει τη στήλη. Μόλις το release 4 τη σβήσει, αυτός ο κώδικας αποτυγχάνει όπως η τρέχουσα έκδοση στην αρχή.

Το context που παράγει το scaffolding καλεί μια partial μέθοδο, την `OnModelCreatingPartial`, που μπορείς να υλοποιήσεις σε ένα δικό σου αρχείο, το οποίο το scaffolding δεν αντικαθιστά:

```csharp
public partial class ScaffoldedDb
{
    partial void OnModelCreatingPartial(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Task>().Ignore(t => t.Done);
    }
}
```

Το query για μία εργασία πριν και μετά, και τα δύο από τη βάση κατά το release 2:

```text
SELECT t.id, t.assignee_id, t.completed_at, t.created_at, t.done, t.due_on, t.priority, t.status, t.tags, t.title, t.version
SELECT t.id, t.assignee_id, t.completed_at, t.created_at, t.due_on, t.priority, t.status, t.tags, t.title, t.version
```

Ένα νέο scaffolding με `--force` ξανάφερε την ιδιότητα `Done` στην `Task`. Το query εξακολουθούσε να αφήνει έξω το `done`.

## Πίσω στη στήλη «Σε εξέλιξη» {#back-to-the-in-progress-column}

Ένα σωστό migration έσπασε την εφαρμογή που έτρεχε και έχασε τα δεδομένα. Το migration έτρεξε ενώ η τρέχουσα έκδοση εξυπηρετούσε ακόμα requests. Εκείνη η έκδοση διάβαζε ακόμα το `done`. Επίσης το EF Core είδε μια ιδιότητα να αφαιρείται και μια άλλη να προστίθεται, οπότε παρήγαγε μια διαγραφή της στήλης `done` και μια προσθήκη της στήλης `status`. Τίποτα δεν μετέφερε τις παλιές τιμές.

Μοιρασμένη σε τέσσερα releases, η ίδια αλλαγή δεν αφήνει ποτέ μια έκδοση που τρέχει χωρίς τις στήλες που χρησιμοποιεί:

| Release | Migration | Παλιά έκδοση που τρέχει ακόμα | Δουλεύει επειδή |
|---|---|---|---|
| 1 | πρόσθεσε το `status` | η τρέχουσα έκδοση | αγνοεί τη νέα στήλη |
| 2 | αντίγραψε το `done` στο `status` | το release 1 | διαβάζει το `done`, που μένει ανέγγιχτο |
| 3 | δώσε στο `done` μια προεπιλεγμένη τιμή | το release 2 | διαβάζει το `status` και γράφει ακόμα το `done` |
| 4 | σβήσε το `done` | το release 3 | δεν χρησιμοποιεί ποτέ το `done` |

Κάθε migration τρέχει:

- μία φορά, από ένα βήμα του pipeline
- αφού το προηγούμενο release έχει αντικαταστήσει όλα τα instances της παλιότερης έκδοσης
- με ένα `lock_timeout`, ώστε η αναμονή για ένα lock να κάνει το migration να αποτύχει αντί να κολλήσει το API

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Γιατί η διαγραφή του `done` έσπασε την τρέχουσα έκδοση, αφού ο νέος κώδικας δεν χρειαζόταν τη στήλη;** Το migration τρέχει πριν ξεκινήσει η νέα έκδοση, και η τρέχουσα έκδοση συνεχίζει να εξυπηρετεί requests μέχρι να αντικατασταθεί. Κάνει ακόμα select το `done`, οπότε κάθε query αποτυγχάνει με `42703`.
2. **Γιατί το release 2, και όχι το release 1, αντιγράφει το `done` στο `status`;** Όσο τρέχει η έκδοση πριν από το release 1, αλλάζει το `done` χωρίς να αγγίζει το `status`, οπότε μια αντιγραφή εκείνη τη στιγμή θα ξέμενε πίσω. Μόλις όλα τα instances τρέχουν το release 1, κάθε instance γράφει τιμές και στις δύο στήλες, και η αντιγραφή μένει σωστή.
3. **Το `ALTER TABLE` του release 1 παίρνει ένα millisecond, κι όμως οι αναγνώσεις του API περίμεναν έξι δευτερόλεπτα. Τι έγινε, και τι το αποτρέπει;** Το `ALTER` χρειάζεται ένα lock `ACCESS EXCLUSIVE` και περίμενε πίσω από ένα transaction που έτρεχε πολλή ώρα, και οι αναγνώσεις μπήκαν στην ουρά πίσω από το `ALTER`. Ένα `lock_timeout` κάνει το `ALTER` να τα παρατήσει, οπότε οι αναγνώσεις προχωρούν και μπορείς να ξανατρέξεις το migration.
4. **Γιατί το release 3 δεν μπορεί να σβήσει το `done`, παρόλο που ο κώδικάς του δεν το χρησιμοποιεί πια;** Το release 2 τρέχει ακόμα όταν τρέχει το migration του release 3, και το release 2 γράφει το `done`. Η διαγραφή περιμένει το release 4, αφού το release 3 έχει αντικαταστήσει το release 2.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- EF Core, [Επισκόπηση των migrations](https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/), [Διαχείριση migrations](https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/managing) και [Εφαρμογή migrations](https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/applying), μαζί με τα bundles και το lock των migrations.
- EF Core, [APIs δημιουργίας και διαγραφής της βάσης](https://learn.microsoft.com/en-us/ef/core/managing-schemas/ensure-created) και [Παραγωγή του model από τη βάση (reverse engineering)](https://learn.microsoft.com/en-us/ef/core/managing-schemas/scaffolding/).
- Danilo Sato, [Το μοτίβο parallel change](https://martinfowler.com/bliki/ParallelChange.html)· Pramod Sadalage και Martin Fowler, [Εξελικτικός σχεδιασμός βάσεων δεδομένων](https://martinfowler.com/articles/evodb.html)· Scott Ambler, [Μετονομασία στήλης](https://agiledata.org/essays/renameColumn.html).
- PostgreSQL 18, [ALTER TABLE](https://www.postgresql.org/docs/18/sql-altertable.html), [Ρητά locks](https://www.postgresql.org/docs/18/explicit-locking.html), [CREATE INDEX](https://www.postgresql.org/docs/18/sql-createindex.html) και [`lock_timeout`](https://www.postgresql.org/docs/18/runtime-config-client.html).
- SQL Server, [ALTER TABLE](https://learn.microsoft.com/en-us/sql/t-sql/statements/alter-table-transact-sql) και [SET LOCK_TIMEOUT](https://learn.microsoft.com/en-us/sql/t-sql/statements/set-lock-timeout-transact-sql).
- MySQL 8.4, [Εντολές που προκαλούν αυτόματο commit](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html) και [`lock_wait_timeout`](https://dev.mysql.com/doc/refman/8.4/en/server-system-variables.html).
- [Τεκμηρίωση του DbUp](https://dbup.readthedocs.io/en/latest/).
