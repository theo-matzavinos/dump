---
title: "Ίδιο task board, δύο δομές: οργάνωση κώδικα σε επίπεδα και σε slices στο ASP.NET Core"
description: "Φτιάξε το feature Tasks του task board μία φορά ως ένα project Application και ένα project Adapter που συνδέονται με ports, και μία φορά ως ένα αρχείο ανά περίπτωση χρήσης. Μετά σύγκρινε τι αγγίζουν τρεις καθημερινές αλλαγές, τι ελέγχει ο compiler, πώς βρίσκεις και κάνεις test τον κώδικα, και πού ανήκουν τα ports και οι adapters και στις δύο δομές."
pubDate: "2026-10-20T10:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - architecture
  - testing
audience:
  - backend
---

Ένα νέο αίτημα φτάνει για το task board: όταν κάποιος ολοκληρώνει μια εργασία, στείλε email στο άτομο στο οποίο είναι ανατεθειμένη. Πριν γράψεις κώδικα, πρέπει να αποφασίσεις πού θα μπει.

Σε ένα codebase, η απάντηση είναι ένα μόνο αρχείο. Το `Tasks/CompleteTask.cs` κρατά ήδη όλα όσα κάνει το endpoint της ολοκλήρωσης, από την ανάγνωση της τιμής του route μέχρι την ενημέρωση της βάσης, οπότε και το email μπαίνει εκεί. Σε ένα άλλο codebase, η απάντηση απλώνεται σε δύο projects:

- ο κανόνας «η ολοκλήρωση μιας εργασίας στέλνει email στο άτομο στο οποίο έχει ανατεθεί» μπαίνει σε μια κλάση service σε ένα project Application
- ο κώδικας που μιλά με την υπηρεσία email μπαίνει σε ένα project Adapter
- ένα interface συνδέει τα δύο

Και οι δύο είναι συνηθισμένοι τρόποι να οργανώσεις ένα API σε ASP.NET Core, και οι δύο δουλεύουν. Αυτό το άρθρο φτιάχνει το ίδιο task board και με τους δύο τρόπους και εφαρμόζει σε καθένα τρεις καθημερινές αλλαγές, μαζί και το email. Συγκρίνει:

- τι αγγίζει κάθε αλλαγή
- τι ελέγχει ο compiler
- πώς βρίσκεις τον κώδικα ενός feature
- πώς τον κάνεις test

Θα χρειαστείς:

