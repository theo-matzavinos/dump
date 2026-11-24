---
title: "Ίδιο task board, δύο σχήματα: endpoints resource-style και action-style στο ASP.NET Core"
description: "Φτιάξε μια αναζήτηση εργασιών και την ολοκλήρωση μιας εργασίας ως endpoints resource-style και ως endpoints action-style, δες τι λένε πραγματικά το REST και το HTTP για το POST, και σύγκρινε τι αλλάζει στο binding, στα όρια του URL, στο caching, στα logs, στον κώδικα του client και στο έγγραφο OpenAPI."
pubDate: "2026-10-20T09:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - http
  - dotnet
  - api-design
audience:
  - backend
---

Το endpoint της λίστας στο task board ξεκίνησε ως `GET /tasks?done=false`. Μετά ο κόσμος ζήτησε περισσότερα φίλτρα:

- tags
- υπεύθυνους
- ένα εύρος ημερομηνιών λήξης
- αναζήτηση κειμένου

Το καθένα έγινε ένα ακόμα query parameter:

```text
GET /tasks?done=false&tags=bug&tags=ui&assigneeIds=3&assigneeIds=7&dueFrom=2026-11-01&dueTo=2026-11-30&text=login
```

Κάποιος προτείνει να στέλνονται τα φίλτρα ως JSON, με `POST /tasks/search`. Η απάντηση έρχεται: «Αυτό δεν επιτρέπεται στο REST. Το `POST` είναι για να δημιουργείς πράγματα». Το ίδιο επιχείρημα ακούγεται για το `POST /tasks/{id}/complete`, που το task board το έχει ήδη: δεν θα έπρεπε η ολοκλήρωση μιας εργασίας να είναι ένα `PATCH` που κάνει το `done` `true`;

Ισχύει αυτός ο κανόνας; Και αν διαλέξεις το ένα σχήμα αντί για το άλλο, τι αλλάζει πραγματικά; Αυτό το άρθρο φτιάχνει την αναζήτηση και την ολοκλήρωση εργασίας και με τους δύο τρόπους. Μετά συγκρίνει τι αλλάζει για:

- τον server
- τον browser
- τον κώδικα που καλεί το API

Θα χρειαστείς:

- τη [σύγκριση controllers και minimal APIs](/dump/blog/controllers-and-minimal-apis/) για την εκδοχή του task board με minimal APIs που επεκτείνει αυτό το άρθρο
- το [άρθρο για το OpenAPI](/dump/blog/openapi-spec-that-matches-the-code/) για το πώς το ASP.NET Core παράγει το έγγραφο, και γιατί τα records με ιδιότητες `init` περιγράφουν σωστά τα requests
- το [άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/) για τον χειρισμό του ETag και του `If-Match` στις επεξεργασίες
- το [HTTP από το TCP ως το fetch](/dump/blog/http-from-tcp-to-fetch/) για τις μεθόδους του HTTP και το CORS

