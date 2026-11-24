---
title: "Από τα bytes στον handler σου: πώς τρέχει ένα request το ASP.NET Core"
description: "Ακολούθησε ένα request του task board από τον Kestrel, μέσα από τα middleware, το routing, το parameter binding και τα filters, μέχρι τον handler σου, και μάθε να λες ποιο από αυτά τα βήματα έστειλε την απάντηση που βλέπεις."
pubDate: "2026-10-19T09:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - middleware
  - routing
audience:
  - backend
---

Στέλνεις `GET /tasks/abc` στο API του task board και παίρνεις πίσω `400 Bad Request`. Έχεις βάλει ένα breakpoint στην πρώτη γραμμή του handler για το `/tasks/{id}`. Η εκτέλεση δεν φτάνει ποτέ εκεί. Μετά γράφεις λάθος το path ως `/task/1` και παίρνεις `404 Not Found`, χωρίς ούτε μία γραμμή log από τον κώδικά σου.

Κάτι απάντησε και στα δύο requests. Δεν ήταν ο handler σου. Από τη στιγμή που φτάνουν bytes στον server μέχρι τη στιγμή που τρέχει ο handler σου, το ASP.NET Core περνά κάθε request από αρκετά βήματα. Οποιοδήποτε από αυτά μπορεί να στείλει μόνο του την απάντηση και να σταματήσει εκεί. Αυτό το άρθρο περνά από αυτά τα βήματα με τη σειρά που τα συναντά ένα request. Έτσι, όταν βλέπεις ένα status code, θα μπορείς να λες ποιο βήμα το έστειλε.

Θα χρειαστείς:

- τις lambda συναρτήσεις της C#, όπως το `x => x + 1`
- τι σημαίνει το `Func<A, B>`: μια συνάρτηση που δέχεται ένα `A` και επιστρέφει ένα `B`
- τα βασικά των `async` και `await`, για το `await next(context)` που θα βλέπεις συχνά. Δεν χρειάζεται να ξέρεις τι συμβαίνει κατά τη διάρκεια ενός `await` για να παρακολουθήσεις.
- το [HTTP από το TCP ως το fetch](/dump/blog/http-from-tcp-to-fetch/) για τα HTTP requests, τις απαντήσεις, τις μεθόδους και τα status codes

