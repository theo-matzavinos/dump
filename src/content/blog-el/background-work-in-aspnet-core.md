---
title: "Αποθηκεύτηκε, απαντήθηκε, δεν στάλθηκε ποτέ: δουλειά στο παρασκήνιο στο ASP.NET Core"
description: "Γιατί ο handler περιμένει να τελειώσει η προσπάθεια αποστολής του email πριν απαντήσει στο request ολοκλήρωσης μιας εργασίας στο task board, πώς η αποστολή του email μετά την απάντηση με Task.Run το χάνει χωρίς ίχνος, πώς ένα BackgroundService που τροφοδοτείται από ένα Channel<T> το στέλνει από έναν worker που τρέχει ο host, τι κάνει ένα σταμάτημα ή ένα crash στα emails που περιμένουν στη μνήμη, και πώς μια γραμμή πίνακα που αποθηκεύεται μαζί με την εργασία κρατά το email μέχρι να σταλεί, μία φορά."
pubDate: "2026-10-21T11:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - ef-core
  - postgresql
audience:
  - backend
---

Η υπηρεσία email έχει πέσει ξανά. Απαντά σε κάθε request με `503 Service Unavailable`. Η Ada και η Grace ολοκληρώνουν τις εργασίες τους την ίδια στιγμή:

```text
ada    POST /tasks/1/complete    500 Internal Server Error    9.07 s
grace  POST /tasks/2/complete    500 Internal Server Error    6.25 s
```

Και οι δύο εργασίες είναι ολοκληρωμένες στη βάση δεδομένων. Η υπηρεσία email δέχτηκε 8 requests, τέσσερα για κάθε email. Δεν έστειλε τίποτα. Έτσι η Ada περίμενε 9 δευτερόλεπτα για ένα σφάλμα σχετικά με μια αλλαγή που αποθηκεύτηκε. Και το email της χάθηκε: όταν η υπηρεσία email επανέλθει, τίποτα δεν θα ξαναπροσπαθήσει.

Η εργασία της αποθηκεύτηκε μέσα στο πρώτο πέμπτο του δευτερολέπτου. Η απάντηση όμως περιμένει το email, γιατί ο handler κάνει await την αποστολή πριν απαντήσει. Για να φτάσει το email στην Ada μόλις επανέλθει η υπηρεσία email, χρειάζεται ένα μέρος όπου θα μένει μέχρι να σταλεί.

Θα χρειαστείς:

- [το άρθρο για το dependency injection](/dump/blog/aspnet-core-dependency-injection/) για τα scopes και το `IServiceScopeFactory`
- [το άρθρο για το async](/dump/blog/aspnet-core-async-and-the-thread-pool/) για τα tasks και τα cancellation tokens
- [το άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/) για τα transactions με το EF Core
- [το άρθρο για τα idempotency keys](/dump/blog/idempotency-keys-and-repeated-requests/) για την υπηρεσία email, τις επαναλήψεις της και τα idempotency keys
- [το άρθρο για τα logs και τα traces](/dump/blog/following-one-request-with-logs-and-traces/) για το JSON log και το `jq`

## Περιεχόμενα {#contents}