Τα κομμάτια του frontend υποθέτουν ότι έχεις δει το `HttpClient` της Angular.

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Δύο τρόποι να διαμορφώσεις το ίδιο API](#two-ways-to-shape-the-same-api)
3. [Τι σημαίνει REST](#what-rest-means)
4. [Τι λένε το HTTP και ο Fielding για το POST](#what-http-and-fielding-say-about-post)
5. [Γιατί όχι GET με body](#why-not-get-with-a-body)
6. [Η αναζήτηση και με τους δύο τρόπους](#searching-both-ways)
7. [Caching, logs και ιστορικό](#caching-logs-and-history)
8. [Η ολοκλήρωση μιας εργασίας και με τους δύο τρόπους](#completing-a-task-both-ways)
9. [Ο κώδικας του client και το έγγραφο OpenAPI](#client-code-and-the-openapi-document)
10. [Πότε ταιριάζει το καθένα](#when-each-fits)
11. [Πίσω στο query string](#back-to-the-query-string)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- το Microsoft.AspNetCore.OpenApi 10.0.13 με το έγγραφο που παράγεται στο build από το άρθρο για το OpenAPI
- το Microsoft.AspNetCore.JsonPatch.SystemTextJson 10.0.13
- τις εκδόσεις του EF Core και του Npgsql από τα προηγούμενα άρθρα
- PostgreSQL 18.6

Τα παραδείγματα τρέχουν στο environment `Production`. Οι έλεγχοι στον browser χρησιμοποιούν:

- Chromium 152
- Node.js 24
- Angular 22.2

Αυτά είναι εκτός του σκοπού αυτού του άρθρου:

- τα formats hypermedia
- τα idempotency keys και οι επαναλήψεις
- το pagination
- το authorization

Οι εργασίες αποκτούν tags και χρόνο ολοκλήρωσης:

```sql
alter table tasks add column tags text[] not null default '{}';
alter table tasks add column completed_at timestamptz;
```

```csharp
public class TaskItem
{
    // …existing properties
    public DateTime? CompletedAt { get; set; }
    public string[] Tags { get; set; } = [];
}
```

Το Npgsql αντιστοιχίζει μια στήλη `text[]` της PostgreSQL σε ένα `string[]` της C# χωρίς επιπλέον ρυθμίσεις. Τα records των απαντήσεων αποκτούν τα νέα πεδία:

```csharp
public record TaskDetails(int Id, string Title, bool Done, DateOnly? DueOn, DateTime? CompletedAt, string[] Tags, int Version);

public record TaskSummary(int Id, string Title, bool Done, DateOnly? DueOn, string[] Tags);
```

Πρόσεξε ότι το task board ήδη ανακατεύει τα δύο σχήματα που συγκρίνει αυτό το άρθρο: το `PUT /tasks/{id}` επεξεργάζεται μια εργασία και το `POST /tasks/{id}/complete` ολοκληρώνει μία.

## Δύο τρόποι να διαμορφώσεις το ίδιο API {#two-ways-to-shape-the-same-api}

Κάθε HTTP request έχει μια μέθοδο και ένα URL. Το URL διαλέγει σε τι στοχεύει το request. Η μέθοδος λέει τι να γίνει με αυτό. Τα δύο σχήματα μοιράζουν αυτή τη δουλειά διαφορετικά.

Σε ένα API **resource-style**, τα URLs ονομάζουν πράγματα: τη συλλογή `/tasks` ή μία εργασία, το `/tasks/42`. Ένα μικρό σύνολο μεθόδων κάνει τα πάντα:

- το `GET` διαβάζει
- το `POST` δημιουργεί
- το `PUT` αντικαθιστά
- το `PATCH` αλλάζει μέρος ενός resource
- το `DELETE` αφαιρεί

Μια λειτουργία όπως η ολοκλήρωση μιας εργασίας εκφράζεται ως αλλαγή στα πεδία της εργασίας.

Σε ένα API **action-style**, τα URLs ονομάζουν λειτουργίες: `/tasks/search`, `/tasks/42/complete`. Οι απλές αναγνώσεις μένουν `GET`. Όλα τα υπόλοιπα είναι ένα `POST` στο URL της λειτουργίας.

```text
Resource-style
GET    /tasks?done=false&tags=bug                                 search
GET    /tasks/42                                                  read one task
PUT    /tasks/42   { "title": …, "dueOn": …, "done": true }       replace the editable fields
PATCH  /tasks/42   [{ "op": "replace", "path": "/done", "value": true }]   change only some fields

Action-style
POST   /tasks/search   { "done": false, "tags": ["bug"] }
GET    /tasks/42
POST   /tasks/42/complete
```

Τι να προσέξεις:

- Και τα δύο σχήματα χρησιμοποιούν με τον ίδιο τρόπο:
  - τις μεθόδους του HTTP
  - τα URLs
  - τα status codes
  - το JSON

  Η διαφορά είναι πού βρίσκεται το ρήμα: στη μέθοδο ή στο URL.
- Η ανάγνωση μίας εργασίας μοιάζει ίδια και στα δύο. Η ολοκλήρωση μίας εργασίας είναι αλλαγή στο `done` στη λίστα resource-style, είτε μέσω `PUT` είτε μέσω `PATCH`. Στη λίστα action-style, είναι ένα δικό της URL.
- Οι ομάδες συχνά λένε το πρώτο σχήμα «REST» και το δεύτερο «RPC», συντομογραφία του remote procedure call: την κλήση μιας συνάρτησης σε άλλο μηχάνημα. Με τον αρχικό ορισμό του REST, κανένα σχήμα σε αυτό το άρθρο δεν είναι REST, οπότε αυτό το άρθρο χρησιμοποιεί άλλα ονόματα.

## Τι σημαίνει REST {#what-rest-means}

Το REST, συντομογραφία του Representational State Transfer, είναι το όνομα που έδωσε ο Roy Fielding στη διδακτορική του διατριβή του 2000 στο αρχιτεκτονικό στυλ του web. Ένας από τους περιορισμούς του είναι ότι οι απαντήσεις του server καθοδηγούν τον client. Οι απαντήσεις περιέχουν τα links και τις φόρμες που λένε στον client τι μπορεί να κάνει μετά. Ο client τα ακολουθεί αντί να φτιάχνει URLs από την τεκμηρίωση. Μια σελίδα HTML δουλεύει έτσι. Ο browser δεν ξέρει τίποτα από πριν για ένα κατάστημα. Ο browser ακολουθεί τα links και υποβάλλει τις φόρμες που περιέχει η σελίδα.

Ο Fielding ήταν σαφής γι' αυτό το 2008: «Αν το hypertext δεν καθοδηγεί τις αλλαγές στην κατάσταση της εφαρμογής και, κατά συνέπεια, τη συμπεριφορά του API, τότε το API δεν μπορεί να είναι RESTful ούτε να είναι REST API. Τελεία».

Οι απαντήσεις του task board δεν περιέχουν links. Ο client του φτιάχνει μόνος του URLs όπως το `/tasks/42`, από όσα ξέρουν οι developers του για το API. Άρα, με αυτόν τον ορισμό, κανένα σχήμα σε αυτό το άρθρο δεν είναι REST. Γι' αυτό το άρθρο χρησιμοποιεί ονόματα που περιγράφουν πώς μοιάζουν τα URLs: resource-style και action-style.

## Τι λένε το HTTP και ο Fielding για το POST {#what-http-and-fielding-say-about-post}

Μια συνηθισμένη πεποίθηση είναι ότι το REST κρατά το `POST` για τη δημιουργία πραγμάτων, οπότε οι αναζητήσεις και οι ενέργειες όπως το «complete» πρέπει να χρησιμοποιούν άλλες μεθόδους. Το ίδιο το HTTP ορίζεται στο RFC 9110. Το RFC 9110 περιγράφει έτσι το `POST`: «The POST method requests that the target resource process the representation enclosed in the request according to the resource's own specific semantics.» Με άλλα λόγια, το resource αποφασίζει τι σημαίνει ένα `POST`. Το RFC 9110 αναφέρει τη δημιουργία ενός resource ως ένα παράδειγμα, δίπλα στο «providing a block of data, such as the fields entered into an HTML form, to a data-handling process.»

Δύο ιδιότητες των μεθόδων μετράνε περισσότερο από τα ονόματα, γιατί οι clients και οι proxies ενεργούν με βάση αυτές:

- Μια μέθοδος είναι **safe** αν είναι ουσιαστικά μόνο για ανάγνωση. Οι safe μέθοδοι είναι:
  - `GET`
  - `HEAD`
  - `OPTIONS`
  - `TRACE`

  Οι browsers και οι crawlers μπορεί να στείλουν safe requests από μόνοι τους, για παράδειγμα για να κάνουν prefetch ένα link.
- Μια μέθοδος είναι **idempotent** αν η αποστολή του ίδιου request δύο φορές έχει το ίδιο επιδιωκόμενο αποτέλεσμα με την αποστολή του μία φορά. Τα `PUT`, `DELETE` και οι safe μέθοδοι είναι idempotent, οπότε ένας client μπορεί να τα ξαναστείλει αυτόματα μετά από μια σύνδεση που κόπηκε.

Το `POST` δεν είναι τίποτα από τα δύο. Ούτε το `PATCH`: το RFC 5789, που ορίζει το `PATCH`, το περιγράφει με τη φράση «is neither safe nor idempotent.» Άρα η μεταφορά του «complete» από `PATCH` σε `POST` δεν σε κάνει να χάνεις καμία εγγύηση που έδινε το HTTP. Αν όμως μεταφέρεις την ολοκλήρωση από `PUT` σε `POST`, χάνεις την εγγύηση ότι η μέθοδος είναι idempotent. Ένας client μπορεί να ξαναστείλει από μόνος του ένα `PUT`, αλλά όχι ένα `POST`, ακόμα κι όταν το endpoint του `POST` συμπεριφέρεται το ίδιο αν επαναληφθεί.

Ο Fielding απάντησε ευθέως σε αυτή την πεποίθηση σε ένα post του 2009 με τίτλο «It is okay to use POST»: «Ψάξε στη διατριβή μου και δεν θα βρεις καμία αναφορά σε CRUD ή POST». Συνεχίζει: «Οι συγκεκριμένοι ορισμοί των μεθόδων (με εξαίρεση τη σχέση του GET με την ανάκτηση ενός resource) απλώς δεν έχουν σημασία για το αρχιτεκτονικό στυλ REST». Κλείνει με το «Δεν χρειάζεται να χρησιμοποιούμε PUT για κάθε αλλαγή κατάστασης στο HTTP. Το REST δεν είπε ποτέ ότι πρέπει».

Στο ίδιο post ο Fielding βάζει ένα όριο που αφορά τις αναζητήσεις: «Δεν είναι RESTful να χρησιμοποιείς POST για ανάκτηση πληροφορίας όταν αυτή η πληροφορία αντιστοιχεί σε ένα πιθανό resource, γιατί αυτή η χρήση εμποδίζει την ασφαλή επαναχρησιμοποίηση και το όφελος που προκύπτει όταν κι άλλοι μπορούν να χρησιμοποιήσουν το ίδιο URI». Άρα για την ολοκλήρωση μιας εργασίας, ο Fielding και το RFC 9110 συμφωνούν ότι το `POST` είναι εντάξει. Για μια αναζήτηση, ο Fielding προτιμά `GET` με τα φίλτρα στο URL, γιατί ένα URL μπορεί να μπει σε cache, να γίνει link και να ξαναχρησιμοποιηθεί. Οι ενότητες παρακάτω δείχνουν τι σου δίνει αυτό το URL και τι σου κοστίζει.

Τα μεγάλα δημόσια APIs χρησιμοποιούν και τα δύο σχήματα. Οι οδηγίες της Microsoft για τα Azure REST APIs λένε «ΧΡΗΣΙΜΟΠΟΙΗΣΕ μια λειτουργία POST για οποιαδήποτε ενέργεια σε ένα resource ή μια συλλογή», με URLs όπως το `…/users:grant`. Ο οδηγός σχεδίασης APIs της Google χρησιμοποιεί `GET` για τις standard μεθόδους λίστας του, με το φίλτρο στο query string. Χρησιμοποιεί `POST` για custom μεθόδους όπως το `POST /v1/{name}:archive`. Ο οδηγός προσθέτει ότι «το POST μπορεί να χρησιμοποιηθεί για μεθόδους ανάκτησης δεδομένων αν το payload του request μπορεί να ξεπεράσει τα όρια μεγέθους του URL». Οι οδηγίες του Microsoft Graph προτείνουν `POST` με ένα segment `$query` όταν οι επιλογές ενός query κάνουν το URL πολύ μακρύ.

## Γιατί όχι GET με body {#why-not-get-with-a-body}

Αν το πρόβλημα είναι ένα μακρύ query string, μπορεί να σκεφτείς ότι το λύνει ένα `GET` με JSON body. Η μέθοδος μένει `GET` και τα φίλτρα πάνε στο body. Το ASP.NET Core το δέχεται αν ζητήσεις ρητά το body. Εδώ το endpoint περνά το `search`, το record `TaskSearch` που γίνεται bind από το body, στον handler `Search` που φτιάχνει η επόμενη ενότητα:

```csharp
tasks.MapGet("/search", ([FromBody] TaskSearch search, TaskBoardDb db, CancellationToken cancellationToken) =>
    Search(search, db, cancellationToken));
```

```bash
curl -X GET http://localhost:5109/tasks/search -H 'Content-Type: application/json' -d '{"tags":["bug"]}'
```

Αυτό απαντά `200`. Χωρίς το `[FromBody]`, η εφαρμογή αποτυγχάνει με το «Body was inferred but the method does not allow inferred body parameters». Τα minimal APIs συμπεραίνουν binding από το body για μια σύνθετη παράμετρο μόνο σε μεθόδους εκτός από αυτές:

- `GET`
- `DELETE`
- `HEAD`
- `OPTIONS`
- `TRACE`
- `CONNECT`

Ο browser είναι εκεί που σταματάει. Το `fetch` αρνείται να το στείλει:

```js
await fetch("/tasks/search", {
  method: "GET",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ tags: ["bug"] }),
});
```

```text
TypeError: Failed to execute 'fetch' on 'Window': Request with GET/HEAD method cannot have body.
```

Το `HttpClient` της Angular χρησιμοποιεί το `fetch` από προεπιλογή, οπότε το `http.request("GET", url, { body })` αποτυγχάνει με ένα `HttpErrorResponse` που έχει status `0` και μήνυμα με το ίδιο `TypeError`. Κανένα request δεν φεύγει από τον browser.

Τα standards στηρίζουν τον browser. Για το περιεχόμενο ενός request `GET`, το RFC 9110 χρησιμοποιεί τη διατύπωση «has no generally defined semantics, cannot alter the meaning or target of the request, and might lead some implementations to reject the request». Οι caches αναγνωρίζουν μια απάντηση από τη μέθοδο και το URL της. Έτσι, δύο αναζητήσεις με διαφορετικά bodies αλλά ίδιο URL θα έμοιαζαν με το ίδιο request για μια cache. Η δεύτερη θα μπορούσε να πάρει τα αποτελέσματα της πρώτης. Για ένα body σε request `GET`, το OpenAPI 3.1 λέει «SHOULD be avoided if possible.»

Το HTTP έχει προσθέσει από τότε μια μέθοδο ακριβώς γι' αυτό: το `QUERY`, που δημοσιεύτηκε ως RFC 10008 τον Ιούνιο του 2026. Το `QUERY` είναι ένα safe και idempotent request που φέρνει το query του στο body. Το ASP.NET Core 10 μπορεί να το δρομολογήσει με το `MapMethods`. Ο generator του OpenAPI στο ASP.NET Core όμως αφήνει τα endpoints `QUERY` έξω από το έγγραφο. Οι περισσότεροι proxies, caches και CDNs δεν χειρίζονται ακόμα το `QUERY`.

## Η αναζήτηση και με τους δύο τρόπους {#searching-both-ways}

Και οι δύο αναζητήσεις δέχονται τα ίδια φίλτρα, οπότε μπορούν να μοιράζονται ένα record. Το record χρησιμοποιεί ιδιότητες `init` για τον λόγο που έδειξε το άρθρο για το OpenAPI. Ένα positional record θα έκανε το έγγραφο να δείχνει κάθε φίλτρο ως υποχρεωτικό.

```csharp
public record TaskSearch
{
    public bool? Done { get; init; }
    public string[]? Tags { get; init; }
    public int[]? AssigneeIds { get; init; }
    public DateOnly? DueFrom { get; init; }
    public DateOnly? DueTo { get; init; }
    public string? Text { get; init; }
}
```

Το `List` αντικαθιστά τις προηγούμενες παραμέτρους του `assigneeId` και `dueBefore` με το record. Οι δύο handlers διαφέρουν μόνο στο από πού έρχεται το record:

```csharp
tasks.MapGet("/", List);
tasks.MapPost("/search", Search);

public static async Task<Ok<List<TaskSummary>>> List([AsParameters] TaskSearch search, TaskBoardDb db, CancellationToken cancellationToken)
{
    var tasks = await Find(db, search, cancellationToken);
    return TypedResults.Ok(tasks);
}

public static async Task<Ok<List<TaskSummary>>> Search(TaskSearch search, TaskBoardDb db, CancellationToken cancellationToken)
{
    var tasks = await Find(db, search, cancellationToken);
    return TypedResults.Ok(tasks);
}

static Task<List<TaskSummary>> Find(TaskBoardDb db, TaskSearch search, CancellationToken cancellationToken) =>
    TaskFilters.Apply(db.Tasks, search)
        .OrderBy(t => t.DueOn).ThenBy(t => t.Id)
        .Take(20)
        .Select(t => new TaskSummary(t.Id, t.Title, t.Done, t.DueOn, t.Tags))
        .ToListAsync(cancellationToken);
```

Τι να προσέξεις:

- Το `[AsParameters]` λέει στο ASP.NET Core να κάνει bind κάθε ιδιότητα του record σαν να ήταν δική της παράμετρος του handler. Για ένα `GET`, αυτό σημαίνει το query string.
- Στο `Search`, το ίδιο record δεν έχει attribute. Σε ένα `POST`, τα minimal APIs διαβάζουν μια σύνθετη παράμετρο από το JSON body.
- Το `TaskFilters.Apply` προσθέτει ένα `Where` για κάθε φίλτρο που έχει τιμή, όπως το endpoint της λίστας στο άρθρο για τους controllers πρόσθεσε το φίλτρο `dueBefore`.

<details>
<summary>Ολόκληρο το <code>TaskFilters.cs</code></summary>

```csharp
public static class TaskFilters
{
    public static IQueryable<TaskItem> Apply(IQueryable<TaskItem> tasks, TaskSearch search)
    {
        if (search.Done is not null)
        {
            tasks = tasks.Where(t => t.Done == search.Done);
        }

        if (search.Tags is { Length: > 0 })
        {
            tasks = tasks.Where(t => t.Tags.Any(tag => search.Tags.Contains(tag)));
        }

        if (search.AssigneeIds is { Length: > 0 })
        {
            tasks = tasks.Where(t => t.AssigneeId != null && search.AssigneeIds.Contains(t.AssigneeId.Value));
        }

        if (search.DueFrom is not null)
        {
            tasks = tasks.Where(t => t.DueOn >= search.DueFrom);
        }

        if (search.DueTo is not null)
        {
            tasks = tasks.Where(t => t.DueOn <= search.DueTo);
        }

        if (!string.IsNullOrWhiteSpace(search.Text))
        {
            tasks = tasks.Where(t => t.Title.Contains(search.Text));
        }

        return tasks;
    }
}
```

</details>

Το `GET` της αρχής και το αντίστοιχο `POST`:

```bash
curl "http://localhost:5109/tasks?done=false&tags=bug&tags=ui&assigneeIds=3&assigneeIds=7&dueFrom=2026-11-01&dueTo=2026-11-30&text=login"

curl -X POST http://localhost:5109/tasks/search -H 'Content-Type: application/json' \
  -d '{"done":false,"tags":["bug","ui"],"assigneeIds":[3,7],"dueFrom":"2026-11-01","dueTo":"2026-11-30","text":"login"}'
```

επιστρέφουν τις ίδιες οκτώ εργασίες. Το EF Core στέλνει την ίδια SQL και για τα δύο:

```sql
SELECT t.id, t.title, t.done, t.due_on, t.tags
FROM tasks AS t
WHERE t.done = @search_Done AND t.tags && @search_Tags AND t.assignee_id IS NOT NULL
  AND t.assignee_id = ANY (@search_AssigneeIds) AND t.due_on >= @search_DueFrom
  AND t.due_on <= @search_DueTo AND t.title LIKE @search_Text_contains
ORDER BY t.due_on, t.id
LIMIT @p
```

(Το `&&` είναι ο τελεστής της PostgreSQL που σημαίνει «οι πίνακες έχουν τουλάχιστον ένα κοινό στοιχείο».) Η βάση δεδομένων δεν μπορεί να ξεχωρίσει τα δύο σχήματα. Όλες οι διαφορές βρίσκονται στο πώς ταξιδεύουν τα φίλτρα.

### Τι μπορεί να μεταφέρει ένα query string {#what-a-query-string-can-carry}

Ένα JSON body έχει τύπους:

- πίνακες
- αριθμούς
- εμφωλευμένα αντικείμενα

Ένα query string είναι μια λίστα από ζεύγη κειμένου `name=value` χωρίς εμφώλευση, οπότε ο server πρέπει να αποφασίσει πώς θα μετατρέψει κάθε τιμή σε τύπο της C#:

| Query string | Το `TaskSearch` παίρνει | Αποτέλεσμα |
|---|---|---|
| `tags=bug&tags=ui` | `["bug", "ui"]` | εργασίες με tag `bug` ή `ui` |
| `tags=bug,ui` | `["bug,ui"]` | καμία εργασία: το κόμμα δεν χωρίζει τιμές |
| `dueFrom=2026-12-01` | 1 Δεκεμβρίου 2026 | εργασίες με λήξη από την 1η Δεκεμβρίου και μετά |
| `dueFrom=01/12/2026` | 12 Ιανουαρίου 2026 | εργασίες με λήξη ήδη από τον Οκτώβριο, όταν εμφανίζονται οι πρώτες ημερομηνίες λήξης στα δεδομένα |
| `dueFrom=2026-13-01` | τίποτα | `400 Bad Request` |
| `Done=false&TAGS=docs` | `Done = false`, `["docs"]` | τα ονόματα αγνοούν κεφαλαία και πεζά |

Η ημερομηνία με κάθετους είναι αυτή που θέλει προσοχή. Οι τιμές του query string γίνονται parse με την invariant culture, που βάζει πρώτα τον μήνα. Έτσι, αν εννοούσες την 1η Δεκεμβρίου, παίρνεις όλες τις εργασίες με λήξη από τον Οκτώβριο και μετά. Δεν εμφανίζεται σφάλμα. Σε ένα JSON body, οι ημερομηνίες ακολουθούν το format ISO 8601, `2026-12-01`. Εκεί, μια ημερομηνία σε οποιοδήποτε άλλο format αποτυγχάνει.

Η δομή είναι το άλλο όριο. Ας πούμε ότι το εύρος των ημερομηνιών λήξης γίνεται εμφωλευμένο record:

```csharp
public record DateRange(DateOnly? From, DateOnly? To);

public record TaskSearch
{
    // …
    public DateRange? Due { get; init; }
}
```

Η αναζήτηση με `POST` κάνει bind το `{"due":{"from":"2026-12-01","to":"2026-12-31"}}` χωρίς καμία αλλαγή. Η εκδοχή με `GET` δεν μπορεί. Το ASP.NET Core αποφασίζει ότι το `Due` πρέπει να έρθει από το body, κάτι που το `GET` δεν επιτρέπει. Το πρώτο request σε οποιοδήποτε endpoint αποτυγχάνει με `500`, ενώ το log δείχνει:

```text
System.InvalidOperationException: Body was inferred but the method does not allow inferred body parameters.
Below is the list of parameters that we found:

Parameter           | Source
---------------------------------------------------------------------------------
Done                | Query String (Inferred)
Tags                | Query String (Inferred)
AssigneeIds         | Query String (Inferred)
Due                 | Body (Inferred)
Text                | Query String (Inferred)
```

Με την παραγωγή του εγγράφου στο build, το `dotnet build` αποτυγχάνει με το ίδιο μήνυμα, οπότε το μαθαίνεις πριν το deploy. Τα φίλτρα χωρίς εμφώλευση δουλεύουν σε ένα query string. Αυτά χρειάζονται ένα σχήμα ονομασίας που σχεδιάζεις και κάνεις parse μόνος σου:

- ομάδες
- συνθήκες «αυτό ή εκείνο»
- εμφωλευμένα εύρη

### Πόσο μακρύ μπορεί να γίνει ένα URL {#how-long-a-url-can-get}

Οι λίστες από IDs κάνουν τα URLs να μεγαλώνουν πιο γρήγορα. Ο Kestrel, ο web server του ASP.NET Core, περιορίζει τη γραμμή του request (τη μέθοδο, το URL και την έκδοση του HTTP) στα 8 KB από προεπιλογή. Πρόσθεσε tags στην αναζήτηση μέχρι ο Kestrel να απορρίψει το request:

```text
582 tags   request line 8,178 bytes   200 OK
583 tags   request line 8,192 bytes   414 URI Too Long   (empty body)
```

Κάθε server ή proxy που παραλαμβάνει το request πριν από τον Kestrel έχει δικό του όριο. Κάποια είναι χαμηλότερα. Ο IIS, από προεπιλογή, απορρίπτει query strings πάνω από 2.048 χαρακτήρες με `404.15`, ένα `404` με substatus code, όχι ένα `414`. Το Amazon CloudFront απορρίπτει URLs πάνω από 8.192 bytes. Ο Chromium δέχεται URLs μέχρι 2 MB, οπότε ο browser σπάνια αποτυγχάνει πρώτος. Ένα JSON body έχει πολύ μεγαλύτερο περιθώριο. Ο Kestrel δέχεται bodies σε requests μέχρι 30.000.000 bytes από προεπιλογή. Η ίδια αναζήτηση με 5.000 tags, 60 KB JSON, απαντά `200`.

Το RFC 9110 προτείνει όλα να υποστηρίζουν URLs τουλάχιστον 8.000 octets. Για το `414`, το RFC 9110 χρησιμοποιεί τη διατύπωση «only likely to occur when a client has improperly converted a POST request to a GET request with long query information.»

## Caching, logs και ιστορικό {#caching-logs-and-history}

Μια απάντηση σε `GET` μπορεί να μπει σε cache. Μια απάντηση σε `POST`, στην πράξη, δεν μπορεί. Δώσε και στους δύο handlers αναζήτησης το ίδιο header:

```csharp
context.Response.Headers.CacheControl = "private, max-age=30";
```

(Με το `private`, μόνο η cache του browser μπορεί να κρατήσει την απάντηση. Το `max-age=30` την κρατά φρέσκια για 30 δευτερόλεπτα. Το [Γιατί οι χρήστες βλέπουν ακόμα την παλιά έκδοση](/dump/blog/caching-static-files-and-requests/#fetch-calls-get-the-same-treatment) εξηγεί πώς οι κλήσεις `fetch` χρησιμοποιούν την cache του browser.) Μια σελίδα στον Chromium που στέλνει κάθε αναζήτηση δύο φορές:

```js
await fetch("/tasks?done=false&tags=bug");
await fetch("/tasks?done=false&tags=bug");

const body = JSON.stringify({ done: false, tags: ["bug"] });
const headers = { "Content-Type": "application/json" };
await fetch("/tasks/search", { method: "POST", headers, body });
await fetch("/tasks/search", { method: "POST", headers, body });
```

φτάνει στον server τρεις φορές. Το δεύτερο `GET` απαντήθηκε από την cache του browser. Και τα δύο requests `POST` πέρασαν. Το RFC 9110 επιτρέπει το caching μιας απάντησης σε `POST` μόνο με επιπλέον προϋποθέσεις. Σημειώνει ότι «the overwhelming majority of cache implementations only support GET and HEAD.» Τα CDNs και οι άλλες κοινόχρηστες caches δουλεύουν με τον ίδιο τρόπο. Το αν μια λίστα εργασιών σε cache είναι καλή ιδέα εξαρτάται από το πόσο φρέσκα πρέπει να είναι τα αποτελέσματα. Μόνο το σχήμα με `GET` όμως σου δίνει την επιλογή.

Το URL ταξιδεύει και πιο μακριά από το body. Όταν το `Microsoft.AspNetCore.Hosting.Diagnostics` κάνει logging σε `Information`, το ASP.NET Core καταγράφει το πλήρες URL κάθε request:

```text
Request starting HTTP/1.1 GET http://localhost:5109/tasks?done=false&tags=bug - - -
Request starting HTTP/1.1 POST http://localhost:5109/tasks/search - application/json 29
```

Τα templates του `dotnet new` ορίζουν το `Microsoft.AspNetCore` σε `Warning`, που κρύβει αυτές τις γραμμές. Οι reverse proxies όπως ο nginx όμως γράφουν τη γραμμή του request, μαζί με το query string, στα access logs τους από προεπιλογή. Οι browsers κρατούν τα URLs των σελίδων στο ιστορικό τους. Το RFC 9110 το λέει καθαρά: «URIs are intended to be shared, not secured». Γι' αυτό η προδιαγραφή κρίνει ότι είναι «unwise to include information within a URI that is sensitive, personally identifiable, or a risk to disclose.» Ένα φίλτρο κειμένου που περιέχει το όνομα ή το email ενός πελάτη καταλήγει σε όλα αυτά τα σημεία ως μέρος ενός URL. Ως μέρος ενός body σε `POST`, δεν καταλήγει σε κανένα.

Μια συνηθισμένη ανησυχία είναι ότι μια αναζήτηση με `POST` δεν μπορεί να μπει σε σελιδοδείκτη ή να μοιραστεί. Αυτό που μπαίνει σε σελιδοδείκτη και μοιράζεται είναι το URL της σελίδας στη γραμμή διευθύνσεων, όχι το URL του request στο API που στέλνει η σελίδα. Το [Το URL είναι μέρος της κατάστασης της εφαρμογής σου](/dump/blog/urls-as-application-state/) κρατά τα φίλτρα της λίστας εργασιών στο URL της σελίδας, όπως το `/tasks?status=open&q=login`. Εκείνο το άρθρο φτιάχνει ένα ελεγμένο `ViewState` από το URL της σελίδας. Το component μπορεί να στείλει αυτή την κατάσταση σε οποιοδήποτε από τα δύο endpoints:

```ts
searchTasks(view: ViewState) {
  return this.http.post<TaskSummary[]>("/tasks/search", {
    done: view.status === "all" ? null : view.status === "completed",
    text: view.q || null,
  });
}
```

Η ανανέωση, το Back και τα αντιγραμμένα links συνεχίζουν να δουλεύουν, γιατί εξαρτώνται από το URL της σελίδας. Αυτό που χάνει το `POST` είναι ένα URL για την ίδια την απάντηση του API, ένα URL που μοιράζεται και μπαίνει σε cache. Είναι αυτό που ο Fielding περιγράφει ως «το όφελος που προκύπτει όταν κι άλλοι μπορούν να χρησιμοποιήσουν το ίδιο URI».

## Η ολοκλήρωση μιας εργασίας και με τους δύο τρόπους {#completing-a-task-both-ways}

### Resource-style: αντικατάσταση με PUT ή μερική αλλαγή με PATCH {#resource-style-replace-with-put-or-patch-with-patch}

Τα APIs resource-style συνήθως δίνουν δύο τρόπους να αλλάξεις μια εργασία. Το RFC 9110 ορίζει το `PUT` ως request που ζητά «the state of the target resource be created or replaced with the state defined by the representation enclosed in the request message content». Άρα με το `PUT`, ο client στέλνει κάθε πεδίο που επιτρέπεται να αλλάξει. Το `PATCH` αλλάζει μόνο μέρος του resource. Το `PUT /tasks/{id}` του task board από τα προηγούμενα άρθρα ήδη αντικαθιστά τα πεδία που επιτρέπεται να αλλάξει ο client. Αυτό το άρθρο προσθέτει ένα `PATCH` του οποίου το body απαριθμεί μόνο τις αλλαγές.

Το `done` μπαίνει στα πεδία που επιτρέπεται να αλλάξει ο client:

```csharp
public record TaskEdit(string Title, DateOnly? DueOn, bool Done);

tasks.MapPut("/{id:int}", Replace);
tasks.MapPatch("/{id:int}", Patch);
```

Το `Replace` είναι ο handler `Edit` των προηγούμενων άρθρων, με άλλο όνομα, μαζί με τους ελέγχους του για `If-Match` και ETag. Και οι δύο handlers τελειώνουν καλώντας την ίδια μέθοδο για να αντιγράψουν μια επεξεργασία στην εργασία:

```csharp
static void ApplyEdit(TaskItem task, TaskEdit edit)
{
    var completing = edit.Done && !task.Done;
    var reopening = !edit.Done && task.Done;
    if (completing)
    {
        task.CompletedAt = DateTime.UtcNow;
    }

    if (reopening)
    {
        task.CompletedAt = null;
    }

    task.Title = edit.Title;
    task.DueOn = edit.DueOn;
    task.Done = edit.Done;
    task.Version++;
}
```

Τι να προσέξεις:

- Ο κώδικας καταλαβαίνει ότι κάποιος ολοκλήρωσε την εργασία συγκρίνοντας την παλιά και τη νέα τιμή του `done`. Ο κανόνας «η ολοκλήρωση ορίζει το `CompletedAt`» ζει μέσα σε μια γενική επεξεργασία, δίπλα στις αλλαγές τίτλου και ημερομηνίας.
- Το ξανάνοιγμα έρχεται δωρεάν: κάνε το `done` `false`.
- Αν κάνεις το `done` `true` σε μια εργασία που είναι ήδη ολοκληρωμένη, δεν αλλάζει τίποτα εκτός από την έκδοση.

Ένα `PUT` αντικαθιστά κάθε πεδίο που επιτρέπεται να αλλάξει ο client. Αυτό μετράει μόλις προστεθεί ένα πεδίο. Ένας client γραμμένος πριν υπάρξει το `done` μετονομάζει μια ολοκληρωμένη εργασία:

```bash
curl -X PUT http://localhost:5109/tasks/1 -H 'Content-Type: application/json' -H 'If-Match: "2"' \
  -d '{"title":"Plan the task list #1 (renamed)","dueOn":"2026-10-09"}'
```

```json
{"id":1,"title":"Plan the task list #1 (renamed)","done":false,"dueOn":"2026-10-09","completedAt":null,"tags":["bug","ui"],"version":3}
```

Το `done` που έλειπε διαβάστηκε ως `false`, οπότε η μετονομασία ξανάνοιξε την εργασία και έσβησε τον χρόνο ολοκλήρωσής της. Αυτό σημαίνει αντικατάσταση: ό,τι αφήνει έξω ο client χάνεται. Ένα body χωρίς `title` αποτυγχάνει χειρότερα, γιατί ο τίτλος `null` φτάνει στον περιορισμό `not null` της βάσης δεδομένων. Ο client παίρνει `500`.

Ένα `PATCH` το αποφεύγει αυτό στέλνοντας μόνο την αλλαγή. Το task board χρησιμοποιεί JSON Patch (RFC 6902), όπου το body είναι μια λίστα από λειτουργίες. Η καθεμία έχει ένα `op` και ένα `path` που ονομάζει το πεδίο. Το RFC 6902 περιορίζει το `op` σε `add`, `remove`, `replace`, `move`, `copy` ή `test`. Το ASP.NET Core 10 διαβάζει JSON Patch με το package `Microsoft.AspNetCore.JsonPatch.SystemTextJson`:

```csharp
public static async Task<Results<NoContent, NotFound, ValidationProblem, ProblemHttpResult>> Patch(int id, JsonPatchDocument<TaskEdit> patch, HttpContext context, TaskBoardDb db, CancellationToken cancellationToken)
{
    // …the same If-Match, 404, and ETag checks as Replace

    var edit = new TaskEdit(task.Title, task.DueOn, task.Done);
    var errors = new List<string>();
    patch.ApplyTo(edit, error => errors.Add(error.ErrorMessage));
    if (errors.Count > 0)
    {
        return TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["patch"] = [.. errors] });
    }

    ApplyEdit(task, edit);

    // …save and answer 204, as Replace does
}
```

```bash
curl -X PATCH http://localhost:5109/tasks/1 -H 'Content-Type: application/json-patch+json' -H 'If-Match: "1"' \
  -d '[{"op":"replace","path":"/done","value":true}]'
```

Αυτό απαντά `204` και ολοκληρώνει την εργασία, αφήνοντας ίδιους τον τίτλο και την ημερομηνία λήξης. Τι να προσέξεις:

- Το patch εφαρμόζεται σε ένα `TaskEdit` που φτιάχνεται από την τρέχουσα εργασία, όχι στο entity. Η τεκμηρίωση της Microsoft για το JSON Patch προειδοποιεί ότι αλλιώς οι λειτουργίες μπορούν να αλλάξουν «εσωτερικά flags, IDs ή υπολογισμένα πεδία». Όταν εφαρμόστηκε στο `TaskItem`, ένα patch που αντικαθιστούσε τα `/id`, `/version` και `/completedAt` πέτυχε χωρίς σφάλματα. Όταν εφαρμόζεται στο `TaskEdit`, τα ίδια paths παίρνουν ένα `400` επικύρωσης: «The target location specified by path segment 'version' was not found.»
- Μετά το patch, τρέχει το ίδιο `ApplyEdit`, οπότε η ολοκλήρωση συνεχίζει να συμπεραίνεται από την αλλαγή του `done`.
- Το `JsonPatchDocument<T>` λέει στο routing ότι το endpoint δέχεται μόνο `application/json-patch+json`. Το ίδιο body, αν σταλεί ως `application/json`, παίρνει `415 Unsupported Media Type`.
- Τα παλιότερα projects χρησιμοποιούν το `Microsoft.AspNetCore.JsonPatch`, που βασίζεται στο Newtonsoft.Json. Το format των λειτουργιών είναι το ίδιο. Το JSON Merge Patch (RFC 7396) είναι ένα διαφορετικό format για την ίδια δουλειά. Το body του απαριθμεί μόνο τα πεδία που άλλαξαν, ως απλό JSON.

Από τη λίστα εργασιών, η ολοκλήρωση θέλει δύο requests με οποιαδήποτε από τις δύο μεθόδους. Το `TaskSummary` δεν έχει έκδοση ούτε ETag. Έτσι ο client πρώτα φορτώνει την εργασία με `GET /tasks/1` για να πάρει το ETag της (και, για το `PUT`, τα τρέχοντα πεδία της). Μετά ο client στέλνει το `PUT` ή το `PATCH` με `If-Match`. Χωρίς `If-Match`, και τα δύο απαντούν `428 Precondition Required`.

### Action-style: ένα endpoint ανά λειτουργία {#action-style-an-endpoint-per-operation}

Το `POST /tasks/{id}/complete` υπάρχει από το άρθρο για τους controllers. Τώρα καταγράφει τον χρόνο ολοκλήρωσης και αφήνει ίδιες τις ολοκληρωμένες εργασίες:

```csharp
public static async Task<Results<NoContent, NotFound>> Complete(int id, TaskBoardDb db, CancellationToken cancellationToken)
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
```

Τι να προσέξεις:

- Είναι ένα `UPDATE … WHERE t.id = @id AND NOT (t.done)`, το ατομικό update από το άρθρο για τα transactions. Δύο άνθρωποι που ολοκληρώνουν ταυτόχρονα την ίδια εργασία δεν μπορούν να την αλλάξουν και οι δύο.
- Δεν χρειάζεται ETag, γιατί δεν αντικαθιστά ποτέ τον τίτλο ή την ημερομηνία λήξης με τιμές που φόρτωσε νωρίτερα ο client. Ο client στέλνει ένα request χωρίς body.
- Η ολοκλήρωση μιας εργασίας που είναι ήδη ολοκληρωμένη απαντά `204` και δεν αλλάζει τίποτα. Ο χρόνος ολοκλήρωσης και η έκδοση μένουν όπως ήταν. Μια εργασία που δεν υπάρχει απαντά `404`.
- Η αύξηση της έκδοσης συνεχίζει να προστατεύει τις επεξεργασίες. Όποιος φόρτωσε την εργασία πριν ολοκληρωθεί και μετά στέλνει ένα `PUT` ή ένα `PATCH` με το παλιό ETag παίρνει `412 Precondition Failed`.
- Το ξανάνοιγμα χρειάζεται δικό του endpoint, όπως το `POST /tasks/{id}/reopen`. Κάθε λειτουργία που υποστηρίζει το API είναι ένα endpoint ακόμα.

## Ο κώδικας του client και το έγγραφο OpenAPI {#client-code-and-the-openapi-document}

Στην Angular, οι δύο αναζητήσεις μοιάζουν έτσι:

```ts
// Resource-style
this.http.get<TaskSummary[]>("/tasks", {
  params: { done: false, tags: ["bug", "ui"], dueFrom: "2026-12-01" },
});

// Action-style
this.http.post<TaskSummary[]>("/tasks/search", {
  done: false, tags: ["bug", "ui"], dueFrom: "2026-12-01",
});
```

Το `HttpClient` μετατρέπει το αντικείμενο `params` σε `done=false&tags=bug&tags=ui&dueFrom=2026-12-01`, με επαναλαμβανόμενα keys για τον πίνακα, που είναι αυτό που περιμένει το ASP.NET Core. Το body του `POST` είναι το record `TaskSearch` γραμμένο ως JSON. Και οι δύο handlers παίρνουν τις ίδιες τιμές `TaskSearch`, το `GET` από το query string και το `POST` από το body του, οπότε και οι δύο κλήσεις επιστρέφουν τις ίδιες 20 εργασίες.

Η ολοκλήρωση μιας εργασίας διαφέρει περισσότερο:

```ts
// Resource-style: load the task for its ETag, then patch done
const response = await firstValueFrom(this.http.get<TaskDetails>(`/tasks/${id}`, { observe: "response" }));
await firstValueFrom(
  this.http.patch(`/tasks/${id}`, [{ op: "replace", path: "/done", value: true }], {
    headers: { "Content-Type": "application/json-patch+json", "If-Match": response.headers.get("ETag")! },
  }),
);

// Action-style
await firstValueFrom(this.http.post(`/tasks/${id}/complete`, null));
```

Αν το frontend τρέχει σε άλλο origin, τα σχήματα διαφέρουν και στο CORS. Ένα `GET` με query string είναι ένα simple request, που στέλνεται αμέσως. Ένα `POST` με JSON body δεν είναι. Στη δοκιμή με διαφορετικά origins, ο Chromium έστειλε preflight `OPTIONS` πριν από την αναζήτηση με `POST`. Έστειλε απευθείας το `GET`. Το [HTTP από το TCP ως το fetch](/dump/blog/http-from-tcp-to-fetch/#cors-with-preflight) εξηγεί τα preflights. Τα `PUT` και `PATCH` με `If-Match` προκαλούν κι αυτά ένα. Το `Access-Control-Max-Age` αφήνει τον browser να ξαναχρησιμοποιήσει την απάντηση.

Το έγγραφο OpenAPI που παράγεται στο build απαριθμεί τα endpoints έτσι:

```text
GET    /tasks                  query: Done, Tags, AssigneeIds, DueFrom, DueTo, Text            200
POST   /tasks/search           body: TaskSearch                                                200
PUT    /tasks/{id}             body: TaskEdit                                                  204, 404, 412, 428
PATCH  /tasks/{id}             body: JsonPatchDocument, as application/json-patch+json         204, 400, 404, 412, 428
POST   /tasks/{id}/complete                                                                    204, 404
```

Τι να προσέξεις:

- Η ολοκλήρωση μιας εργασίας είναι μια λειτουργία με όνομα στο έγγραφο action-style. Στο έγγραφο resource-style, είναι ένα boolean `done` μέσα στο `TaskEdit`. Ο κώδικας καταγράφει τον χρόνο ολοκλήρωσης όταν η τιμή γίνει `true`. Ξανανοίγει την εργασία όταν γίνει `false`. Το έγγραφο δεν περιγράφει αυτές τις δύο συμπεριφορές.
- Το schema του body του `PATCH` είναι μια γενική λίστα από λειτουργίες: ένα `op` από τη λίστα του RFC 6902 και ένα `path` που μπορεί να είναι οποιοδήποτε string. Το έγγραφο δεν λέει:
  - ποια paths υπάρχουν
  - ότι το `/done` ολοκληρώνει την εργασία
  - ότι το `/version` απορρίπτεται
- Επειδή το `TaskEdit` είναι positional record, το schema του δείχνει αυτά ως υποχρεωτικά:
  - `title`
  - `dueOn`
  - `done`

  Αυτό ταιριάζει με το τι σημαίνει `PUT`. Τίποτα όμως δεν το επιβάλλει: ο server διάβασε το `done` που έλειπε ως `false`.
- Το `TaskSearch` δεν δείχνει καμία υποχρεωτική ιδιότητα, οπότε ένας client που παράγεται από το έγγραφο σε αφήνει να στείλεις οποιονδήποτε συνδυασμό φίλτρων.
- Τα query parameters εμφανίζονται με τα ονόματα των ιδιοτήτων, `Done` και `Tags`. Το binding αγνοεί κεφαλαία και πεζά, οπότε το `?Tags=bug` ενός client που παράγεται από το έγγραφο δουλεύει το ίδιο με το `?tags=bug`.

## Πότε ταιριάζει το καθένα {#when-each-fits}

**Το resource-style ταιριάζει** όταν:

- Οι αναζητήσεις έχουν λίγα φίλτρα χωρίς εμφώλευση. Ένα URL για το αποτέλεσμα είναι χρήσιμο από μόνο του:
  - σε ένα link
  - στο `curl`
  - για ένα API που καλούν απευθείας άλλες ομάδες
- Οι απαντήσεις κερδίζουν από το HTTP caching:
  - στον browser
  - σε ένα CDN
  - σε μια κοινόχρηστη cache

  Μόνο το `GET` το έχει αυτό.
- Τα δεδομένα πράγματι επεξεργάζονται ως σύνολο πεδίων, όπως σε μια φόρμα ρυθμίσεων, όπου ένα `PUT`, ή ένα `PATCH` με πολλές λειτουργίες, τα αποθηκεύει όλα μαζί.
- Οι clients ή τα εργαλεία περιμένουν συλλογές και αντικείμενα, όπως οι γενικές οθόνες διαχείρισης ή οι συμβάσεις για λίστες στον οδηγό της Google.

**Το action-style ταιριάζει** όταν:

- Μια λειτουργία έχει κανόνες ή παρενέργειες πέρα από τον ορισμό πεδίων. Η ολοκλήρωση μιας εργασίας:
  - καταγράφει έναν χρόνο
  - θα μπορούσε να ειδοποιήσει τον άνθρωπο που δημιούργησε την εργασία
  - μπορεί να επιτρέπεται μόνο στον υπεύθυνο

  Όταν κάθε λειτουργία έχει δικό της endpoint, ξέρεις πού να βάλεις:
  - τον κανόνα
  - τον έλεγχο authorization
  - την εγγραφή στο log
  - το metric
- Οι αναζητήσεις έχουν οποιοδήποτε από αυτά:
  - μακριές λίστες από IDs
  - εμφωλευμένες ομάδες
  - συνθήκες «αυτό ή εκείνο»
  - τιμές που δεν πρέπει να καταλήξουν στα logs και στο ιστορικό του browser
- Μία ομάδα frontend έχει τον κύριο client του API. Το caching των απαντήσεων του API ανά URL δεν έχει σημασία.

Τα περισσότερα πραγματικά APIs ανακατεύουν τα δύο. Η επιλογή γίνεται ανά endpoint. Το task board ήδη τα ανακατεύει:

- το `GET /tasks/{id}` διαβάζει
- τα `PUT` και `PATCH` επεξεργάζονται
- το `POST /tasks/{id}/complete` ολοκληρώνει

Ο οδηγός της Google συνδυάζει μεθόδους λίστας με `GET` με το `POST …:archive`. Οι οδηγίες του Azure συνδυάζουν resources με το `POST …:action`.

## Πίσω στο query string {#back-to-the-query-string}

Ο κανόνας της αρχής έλεγε ότι το `POST /tasks/search` «δεν επιτρέπεται στο REST». Οι πηγές λένε αυτά για το `POST`:

- Το RFC 9110 αφήνει ένα resource να ορίσει τι σημαίνει το `POST`.
- Ο Fielding λέει ότι οι ορισμοί των μεθόδων, εκτός από τον ρόλο του `GET` ως ανάκτησης, δεν έχουν σημασία για το REST.
- Το post του Fielding του 2009 λέει ότι το REST δεν απαίτησε ποτέ `PUT` για κάθε αλλαγή.

Το API του task board επίσης δεν επιστρέφει links, οπότε με τον ορισμό του Fielding δεν είναι REST σε κανένα από τα δύο σχήματα. Για την ολοκλήρωση μιας εργασίας, τίποτα δεν μιλά εναντίον του `POST`.

Για την αναζήτηση, το χρήσιμο ερώτημα είναι πόσο αξίζει για σένα το URL του `GET`. Η προτίμηση του Fielding για το `GET` αφορά όσα σου δίνει ένα URL:

- caching
- links
- επαναχρησιμοποίηση από οτιδήποτε καταλαβαίνει HTTP

Τι κοστίζει το URL:

- ένα format μόνο με κείμενο, χωρίς εμφώλευση
- όρια μεγέθους που ξεκινούν γύρω στα 2 KB με 8 KB, ανάλογα με το τι βρίσκεται μπροστά από τον server
- φίλτρα που καταλήγουν στα logs και στο ιστορικό

Η σελίδα σου μπορεί να κρατά φίλτρα που μοιράζονται στο δικό της URL έτσι κι αλλιώς.

| | Resource-style | Action-style |
|---|---|---|
| Request αναζήτησης | `GET /tasks?…` | `POST /tasks/search` με JSON |
| Φίλτρα | ζεύγη κειμένου χωρίς εμφώλευση· πίνακες ως επαναλαμβανόμενα keys· ημερομηνίες με τον μήνα πρώτα | οποιοδήποτε σχήμα JSON· ημερομηνίες ISO |
| Μέγεθος | γραμμή request 8 KB στον Kestrel, query string 2.048 χαρακτήρων στον IIS | body 30.000.000 bytes στον Kestrel |
| HTTP caching | browser, CDN και κοινόχρηστες caches | στην πράξη κανένα |
| Φίλτρα στα logs και στο ιστορικό | ναι | όχι |
| Preflight για request προς άλλο origin | όχι για ένα απλό `GET` | ναι, για JSON |
| Ολοκλήρωση εργασίας | `PUT` με κάθε πεδίο που επιτρέπεται να αλλάξει ο client, ή `PATCH` με JSON Patch, και τα δύο με `If-Match` | `POST /tasks/{id}/complete` |
| Πού ζει ο κανόνας της ολοκλήρωσης | συμπεραίνεται από την αλλαγή του `done` στον κοινό κώδικα επεξεργασίας | στο ίδιο το endpoint |
| Στο έγγραφο OpenAPI | ένα πεδίο `done` στο `TaskEdit`, και μια γενική λίστα λειτουργιών για το `PATCH` | μια λειτουργία με όνομα |
| Επαναλήψεις που υπόσχεται η μέθοδος | το `PUT` είναι idempotent· το `PATCH` όχι | καμία: το `POST` δεν είναι idempotent |

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Ένας συνάδελφος λέει ότι η ολοκλήρωση μιας εργασίας πρέπει να είναι `PATCH`, γιατί το REST δεν επιτρέπει `POST` γι' αυτό. Τι λένε το RFC 9110 και ο Fielding;** Το RFC 9110 αφήνει το resource να ορίσει τι κάνει ένα `POST`, με τη δημιουργία να είναι ένα παράδειγμα ανάμεσα σε πολλά. Ο Fielding λέει ότι οι ορισμοί των μεθόδων, πέρα από τον ρόλο του `GET` ως ανάκτησης, δεν έχουν σημασία για το REST, και ότι το REST δεν απαίτησε ποτέ `PUT` για κάθε αλλαγή. Ούτε το `PATCH` είναι idempotent, οπότε με το `POST` δεν χάνεις καμία εγγύηση.
2. **Γιατί το Angular component δεν μπορεί να στείλει τα φίλτρα της αναζήτησης ως body ενός `GET`;** Το `fetch` πετάει `TypeError` για body σε `GET` ή `HEAD`, και το `HttpClient` χρησιμοποιεί το `fetch` από προεπιλογή, οπότε δεν στέλνεται κανένα request. Το RFC 9110 δεν δίνει καμία ορισμένη σημασία σε ένα body σε `GET`, και οι caches αναγνωρίζουν τις απαντήσεις από τη μέθοδο και το URL, όχι από το body.
3. **Η αναζήτηση περνά από `GET /tasks?…` σε `POST /tasks/search`. Τι χάνει η απάντηση του API, και πώς κρατά η σελίδα ένα link που μπορεί να μοιραστεί;** Χάνει το δικό της URL: οι caches του browser και οι κοινόχρηστες caches δεν θα την ξαναχρησιμοποιήσουν, και η απάντηση του API δεν μπορεί να γίνει link απευθείας. Η σελίδα κρατά τα φίλτρα στο δικό της URL, τα διαβάζει από εκεί και τα περνά στην κατάσταση του view της για να τα στείλει ως body του `POST`.
4. **Ένας client γραμμένος πριν υπάρξει το `done` μετονομάζει μια ολοκληρωμένη εργασία με `PUT`, στέλνοντας `title` και `dueOn`. Τι συμβαίνει, και πώς θα το απέφευγε ένα `PATCH`;** Το `PUT` αντικαθιστά όλα τα πεδία που επιτρέπεται να αλλάξει ο client. Επειδή ο client παρέλειψε το `done`, ο server το διάβασε ως `false`. Ο κώδικας επεξεργασίας ξανάνοιξε την εργασία και έσβησε τον χρόνο ολοκλήρωσής της. Ένα JSON Patch στέλνει μόνο το `[{ "op": "replace", "path": "/title", … }]`, οπότε το `done` κρατά την τιμή του.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [RFC 9110: Σημασιολογία του HTTP](https://www.rfc-editor.org/rfc/rfc9110): `GET` (§9.3.1), `POST` (§9.3.3), `PUT` (§9.3.4), safe και idempotent μέθοδοι (§9.2), μήκος URI (§4.1) και ευαίσθητη πληροφορία στα URIs (§17.9).
- [RFC 5789: Η μέθοδος PATCH για το HTTP](https://www.rfc-editor.org/rfc/rfc5789), [RFC 6902: JSON Patch](https://www.rfc-editor.org/rfc/rfc6902) και [RFC 7396: JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7396).
- [JSON Patch στο ASP.NET Core web API](https://learn.microsoft.com/en-us/aspnet/core/web-api/jsonpatch?view=aspnetcore-10.0), μαζί με την ενότητα για την ασφάλεια.
- [RFC 10008: Η μέθοδος QUERY του HTTP](https://www.rfc-editor.org/rfc/rfc10008).
- Roy Fielding, [Τα REST APIs πρέπει να καθοδηγούνται από hypertext](https://roy.gbiv.com/untangled/2008/rest-apis-must-be-hypertext-driven) (2008) και [Μπορείς να χρησιμοποιείς POST](https://roy.gbiv.com/untangled/2009/it-is-okay-to-use-post) (2009).
- [Οδηγίες της Microsoft για τα Azure REST APIs](https://github.com/microsoft/api-guidelines/blob/vNext/azure/Guidelines.md), [οδηγίες για τα Microsoft Graph REST APIs](https://github.com/microsoft/api-guidelines/blob/vNext/graph/GuidelinesGraph.md), και τα [AIP-136: Προσαρμοσμένες μέθοδοι](https://google.aip.dev/136) και [AIP-132: Τυπικές μέθοδοι: List](https://google.aip.dev/132) της Google.
- [Binding παραμέτρων στα minimal APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/parameter-binding?view=aspnetcore-10.0), μαζί με το `[AsParameters]`, και [τα όρια του Kestrel server](https://learn.microsoft.com/en-us/dotnet/api/microsoft.aspnetcore.server.kestrel.core.kestrelserverlimits?view=aspnetcore-10.0).
- [Προδιαγραφή Fetch](https://fetch.spec.whatwg.org/): ο constructor του `Request` και οι CORS-safelisted μέθοδοι.
