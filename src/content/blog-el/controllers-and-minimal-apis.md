---
title: "Ίδια endpoints, δύο στυλ: controllers και minimal APIs στο ASP.NET Core"
description: "Φτιάξε τα endpoints του task board ως controller και ως minimal API endpoints, και σύγκρινε τι διαφέρει πραγματικά: προεπιλογές του binding, validation, σώματα σφαλμάτων, εξαρτήσεις, testing, ταχύτητα, και για τι είναι το κάθε στυλ."
pubDate: "2026-10-19T15:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - minimal-apis
  - controllers
audience:
  - backend
---

Υπάρχουν δύο αντίγραφα του API του task board. Και τα δύο:

- έχουν τα ίδια endpoints
- μιλούν με την ίδια βάση δεδομένων
- επιστρέφουν τις ίδιες εργασίες

Ένας client ξεχνά την παράμετρο query `assigneeId` όταν ζητά τη λίστα των εργασιών:

```bash
curl -i "http://localhost:5101/tasks?dueBefore=2027-01-01"
curl -i "http://localhost:5102/tasks?dueBefore=2027-01-01"
```

```text
HTTP/1.1 400 Bad Request

HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

[]
```

Το πρώτο αντίγραφο λέει ότι το request είναι λάθος, με κενό σώμα. Το δεύτερο λέει ότι το request είναι εντάξει και ότι δεν υπάρχει τίποτα να δείξει. Αν ζητήσεις από το καθένα μια εργασία που δεν υπάρχει, το `GET /tasks/9999999`, διαφωνούν ξανά. Το πρώτο απαντά `404` με κενό σώμα. Το δεύτερο απαντά `404` με μια περιγραφή του σφάλματος σε JSON.

Το πρώτο αντίγραφο είναι γραμμένο με minimal API endpoints, το στυλ που χρησιμοποιεί κάθε παράδειγμα αυτής της σειράς. Το δεύτερο είναι γραμμένο με έναν controller, το στυλ που χρησιμοποιούν πολλά codebases του ASP.NET Core. Για να μάθεις αν κάποιο από τα δύο είναι χαλασμένο, αυτό το άρθρο φτιάχνει τα ίδια endpoints και με τους δύο τρόπους και τα συγκρίνει εκεί όπου πραγματικά διαφέρουν.

Θα χρειαστείς:

