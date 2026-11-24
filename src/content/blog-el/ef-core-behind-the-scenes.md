---
title: "Γιατί το ίδιο φίλτρο LINQ μπορεί να διαβάσει ένα εκατομμύριο γραμμές: τι στέλνει το EF Core στην PostgreSQL, και πότε να γράψεις SQL μόνος σου"
description: "Διάβασε την SQL που στέλνει το EF Core, μάθε πού τρέχει στην πραγματικότητα ένα φίλτρο LINQ, τι κάνουν η παρακολούθηση αλλαγών (change tracking) και το SaveChanges, πώς αποφεύγεις τα N+1 queries, και πότε το FromSql, το ExecuteUpdate ή το Dapper είναι το καλύτερο εργαλείο."
pubDate: "2026-10-19T13:00:00Z"
updatedDate: "2026-11-24"
tags:
  - ef-core
  - dotnet
  - postgresql
  - performance
audience:
  - backend
---

Το endpoint «οι ανοιχτές εργασίες μου» του task board, γραμμένο με EF Core, στέλνει ακριβώς το query από [το άρθρο για την SQL](/dump/blog/sql-indexes-and-parameters/) και χρησιμοποιεί το index του στο `(assignee_id, due_on)`. Μετά κάποιος το τακτοποιεί. Το φίλτρο των ανοιχτών εργασιών χρειάζεται και αλλού, οπότε μεταφέρεται σε μια βοηθητική μέθοδο:

```csharp
static IEnumerable<TaskItem> OpenTasksOf(IEnumerable<TaskItem> tasks, int userId)
{
    return tasks.Where(t => t.AssigneeId == userId && !t.Done);
}
```

Το endpoint επιστρέφει ακόμα τις ίδιες 20 εργασίες. Τώρα όμως:

- παίρνει δύο με τρία δευτερόλεπτα αντί για λίγα χιλιοστά του δευτερολέπτου
- δεσμεύει περίπου 970 MB μνήμης
- δημιουργεί ένα εκατομμύριο αντικείμενα εργασιών για να βρει αυτές τις 20

Το log δείχνει το query που έστειλε το EF Core:

```sql
SELECT t.id, t.assignee_id, t.created_at, t.done, t.due_on, t.title
FROM tasks AS t
```

Δεν υπάρχει `WHERE`. Ο κώδικας C# λέει ακόμα `Where(t => t.AssigneeId == userId && !t.Done)`. Ο τύπος της παραμέτρου της βοηθητικής μεθόδου όμως, `IEnumerable<TaskItem>`, κάνει αυτό το `Where` να φιλτράρει αντικείμενα στη μνήμη. Το EF Core δεν βλέπει ποτέ το φίλτρο. Για να το εντοπίσεις, πρέπει να ξέρεις τι κάνει πραγματικά το EF Core με το LINQ σου. Αυτό το άρθρο καλύπτει:

- πώς αντιστοιχίζει το EF Core τις κλάσεις σου σε πίνακες
- πώς διαβάζεις την SQL που στέλνει
- τι θυμάται για τα αντικείμενα που σου δίνει
- πότε είναι καλύτερη επιλογή να γράψεις την SQL μόνος σου

Θα χρειαστείς τα lambdas της C# και μεθόδους του LINQ όπως τα `Where`, `OrderBy` και `Select`. Θα χρειαστείς επίσης:

- [το άρθρο για την SQL](/dump/blog/sql-indexes-and-parameters/) για τους πίνακες, τα indexes, το `explain analyze`, τις παραμέτρους και το SQL injection
- [Ποιος δημιουργεί τα services σου](/dump/blog/aspnet-core-dependency-injection/) για τα scoped services
- [Αναμονή χωρίς μπλοκάρισμα](/dump/blog/aspnet-core-async-and-the-thread-pool/) για το `await`, τα cancellation tokens, και γιατί ένα unit of work τρέχει μία λειτουργία τη φορά

## Περιεχόμενα {#contents}