- [το άρθρο για τα endpoints σε στυλ resource και σε στυλ action](/dump/blog/resource-style-and-action-style-endpoints/) για το task board από το οποίο ξεκινούν και οι δύο εκδοχές
- [τη σύγκριση των controllers με τα minimal APIs](/dump/blog/controllers-and-minimal-apis/) για το στυλ των endpoints σε minimal API
- [το dependency injection και τους χρόνους ζωής των services](/dump/blog/aspnet-core-dependency-injection/) για την καταχώριση μιας κλάσης κάτω από ένα interface
- [το EF Core στο παρασκήνιο](/dump/blog/ef-core-behind-the-scenes/) για το change tracking και το `ExecuteUpdate`
- [το άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/) για τη στήλη version που χρησιμοποιούν και οι δύο εκδοχές για να εντοπίζουν ταυτόχρονες αλλαγές

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Δύο τρόποι να τακτοποιήσεις ένα feature](#two-ways-to-arrange-one-feature)
3. [Ports και adapters](#ports-and-adapters)
4. [Τι επιβάλλει ο compiler](#what-the-compiler-enforces)
5. [Αλλαγή 1: ολοκλήρωση μιας εργασίας](#change-1-completing-a-task)
6. [Αλλαγή 2: προσθήκη προτεραιότητας](#change-2-adding-a-priority)
7. [Αλλαγή 3: email στο άτομο στο οποίο έχει ανατεθεί η εργασία](#change-3-mailing-the-assignee)
8. [Πώς βρίσκεις τον κώδικα ενός feature](#finding-a-features-code)
9. [Test του κανόνα ολοκλήρωσης](#testing-the-completion-rule)
10. [Καταχωρίσεις στην εκκίνηση](#startup-registrations)
11. [Πότε ταιριάζει το καθένα](#when-each-fits)
12. [Πίσω στο email](#back-to-the-email)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- το EF Core 10.0.4 μέσω του Npgsql.EntityFrameworkCore.PostgreSQL 10.0.3 με το EFCore.NamingConventions 10.0.1
- το Microsoft.AspNetCore.OpenApi 10.0.13
- το Microsoft.AspNetCore.JsonPatch.SystemTextJson 10.0.13
- PostgreSQL 18.6

Τα παραδείγματα τρέχουν στο περιβάλλον `Production`. Τα tests χρησιμοποιούν το xunit.v3 3.2.2 και το Microsoft.Extensions.TimeProvider.Testing 10.11.0. Αυτά είναι εκτός του θέματος αυτού του άρθρου:

- βιβλιοθήκες mediator όπως το MediatR
- βιβλιοθήκες mapping
- domain events
- microservices
- controllers
- η αξιόπιστη παράδοση των email

Και οι δύο εκδοχές ξεκινούν από τον κώδικα του άρθρου για τα endpoints, με αυτά τα endpoints σε minimal API και στις δύο:

- `GET /tasks` και `POST /tasks/search`
- `GET /tasks/{id}` με ETag
- `POST /tasks`
- `PUT` και `PATCH` με JSON Patch στο `/tasks/{id}`, που απαιτούν και τα δύο `If-Match`

Για να φανεί τι αγγίζει η προσθήκη ενός endpoint, και οι δύο ξεκινούν χωρίς το `POST /tasks/{id}/complete`. Η πρώτη αλλαγή το ξαναπροσθέτει. Και οι δύο μιλούν με την ίδια βάση PostgreSQL.

Κάθε αλλαγή είναι ένα git commit σε κάθε εκδοχή, οπότε «τι αγγίζει μια αλλαγή» είναι ό,τι αναφέρει το `git show --stat` για εκείνο το commit. Η δεύτερη αλλαγή προσθέτει μια στήλη:

```sql
alter table tasks add column priority integer not null default 1;
```

## Δύο τρόποι να τακτοποιήσεις ένα feature {#two-ways-to-arrange-one-feature}

Μια δομή **σε επίπεδα** (layered) χωρίζει τον κώδικα ανά τεχνική δουλειά. Καθένα από αυτά ζει στο δικό του σημείο:

- ο κώδικας που χειρίζεται το HTTP
- ο κώδικας που κρατά τους επιχειρησιακούς κανόνες
- ο κώδικας που μιλά με τη βάση

Μια δομή **σε slices** (sliced) χωρίζει τον κώδικα ανά περίπτωση χρήσης. Κάθε request που χειρίζεται το API, όπως το «ολοκλήρωσε μια εργασία», παίρνει δικό του αρχείο με όλα όσα χρειάζεται αυτό το request.

Αυτές είναι οι δύο εκδοχές μετά και τις τρεις αλλαγές. Η εκδοχή σε επίπεδα έχει δύο projects για το feature Tasks:

```text
TaskBoard.Tasks.Application/          class library with no package references
  Model/
    TaskItem.cs                       the task entity: properties only
    TaskSummary.cs  TaskDraft.cs  TaskChanges.cs  TaskFilter.cs  TaskPriority.cs
  Ports/In/
    ITaskService.cs                   what the endpoints can ask the application to do
  Ports/Out/
    ITaskRepository.cs                what the application needs from storage
    IMailSender.cs                    what the application needs to send mail
    ConcurrencyConflictException.cs
  Services/
    TaskService.cs                    the rules
TaskBoard.Tasks.Adapter/              web project that references the Application project
  In/
    TaskEndpoints.cs                  minimal API endpoints
    TaskContracts.cs                  request and response records
    TaskMapping.cs                    converts between those records and Model
    ETags.cs
  Out/
    TaskBoardDb.cs  UserRow.cs        EF Core
    TaskRepository.cs                 implements ITaskRepository
    HttpMailSender.cs                 implements IMailSender
  Program.cs
```

Η εκδοχή σε slices είναι ένα project:

```text
TaskBoard/
  Tasks/
    TaskRoutes.cs                     maps every slice under /tasks
    SearchTasks.cs                    GET /tasks and POST /tasks/search
    GetTask.cs
    CreateTask.cs
    EditTask.cs                       PUT and PATCH
    CompleteTask.cs
    CompletionMail.cs                 used by CompleteTask and EditTask
  Data/
    Entities.cs  TaskBoardDb.cs  TaskPriority.cs
  Mail/
    IMailSender.cs  HttpMailSender.cs
  Http/
    ETags.cs
  Program.cs
```

Τι να προσέξεις:

- Και οι δύο είναι ομαδοποιημένες ανά feature στο πάνω επίπεδο. Ό,τι αφορά τις εργασίες κάθεται κάτω από ένα όνομα. Ένα δεύτερο feature, όπως οι λογαριασμοί χρηστών, θα έπαιρνε δικό του ζευγάρι projects στα αριστερά και δικό του φάκελο στα δεξιά. Η διαφορά είναι μέσα στο feature.
- Στην εκδοχή σε επίπεδα, ένα request περνά από αρκετά αρχεία, και το καθένα κάνει μία τεχνική δουλειά. Ένα endpoint στο `In/` καλεί το `TaskService`, που καλεί το `TaskRepository` στο `Out/`. Στην εκδοχή σε slices, ένα αρχείο κάνει όλες τις δουλειές για ένα request. Το `CompleteTask.cs`:
  - διαβάζει την τιμή του route
  - ενημερώνει τη βάση
  - στέλνει το email
  - διαλέγει την απάντηση
- Η εκδοχή σε επίπεδα έχει 20 αρχεία C# με 524 γραμμές σε δύο projects. Η εκδοχή σε slices έχει 14 αρχεία με 398 γραμμές σε ένα project.
- Ένα **entity** είναι μια κλάση που το EF Core αντιστοιχίζει σε έναν πίνακα, ένα αντικείμενο ανά γραμμή. Το `TaskItem` εδώ έχει μόνο ιδιότητες και καμία μέθοδο, κάτι που συχνά λέγεται **anemic** entity. Οι κανόνες που το αλλάζουν ζουν αντί γι' αυτό στο `TaskService`.

Ο Martin Fowler περιγράφει την πρώτη δομή στο «PresentationDomainDataLayering». Ο διαχωρισμός σε παρουσίαση, επιχειρησιακή λογική και πρόσβαση στα δεδομένα είναι χρήσιμος επειδή «μου επιτρέπει να περιορίζω το εύρος της προσοχής μου». Όμως «πρέπει να εφαρμόζεται μόνο σε σχετικά μικρή κλίμακα». Και συνεχίζει: «μόλις κάποιο από αυτά τα επίπεδα γίνει πολύ μεγάλο, πρέπει να χωρίσεις το πάνω επίπεδο σε modules με βάση το domain, που μέσα τους είναι οργανωμένα σε επίπεδα». Η εκδοχή σε επίπεδα είναι αυτή η τελευταία πρόταση: ένα module Tasks, οργανωμένο σε επίπεδα μέσα του.

Ο Jimmy Bogard περιγράφει τη δεύτερη στο «Vertical Slice Architecture»: «η αρχιτεκτονική μου χτίζεται γύρω από διακριτά requests, και ενθυλακώνει και ομαδοποιεί όλα όσα τα αφορούν από το front-end μέχρι το back-end». Ο κανόνας του γι' αυτήν είναι: «Ελαχιστοποίησε τη σύζευξη ανάμεσα στα slices, και μεγιστοποίησε τη σύζευξη μέσα σε ένα slice».

Η δομή σε επίπεδα κυκλοφορεί με αρκετά ονόματα. Το e-book αρχιτεκτονικής της Microsoft το λέει έτσι: «Ένα από τα πρώτα ονόματα ήταν Hexagonal Architecture, και ακολούθησε το Ports-and-Adapters. Πιο πρόσφατα, αναφέρεται ως Onion Architecture ή Clean Architecture». Τα templates διαφέρουν στο πόσα projects χρησιμοποιούν και στο πού ζει το entity. Όλα όμως κρατούν τους επιχειρησιακούς κανόνες σε ένα κέντρο που δεν εξαρτάται ούτε από τον κώδικα της βάσης ούτε από τον κώδικα του web. Αυτό το άρθρο λέει αυτή την οικογένεια «σε επίπεδα».

Τα templates και για τις δύο δομές συχνά στέλνουν κάθε request μέσα από μια βιβλιοθήκη mediator όπως το MediatR. Καμία από τις δύο εκδοχές εδώ δεν χρησιμοποιεί. Καμία από τις δύο δομές δεν τη χρειάζεται. (Το ίδιο το MediatR πέρασε, με την έκδοση 13, τον Ιούλιο του 2025, από την άδεια Apache 2.0 σε μια επιλογή ανάμεσα στην RPL 1.5 και σε εμπορική άδεια.)

Μια διαφορά φαίνεται στο έγγραφο OpenAPI. Όταν περνάς μια μέθοδο ως handler σε minimal API, το ASP.NET Core βάζει στο endpoint ως tag το όνομα της κλάσης που δηλώνει τη μέθοδο. Γι' αυτό το έγγραφο της εκδοχής σε slices δείχνει μία ομάδα ανά slice (`SearchTasks`, `GetTask`, `EditTask`, `CompleteTask`, `CreateTask`). Για τον ίδιο λόγο, το έγγραφο της εκδοχής σε επίπεδα δείχνει μία ομάδα με όνομα `TaskEndpoints`. Και οι δύο εκδοχές καλούν το `.WithTags("Tasks")` στο route group, οπότε και τα δύο έγγραφα δείχνουν μία ομάδα `Tasks`. Το [άρθρο για το OpenAPI](/dump/blog/openapi-spec-that-matches-the-code/) καλύπτει το υπόλοιπο έγγραφο.

## Ports και adapters {#ports-and-adapters}

Ο Alistair Cockburn έδωσε όνομα στην κεντρική ιδέα της οικογένειας σε επίπεδα το 2005, στο «Hexagonal Architecture». Ο στόχος του, όπως τον διατυπώνει: «Να μπορούν χρήστες, προγράμματα, αυτόματα tests ή batch scripts να χρησιμοποιούν εξίσου μια εφαρμογή, και η εφαρμογή να αναπτύσσεται και να ελέγχεται απομονωμένη από τις συσκευές και τις βάσεις δεδομένων με τις οποίες θα τρέξει τελικά».

Περιγράφει δύο μέρη. Ένα **port** είναι ένα σημείο όπου η εφαρμογή μιλά με κάτι έξω από αυτήν: «Ένα port προσδιορίζει μια αλληλεπίδραση με συγκεκριμένο σκοπό». Στη C#, αυτό είναι ένα interface που περιγράφει τι προσφέρει ή τι χρειάζεται η εφαρμογή. Ένας **adapter** συνδέει ένα port με μια πραγματική τεχνολογία: «Για κάθε εξωτερική συσκευή υπάρχει ένας adapter που μετατρέπει τον ορισμό του API στα σήματα που χρειάζεται εκείνη η συσκευή, και αντίστροφα». Στη C#, αυτό είναι μια κλάση που καλεί ή υλοποιεί το interface.

Στην εκδοχή σε επίπεδα:

| | Port, στο project Application | Adapter, στο project Adapter |
|---|---|---|
| Κάτι εξωτερικό καλεί την εφαρμογή | `ITaskService` | Το `TaskEndpoints` κάνει τα HTTP requests κλήσεις σε αυτό |
| Η εφαρμογή ζητά από το repository να διαβάσει ή να γράψει δεδομένα | `ITaskRepository` | Το `TaskRepository`, με EF Core και PostgreSQL |
| Η εφαρμογή στέλνει email (αλλαγή 3) | `IMailSender` | Το `HttpMailSender`, μια κλήση HTTP |

Η αναζήτηση δείχνει πώς περνά ένα request από αυτά. Το endpoint μετατρέπει το record του request και καλεί το service:

```csharp
public static async Task<Ok<List<TaskSummary>>> Search(TaskSearch search, ITaskService taskService, CancellationToken cancellationToken)
{
    var tasks = await taskService.SearchAsync(search.ToFilter(), cancellationToken);
    return TypedResults.Ok(tasks);
}
```

Το service εφαρμόζει το μέγεθος της σελίδας και ρωτά το port του repository:

```csharp
public Task<List<TaskSummary>> SearchAsync(TaskFilter filter, CancellationToken cancellationToken) =>
    tasks.SearchAsync(filter, limit: 20, cancellationToken);
```

Και το port λέει τι πρέπει να προσφέρει η αποθήκευση, με τύπους που ορίζει το ίδιο το project Application:

```csharp
public interface ITaskRepository
{
    Task<TaskItem?> GetAsync(int id, CancellationToken cancellationToken);
    Task<List<TaskSummary>> SearchAsync(TaskFilter filter, int limit, CancellationToken cancellationToken);
    Task<string?> FindAssigneeEmailAsync(int assigneeId, CancellationToken cancellationToken);
    void Add(TaskItem task);
    Task SaveAsync(CancellationToken cancellationToken);
}
```

Τι να προσέξεις:

- Το port δεν αναφέρει κανέναν τύπο του EF Core: ούτε `DbSet`, ούτε `IQueryable`. Το `TaskRepository` το υλοποιεί με EF Core. Μια άλλη κλάση θα μπορούσε να το υλοποιήσει με οτιδήποτε άλλο.
- Το `SearchAsync` επιστρέφει records `TaskSummary`, όχι entities, οπότε το `TaskRepository` μπορεί να διαλέξει μόνο τις στήλες που χρειάζεται μια σύνοψη. Και οι δύο εκδοχές στέλνουν το ίδιο SQL για μια αναζήτηση, `SELECT t.id, t.title, t.done, t.due_on, t.priority, t.tags FROM tasks AS t …`. Ένα port που θα επέστρεφε `TaskItem` θα φόρτωνε και τις δέκα στήλες και θα άφηνε το κόψιμο στο endpoint.
- Το endpoint επιστρέφει το `TaskSummary` του Application ως body της απάντησης, επειδή έχει ήδη το σχήμα που θέλει ο client. Το `TaskDetails`, η απάντηση για μία εργασία, είναι ξεχωριστό record στο `In/`, και το `TaskMapping` το φτιάχνει από το entity.

Το «The Clean Architecture» (2012) του Robert C. Martin προσθέτει τον κανόνα που κρατά όλο αυτό ενωμένο: «οι εξαρτήσεις του πηγαίου κώδικα μπορούν να δείχνουν μόνο προς τα μέσα. Τίποτα σε έναν εσωτερικό κύκλο δεν μπορεί να ξέρει απολύτως τίποτα για κάτι σε έναν εξωτερικό κύκλο». Εδώ, το project Adapter ξέρει το project Application. Το project Application δεν ξέρει τίποτα για το Adapter.

Μια συνηθισμένη πεποίθηση είναι ότι αυτό το στυλ απαιτεί τέσσερα projects, που συχνά λέγονται Domain, Application, Infrastructure και Web. Το άρθρο του Martin σχεδιάζει τέσσερις κύκλους και μετά λέει: «Δεν υπάρχει κανόνας που να λέει ότι πρέπει να έχεις πάντα μόνο αυτούς τους τέσσερις. Ο Κανόνας Εξάρτησης όμως ισχύει πάντα». Η εκδοχή σε επίπεδα εδώ έχει δύο.

Μια άλλη είναι ότι ports και adapters σημαίνει ένα interface για κάθε κλάση. Ο Cockburn γράφει: «Η επιλογή μου τείνει προς έναν μικρό αριθμό, δύο, τρία ή τέσσερα ports». Αυτή η εκδοχή έχει τρία. Τα `TaskMapping` και `ETags` δεν έχουν interfaces, επειδή δεν μιλούν με τίποτα έξω από τη διεργασία. Ούτε το `TaskBoardDb` έχει, επειδή είναι ήδη μέρος του adapter που υλοποιεί το `ITaskRepository`.

## Τι επιβάλλει ο compiler {#what-the-compiler-enforces}

Το project Application είναι μια απλή class library χωρίς αναφορές σε packages:

```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net10.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
  </PropertyGroup>
</Project>
```

Το project Adapter:

- χρησιμοποιεί το Web SDK
- έχει αναφορές στο EF Core και στα άλλα packages
- έχει ένα `ProjectReference` προς το project Application

Άρα ο κώδικας στο project Application δεν βλέπει:

- το EF Core
- το ASP.NET Core
- τις κλάσεις του Adapter

Αν δοκιμάσεις το καθένα:

```text
Application code uses DbSet<TaskItem>:
  error CS0234: The type or namespace name 'EntityFrameworkCore' does not exist in the namespace 'Microsoft'
  error CS0246: The type or namespace name 'DbSet<>' could not be found

Application code returns IResult:
  error CS0234: The type or namespace name 'AspNetCore' does not exist in the namespace 'Microsoft'
  error CS0246: The type or namespace name 'IResult' could not be found

TaskService adds using TaskBoard.Tasks.Adapter.Out:
  error CS0234: The type or namespace name 'Adapter' does not exist in the namespace 'TaskBoard.Tasks'
```

Η προσθήκη μιας αναφοράς από το project Application πίσω στο project Adapter με το `dotnet add reference` πετυχαίνει. Το επόμενο build όμως αποτυγχάνει με `error MSB4006: There is a circular dependency in the target dependency graph`. Ο κανόνας εξάρτησης ελέγχεται σε κάθε build.

Δύο πράγματα κάνουν ακόμα compile:

- Τα `In/` και `Out/` είναι φάκελοι σε ένα project, οπότε ένα endpoint στο `In/` μπορεί να πάρει ένα `TaskBoardDb` και να κάνει query απευθείας σε αυτό, παρακάμπτοντας το service και το repository. Το build πετυχαίνει.
- Ό,τι υπάρχει στη βασική βιβλιοθήκη του .NET είναι διαθέσιμο παντού. Μια κλάση στο project Application που παίρνει ένα `HttpClient` και κάνει POST στην υπηρεσία email κάνει compile. Ο compiler κρατά έξω το EF Core και το ASP.NET Core. Δεν μπορεί όμως να ξεχωρίσει μια κλήση στην υπηρεσία email από οποιονδήποτε άλλο κώδικα. Το πέρασμα μέσα από το `IMailSender` είναι σύμβαση.

Η εκδοχή σε slices είναι ένα project, οπότε ο compiler ελέγχει μόνο τους access modifiers. Αν το `CompleteTask` καλέσει την `private` μέθοδο που χρησιμοποιεί το `EditTask` για να εφαρμόσει μια αλλαγή, το build αποτυγχάνει:

```text
error CS0122: 'EditTask.Apply(TaskItem, TaskEdit, DateTime)' is inaccessible due to its protection level
```

Ό,τι είναι `public` μπορεί να κληθεί από οποιοδήποτε slice. Το `TaskBoardDb` μπορεί να χρησιμοποιηθεί οπουδήποτε. Οι ομάδες που θέλουν κανόνες όπως «τα slices δεν καλούν το ένα το άλλο» τους γράφουν ως tests με μια βιβλιοθήκη όπως το NetArchTest, που επιθεωρεί το assembly μετά το compile.

## Αλλαγή 1: ολοκλήρωση μιας εργασίας {#change-1-completing-a-task}

### Σε slices: ένα νέο αρχείο {#sliced-a-new-file}

Η αλλαγή στην εκδοχή σε slices προσθέτει το `Tasks/CompleteTask.cs`, τον ίδιο handler που έφτιαξε το άρθρο για τα endpoints, σε δική του κλάση:

```csharp
public static class CompleteTask
{
    public static void Map(RouteGroupBuilder tasks) => tasks.MapPost("/{id:int}/complete", Handle);

    public static async Task<Results<NoContent, NotFound>> Handle(int id, TaskBoardDb db, CancellationToken cancellationToken)
    {
        var changed = await db.Tasks
            .Where(t => t.Id == id && !t.Done)
            .ExecuteUpdateAsync(s => s
                .SetProperty(t => t.Done, true)
                .SetProperty(t => t.CompletedAt, DateTime.UtcNow)
                .SetProperty(t => t.Version, t => t.Version + 1), cancellationToken);
        if (changed == 1)
        {
            return TypedResults.NoContent();
        }

        var exists = await db.Tasks.AnyAsync(t => t.Id == id, cancellationToken);
        if (!exists)
        {
            return TypedResults.NotFound();
        }

        return TypedResults.NoContent();
    }
}
```

και μία γραμμή στο `TaskRoutes.cs`:

```csharp
CompleteTask.Map(tasks);
```

Αυτό κάνει 2 αρχεία σε 1 project, με 30 γραμμές να προστίθενται.

### Σε επίπεδα: endpoint, port και service {#layered-endpoint-port-and-service}

Η αλλαγή στην εκδοχή σε επίπεδα προσθέτει ένα endpoint που καλεί το service:

```csharp
tasks.MapPost("/{id:int}/complete", Complete);

public static async Task<Results<NoContent, NotFound>> Complete(int id, ITaskService taskService, CancellationToken cancellationToken)
{
    var found = await taskService.CompleteAsync(id, cancellationToken);
    if (!found)
    {
        return TypedResults.NotFound();
    }

    return TypedResults.NoContent();
}
```

μια μέθοδο στο port, στο `Ports/In/ITaskService.cs`:

```csharp
Task<bool> CompleteAsync(int id, CancellationToken cancellationToken);
```

και τον κανόνα, στο `TaskService`:

```csharp
public async Task<bool> CompleteAsync(int id, CancellationToken cancellationToken)
{
    for (var attempt = 1; ; attempt++)
    {
        var task = await tasks.GetAsync(id, cancellationToken);
        if (task is null)
        {
            return false;
        }

        if (task.Done)
        {
            return true;
        }

        task.Done = true;
        task.CompletedAt = DateTime.UtcNow;
        task.Version++;

        try
        {
            await tasks.SaveAsync(cancellationToken);
            return true;
        }
        catch (ConcurrencyConflictException) when (attempt < 3)
        {
            // Someone else changed the task first; load it again and recheck.
        }
    }
}
```

Αυτό κάνει 3 αρχεία σε 2 projects, με 44 γραμμές να προστίθενται. Και οι δύο εκδοχές απαντούν με τον ίδιο τρόπο:

- `204` για μια εργασία που ολοκληρώθηκε
- `204` ξανά, χωρίς καμία αλλαγή, για μια εργασία που έχει ήδη ολοκληρωθεί
- `404` για μια εργασία που δεν υπάρχει

Τι να προσέξεις:

- Το service δεν μπορεί να στείλει SQL, επειδή το port δεν έχει μέθοδο γι' αυτό. Για μια εργασία που υπάρχει και δεν έχει ολοκληρωθεί ακόμα, το service:
  1. φορτώνει την εργασία
  2. την αλλάζει
  3. την αποθηκεύει

  Έτσι το EF Core στέλνει δύο εντολές: ένα `SELECT` ολόκληρης της γραμμής, και μετά `UPDATE tasks SET completed_at = @p0, done = @p1, version = @p2 WHERE id = @p3 AND version = @p4`. Αν ένα άλλο request ολοκλήρωσης αποθηκεύσει την εργασία αφού τη φορτώσει το τρέχον request, το τρέχον request ξαναδοκιμάζει την ολοκλήρωση και στέλνει περισσότερες εντολές.
- Ο handler της εκδοχής σε slices στέλνει μία: `UPDATE tasks AS t SET done = @p, completed_at = @p2, version = t.version + 1 WHERE t.id = @id AND NOT (t.done)`. Η βάση αποφασίζει ποιος ολοκληρώνει την εργασία. Αυτό είναι το atomic update από το άρθρο για τα transactions.
- Ο βρόχος `for` και το `catch` στο `CompleteAsync` επαναλαμβάνουν την ολοκλήρωση. Η επόμενη ενότητα δείχνει γιατί υπάρχουν.

### Δύο άτομα ολοκληρώνουν την ίδια εργασία {#two-people-completing-the-same-task}

Το `UPDATE` της εκδοχής σε επίπεδα περιλαμβάνει το `version = @p4` επειδή το `Version` είναι ρυθμισμένο ως concurrency token, όπως στο [optimistic concurrency με το EF Core](/dump/blog/transactions-and-concurrent-edits/#optimistic-concurrency-with-ef-core). Αν κάποιος άλλος αποθήκευσε την εργασία αφού τη φόρτωσε αυτό το request:

1. Το version δεν ταιριάζει πια.
2. Το `UPDATE` δεν αλλάζει καμία γραμμή.
3. Το EF Core πετά `DbUpdateConcurrencyException`.

Το `TaskService` δεν μπορεί να πιάσει αυτό το exception. Ο τύπος του ανήκει στο EF Core, και το project Application δεν μπορεί να έχει αναφορά στο EF Core (`CS0246`). Γι' αυτό ο adapter του repository το μεταφράζει σε ένα exception που δηλώνει το project Application:

```csharp
public async Task SaveAsync(CancellationToken cancellationToken)
{
    try
    {
        await db.SaveChangesAsync(cancellationToken);
    }
    catch (DbUpdateConcurrencyException exception)
    {
        db.ChangeTracker.Clear();
        throw new ConcurrencyConflictException(exception);
    }
}
```

Το καθάρισμα του change tracker μετράει για την επανάληψη. Το EF Core κρατά [ένα instance ανά γραμμή](/dump/blog/ef-core-behind-the-scenes/#one-instance-per-row). Άρα χωρίς το καθάρισμα, το επόμενο `GetAsync` θα επέστρεφε το ίδιο αντικείμενο με τις παλιές τιμές αντί για τις τρέχουσες τιμές της γραμμής.

Για να δεις σε τι χρησιμεύει η επανάληψη, στείλε οκτώ ολοκληρώσεις για μία νέα εργασία ταυτόχρονα, πέντε φορές, πρώτα με το `try` και το `catch` αφαιρεμένα από το `CompleteAsync`:

```text
500 500 500 500 500 500 500 204
204 500 500 500 500 204 500 204
204 204 204 204 204 500 500 204
204 204 204 500 500 500 500 204
204 204 204 500 500 500 204 500
```

Κάθε τρέξιμο τελειώνει με την εργασία ολοκληρωμένη και το version της στο 2, οπότε τα δεδομένα είναι εντάξει. Οι απαντήσεις `500` είναι requests που φόρτωσαν την εργασία πριν την αποθηκεύσει αυτό που κέρδισε. Το log δείχνει `ConcurrencyConflictException: The task changed after it was loaded`, που τυλίγει το «expected to affect 1 row(s), but actually affected 0 row(s)» του EF Core. Οι απαντήσεις `204` μετά την πρώτη είναι requests που φόρτωσαν την εργασία αφού αποθηκεύτηκε και την είδαν ήδη ολοκληρωμένη. Με την επανάληψη, και τα πέντε τρεξίματα απαντούν οκτώ φορές `204`. Το ίδιο κάνει και η εκδοχή σε slices, χωρίς καμία επανάληψη.

Το repository θα μπορούσε αντί γι' αυτό να προσφέρει μια atomic μέθοδο, όπως το `TryCompleteAsync(id, now)`, που θα έτρεχε το ίδιο `ExecuteUpdate` με τον handler της εκδοχής σε slices. Αυτό είναι μία εντολή, και καμία σύγκρουση για χειρισμό. Το τίμημα είναι ότι ο ίδιος ο κανόνας ζει τότε στο query του Adapter: ποια πεδία αλλάζουν, και μόνο όταν η εργασία δεν έχει ολοκληρωθεί. Σε αυτή την περίπτωση, ένα unit test του `TaskService` με ένα fake repository δεν ελέγχει πια τον κανόνα.

## Αλλαγή 2: προσθήκη προτεραιότητας {#change-2-adding-a-priority}

Η προτεραιότητα είναι μια τιμή `Low`, `Normal` ή `High` σε κάθε εργασία. Οι clients μπορούν να την ορίσουν όταν δημιουργούν ή αλλάζουν μια εργασία, και τη βλέπουν σε κάθε απάντηση. Και οι δύο εκδοχές χρειάζονται τις ίδιες βασικές αλλαγές:

- τη στήλη στο SQL
- ένα enum `TaskPriority`
- μια ιδιότητα στο entity
- το `JsonStringEnumConverter` στο `Program.cs`, ώστε το JSON να έχει `"High"` αντί για `2`

| Σε slices: 8 αρχεία, 1 project, +20 −9 | Σε επίπεδα: 11 αρχεία, 2 projects, +26 −12 |
|---|---|
| `db/002-add-priority.sql` | `db/002-add-priority.sql` |
| `Data/TaskPriority.cs` (νέο) | `Model/TaskPriority.cs` (νέο) |
| `Data/Entities.cs` | `Model/TaskItem.cs` |
| `Program.cs` | `Program.cs` |
| `Tasks/CreateTask.cs` | `In/TaskContracts.cs` |
| `Tasks/EditTask.cs` | `In/TaskMapping.cs` |
| `Tasks/GetTask.cs` | `Model/TaskDraft.cs` |
| `Tasks/SearchTasks.cs` | `Model/TaskChanges.cs` |
| | `Model/TaskSummary.cs` |
| | `Out/TaskRepository.cs` |
| | `Services/TaskService.cs` |

Στην εκδοχή σε slices, κάθε slice προσθέτει το πεδίο στα δικά του records για το request και την απάντηση, και στα queries που τα γεμίζουν. Η εκδοχή σε επίπεδα έχει δύο είδη επιπλέον σημείων. Το project Application έχει τα δικά του records, το `TaskDraft` για τη δημιουργία και το `TaskChanges` για την αλλαγή. Έτσι η προτεραιότητα περνά με τη σειρά από:

1. το record του request
2. το record του Application
3. το entity

Και το `TaskMapping` κάνει τις μετατροπές ανάμεσά τους με το χέρι, οπότε κάθε μετατροπή αποκτά ένα πεδίο:

```csharp
public static TaskDraft ToDraft(this NewTask newTask) =>
    new(newTask.Title, newTask.AssigneeId, newTask.DueOn, newTask.Priority);

public static TaskChanges ToChanges(this TaskEdit edit) =>
    new(edit.Title, edit.DueOn, edit.Done, edit.Priority);
```

Βιβλιοθήκες όπως το Mapperly παράγουν μεθόδους σαν αυτές την ώρα του compile από τις ιδιότητες των records. Έτσι προσθέτεις το πεδίο σε κάθε record αλλά όχι σε κάθε μετατροπή. Τα records του Adapter χρησιμοποιούν απευθείας το enum `TaskPriority` του Application. Ένα ξεχωριστό enum στο Adapter θα πρόσθετε άλλη μία μετατροπή.

Μετά και οι δύο εκδοχές συμπεριφέρονται ίδια:

- μια νέα εργασία με `"priority":"High"` επιστρέφει με `"priority":"High"`
- μια νέα εργασία χωρίς προτεραιότητα παίρνει `"Normal"`
- αν στείλεις `"Urgent"` ως προτεραιότητα, το API απαντά `400`

## Αλλαγή 3: email στο άτομο στο οποίο έχει ανατεθεί η εργασία {#change-3-mailing-the-assignee}

Το αίτημα της αρχής έχει δύο μέρη σε όποια δομή κι αν διαλέξεις. Το πρώτο είναι ο κανόνας: όταν μια εργασία ολοκληρώνεται, μέσω του `POST …/complete` ή μέσω ενός `PUT` ή `PATCH` που ορίζει το `done`, στείλε email στο άτομο στο οποίο έχει ανατεθεί. Το δεύτερο είναι η κλήση στην υπηρεσία email, που σε αυτό το παράδειγμα είναι μια ξεχωριστή υπηρεσία HTTP.

Και οι δύο εκδοχές βάζουν την υπηρεσία email πίσω από ένα port, το ίδιο και στις δύο:

```csharp
public record OutgoingMail(string To, string Subject, string Body);

public interface IMailSender
{
    Task SendAsync(OutgoingMail message, CancellationToken cancellationToken);
}
```

με έναν adapter που στέλνει το μήνυμα με POST:

```csharp
public class HttpMailSender(HttpClient http) : IMailSender
{
    public async Task SendAsync(OutgoingMail message, CancellationToken cancellationToken)
    {
        var response = await http.PostAsJsonAsync("/messages", message, cancellationToken);
        response.EnsureSuccessStatusCode();
    }
}
```

Τι να προσέξεις:

- Και η εκδοχή σε slices έχει port και adapter. Ο λόγος του Cockburn ισχύει όποια κι αν είναι η δομή. Η υπηρεσία email είναι έξω από τη διεργασία. Τα tests πρέπει να μπορούν να τρέχουν χωρίς αυτήν. Ένα test περνά ένα fake `IMailSender` που καταγράφει τα μηνύματα αντί να τα στέλνει.
- Το όνομα `IMailSender` αποφεύγει τη σύγκρουση με το `IEmailSender`, ένα interface που ορίζει ήδη το ASP.NET Core Identity.
- Και οι δύο εκδοχές περνούν επίσης από το `DateTime.UtcNow` στο `TimeProvider`, την ενσωματωμένη πηγή της τρέχουσας ώρας στο .NET. Η τεκμηρίωσή του λέει: «Χρησιμοποιώντας το TimeProvider, εξασφαλίζεις ότι ο κώδικάς σου μπορεί να ελεγχθεί και είναι προβλέψιμος». Η εφαρμογή καταχωρίζει το `TimeProvider.System`. Ένα test περνά ένα `FakeTimeProvider` ρυθμισμένο σε μια σταθερή ώρα. Το `TimeProvider` είναι στη βασική βιβλιοθήκη, οπότε το project Application μπορεί να το χρησιμοποιήσει χωρίς αναφορά σε package.

Τα υπόλοιπα διαφέρουν στο πού μπαίνει ο κανόνας. Στην εκδοχή σε slices, το `CompleteTask` και το `EditTask` καλούν το καθένα έναν κοινό helper μετά την αποθήκευση:

```csharp
if (changed == 1)
{
    await CompletionMail.SendAsync(id, db, mailSender, cancellationToken);
    return TypedResults.NoContent();
}
```

Το `CompletionMail` διαβάζει τον τίτλο και το email του ατόμου στο οποίο έχει ανατεθεί η εργασία σε ένα query και στέλνει το μήνυμα. Στην εκδοχή σε επίπεδα:

- Το `TaskService` αποκτά τα `TimeProvider` και `IMailSender` ως παραμέτρους του constructor.
- Το `CompleteAsync` και το `EditAsync` καλούν το καθένα μια private `MailAssigneeAsync` μετά την αποθήκευση.
- Το port του repository αποκτά το `FindAssigneeEmailAsync`, ώστε το service να μπορεί να βρει τη διεύθυνση.

Στο `CompleteAsync`, η κλήση έρχεται αμέσως μετά την αποθήκευση:

```csharp
try
{
    await tasks.SaveAsync(cancellationToken);
    await MailAssigneeAsync(task, cancellationToken);
    return true;
}
```

| Σε slices: 7 αρχεία του κώδικα της εφαρμογής | Σε επίπεδα: 7 αρχεία του κώδικα της εφαρμογής |
|---|---|
| `Mail/IMailSender.cs` (νέο) | `Ports/Out/IMailSender.cs` (νέο) |
| `Mail/HttpMailSender.cs` (νέο) | `Out/HttpMailSender.cs` (νέο) |
| `Tasks/CompletionMail.cs` (νέο) | `Ports/Out/ITaskRepository.cs` |
| `Tasks/CompleteTask.cs` | `Out/TaskRepository.cs` |
| `Tasks/EditTask.cs` | `Services/TaskService.cs` |
| `Program.cs` | `Program.cs` |
| `appsettings.json` | `appsettings.json` |

Μαζί με τα ενημερωμένα tests, τα commits είναι 10 αρχεία με +84 −14 γραμμές στην εκδοχή σε slices και 11 αρχεία με +96 −9 στην εκδοχή σε επίπεδα. Και στις δύο, η ολοκλήρωση μιας εργασίας μέσα από οποιοδήποτε από τα τρία endpoints έστειλε ακριβώς ένα email. Και στις δύο, οκτώ ταυτόχρονες ολοκληρώσεις μιας εργασίας έστειλαν όλες μαζί ένα email.

Μια συμπεριφορά είναι ίδια και στις δύο, και δεν είναι αυτή που θα ήθελες. Με την υπηρεσία email σταματημένη, η ολοκλήρωση μιας εργασίας απαντά `500`. Η εργασία όμως έχει ήδη αποθηκευτεί ως ολοκληρωμένη, επειδή η αποθήκευση γίνεται πριν από το email. Μια δεύτερη προσπάθεια απαντά `204`, αφού η εργασία έχει ολοκληρωθεί. Το email δεν στέλνεται ποτέ. Η αποθήκευση της εργασίας και η κλήση σε μια άλλη υπηρεσία δεν μπορούν να γίνουν σε ένα transaction. Για να εξασφαλίσεις ότι το email θα φύγει τελικά, χρειάζεται επιπλέον μηχανισμός που είναι εκτός του θέματος αυτού του άρθρου. Καμία από τις δύο δομές δεν δίνει αυτόν τον μηχανισμό.

## Πώς βρίσκεις τον κώδικα ενός feature {#finding-a-features-code}

Ρώτα κάθε codebase: τι γίνεται όταν ολοκληρώνεται μια εργασία;

Στην εκδοχή σε slices, ανοίγεις το `Tasks/CompleteTask.cs`. Έχει:

- το route
- το SQL
- την κλήση στο `CompletionMail`, που είναι ένα ακόμα αρχείο στον ίδιο φάκελο

Η ολοκλήρωση μέσω μιας αλλαγής είναι στο `Tasks/EditTask.cs`.

Στην εκδοχή σε επίπεδα:

1. ξεκινάς από το endpoint `Complete` στο `In/TaskEndpoints.cs`
2. ακολουθείς το `ITaskService` μέχρι την υλοποίησή του στο `Services/TaskService.cs`
3. διαβάζεις το `CompleteAsync`

Για το SQL, ακολουθείς το `ITaskRepository` μέχρι το `Out/TaskRepository.cs`. Για το email, ακολουθείς το `IMailSender` μέχρι το `Out/HttpMailSender.cs`. Αυτά είναι περισσότερα αρχεία, αλλά το καθένα απαντά σε ένα είδος ερώτησης. Η εντολή του editor σου για μετάβαση στην υλοποίηση σε πηγαίνει από κάθε interface στην κλάση του.

Και στις δύο εκδοχές, ο κανόνας της ολοκλήρωσης είναι γραμμένος δύο φορές. Η εκδοχή σε slices έχει το `ExecuteUpdate` στο `CompleteTask` και τη μέθοδο `Apply` στο `EditTask`. Η εκδοχή σε επίπεδα έχει το `CompleteAsync` και το `EditAsync`. Αν βάλεις τον κανόνα σε ένα service, αυτό από μόνο του δεν τον γράφει σε ένα μόνο σημείο. Αυτό θα γινόταν αν τον μετέφερες στο entity, σε μια μέθοδο `Complete(DateTime now)` στο `TaskItem`, που την καλεί κάθε διαδρομή που ολοκληρώνει μια εργασία. Αυτή η μέθοδος ορίζει:

- το `Done`
- το `CompletedAt`
- το version

Το template Clean Architecture του Jason Taylor κάνει κάτι παρόμοιο: σηκώνει ένα event από τον setter της ιδιότητας `Done`. Αυτή είναι μια σχεδιαστική επιλογή μέσα στη δομή σε επίπεδα. Αυτή η εκδοχή κρατά το anemic entity.

Ένα codebase σε slices αντιμετωπίζει την ίδια ερώτηση από την άλλη πλευρά. Ο Bogard προτείνει να ξεκινά κάθε slice ως ένα **transaction script**, μια διαδικασία που κάνει όλα όσα χρειάζεται ένα request: «ξεκίνα απλά (Transaction Script) και απλώς κάνε refactor προς τα patterns που προκύπτουν από τα code smells που βλέπουμε στην επιχειρησιακή λογική». Για την προϋπόθεση είναι ευθύς: «Αν η ομάδα σου δεν καταλαβαίνει πότε ένα “service” κάνει υπερβολικά πολλά και χρειάζεται μεταφορά λογικής στο domain, αυτό το pattern μάλλον δεν είναι για σένα».

Μια συνηθισμένη πεποίθηση είναι ότι τα slices δεν μοιράζονται καθόλου κώδικα. Ο Bogard γράφει «κρατάμε το μοίρασμα λογικής ανάμεσα στα slices στο ελάχιστο», και το ελάχιστο δεν είναι μηδέν. Η εκδοχή σε slices μοιράζεται:

- το `CompletionMail`
- το `ETags`
- το `TaskBoardDb`

Καμία από τις δύο εκδοχές δεν έχει κοινό project `Common`, επειδή υπάρχει μόνο ένα feature. Όταν ένα δεύτερο feature χρειαστεί το `ETags`, το συνηθισμένο βήμα είναι να μεταφερθεί σε ένα κοινό project ή φάκελο.

## Test του κανόνα ολοκλήρωσης {#testing-the-completion-rule}

Ένα **unit test** εδώ σημαίνει ένα test που τρέχει τον κώδικα στη μνήμη, χωρίς βάση ή δίκτυο. Ένα **test double** είναι ένα αντικείμενο που παίρνει τη θέση ενός πραγματικού σε ένα test. Ένα **fake** είναι ένα test double με μια απλή υλοποίηση που δουλεύει, όπως μια λίστα στη θέση ενός πίνακα.

### Σε επίπεδα: το service με fakes {#layered-the-service-with-fakes}

Επειδή το `TaskService` ξέρει μόνο ports, ένα test μπορεί να το δημιουργήσει με fakes:

- ένα `FakeTaskRepository` που κρατά τις εργασίες σε ένα `List<TaskItem>` και μετρά τις αποθηκεύσεις
- ένα `FakeMailSender` που καταγράφει τα μηνύματα
- ένα `FakeTimeProvider` σταθερό σε μια στιγμή

```csharp
[Fact]
public async Task Completing_an_open_task_sets_done_and_completed_at_and_mails_the_assignee()
{
    var task = new TaskItem { Id = 1, Title = "Write the tests", AssigneeId = 7, Version = 1 };
    repository.Tasks.Add(task);
    repository.AssigneeEmails[7] = "ada@example.com";
    var service = new TaskService(repository, clock, mailSender);

    var found = await service.CompleteAsync(1, TestContext.Current.CancellationToken);

    Assert.True(found);
    Assert.True(task.Done);
    Assert.Equal(clock.GetUtcNow().UtcDateTime, task.CompletedAt);
    Assert.Equal(2, task.Version);
    Assert.Equal(1, repository.Saves);
    var mail = Assert.Single(mailSender.Sent);
    Assert.Equal("ada@example.com", mail.To);
}
```

Το παραπάνω test και δύο ακόμα έτρεξαν συνολικά σε 100 ms χωρίς βάση. Τα δύο ακόμα ελέγχουν μια εργασία που έχει ήδη ολοκληρωθεί και μια εργασία που δεν υπάρχει. Το project των tests έχει αναφορά μόνο στο project Application.

Το fake δεν μπορεί να ελέγξει το SQL. Το fake δεν ξέρει αν το `TaskRepository`:

- αντιστοιχίζει σωστά τις στήλες
- στέλνει τον έλεγχο του version
- μεταφράζει το exception του EF Core

Αυτές οι συμπεριφορές χρειάζονται tests του adapter απέναντι σε μια πραγματική βάση:

```csharp
[Fact]
public async Task Saving_a_stale_task_throws_the_application_exception()
{
    // …two contexts load the same task; the first one saves a change
    stale!.Title = "Second edit";
    stale.Version++;

    await Assert.ThrowsAsync<ConcurrencyConflictException>(() => secondRepository.SaveAsync(TestContext.Current.CancellationToken));
}
```

Αυτό το test και ένας κύκλος αποθήκευσης και ξαναφορτώματος έτρεξαν σε 630 ms απέναντι στην PostgreSQL. Το `SearchAsync` του fake repository πετά `NotSupportedException`, επειδή μια λίστα δεν μπορεί να σου πει αν ένα query δουλεύει. Και οι αναζητήσεις παίρνουν tests με βάση.

### Σε slices: ο handler απέναντι στην PostgreSQL {#sliced-the-handler-against-postgresql}

Το `CompleteTask.Handle` είναι static μέθοδος, οπότε ένα test την καλεί απευθείας, όπως στην [ενότητα για τα tests του άρθρου για τους controllers](/dump/blog/controllers-and-minimal-apis/#testing). Το test περνά ένα πραγματικό `TaskBoardDb` που δείχνει σε μια βάση για tests, και τα ίδια δύο fakes:

```csharp
[Fact]
public async Task Completing_an_open_task_sets_done_and_completed_at_and_mails_the_assignee()
{
    await using var db = database.CreateContext();
    var assignee = new User { Name = "Ada", Email = $"ada-{Guid.NewGuid()}@example.com", Active = true };
    var task = new TaskItem { Title = "Write the tests", Assignee = assignee, Version = 1 };
    db.Tasks.Add(task);
    await db.SaveChangesAsync(TestContext.Current.CancellationToken);

    var result = await CompleteTask.Handle(task.Id, db, clock, mailSender, TestContext.Current.CancellationToken);

    Assert.IsType<NoContent>(result.Result);
    await db.Entry(task).ReloadAsync(TestContext.Current.CancellationToken);
    Assert.True(task.Done);
    Assert.Equal(clock.GetUtcNow().UtcDateTime, task.CompletedAt);
    Assert.Equal(2, task.Version);
    var email = Assert.Single(mailSender.Sent);
    Assert.Equal(assignee.Email, email.To);
}
```

Οι ίδιες τρεις περιπτώσεις έτρεξαν σε 769 ms. Ελέγχουν μαζί τον κανόνα και το SQL, και τη συνθήκη `NOT (t.done)`.

### Τι προτείνει η τεκμηρίωση του EF Core {#what-the-ef-core-docs-recommend}

Δύο πεποιθήσεις εμφανίζονται εδώ. Η μία είναι ότι ένας handler που χρησιμοποιεί `DbContext` δεν μπορεί να γίνει test. Το test παραπάνω το κάνει, δίνοντας στον handler μια πραγματική βάση. Η άλλη είναι ότι το EF Core χρειάζεται repository για να γίνει test. Ο οδηγός του EF Core για τα tests ξεκινά από τη βάση: «Συνιστούμε στους developers να έχουν καλή κάλυψη με tests που τρέχουν την εφαρμογή τους απέναντι στο ίδιο σύστημα διαχείρισης βάσεων δεδομένων με εκείνο της παραγωγής». Συνιστά repository μόνο ως επιλογή που κάνεις για test doubles: «Αν έχεις αποφασίσει να χρησιμοποιήσεις test double, συνιστούμε να υλοποιήσεις το repository pattern, που σου επιτρέπει να κάνεις stub ή mock το επίπεδο πρόσβασης στα δεδομένα πάνω από το EF Core, αντί να χρησιμοποιήσεις έναν fake provider του EF Core (Sqlite ή in-memory) ή να κάνεις mock το DbSet». Προσθέτει δύο προϋποθέσεις που τηρεί η εκδοχή σε επίπεδα: «το repository σου δεν μπορεί να εκθέτει μεθόδους που επιστρέφουν IQueryable», και «tests απέναντι στην πραγματική βάση θα χρειαστούν μάλλον ακόμα για τα queries που εκθέτει το repository».

Άρα η εκδοχή σε επίπεδα αγοράζει γρήγορα tests για τους κανόνες της. Τα πληρώνει με:

- ένα port για το repository
- ένα fake
- tests του adapter απέναντι στη βάση έτσι κι αλλιώς

Η εκδοχή σε slices έχει λιγότερα, πιο αργά tests που καλύπτουν τον κανόνα και το SQL μαζί. Το e-book αρχιτεκτονικής της Microsoft υποστηρίζει τη δομή σε επίπεδα: «Επειδή το Application Core δεν εξαρτάται από το Infrastructure, είναι πολύ εύκολο να γράψεις αυτόματα unit tests για αυτό το επίπεδο».

## Καταχωρίσεις στην εκκίνηση {#startup-registrations}

Τα δύο αρχεία `Program.cs` καταχωρίζουν τα ίδια services, με δύο επιπλέον γραμμές στην εκδοχή σε επίπεδα:

```csharp
builder.Services.AddNpgsqlDataSource(builder.Configuration.GetConnectionString("TaskBoard")!);
builder.Services.AddDbContext<TaskBoardDb>(options => options.UseNpgsql().UseSnakeCaseNamingConvention());
builder.Services.AddScoped<ITaskRepository, TaskRepository>(); // layered only
builder.Services.AddScoped<ITaskService, TaskService>();       // layered only
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddHttpClient<IMailSender, HttpMailSender>(client => client.BaseAddress = new Uri(builder.Configuration["Mail:BaseUrl"]!));
builder.Services.ConfigureHttpJsonOptions(options => options.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddValidation();
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();
```

Τι να προσέξεις:

- Κάθε επιπλέον γραμμή καταχωρίζει μια κλάση κάτω από το interface που υλοποιεί, όπως έδειξε το [άρθρο για το dependency injection](/dump/blog/aspnet-core-dependency-injection/#a-container-that-does-the-wiring), οπότε όποιος ζητά `ITaskService` παίρνει ένα `TaskService`.
- Και τα δύο είναι scoped επειδή το `TaskRepository` χρησιμοποιεί το scoped `TaskBoardDb`. Ένα singleton repository θα ήταν [captive dependency](/dump/blog/aspnet-core-dependency-injection/#captive-dependencies-and-scope-validation).
- Το `AddHttpClient<IMailSender, HttpMailSender>` καταχωρίζει τον adapter του email και στις δύο εκδοχές και του δίνει ένα `HttpClient` με τη ρυθμισμένη βασική διεύθυνση.
- Τα templates με περισσότερα projects συχνά μεταφέρουν αυτές τις γραμμές σε ένα extension method ανά project, όπως τα `AddApplicationServices()` και `AddInfrastructureServices()` στο template του Jason Taylor.

## Πότε ταιριάζει το καθένα {#when-each-fits}

**Η δομή σε επίπεδα ταιριάζει** όταν:

- Πολλά σημεία εισόδου εκτελούν τους ίδιους κανόνες, και όλα καλούν το `ITaskService`. Εκτός από τα HTTP endpoints, αυτά μπορεί να είναι:
  - ένας listener μιας ουράς
  - ένα scheduled job
  - ένα εργαλείο γραμμής εντολών

  Αυτό είναι το «να τη χρησιμοποιούν χρήστες, προγράμματα, αυτόματα tests ή batch scripts» του Cockburn.
- Θέλεις ο compiler να κρατά τον επιχειρησιακό κώδικα μακριά από το EF Core και το ASP.NET Core. Για να το πετύχεις, δέχεσαι να μεταφράζεις exceptions και records στο project Adapter.
- Οι κανόνες είναι αρκετά πολύπλοκοι ώστε τα γρήγορα unit tests χωρίς βάση να αξίζουν το port του repository και το fake του.
- Ένα εξωτερικό σύστημα έχει πραγματικά πολλές υλοποιήσεις, οι «πολλοί adapters για ένα port» του Cockburn, όπως δύο πάροχοι πληρωμών. Η αλλαγή βάσης δεδομένων είναι το κλασικό παράδειγμα. Ο Fowler όμως σημειώνει: «Σπάνια ακούω να το κάνει κάποιος στην πράξη».

**Η δομή σε slices ταιριάζει** όταν:

- Τα features αλλάζουν ανεξάρτητα. Οι περισσότερες αλλαγές είναι «πρόσθεσε ένα πεδίο σε αυτό το endpoint» ή «πρόσθεσε ένα endpoint», όπου ένα αρχείο ανά request κρατά κάθε αλλαγή σε ένα σημείο.
- Πολλά endpoints κυρίως διαβάζουν και γράφουν γραμμές. Το `TaskService.SearchAsync` είναι μια μέθοδος μίας γραμμής που απλώς περνά την κλήση παρακάτω. Μια δομή σε slices δεν χρειάζεται αυτή τη μέθοδο.
- Μια λειτουργία γράφεται καλύτερα ως μία εντολή SQL δίπλα στον κανόνα της, όπως η atomic ολοκλήρωση.
- Η ομάδα βγάζει με refactor την κοινή λογική έξω από τα slices όταν αρχίζει να επαναλαμβάνεται, που είναι η προϋπόθεση του Bogard.

Τα περισσότερα codebases τα ανακατεύουν. Η εκδοχή σε slices εδώ έχει πάλι ένα port και έναν adapter για την υπηρεσία email, το μόνο πράγμα έξω από τη διεργασία εκτός από τη βάση. Το template Clean Architecture του Jason Taylor πηγαίνει από την άλλη πλευρά. Η τεκμηρίωσή του λέει: «Τα features είναι οργανωμένα ως vertical slices μέσα σε κάθε επίπεδο». Η εφαρμογή αναφοράς eShop της Microsoft φτιάχνει το service Ordering ως projects σε επίπεδα με repositories, και το service Catalog ως ένα project του οποίου τα endpoints χρησιμοποιούν απευθείας το `DbContext`. Ο Steve Smith (Ardalis) συντηρεί templates και για τα δύο: ένα template Clean Architecture σε επίπεδα και ένα σε slices που λέγεται Minimal Clean. Προτείνει: «Ξεκίνα με το Minimal Clean και πέρασε στο Full Clean Architecture αν η εφαρμογή σου γίνει πιο πολύπλοκη».

## Πίσω στο email {#back-to-the-email}

Το «στείλε email στο άτομο στο οποίο έχει ανατεθεί η εργασία» πήγε σε διαφορετικό σημείο σε κάθε εκδοχή. Στην εκδοχή σε slices, μπήκε στα δύο slices που ολοκληρώνουν εργασίες, μέσα από έναν κοινό helper. Η υπηρεσία email κάθεται πίσω από το `IMailSender` σε έναν φάκελο `Mail`. Στην εκδοχή σε επίπεδα, ο κανόνας μπήκε στο `TaskService`, με:

- το `IMailSender` ως port στο project Application
- το `HttpMailSender` ως adapter στο `Out/`
- μία ακόμα μέθοδο στο port του repository για να βρίσκει τη διεύθυνση

Και οι δύο εκδοχές κατέληξαν με το ίδιο port και τον ίδιο adapter για την υπηρεσία email, επειδή είναι έξω από τη διεργασία και τα tests πρέπει να την αντικαθιστούν. Εκεί ανήκουν οι adapters σε όποια δομή κι αν διαλέξεις. Οι δύο δομές διαφωνούν σε όλα όσα είναι μέσα στη διεργασία: αν τα endpoints και ο κώδικας της βάσης κάθονται κι αυτά πίσω από ports, ώστε οι κανόνες να μπορούν να κάνουν compile και να γίνονται test χωρίς αυτά.

| | Σε επίπεδα | Σε slices |
|---|---|---|
| Projects για το feature Tasks | 2 | 1 |
| Αρχεία C# και γραμμές μετά τις τρεις αλλαγές | 20 αρχεία, 524 γραμμές | 14 αρχεία, 398 γραμμές |
| Ολοκλήρωση μιας εργασίας | 3 αρχεία σε 2 projects | 2 αρχεία σε 1 project |
| Προσθήκη προτεραιότητας | 11 αρχεία σε 2 projects | 8 αρχεία σε 1 project |
| Email στο άτομο στο οποίο έχει ανατεθεί η εργασία | 7 αρχεία του κώδικα της εφαρμογής | 7 αρχεία του κώδικα της εφαρμογής |
| SQL της ολοκλήρωσης | φόρτωμα, και μετά `UPDATE … WHERE version = …` | ένα `UPDATE … WHERE NOT (t.done)` |
| Ταυτόχρονες ολοκληρώσεις | `500` χωρίς επανάληψη στο service | atomic στη βάση |
| Ο compiler κρατά το EF Core και το ASP.NET Core έξω από τους κανόνες | ναι | όχι |
| Test του κανόνα ολοκλήρωσης | fakes χωρίς βάση, συν tests του adapter απέναντι στην PostgreSQL | ο handler απέναντι στην PostgreSQL |
| Επιπλέον καταχωρίσεις στην εκκίνηση | 2 | καμία |
| Υπηρεσία email | port και adapter | port και adapter |

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Η εκδοχή σε slices δεν έχει project Application. Γιατί βάζει πάλι την υπηρεσία email πίσω από το `IMailSender`;** Η υπηρεσία email είναι έξω από τη διεργασία. Τα tests περνούν ένα fake που καταγράφει τα μηνύματα, οπότε τρέχουν χωρίς αυτήν, και ο υπόλοιπος κώδικας δεν εξαρτάται από το πώς στέλνεται το email. Αυτός ο λόγος δεν εξαρτάται από τη δομή, γι' αυτό και οι δύο εκδοχές έχουν το ίδιο port και τον ίδιο adapter.
2. **Το `TaskService` πρέπει να ξέρει πότε μια αποθήκευση έχασε από μια ταυτόχρονη αλλαγή, αλλά το EF Core το αναφέρει με `DbUpdateConcurrencyException`. Γιατί δεν μπορεί να το πιάσει το service, και τι κάνει αντί γι' αυτό η εκδοχή;** Ο τύπος του exception είναι στο EF Core, και το project Application δεν έχει αναφορά στο EF Core, οπότε η χρήση του ονόματός του αποτυγχάνει με `CS0246`. Ο adapter του repository πιάνει το exception του EF Core και καθαρίζει τον change tracker. Έπειτα πετά το `ConcurrencyConflictException`, που ορίζει το project Application. Αυτό το πιάνει το service για να ξαναφορτώσει και να ξαναδοκιμάσει.
3. **Ένας συνάδελφος λέει ότι δεν μπορείς να κάνεις test το `CompleteTask.Handle` επειδή παίρνει ένα `TaskBoardDb`. Τι δείχνει το άρθρο, και τι προτείνει η τεκμηρίωση του EF Core;** Το test καλεί απευθείας τον handler με ένα `TaskBoardDb` που δείχνει σε μια πραγματική βάση για tests, μαζί με ένα fake ρολόι και ένα fake αποστολέα email. Η τεκμηρίωση του EF Core συνιστά πρώτα tests απέναντι στο ίδιο σύστημα διαχείρισης βάσεων δεδομένων με εκείνο της παραγωγής σου. Συνιστά repository μόνο αν διαλέξεις test doubles. Τότε το repository δεν πρέπει να εκθέτει μεθόδους που επιστρέφουν `IQueryable`, και τα queries του χρειάζονται ακόμα tests με πραγματική βάση.
4. **Η προσθήκη προτεραιότητας άγγιξε 11 αρχεία στην εκδοχή σε επίπεδα και 8 στην εκδοχή σε slices. Πού πήγαν οι επιπλέον αλλαγές, και τι κερδίζεις από αυτά τα επιπλέον σημεία του κώδικα;** Οι επιπλέον αλλαγές πήγαν:

   - στα records του project Application (`TaskDraft`, `TaskChanges`, `TaskSummary`)
   - στις μετατροπές του `TaskMapping`, που είναι γραμμένες με το χέρι
   - στο query του repository

   Αυτά κρατούν το project Application μακριά από τα records των requests και από το EF Core. Έτσι ο compiler μπορεί να επιβάλει τον κανόνα εξάρτησης και το service μπορεί να γίνει test χωρίς βάση.

## Πηγές και προτάσεις για διάβασμα {#sources-and-further-reading}

- Alistair Cockburn, [Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture) (2005).
- Robert C. Martin, [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html) (2012).
- Jimmy Bogard, [Vertical Slice Architecture](https://www.jimmybogard.com/vertical-slice-architecture/) (2018).
- Martin Fowler, [PresentationDomainDataLayering](https://martinfowler.com/bliki/PresentationDomainDataLayering.html) (2015).
- Microsoft, [Συνηθισμένες αρχιτεκτονικές web εφαρμογών](https://learn.microsoft.com/en-us/dotnet/architecture/modern-web-apps-azure/common-web-application-architectures), από το e-book «Architect Modern Web Applications with ASP.NET Core and Azure». Το κεφάλαιό του για τα tests χρησιμοποιεί ακόμα τον in-memory provider του EF Core, που ο ίδιος ο οδηγός του EF Core για τα tests πλέον δεν συνιστά, και το ευρετήριό του δείχνει σε έναν νεότερο οδηγό.
- EF Core, [Επιλογή στρατηγικής για τα tests](https://learn.microsoft.com/en-us/ef/core/testing/choosing-a-testing-strategy) και [Tests χωρίς το σύστημα διαχείρισης βάσεων δεδομένων που χρησιμοποιείς στην παραγωγή](https://learn.microsoft.com/en-us/ef/core/testing/testing-without-the-database).
- .NET, [Τι είναι το TimeProvider;](https://learn.microsoft.com/en-us/dotnet/standard/datetime/timeprovider-overview) και [FakeTimeProvider](https://learn.microsoft.com/en-us/dotnet/api/microsoft.extensions.time.testing.faketimeprovider).
- Templates, όπως ήταν στα commits που δίνονται: [jasontaylordev/CleanArchitecture](https://github.com/jasontaylordev/CleanArchitecture/tree/1bc2b07ce75864b0c399e8e3d481de5e17aad509), [ardalis/CleanArchitecture](https://github.com/ardalis/CleanArchitecture/tree/e7c79be54ba0b001a5b332c1efe935f520b9db4b), [SSWConsulting/SSW.VerticalSliceArchitecture](https://github.com/SSWConsulting/SSW.VerticalSliceArchitecture/tree/42e7a70804d550f53a1a4a1c4159f8d457bafaba), και [dotnet/eShop](https://github.com/dotnet/eShop/tree/913acea66708a59595351174cee9b29f37179d29).
