---
title: "Δύο εργασίες, ένα key, όλα τα tests πράσινα: πώς κάνεις test ένα API του ASP.NET Core από έξω"
description: "Γιατί ένα test που καλούσε απευθείας τον handler δεν έπιασε ένα χαλασμένο header Idempotency-Key, τι τρέχει το WebApplicationFactory όταν ένα test στέλνει πραγματικό request, πώς το Testcontainers δίνει σε κάθε εκτέλεση των tests τη δική της PostgreSQL χτισμένη από τα migrations της παραγωγής, και πώς τα tests που μοιράζονται αυτή τη βάση αποφεύγουν να επηρεάζουν το ένα το άλλο."
pubDate: "2026-10-21T12:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - ef-core
  - postgresql
  - testing
  - docker
audience:
  - backend
---

Το `CreateTask` διαβάζει το idempotency key του client με αυτή την παράμετρο:

```csharp
[FromHeader(Name = "Idempotency-Key"), StringLength(100)] string? idempotencyKey,
```

Ένα καθάρισμα του κώδικα τη συντομεύει. Το `[FromHeader]` λέει ήδη ότι η τιμή έρχεται από ένα header. Το όνομα μοιάζει να επαναλαμβάνει απλώς το όνομα της παραμέτρου:

```csharp
[FromHeader, StringLength(100)] string? idempotencyKey,
```

Περνούν και τα 18 tests, μαζί και ένα με όνομα `Repeating_a_request_with_the_same_key_returns_the_first_task`. Μετά ο client της Ada στέλνει το ίδιο request δύο φορές με το ίδιο key, όπως κάνει όταν χάνεται μια απάντηση:

```text
POST /tasks    Idempotency-Key: 6f1c2a9e-release-notes    201 Created    Location: /tasks/1
POST /tasks    Idempotency-Key: 6f1c2a9e-release-notes    201 Created    Location: /tasks/2
```

Δύο εργασίες, και καμία γραμμή στο `idempotency_keys`. Χωρίς όνομα, το `[FromHeader]` ψάχνει ένα header με το όνομα της παραμέτρου, `idempotencyKey`. Έτσι το API δεν είδε ποτέ το key της Ada. Δύο requests που έστελναν αντί γι' αυτό ένα header `idempotencyKey` πήραν πίσω την ίδια εργασία.

Άρα το test που γράφτηκε ακριβώς για αυτή την περίπτωση πέρασε ενώ η περίπτωση αποτύγχανε. Το test του handler δεν έστειλε ποτέ request, οπότε το binding του header δεν έτρεξε ποτέ. Θα το είχε πιάσει ένα test που στέλνει το ίδιο key δύο φορές σε ένα header `Idempotency-Key` και συγκρίνει τα δύο headers `Location`.

Θα χρειαστείς:

- [το άρθρο για τα idempotency keys](/dump/blog/idempotency-keys-and-repeated-requests/) για το key και τον πίνακα `idempotency_keys`
- [το άρθρο για τα tokens](/dump/blog/what-an-api-must-check-in-a-token/) για το `TaskBoardApp` και τα tokens των tests
- [το άρθρο για τις ρυθμίσεις](/dump/blog/configuration-and-secrets/) για τις πηγές ρυθμίσεων
- [το άρθρο για τις αλλαγές στο σχήμα](/dump/blog/changing-the-schema-without-breaking-the-app/) για τα migrations
- [το άρθρο για τη δουλειά στο παρασκήνιο](/dump/blog/background-work-in-aspnet-core/) για το `pending_emails` και τον worker του
- [το άρθρο για το Docker](/dump/blog/docker-behind-the-scenes/) για τα images και τα containers

## Περιεχόμενα {#contents}

