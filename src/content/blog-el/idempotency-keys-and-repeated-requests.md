---
title: "Στάλθηκε δύο φορές, αποθηκεύτηκε δύο φορές: idempotency keys στο ASP.NET Core"
description: "Γιατί, μετά από ένα timeout που έρχεται αφού έχει γίνει η αποθήκευση, ένα retry δημιουργεί δεύτερη εργασία, ποιος μπορεί να στείλει το ίδιο request δύο φορές χωρίς να το αποφασίσει ο κώδικάς σου, και πώς ένα idempotency key αποθηκευμένο στην PostgreSQL αφήνει το task board να αναγνωρίσει την επανάληψη, τόσο στο δικό του POST /tasks όσο και στις κλήσεις του προς την υπηρεσία email."
pubDate: "2026-10-20T11:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - http
  - postgresql
audience:
  - backend
---

Κάποιος με αργή σύνδεση αποθηκεύει μια εργασία με τίτλο «Write the release notes». Ο client:

1. περιμένει δύο δευτερόλεπτα
2. τα παρατάει
3. ξαναδοκιμάζει

Και η δεύτερη προσπάθεια λήγει με timeout. Απ' όσο ξέρει ο client, δεν αποθηκεύτηκε τίποτα. Το task board όμως έχει τώρα δύο εργασίες με τίτλο «Write the release notes». Το log του server δείχνει δύο εντολές `INSERT`, και μετά από την καθεμιά μια γραμμή που λέει ότι το request τελείωσε.

Ο server έκανε τη δουλειά και τις δύο φορές. Γιατί λοιπόν ο client νόμισε ότι απέτυχε, και πώς κάνεις αυτή τη δεύτερη προσπάθεια ακίνδυνη; Για να απαντήσει και στις δύο ερωτήσεις, αυτό το άρθρο ακολουθεί το request μέσα από:

- τον client
- τον server
- τη βάση δεδομένων

Μετά εφαρμόζει την ίδια διόρθωση στις κλήσεις που κάνει το ίδιο το task board προς την υπηρεσία email του.

Θα χρειαστείς:

- [το άρθρο για τα endpoints σε στυλ resource και σε στυλ action](/dump/blog/resource-style-and-action-style-endpoints/) για τις ασφαλείς (safe) και τις idempotent μεθόδους, και για το `POST /tasks/{id}/complete` που έφτιαξε
- [το άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/) για τα transactions, τη στήλη version και το `If-Match`
- [το άρθρο για το async, το await και το thread pool](/dump/blog/aspnet-core-async-and-the-thread-pool/) για το `CancellationToken`
- [το άρθρο για το EF Core στο παρασκήνιο](/dump/blog/ef-core-behind-the-scenes/) για το τι στέλνει το `SaveChanges`
- [το άρθρο για την οργάνωση σε layers και σε slices](/dump/blog/layered-and-sliced-code-organization/) για την κλήση προς την υπηρεσία email

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Τι λέει ένα timeout στον client](#what-a-timeout-tells-the-client)
3. [Επαναλήψεις που δεν ελέγχεις](#repeats-you-dont-control)
4. [Ποια requests μπορούν να επαναληφθούν με ασφάλεια](#which-requests-are-safe-to-repeat)
5. [Idempotency keys](#idempotency-keys)
6. [Keys που ξαναχρησιμοποιούνται, ταυτόχρονα requests και παλιά keys](#reused-keys-simultaneous-requests-and-old-keys)
7. [Άλλοι τρόποι να γίνει η δημιουργία ασφαλής στην επανάληψη](#other-ways-to-make-creation-safe-to-repeat)
8. [Όταν το request το στέλνει το task board](#when-the-task-board-sends-the-request)
9. [Πίσω στη διπλή εργασία](#back-to-the-duplicate-task)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- EF Core 10.0.4 μέσω του Npgsql.EntityFrameworkCore.PostgreSQL 10.0.3
- Microsoft.Extensions.Http.Resilience 10.11.0
- PostgreSQL 18.6
- Chromium 152

Τα παραδείγματα τρέχουν στο περιβάλλον `Production`. Ο κώδικας ξεκινά από το task board οργανωμένο σε slices στο τέλος του [άρθρου για την οργάνωση σε layers και σε slices](/dump/blog/layered-and-sliced-code-organization/). Εκείνο το άρθρο, μαζί με το [άρθρο για τα endpoints](/dump/blog/resource-style-and-action-style-endpoints/), συγκρίνει τη δομή του task board και το στυλ των endpoints του με τις εναλλακτικές. Αυτά μένουν εκτός του άρθρου:

- background jobs
- αξιόπιστη παράδοση email
- authentication
- distributed locks
- ρύθμιση των timeouts και των πολιτικών retry

Για να φαίνεται εύκολα το πρόβλημα, το `CreateTask` περιμένει τρία δευτερόλεπτα μετά την αποθήκευση:

```csharp
await db.SaveChangesAsync(cancellationToken);
await Task.Delay(TimeSpan.FromSeconds(3), cancellationToken); // stands in for slow work after the save
```

Η καθυστέρηση παίζει τον ρόλο οποιουδήποτε αργού πράγματος γίνεται μετά την αποθήκευση:

- μιας ακόμα κλήσης σε υπηρεσία
- ενός απασχολημένου server
- ενός αργού δικτύου στον δρόμο της επιστροφής προς τον client

Η καθυστέρηση μεγαλώνει ένα παράθυρο που υπάρχει πάντα, οπότε δεν χρειάζεται να περιμένεις την κακή τύχη για να δεις τι γίνεται μέσα του.

## Τι λέει ένα timeout στον client {#what-a-timeout-tells-the-client}

Ο client της αρχής είναι μια εφαρμογή console σε .NET με timeout δύο δευτερολέπτων, που δοκιμάζει δύο φορές:

```csharp
var http = new HttpClient { BaseAddress = new Uri("http://localhost:5080"), Timeout = TimeSpan.FromSeconds(2) };
for (var attempt = 1; attempt <= 2; attempt++)
{
    try
    {
        var response = await http.PostAsJsonAsync("/tasks", new { title });
        Console.WriteLine($"attempt {attempt}: {(int)response.StatusCode}");
        break;
    }
    catch (TaskCanceledException exception)
    {
        Console.WriteLine($"attempt {attempt}: {exception.Message}");
    }
}
```

```text
2.04s attempt 1: The request was canceled due to the configured HttpClient.Timeout of 2 seconds elapsing.
4.04s attempt 2: The request was canceled due to the configured HttpClient.Timeout of 2 seconds elapsing.
```

Η βάση δεδομένων έχει δύο γραμμές με αυτόν τον τίτλο. Το log της εφαρμογής δείχνει κάθε request να τελειώνει, μόλις ανεβάσεις το `Microsoft.AspNetCore.Hosting.Diagnostics` σε `Information` (τα templates του `dotnet new` το κρύβουν ορίζοντας το `Microsoft.AspNetCore` σε `Warning`):

```text
INSERT INTO tasks (assignee_id, completed_at, done, due_on, priority, tags, title, version) …
Request finished HTTP/1.1 POST http://localhost:5080/tasks - 499 - - 1959.0454ms
INSERT INTO tasks (assignee_id, completed_at, done, due_on, priority, tags, title, version) …
Request finished HTTP/1.1 POST http://localhost:5080/tasks - 499 - - 1999.6807ms
```

Βήμα βήμα, για κάθε προσπάθεια:

1. Το request φτάνει στον server. Το `SaveChangesAsync` στέλνει το `INSERT` και κάνει commit. Η γραμμή αποθηκεύεται.
2. Ο handler ξεκινά την καθυστέρηση των τριών δευτερολέπτων.
3. Μετά από δύο δευτερόλεπτα, το `HttpClient` τα παρατάει. Ακυρώνει το request και κλείνει τη σύνδεση. Ο κώδικάς σου παίρνει ένα `TaskCanceledException`.
4. Ο Kestrel, ο web server του ASP.NET Core, καταλαβαίνει ότι η σύνδεση έκλεισε και ακυρώνει το `CancellationToken` του request, κάτι που τελειώνει νωρίτερα την καθυστέρηση.
5. Δεν στάλθηκε απάντηση, οπότε ο Kestrel καταγράφει status `499`. Αυτό δεν είναι πραγματικό HTTP status. Ο κώδικας του Kestrel λέει ότι χρησιμοποιεί το `499` «για logging» όταν «το request ακυρώθηκε και δεν στάλθηκε απάντηση». Τίποτα δεν καταγράφεται ως warning ή ως error.

Τι να προσέξεις:

- Η ακύρωση ενός request σταματά τον κώδικα που τρέχει ακόμα. Η ακύρωση δεν αναιρεί όσα έχουν ήδη γίνει. Το commit έγινε στο βήμα 1.
- Από τη μεριά του client, τρεις διαφορετικές καταστάσεις μοιάζουν ίδιες:
  - το request δεν έφτασε ποτέ στον server
  - ο server έκανε τη δουλειά αλλά η απάντηση χάθηκε
  - ο server δουλεύει ακόμα

  Ένα timeout λέει στον client μόνο ότι σταμάτησε να περιμένει.
- Άρα ένα retry μετά από timeout είναι μαντεψιά. Για το `POST /tasks`, μια λάθος μαντεψιά δημιουργεί δεύτερη εργασία.

## Επαναλήψεις που δεν ελέγχεις {#repeats-you-dont-control}

Αν αφαιρέσεις τον βρόχο των retries, το πρόβλημα δεν φεύγει, γιατί ο κώδικάς σου δεν είναι το μόνο που στέλνει ένα request δύο φορές.

**Ο χρήστης.** Αν πατήσει δύο φορές το κουμπί αποθήκευσης, στέλνονται δύο requests ταυτόχρονα. Πετυχαίνουν και τα δύο:

```text
201 /tasks/10003
201 /tasks/10004
```

**Ο browser.** Αν ο Chromium στείλει ένα request σε σύνδεση που έχει ήδη χρησιμοποιήσει και η σύνδεση κλείσει πριν φτάσει οποιοδήποτε μέρος της απάντησης, ξαναστέλνει το ίδιο request σε νέα σύνδεση, όποια κι αν είναι η μέθοδος. Σε ένα τεστ με server που κλείνει μια σύνδεση που έχει ήδη χρησιμοποιηθεί όταν φτάνει ένα `POST`, ένα `POST` με `fetch` από μια σελίδα στάλθηκε δύο φορές. Ο κώδικας της σελίδας είδε ένα μόνο `201` και δεν έμαθε ποτέ για την πρώτη προσπάθεια. Ο κώδικας δικτύου του Firefox έχει παρόμοιο κανόνα. Το RFC 9110, η προδιαγραφή του HTTP, το επιτρέπει: «a client might automatically retry a POST request if the underlying transport connection closed before any part of a response is received, particularly if an idle persistent connection was used.»

Το `HttpClient` του .NET έχει τον ίδιο τύπο κανόνα, αλλά τον εφαρμόζει μόνο σε requests χωρίς body. Έτσι, απέναντι στον ίδιο server, ένα `POST` με JSON απέτυχε με `HttpRequestException: An error occurred while sending the request. (ResponseEnded)` αντί να σταλεί ξανά.

**Η Angular.** Ο τελεστής `retry()` του RxJS ξαναστέλνει ένα request όταν αποτυγχάνει. Ο οδηγός HTTP της Angular τον περιγράφει ως προσπάθεια «να ξανακάνει subscribe συγκεκριμένο αριθμό φορών». Ο τελεστής ξαναδοκιμάζει σε κάθε σφάλμα, μαζί και σε ένα `400` ή `422` που δεν θα πετύχει ποτέ.

**Οι resilience handlers.** Το `AddStandardResilienceHandler` από το `Microsoft.Extensions.Http.Resilience` προσθέτει retries σε ένα `HttpClient`. Από προεπιλογή, ο handler κάνει retry σε κάθε μέθοδο, μαζί και στο `POST`. Η [τελευταία ενότητα](#when-the-task-board-sends-the-request) δείχνει τι κάνει αυτό στα emails του task board.

Άρα ένα `POST` μπορεί να φτάσει δύο φορές ακόμα κι αν ο κώδικάς σου δεν κάνει ποτέ retry. Το αν αυτό κάνει ζημιά εξαρτάται από το request.

## Ποια requests μπορούν να επαναληφθούν με ασφάλεια {#which-requests-are-safe-to-repeat}

Το [άρθρο για τα endpoints](/dump/blog/resource-style-and-action-style-endpoints/#what-http-and-fielding-say-about-post) κάλυψε τους δύο όρους του RFC 9110 γι' αυτό. Ένα ασφαλές (safe) request είναι ουσιαστικά μόνο για ανάγνωση, όπως το `GET`. Ένα idempotent request έχει το ίδιο επιδιωκόμενο αποτέλεσμα είτε σταλεί μία φορά είτε πολλές. Αυτό γίνεται όταν στέλνεις δύο φορές στη σειρά μερικά requests του task board:

| Request | Πρώτο | Δεύτερο | Αποτέλεσμα |
|---|---|---|---|
| `GET /tasks/42` | `200` | `200` | δεν αλλάζει τίποτα |
| `POST /tasks/42/complete` | `204` | `204` | ολοκληρώνεται μία φορά, ένα email |
| `PUT /tasks/43` με `If-Match: "1"` | `204` | `412` | μετονομάζεται μία φορά |
| `POST /tasks` | `201` | `201` | δύο εργασίες |

Τι να προσέξεις:

- Το `complete` είναι idempotent εξαιτίας του τρόπου που είναι γραμμένο. Το `UPDATE` του αλλάζει μόνο γραμμές για εργασίες που δεν έχουν ολοκληρωθεί ακόμα, οπότε το δεύτερο request δεν αλλάζει τίποτα και απαντά πάλι `204`.
- Το επαναλαμβανόμενο `PUT` δεν εφαρμόζει την αλλαγή δύο φορές, γιατί ο έλεγχος της version το απορρίπτει. Το επαναλαμβανόμενο `PUT` απαντά `412`, οπότε ένας client που έκανε retry πρέπει να ξαναφορτώσει την εργασία. Εκεί ο client βρίσκει τη δική του αλλαγή ήδη αποθηκευμένη.
- Το `POST /tasks` δημιουργεί νέα γραμμή κάθε φορά. Τίποτα στο request δεν λέει στον server ότι το έχει ξαναδεί.

Το RFC 9110 βάζει τον κανόνα για τους clients που κάνουν retry από μόνοι τους: «A client SHOULD NOT automatically retry a request with a non-idempotent method unless it has some means to know that the request semantics are actually idempotent, regardless of the method, or some means to detect that the original request was never applied.» Το `POST` δεν είναι idempotent εξ ορισμού. Ένα συγκεκριμένο `POST` όμως, όπως το `complete`, μπορεί να είναι. Άρα η λύση για το `POST /tasks` είναι να δώσεις στον server κάτι που του λέει ότι ένα request είναι επανάληψη.

## Idempotency keys {#idempotency-keys}

Ένα **idempotency key** είναι μια τυχαία τιμή που ο client δημιουργεί μία φορά για κάθε πράγμα που θέλει να κάνει ο χρήστης, όπως «δημιούργησε αυτή την εργασία», και τη στέλνει με κάθε προσπάθεια. Ο server αποθηκεύει το key στο ίδιο transaction με την εργασία. Όταν φτάνει ένα request με key που ο server έχει ήδη αποθηκεύσει, ο server ξέρει ότι η δουλειά έχει γίνει και επιστρέφει την υπάρχουσα εργασία αντί να δημιουργήσει άλλη.

Ο client στέλνει το key σε ένα header `Idempotency-Key` του request. Το όνομα προέρχεται από μια πρόταση προς το IETF, την ομάδα που γράφει τα πρότυπα του HTTP. Η πρόταση έληξε χωρίς να γίνει πρότυπο. Το API της Stripe όμως και άλλα δημόσια APIs χρησιμοποιούν το header όπως το περιγράφει η πρόταση. Το ASP.NET Core δεν έχει τίποτα ενσωματωμένο γι' αυτό, οπότε ο παρακάτω κώδικας είναι όλη η υλοποίηση.

### Η μεριά του server {#the-server-side}

Ένας πίνακας καταγράφει ποιο key δημιούργησε ποια εργασία:

```sql
create table idempotency_keys (
    key text primary key,
    task_id integer not null references tasks (id),
    created_at timestamptz not null default now()
);
```

μαζί με ένα entity και δύο γραμμές ρύθμισης του μοντέλου:

```csharp
public class IdempotencyKey
{
    public string Key { get; set; } = "";
    public int TaskId { get; set; }
    public TaskItem? Task { get; set; }
    public DateTime CreatedAt { get; set; }
}

modelBuilder.Entity<IdempotencyKey>().HasKey(k => k.Key);
modelBuilder.Entity<IdempotencyKey>().Property(k => k.CreatedAt).HasDefaultValueSql("now()");
```

Το `CreateTask` διαβάζει το key από το header και προσθέτει μια γραμμή για το key δίπλα στην εργασία:

```csharp
public static async Task<Created<TaskDetails>> Handle(
    NewTask newTask,
    [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey,
    TaskBoardDb db,
    CancellationToken cancellationToken)
{
    var task = new TaskItem { Title = newTask.Title, AssigneeId = newTask.AssigneeId, DueOn = newTask.DueOn, Priority = newTask.Priority, Version = 1 };
    db.Tasks.Add(task);

    if (idempotencyKey is not null)
    {
        db.IdempotencyKeys.Add(new IdempotencyKey { Key = idempotencyKey, Task = task });
    }

    try
    {
        await db.SaveChangesAsync(cancellationToken);
    }
    catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
    {
        db.ChangeTracker.Clear();
        var saved = await db.IdempotencyKeys
            .Where(k => k.Key == idempotencyKey)
            .Select(k => new TaskDetails(k.Task!.Id, k.Task.Title, k.Task.Done, k.Task.DueOn, k.Task.Priority, k.Task.CompletedAt, k.Task.Tags, k.Task.Version))
            .SingleAsync(cancellationToken);
        return TypedResults.Created($"/tasks/{saved.Id}", saved);
    }

    await Task.Delay(TimeSpan.FromSeconds(3), cancellationToken); // stands in for slow work after the save
    return TypedResults.Created($"/tasks/{task.Id}", new TaskDetails(task.Id, task.Title, task.Done, task.DueOn, task.Priority, task.CompletedAt, task.Tags, task.Version));
}
```

Τι να προσέξεις:

- Το `SaveChangesAsync` εισάγει την εργασία και μετά τη γραμμή του key, σε ένα transaction. Είτε αποθηκεύονται και τα δύο είτε κανένα, οπότε ένα αποθηκευμένο key δείχνει πάντα σε αποθηκευμένη εργασία.
- Το key είναι το primary key του πίνακα, οπότε η PostgreSQL αρνείται δεύτερη γραμμή με το ίδιο key. Αυτή η άρνηση είναι το σφάλμα `23505`, ένα unique violation, που το EF Core το βάζει μέσα σε ένα `DbUpdateException`. Στον SQL Server η ίδια άρνηση είναι το σφάλμα `2627` ή `2601`, και στη MySQL είναι το `1062`, οπότε εκεί το φίλτρο του `catch` ελέγχει αυτούς τους αριθμούς.
- Το `ChangeTracker.Clear()` πετάει την εργασία και το key που δεν αποθηκεύτηκαν, ώστε το context να μην προσπαθήσει να τα εισαγάγει ξανά. Μετά ο handler διαβάζει την εργασία στην οποία δείχνει το key και την επιστρέφει.
- Το μόνο unique constraint που μπορεί να παραβιάσει αυτό το insert είναι του key, αφού τα ids των εργασιών τα δίνει η βάση δεδομένων. Αν ο πίνακας είχε και άλλες στήλες με unique constraints, ο handler θα έλεγχε επίσης ποιο constraint παραβιάστηκε, μέσω του `PostgresException.ConstraintName`.
- Η απάντηση είναι η εργασία όπως είναι τώρα. Αν κάποιος τη μετονόμασε στο μεταξύ, ένα replay δείχνει τον νέο τίτλο. Ο οδηγός της AWS για τα retries ζητά μόνο μια «σημασιολογικά ισοδύναμη απάντηση». Το API της Stripe αντίθετα αποθηκεύει τον αρχικό status code και το αρχικό body και τα ξαναστέλνει ακριβώς, με κόστος περισσότερες στήλες.
- Το key είναι προαιρετικό. Χωρίς αυτό, ο handler δουλεύει όπως πριν και δεν προστατεύεται. Ένα API μπορεί επίσης να το απαιτεί και να απαντά `400` όταν λείπει.

### Η μεριά του client {#the-client-side}

Το key ανήκει στην ενέργεια του χρήστη, όχι στην προσπάθεια HTTP. Γι' αυτό ο client το δημιουργεί μία φορά, πριν από την πρώτη του προσπάθεια, και στέλνει την ίδια τιμή κάθε φορά. Αυτός είναι ο client της αρχής, αλλαγμένος ώστε να το κάνει:

```csharp
var key = Guid.CreateVersion7().ToString();
for (var attempt = 1; attempt <= 3; attempt++)
{
    var request = new HttpRequestMessage(HttpMethod.Post, "/tasks");
    request.Content = JsonContent.Create(new { title });
    request.Headers.Add("Idempotency-Key", key);
    // …send, and stop on success
}
```

Αν δημιουργούσες το key μέσα στον βρόχο, κάθε προσπάθεια θα είχε δικό της key. Έτσι ο server θα θεωρούσε κάθε retry καινούργιο.

Σε ένα component της Angular, το key μπορεί να ζει όσο ζει η τρέχουσα εργασία της φόρμας. Αντικαθίσταται μόνο αφού πετύχει μια αποθήκευση, οπότε αν πατήσεις ξανά το κουμπί αποθήκευσης μετά από timeout, ξαναστέλνεται το ίδιο key:

```ts
private idempotencyKey = crypto.randomUUID();
protected saving = signal(false);

save(newTask: NewTask) {
  this.saving.set(true);
  const headers = { "Idempotency-Key": this.idempotencyKey };
  this.http.post<TaskDetails>("/tasks", newTask, { headers }).subscribe({
    next: () => {
      this.idempotencyKey = crypto.randomUUID();
      this.saving.set(false);
    },
    error: () => {
      this.saving.set(false);
    },
  });
}
```

Τι να προσέξεις:

- Αν δέσεις την ιδιότητα `disabled` του κουμπιού αποθήκευσης στο `saving()`, σταματάς το διπλό κλικ πριν γίνει δύο requests.
- Το `crypto.randomUUID()` υπάρχει μόνο σε secure contexts: σελίδες που σερβίρονται μέσω HTTPS ή από το `localhost`.

### Πάλι η αρχή {#the-opening-again}

Με το key, ο client της αρχής παίρνει μία εργασία:

```text
2.03s attempt 1: TaskCanceledException
2.19s attempt 2: 201 /tasks/10005
```

Η πρώτη προσπάθεια αποθήκευσε την εργασία και το key της, και μετά έληξε με timeout κατά την καθυστέρηση. Το insert της δεύτερης προσπάθειας βρήκε το αποθηκευμένο key, οπότε ο handler επέστρεψε αμέσως την ίδια εργασία. Υπάρχει μία γραμμή.

Το ίδιο με το `curl`, που στέλνει ένα key τρεις φορές:

```text
first request                                201 /tasks/10007   3.00 s
same request again                           201 /tasks/10007   0.01 s
same task, other spacing and field order     201 /tasks/10007   0.01 s
```

Οι επαναλήψεις είναι γρήγορες επειδή επιστρέφουν πριν από την καθυστέρηση.

## Keys που ξαναχρησιμοποιούνται, ταυτόχρονα requests και παλιά keys {#reused-keys-simultaneous-requests-and-old-keys}

Η μικρότερη εκδοχή χειρίζεται ένα απλό retry. Μερικές ακόμα περιπτώσεις θέλουν πιο προσεκτική ματιά.

### Ένα key που ξαναχρησιμοποιείται για διαφορετικό request {#a-key-reused-for-a-different-request}

Αν στείλεις το ίδιο key με διαφορετικό τίτλο, παίρνεις πίσω την πρώτη εργασία:

```text
same key, title "Fix the login form"         201 /tasks/10007   {"title":"Plan the sprint"}
```

Ο client ζήτησε «Fix the login form» και πήρε `201`. Τέτοια εργασία όμως δεν υπάρχει. Η επαναχρησιμοποίηση ενός key για κάτι άλλο είναι bug στον client. Αν ο server ξαναστείλει τη λάθος εργασία, κρύβει αυτό το bug. Γι' αυτό ο server αποθηκεύει επίσης ένα **fingerprint** του request, ένα hash του περιεχομένου του, και το συγκρίνει σε κάθε replay. Ο πίνακας παίρνει μία ακόμα στήλη:

```sql
create table idempotency_keys (
    key text primary key,
    fingerprint text not null,
    task_id integer not null references tasks (id),
    created_at timestamptz not null default now()
);
```

και το entity μια αντίστοιχη ιδιότητα `Fingerprint`. Ο handler υπολογίζει το fingerprint πριν από την αποθήκευση, το αποθηκεύει μαζί με το key και το ελέγχει στο `catch`:

```csharp
public static async Task<Results<Created<TaskDetails>, ProblemHttpResult>> Handle(
    NewTask newTask,
    [FromHeader(Name = "Idempotency-Key"), StringLength(100)] string? idempotencyKey,
    TaskBoardDb db,
    CancellationToken cancellationToken)
{
    // …
    var fingerprint = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(newTask)));
    if (idempotencyKey is not null)
    {
        db.IdempotencyKeys.Add(new IdempotencyKey { Key = idempotencyKey, Fingerprint = fingerprint, Task = task });
    }

    try
    {
        await db.SaveChangesAsync(cancellationToken);
    }
    catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
    {
        db.ChangeTracker.Clear();
        var saved = await db.IdempotencyKeys
            .Where(k => k.Key == idempotencyKey)
            .Select(k => new { k.Fingerprint, Task = new TaskDetails(k.Task!.Id, k.Task.Title, k.Task.Done, k.Task.DueOn, k.Task.Priority, k.Task.CompletedAt, k.Task.Tags, k.Task.Version) })
            .SingleAsync(cancellationToken);
        if (saved.Fingerprint != fingerprint)
        {
            return TypedResults.Problem("This Idempotency-Key was already used with a different request.", statusCode: StatusCodes.Status422UnprocessableEntity);
        }

        return TypedResults.Created($"/tasks/{saved.Task.Id}", saved.Task);
    }
    // …
}
```

```text
first request                                201 /tasks/10014   3.01 s
same request again                           201 /tasks/10014   0.03 s
same task, other spacing and field order     201 /tasks/10014   0.02 s
same key, title "Fix the login form"         422
no key                                       201 /tasks/10018
```

Τι να προσέξεις:

- Το fingerprint είναι ένα hash SHA-256 του record `NewTask` στο οποίο έγινε το binding, και όχι του ακατέργαστου body. Αυτά δίνουν το ίδιο fingerprint:
  - επιπλέον κενά
  - διαφορετική σειρά ιδιοτήτων
  - μια προεπιλεγμένη τιμή γραμμένη ρητά, όπως `"priority":"Normal"`
- Ο τύπος επιστροφής απαριθμεί τώρα το `ProblemHttpResult` δίπλα στο `Created<TaskDetails>`, αφού ο handler μπορεί να απαντήσει με οποιοδήποτε από τα δύο.
- Στη φόρμα της Angular, το key επιβιώνει μετά από μια αποθήκευση που απέτυχε. Αν ο χρήστης αλλάξει τη φόρμα μετά από timeout και αποθηκεύσει ξανά, το ίδιο key φτάνει με διαφορετικό body. Αν η πρώτη προσπάθεια αποθηκεύτηκε, το `422` λέει στον χρήστη ότι πέρασε.
- Το `StringLength(100)` ελέγχει το header όπως κάθε άλλη παράμετρο. Ένα key 101 χαρακτήρων απαντά `400` με σφάλμα επικύρωσης για το `idempotencyKey`.
- Το άλμα από το 10014 στο 10018 είναι αναμενόμενο. Κάθε insert που απέτυχε στο key είχε ήδη πάρει ένα id από το sequence πριν το unique violation το κάνει rollback, και η PostgreSQL δεν ξαναχρησιμοποιεί αυτά τα ids.

Η πρόταση του IETF προτείνει τους ίδιους status codes: `422` για key που ξαναχρησιμοποιείται με διαφορετικό payload, και `400` όταν ένα API απαιτεί key και αυτό λείπει. Η πρόταση αφήνει το fingerprint προαιρετικό. Για key προτείνει ένα UUID «or a similar random identifier». Το API της Stripe δέχεται keys έως 255 χαρακτήρες.

### Δύο requests με το ίδιο key ταυτόχρονα {#two-requests-with-the-same-key-at-once}

Οκτώ requests με το ίδιο key, σταλμένα την ίδια στιγμή, πέντε φορές:

```text
8 × 201 /tasks/10011   tasks: 1
8 × 201 /tasks/10020   tasks: 1
8 × 201 /tasks/10027   tasks: 1
8 × 201 /tasks/10036   tasks: 1
8 × 201 /tasks/10043   tasks: 1
```

Κάθε request παίρνει την ίδια εργασία. Αυτό δουλεύει εξαιτίας του τρόπου που η PostgreSQL χειρίζεται ένα unique index: «Αν ένα transaction έχει ήδη εισαγάγει γραμμή με την ίδια μοναδική τιμή αλλά δεν έχει κάνει ακόμα commit, η δεύτερη εισαγωγή πρέπει να περιμένει για να φανεί αν το πρώτο transaction θα κάνει commit». Το insert του πρώτου request δεσμεύει το key. Καθένα από τα άλλα είτε περιμένει μέσα στο `SaveChangesAsync` μέχρι να κάνει commit το transaction του πρώτου request, είτε, αν το insert του τρέξει μετά το commit, βρίσκει αμέσως το key. Και στις δύο περιπτώσεις η PostgreSQL απορρίπτει το insert τους με unique violation, και ο handler επιστρέφει ξανά την ήδη αποθηκευμένη εργασία (replay).

Για να δεις την αναμονή μόνη της, μια συνεδρία `psql` εισάγει ένα key και κρατά το transaction της ανοιχτό για τρία δευτερόλεπτα, ενώ το API δέχεται ένα request με το ίδιο key. Το `pg_stat_activity` δείχνει το request να περιμένει σε ένα `Lock` τύπου `transactionid`. Όταν το `psql` κάνει rollback, το request προχωρά και δημιουργεί την εργασία του. Όταν το `psql` κάνει commit, το request βρίσκει το key και, αφού το `psql` αποθήκευσε διαφορετικό fingerprint, απαντά `422`.

Άρα ένα διπλό request που φτάνει όσο το πρώτο αποθηκεύει ακόμα περιμένει το πρώτο αντί να αποτύχει. Το κόστος είναι ένα lock που κρατιέται όσο διαρκεί η αποθήκευση. Η πρόταση του IETF ακολουθεί την άλλη προσέγγιση. Η πρόταση απαντά `409 Conflict` όσο τρέχει ακόμα το πρώτο request. Αυτό χρειάζεται μια γραμμή «σε εξέλιξη», και έναν τρόπο να καθαριστεί αν εκείνο το request καταρρεύσει.

### Διαγραφή των παλιών keys {#removing-old-keys}

Ο πίνακας μεγαλώνει με κάθε request που έχει key. Τα keys χρειάζεται μόνο να ζουν περισσότερο από τα retries του client, οπότε αρκεί να διαγράφεις τα παλιά:

```sql
delete from idempotency_keys where created_at < now() - interval '24 hours';
```

Μετά τη διαγραφή, ένα request με εκείνο το παλιό key δημιουργεί νέα εργασία. Η Stripe γράφει ότι διαγράφει τα keys όταν έχουν περάσει «τουλάχιστον 24 ώρες» από τη δημιουργία τους. Η πρόταση του IETF αφήνει κάθε API να ορίσει τη λήξη. Η διαγραφή σε τακτά διαστήματα είναι background δουλειά που αυτό το άρθρο αφήνει έξω.

## Άλλοι τρόποι να γίνει η δημιουργία ασφαλής στην επανάληψη {#other-ways-to-make-creation-safe-to-repeat}

Ένα idempotency key είναι ένας από διάφορους τρόπους με τους οποίους ένας server αναγνωρίζει μια επανάληψη.

**Ένα id που δημιουργεί ο client.** Ο client δημιουργεί ο ίδιος το id της εργασίας, για παράδειγμα με το `Guid.CreateVersion7()` στο .NET 9 και νεότερα. Ο πίνακας χρησιμοποιεί primary key τύπου `uuid`. Μια επανάληψη προσπαθεί να εισαγάγει το ίδιο id, και το `on conflict do nothing` της PostgreSQL κάνει αυτό το δεύτερο insert no-op:

```sql
insert into client_tasks (id, title) values ('0199f5a8-6a51-7c2e-9a44-1d2f3b4c5d6e', 'Write the release notes')
on conflict (id) do nothing returning id;
```

Η πρώτη εκτέλεση επιστρέφει το id (`INSERT 0 1`). Η δεύτερη δεν επιστρέφει γραμμές (`INSERT 0 0`). Μια τρίτη εκτέλεση με το ίδιο id και τον τίτλο «Fix the login form» επιστρέφει επίσης `INSERT 0 0`, σιωπηλά. Χωρίς fingerprint, ένα διαφορετικό request με το ίδιο id περνά απαρατήρητο. Τα ids των εργασιών του task board είναι ακέραιοι που δημιουργεί η βάση δεδομένων, οπότε η αλλαγή θα άλλαζε τον πίνακα και το API.

**Ένα φυσικό unique constraint.** Αν τα δεδομένα έχουν κάτι που πρέπει να είναι μοναδικό, όπως έναν αριθμό παραγγελίας από άλλο σύστημα, ένα unique index πάνω του απορρίπτει την επανάληψη. Οι εργασίες δεν έχουν κάτι τέτοιο: δύο εργασίες μπορούν να έχουν τον ίδιο τίτλο.

**Μια idempotent ενέργεια.** Το `POST /tasks/{id}/complete` μπορεί να επαναληφθεί με ασφάλεια επειδή ο κανόνας του είναι «όρισε την εργασία ως ολοκληρωμένη», όχι «αντίστρεψε την κατάστασή της». Αν σχεδιάσεις μια λειτουργία ώστε η επανάληψή της να μην έχει άλλο αποτέλεσμα, το πρόβλημα φεύγει για εκείνη τη λειτουργία.

| | Idempotency key | Id που δημιουργεί ο client | Φυσικό unique constraint |
|---|---|---|---|
| Αλλαγή στο schema | ένας επιπλέον πίνακας | η στήλη id γίνεται `uuid` | ένα unique index |
| Εντοπίζει διαφορετικό request με την ίδια τιμή | ναι, με fingerprint | όχι | όχι |
| Παλιές τιμές | διαγράφονται μετά από λίγο | μένουν με τη γραμμή | μένουν με τη γραμμή |
| Δουλεύει όταν τα δεδομένα δεν έχουν φυσικό κλειδί | ναι | ναι | όχι |

## Όταν το request το στέλνει το task board {#when-the-task-board-sends-the-request}

Το task board κάνει και δικά του requests. Το `HttpMailSender` στέλνει με POST κάθε email ολοκλήρωσης στην υπηρεσία email. Η προσθήκη του standard resilience handler στο `HttpClient` του είναι μία γραμμή:

```csharp
builder.Services.AddHttpClient<IMailSender, HttpMailSender>(client => client.BaseAddress = new Uri(builder.Configuration["Mail:BaseUrl"]!))
    .AddStandardResilienceHandler();
```

Από προεπιλογή, ο handler κάνει έως τρία retries και περιμένει λίγο περισσότερο κάθε φορά. Ο handler κάνει retry μετά από:

- αποτυχία σύνδεσης
- προσπάθεια που κρατά περισσότερο από 10 δευτερόλεπτα
- απάντηση `408`, `429` ή οποιαδήποτε `5xx`

Η τεκμηρίωση της Microsoft λέει τον κίνδυνο ευθέως: «Από προεπιλογή, ο standard resilience handler είναι ρυθμισμένος να κάνει retries για όλες τις μεθόδους HTTP. … αν ένα POST request εισάγει μια νέα εγγραφή σε μια βάση δεδομένων, τότε τα retries για ένα τέτοιο request θα μπορούσαν να οδηγήσουν σε διπλά δεδομένα». Για την υπηρεσία email, διπλά δεδομένα σημαίνει δεύτερο email.

Μια υπηρεσία email για δοκιμή το δείχνει. Στέλνει το email και μετά απαντά `503`, όπως μπορεί να κάνει μια υπηρεσία όταν αποτυγχάνει αφού έχει κάνει τη δουλειά:

```text
no handler      complete: 500    emails sent: 1
with handler    complete: 204    emails sent: 2
```

Τι να προσέξεις:

- Αυτή είναι η αρχή με τους ρόλους ανάποδα. Το task board είναι τώρα ο client. Η υπηρεσία email έκανε τη δουλειά. Το `503` είπε στο task board ότι απέτυχε.
- Χωρίς τον handler, η ολοκλήρωση της εργασίας απάντησε `500`, αν και η εργασία είχε αποθηκευτεί ως ολοκληρωμένη πριν σταλεί το email.
- Με τον handler, το retry έκρυψε το `503` από αυτόν που ολοκλήρωσε την εργασία. Το retry έστειλε επίσης στον υπεύθυνο της εργασίας δεύτερο email.

Η διόρθωση είναι ίδια με του `POST /tasks`. Αν η υπηρεσία email δέχεται idempotency key, το `HttpMailSender` δημιουργεί ένα για κάθε email, πριν από τα retries του handler:

```csharp
public async Task SendAsync(OutgoingMail message, CancellationToken cancellationToken)
{
    var request = new HttpRequestMessage(HttpMethod.Post, "/messages");
    request.Content = JsonContent.Create(message);
    request.Headers.Add("Idempotency-Key", Guid.CreateVersion7().ToString());

    var response = await http.SendAsync(request, cancellationToken);
    response.EnsureSuccessStatusCode();
}
```

Ο handler ξαναστέλνει το ίδιο request, μαζί με το header. Με μια υπηρεσία email για δοκιμή που θυμάται τα keys:

```text
with handler and key    complete: 204    emails sent: 1, then a duplicate key ignored
```

Αν η υπηρεσία email δεν δέχεται keys, κλείσε τα retries για τα requests που αλλάζουν κάτι:

```csharp
using Microsoft.Extensions.Http.Resilience;

builder.Services.AddHttpClient<IMailSender, HttpMailSender>(client => client.BaseAddress = new Uri(builder.Configuration["Mail:BaseUrl"]!))
    .AddStandardResilienceHandler(options => options.Retry.DisableForUnsafeHttpMethods());
```

Αυτή η εκτέλεση στέλνει ένα email και απαντά `500`, σαν να μην υπήρχε handler. Το `DisableForUnsafeHttpMethods` σταματά τα retries για αυτές τις μεθόδους:

- `POST`
- `PATCH`
- `PUT`
- `DELETE`
- `CONNECT`

Αυτό περιλαμβάνει τα `PUT` και `DELETE`, αν και το RFC 9110 τα ορίζει ως idempotent. Το `DisableForUnsafeHttpMethods` είναι σημαδεμένο ως experimental στον κώδικα του πακέτου, αν και η κλήση του όπως παραπάνω δεν βγάζει warning.

Καμία από τις δύο διορθώσεις δεν στέλνει το email όταν η υπηρεσία email μένει εκτός λειτουργίας περισσότερο από όσο κρατούν τα retries. Γι' αυτό χρειάζεται το email να αποθηκευτεί και να σταλεί αργότερα από background δουλειά, κάτι που μένει εκτός αυτού του άρθρου.

## Πίσω στη διπλή εργασία {#back-to-the-duplicate-task}

Ο client νόμισε ότι η αποθήκευση απέτυχε. Ένα timeout όμως σημαίνει μόνο ότι ο client σταμάτησε να περιμένει. Το `INSERT` είχε ήδη κάνει commit όταν ο client τα παράτησε. Η ακύρωση του request δεν μπορούσε να το αναιρέσει. Κάθε retry έκανε το ίδιο, και ο client είδε δύο αποτυχίες για δύο αποθηκευμένες εργασίες.

Η διόρθωση είναι να αφήσεις τον server να αναγνωρίσει το retry. Με ένα idempotency key που δημιουργείται μία φορά ανά ενέργεια και αποθηκεύεται στο ίδιο transaction με την εργασία, το retry βρίσκει το key και παίρνει πίσω την πρώτη εργασία. Αυτό σημαίνει μία γραμμή, ό,τι κι αν έγινε με την πρώτη απάντηση. Το ίδιο ισχύει όταν ο client είναι το task board. Η υπηρεσία email μπορεί να αγνοήσει ένα email που ξαναστάλθηκε μόνο αν το email έχει ένα key που μπορεί να αναγνωρίσει.

| Request | Ασφαλές στην επανάληψη; | Τι το κάνει ασφαλές |
|---|---|---|
| `GET /tasks`, `GET /tasks/{id}` | ναι | οι αναγνώσεις δεν αλλάζουν τίποτα |
| `POST /tasks/{id}/complete` | ναι | το `UPDATE` αλλάζει την εργασία μόνο αν δεν έχει ολοκληρωθεί |
| `PUT` και `PATCH /tasks/{id}` | η αλλαγή εφαρμόζεται μία φορά | το `If-Match`· μια επανάληψη απαντά `412` |
| `POST /tasks` χωρίς key | όχι | τίποτα |
| `POST /tasks` με `Idempotency-Key` | ναι | η γραμμή του key, αποθηκευμένη στο transaction της εργασίας |
| `HttpMailSender` με τον resilience handler | μόνο αν η υπηρεσία email ελέγχει τα keys | το `Idempotency-Key`, ή το `DisableForUnsafeHttpMethods` |

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Ένα request στο `POST /tasks` έληξε με timeout στον client, και το log δείχνει `499`. Μπορεί η εργασία να έχει αποθηκευτεί, και γιατί;** Ναι. Το timeout του client και το `499` σημαίνουν μόνο ότι κανείς δεν έλαβε απάντηση. Αν το `SaveChangesAsync` είχε κάνει commit πριν ο client τα παρατήσει, η ακύρωση του request σταμάτησε την υπόλοιπη δουλειά αλλά δεν αναίρεσε το commit.
2. **Ένας client δημιουργεί νέο idempotency key μέσα στον βρόχο των retries. Γιατί αυτό δεν αποτρέπει τα διπλά;** Κάθε προσπάθεια έχει διαφορετικό key, οπότε ο server δεν βρίσκει αποθηκευμένο key για το retry και δημιουργεί άλλη εργασία. Το key πρέπει να δημιουργείται μία φορά ανά ενέργεια, πριν από την πρώτη προσπάθεια.
3. **Ένα δεύτερο request με το ίδιο key φτάνει όσο το πρώτο είναι ακόμα μέσα στο `SaveChangesAsync`. Τι γίνεται;** Το insert του στο `idempotency_keys` περιμένει, γιατί η PostgreSQL βάζει ένα insert να περιμένει μια γραμμή χωρίς commit με το ίδιο unique key. Όταν το πρώτο transaction κάνει commit, το δεύτερο παίρνει unique violation, βρίσκει το αποθηκευμένο key και επιστρέφει την ίδια εργασία. Αν αντίθετα το πρώτο transaction κάνει rollback, το δεύτερο προχωρά και δημιουργεί την εργασία.
4. **Γιατί το `AddStandardResilienceHandler` στο `HttpMailSender` μπορεί να στείλει ένα email δύο φορές, και ποιες είναι οι δύο διορθώσεις;** Κάνει retry σε κάθε μέθοδο, μαζί και στο `POST`, μετά από ένα `5xx`, ακόμα κι όταν η υπηρεσία email έχει ήδη στείλει το email. Στείλε ένα `Idempotency-Key` που δημιουργείται μία φορά ανά email, ώστε η υπηρεσία email να μπορεί να αγνοεί τις επαναλήψεις, ή κάλεσε το `DisableForUnsafeHttpMethods`, ώστε το `POST` να μην ξαναδοκιμάζεται.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [RFC 9110: η σημασιολογία του HTTP](https://www.rfc-editor.org/rfc/rfc9110): ασφαλείς και idempotent μέθοδοι και αυτόματα retries (§9.2).
- [Το header Idempotency-Key του HTTP](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/), το Internet-Draft που έληξε, έκδοση -07.
- Stripe, [Requests με idempotency keys](https://docs.stripe.com/api/idempotent_requests).
- AWS Builders' Library, [Ασφαλή retries με idempotent APIs](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-apis/).
- Microsoft, [Ανθεκτικές εφαρμογές HTTP](https://learn.microsoft.com/en-us/dotnet/core/resilience/http-resilience).
- PostgreSQL 18, [Έλεγχοι μοναδικότητας σε indexes](https://www.postgresql.org/docs/18/index-unique-checks.html).
