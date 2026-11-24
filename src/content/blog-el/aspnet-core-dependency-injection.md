---
title: "Ποιος δημιουργεί τα services σου: dependency injection και διάρκειες ζωής στο ASP.NET Core"
description: "Μάθε γιατί μια αποθηκευμένη εργασία μπορεί να εξαφανιστεί χωρίς σφάλμα: πώς το ASP.NET Core δημιουργεί τα services σου, πότε δίνει το ίδιο instance σε διαφορετικά σημεία του κώδικα και πότε τα κάνει dispose, τι σημαίνουν στην πράξη τα singleton, scoped και transient, και πώς εντοπίζεις μια captive dependency."
pubDate: "2026-10-19T10:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - dependency-injection
audience:
  - backend
---

Προσθέτεις μια εργασία μέσω του API και παίρνεις `201 Created` με id `1`. Ζητάς αμέσως την εργασία `1` και παίρνεις `404 Not Found`:

```bash
curl -X POST -H 'Content-Type: application/json' -d '{"title":"Learn lifetimes"}' http://localhost:5000/tasks
curl -i http://localhost:5000/tasks/1
```

```text
{"id":1,"title":"Learn lifetimes","done":false}
HTTP/1.1 404 Not Found
Content-Length: 0
...
```

Δεν υπάρχει exception ούτε προειδοποίηση. Και οι δύο handlers φαίνονται σωστοί. Χρησιμοποιούν την ίδια κλάση `TaskStore` για να αποθηκεύουν και να βρίσκουν εργασίες. Το bug είναι μία μόνο λέξη σε μία γραμμή καταχώρισης. Στο τέλος αυτού του άρθρου θα ξέρεις ποια λέξη και γιατί προκαλεί αυτό.

Το θέμα είναι το **dependency injection**:

- πώς δημιουργούνται τα αντικείμενα που χρειάζεται ο κώδικάς σου
- ποιος τα μοιράζεται
- ποιος αποδεσμεύει τους πόρους τους

Το dependency injection είναι από τα πρώτα πράγματα που κάνει το ASP.NET Core με τον κώδικά σου. Αν ρυθμίσεις λάθος το dependency injection, η εφαρμογή σπάνια το δείχνει με εμφανές σφάλμα.

Θα χρειαστείς:

- κλάσεις της C#
- constructors
- generic μεθόδους όπως το `List<T>`
- [το άρθρο για τη διαδρομή από τα bytes ως τον handler σου](/dump/blog/aspnet-core-request-pipeline/) για το πώς ταξιδεύει ένα request μέσα στο ASP.NET Core, μαζί με το `HttpContext`, το middleware και το πώς παίρνουν τιμές οι παράμετροι ενός handler

Αν έχεις διαβάσει το [άρθρο για το dependency injection στην Angular](/dump/blog/angular-dependency-injection/), πολλά από αυτά θα σου φανούν γνώριμα. Δεν χρειάζεσαι όμως εκείνο το άρθρο.

Αυτά είναι εκτός του θέματος αυτού του άρθρου:

- ο ασύγχρονος κώδικας
- το EF Core
- οι επιλογές ρυθμίσεων
- τα background services

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Χρήση μιας εξάρτησης σε σχέση με τη δημιουργία της](#using-a-dependency-versus-creating-it)
3. [Σύνδεση με το χέρι](#wiring-by-hand)
4. [Ένα container που κάνει τη σύνδεση](#a-container-that-does-the-wiring)
5. [Τα scopes και οι τρεις διάρκειες ζωής](#scopes-and-the-three-lifetimes)
6. [Ένα scope ανά request](#one-scope-per-request)
7. [Επιλογή διάρκειας ζωής](#choosing-a-lifetime)
8. [Ποιος κάνει dispose τι](#who-disposes-what)
9. [Πώς παίρνει τα services του κάθε είδος κώδικα](#how-each-kind-of-code-gets-its-services)
10. [Captive dependencies και έλεγχος των scopes](#captive-dependencies-and-scope-validation)
11. [Απευθείας ανάκτηση services από το container](#asking-the-container-directly)
12. [Πίσω στην εργασία που εξαφανίζεται](#back-to-the-disappearing-task)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν το .NET 10 SDK (10.0.402, με ASP.NET Core 10.0.13) και το `curl`. Φτιάξε ένα project:

```bash
dotnet new web -o TaskBoard
cd TaskBoard
```

Τρέξ' το με `dotnet run --urls http://localhost:5000`. Αυτό χρησιμοποιεί το περιβάλλον `Development` από το `Properties/launchSettings.json`. Κάποια συμπεριφορά σε αυτό το άρθρο διαφέρει στο `Production`. Για να τη δεις, τρέξε αντί γι' αυτό `dotnet run --no-launch-profile --urls http://localhost:5000`.

Κάθε instance των κλάσεων του παραδείγματος παίρνει ένα σύντομο τυχαίο `Id`. Το `Id` είναι οι πρώτοι τέσσερις χαρακτήρες ενός `Guid`. Έτσι η έξοδος της κονσόλας δείχνει ακριβώς ποιο instance έκανε τι. Τα ids στη δική σου έξοδο θα διαφέρουν από αυτά που φαίνονται εδώ.

## Χρήση μιας εξάρτησης σε σχέση με τη δημιουργία της {#using-a-dependency-versus-creating-it}

Το task board έχει δύο κλάσεις που μετράνε εδώ. Το `TaskStore` κρατά κάθε εργασία στη μνήμη και μοιράζει ids. Το `TaskChanges` μαζεύει τις αλλαγές που θέλει να κάνει ένα request και τις εφαρμόζει στο store όταν καλείς το `Commit()`. Αυτό λέγεται **unit of work**: ένα request μαζεύει τις αλλαγές του και μετά τις αποθηκεύει σε ένα βήμα. Το `DbContext` του EF Core παίζει τον ίδιο ρόλο για μια βάση δεδομένων.

Ξεκίνα με το `TaskItem.cs`:

```csharp
public record TaskItem(int Id, string Title, bool Done);

public record CreateTaskRequest(string Title);
```

Και το `TaskStore.cs`:

```csharp
public class TaskStore
{
    private readonly List<TaskItem> tasks = [];

    public string Id { get; } = Guid.NewGuid().ToString()[..4];

    public TaskItem Add(string title)
    {
        var task = new TaskItem(tasks.Count + 1, title, false);
        tasks.Add(task);
        return task;
    }

    public TaskItem? Find(int id)
    {
        return tasks.Find(task => task.Id == id);
    }
}
```

Το `TaskChanges` χρειάζεται ένα `TaskStore` για να κάνει commit σε αυτό. Ο πιο προφανής τρόπος να πάρει ένα είναι να το δημιουργήσει:

```csharp
public class TaskChanges
{
    private readonly TaskStore store = new TaskStore();

    // ...
}
```

Αυτό κάνει compile. Είναι όμως λάθος. Κάθε instance του `TaskChanges` δημιουργεί το δικό του άδειο store. Όταν ένα instance κάνει commit μια εργασία, η εργασία μένει στο δικό του store. Ο κώδικας που χρησιμοποιεί άλλο store δεν τη βλέπει. Ούτε μπορεί κάτι έξω από την κλάση να αποφασίσει ποιο store θα χρησιμοποιεί.

Η διόρθωση είναι να ζητάς το store αντί να το δημιουργείς:

```csharp
public class TaskChanges(TaskStore store) : IDisposable
{
    private readonly List<string> newTitles = [];

    public string Id { get; } = Guid.NewGuid().ToString()[..4];

    public void Add(string title)
    {
        newTitles.Add(title);
    }

    public List<TaskItem> Commit()
    {
        var created = new List<TaskItem>();
        foreach (var title in newTitles)
        {
            created.Add(store.Add(title));
        }

        newTitles.Clear();
        return created;
    }

    public void Dispose()
    {
        Console.WriteLine($"TaskChanges {Id} disposed");
    }
}
```

Το `(TaskStore store)` μετά το όνομα της κλάσης είναι ένας **primary constructor**, διαθέσιμος από τη C# 12. Σημαίνει «αυτή η κλάση έχει έναν constructor που δέχεται ένα `TaskStore`». Η παράμετρος `store` μπορεί να χρησιμοποιηθεί οπουδήποτε μέσα στο σώμα της κλάσης. Επειδή το `Commit` χρησιμοποιεί το `store`, αυτός ο primary constructor είναι ένας πιο σύντομος τρόπος να γράψεις έναν constructor που αποθηκεύει την παράμετρό του σε ένα πεδίο.

Τι να προσέξεις: το `TaskChanges` χρησιμοποιεί ένα store αλλά δεν αποφασίζει πια ποιο. Όποιος δημιουργεί το `TaskChanges` του περνά το store. Αυτό είναι όλο κι όλο το **dependency injection**: μια κλάση δέχεται τα αντικείμενα από τα οποία εξαρτάται αντί να τα δημιουργεί. Δεν εμπλέκεται ακόμα κανένα framework.

Το `TaskChanges` υλοποιεί επίσης το `IDisposable`, το interface του .NET για αντικείμενα που πρέπει να αποδεσμεύσουν πόρους όταν τελειώσεις μαζί τους. Η μοναδική του μέθοδος, η `Dispose`, είναι το σημείο όπου ένα πραγματικό unit of work θα απελευθέρωνε μια σύνδεση με τη βάση. Εδώ απλώς τυπώνει μια γραμμή, ώστε να βλέπεις πότε τρέχει.

Η τρίτη κλάση, το `TitleNormalizer.cs`, αφαιρεί τα κενά γύρω από τους τίτλους:

```csharp
public class TitleNormalizer
{
    public string Id { get; } = Guid.NewGuid().ToString()[..4];

    public string Normalize(string title)
    {
        return title.Trim();
    }
}
```

## Σύνδεση με το χέρι {#wiring-by-hand}

Κάποιος πρέπει να δημιουργήσει αυτά τα αντικείμενα και να τα περάσει. Κάν' το πρώτα μόνος σου, στο `Program.cs`:

```csharp
var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var store = new TaskStore();

app.MapPost("/tasks", (CreateTaskRequest request) =>
{
    using var changes = new TaskChanges(store);
    var normalizer = new TitleNormalizer();
    changes.Add(normalizer.Normalize(request.Title));
    var task = changes.Commit()[0];
    return Results.Created($"/tasks/{task.Id}", task);
});

app.MapGet("/tasks/{id}", (int id) =>
{
    var task = store.Find(id);
    if (task is null)
    {
        return Results.NotFound();
    }

    return Results.Ok(task);
});

app.Run();
```

Το `using var` δηλώνει μια μεταβλητή που η μέθοδος `Dispose` της τρέχει αυτόματα όταν τελειώνει το block που την περιέχει, εδώ στο τέλος του handler. Τρέξε τις δύο εντολές `curl` της αρχής. Αυτή τη φορά η εργασία βρίσκεται.

Αυτό που πρέπει να προσέξεις είναι οι τρεις αποφάσεις που μόλις πήρες χωρίς να τους δώσεις όνομα:

- Το `TaskStore` δημιουργείται **μία φορά για όλη την εφαρμογή**, πριν φτάσει οποιοδήποτε request, οπότε το μοιράζονται όλα τα requests.
- Το `TaskChanges` δημιουργείται **μία φορά ανά request** και αποδεσμεύεται όταν τελειώσει η δουλειά του request.
- Το `TitleNormalizer` δημιουργείται **από την αρχή κάθε φορά** που κάτι χρειάζεται ένα.

Την αποδέσμευση την έγραψες επίσης μόνος σου, με το `using`. Σε μια μικρή εφαρμογή αυτό είναι εντάξει. Σε μια πραγματική, με δεκάδες κλάσεις που εξαρτώνται η μία από την άλλη, το να γράφεις κάθε `new` με το χέρι γίνεται κουραστικό. Είναι επίσης εύκολο να κάνεις λάθος σε μία από αυτές τις τρεις αποφάσεις.

## Ένα container που κάνει τη σύνδεση {#a-container-that-does-the-wiring}

Ένα **dependency injection container** είναι μια βιβλιοθήκη που δημιουργεί αντικείμενα για σένα, ακολουθώντας κανόνες που της δίνεις από πριν. Το .NET έχει ένα στο `Microsoft.Extensions.DependencyInjection`. Το ASP.NET Core το χρησιμοποιεί. Για να το δεις χωρίς έναν web server στη μέση, φτιάξε ένα ξεχωριστό project δίπλα στο `TaskBoard`:

```bash
dotnet new web -o ContainerByHand
```

Αντίγραψε μέσα αυτά τα αρχεία:

- `TaskItem.cs`
- `TaskStore.cs`
- `TaskChanges.cs`
- `TitleNormalizer.cs`

Αντικατέστησε το `Program.cs` του νέου project:

```csharp
var services = new ServiceCollection();
services.AddSingleton<TaskStore>();
services.AddScoped<TaskChanges>();
services.AddTransient<TitleNormalizer>();

using var provider = services.BuildServiceProvider();
```

Εδώ γίνονται τρία βήματα:

1. **Καταχώριση (registration).** Κάθε κλήση `Add...` προσθέτει μια περιγραφή σε μια λίστα. Μια περιγραφή λέει:
   - ποιον τύπο θα ζητήσεις
   - ποια κλάση θα δημιουργηθεί γι' αυτόν
   - πόσο πρέπει να ζει ένα instance

   Η λίστα των καταχωρίσεων είναι ένα `IServiceCollection`. Δεν δημιουργείται ακόμα τίποτα.
2. **Χτίσιμο.** Το `BuildServiceProvider()` μετατρέπει τη λίστα σε ένα `IServiceProvider`, το αντικείμενο από το οποίο ζητάς instances.
3. **Resolution.** Όταν ζητάς με `provider.GetRequiredService<TaskChanges>()`, ο provider βρίσκει την περιγραφή για το `TaskChanges` και κοιτάζει τον constructor του. Βλέπει μια παράμετρο `TaskStore` και κάνει πρώτα resolve αυτήν. Μετά δημιουργεί το `TaskChanges` με αυτήν. Αν μια κλάση έχει πολλούς constructors, ο provider διαλέγει αυτόν με τις περισσότερες παραμέτρους που μπορεί να καλύψει.

Τα αντικείμενα που δημιουργεί το container λέγονται **services**. Αυτή είναι απλώς η λέξη του container γι' αυτά. Οποιαδήποτε κλάση μπορεί να είναι service.

Αν ξεχάσεις μια καταχώριση, το resolution αποτυγχάνει με ένα `InvalidOperationException` που το μήνυμά του ονομάζει και τις δύο κλάσεις. Χωρίς το `AddSingleton<TaskStore>()`, αν ζητήσεις το `TaskChanges` παίρνεις:

```text
Unable to resolve service for type 'TaskStore' while attempting to activate 'TaskChanges'.
```

Οι παραπάνω καταχωρίσεις χρησιμοποιούν απευθείας συγκεκριμένες κλάσεις: ζητάς ένα `TaskStore`, παίρνεις ένα `TaskStore`. Μπορείς επίσης να καταχωρίσεις μια κλάση κάτω από ένα interface που υλοποιεί, όπως στο `services.AddSingleton<ITaskStore, TaskStore>()`, και μετά να ζητάς το `ITaskStore`. Και τα δύο είναι συνηθισμένες χρήσεις του container.

Αν ξέρεις το dependency injection της Angular, τα κομμάτια αντιστοιχούν έτσι:

| .NET | Angular |
|---|---|
| Ο τύπος που ζητάς, όπως το `TaskStore` | Token |
| Μια καταχώριση, όπως το `AddSingleton<TaskStore>()` | Provider |
| `IServiceProvider` | Injector |

## Τα scopes και οι τρεις διάρκειες ζωής {#scopes-and-the-three-lifetimes}

Οι τρεις αποφάσεις από την εκδοχή με το χέρι έχουν ονόματα:

- `AddSingleton`
- `AddScoped`
- `AddTransient`

Για να τις δεις να δουλεύουν, χρειάζεσαι μία ακόμα ιδέα: το scope.

Ένα **scope** είναι μια περιοχή με σύντομη ζωή μέσα στον provider. Έχει δύο δουλειές. Κρατά τα scoped services που δημιουργούνται μέσα του, ώστε όταν ξαναζητάς το ίδιο service να παίρνεις το ίδιο instance. Θυμάται επίσης τα disposable services που δημιούργησε, ώστε να τα κάνει dispose όταν τελειώσει. Δημιουργείς ένα με το `provider.CreateScope()`. Το scope τελειώνει όταν το κάνεις dispose.

Κάθε διάρκεια ζωής ορίζεται από το πού κρατά ο provider το instance:

| Διάρκεια ζωής | Πού κρατιέται το instance | Οπότε παίρνεις |
|---|---|---|
| Singleton | Στον root provider | Ένα instance για όλη την εφαρμογή |
| Scoped | Στο scope | Ένα instance ανά scope |
| Transient | Πουθενά | Νέο instance κάθε φορά που ζητάς |

Ζήτα κάθε service δύο φορές, σε δύο scopes:

```csharp
foreach (var name in new[] { "A", "B" })
{
    using var scope = provider.CreateScope();
    var scoped = scope.ServiceProvider;

    Console.WriteLine($"scope {name}:");
    Console.WriteLine($"  TaskStore       {scoped.GetRequiredService<TaskStore>().Id} {scoped.GetRequiredService<TaskStore>().Id}");
    Console.WriteLine($"  TaskChanges     {scoped.GetRequiredService<TaskChanges>().Id} {scoped.GetRequiredService<TaskChanges>().Id}");
    Console.WriteLine($"  TitleNormalizer {scoped.GetRequiredService<TitleNormalizer>().Id} {scoped.GetRequiredService<TitleNormalizer>().Id}");
}
```

```text
scope A:
  TaskStore       61bc 61bc
  TaskChanges     09fe 09fe
  TitleNormalizer 534a e740
TaskChanges 09fe disposed
scope B:
  TaskStore       61bc 61bc
  TaskChanges     241c 241c
  TitleNormalizer f8fb 3980
TaskChanges 241c disposed
```

Τι να προσέξεις:

- Το `TaskStore` είναι `61bc` παντού. Αν το ζητήσεις μέσα σε ένα scope, παίρνεις και πάλι το μοναδικό instance του root.
- Μέσα στο ίδιο scope παίρνεις το ίδιο instance του `TaskChanges` και στις δύο κλήσεις. Κάθε scope έχει δικό του instance.
- Το `TitleNormalizer` είναι διαφορετικό κάθε φορά.
- Κάθε scope έκανε dispose το δικό του `TaskChanges` όταν τελείωσε η επανάληψη του `foreach` και το `using var scope` έκανε dispose το scope.

Τα scopes δεν μπαίνουν το ένα μέσα στο άλλο. Ο root provider δημιουργεί όλα τα scopes στο ίδιο επίπεδο. Δύο scopes δεν μοιράζονται τίποτα εκτός από τα singletons:

```mermaid
flowchart TD
    Root["Root provider με το TaskStore 61bc"]
    A["Scope A με το TaskChanges 09fe"]
    B["Scope B με το TaskChanges 241c"]
    Root --> A
    Root --> B
```

Αυτό είναι μια πραγματική διαφορά από την Angular, όπου οι injectors σχηματίζουν ένα δέντρο που ακολουθεί τα components σου.

## Ένα scope ανά request {#one-scope-per-request}

Τώρα πίσω στην web εφαρμογή. Κάθε κομμάτι από το πρόχειρο project έχει ένα αντίστοιχο εκεί:

| Πρόχειρο project | ASP.NET Core |
|---|---|
| `new ServiceCollection()` | `builder.Services` |
| `services.BuildServiceProvider()` | `builder.Build()` |
| Ο root `provider` | `app.Services` |
| `provider.CreateScope()` | Γίνεται για σένα, μία φορά ανά request |
| Το `ServiceProvider` του scope | `HttpContext.RequestServices` |

Το ASP.NET Core δημιουργεί το scope του request την πρώτη φορά που κάτι ζητά ένα service κατά τη διάρκεια εκείνου του request. Κάνει dispose το scope αφού σταλεί η απάντηση. Όλα αυτά παίρνουν τα services τους από το scope εκείνου του request:

- οι παράμετροι των handlers
- οι controllers
- το middleware που ζητά services ενώ χειρίζεται ένα request

Αντικατέστησε το `TaskBoard/Program.cs` με την εκδοχή με container:

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<TaskStore>();
builder.Services.AddScoped<TaskChanges>();
builder.Services.AddTransient<TitleNormalizer>();

var app = builder.Build();
```

Πρόσθεσε ένα middleware που ζητά από το scope του request ένα `TaskChanges` και καταγράφει ποιο πήρε, πριν και μετά το υπόλοιπο pipeline:

```csharp
app.Use(async (context, next) =>
{
    var changes = context.RequestServices.GetRequiredService<TaskChanges>();
    Console.WriteLine($"{context.Request.Method} {context.Request.Path}: middleware got TaskChanges {changes.Id}");
    await next(context);
    Console.WriteLine($"{context.Request.Method} {context.Request.Path}: response finished");
});
```

Μετά ένα προσωρινό endpoint που ζητά δύο από κάθε service. Οι παράμετροι ενός handler που ο τύπος τους είναι καταχωρισμένος στο `builder.Services` έρχονται από το scope του request:

```csharp
app.MapGet("/lifetimes", (
    TaskStore store1, TaskStore store2,
    TaskChanges changes1, TaskChanges changes2,
    TitleNormalizer normalizer1, TitleNormalizer normalizer2) =>
{
    return $"""
        TaskStore:       {store1.Id} {store2.Id}
        TaskChanges:     {changes1.Id} {changes2.Id}
        TitleNormalizer: {normalizer1.Id} {normalizer2.Id}

        """;
});
```

Κάλεσέ το δύο φορές:

```bash
curl http://localhost:5000/lifetimes
curl http://localhost:5000/lifetimes
```

```text
TaskStore:       ce08 ce08
TaskChanges:     ea24 ea24
TitleNormalizer: d52b 0759

TaskStore:       ce08 ce08
TaskChanges:     27e4 27e4
TitleNormalizer: 2e08 2b59
```

Και η κονσόλα:

```text
GET /lifetimes: middleware got TaskChanges ea24
GET /lifetimes: response finished
TaskChanges ea24 disposed
GET /lifetimes: middleware got TaskChanges 27e4
GET /lifetimes: response finished
TaskChanges 27e4 disposed
```

Τι να προσέξεις:

- Το middleware και ο handler πήραν το ίδιο `TaskChanges` μέσα σε ένα request: `ea24` στο πρώτο, `27e4` στο δεύτερο. Ίδιο scope, ίδιο instance.
- Το singleton `TaskStore` είναι `ce08` και στα δύο requests.
- Το `TaskChanges` κάθε request έγινε dispose αφού τελείωσε η απάντηση.

Μια συνηθισμένη πεποίθηση είναι ότι scoped σημαίνει «ένα ανά thread». Το scope ανήκει στο request, μέσω του `HttpContext` του. Ένα request μπορεί να συνεχίσει σε άλλο thread μετά από ένα `await`. Κρατά το ίδιο scope. Δύο requests που τυχαίνει να τρέχουν στο ίδιο thread παίρνουν και πάλι διαφορετικά scopes.

Τώρα η αρχή βγάζει νόημα. Αν το `TaskStore` είναι καταχωρισμένο με `AddScoped`, κάθε request παίρνει ένα ολοκαίνουργιο, άδειο store. Αυτό το store πετιέται στο τέλος του request. Το `POST /tasks` αποθήκευσε την εργασία σε ένα store που εξαφανίστηκε. Το `GET /tasks/1` έψαξε σε ένα άλλο, άδειο.

## Επιλογή διάρκειας ζωής {#choosing-a-lifetime}

Διάλεξε τη διάρκεια ζωής από το τι κρατά το αντικείμενο:

| Διάρκεια ζωής | Χρησιμοποίησέ τη για | Παράδειγμα από το task board |
|---|---|---|
| Singleton | Κατάσταση που μοιράζεται όλη η εφαρμογή, ή κάτι ακριβό στη δημιουργία | `TaskStore`: κάθε request πρέπει να βλέπει τις ίδιες εργασίες |
| Scoped | Κατάσταση που ανήκει σε ένα request | `TaskChanges`. Το EF Core καταχωρίζει το `DbContext` ως scoped από προεπιλογή |
| Transient | Μικρά αντικείμενα χωρίς κατάσταση που αξίζει να κρατηθεί | `TitleNormalizer` |

Οι οδηγίες της Microsoft κρατούν τα singletons για services με δική τους κατάσταση που είναι ακριβή στη δημιουργία ή προορίζεται να μοιράζεται. Μια κλάση χωρίς καθόλου κατάσταση δεν χρειάζεται να είναι singleton.

### Ένα singleton το μοιράζονται requests που τρέχουν ταυτόχρονα {#a-singleton-is-shared-by-requests-running-at-the-same-time}

Το ASP.NET Core χειρίζεται πολλά requests μαζί, οπότε δύο requests μπορεί να καλέσουν το ίδιο singleton την ίδια στιγμή. Το `TaskStore.Add` διαβάζει το `tasks.Count` και μετά προσθέτει στη λίστα. Αν δύο requests `POST /tasks` μπλεχτούν μεταξύ τους, μπορεί να συμβεί αυτό:

```text
Request A                              Request B
reads tasks.Count → 1
                                       reads tasks.Count → 1
creates task with id 2
                                       creates task with id 2
tasks.Add(task)                        tasks.Add(task)
```

Και οι δύο εργασίες παίρνουν id `2`. Ακόμα χειρότερα, το `List<T>` δεν είναι φτιαγμένο για δύο threads που το αλλάζουν ταυτόχρονα, οπότε η εσωτερική του κατάσταση μπορεί να χαλάσει. Αυτό το race δεν συμβαίνει σε κάθε εκτέλεση, και αυτό το κάνει επικίνδυνο: ένα test που στέλνει ένα request τη φορά δεν το βλέπει ποτέ.

Η μικρότερη διόρθωση είναι ένα lock, ώστε μόνο ένα request τη φορά να τρέχει τον κώδικα μέσα του:

```csharp
public class TaskStore
{
    private readonly List<TaskItem> tasks = [];
    private readonly Lock gate = new();

    public string Id { get; } = Guid.NewGuid().ToString()[..4];

    public TaskItem Add(string title)
    {
        lock (gate)
        {
            var task = new TaskItem(tasks.Count + 1, title, false);
            tasks.Add(task);
            return task;
        }
    }

    public TaskItem? Find(int id)
    {
        lock (gate)
        {
            return tasks.Find(task => task.Id == id);
        }
    }
}
```

Το `Lock` είναι ένας τύπος φτιαγμένος γι' αυτόν τον σκοπό, που προστέθηκε στο .NET 9. Όσο ένα request είναι μέσα σε ένα block `lock (gate)`, ένα άλλο request που φτάνει σε οποιοδήποτε από τα δύο blocks περιμένει.

Το container είναι thread-safe όταν δημιουργεί και μοιράζει services. Δεν κάνει τίποτα για να κάνει ασφαλή τα ίδια τα services. Ένα singleton με κατάσταση χρειάζεται τη δική του προστασία.

## Ποιος κάνει dispose τι {#who-disposes-what}

Το container κάνει dispose τα services που δημιούργησε, και μόνο αυτά. Το κάνει σε μια συγκεκριμένη στιγμή για κάθε διάρκεια ζωής:

| Διάρκεια ζωής | Γίνεται dispose όταν |
|---|---|
| Scoped | Τελειώνει το scope. Σε μια web εφαρμογή, αφού σταλεί η απάντηση |
| Transient | Τελειώνει το scope που το δημιούργησε |
| Singleton | Τερματίζεται η εφαρμογή |

Μέσα σε ένα scope, τα services γίνονται dispose με την αντίστροφη σειρά από αυτή με την οποία δημιουργήθηκαν.

Το είδες αυτό στην έξοδο του `/lifetimes`: το `TaskChanges ea24 disposed` εμφανίστηκε μετά το `response finished`. Αυτή είναι ολόκληρη η πραγματική εφαρμογή, που χρησιμοποιεί τα services στα endpoints της:

```csharp
using (var scope = app.Services.CreateScope())
{
    var changes = scope.ServiceProvider.GetRequiredService<TaskChanges>();
    changes.Add("Read the DOM");
    changes.Commit();
}

app.MapGet("/tasks/{id}", (int id, TaskStore store) =>
{
    var task = store.Find(id);
    if (task is null)
    {
        return Results.NotFound();
    }

    return Results.Ok(task);
});

app.MapPost("/tasks", (CreateTaskRequest request, TaskChanges changes, TitleNormalizer normalizer) =>
{
    changes.Add(normalizer.Normalize(request.Title));
    var created = changes.Commit();
    var task = created[0];
    return Results.Created($"/tasks/{task.Id}", task);
});
```

Το block `using` στην κορυφή προσθέτει μια αρχική εργασία κατά την εκκίνηση. Δεν υπάρχει ακόμα request, οπότε δημιουργεί ένα scope με το χέρι. Η ενότητα [Captive dependencies και έλεγχος των scopes](#captive-dependencies-and-scope-validation) εξηγεί γιατί πρέπει.

```bash
curl -X POST -H 'Content-Type: application/json' -d '{"title":"  Learn lifetimes  "}' http://localhost:5000/tasks
curl http://localhost:5000/tasks/2
```

```text
{"id":2,"title":"Learn lifetimes","done":false}
{"id":2,"title":"Learn lifetimes","done":false}
```

Ο handler δεν καλεί ποτέ το `Dispose`. Και δεν πρέπει. Δύο κανόνες προκύπτουν από τον τρόπο που δουλεύει το container:

- **Μην κάνεις dispose services που σου δόθηκαν.** Θα τα κάνει dispose το container. Κάτι άλλο στο ίδιο scope μπορεί να τα χρησιμοποιεί ακόμα.
- **Το container δεν κάνει dispose instances που δημιούργησες εσύ.** Αν καταχωρίσεις ένα υπάρχον αντικείμενο, όπως στο `builder.Services.AddSingleton(new TaskStore())`, το container το δίνει σε όποιον το ζητά αλλά δεν το κάνει ποτέ dispose, γιατί δεν το δημιούργησε.

## Πώς παίρνει τα services του κάθε είδος κώδικα {#how-each-kind-of-code-gets-its-services}

Κάθε είδος κώδικα στο ASP.NET Core παίρνει services από έναν provider. Αυτό που μετράει είναι αν ο κώδικας δημιουργείται μία φορά ή μία φορά ανά request:

| Κώδικας | Από πού έρχονται τα services του |
|---|---|
| Οι παράμετροι των handlers στα minimal APIs | Από το scope του request, σε κάθε κλήση |
| Τα lambdas του `app.Use` και τα endpoint filters σε μορφή lambda | Από το `context.RequestServices`, σε κάθε κλήση |
| Μια κλάση endpoint filter που προστίθεται με `AddEndpointFilter<T>()` | Δημιουργείται σε κάθε κλήση από το scope του request |
| Μια κλάση middleware | **Δημιουργείται μία φορά στην εκκίνηση**. Οι παράμετροι του `InvokeAsync` της έρχονται από το scope του request |
| Οι controllers | Δημιουργούνται σε κάθε request από το scope του request |

Η γραμμή του middleware είναι αυτή που παγιδεύει τον κόσμο. Το lambda του `app.Use` από πριν μπορεί να γραφτεί και ως κλάση:

```csharp
public class ChangesLogger(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, TaskChanges changes)
    {
        Console.WriteLine($"{context.Request.Method} {context.Request.Path}: middleware got TaskChanges {changes.Id}");
        await next(context);
        Console.WriteLine($"{context.Request.Method} {context.Request.Path}: response finished");
    }
}
```

```csharp
app.UseMiddleware<ChangesLogger>();
```

Το ASP.NET Core δημιουργεί το `ChangesLogger` μία φορά, όταν χτίζει το pipeline στην εκκίνηση. Ο constructor του τρέχει πριν υπάρξει οποιοδήποτε request, οπότε ό,τι ζητά ο constructor έρχεται από τον root provider. Το `InvokeAsync` τρέχει για κάθε request. Οι επιπλέον παράμετροί του έρχονται από το scope εκείνου του request. Άρα ένα scoped service όπως το `TaskChanges` ανήκει στο `InvokeAsync`, ποτέ στον constructor. Η επόμενη ενότητα δείχνει τι γίνεται αν το βάλεις εκεί.

Μια κλάση middleware μπορεί επίσης να υλοποιεί αντί γι' αυτό το interface `IMiddleware`. Τότε την καταχωρίζεις μόνος σου ως service. Για κάθε request, το ASP.NET Core κάνει resolve το middleware από το scope αυτού του request. Από το ίδιο scope παίρνει και τις εξαρτήσεις του constructor.

Οι controllers δημιουργούνται από την αρχή για κάθε request, οπότε το constructor injection δουλεύει με οποιαδήποτε διάρκεια ζωής:

```csharp
public class TasksController(TaskStore store) : ControllerBase
{
    // ...
}
```

## Captive dependencies και έλεγχος των scopes {#captive-dependencies-and-scope-validation}

Πολλοί θεωρούν το transient την ασφαλή επιλογή, επειδή «είναι πάντα καινούργιο». Δεν είναι πάντα καινούργιο. Ένα transient service που δημιουργείται για τον constructor ενός singleton δημιουργείται μία φορά. Αυτό το transient service ζει μετά ακριβώς όσο και το singleton που το κρατά, δηλαδή όλη τη ζωή της εφαρμογής. Η διάρκεια ζωής που μετράει είναι αυτή του αντικειμένου που το κρατά. Οι έλεγχοι εκκίνησης παρακάτω δεν επισημαίνουν αυτή την περίπτωση, γιατί κοιτούν μόνο τα scoped services.

Όταν ένα service με μεγαλύτερη διάρκεια ζωής κρατά ένα service με μικρότερη διάρκεια ζωής, το δεύτερο λέγεται **captive dependency**. Είναι αιχμάλωτο: δεν μπορεί να αντικατασταθεί ή να γίνει dispose όταν πρέπει, γιατί το πρώτο service το κρατά ζωντανό.

Να ένα παράδειγμα. Ένα singleton εισάγει εργασίες. Χρησιμοποιεί το `TaskChanges` για να το κάνει:

```csharp
public class TaskImporter(TaskChanges changes)
{
    public string Import(string title)
    {
        changes.Add(title);
        changes.Commit();
        return changes.Id;
    }
}
```

```csharp
builder.Services.AddSingleton<TaskImporter>();
```

```csharp
app.MapPost("/import", (TaskImporter importer) =>
{
    return $"imported with TaskChanges {importer.Import("Imported task")}\n";
});
```

### Στο Development, η εφαρμογή αρνείται να ξεκινήσει {#in-development-the-app-refuses-to-start}

Τρέξ' το σε `Development`, και το `builder.Build()` πετάει exception πριν η εφαρμογή αρχίσει να δέχεται συνδέσεις:

```text
Unhandled exception. System.AggregateException: Some services are not able to be constructed (Error while validating the service descriptor 'ServiceType: TaskImporter Lifetime: Singleton ImplementationType: TaskImporter': Cannot consume scoped service 'TaskChanges' from singleton 'TaskImporter'.)
```

Διάβασέ το από το τέλος: ένα singleton, το `TaskImporter`, ζητά ένα scoped service, το `TaskChanges`. Στο `Development`, το `WebApplication.CreateBuilder` ενεργοποιεί δύο ελέγχους:

- **Το `ValidateOnBuild`** ελέγχει κάθε καταχώριση στην εκκίνηση. Έτσι, με ένα πρόβλημα σαν αυτό, η εφαρμογή αποτυγχάνει αμέσως και όχι στο πρώτο request.
- **Το `ValidateScopes`** απαγορεύει στα singletons να εξαρτώνται από scoped services. Απαγορεύει επίσης το resolve ενός scoped service από τον root provider.

### Στο Production, κανείς δεν παραπονιέται {#in-production-nothing-complains}

Τρέξε τον ίδιο κώδικα σε `Production`, και ξεκινά. Κάλεσε το `/import` δύο φορές:

```text
imported with TaskChanges 5104
imported with TaskChanges 5104
```

Κάθε request χρησιμοποιεί το ίδιο `TaskChanges`. Δημιουργήθηκε μία φορά, από τον root provider, την πρώτη φορά που δημιουργήθηκε το `TaskImporter`. Γίνεται dispose μόνο όταν τερματίζεται η εφαρμογή. Με ένα πραγματικό unit of work για βάση δεδομένων, αυτό σημαίνει μία σύνδεση και ένα σύνολο από καταγεγραμμένες αλλαγές που τα μοιράζονται ταυτόχρονα όλα τα requests.

Άρα οι έλεγχοι πιάνουν το λάθος στο δικό σου μηχάνημα, και μόνο εκεί. Αν τους θέλεις σε κάθε περιβάλλον, ενεργοποίησέ τους ρητά:

```csharp
builder.Host.UseDefaultServiceProvider(options =>
{
    options.ValidateScopes = true;
    options.ValidateOnBuild = true;
});
```

Δεν βλέπουν τα πάντα. Ένα service που καταχωρίζεται με ένα factory lambda, όπως το `AddSingleton(provider => ...)`, δεν ελέγχεται μέχρι να τρέξει πραγματικά το lambda.

### Resolve ενός scoped service έξω από request {#resolving-a-scoped-service-outside-a-request}

Ο δεύτερος έλεγχος εξηγεί το block `using` που προσθέτει μια εργασία στην εκκίνηση. Χωρίς αυτό:

```csharp
var changes = app.Services.GetRequiredService<TaskChanges>();
```

Στο `Development`, αυτό πετάει exception:

```text
Unhandled exception. System.InvalidOperationException: Cannot resolve scoped service 'TaskChanges' from root provider.
```

Στην εκκίνηση δεν υπάρχει request, οπότε δεν υπάρχει scope request. Αν ζητήσεις ένα scoped service από τον root provider, θα δημιουργηθεί ένα που ζει μέχρι τον τερματισμό, το ίδιο πρόβλημα αιχμαλωσίας με άλλη μορφή. Στο `Production`, αυτό ακριβώς συμβαίνει, σιωπηλά. Η δημιουργία ενός scope με `app.Services.CreateScope()` δίνει στο service ένα scope στο οποίο ανήκει. Όταν κάνεις dispose το scope, εκείνο καλεί το `Dispose` του service.

Ο constructor του middleware από την προηγούμενη ενότητα αποτυγχάνει με τον ίδιο τρόπο. Μετακίνησε το `TaskChanges` από το `InvokeAsync` στον constructor. Στο `Development`, η εφαρμογή τότε αποτυγχάνει στην εκκίνηση με το ίδιο μήνυμα. Στο `Production`, η εφαρμογή ξεκινά. Κάθε request καταγράφει το ίδιο `TaskChanges`:

```text
GET /tasks/1: middleware got TaskChanges 082e
GET /tasks/1: middleware got TaskChanges 082e
```

### Τρεις διορθώσεις, από την πιο απλή {#three-fixes-simplest-first}

1. **Δώσε μικρότερη ζωή σε αυτό που κρατά την εξάρτηση.** Αν το `TaskImporter` καταχωριστεί με `AddScoped`, παίρνει νέο `TaskChanges` ανά request. Αυτό είναι συνήθως το σωστό.
2. **Δώσε μεγαλύτερη ζωή στην εξάρτηση,** αλλά μόνο αν είναι πραγματικά ασφαλές να τη μοιράζονται ταυτόχρονα όλα τα requests. Ένα unit of work δεν είναι.
3. **Δημιούργησε ένα scope για κάθε κομμάτι δουλειάς.** Ένα singleton που πραγματικά πρέπει να μείνει singleton μπορεί να ζητήσει το `IServiceScopeFactory` και να δημιουργεί ένα scope κάθε φορά που κάνει ένα unit of work:

```csharp
public class TaskImporter(IServiceScopeFactory scopes)
{
    public string Import(string title)
    {
        using var scope = scopes.CreateScope();
        var changes = scope.ServiceProvider.GetRequiredService<TaskChanges>();
        changes.Add(title);
        changes.Commit();
        return changes.Id;
    }
}
```

## Απευθείας ανάκτηση services από το container {#asking-the-container-directly}

Αφού το ίδιο το `IServiceProvider` είναι διαθέσιμο ως service, είναι δελεαστικό να το κάνεις inject παντού και να ζητάς ό,τι χρειάζεσαι, όταν το χρειάζεσαι. Αυτό το μοτίβο λέγεται **service locator**. Προκαλεί τρία προβλήματα:

- **Κρυφές εξαρτήσεις.** Ο constructor δεν απαριθμεί πια τι χρειάζεται η κλάση, οπότε δεν το βλέπουν ούτε όσοι διαβάζουν τον κώδικα ούτε το container.
- **Κανένας έλεγχος στην εκκίνηση.** Το `ValidateOnBuild` ελέγχει μόνο constructors. Ένα service που το αναζητάς αργότερα δεν μπορεί να ελεγχθεί μέχρι να το αναζητήσεις.
- **Ο λάθος provider.** Ένα singleton παίρνει τον root provider, γιατί το δημιούργησε ο root. Ό,τι κάνει resolve έρχεται από τον root.

Το τελευταίο πρόβλημα προκαλεί μια διαρροή που δύσκολα θα προσέξεις. Να ένα singleton που δημιουργεί ένα transient, disposable αρχείο εξαγωγής κάθε φορά που κάνει εξαγωγή:

```csharp
public class ExportFile : IDisposable
{
    public string Id { get; } = Guid.NewGuid().ToString()[..4];

    public void Dispose()
    {
        Console.WriteLine($"ExportFile {Id} disposed");
    }
}
```

```csharp
public class TaskExporter(IServiceProvider services)
{
    public string Export()
    {
        var file = services.GetRequiredService<ExportFile>();
        return file.Id;
    }
}
```

```csharp
builder.Services.AddSingleton<TaskExporter>();
builder.Services.AddTransient<ExportFile>();

// ...

app.MapGet("/export", (TaskExporter exporter) =>
{
    return $"exported with file {exporter.Export()}\n";
});
```

Κάλεσε το `/export` τρεις φορές. Κάθε απάντηση ονομάζει ένα νέο αρχείο: `d640`, `0f9d` και `2806`. Δεν εμφανίζεται όμως καμία γραμμή `disposed`. Σταμάτα την εφαρμογή με Ctrl+C, και οι γραμμές `disposed` εμφανίζονται όλες μαζί:

```text
ExportFile 2806 disposed
ExportFile 0f9d disposed
ExportFile d640 disposed
```

Το container έκανε αυτό που υπόσχεται: έκανε dispose τα transients που δημιούργησε, όταν τελείωσε το scope που τα δημιούργησε. Εκείνο το scope ήταν ο root, οπότε τελείωσε στον τερματισμό. Κάθε εξαγωγή στο μεταξύ κράτησε ζωντανό ένα ακόμα αρχείο. Σε έναν server που τρέχει για πολύ καιρό, αυτό είναι διαρροή μνήμης, ή διαρροή όποιου πόρου κρατά ένα πραγματικό αρχείο εξαγωγής, όπως ένα ανοιχτό file handle.

Οι διορθώσεις εξαρτώνται από το τι είναι το αντικείμενο. Κάτι που η κλάση μπορεί να δημιουργήσει μόνη της, όπως αυτό το αρχείο, πρέπει να δημιουργείται με `new` και να γίνεται dispose με `using`. Κάτι που χρειάζεται δικά του services πρέπει να παίρνει ένα scope από το `IServiceScopeFactory`, όπως στην τελευταία διόρθωση της προηγούμενης ενότητας.

Σε λίγα σημεία είναι σωστό να ζητάς services απευθείας από έναν provider:

- στα lambdas του `app.Use` και στα filters σε μορφή lambda, που δεν έχουν constructor
- στα factory lambdas που περνάς στις μεθόδους `Add...`
- όταν δημιουργείς scopes για δουλειά που γίνεται έξω από request, όπως μια δουλειά στο παρασκήνιο που τρέχει κάθε λεπτό

Οπουδήποτε αλλού, βάλε ό,τι χρειάζεσαι στον constructor ή στις παραμέτρους του handler.

<details>
<summary>Το πλήρες <code>Program.cs</code></summary>

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<TaskStore>();
builder.Services.AddScoped<TaskChanges>();
builder.Services.AddTransient<TitleNormalizer>();
builder.Services.AddSingleton<TaskExporter>();
builder.Services.AddTransient<ExportFile>();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var changes = scope.ServiceProvider.GetRequiredService<TaskChanges>();
    changes.Add("Read the DOM");
    changes.Commit();
}

app.UseMiddleware<ChangesLogger>();

app.MapGet("/lifetimes", (
    TaskStore store1, TaskStore store2,
    TaskChanges changes1, TaskChanges changes2,
    TitleNormalizer normalizer1, TitleNormalizer normalizer2) =>
{
    return $"""
        TaskStore:       {store1.Id} {store2.Id}
        TaskChanges:     {changes1.Id} {changes2.Id}
        TitleNormalizer: {normalizer1.Id} {normalizer2.Id}

        """;
});

app.MapGet("/tasks/{id}", (int id, TaskStore store) =>
{
    var task = store.Find(id);
    if (task is null)
    {
        return Results.NotFound();
    }

    return Results.Ok(task);
});

app.MapPost("/tasks", (CreateTaskRequest request, TaskChanges changes, TitleNormalizer normalizer) =>
{
    changes.Add(normalizer.Normalize(request.Title));
    var created = changes.Commit();
    var task = created[0];
    return Results.Created($"/tasks/{task.Id}", task);
});

app.MapGet("/export", (TaskExporter exporter) =>
{
    return $"exported with file {exporter.Export()}\n";
});

app.Run();
```

</details>

## Πίσω στην εργασία που εξαφανίζεται {#back-to-the-disappearing-task}

Η εφαρμογή της αρχής καταχώριζε το store έτσι:

```csharp
builder.Services.AddScoped<TaskStore>();
```

Η λέξη ήταν το `AddScoped`. Κάθε request έπαιρνε το δικό του άδειο `TaskStore` και αποθήκευε σε αυτό ή έψαχνε σε αυτό. Το store κάθε request πεταγόταν όταν στελνόταν η απάντηση. Αν αλλάξεις τη λέξη σε `AddSingleton`, κάθε request παίρνει το ίδιο store, οπότε η εργασία βρίσκεται.

Όταν ένα αντικείμενο φαίνεται να ξεχνά πράγματα, ή να θυμάται πράγματα που δεν θα έπρεπε, αυτές οι τέσσερις ερωτήσεις συνήθως βρίσκουν την αιτία:

1. **Ποιος provider δημιούργησε αυτό το αντικείμενο;** Το scope ενός request, ή ο root provider;
2. **Κάποιο αντικείμενο που δημιουργείται μία φορά κρατά μια εξάρτηση με μικρότερη διάρκεια ζωής;** Κοίτα τα singletons και τους constructors των middleware.
3. **Είναι ενεργός ο έλεγχος;** Στο `Development` είναι. Στο `Production` το ίδιο λάθος τρέχει σιωπηλά.
4. **Ποιος κάνει dispose αυτό το αντικείμενο, και πότε;** Αν η απάντηση είναι «ο root provider, στον τερματισμό», έλεγξε ότι δεν έπρεπε να αποδεσμευτεί νωρίτερα.

## Έλεγξε την κατανόησή σου {#check-your-understanding}

1. **Το `TaskStore` είναι singleton, το `TaskChanges` είναι scoped και το `TitleNormalizer` είναι transient. Ένας handler δέχεται δύο από το καθένα, και καλείται δύο φορές. Πόσα instances υπάρχουν από το καθένα;** Ένα `TaskStore`, δύο `TaskChanges` (ένα ανά request), και τέσσερα `TitleNormalizer` (ένα ανά παράμετρο, ανά request).
2. **Ένα singleton `TaskImporter` δέχεται ένα scoped `TaskChanges` στον constructor του. Τι γίνεται στο `Development`, και τι στο `Production`;** Στο `Development`, ο έλεγχος των scopes κάνει το `builder.Build()` να πετάξει «Cannot consume scoped service». Στο `Production`, η εφαρμογή ξεκινά, και ένα `TaskChanges` το μοιράζονται όλα τα requests μέχρι τον τερματισμό. Διόρθωσέ το κάνοντας το `TaskImporter` scoped, ή δίνοντάς του το `IServiceScopeFactory` και δημιουργώντας ένα scope ανά εισαγωγή.
3. **Μια κλάση middleware χρειάζεται το `TaskChanges`. Πού πηγαίνει η παράμετρος, και γιατί;** Στο `InvokeAsync`. Η κλάση middleware δημιουργείται μία φορά στην εκκίνηση, οπότε οι παράμετροι του constructor της έρχονται από τον root provider. Οι παράμετροι του `InvokeAsync` έρχονται από το scope κάθε request.
4. **Ένα singleton κάνει resolve ένα transient `IDisposable` από το `IServiceProvider` που του έγινε inject, σε κάθε κλήση. Πότε γίνεται dispose κάθε instance;** Στον τερματισμό. Ο provider του singleton είναι ο root, οπότε ο root παρακολουθεί κάθε instance που δημιουργεί και τα κάνει dispose μόνο όταν σταματήσει η εφαρμογή.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Dependency injection στο ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/dependency-injection?view=aspnetcore-10.0): ένα scope ανά request, dispose, και services στο middleware.
- [Επισκόπηση του dependency injection στο .NET](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/overview): καταχώριση, χτίσιμο, resolution και επιλογή constructor.
- [Διάρκειες ζωής των services](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/service-lifetimes) και [οδηγίες για το dependency injection](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/guidelines): διάρκειες ζωής, κανόνες για το dispose, thread safety και captive dependencies.
- [Γράψιμο δικού σου middleware](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/middleware/write?view=aspnetcore-10.0) και [middleware που δημιουργείται από factory](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/middleware/extensibility?view=aspnetcore-10.0): γιατί τα scoped services πηγαίνουν στο `InvokeAsync`, και το `IMiddleware`.
- [Generic host: έλεγχος των scopes](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/host/generic-host?view=aspnetcore-10.0): τι ενεργοποιεί το `Development`.
- [Dependency injection σε controllers](https://learn.microsoft.com/en-us/aspnet/core/mvc/controllers/dependency-injection?view=aspnetcore-10.0).
