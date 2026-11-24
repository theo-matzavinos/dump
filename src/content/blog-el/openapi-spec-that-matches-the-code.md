---
title: "Το spec λέει 200, το endpoint στέλνει 204: ένα έγγραφο OpenAPI που ταιριάζει με τον κώδικά σου στο ASP.NET Core"
description: "Βρες πού διαφωνούν το έγγραφο OpenAPI που παράγει το ASP.NET Core και τα endpoints σου, δήλωσε τις απαντήσεις που στέλνουν ο κώδικάς σου, τα middleware και το framework τόσο σε controllers όσο και σε minimal APIs, και κάνε κάθε αλλαγή στο API να φαίνεται στο code review."
pubDate: "2026-10-19T16:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - openapi
  - dotnet
  - http
audience:
  - backend
---

Αυτό λέει το έγγραφο OpenAPI του task board ότι μπορεί να απαντήσει το `PUT /tasks/{id}` της εκδοχής με controllers:

```json
"responses": {
  "200": {
    "description": "OK"
  }
}
```

Και αυτό απαντά πραγματικά το endpoint, ανάλογα με το request:

```text
HTTP/1.1 204 No Content
HTTP/1.1 404 Not Found         Content-Type: application/problem+json
HTTP/1.1 412 Precondition Failed      Content-Type: application/problem+json
HTTP/1.1 428 Precondition Required    Content-Type: application/problem+json
```

Το endpoint δεν στέλνει ποτέ `200`. Το έγγραφο δεν αναφέρει καμία από τις τέσσερις απαντήσεις που στέλνει. Ένας client που παράγεται από αυτό το έγγραφο χειρίζεται το `412` ως άγνωστο σφάλμα. Έτσι ο editor δεν εφαρμόζει ποτέ τα βήματα για την περίπτωση που κάποιος άλλος αποθήκευσε πρώτος, όπως τα περιγράφει το [άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/). Κανείς δεν το προσέχει μέχρι να το πετύχει ένας χρήστης.

Το ASP.NET Core παρήγαγε αυτό το έγγραφο από τον κώδικα. Από πού ήρθε λοιπόν το `200`, και πού πήγαν οι άλλες τέσσερις; Αυτό το άρθρο το ανακαλύπτει, και για την εκδοχή με controllers και για την εκδοχή με minimal APIs του task board. Μετά δείχνει πώς δηλώνεις τι στέλνει πραγματικά κάθε endpoint, και πώς πιάνεις την επόμενη ασυμφωνία στο code review.

Θα χρειαστείς:

- τη [σύγκριση controllers και minimal APIs](/dump/blog/controllers-and-minimal-apis/) για τις δύο εκδοχές του API που χρησιμοποιεί αυτό το άρθρο χωρίς αλλαγές, μαζί με τα `TypedResults` τους και το setup των problem details
- το [άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/) για το γιατί το `PUT` απαντά `412` και `428`
- το [Από τα bytes στον handler σου](/dump/blog/aspnet-core-request-pipeline/) για τις απαντήσεις `400` και `415` που έρχονται από το binding και το routing
- το [gRPC για frontend developers](/dump/blog/grpc-onboarding/) για το πώς μοιάζει ένα έγγραφο OpenAPI και τι κάνει ένας client που παράγεται από αυτό

