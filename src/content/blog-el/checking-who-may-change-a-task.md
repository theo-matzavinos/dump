---
title: "Έγκυρο token, λάθος εργασία: πώς ελέγχεις ποιος μπορεί να αλλάξει μια εργασία στο ASP.NET Core"
description: "Γιατί ένας ρόλος σε ένα endpoint δεν μπορεί να αποφασίσει αν ένας χρήστης μπορεί να αλλάξει μια συγκεκριμένη εργασία, πώς βρίσκεις τη γραμμή του ίδιου του καλούντος από ένα token του Keycloak, και γιατί ο έλεγχος ανά εργασία ανήκει στο UPDATE που αλλάζει την εργασία, με το race που ξεφεύγει από έναν έλεγχο που γίνεται πρώτα και δύο παγίδες του EF Core στη διόρθωση."
pubDate: "2026-10-20T14:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - ef-core
  - postgresql
audience:
  - backend
---

Η Grace δεν έχει ρόλο στο task board. Μπορεί να:

- συνδεθεί
- διαβάσει εργασίες
- δουλέψει στις εργασίες που της έχουν ανατεθεί

Η εργασία της Ada «Write the release notes» δεν είναι μία από αυτές. Αυτό το request όμως δουλεύει:

```text
POST /tasks/1/complete    Authorization: Bearer <Grace's token>
204 No Content
```

Η εργασία 1 είναι πλέον ολοκληρωμένη. Η Ada παίρνει ένα email: «Completed: Write the release notes». Το API έλεγξε το token της Grace, οπότε ήξερε ακριβώς ποιος έστειλε το request. Δεν ρώτησε όμως ποτέ ποιανού την εργασία ολοκλήρωνε η Grace.

Θα χρειαστείς:

- [το άρθρο για τα tokens](/dump/blog/what-an-api-must-check-in-a-token/) για το πώς ελέγχει το API ένα token του Keycloak και διαβάζει τους ρόλους του
- [Το EF Core στο παρασκήνιο](/dump/blog/ef-core-behind-the-scenes/) για το `ExecuteUpdate`
- [το άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/) για τα locks γραμμών και για το τι αφήνει ένα statement να δει το επίπεδο Read Committed της PostgreSQL

## Περιεχόμενα {#contents}