1. [Στήσε το παράδειγμα](#set-up-the-example)
2. [Τι παραλείπουν τα tests του handler](#what-the-handler-tests-skip)
3. [Στείλε το request αντί γι' αυτό](#sending-the-request-instead)
4. [Τι τρέχει το WebApplicationFactory](#what-webapplicationfactory-runs)
5. [Μια βάση που ξεκινά η εκτέλεση των tests](#a-database-the-test-run-starts)
6. [Χτίσιμο του σχήματος με migrations](#building-the-schema-with-migrations)
7. [Πώς αποφεύγεις τις παρεμβολές ανάμεσα στα tests](#keeping-tests-out-of-each-others-way)
8. [Πίσω στο key](#back-to-the-key)

## Στήσε το παράδειγμα {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- το EF Core 10.0.4
- το Npgsql 10.0.3
- το xUnit v3 3.2.2
- το Microsoft.AspNetCore.Mvc.Testing 10.0.13
- το Testcontainers.PostgreSql 4.16.0
- την PostgreSQL 18.6

Από την ενότητα για τη βάση και μετά, τα tests χρειάζονται το Docker να τρέχει. Το μόνο νέο πακέτο είναι το Testcontainers:

```bash
dotnet add TaskBoard.Tests package Testcontainers.PostgreSql --version 4.16.0
```

Ο κώδικας ξεκινά από το task board όπως είναι στο τέλος του [άρθρου για τη δουλειά στο παρασκήνιο](/dump/blog/background-work-in-aspnet-core/), με τα 18 tests του. Το [άρθρο για την οργάνωση σε layers και σε slices](/dump/blog/layered-and-sliced-code-organization/) και το [άρθρο για τα endpoints](/dump/blog/resource-style-and-action-style-endpoints/) συγκρίνουν τη δομή του και το στυλ των endpoints του με τις εναλλακτικές. Τα tests τρέχουν με:

```bash
dotnet test
```

Αυτά είναι εκτός του σκοπού αυτού του άρθρου:

- τα end-to-end tests σε browser
- τα contract tests και τα load tests
- το coverage
- το test του mail client απέναντι σε μια υπηρεσία mail που παίζει τον ρόλο της πραγματικής
- τα εργαλεία testing του Aspire
- τα αρχεία των CI pipelines

## Τι παραλείπουν τα tests του handler {#what-the-handler-tests-skip}

Αυτό είναι το test που πέρασε:

```csharp
[Fact]
public async Task Repeating_a_request_with_the_same_key_returns_the_first_task()
{
    var key = Guid.NewGuid().ToString();
    var newTask = new NewTask("Write the release notes", null, null);

    await using var first = database.CreateContext();
    var created = await CreateTask.Handle(newTask, key, first, TestContext.Current.CancellationToken);
    await using var second = database.CreateContext();
    var repeated = await CreateTask.Handle(newTask, key, second, TestContext.Current.CancellationToken);

    var original = Assert.IsType<Created<TaskDetails>>(created.Result);
    var replay = Assert.IsType<Created<TaskDetails>>(repeated.Result);
    Assert.Equal(original.Value!.Id, replay.Value!.Id);
}
```

Τι να προσέξεις:

- Το test περνά το key ως δεύτερο όρισμα του `CreateTask.Handle`. Σε μια συνηθισμένη κλήση της C#, τίποτα δεν διαβάζει τα attributes πάνω σε αυτή την παράμετρο.
- Τα `[FromHeader]` και `[StringLength]` είναι οδηγίες για το ASP.NET Core. Το `MapPost` τα διαβάζει όταν χτίζει τον κώδικα του endpoint που μετατρέπει ένα request σε ορίσματα, όπως έδειξε το [άρθρο για το pipeline των requests](/dump/blog/aspnet-core-request-pipeline/#where-parameters-come-from).

Όταν ένας client στέλνει `POST /tasks`, αυτά τα βήματα τρέχουν πριν και μετά το σώμα της μεθόδου:

1. Το routing αντιστοιχίζει το `POST /tasks` στο endpoint `CreateTask`.
2. Το authentication ελέγχει το bearer token. Η policy `editor` από το `RequireAuthorization("editor")` ελέγχει τον ρόλο.
3. Το binding διαβάζει το `NewTask` από το σώμα JSON και το key από το header που ονομάζει το `[FromHeader]`.
4. Το validation ελέγχει:
   - το `[Required]` του τίτλου
   - το `[StringLength(200)]` του τίτλου
   - το `[StringLength(100)]` του key
5. Το αποτέλεσμα `Created` γράφει:
   - το status `201`
   - το header `Location`
   - το σώμα JSON

Μια απευθείας κλήση τρέχει μόνο το σώμα της μεθόδου:

- το insert
- το μοναδικό key
- τη σύγκριση του fingerprint

Μια απευθείας κλήση τα κάνει test καλά, με λιγότερο setup και χωρίς server. Το καθάρισμα χάλασε το βήμα 3, που μια απευθείας κλήση δεν το τρέχει ποτέ.

Το project των tests έχει ήδη και τα δύο είδη test:

| Κλάση test | Tests | Πώς φτάνει στον κώδικα |
| --- | --- | --- |
| `AuthenticationTests` | 4 | requests HTTP μέσω του `TaskBoardApp` |
| `TaskRulesTests` | 6 | requests HTTP μέσω του `TaskBoardApp` |
| `ConfigurationTests` | 1 | ξεκινά την εφαρμογή μέσω του `TaskBoardApp` |
| `CreateTaskTests` | 3 | καλεί το `CreateTask.Handle` |
| `CompleteTaskTests` | 3 | καλεί το `CompleteTask.Handle` |
| `PendingEmailSenderTests` | 1 | τρέχει το `PendingEmailSender` χωρίς την εφαρμογή |

Και τα τρία tests για το key βρίσκονταν στο κάτω μισό, οπότε σε κανένα test το key δεν είχε φτάσει ποτέ μέσα σε header.

## Στείλε το request αντί γι' αυτό {#sending-the-request-instead}

Το `TaskBoardApp`, από το [άρθρο για τα tokens](/dump/blog/what-an-api-must-check-in-a-token/#testing-protected-endpoints), ξεκινά ήδη ολόκληρη την εφαρμογή για τα `AuthenticationTests` και `TaskRulesTests`. Το test του key μπορεί να στείλει τα requests του μέσα από αυτό με τον ίδιο τρόπο:

```csharp
public class CreateTaskTests(TaskBoardApp app, TestDatabase database) : IClassFixture<TestDatabase>, IClassFixture<TaskBoardApp>
{
    HttpClient EditorClient()
    {
        var client = app.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", TestTokens.For("ada", ["editor"]));
        return client;
    }

    static HttpRequestMessage NewTaskRequest(string title, string key)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/tasks") { Content = JsonContent.Create(new { title }) };
        request.Headers.Add("Idempotency-Key", key);
        return request;
    }

    [Fact]
    public async Task Repeating_a_request_with_the_same_key_returns_the_first_task()
    {
        var client = EditorClient();
        var key = Guid.NewGuid().ToString();

        var first = await client.SendAsync(NewTaskRequest("Write the release notes", key), TestContext.Current.CancellationToken);
        var repeated = await client.SendAsync(NewTaskRequest("Write the release notes", key), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.Created, repeated.StatusCode);
        Assert.Equal(first.Headers.Location, repeated.Headers.Location);
    }
}
```

Τι να προσέξεις:

- Το key ταξιδεύει όπως το στέλνει ένας client, σε ένα header `Idempotency-Key`. Το test ελέγχει ό,τι βλέπει ένας client: το status και το header `Location`.
- Το `NewTaskRequest` φτιάχνει ένα νέο `HttpRequestMessage` για κάθε αποστολή, γιατί το `HttpClient` πετά εξαίρεση αν στείλεις το ίδιο μήνυμα δύο φορές.
- Η κλάση κρατά το `TestDatabase`, γιατί το τρίτο test μετρά τις εργασίες στη βάση μετά από οκτώ ταυτόχρονα requests.

Τα άλλα δύο tests αλλάζουν με τον ίδιο τρόπο. Η επαναχρησιμοποίηση του key με διαφορετικό τίτλο περιμένει `422`. Οκτώ ταυτόχρονα requests με ένα key περιμένουν μία μόνο εργασία, με `201` για κάθε request.

<details>
<summary>Τα άλλα δύο tests στο <code>CreateTaskTests.cs</code></summary>

```csharp
[Fact]
public async Task Reusing_a_key_for_a_different_task_is_refused()
{
    var client = EditorClient();
    var key = Guid.NewGuid().ToString();

    await client.SendAsync(NewTaskRequest("Write the release notes", key), TestContext.Current.CancellationToken);
    var response = await client.SendAsync(NewTaskRequest("Fix the login form", key), TestContext.Current.CancellationToken);

    Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
}

[Fact]
public async Task Simultaneous_requests_with_the_same_key_create_one_task()
{
    var client = EditorClient();
    var key = Guid.NewGuid().ToString();
    var title = $"Race {key}";

    var requests = new List<Task<HttpResponseMessage>>();
    for (var i = 0; i < 8; i++)
    {
        requests.Add(client.SendAsync(NewTaskRequest(title, key), TestContext.Current.CancellationToken));
    }

    var responses = await Task.WhenAll(requests);
    await using var db = database.CreateContext();
    var count = await db.Tasks.CountAsync(t => t.Title == title, TestContext.Current.CancellationToken);
    Assert.Equal(1, count);
    foreach (var response in responses)
    {
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }
}
```

</details>

Με το καθάρισμα εφαρμοσμένο, αποτυγχάνουν και τα τρία:

```text
CreateTaskTests.Repeating_a_request_with_the_same_key_returns_the_first_task [FAIL]
  Expected: /tasks/1
  Actual:   /tasks/2
CreateTaskTests.Reusing_a_key_for_a_different_task_is_refused [FAIL]
  Expected: UnprocessableEntity
  Actual:   Created
CreateTaskTests.Simultaneous_requests_with_the_same_key_create_one_task [FAIL]
  Expected: 1
  Actual:   8
Failed!  - Failed:     3, Passed:    15, Skipped:     0, Total:    18
```

Όταν επιστρέψει το όνομα του header, περνούν και τα 18. Τα tests τώρα περνούν από τα βήματα 1 έως 5. Η εφαρμογή στην οποία φτάνουν όμως δεν είναι ακριβώς αυτή της παραγωγής: τρέχει μέσα στη διεργασία των tests, με ένα κλειδί υπογραφής για tests και έναν ψεύτικο mail sender. Τι ξεκινά το `app.CreateClient()`, και τι αντικαθιστά, ορίζει τα όρια του τι μπορούν να αποδείξουν αυτά τα tests.

## Τι τρέχει το WebApplicationFactory {#what-webapplicationfactory-runs}

Αυτό είναι το `TaskBoardApp` όπως το άφησαν τα άρθρα για τα tokens και τις ρυθμίσεις:

```csharp
public class TaskBoardApp : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:TaskBoard", TestDatabase.ConnectionString);
        builder.UseSetting("Mail:ApiKey", "test-key");
        builder.ConfigureTestServices(services =>
        {
            services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                var configuration = new OpenIdConnectConfiguration { Issuer = TestTokens.Issuer };
                configuration.SigningKeys.Add(TestTokens.Key);
                options.Configuration = configuration;
            });
            services.AddSingleton<IMailSender, FakeMailSender>();
        });
    }
}
```

Το πρώτο `CreateClient()` ξεκινά την εφαρμογή σε τέσσερα βήματα:

1. Το factory βρίσκει το assembly που περιέχει το `Program` και τρέχει το σημείο εισόδου του, τον top-level κώδικα του `Program.cs`. Αυτός ο κώδικας τρέχει σε δικό του thread μέσα στη διεργασία των tests, με το περιβάλλον ορισμένο σε `Development`. (Το project των tests μπορεί να αναφερθεί στο `Program` επειδή το `Program.cs` τελειώνει με `public partial class Program;`.)
2. Το `Program.cs` τρέχει γραμμή γραμμή, όπως με το `dotnet run`. Το `WebApplication.CreateBuilder(args)` φορτώνει τις ρυθμίσεις. Οι γραμμές μετά από αυτό κάνουν register τα services και διαβάζουν στην πορεία ρυθμίσεις όπως το connection string.
3. Όταν το `Program.cs` καλεί το `builder.Build()`, το factory παρεμβαίνει λίγο πριν χτιστεί η εφαρμογή. Τρέχει το `ConfigureWebHost` και αντικαθιστά τον Kestrel με τον `TestServer`, έναν server στη μνήμη χωρίς θύρα. Προσθέτει επίσης τα registrations του `ConfigureTestServices` μετά από αυτά του `Program.cs`.
4. Το `Program.cs` φτάνει στο `app.Run()`, που ξεκινά την εφαρμογή στον test server. Το factory περιμένει την εκκίνηση και μετά επιστρέφει ένα `HttpClient` που δίνει κάθε request απευθείας στον `TestServer`. Δεν εμπλέκεται κανένα socket ή θύρα. Το request περνά όμως από τα ίδια μέρη όπως στην παραγωγή:
   - middleware
   - routing
   - binding
   - handlers

Τα βήματα 2 και 3 εξηγούν τους δύο τρόπους με τους οποίους φτάνουν οι ρυθμίσεις στην εφαρμογή. Το `Program.cs` διαβάζει το connection string στο βήμα 2:

```csharp
builder.Services.AddNpgsqlDataSource(builder.Configuration.GetConnectionString("TaskBoard")
    ?? throw new InvalidOperationException("ConnectionStrings:TaskBoard is missing."));
```

Οι τιμές του `UseSetting` φτάνουν ως ορίσματα γραμμής εντολών. Το factory μετατρέπει την καθεμία σε ένα όρισμα όπως το `--ConnectionStrings:TaskBoard=Host=…` και το περνά στο `Program.cs`. Το `CreateBuilder(args)` προσθέτει τα ορίσματα γραμμής εντολών ως την τελευταία πηγή ρυθμίσεων. Έτσι το connection string του test έχει ήδη φορτωθεί όταν το `Program.cs` το διαβάζει με το `GetConnectionString`. Επειδή τα ορίσματα γραμμής εντολών έρχονται τελευταία, αυτή η τιμή υπερισχύει επίσης του connection string στο `appsettings.json`.

Το `WebApplicationFactory` έχει επίσης το `ConfigureAppConfiguration`, που μοιάζει με τον προφανή τρόπο για να προσθέσεις μια ρύθμιση. Τα callbacks του τρέχουν στο βήμα 3, αφού η παραπάνω γραμμή έχει ήδη διαβάσει το connection string από το `appsettings.json`. Όταν το connection string περάστηκε αντί γι' αυτό με αυτόν τον τρόπο:

- Σε ένα μηχάνημα χωρίς βάση `taskboard`, απέτυχαν 9 από τα 18 tests, τα οκτώ από αυτά με `Actual: InternalServerError`. Η PostgreSQL έγραψε στο log `database "taskboard" does not exist`.
- Σε ένα μηχάνημα με τη βάση `taskboard` από το `appsettings.json`, απέτυχαν 3 έως 5 tests σε κάθε εκτέλεση. Κάθε εκτέλεση άφηνε 4 εργασίες των tests σε εκείνη τη βάση.

Άρα μια ρύθμιση που διαβάζει το `Program.cs` πριν από το `Build()` πρέπει να φτάνει μέσω του `UseSetting`.

Το `ConfigureTestServices` τρέχει επίσης στο βήμα 3, αφού ολοκληρωθούν όλα τα registrations στο `Program.cs`. Όταν η εφαρμογή ζητά ένα `IMailSender`, το service container επιστρέφει το τελευταίο registration, το `FakeMailSender`. Το callback του test για το JwtBearer τρέχει μετά τις ρυθμίσεις του JwtBearer στο `Program.cs`. Έτσι ο issuer και το κλειδί που ορίζει το callback αντικαθιστούν ό,τι θα κατέβαζε αλλιώς το JwtBearer από το Keycloak.

Τα tests δεν αποδεικνύουν ότι δουλεύουν τα κομμάτια που αντικαθιστούν αυτές οι δύο αλλαγές. Το κλειδί των tests δείχνει ότι η εφαρμογή ελέγχει:

- την υπογραφή
- τον issuer
- το audience
- τη διάρκεια ζωής
- τους ρόλους

Το κλειδί των tests δεν μπορεί να δείξει ότι το Keycloak εκδίδει tokens με το audience `taskboard-api` και τους ρόλους του realm που περιμένει η εφαρμογή. Οι ρυθμίσεις του realm στο Keycloak αποφασίζουν τι μπαίνει στα tokens του. Κανένα test δεν ρωτά το Keycloak. Το Keycloak μπορεί κι αυτό να τρέξει σε ένα container κατά τα tests. Χρειάστηκε όμως περίπου 23 δευτερόλεπτα για να ξεκινήσει με το realm εισαγμένο, έναντι περίπου 3 δευτερολέπτων για την PostgreSQL. Με τον ίδιο τρόπο, το `FakeMailSender` δείχνει τι ζητά να στείλει η εφαρμογή, όχι ότι το `HttpMailSender` μιλά σωστά με την υπηρεσία mail.

Το ASP.NET Core 10 πρόσθεσε επίσης το `UseKestrel()` στο `WebApplicationFactory`. Το `UseKestrel()` τρέχει την εφαρμογή σε πραγματική θύρα αντί για τον `TestServer`, για clients που τη χρειάζονται, όπως ένας browser.

Άρα τα tests τρέχουν ολόκληρη την εφαρμογή. Αυτό που χρειάζονται ακόμα είναι μια βάση. Μέχρι τώρα, η διεύθυνση αυτής της βάσης έρχεται από το `TestDatabase.ConnectionString`.

## Μια βάση που ξεκινά η εκτέλεση των tests {#a-database-the-test-run-starts}

Το `TestDatabase` συνδέεται σε μια σταθερή διεύθυνση:

```csharp
public const string ConnectionString = "Host=localhost;Port=55460;Username=postgres;Database=taskboard_bg_test";
```

Άρα τα tests περνούν μόνο σε ένα μηχάνημα όπου κάποιος έχει ξεκινήσει την PostgreSQL στη θύρα 55460 χωρίς κωδικό. Σε ένα καινούργιο clone χωρίς αυτήν, 17 από τα 18 tests αποτυγχάνουν με το ίδιο σφάλμα:

```text
Class fixture type 'TestDatabase' threw in InitializeAsync
---- System.InvalidOperationException : An exception has been raised that is likely due to a transient failure.
-------- Npgsql.NpgsqlException : Failed to connect to 127.0.0.1:55460
------------ System.Net.Sockets.SocketException : Connection refused
```

Το σταθερό όνομα προκαλεί και δεύτερο πρόβλημα. Το `TestDatabase` κάθε κλάσης test σβήνει και ξαναδημιουργεί τη βάση `taskboard_bg_test`. Έτσι δύο εκτελέσεις των tests στο ίδιο μηχάνημα την ίδια στιγμή, από δύο checkouts, σβήνουν η μία τη βάση της άλλης. Τρεις γύροι με δύο εκτελέσεις ταυτόχρονα έδωσαν 6 έως 13 αποτυχίες σε κάθε εκτέλεση, όπως το `3D000: database "taskboard_bg_test" does not exist`.

### Πώς ξεκινάς την PostgreSQL από τα tests {#starting-postgresql-from-the-tests}

Το Testcontainers είναι μια βιβλιοθήκη που ξεκινά containers από κώδικα tests μέσω του Docker. Το module του για την PostgreSQL ξεκινά την PostgreSQL σε τρία βήματα:

1. Κατεβάζει το image αν λείπει.
2. Ξεκινά ένα container με τη θύρα 5432 της PostgreSQL αντιστοιχισμένη σε μια τυχαία ελεύθερη θύρα του μηχανήματός σου.
3. Περιμένει μέχρι το `pg_isready` μέσα στο container να αναφέρει ότι ο server είναι έτοιμος.

Μετά το `GetConnectionString()` επιστρέφει ένα connection string με αυτή τη θύρα και τις προεπιλογές του module για:

- τον χρήστη
- τον κωδικό
- τη βάση

Το container πρέπει να ξεκινήσει πριν από την εφαρμογή, γιατί η εφαρμογή χρειάζεται το connection string του. Η τεκμηρίωση του xUnit λέει ότι τα fixtures δεν μπορούν να εξαρτώνται από άλλα fixtures. Προτείνει μία κλάση που δημιουργεί η ίδια και τα δύο αντικείμενα. Γι' αυτό το `TaskBoardApp` παίρνει τη θέση του `TestDatabase`. Το `TaskBoardApp` ξεκινά και αφαιρεί το container:

```csharp
[assembly: AssemblyFixture(typeof(TaskBoardApp))]
[assembly: CollectionBehavior(DisableTestParallelization = true)]

public class TaskBoardApp : WebApplicationFactory<Program>, IAsyncLifetime
{
    readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:18.6-trixie").Build();

    public async ValueTask InitializeAsync()
    {
        await database.StartAsync();
        await using var db = CreateContext();
        await db.Database.EnsureCreatedAsync();
    }

    public TaskBoardDb CreateContext()
    {
        var options = new DbContextOptionsBuilder<TaskBoardDb>()
            .UseNpgsql(database.GetConnectionString())
            .UseSnakeCaseNamingConvention()
            .Options;
        return new TaskBoardDb(options);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:TaskBoard", database.GetConnectionString());
        // …the mail key and ConfigureTestServices, as before
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await database.DisposeAsync();
    }
}
```

Τι να προσέξεις:

- Το `[assembly: AssemblyFixture(typeof(TaskBoardApp))]` λέει στο xUnit v3 να δημιουργήσει ένα `TaskBoardApp` για ολόκληρη την εκτέλεση των tests. Κάθε κλάση test το παίρνει αν το δηλώσει ως παράμετρο του constructor της, χωρίς `IClassFixture`.
- Το xUnit καλεί το `InitializeAsync`, από το interface `IAsyncLifetime`, πριν από το πρώτο test. Καλεί το `DisposeAsync` μετά το τελευταίο. Το `DisposeAsync` σταματά πρώτα την εφαρμογή και μετά αφαιρεί το container.
- Το image είναι το `postgres:18.6-trixie`, η ίδια έκδοση της PostgreSQL πάνω στην οποία τρέχει το task board.
- Το `CreateContext()` μεταφέρεται από το `TestDatabase`, ώστε τα tests που καλούν απευθείας τους handlers να χρησιμοποιούν την ίδια βάση. Το `TestDatabase.cs` δεν υπάρχει πια. Κάθε κλάση test ξεκινά τώρα όπως το `public class CreateTaskTests(TaskBoardApp app)`.
- Το `DisableTestParallelization` μεταφέρθηκε αυτούσιο από το `TestDatabase.cs`. Η ενότητα [Πώς αποφεύγεις τις παρεμβολές ανάμεσα στα tests](#keeping-tests-out-of-each-others-way) εξηγεί γιατί μένει.

Η πρώτη εκτέλεση σε ένα μηχάνημα χωρίς τα images κατεβάζει την PostgreSQL και το Ryuk, το container που περιγράφεται παρακάτω. Εκείνο το πρώτο `dotnet test` πήρε περίπου 19 δευτερόλεπτα. Με τα images παρόντα, ένα καινούργιο clone πέρασε και τα 18 tests σε περίπου 8 δευτερόλεπτα, μαζί με το build. Οι επόμενες εκτελέσεις πήραν περίπου 7 δευτερόλεπτα, έναντι περίπου 3 δευτερολέπτων με τη βάση που ξεκινούσε με το χέρι. Η εκκίνηση των containers είναι το μεγαλύτερο μέρος της διαφοράς: περίπου 3,3 δευτερόλεπτα ανά εκτέλεση. Δύο εκτελέσεις ταυτόχρονα πήραν η καθεμία το δικό της container και πέρασαν και στους τρεις γύρους.

Χωρίς Docker, κάθε test αποτυγχάνει πριν τρέξει οποιοσδήποτε κώδικας test:

```text
Assembly fixture type 'TaskBoardApp' threw in its constructor
---- DotNet.Testcontainers.Builders.DockerUnavailableException : Docker is either not running or misconfigured. Please ensure that Docker is running and that the endpoint is properly configured.
```

### Όταν μια εκτέλεση των tests δεν τελειώνει {#when-a-test-run-doesnt-finish}

Το `DisposeAsync` αφαιρεί το container μόνο αν η εκτέλεση των tests φτάσει ως εκεί. Όταν η διεργασία των tests σκοτώνεται, ένα δεύτερο container καθαρίζει. Το Testcontainers το στήνει σε τρία βήματα:

1. Πριν από το πρώτο container, ξεκινά το Ryuk (`testcontainers/ryuk`).
2. Ανοίγει μια σύνδεση με το Ryuk και την κρατά ανοιχτή για όλη την εκτέλεση.
3. Βάζει σε κάθε container που ξεκινά μετά από αυτό ένα label με το session ID της εκτέλεσης.

Όταν αυτή η σύνδεση κλείσει και μείνει κλειστή για 10 δευτερόλεπτα, το Ryuk αφαιρεί ό,τι έχει το label, και μετά τον εαυτό του.

Αυτό φάνηκε όταν σκοτώθηκε η διεργασία των tests με `kill -9` στη διάρκεια μιας εκτέλεσης. Το `dotnet test` ανέφερε `Test process crashed with exit code 137`. Το container της PostgreSQL είχε φύγει 10 έως 12 δευτερόλεπτα μετά το kill. Με το Ryuk απενεργοποιημένο μέσω του `TESTCONTAINERS_RYUK_DISABLED=true`, το container έτρεχε ακόμα 30 δευτερόλεπτα αργότερα και έμεινε μέχρι να αφαιρεθεί με το χέρι. Η τεκμηρίωση του Testcontainers συμβουλεύει να μένει ενεργό το Ryuk, εκτός από μηχανήματα CI που πετιούνται ούτως ή άλλως μετά από κάθε build.

Στο CI, τα tests χρειάζονται ό,τι και στο μηχάνημά σου: το Docker. Οι hosted runners του GitHub με Ubuntu έχουν το Docker στη λίστα με το εγκατεστημένο λογισμικό τους. Η τεκμηρίωση του Testcontainers καλύπτει άλλες υπηρεσίες CI.

Άρα κάθε μηχάνημα με Docker παίρνει μια άδεια PostgreSQL σε κάθε εκτέλεση. Οι πίνακές της πρέπει ακόμα να έρθουν από κάπου. Τα migrations της παραγωγής είναι το σημείο από όπου θα τους πάρεις.

## Χτίσιμο του σχήματος με migrations {#building-the-schema-with-migrations}

Το `InitializeAsync` χτίζει τους πίνακες με το `EnsureCreatedAsync`, όπως έκανε το `TestDatabase`. Το `EnsureCreated` δημιουργεί τους πίνακες από το τρέχον μοντέλο των entities στο EF Core και αγνοεί τον φάκελο `Migrations`. Η παραγωγή παίρνει τους πίνακές της από τα migrations, όπως στο [άρθρο για τις αλλαγές στο σχήμα](/dump/blog/changing-the-schema-without-breaking-the-app/#migrations-schema-changes-as-code). Τα δύο σχήματα μπορεί να διαφέρουν.

Αυτή είναι μια αλλαγή που τα κάνει να διαφέρουν: μια νέα property στο `TaskItem`, χωρίς migration για αυτήν.

```csharp
public string? Description { get; set; }
```

Με το `EnsureCreated`, περνούν και τα 18 tests, γιατί η βάση των tests παίρνει μια στήλη `description` κατευθείαν από το μοντέλο. Το πραγματικό API, σε μια βάση χτισμένη από τα migrations, αποτυγχάνει στην πρώτη νέα εργασία:

```text
POST /tasks    500 Internal Server Error
```

Το log της εφαρμογής έχει τον λόγο:

```text
Npgsql.PostgresException (0x80004005): 42703: column "description" of relation "tasks" does not exist
```

Το `GET /tasks/1` απαντά ακόμα `200`, γιατί το query του διαβάζει μόνο τις στήλες που χρειάζεται.

Γι' αυτό το `InitializeAsync` χρησιμοποιεί αντί γι' αυτό τα migrations, με μία γραμμή αλλαγμένη:

```csharp
await db.Database.MigrateAsync();
```

Το `MigrateAsync` εφαρμόζει κάθε migration με τη σειρά, όπως παίρνει το σχήμα της η παραγωγή. Από το EF Core 9 και μετά, συγκρίνει πρώτα το μοντέλο με αυτό που κατέγραψε το πιο πρόσφατο migration. Όταν το μοντέλο έχει αλλαγές που δεν καλύπτει κανένα migration, πετά εξαίρεση. Με την ίδια property `Description`, αποτυγχάνουν και τα 18 tests χωρίς να τρέξουν:

```text
Assembly fixture type 'TaskBoardApp' threw in InitializeAsync
---- System.InvalidOperationException : An error was generated for warning 'Microsoft.EntityFrameworkCore.Migrations.PendingModelChangesWarning': The model for context 'TaskBoardDb' has pending changes. Add a new migration before updating the database.
```

Η προσθήκη του migration το διορθώνει, και στα tests και στην παραγωγή. Το κόστος είναι μικρό: σε πέντε εκτελέσεις το καθένα, το `MigrateAsync` πήρε 0,54 έως 0,61 δευτερόλεπτα και το `EnsureCreatedAsync` 0,48 έως 0,52, μία φορά ανά εκτέλεση των tests.

Οι πίνακες ταιριάζουν τώρα με της παραγωγής. Πριν όμως, το `TestDatabase` κάθε κλάσης test έσβηνε και ξαναδημιουργούσε τη βάση. Τώρα έξι κλάσεις μοιράζονται μία βάση για όλη την εκτέλεση.

## Πώς αποφεύγεις τις παρεμβολές ανάμεσα στα tests {#keeping-tests-out-of-each-others-way}

Με μία βάση για όλη την εκτέλεση, ένα test απέτυχε σε 7 από τις 12 εκτελέσεις:

```text
PendingEmailSenderTests.Sends_pending_emails_with_their_keys_and_keeps_the_ones_that_failed [FAIL]
  Assert.Single() Failure: The collection contained 3 items
```

Το test του worker:

1. αποθηκεύει δύο γραμμές στο `pending_emails`,
2. ξεκινά το `PendingEmailSender` με έναν mail sender που αποτυγχάνει μία φορά,
3. περιμένει να σταλεί ακριβώς ένα email.

Ο worker όμως στέλνει κάθε γραμμή του πίνακα. Η ολοκλήρωση μιας εργασίας προσθέτει μια γραμμή, όπως το έστησε το [άρθρο για τη δουλειά στο παρασκήνιο](/dump/blog/background-work-in-aspnet-core/#keeping-the-email-in-a-table). Τα `CompleteTaskTests` και `TaskRulesTests` ολοκληρώνουν εργασίες. Όταν τρέχουν πριν από το test του worker, οι γραμμές τους περιμένουν ακόμα. Ο worker τις στέλνει κι αυτές.

Απέτυχε μόνο σε κάποιες εκτελέσεις, γιατί το xUnit τρέχει τις κλάσεις test σε απρόβλεπτη σειρά. Τέσσερις εκτελέσεις έδωσαν τέσσερις σειρές, όπως αυτές τις δύο:

```text
TaskRulesTests  AuthenticationTests  CompleteTaskTests  ConfigurationTests  PendingEmailSenderTests  CreateTaskTests
CompleteTaskTests  PendingEmailSenderTests  ConfigurationTests  AuthenticationTests  TaskRulesTests  CreateTaskTests
```

Τα άλλα 17 tests ήδη δεν επηρεάζουν το ένα το άλλο. Το καθένα δημιουργεί τα δικά του:

- χρήστες, με ένα νέο GUID σε κάθε διεύθυνση email
- εργασίες
- keys

Κάθε test ελέγχει μόνο τα δικά του δεδομένα, για παράδειγμα μετρώντας εργασίες με τίτλο που περιέχει το key του. Το test του worker είναι το μόνο που διαβάζει ολόκληρο πίνακα, οπότε αδειάζει πρώτα τον πίνακα:

```csharp
await using (var db = app.CreateContext())
{
    await db.PendingEmails.ExecuteDeleteAsync(TestContext.Current.CancellationToken);
}
```

Με αυτό, το test του worker πέρασε και στις 52 εκτελέσεις.

Ένα ακόμα πράγμα διαβάζει το `pending_emails` κατά τα tests: η ίδια η εφαρμογή. Το `TaskBoardApp` τρέχει ολόκληρη την εφαρμογή, μαζί με το `PendingEmailSender` που κάνει register το `Program.cs` με το `AddHostedService`. Έτσι κάθε 5 δευτερόλεπτα, ο worker της εφαρμογής στέλνει στο `FakeMailSender` ό,τι υπάρχει στον πίνακα. Σε 4 από τις 5 καταγεγραμμένες εκτελέσεις, ο worker έστειλε είτε το email `Completed: First` είτε το email που ελέγχουν τα `CompleteTaskTests`. Το πρώτο προήλθε από τη γραμμή που αφήνει πίσω επίτηδες το test του worker. Κανένα από τα δύο δεν χάλασε κάποιο test σε εκείνες τις εκτελέσεις. Τα `CompleteTaskTests` όμως ελέγχουν ότι η γραμμή τους υπάρχει αμέσως μετά την ολοκλήρωση της εργασίας. Αν ο worker της εφαρμογής έκανε τον έλεγχό του ανάμεσα στην ολοκλήρωση και σε αυτόν τον έλεγχο, θα έσβηνε πρώτα τη γραμμή. Το `TaskBoardApp` αφαιρεί τον worker μέσα στο `ConfigureTestServices`:

```csharp
services.Remove(services.Single(service => service.ImplementationType == typeof(PendingEmailSender)));
```

Τι να προσέξεις:

- Η προσθήκη του `FakeMailSender` αρκούσε για να αντικατασταθεί ο mail sender, γιατί η εφαρμογή ζητά ένα `IMailSender`. Ο host ζητά κάθε hosted service που έχει γίνει register, οπότε η προσθήκη ενός ακόμα δεν θα αντικαθιστούσε τίποτα. Το registration του worker πρέπει να φύγει.
- Τα `PendingEmailSenderTests` κάνουν ακόμα test τον worker ξεκινώντας τον απευθείας. Κανένα test δεν στέλνει ένα email σε όλη τη διαδρομή μέσα από την εφαρμογή. Ένα τέτοιο test θα περίμενε επίσης έως 5 δευτερόλεπτα για τον επόμενο έλεγχο του worker.

Οι κλάσεις test τρέχουν ακόμα μία μία. Αν έτρεχαν παράλληλα, το `ExecuteDeleteAsync` του test του worker θα μπορούσε να σβήσει τη γραμμή που είναι έτοιμα να ελέγξουν τα `CompleteTaskTests`. Η παράλληλη εκτέλεση γλίτωνε περίπου μισό δευτερόλεπτο: 6,0 έως 6,4 δευτερόλεπτα ανά εκτέλεση έναντι 6,9 έως 7,0.

Οι μεγαλύτερες σουίτες κρατούν τα tests χωριστά με άλλους τρόπους, ο καθένας με κάποιο κόστος:

- Μια βάση ανά κλάση test, που την αντιγράφεις με `CREATE DATABASE … TEMPLATE` από μια βάση-πρότυπο στην οποία έχουν ήδη εφαρμοστεί τα migrations. Κάθε αντίγραφο πήρε περίπου 15 ms. Με μία βάση η καθεμία, οι κλάσεις μπορούν να τρέχουν παράλληλα.
- Ένα εργαλείο επαναφοράς όπως το Respawn, που αδειάζει κάθε πίνακα ανάμεσα στα tests σε λίγα χιλιοστά του δευτερολέπτου. Τότε κανένα test δεν μπορεί να βασιστεί σε δεδομένα που δημιούργησε άλλο.
- Ένα container ανά κλάση, με περίπου 3 δευτερόλεπτα ανά κλάση.

Το rollback ενός transaction μετά από κάθε test δεν ταιριάζει εδώ. Η εφαρμογή ανοίγει τη δική της σύνδεση για κάθε request, έξω από το transaction του test.

<details>
<summary>Ολόκληρο το <code>TaskBoardApp.cs</code></summary>

```csharp
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Testcontainers.PostgreSql;

[assembly: AssemblyFixture(typeof(TaskBoardApp))]
[assembly: CollectionBehavior(DisableTestParallelization = true)]

public class TaskBoardApp : WebApplicationFactory<Program>, IAsyncLifetime
{
    readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:18.6-trixie").Build();

    public async ValueTask InitializeAsync()
    {
        await database.StartAsync();
        await using var db = CreateContext();
        await db.Database.MigrateAsync();
    }

    public TaskBoardDb CreateContext()
    {
        var options = new DbContextOptionsBuilder<TaskBoardDb>()
            .UseNpgsql(database.GetConnectionString())
            .UseSnakeCaseNamingConvention()
            .Options;
        return new TaskBoardDb(options);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:TaskBoard", database.GetConnectionString());
        builder.UseSetting("Mail:ApiKey", "test-key");
        builder.ConfigureTestServices(services =>
        {
            services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                var configuration = new OpenIdConnectConfiguration { Issuer = TestTokens.Issuer };
                configuration.SigningKeys.Add(TestTokens.Key);
                options.Configuration = configuration;
            });
            services.AddSingleton<IMailSender, FakeMailSender>();
            services.Remove(services.Single(service => service.ImplementationType == typeof(PendingEmailSender)));
        });
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await database.DisposeAsync();
    }
}
```

</details>

## Πίσω στο key {#back-to-the-key}

Το test για το επαναλαμβανόμενο key πέρασε, αλλά το API δημιούργησε δύο εργασίες. Το test κάλεσε το `CreateTask.Handle` με το key ως όρισμα. Το bug βρισκόταν στο πώς βρίσκει το ASP.NET Core αυτό το όρισμα μέσα σε ένα request. Το test με HTTP στέλνει το key όπως το στέλνει ο client της Ada. Με το καθάρισμα εφαρμοσμένο, αποτυγχάνει:

```text
CreateTaskTests.Repeating_a_request_with_the_same_key_returns_the_first_task [FAIL]
  Expected: /tasks/17
  Actual:   /tasks/18
```

Όταν επιστρέψει το όνομα του header, περνούν και τα 18. Περνούν σε οποιοδήποτε μηχάνημα με Docker, απέναντι σε μια PostgreSQL χτισμένη από τα ίδια migrations με την παραγωγή.

Τα tests με απευθείας κλήση έχουν ακόμα τη θέση τους. Η σελίδα της Microsoft για τα integration tests δίνει τον κανόνα: «Αν μια συμπεριφορά μπορεί να γίνει test είτε με unit test είτε με integration test, διάλεξε το unit test». Τα `CompleteTaskTests` ελέγχουν τον κανόνα της ολοκλήρωσης καλώντας τον handler. Ένα request δεν θα πρόσθετε τίποτα που χρειάζονται. Μόνο ένα request φτάνει σε αυτές τις συμπεριφορές:

- το όνομα ενός header
- ένα route
- μια policy
- έναν κωδικό κατάστασης

Το [Πώς κάνεις test αυτό που κάνει ο κώδικάς σου από έξω](/dump/blog/testing-observable-behavior/#what-to-call-these-tests) καλύπτει τα ονόματα που δίνουν οι developers σε αυτά τα είδη tests.

## Έλεγξε την κατανόησή σου {#check-your-understanding}

1. **Ένα test κάλεσε το `CreateTask.Handle` δύο φορές με το ίδιο key και πήρε την ίδια εργασία, αλλά δύο πραγματικά requests με αυτό το key δημιούργησαν δύο εργασίες. Γιατί;** Το test πέρασε το key ως όρισμα, οπότε το binding δεν έτρεξε ποτέ. Χωρίς όνομα, το `[FromHeader]` διάβαζε ένα header με όνομα `idempotencyKey`, που ο client της Ada δεν έστειλε ποτέ. Μόνο ένα test που στέλνει request τρέχει το binding.
2. **Γιατί το `TaskBoardApp` περνά το connection string με το `UseSetting` και όχι με το `ConfigureAppConfiguration`;** Το `Program.cs` διαβάζει το connection string πριν από το `builder.Build()`. Οι τιμές του `UseSetting` φτάνουν ως ορίσματα γραμμής εντολών, που βρίσκονται ήδη στις ρυθμίσεις εκείνη τη στιγμή. Το `ConfigureAppConfiguration` τρέχει στο `Build()`, πολύ αργά, οπότε η εφαρμογή χρησιμοποίησε τη βάση του `appsettings.json`.
3. **Προστέθηκε μια property σε ένα entity χωρίς migration. Γιατί πέρασαν τα tests με το `EnsureCreated`, και τι κάνει αντίθετα το `MigrateAsync`;** Το `EnsureCreated` χτίζει τους πίνακες από το τρέχον μοντέλο, οπότε η βάση των tests είχε τη νέα στήλη ενώ της παραγωγής όχι. Το `MigrateAsync` χτίζει τους πίνακες από τα migrations, όπως η παραγωγή, και από το EF Core 9 και μετά πετά εξαίρεση όταν το μοντέλο έχει αλλαγές που δεν καλύπτει κανένα migration.
4. **Αφού όλες οι κλάσεις test άρχισαν να μοιράζονται μία βάση, το test του worker αποτύγχανε σε κάποιες εκτελέσεις και περνούσε σε άλλες. Γιατί, και τι το διόρθωσε;** Ο worker στέλνει κάθε γραμμή του `pending_emails`, μαζί και γραμμές που άφησαν πίσω tests άλλων κλάσεων όταν ολοκλήρωσαν εργασίες. Εκείνες οι κλάσεις έτρεχαν πριν από το test του worker μόνο σε κάποιες από τις απρόβλεπτες σειρές του xUnit. Το άδειασμα του πίνακα στην αρχή του test του worker το διόρθωσε. Αφαιρέθηκε επίσης ο worker της εφαρμογής, ώστε να μη στέλνει email από τις γραμμές που ελέγχουν άλλα tests.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- Microsoft, [Integration tests στο ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/test/integration-tests?view=aspnetcore-10.0) και [Unit και integration tests σε εφαρμογές Minimal API](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/test-min-api?view=aspnetcore-10.0).
- Πηγαίος κώδικας του ASP.NET Core στην έκδοση v10.0.13: [WebApplicationFactory.cs](https://github.com/dotnet/aspnetcore/blob/v10.0.13/src/Mvc/Mvc.Testing/src/WebApplicationFactory.cs) και [DeferredHostBuilder.cs](https://github.com/dotnet/aspnetcore/blob/v10.0.13/src/Mvc/Mvc.Testing/src/DeferredHostBuilder.cs)· το [HostFactoryResolver.cs](https://github.com/dotnet/runtime/blob/v10.0.13/src/libraries/Microsoft.Extensions.HostFactoryResolver/src/HostFactoryResolver.cs) του .NET.
- xUnit.net, [Κοινό context ανάμεσα στα tests](https://xunit.net/docs/shared-context), [Τι νέο έχει η v3](https://xunit.net/docs/getting-started/v3/whats-new) και [Παράλληλη εκτέλεση των tests](https://xunit.net/docs/running-tests-in-parallel).
- Testcontainers για .NET, [Module για PostgreSQL](https://dotnet.testcontainers.org/modules/postgres/), [Εκκαθάριση πόρων (Resource Reaper)](https://dotnet.testcontainers.org/api/resource_reaper/) και [Συνεχής ενσωμάτωση (CI)](https://dotnet.testcontainers.org/cicd/)· [Moby Ryuk](https://github.com/testcontainers/moby-ryuk).
- EF Core, [Επιλογή στρατηγικής για τα tests](https://learn.microsoft.com/en-us/ef/core/testing/choosing-a-testing-strategy), [Tests με το σύστημα βάσης δεδομένων της παραγωγής](https://learn.microsoft.com/en-us/ef/core/testing/testing-with-the-database), [APIs για δημιουργία και διαγραφή της βάσης](https://learn.microsoft.com/en-us/ef/core/managing-schemas/ensure-created), [Εφαρμογή των migrations](https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/applying) και [Αλλαγές που σπάνε τη συμβατότητα στο EF Core 9](https://learn.microsoft.com/en-us/ef/core/what-is-new/ef-core-9.0/breaking-changes).
- PostgreSQL, [Βάσεις προτύπου (template databases)](https://www.postgresql.org/docs/18/manage-ag-templatedbs.html)· [Respawn](https://github.com/jbogard/Respawn).
- GitHub, [Runners που φιλοξενεί το GitHub](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners) και η [λίστα λογισμικού του runner image για Ubuntu 24.04](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md).