- [το άρθρο για τη διαδρομή από τα bytes ως τον handler σου](/dump/blog/aspnet-core-request-pipeline/) για το πώς τα actions ενός controller γίνονται endpoints στον ίδιο πίνακα routing με το `MapGet`, και πώς ένα filter μπορεί να εκτελέσει κώδικα πριν ή μετά την κλήση του handler
- [το άρθρο για το ποιος δημιουργεί τα services σου](/dump/blog/aspnet-core-dependency-injection/) για τα scopes των requests
- [το άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/) για τα endpoints με ETag και `If-Match` που χρησιμοποιούνται εδώ
- εμπειρία στο διάβασμα ενός xUnit test με `[Fact]` και `Assert`, για την ενότητα του testing

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Τι προτείνει η Microsoft](#what-microsoft-recommends)
3. [Routes, και πού ζει ο κώδικας](#routes-and-where-the-code-lives)
4. [Πώς φτάνουν οι εξαρτήσεις](#how-dependencies-arrive)
5. [Binding: ίδια υπογραφή, διαφορετικοί κανόνες](#binding-the-same-signature-different-rules)
6. [Validation](#validation)
7. [Αποτελέσματα και σώματα σφαλμάτων](#results-and-error-bodies)
8. [Filters και authorization](#filters-and-authorization)
9. [Testing](#testing)
10. [Ταχύτητα, εκκίνηση, μνήμη και Native AOT](#speed-startup-memory-and-native-aot)
11. [Και τα δύο στυλ σε μία εφαρμογή](#both-styles-in-one-app)
12. [Πότε ταιριάζει το καθένα](#when-each-fits)
13. [Πίσω στις δύο απαντήσεις](#back-to-the-two-answers)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- Npgsql.EntityFrameworkCore.PostgreSQL 10.0.3
- EFCore.NamingConventions 10.0.1
- Npgsql.DependencyInjection 10.0.3
- PostgreSQL 18.6 με τη βάση του task board από τα προηγούμενα άρθρα, μαζί με τη στήλη `version`

Και τα δύο αντίγραφα τρέχουν με το περιβάλλον `Production`, `dotnet run --no-launch-profile`, ώστε οι απαντήσεις να είναι αυτές που παίρνουν οι πραγματικοί clients. Ο σχεδιασμός των endpoints και το στήσιμο του authentication είναι εκτός του θέματος αυτού του άρθρου.

Υπάρχουν δύο projects, το `Minimal` και το `Controllers`. Μοιράζονται τις κλάσεις των entities και το `TaskBoardDb` από το άρθρο για τα transactions, συν αυτά τα records:

```csharp
public record TaskDetails(int Id, string Title, bool Done, DateOnly? DueOn, int Version);

public record TaskSummary(int Id, string Title, bool Done, DateOnly? DueOn);

public record TaskEdit(string Title, DateOnly? DueOn);

public record NewTask([Required, StringLength(200)] string Title, int? AssigneeId, DateOnly? DueOn);
```

και τις βοηθητικές μεθόδους για τα ETags από το άρθρο για τα transactions, μεταφερμένες σε μια μικρή κοινή κλάση:

```csharp
public static class ETags
{
    public static string For(int version) => $"\"{version}\"";

    public static bool Matches(IList<EntityTagHeaderValue> ifMatch, int version)
    {
        var current = new EntityTagHeaderValue(For(version));
        foreach (var tag in ifMatch)
        {
            if (tag.Equals(EntityTagHeaderValue.Any) || tag.Compare(current, useStrongComparison: true))
            {
                return true;
            }
        }

        return false;
    }
}
```

Κάθε project έχει πέντε endpoints:

- μια λίστα με τις ανοιχτές εργασίες ενός χρήστη, με προαιρετικό φίλτρο για όσες έχουν προθεσμία πριν από μια ημερομηνία
- μία εργασία με το ETag της
- δημιουργία εργασίας
- αλλαγή εργασίας με `If-Match`
- ολοκλήρωση εργασίας

## Τι προτείνει η Microsoft {#what-microsoft-recommends}

Η τεκμηρίωση της Microsoft για τα APIs στο ASP.NET Core 10 δηλώνει τη θέση της ευθέως: «Για νέα projects, προτείνουμε τα Minimal APIs, γιατί δίνουν έναν απλοποιημένο τρόπο υψηλής απόδοσης για να φτιάχνεις APIs με ελάχιστο κώδικα και ρυθμίσεις». Το template `dotnet new webapi` την ακολουθεί, και φτιάχνει minimal API endpoints εκτός αν προσθέσεις το `--use-controllers`.

Η ίδια σελίδα απαριθμεί τους λόγους της:

- απλούστερη σύνταξη
- καλύτερη απόδοση
- ευκολότερο testing
- μια σύγχρονη προσέγγιση

Η σελίδα προτείνει επίσης να εξετάσεις τους controllers αν χρειάζεσαι κάτι από τα εξής:

- επεκτασιμότητα του model binding
- προχωρημένο validation μέσω του `IModelValidator`
- application parts ή το application model
- OData

Η σελίδα προσθέτει ότι «τα περισσότερα από αυτά τα χαρακτηριστικά μπορούν να υλοποιηθούν στα Minimal APIs με δικές σου λύσεις, αλλά οι controllers τα δίνουν έτοιμα». Σε άλλο σημείο της σελίδας λέει ότι οι controllers «μπορεί να είναι προτιμότεροι» για μεγάλες εφαρμογές με σύνθετη επιχειρησιακή λογική και για ομάδες που ξέρουν το μοτίβο MVC.

Υποστηρίζονται και τα δύο στυλ. Όπως έδειξε το άρθρο για το pipeline, και τα δύο παράγουν endpoints στον ίδιο πίνακα routing, πίσω από το ίδιο middleware. Το υπόλοιπο άρθρο ελέγχει αυτούς τους λόγους πάνω σε κώδικα που δουλεύει.

## Routes, και πού ζει ο κώδικας {#routes-and-where-the-code-lives}

Αυτό είναι το endpoint για μία εργασία, ως action ενός controller:

```csharp
[ApiController]
[Route("tasks")]
public class TasksController(TaskBoardDb db) : ControllerBase
{
    [HttpGet("{id:int}")]
    public async Task<ActionResult<TaskDetails>> Get(int id, CancellationToken cancellationToken)
    {
        var task = await db.Tasks
            .Where(t => t.Id == id)
            .Select(t => new TaskDetails(t.Id, t.Title, t.Done, t.DueOn, t.Version))
            .SingleOrDefaultAsync(cancellationToken);
        if (task is null)
        {
            return NotFound();
        }

        Response.Headers.ETag = ETags.For(task.Version);
        return task;
    }

    // List, Create, Edit, and Complete follow the same pattern.
}
```

και ως minimal API endpoint:

```csharp
public static class TaskEndpoints
{
    public static void MapTaskEndpoints(this IEndpointRouteBuilder app)
    {
        var tasks = app.MapGroup("/tasks");

        tasks.MapGet("/", List);
        tasks.MapGet("/{id:int}", Get);
        tasks.MapPost("/", Create);
        tasks.MapPut("/{id:int}", Edit);
        tasks.MapPost("/{id:int}/complete", Complete);
    }

    public static async Task<Results<Ok<TaskDetails>, NotFound>> Get(int id, TaskBoardDb db, HttpContext context, CancellationToken cancellationToken)
    {
        var task = await db.Tasks
            .Where(t => t.Id == id)
            .Select(t => new TaskDetails(t.Id, t.Title, t.Done, t.DueOn, t.Version))
            .SingleOrDefaultAsync(cancellationToken);
        if (task is null)
        {
            return TypedResults.NotFound();
        }

        context.Response.Headers.ETag = ETags.For(task.Version);
        return TypedResults.Ok(task);
    }
}
```

Τι να προσέξεις:

- **Τα route templates είναι ίδια.** Το `[Route("tasks")]` μαζί με το `[HttpGet("{id:int}")]` φτιάχνει το `/tasks/{id:int}`. Το ίδιο κάνει το `MapGroup("/tasks")` μαζί με το `MapGet("/{id:int}", …)`. Περιορισμοί όπως το `:int` δουλεύουν ακριβώς το ίδιο.
- **Ο controller παίρνει τα routes του από attributes.** Το `Program.cs` καλεί μόνο το `MapControllers()`, που βρίσκει κάθε controller. Τα minimal endpoints καταχωρίζονται με κώδικα, το `app.MapTaskEndpoints()`.
- **Οι handlers είναι στατικές μέθοδοι με όνομα,** όχι lambdas. Τα προηγούμενα άρθρα χρησιμοποιούσαν lambdas για να κρατήσουν τα παραδείγματα σύντομα. Οι μέθοδοι με όνομα βρίσκονται πιο εύκολα και μπορούν να καλεστούν απευθείας από tests.

Μια συνηθισμένη πεποίθηση είναι ότι τα minimal APIs βάζουν τα πάντα στο `Program.cs`. Η τεκμηρίωση της Microsoft λέει το αντίθετο: «Τα Minimal APIs δεν χρειάζεται να βρίσκονται στο αρχείο Program.cs». Το `MapTaskEndpoints` είναι μια συνηθισμένη extension method στο δικό της αρχείο. Το `Program.cs` την καλεί μία φορά.

Σε αυτό το παράδειγμα, τα δύο αρχεία βγαίνουν περίπου ίδια σε μέγεθος: το `TaskEndpoints.cs` έχει 106 γραμμές και το `TasksController.cs` 101. Η προσθήκη του endpoint για την ολοκλήρωση μιας εργασίας σήμαινε αλλαγή σε ένα αρχείο σε κάθε στυλ. Η προσθήκη προθεσμίας στο `NewTask` σήμαινε αλλαγή στο record και σε έναν handler σε κάθε στυλ. Αυτό που διαφέρει είναι πού ψάχνεις τον κώδικα ενός χαρακτηριστικού: έναν controller από το όνομα της κλάσης του, τα minimal endpoints από τις κλήσεις `Map…`. Η λίστα των endpoints από το άρθρο για το pipeline τυπώνει και τα δύο.

<details>
<summary>Το πλήρες <code>TasksController.cs</code></summary>

```csharp
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

[ApiController]
[Route("tasks")]
public class TasksController(TaskBoardDb db) : ControllerBase
{
    [HttpGet]
    public async Task<List<TaskSummary>> List(int assigneeId, DateOnly? dueBefore, CancellationToken cancellationToken)
    {
        var query = db.Tasks.Where(t => t.AssigneeId == assigneeId && !t.Done);
        if (dueBefore is not null)
        {
            query = query.Where(t => t.DueOn < dueBefore);
        }

        return await query
            .OrderBy(t => t.DueOn)
            .Take(20)
            .Select(t => new TaskSummary(t.Id, t.Title, t.Done, t.DueOn))
            .ToListAsync(cancellationToken);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<TaskDetails>> Get(int id, CancellationToken cancellationToken)
    {
        var task = await db.Tasks
            .Where(t => t.Id == id)
            .Select(t => new TaskDetails(t.Id, t.Title, t.Done, t.DueOn, t.Version))
            .SingleOrDefaultAsync(cancellationToken);
        if (task is null)
        {
            return NotFound();
        }

        Response.Headers.ETag = ETags.For(task.Version);
        return task;
    }

    [HttpPost]
    public async Task<ActionResult<TaskDetails>> Create(NewTask newTask, CancellationToken cancellationToken)
    {
        var task = new TaskItem { Title = newTask.Title, AssigneeId = newTask.AssigneeId, DueOn = newTask.DueOn, Version = 1 };
        db.Tasks.Add(task);
        await db.SaveChangesAsync(cancellationToken);
        return CreatedAtAction(nameof(Get), new { id = task.Id }, new TaskDetails(task.Id, task.Title, task.Done, task.DueOn, task.Version));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Edit(int id, TaskEdit edit, CancellationToken cancellationToken)
    {
        var ifMatch = Request.GetTypedHeaders().IfMatch;
        if (ifMatch.Count == 0)
        {
            return Problem("Send the task's ETag in an If-Match header.", statusCode: StatusCodes.Status428PreconditionRequired);
        }

        var task = await db.Tasks.SingleOrDefaultAsync(t => t.Id == id, cancellationToken);
        if (task is null)
        {
            return NotFound();
        }

        if (!ETags.Matches(ifMatch, task.Version))
        {
            return Problem("The task changed after you loaded it. Load it again and reapply your edit.", statusCode: StatusCodes.Status412PreconditionFailed);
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
            return Problem("The task changed after you loaded it. Load it again and reapply your edit.", statusCode: StatusCodes.Status412PreconditionFailed);
        }

        Response.Headers.ETag = ETags.For(task.Version);
        return NoContent();
    }

    [HttpPost("{id:int}/complete")]
    public async Task<IActionResult> Complete(int id, CancellationToken cancellationToken)
    {
        var changed = await db.Tasks
            .Where(t => t.Id == id)
            .ExecuteUpdateAsync(s => s
                .SetProperty(t => t.Done, true)
                .SetProperty(t => t.Version, t => t.Version + 1), cancellationToken);
        if (changed == 0)
        {
            return NotFound();
        }

        return NoContent();
    }
}
```

</details>

<details>
<summary>Το πλήρες <code>TaskEndpoints.cs</code></summary>

```csharp
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

public static class TaskEndpoints
{
    public static void MapTaskEndpoints(this IEndpointRouteBuilder app)
    {
        var tasks = app.MapGroup("/tasks");

        tasks.MapGet("/", List);
        tasks.MapGet("/{id:int}", Get);
        tasks.MapPost("/", Create);
        tasks.MapPut("/{id:int}", Edit);
        tasks.MapPost("/{id:int}/complete", Complete);
    }

    public static async Task<Ok<List<TaskSummary>>> List(int assigneeId, DateOnly? dueBefore, TaskBoardDb db, CancellationToken cancellationToken)
    {
        var query = db.Tasks.Where(t => t.AssigneeId == assigneeId && !t.Done);
        if (dueBefore is not null)
        {
            query = query.Where(t => t.DueOn < dueBefore);
        }

        var tasks = await query
            .OrderBy(t => t.DueOn)
            .Take(20)
            .Select(t => new TaskSummary(t.Id, t.Title, t.Done, t.DueOn))
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(tasks);
    }

    public static async Task<Results<Ok<TaskDetails>, NotFound>> Get(int id, TaskBoardDb db, HttpContext context, CancellationToken cancellationToken)
    {
        var task = await db.Tasks
            .Where(t => t.Id == id)
            .Select(t => new TaskDetails(t.Id, t.Title, t.Done, t.DueOn, t.Version))
            .SingleOrDefaultAsync(cancellationToken);
        if (task is null)
        {
            return TypedResults.NotFound();
        }

        context.Response.Headers.ETag = ETags.For(task.Version);
        return TypedResults.Ok(task);
    }

    public static async Task<Created<TaskDetails>> Create(NewTask newTask, TaskBoardDb db, CancellationToken cancellationToken)
    {
        var task = new TaskItem { Title = newTask.Title, AssigneeId = newTask.AssigneeId, DueOn = newTask.DueOn, Version = 1 };
        db.Tasks.Add(task);
        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.Created($"/tasks/{task.Id}", new TaskDetails(task.Id, task.Title, task.Done, task.DueOn, task.Version));
    }

    public static async Task<Results<NoContent, NotFound, ProblemHttpResult>> Edit(int id, TaskEdit edit, HttpContext context, TaskBoardDb db, CancellationToken cancellationToken)
    {
        var ifMatch = context.Request.GetTypedHeaders().IfMatch;
        if (ifMatch.Count == 0)
        {
            return TypedResults.Problem("Send the task's ETag in an If-Match header.", statusCode: StatusCodes.Status428PreconditionRequired);
        }

        var task = await db.Tasks.SingleOrDefaultAsync(t => t.Id == id, cancellationToken);
        if (task is null)
        {
            return TypedResults.NotFound();
        }

        if (!ETags.Matches(ifMatch, task.Version))
        {
            return TypedResults.Problem("The task changed after you loaded it. Load it again and reapply your edit.", statusCode: StatusCodes.Status412PreconditionFailed);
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
            return TypedResults.Problem("The task changed after you loaded it. Load it again and reapply your edit.", statusCode: StatusCodes.Status412PreconditionFailed);
        }

        context.Response.Headers.ETag = ETags.For(task.Version);
        return TypedResults.NoContent();
    }

    public static async Task<Results<NoContent, NotFound>> Complete(int id, TaskBoardDb db, CancellationToken cancellationToken)
    {
        var changed = await db.Tasks
            .Where(t => t.Id == id)
            .ExecuteUpdateAsync(s => s
                .SetProperty(t => t.Done, true)
                .SetProperty(t => t.Version, t => t.Version + 1), cancellationToken);
        if (changed == 0)
        {
            return TypedResults.NotFound();
        }

        return TypedResults.NoContent();
    }
}
```

</details>

## Πώς φτάνουν οι εξαρτήσεις {#how-dependencies-arrive}

Ένας controller δέχεται τις εξαρτήσεις του μέσω του constructor του, `TasksController(TaskBoardDb db)`. Όλα τα actions της κλάσης τις μοιράζονται. Όπως εξήγησε το άρθρο για το dependency injection, το ASP.NET Core δημιουργεί νέο controller για κάθε request, οπότε κάνει resolve και κάθε παράμετρο του constructor για κάθε request. Ένας minimal handler απαριθμεί τις δικές του εξαρτήσεις ως παραμέτρους, `Get(int id, TaskBoardDb db, …)`, και παίρνει μόνο αυτές.

Η διαφορά φαίνεται όταν ένα action χρειάζεται κάτι που τα άλλα δεν χρειάζονται. Δώσε στον controller ένα `ReminderSender` που γράφει στο log όταν δημιουργείται. Το χρησιμοποιεί μόνο ένα action για την αποστολή υπενθύμισης:

```csharp
public class ReminderSender
{
    public ReminderSender(ILogger<ReminderSender> logger)
    {
        logger.LogInformation("ReminderSender created");
    }

    public string Send(int id) => $"reminder for {id}";
}
```

```csharp
public class TasksController(TaskBoardDb db, ReminderSender reminders) : ControllerBase
```

Ένα request στο action `complete` του controller, που δεν αγγίζει ποτέ το `reminders`, γράφει παρ' όλα αυτά στο log «ReminderSender created»: ο controller χρειαζόταν ένα για να κατασκευαστεί. Ο minimal handler `Complete` δεν το απαριθμεί, οπότε δεν δημιουργείται ποτέ. Για ένα φτηνό service αυτό δεν μετράει. Για ένα που ανοίγει μια σύνδεση ή διαβάζει ρυθμίσεις όταν δημιουργείται, μετράει. Ένα action ενός controller μπορεί να ζητήσει μια εξάρτηση μόνο για τον εαυτό του με `[FromServices]` σε μια παράμετρο, με τον ίδιο τρόπο που το κάνει ένας minimal handler.

## Binding: ίδια υπογραφή, διαφορετικοί κανόνες {#binding-the-same-signature-different-rules}

Και τα δύο στυλ γεμίζουν τις παραμέτρους του handler από το request, αλλά όχι με τις ίδιες προεπιλογές. Η αρχή του άρθρου είναι το πρώτο παράδειγμα.

**Ένα `int` που λείπει από το query string.** Και οι δύο εκδοχές του `List` δέχονται `int assigneeId`. Το binding των minimal APIs θεωρεί υποχρεωτική μια παράμετρο που δεν είναι nullable. Έτσι ένα request χωρίς αυτήν αποτυγχάνει με `400` πριν τρέξει ο handler. Η απάντηση είναι κενή στο `Production`, όπως έδειξε το άρθρο για το pipeline. Το model binding του MVC, αντίθετα, χρησιμοποιεί την προεπιλεγμένη τιμή του τύπου όταν το request δεν δίνει τιμή. Η τεκμηρίωσή του λέει: «Οι value types που δεν είναι nullable παίρνουν την τιμή `default(T)`. Για παράδειγμα, μια παράμετρος `int id` παίρνει την τιμή 0.» Έτσι ο controller έδωσε τη λίστα με τις ανοιχτές εργασίες του χρήστη 0, που δεν έχει καμία. Επέστρεψε `200 []`. Για να κάνεις τον controller να το απορρίψει, σημείωσε την παράμετρο με `[BindRequired]`:

```text
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json; charset=utf-8

{"type":"https://tools.ietf.org/html/rfc9110#section-15.5.1","title":"One or more validation errors occurred.","status":400,"errors":{"assigneeId":["A value for the 'assigneeId' parameter or property was not provided."]},…}
```

**Ένα record με φίλτρα σε ένα `GET`.** Φαντάσου ότι μεταφέρεις τα φίλτρα της λίστας στο `public record TaskFilter(int AssigneeId, DateOnly? DueBefore);`. Αν γραφτεί ως `MapGet("/search", (TaskFilter filter) => …)`, η minimal εφαρμογή αρνείται να ξεκινήσει:

```text
System.InvalidOperationException: Body was inferred but the method does not allow inferred body parameters.
```

Μια παράμετρος record έρχεται από προεπιλογή από το σώμα του request. Τα requests `GET` δεν έχουν σώμα. Η εκδοχή με controller ξεκινά κανονικά. Θεωρεί κι αυτή το record ως το σώμα. Απαντά σε κάθε request με `415 Unsupported Media Type`. Η διόρθωση στο minimal είναι το `[AsParameters]` στην παράμετρο, που κάνει bind τις ιδιότητες του record από το query string. Η διόρθωση στον controller είναι το `[FromQuery]` στην παράμετρό του.

**Ένα υποχρεωτικό `string` που λείπει.** Για ένα `string title` χωρίς τιμή, και τα δύο απορρίπτουν το request με `400`. Η minimal απάντηση είναι κενή. Η απάντηση του controller είναι ένα σώμα JSON που ονομάζει το πεδίο.

**Ένα `PUT` χωρίς καθόλου σώμα.** Το minimal endpoint απαντά `400`. Ο controller απαντά `415`.

Τίποτα από αυτά δεν είναι λάθος. Είναι διαφορετικές προεπιλογές. Αν μεταφέρεις ένα endpoint από το ένα στυλ στο άλλο, αλλάζουν.

## Validation {#validation}

Το `NewTask` σημειώνει τον τίτλο του με `[Required, StringLength(200)]`. Αυτά τα attributes του **DataAnnotations** περιγράφουν κανόνες. Κάτι πρέπει να τους ελέγξει.

Σε έναν controller, το `[ApiController]` τους ελέγχει αυτόματα πριν τρέξει το action. Απορρίπτει ένα άκυρο σώμα με `400` και ένα σώμα problem details:

```text
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json; charset=utf-8

{"type":"https://tools.ietf.org/html/rfc9110#section-15.5.1","title":"One or more validation errors occurred.","status":400,"errors":{"Title":["The Title field is required."]},…}
```

Λέγεται μερικές φορές ότι τα minimal APIs δεν μπορούν να κάνουν validation. Από το .NET 10 μπορούν, μόλις το καταχωρίσεις:

```csharp
builder.Services.AddValidation();
```

Αυτό προσθέτει ένα βήμα validation, που παράγεται κατά το compile, σε κάθε minimal endpoint. Το βήμα ελέγχει:

- σώματα
- τιμές του query
- headers
- τιμές του route
- records με `[AsParameters]`

Το βήμα validation ισχύει μόνο για τα minimal APIs. Η τεκμηρίωση σημειώνει ότι «το API δεν υποστηρίζεται για MVC ή Razor Pages».

Το σχήμα της απάντησης διαφέρει από προεπιλογή:

```text
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8

{"title":"One or more validation errors occurred.","errors":{"Title":["The Title field is required."]}}
```

Έχει τα ίδια σφάλματα, αλλά χωρίς `type` ή `status`, και με απλό content type JSON. Καταχώρισε επίσης το service για τα problem details,

```csharp
builder.Services.AddProblemDetails();
```

και το ίδιο request παίρνει `Content-Type: application/problem+json` και τα ίδια πεδία με την απάντηση του controller.

## Αποτελέσματα και σώματα σφαλμάτων {#results-and-error-bodies}

Ένα action ενός controller επιστρέφει `ActionResult<TaskDetails>` ή `IActionResult`, που φτιάχνονται με βοηθητικές μεθόδους του `ControllerBase` όπως τα `NotFound()`, `NoContent()`, `Problem(…)` και `CreatedAtAction(…)`. Ένας minimal handler επιστρέφει τιμές `IResult` από το `TypedResults`. Ο τύπος επιστροφής του μπορεί να απαριθμεί κάθε πιθανό αποτέλεσμα: `Results<Ok<TaskDetails>, NotFound>`. Ο compiler τότε απορρίπτει ένα `return` οποιουδήποτε άλλου. Αυτοί οι τύποι περιγράφουν επίσης τις απαντήσεις του endpoint σε εργαλεία που διαβάζουν τα metadata των endpoints.

Το δεύτερο μισό της αρχής έρχεται από εδώ. Το `[ApiController]` μετατρέπει κάθε status code σφάλματος που επιστρέφει ένας controller σε σώμα problem details, γι' αυτό το `404` του είχε JSON. Ένα minimal endpoint στέλνει ακριβώς ό,τι λέει το αποτέλεσμα: το `TypedResults.NotFound()` είναι ένα `404` χωρίς σώμα. Για να δώσεις στα minimal endpoints σώματα problem details για status codes σφάλματος, πρόσθεσε το `AddProblemDetails()` και ένα middleware για status code pages:

```csharp
builder.Services.AddProblemDetails();
// …
var app = builder.Build();
app.UseStatusCodePages();
```

Με τα δύο, το minimal `404` γίνεται:

```text
HTTP/1.1 404 Not Found
Content-Type: application/problem+json

{"type":"https://tools.ietf.org/html/rfc9110#section-15.5.5","title":"Not Found","status":404,…}
```

και το `assigneeId` που έλειπε στην αρχή παίρνει κι αυτό ένα `400` με problem details.

Δύο μικρότερες διαφορές:

- **Το header `Location` μετά τη δημιουργία μιας εργασίας.** Το `CreatedAtAction` φτιάχνει ένα απόλυτο URL από το route του `Get`: `Location: http://localhost:5102/tasks/1000004`. Το `TypedResults.Created($"/tasks/{task.Id}", …)` στέλνει το path που του έδωσες: `Location: /tasks/1000003`.
- **Τα `TypedResults` δουλεύουν και μέσα σε ένα action ενός controller.** Τα αυτόματα problem details του `[ApiController]` όμως ισχύουν μόνο για τα αποτελέσματα του ίδιου του MVC, οπότε ένας controller που επιστρέφει `TypedResults.NotFound()` στέλνει κενό `404`.

## Filters και authorization {#filters-and-authorization}

Το άρθρο για το pipeline έδειξε ότι οι controllers έχουν το δικό τους pipeline από filters και ότι τα endpoint filters μπορούν να εκτελέσουν κώδικα πριν από την κλήση του minimal handler, μετά την κλήση του ή και στα δύο σημεία. Να μια συγκεκριμένη περίπτωση και στα δύο στυλ: ένα endpoint που απαιτεί συνδεδεμένο χρήστη και σημειώνει τις απαντήσεις του με `Cache-Control: no-store`.

```csharp
[ApiController]
[Route("mvc/secure/tasks")]
[Authorize]
[NoStore]
public class SecureController : ControllerBase
{
    [HttpGet("{id:int}")]
    public TaskFilter Get(int id) => new(id, null);
}
```

Το `NoStore` είναι ένα μικρό action filter που ορίζει το header:

```csharp
public class NoStoreAttribute : ActionFilterAttribute
{
    public override void OnResultExecuting(ResultExecutingContext context)
    {
        context.HttpContext.Response.Headers.CacheControl = "no-store";
    }
}
```

Η minimal εκδοχή εφαρμόζει και τα δύο σε ένα route group:

```csharp
var tasks = app.MapGroup("/secure/tasks")
    .RequireAuthorization()
    .AddEndpointFilter(async (context, next) =>
    {
        var result = await next(context);
        context.HttpContext.Response.Headers.CacheControl = "no-store";
        return result;
    });
tasks.MapGet("/{id:int}", (int id) => new TaskFilter(id, null));
```

Και τα δύο απαντούν `401 Unauthorized` χωρίς συνδεδεμένο χρήστη, και `200` με `Cache-Control: no-store` με συνδεδεμένο χρήστη. Το στήσιμο του τρόπου με τον οποίο συνδέονται οι χρήστες είναι εκτός αυτού του άρθρου. Τα `AddAuthentication` και `AddAuthorization` ρυθμίστηκαν με τον ίδιο τρόπο και για τα δύο.

Οι controllers έχουν περισσότερα είδη filters από αυτό. Αυτά τρέχουν σε διαφορετικά σημεία γύρω από ένα action:

- resource filters
- exception filters
- result filters

Τα endpoint filters έχουν ένα είδος, που μπορεί να εκτελέσει κώδικα πριν από την κλήση του handler, μετά την κλήση του ή και στα δύο σημεία.

## Testing {#testing}

Τα **integration tests** ξεκινούν ολόκληρη την εφαρμογή στη μνήμη με το `WebApplicationFactory<Program>` από το πακέτο `Microsoft.AspNetCore.Mvc.Testing` και της στέλνουν HTTP requests. Δεν τα νοιάζει ποιο στυλ χρησιμοποιούν τα endpoints:

```csharp
public class TaskApiTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task Get_sends_the_version_as_an_etag()
    {
        var client = factory.CreateClient();

        var response = await client.GetAsync("/tasks/41");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.NotNull(response.Headers.ETag);
    }
}
```

Το ίδιο αρχείο, byte προς byte, περνά και στα δύο projects. (Κάθε `Program.cs` τελειώνει με `public partial class Program;` ώστε το project των tests να μπορεί να αναφερθεί σε αυτό.)

Τα **unit tests** καλούν έναν handler απευθείας, χωρίς HTTP. Ένας στατικός minimal handler είναι μια συνηθισμένη μέθοδος, οπότε το test την καλεί και ελέγχει το typed αποτέλεσμα:

```csharp
var context = new DefaultHttpContext();

var result = await TaskEndpoints.Get(41, db, context, CancellationToken.None);

var ok = Assert.IsType<Ok<TaskDetails>>(result.Result);
Assert.Equal(41, ok.Value!.Id);
Assert.Equal($"\"{ok.Value.Version}\"", context.Response.Headers.ETag.ToString());
```

Το action του controller χρειάζεται ένα βήμα ακόμα. Αυτό το test:

```csharp
var controller = new TasksController(db);

var result = await controller.Get(41, CancellationToken.None);
```

αποτυγχάνει με `System.NullReferenceException`, στο `Response.Headers.ETag`. Μέσα σε ένα action, το `Response` έρχεται από το `ControllerContext` του controller. Το ASP.NET Core ορίζει το `ControllerContext` όταν τρέχει το action. Ένα test πρέπει να το ορίσει μόνο του:

```csharp
var controller = new TasksController(db)
{
    ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
};
```

Με αυτό, περνά. Αυτό είναι το συγκεκριμένο περιεχόμενο του «ευκολότερου testing»: όχι λιγότερο testing, αλλά ένα πράγμα λιγότερο να στήσεις όταν ένας handler αγγίζει το HTTP context.

## Ταχύτητα, εκκίνηση, μνήμη και Native AOT {#speed-startup-memory-and-native-aot}

Δύο πεποιθήσεις τραβούν προς αντίθετες κατευθύνσεις εδώ: ότι οι controllers είναι αργοί, και ότι η μετάβαση σε minimal APIs κάνει ένα API πολύ πιο γρήγορο. Αυτοί οι αριθμοί προέρχονται από Release builds σε ένα laptop, μετρημένοι σε διαστήματα δέκα δευτερολέπτων μετά από ένα ζέσταμα (warm-up):

- ο server περιορισμένος σε τέσσερις πυρήνες επεξεργαστή
- ένα πρόγραμμα παραγωγής φορτίου σε C# σε οκτώ άλλους
- η PostgreSQL στο ίδιο μηχάνημα

| Μέτρηση | Minimal | Controllers |
|---|---|---|
| Ένα endpoint που επιστρέφει ένα μικρό αντικείμενο JSON, 64 ταυτόχρονοι clients | 118.000 έως 135.000 requests/s | 97.000 έως 105.000 requests/s |
| `GET /tasks/41` μέσω EF Core, 64 ταυτόχρονοι clients, CPU του server κορεσμένη | 10.400 έως 11.000 requests/s | 9.100 έως 9.600 requests/s |
| `GET /tasks/41`, 4 ταυτόχρονοι clients, διάμεσος χρόνος απάντησης | 0,64 έως 0,71 ms | 0,69 έως 0,76 ms |
| Χρόνος μέχρι να είναι έτοιμο να εξυπηρετεί | 185 έως 257 ms | 195 έως 284 ms |
| Μνήμη μετά το πρώτο request | περίπου 119 MB | περίπου 122 MB |

Η διαφορά του framework είναι πραγματική: ένα endpoint που δεν κάνει σχεδόν τίποτα εξυπηρετεί περίπου 25% περισσότερα requests ανά δευτερόλεπτο με minimal APIs. Μόλις κάθε request διαβάζει από τη βάση μέσω του EF Core, η διαφορά μικραίνει στο 10 έως 15% σε πλήρες φορτίο. Σε ελαφρύ φορτίο, χάνεται μέσα στον θόρυβο. Αυτό συμβαίνει επειδή ο περισσότερος χρόνος κάθε request περνά στο EF Core και την PostgreSQL. Σε άλλο μηχάνημα, ή με τη βάση σε άλλο host, οι αριθμοί θα διαφέρουν. Αυτό που ισχύει και αλλού είναι ότι το κόστος του framework είναι μικρό σε σχέση με τη δουλειά που κάνει το endpoint.

Το publish με **Native AOT** κάνει compile μια εφαρμογή σε native κώδικα από πριν, για πιο γρήγορη εκκίνηση και λιγότερη μνήμη. Ο πίνακας υποστήριξης της Microsoft δείχνει τα minimal APIs ως μερικώς υποστηριζόμενα και το MVC ως μη υποστηριζόμενο. Αυτό ισχύει κατά γράμμα. Μια εφαρμογή με controllers που γίνεται publish με `PublishAot` κάνει build, με 91 warnings. Μετά γράφει στο log «No action descriptors found» και απαντά `404` σε κάθε route controller. Το template για minimal API με AOT κάνει publish ένα εκτελέσιμο 11 MB. Το task board όμως δεν θα μπορούσε να το χρησιμοποιήσει σε κανένα από τα δύο στυλ: το EF Core περιγράφει τη δική του υποστήριξη για Native AOT ως «πολύ πειραματική» και «όχι ακόμα κατάλληλη για παραγωγή».

## Και τα δύο στυλ σε μία εφαρμογή {#both-styles-in-one-app}

Τίποτα δεν σε αναγκάζει να έχεις ένα στυλ ανά εφαρμογή. Καταχώρισε και τα δύο:

```csharp
builder.Services.AddControllers();
// …
app.MapControllers();
app.MapTaskEndpoints();
```

Οι controllers και τα minimal endpoints τότε μοιράζονται:

- τον πίνακα routing
- το middleware
- τα services

Το μόνο που πρέπει να αποφύγεις είναι δύο endpoints με την ίδια μέθοδο και το ίδιο route, ένα σε κάθε στυλ: το routing δεν μπορεί να διαλέξει. Σε μια μικρή δοκιμαστική εφαρμογή που αντιστοίχιζε το `GET /mvc/search-ok` και ως action ενός controller και με `MapGet`, το request απέτυχε με

```text
Microsoft.AspNetCore.Routing.Matching.AmbiguousMatchException: The request matched multiple endpoints. Matches:

HTTP: GET /mvc/search-ok
GotchaController.SearchOk (Gotchas)
```

Η μεταφορά ενός endpoint από έναν controller σε έναν minimal handler είναι θέμα διαγραφής του action και προσθήκης μιας κλήσης `Map…`. Μετά ξαναέλεγξε τα τρία σημεία όπου αυτό το άρθρο βρήκε διαφορές:

- τις υποχρεωτικές τιμές
- τα σώματα σφαλμάτων
- την καταχώριση του validation

Τα integration tests που μιλούν μόνο HTTP, όπως αυτό παραπάνω, συνεχίζουν να δουλεύουν χωρίς αλλαγές. Σου λένε αν άλλαξε κάτι που βλέπει ένας client στην απάντηση.

## Πότε ταιριάζει το καθένα {#when-each-fits}

**Τα minimal APIs ταιριάζουν σε:**

- Νέα APIs: είναι αυτό που προτείνει η Microsoft για νέα projects και η προεπιλογή του template.
- Εφαρμογές που θέλουν Native AOT, ή τον μικρότερο χρόνο εκκίνησης και τη μικρότερη χρήση μνήμης.
- Endpoints με διαφορετικές εξαρτήσεις, αφού κάθε handler ζητά μόνο όσα χρησιμοποιεί.
- Handlers που θέλεις να κάνεις unit test ως απλές μεθόδους, με τύπους αποτελέσματος που απαριθμούν κάθε απάντηση.

**Οι controllers ταιριάζουν σε:**

- Εφαρμογές που χρειάζονται χαρακτηριστικά που μόνο το MVC δίνει έτοιμα:
  - δικούς σου model binders μέσω `IModelBinder` ή `IModelBinderProvider`. Τα minimal APIs προσφέρουν αντί γι' αυτούς:
    - `TryParse`
    - `BindAsync`
    - `IBindableFromHttpContext`
  - validation μέσω `IModelValidator`
  - application parts και conventions του application model
  - OData
  - content negotiation με output formatters. Με καταχωρισμένους XML formatters, ένας controller απάντησε σε `Accept: application/xml` με XML. Ένα minimal endpoint απάντησε στο ίδιο request με JSON.
  - επιλογή ανάμεσα σε actions με βάση το content type του request με `[Consumes]`
  - resource filters
  - exception filters
  - result filters
- Υπάρχοντα codebases με controllers, και ομάδες που ξέρουν καλά το MVC, κάτι που αναφέρει και η ίδια η σελίδα της Microsoft.

## Πίσω στις δύο απαντήσεις {#back-to-the-two-answers}

Κανένα από τα δύο αντίγραφα του API δεν ήταν χαλασμένο. Η minimal εκδοχή θεώρησε σφάλμα ένα `int` που έλειπε, επειδή το binding των minimal APIs κάνει υποχρεωτικές τις παραμέτρους που δεν είναι nullable. Η εκδοχή με controller το έκανε bind στο `0`, επειδή το model binding του MVC χρησιμοποιεί την προεπιλεγμένη τιμή του τύπου όταν το request δεν δίνει τιμή. Το minimal `404` ήταν κενό, επειδή ένα minimal endpoint στέλνει ακριβώς το αποτέλεσμα που επιστρέφει. Το `404` του controller είχε JSON, επειδή το `[ApiController]` προσθέτει problem details στις απαντήσεις σφάλματος. Και οι δύο είναι τεκμηριωμένες προεπιλογές. Και οι δύο αλλάζουν: με `[BindRequired]` στον controller, και με `AddProblemDetails()` και `UseStatusCodePages()` για τα minimal endpoints.

Αυτό που μετράει είναι να ξέρεις πού διαφέρουν οι προεπιλογές, ειδικά όταν μια εφαρμογή χρησιμοποιεί και τα δύο στυλ ή μεταφέρει endpoints από το ένα στο άλλο:

| | Minimal APIs | Controllers |
|---|---|---|
| Routes | κλήσεις `Map…`, συχνά σε group | attributes, που τα βρίσκει το `MapControllers()` |
| Εξαρτήσεις | ανά handler | ανά controller, που κατασκευάζεται σε κάθε request |
| Τιμή που δεν είναι nullable και λείπει | `400` | προεπιλεγμένη τιμή, εκτός αν υπάρχει `[BindRequired]` |
| Παράμετρος record σε `GET` | σφάλμα εκκίνησης χωρίς `[AsParameters]` | `415` χωρίς `[FromQuery]` |
| DataAnnotations | `AddValidation()` | αυτόματα με `[ApiController]` |
| Σώματα σφαλμάτων | όπως επιστρέφονται. Problem details με `AddProblemDetails()` | problem details από προεπιλογή |
| Unit tests που αγγίζουν το `Response` | πέρασε ένα `DefaultHttpContext` | όρισε ένα `ControllerContext` |
| Native AOT | μερικώς υποστηρίζεται | δεν υποστηρίζεται |

## Έλεγξε την κατανόησή σου {#check-your-understanding}

1. **Ένα request παραλείπει μια υποχρεωτική τιμή query τύπου `int`. Γιατί το minimal endpoint απαντά `400` ενώ το action του controller τρέχει με `0`;** Το binding των minimal APIs θεωρεί υποχρεωτικές τις παραμέτρους που δεν είναι nullable και απορρίπτει το request πριν τρέξει ο handler. Στο MVC, αν το request δεν δώσει τιμή για μια παράμετρο που είναι value type, το model binding χρησιμοποιεί την προεπιλεγμένη τιμή του τύπου. Το `[BindRequired]` κάνει και τον controller να το απορρίψει.
2. **Τι χρειάζεται ένα minimal API για να απορρίπτουν τα attributes του DataAnnotations σε ένα record του request την άκυρη είσοδο;** Το `builder.Services.AddValidation()`. Αν προσθέσεις και το `AddProblemDetails()`, η απάντηση σφάλματος γίνεται σώμα problem details όπως του MVC.
3. **Ένα unit test καλεί ένα action ενός controller που ορίζει το `Response.Headers.ETag`, και πετάει `NullReferenceException`. Γιατί;** Το `Response` έρχεται από το `ControllerContext` του controller, που το ASP.NET Core το ορίζει μόνο όταν τρέχει το action. Το test πρέπει να ορίσει μόνο του το `ControllerContext` με ένα `DefaultHttpContext`.
4. **Το API σου περνά τον περισσότερο χρόνο κάθε request περιμένοντας την PostgreSQL. Τι θα άλλαζε στο throughput η αλλαγή στυλ;** Λίγα. Η μετρημένη διαφορά ήταν περίπου 25% για ένα endpoint που δεν κάνει τίποτα και 10 έως 15% σε πλήρες φορτίο για ένα που διαβάζει μέσω EF Core, και χάθηκε σε ελαφρύ φορτίο, γιατί κυριαρχεί η δουλειά της βάσης.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Επισκόπηση των APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/apis?view=aspnetcore-10.0): τι προτείνει η Microsoft και πότε να σκεφτείς τους controllers.
- [Γρήγορη αναφορά για τα Minimal APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis?view=aspnetcore-10.0) και [binding παραμέτρων στα minimal APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/parameter-binding?view=aspnetcore-10.0).
- [Δημιουργία web APIs με controllers](https://learn.microsoft.com/en-us/aspnet/core/web-api/?view=aspnetcore-10.0) και [model binding](https://learn.microsoft.com/en-us/aspnet/core/mvc/models/model-binding?view=aspnetcore-10.0).
- [Validation στο ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/validation?view=aspnetcore-10.0) και [χειρισμός σφαλμάτων στα APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/error-handling-api?view=aspnetcore-10.0).
- [Integration tests](https://learn.microsoft.com/en-us/aspnet/core/test/integration-tests?view=aspnetcore-10.0) και [testing των minimal APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/test-min-api?view=aspnetcore-10.0).
- [Υποστήριξη Native AOT στο ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/native-aot?view=aspnetcore-10.0).