1. [Στήσε το παράδειγμα](#set-up-the-example)
2. [Ποιος μπορεί να κάνει τι στο task board](#who-may-do-what-on-the-task-board)
3. [Τι μπορεί να δει μια policy](#what-a-policy-can-see)
4. [Ποια γραμμή του users είναι ο καλών](#which-users-row-is-the-caller)
5. [Έλεγχος αφού φορτωθεί η εργασία](#checking-after-loading-the-task)
6. [Έλεγχος μέσα στο statement που αλλάζει την εργασία](#checking-in-the-statement-that-changes-the-task)
7. [Δεν υπάρχει, δεν είναι δική σου, ή είναι ήδη ολοκληρωμένη](#missing-not-yours-or-already-done)
8. [Πώς κάνεις test τους κανόνες](#testing-the-rules)
9. [Πίσω στο request της Grace](#back-to-graces-request)

## Στήσε το παράδειγμα {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- το EF Core 10.0.4 με Npgsql 10.0.3
- το Keycloak 26.8.1 σε ένα container του Docker
- την PostgreSQL 18.6

Το API τρέχει στο περιβάλλον `Production`.

Ο κώδικας ξεκινά από το task board όπως είναι στο τέλος του [άρθρου για τα tokens](/dump/blog/what-an-api-must-check-in-a-token/):

- Το JwtBearer ελέγχει τα tokens του Keycloak.
- Οι ρόλοι του realm αντιστοιχίζονται από το `realm_access`.
- Το group `/tasks` απαιτεί συνδεδεμένο χρήστη.
- Το `POST /tasks` απαιτεί την policy `editor`.

Το [άρθρο για την οργάνωση σε layers και σε slices](/dump/blog/layered-and-sliced-code-organization/) και το [άρθρο για τα endpoints](/dump/blog/resource-style-and-action-style-endpoints/) συγκρίνουν τη δομή του και το στυλ των endpoints του με τις εναλλακτικές. Η ολοκλήρωση μιας εργασίας στέλνει ακόμα email στον υπεύθυνο μέσω του mail service από το [άρθρο για τα idempotency keys](/dump/blog/idempotency-keys-and-repeated-requests/).

Δύο αλλαγές στο setup. Στο `keycloak/taskboard-realm.json`, η Ada και η Grace παίρνουν σταθερά IDs, ώστε να μπορεί να αναφέρεται σε αυτές η SQL αργότερα στο άρθρο:

```json
"id": "8a0e6f0e-4b8e-4c55-9f4a-2d3c1b7a0001", "username": "ada", …
"id": "8a0e6f0e-4b8e-4c55-9f4a-2d3c1b7a0002", "username": "grace", …
```

Το Keycloak χρησιμοποιεί αυτό το ID ως το claim `sub` του χρήστη. Η εισαγωγή παραλείπει ένα realm που υπάρχει ήδη, οπότε ξεκίνα ένα νέο container μετά την αλλαγή. Και η βάση παίρνει γραμμές για την Ada και την Grace, με μία εργασία η καθεμία:

```sql
INSERT INTO users (name, email) VALUES ('Ada', 'ada@example.com'), ('Grace', 'grace@example.com') RETURNING id;
UPDATE tasks SET title = 'Write the release notes', status = 0, assignee_id = 1001 WHERE id = 1;
UPDATE tasks SET title = 'Check the search filters', status = 0, assignee_id = 1002 WHERE id = 2;
```

Το insert επιστρέφει `1001` και `1002`, μετά τους 1.000 χρήστες που δημιουργήθηκαν αυτόματα. Το status `0` είναι το «To do».

Αυτά είναι εκτός του σκοπού αυτού του άρθρου:

- ο περιορισμός του ποιες εργασίες μπορεί να διαβάσει κάποιος
- τα endpoints που αναθέτουν εργασίες
- η δημιουργία χρηστών την πρώτη φορά που συνδέονται
- οι δικές του υπηρεσίες authorization του Keycloak και οι εξωτερικές μηχανές policies
- τα OAuth scopes ως δικαιώματα
- τα audit logs
- παραδείγματα που τρέχουν σε SQL Server ή MySQL

## Ποιος μπορεί να κάνει τι στο task board {#who-may-do-what-on-the-task-board}

Πριν διορθώσεις οτιδήποτε, γράψε τους κανόνες:

| Ενέργεια | Ποιος μπορεί να την κάνει |
|---|---|
| Ανάγνωση και αναζήτηση εργασιών | όποιος είναι συνδεδεμένος |
| Δημιουργία ή επεξεργασία εργασίας (`POST /tasks`, `PUT`, `PATCH`) | οι editors |
| Έναρξη ή ολοκλήρωση εργασίας | ο υπεύθυνος της εργασίας, ή οποιοσδήποτε editor |

Άρα μια εργασία χωρίς υπεύθυνο μπορεί να ξεκινήσει ή να ολοκληρωθεί μόνο από έναν editor.

Οι γραμμές του πίνακα απαντούν σε δύο διαφορετικά είδη ερώτησης. Το «Μπορεί αυτός ο χρήστης να επεξεργάζεται εργασίες;» εξαρτάται μόνο από το ποιος καλεί. Το token το απαντά: το token της Ada έχει τον ρόλο `editor` και της Grace όχι. Το «Μπορεί αυτός ο χρήστης να ολοκληρώσει την εργασία 1;» εξαρτάται και από την εργασία: ποια είναι και σε ποιον έχει ανατεθεί. Το token δεν μπορεί να το απαντήσει αυτό, γιατί δεν λέει τίποτα για εργασίες.

Η λίστα του OWASP με τους κινδύνους ασφαλείας των APIs έχει ένα όνομα για την απουσία καθενός από αυτούς τους δύο ελέγχους. Όταν μπορείς να εκτελέσεις μια λειτουργία που δεν επιτρέπεται στον ρόλο σου, αυτό είναι το «Broken Function Level Authorization» (API5). Όταν ενεργείς πάνω σε ένα αντικείμενο που δεν είναι δικό σου, αυτό είναι το «Broken Object Level Authorization» (API1), πρώτο στη λίστα. Το cheat sheet του OWASP για το authorization το διατυπώνει έτσι για το δεύτερο: «Το ότι ένας χρήστης έχει πρόσβαση σε ένα αντικείμενο συγκεκριμένου τύπου δεν σημαίνει ότι πρέπει να έχει πρόσβαση σε κάθε αντικείμενο αυτού του τύπου».

Όταν η Grace ολοκληρώνει την εργασία της Ada, αυτό είναι το δεύτερο είδος. Το task board όμως έχει κενό και του πρώτου είδους. Τα endpoints επεξεργασίας δεν έχουν policy, οπότε η Grace μπορεί να ξανανοίξει την εργασία της Ada:

```text
PUT /tasks/1    If-Match: "2"    {"title":"Write the release notes","done":false}    (Grace)
204 No Content
```

Αυτό χρειάζεται μόνο τον ρόλο, οπότε θέλει μία γραμμή ανά endpoint στο `EditTask.cs`:

```csharp
tasks.MapPut("/{id:int}", Replace).RequireAuthorization("editor");
tasks.MapPatch("/{id:int}", Patch).RequireAuthorization("editor");
```

Τώρα η Grace παίρνει `403` και για τα δύο. Η Ada παίρνει ακόμα `204`.

Το ASP.NET Core έχει επίσης μια ρύθμιση για τα ξεχασμένα endpoints, τη **fallback policy**. Η τεκμηρίωση της Microsoft για τις policies εξηγεί πότε εφαρμόζεται: «Η fallback policy, όχι η default policy, εφαρμόζεται στα endpoints που δεν ορίζουν metadata για authorization». Αυτό το κενό όμως δεν θα το είχε πιάσει. Το `PUT` κληρονομεί το `RequireAuthorization()` του group, οπότε ήδη απαιτούσε συνδεδεμένο χρήστη, απλώς όχι editor. Και η fallback policy καλύπτει οτιδήποτε δεν έχει metadata. Με μια fallback policy που απαιτεί συνδεδεμένο χρήστη, το `/openapi/v1.json` απαντούσε `401` χωρίς token μέχρι να πάρει το `MapOpenApi()` ένα `.AllowAnonymous()`. Ένα άγνωστο path απαντούσε `401` αντί για `404`. Γι' αυτό το task board κρατά το `RequireAuthorization()` του στο route group.

Μένει ο κανόνας για την έναρξη και την ολοκλήρωση. Το αν μια policy μπορεί να εκφράσει το «ο υπεύθυνος της εργασίας» εξαρτάται από το τι μπορεί να δει μια policy όταν τρέχει.

## Τι μπορεί να δει μια policy {#what-a-policy-can-see}

Μια **policy** είναι μια λίστα από requirements. Κάθε requirement ελέγχεται από έναν ή περισσότερους **handlers**, κλάσεις που κοιτάζουν τον χρήστη του request και αποφασίζουν αν ικανοποιείται το requirement. Το `RequireRole("editor")` προσθέτει ένα requirement. Το ASP.NET Core φέρνει τον handler που το ελέγχει.

Η policy `editor` στο `complete` θα σταματούσε την Grace στην εργασία της Ada. Τη σταματά όμως και στη δική της εργασία:

```csharp
tasks.MapPost("/{id:int}/complete", Handle).RequireAuthorization("editor");
```

```text
Grace  POST /tasks/2/complete    403   (task 2 is Grace's)
```

Το log λέει γιατί: `RolesAuthorizationRequirement:User.IsInRole must be true for one of the following roles: (editor)`. Ο κανόνας χρειάζεται το «ή ο υπεύθυνος». Τίποτα σε έναν ρόλο δεν ξέρει ποιανού είναι αυτή η εργασία.

Ούτε ένας δικός σου handler μπορεί να το μάθει, εξαιτίας του πότε τρέχει. Το middleware του authorization τρέχει τις policies του endpoint αφού το routing επιλέξει το endpoint και πριν τρέξει ο handler του endpoint, όπως περιγράφει το [άρθρο για το pipeline των requests](/dump/blog/aspnet-core-request-pipeline/#routing-picks-an-endpoint-and-a-later-step-runs-it). Σε εκείνο το σημείο τίποτα δεν έχει φορτώσει την εργασία. Η σελίδα της Microsoft για το resource-based authorization λέει το ίδιο για το attribute `[Authorize]`: «Η αποτίμηση των attributes γίνεται πριν από το data binding και πριν από την εκτέλεση οποιασδήποτε μεθόδου που φορτώνει έναν πόρο».

Εκτός από τον χρήστη, ένας handler λαμβάνει ένα **resource**, το πράγμα στο οποίο γίνεται η πρόσβαση. Για την policy ενός endpoint, το middleware περνά ως resource το `HttpContext` του request. Ένας handler μπορεί να δηλώσει τον τύπο του resource που ελέγχει. Ένας handler δηλωμένος ως `AuthorizationHandler<ChangeTaskRequirement, TaskAssignee>` ελέγχει ένα requirement με όνομα `ChangeTaskRequirement`. Το ASP.NET Core καλεί αυτόν τον handler μόνο όταν το resource είναι ένα `TaskAssignee`, ένα μικρό record που κρατά τον υπεύθυνο μιας εργασίας. Στην policy ενός endpoint, το resource δεν είναι ποτέ `TaskAssignee`. Με έναν τέτοιο handler σε μια policy στο `complete`, η Grace πήρε `403` στη δική της εργασία. Ο handler δεν έτρεξε ποτέ, και τίποτα δεν προειδοποίησε γι' αυτό.

Ένας handler μπορεί αντί γι' αυτό να διαβάσει το ID της εργασίας από το route και να φορτώσει ο ίδιος την εργασία. Αυτό δουλεύει για εργασίες που υπάρχουν. Ένας τέτοιος handler όμως απαντά `403` για μια εργασία που δεν υπάρχει, γιατί το endpoint, που θα απαντούσε `404`, δεν τρέχει ποτέ. Και επειδή ο handler χρησιμοποιεί το `TaskBoardDb`, πρέπει να γίνει register ως scoped. Όταν έγινε register ως singleton, ένας handler, και άρα ένα `DbContext`, εξυπηρέτησε 40 ταυτόχρονα requests. Από αυτά, τα 39 απέτυχαν με `500`. Στο `Development`, το scope validation αρνήθηκε να ξεκινήσει την εφαρμογή, όπως εξηγεί το [άρθρο για το dependency injection](/dump/blog/aspnet-core-dependency-injection/#captive-dependencies-and-scope-validation).

Άρα ο έλεγχος ανά εργασία ανήκει στο endpoint, που έχει το ID της εργασίας και φορτώνει ούτως ή άλλως τη γραμμή της. Το endpoint πρέπει να συγκρίνει τον υπεύθυνο της εργασίας με τον καλούντα. Η εργασία όμως αποθηκεύει το `assignee_id`, ένα ID από τον πίνακα `users`. Το token έχει το `sub`, το ID του Keycloak. Για να τα συγκρίνει, το task board χρειάζεται μια σύνδεση ανάμεσα σε μια γραμμή του `users` και στο `sub` ενός token.

## Ποια γραμμή του users είναι ο καλών {#which-users-row-is-the-caller}

Το token της Grace λέει `"sub": "8a0e6f0e-4b8e-4c55-9f4a-2d3c1b7a0002"`. Στον πίνακα `users` είναι η `1002`. Τίποτα δεν συνδέει ακόμα τα δύο.

Άλλα claims μοιάζουν ότι θα μπορούσαν. Το token έχει `email`, και ο `users` έχει στήλη `email`. Το OpenID Connect όμως, το πρωτόκολλο με το οποίο εκδίδει το Keycloak αυτά τα tokens, το αποκλείει: «the claimed email address for a given End-User MAY change over time. Therefore, other Claims such as email, phone_number, preferred_username, and name MUST NOT be used as unique identifiers for the End-User». Στο Keycloak, οι χρήστες μπορούν από προεπιλογή να αλλάζουν το δικό τους email. Η Grace άλλαξε το δικό της σε `user876@example.com` μέσω του account API του Keycloak, αυτού που χρησιμοποιεί η σελίδα του λογαριασμού. Το επόμενο token της το είχε, με `"email_verified": false`. Ένα build που έβρισκε τον υπεύθυνο με βάση το email την άφησε τότε να ολοκληρώσει την εργασία του χρήστη 876 με `204`.

Ένα δικό σου claim που μεταφέρει το ID του `users` είναι η άλλη δελεαστική συντόμευση. Το Keycloak αγνοεί τα attributes χρήστη που δεν δηλώνει το user profile του. Όταν ορίστηκε ένα τέτοιο μέσω του admin API, η απάντηση ήταν `204` και δεν αποθηκεύτηκε τίποτα. Με το attribute δηλωμένο ως επεξεργάσιμο από τους χρήστες, η Grace όρισε το δικό της σε `1001`. Το επόμενο token της έλεγε `1001`. Αν το attribute είναι δηλωμένο ως επεξεργάσιμο μόνο από admins, είναι ασφαλές. Κάποιος όμως πρέπει να το ορίσει στο Keycloak για κάθε χρήστη.

Το OpenID Connect ονομάζει το αναγνωριστικό που δεν αλλάζει: «the only guaranteed unique identifier for a given End-User is the combination of the iss Claim and the sub Claim.» Το task board εμπιστεύεται έναν issuer, οπότε το `sub` αρκεί. Αποθήκευσέ το στη γραμμή του χρήστη, στα `Data/Entities.cs` και `Data/TaskBoardDb.cs`:

```csharp
public string? KeycloakId { get; set; }

modelBuilder.Entity<User>().HasIndex(u => u.KeycloakId).IsUnique();
```

Το `dotnet ef migrations add LinkUsersToKeycloak` το μετατρέπει σε:

```sql
ALTER TABLE users ADD keycloak_id text;
CREATE UNIQUE INDEX ix_users_keycloak_id ON users (keycloak_id);
```

Τι να προσέξεις:

- Η στήλη είναι `text`, όχι `uuid`. Τα IDs του Keycloak μοιάζουν εδώ με UUIDs. Οι χρήστες όμως που εξυπηρετεί ένας user storage provider χωρίς να τους αντιγράφει στη βάση δεδομένων του ίδιου του Keycloak παίρνουν IDs της μορφής `f:<provider>:<id>`.
- Επιτρέπει null, γιατί οι 1.000 υπάρχοντες χρήστες δεν συνδέονται με κανέναν στο Keycloak. Το unique index της PostgreSQL επιτρέπει οσαδήποτε nulls.
- Το migration μόνο προσθέτει, οπότε το build που τρέχει ακόμα συνεχίζει να δουλεύει. Αυτό είναι το βήμα expand από το [άρθρο για τις αλλαγές στο σχήμα](/dump/blog/changing-the-schema-without-breaking-the-app/#expand-migrate-contract). Αφού εφαρμόστηκε, το προηγούμενο build απαντούσε ακόμα `200` στο `GET /tasks/2` και `204` στο `start` της Grace. Εφάρμοσέ το με το bundle της έκδοσης πριν ξεκινήσει το νέο build, όπως κάνει εκείνο το άρθρο.

Μετά σύνδεσε τις γραμμές της Ada και της Grace:

```sql
UPDATE users SET keycloak_id = '8a0e6f0e-4b8e-4c55-9f4a-2d3c1b7a0001' WHERE email = 'ada@example.com';
UPDATE users SET keycloak_id = '8a0e6f0e-4b8e-4c55-9f4a-2d3c1b7a0002' WHERE email = 'grace@example.com';
```

Η αντιστοίχιση με βάση το email είναι εντάξει εδώ. Τρέχει μία φορά, και ένας άνθρωπος ελέγχει το αποτέλεσμα. Σε ένα πραγματικό σύστημα, οι γραμμές συνδέονται από ένα εργαλείο διαχείρισης, ή το API συνδέει έναν χρήστη την πρώτη φορά που συνδέεται. Και τα δύο χρειάζονται την ίδια προσοχή στο ποια claims εμπιστεύονται.

Άρα η Grace είναι η γραμμή της οποίας το `keycloak_id` ισούται με το `sub` του token της. Η εργασία 2 είναι δική της, γιατί το `assignee_id` της είναι το ID αυτής της γραμμής. Τώρα το endpoint μπορεί να ελέγξει αν μια εργασία ανήκει στον καλούντα.

## Έλεγχος αφού φορτωθεί η εργασία {#checking-after-loading-the-task}

Η πιο άμεση εκδοχή δουλεύει σε τρία βήματα:

1. Φορτώνει τον υπεύθυνο.
2. Συγκρίνει τον υπεύθυνο με τον καλούντα.
3. Μόνο μετά αλλάζει την εργασία.

Στο `CompleteTask.cs`:

```csharp
public static async Task<Results<NoContent, NotFound, ForbidHttpResult>> Handle(int id, ClaimsPrincipal user, TaskBoardDb db, TimeProvider clock, IMailSender mailSender, CancellationToken cancellationToken)
{
    var task = await db.Tasks
        .Where(t => t.Id == id)
        .Select(t => new { AssigneeKeycloakId = t.Assignee!.KeycloakId })
        .SingleOrDefaultAsync(cancellationToken);
    if (task is null)
    {
        return TypedResults.NotFound();
    }

    var isAssignee = task.AssigneeKeycloakId == user.FindFirstValue("sub");
    if (!isAssignee && !user.IsInRole("editor"))
    {
        return TypedResults.Forbid();
    }

    // the UPDATE from before, then the email if it changed a row
}
```

Τι να προσέξεις:

- Μια παράμετρος `ClaimsPrincipal` παίρνει τον χρήστη του request, τον ίδιο που βλέπουν οι policies.
- Το query διαβάζει μία στήλη, το ID του υπευθύνου στο Keycloak, μέσω ενός join: `SELECT u.keycloak_id FROM tasks AS t LEFT JOIN users AS u ON t.assignee_id = u.id WHERE t.id = @id`. Μια εργασία χωρίς υπεύθυνο δίνει `null`.
- Το `TypedResults.Forbid()` ζητά από το JwtBearer να απαντήσει `403`, την ίδια άδεια απάντηση που παίρνει μια policy που αποτυγχάνει. Ο τύπος του, `ForbidHttpResult`, μπαίνει στη λίστα `Results<…>`.
- Το `StartTask` παίρνει τον ίδιο έλεγχο.

Οι απαντήσεις είναι σωστές:

| Request | Απάντηση |
|---|---|
| Η Grace ολοκληρώνει την εργασία 1 της Ada | `403` |
| Η Grace ολοκληρώνει τη δική της εργασία 2 | `204` |
| Η Grace ξεκινά μια εργασία που έχει ανατεθεί στον χρήστη 876 | `403` |
| Η Grace ξεκινά μια εργασία χωρίς υπεύθυνο | `403` |
| Η Ada (editor) ξεκινά την εργασία που έχει ανατεθεί στον χρήστη 876 | `204` |
| Οποιοσδήποτε ολοκληρώνει την εργασία 99999999 | `404` |

### Ένα token χωρίς sub {#a-token-without-sub}

Η σύγκριση υποθέτει ότι το token έχει `sub`. Το JwtBearer δεν το απαιτεί. Το Keycloak αφήνει έξω το `sub` αν ένας client χάσει το scope `basic`. Τότε το `FindFirstValue("sub")` είναι `null`. Στη C#, το `null == null` είναι `true`, οπότε η σύγκριση ταιριάζει με κάθε εργασία της οποίας ο υπεύθυνος δεν έχει `keycloak_id`, και με κάθε εργασία χωρίς υπεύθυνο. Όταν αφαιρέθηκε το `basic` από το `taskboard-cli`, το token της Grace δεν είχε `sub`. Η Grace ολοκλήρωσε την εργασία του χρήστη 876 και ξεκίνησε μια εργασία χωρίς υπεύθυνο, και τα δύο με `204`.

Απαίτησε το claim στη **default policy**, αυτή που χρησιμοποιεί το `RequireAuthorization()` χωρίς όνομα, στο `Program.cs`:

```csharp
builder.Services.AddAuthorizationBuilder()
    .SetDefaultPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().RequireClaim("sub").Build())
    .AddPolicy("editor", policy => policy.RequireRole("editor"));
```

Κάθε endpoint στο group `/tasks` και το `/me` απαντούν τώρα `403` σε token χωρίς `sub`.

### Ο ίδιος έλεγχος μέσω του IAuthorizationService {#the-same-check-through-iauthorizationservice}

Οι σελίδες της Microsoft για το resource-based authorization πακετάρουν αυτόν τον έλεγχο ως ένα requirement με handlers, που καλείται μέσω του `IAuthorizationService` αφού το endpoint φορτώσει τον πόρο. Τα παραδείγματά τους χρησιμοποιούν Razor components και MVC controllers. Με ένα minimal API, μοιάζει έτσι:

```csharp
public record TaskAssignee(string? KeycloakId);

public class ChangeTaskRequirement : IAuthorizationRequirement;

public class AssigneeHandler : AuthorizationHandler<ChangeTaskRequirement, TaskAssignee>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, ChangeTaskRequirement requirement, TaskAssignee assignee)
    {
        if (assignee.KeycloakId == context.User.FindFirstValue("sub"))
        {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }
}

public class EditorHandler : AuthorizationHandler<ChangeTaskRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, ChangeTaskRequirement requirement)
    {
        if (context.User.IsInRole("editor"))
        {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }
}
```

Οι handlers γίνονται register στο `Program.cs`:

```csharp
builder.Services.AddSingleton<IAuthorizationHandler, AssigneeHandler>();
builder.Services.AddSingleton<IAuthorizationHandler, EditorHandler>();
```

και το endpoint δέχεται μια παράμετρο `IAuthorizationService authorization` και της περνά την εργασία που φόρτωσε:

```csharp
var task = await db.Tasks
    .Where(t => t.Id == id)
    .Select(t => new TaskAssignee(t.Assignee!.KeycloakId))
    .SingleOrDefaultAsync(cancellationToken);
// 404 if null, as before
var allowed = await authorization.AuthorizeAsync(user, task, new ChangeTaskRequirement());
if (!allowed.Succeeded)
{
    return TypedResults.Forbid();
}
```

Τι να προσέξεις:

- Αυτός είναι ο handler για `TaskAssignee` που δεν έτρεξε ποτέ στην policy ενός endpoint. Εδώ το resource είναι ένα `TaskAssignee`, οπότε τρέχει.
- Ένα requirement με δύο handlers σημαίνει «αρκεί οποιοσδήποτε από τους δύο»: ένα requirement ικανοποιείται όταν πετύχει οποιοσδήποτε από τους handlers του.
- Οι handlers δεν χρησιμοποιούν άλλα services, οπότε τα singletons είναι εντάξει.
- Τα παραδείγματα της Microsoft συγκρίνουν το `context.User.Identity?.Name` με τον συγγραφέα του εγγράφου. Με τα tokens του Keycloak, το όνομα είναι το `preferred_username`, που το OpenID Connect το αποκλείει ως αναγνωριστικό για τον ίδιο λόγο με το email.

Οι απαντήσεις ταιριάζουν με τον παραπάνω πίνακα. Η διαφορά είναι πού βρίσκεται ο κανόνας: σε κλάσεις με όνομα που μπορούν να μοιράζονται πολλά endpoints, αντί για ένα `if` σε κάθε endpoint.

Και οι δύο εκδοχές απαντούν σωστά όταν τα requests φτάνουν ένα ένα. Ο έλεγχος και η αλλαγή όμως είναι δύο χωριστά statements. Έτσι η εργασία μπορεί να αλλάξει αφού περάσει ο έλεγχος και πριν το `UPDATE` εφαρμόσει την αλλαγή του.

## Έλεγχος μέσα στο statement που αλλάζει την εργασία {#checking-in-the-statement-that-changes-the-task}

Πες ότι ένας editor αναθέτει ξανά την εργασία 2 από την Grace στον χρήστη 876 τη στιγμή που η Grace την ολοκληρώνει. Το task board δεν έχει endpoint για ανάθεση εργασιών, οπότε τον ρόλο του editor τον παίζει το `psql`. Επειδή κρατά ανοιχτό το transaction του, ο χρονισμός αναπαράγεται κάθε φορά:

| psql (ο editor) | Grace |
|---|---|
| `begin;` | |
| `update tasks set assignee_id = 876, version = version + 1 where id = 2;` | |
| | `POST /tasks/2/complete` … περιμένει |
| `commit;` | … `204 No Content` |

Η εργασία 2 κατέληξε ολοκληρωμένη και ανατεθειμένη στον χρήστη 876. Το email πήγε στο `user876@example.com`. Βήμα βήμα:

1. Το `SELECT` της Grace διαβάζει την τελευταία committed εκδοχή της γραμμής, όπου εκείνη είναι ακόμα η υπεύθυνη, οπότε ο έλεγχος περνά.
2. Το `UPDATE` της φτάνει στη γραμμή και περιμένει, γιατί η uncommitted ενημέρωση του editor κρατά το lock της γραμμής.
3. Όταν ο editor κάνει commit, η PostgreSQL παίρνει τη νέα εκδοχή της γραμμής και ελέγχει ξανά το `WHERE` του `UPDATE`. Η τεκμηρίωση της PostgreSQL το περιγράφει: «Η συνθήκη αναζήτησης της εντολής (η συνθήκη WHERE) ελέγχεται ξανά, για να φανεί αν η ενημερωμένη εκδοχή της γραμμής ταιριάζει ακόμα με τη συνθήκη αναζήτησης».
4. Αυτό το `WHERE` είναι `id = 2 AND status <> 2`. Ταιριάζει ακόμα, οπότε η εργασία ολοκληρώνεται. Το email πηγαίνει σε όποιον είναι υπεύθυνος τώρα.

Η εκδοχή με το `IAuthorizationService` έκανε το ίδιο: `204`, και το email στον χρήστη 876. Χωρίς το `psql` να κρατά το lock, το παράθυρο είναι τα λίγα χιλιοστά του δευτερολέπτου ανάμεσα στα δύο statements. Αυτό κάνει το race σπάνιο, όχι αδύνατο.

Το βήμα 3 δείχνει επίσης τη διόρθωση. Η PostgreSQL ελέγχει ξανά το ίδιο το `WHERE` του `UPDATE` πάνω στη γραμμή όπως είναι τη στιγμή που εφαρμόζεται η ενημέρωση, οπότε βάλε τον κανόνα εκεί. Αυτό είναι η ίδια ιδέα με το να [αφήνεις τη βάση να κάνει την αριθμητική](/dump/blog/transactions-and-concurrent-edits/#let-the-database-do-the-arithmetic) στο άρθρο για τα transactions: ένα statement που και αποφασίζει και γράφει. Για να γίνει αυτό, η σύγκριση πρέπει να χρησιμοποιεί μια στήλη της ίδιας της γραμμής της εργασίας, το `assignee_id`. Γι' αυτό το endpoint βρίσκει πρώτα το `users.id` του καλούντος:

```csharp
var keycloakId = user.FindFirstValue("sub");
var callerId = await db.Users
    .Where(u => u.KeycloakId == keycloakId)
    .Select(u => (int?)u.Id)
    .SingleOrDefaultAsync(cancellationToken);
var isEditor = user.IsInRole("editor");

var now = clock.GetUtcNow().UtcDateTime;
var changed = await db.Tasks
    .Where(t => t.Id == id && t.Status != TaskItemStatus.Done)
    .Where(t => isEditor || (callerId != null && t.AssigneeId == callerId))
    .ExecuteUpdateAsync(s => s
        .SetProperty(t => t.Status, TaskItemStatus.Done)
        .SetProperty(t => t.CompletedAt, now)
        .SetProperty(t => t.Version, t => t.Version + 1), cancellationToken);
```

Για την Grace, το EF Core στέλνει:

```sql
UPDATE tasks AS t
SET status = @p, completed_at = @p3, version = t.version + 1
WHERE t.id = @id AND t.status <> 2 AND t.assignee_id = @callerId
```

και για την Ada, που είναι editor, το ίδιο statement χωρίς την τελευταία συνθήκη. Τα `isEditor` και `callerId` είναι μεταβλητές της C#, οπότε το EF Core υπολογίζει το `isEditor || (callerId != null && …)` πριν στείλει το query και κρατά μόνο το κομμάτι που εξαρτάται από τη γραμμή. Το `StartTask` παίρνει την ίδια αναζήτηση και την ίδια συνθήκη.

Το ίδιο race δίνει τώρα στην Grace `403`. Η εργασία 2 μένει «To do», ανατεθειμένη στον χρήστη 876. Δεν φεύγει κανένα email. Όταν η PostgreSQL έλεγξε ξανά το `WHERE` πάνω στη γραμμή με τη νέα ανάθεση, το `assignee_id = 1002` δεν ταίριαζε πια, οπότε το `UPDATE` δεν άλλαξε τίποτα.

### Γιατί callerId != null {#why-callerid--null}

Ο έλεγχος μοιάζει περιττός, αλλά δεν είναι. Ένας χρήστης που μπορεί να συνδεθεί στο Keycloak αλλά δεν έχει γραμμή στο `users` παίρνει `callerId == null`. Στη C#, το `t.AssigneeId == callerId` είναι τότε true για μια εργασία χωρίς υπεύθυνο. Το EF Core κρατά στην SQL το νόημα της C#. Δεν στέλνει `assignee_id = NULL`, που όπως έδειξε το [άρθρο για την SQL](/dump/blog/sql-indexes-and-parameters/#tables-rows-and-the-first-queries) δεν είναι ποτέ αληθές. Στέλνει `t.assignee_id IS NULL`. Χωρίς τον έλεγχο, ένας χρήστης του Keycloak που δημιουργήθηκε χωρίς γραμμή στο `users` ξεκίνησε μια εργασία χωρίς υπεύθυνο με `204`. Το log έδειξε `WHERE t.id = $2 AND t.status = 0 AND t.assignee_id IS NULL`. Υπάρχουν 99.825 εργασίες χωρίς υπεύθυνο. Με τον έλεγχο, αυτός ο χρήστης παίρνει `403`.

### Γιατί όχι σύγκριση μέσω του navigation {#why-not-compare-through-the-navigation}

Η σύγκριση μέσω της navigation property, `t.Assignee!.KeycloakId == keycloakId`, θα γλίτωνε την αναζήτηση. Η συνθήκη όμως τότε χρειάζεται τον πίνακα `users`. Το EF Core με το Npgsql δεν μπορεί να βάλει αυτό το join απευθείας στο `UPDATE`, οπότε στέλνει:

```sql
UPDATE tasks AS t0
SET status = @p, completed_at = @p3, version = s.version + 1
FROM (
    SELECT t.id, t.version
    FROM tasks AS t
    LEFT JOIN users AS u ON t.assignee_id = u.id
    WHERE t.id = @id AND t.status <> 2 AND u.keycloak_id = @keycloakId
) AS s
WHERE t0.id = s.id
```

Ο έλεγχος βρίσκεται τώρα σε ένα subquery που έχει ήδη τρέξει. Αφού ελευθερωθεί το lock, η PostgreSQL ελέγχει ξανά το εξωτερικό `WHERE`, `t0.id = s.id`, πάνω στη νέα εκδοχή της γραμμής της εργασίας. Η γραμμή `s` του subquery όμως είναι ένα αντίγραφο που πάρθηκε πριν από τη νέα ανάθεση. Στο race, η Grace πήρε `204`, και η εργασία ολοκληρώθηκε ενώ ανήκε στον χρήστη 876. Το `version` της εργασίας έμεινε στο `3`, γιατί το `s.version + 1` χρησιμοποίησε την έκδοση του παλιού αντιγράφου. Άρα ο κανόνας πρέπει να συγκρίνει μια στήλη της γραμμής που ενημερώνεται, και οτιδήποτε άλλο πρέπει να αναζητηθεί πρώτα.

Τα endpoints που φορτώνουν ούτως ή άλλως ολόκληρη την εργασία έχουν άλλη μία επιλογή. Το `PUT` αποθηκεύει με την έκδοση που φόρτωσε, οπότε στο ίδιο race η επεξεργασία της Ada πήρε `412` αντί να αντικαταστήσει τη νέα ανάθεση, όπως στο [άρθρο για τα transactions](/dump/blog/transactions-and-concurrent-edits/#optimistic-concurrency-with-ef-core).

## Δεν υπάρχει, δεν είναι δική σου, ή είναι ήδη ολοκληρωμένη {#missing-not-yours-or-already-done}

Όταν το `UPDATE` δεν αλλάζει καμία γραμμή, το endpoint πρέπει και πάλι να απαντήσει. Οι μηδέν γραμμές μπορεί να σημαίνουν τρία πράγματα:

- η εργασία δεν υπάρχει
- η εργασία δεν ανήκει στον καλούντα
- η εργασία είναι ήδη ολοκληρωμένη

Ένα ακόμα query τα ξεχωρίζει:

```csharp
if (changed == 1)
{
    await CompletionMail.SendAsync(id, db, mailSender, cancellationToken);
    return TypedResults.NoContent();
}

var task = await db.Tasks
    .Where(t => t.Id == id)
    .Select(t => new { t.AssigneeId })
    .SingleOrDefaultAsync(cancellationToken);
if (task is null)
{
    return TypedResults.NotFound();
}

var isAssignee = callerId != null && task.AssigneeId == callerId;
if (!isEditor && !isAssignee)
{
    return TypedResults.Forbid();
}

return TypedResults.NoContent();
```

Τι να προσέξεις:

- Κάθε περίπτωση παίρνει τη δική της απάντηση:
  - Μια εργασία που δεν υπάρχει παίρνει `404`.
  - Μια εργασία που δεν ανήκει στον καλούντα παίρνει `403`.
  - Μια εργασία που είναι ήδη ολοκληρωμένη, και που ο καλών έχει δικαίωμα να ολοκληρώσει, παίρνει `204`, όπως πριν. Αν ζητηθεί ξανά η ολοκλήρωσή της, δεν αλλάζει τίποτα, και αυτό δεν είναι σφάλμα.
- Το επόμενο query τρέχει μετά το `UPDATE`, οπότε η εργασία θα μπορούσε να αλλάξει και ανάμεσά τους. Αυτό δεν βλάπτει. Το `UPDATE` έχει ήδη αποφασίσει αν άλλαξε κάτι, και το επόμενο query διαλέγει μόνο τον κωδικό κατάστασης.

Πρέπει η Grace να πάρει `403` ή `404` για την εργασία της Ada; Το RFC 9110, που ορίζει τους κωδικούς κατάστασης του HTTP, επιτρέπει και τα δύο: «An origin server that wishes to "hide" the current existence of a forbidden target resource MAY instead respond with a status code of 404 (Not Found).» Στο task board, η Grace μπορεί να κάνει `GET /tasks/1` και να δει ότι είναι της Ada, οπότε το `404` δεν θα έκρυβε τίποτα. Το `404` είναι η σωστή επιλογή όταν περιορίζονται και οι αναγνώσεις, ώστε ένα `403` να μην επιβεβαιώνει ότι μια εργασία υπάρχει.

Το `ForbidHttpResult` δεν προσθέτει τίποτα στο έγγραφο OpenAPI, οπότε τα `start` και `complete` δείχνουν ακόμα μόνο `204` και `404`. Ένας transformer σαν αυτόν στο [άρθρο για το OpenAPI](/dump/blog/openapi-spec-that-matches-the-code/#one-transformer-for-responses-that-follow-from-metadata) μπορεί να προσθέσει το `403`.

## Πώς κάνεις test τους κανόνες {#testing-the-rules}

Τα tests από το [άρθρο για τα tokens](/dump/blog/what-an-api-must-check-in-a-token/#testing-protected-endpoints) υπογράφουν τα δικά τους tokens. Για να στείλει request ως χρήστης που έχει ήδη αντιστοιχιστεί σε γραμμή του `users`, το test χρειάζεται token με το `sub` αυτού του χρήστη, οπότε το `TestTokens.For` παίρνει μία ακόμα παράμετρο:

```csharp
public static string For(string username, string[] roles, string audience = "taskboard-api", string? keycloakId = null)
{
    var claims = new Dictionary<string, object>
    {
        ["sub"] = keycloakId ?? Guid.NewGuid().ToString(),
        ["preferred_username"] = username,
    };
    // the rest as before
}
```

Κάθε test προσθέτει τους δικούς του χρήστες με ένα καινούργιο `KeycloakId` και μια εργασία, και μετά στέλνει ένα request ως ένας από αυτούς:

```csharp
[Fact]
public async Task Someone_else_cannot_complete_the_task()
{
    var ada = await AddUser("ada");
    var grace = await AddUser("grace");
    var task = await AddTask(ada);

    var response = await ClientFor(grace).PostAsync($"/tasks/{task.Id}/complete", null, TestContext.Current.CancellationToken);

    Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    Assert.Equal(TaskItemStatus.Todo, await StatusOf(task));
}
```

<details>
<summary>Ολόκληρο το <code>TaskRulesTests.cs</code></summary>

```csharp
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;

public class TaskRulesTests(TaskBoardApp app, TestDatabase database) : IClassFixture<TestDatabase>, IClassFixture<TaskBoardApp>
{
    async Task<User> AddUser(string name)
    {
        await using var db = database.CreateContext();
        var user = new User { Name = name, Email = $"{name}-{Guid.NewGuid()}@example.com", Active = true, KeycloakId = Guid.NewGuid().ToString() };
        db.Users.Add(user);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return user;
    }

    async Task<TaskItem> AddTask(User? assignee)
    {
        await using var db = database.CreateContext();
        var task = new TaskItem { Title = "Write the release notes", AssigneeId = assignee?.Id, Version = 1 };
        db.Tasks.Add(task);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return task;
    }

    HttpClient ClientFor(User user, params string[] roles)
    {
        var client = app.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", TestTokens.For(user.Name, roles, keycloakId: user.KeycloakId));
        return client;
    }

    async Task<TaskItemStatus> StatusOf(TaskItem task)
    {
        await using var db = database.CreateContext();
        return await db.Tasks.Where(t => t.Id == task.Id).Select(t => t.Status).SingleAsync(TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task The_assignee_can_complete_their_task()
    {
        var grace = await AddUser("grace");
        var task = await AddTask(grace);

        var response = await ClientFor(grace).PostAsync($"/tasks/{task.Id}/complete", null, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(TaskItemStatus.Done, await StatusOf(task));
    }

    [Fact]
    public async Task Someone_else_cannot_complete_the_task()
    {
        var ada = await AddUser("ada");
        var grace = await AddUser("grace");
        var task = await AddTask(ada);

        var response = await ClientFor(grace).PostAsync($"/tasks/{task.Id}/complete", null, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(TaskItemStatus.Todo, await StatusOf(task));
    }

    [Fact]
    public async Task An_editor_can_complete_any_task()
    {
        var ada = await AddUser("ada");
        var grace = await AddUser("grace");
        var task = await AddTask(grace);

        var response = await ClientFor(ada, "editor").PostAsync($"/tasks/{task.Id}/complete", null, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    [Fact]
    public async Task A_missing_task_is_not_found()
    {
        var grace = await AddUser("grace");

        var response = await ClientFor(grace).PostAsync("/tasks/999999/complete", null, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task A_caller_without_a_users_row_cannot_start_an_unassigned_task()
    {
        var task = await AddTask(null);
        var client = app.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", TestTokens.For("hedy", []));

        var response = await client.PostAsync($"/tasks/{task.Id}/start", null, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(TaskItemStatus.Todo, await StatusOf(task));
    }

    [Fact]
    public async Task Only_editors_can_edit_a_task()
    {
        var grace = await AddUser("grace");
        var task = await AddTask(grace);
        var request = new HttpRequestMessage(HttpMethod.Put, $"/tasks/{task.Id}") { Content = JsonContent.Create(new { title = "Renamed", done = false }) };
        request.Headers.IfMatch.Add(new EntityTagHeaderValue("\"1\""));

        var response = await ClientFor(grace).SendAsync(request, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }
}
```

</details>

Τα έξι tests καλύπτουν:

- τον υπεύθυνο
- κάποιον άλλο
- έναν editor
- μια εργασία που δεν υπάρχει
- έναν καλούντα που το token του έχει `sub` αλλά που δεν έχει γραμμή στο `users`
- το `PUT` χωρίς τον ρόλο

Τα παλιότερα `CompleteTaskTests` καλούν απευθείας το `CompleteTask.Handle`, οπότε τώρα περνούν έναν συνδεδεμένο editor:

```csharp
readonly ClaimsPrincipal editor = new(new ClaimsIdentity([new Claim("sub", Guid.NewGuid().ToString()), new Claim("roles", "editor")], "Test", "preferred_username", "roles"));
```

Και τα 16 tests πέρασαν. Χωρίς τον έλεγχο `callerId != null`, απέτυχε ακριβώς ένα: αυτό με τον καλούντα χωρίς γραμμή. Η εκδοχή που φορτώνει και μετά ελέγχει όμως πέρασε κι αυτή και τα 16. Τα tests που στέλνουν ένα request τη φορά δεν μπορούν να προκαλέσουν το race. Γι' αυτό χρειάζονται δύο συνεδρίες, όπως η παραπάνω εκτέλεση με το `psql`.

## Πίσω στο request της Grace {#back-to-graces-request}

Το request της Grace πήρε `204` γιατί το API ρώτησε ποιος καλούσε και δεν ρώτησε ποτέ ποιανού ήταν η εργασία. Ένας ρόλος στο endpoint μπορεί να πει μόνο τι είδους πράγμα μπορεί να κάνει ένας χρήστης. Το αν η Grace μπορεί να ολοκληρώσει την εργασία 1 εξαρτάται από τη γραμμή αυτής της εργασίας. Αυτή η γραμμή μπορεί να αλλάξει όσο τρέχει το request της. Γι' αυτό το endpoint βρίσκει τη γραμμή της Grace στο `users` από το `sub` του token της. Μέσα στο ίδιο `UPDATE` που αλλάζει την εργασία, συγκρίνει το ID αυτής της γραμμής με το `assignee_id` της εργασίας.

Το ίδιο request παίρνει τώρα `403`. Η εργασία 1 μένει «To do», και η έκδοσή της δεν αλλάζει. Η Ada δεν παίρνει κανένα email.

## Έλεγξε την κατανόησή σου {#check-your-understanding}

1. **Γιατί η policy `editor` στο `complete` δεν μπορεί να εκφράσει το «ο υπεύθυνος ή οποιοσδήποτε editor»;** Η policy τρέχει πριν το endpoint φορτώσει οτιδήποτε, με το request ως resource, και ένας ρόλος δεν λέει τίποτα για το σε ποιον έχει ανατεθεί μια εργασία. Η απαίτηση για `editor` εκεί κλείδωσε επίσης την Grace έξω από τη δική της εργασία.
2. **Γιατί το task board αποθηκεύει το `sub` του Keycloak αντί να αντιστοιχίζει τους χρήστες με βάση το email;** Το email μπορεί να αλλάξει, και στο Keycloak οι χρήστες μπορούν να αλλάξουν το δικό τους. Η Grace άλλαξε το δικό της στη διεύθυνση άλλου χρήστη και ολοκλήρωσε την εργασία εκείνου του χρήστη. Το `sub`, μαζί με τον issuer, είναι το αναγνωριστικό που εγγυάται το OpenID Connect.
3. **Η εκδοχή που φορτώνει και μετά ελέγχει απάντησε σωστά σε κάθε request του πίνακα. Τι πάει στραβά, και γιατί το διορθώνει η μεταφορά του κανόνα μέσα στο `UPDATE`;** Ένας editor μπορεί να αναθέσει ξανά την εργασία ανάμεσα στον έλεγχο και στο `UPDATE`. Η PostgreSQL ελέγχει ξανά μόνο το `WHERE` του `UPDATE` πάνω στη νέα εκδοχή της γραμμής. Άρα ο κανόνας πρέπει να είναι μέσα σε εκείνο το `WHERE` και να συγκρίνει μια στήλη της ίδιας της γραμμής της εργασίας.
4. **Πότε θα ήταν το `404` καλύτερη απάντηση από το `403` για την εργασία κάποιου άλλου;** Όταν ο καλών δεν μπορεί ούτε να διαβάσει την εργασία. Τότε το `403` θα επιβεβαίωνε ότι η εργασία υπάρχει, και το RFC 9110 επιτρέπει το `404` για να το κρύψει αυτό.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- Microsoft, [Authorization με βάση τον πόρο](https://learn.microsoft.com/en-us/aspnet/core/security/authorization/resource-based?view=aspnetcore-10.0), [Authorization με βάση policies](https://learn.microsoft.com/en-us/aspnet/core/security/authorization/policies?view=aspnetcore-10.0) και [Dependency injection στους handlers των requirements](https://learn.microsoft.com/en-us/aspnet/core/security/authorization/dependencyinjection?view=aspnetcore-10.0).
- Πηγαίος κώδικας του ASP.NET Core, [AuthorizationMiddleware.cs στην έκδοση v10.0.13](https://github.com/dotnet/aspnetcore/blob/v10.0.13/src/Security/Authorization/Policy/src/AuthorizationMiddleware.cs).
- OWASP, [API1:2023 Broken Object Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/), [API5:2023 Broken Function Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa5-broken-function-level-authorization/) και τον [Σύντομο οδηγό για το authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
- [OpenID Connect Core 1.0, ενότητα 5.7, Σταθερότητα και μοναδικότητα των claims](https://openid.net/specs/openid-connect-core-1_0.html#ClaimStability).
- Keycloak, [Οδηγός διαχείρισης του server: προφίλ χρηστών](https://www.keycloak.org/docs/latest/server_admin/index.html#user-profile).
- EF Core, [ExecuteUpdate και ExecuteDelete](https://learn.microsoft.com/en-us/ef/core/saving/execute-insert-update-delete) και [Συγκρίσεις με τιμές null στα queries](https://learn.microsoft.com/en-us/ef/core/querying/null-comparisons).
- PostgreSQL 18, [Επίπεδο απομόνωσης Read Committed](https://www.postgresql.org/docs/18/transaction-iso.html#XACT-READ-COMMITTED).
- RFC 9110, [ενότητα 15.5.4, 403 Forbidden](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.4).
