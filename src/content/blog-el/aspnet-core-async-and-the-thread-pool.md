---
title: "Αναμονή χωρίς μπλοκάρισμα: async, await και το thread pool στο ASP.NET Core"
description: "Γιατί ένα .Result μπορεί να καθυστερήσει κάθε endpoint του API σου: τι κάνουν τα threads όσο ο κώδικάς σου περιμένει, πώς το thread pool τρέχει τα requests, τι κάνει πραγματικά το await, και πώς ακυρώνεις τη δουλειά όταν φεύγει ο client."
pubDate: "2026-10-19T11:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - async
  - performance
audience:
  - backend
---

Το task board έχει ένα endpoint με μια σύνοψη. Ρωτά μια άλλη υπηρεσία για πόσες εργασίες έχει περάσει η προθεσμία, κάτι που παίρνει μισό δευτερόλεπτο. Κάποιος το έγραψε έτσι επειδή ο handler «δεν ήταν async»:

```csharp
app.MapGet("/tasks/summary", (SummaryClient summaries) =>
{
    var overdue = summaries.FetchOverdueCountAsync().Result;
    return $"{overdue} overdue tasks\n";
});
```

Όταν το δοκιμάζεις, δουλεύει κανονικά. Μετά 200 clients το καλούν ταυτόχρονα. Ο καθένας τους περιμένει πάνω από δύο δευτερόλεπτα αντί για μισό. Ακόμα χειρότερα, το `GET /tasks/1`, που δεν περιμένει τίποτα, παίρνει κι αυτό δύο δευτερόλεπτα. Στο μεταξύ ο server έχει ξεκινήσει 78 threads.

Αν αλλάξεις το `.Result` σε `await` και κάνεις τον handler `async`, οι αριθμοί αλλάζουν:

- και τα 200 requests τελειώνουν σε περίπου 0.58 δευτερόλεπτα
- το `/tasks/1` απαντά σε λίγα χιλιοστά του δευτερολέπτου
- ο server χρησιμοποιεί 17 threads

Λιγότερα threads εξυπηρέτησαν τα ίδια requests πάνω από τέσσερις φορές γρηγορότερα. Στο τέλος αυτού του άρθρου θα ξέρεις γιατί. Θα μπορείς επίσης να εντοπίζεις κώδικα που έχει το ίδιο πρόβλημα.

Θα χρειαστείς:

- εμπειρία στο να γράφεις `await something` σε C#. Αυτό το άρθρο εξηγεί τι συμβαίνει από κάτω, όχι τη σύνταξη.
- το [Από τα bytes στον handler σου](/dump/blog/aspnet-core-request-pipeline/) για το `HttpContext` και για το πώς συμπληρώνονται οι παράμετροι ενός handler
- το [Ποιος δημιουργεί τα services σου](/dump/blog/aspnet-core-dependency-injection/) για τα singletons που μοιράζονται ανάμεσα στα requests