1. [Στήσε το παράδειγμα](#set-up-the-example)
2. [Αντιστοίχιση των υπαρχόντων πινάκων](#mapping-the-existing-tables)
3. [Πώς βλέπεις την SQL που στέλνει το EF Core](#seeing-the-sql-ef-core-sends)
4. [IQueryable και IEnumerable: πού τρέχει το φίλτρο](#iqueryable-and-ienumerable-where-the-filter-runs)
5. [Παρακολούθηση αλλαγών και τι στέλνει το SaveChanges](#change-tracking-and-what-savechanges-sends)
6. [Ένα instance ανά γραμμή](#one-instance-per-row)
7. [Αναγνώσεις που δεν χρειάζονται tracking](#reads-that-dont-need-tracking)
8. [Ένα context ανά request, μία λειτουργία τη φορά](#one-context-per-request-one-operation-at-a-time)
9. [Φόρτωση σχετικών δεδομένων και το πρόβλημα N+1](#loading-related-data-and-the-n1-problem)
10. [Γράφεις την SQL μόνος σου: FromSql και SqlQuery](#writing-sql-yourself-fromsql-and-sqlquery)
11. [Μαζικές αλλαγές: ExecuteUpdate και ExecuteDelete](#bulk-changes-executeupdate-and-executedelete)
12. [Το Dapper δίπλα στο EF Core](#dapper-next-to-ef-core)
13. [Πίσω στο WHERE που έλειπε](#back-to-the-missing-where)

## Στήσε το παράδειγμα {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK
- τον provider Npgsql 10.0.3 για το EF Core (που φέρνει το EF Core 10.0.4)
- το EFCore.NamingConventions 10.0.1
- το Dapper 2.1.89
- την PostgreSQL 18.6 με τη βάση του άρθρου για την SQL: το `seed.sql` της συν το index `create index on tasks (assignee_id, due_on);`

Οι αριθμοί προέρχονται από ένα laptop με τη βάση στο ίδιο μηχάνημα, οπότε το round trip κάθε query κοστίζει πολύ λιγότερο απ' ό,τι μέσα από δίκτυο. Τα νούμερα μνήμης και κάποιοι χρόνοι προέρχονται από την εκτέλεση των ίδιων queries σε ένα μικρό πρόγραμμα κονσόλας που έγινε build σε Release mode.

Αυτά είναι εκτός του σκοπού αυτού του άρθρου:

- τα transactions
- ο ταυτοχρονισμός (concurrency)
- οι αλλαγές στο σχήμα της βάσης
- τα migrations

Δημιούργησε το API και πρόσθεσε τα πακέτα:

```bash
dotnet new web -o TaskBoard
cd TaskBoard
dotnet add package Npgsql.EntityFrameworkCore.PostgreSQL --version 10.0.3
dotnet add package Npgsql.DependencyInjection --version 10.0.3
dotnet add package EFCore.NamingConventions --version 10.0.1
dotnet add package Dapper --version 2.1.89
```

## Αντιστοίχιση των υπαρχόντων πινάκων {#mapping-the-existing-tables}

Το **EF Core** είναι ένας object-relational mapper: μετατρέπει αντικείμενα της C# σε γραμμές και αντίστροφα, και queries του LINQ σε SQL. Χρειάζεται να ξέρει ποιες κλάσεις αντιστοιχούν σε ποιους πίνακες.

Μια κλάση της οποίας τα αντικείμενα αντιπροσωπεύουν γραμμές λέγεται **entity**. Αυτά είναι τα δύο που χρειάζεται το task board, στο `Entities.cs`:

```csharp
public class User
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public bool Active { get; set; }
    public List<TaskItem> Tasks { get; set; } = [];
}

public class TaskItem
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public bool Done { get; set; }
    public int? AssigneeId { get; set; }
    public User? Assignee { get; set; }
    public DateOnly? DueOn { get; set; }
    public DateTime CreatedAt { get; set; }
}
```

Τι να προσέξεις:

- Το `TaskItem` είναι τώρα κλάση με properties με setter, αντί για το record των προηγούμενων άρθρων, γιατί το EF Core αλλάζει αυτά τα αντικείμενα αφού τα δημιουργήσει.
- Τα `Assignee` και `Tasks` είναι **navigation properties**: δείχνουν σε σχετικά entities αντί να κρατούν την τιμή μιας στήλης. Το EF Core βλέπει ότι το `AssigneeId` βρίσκεται δίπλα στο `Assignee` και το χειρίζεται ως foreign key. Το EF Core χειρίζεται επίσης το `Id` ως primary key. Αυτές είναι οι **συμβάσεις** (conventions) του: κανόνες που εφαρμόζει, εκτός αν ρυθμίσεις κάτι άλλο.
- Οι τύποι που δέχονται null ταιριάζουν με τον πίνακα: τα `assignee_id` και `due_on` επιτρέπουν null, οπότε οι properties τους είναι `int?` και `DateOnly?`.

Ένα **`DbContext`** είναι το αντικείμενο μέσα από το οποίο κάνεις queries και αποθηκεύεις. Κάθε property **`DbSet<T>`** πάνω του αντιπροσωπεύει έναν πίνακα:

```csharp
using Microsoft.EntityFrameworkCore;

public class TaskBoardDb(DbContextOptions<TaskBoardDb> options) : DbContext(options)
{
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<User> Users => Set<User>();
}
```

Κάνε το register στο `Program.cs`:

```csharp
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddNpgsqlDataSource("Host=localhost;Port=55460;Username=postgres;Database=taskboard");
builder.Services.AddDbContext<TaskBoardDb>(options => options.UseNpgsql());
```

Ζήτα του μία εργασία, και η PostgreSQL αρνείται:

```text
Npgsql.PostgresException: 42P01: relation "Tasks" does not exist
```

Το log δείχνει τι έστειλε το EF Core:

```sql
SELECT t."Id", t."AssigneeId", t."CreatedAt", t."Done", t."DueOn", t."Title"
FROM "Tasks" AS t
```

Το EF Core πήρε τα ονόματα από τον κώδικα C# σου: την property `DbSet` για τον πίνακα, τα ονόματα των properties για τις στήλες. Το EF Core τα έβαλε επίσης σε διπλά εισαγωγικά, γιατί η PostgreSQL μετατρέπει σε πεζά τα ονόματα που δεν έχουν εισαγωγικά. Τα εισαγωγικά κρατούν τα κεφαλαία γράμματα. Οι πίνακες όμως δημιουργήθηκαν ως `tasks` και `assignee_id`. Θα μπορούσες να ονομάσεις ρητά τον καθένα:

```csharp
modelBuilder.Entity<TaskItem>().Property(t => t.AssigneeId).HasColumnName("assignee_id");
```

για κάθε πίνακα και στήλη. Η τεκμηρίωση του Npgsql προτείνει αντί γι' αυτό το πακέτο EFCore.NamingConventions. Αυτό μετατρέπει κάθε όνομα σε πεζά με underscores, που λέγεται **snake case**, με μία γραμμή:

```csharp
builder.Services.AddDbContext<TaskBoardDb>(options => options.UseNpgsql().UseSnakeCaseNamingConvention());
```

Δύο λεπτομέρειες για αυτό το register:

- **Το `AddDbContext` κάνει register το context ως scoped**, οπότε κάθε request παίρνει το δικό του, που γίνεται dispose στο τέλος του request. Το [άρθρο για το dependency injection](/dump/blog/aspnet-core-dependency-injection/) εξηγεί τι σημαίνει αυτό.
- **Το `UseNpgsql()` χωρίς connection string χρησιμοποιεί το data source που έκανε register το `AddNpgsqlDataSource`.** Έτσι συμπεριφέρεται ο πηγαίος κώδικας του provider, αν και η τεκμηρίωσή του δεν το λέει ρητά. Το EF Core και όποια SQL γράψεις με το χέρι μοιράζονται τότε ένα pool συνδέσεων.

Τα endpoints επιστρέφουν μικρά records, όπως το `public record OpenTask(int Id, string Title, DateOnly? DueOn);`, αντί για entities. Το [Μία εργασία, διαφορετικά μοντέλα](/dump/blog/api-responses-to-ui-models/) εξηγεί γιατί μια γραμμή και μια απάντηση αξίζουν διαφορετικά σχήματα.

**SQL Server:** εκεί οι πίνακες έχουν συνήθως ήδη ονόματα σε PascalCase, οπότε δεν χρειάζεται naming convention.

## Πώς βλέπεις την SQL που στέλνει το EF Core {#seeing-the-sql-ef-core-sends}

Αυτό είναι το endpoint από το οποίο ξεκίνησε η αρχή του άρθρου:

```csharp
app.MapGet("/users/{userId:int}/open-tasks", async (int userId, TaskBoardDb db, CancellationToken cancellationToken) =>
{
    return await db.Tasks
        .Where(t => t.AssigneeId == userId && !t.Done)
        .OrderBy(t => t.DueOn)
        .Take(20)
        .Select(t => new OpenTask(t.Id, t.Title, t.DueOn))
        .ToListAsync(cancellationToken);
});
```

Δεν χρειάζεται να ενεργοποιήσεις τίποτα για να δεις την SQL του. Το `appsettings.json` του template `web` κάνει log στο επίπεδο `Information`. Το EF Core κάνει log κάθε εντολή σε αυτό το επίπεδο, κάτω από την κατηγορία `Microsoft.EntityFrameworkCore.Database.Command`:

```text
info: Microsoft.EntityFrameworkCore.Database.Command[20101]
      Executed DbCommand (2ms) [Parameters=[@userId='?' (DbType = Int32), @p='?' (DbType = Int32)], CommandType='Text', CommandTimeout='30']
      SELECT t.id, t.title, t.due_on
      FROM tasks AS t
      WHERE t.assignee_id = @userId AND NOT (t.done)
      ORDER BY t.due_on
      LIMIT @p
```

Τι να προσέξεις:

- **Η SQL ταιριάζει με το LINQ** βήμα βήμα:
  - Το `Where` έγινε `WHERE`.
  - Το `OrderBy` έγινε `ORDER BY`.
  - Το `Take(20)` έγινε `LIMIT`.
  - Το `Select` ζήτησε μόνο τρεις στήλες.
- **Το `userId` έγινε παράμετρος, `@userId`.** Το EF Core μετατρέπει τις μεταβλητές σε παραμέτρους. Μια σταθερά γραμμένη απευθείας στο lambda, όπως το `t.AssigneeId == 7`, εμφανίζεται αντίθετα στην SQL ως το literal `7`.
- **Οι τιμές εμφανίζονται ως `'?'`.** Το EF Core κρύβει τις τιμές των παραμέτρων από προεπιλογή, γιατί μπορεί να περιέχουν προσωπικά δεδομένα. Αν προσθέσεις `.EnableSensitiveDataLogging()` στις επιλογές, εμφανίζεται `@userId='7'`. Χρησιμοποίησέ το μόνο στο `Development`.
- **Το `Executed DbCommand (2ms)`** είναι ο χρόνος μέχρι η PostgreSQL να αρχίσει να επιστρέφει γραμμές, όχι ο χρόνος για να διαβαστούν όλες. Η ανάγνωση του ενός εκατομμυρίου γραμμών στην αρχή κατέγραψε 16 ms και πήρε δευτερόλεπτα.

Ακριβώς από κάτω, το Npgsql κάνει log την ίδια εντολή όπως τη λαμβάνει η PostgreSQL, με `$1` και `$2` αντί για ονόματα. Αυτός είναι ο μηχανισμός παραμέτρων από το άρθρο για την SQL. Αφού το δεις, βάλε `"Npgsql": "Warning"` κάτω από το `Logging:LogLevel` στο `appsettings.json`, ώστε κάθε query να μη γράφεται δύο φορές στο log. Το υπόλοιπο άρθρο δείχνει μόνο την SQL από αυτές τις εγγραφές του log.

Για να δεις την SQL ενός query χωρίς να το τρέξεις, κάλεσε το `ToQueryString()` πάνω του.

## IQueryable και IEnumerable: πού τρέχει το φίλτρο {#iqueryable-and-ienumerable-where-the-filter-runs}

Το `db.Tasks` είναι ένα `IQueryable<TaskItem>`. Όταν καλείς το `Where` πάνω του, ο compiler της C# επιλέγει τη μέθοδο `Queryable.Where`. Αυτή η μέθοδος δέχεται ένα `Expression<Func<TaskItem, bool>>`. Για μια παράμετρο αυτού του τύπου, ο compiler της C# δεν μεταγλωττίζει το lambda σου σε κώδικα. Χτίζει μια δομή δεδομένων που το περιγράφει, που λέγεται **expression tree**: «σύγκρινε την property `AssigneeId` με τη μεταβλητή `userId`, και έλεγξε ότι το `Done` είναι false». Το EF Core διαβάζει αυτή τη δομή και τη μεταφράζει σε SQL.

Το `IEnumerable<TaskItem>` έχει το δικό του `Where`, το `Enumerable.Where`, που δέχεται ένα απλό `Func<TaskItem, bool>`. Εκεί, ο compiler μεταγλωττίζει το lambda σε συνηθισμένο κώδικα. Το `Where` τρέχει αυτόν τον κώδικα σε κάθε αντικείμενο, ένα ένα, στη μνήμη.

Το lambda φαίνεται ίδιο και στις δύο περιπτώσεις. Ο τύπος της μεταβλητής πάνω στην οποία καλείς το `Where` αποφασίζει ποιο από τα δύο παίρνεις. Τίποτα δεν στέλνεται στη βάση μέχρι να κάνεις **enumerate** το query, καλώντας κάτι όπως `ToListAsync`, `FirstAsync` ή `CountAsync`, ή κάνοντας loop πάνω του.

Αυτό εξηγεί την αρχή του άρθρου. Η παράμετρος της βοηθητικής μεθόδου είναι `IEnumerable<TaskItem>`, οπότε μέσα της το `tasks.Where(...)` είναι το `Enumerable.Where`. Επιτρέπεται να περάσεις το `db.Tasks`, γιατί κάθε `IQueryable` είναι επίσης `IEnumerable`. Το EF Core όμως δεν βλέπει ποτέ το φίλτρο. Όταν τελικά το `ToList()` κάνει enumerate:

1. Ζητείται από το EF Core κάθε εργασία.
2. Το EF Core στέλνει ένα `SELECT` χωρίς `WHERE`.
3. Το EF Core δημιουργεί ένα εκατομμύριο αντικείμενα για να τα ελέγξει το `Enumerable.Where`.

Έτσι συγκρίνονται οι δύο τύποι παραμέτρου:

| Η βοηθητική μέθοδος δέχεται | SQL που στέλνεται | Χρόνος endpoint | Δεσμευμένη μνήμη | Tracked entities |
|---|---|---|---|---|
| `IEnumerable<TaskItem>` | χωρίς `WHERE`, κάθε στήλη, κάθε γραμμή | 1,8 έως 3 s | περίπου 970 MB | 1.000.000 |
| `IQueryable<TaskItem>` | `WHERE`, `ORDER BY`, `LIMIT`, τρεις στήλες | 2 έως 23 ms | 141 KB | 0 |

Η διόρθωση είναι ο τύπος της παραμέτρου. Ο νέος τύπος αφήνει επίσης το endpoint να μείνει ασύγχρονο:

```csharp
static IQueryable<TaskItem> OpenTasksOf(IQueryable<TaskItem> tasks, int userId)
{
    return tasks.Where(t => t.AssigneeId == userId && !t.Done);
}
```

Μια σχετική πεποίθηση είναι ότι το `ToList()` ή το `ToListAsync()` δεν βλάπτει, αρκεί να μπαίνει στο τέλος. Ισχύει. Όμως «το τέλος» σημαίνει το τέλος όλων όσων θέλεις να κάνει η βάση. Το `ToListAsync` τρέχει το query, οπότε κάθε operator μετά από αυτό δουλεύει σε μια `List<TaskItem>` στη μνήμη. Αυτό είναι το ίδιο query για τις ανοιχτές εργασίες με το `ToListAsync` σε τρία σημεία.

**Πρώτο,** με όλα τα υπόλοιπα να εφαρμόζονται στη λίστα:

```csharp
var all = await db.Tasks.ToListAsync(cancellationToken);
var tasks = all
    .Where(t => t.AssigneeId == userId && !t.Done)
    .OrderBy(t => t.DueOn)
    .Take(20)
    .Select(t => new OpenTask(t.Id, t.Title, t.DueOn))
    .ToList();
```

```sql
SELECT t.id, t.assignee_id, t.created_at, t.done, t.due_on, t.title
FROM tasks AS t
```

Αυτό είναι το λάθος της αρχής σε άλλη μορφή, και παίρνει 3,2 έως 3,8 δευτερόλεπτα:

- κάθε γραμμή
- κάθε στήλη
- ένα εκατομμύριο tracked entities

**Στη μέση,** μετά το φίλτρο αλλά πριν από την ταξινόμηση και τη σελιδοποίηση:

```csharp
var open = await db.Tasks
    .Where(t => t.AssigneeId == userId && !t.Done)
    .ToListAsync(cancellationToken);
var tasks = open
    .OrderBy(t => t.DueOn)
    .Take(20)
    .Select(t => new OpenTask(t.Id, t.Title, t.DueOn))
    .ToList();
```

```sql
SELECT t.id, t.assignee_id, t.created_at, t.done, t.due_on, t.title
FROM tasks AS t
WHERE t.assignee_id = @userId AND NOT (t.done)
```

Το `WHERE` μπήκε στην SQL, αλλά τα `ORDER BY` και `LIMIT` όχι. Έτσι η PostgreSQL επιστρέφει και τις 160 ανοιχτές εργασίες του χρήστη 7, με κάθε στήλη, και το EF Core δημιουργεί και παρακολουθεί 160 entities από αυτές. Η C# ταξινομεί τη λίστα για να κρατήσει 20.

Για τον χρήστη 7 αυτό είναι ακόμα γρήγορο, περίπου 5 ms. Η δουλειά όμως μεγαλώνει με κάθε εργασία που έχει ένας χρήστης, ενώ η δουλειά του query με σελιδοποίηση δεν μεγαλώνει.

**Τελευταίο,** μετά από κάθε operator που μπορεί να κάνει η βάση:

```csharp
var tasks = await db.Tasks
    .Where(t => t.AssigneeId == userId && !t.Done)
    .OrderBy(t => t.DueOn)
    .Take(20)
    .Select(t => new OpenTask(t.Id, t.Title, t.DueOn))
    .ToListAsync(cancellationToken);
```

```sql
SELECT t.id, t.title, t.due_on
FROM tasks AS t
WHERE t.assignee_id = @userId AND NOT (t.done)
ORDER BY t.due_on
LIMIT @p
```

Όλα είναι μέσα στην SQL. Η PostgreSQL:

- χρησιμοποιεί το index
- σταματά μετά από 20 γραμμές
- στέλνει τρεις στήλες

Το EF Core δεν παρακολουθεί τίποτα, εξαιτίας του projection. Γι' αυτό βάλε το `ToListAsync` μετά την τελευταία λειτουργία που θέλεις να κάνει η βάση. Σε αυτό το query, αυτό σημαίνει μετά από όλα αυτά:

- `Where`
- `OrderBy`
- `Take`
- `Select`

Και έλεγξε το log: ό,τι λείπει από την SQL έγινε στη μνήμη.

### Τι δεν μπορεί να μεταφράσει το EF Core {#what-ef-core-cant-translate}

Οι δικές σου μέθοδοι C# δεν έχουν αντίστοιχο στην SQL. Αυτή είναι μια μέθοδος που μορφοποιεί μια ημερομηνία λήξης:

```csharp
public static class Labels
{
    public static string DueLabel(DateOnly? dueOn)
    {
        if (dueOn is null)
        {
            return "no due date";
        }

        return $"due {dueOn:yyyy-MM-dd}";
    }
}
```

Χρησιμοποίησέ τη σε ένα `Where`, `db.Tasks.Where(t => Labels.DueLabel(t.DueOn) == "no due date")`, και το EF Core αρνείται, αντί να φορτώσει σιωπηλά τα πάντα:

```text
System.InvalidOperationException: The LINQ expression 'DbSet<TaskItem>()
    .Where(t => Labels.DueLabel(t.DueOn) == "no due date")' could not be translated. Additional information: Translation of method 'Labels.DueLabel' failed. … Either rewrite the query in a form that can be translated, or switch to client evaluation explicitly by inserting a call to 'AsEnumerable', 'AsAsyncEnumerable', 'ToList', or 'ToListAsync'.
```

Στο τελικό `Select`, η ίδια μέθοδος δουλεύει:

```csharp
.Select(t => new { t.Title, Due = Labels.DueLabel(t.DueOn) })
```

Το EF Core στέλνει `SELECT t.title, t.due_on …` και καλεί το `DueLabel` στη μνήμη για κάθε γραμμή που διαβάζει. Η εκτέλεση κώδικα C# πάνω στα αποτελέσματα λέγεται **εκτέλεση στον client** (client evaluation). Το EF Core την επιτρέπει μόνο σε αυτό το τελευταίο projection, όπου δεν μπορεί να αλλάξει ποιες γραμμές επιστρέφουν. Αν ταξινομήσεις μετά με βάση το αποτέλεσμα της μεθόδου, παίρνεις ξανά την ίδια εξαίρεση.

**Σημείωση για τις βάσεις:** το `t.Title.Contains(term)` γίνεται `title LIKE @term_contains`. Στην PostgreSQL το `LIKE` κάνει διάκριση πεζών και κεφαλαίων. Η αναζήτηση για «audit» με `Contains` βρήκε 0 εργασίες. Το `EF.Functions.ILike(t.Title, $"%{term}%")` βρήκε και τις 20 εργασίες «Audit». Ο SQL Server και η MySQL χρησιμοποιούν συνήθως από προεπιλογή collations χωρίς διάκριση πεζών και κεφαλαίων, οπότε εκεί το ίδιο LINQ μπορεί να δώσει διαφορετικά αποτελέσματα.

## Παρακολούθηση αλλαγών και τι στέλνει το SaveChanges {#change-tracking-and-what-savechanges-sends}

Όταν ένα query επιστρέφει entities, το EF Core δεν σου τα δίνει απλώς. Κρατά μια καταγραφή για το καθένα: ένα αντίγραφο των τιμών του όπως φορτώθηκαν, και μια **κατάσταση** (state) όπως `Unchanged`, `Modified`, `Added` ή `Deleted`. Αυτό είναι η **παρακολούθηση αλλαγών** (change tracking). Όταν καλείς το `SaveChanges`, το EF Core συγκρίνει κάθε entity που παρακολουθεί με το αντίγραφό του, ένα βήμα που λέγεται **`DetectChanges`**. Στέλνει SQL για τις διαφορές που βρίσκει.

Άλλαξε έναν τίτλο και κοίτα τι ξέρει το context:

```csharp
var task = await db.Tasks.SingleAsync(t => t.Id == 41);
task.Title = "Write the API docs, again";
db.ChangeTracker.DetectChanges();
Console.WriteLine(db.ChangeTracker.DebugView.LongView);
```

```text
TaskItem {Id: 41} Modified
    Id: 41 PK
    AssigneeId: 451 FK
    CreatedAt: '07/13/2026 23:36:03'
    Done: 'False'
    DueOn: '01/17/2027'
    Title: 'Write the API docs, again' Modified Originally 'Write the API docs #41'
  Assignee: <null>
```

Μετά το `await db.SaveChangesAsync()` στέλνει ακριβώς ένα statement, για ακριβώς μία στήλη:

```sql
UPDATE tasks SET title = @p0
WHERE id = @p1;
```

Το `SaveChangesAsync()` επιστρέφει `1`, τον αριθμό των γραμμών που γράφτηκαν. Η κατάσταση του entity γυρίζει σε `Unchanged`. Αν αναθέσεις ξανά τον ίδιο τίτλο και καλέσεις άλλη μία φορά το `SaveChangesAsync()`, δεν στέλνεται τίποτα. Αυτή τη φορά επιστρέφει `0`, γιατί η τιμή δεν άλλαξε.

Πριν προσθέσεις γραμμές, πες στο EF Core για τις προεπιλεγμένες τιμές των στηλών του πίνακα. Χωρίς αυτό, το EF Core υποθέτει ότι πρέπει να στείλει κάθε στήλη που αντιστοιχίζει. Έτσι ένα insert περιλαμβάνει το `created_at` με την προεπιλεγμένη τιμή της C# για το `CreatedAt`, `0001-01-01`. Το `default now()` του πίνακα δεν εφαρμόζεται ποτέ. Το Npgsql αποθηκεύει αυτή την ελάχιστη ημερομηνία ως το `-infinity` της PostgreSQL. Πρόσθεσε αυτό στο `TaskBoardDb`:

```csharp
protected override void OnModelCreating(ModelBuilder modelBuilder)
{
    modelBuilder.Entity<TaskItem>().Property(t => t.CreatedAt).HasDefaultValueSql("now()");
}
```

Όταν αντιστοιχίζεις έναν πίνακα που υπάρχει ήδη, πες στο EF Core για κάθε στήλη που συμπληρώνει η βάση.

Πολλές αλλαγές ταξιδεύουν μαζί. Κάνε τρεις αλλαγές πριν αποθηκεύσεις:

- Άλλαξε την ημερομηνία λήξης μιας εργασίας.
- Άλλαξε τον τίτλο μιας άλλης εργασίας.
- Πρόσθεσε μια νέα εργασία:

```csharp
var added = new TaskItem { Title = "Learn change tracking", AssigneeId = 7 };
db.Tasks.Add(added);
await db.SaveChangesAsync();
```

```sql
UPDATE tasks SET due_on = @p0
WHERE id = @p1;
UPDATE tasks SET title = @p2
WHERE id = @p3;
INSERT INTO tasks (assignee_id, done, due_on, title)
VALUES (@p4, @p5, @p6, @p7)
RETURNING id, created_at;
```

Και τα τρία statements πηγαίνουν στην PostgreSQL σε ένα round trip. Το `INSERT` αφήνει έξω το `created_at`, ώστε να εφαρμοστεί η προεπιλογή του πίνακα. Το `RETURNING id, created_at` στέλνει πίσω τις τιμές που δημιούργησε η PostgreSQL, οπότε το `added.Id` είναι `0` πριν την αποθήκευση και `1000001` μετά. Επειδή αυτή η αποθήκευση στέλνει πολλά statements, το EF Core τα βάζει μέσα σε ένα transaction. Το EF Core γράφει στο log «Began transaction» και «Committed transaction» γύρω τους: είτε γράφονται και τα τρία είτε κανένα. Μια αποθήκευση που στέλνει ένα μόνο statement δεν ξεκινά transaction.

## Ένα instance ανά γραμμή {#one-instance-per-row}

Μέσα σε ένα context, κάθε γραμμή παίρνει ακριβώς ένα αντικείμενο. Δοκίμασέ το σε τρία βήματα:

1. Φόρτωσε την εργασία 44.
2. Άλλαξε τον τίτλο της χωρίς να αποθηκεύσεις.
3. Φόρτωσέ τη ξανά.

Σε κώδικα:

```csharp
var first = await db.Tasks.SingleAsync(t => t.Id == 44);
first.Title = "Changed in memory";
var second = await db.Tasks.SingleAsync(t => t.Id == 44);
```

Το δεύτερο query τρέχει πράγματι. Το log δείχνει το ίδιο `SELECT` δύο φορές. Το `second` όμως είναι το ίδιο αντικείμενο με το `first`. Ο τίτλος του είναι ακόμα «Changed in memory». Όταν ένα query επιστρέφει μια γραμμή που το context ήδη παρακολουθεί, το EF Core σου δίνει το αντικείμενο που παρακολουθεί. Δεν γράφει πάνω στις τιμές του τις τιμές της βάσης, οπότε το αντικείμενο κρατά τις τιμές που έχει ήδη. Αυτό λέγεται **identity map**.

Το `await db.Tasks.FindAsync(44)` πηγαίνει ένα βήμα παραπέρα:

1. Κοιτάζει πρώτα στο identity map.
2. Βρίσκει εκεί την εργασία 44.
3. Επιστρέφει αυτό το αντικείμενο χωρίς να στείλει κανένα query.

Επειδή κάθε request παίρνει το δικό του context, κάθε request ξεκινά με άδειο identity map.

## Αναγνώσεις που δεν χρειάζονται tracking {#reads-that-dont-need-tracking}

Είναι δελεαστικό να απορρίψεις το `AsNoTracking()` ως micro-optimization. Αυτό κοστίζει το tracking όταν διαβάζεις 100.000 εργασίες, με το ίδιο query γραμμένο με τρεις τρόπους:

| Query | Χρόνος | Δεσμευμένη μνήμη | Tracked entities |
|---|---|---|---|
| Απλό query με tracking | περίπου 240 ms | 99 MB | 100.000 |
| `.AsNoTracking()` | 58 έως 64 ms | 37 MB | 0 |
| `.Select(t => new OpenTask(…))` | 54 έως 63 ms | 35 MB | 0 |

Οι χρόνοι διέφεραν από εκτέλεση σε εκτέλεση σε αυτό το μηχάνημα. Η πρώτη εκτέλεση του query με tracking πήρε πολύ περισσότερο. Η δεσμευμένη μνήμη έμεινε ίδια. Το tracking κρατά ένα αντίγραφο κάθε γραμμής και μια εγγραφή για κάθε αντικείμενο. Αυτό είναι το μεγαλύτερο μέρος του κόστους.

Με το `AsNoTracking`, το EF Core δεν κρατά αυτά τα αντίγραφα και τις εγγραφές. Μαζί τους χάνεις και ό,τι σου δίνει η παρακολούθηση αλλαγών. Δύο queries χωρίς tracking για την ίδια γραμμή επιστρέφουν δύο ξεχωριστά αντικείμενα. Και μια αλλαγή σε ένα entity χωρίς tracking δεν πηγαίνει πουθενά:

```csharp
var task = await db.Tasks.AsNoTracking().SingleAsync(t => t.Id == 45);
task.Title = "This change is ignored";
var saved = await db.SaveChangesAsync();
```

Το `saved` είναι `0`. Το `db.Entry(task).State` είναι `Detached`: το context δεν ξέρει ότι το αντικείμενο υπάρχει.

Ένα **projection**, δηλαδή ένα `Select` σε τύπο που δεν είναι entity, δεν παρακολουθεί ποτέ τίποτα. Ένα projection ζητά επίσης μόνο τις στήλες που ονομάζεις. Γι' αυτό το `Select` του endpoint για τις ανοιχτές εργασίες έστειλε `SELECT t.id, t.title, t.due_on`. Είναι το ίδιο query με αυτό στο άρθρο για την SQL, οπότε παίρνει το ίδιο plan:

```text
 Limit
   ->  Index Scan using tasks_assignee_id_due_on_idx on tasks
         Index Cond: (assignee_id = 7)
         Filter: (NOT done)
```

Το αν βοηθά ένα index εξαρτάται μόνο από την SQL που φτάνει στην PostgreSQL, όχι από το αν την έγραψες εσύ ή το EF Core. Γι' αυτό, στα endpoints που μόνο διαβάζουν, κάνε projection στον τύπο της απάντησης. Φόρτωνε tracked entities όταν πρόκειται να τα αλλάξεις.

## Ένα context ανά request, μία λειτουργία τη φορά {#one-context-per-request-one-operation-at-a-time}

Η τεκμηρίωση του API του EF Core περιγράφει την κλάση έτσι: «Το DbContext είναι συνδυασμός των patterns Unit Of Work και Repository». Ο οδηγός ρυθμίσεων προσθέτει ότι «ένα instance του DbContext είναι σχεδιασμένο για να χρησιμοποιείται για ένα μόνο unit-of-work». Ένα **unit of work** μαζεύει τις αλλαγές που κάνει ένα κομμάτι δουλειάς και τις αποθηκεύει μαζί. Αυτόν τον ρόλο είχε το `TaskChanges` στο [άρθρο για το dependency injection](/dump/blog/aspnet-core-dependency-injection/). Σε ένα web API, ένα κομμάτι δουλειάς είναι συνήθως ένα request.

Μια συνηθισμένη ιδέα είναι να κάνεις το context singleton, για να μη δημιουργείται ένα σε κάθε request. Αν το κάνεις register έτσι, `AddDbContext<TaskBoardDb>(…, ServiceLifetime.Singleton)`, συμβαίνουν δύο πράγματα. Όλα τα requests μοιράζονται πλέον ένα identity map, οπότε το map μεγαλώνει συνέχεια. Τρία διαδοχικά requests ανέφεραν 2, 3 και μετά 4 tracked entities. Και τα requests που φτάνουν μαζί συγκρούονται. Με 200 requests, 50 τη φορά:

| Διάρκεια ζωής του context | Πέτυχαν | Απέτυχαν με `500` |
|---|---|---|
| Singleton | 48 | 152 |
| Scoped, η προεπιλογή | 200 | 0 |

Οι αποτυχίες έγραψαν στο log αυτή την εξαίρεση:

```text
System.InvalidOperationException: A second operation was started on this context instance before a previous operation completed. This is usually caused by different threads concurrently using the same instance of DbContext.
```

Ένα context δεν είναι thread-safe: χειρίζεται ένα query τη φορά. Μπορείς να πέσεις στην ίδια εξαίρεση μέσα σε ένα μόνο request, αν ξεκινήσεις δύο queries στο ίδιο context ταυτόχρονα:

```csharp
var openTask = db.Tasks.CountAsync(t => t.AssigneeId == userId && !t.Done);
var doneTask = db.Tasks.CountAsync(t => t.AssigneeId == userId && t.Done);
await Task.WhenAll(openTask, doneTask);
```

Αυτή είναι η περίπτωση για την οποία προειδοποίησε το [άρθρο για το async](/dump/blog/aspnet-core-async-and-the-thread-pool/) όταν παρουσίασε το `Task.WhenAll`. Κάνε await τα queries το ένα μετά το άλλο, ή δώσε στο καθένα το δικό του context.

## Φόρτωση σχετικών δεδομένων και το πρόβλημα N+1 {#loading-related-data-and-the-n1-problem}

Το board δείχνει κάθε εργασία με το όνομα του υπεύθυνού της. Πολλοί developers περιμένουν ότι το EF Core συμπληρώνει αυτόματα το `Assignee`. Δεν το κάνει:

```csharp
var task = await db.Tasks.SingleAsync(t => t.Id == 46);
```

Το `task.AssigneeId` είναι `995`, αλλά το `task.Assignee` είναι null, γιατί το query διάβασε μόνο τον πίνακα των εργασιών. Κώδικας όπως το `task.Assignee?.Name ?? "Unassigned"` δείχνει τότε «Unassigned» για μια εργασία που έχει υπεύθυνο, χωρίς κανένα σφάλμα.

Η πρώτη διόρθωση που έρχεται στο μυαλό είναι ένα loop:

```csharp
var tasks = await db.Tasks.OrderBy(t => t.Id).Take(50).ToListAsync(cancellationToken);
var rows = new List<BoardRow>();
foreach (var task in tasks)
{
    string? assigneeName = null;
    if (task.AssigneeId is not null)
    {
        var user = await db.Users.SingleAsync(u => u.Id == task.AssigneeId, cancellationToken);
        assigneeName = user.Name;
    }

    rows.Add(new BoardRow(task.Id, task.Title, assigneeName));
}
```

Το `BoardRow` είναι ένα record, `public record BoardRow(int Id, string Title, string? AssigneeName);`. Για 50 εργασίες, από τις οποίες οι τρεις δεν έχουν υπεύθυνο, αυτό στέλνει 48 queries: ένα για τις εργασίες, και μετά ένα για τον χρήστη κάθε εργασίας που έχει υπεύθυνο. Αυτό το μοτίβο, ένα query συν ένα ακόμα ανά γραμμή, λέγεται **πρόβλημα N+1**. Κάθε query είναι γρήγορο, αλλά το καθένα κοστίζει επίσης ένα round trip στη βάση.

Το EF Core μπορεί επίσης να το κάνει αυτό για σένα, και τότε κρύβεται ακόμα καλύτερα. Με ενεργοποιημένο το **lazy loading**, μέσω του πακέτου `Microsoft.EntityFrameworkCore.Proxies`, αρκεί να διαβάσεις το `task.Assignee` για να σταλεί ένα query για αυτόν τον χρήστη. Τα ίδια N+1 queries συμβαίνουν πίσω από την πρόσβαση σε μια property. Γι' αυτό η τεκμηρίωση της Microsoft προειδοποιεί ότι με το lazy loading το πρόβλημα δημιουργείται εύκολα.

Υπάρχουν δύο τρόποι να τα πάρεις όλα με ένα query. Το **`Include`** λέει στο EF Core να φορτώσει μια navigation property μαζί με τα entities:

```csharp
var tasks = await db.Tasks
    .Include(t => t.Assignee)
    .OrderBy(t => t.Id)
    .Take(50)
    .ToListAsync(cancellationToken);
```

```sql
SELECT t0.id, t0.assignee_id, t0.created_at, t0.done, t0.due_on, t0.title, u.id, u.active, u.email, u.name
FROM (
    SELECT t.id, t.assignee_id, t.created_at, t.done, t.due_on, t.title
    FROM tasks AS t
    ORDER BY t.id
    LIMIT @p
) AS t0
LEFT JOIN users AS u ON t0.assignee_id = u.id
ORDER BY t0.id
```

Ένα **projection** ζητά ακριβώς τις στήλες που χρειάζεται το board:

```csharp
var rows = await db.Tasks
    .OrderBy(t => t.Id)
    .Take(50)
    .Select(t => new BoardRow(t.Id, t.Title, t.Assignee!.Name))
    .ToListAsync(cancellationToken);
```

```sql
SELECT t0.id, t0.title, u.name
FROM (
    SELECT t.id, t.assignee_id, t.title
    FROM tasks AS t
    ORDER BY t.id
    LIMIT @p
) AS t0
LEFT JOIN users AS u ON t0.assignee_id = u.id
ORDER BY t0.id
```

Το `t.Assignee!.Name` θα πετούσε εξαίρεση σε συνηθισμένη C# για μια εργασία χωρίς υπεύθυνο. Εδώ δεν τρέχει ποτέ ως C#. Γίνεται `u.name` μέσα σε ένα `LEFT JOIN`. Οι εργασίες χωρίς υπεύθυνο παίρνουν απλώς όνομα null.

| Προσέγγιση | Queries | Χρόνος μετά την πρώτη εκτέλεση, με τη βάση στο ίδιο μηχάνημα |
|---|---|---|
| Loop | 48 | 20 έως 22 ms |
| `Include` | 1 | 6 έως 10 ms |
| Projection | 1 | 6 έως 7 ms |

Σε αυτό το μηχάνημα ένα round trip κοστίζει ένα κλάσμα του χιλιοστού του δευτερολέπτου. Μέσα από δίκτυο, όπου συνήθως κοστίζει ένα χιλιοστό του δευτερολέπτου ή περισσότερο, τα 47 επιπλέον queries του loop προσθέτουν 47 round trips. Η διαφορά μεγαλώνει με κάθε γραμμή.

Όταν κάνεις include μια συλλογή, όπως τις εργασίες ενός χρήστη με `Include(u => u.Tasks)`, χρησιμοποιείται το ίδιο είδος join. Έτσι οι στήλες του χρήστη επαναλαμβάνονται σε κάθε γραμμή εργασίας του. Όταν αυτό γίνει ακριβό, το `AsSplitQuery()` κάνει το EF Core να στέλνει αντί γι' αυτό ένα query ανά πίνακα.

## Γράφεις την SQL μόνος σου: FromSql και SqlQuery {#writing-sql-yourself-fromsql-and-sqlquery}

Το LINQ καλύπτει τα περισσότερα queries, αλλά μερικές φορές θέλεις να γράψεις την SQL. Το **`FromSql`** τρέχει την SQL σου και αντιστοιχίζει τα αποτελέσματα σε entities:

```csharp
var tasks = await db.Tasks
    .FromSql($"select * from tasks where title ilike '%' || {term} || '%'")
    .OrderBy(t => t.Id)
    .Take(20)
    .ToListAsync(cancellationToken);
```

```sql
SELECT t.id, t.assignee_id, t.created_at, t.done, t.due_on, t.title
FROM (
    select * from tasks where title ilike '%' || @p0 || '%'
) AS t
ORDER BY t.id
LIMIT @p1
```

Τι να προσέξεις:

- **Το `{term}` έγινε η παράμετρος `@p0`.** Το `FromSql` δέχεται ένα interpolated string, δηλαδή ένα string `$"…"`, και μετατρέπει κάθε τιμή μέσα σε άγκιστρα σε παράμετρο της βάσης, όχι σε κείμενο.
- **Το EF Core χρησιμοποίησε την SQL σου ως subquery**, ώστε να μπορεί να προσθέσει τα `ORDER BY` και `LIMIT` από το LINQ στο εξωτερικό query.
- **Η SQL σου πρέπει να επιστρέφει κάθε στήλη που αντιστοιχίζει το entity,** με τα ονόματα της αντιστοίχισης. Τα αποτελέσματα παρακολουθούνται όπως σε κάθε άλλο query.

Πολλοί developers υποθέτουν ότι ένα interpolated string μέσα σε SQL επιδέχεται σίγουρα injection. Με το `FromSql` δεν επιδέχεται. Η επίθεση `union` από το άρθρο για την SQL, αν σταλεί ως όρος αναζήτησης, επιστρέφει μηδέν γραμμές, γιατί όλο το κείμενο είναι μία τιμή παραμέτρου.

Το `FromSqlRaw` δέχεται ένα απλό string. Αν χτίσεις αυτό το string με συνένωση (concatenation), επιδέχεται injection ακριβώς όπως έδειξε το άρθρο για την SQL:

```csharp
db.Tasks.FromSqlRaw("select * from tasks where title ilike '%" + term + "%'")
```

Η ίδια επίθεση, προσαρμοσμένη ώστε να επιστρέφει κάθε στήλη που χρειάζεται το entity, επιστρέφει emails χρηστών εκεί που θα έπρεπε να είναι τίτλοι εργασιών. Ο compiler προειδοποιεί για αυτή τη γραμμή με το **EF1003**: «Method 'FromSqlRaw' inserts concatenated strings directly into the SQL, without any protection against SQL injection.» Η προειδοποίηση όμως πιάνει μόνο συνένωση γραμμένη ακριβώς εκεί, μέσα στην κλήση. Αν χτίσεις πρώτα το string σε μια μεταβλητή, δεν υπάρχει προειδοποίηση. Γι' αυτό αντιμετώπισε τον analyzer ως δίχτυ ασφαλείας, όχι ως εγγύηση. Αν χρειάζεσαι το `FromSqlRaw`, πέρνα τις τιμές ως ορίσματα: το `FromSqlRaw("… {0} …", term)` στέλνει το `term` ως παράμετρο.

### Αποτελέσματα που δεν είναι entities {#results-that-arent-entities}

Το `Database.SqlQuery<T>` επιστρέφει οποιονδήποτε τύπο, όπως ένα πλήθος ανά χρήστη:

```csharp
public record OpenCount(int AssigneeId, long OpenTasks);
```

```csharp
var counts = await db.Database
    .SqlQuery<OpenCount>($"select assignee_id, count(*) as open_tasks from tasks where not done and assignee_id is not null group by assignee_id")
    .OrderByDescending(c => c.OpenTasks)
    .Take(3)
    .ToListAsync(cancellationToken);
```

Δύο πράγματα εδώ δεν είναι προφανή:

- **Το naming convention ισχύει και για αυτούς τους τύπους.** Το EF Core περιμένει στήλες με ονόματα `assignee_id` και `open_tasks`. Αν τους δώσεις αντί γι' αυτό τα aliases `AssigneeId` και `OpenTasks`, αποτυγχάνει με «The required column 'assignee_id' was not present in the results of a 'FromSql' operation.»
- **Το `count(*)` επιστρέφει `bigint`** στην PostgreSQL, οπότε η property πρέπει να είναι `long`.

## Μαζικές αλλαγές: ExecuteUpdate και ExecuteDelete {#bulk-changes-executeupdate-and-executedelete}

Για να σημαδέψεις ως ολοκληρωμένες όλες τις ανοιχτές εργασίες ενός χρήστη μέσω της παρακολούθησης αλλαγών, χρειάζονται τρία βήματα:

1. Φόρτωσε κάθε μία από αυτές.
2. Άλλαξε την καθεμία.
3. Αποθήκευσε.

Το **`ExecuteUpdate`** στέλνει αντί γι' αυτό ένα statement:

```csharp
var changed = await db.Tasks
    .Where(t => t.AssigneeId == userId && !t.Done)
    .ExecuteUpdateAsync(s => s.SetProperty(t => t.Done, true), cancellationToken);
```

```sql
UPDATE tasks AS t
SET done = @p
WHERE t.assignee_id = @userId AND NOT (t.done)
```

Άλλαξε 178 γραμμές χωρίς να φορτώσει καμία. Το `ExecuteUpdate` τρέχει αμέσως, όχι στο `SaveChanges`. Το **`ExecuteDelete`** κάνει το ίδιο για τις διαγραφές:

```csharp
var cutoff = new DateOnly(2026, 2, 1);
var deleted = await db.Tasks
    .Where(t => t.Done && t.DueOn < cutoff)
    .ExecuteDeleteAsync(cancellationToken);
```

```sql
DELETE FROM tasks AS t
WHERE t.done AND t.due_on < @cutoff
```

Μια φυσική υπόθεση είναι ότι το `ExecuteUpdate` ενημερώνει και τα entities που έχεις ήδη φορτώσει. Δεν τα αγγίζει. Φόρτωσε μία από τις ανοιχτές εργασίες του χρήστη 9, τρέξε το παραπάνω `ExecuteUpdate` για τον χρήστη 9, και μετά κάνε ξανά query για αυτή την εργασία:

```text
tracked instance Done: False, queried again: False, same instance: True, AsNoTracking: True
```

Η βάση λέει `true`, όπως δείχνει το query χωρίς tracking. Το αντικείμενο που παρακολουθείται όμως λέει ακόμα `false`. Το νέο query επέστρεψε το ίδιο αντικείμενο με την παλιά τιμή, εξαιτίας του identity map. Αν κάτι αποθηκεύσει αργότερα αυτό το entity, μπορεί να γράψει πίσω τις παλιές τιμές. Απόφευγε να ανακατεύεις μαζικά statements και tracked entities στο ίδιο context, ή κάλεσε το `db.ChangeTracker.Clear()` πριν φορτώσεις ξανά.

## Το Dapper δίπλα στο EF Core {#dapper-next-to-ef-core}

Το **Dapper** είναι μια μικρή βιβλιοθήκη από extension methods πάνω σε μια σύνδεση βάσης. Γράφεις όλη την SQL. Το Dapper αντιστοιχίζει κάθε γραμμή σε ένα αντικείμενο, ταιριάζοντας τα ονόματα των στηλών με τα ονόματα των properties. Αυτό είναι το query για τις ανοιχτές εργασίες με το Dapper, με το ίδιο data source που χρησιμοποιεί το EF Core:

```csharp
app.MapGet("/users/{userId:int}/open-tasks-dapper", async (int userId, NpgsqlDataSource dataSource, CancellationToken cancellationToken) =>
{
    await using var connection = await dataSource.OpenConnectionAsync(cancellationToken);
    var sql = """
        select id, title, due_on as DueOn
        from tasks
        where assignee_id = @userId and not done
        order by due_on
        limit 20
        """;
    var command = new CommandDefinition(sql, new { userId }, cancellationToken: cancellationToken);
    return await connection.QueryAsync<OpenTask>(command);
});
```

Τι να προσέξεις:

- **Το `new { userId }`** δίνει τις παραμέτρους: κάθε property του ανώνυμου αντικειμένου συμπληρώνει το placeholder `@` με το ίδιο όνομα. Το Npgsql το στέλνει ως `$1`.
- **Το `CommandDefinition`** είναι ο τρόπος με τον οποίο το cancellation token φτάνει στο query. Το πιο απλό overload `QueryAsync<T>(sql, parameters)` δεν έχει παράμετρο για token.
- **Το `due_on as DueOn`** υπάρχει γιατί το Dapper ταιριάζει τα ονόματα ακριβώς, χωρίς να κάνει διάκριση πεζών και κεφαλαίων. Χωρίς το alias, το `due_on` δεν ταιριάζει με το `DueOn`. Μια κλάση με properties με setter παίρνει σιωπηλά `null` για κάθε ημερομηνία λήξης. Ένα record αντίθετα αποτυγχάνει: «A parameterless default constructor or one matching signature (System.Int32 id, System.String title, System.DateOnly due_on) is required for OpenTask materialization». Αν ορίσεις μία φορά στην εκκίνηση `DefaultTypeMap.MatchNamesWithUnderscores = true`, το `due_on` ταιριάζει επίσης με το `DueOn`.

Κάθε εργαλείο ταιριάζει σε διαφορετική δουλειά:

- **LINQ με projections** για τις περισσότερες αναγνώσεις, και **tracked entities** για να αλλάξεις λίγες γραμμές. Η αντιστοίχιση βρίσκεται σε ένα σημείο. Ο compiler ελέγχει τα ονόματα των properties.
- **`FromSql` και `SqlQuery`** όταν χρειάζεσαι ακριβή SQL αλλά θέλεις να μείνεις στο context.
- **`ExecuteUpdate` και `ExecuteDelete`** για αλλαγές σε πολλές γραμμές μαζί.
- **Dapper** όταν η ίδια η SQL είναι το ζητούμενο: queries ρυθμισμένα με το χέρι, ή queries που το LINQ δεν εκφράζει καλά. Παραιτείσαι από την παρακολούθηση αλλαγών. Τα ονόματα ελέγχονται μόνο όταν τρέχει το query.

**MySQL:** ο δημοφιλής provider της κοινότητας, το Pomelo, δεν έχει έκδοση για το EF Core 10 τη στιγμή που γράφεται το άρθρο. Η τελευταία του είναι η 9.0.0. Ο provider `MySql.EntityFrameworkCore` της Oracle έχει εκδόσεις 10.0.

## Πίσω στο WHERE που έλειπε {#back-to-the-missing-where}

Ο τύπος της παραμέτρου της βοηθητικής μεθόδου, `IEnumerable<TaskItem>`, έκανε το `tasks.Where` να σημαίνει `Enumerable.Where`, δηλαδή μεταγλωττισμένη C# που φιλτράρει αντικείμενα στη μνήμη. Το EF Core δεν έλαβε ποτέ το φίλτρο. Όταν το `ToList()` έκανε enumerate το query, ζητήθηκε από το EF Core κάθε εργασία και έστειλε ένα `SELECT` χωρίς `WHERE`. Το EF Core έφτιαξε και παρακολούθησε ένα εκατομμύριο αντικείμενα, ώστε η C# να κρατήσει 20 από αυτά. Το log έδειχνε ακριβώς αυτό. Όταν η παράμετρος έγινε `IQueryable<TaskItem>`, το φίλτρο γύρισε στην SQL, και μαζί του το index.

Οι συνήθειες που το αποτρέπουν αυτό, και τις άλλες εκπλήξεις αυτού του άρθρου:

1. **Διάβαζε το log για κάθε νέο query.** Η SQL είναι ακριβώς εκεί.
2. **Κράτα τα queries ως `IQueryable` μέχρι την τελευταία κλήση**, και κάνε αυτή την κλήση `ToListAsync` ή άλλη μέθοδο που τρέχει το query.
3. **Διάβαζε χωρίς tracking:** κάνε projection στον τύπο της απάντησης, ή χρησιμοποίησε το `AsNoTracking`.
4. **Φόρτωνε τα σχετικά δεδομένα με `Include` ή με projection**, ποτέ με ένα query ανά γραμμή.
5. **Γράφε SQL με interpolated `FromSql`**, ή με `FromSqlRaw` και ορίσματα, ποτέ με συνένωση.
6. **Ένα context ανά request, μία λειτουργία τη φορά.**

## Έλεγξε την κατανόησή σου {#check-your-understanding}

1. **Περνάς το `db.Tasks` σε μια μέθοδο με παράμετρο `IEnumerable<TaskItem>`, και αυτή καλεί το `Where` πάνω του. Τι SQL στέλνει το EF Core;** Ένα `SELECT` χωρίς `WHERE` που διαβάζει κάθε γραμμή. Αυτό συμβαίνει γιατί το `Where` είναι το `Enumerable.Where` και τρέχει στη μνήμη, αφού το EF Core έχει επιστρέψει τα πάντα.
2. **Φορτώνεις μια εργασία, αλλάζεις τον τίτλο της και καλείς το `SaveChangesAsync`. Τι στέλνεται; Τι γίνεται αν ο νέος τίτλος είναι ίδιος με τον παλιό;** Ένα `UPDATE` που ορίζει μόνο τη στήλη `title` για εκείνο το id. Αν η τιμή δεν άλλαξε, δεν στέλνεται τίποτα και το `SaveChangesAsync` επιστρέφει 0.
3. **Ένα loop πάνω σε 50 εργασίες γράφει στο log 48 queries. Γιατί, και ποιες είναι δύο διορθώσεις;** Κάνει ξεχωριστό query για τον χρήστη κάθε εργασίας που έχει υπεύθυνο: ένα query συν ένα ανά γραμμή, το πρόβλημα N+1. Φόρτωσε τους χρήστες με `Include`, ή κάνε projection των ονομάτων με `Select`, ώστε να είναι ένα query.
4. **Ποιο από αυτά είναι ασφαλές από SQL injection: το `FromSql($"… {term}")`, το `FromSqlRaw("…" + term)` ή το `FromSqlRaw("… {0}", term)`;** Το πρώτο και το τρίτο. Και τα δύο στέλνουν το `term` ως παράμετρο. Το δεύτερο το βάζει μέσα στο κείμενο της SQL.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- Τεκμηρίωση του EF Core: [διάρκεια ζωής και ρύθμιση του DbContext](https://learn.microsoft.com/en-us/ef/core/dbcontext-configuration/), [εκτέλεση στον client και στον server](https://learn.microsoft.com/en-us/ef/core/querying/client-eval), [queries με και χωρίς tracking](https://learn.microsoft.com/en-us/ef/core/querying/tracking), [παρακολούθηση αλλαγών](https://learn.microsoft.com/en-us/ef/core/change-tracking/).
- Τεκμηρίωση του EF Core: [φόρτωση σχετικών δεδομένων](https://learn.microsoft.com/en-us/ef/core/querying/related-data/), [εκτέλεση με ένα ή με χωριστά queries](https://learn.microsoft.com/en-us/ef/core/querying/single-split-queries), [queries σε SQL](https://learn.microsoft.com/en-us/ef/core/querying/sql-queries), [ExecuteUpdate και ExecuteDelete](https://learn.microsoft.com/en-us/ef/core/saving/execute-insert-update-delete), [αποδοτικά queries](https://learn.microsoft.com/en-us/ef/core/performance/efficient-querying).
- [Η κλάση DbContext](https://learn.microsoft.com/en-us/dotnet/api/microsoft.entityframeworkcore.dbcontext?view=efcore-10.0) στην αναφορά API του EF Core.
- [Τεκμηρίωση του provider Npgsql για το EF Core](https://www.npgsql.org/efcore/), και [EFCore.NamingConventions](https://github.com/efcore/EFCore.NamingConventions).
- Το [Dapper](https://github.com/DapperLib/Dapper) στο GitHub.
