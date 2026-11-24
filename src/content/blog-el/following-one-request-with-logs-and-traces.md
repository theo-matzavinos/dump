---
title: "Ποιες από αυτές τις γραμμές είναι της Ada; Πώς ακολουθείς ένα request με logs και traces στο ASP.NET Core"
description: "Γιατί οι εγγραφές του log από δύο requests καταλήγουν ανακατεμένες χωρίς τίποτα να τις συνδέει με ένα request, πώς το trace ID που δίνει το ASP.NET Core σε κάθε request ξεχωρίζει τις γραμμές του από το log και φτάνει, μαζί με τις κλήσεις του request, στις άλλες υπηρεσίες, και πώς το OpenTelemetry και το Jaeger κάνουν αυτό το request ένα χρονολόγιο που δείχνει πού πήγε ο χρόνος του."
pubDate: "2026-10-21T10:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - observability
audience:
  - backend
---

Η υπηρεσία email μέσα από την οποία το task board στέλνει τα emails ολοκλήρωσης είναι εκτός λειτουργίας. Απαντά σε κάθε request με `503 Service Unavailable`. Την ίδια στιγμή, η Ada ολοκληρώνει την εργασία 1 και η Grace την εργασία 2:

```text
ada    POST /tasks/1/complete    500 Internal Server Error    10.1 s
grace  POST /tasks/2/complete    500 Internal Server Error    10.9 s
```

Και οι δύο εργασίες είναι ολοκληρωμένες στη βάση δεδομένων. Δεν έφυγε κανένα email. Σε αυτά τα 11 δευτερόλεπτα το task board έγραψε 48 εγγραφές στο log. Οι εγγραφές των δύο requests είναι ανακατεμένες. Ένα κομμάτι τους:

```text
info: System.Net.Http.HttpClient.IMailSender.ClientHandler[101]
      Received HTTP response headers after 79.6727ms - 503
info: System.Net.Http.HttpClient.IMailSender.ClientHandler[101]
      Received HTTP response headers after 79.6736ms - 503
warn: Polly[3]
      Execution attempt. Source: 'IMailSender-standard//Standard-Retry', Operation Key: '', Result: '503', Handled: 'True', Attempt: '0', Execution Time: 90.4385ms
warn: Polly[3]
      Execution attempt. Source: 'IMailSender-standard//Standard-Retry', Operation Key: '', Result: '503', Handled: 'True', Attempt: '0', Execution Time: 90.4388ms
…
fail: Microsoft.AspNetCore.Server.Kestrel[13]
      Connection id "0HNPF88QU28VU", Request id "0HNPF88QU28VU:00000001": An unhandled exception was thrown by the application.
      System.Net.Http.HttpRequestException: Response status code does not indicate success: 503 (Service Unavailable).
```

Καμία από τις εγγραφές δεν αναφέρει:

- μια εργασία
- έναν χρήστη
- το request στο οποίο ανήκει

Η Ada ρωτά τι έγινε όταν ολοκλήρωσε την εργασία της. Για να της απαντήσεις χρειάζεσαι δύο πράγματα που αυτό το log δεν δείχνει ακόμα: ποιες από αυτές τις γραμμές είναι δικές της, και πού πήγαν τα 10 δευτερόλεπτά της.

Θα χρειαστείς:

- [το άρθρο για τα idempotency keys](/dump/blog/idempotency-keys-and-repeated-requests/) για την υπηρεσία email και τον resilience handler που ξαναστέλνει τα requests της
- [το άρθρο για τις ρυθμίσεις](/dump/blog/configuration-and-secrets/) για το `appsettings.json` και τις μεταβλητές περιβάλλοντος όπως η `Mail__ApiKey`
- [το άρθρο για το HTTP](/dump/blog/http-from-tcp-to-fetch/) για τα headers
- [το άρθρο για το Docker](/dump/blog/docker-behind-the-scenes/) για να τρέξεις ένα container