Αν ξέρεις το event loop της JavaScript από το [Μηχανές και runtimes της JavaScript](/dump/blog/javascript-engines-and-runtimes/), θα δεις πού διαφέρει το .NET. Δεν χρειάζεσαι όμως εκείνο το άρθρο.

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Τι είναι ένα thread, και τι κοστίζει το μπλοκάρισμα](#what-a-thread-is-and-what-blocking-costs)
3. [Το thread pool](#the-thread-pool)
4. [Tasks και continuations](#tasks-and-continuations)
5. [Τι κάνει το await](#what-await-does)
6. [Ποιο thread συνεχίζει μετά το await](#which-thread-continues-after-await)
7. [Το μπλοκάρισμα σε async κώδικα αφήνει το pool χωρίς διαθέσιμα threads](#blocking-on-async-code-starves-the-pool)
8. [Το Task.Run δεν ελευθερώνει thread](#taskrun-doesnt-free-a-thread)
9. [Το async void μπορεί να ρίξει τον server](#async-void-can-crash-the-server)
10. [Πώς σταματάς τη δουλειά όταν φεύγει ο client](#stopping-work-when-the-client-leaves)
11. [Ανεξάρτητες αναμονές ταυτόχρονα](#running-independent-waits-at-the-same-time)
12. [Πίσω στην αργή σύνοψη](#back-to-the-slow-summary)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν το .NET 10 SDK (10.0.402, με ASP.NET Core 10.0.13) και το `curl`. Οι αριθμοί σε αυτό το άρθρο προέρχονται από ένα laptop με Linux και 16 λογικούς επεξεργαστές, που τρέχει τον server με `dotnet run` όπως παρακάτω. Οι δικοί σου αριθμοί θα είναι διαφορετικοί. Οι αναλογίες ανάμεσά τους όμως θα πρέπει να ισχύουν.

Αυτά είναι εκτός του θέματος αυτού του άρθρου:

- η εκτέλεση δουλειάς αφού σταλεί η απάντηση
- οι παράλληλοι υπολογισμοί με αριθμούς
- οι εφαρμογές desktop ή Blazor

Φτιάξε το API και δίπλα του ένα μικρό πρόγραμμα για load testing:

```bash
dotnet new web -o TaskBoard
dotnet new console -o LoadTest
```

Στο `TaskBoard`, ο client της σύνοψης παίζει τον ρόλο μιας κλήσης σε βάση δεδομένων ή σε άλλη υπηρεσία. Περιμένει μισό δευτερόλεπτο και επιστρέφει έναν αριθμό:

```csharp
public class SummaryClient
{
    public async Task<int> FetchOverdueCountAsync(CancellationToken cancellationToken = default)
    {
        await Task.Delay(500, cancellationToken);
        return 3;
    }
}
```

Το `TaskStore` είναι το singleton από το άρθρο για το dependency injection και κρατά μία εργασία. Το `GET /tasks/{id:int}` επιστρέφει μια εργασία όπως πριν. Καταχώρισε και τα δύο services:

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton<TaskStore>();
builder.Services.AddSingleton<SummaryClient>();

var app = builder.Build();
```

Για να βλέπεις τι κάνει ο server, πρόσθεσε έναν monitor που τυπώνει πόσα threads έχει το thread pool και πόση δουλειά περιμένει για ένα από αυτά. Οι επόμενες ενότητες εξηγούν και τους δύο αριθμούς. Ο monitor τυπώνει μόνο όταν κάτι αλλάζει:

```csharp
public static class PoolMonitor
{
    public static void Start()
    {
        var thread = new Thread(() =>
        {
            var lastThreads = -1;
            var lastQueued = -1L;
            while (true)
            {
                var threads = ThreadPool.ThreadCount;
                var queued = ThreadPool.PendingWorkItemCount;
                if (threads != lastThreads || queued != lastQueued)
                {
                    Console.WriteLine($"pool: {threads} threads, {queued} queued");
                    lastThreads = threads;
                    lastQueued = queued;
                }

                Thread.Sleep(500);
            }
        });
        thread.IsBackground = true;
        thread.Start();
    }
}
```

Κάλεσε το `PoolMonitor.Start();` αμέσως μετά το `builder.Build()`. Ο monitor φτιάχνει σκόπιμα δικό του thread, για έναν λόγο που θα δεις στην ενότητα για το thread pool.

Το `LoadTest` στέλνει πολλά requests ταυτόχρονα και αναφέρει πόσο χρόνο πήραν. Προαιρετικά, μετρά επίσης τον χρόνο ενός request σε ένα δεύτερο URL όσο τρέχει το φορτίο.

<details>
<summary>Ολόκληρο το <code>LoadTest/Program.cs</code></summary>

```csharp
using System.Diagnostics;

var url = args[0];
var count = int.Parse(args[1]);

using var client = new HttpClient();

var total = Stopwatch.StartNew();
var requests = new List<Task<double>>();
for (var i = 0; i < count; i++)
{
    requests.Add(TimeRequestAsync(client, url));
}

var probe = Task.FromResult(0.0);
if (args.Length > 2)
{
    probe = ProbeAfterAMomentAsync(client, args[2]);
}

var durations = await Task.WhenAll(requests);
total.Stop();
Array.Sort(durations);

Console.WriteLine($"{count} requests in {total.ElapsedMilliseconds} ms");
Console.WriteLine($"fastest {durations[0]:F0} ms, median {durations[count / 2]:F0} ms, slowest {durations[^1]:F0} ms");
if (args.Length > 2)
{
    Console.WriteLine($"{args[2]} during the load: {await probe:F0} ms");
}

static async Task<double> TimeRequestAsync(HttpClient client, string url)
{
    var timer = Stopwatch.StartNew();
    using var response = await client.GetAsync(url);
    response.EnsureSuccessStatusCode();
    return timer.Elapsed.TotalMilliseconds;
}

static async Task<double> ProbeAfterAMomentAsync(HttpClient client, string url)
{
    await Task.Delay(200);
    return await TimeRequestAsync(client, url);
}
```

</details>

Ξεκίνα το API με `dotnet run --urls http://localhost:5000` μέσα στο `TaskBoard`. Μετά στείλε φορτίο από το `LoadTest`:

```bash
dotnet run -- http://localhost:5000/tasks/summary 200 http://localhost:5000/tasks/1
```

Κάνε επανεκκίνηση του API πριν από κάθε μέτρηση. Το thread pool κρατά τα threads που δημιουργεί για περίπου 20 δευτερόλεπτα αφού πάψουν να χρειάζονται. Αν ξανατρέξεις τη μέτρηση στον ίδιο server, το pool μπορεί να έχει ακόμα διαθέσιμα τα επιπλέον threads της προηγούμενης μέτρησης. Γι' αυτό οι αριθμοί της δεύτερης μέτρησης σημαίνουν κάτι διαφορετικό.

## Τι είναι ένα thread, και τι κοστίζει το μπλοκάρισμα {#what-a-thread-is-and-what-blocking-costs}

Ένα **thread** είναι μια σειρά εντολών που εκτελεί ο επεξεργαστής. Κάθε thread έχει τη δική του στοίβα κλήσεων (call stack), που καταγράφει ποια μέθοδος κάλεσε ποια. Ένα πρόγραμμα μπορεί να έχει πολλά threads. Το λειτουργικό σύστημα μοιράζει τον επεξεργαστή ανάμεσά τους.

Ο πιο απλός τρόπος να περιμένεις στο .NET είναι το `Thread.Sleep`:

```csharp
app.MapGet("/tasks/summary", () =>
{
    Thread.Sleep(500);
    return "3 overdue tasks\n";
});
```

Για αυτά τα 500 χιλιοστά του δευτερολέπτου, το thread που τρέχει αυτόν τον handler δεν κάνει τίποτα άλλο. Δεν μπορεί να πάρει άλλο request, επειδή είναι ακόμα στη μέση αυτού. Αυτό σημαίνει **μπλοκάρισμα** (blocking): το thread είναι δεσμευμένο, περιμένει και δεν είναι διαθέσιμο.

Είναι δελεαστικό να σκεφτείς ότι ένα thread που περιμένει δεν κοστίζει τίποτα, αφού δεν χρησιμοποιεί τον επεξεργαστή. Για τον επεξεργαστή ισχύει. Ένας server όμως έχει περιορισμένο αριθμό threads έτοιμων να πάρουν νέα δουλειά. Κάθε μπλοκαρισμένο thread είναι ένα λιγότερο. Η επόμενη ενότητα δείχνει τι γίνεται όταν τελειώσουν.

Αν ξέρεις JavaScript, εδώ είναι το σημείο όπου διαφέρει το .NET. Η JavaScript δίνει στον κώδικά σου ένα main thread και δεν έχει τρόπο να το μπλοκάρει όσο περιμένει το δίκτυο, οπότε η αναμονή γίνεται πάντα με callbacks ή με `await`. Το .NET έχει πολλά threads, και ο κώδικας *μπορεί* να μπλοκάρει ένα. Γι' αυτό η επιλογή ανάμεσα στο μπλοκάρισμα και στο `await` είναι δική σου ευθύνη.

## Το thread pool {#the-thread-pool}

Η δημιουργία ενός thread είναι σχετικά ακριβή, οπότε το ASP.NET Core δεν φτιάχνει ένα για κάθε request. Δανείζεται threads από το **thread pool**: ένα σύνολο threads που κρατά το runtime του .NET και τα ξαναχρησιμοποιεί. Υπάρχει ένα pool ανά process. Μπορείς να ελέγξεις ότι ο κώδικας ενός request τρέχει σε ένα από αυτά με το `Thread.CurrentThread.IsThreadPoolThread`, που είναι `true` μέσα σε έναν handler.

Η δουλειά για το pool περιμένει σε μια ουρά. Κάθε κομμάτι δουλειάς, όπως «τρέξε τον κώδικα γι' αυτό το request», λέγεται **work item**. Κάθε φορά που ένα thread του pool είναι ελεύθερο, παίρνει το επόμενο work item από την ουρά και το τρέχει.

```mermaid
flowchart LR
    Q["Ουρά από work items"] --> T1["Thread του pool"]
    Q --> T2["Thread του pool"]
    Q --> T3["Thread του pool"]
```

Το pool αποφασίζει πόσα threads θα έχει. Δημιουργεί threads αμέσως μέχρι ένα ελάχιστο, που από προεπιλογή είναι ο αριθμός των λογικών επεξεργαστών: 16 στο μηχάνημα που χρησιμοποιήθηκε εδώ. Πέρα από αυτό, προσθέτει threads αργά και σκόπιμα. Πάρα πολλά threads σπαταλούν μνήμη και χρόνο στην εναλλαγή ανάμεσά τους. Γι' αυτό το pool προσθέτει ένα μόνο όταν κάποια δουλειά έχει κολλήσει στην ουρά για λίγη ώρα. Το pool προσαρμόζεται συνεχώς στον αριθμό threads που βγάζει την περισσότερη δουλειά.

Τώρα τρέξε την εκδοχή με `Thread.Sleep` με 200 requests:

```text
200 requests in 6060 ms
fastest 1051 ms, median 5556 ms, slowest 6048 ms
http://localhost:5000/tasks/1 during the load: 5356 ms
```

Και ο monitor:

```text
pool: 16 threads, 24 queued
pool: 17 threads, 20 queued
pool: 17 threads, 152 queued
pool: 17 threads, 148 queued
pool: 17 threads, 134 queued
pool: 17 threads, 117 queued
pool: 17 threads, 100 queued
...
pool: 17 threads, 0 queued
```

Τι να προσέξεις:

- Το pool έμεινε σε περίπου 17 threads. Κάθε μισό δευτερόλεπτο, καθένα από αυτά τα 17 threads τελείωνε ένα request. Η ουρά μίκραινε κατά περίπου 17.
- 200 requests με 17 ανά μισό δευτερόλεπτο κάνουν περίπου 6 δευτερόλεπτα, όσο πήραν τα requests.
- Το `/tasks/1` πήρε 5.4 δευτερόλεπτα, παρόλο που δεν περιμένει τίποτα. Το work item του καθόταν στην ίδια ουρά πίσω από τα requests που κοιμόντουσαν.

Αυτό λέγεται **thread pool starvation**: η δουλειά περιμένει στην ουρά επειδή κάθε thread του pool είναι απασχολημένο. Εδώ τα threads είναι απασχολημένα χωρίς να κάνουν τίποτα άλλο από το να περιμένουν. Το starvation είναι επίσης ο λόγος που το `PoolMonitor` χρησιμοποιεί δικό του thread αντί για thread του pool. Μέσα στο pool, ο monitor θα είχε κολλήσει κι αυτός στην ουρά.

Το `ThreadPool.SetMinThreads` μπορεί να ανεβάσει το ελάχιστο. Θα το βρεις να προτείνεται ως λύση. Η τεκμηρίωση της Microsoft προειδοποιεί ότι η αύξησή του μπορεί να χειροτερέψει την απόδοση. Η αύξησή του επίσης δεν διορθώνει την αιτία. Τα threads είναι ακόμα μπλοκαρισμένα. Απλώς έχεις περισσότερα.

## Tasks και continuations {#tasks-and-continuations}

Η λύση για το μπλοκάρισμα είναι να μην κρατάς ένα thread όσο περιμένεις. Γι' αυτό ο κώδικας χρειάζεται έναν τρόπο να πει «τρέξε το υπόλοιπο αργότερα, όταν τελειώσει η αναμονή». Στο .NET, γι' αυτό υπάρχει το `Task`.

Ένα **`Task`** είναι ένα αντικείμενο που αναπαριστά δουλειά που τελειώνει αργότερα. Καταγράφει αν η δουλειά:

- τρέχει ακόμα
- ολοκληρώθηκε
- απέτυχε
- ακυρώθηκε

Ένα `Task<int>` κρατά επίσης το αποτέλεσμα `int` μόλις υπάρξει. Και κάθε task κρατά μια λίστα με κώδικα που θα τρέξει όταν τελειώσει.

Το `Task.Delay(500)` επιστρέφει ένα task που ολοκληρώνεται μετά από μισό δευτερόλεπτο. Δεν χρησιμοποιεί thread για να περιμένει. Ρυθμίζει έναν timer. Όταν λήξει ο χρόνος του timer, το task σημειώνεται ως ολοκληρωμένο. Πολλοί φαντάζονται ένα task ως thread. Τα περισσότερα tasks που αναπαριστούν αναμονή όμως, για έναν timer, το δίκτυο ή έναν δίσκο, δεν χρησιμοποιούν καθόλου thread όσο περιμένουν.

Ο κώδικας που τρέχει όταν τελειώνει ένα task λέγεται **continuation**. Μπορείς να προσθέσεις ένα με το χέρι με το `ContinueWith`. Αυτό κάνει το παρακάτω console πρόγραμμα. Τυπώνει επίσης σε ποιο thread τρέχει κάθε κομμάτι:

```csharp
Console.WriteLine($"main starts on thread {Environment.CurrentManagedThreadId}");

var byHand = FetchOverdueCountByHand();
Console.WriteLine($"FetchOverdueCountByHand returned; completed: {byHand.IsCompleted}");
Console.WriteLine($"result: {await byHand}");

static Task<int> FetchOverdueCountByHand()
{
    Console.WriteLine($"by hand: starts on thread {Environment.CurrentManagedThreadId}");
    var delay = Task.Delay(500);
    return delay.ContinueWith(_ =>
    {
        Console.WriteLine($"by hand: continues on thread {Environment.CurrentManagedThreadId}");
        return 3;
    });
}
```

```text
main starts on thread 1
by hand: starts on thread 1
FetchOverdueCountByHand returned; completed: False
by hand: continues on thread 7
result: 3
```

Τι να προσέξεις:

- Το `FetchOverdueCountByHand` επέστρεψε αμέσως, με ένα task που δεν είχε ολοκληρωθεί ακόμα. Το thread 1 δεν δεσμεύτηκε για το μισό δευτερόλεπτο.
- Το continuation έτρεξε αργότερα σε διαφορετικό thread, το thread 7 του pool, όταν έληξε ο χρόνος του timer.
- Το ίδιο το `ContinueWith` επιστρέφει ένα task, που ολοκληρώνεται με `3` μόλις τρέξει το continuation.

Αυτό είναι όλο το κόλπο. Δουλεύει. Αν όμως γράφεις κάθε αναμονή έτσι, ο κώδικας ξεφεύγει γρήγορα:

- για κάθε νέα αναμονή γράφεις ένα callback μέσα στο προηγούμενο
- οι βρόχοι γίνονται αναδρομή
- τα σφάλματα πρέπει να περνούν παρακάτω με το χέρι

## Τι κάνει το await {#what-await-does}

Με το `await`, ο compiler γράφει αυτά τα continuations για σένα. Αυτή είναι η ίδια μέθοδος με `await`:

```csharp
static async Task<int> FetchOverdueCountAsync()
{
    Console.WriteLine($"with await: starts on thread {Environment.CurrentManagedThreadId}");
    await Task.Delay(500);
    Console.WriteLine($"with await: continues on thread {Environment.CurrentManagedThreadId}");
    return 3;
}
```

```text
main starts on thread 1
with await: starts on thread 1
FetchOverdueCountAsync returned; completed: False
with await: continues on thread 5
result: 3
```

Η μορφή είναι ίδια. Η μέθοδος επιστρέφει νωρίς με ένα task που δεν έχει τελειώσει. Το υπόλοιπο της μεθόδου τρέχει αργότερα σε ένα thread του pool. Βήμα προς βήμα, μια μέθοδος `async` κάνει αυτά:

1. Τρέχει κανονικά, στο thread του καλούντος, μέχρι να φτάσει σε ένα `await` πάνω σε ένα task που δεν έχει τελειώσει ακόμα.
2. Επιστρέφει στον κώδικα που την κάλεσε ένα `Task` που δεν έχει ολοκληρωθεί ακόμα. Ο καλών μπορεί να συνεχίσει, ή να κάνει κι αυτός `await` σε αυτό το task.
3. Καταχωρεί το υπόλοιπο της μεθόδου ως continuation του task στο οποίο κάνει `await`.
4. Όταν τελειώσει το task στο οποίο κάνει `await`, ένα thread του pool τρέχει το υπόλοιπο της μεθόδου, από το σημείο αμέσως μετά το `await`.
5. Όταν η μέθοδος φτάσει στο `return`, το δικό της task ολοκληρώνεται με αυτή την τιμή. Αν αντί γι' αυτό κάνει `throw` ένα exception, το task της αποτυγχάνει με αυτό το exception. Όποιος κάνει `await` στο task παίρνει το exception.

Αν το task στο οποίο κάνει `await` έχει ήδη τελειώσει όταν η μέθοδος φτάσει στο `await`, δεν υπάρχει παύση: η μέθοδος απλώς συνεχίζει.

Για να γίνει δυνατό το βήμα 3, ο compiler μετατρέπει τη μέθοδο σε ένα μικρό αντικείμενο που θυμάται πού είχε μείνει, και που λέγεται **state machine**. Δεν το γράφεις ποτέ μόνος σου. Αν δεις όμως μια απλοποιημένη εκδοχή, ο μηχανισμός γίνεται συγκεκριμένος.

<details>
<summary>Μια απλοποιημένη, γραμμένη με το χέρι εκδοχή αυτού που παράγει ο compiler</summary>

```csharp
using System.Runtime.CompilerServices;

public class FetchOverdueCountStateMachine
{
    private int state;
    private TaskAwaiter delayAwaiter;
    private readonly TaskCompletionSource<int> completion = new();

    public Task<int> Start()
    {
        MoveNext();
        return completion.Task;
    }

    private void MoveNext()
    {
        if (state == 0)
        {
            Console.WriteLine($"state machine: starts on thread {Environment.CurrentManagedThreadId}");
            delayAwaiter = Task.Delay(500).GetAwaiter();
            if (!delayAwaiter.IsCompleted)
            {
                state = 1;
                delayAwaiter.OnCompleted(MoveNext);
                return;
            }
        }

        delayAwaiter.GetResult();
        Console.WriteLine($"state machine: continues on thread {Environment.CurrentManagedThreadId}");
        completion.SetResult(3);
    }
}
```

Το `state` καταγράφει πόσο προχώρησε η μέθοδος. Η πρώτη κλήση του `MoveNext`:

1. τρέχει μέχρι την αναμονή
2. καταχωρεί το ίδιο το `MoveNext` ως continuation
3. επιστρέφει

Όταν τελειώσει η καθυστέρηση, το `MoveNext` τρέχει ξανά. Βλέπει `state == 1` και συνεχίζει μετά την αναμονή. Ο πραγματικός κώδικας που παράγεται έχει την ίδια μορφή, συν χειρισμό exceptions και μερικές βελτιστοποιήσεις.

</details>

Δύο συνηθισμένες πεποιθήσεις δεν αντέχουν σε αυτό:

- **«Το `await` δημιουργεί νέο thread.»** Δεν δημιουργεί. Όταν το task στο οποίο κάνει `await` δεν έχει τελειώσει ακόμα, η μέθοδος επιστρέφει στο `await`. Το υπόλοιπο της μεθόδου τρέχει αργότερα σε όποιο thread του pool είναι ελεύθερο.
- **«Το `async` κάνει τον κώδικα γρηγορότερο, ή τον τρέχει παράλληλα.»** Δεν το κάνει. Η λέξη-κλειδί `async` απλώς επιτρέπει στη μέθοδο να χρησιμοποιεί `await` και βάζει το αποτέλεσμά της μέσα σε ένα task. Μια μέθοδος `async` χωρίς κανένα `await` τρέχει ολόκληρη στο thread του καλούντος. Ο compiler σε προειδοποιεί για μια τέτοια μέθοδο. Αυτό που σου δίνει το `async` είναι αναμονή χωρίς να κρατάς thread.

## Ποιο thread συνεχίζει μετά το await {#which-thread-continues-after-await}

Πρόσθεσε ένα endpoint που καταγράφει το thread του πριν και μετά από ένα `await`:

```csharp
app.MapGet("/where", async () =>
{
    var before = Environment.CurrentManagedThreadId;
    await Task.Delay(100);
    var after = Environment.CurrentManagedThreadId;
    var hasContext = SynchronizationContext.Current is not null;
    return $"before {before}, after {after}, pool thread: {Thread.CurrentThread.IsThreadPoolThread}, synchronization context: {hasContext}\n";
});
```

Ένα request μόνο του:

```text
before 10, after 10, pool thread: True, synchronization context: False
```

Τριάντα ταυτόχρονα:

```text
before 12, after 9, pool thread: True, synchronization context: False
before 9, after 12, pool thread: True, synchronization context: False
before 12, after 7, pool thread: True, synchronization context: False
before 7, after 7, pool thread: True, synchronization context: False
...
```

Ένα request μπορεί να ξεκινήσει σε ένα thread και να τελειώσει σε άλλο. Μετά από ένα `await`, το υπόλοιπο του handler τρέχει σε όποιο thread του pool είναι ελεύθερο, μερικές φορές στο ίδιο, συχνά όχι. Γι' αυτό το άρθρο για το dependency injection έλεγε ότι ένα scoped service ανήκει στο request, όχι σε ένα thread.

Μετράει και εκείνο το `synchronization context: False`. Ένα **synchronization context** είναι ένας τρόπος να στέλνονται τα continuations πίσω σε ένα συγκεκριμένο σημείο, όπως στο μοναδικό thread που επιτρέπεται να ενημερώνει το παράθυρο μιας εφαρμογής desktop. Οι εφαρμογές desktop έχουν ένα. Το ίδιο είχε και το παλιότερο ASP.NET στο .NET Framework. Το ASP.NET Core δεν έχει. Από αυτό προκύπτουν τρία πράγματα:

- **Μην εξαρτάσαι από την ταυτότητα του thread.** Οτιδήποτε αποθηκεύεται ανά thread, όπως τα πεδία με `[ThreadStatic]`, μπορεί να αλλάξει χωρίς να το καταλάβεις μετά από ένα `await`.
- **Το `ConfigureAwait(false)` δεν αλλάζει τίποτα στον κώδικα της εφαρμογής σου.** Λέει σε ένα `await` να μη γυρίσει στο synchronization context. Στο ASP.NET Core δεν υπάρχει τέτοιο. Οι βιβλιοθήκες το χρησιμοποιούν επειδή μπορεί να τρέξουν και μέσα σε μια εφαρμογή desktop.
- **Το διάσημο deadlock του `.Result` δεν συμβαίνει εδώ.** Σε εφαρμογές με synchronization context, το μπλοκάρισμα σε ένα task μπορεί να προκαλέσει κανονικό deadlock. Στο ASP.NET Core παίρνεις κάτι πιο αθόρυβο: το thread pool starvation της αρχής.

Διαφορετικά requests τρέχουν ακόμα ταυτόχρονα, σε διαφορετικά threads. Γι' αυτό η κατάσταση ενός singleton χρειάζεται ακόμα προστασία, όπως κάνει το `TaskStore` με το `lock` του. Ένας κανόνας ακόμα: δεν μπορείς να κάνεις `await` μέσα σε ένα block `lock`. Ο compiler το απορρίπτει με `CS1996: Cannot await in the body of a lock statement`, επειδή ένα lock ανήκει σε ένα thread, και ο κώδικας μετά από ένα `await` μπορεί να τρέξει σε άλλο. Η οδηγία της Microsoft είναι να αποφεύγεις τα locks σε διαδρομές κώδικα με πολλή κίνηση. Ένα σύντομο lock γύρω από μια λίστα στη μνήμη, χωρίς αναμονή μέσα του, είναι εντάξει.

## Το μπλοκάρισμα σε async κώδικα αφήνει το pool χωρίς διαθέσιμα threads {#blocking-on-async-code-starves-the-pool}

Πίσω στην αρχή. Μια συνηθισμένη πεποίθηση είναι ότι το `.Result` είναι εντάξει όσο η κλήση είναι γρήγορη. Αυτό είναι που κάνει υπό φορτίο.

Τρεις τρόποι αναμονής κάνουν το ίδιο στο thread που καλεί:

- `.Result`
- `.Wait()`
- `.GetAwaiter().GetResult()`

Ο καθένας μπλοκάρει το thread που καλεί μέχρι να τελειώσει το task. Η μόνη διαφορά είναι πώς βγαίνουν τα exceptions. Το `.Result` και το `.Wait()` τα βάζουν μέσα σε ένα `AggregateException`. Το `GetResult()` όχι.

Κάθε γραμμή σε αυτόν τον πίνακα είναι τα ίδια 200 requests σε έναν server που μόλις ξεκίνησε, με τον χρόνο του `/tasks/1` μετρημένο κατά τη διάρκεια του φορτίου:

| Το `/tasks/summary` περιμένει με | Τα 200 requests πήραν | Μέγιστος αριθμός threads στο pool | Το `/tasks/1` κατά τη διάρκεια του φορτίου |
|---|---|---|---|
| `await` | 0.58 s | 17 | 5 ms |
| `.Result` | 2.7 έως 2.8 s | 76 έως 78 | 2.0 έως 2.1 s |
| `.GetAwaiter().GetResult()` | 2.8 s | 77 έως 78 | 2.0 έως 2.1 s |
| `Thread.Sleep` | 6.1 s | 17 | 5.4 s |

Ο monitor δείχνει πόσο διαφορετικά συμπεριφέρεται το `.Result` από το `Thread.Sleep`:

```text
pool: 40 threads, 9 queued
pool: 54 threads, 158 queued
pool: 64 threads, 118 queued
pool: 70 threads, 82 queued
pool: 76 threads, 0 queued
```

Συμβαίνουν δύο πράγματα:

- **Το pool μεγαλώνει πολύ γρηγορότερα.** Το runtime αντιλαμβάνεται τα threads που είναι μπλοκαρισμένα περιμένοντας ένα task. Για αυτά προσθέτει threads γρηγορότερα από ό,τι για το `Thread.Sleep`. Γι' αυτό το `.Result` τελείωσε σε λιγότερο από 3 δευτερόλεπτα αντί για 6.
- **Το μπλοκάρισμα κάνει την ίδια την αναμονή πιο αργή.** Το task που περιμένει το `.Result` έρχεται από το `FetchOverdueCountAsync`. Το υπόλοιπο εκείνης της μεθόδου, το κομμάτι μετά το δικό της `await`, πρέπει να τρέξει σε ένα thread του pool πριν μπορέσει να ολοκληρωθεί το task. Με κάθε thread του pool μπλοκαρισμένο σε ένα `.Result`, αυτά τα continuations κάθονται κι αυτά στην ουρά. Ακόμα και το πιο γρήγορο request πήρε πάνω από 2 δευτερόλεπτα για μια αναμονή μισού δευτερολέπτου.

Η λύση είναι να κάνεις `await`. Αυτό αλλάζει τις υπογραφές των μεθόδων από πάνω. Μια μέθοδος που κάνει `await` πρέπει να είναι `async` και να επιστρέφει `Task`, οπότε ο καλών της πρέπει να κάνει `await` σε αυτήν, και ούτω καθεξής μέχρι τον handler. Αυτό λέγεται **async all the way down**:

```csharp
app.MapGet("/tasks/summary", async (SummaryClient summaries) =>
{
    var overdue = await summaries.FetchOverdueCountAsync();
    return $"{overdue} overdue tasks\n";
});
```

Στο ASP.NET Core, η κορυφή αυτής της αλυσίδας είναι πάντα έτοιμη: ένας handler μπορεί να επιστρέψει `Task`, και το framework κάνει `await` σε αυτό. Δεν υπάρχει σημείο στον κώδικα ενός request όπου χρειάζεται μπλοκάρισμα.

## Το Task.Run δεν ελευθερώνει thread {#taskrun-doesnt-free-a-thread}

Μια συνηθισμένη αντίδραση στο «μην μπλοκάρεις» είναι να βάλεις την κλήση που μπλοκάρει μέσα σε ένα `Task.Run`, που βάζει στην ουρά ένα κομμάτι κώδικα για να τρέξει σε ένα thread του pool, και να κάνεις `await` σε αυτό:

```csharp
app.MapGet("/tasks/summary", async () =>
{
    await Task.Run(() => Thread.Sleep(500));
    return "3 overdue tasks\n";
});
```

```text
200 requests in 6562 ms
fastest 1054 ms, median 6052 ms, slowest 6551 ms
http://localhost:5000/tasks/1 during the load: 5852 ms
```

Δεν είναι καλύτερο από το απλό `Thread.Sleep`, και είναι λίγο χειρότερο. Το thread του handler ελευθερώνεται. Το `Task.Run` όμως δίνει την αναμονή σε ένα άλλο thread του pool, που μπλοκάρεται στη θέση του. Για κάθε request που περιμένει, κάποιο thread από το ίδιο pool είναι ακόμα δεσμευμένο.

Βοηθά να ξεχωρίζεις δύο είδη δουλειάς:

- Η δουλειά **I/O-bound** περιμένει κάτι έξω από το πρόγραμμά σου: το δίκτυο, μια βάση δεδομένων, έναν δίσκο, έναν timer. Το σωστό εργαλείο είναι ένα `async` API που επιστρέφει task, ώστε να μην περιμένει κανένα thread.
- Η δουλειά **CPU-bound** κρατά τον επεξεργαστή απασχολημένο με υπολογισμούς, όπως το hashing ή η αλλαγή μεγέθους μιας εικόνας. Χρειάζεται ένα thread για όλη της τη διάρκεια, ό,τι κι αν κάνεις.

Για δουλειά CPU-bound μέσα σε ένα request, το `Task.Run` δεν βοηθά ούτε εκεί. Ένα endpoint που ξοδεύει περίπου 30 ms σε hashing, και καλείται 200 φορές ταυτόχρονα:

| Ο handler | Τα 200 requests πήραν |
|---|---|
| Καλεί απευθείας τον κώδικα του hashing | 2.24 έως 2.25 s |
| Κάνει `await` σε ένα `Task.Run` γύρω από αυτόν | 2.08 έως 2.23 s |

Η ίδια δουλειά χρειάζεται τους ίδιους επεξεργαστές. Το `Task.Run` απλώς τη μεταφέρει από ένα thread του pool σε ένα άλλο. Οι βέλτιστες πρακτικές της Microsoft για το ASP.NET Core λένε να μην καλείς το `Task.Run` για να κάνεις αμέσως `await` σε αυτό.

Θα βρεις αλλού τη συμβουλή να βάζεις τη δουλειά CPU-bound σε `Task.Run`. Αυτή η συμβουλή είναι για εφαρμογές desktop, όπου ένα ειδικό thread σχεδιάζει το παράθυρο. Όσο αυτό το thread μένει ελεύθερο, η εφαρμογή ανταποκρίνεται. Ένας server δεν έχει τέτοιο thread: ο κώδικας των requests τρέχει ήδη στο pool.

## Το async void μπορεί να ρίξει τον server {#async-void-can-crash-the-server}

Το `TaskStore` αποκτά μία μέθοδο ακόμα, την `Complete(id)`, που σημειώνει μια εργασία ως ολοκληρωμένη και επιστρέφει `false` αν δεν υπάρχει τέτοια εργασία. Αφού ολοκληρώσει μια εργασία, το board ειδοποιεί όποιον την παρακολουθεί. Κάποιος έγραψε την ειδοποίηση ως fire and forget, ώστε η απάντηση να μην την περιμένει:

```csharp
app.MapPost("/tasks/{id:int}/complete", (int id, TaskStore store) =>
{
    if (!store.Complete(id))
    {
        return Results.NotFound();
    }

    NotifyWatchers(id);
    return Results.Ok();
});

static async void NotifyWatchers(int id)
{
    await Task.Delay(100);
    throw new InvalidOperationException($"The watcher service is down, so nobody heard about task {id}.");
}
```

Η πεποίθηση πίσω από αυτό είναι ότι το `async void` είναι καλός τρόπος για fire and forget. Αυτό γίνεται όταν αποτυγχάνει η υπηρεσία των παρατηρητών:

```bash
curl -i -X POST http://localhost:5000/tasks/1/complete
curl -i http://localhost:5000/tasks/1
```

Το πρώτο request παίρνει `200 OK`. Μετά η κονσόλα του server δείχνει:

```text
Unhandled exception. System.InvalidOperationException: The watcher service is down, so nobody heard about task 1.
```

και το process τερματίζει. Το δεύτερο `curl` δεν μπορεί να συνδεθεί: ολόκληρο το API έχει πέσει.

Μια μέθοδος `async void` δεν έχει task για να κρατήσει το exception της. Γι' αυτό, όταν ο κώδικας μετά το `await` κάνει `throw` ένα exception, το exception εγείρεται απευθείας στο thread του pool που έτρεχε τον κώδικα. Εκεί δεν υπάρχει κώδικας από πάνω που να το πιάσει. Ένα exception χωρίς χειρισμό σε ένα thread του pool τερματίζει το process.

Αν αντί γι' αυτό αγνοήσεις το task που επιστρέφεται, γράφοντας `_ = NotifyWatchersAsync(id);` με το `NotifyWatchersAsync` να επιστρέφει `Task`, ο server δεν πέφτει. Το exception όμως δεν πάει πουθενά:

- καμία γραμμή στο log
- κανένα σφάλμα
- η ειδοποίηση απλώς δεν γίνεται ποτέ, χωρίς να το μάθει κανείς

Η δουλειά μπορεί επίσης να τρέχει ακόμα αφού έχει τελειώσει το request και έχουν γίνει dispose τα scoped services του.

Η λύση είναι να επιστρέφεις `Task` και να κάνεις `await` σε αυτό:

```csharp
app.MapPost("/tasks/{id:int}/complete", async (int id, TaskStore store) =>
{
    if (!store.Complete(id))
    {
        return Results.NotFound();
    }

    await NotifyWatchersAsync(id);
    return Results.Ok();
});

static async Task NotifyWatchersAsync(int id)
{
    await Task.Delay(100);
    throw new InvalidOperationException($"The watcher service is down, so nobody heard about task {id}.");
}
```

Τώρα η αποτυχία φτάνει στο request:

- ο client παίρνει `500 Internal Server Error`
- το exception καταγράφεται στο log
- ο server συνεχίζει να τρέχει

Το αν μια αποτυχημένη ειδοποίηση πρέπει να κάνει το request να αποτύχει είναι ξεχωριστή απόφαση. Τουλάχιστον τώρα η αποτυχία φαίνεται. Ο server επίσης την αντέχει.

Το `async void` υπάρχει για τους event handlers στις εφαρμογές desktop, που η υπογραφή τους πρέπει να επιστρέφει `void`. Σε ένα web API δεν υπάρχει λόγος να το γράψεις. Ένα `async` lambda που περνάς στο `MapPost` είναι εντάξει: επιστρέφει `Task`, και το ASP.NET Core κάνει `await` σε αυτό.

## Πώς σταματάς τη δουλειά όταν φεύγει ο client {#stopping-work-when-the-client-leaves}

Μερικά requests παίρνουν πολύ χρόνο. Αν ο client σταματήσει να περιμένει, επειδή έκλεισε η καρτέλα του browser ή έληξε ένα timeout, ο server μπορεί να διακόψει κι αυτός τη δουλειά για εκείνο το request. Αυτό δουλεύει μόνο αν ο κώδικας λάβει το σήμα ακύρωσης.

Ένα **`CancellationToken`** είναι ένα μικρό αντικείμενο που περνάς προς τα κάτω μέσα από τις κλήσεις μεθόδων και που αναφέρει πότε πρέπει να σταματήσει η δουλειά. Η ακύρωση είναι συνεργατική: τίποτα δεν διακόπτεται απ' έξω. Ο κώδικας σταματά μόνο στα σημεία όπου ελέγχει το token ή το περνά σε κάτι που το ελέγχει.

Το ASP.NET Core δίνει στον handler ένα τέτοιο token αυτόματα. Μια παράμετρος handler τύπου `CancellationToken` παίρνει το `HttpContext.RequestAborted`, που ενεργοποιείται όταν ο client αποσυνδεθεί. Αυτή είναι μια αργή αναφορά που παίρνει δέκα δευτερόλεπτα και περνά το token σε κάθε αναμονή:

```csharp
app.MapGet("/tasks/report", async (CancellationToken cancellationToken) =>
{
    try
    {
        for (var step = 1; step <= 10; step++)
        {
            await Task.Delay(1000, cancellationToken);
            Console.WriteLine($"report: step {step} done");
        }

        return "report ready\n";
    }
    catch (OperationCanceledException)
    {
        Console.WriteLine("report: cancelled");
        throw;
    }
});
```

Για να δεις τι καταγράφει το ASP.NET Core για κάθε request, πρόσθεσε μια κατηγορία log κάτω από το `Logging:LogLevel` στο `appsettings.json`:

```json
"Microsoft.AspNetCore.Hosting.Diagnostics": "Information"
```

Μετά ζήτα την αναφορά, και όρισε το `curl` να σταματήσει να περιμένει μετά από 2.5 δευτερόλεπτα:

```bash
curl --max-time 2.5 http://localhost:5000/tasks/report
```

```text
Request starting HTTP/1.1 GET http://localhost:5000/tasks/report - - -
report: step 1 done
report: step 2 done
report: cancelled
Request finished HTTP/1.1 GET http://localhost:5000/tasks/report - 499 - text/plain;+charset=utf-8 2501.7202ms
```

Όταν το `curl` αποσυνδέθηκε:

1. Το token ενεργοποιήθηκε.
2. Το `Task.Delay` έκανε `throw` ένα `OperationCanceledException`.
3. Ο βρόχος σταμάτησε μετά από δύο βήματα.

Το ASP.NET Core καταγράφει το request ως `499`, ένα status που σημαίνει ότι ο client έκλεισε το request. Το ASP.NET Core δεν θεωρεί αυτό το status σφάλμα.

Τώρα αφαίρεσε το token από τον handler και από το `Task.Delay`. Μετά κάνε το ίδιο:

```text
Request starting HTTP/1.1 GET http://localhost:5000/tasks/report - - -
report: step 1 done
report: step 2 done
report: step 3 done
...
report: step 10 done
Request finished HTTP/1.1 GET http://localhost:5000/tasks/report - 200 - text/plain;+charset=utf-8 10006.7846ms
```

Ο server έκανε και τα δέκα δευτερόλεπτα δουλειάς για έναν client που είχε φύγει μετά από δυόμισι. Κατέγραψε μάλιστα το request ως `200`.

Οι κανόνες είναι λίγοι:

- Πέρνα το token σε κάθε μέθοδο που δέχεται ένα. Οι μέθοδοι για βάσεις δεδομένων και οι μέθοδοι των HTTP clients δέχονται όλες ένα.
- Άφησε το `OperationCanceledException` να φτάσει στον κώδικα που κάλεσε τη μέθοδο. Αν το πιάσεις για να το καταγράψεις, όπως παραπάνω, είναι εντάξει, εφόσον το κάνεις ξανά `throw`.
- Σε έναν μεγάλο βρόχο με καθαρούς υπολογισμούς, κάλεσε κάθε τόσο το `cancellationToken.ThrowIfCancellationRequested()`, αφού τίποτα άλλο δεν θα το ελέγξει.
- Για δουλειά που αλλάζει δεδομένα, αποφάσισε αν πρέπει πραγματικά να σταματήσει στη μέση μόνο επειδή έφυγε ο client.

## Ανεξάρτητες αναμονές ταυτόχρονα {#running-independent-waits-at-the-same-time}

Ένα dashboard χρειάζεται δύο αριθμούς, τον καθένα από μια κλήση μισού δευτερολέπτου. Η προφανής εκδοχή κάνει `await` στη μία και μετά στην άλλη:

```csharp
app.MapGet("/tasks/dashboard", async (SummaryClient summaries, CancellationToken cancellationToken) =>
{
    var overdue = await summaries.FetchOverdueCountAsync(cancellationToken);
    var dueToday = await summaries.FetchDueTodayCountAsync(cancellationToken);
    return $"{overdue} overdue, {dueToday} due today\n";
});
```

Το `FetchDueTodayCountAsync` είναι μια δεύτερη μέθοδος του `SummaryClient`, φτιαγμένη όπως η πρώτη. Μια συνηθισμένη πεποίθηση είναι ότι το `await` σε δύο κλήσεις τις τρέχει παράλληλα. Δεν τις τρέχει: κάθε `await` περιμένει το task του πριν η επόμενη γραμμή ξεκινήσει τη δεύτερη κλήση.

```bash
curl -w 'took %{time_total} s\n' http://localhost:5000/tasks/dashboard
```

```text
3 overdue, 2 due today
took 1.007214 s
```

Οι δύο κλήσεις δεν εξαρτώνται η μία από την άλλη, οπότε ξεκίνα πρώτα και τις δύο, και μετά περίμενε και τις δύο με το `Task.WhenAll`:

```csharp
app.MapGet("/tasks/dashboard", async (SummaryClient summaries, CancellationToken cancellationToken) =>
{
    var overdueTask = summaries.FetchOverdueCountAsync(cancellationToken);
    var dueTodayTask = summaries.FetchDueTodayCountAsync(cancellationToken);
    await Task.WhenAll(overdueTask, dueTodayTask);

    var overdue = await overdueTask;
    var dueToday = await dueTodayTask;
    return $"{overdue} overdue, {dueToday} due today\n";
});
```

```text
3 overdue, 2 due today
took 0.500885 s
```

Όταν καλείς μια μέθοδο `async`, αυτή ξεκινά και σου δίνει αμέσως το task της, οπότε τώρα και οι δύο αναμονές βρίσκονται σε εξέλιξη ταυτόχρονα. Το `Task.WhenAll` επιστρέφει ένα task που ολοκληρώνεται όταν ολοκληρωθούν όλα. Τα δύο `await` μετά από αυτό δεν κάνουν παύση, επειδή και τα δύο tasks έχουν ήδη τελειώσει. Αυτά τα `await` απλώς διαβάζουν τα αποτελέσματα. Κανένα thread δεν δεσμεύεται σε καμία από τις δύο αναμονές.

Αν αποτύχουν δύο ή περισσότερα tasks, το `await Task.WhenAll(...)` κάνει `throw` το πρώτο exception. Η ιδιότητα `Exception` του task που επέστρεψε το `WhenAll` τα κρατά όλα.

Κάνε το αυτό μόνο όταν οι κλήσεις είναι πραγματικά ανεξάρτητες. Πρόσεξε τι μοιράζονται:

- **Το `HttpContext` δεν είναι thread-safe.** Δύο κλάδοι που τρέχουν ταυτόχρονα δεν πρέπει να το διαβάζουν ή να γράφουν σε αυτό και οι δύο. Αντίγραψε πρώτα ό,τι χρειάζεσαι σε τοπικές μεταβλητές.
- **Ένα unit of work δεν μπορεί να τρέξει δύο λειτουργίες ταυτόχρονα.** Το `TaskChanges` από το άρθρο για το dependency injection, ή το `DbContext` του EF Core, περιμένει μία λειτουργία τη φορά. Κάθε κλάδος που τρέχει ταυτόχρονα χρειάζεται το δικό του, αλλιώς οι κλήσεις πρέπει να μείνουν η μία μετά την άλλη.

Το `LoadTest` χρησιμοποιεί αυτό το μοτίβο από την αρχή. Ξεκινά 200 requests και μετά κάνει `await` σε όλα με το `Task.WhenAll`. Έτσι ένα μικρό console πρόγραμμα κρατά 200 requests σε εξέλιξη χωρίς να χρειάζεται 200 threads.

## Πίσω στην αργή σύνοψη {#back-to-the-slow-summary}

Στην αρχή, το `.Result` έκανε 200 requests μισού δευτερολέπτου να παίρνουν πάνω από δύο δευτερόλεπτα το καθένα και καθυστέρησε ένα endpoint που δεν περιμένει τίποτα. Τώρα κάθε κομμάτι έχει εξήγηση:

- Κάθε `.Result` κρατούσε ένα thread του pool για όλη την αναμονή.
- Το pool ξεκίνησε με 16 threads και πρόσθετε σταδιακά περισσότερα, οπότε τα περισσότερα requests, μαζί και το `/tasks/1`, κάθονταν στην ουρά.
- Τα continuations που θα ολοκλήρωναν αυτές τις αναμονές κάθονταν στην ίδια ουρά, οπότε ακόμα και οι ίδιες οι αναμονές κράτησαν περισσότερο.

Με το `await`, κάθε request έδινε πίσω το thread του στο pool στο `await` και έπαιρνε ένα ελεύθερο όταν τελείωνε το μισό δευτερόλεπτο. Περίπου 17 threads αρκούσαν και για τα 200 requests, επειδή κανένα thread του pool δεν έμενε δεσμευμένο όσο ένα request περίμενε. Λιγότερα threads εξυπηρέτησαν γρηγορότερα επειδή κανένα δεν σπαταλήθηκε.

Όταν ένα endpoint είναι αργό μόνο υπό φορτίο, έλεγξε αυτά τα τέσσερα πράγματα:

1. **Χρησιμοποιεί κάθε αναμονή `await`;**
2. **Υπάρχει κάποιο `.Result`, `.Wait()`, `.GetAwaiter().GetResult()` ή `Thread.Sleep` στον κώδικα των requests;**
3. **Υπάρχει κάποιο `async void`, ή κάποιο task που ξεκινά και δεν γίνεται ποτέ `await`;**
4. **Περνά το `CancellationToken` του request στις κλήσεις που το δέχονται;**

## Έλεγξε την κατανόησή σου {#check-your-understanding}

1. **Υπό φορτίο, γιατί ένα `.Result` σε ένα endpoint καθυστερεί ένα άλλο endpoint που δεν περιμένει τίποτα;** Τα μπλοκαρισμένα requests κρατούν threads του pool, οπότε τα νέα work items, μαζί και τα requests του άλλου endpoint, περιμένουν στην ουρά του pool μέχρι να ελευθερωθεί ένα thread.
2. **Ένας handler καταγράφει το thread 7 πριν από ένα `await` και το thread 12 μετά από αυτό. Είναι bug;** Όχι. Μετά από ένα `await`, το υπόλοιπο της μεθόδου τρέχει σε όποιο thread του pool είναι ελεύθερο. Το ASP.NET Core δεν έχει synchronization context για να το φέρει πίσω στο πρώτο.
3. **Διορθώνει το `await Task.Run(() => BlockingCall())` μια κλήση που μπλοκάρει μέσα σε έναν handler;** Όχι. Ελευθερώνει το thread του handler αλλά μπλοκάρει στη θέση του ένα άλλο thread του pool, οπότε το pool πάλι δεν έχει διαθέσιμα threads. Η λύση είναι μια `async` εκδοχή της κλήσης, με `await`.
4. **Δύο ανεξάρτητες κλήσεις μισού δευτερολέπτου, με `await` τη μία μετά την άλλη, παίρνουν ένα δευτερόλεπτο. Πώς πέφτεις στο μισό δευτερόλεπτο, και τι πρέπει να ισχύει για να είναι ασφαλές;** Ξεκίνα και τα δύο tasks, και μετά κάνε `await Task.WhenAll(...)`. Οι κλήσεις δεν πρέπει να εξαρτώνται η μία από την άλλη. Επίσης δεν πρέπει να μοιράζονται κάτι που υποστηρίζει μόνο μία λειτουργία τη φορά, όπως το `HttpContext` ή ένα unit of work.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Βέλτιστες πρακτικές για το ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/best-practices?view=aspnetcore-10.0): αποφυγή κλήσεων που μπλοκάρουν, το `Task.Run`, το `HttpContext` ανάμεσα σε threads, και το `async void`.
- [Ασύγχρονος προγραμματισμός με async και await](https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/): τι κάνει το `await`, σε σύγκριση με τα continuations.
- [Τύποι επιστροφής των async μεθόδων](https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/async-return-types): `Task`, `Task<T>` και `async void`.
- [Το managed thread pool](https://learn.microsoft.com/en-us/dotnet/standard/threading/the-managed-thread-pool) και [debugging του thread pool starvation](https://learn.microsoft.com/en-us/dotnet/core/diagnostics/debug-threadpool-starvation).
- [Ακύρωση σε managed threads](https://learn.microsoft.com/en-us/dotnet/standard/threading/cancellation-in-managed-threads).
- [Συχνές ερωτήσεις για το ConfigureAwait](https://devblogs.microsoft.com/dotnet/configureawait-faq/) στο .NET Blog: τα synchronization contexts, και γιατί το ASP.NET Core δεν έχει.