Πρέπει να μπορείς να διαβάσεις ένα `git diff`.

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Από πού έρχονται οι απαντήσεις του εγγράφου](#where-the-documents-responses-come-from)
3. [Το έγγραφο του task board, endpoint προς endpoint](#the-task-boards-document-endpoint-by-endpoint)
4. [Δήλωση απαντήσεων με το χέρι](#declaring-responses-by-hand)
5. [API analyzers και conventions για controllers](#api-analyzers-and-conventions-for-controllers)
6. [Τα typed results περιγράφουν τον εαυτό τους, και στα δύο στυλ](#typed-results-describe-themselves-in-both-styles)
7. [Απαντήσεις που ο handler σου δεν στέλνει ποτέ](#responses-your-handler-never-sends)
8. [Ένας transformer για απαντήσεις που προκύπτουν από metadata](#one-transformer-for-responses-that-follow-from-metadata)
9. [Και τα schemas των requests μπορεί να αποκλίνουν](#request-schemas-can-drift-too)
10. [Παραγωγή του εγγράφου στο build και έλεγχος του diff](#generate-the-document-at-build-time-and-review-the-diff)
11. [Πίσω στο 200](#back-to-the-200)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- το Microsoft.AspNetCore.OpenApi 10.0.13
- το Microsoft.Extensions.ApiDescription.Server 10.0.13
- τις εκδόσεις του προηγούμενου άρθρου για:
  - το EF Core
  - το Npgsql
  - την PostgreSQL

Τα παραδείγματα τρέχουν στο environment `Production`. Αυτά είναι εκτός του σκοπού αυτού του άρθρου:

- τα security schemes
- τα σχόλια τεκμηρίωσης
- η παραγωγή clients

Και οι δύο εκδοχές του API παίρνουν τις ίδιες τρεις προσθήκες:

```bash
dotnet add package Microsoft.AspNetCore.OpenApi --version 10.0.13
```

```csharp
builder.Services.AddOpenApi();
// …
var app = builder.Build();
app.MapOpenApi();
```

Το `GET /openapi/v1.json` επιστρέφει τώρα το έγγραφο, σε OpenAPI 3.1.1. Το template `dotnet new webapi` βάζει το `app.MapOpenApi()` μέσα σε ένα `if (app.Environment.IsDevelopment())`. Αυτή είναι μια επιλογή του template. Χωρίς το `if`, το έγγραφο σερβίρεται σε κάθε environment.

Οι ακέραιες ιδιότητες στο έγγραφο φαίνονται πιο φορτωμένες απ' όσο θα περίμενες:

```json
"schema": {
  "pattern": "^-?(?:0|[1-9]\\d*)$",
  "type": ["integer", "string"],
  "format": "int32"
}
```

Αυτό είναι ακριβές. Οι ρυθμίσεις JSON του ASP.NET Core για web APIs δέχονται αριθμούς γραμμένους ως strings, οπότε το `{"assigneeId":"5"}` γίνεται δεκτό. Τα αποσπάσματα παρακάτω το παραλείπουν.

## Από πού έρχονται οι απαντήσεις του εγγράφου {#where-the-documents-responses-come-from}

Ένα **έγγραφο OpenAPI** περιγράφει ένα HTTP API:

- τα paths του
- τις παραμέτρους του
- τα bodies των requests του
- τις απαντήσεις που μπορεί να στείλει κάθε λειτουργία

Τα εργαλεία διαβάζουν το έγγραφο για να:

- παράγουν clients
- αποδίδουν σελίδες τεκμηρίωσης
- τρέχουν mock servers

Το frontend στο [Μία εργασία, διαφορετικά μοντέλα](/dump/blog/api-responses-to-ui-models/) ελέγχει κάθε απάντηση την ώρα που τρέχει, αντί να εμπιστεύεται έναν τύπο. Ένα έγγραφο σαν αυτό της αρχής είναι ένας λόγος.

Είναι εύκολο να υποθέσεις ότι ένα έγγραφο που παράγεται από τον κώδικα πρέπει να είναι σωστό. Κοίτα όμως τι μπορεί να δει ο generator. Όταν ξεκινά η εφαρμογή, το ASP.NET Core φτιάχνει μια περιγραφή για κάθε endpoint από όσα μπορεί να βρει **χωρίς να τρέξει τίποτα**:

1. Τον δηλωμένο τύπο επιστροφής του handler, όπως το `ActionResult<TaskDetails>` ή το `Results<Ok<TaskDetails>, NotFound>`.
2. Metadata που προσθέτουν για τον εαυτό τους κάποιοι τύποι αποτελεσμάτων.
3. Attributes και κλήσεις extension methods που δηλώνουν απαντήσεις, όπως δείχνουν οι επόμενες ενότητες.

Το Microsoft.AspNetCore.OpenApi μετατρέπει αυτές τις περιγραφές στο έγγραφο JSON. Ο generator δεν εκτελεί ποτέ τον handler σου. Γι' αυτό δεν βλέπει ένα status code που ο κώδικάς σου επιλέγει την ώρα της εκτέλεσης, όπως όταν έχεις `return NoContent();` μέσα σε ένα `if`.

Και όταν ένα endpoint δεν δηλώνει καμία απάντηση, ο κώδικας του ASP.NET Core βάζει μια προεπιλογή, με αυτό το σχόλιο στον πηγαίο κώδικά του: «Set the default status only when no status has already been set explicitly.» Η προεπιλογή είναι `200`. Από εκεί ήρθε το `200` της αρχής.

Η προδιαγραφή του OpenAPI θέτει τον στόχο: «The documentation is expected to cover a successful operation response and any known errors.»

## Το έγγραφο του task board, endpoint προς endpoint {#the-task-boards-document-endpoint-by-endpoint}

Αυτά δείχνει το έγγραφο που παράγεται για κάθε εκδοχή, δίπλα σε όσα έστειλαν πραγματικά και οι δύο εκδοχές:

| Endpoint | Έγγραφο minimal | Έγγραφο controller | Τι στάλθηκε πραγματικά |
|---|---|---|---|
| `GET /tasks` | 200 | 200 | 200· η εκδοχή minimal στέλνει επίσης 400 χωρίς `assigneeId` |
| `GET /tasks/{id}` | 200, 404 (χωρίς body) | 200 | 200, 404 με problem body |
| `POST /tasks` | 201 | 200 | 201, 400 από την επικύρωση, 415 |
| `PUT /tasks/{id}` | 204, 404 | 200 | 204, 404, 412, 428 |
| `POST /tasks/{id}/complete` | 204, 404 | 200 | 204, 404 |

Τι να προσέξεις:

- **Το `ActionResult<TaskDetails>` τεκμηριώνει μία απάντηση:** ένα `200` με το schema `TaskDetails`. Γι' αυτό το `Create` του controller δηλώνει `200` παρόλο που στέλνει `201`.
- **Το `IActionResult` τεκμηριώνει ένα σκέτο `200`**, χωρίς schema, γιατί θα μπορούσε να είναι οτιδήποτε.
- **Οι τύποι `Results<…>` της εκδοχής minimal τα πάνε καλύτερα:** το `Results<NoContent, NotFound, ProblemHttpResult>` δείχνει `204` και `404`. Το `ProblemHttpResult` όμως δεν προσθέτει status code, γιατί το status του γίνεται γνωστό μόνο όταν το τρέξει ο handler. Έτσι λείπουν και εδώ τα `412` και `428`.
- **Το `404` της εκδοχής minimal τεκμηριώνεται χωρίς body**, γιατί το `TypedResults.NotFound()` δεν έχει. Το `UseStatusCodePages()` όμως προσθέτει ένα problem body όταν στέλνεται η απάντηση.
- **Οι παράμετροι ταιριάζουν με τους κανόνες binding τους.** Το `assigneeId` είναι `"required": true` στο έγγραφο minimal και προαιρετικό στο έγγραφο του controller. Αυτό ταιριάζει με όσα βρήκε το προηγούμενο άρθρο: αν λείπει από το request μια παράμετρος τύπου `int`, το MVC της δίνει την τιμή `0`.
- **Οι απαντήσεις του controller δείχνουν τρία content types**, από τους output formatters του MVC:
  - `text/plain`
  - `application/json`
  - `text/json`

  Ένα request με `Accept: text/plain` πήρε παρ' όλα αυτά JSON.

Μια σχετική πεποίθηση είναι ότι η επιστροφή ενός `IResult` τεκμηριώνει τον εαυτό της. Οι untyped helpers του `Results` δεν το κάνουν. Ένας handler που επιστρέφει `Results.Ok(task)` ή `Results.NotFound()` ως `IResult` παίρνει ένα σκέτο `200`, όπως και το `IActionResult`. Μόνο οι τύποι του `TypedResults`, σε έναν τύπο επιστροφής που τους ονομάζει, προσθέτουν metadata απαντήσεων.

## Δήλωση απαντήσεων με το χέρι {#declaring-responses-by-hand}

Η παλιότερη διόρθωση είναι να δηλώσεις τις απαντήσεις δίπλα στον handler. Σε έναν controller, αυτό είναι το `[ProducesResponseType]`:

```csharp
[HttpPut("{id:int}")]
[ProducesResponseType(StatusCodes.Status204NoContent)]
[ProducesResponseType(StatusCodes.Status404NotFound)]
[ProducesResponseType(StatusCodes.Status412PreconditionFailed)]
[ProducesResponseType(StatusCodes.Status428PreconditionRequired)]
public async Task<IActionResult> Edit(int id, TaskEdit edit, CancellationToken cancellationToken)
```

Σε ένα minimal endpoint, είναι ένα σύνολο από extension methods πάνω στην κλήση `Map…`:

```csharp
tasks.MapPut("/{id:int}", Edit)
    .ProducesProblem(StatusCodes.Status404NotFound)
    .ProducesProblem(StatusCodes.Status412PreconditionFailed)
    .ProducesProblem(StatusCodes.Status428PreconditionRequired);
```

Το `ProducesProblem` δηλώνει μια απάντηση problem details με content type `application/problem+json`. Το `Produces<T>(status)` δηλώνει οποιαδήποτε άλλη. Με αυτά, και τα δύο έγγραφα δείχνουν `204`, `404`, `412` και `428` για το `PUT`.

Πολλοί developers περιμένουν ότι ο compiler ελέγχει αυτές τις δηλώσεις σε σχέση με τον κώδικα. Ο compiler δεν το κάνει. Η τεκμηρίωση της Microsoft το λέει: «Από προεπιλογή, δεν υπάρχουν έλεγχοι στο compile που να εξασφαλίζουν ότι τα metadata απαντήσεων που ορίζονται με ένα attribute `[ProducesResponseType]` συμφωνούν με την πραγματική συμπεριφορά της action method». Οι μέθοδοι των minimal APIs είναι ίδιες: «ορίζουν μόνο τα metadata απαντήσεων για το endpoint».

Δες το στην πράξη. Το action `Complete` του controller δηλώνει `204` και `404`. Κάποιος το αλλάζει ώστε να επιστρέφει την ενημερωμένη εργασία:

```csharp
var task = await db.Tasks
    .Where(t => t.Id == id)
    .Select(t => new TaskSummary(t.Id, t.Title, t.Done, t.DueOn))
    .SingleAsync(cancellationToken);
return Ok(task);
```

Η αλλαγή κάνει compile χωρίς κανένα warning. Το έγγραφο λέει ακόμα `204`.

### Η δήλωση μίας απάντησης αφαιρεί το προεπιλεγμένο 200 {#declaring-one-response-removes-the-default-200}

Οι δηλώσεις αντικαθιστούν ό,τι θα συμπέραινε το ASP.NET Core. Δεν προστίθενται σε αυτό. Δώσε στο `Get` του controller, που επιστρέφει `ActionResult<TaskDetails>`, μόνο ένα `404`:

```csharp
[HttpGet("{id:int}")]
[ProducesResponseType(StatusCodes.Status404NotFound)]
public async Task<ActionResult<TaskDetails>> Get(int id, CancellationToken cancellationToken)
```

και το έγγραφο δείχνει μόνο `404`. Το `200` που συμπεραινόταν από το `ActionResult<TaskDetails>` χάθηκε. Το ίδιο συμβαίνει με ένα `[ProducesResponseType]` στην κλάση του controller, που αφαιρεί το `200` από κάθε action `ActionResult<T>` μέσα της. Στην πλευρά των minimal APIs, το ίδιο παθαίνει ένας handler δηλωμένος ότι επιστρέφει `IResult` μόλις το group του δηλώσει οποιαδήποτε απάντηση. Δήλωσε και την απάντηση επιτυχίας. Το `[ProducesResponseType(StatusCodes.Status200OK)]` σε ένα action `ActionResult<TaskDetails>` τεκμηριώνει από μόνο του το schema `TaskDetails`.

### Τα content types των απαντήσεων {#content-types}

Οι δηλώσεις σφαλμάτων στους controllers παίρνουν ένα schema `ProblemDetails`. Από προεπιλογή έχουν τα ίδια τρία content types με τις απαντήσεις επιτυχίας:

- `text/plain`
- `application/json`
- `text/json`

Το πραγματικό body είναι `application/problem+json`. Γράψ' το στο attribute:

```csharp
[ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound, "application/problem+json")]
```

Μπορεί να μπεις στον πειρασμό να διορθώσεις τα content types του εγγράφου με το attribute `[Produces("application/json")]` του MVC. Μην το κάνεις. Αυτό το attribute είναι ένα filter που αλλάζει την πραγματική απάντηση, όχι μόνο το έγγραφο. Έτσι το πραγματικό `404` άρχισε να φτάνει ως `application/json`. Στα minimal endpoints, το `Produces` μόνο περιγράφει.

## API analyzers και conventions για controllers {#api-analyzers-and-conventions-for-controllers}

Για τους controllers, το ASP.NET Core πρόσφερε βοήθεια στο compile. Αν ορίσεις `<IncludeOpenAPIAnalyzers>true</IncludeOpenAPIAnalyzers>` στο αρχείο του project, ενεργοποιούνται analyzers που συγκρίνουν τα `return` ενός action με τις δηλώσεις του. Στο `TasksController` χωρίς attributes, το build προειδοποιεί:

```text
warning API1000: Action method returns undeclared status code '201'
warning API1000: Action method returns undeclared status code '204'
warning API1000: Action method returns undeclared status code '404'
```

Δεν λέει τίποτα για τα `412` και `428`, γιατί αυτά έρχονται από το `Problem(…, statusCode: …)`, όπου το status είναι όρισμα και όχι μέρος της μεθόδου που καλείται. Ούτε βλέπει το αυτόματο `400` της επικύρωσης. Και το ίδιο build τυπώνει:

```text
warning ASPDEPR007: The IncludeOpenAPIAnalyzers property and its associated MVC API analyzers are deprecated and will be removed in a future release.
```

Είναι deprecated από το .NET 10. Η ανακοίνωση breaking change της Microsoft προτείνει: «Μετάφερε τον κώδικα στο μοτίβο TypedResults».

Τα **conventions**, `[ApiConventionType(typeof(DefaultApiConventions))]`, δηλώνουν τυπικές απαντήσεις για actions με βάση το όνομα και το σχήμα τους. Δεν ταίριαξαν σε κανένα action του task board, γιατί τα conventions ταιριάζουν με βάση τον αριθμό των παραμέτρων και κάθε action εδώ δέχεται επίσης ένα `CancellationToken`. Η τεκμηρίωση σημειώνει επίσης ότι τα conventions δεν συνδυάζονται: ένα action παίρνει ένα convention ή κανένα.

## Τα typed results περιγράφουν τον εαυτό τους, και στα δύο στυλ {#typed-results-describe-themselves-in-both-styles}

Οι τύποι του `TypedResults` κάνουν κάτι που τα attributes δεν μπορούν. Είναι ταυτόχρονα οι τιμές που επιστρέφει ο handler και οι δηλώσεις του εαυτού τους. Το `Results<Ok<TaskDetails>, NotFound>` σε έναν τύπο επιστροφής λέει στον compiler τι μπορεί να επιστρέψει ο handler. Καθένας από αυτούς τους τύπους προσθέτει τη δική του απάντηση στα metadata του endpoint. Αν επιστρέψεις οτιδήποτε άλλο, ο κώδικας δεν κάνει compile.

Από το .NET 10, αυτό δουλεύει και στους controllers. Αυτό είναι το `Get` του controller με typed results:

```csharp
[HttpGet("{id:int}")]
public async Task<Results<Ok<TaskDetails>, NotFound>> Get(int id, CancellationToken cancellationToken)
{
    var task = await db.Tasks
        .Where(t => t.Id == id)
        .Select(t => new TaskDetails(t.Id, t.Title, t.Done, t.DueOn, t.Version))
        .SingleOrDefaultAsync(cancellationToken);
    if (task is null)
    {
        return TypedResults.NotFound();
    }

    Response.Headers.ETag = ETags.For(task.Version);
    return TypedResults.Ok(task);
}
```

Ένας controller γραμμένος έτσι έβγαλε τις ίδιες εγγραφές στο έγγραφο με την εκδοχή minimal. Αν διαβάσεις παλιότερα posts που λένε ότι τα typed results δεν τεκμηριώνουν τα actions των controllers, είχαν δίκιο εκείνη την εποχή. Η υποστήριξη ήρθε στο .NET 10.

Τα typed results έχουν όρια, και στα δύο στυλ:

- **Το `ProblemHttpResult` δεν ξέρει το status του.** Το `TypedResults.Problem(…, statusCode: 412)` μπορεί να επιστρέψει οποιοδήποτε status, οπότε τα `412` και `428` θέλουν ακόμα δήλωση με το χέρι. Τα typed results και οι δηλώσεις αθροίζονται. Σε ένα typed action ενός controller, το `[ProducesResponseType<ProblemDetails>(StatusCodes.Status412PreconditionFailed, "application/problem+json")]` προσθέτει το `412` στις typed απαντήσεις. Σε ένα minimal endpoint, το `.ProducesProblem(412)` κάνει το ίδιο.
- **Ένας δηλωμένος τύπος που δεν επιστρέφεται ποτέ τεκμηριώνεται κανονικά.** Ο compiler ελέγχει ότι επιστρέφεις μόνο τύπους της λίστας, όχι ότι επιστρέφεις τον καθένα από αυτούς.
- **Σε έναν controller, ένα typed `404` έχει άδειο body.** Όπως βρήκε το προηγούμενο άρθρο, τα αυτόματα problem details του MVC ισχύουν μόνο για αποτελέσματα που δημιουργεί το ίδιο το MVC. Έτσι, αν αλλάξεις έναν controller από `NotFound()` σε `TypedResults.NotFound()`, αλλάζει το body που παίρνουν οι clients. Δήλωσε και στείλε αυτό που εννοείς: `.ProducesProblem(404)` με problem body, ή το άδειο `404` που επιστρέφεις τώρα.

## Απαντήσεις που ο handler σου δεν στέλνει ποτέ {#responses-your-handler-never-sends}

Κάποιες απαντήσεις έρχονται από middleware και από το framework, πριν ή αφού τρέξει ο handler σου. Η καθεμία θέλει δήλωση εκεί που ισχύει:

| Απάντηση | Ποιος τη στέλνει | Body σε αυτό το setup | Minimal API | Controller |
|---|---|---|---|---|
| `400`, τιμή που λείπει ή δεν γίνεται parse | το parameter binding | problem details, με `AddProblemDetails` και `UseStatusCodePages` | `.ProducesProblem(400)` | το MVC κάνει bind προεπιλεγμένες τιμές αντί γι' αυτό, όπως έδειξε το προηγούμενο άρθρο |
| `400`, επικύρωση | το `AddValidation()` ή το `[ApiController]` | validation problem details | `.ProducesValidationProblem()` | `[ProducesResponseType<ValidationProblemDetails>(400, "application/problem+json")]` |
| body του `404` | το `UseStatusCodePages()` | problem details | `.ProducesProblem(404)`, που αντικαθιστά την άδεια εγγραφή του `NotFound` | ήδη problem body |
| `415` | το routing | problem details | το `requestBody` δείχνει ήδη τα content types που γίνονται δεκτά | το ίδιο |
| `401` | το authorization middleware | άδειο | δες την επόμενη ενότητα | δες την επόμενη ενότητα |
| `500` | μια exception που δεν χειρίστηκε κανείς | άδειο από προεπιλογή· problem details με `UseExceptionHandler()` και `AddProblemDetails()` | `.ProducesProblem(500)` στο group | ένα attribute στην κλάση, με typed results |

Για ένα ολόκληρο group από minimal endpoints, τα `ProducesProblem` και `ProducesValidationProblem` δουλεύουν πάνω στο group: `app.MapGroup("/tasks").ProducesProblem(StatusCodes.Status500InternalServerError)`. Το απλό `Produces(…)` όμως δεν υπάρχει για groups και δεν κάνει compile, ό,τι κι αν υπονοεί η τεκμηρίωση. Ένα `403` συμβαίνει μόνο όταν ένας κανόνας ελέγχει κάτι παραπάνω από το «συνδεδεμένος», όπως έναν ρόλο. Γι' αυτό δήλωσέ το μόνο για εκείνα τα endpoints. Το OpenAPI έχει επίσης μια απάντηση `default` για «οτιδήποτε δεν αναφέρεται». Αν ονομάσεις τις πραγματικές απαντήσεις, λες στους clients περισσότερα.

## Ένας transformer για απαντήσεις που προκύπτουν από metadata {#one-transformer-for-responses-that-follow-from-metadata}

Ένα `401` ανήκει σε κάθε endpoint που απαιτεί συνδεδεμένο χρήστη. Αν το προσθέτεις με το χέρι στο καθένα, είναι ακριβώς το είδος της δήλωσης που ξεχνιέται στο επόμενο νέο endpoint. Με έναν **operation transformer** του πακέτου OpenAPI μπορείς να αλλάξεις τα στοιχεία κάθε λειτουργίας στο έγγραφο καθώς αυτό παράγεται. Αυτός εδώ διαβάζει τα ίδια metadata του endpoint που χρησιμοποιεί το authorization middleware:

```csharp
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

public class UnauthorizedResponses : IOpenApiOperationTransformer
{
    public Task TransformAsync(OpenApiOperation operation, OpenApiOperationTransformerContext context, CancellationToken cancellationToken)
    {
        var metadata = context.Description.ActionDescriptor.EndpointMetadata;
        var requiresUser = metadata.OfType<IAuthorizeData>().Any() && !metadata.OfType<IAllowAnonymous>().Any();
        if (requiresUser)
        {
            operation.Responses ??= new();
            operation.Responses.TryAdd("401", new OpenApiResponse { Description = "Unauthorized" });
        }

        return Task.CompletedTask;
    }
}
```

```csharp
builder.Services.AddOpenApi(options => options.AddOperationTransformer<UnauthorizedResponses>());
```

Τι να προσέξεις:

- **Το `IAuthorizeData`** είναι αυτό που προσθέτουν στα metadata ενός endpoint τόσο το `[Authorize]` σε έναν controller όσο και το `RequireAuthorization()` σε ένα group, οπότε ο ίδιος transformer δουλεύει και για τα δύο στυλ. Με `RequireAuthorization()` στο minimal group `/tasks` και `[Authorize]` στο `TasksController`, κάθε λειτουργία και στα δύο έγγραφα απέκτησε ένα `401`.
- **Το `IAllowAnonymous`** είναι αυτό που προσθέτουν τα `[AllowAnonymous]` και `AllowAnonymous()`, για endpoints που εξαιρούνται.
- **Οι τύποι έρχονται από το `Microsoft.OpenApi`**, την έκδοση 2 εκείνης της βιβλιοθήκης. Τα παλιότερα δείγματα χρησιμοποιούν το `Microsoft.OpenApi.Models`, από την έκδοση 1, που δεν κάνει πια compile.

Αν έρχεσαι από παλιότερα tutorials: το `WithOpenApi()`, που χρησιμοποιούσες για να αλλάξεις τα στοιχεία ενός μεμονωμένου minimal endpoint στο έγγραφο OpenAPI, είναι deprecated στο .NET 10. Το αντικαθιστά το `AddOpenApiOperationTransformer` πάνω στο endpoint.

## Και τα schemas των requests μπορεί να αποκλίνουν {#request-schemas-can-drift-too}

Το έγγραφο περιγράφει τα requests όπως και τις απαντήσεις. Το `NewTask` είναι ένα positional record:

```csharp
public record NewTask([Required, StringLength(200)] string Title, int? AssigneeId, DateOnly? DueOn);
```

Η επικύρωση επιβάλλει το όριο των 200 χαρακτήρων. Το schema του εγγράφου για το `NewTask` όμως δεν αναφέρει το όριο:

```json
"NewTask": {
  "required": ["title", "assigneeId", "dueOn"],
  "properties": {
    "title": { "type": "string" },
    …
```

Δύο πράγματα είναι λάθος. Δεν υπάρχει `maxLength`. Και ο generator δείχνει τα `assigneeId` και `dueOn` ως υποχρεωτικά, γιατί θεωρεί υποχρεωτικές τις positional παραμέτρους χωρίς προεπιλεγμένες τιμές. Το API δέχεται requests χωρίς αυτά. Το `maxLength` που λείπει είναι ανοιχτό issue του ASP.NET Core τη στιγμή που γράφεται το άρθρο.

Ένα record με ιδιότητες αντί για παραμέτρους constructor περιγράφει σωστά τον εαυτό του:

```csharp
public record NewTask
{
    [Required, StringLength(200)]
    public required string Title { get; init; }

    public int? AssigneeId { get; init; }

    public DateOnly? DueOn { get; init; }
}
```

Τότε και τα δύο έγγραφα δείχνουν `"required": ["title"]` και `"maxLength": 200`. Και οι δύο εκδοχές συνεχίζουν να απορρίπτουν έναν τίτλο 201 χαρακτήρων με ένα `400` επικύρωσης. Με τη λέξη-κλειδί `required` της C#, η ανάγνωση του JSON αποτυγχάνει τώρα αν λείπει το `title` από το body. Η επικύρωση δεν έχει ξεκινήσει ακόμα. Η εκδοχή minimal απαντά με ένα απλό problem `400`. Ο controller απαντά με ένα validation problem που ονομάζει την ιδιότητα που λείπει.

## Παραγωγή του εγγράφου στο build και έλεγχος του diff {#generate-the-document-at-build-time-and-review-the-diff}

Όλα όσα είδες ως τώρα διορθώνουν το έγγραφο σήμερα. Για να μείνει σωστό, πρέπει να προσέχεις πότε αλλάζει. Το σημείο όπου ο κόσμος προσέχει τις αλλαγές είναι το code review. Γι' αυτό, το έγγραφο πρέπει να είναι αρχείο στο repository.

Πρόσθεσε τον generator του build και πες του πού να γράφει:

```bash
dotnet add package Microsoft.Extensions.ApiDescription.Server --version 10.0.13
```

```xml
<PropertyGroup>
  <OpenApiDocumentsDirectory>openapi</OpenApiDocumentsDirectory>
</PropertyGroup>
```

Κάθε `dotnet build` γράφει τώρα το `openapi/TaskBoard.json`, το ίδιο έγγραφο που σερβίρει το `/openapi/v1.json`, χωρίς την ενότητα `servers` που εξαρτάται από το πού τρέχει η εφαρμογή. Κάνε το commit. Για να παραγάγει το αρχείο, το build εκτελεί το `Program.cs` της εφαρμογής σου ώσπου να μπορέσει να διαβάσει τα endpoints της. Αν ο κώδικας εκκίνησης συνδέεται σε βάση δεδομένων ή άλλο service, πρέπει να μπορεί να εκτελεστεί και κατά το build. Η τεκμηρίωση της Microsoft δείχνει πώς καταλαβαίνεις ότι τρέχεις μέσα στο build.

Τώρα άλλαξε τον minimal handler `Complete` ώστε να επιστρέφει την ενημερωμένη εργασία και να δηλώνει τι μπορεί να επιστρέψει με typed results:

```csharp
public static async Task<Results<Ok<TaskSummary>, NotFound>> Complete(int id, TaskBoardDb db, CancellationToken cancellationToken)
```

και κάνε build. Το `git diff --stat` δείχνει δύο αρχεία:

```text
 TaskEndpoints.cs       |  8 ++++++--
 openapi/TaskBoard.json | 11 +++++++++--
```

και το κομμάτι του diff που αφορά το έγγραφο λέει ακριβώς τι θα δουν οι clients:

```diff
         "responses": {
-          "204": {
-            "description": "No Content"
+          "200": {
+            "description": "OK",
+            "content": {
+              "application/json": {
+                "schema": {
+                  "$ref": "#/components/schemas/TaskSummary"
+                }
+              }
+            }
           },
```

Όποιος κάνει το review βλέπει ότι το `complete` σταμάτησε να απαντά `204` και άρχισε να επιστρέφει ένα `TaskSummary`. Μπορεί να ρωτήσει αν οι clients είναι έτοιμοι. Η typed εκδοχή με controller δείχνει τα ίδια δύο αρχεία.

Κάνε την ίδια αλλαγή στον controller που δηλώνει τις απαντήσεις του με attributes, χωρίς να αγγίξεις τα attributes, και το `git diff --stat` δείχνει ένα αρχείο:

```text
 TasksController.cs | 6 +++++-
```

Το έγγραφο δεν άλλαξε, γιατί δεν άλλαξαν τα attributes. Έτσι όποιος κάνει το review δεν βλέπει απολύτως τίποτα για το API. Τα attributes παραμένουν ένας έγκυρος τρόπος να τεκμηριώνεις controllers. Αυτό είναι το κόστος που πρέπει να ξέρεις: μια δήλωση εμφανίζεται στο review μόνο όταν κάποιος αλλάζει τη δήλωση.

Για να εξασφαλίσεις ότι το έγγραφο στο repository δεν μένει ποτέ πίσω, τρέξε το build στο continuous integration και κάνε τον έλεγχο να αποτυγχάνει αν το build άλλαξε κάτι:

```bash
dotnet build
git diff --exit-code -- openapi/
```

Το `git diff --exit-code` βγαίνει με `1` όταν το έγγραφο που ξαναπαράχθηκε διαφέρει από αυτό που είναι στο repository, κάτι που κάνει το pipeline να αποτυγχάνει μέχρι κάποιος να κάνει commit το νέο. Εργαλεία όπως το `oasdiff` μπορούν να συγκρίνουν δύο έγγραφα και να σημειώνουν breaking changes. Το Spectral μπορεί να ελέγξει ένα έγγραφο απέναντι σε κανόνες.

Πολλοί θεωρούν spec τη σελίδα τεκμηρίωσης, το Swagger UI ή το Scalar. Αυτά είναι viewers. Το έγγραφο είναι το αρχείο JSON που αποδίδουν, και αυτό είναι το αρχείο που χρησιμοποιούν οι clients και τα εργαλεία. Μπορείς να προσθέσεις οποιονδήποτε από τους δύο viewers για το Development. Κανένας από τους δύο δεν ρυθμίζεται πια από προεπιλογή.

## Πίσω στο 200 {#back-to-the-200}

Το `200` της αρχής ήταν η προεπιλογή του ASP.NET Core, που μπήκε επειδή το `Edit` επιστρέφει `IActionResult` και δεν δήλωνε τίποτα. Οι τέσσερις πραγματικές απαντήσεις αποφασίζονταν όλες μέσα στη μέθοδο την ώρα που έτρεχε:

- `204`
- `404`
- `412`
- `428`

Ο generator του OpenAPI δεν εκτελεί τη μέθοδο, οπότε δεν κοιτάζει ποτέ εκεί. Τίποτα δεν ήταν κρυμμένο. Το έγγραφο απλώς δεν μπορούσε να το ξέρει.

Άρα το έγγραφο ταιριάζει με τον κώδικα μόνο εκεί που ο κώδικας δηλώνει τον εαυτό του:

| Από πού έρχεται μια απάντηση | Minimal API | Controller |
|---|---|---|
| Ένα αποτέλεσμα που επιστρέφει ο handler σου | `TypedResults` στον τύπο επιστροφής | `TypedResults` στον τύπο επιστροφής, ή `[ProducesResponseType]` |
| Ένα status που διαλέγει ο κώδικάς σου την ώρα που τρέχει, όπως το `412` | `.ProducesProblem(412)` | `[ProducesResponseType<ProblemDetails>(412, "application/problem+json")]` |
| Binding και επικύρωση | `.ProducesProblem(400)`, `.ProducesValidationProblem()` | `[ProducesResponseType<ValidationProblemDetails>(400, …)]` |
| Authorization | ο transformer για το `401` | ο transformer για το `401` |
| Exceptions που δεν τις χειρίστηκε κανείς | `.ProducesProblem(500)` στο group | ένα attribute στην κλάση, με typed results |
| Bodies των requests | records με ιδιότητες `init` | records με ιδιότητες `init` |

και το έγγραφο που παράγεται στο build και είναι στο repository μετατρέπει κάθε αλλαγή σε οποιοδήποτε από αυτά σε ένα diff που κάποιος ελέγχει.

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Τι τεκμηριώνει ένα action δηλωμένο ότι επιστρέφει `IActionResult`, χωρίς attributes, και γιατί;** Ένα μόνο `200` χωρίς schema. Ο generator δεν μπορεί να δει ποια αποτελέσματα επιστρέφει η μέθοδος την ώρα που τρέχει, και όταν δεν δηλώνεται τίποτα, το ASP.NET Core βάζει ένα προεπιλεγμένο `200`.
2. **Προσθέτεις `[ProducesResponseType(404)]` σε ένα action που επιστρέφει `ActionResult<TaskDetails>`. Τι γίνεται με το `200` του;** Εξαφανίζεται. Οι δηλωμένες απαντήσεις αντικαθιστούν αυτήν που συμπεραίνεται, οπότε δήλωσε και το `200`.
3. **Ένα endpoint επιστρέφει `Results<NoContent, NotFound, ProblemHttpResult>` και στέλνει `412` μέσω του `TypedResults.Problem`. Γιατί λείπει το `412` από το έγγραφο;** Το `ProblemHttpResult` μπορεί να έχει οποιοδήποτε status, οπότε δεν προσθέτει συγκεκριμένο status στα metadata. Δήλωσε το `412` με `ProducesProblem` ή με ένα attribute.
4. **Το endpoint `complete` αλλάζει από `204` σε επιστροφή μιας εργασίας. Με typed results και ένα έγγραφο που παράγεται στο build και είναι στο repository, τι βλέπει όποιος κάνει το review; Με attributes που έμειναν ίδια;** Με typed results, ένα diff στο `openapi/TaskBoard.json` που δείχνει το `204` να αντικαθίσταται από `200` με schema. Με attributes που έμειναν ίδια, μόνο την αλλαγή στη C#: το έγγραφο δεν άλλαξε, οπότε η αλλαγή στο API δεν φαίνεται.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Υποστήριξη OpenAPI στο ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/openapi/overview?view=aspnetcore-10.0) και [παραγωγή εγγράφων OpenAPI](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/openapi/aspnetcore-openapi?view=aspnetcore-10.0), μαζί με την παραγωγή στο build.
- [Προσθήκη metadata στο OpenAPI](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/openapi/include-metadata?view=aspnetcore-10.0): απαντήσεις για minimal APIs και controllers.
- [Προσαρμογή εγγράφων OpenAPI](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/openapi/customize-openapi?view=aspnetcore-10.0): transformers.
- [Τύποι επιστροφής των actions στους controllers](https://learn.microsoft.com/en-us/aspnet/core/web-api/action-return-types?view=aspnetcore-10.0) και [απαντήσεις στα minimal APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/responses?view=aspnetcore-10.0).
- [Οι API analyzers έγιναν deprecated](https://learn.microsoft.com/en-us/aspnet/core/breaking-changes/10/openapi-analyzers-deprecated?view=aspnetcore-10.0) και [το `WithOpenApi` έγινε deprecated](https://learn.microsoft.com/en-us/aspnet/core/breaking-changes/10/withopenapi-deprecated?view=aspnetcore-10.0).
- [OpenAPI 3.1.1: το Responses Object](https://spec.openapis.org/oas/v3.1.1.html#responses-object).