Το `jq`, ένα εργαλείο γραμμής εντολών που φιλτράρει JSON, εμφανίζεται σε δύο εντολές.

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Τι δείχνει σήμερα το log](#what-the-log-shows-today)
3. [Οι γραμμές ενός request](#one-requests-lines)
4. [Οι δικές σου γραμμές στο log](#your-own-log-lines)
5. [Από πού έρχεται το trace ID](#where-the-trace-id-comes-from)
6. [Το request ως χρονολόγιο](#the-request-as-a-timeline)
7. [Πώς δίνεις το trace ID στον client](#giving-the-trace-id-to-the-client)
8. [Πίσω στην εργασία που ολοκλήρωσε η Ada](#back-to-adas-completion)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- EF Core 10.0.4
- Npgsql 10.0.3
- τα πακέτα του OpenTelemetry που αναφέρονται παρακάτω
- PostgreSQL 18.6
- Keycloak 26.8.1
- Jaeger 2.22.0

Το API τρέχει στο περιβάλλον `Production`.

Ο κώδικας ξεκινά από το task board όπως είναι στο τέλος του [άρθρου για τις ρυθμίσεις](/dump/blog/configuration-and-secrets/). Το [άρθρο για τον κώδικα σε layers και σε slices](/dump/blog/layered-and-sliced-code-organization/) και το [άρθρο για τα endpoints](/dump/blog/resource-style-and-action-style-endpoints/) συγκρίνουν τη δομή του και το στιλ των endpoints του με τις εναλλακτικές. Το API τρέχει με το κλειδί της υπηρεσίας email σε μια μεταβλητή περιβάλλοντος:

```bash
Mail__ApiKey=mail-local-only Auth__RequireHttpsMetadata=false dotnet run --project TaskBoard
```

Η δοκιμαστική υπηρεσία email απαντά `503` σε κάθε request. Τυπώνει επίσης το header `traceparent` κάθε request που δέχεται, κάτι που θα μετρήσει αργότερα. Με ένα token για την καθεμία από το Keycloak, όπως στο [άρθρο για τα tokens](/dump/blog/what-an-api-must-check-in-a-token/), η Ada και η Grace ολοκληρώνουν τις εργασίες τους την ίδια στιγμή:

```bash
curl -s -X POST -H "Authorization: Bearer $ADA" http://localhost:5000/tasks/1/complete &
curl -s -X POST -H "Authorization: Bearer $GRACE" http://localhost:5000/tasks/2/complete
```

Αυτά είναι εκτός του θέματος αυτού του άρθρου:

- τα metrics
- τα προϊόντα που αποθηκεύουν logs και ψάχνουν σε αυτά
- ένας OpenTelemetry Collector
- το Jaeger με αποθήκευση που επιβιώνει από μια επανεκκίνηση
- το tracing κώδικα μέσα στον browser
- τα δικά σου spans
- οι στρατηγικές sampling
- το Kubernetes

## Τι δείχνει σήμερα το log {#what-the-log-shows-today}

Κάθε εγγραφή ξεκινά με μια γραμμή όπως η `warn: Polly[3]`:

- Το **επίπεδο** (level) λέει πόσο σοβαρή είναι η εγγραφή:
  - `info` για κανονικά γεγονότα
  - `warn` για κάτι απρόσμενο που η εφαρμογή χειρίστηκε
  - `fail` για ένα σφάλμα
- Η **κατηγορία** (category) ονομάζει τον logger που την έγραψε, συνήθως με το όνομα της κλάσης ή της βιβλιοθήκης:
  - `Microsoft.EntityFrameworkCore.Database.Command` για το SQL του EF Core
  - `System.Net.Http.HttpClient.IMailSender.ClientHandler` για τα requests του client της υπηρεσίας email
  - `Polly` για τον resilience handler
- Ο αριθμός μέσα στις αγκύλες είναι το event ID, που δείχνει το είδος του μηνύματος μέσα στην κατηγορία.

Το μήνυμα ακολουθεί στις επόμενες γραμμές. Το `appsettings.json` καθορίζει ποιες εγγραφές θα μπουν στο log:

```json
"Logging": {
  "LogLevel": {
    "Default": "Information",
    "Microsoft.AspNetCore": "Warning",
    "Microsoft.AspNetCore.Authentication": "Information"
  }
}
```

Κάθε κατηγορία γράφει εγγραφές στο επίπεδό της και πάνω από αυτό. Το `Microsoft.AspNetCore` είναι στο `Warning`, οπότε οι εγγραφές `Request starting` και `Request finished` του ίδιου του ASP.NET Core μένουν έξω.

Οι 48 εγγραφές για τις δύο ολοκληρώσεις ήταν:

- 12 για SQL. Το EF Core και το Npgsql καταγράφουν το καθένα κάθε εντολή, οπότε καθεμία από τις 3 εντολές μιας ολοκλήρωσης εμφανίζεται δύο φορές ανά request. Το EF Core δείχνει τις τιμές των παραμέτρων ως `'?'`, όπως εξηγεί το [EF Core στο παρασκήνιο](/dump/blog/ef-core-behind-the-scenes/).
- 20 από τον client της υπηρεσίας email: η αρχή και το τέλος κάθε email, και μία γραμμή αποστολής και μία γραμμή λήψης για καθεμία από τις 8 προσπάθειες.
- 14 από το Polly: μια εγγραφή `Execution attempt` για κάθε προσπάθεια, και μια εγγραφή `OnRetry` πριν από κάθε retry.
- 2 σφάλματα από τον Kestrel, τον web server μέσα στο ASP.NET Core, ένα για κάθε `500`. Το καθένα έχει το stack trace.

Τα retries είναι όλα εκεί. Τίποτα όμως δεν συνδέει μια προσπάθεια με ένα request. Οι δύο εγγραφές `Received HTTP response headers` της αρχής αναφέρουν σχεδόν τον ίδιο χρόνο, 79.6727 ms και 79.6736 ms. Οποιαδήποτε από τις δύο θα μπορούσε να είναι της Ada. Τα σφάλματα του Kestrel αναφέρουν ένα connection ID και ένα request ID. Το καθένα από αυτά όμως εμφανίστηκε ακριβώς μία φορά στο log, μέσα στο ίδιο το σφάλμα. Επίσης μια εγγραφή απλώνεται σε πολλές γραμμές, οπότε αν ψάξεις στο αρχείο μια λέξη παίρνεις κομμάτια από εγγραφές.

Άρα οι γραμμές των retries δεν λένε ποιο request τις έγραψε. Τίποτα δεν τις συνδέει με το σφάλμα ή με την Ada.

## Οι γραμμές ενός request {#one-requests-lines}

Το ASP.NET Core το ξέρει ήδη. Όσο χειρίζεται ένα request, κρατά μερικές τιμές που το σύστημα logging προσθέτει σε κάθε εγγραφή που γράφεται κατά τη διάρκεια αυτού του request. Κάθε τέτοιο σύνολο τιμών είναι ένα **scope**. Για κάθε request, το ASP.NET Core ανοίγει τρία:

- ένα με `SpanId`, `TraceId` και `ParentId`
- ένα με `ConnectionId`
- ένα με `RequestPath` και `RequestId`

Η κονσόλα τυπώνει τα scopes μόνο όταν είναι ενεργό το `IncludeScopes`.

Με το `IncludeScopes` ενεργό στην προεπιλεγμένη μορφή της κονσόλας, μέσω `Logging__Console__FormatterName=simple` και `Logging__Console__FormatterOptions__IncludeScopes=true`, κάθε εγγραφή πήρε μία γραμμή ακόμα:

```text
info: Microsoft.EntityFrameworkCore.Database.Command[20101]
      => SpanId:a8fd8c5c3861ef39, TraceId:6c946b7eddbea84e5489dbe3aa52e114, ParentId:0000000000000000 => ConnectionId:0HNPF89DK31F4 => RequestPath:/tasks/1/complete RequestId:0HNPF89DK31F4:00000001
      Executed DbCommand (2ms) [Parameters=[@keycloakId='?'], CommandType='Text', CommandTimeout='30']
```

Το **trace ID** είναι ένα τυχαίο δεκαεξαδικό ID 32 ψηφίων που δίνει το ASP.NET Core σε κάθε εισερχόμενο request. Καθεμία από τις 48 εγγραφές είχε ένα από δύο trace IDs. Σε κάθε trace ID αντιστοιχούσαν 24 εγγραφές. Το `grep 6c946b7eddbea84e5489dbe3aa52e114` όμως επέστρεψε μόνο τις 24 γραμμές των scopes, όχι τις εγγραφές, επειδή το scope και το μήνυμα βρίσκονται σε διαφορετικές γραμμές.

Η μορφή JSON της κονσόλας γράφει κάθε εγγραφή σε μία γραμμή. Στο `appsettings.json`, δίπλα στο `LogLevel`:

```json
"Console": {
  "FormatterName": "json",
  "FormatterOptions": {
    "IncludeScopes": true,
    "TimestampFormat": "yyyy-MM-ddTHH:mm:ss.fffZ",
    "UseUtcTimestamp": true
  }
}
```

Τι να προσέξεις:

- Το `IncludeScopes` μπαίνει κάτω από το `FormatterOptions`. Το `FormatterOptions` ισχύει μόνο όταν έχει οριστεί το `FormatterName`. Οι δύο άλλοι συνδυασμοί δεν τύπωσαν κανένα scope: το `FormatterOptions` χωρίς `FormatterName`, και το `"Console": { "IncludeScopes": true }`, η μορφή που δίνει η σελίδα της Microsoft για το logging στο ASP.NET Core, μαζί με `FormatterName` `json`.
- Χωρίς `TimestampFormat` οι εγγραφές δεν έχουν καθόλου χρονοσφραγίδα. Χωρίς `UseUtcTimestamp` η ώρα είναι η τοπική ώρα του server.

Μία από τις εγγραφές του request της Ada, μια εγγραφή του Polly, εδώ μορφοποιημένη σε πολλές γραμμές:

```json
{
  "Timestamp": "2026-10-21T07:10:59.135Z",
  "EventId": 3,
  "LogLevel": "Warning",
  "Category": "Polly",
  "Message": "Execution attempt. Source: 'IMailSender-standard//Standard-Retry', Operation Key: '', Result: '503', Handled: 'True', Attempt: '0', Execution Time: 85.8695ms",
  "State": { "Result": 503, "Handled": true, "Attempt": 0, "ExecutionTimeMs": 85.8695, … },
  "Scopes": [
    { "SpanId": "e3a0499122c7c3cb", "TraceId": "8450ab70f988307f280430dce4b12a3f", "ParentId": "0000000000000000", … },
    { "ConnectionId": "0HNPF89Q0UDLR", … },
    { "RequestId": "0HNPF89Q0UDLR:00000001", "RequestPath": "/tasks/1/complete", … },
    { "HttpMethod": "POST", "Uri": "http://localhost:5299/messages", … }
  ]
}
```

Το τελευταίο scope έρχεται από τον client της υπηρεσίας email, που ανοίγει ένα δικό του γύρω από κάθε request που στέλνει. Το `BeginScope` επιτρέπει στον δικό σου κώδικα να κάνει το ίδιο: να προσθέσει μια τιμή σε κάθε εγγραφή που γράφεται μέσα του.

Με μία εγγραφή ανά γραμμή, κάθε εγγραφή που περιέχει το `/tasks/1/complete` δείχνει το trace ID της Ada. Το `grep 8450ab70f988307f280430dce4b12a3f` επέστρεψε ακριβώς 24 εγγραφές:

- τις 6 για τις τρεις εντολές SQL της
- τις 10 από τον client της υπηρεσίας email
- τις 7 από το Polly
- το σφάλμα του Kestrel

Οι 24 της Grace είχαν το άλλο trace ID.

Αυτές οι γραμμές δείχνουν τα retries της Ada και το σφάλμα της. Τίποτα μέσα τους όμως δεν λέει ότι η εργασία της άλλαξε πριν αποτύχει το email, ή ότι ήταν εκείνη που την ολοκλήρωνε. Το endpoint της ολοκλήρωσης μπορεί να γράψει μια δική του εγγραφή που καταγράφει ποιος ολοκλήρωσε ποια εργασία, και πότε. Η αποτυχία του email βρίσκεται ήδη σε ξεχωριστές εγγραφές, και το trace ID τις συνδέει με αυτή τη νέα εγγραφή.

## Οι δικές σου γραμμές στο log {#your-own-log-lines}

Το endpoint της ολοκλήρωσης γράφει τη δική του εγγραφή μόλις ολοκληρωθεί η εργασία. Ο κώδικας παίρνει έναν logger από το dependency injection: συνήθως ένα `ILogger<T>`, που η κατηγορία του είναι το όνομα του `T`. Το `CompleteTask` όμως είναι στατική κλάση. Το `ILogger<CompleteTask>` δεν κάνει compile (`CS0718: static types cannot be used as type arguments`). Γι' αυτό το `Handle` παίρνει ένα `ILoggerFactory` και φτιάχνει έναν logger με κατηγορία `CompleteTask`:

```csharp
public static async Task<Results<NoContent, NotFound, ForbidHttpResult>> Handle(int id, ClaimsPrincipal user, TaskBoardDb db, TimeProvider clock, IMailSender mailSender, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
{
    …
    if (changed == 1)
    {
        loggerFactory.CreateLogger(nameof(CompleteTask)).LogInformation("Task {TaskId} completed by user {UserId}", id, callerId);
        await CompletionMail.SendAsync(id, db, mailSender, cancellationToken);
        return TypedResults.NoContent();
    }
    …
}
```

Το πρώτο όρισμα είναι ένα **message template**, όχι ένα τελικό μήνυμα. Κάθε `{Name}` είναι μια θέση για μια τιμή. Τα ορίσματα μετά το template γεμίζουν τις θέσεις με τη σειρά. Η εγγραφή για την εργασία που ολοκλήρωσε η Ada:

```json
"Message": "Task 1 completed by user 1001",
"State": { "TaskId": 1, "UserId": 1001, "{OriginalFormat}": "Task {TaskId} completed by user {UserId}" }
```

Το μήνυμα διαβάζεται όπως πριν. Το `State` κρατά επίσης κάθε τιμή ως ξεχωριστό πεδίο. Όταν στο `LogInformation` δόθηκε αντί για template ένα string με interpolation, όπως στο `LogInformation($"Task {id} completed by user {callerId}")`, το μήνυμα βγήκε ίδιο. Το `State` όμως κράτησε μόνο το τελικό κείμενο:

```json
"State": { "{OriginalFormat}": "Task 1 completed by user 1001" }
```

Το build δεν έδωσε καμία προειδοποίηση για την εκδοχή με interpolation. Ο κανόνας του analyzer γι' αυτήν, ο CA2254, είναι μόνο πρόταση από προεπιλογή στο .NET 10. Ο οδηγός της Microsoft για το logging προτείνει templates: «Τα ίδια τα ορίσματα περνούν στο σύστημα logging, όχι μόνο το μορφοποιημένο message template.»

Με τις τιμές ως πεδία, ένα εργαλείο μπορεί να επιλέγει με βάση αυτές αντί να ψάχνει κείμενο. Δύο εντολές βρίσκουν το request της Ada μόνο από το ID της εργασίας της:

```bash
jq -r 'select(.State.TaskId == 1) | .Scopes[0].TraceId' taskboard.log
grep 08c0ec21f2a975f7c131ac764949b61b taskboard.log
```

Η πρώτη εντολή τύπωσε ένα trace ID. Η δεύτερη επέστρεψε 25 εγγραφές: τις 24 από πριν και τη νέα, που γράφτηκε αμέσως μετά το `UPDATE`.

Η εγγραφή ονομάζει τον χρήστη με το αριθμητικό ID του task board, όχι με τη διεύθυνση email. Τα logs αντιγράφονται, φυλάσσονται και τα διαβάζουν περισσότεροι άνθρωποι από όσους τη βάση δεδομένων. Γι' αυτό ό,τι προσθέτεις σε αυτά πρέπει να αναγνωρίζει πράγματα χωρίς να κουβαλά προσωπικά δεδομένα ή μυστικά. Μια αναζήτηση σε όλο το log αυτής της εκτέλεσης δεν βρήκε κανένα από αυτά:

- οποιοδήποτε κομμάτι του token της Ada
- ένα κλειδί της υπηρεσίας email
- μια διεύθυνση email
- έναν κωδικό πρόσβασης

Όπως διαπίστωσε το [άρθρο για τις ρυθμίσεις](/dump/blog/configuration-and-secrets/#the-key-in-production), οι βιβλιοθήκες τα αφήνουν ήδη έξω. Οι δικές σου εγγραφές πρέπει να κάνουν το ίδιο.

Τα tests που καλούν απευθείας το `CompleteTask.Handle` περνούν τώρα ως νέο όρισμα το `NullLoggerFactory.Instance`, ένα factory του οποίου οι loggers πετούν τα πάντα. Πέρασαν και τα 17 tests.

Μέχρι εδώ χρησιμοποίησες το trace ID για να ομαδοποιήσεις γραμμές στο log του ίδιου του task board. Το ίδιο ID φτάνει επίσης στην υπηρεσία email, σε ένα header που προσθέτει ο client της υπηρεσίας email.

## Από πού έρχεται το trace ID {#where-the-trace-id-comes-from}

Το .NET χρησιμοποιεί ένα `Activity`, από το `System.Diagnostics`, για να αναπαραστήσει ένα κομμάτι δουλειάς. Όταν φτάνει ένα request, το ASP.NET Core ξεκινά ένα γι' αυτό. Όσο τρέχει το request, αυτό το `Activity` είναι το τρέχον. Ένα `Activity` έχει δύο IDs:

- Ένα **trace ID**, κοινό σε όλη τη δουλειά που προκαλεί ένα request. Αν κανένας καλών δεν έστειλε ένα, δημιουργείται ένα νέο τυχαίο.
- Ένα **span ID**, ένα δεκαεξαδικό ID 16 ψηφίων γι' αυτό το ένα κομμάτι δουλειάς. Το καθιερωμένο όνομα για ένα κομμάτι δουλειάς με αρχή και τέλος είναι **span**.

Το σύστημα logging αντιγράφει τα IDs του τρέχοντος `Activity` στο πρώτο scope. Από εκεί ήρθαν τα `TraceId` και `SpanId` σε κάθε εγγραφή. Το `ParentId` είναι το span ID της δουλειάς που προκάλεσε το τρέχον `Activity`. Η τιμή του έρχεται από το header `traceparent` του καλούντος, που περιγράφεται παρακάτω. Αν βλέπεις μόνο μηδενικά, το request έφτασε χωρίς αυτό το header.

Όταν ο client της υπηρεσίας email στέλνει ένα request ενώ υπάρχει τρέχον `Activity`, ξεκινά ένα θυγατρικό `Activity` γι' αυτό το request. Το θυγατρικό έχει το ίδιο trace ID και νέο span ID. Ο client της υπηρεσίας email προσθέτει επίσης ένα header στο request. Το πρότυπο W3C Trace Context ορίζει αυτό το header: «The traceparent HTTP header field identifies the incoming request in a tracing system. It has four fields: version, trace-id, parent-id, trace-flags». Το `parent-id` είναι το span ID του request που στέλνεται. Στο .NET 10 αυτή η μορφή του W3C είναι η προεπιλογή.

Η δοκιμαστική υπηρεσία email τύπωσε το header κάθε request που δέχτηκε. Οι τέσσερις προσπάθειες της Ada, κομμένες ώστε να μείνει μόνο το header:

```text
07:11:45.103 traceparent=00-08c0ec21f2a975f7c131ac764949b61b-5b47dc311bf2e35b-00
07:11:46.290 traceparent=00-08c0ec21f2a975f7c131ac764949b61b-3841cbc40098e07f-00
07:11:48.159 traceparent=00-08c0ec21f2a975f7c131ac764949b61b-872d7a24b335b422-00
07:11:53.206 traceparent=00-08c0ec21f2a975f7c131ac764949b61b-cb5bda87b400cf10-00
```

Τι να προσέξεις:

- Το δεύτερο πεδίο είναι το trace ID της Ada, αυτό που βρήκε το `jq` στο log του task board. Τίποτα στον κώδικα του task board δεν το στέλνει. Ο client της υπηρεσίας email το κάνει μόνος του.
- Το τρίτο πεδίο διαφέρει σε κάθε προσπάθεια, επειδή κάθε retry είναι ένα νέο request με δικό του span.
- Το τελευταίο πεδίο, τα flags, λέει αν το trace καταγράφεται. Το `00` σημαίνει ότι δεν καταγράφεται. Τίποτα στο task board δεν κρατά ακόμα spans.

Η δοκιμαστική υπηρεσία τυπώνει το header επειδή είναι δοκιμαστική. Μια πραγματική υπηρεσία email τη διαχειρίζεται κάποιος άλλος. Το αν καταγράφει το header είναι δική του απόφαση.

Οι χρονοσφραγίδες στο log δείχνουν πότε γράφτηκε κάθε γραμμή. Το να βγάλεις όμως από 25 χρονοσφραγίδες πού πήγαν 10 δευτερόλεπτα είναι αριθμητική. Ένα καταγεγραμμένο trace δείχνει πού πήγε ο χρόνος ενός request ως χρονολόγιο.

## Το request ως χρονολόγιο {#the-request-as-a-timeline}

Το **OpenTelemetry** είναι ένα ανοιχτό πρότυπο, με μια βιβλιοθήκη για κάθε γλώσσα, για τη συλλογή traces και άλλης telemetry από μια εφαρμογή και την αποστολή τους σε ένα εργαλείο που τα δείχνει. Η βιβλιοθήκη του για .NET:

- ακούει τα αντικείμενα `Activity` που ήδη δημιουργεί το .NET
- καταγράφει το καθένα ως span με τον χρόνο έναρξης, τη διάρκεια και τις λεπτομέρειές του
- στέλνει τα ολοκληρωμένα spans μέσω OTLP, του πρωτοκόλλου του OpenTelemetry

Πέντε πακέτα:

```bash
dotnet add TaskBoard package OpenTelemetry.Extensions.Hosting --version 1.20.1
dotnet add TaskBoard package OpenTelemetry.Instrumentation.AspNetCore --version 1.20.0
dotnet add TaskBoard package OpenTelemetry.Instrumentation.Http --version 1.20.0
dotnet add TaskBoard package OpenTelemetry.Exporter.OpenTelemetryProtocol --version 1.20.1
dotnet add TaskBoard package Npgsql.OpenTelemetry --version 10.0.3
```

και μία καταχώριση στο `Program.cs`, με `using Npgsql;`, `using OpenTelemetry.Resources;` και `using OpenTelemetry.Trace;` στην κορυφή:

```csharp
builder.Services.AddOpenTelemetry()
    .ConfigureResource(resource => resource.AddService("taskboard"))
    .WithTracing(tracing => tracing
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddNpgsql()
        .AddOtlpExporter());
```

Τι να προσέξεις:

- Το `AddService("taskboard")` δίνει όνομα στην εφαρμογή μέσα στα traces. Χωρίς αυτό, το Jaeger έδειχνε το task board ως `unknown_service:dotnet`.
- Οι τρεις γραμμές `Add…` επιλέγουν τι γίνεται span:
  - κάθε request που δέχεται το task board
  - κάθε request που στέλνουν οι `HttpClient` του
  - κάθε εντολή που τρέχει το Npgsql

  Το OpenTelemetry έχει επίσης ένα πακέτο για το EF Core. Είναι ακόμα σε beta. Τα spans του Npgsql περιέχουν ήδη το SQL.
- Το `AddOtlpExporter()` στέλνει τα spans στο `localhost:4317` από προεπιλογή. Βρίσκεται μέσα στο `WithTracing`, οπότε στέλνει μόνο traces. Το συντομότερο `UseOtlpExporter()` στέλνει επίσης logs και metrics. Το Jaeger απορρίπτει τα logs. Αυτή η αποτυχία δεν τύπωσε τίποτα στο log της εφαρμογής. Εμφανίστηκε μόνο στο αρχείο διαγνωστικών του ίδιου του OpenTelemetry, ως `unknown service opentelemetry.proto.collector.logs.v1.LogsService`.

Το **Jaeger** είναι ένα εργαλείο ανοιχτού κώδικα που δέχεται traces και τα δείχνει. Η σελίδα του για τα πρώτα βήματα το τρέχει με μία εντολή. Εδώ η εντολή δημοσιεύει μόνο τα ports για τη σελίδα web του και για το OTLP, ανοιχτά μόνο σε αυτό το μηχάνημα:

```bash
docker run --rm --name jaeger \
  -p 127.0.0.1:16686:16686 -p 127.0.0.1:4317:4317 -p 127.0.0.1:4318:4318 \
  cr.jaegertracing.io/jaegertracing/jaeger:2.22.0
```

Το Jaeger κρατά τα traces στη μνήμη, οπότε χάνονται όταν σταματά το container. Η σελίδα του είναι στο `http://localhost:16686`. Αν προτιμάς να βλέπεις logs και traces σε ένα σημείο, το dashboard του Aspire της Microsoft τρέχει επίσης σε container και δέχεται μέσω OTLP τόσο logs όσο και traces.

Μετά τις ίδιες δύο ολοκληρώσεις, το Jaeger έδειξε το request της Ada ως ένα trace με εννέα spans. Το Jaeger σχεδιάζει κάθε span ως μπάρα σε έναν άξονα χρόνου. Αυτό είναι το ίδιο trace ως κείμενο, με την αρχή κάθε span μετρημένη από την αρχή του request:

```text
   start   duration  span
     0 ms   8910 ms  POST /tasks/{id:int}/complete    500
    82 ms      4 ms    CONNECT taskboard
    87 ms      1 ms    postgresql  SELECT u.id …
   107 ms      2 ms    postgresql  UPDATE tasks AS t …
   133 ms      1 ms    postgresql  SELECT t.title …
   154 ms     76 ms    POST                           503
  1974 ms      2 ms    POST                           503
  4314 ms      1 ms    POST                           503
  8908 ms      1 ms    POST                           503
```

Τι να προσέξεις:

- Το πάνω span είναι το request που δέχτηκε το task board. Κάθε άλλο span είναι θυγατρικό του. Όλα έχουν το trace ID της Ada.
- Η δουλειά στη βάση δεδομένων πήρε συνολικά λιγότερο από 10 ms. Η εργασία άλλαξε στα 107 ms.
- Κάθε προσπάθεια αποστολής email είναι το δικό της span `POST`. Ο resilience handler δεν φτιάχνει δικά του spans, οπότε τα retries εμφανίζονται ως τέσσερα αδελφά requests.
- Τα κενά ανάμεσα στις προσπάθειες είναι οι αναμονές του handler: 1.7, 2.3 και 4.6 δευτερόλεπτα. Μαζί είναι περίπου τα 8.7 από τα 8.9 δευτερόλεπτα. Ο handler προσθέτει τυχαιότητα στις αναμονές του, οπότε κάθε εκτέλεση παίρνει διαφορετικό χρόνο. Αυτή η εκτέλεση πήρε 8.9 δευτερόλεπτα, και αυτή της αρχής 10.1.
- Το Npgsql ονομάζει το span κάθε εντολής `postgresql`. Το SQL βρίσκεται στη λεπτομέρεια `db.query.text` του span, με ονόματα παραμέτρων με `@` και χωρίς τιμές.

Η δοκιμαστική υπηρεσία δεχόταν τώρα headers `traceparent` που τελείωναν σε `-01`, που σημαίνει ότι το trace καταγράφεται. Το parent ID του καθενός ήταν το span ID του αντίστοιχου span `POST` στο Jaeger.

Ο προεπιλεγμένος **sampler**, το κομμάτι που αποφασίζει ποια traces καταγράφονται, καταγράφει κάθε request, εκτός αν το `traceparent` του καλούντος λέει ότι το trace δεν καταγράφεται. Οι υπηρεσίες με πολλή κίνηση καταγράφουν μόνο ένα μέρος, κάτι που είναι εκτός αυτού του άρθρου.

Το request της Ada είναι τώρα 25 εγγραφές στο log που τις συνδέει ένα trace ID, συν ένα trace. Κάποιες ομάδες καταγράφουν ένα request με τον αντίθετο τρόπο: συγκεντρώνουν κάθε στοιχείο του σε μία εγγραφή, που γράφεται όταν τελειώνει το request. Η Stripe το λέει canonical log line: τα requests «βγάζουν στο τέλος μία μεγάλη γραμμή log που μαζεύει όλη τη βασική telemetry τους σε ένα σημείο». Το «Logging Sucks» του Boris Tane το λέει wide event: «Ένα μοναδικό log event, πλούσιο σε context, που βγαίνει ανά request ανά υπηρεσία.»

Αυτά είναι και τα δύο για το request της Ada. Οι 25 εγγραφές της, κομμένες ώστε να μείνουν η ώρα, το τέλος της κατηγορίας και το μήνυμα:

```text
07:12:38.323  Database.Command  Executed DbCommand (1ms) … SELECT u.id …
07:12:38.323  Npgsql.Command    Command execution completed (duration=1ms): SELECT u.id …
07:12:38.343  Npgsql.Command    Command execution completed (duration=1ms): UPDATE tasks AS t …
07:12:38.344  Database.Command  Executed DbCommand (5ms) … UPDATE tasks AS t …
07:12:38.345  CompleteTask      Task 1 completed by user 1001
…             18 more: the query for the email, then the mail client and Polly for four attempts, each answered 503
07:12:47.144  LogicalHandler    End processing HTTP request after 8773.4755ms - 503
07:12:47.145  Kestrel           … An unhandled exception was thrown by the application.
```

Τα ίδια στοιχεία ως ένα wide event, γραμμένο με το χέρι από αυτό το log και το trace, αφού το task board δεν γράφει τέτοιο:

```json
{"timestamp":"2026-10-21T07:12:38.235Z","trace_id":"10be46495b8b3a779d9b91779a9d1c5c","route":"POST /tasks/{id:int}/complete","status":500,"duration_ms":8910,"user_id":1001,"task_id":1,"task_completed":true,"db_statements":3,"mail_attempts":4,"mail_last_status":503,"mail_wait_ms":8675,"error":"HttpRequestException: Response status code does not indicate success: 503 (Service Unavailable)."}
```

Τι να προσέξεις:

- Οι 25 εγγραφές είναι ό,τι έγραφε ο κώδικας στην πορεία. Μόνο το trace ID τις ομαδοποιεί. Το wide event έρχεται ήδη ομαδοποιημένο, με κάθε στοιχείο ως πεδίο. Έτσι το «για ποιους χρήστες απέτυχε σήμερα το request ολοκλήρωσης εργασίας εξαιτίας της υπηρεσίας email» γίνεται ένα φίλτρο πάνω σε ένα είδος εγγραφής, αντί να ομαδοποιείς 25 εγγραφές για κάθε request.
- Κάτι πρέπει να μαζέψει αυτά τα στοιχεία κατά τη διάρκεια του request και να γράψει τη γραμμή στο τέλος. Το ASP.NET Core δεν το κάνει. Το πιο κοντινό που καταγράφει μόνο του είναι το πάνω span του trace. Αυτό το span έχει:
  - το route
  - το status
  - τη διάρκεια
  - το σφάλμα

  Το πάνω span δεν έχει:
  - τον χρήστη
  - την εργασία
  - τις προσπάθειες αποστολής email
- Για να κάνεις ερωτήματα σε πολλά requests με βάση αυτά τα πεδία χρειάζεσαι ένα σύστημα αποθήκευσης φτιαγμένο γι' αυτό, κάτι που είναι εκτός αυτού του άρθρου.

Το trace απαντά πού πήγε ο χρόνος της Ada, αν έχεις το trace ID της. Ο browser της Ada όμως πήρε μόνο ένα `500` με άδειο body. Τίποτα μέσα του δεν της δίνει ένα ID για να το δώσει παρακάτω.

## Πώς δίνεις το trace ID στον client {#giving-the-trace-id-to-the-client}

Το task board καταχωρεί ήδη το `AddProblemDetails()`. Μία γραμμή ακόμα, αμέσως μετά το `builder.Build()`, πιάνει τα exceptions που δεν χειρίστηκε κανένα endpoint και απαντά με ένα body problem details:

```csharp
app.UseExceptionHandler();
```

Τώρα, όταν απέτυχε το request ολοκλήρωσης της Ada, το API απάντησε:

```text
HTTP/1.1 500 Internal Server Error
Content-Type: application/problem+json

{"type":"https://tools.ietf.org/html/rfc9110#section-15.6.1","title":"An error occurred while processing your request.","status":500,"traceId":"00-0bbcfa6dfa38aebd596adac87f881cf4-ce63f23aa85901b1-01"}
```

Τι να προσέξεις:

- Το `traceId` είναι το ID του τρέχοντος `Activity`, στην ίδια μορφή με το `traceparent`. Το μεσαίο κομμάτι είναι το trace ID. Το κομμάτι μετά από αυτό είναι το span ID του πάνω span του request.
- Η απάντηση δεν λέει τίποτα άλλο για το σφάλμα: ούτε μήνυμα του exception ούτε stack trace.
- Η εγγραφή του σφάλματος στο log έρχεται τώρα από το `Microsoft.AspNetCore.Diagnostics.ExceptionHandlerMiddleware` αντί για τον Kestrel, με το ίδιο trace ID.

Μια σελίδα μπορεί να δείξει το ID δίπλα στο μήνυμα σφάλματος, ώστε η Ada να μπορεί να το δώσει παρακάτω. Πάρε το μεσαίο κομμάτι του ID. Αν επικολλήσεις αυτό το κομμάτι στο πεδίο «Lookup by Trace ID» του Jaeger, ή αν ανοίξεις το `http://localhost:16686/trace/0bbcfa6dfa38aebd596adac87f881cf4`, βλέπεις το trace του request της. Το `grep` με το ίδιο κομμάτι επέστρεψε τις 25 εγγραφές της στο log.

Ο browser θα μπορούσε επίσης να ξεκινά ο ίδιος το trace, στέλνοντας ένα `traceparent` με τα δικά του requests. Τότε τα spans του task board θα έμπαιναν σε ένα trace που ξεκινά από το κλικ της Ada. Γι' αυτό χρειάζεται η βιβλιοθήκη JavaScript του OpenTelemetry, που η τεκμηρίωσή της λέει «Το instrumentation του client για τον browser είναι πειραματικό και σε μεγάλο βαθμό απροσδιόριστο.» Επίσης το `traceparent` δεν είναι ένα από τα headers που μια σελίδα μπορεί να στείλει σε άλλο origin χωρίς να ρωτήσει πρώτα, οπότε η πολιτική CORS του API πρέπει να το επιτρέπει. Το header `Authorization` του task board κάνει ήδη τον browser να ρωτά πρώτα, όπως εξηγεί το [άρθρο για το HTTP](/dump/blog/http-from-tcp-to-fetch/#cors-with-preflight). Έτσι το `traceparent` είναι ένα όνομα ακόμα στη λίστα με τα επιτρεπόμενα headers. Επιπλέον το task board δέχεται το `traceparent` από οποιονδήποτε καλούντα. Ένα request στάλθηκε με επινοημένο header. Το task board κατέγραψε το request χρησιμοποιώντας το trace ID και το parent ID από εκείνο το header. Με τα flags στο `-00`, το Jaeger δεν κατέγραψε τίποτα για το request. Οι εγγραφές του στο log είχαν όμως ακόμα το επινοημένο ID.

## Πίσω στην εργασία που ολοκλήρωσε η Ada {#back-to-adas-completion}

Οι γραμμές της Ada είναι οι 25 εγγραφές που έχουν το trace ID της. Το trace ID το βρίσκεις από το ID της εργασίας της μέσω της εγγραφής `Task 1 completed by user 1001` του ίδιου του task board, ή από το `traceId` στο σφάλμα που πήρε. Το ASP.NET Core έδωσε αυτό το ID στο request της όταν έφτασε. Κάθε εγγραφή που γράφτηκε κατά τη διάρκεια του request το είχε. Ο client της υπηρεσίας email το πέρασε στην υπηρεσία email μέσα στο `traceparent`.

Τα 10 δευτερόλεπτά της πήγαν σε αναμονή. Με το OpenTelemetry να καταγράφει το ίδιο ID, το trace το έδειξε:

- Η εργασία της άλλαξε μετά από περίπου 100 ms.
- Τέσσερις προσπάθειες αποστολής του email πήραν η καθεμία `503` σε λιγότερο από 0.1 δευτερόλεπτα.
- Οι αναμονές του resilience handler ανάμεσα σε αυτές τις προσπάθειες ήταν σχεδόν όλος ο υπόλοιπος χρόνος.

Μετά, το τελευταίο `503` προκάλεσε exception, και το API απάντησε στην Ada με `500`. Η εργασία έμεινε ολοκληρωμένη. Το email δεν έφυγε ποτέ.

## Έλεγξε την κατανόησή σου {#check-your-understanding}

1. **Με την προεπιλεγμένη μορφή της κονσόλας και τα scopes ενεργά, το `grep` για ένα trace ID επέστρεψε μόνο γραμμές που ξεκινούν με `=>`. Γιατί, και τι το διόρθωσε;** Αυτή η μορφή γράφει μια εγγραφή σε πολλές γραμμές, με το scope σε δική του γραμμή, οπότε μόνο οι γραμμές των scopes περιέχουν το ID. Η μορφή JSON γράφει κάθε εγγραφή σε μία γραμμή, μαζί με τα scopes της, οπότε το `grep` επιστρέφει ολόκληρες εγγραφές.
2. **Ποια είναι η διαφορά στο log ανάμεσα στο `LogInformation("Task {TaskId} completed by user {UserId}", id, callerId)` και στο `LogInformation($"Task {id} completed by user {callerId}")`;** Το κείμενο του μηνύματος είναι το ίδιο. Η εκδοχή με template κρατά επίσης τα `TaskId` και `UserId` ως ξεχωριστά πεδία με βάση τα οποία μπορούν να επιλέγουν τα εργαλεία. Η εκδοχή με interpolation κρατά μόνο το τελικό κείμενο.
3. **Η δοκιμαστική υπηρεσία δέχτηκε τέσσερα requests από το request ολοκλήρωσης της Ada με το ίδιο δεύτερο πεδίο στο `traceparent` και διαφορετικό τρίτο πεδίο. Ποια είναι τα δύο πεδία;** Το δεύτερο είναι το trace ID, κοινό σε όλα όσα προκάλεσε το request της Ada. Το τρίτο είναι το span ID κάθε προσπάθειας, καινούργιο για κάθε retry.
4. **Η απάντηση σφάλματος της Ada περιέχει `"traceId":"00-0bbcfa6dfa38aebd596adac87f881cf4-ce63f23aa85901b1-01"`. Τι κάνεις με αυτό;** Πάρε το μεσαίο κομμάτι, το trace ID, και ψάξ' το στο Jaeger για να δεις τα spans του request, ή ψάξ' το στο log για να πάρεις τις εγγραφές του request.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- Microsoft, [Logging στο .NET](https://learn.microsoft.com/en-us/dotnet/core/extensions/logging), [Μορφοποίηση του log στην κονσόλα](https://learn.microsoft.com/en-us/dotnet/core/extensions/console-log-formatter), [Logging στο ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/logging/?view=aspnetcore-10.0) και [CA2254: Το template πρέπει να είναι στατική έκφραση](https://learn.microsoft.com/en-us/dotnet/fundamentals/code-analysis/quality-rules/ca2254).
- Microsoft, [Έννοιες του distributed tracing](https://learn.microsoft.com/en-us/dotnet/core/diagnostics/distributed-tracing-concepts), [Observability στο .NET με OpenTelemetry](https://learn.microsoft.com/en-us/dotnet/core/diagnostics/observability-with-otel) και [Ο προεπιλεγμένος propagator του trace context είναι πλέον ο W3C](https://learn.microsoft.com/en-us/dotnet/core/compatibility/core-libraries/10.0/default-trace-context-propagator).
- W3C, [Trace Context](https://www.w3.org/TR/trace-context/).
- OpenTelemetry, [Τα traces](https://opentelemetry.io/docs/concepts/signals/traces/), [ο OTLP exporter για .NET](https://github.com/open-telemetry/opentelemetry-dotnet/blob/core-1.20.1/src/OpenTelemetry.Exporter.OpenTelemetryProtocol/README.md), [Προσαρμογή του SDK για tracing](https://github.com/open-telemetry/opentelemetry-dotnet/blob/core-1.20.1/docs/trace/customizing-the-sdk/README.md) και [Ρύθμιση στον browser](https://opentelemetry.io/docs/languages/js/getting-started/browser/).
- Npgsql, [Tracing με OpenTelemetry](https://www.npgsql.org/doc/diagnostics/tracing.html).
- Jaeger, [Πρώτα βήματα](https://www.jaegertracing.io/docs/2.22/getting-started/).
- Ο κώδικας του ASP.NET Core, [το DefaultProblemDetailsWriter.cs στην v10.0.13](https://github.com/dotnet/aspnetcore/blob/v10.0.13/src/Http/Http.Extensions/src/DefaultProblemDetailsWriter.cs), όπου συμπληρώνεται το `traceId`.
- Stripe, [Γρήγορη και ευέλικτη observability με canonical log lines](https://stripe.com/blog/canonical-log-lines), και Boris Tane, [Logging Sucks](https://loggingsucks.com/).