Το πώς η εφαρμογή δημιουργεί και μοιράζει τα services είναι το θέμα του [Ποιος δημιουργεί τα services σου](/dump/blog/aspnet-core-dependency-injection/). Το authentication και η μορφή των απαντήσεων σφάλματος είναι εκτός του θέματος αυτού του άρθρου.

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Ο Kestrel κάνει τα bytes ένα HttpContext](#kestrel-turns-bytes-into-an-httpcontext)
3. [Όλη η εφαρμογή είναι μία συνάρτηση](#the-whole-app-is-one-function)
4. [Φτιάξε ένα pipeline με το χέρι](#build-a-pipeline-by-hand)
5. [Το routing διαλέγει ένα endpoint, και ένα επόμενο βήμα το τρέχει](#routing-picks-an-endpoint-and-a-later-step-runs-it)
6. [Πώς το MapGet κάνει μια lambda endpoint](#how-mapget-turns-a-lambda-into-an-endpoint)
7. [Και οι controllers είναι endpoints](#controllers-are-endpoints-too)
8. [Τα filters τυλίγουν τον handler μέσα σε ένα endpoint](#filters-wrap-the-handler-inside-an-endpoint)
9. [Όταν κάτι πετά exception](#when-something-throws)
10. [Ποιο βήμα απάντησε;](#which-step-answered)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν το .NET 10 SDK (10.0.402, που φέρνει το ASP.NET Core 10.0.13) και το `curl` για να στέλνουν requests. Κάνει οποιοδήποτε .NET 10 SDK. Έλεγξε το δικό σου με:

```bash
dotnet --version
```

Το παράδειγμα σε όλο το άρθρο είναι το API του task board. Οι εργασίες του έχουν το ίδιο σχήμα που χρησιμοποιούν τα άρθρα για το frontend:

- ένα `id`
- ένα `title`
- ένα flag `done`

Οι εργασίες ζουν στη μνήμη, οπότε χάνονται όταν σταματά η εφαρμογή.

Δημιούργησε ένα άδειο web project:

```bash
dotnet new web -o TaskBoard
cd TaskBoard
```

Το template σου δίνει ένα `Program.cs` με ένα μόνο endpoint «Hello World!». Θα το αντικαταστήσεις κομμάτι κομμάτι. Ξεκίνα την εφαρμογή με:

```bash
dotnet run --urls http://localhost:5000
```

Το `--urls` διαλέγει τη διεύθυνση, ώστε οι εντολές `curl` παρακάτω να δουλεύουν όπως είναι γραμμένες. Το `dotnet run` διαβάζει επίσης το `Properties/launchSettings.json`, που ορίζει το **περιβάλλον** (environment) σε `Development`. Το περιβάλλον είναι ένα όνομα που διαβάζει το ASP.NET Core στην εκκίνηση, και κάποιες συμπεριφορές αλλάζουν ανάλογα με αυτό. Όπου αυτό μετράει, το άρθρο δείχνει και το `Development` και το `Production`. Για να τρέξεις ως `Production`, παράλειψε τις launch settings:

```bash
dotnet run --no-launch-profile --urls http://localhost:5000
```

## Ο Kestrel κάνει τα bytes ένα HttpContext {#kestrel-turns-bytes-into-an-httpcontext}

Ο **Kestrel** είναι ο web server που είναι ενσωματωμένος στο ASP.NET Core. Όταν τρέχεις την εφαρμογή, ο Kestrel:

1. ακούει σε μια θύρα
2. δέχεται συνδέσεις
3. διαβάζει HTTP μηνύματα από αυτές

Για κάθε request που διαβάζει, το ASP.NET Core δημιουργεί ένα αντικείμενο `HttpContext` και το δίνει στην εφαρμογή σου.

Το `HttpContext` κρατά όλα όσα αφορούν ένα request και την απάντηση που χτίζεται γι' αυτό. Αυτά είναι τα μέρη που χρησιμοποιεί το άρθρο:

| Ιδιότητα | Τι κρατά |
|---|---|
| `Request` | Ό,τι έστειλε ο client:<ul><li>`Method`</li><li>`Path`</li><li>`Query`</li><li>`Headers`</li><li>`Body`</li></ul> |
| `Response` | Ό,τι στέλνεις πίσω:<ul><li>`StatusCode`</li><li>`Headers`</li><li>`Body`</li></ul> |
| `RequestAborted` | Ένα `CancellationToken` που ενεργοποιείται αν ο client αποσυνδεθεί πριν τελειώσεις |
| `RequestServices` | Τα services που μπορεί να χρησιμοποιήσει αυτό το request: αντικείμενα που δημιουργεί η εφαρμογή και δίνει στον κώδικα που τα ζητά |

Υπάρχει επίσης το `User`, που κρατά ποιος έστειλε το request αφού τρέξει το authentication.

Στην παραγωγή, ο Kestrel μπορεί να βλέπει απευθείας το internet, ή να κάθεται πίσω από έναν **reverse proxy** όπως ο nginx, ο IIS ή ο YARP. Ένας reverse proxy είναι ένας server που δέχεται πρώτος τα requests και τα προωθεί στον Kestrel. Η Microsoft υποστηρίζει και τα δύο στησίματα. Το υπόλοιπο άρθρο ξεκινά μετά από αυτό το σημείο, τη στιγμή που το ASP.NET Core έχει στα χέρια του ένα `HttpContext`.

## Όλη η εφαρμογή είναι μία συνάρτηση {#the-whole-app-is-one-function}

Αυτό είναι το κομμάτι που κάνει όλα τα υπόλοιπα να βγάζουν νόημα: για κάθε request, το ASP.NET Core καλεί ακριβώς μία συνάρτηση. Το ASP.NET Core δίνει όνομα στον τύπο αυτής της συνάρτησης:

```csharp
public delegate Task RequestDelegate(HttpContext context);
```

Ένα **delegate** είναι ένας τύπος της C# που σημαίνει «μια συνάρτηση με αυτή την υπογραφή». Άρα ένα `RequestDelegate` είναι οποιαδήποτε συνάρτηση δέχεται ένα `HttpContext` και επιστρέφει ένα `Task`. Το `Task` είναι το αντικείμενο του .NET για δουλειά που μπορεί να τελειώσει αργότερα.

Η μικρότερη πλήρης εφαρμογή είναι μία τέτοια συνάρτηση. Αντικατέστησε το `Program.cs` με:

```csharp
var app = WebApplication.Create(args);

app.Run(context => context.Response.WriteAsync("hello"));

app.Run();
```

Το πρώτο `app.Run(...)` καταχωρίζει τη συνάρτηση. Το δεύτερο, χωρίς ορίσματα, ξεκινά τον server. (Το κοινό όνομα είναι ατυχές, αλλά είναι διαφορετικές μέθοδοι.) Κάθε request παίρνει `hello`, όποια κι αν είναι η μέθοδος ή το path του:

```bash
curl http://localhost:5000/anything
```

```text
hello
```

Μια πραγματική εφαρμογή κάνει τόσα πράγματα που ο κώδικας θα ήταν δύσκολο να διαβαστεί αν τα έβαζες όλα σε μία συνάρτηση. Η εφαρμογή:

- καταγράφει τα requests
- ταιριάζει paths
- διαβάζει JSON
- ελέγχει δικαιώματα
- χειρίζεται σφάλματα

Η απάντηση του ASP.NET Core είναι να χτίσει αυτή τη μία συνάρτηση από πολλές μικρές, δεμένες σε αλυσίδα. Η αλυσίδα λέγεται **pipeline**. Κάθε κρίκος της είναι ένα **middleware**.

## Φτιάξε ένα pipeline με το χέρι {#build-a-pipeline-by-hand}

Ο μηχανισμός της αλυσίδας είναι αρκετά μικρός για να τον γράψεις μόνος σου. Αν το κάνεις μία φορά, η σειρά των middleware γίνεται προβλέψιμη αντί για μυστήριο. Αυτό το παράδειγμα δεν ξεκινά καν server: χτίζει ένα pipeline και το καλεί απευθείας με ψεύτικα requests.

Δημιούργησε ένα δεύτερο project δίπλα στο `TaskBoard`:

```bash
dotnet new web -o PipelineByHand
cd PipelineByHand
```

Αντικατέστησε το `Program.cs` του. Ξεκίνα με μια λίστα από middleware:

```csharp
var components = new List<Func<RequestDelegate, RequestDelegate>>();
```

Κάθε middleware είναι ένα `Func<RequestDelegate, RequestDelegate>`: μια συνάρτηση που δέχεται **το επόμενο βήμα** και επιστρέφει **ένα νέο βήμα που το τυλίγει**. Αυτό εδώ γράφει log πριν και μετά από ό,τι ακολουθεί:

```csharp
components.Add(next => async context =>
{
    Console.WriteLine($"logger: before {context.Request.Path}");
    await next(context);
    Console.WriteLine($"logger: after, status {context.Response.StatusCode}");
});
```

Τι να προσέξεις: το `next` είναι το υπόλοιπο pipeline. Ο κώδικας πάνω από το `await next(context)` τρέχει πριν καλέσει το υπόλοιπο pipeline. Ο κώδικας μετά το `await next(context)` τρέχει όταν ολοκληρωθεί η εκτέλεση του υπόλοιπου pipeline, δηλαδή αφού τελειώσουν όλα όσα ακολουθούν στην αλυσίδα.

Το δεύτερο middleware απαντά μόνο του στο `/health` και περνά παρακάτω κάθε άλλο path:

```csharp
components.Add(next => context =>
{
    if (context.Request.Path == "/health")
    {
        Console.WriteLine("health: answering");
        context.Response.StatusCode = 200;
        return Task.CompletedTask;
    }

    return next(context);
});
```

Τι να προσέξεις: για το `/health`, δεν καλεί ποτέ το `next`. Δεν τρέχει τίποτα μετά από αυτό. Αυτό λέγεται **short-circuiting** του pipeline.

Η αλυσίδα χρειάζεται επίσης ένα τέλος: κάτι που τρέχει όταν κάθε middleware έχει περάσει παρακάτω το request. Αυτό εδώ απαντά `404`:

```csharp
RequestDelegate app = context =>
{
    Console.WriteLine("end of pipeline: 404");
    context.Response.StatusCode = 404;
    return Task.CompletedTask;
};
```

Τώρα δέσε τα σε αλυσίδα. Ξεκίνα από το τέλος και τύλιγε προς τα πίσω:

```csharp
for (var i = components.Count - 1; i >= 0; i--)
{
    app = components[i](app);
}
```

Δες τι κάνει ο βρόχος βήμα βήμα με τα δύο middleware από πάνω:

1. Το `app` ξεκινά ως η συνάρτηση του 404.
2. `i = 1`: το middleware του health παίρνει τη συνάρτηση του 404 ως `next` και επιστρέφει μια συνάρτηση που ελέγχει για `/health` και αλλιώς συνεχίζει στο 404. Αυτή γίνεται το `app`.
3. `i = 0`: ο logger παίρνει αυτή τη συνάρτηση ως `next` και επιστρέφει μια συνάρτηση που γράφει log, την καλεί και γράφει ξανά log. Αυτή γίνεται το `app`.

Το αποτέλεσμα είναι ένα `RequestDelegate` με τα άλλα φωλιασμένα μέσα του:

```text
logger
└── health
    └── 404
```

Ο βρόχος τρέχει ανάποδα επειδή κάθε middleware χρειάζεται να υπάρχει το `next` του πριν μπορέσει να το τυλίξει. Το πρώτο middleware που καταχώρισες καταλήγει στο εξωτερικό, οπότε τρέχει πρώτο.

Τέλος, κάλεσε το pipeline με δύο ψεύτικα requests. Το `DefaultHttpContext` είναι η κανονική κλάση `HttpContext`, που εδώ τη δημιουργείς με το χέρι αντί να τη δημιουργήσει ο Kestrel:

```csharp
foreach (var path in new[] { "/health", "/tasks/1" })
{
    var context = new DefaultHttpContext();
    context.Request.Path = path;
    await app(context);
    Console.WriteLine();
}
```

Τρέξ' το με `dotnet run`:

```text
logger: before /health
health: answering
logger: after, status 200

logger: before /tasks/1
end of pipeline: 404
logger: after, status 404
```

### Η σειρά αποφασίζει τι τρέχει {#order-decides-what-runs}

Μια συνηθισμένη υπόθεση είναι ότι η σειρά των middleware δεν μετράει, αρκεί να είναι όλα καταχωρισμένα. Άλλαξε τη σειρά των δύο κλήσεων `components.Add` ώστε ο έλεγχος health να έρχεται πρώτος. Μετά τρέξ' το ξανά:

```text
health: answering

logger: before /tasks/1
end of pipeline: 404
logger: after, status 404
```

Το request στο `/health` δεν φτάνει ποτέ στον logger, επειδή το middleware του health απαντά πριν καλέσει το `next`. Τίποτα στον κώδικα δεν άλλαξε εκτός από τη σειρά, οπότε η σειρά είναι μέρος του τι σημαίνει ο κώδικας. Ο πρακτικός κανόνας που βγαίνει από εδώ: ένα middleware που πρέπει να βλέπει κάθε request, όπως το logging ή ο χειρισμός σφαλμάτων, μπαίνει νωρίς.

### Το ASP.NET Core κάνει το ίδιο {#aspnet-core-does-the-same-thing}

Σε μια πραγματική εφαρμογή, καταχωρίζεις middleware με το `app.Use`:

```csharp
app.Use(async (context, next) =>
{
    // before
    await next(context);
    // after
});
```

Το `app.Use` προσθέτει το middleware σε μια λίστα, ακριβώς σαν τη λίστα `components` του προηγούμενου παραδείγματος. Όταν ξεκινά η εφαρμογή, το ASP.NET Core χτίζει το pipeline με αυτόν τον βρόχο, από το `ApplicationBuilder.Build` στον κώδικα του ASP.NET Core (συντομευμένο):

```csharp
RequestDelegate app = context =>
{
    // ...
    context.Response.StatusCode = StatusCodes.Status404NotFound;
    return Task.CompletedTask;
};

for (var c = _components.Count - 1; c >= 0; c--)
{
    app = _components[c](app);
}

return app;
```

Είναι η ίδια ιδέα που μόλις έγραψες: ένα `404` στο τέλος και ένας ανάποδος βρόχος που το τυλίγει. Άρα ένα request που περνά από κάθε middleware χωρίς να απαντήσει κανένα παίρνει `404`. Θυμήσου το για το `/task/1`.

Ένα πράγμα που δεν δείχνει η εκδοχή με το χέρι: μόλις ένα middleware αρχίσει να γράφει το body της απάντησης, το status code και οι headers έχουν ήδη σταλεί στον client. Ο κώδικας που τρέχει αργότερα δεν μπορεί πια να τα αλλάξει. Θα δεις πώς φαίνεται αυτό στην ενότητα [Όταν κάτι πετά exception](#when-something-throws).

## Το routing διαλέγει ένα endpoint, και ένα επόμενο βήμα το τρέχει {#routing-picks-an-endpoint-and-a-later-step-runs-it}

Πίσω στο project `TaskBoard`. Το ταίριασμα paths όπως το `/tasks/{id}` είναι η δουλειά του **routing**. Το routing φέρνει την ιδέα πάνω στην οποία χτίζει το υπόλοιπο άρθρο: το endpoint.

Ένα **endpoint** είναι ένα κομμάτι της εφαρμογής σου που μπορεί να χειριστεί ένα request. Έχει τρία μέρη:

- ένα `RequestDelegate` που κάνει τη δουλειά·
- ένα **route pattern**, όπως το `/tasks/{id}`, και συνήθως μια μέθοδο HTTP·
- **metadata**: μια λίστα με επιπλέον στοιχεία για το endpoint, όπως «απαιτεί ο χρήστης να έχει κάνει σύνδεση στον λογαριασμό του» ή «δέχεται JSON».

Το `app.MapGet("/tasks/{id}", ...)` δημιουργεί ένα endpoint. Το ίδιο κάνει και κάθε άλλη κλήση `Map...`.

Το routing γίνεται σε δύο ξεχωριστά βήματα του pipeline:

1. Το **routing middleware**:
   1. κοιτά τη μέθοδο και το path του request
   2. τα συγκρίνει με το pattern κάθε endpoint
   3. καταγράφει το καλύτερο ταίριασμα στο `HttpContext`

   Το routing middleware δεν τρέχει κανένα endpoint.
2. Το **endpoint middleware**, κοντά στο τέλος του pipeline, τρέχει το `RequestDelegate` του endpoint που καταγράφηκε.

Ανάμεσα σε αυτά τα δύο βήματα, οποιοδήποτε middleware μπορεί να ρωτήσει ποιο endpoint επιλέχθηκε με το `context.GetEndpoint()` και να διαβάσει τα metadata του. Έτσι το authorization middleware ξέρει, πριν τρέξει το endpoint, αν αυτό το συγκεκριμένο endpoint απαιτεί ο χρήστης να έχει κάνει σύνδεση στον λογαριασμό του. Το CORS δουλεύει με τον ίδιο τρόπο.

### Τι προσθέτει για σένα το WebApplication {#what-webapplication-adds-for-you}

Δεν καταχώρισες μόνος σου κανένα από τα δύο βήματα του routing. Το `WebApplication` τα προσθέτει όταν κάνεις map τουλάχιστον ένα endpoint. Για ένα `Program.cs` με δύο κλήσεις `app.Use` και μερικές κλήσεις `Map...`, το pipeline που χτίζει είναι στην ουσία:

```csharp
app.UseRouting();    // added first: selects the endpoint
app.Use(/* your first middleware */);
app.Use(/* your second middleware */);
app.UseEndpoints();  // added last: runs the selected endpoint
```

Στο `Development`, βάζει επίσης τη **σελίδα εξαιρέσεων για developers** (developer exception page) μπροστά από όλα. Θα δεις αυτή τη σελίδα αργότερα. Αν καταχωρίσεις services για authentication ή authorization, προσθέτει τα middleware τους αμέσως μετά το routing.

Μπορείς να καλέσεις μόνος σου το `app.UseRouting()` για να μετακινήσεις το routing σε άλλο σημείο. Ένα middleware που μπαίνει πριν από αυτό βλέπει το `GetEndpoint()` να επιστρέφει `null`, επειδή δεν έχει επιλεγεί ακόμα τίποτα.

### Δες το routing να δουλεύει {#watch-routing-work}

Αντικατέστησε το `TaskBoard/Program.cs` με την αρχή της πραγματικής εφαρμογής. Πρώτα, τα δεδομένα των εργασιών. Πρόσθεσε ένα αρχείο `TaskStore.cs`:

```csharp
public record TaskItem(int Id, string Title, bool Done);

public record CreateTaskRequest(string Title);

public static class TaskStore
{
    public static readonly Dictionary<int, TaskItem> Tasks = new()
    {
        [1] = new TaskItem(1, "Read the DOM", false),
    };
}
```

Το record λέγεται `TaskItem` επειδή το `Task` σημαίνει ήδη κάτι στο .NET: τον τύπο που επιστρέφουν οι μέθοδοι `async`. Ένα static dictionary κρατά το παράδειγμα σύντομο. Δεν είναι όμως ασφαλές όταν δύο requests το αλλάζουν ταυτόχρονα, οπότε δες το ως demo όπου στέλνεις ένα request κάθε φορά.

Μετά το `Program.cs`, που ξεκινά με δύο middleware: ένα που χρονομετρά κάθε request και ένα που καταγράφει ποιο endpoint διάλεξε το routing:

```csharp
using System.Diagnostics;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

app.Use(async (context, next) =>
{
    var started = Stopwatch.GetTimestamp();
    await next(context);
    var elapsed = Stopwatch.GetElapsedTime(started);
    app.Logger.LogInformation(
        "{Method} {Path} -> {Status} in {Elapsed:F1} ms",
        context.Request.Method, context.Request.Path, context.Response.StatusCode, elapsed.TotalMilliseconds);
});

app.Use(async (context, next) =>
{
    var endpoint = context.GetEndpoint();
    app.Logger.LogInformation("Selected endpoint: {Endpoint}", endpoint?.DisplayName ?? "(none)");
    await next(context);
});
```

Το `app.Logger` γράφει στην κονσόλα. Τα strings μέσα σε άγκιστρα, όπως το `{Method}`, είναι placeholders που γεμίζουν από τα ορίσματα που ακολουθούν, με τη σειρά.

Μετά το endpoint για μία εργασία:

```csharp
app.MapGet("/tasks/{id}", (int id) =>
{
    app.Logger.LogInformation("Handler running for task {Id}", id);
    if (!TaskStore.Tasks.TryGetValue(id, out var task))
    {
        return Results.NotFound();
    }

    return Results.Ok(task);
});

app.Run();
```

Τρέξε την εφαρμογή και στείλε δύο requests, ένα σε πραγματικό path και ένα στο λάθος path:

```bash
curl http://localhost:5000/tasks/1
curl -i http://localhost:5000/task/1
```

Το πρώτο επιστρέφει την εργασία ως JSON. Το δεύτερο επιστρέφει `404` με άδειο body. Η κονσόλα δείχνει γιατί (οι γραμμές με την κατηγορία του log έχουν αφαιρεθεί):

```text
Selected endpoint: HTTP: GET /tasks/{id}
Handler running for task 1
GET /tasks/1 -> 200 in 0.6 ms
Selected endpoint: (none)
GET /task/1 -> 404 in 0.3 ms
```

Για το `/task/1`, το routing δεν βρήκε endpoint που να ταιριάζει, οπότε το endpoint middleware δεν είχε τίποτα να τρέξει και πέρασε παρακάτω το request. Το request έφτασε στο `404` στο τέλος του pipeline. Αυτό είναι το πρώτο μυστήριο της αρχής: ο handler σου δεν είχε καμία ευκαιρία, επειδή κανένα endpoint δεν ταίριαξε με το path.

## Πώς το MapGet κάνει μια lambda endpoint {#how-mapget-turns-a-lambda-into-an-endpoint}

Η lambda σου `(int id) => ...` δεν είναι `RequestDelegate`. Δέχεται ένα `int`, όχι ένα `HttpContext`. Γι' αυτό, όταν καλείς το `MapGet`, το ASP.NET Core παράγει ένα `RequestDelegate` γύρω της. Αυτή η παραγόμενη συνάρτηση κάνει τρία πράγματα σε κάθε request:

1. **Binding**: διαβάζει κάθε παράμετρο της lambda σου από το request και τη μετατρέπει στον σωστό τύπο.
2. Καλεί τη lambda σου.
3. Γράφει την τιμή που επιστρέφει η lambda σου στην απάντηση.

### Από πού έρχονται οι παράμετροι {#where-parameters-come-from}

Ο παραγόμενος κώδικας αποφασίζει από πού έρχεται κάθε παράμετρος κοιτώντας το όνομα και τον τύπο της, με αυτή τη σειρά:

1. Κερδίζει ένα ρητό attribute, όπως το `[FromQuery]`, το `[FromHeader]` ή το `[FromBody]`.
2. Το ASP.NET Core δίνει απευθείας τιμές σε παραμέτρους ορισμένων ειδικών τύπων. Για παράδειγμα, δίνει το τρέχον `HttpContext` σε μια παράμετρο τύπου `HttpContext` και το `RequestAborted` σε μια παράμετρο τύπου `CancellationToken`. Υπάρχουν και μερικοί ακόμα τέτοιοι τύποι.
3. Μια παράμετρος απλού τύπου, όπως `int`, `string` ή `Guid`, έρχεται από το route αν το όνομα της παραμέτρου ταιριάζει με ένα placeholder στο pattern, και αλλιώς από το query string.
4. Μια παράμετρος με τύπο καταχωρισμένο με το `builder.Services` έρχεται από τα services της εφαρμογής.
5. Οτιδήποτε άλλο έρχεται από το body του request, που διαβάζεται ως JSON.

Άρα το `int id` έρχεται από το route, επειδή το pattern έχει `{id}`. Αν το pattern ήταν `/tasks` και το request ήταν `/tasks?id=1`, η ίδια παράμετρος θα ερχόταν από το query string.

### Πώς οι τιμές επιστροφής γίνονται απαντήσεις {#how-return-values-become-responses}

| Η lambda σου επιστρέφει | Η απάντηση |
|---|---|
| ένα `string` | το string ως `text/plain`, status `200` |
| ένα `IResult`, όπως το `Results.NotFound()` | ό,τι γράφει αυτό το result· το `NotFound` γράφει `404` |
| οποιοδήποτε άλλο αντικείμενο | το αντικείμενο σειριοποιημένο ως JSON, status `200` |

Το `Results.Ok(task)` είναι ένα `IResult` που γράφει `200` με την εργασία ως JSON.

### Το binding αποτυγχάνει πριν τρέξει η lambda σου {#binding-fails-before-your-lambda-runs}

Τώρα το δεύτερο μυστήριο. Στείλε `abc` ως id:

```bash
curl -i http://localhost:5000/tasks/abc
```

Το route pattern `/tasks/{id}` ταιριάζει με οποιαδήποτε τιμή σε εκείνη τη θέση, οπότε το routing επιλέγει το endpoint. Μετά ο παραγόμενος κώδικας προσπαθεί να κάνει το `"abc"` ένα `int` και αποτυγχάνει, οπότε απαντά μόνος του `400`. Η lambda σου δεν τρέχει ποτέ:

```text
Selected endpoint: HTTP: GET /tasks/{id}
GET /tasks/abc -> 400 in 0.2 ms
```

Το τι βλέπει ο client εξαρτάται από το περιβάλλον. Στο `Production`, είναι ένα `400` με άδειο body. Στο `Development`, ο παραγόμενος κώδικας πετά αντί γι' αυτό ένα exception. Η σελίδα εξαιρέσεων για developers κάνει αυτό το exception ένα `400` που εξηγεί ακριβώς τι πήγε στραβά:

```text
Microsoft.AspNetCore.Http.BadHttpRequestException: Failed to bind parameter "int id" from "abc".
```

Αυτό το μήνυμα είναι ο πιο γρήγορος τρόπος να αναγνωρίσεις μια αποτυχία binding. (Τη συμπεριφορά την ελέγχει το `RouteHandlerOptions.ThrowOnBadRequest`, που έχει προεπιλογή `true` μόνο στο `Development`.)

### Ένας route constraint μεταφέρει την αποτυχία στο routing {#a-route-constraint-moves-the-failure-into-routing}

Μπορείς να κάνεις το ίδιο το route να ταιριάζει μόνο με ακέραιους, αν προσθέσεις έναν **route constraint**:

```csharp
app.MapGet("/tasks/{id:int}", (int id) => /* same as before */);
```

Τώρα το `/tasks/abc` δεν ταιριάζει καθόλου με το pattern. Το routing δεν επιλέγει κανένα endpoint. Το request καταλήγει στο τέλος του pipeline:

```text
Selected endpoint: (none)
GET /tasks/abc -> 404 in 0.2 ms
```

Ίδιο request, διαφορετικό status, επειδή το απέρριψε διαφορετικό βήμα. Οι constraints χρησιμεύουν για να διαλέγεις ανάμεσα σε routes. Ο έλεγχος της εισόδου είναι άλλη δουλειά. Η τεκμηρίωση της Microsoft για το routing συνιστά να μην τους χρησιμοποιείς για έλεγχο εισόδου. Εμφανίζονται εδώ επειδή αλλάζουν το ποιο βήμα απαντά. Χωρίς τον constraint, το `400` λέει «η είσοδός σου είναι λάθος», που συνήθως είναι αυτό που θέλεις.

### Ανάγνωση ενός JSON body {#reading-a-json-body}

Πρόσθεσε ένα endpoint που δημιουργεί μια εργασία. Η παράμετρός του είναι ένα record, που δεν είναι απλός τύπος, οπότε έρχεται από το body:

```csharp
app.MapPost("/tasks", (CreateTaskRequest request) =>
{
    var id = TaskStore.Tasks.Count + 1;
    var task = new TaskItem(id, request.Title, false);
    TaskStore.Tasks[id] = task;
    return Results.Created($"/tasks/{id}", task);
});
```

Στείλε του τρία bodies:

- ένα έγκυρο body
- ένα χαλασμένο body
- ένα body που δεν είναι JSON

```bash
curl -i -X POST -H 'Content-Type: application/json' -d '{"title":"Learn middleware"}' http://localhost:5000/tasks
curl -i -X POST -H 'Content-Type: application/json' -d '{"title":' http://localhost:5000/tasks
curl -i -X POST -H 'Content-Type: text/plain' -d 'Learn middleware' http://localhost:5000/tasks
```

Τα τρία requests παίρνουν αυτές τις απαντήσεις, με την ίδια σειρά:

- `201 Created`
- `400 Bad Request`
- `415 Unsupported Media Type`

Τα logs δείχνουν ότι τα δύο τελευταία απορρίφθηκαν σε διαφορετικά βήματα:

```text
Selected endpoint: HTTP: POST /tasks
POST /tasks -> 201 in 31.0 ms
Selected endpoint: HTTP: POST /tasks
POST /tasks -> 400 in 3.5 ms
Selected endpoint: 415 HTTP Unsupported Media Type
POST /tasks -> 415 in 0.1 ms
```

Το χαλασμένο JSON έφτασε μέχρι το endpoint. Το binding απέτυχε όσο το διάβαζε. Το request με `text/plain` δεν έφτασε τόσο μακριά. Όταν το `MapPost` είδε μια παράμετρο από το body, κατέγραψε στα metadata του endpoint ότι το endpoint δέχεται `application/json`. Το routing ελέγχει το `Content-Type` του request απέναντι σε αυτά τα metadata. Όταν κανένα endpoint δεν το δέχεται, το routing επιλέγει ένα μικρό ενσωματωμένο endpoint που η μόνη του δουλειά είναι να απαντά `415`.

## Και οι controllers είναι endpoints {#controllers-are-endpoints-too}

Αν έχεις ξαναδουλέψει με ASP.NET Core, μπορεί να ξέρεις καλύτερα τους controllers από το `MapGet`. Ένας **controller** είναι μια κλάση της οποίας οι public μέθοδοι, που λέγονται **actions**, χειρίζονται requests. Αυτό είναι το ίδιο `GET` ως controller, σε ένα αρχείο `TasksController.cs`:

```csharp
using Microsoft.AspNetCore.Mvc;

[ApiController]
[Route("mvc/tasks")]
public class TasksController : ControllerBase
{
    [HttpGet("{id}")]
    public ActionResult<TaskItem> Get(int id)
    {
        if (!TaskStore.Tasks.TryGetValue(id, out var task))
        {
            return NotFound();
        }

        return task;
    }
}
```

Χρησιμοποιεί το path `/mvc/tasks/{id}` επειδή δύο endpoints με την ίδια μέθοδο και το ίδιο pattern θα έκαναν το routing να αποτύχει με σφάλμα «ambiguous match». Καταχώρισε τους controllers στο `Program.cs`:

```csharp
builder.Services.AddControllers();   // before builder.Build()
// ...
app.MapControllers();                // with the other Map calls
```

Το `MapControllers` βρίσκει κάθε action και δημιουργεί ένα endpoint για το καθένα. Αυτά τα endpoints μπαίνουν στην ίδια λίστα που ψάχνει το routing. Μπορείς να δεις αυτή τη λίστα αν ζητήσεις το service `EndpointDataSource` αφού ξεκινήσει η εφαρμογή:

```csharp
app.Lifetime.ApplicationStarted.Register(() =>
{
    var endpoints = app.Services.GetRequiredService<EndpointDataSource>().Endpoints;
    foreach (var endpoint in endpoints)
    {
        app.Logger.LogInformation("Endpoint: {Endpoint}", endpoint.DisplayName);
    }
});
```

```text
Endpoint: HTTP: GET /tasks/{id}
Endpoint: HTTP: POST /tasks
Endpoint: TasksController.Get (TaskBoard)
```

Τα δύο είδη κάθονται το ένα δίπλα στο άλλο. Όλα όσα είδες νωρίτερα σε αυτό το άρθρο ισχύουν και για τα δύο:

- τα ίδια middleware τρέχουν πριν από αυτά
- το ίδιο routing τα επιλέγει
- το `GetEndpoint()` δουλεύει με τον ίδιο τρόπο

Η διαφορά είναι μέσα στο endpoint. Το `RequestDelegate` ενός endpoint για controller τρέχει τα δικά του βήματα του MVC. Αυτό:

- δημιουργεί τον controller
- κάνει binding τις παραμέτρους του action
- καλεί το action
- γράφει το αποτέλεσμα

Τα filters (επόμενη ενότητα) τρέχουν σε αρκετά σημεία γύρω από αυτά τα βήματα.

Το MVC κάνει binding τις παραμέτρους με δικούς του κανόνες. Το `[ApiController]` προσθέτει κάποια δική του συμπεριφορά. Για παράδειγμα, και το `/mvc/tasks/abc` αποτυγχάνει στο binding πριν τρέξει το action. Το `[ApiController]` όμως απαντά με ένα JSON body που περιγράφει το σφάλμα, σε κάθε περιβάλλον (συντομευμένο εδώ):

```json
{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.1",
  "title": "One or more validation errors occurred.",
  "status": 400,
  "errors": { "id": ["The value 'abc' is not valid."] }
}
```

## Τα filters τυλίγουν τον handler μέσα σε ένα endpoint {#filters-wrap-the-handler-inside-an-endpoint}

Πολλοί θεωρούν τα filters χαρακτηριστικό των controllers, ή άλλο όνομα για τα middleware. Και τα δύο είδη endpoint υποστηρίζουν filters. Τα filters διαφέρουν από τα middleware σε ένα σημαντικό σημείο.

Ένα **filter** τυλίγει τον handler σου με τον ίδιο τρόπο που ένα middleware τυλίγει το υπόλοιπο pipeline. Τρέχει κώδικα πριν και μετά την κλήση του `next`. Μπορεί να κάνει short-circuit αν δεν καλέσει το `next`. Η διαφορά είναι το πού τρέχει. Ένα filter τρέχει μέσα στο endpoint, μετά το routing και μετά το binding. Γι' αυτό βλέπει όσα δεν μπορεί να δει ένα middleware: τις παραμέτρους του handler σου ως αντικείμενα με τύπο, και την τιμή που επιστρέφει ο handler σου.

Πρόσθεσε ένα filter στο endpoint `POST /tasks`, βάζοντας το `AddEndpointFilter` στην αλυσίδα μετά το `MapPost`:

```csharp
app.MapPost("/tasks", (CreateTaskRequest request) => { /* same as before */ })
    .AddEndpointFilter(async (context, next) =>
    {
        var request = context.GetArgument<CreateTaskRequest>(0);
        app.Logger.LogInformation("Filter: creating task {Title}", request.Title);
        var result = await next(context);
        app.Logger.LogInformation("Filter: handler returned {Result}", result);
        return result;
    });
```

Το `GetArgument<CreateTaskRequest>(0)` διαβάζει την πρώτη παράμετρο του handler, που έχει ήδη γίνει binding από το JSON. Στείλε ξανά το έγκυρο και το χαλασμένο body:

```text
Selected endpoint: HTTP: POST /tasks
Filter: creating task Learn middleware
Filter: handler returned Microsoft.AspNetCore.Http.HttpResults.Created`1[TaskItem]
POST /tasks -> 201 in 31.0 ms
Selected endpoint: HTTP: POST /tasks
POST /tasks -> 400 in 3.5 ms
```

Τι να προσέξεις:

- Το filter διαβάζει ένα αντικείμενο `CreateTaskRequest`, όχι κείμενο JSON.
- Βλέπει το αποτέλεσμα του handler, ένα αντικείμενο `Created<TaskItem>`, πριν γραφτεί οτιδήποτε στην απάντηση.
- Για το χαλασμένο body, το filter δεν έτρεξε ποτέ. Το binding απέτυχε πρώτο, οπότε δεν υπήρχαν ορίσματα να του δώσει.
- Ισχύει μόνο για αυτό το endpoint. Για να εφαρμόσεις ένα filter σε πολλά endpoints μαζί, βάλε τα σε ένα route group με το `app.MapGroup("/tasks")` και κάλεσε το `AddEndpointFilter` στο group.

Πολλά filters σε ένα endpoint φωλιάζουν με τον ίδιο τρόπο όπως τα middleware: ο κώδικας του filter που προστέθηκε πρώτο τρέχει πρώτος πριν από το `next` και τελευταίος μετά το `next`.

Οι controllers έχουν το δικό τους, παλιότερο σύστημα filters, με αρκετά είδη filter. Το καθένα τρέχει σε διαφορετικό σημείο γύρω από το action:

```text
Authorization → Resource → (binding) → Action → the action runs → Exception → Result
```

- Τα filters **Authorization** αποφασίζουν αν το request μπορεί να συνεχίσει.
- Τα filters **Resource** τυλίγουν σχεδόν τα πάντα, μαζί και το binding.
- Τα filters **Action** τρέχουν αμέσως πριν και μετά το action. Μπορούν να δουν τα ορίσματά του.
- Τα filters **Exception** χειρίζονται τα exceptions που πετά το action ή το αποτέλεσμά του.
- Τα filters **Result** τρέχουν γύρω από το γράψιμο του αποτελέσματος του action στην απάντηση.

Τα endpoint filters δουλεύουν και στα actions των controllers: το `app.MapControllers().AddEndpointFilter(...)` εφαρμόζει ένα σε κάθε action.

### Middleware ή filter; {#middleware-or-filter}

| Χρησιμοποίησε | Όταν |
|---|---|
| Middleware | Η δουλειά αφορά κάθε request, όποιο endpoint κι αν το χειρίζεται:<ul><li>Καταγραφή των requests</li><li>CORS</li><li>Authentication</li><li>Χειρισμός σφαλμάτων</li></ul> |
| Ένα filter | Η δουλειά χρειάζεται τα ορίσματα του handler με τους τύπους τους ή το αποτέλεσμά του, ή αφορά μόνο κάποια endpoints |

Ειδικά για τον χειρισμό σφαλμάτων, η τεκμηρίωση της Microsoft συνιστά middleware αντί για filters, επειδή τα middleware πιάνουν και τα σφάλματα που πετιούνται πριν τρέξει οποιοδήποτε endpoint.

## Όταν κάτι πετά exception {#when-something-throws}

Πρόσθεσε ένα endpoint που αποτυγχάνει:

```csharp
app.MapGet("/crash", () =>
{
    throw new InvalidOperationException("Something broke");
});
```

Στο `Production`, το `curl -i http://localhost:5000/crash` παίρνει ένα `500` με άδειο body. Η κονσόλα δείχνει το exception:

```text
Selected endpoint: HTTP: GET /crash
fail: Microsoft.AspNetCore.Server.Kestrel[13]
      ... An unhandled exception was thrown by the application.
      System.InvalidOperationException: Something broke
```

Δύο πράγματα να προσέξεις. Πρώτον, τίποτα στον κώδικά σου δεν διάλεξε το `500`. Το exception πέρασε πίσω από κάθε middleware μέχρι τον server. Ο server έστειλε `500` επειδή δεν το χειρίστηκε κανείς. Δεύτερον, λείπει η γραμμή log του middleware χρονομέτρησης. Το exception βγήκε από το `await next(context)`, οπότε ο κώδικας μετά από εκείνη τη γραμμή δεν έτρεξε ποτέ. Ένα middleware που πρέπει να τρέξει κώδικα μετά το `await next(context)` ακόμα κι όταν κάτι αποτυγχάνει χρειάζεται ένα μπλοκ `try` και `finally`: την κλήση στο `try` και αυτόν τον κώδικα στο `finally`.

Στο `Development`, η σελίδα εξαιρέσεων για developers πιάνει πρώτη το exception και απαντά `500` με το μήνυμα του exception και το stack trace στο body. Αυτό είναι χρήσιμο στο μηχάνημά σου και επικίνδυνο στην παραγωγή, γι' αυτό υπάρχει μόνο στο `Development`.

### Όταν είναι πια αργά για να αλλάξει το status {#when-its-too-late-to-change-the-status}

Νωρίτερα διάβασες ότι μόλις ο server αρχίσει να στέλνει το body της απάντησης, το status code έχει ήδη σταλεί στον client. Έτσι φαίνεται αυτό. Αυτό το endpoint γράφει ένα μέρος της απάντησης και μετά αποτυγχάνει:

```csharp
app.MapGet("/started", async (HttpContext context) =>
{
    await context.Response.WriteAsync("partial");
    throw new InvalidOperationException("Too late");
});
```

```bash
curl -i http://localhost:5000/started
```

```text
HTTP/1.1 200 OK
Server: Kestrel
Transfer-Encoding: chunked

partial
```

Ο client πήρε `200 OK` και ένα μέρος του body. Ο server κατέγραψε ένα unhandled exception. Η γραμμή του status είχε ήδη σταλεί όταν συνέβη το exception, οπότε ο server μπορούσε μόνο να κόψει απότομα τη σύνδεση. Αυτός είναι ένας λόγος που οι handlers συνήθως χτίζουν πρώτα ολόκληρο το αποτέλεσμά τους και το γράφουν στο τέλος. Αυτό ακριβώς κάνει η επιστροφή ενός `IResult`.

<details>
<summary>Ολόκληρο το <code>Program.cs</code></summary>

```csharp
using System.Diagnostics;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddControllers();

var app = builder.Build();

app.Use(async (context, next) =>
{
    var started = Stopwatch.GetTimestamp();
    await next(context);
    var elapsed = Stopwatch.GetElapsedTime(started);
    app.Logger.LogInformation(
        "{Method} {Path} -> {Status} in {Elapsed:F1} ms",
        context.Request.Method, context.Request.Path, context.Response.StatusCode, elapsed.TotalMilliseconds);
});

app.Use(async (context, next) =>
{
    var endpoint = context.GetEndpoint();
    app.Logger.LogInformation("Selected endpoint: {Endpoint}", endpoint?.DisplayName ?? "(none)");
    await next(context);
});

app.MapGet("/tasks/{id}", (int id) =>
{
    app.Logger.LogInformation("Handler running for task {Id}", id);
    if (!TaskStore.Tasks.TryGetValue(id, out var task))
    {
        return Results.NotFound();
    }

    return Results.Ok(task);
});

app.MapPost("/tasks", (CreateTaskRequest request) =>
{
    var id = TaskStore.Tasks.Count + 1;
    var task = new TaskItem(id, request.Title, false);
    TaskStore.Tasks[id] = task;
    return Results.Created($"/tasks/{id}", task);
})
.AddEndpointFilter(async (context, next) =>
{
    var request = context.GetArgument<CreateTaskRequest>(0);
    app.Logger.LogInformation("Filter: creating task {Title}", request.Title);
    var result = await next(context);
    app.Logger.LogInformation("Filter: handler returned {Result}", result);
    return result;
});

app.MapGet("/started", async (HttpContext context) =>
{
    await context.Response.WriteAsync("partial");
    throw new InvalidOperationException("Too late");
});

app.MapGet("/crash", () =>
{
    throw new InvalidOperationException("Something broke");
});

app.MapControllers();

app.Lifetime.ApplicationStarted.Register(() =>
{
    var endpoints = app.Services.GetRequiredService<EndpointDataSource>().Endpoints;
    foreach (var endpoint in endpoints)
    {
        app.Logger.LogInformation("Endpoint: {Endpoint}", endpoint.DisplayName);
    }
});

app.Run();
```

</details>

## Ποιο βήμα απάντησε; {#which-step-answered}

Πίσω στην αρχή. Το `GET /task/1` πήρε `404` επειδή το routing δεν βρήκε endpoint, οπότε το request έφτασε μέχρι το τέλος του pipeline. Το `GET /tasks/abc` πήρε `400` επειδή το routing βρήκε όντως το endpoint, και το binding δεν κατάφερε να κάνει το `abc` ένα `int` πριν τρέξει ο handler σου. Κανένα από τα δύο δεν ήταν ο κώδικάς σου. Τώρα το καθένα έχει μια θέση στη διαδρομή του request.

Όταν μια απάντηση σε εκπλήσσει, βρες το βήμα που την έστειλε:

| Βλέπεις | Το βήμα που απάντησε | Πού να κοιτάξεις |
|---|---|---|
| Καμία απάντηση | Το δίκτυο, ή ο Kestrel δεν πήρε ποτέ το request | Τη διεύθυνση και τη θύρα· το [HTTP από το TCP ως το fetch](/dump/blog/http-from-tcp-to-fetch/) |
| `404`, και ο handler δεν έτρεξε ποτέ | Το routing δεν βρήκε endpoint που να ταιριάζει με το request | <ul><li>Το log `Selected endpoint`</li><li>Το route pattern</li><li>Τους constraints του route</li><li>Τη μέθοδο HTTP</li></ul> |
| `400`, και ο handler δεν έτρεξε ποτέ | Το binding | Τη σελίδα εξαιρέσεων για developers στο `Development`· τα ονόματα και τους τύπους των παραμέτρων |
| `415` | Το routing, επειδή το endpoint δεν δέχεται αυτό το `Content-Type` | Τον header `Content-Type` του request |
| `401` ή `403` | Το middleware του authentication ή του authorization | Τα διαπιστευτήρια του request και τις απαιτήσεις authorization του endpoint |
| `500` | Ένα exception που δεν το χειρίστηκε κανείς | Το log της κονσόλας· τη σελίδα εξαιρέσεων για developers |
| Ένα status από τον handler σου | Ο handler σου | Τον κώδικά σου, επιτέλους |

Μια γραμμή log από ένα middleware που τρέχει νωρίς στο pipeline και τυπώνει το endpoint που επιλέχθηκε, σαν αυτή του άρθρου, απαντά στα περισσότερα από αυτά με μια ματιά.

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Το middleware A καταχωρίζεται πρώτο και γράφει log πριν και μετά την κλήση του `next`. Το middleware B καταχωρίζεται δεύτερο και επιστρέφει χωρίς να καλέσει το `next`. Τι γράφει στο log το A;** Και τις δύο γραμμές. Το A τυλίγει το B, οπότε η σειρά είναι:

   1. Ο κώδικας του A τρέχει πριν από το B.
   2. Το B επιστρέφει.
   3. Ο κώδικας του A μετά το `next` τρέχει.

   Αν η σειρά ήταν ανάποδη, το A δεν θα έτρεχε καθόλου.
2. **Γιατί το `/tasks/abc` παίρνει `400` με το pattern `/tasks/{id}`, αλλά `404` με το `/tasks/{id:int}`;** Χωρίς τον constraint, το routing βρίσκει endpoint που ταιριάζει με το request, και το binding δεν καταφέρνει να μετατρέψει το `abc`. Με τον constraint, το routing δεν βρίσκει κανένα endpoint που να ταιριάζει, και το request φτάνει στο `404` στο τέλος του pipeline.
3. **Πώς μπορεί ένα middleware να ξέρει ποιο endpoint θα χειριστεί το request πριν τρέξει αυτό το endpoint;** Η επιλογή και η εκτέλεση είναι ξεχωριστά βήματα. Το routing middleware καταγράφει το endpoint που επιλέχθηκε στο `HttpContext`, και οποιοδήποτε middleware μετά από αυτό μπορεί να το διαβάσει με το `GetEndpoint()`.
4. **Ένας έλεγχος χρειάζεται το body του request αφού έχει γίνει parse και αφορά τρία endpoints. Middleware ή filter;** Filter, δεμένο στα τρία endpoints ή σε ένα route group που τα περιέχει. Ένα middleware τρέχει πριν από το binding, οπότε θα έπρεπε να διαβάσει και να κάνει parse το body μόνο του, και θα έτρεχε για κάθε request.

## Πηγές και προτάσεις για διάβασμα {#sources-and-further-reading}

- [Middleware του ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/middleware/?view=aspnetcore-10.0): τα `Use` και `Run`, το short-circuiting, τα middleware που προσθέτει το `WebApplication`, και η σειρά που συνιστάται.
- [Routing στο ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/routing?view=aspnetcore-10.0): επιλογή και εκτέλεση των endpoints, το `GetEndpoint`, τα metadata, και οι route constraints.
- [Parameter binding στα minimal APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/parameter-binding?view=aspnetcore-10.0): από πού έρχεται κάθε παράμετρος και τι γίνεται όταν το binding αποτυγχάνει.
- [Απαντήσεις στα minimal APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/responses?view=aspnetcore-10.0): πώς οι τιμές επιστροφής γίνονται απαντήσεις.
- [Filters στα minimal APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/min-api-filters?view=aspnetcore-10.0) και [filters στους controllers](https://learn.microsoft.com/en-us/aspnet/core/mvc/controllers/filters?view=aspnetcore-10.0).
- [Kestrel](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/servers/kestrel?view=aspnetcore-10.0): ο web server, και πότε να βάλεις έναν reverse proxy μπροστά του.
- [Το `ApplicationBuilder.Build` στον κώδικα του ASP.NET Core](https://github.com/dotnet/aspnetcore/blob/release/10.0/src/Http/Http/src/Builder/ApplicationBuilder.cs): ο βρόχος που χτίζει το pipeline.