1. [Στήσε το παράδειγμα](#set-up-the-example)
2. [Τι καθυστερεί την απάντηση στο request της Ada](#what-adas-completion-waits-for)
3. [Αποστολή του email μετά την απάντηση](#sending-the-email-after-the-response)
4. [Ένας worker που τρέχει ο host](#a-worker-the-host-runs)
5. [Πώς περνάς το ID της εργασίας μέσα από ένα channel](#passing-the-task-id-through-a-channel)
6. [Όταν σταματά η εφαρμογή](#when-the-app-stops)
7. [Πώς κρατάς το email σε έναν πίνακα](#keeping-the-email-in-a-table)
8. [Αποστολή μία φορά](#sending-it-once)
9. [Η απάντηση στο request της Ada](#back-to-adas-completion)

## Στήσε το παράδειγμα {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- EF Core 10.0.4
- Npgsql 10.0.3
- Microsoft.Extensions.Http.Resilience 10.11.0
- PostgreSQL 18.6
- Keycloak 26.8.1
- Jaeger 2.22.0

Το API τρέχει στο περιβάλλον `Production`. Δεν χρειάζεται να εγκαταστήσεις τίποτα καινούργιο. Αυτά είναι μέρος του .NET:

- `BackgroundService`
- `Channel<T>`
- `PeriodicTimer`

Ο κώδικας ξεκινά από το task board στο τέλος του [άρθρου για τα logs και τα traces](/dump/blog/following-one-request-with-logs-and-traces/). Το [άρθρο για την οργάνωση σε layers και slices](/dump/blog/layered-and-sliced-code-organization/) και το [άρθρο για τα endpoints](/dump/blog/resource-style-and-action-style-endpoints/) συγκρίνουν τη δομή του και το ύφος των endpoints του με τις εναλλακτικές. Το API τρέχει όπως πριν:

```bash
Mail__ApiKey=mail-local-only Auth__RequireHttpsMetadata=false dotnet run --project TaskBoard
```

Η υπηρεσία email που χρησιμοποιείται στη θέση της πραγματικής μπορεί:

- να απαντά `503` σε κάθε request
- να κάνει ένα δευτερόλεπτο για να απαντήσει
- να θυμάται το `Idempotency-Key` κάθε email που έστειλε και να απαντά σε μια επανάληψη χωρίς να το ξαναστείλει

Η Ada και η Grace ολοκληρώνουν τις εργασίες τους την ίδια στιγμή, όπως στο άρθρο για τα logs:

```bash
curl -s -X POST -H "Authorization: Bearer $ADA" http://localhost:5000/tasks/1/complete &
curl -s -X POST -H "Authorization: Bearer $GRACE" http://localhost:5000/tasks/2/complete
```

Αυτά είναι εκτός του θέματος αυτού του άρθρου:

- η εκτέλεση περισσότερων από ενός αντιγράφων της εφαρμογής
- τα προγράμματα επαναλήψεων και η εγκατάλειψη ενός email
- η μεταφορά ενός trace μέσα στη δουλειά του παρασκηνίου
- βιβλιοθήκες για jobs όπως το Hangfire και το Quartz
- οι message brokers

## Τι καθυστερεί την απάντηση στο request της Ada {#what-adas-completion-waits-for}

Αυτό είναι το τέλος του `CompleteTask.Handle`, μετά το `UPDATE` που σημειώνει την εργασία ως ολοκληρωμένη:

```csharp
if (changed == 1)
{
    loggerFactory.CreateLogger(nameof(CompleteTask)).LogInformation("Task {TaskId} completed by user {UserId}", id, callerId);
    await CompletionMail.SendAsync(id, db, mailSender, cancellationToken);
    return TypedResults.NoContent();
}
```

Το `CompletionMail.SendAsync` διαβάζει τον τίτλο της εργασίας και τη διεύθυνση του ατόμου στο οποίο έχει ανατεθεί, και μετά καλεί την υπηρεσία email μέσω του resilience handler. Ο handler το κάνει await, οπότε το `return TypedResults.NoContent()` τρέχει μόνο αφού το email σταλεί ή αποτύχει οριστικά. Με την υπηρεσία email πεσμένη, αυτό σημαίνει τέσσερις προσπάθειες και τις αναμονές ανάμεσά τους. Το τελευταίο `503` γίνεται το exception πίσω από το `500` της Ada. Το trace της έδειξε πού πήγε ο χρόνος. Το `UPDATE` τελείωσε 169 ms μετά την έναρξη του request. Τα υπόλοιπα 8.9 δευτερόλεπτα πήγαν στις προσπάθειες αποστολής του email και στις αναμονές ανάμεσά τους.

Και μια υγιής υπηρεσία email κοστίζει χρόνο. Μετρήθηκε μία ολοκλήρωση τη φορά, η καθεμία σε διαφορετική εργασία, σε δύο εκτελέσεις:

| Υπηρεσία email | Διάμεσος χρόνος απόκρισης στο request ολοκλήρωσης |
|---|---|
| Απαντά αμέσως | 11 έως 14 ms |
| Κάνει 1 s να απαντήσει | 1007 έως 1010 ms |

Η Ada δεν χρειάζεται να λάβει το email πριν πάρει την απάντηση από το API. Χρειάζεται την εργασία ολοκληρωμένη, και το email να φτάσει κάποια στιγμή. Άρα η απάντηση δεν χρειάζεται να περιμένει το email, αρκεί το email να φεύγει τελικά.

## Αποστολή του email μετά την απάντηση {#sending-the-email-after-the-response}

Η πιο γρήγορη αλλαγή ξεκινά το email στο thread pool και δεν το κάνει await:

```csharp
_ = Task.Run(() => CompletionMail.SendAsync(id, db, mailSender, cancellationToken));
return TypedResults.NoContent();
```

Το `Task.Run` βάζει τη δουλειά σε ουρά για να τρέξει σε ένα thread του pool και επιστρέφει αμέσως ένα task γι' αυτήν. Το `_ =` πετά αυτό το task, οπότε τίποτα δεν το περιμένει. Όταν ξεκινάς δουλειά με αυτόν τον τρόπο και δεν την ξανακοιτάς ποτέ, αυτό λέγεται **fire and forget**.

Με την υπηρεσία email υγιή, το API απάντησε με `204 No Content` και στα 30 διαδοχικά requests ολοκλήρωσης, με διάμεσο τα 4.3 ms. Η υπηρεσία email δεν δέχτηκε τίποτα. Το log δεν είχε κανένα σφάλμα, και καμία απολύτως εγγραφή μετά από κάθε `Task 1 completed by user 1001`. Όταν τυπώθηκε στην κονσόλα το exception κάθε task που πετάχτηκε, η εξήγηση φάνηκε, 30 φορές στις 30:

```text
ObjectDisposedException: Cannot access a disposed context instance. A common cause of this error is disposing a context instance that was resolved from dependency injection and then later trying to use the same context instance elsewhere in your application. …
Object name: 'TaskBoardDb'.
```

Το `db` είναι το database context του request, ένα scoped service. [Το ASP.NET Core κάνει dispose τα scoped services του request](/dump/blog/aspnet-core-dependency-injection/#who-disposes-what) μόλις σταλεί η απάντηση. Η δουλειά του email ξεκινά σε άλλο thread λίγο αφού επιστρέψει το `Task.Run`. Όταν ο κώδικας της αποστολής προσπαθεί να διαβάσει την εργασία, το ASP.NET Core έχει ήδη κάνει dispose το database context του request. Το exception καταλήγει στο task που πέταξε το `_ =`. Όπως έδειξε [το άρθρο για το async](/dump/blog/aspnet-core-async-and-the-thread-pool/#async-void-can-crash-the-server), τίποτα δεν κάνει log ένα exception σε ένα task που δεν κάνει await κανείς.

Αν πετάξεις την κλήση χωρίς `Task.Run`, ως `_ = CompletionMail.SendAsync(...)`, η αποτυχία είναι λιγότερο προβλέψιμη. Το πρώτο query του email ξεκινά στη σύνδεση του request με τη βάση πριν επιστρέψει ο handler. Όταν τελειώσει το request, το scope του κλείνει τη σύνδεση ενώ το query τη χρησιμοποιεί ακόμα. Σε 90 τέτοιες ολοκληρώσεις, δεν έφυγε κανένα email. Ο Kestrel έκανε log σφάλματα από το Npgsql όπως το `Received backend message BindComplete while expecting ReadyForQueryMessage. Please file a bug.`

Άρα η δουλειά του email χρειάζεται δικά της services. Ένα scope που δημιουργείται μέσα στη δουλειά, με το `IServiceScopeFactory` όπως στις [διορθώσεις για τα captive dependencies](/dump/blog/aspnet-core-dependency-injection/#three-fixes-simplest-first), διαρκεί όσο η δουλειά και όχι όσο το request:

```csharp
_ = Task.Run(async () =>
{
    await using var scope = scopes.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<TaskBoardDb>();
    var mailSender = scope.ServiceProvider.GetRequiredService<IMailSender>();
    await CompletionMail.SendAsync(id, db, mailSender, CancellationToken.None);
});
```

Τι να προσέξεις:

- Το `scopes` είναι μια παράμετρος `IServiceScopeFactory` του handler. Είναι singleton, οπότε μπορεί να χρησιμοποιηθεί και αφού τελειώσει το request.
- Η αποστολή παίρνει το `CancellationToken.None`, γιατί και το token του request ανήκει στο request.

Τώρα το API απάντησε στο request με `204`. Το email έφυγε μέσα σε περίπου ένα δευτερόλεπτο. Τίποτα όμως στην εφαρμογή δεν ξέρει ότι η δουλειά υπάρχει:

- Με την υπηρεσία email πεσμένη, οι τέσσερις προσπάθειες απέτυχαν μετά την απάντηση. Το μόνο σφάλμα στο log ήταν η γραμμή του resilience handler για την τελευταία του προσπάθεια, `Execution attempt. … Result: '503', Handled: 'True', Attempt: '3'`. Καμία εγγραφή δεν έλεγε ότι το email για την εργασία 1 εγκαταλείφθηκε, και κανένα exception δεν έγινε log.
- Ένα σήμα σταματήματος που στάλθηκε αμέσως μετά την απάντηση τερμάτισε τη διεργασία σε 0.1 s. Το email δεν έφυγε ποτέ. Όταν το σήμα ήρθε ενώ η κλήση στην υπηρεσία email έτρεχε ήδη, η διεργασία συνέχισε να ζει μέχρι να τελειώσει εκείνη η κλήση. Αυτό όμως έγινε μόνο επειδή ο resilience handler περιμένει τις δικές του κλήσεις όταν γίνεται dispose. Η ίδια η εφαρμογή δεν περιμένει δουλειά που δεν ξέρει ότι υπάρχει.

Ένας worker που τρέχει ο host είναι δουλειά που η εφαρμογή ξέρει ότι υπάρχει. Ο host μπορεί να τον ξεκινήσει, να τον παρακολουθεί και να τον σταματήσει.

## Ένας worker που τρέχει ο host {#a-worker-the-host-runs}

Μια εφαρμογή ASP.NET Core τρέχει μέσα σε έναν **host**, το αντικείμενο που δημιουργεί το `builder.Build()`. Ο host ξεκινά τον web server και όλα τα άλλα όταν ξεκινά η εφαρμογή, και τα σταματά όταν σταματά. Κώδικας που ο host ξεκινά και σταματά με αυτόν τον τρόπο είναι ένα **hosted service**. Το `BackgroundService` είναι η βασική κλάση για ένα hosted service που τρέχει έναν βρόχο για όλη τη ζωή της εφαρμογής. Κάνεις override μία μέθοδο:

- Το **`ExecuteAsync(CancellationToken stoppingToken)`** καλείται μία φορά, όταν ξεκινά η εφαρμογή, και τρέχει στο thread pool. Συνήθως κάνει βρόχο μέχρι να σταματήσει η εφαρμογή.
- Μέσω του **`stoppingToken`** ο host ζητά ακύρωση όταν η εφαρμογή αρχίζει να σταματά, ώστε ο βρόχος να ξέρει ότι πρέπει να τελειώσει.

Αυτός είναι ο worker του task board για τα emails. Το `completedTasks` είναι μια ουρά στην οποία οι handlers προσθέτουν IDs εργασιών. Η επόμενη ενότητα φτιάχνει αυτή την ουρά:

```csharp
public class CompletionMailSender(Channel<int> completedTasks, IServiceScopeFactory scopes, ILogger<CompletionMailSender> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var taskId in completedTasks.Reader.ReadAllAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<TaskBoardDb>();
                var mailSender = scope.ServiceProvider.GetRequiredService<IMailSender>();
                await CompletionMail.SendAsync(taskId, db, mailSender, stoppingToken);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogError(exception, "Completion email for task {TaskId} failed", taskId);
            }
        }
    }
}
```

```csharp
builder.Services.AddHostedService<CompletionMailSender>();
```

Τι να προσέξεις:

- Κάθε email παίρνει το δικό του scope, άρα το δικό του `TaskBoardDb`, που γίνεται dispose όταν τελειώσει το email.
- Το `catch` κάνει log μια αποτυχία με το ID της εργασίας και προχωρά στο επόμενο email. Το φίλτρο `when` του αφήνει το exception να περάσει μόνο όταν η εφαρμογή σταματά. Εκείνη τη στιγμή, μια αποστολή που ακυρώθηκε από το `stoppingToken` δεν είναι αποτυχία που πρέπει να αναφερθεί.

Γιατί να μην πάρει ο worker το `TaskBoardDb` στον constructor; Το `AddHostedService` καταχωρεί τον worker ως singleton. Η σελίδα της Microsoft για τα hosted services το λέει ευθέως: «Ένα hosted service καταχωρείται ως singleton, οπότε δεν μπορεί να πάρει scoped services, όπως ένα DbContext του Entity Framework Core, μέσω constructor injection». Με τα `TaskBoardDb` και `IMailSender` στον constructor, η εφαρμογή αρνήθηκε να ξεκινήσει στο `Development`:

```text
Unhandled exception. System.AggregateException: Some services are not able to be constructed (Error while validating the service descriptor 'ServiceType: Microsoft.Extensions.Hosting.IHostedService Lifetime: Singleton ImplementationType: CompletionMailSender': Cannot consume scoped service 'TaskBoardDb' from singleton 'Microsoft.Extensions.Hosting.IHostedService'.)
```

Στο `Production` ξεκίνησε. Ο worker κράτησε ένα context για όλη τη ζωή της εφαρμογής. Αυτό είναι το [captive dependency](/dump/blog/aspnet-core-dependency-injection/#captive-dependencies-and-scope-validation) από το άρθρο για το dependency injection.

Το `catch` μετράει περισσότερο απ' όσο φαίνεται. Χωρίς αυτό, το πρώτο email που απέτυχε με την υπηρεσία email πεσμένη τερμάτισε το `ExecuteAsync` με ένα exception. Ο host έκανε log δύο εγγραφές, που φαίνονται εδώ με επίπεδο, κατηγορία, event ID και μήνυμα:

```text
Error     Microsoft.Extensions.Hosting.Internal.Host  9   BackgroundService failed
Critical  Microsoft.Extensions.Hosting.Internal.Host  10  The HostOptions.BackgroundServiceExceptionBehavior is configured to StopHost. A BackgroundService has thrown an unhandled exception, and the IHost instance is stopping. To avoid this behavior, configure this to Ignore; however the BackgroundService will not be restarted.
```

Και οι δύο κουβαλούν το exception, `HttpRequestException: Response status code does not indicate success: 503 (Service Unavailable).`

Μετά σταμάτησε ολόκληρο το API, 7 έως 10 δευτερόλεπτα μετά την ολοκλήρωση. Το `curl` δεν μπορούσε να συνδεθεί. Η διεργασία τερμάτισε με κωδικό 0, σαν να της είχε ζητηθεί να σταματήσει. Σε ένα container που ξεκίνησε με την πολιτική `restart: on-failure` του Docker, αυτό μετράει. Η πολιτική επανεκκινεί το container «αν τερματίσει εξαιτίας σφάλματος, κάτι που φαίνεται από μη μηδενικό κωδικό εξόδου», οπότε ένα API που σταμάτησε από τον worker του μένει πεσμένο. Όταν το `catch` μέσα στον βρόχο χειρίζεται το exception κάθε αποτυχημένης αποστολής, μία αποτυχία δεν σταματά ολόκληρη την εφαρμογή.

Ο worker διαβάζει IDs εργασιών από το `completedTasks`. Οι handlers τα βάζουν εκεί μέσα από ένα channel που μοιράζονται και οι δύο πλευρές.

## Πώς περνάς το ID της εργασίας μέσα από ένα channel {#passing-the-task-id-through-a-channel}

Ένα **`Channel<T>`** είναι μια ουρά από το `System.Threading.Channels` που μπορείς να χρησιμοποιείς με ασφάλεια από πολλά threads ταυτόχρονα. Έχει δύο άκρες: το `Writer`, που προσθέτει στοιχεία, και το `Reader`, που τα βγάζει με τη σειρά. Η ανάγνωση από ένα άδειο channel δεν κρατά thread: η ανάγνωση περιμένει όπως κάθε άλλο `await` μέχρι να φτάσει ένα στοιχείο.

Οι handlers και ο worker πρέπει να μοιράζονται ένα channel, οπότε καταχωρείται ως singleton δίπλα στον worker:

```csharp
builder.Services.AddSingleton(Channel.CreateUnbounded<int>());
builder.Services.AddHostedService<CompletionMailSender>();
```

Το `CompleteTask.Handle` παίρνει μια παράμετρο `Channel<int> completedTasks` αντί για το `IMailSender`, και γράφει το ID της εργασίας εκεί που παλιά έστελνε:

```csharp
if (changed == 1)
{
    loggerFactory.CreateLogger(nameof(CompleteTask)).LogInformation("Task {TaskId} completed by user {UserId}", id, callerId);
    await completedTasks.Writer.WriteAsync(id, cancellationToken);
    return TypedResults.NoContent();
}
```

Τι να προσέξεις:

- Το channel κρατά μόνο το ID της εργασίας. Ο worker διαβάζει τον τίτλο και τη διεύθυνση όταν στέλνει, στο δικό του scope.
- Οι handlers `PUT` και `PATCH` του `EditTask`, που επίσης στέλνουν το email όταν μια αλλαγή σημειώνει μια εργασία ως ολοκληρωμένη, γράφουν στο channel με τον ίδιο τρόπο.
- Στον worker, το `ReadAllAsync` επιστρέφει κάθε στοιχείο μόλις γραφτεί και περιμένει όσο το channel είναι άδειο. Έτσι το `await foreach` τρέχει μία φορά για κάθε ολοκληρωμένη εργασία, για όσο τρέχει η εφαρμογή.

Το `CreateUnbounded` φτιάχνει ένα channel χωρίς όριο μεγέθους. Ένα bounded channel, που φτιάχνεται με το `Channel.CreateBounded<int>(capacity)`, χειρίζεται μια γεμάτη ουρά με έναν από δύο τρόπους. Από προεπιλογή, το `WriteAsync` περιμένει να ελευθερωθεί χώρος, οπότε ένας handler θα περίμενε ξανά. Με το `BoundedChannelFullMode.DropWrite`, το στοιχείο που γράφεται πετιέται χωρίς σφάλμα.

Με την υπηρεσία email πεσμένη, η Ada και η Grace πήραν και οι δύο `204` σε 0.095 s. Και οι δύο εργασίες ολοκληρώθηκαν. Ο worker μετά έστειλε τα δύο emails το ένα μετά το άλλο, με τέσσερις προσπάθειες το καθένα, και έκανε log κάθε αποτυχία:

```json
{"Timestamp":"2026-10-21T14:59:20.788Z","LogLevel":"Error","EventId":0,"Category":"CompletionMailSender","Message":"Completion email for task 1 failed","Exception":"System.Net.Http.HttpRequestException: Response status code does not indicate success: 503 (Service Unavailable). …","State":{"TaskId":1,"{OriginalFormat}":"Completion email for task {TaskId} failed"},"Scopes":[]}
```

Με την υπηρεσία email υγιή και την εφαρμογή ζεσταμένη, το email έφτανε σε αυτήν 23 έως 71 ms μετά την ολοκλήρωση.

Το `"Scopes":[]` είναι καινούργιο. Ο worker δεν χειρίζεται κάποιο request, οπότε οι εγγραφές του στο log δεν έχουν trace ID. Στο Jaeger, κάθε SQL εντολή του και κάθε προσπάθεια αποστολής email έγινε ξεχωριστό trace με ένα μόνο span. Αυτό έκανε 10 traces για τα δύο emails, εκτός από τα traces των δύο requests. Το ID της εργασίας εξακολουθεί να συνδέει στο log τις εγγραφές του request με αυτές του worker:

```bash
jq -c 'select(.State.TaskId == 1) | {Category, Message}' taskboard.log
```

```text
{"Category":"CompleteTask","Message":"Task 1 completed by user 1001"}
{"Category":"CompletionMailSender","Message":"Completion email for task 1 failed"}
```

Η αποτυχία γίνεται πλέον log. Το email όμως εξακολουθεί να πετιέται μετά από τις τέσσερις προσπάθειές του. Και κάθε email που περιμένει στο channel ζει μόνο στη μνήμη της εφαρμογής. Έτσι, το τι γίνεται με αυτά τα emails εξαρτάται από τον τρόπο που σταματά η εφαρμογή.

## Όταν σταματά η εφαρμογή {#when-the-app-stops}

Οι εφαρμογές σταματούν συνέχεια. Όλα αυτά στέλνουν στη διεργασία το σήμα `SIGTERM`:

- το `docker stop`
- το `docker compose up` με νέο image
- ένα deployment που αντικαθιστά ένα container

Το Ctrl+C σε ένα terminal στέλνει `SIGINT`, που ο host το χειρίζεται με τον ίδιο τρόπο. Ο host μετά:

1. κάνει log το `Application is shutting down...` και ζητά ακύρωση μέσω του `stoppingToken` κάθε hosted service·
2. περιμένει να τελειώσει κάθε `ExecuteAsync`, το πολύ για `HostOptions.ShutdownTimeout`, 30 δευτερόλεπτα από προεπιλογή·
3. κάνει dispose τα services και αφήνει τη διεργασία να τερματίσει.

Για να φανεί τι γίνεται με τα emails που περιμένουν στην ουρά, η υπηρεσία email έκανε 1 s να απαντήσει σε κάθε email. Μετά:

1. Η Ada ολοκλήρωσε πέντε εργασίες στη σειρά.
2. Η εφαρμογή πήρε `SIGTERM` μισό δευτερόλεπτο αργότερα.

Με τον worker όπως είναι γραμμένος, που περνά το `stoppingToken` στην αποστολή:

```text
exited after 0.09 s    reached the mail service: 1 of 5    logged: Application is shutting down...
```

1. Το token ακύρωσε το email που ήταν σε εξέλιξη.
2. Το φίλτρο `when` άφησε αυτή την ακύρωση να τερματίσει τον βρόχο.
3. Τα τέσσερα emails που ήταν ακόμα στο channel εξαφανίστηκαν μαζί με τη διεργασία.

Τίποτα στο log δεν λέει ότι αυτά τα τέσσερα emails υπήρξαν.

Αν περάσεις αντί γι' αυτό το `CancellationToken.None` στην αποστολή, ο worker τελειώνει όσα περιμένουν στην ουρά. Το `ReadAllAsync` ελέγχει το token του μόνο όταν το channel είναι άδειο, οπότε συνέχισε να δίνει τα IDs που περίμεναν στην ουρά:

| Emails στην ουρά | Τερμάτισε μετά από | Έφτασαν στην υπηρεσία email |
|---|---|---|
| 5 | 4.7 s | 5 |
| 20 | 19.6 s | 20 |
| 40 | 31.05 s | 31 |

Στα 30 δευτερόλεπτα ο host σταμάτησε να περιμένει. Έκανε dispose τα services ενώ ο worker έτρεχε ακόμα. Το επόμενο `CreateAsyncScope` του worker πέταξε `ObjectDisposedException`, και χάθηκαν 9 emails. Η σελίδα της Microsoft για τα hosted services λέει «Ο host μπλοκάρει στο StopAsync(CancellationToken) περιμένοντας να ολοκληρωθεί το ExecuteAsync». Η αναμονή όμως τελειώνει στο timeout, γιατί το `BackgroundService.StopAsync` περιμένει το `ExecuteAsync` μόνο μέχρι το token που του περνά ο host να σηματοδοτήσει ακύρωση.

Το Docker αφήνει λιγότερο χρόνο για τον τερματισμό. Το `docker stop` στέλνει `SIGTERM` και, σύμφωνα με την τεκμηρίωσή του, «μετά από μια περίοδο χάριτος, SIGKILL». Το `SIGKILL` είναι ένα σήμα που η διεργασία δεν μπορεί να χειριστεί. Η περίοδος χάριτος (grace period) «είναι 10 δευτερόλεπτα για τα Linux containers». Το ίδιο build, σε ένα container φτιαγμένο από το Dockerfile του [άρθρου για τις ρυθμίσεις](/dump/blog/configuration-and-secrets/#the-key-in-production), με 20 emails στην ουρά:

```text
docker stop returned after 10.2 s    exit code 137    reached the mail service: 11 of 20
```

Ο κωδικός εξόδου 137 σημαίνει ότι η διεργασία σκοτώθηκε από `SIGKILL`. Αυτά τερματίζουν τη διεργασία με τον ίδιο τρόπο, χωρίς καμία απολύτως προειδοποίηση:

- ένα crash
- η εξάντληση της μνήμης του συστήματος
- το `kill -9`

Με πέντε emails στην ουρά, το `kill -9` τερμάτισε την εφαρμογή σε 0.02 s. Μόνο το email που ήταν ήδη καθ' οδόν έφτασε στην υπηρεσία email.

Ένα μεγαλύτερο timeout και μια μεγαλύτερη περίοδος χάριτος θα έσωζαν περισσότερα emails σε κάθε σταμάτημα. Καμία ρύθμιση όμως δεν τα σώζει από ένα crash. Ένα email στη μνήμη ζει ακριβώς όσο η διεργασία. Για να το κρατήσεις μετά από ένα σταμάτημα, πρέπει να το κρατήσεις έξω από τη διεργασία.

## Πώς κρατάς το email σε έναν πίνακα {#keeping-the-email-in-a-table}

Βάλε το εκεί που βρίσκεται η εργασία. Μια γραμμή σε έναν νέο πίνακα `pending_emails` λέει «το email αυτής της εργασίας πρέπει ακόμα να φύγει». Η γραμμή αποθηκεύεται στο ίδιο transaction με την αλλαγή που ολοκληρώνει την εργασία. Είτε αποθηκεύονται και τα δύο είτε κανένα. Η γραμμή μένει μέχρι να σταλεί το email, όσα σταματήματα και crashes κι αν μεσολαβήσουν.

Το entity κρατά το ID της εργασίας και ένα idempotency key για το email, που το χρησιμοποιεί [η επόμενη ενότητα](#sending-it-once):

```csharp
public class PendingEmail
{
    public long Id { get; set; }
    public int TaskId { get; set; }
    public Guid IdempotencyKey { get; set; }
}
```

```csharp
public DbSet<PendingEmail> PendingEmails => Set<PendingEmail>();
```

```bash
dotnet ef migrations add AddPendingEmails --project TaskBoard
```

Το migration δημιουργεί το `pending_emails` με αυτές τις στήλες, όπως περιγράφει [το άρθρο για τις αλλαγές στο schema](/dump/blog/changing-the-schema-without-breaking-the-app/):

- `id`
- `task_id`
- `idempotency_key`

Το `CompleteTask` σημειώνει την εργασία ως ολοκληρωμένη με το `ExecuteUpdateAsync`, που στέλνει αμέσως το `UPDATE` του. Η τεκμηρίωση του EF Core προειδοποιεί ότι «τα ExecuteUpdate και ExecuteDelete δεν ξεκινούν αυτόματα transaction όταν καλούνται». Γι' αυτό το `UPDATE` και το `INSERT` της γραμμής χρειάζονται δικό τους transaction, όπως στο [άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/#transactions-with-ef-core):

```csharp
await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
var changed = await db.Tasks
    .Where(t => t.Id == id && t.Status != TaskItemStatus.Done)
    .Where(t => isEditor || (callerId != null && t.AssigneeId == callerId))
    .ExecuteUpdateAsync(s => s
        .SetProperty(t => t.Status, TaskItemStatus.Done)
        .SetProperty(t => t.CompletedAt, now)
        .SetProperty(t => t.Version, t => t.Version + 1), cancellationToken);
if (changed == 1)
{
    loggerFactory.CreateLogger(nameof(CompleteTask)).LogInformation("Task {TaskId} completed by user {UserId}", id, callerId);
    db.PendingEmails.Add(new PendingEmail { TaskId = id, IdempotencyKey = Guid.CreateVersion7() });
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    return TypedResults.NoContent();
}
```

Τι να προσέξεις:

- Ο handler δεν παίρνει πια το channel. Ο πίνακας το αντικαθιστά.
- Αν οτιδήποτε αποτύχει πριν από το `CommitAsync`, το dispose του transaction κάνει rollback και το `UPDATE`. Με ένα exception αμέσως μετά το `UPDATE`, η Ada πήρε `500`. Η εργασία της ήταν ακόμα ανοιχτή, οπότε μπορούσε απλώς να ξαναδοκιμάσει. Χωρίς το transaction, το ίδιο exception άφηνε την εργασία ολοκληρωμένη χωρίς γραμμή, οπότε κανένα email δεν θα στελνόταν ποτέ.
- Το trace της Ada δείχνει τις εντολές:
  1. `SELECT`
  2. `UPDATE`
  3. `SAVEPOINT "__EFSavePoint"`
  4. `INSERT INTO pending_emails`
  5. `RELEASE SAVEPOINT`

  Το savepoint είναι το σημάδι του EF Core για το `SaveChanges` μέσα σε δικό σου transaction.

Το `EditTask` ήδη αποθηκεύει με ένα `SaveChangesAsync`, και «όλες οι αλλαγές σε μία κλήση του SaveChanges εφαρμόζονται μέσα σε ένα transaction». Έτσι το `EditTask` απλώς προσθέτει τη γραμμή πριν από αυτή την κλήση:

```csharp
if (Apply(task, edit, clock.GetUtcNow().UtcDateTime))
{
    db.PendingEmails.Add(new PendingEmail { TaskId = task.Id, IdempotencyKey = Guid.CreateVersion7() });
}
```

Ο worker δεν έχει πια channel για να περιμένει, οπότε ελέγχει τον πίνακα. Ένας **`PeriodicTimer`** δίνει σήμα σε σταθερά διαστήματα. Το `WaitForNextTickAsync` περιμένει το επόμενο σήμα (tick) χωρίς να κρατά thread:

```csharp
public class PendingEmailSender(IServiceScopeFactory scopes, ILogger<PendingEmailSender> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        do
        {
            try
            {
                await SendPendingAsync(stoppingToken);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogError(exception, "Reading pending emails failed");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    async Task SendPendingAsync(CancellationToken stoppingToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TaskBoardDb>();
        var mailSender = scope.ServiceProvider.GetRequiredService<IMailSender>();
        var emails = await db.PendingEmails.OrderBy(e => e.Id).Take(20).ToListAsync(stoppingToken);
        foreach (var email in emails)
        {
            try
            {
                await CompletionMail.SendAsync(email, db, mailSender, stoppingToken);
                db.PendingEmails.Remove(email);
                await db.SaveChangesAsync(stoppingToken);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogError(exception, "Completion email for task {TaskId} failed", email.TaskId);
            }
        }
    }
}
```

```csharp
builder.Services.AddHostedService<PendingEmailSender>();
```

Τι να προσέξεις:

- Κάθε 5 δευτερόλεπτα, ο worker διαβάζει έως 20 γραμμές, τις παλιότερες πρώτα, σε ένα scope.
- Μια γραμμή σβήνεται μόνο αφού σταλεί το email της. Ένα email που απέτυχε κρατά τη γραμμή του, οπότε ο επόμενος έλεγχος το ξαναδοκιμάζει.
- Το `CompletionMail.SendAsync` παίρνει τώρα τη γραμμή αντί για το ID της εργασίας.
- Το εξωτερικό `catch` καλύπτει μια αποτυχία στην ανάγνωση του πίνακα, όπως όταν η βάση δεν είναι προσβάσιμη, ώστε ούτε αυτή να σταματά τον host.

Πίσω στη διακοπή της υπηρεσίας. Η Ada και η Grace πήραν και οι δύο `204` σε περίπου 0.2 s. Ο πίνακας κρατούσε τα emails τους:

```text
 id | task_id |           idempotency_key
----+---------+--------------------------------------
 85 |       1 | 01a15f00-a842-7613-94bf-c11b3c3b818d
 86 |       2 | 01a15f00-a842-71ba-8db6-86f3dea9ed52
```

Κάθε έλεγχος απέτυχε και έκανε log το `Completion email for task 1 failed` και το ίδιο για την εργασία 2. Όταν η υπηρεσία email επανήλθε, και τα δύο emails έφυγαν μέσα σε 2.3 δευτερόλεπτα, σε τρεις εκτελέσεις. Μετά, ο πίνακας ήταν άδειος.

Τα σταματήματα δεν χάνουν πια τίποτα. Ένα `SIGTERM` με τρεις γραμμές να απομένουν τερμάτισε την εφαρμογή σε 0.1 s. Το `kill -9` την τερμάτισε αμέσως. Και στις δύο περιπτώσεις οι γραμμές ήταν ακόμα εκεί. Όταν η εφαρμογή ξεκίνησε ξανά, ο worker έστειλε τα αντίστοιχα emails. Με την υπηρεσία email υγιή, ένα email φτάνει τώρα 0.3 έως 4.5 δευτερόλεπτα μετά την ολοκλήρωση, ανάλογα με το πότε έρχεται ο επόμενος έλεγχος. Και ένας αδρανής worker δεν είναι σιωπηλός. Κάθε έλεγχος είναι ένα `SELECT` που το κάνουν log και το EF Core και το Npgsql, 12 εγγραφές κάθε 30 δευτερόλεπτα. Κάθε έλεγχος εμφανίζεται επίσης ως trace με ένα span στο Jaeger.

Το test του worker τον τρέχει χωρίς τη web εφαρμογή. Ξεκινά το `PendingEmailSender` με ένα `ServiceCollection` που κρατά τη βάση δεδομένων του test και έναν mail sender του οποίου η πρώτη αποστολή αποτυγχάνει. Αποθηκεύει δύο γραμμές και περιμένει μέχρι να μείνει μόνο η πρώτη. Μετά το test ελέγχει ότι στάλθηκε μόνο το δεύτερο email, με το key της γραμμής του, και ότι αυτό που απέτυχε κράτησε τη γραμμή του. Αν αφαιρεθεί το εσωτερικό `catch`, το test αποτυγχάνει: δεν στάλθηκε τίποτα.

<details>
<summary>Ολόκληρο το <code>PendingEmailSenderTests.cs</code></summary>

```csharp
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

public class PendingEmailSenderTests(TestDatabase database) : IClassFixture<TestDatabase>
{
    [Fact]
    public async Task Sends_pending_emails_with_their_keys_and_keeps_the_ones_that_failed()
    {
        var mailSender = new FlakyMailSender(failFirst: 1);
        var services = new ServiceCollection()
            .AddScoped(_ => database.CreateContext())
            .AddSingleton<IMailSender>(mailSender)
            .BuildServiceProvider();
        var first = await AddPendingEmail("First");
        var second = await AddPendingEmail("Second");
        var worker = new PendingEmailSender(services.GetRequiredService<IServiceScopeFactory>(), NullLogger<PendingEmailSender>.Instance);

        await worker.StartAsync(TestContext.Current.CancellationToken);
        var left = await WaitForPendingEmails([first.Id, second.Id], count: 1, TimeSpan.FromSeconds(5));
        await worker.StopAsync(TestContext.Current.CancellationToken);

        var sent = Assert.Single(mailSender.Sent);
        Assert.Equal(("Completed: Second", second.IdempotencyKey), (sent.Message.Subject, sent.Key));
        Assert.Equal([first.Id], left);
    }

    async Task<List<long>> WaitForPendingEmails(long[] ids, int count, TimeSpan timeout)
    {
        var deadline = DateTime.UtcNow + timeout;
        while (true)
        {
            await using var db = database.CreateContext();
            var left = await db.PendingEmails.Where(e => ids.Contains(e.Id)).Select(e => e.Id).ToListAsync(TestContext.Current.CancellationToken);
            if (left.Count <= count || DateTime.UtcNow >= deadline)
            {
                return left;
            }

            await Task.Delay(20, TestContext.Current.CancellationToken);
        }
    }

    async Task<PendingEmail> AddPendingEmail(string title)
    {
        await using var db = database.CreateContext();
        var task = new TaskItem { Title = title, Assignee = new User { Name = "Ada", Email = $"ada-{Guid.NewGuid()}@example.com", Active = true }, Version = 1 };
        db.Tasks.Add(task);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        var email = new PendingEmail { TaskId = task.Id, IdempotencyKey = Guid.CreateVersion7() };
        db.PendingEmails.Add(email);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return email;
    }
}

public class FlakyMailSender(int failFirst) : IMailSender
{
    int calls;
    public List<(OutgoingMail Message, Guid Key)> Sent { get; } = [];

    public Task SendAsync(OutgoingMail message, Guid idempotencyKey, CancellationToken cancellationToken)
    {
        if (Interlocked.Increment(ref calls) <= failFirst)
        {
            throw new HttpRequestException("Response status code does not indicate success: 503 (Service Unavailable).");
        }

        lock (Sent) Sent.Add((message, idempotencyKey));
        return Task.CompletedTask;
    }
}
```

</details>

Το test περιμένει να εξαφανιστεί η γραμμή, όχι την αποστολή, γιατί ανάμεσα στα δύο υπάρχει μια στιγμή. Η εφαρμογή μπορεί να σταματήσει ακριβώς εκεί, αφού η υπηρεσία email δεχτεί το email αλλά πριν σβηστεί η γραμμή.

## Αποστολή μία φορά {#sending-it-once}

Αν σταματήσει εκεί, η γραμμή επιβιώνει. Η επόμενη εκκίνηση στέλνει ξανά το email. Ο worker στέλνει κάθε email τουλάχιστον μία φορά, και μερικές φορές δύο. Αυτό είναι το τίμημα για να μη χάνεται ποτέ κανένα. Είναι το ίδιο πρόβλημα που έλυσε [το άρθρο για τα idempotency keys](/dump/blog/idempotency-keys-and-repeated-requests/) για τα requests που επαναλαμβάνονται: η υπηρεσία email μπορεί να παραλείψει μια επανάληψη αν και οι δύο αποστολές κουβαλούν το ίδιο `Idempotency-Key`.

Μέχρι τώρα, το `HttpMailSender` έφτιαχνε νέο key σε κάθε αποστολή, με το `Guid.CreateVersion7()`. Το key πρέπει να έρχεται από τη γραμμή, ώστε να είναι το ίδιο σε κάθε προσπάθεια, πριν και μετά από μια επανεκκίνηση. Το `IMailSender.SendAsync` το παίρνει ως παράμετρο:

```csharp
public interface IMailSender
{
    Task SendAsync(OutgoingMail message, Guid idempotencyKey, CancellationToken cancellationToken);
}
```

```csharp
request.Headers.Add("Idempotency-Key", idempotencyKey.ToString());
```

και το `CompletionMail.SendAsync` περνά το `email.IdempotencyKey`. Το key είναι ξεχωριστή παράμετρος και όχι ιδιότητα του `OutgoingMail`, γιατί δεν είναι μέρος του μηνύματος: είναι ο τρόπος με τον οποίο αυτή η συγκεκριμένη παράδοση αναγνωρίζεται από την υπηρεσία email.

Για να πιαστεί η στιγμή ανάμεσα στην αποστολή και τη διαγραφή, η εκτέλεση χρησιμοποίησε αυτή την προετοιμασία:

- Η υπηρεσία email έκανε 1 s να απαντήσει.
- Η υπηρεσία email θυμόταν το key κάθε email που έστειλε.
- Πέντε γραμμές περίμεναν στην ουρά.

Μετά:

1. Η εφαρμογή πήρε `kill -9` ενώ στελνόταν το τρίτο email.
2. Η εφαρμογή ξεκίνησε ξανά.

Μετά την επανεκκίνηση, η υπηρεσία email ανέφερε:

| Key | Το email της εργασίας 13 μετά την επανεκκίνηση | Emails που έλαβε η Ada για την εργασία 13 |
|---|---|---|
| Αποθηκευμένο στη γραμμή | `DUPLICATE`, το ίδιο key ξαναφάνηκε | 1 |
| Νέο σε κάθε αποστολή | ένα δεύτερο email, με νέο key | 2 |

Με το αποθηκευμένο key, κάθε εργασία πήρε ακριβώς ένα email και στις δύο εκτελέσεις. Μια υπηρεσία email που δεν δέχεται keys θα έστελνε την επανάληψη, οπότε η εγγύηση ισχύει μόνο όσο η υπηρεσία email χρησιμοποιεί το key για να αναγνωρίζει και να παραλείπει μια επανάληψη.

Το ίδιο ισχύει για δύο αντίγραφα της εφαρμογής. Θα διάβαζαν και τα δύο τις ίδιες γραμμές. Με 10 γραμμές στην ουρά και δύο αντίγραφα που ξεκίνησαν μαζί, η υπηρεσία email δέχτηκε 20 emails. Για κάθε γραμμή, το αντίγραφο που δεν κατάφερε να κάνει το `DELETE` έκανε log μια αποτυχία για ένα email που στην πραγματικότητα είχε στείλει. Το `SELECT … FOR UPDATE SKIP LOCKED` της PostgreSQL αφήνει κάθε αντίγραφο να διεκδικεί γραμμές που δεν έχει κλειδώσει το άλλο, «για να αποφευχθεί ο ανταγωνισμός για locks όταν πολλοί καταναλωτές προσπελαύνουν έναν πίνακα που λειτουργεί σαν ουρά». Με αυτό, το ίδιο test έστειλε 10.

## Η απάντηση στο request της Ada {#back-to-adas-completion}

Ο handler έκανε await την αποστολή του email. Έτσι απάντησε στο request της Ada μόνο αφού τελείωσαν οι προσπάθειες αποστολής. Κάθε προσπάθεια και κάθε αναμονή ανάμεσά τους έρχονταν πριν από την απάντηση στο request της. Όταν απέτυχε η τελευταία προσπάθεια, πήρε το `500`, παρόλο που η εργασία της είχε αποθηκευτεί.

Τώρα το API απαντά στο request της Ada με `204` σε περίπου 0.2 δευτερόλεπτα. Το ίδιο transaction που σημειώνει την εργασία της ως ολοκληρωμένη αποθηκεύει μια γραμμή στο `pending_emails` με ένα key για το email της. Όσο η υπηρεσία email είναι πεσμένη, ο worker προσπαθεί κάθε 5 δευτερόλεπτα και κάνει log το `Completion email for task 1 failed` κάθε φορά, με το ID της εργασίας για να το βρίσκεις. Όταν η υπηρεσία email επανέλθει, το email φεύγει με το key της γραμμής. Μετά η γραμμή σβήνεται. Μια επανάληψη μετά από crash αναγνωρίζεται ως επανάληψη.

Κάθε βήμα στη διαδρομή κράτησε το email σε ένα μέρος που αντέχει περισσότερο:

| Πού περιμένει το email | Τι το χάνει |
|---|---|
| Ένα `Task.Run` στον handler | το τέλος του request ή το σταμάτημα της εφαρμογής, χωρίς τίποτα στο log |
| Ένα `Channel<T>` που το διαβάζει ένα `BackgroundService` | το σταμάτημα ή το crash της εφαρμογής |
| Μια γραμμή στο `pending_emails` | τίποτα, μέχρι να σταλεί |

Άρα ένα channel ταιριάζει σε δουλειά που αντέχεις να χάσεις, όπως η ανανέωση μιας cache που το επόμενο request θα ξανάχτιζε έτσι κι αλλιώς. Ένας πίνακας ταιριάζει σε δουλειά που πρέπει να γίνει.

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Το `_ = Task.Run(() => CompletionMail.SendAsync(id, db, mailSender, cancellationToken))` απάντησε `204` και δεν έστειλε τίποτα, χωρίς τίποτα στο log. Γιατί;** Το `db` ανήκει στο scope του request, που το ASP.NET Core κάνει dispose μόλις σταλεί η απάντηση, οπότε η αποστολή χρησιμοποίησε το ίδιο `db` μετά το dispose και πήρε `ObjectDisposedException`. Το `ObjectDisposedException` τερμάτισε ένα task που δεν έκανε await κανείς, οπότε τίποτα δεν το έκανε log.
2. **Ένα `BackgroundService` αφήνει ένα exception να ξεφύγει από το `ExecuteAsync`. Τι γίνεται με το API, και γιατί το `restart: on-failure` δεν το φέρνει πίσω;** Ο host κάνει log την αποτυχία και σταματά ολόκληρη την εφαρμογή. Η διεργασία τερματίζει με κωδικό 0, και η πολιτική `on-failure` του Docker επανεκκινεί μόνο ένα container που τερματίζει με μη μηδενικό κωδικό.
3. **Είκοσι emails περιμένουν σε ένα channel όταν τρέχει το `docker stop`. Ποια φεύγουν;** Μόνο όσα στείλει ο worker πριν τερματίσει η διεργασία: μέσα σε 10 δευτερόλεπτα, όταν το Docker στέλνει `SIGKILL`, ή νωρίτερα αν το token της αποστολής ακυρώσει τη δουλειά. Τα υπόλοιπα χάνονται, και μετά από ένα crash χάνονται όλα.
4. **Γιατί η γραμμή στο `pending_emails` αποθηκεύεται στο ίδιο transaction με το `UPDATE` της εργασίας, και γιατί κρατά ένα idempotency key;** Το transaction κάνει την αλλαγή της εργασίας και τη γραμμή όλα ή τίποτα, οπότε μια ολοκληρωμένη εργασία έχει πάντα τη γραμμή του email της. Το αποθηκευμένο key κάνει αναγνωρίσιμη για την υπηρεσία email μια επαναποστολή μετά από crash ανάμεσα στην αποστολή και τη διαγραφή, οπότε η Ada παίρνει ένα email.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- Microsoft, [Εργασίες παρασκηνίου με hosted services στο ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/host/hosted-services?view=aspnetcore-10.0), [Καλές πρακτικές για το ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/best-practices?view=aspnetcore-10.0), [Exceptions χωρίς χειρισμό από ένα BackgroundService](https://learn.microsoft.com/en-us/dotnet/core/compatibility/core-libraries/6.0/hosting-exception-handling) και [HostOptions.BackgroundServiceExceptionBehavior](https://learn.microsoft.com/en-us/dotnet/api/microsoft.extensions.hosting.hostoptions.backgroundserviceexceptionbehavior?view=net-10.0).
- Microsoft, [.NET Generic Host](https://learn.microsoft.com/en-us/dotnet/core/extensions/generic-host), για τα σήματα σταματήματος που χειρίζεται ο host.
- Microsoft, [Χρήση channels](https://learn.microsoft.com/en-us/dotnet/core/extensions/channels) και [PeriodicTimer](https://learn.microsoft.com/en-us/dotnet/api/system.threading.periodictimer?view=net-10.0).
- Microsoft, [Χειρισμός transactions](https://learn.microsoft.com/en-us/ef/core/saving/transactions) και [ExecuteUpdate και ExecuteDelete](https://learn.microsoft.com/en-us/ef/core/saving/execute-insert-update-delete) στο EF Core.
- Πηγαίος κώδικας του .NET στην v10.0.13: [BackgroundService.cs](https://github.com/dotnet/runtime/blob/v10.0.13/src/libraries/Microsoft.Extensions.Hosting.Abstractions/src/BackgroundService.cs), [HostOptions.cs](https://github.com/dotnet/runtime/blob/v10.0.13/src/libraries/Microsoft.Extensions.Hosting/src/HostOptions.cs), [ChannelReader.cs](https://github.com/dotnet/runtime/blob/v10.0.13/src/libraries/System.Threading.Channels/src/System/Threading/Channels/ChannelReader.cs), και το [RequestServicesFeature.cs](https://github.com/dotnet/aspnetcore/blob/v10.0.13/src/Http/Http/src/Features/RequestServicesFeature.cs) του ASP.NET Core.
- Docker, [docker container stop](https://docs.docker.com/reference/cli/docker/container/stop/), [Compose stop_grace_period](https://docs.docker.com/reference/compose-file/services/#stop_grace_period) και [Αυτόματη εκκίνηση containers](https://docs.docker.com/engine/containers/start-containers-automatically/).
- PostgreSQL, [Σύνταξη κλειδώματος στο SELECT](https://www.postgresql.org/docs/18/sql-select.html#SQL-FOR-UPDATE-SHARE).
