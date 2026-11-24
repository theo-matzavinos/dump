---
title: "Null μέχρι κάποιος να ολοκληρώσει μια εργασία: configuration και secrets στο ASP.NET Core"
description: "Από πού παίρνει τις ρυθμίσεις της μια εφαρμογή ASP.NET Core και ποια πηγή κερδίζει, γιατί μια ρύθμιση που δεν όρισε κανείς μένει null μέχρι να σκοντάψει πάνω της κάποιος κώδικας, πώς μια κλάση options με έλεγχο σταματά την εφαρμογή στην εκκίνηση, και πού ανήκει ένα API key στο μηχάνημα ενός developer και στην παραγωγή."
pubDate: "2026-10-21T09:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
audience:
  - backend
---

Η υπηρεσία που χρησιμοποιεί το task board για να στέλνει τα email ολοκλήρωσης απαιτεί πλέον ένα API key. Η νέα έκδοση του task board διαβάζει το κλειδί από τη ρύθμιση `Mail:ApiKey` και το στέλνει στην υπηρεσία. Κανείς δεν όρισε το `Mail:ApiKey` στην παραγωγή. Η νέα έκδοση ξεκινά χωρίς καμία προειδοποίηση και απαντά κανονικά σε κάθε request που διαβάζει εργασίες. Μετά η Grace ολοκληρώνει μια εργασία:

```text
GET  /tasks/2             200 OK
POST /tasks/2/complete    500 Internal Server Error
POST /tasks/2/complete    204 No Content
```

Το πρώτο `POST` ολοκλήρωσε την εργασία 2 και μετά απέτυχε στην αποστολή του email. Η υπηρεσία email κατέγραψε ένα request που απέρριψε. Το header `Authorization` του έλεγε μόνο `Bearer`, χωρίς κλειδί μετά. Το task board κατέγραψε `HttpRequestException: Response status code does not indicate success: 401 (Unauthorized).` Η δεύτερη προσπάθεια της Grace πήρε `204`, επειδή η εργασία είχε ήδη ολοκληρωθεί, οπότε δεν είχε τίποτα να στείλει. Η Ada δεν το μαθαίνει ποτέ.

Καμία πηγή configuration δεν όρισε το κλειδί. Η εφαρμογή το έμαθε μόνο όταν η υπηρεσία email απέρριψε με `401` το request για το email ολοκλήρωσης. Τότε η εργασία 2 είχε ήδη ολοκληρωθεί.

Θα χρειαστείς:

- [το άρθρο για τα idempotency keys](/dump/blog/idempotency-keys-and-repeated-requests/) για την υπηρεσία email και τον resilience handler της
- [το άρθρο για τα tokens](/dump/blog/what-an-api-must-check-in-a-token/) για τις ρυθμίσεις `Auth`
- [το άρθρο για το Docker](/dump/blog/docker-behind-the-scenes/) για να τρέχεις containers με Compose

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Από πού έρχονται οι ρυθμίσεις του task board](#where-the-task-boards-settings-come-from)
3. [Μια ρύθμιση που δεν όρισε κανείς](#a-setting-nobody-set)
4. [Οι ρυθμίσεις ως κλάση με έλεγχο](#settings-as-a-checked-class)
5. [Το κλειδί έξω από το repository](#keeping-the-key-out-of-the-repository)
6. [Το κλειδί στην παραγωγή](#the-key-in-production)
7. [Πίσω στο κλειδί που έλειπε](#back-to-the-missing-key)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- PostgreSQL 18.6
- Keycloak 26.8.1
- Docker Compose 5.5.1

Το API τρέχει στο περιβάλλον `Production`.

Ο κώδικας ξεκινά από το task board όπως είναι στο τέλος του [άρθρου για το authorization](/dump/blog/checking-who-may-change-a-task/). Το [άρθρο για την οργάνωση σε επίπεδα και σε slices](/dump/blog/layered-and-sliced-code-organization/) και το [άρθρο για τα endpoints](/dump/blog/resource-style-and-action-style-endpoints/) συγκρίνουν τη δομή του και το στυλ των endpoints του με τις εναλλακτικές. Το `appsettings.json` του task board κρατά τις τιμές για ένα τοπικό τρέξιμο:

```json
{
  "ConnectionStrings": {
    "TaskBoard": "Host=localhost;Port=55460;Username=postgres;Database=taskboard"
  },
  "Auth": {
    "Authority": "http://localhost:8180/realms/taskboard",
    "Audience": "taskboard-api"
  },
  "Mail": {
    "BaseUrl": "http://localhost:5299"
  },
  "Logging": { … }
}
```

Η υπηρεσία email που παίζει τον ρόλο της πραγματικής απαντά πλέον `401` σε κάθε request χωρίς `Authorization: Bearer <key>`. Η έκδοση της αρχής στέλνει το κλειδί από το `Program.cs`, εκεί όπου καταχωρίζεται ο client του email:

```csharp
builder.Services.AddHttpClient<IMailSender, HttpMailSender>(client =>
{
    client.BaseAddress = new Uri(builder.Configuration["Mail:BaseUrl"]!);
    client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", builder.Configuration["Mail:ApiKey"]);
})
    .AddStandardResilienceHandler();
```

Πρώτα χρειάζεται μία διόρθωση στα tests. Τα tests από το άρθρο για το authorization έστελναν πραγματικά email ολοκλήρωσης στην υπηρεσία email, οπότε αποτύγχαναν όποτε η υπηρεσία δεν έτρεχε. Το `TaskBoardApp` αντικαθιστά πλέον τον αποστολέα email με το `FakeMailSender` των tests, με μία ακόμα γραμμή μέσα στο `ConfigureTestServices`:

```csharp
services.AddSingleton<IMailSender, FakeMailSender>();
```

Αυτά είναι εκτός του θέματος αυτού του άρθρου:

- προϊόντα vault, όπως το Azure Key Vault
- τα feature flags
- η συγγραφή δικής σου πηγής configuration
- τα named options
- η κρυπτογράφηση του configuration
- η αφαίρεση ενός secret από το ιστορικό του git
- το Kubernetes

## Από πού έρχονται οι ρυθμίσεις του task board {#where-the-task-boards-settings-come-from}

Το ASP.NET Core βλέπει το configuration ως μια επίπεδη λίστα από κλειδιά με τιμές κειμένου. Για μια ρύθμιση μέσα σε ενότητα του `appsettings.json`, το ASP.NET Core ενώνει τα ονόματα με άνω και κάτω τελεία. Έτσι το `"Mail": { "BaseUrl": … }` δίνει το κλειδί `Mail:BaseUrl`. Το `builder.Configuration["Mail:BaseUrl"]` επιστρέφει αυτή την τιμή ως string, ή `null` αν δεν υπάρχει τέτοιο κλειδί.

Το `WebApplication.CreateBuilder` διαβάζει αυτά τα κλειδιά από διάφορες **πηγές** (sources), με τη σειρά. Αυτός ο κώδικας τις τυπώνει για το task board:

```csharp
foreach (var provider in ((IConfigurationRoot)builder.Configuration).Providers)
{
    Console.WriteLine(provider);
}
```

```text
MemoryConfigurationProvider
EnvironmentVariablesConfigurationProvider Prefix: 'ASPNETCORE_'
MemoryConfigurationProvider
EnvironmentVariablesConfigurationProvider Prefix: 'DOTNET_'
JsonConfigurationProvider for 'appsettings.json' (Optional)
JsonConfigurationProvider for 'appsettings.Production.json' (Optional)
JsonConfigurationProvider for 'TaskBoard.settings.json' (Optional)
JsonConfigurationProvider for 'TaskBoard.settings.Production.json' (Optional)
EnvironmentVariablesConfigurationProvider
Microsoft.Extensions.Configuration.ChainedConfigurationProvider
```

Οι τέσσερις πρώτες πηγές κρατούν τις ρυθμίσεις εκκίνησης του ίδιου του ASP.NET Core. Οι πηγές στις οποίες θα ορίζεις εσύ τιμές είναι:

1. Το `appsettings.json`, που μπαίνει σε commit μαζί με τον κώδικα.
2. Το `appsettings.Production.json`, που παίρνει το όνομά του από το **περιβάλλον** (environment). Το `ASPNETCORE_ENVIRONMENT` (ή το `DOTNET_ENVIRONMENT`) ορίζει το περιβάλλον, που είναι `Production` όταν δεν ορίζεται κανένα από τα δύο. Στο `Development`, η λίστα έχει στη θέση του το `appsettings.Development.json`. Το ASP.NET Core 10 διαβάζει επίσης το `TaskBoard.settings.json` και την εκδοχή του για το περιβάλλον, που παίρνουν το όνομά τους από την εφαρμογή. Η λίστα της Microsoft με τις προεπιλεγμένες πηγές τα παραλείπει.
3. Μόνο στο `Development`, ένα αρχείο `secrets.json` έξω από το project, που καλύπτεται παρακάτω.
4. Οι μεταβλητές περιβάλλοντος.
5. Τα ορίσματα γραμμής εντολών, όταν η εφαρμογή ξεκινά με κάποια.

Όλες αυτές οι πηγές είναι προαιρετικές: ένα αρχείο που λείπει προσπερνιέται χωρίς μήνυμα. Όταν πολλές πηγές ορίζουν το ίδιο κλειδί, η σελίδα της Microsoft για το configuration δίνει τον κανόνα: «Αν ένα κλειδί και μια τιμή ορίζονται από περισσότερους από έναν configuration providers, χρησιμοποιείται η τιμή από τον provider που προστέθηκε τελευταίος». Με το `Mail:BaseUrl` ορισμένο σε κάθε πηγή με τη σειρά, κάθε επόμενη πηγή κέρδιζε όσες ήταν πριν από αυτή:

1. `appsettings.json`
2. `appsettings.Production.json`
3. η μεταβλητή περιβάλλοντος
4. `--Mail:BaseUrl=…` στη γραμμή εντολών

Στα περισσότερα shells, τα ονόματα των μεταβλητών περιβάλλοντος δεν μπορούν να περιέχουν άνω και κάτω τελεία: το bash απορρίπτει το `export Mail:ApiKey=…` ως «not a valid identifier». Γι' αυτό το configuration διαβάζει δύο underscores ως άνω και κάτω τελεία. Το `Mail__ApiKey` ορίζει το `Mail:ApiKey`. Η σειρά άρθρων το χρησιμοποιεί από την αρχή: το `Auth__RequireHttpsMetadata=false` στην εντολή εκτέλεσης του άρθρου για τα tokens είναι το `Auth:RequireHttpsMetadata`. Στα κλειδιά δεν έχει σημασία αν γράψεις τα γράμματα με κεφαλαία ή πεζά. Γι' αυτό δούλεψε και το `MAIL__APIKEY`.

Για να δεις ποια πηγή έδωσε μια τιμή, το `GetDebugView()` επιστρέφει ένα κείμενο που απαριθμεί κάθε κλειδί μαζί με την πηγή του. Εδώ το τυπώνει το `Console.WriteLine`:

```csharp
Console.WriteLine(((IConfigurationRoot)builder.Configuration).GetDebugView());
```

```text
Mail:
  ApiKey=mail-local-only (JsonConfigurationProvider for 'secrets.json' (Optional))
  BaseUrl=http://localhost:5299 (JsonConfigurationProvider for 'appsettings.json' (Optional))
```

Το κείμενο του `GetDebugView()` όμως περιέχει κάθε τιμή. Η ίδια έξοδος είχε ένα connection string με τον κωδικό του μέσα. Είχε επίσης κάθε μεταβλητή περιβάλλοντος της διεργασίας, μαζί και τα `PATH` και `HOME`, αφού κάθε μία είναι κλειδί του configuration. Χρησιμοποίησέ το στο δικό σου μηχάνημα, ποτέ σε log. Μια άλλη εκδοχή του δέχεται μια συνάρτηση που αποφασίζει τι θα τυπωθεί για κάθε τιμή, όπως στο `GetDebugView(context => context.Key == "ApiKey" ? "(hidden)" : context.Value)`, που τύπωσε `ApiKey=(hidden)`.

Στην αρχή, καμία πηγή δεν όρισε το `Mail:ApiKey`. Το τι κάνει η εφαρμογή με ένα κλειδί που δεν όρισε κανείς αποφασίζει πότε φαίνεται αυτό το λάθος.

## Μια ρύθμιση που δεν όρισε κανείς {#a-setting-nobody-set}

Η εφαρμογή δεν κάνει τίποτα με ένα κλειδί που δεν όρισε κανείς μέχρι να το διαβάσει κάποιος κώδικας. Όταν ο κώδικας που φτιάχνει τον client του email διαβάζει το `Mail:ApiKey`:

1. Το `builder.Configuration["Mail:ApiKey"]` επιστρέφει `null`.
2. Το `AuthenticationHeaderValue` δέχεται παράμετρο `null`.

Στην πρώτη αποστολή email, αφού ενημερωθεί η εργασία, το header φεύγει σκέτο `Bearer`.

Ο κώδικας που φτιάχνει τον client του email τρέχει αργότερα από την εκκίνηση. Η συνάρτηση που περνάς στο `AddHttpClient` δεν τρέχει στην εκκίνηση. Τρέχει κάθε φορά που η εφαρμογή δημιουργεί ένα `HttpMailSender`. Αυτό συμβαίνει πρώτη φορά σε ένα request προς ένα endpoint που στέλνει email, όπως η ολοκλήρωση μιας εργασίας. Και τα λάθη στις άλλες ρυθμίσεις φαίνονται αργότερα, το καθένα τη δική του στιγμή, όταν ο αντίστοιχος κώδικας χρησιμοποιήσει τη ρύθμιση. Όταν αφαιρέθηκε μία ρύθμιση κάθε φορά από το `appsettings.json`, η εφαρμογή ξεκίνησε κάθε φορά:

| Ρύθμιση που λείπει | Τι απέτυχε, και πότε |
|---|---|
| `ConnectionStrings:TaskBoard` | κάθε request που χρησιμοποιεί τη βάση: `500`, `Value cannot be null. (Parameter 'Host')`. Το `/openapi/v1.json` απαντούσε ακόμα `200`. |
| `Auth:Authority` | κάθε token: `401`, καταγράφεται ως `IDX10204: Unable to validate issuer` |
| `Auth:Audience` | κάθε token: `401`, καταγράφεται ως `IDX10208: Unable to validate audience` |
| `Mail:BaseUrl` | κάθε ολοκλήρωση: `500`, `Value cannot be null. (Parameter 'uriString')`, πριν αλλάξει η εργασία |
| `Auth:RequireHttpsMetadata` με τιμή `flase` | κάθε request: `500`, `Failed to convert configuration value 'flase' at 'Auth:RequireHttpsMetadata' to type 'System.Boolean'` |

Ένα κλειδί με ορθογραφικό λάθος συμπεριφέρεται ίδια με ένα κλειδί που λείπει. Το `Mail_ApiKey`, με ένα underscore, είναι ένα ξεχωριστό κλειδί με όνομα `Mail_ApiKey`, οπότε το `Mail:ApiKey` μένει `null`.

Άρα η εφαρμογή πρέπει να ελέγχει τις ρυθμίσεις της στην εκκίνηση, πριν δεχτεί request. Μια κλάση μπορεί να περιγράψει τους κανόνες που πρέπει να τηρούν οι ρυθμίσεις. Ο host τρέχει τον έλεγχο στην εκκίνηση όταν τον καταχωρίζει το `ValidateOnStart()`.

## Οι ρυθμίσεις ως κλάση με έλεγχο {#settings-as-a-checked-class}

Το **options pattern** δένει ένα τμήμα του configuration με μια κλάση. Μια κλάση για το τμήμα `Mail`, στο `Mail/MailOptions.cs`:

```csharp
public class MailOptions
{
    [Required, Url]
    public string BaseUrl { get; set; } = "";

    [Required]
    public string ApiKey { get; set; } = "";
}
```

καταχωρισμένη στο `Program.cs`, με τον client του email να τη διαβάζει:

```csharp
builder.Services.AddOptions<MailOptions>()
    .BindConfiguration("Mail")
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services.AddHttpClient<IMailSender, HttpMailSender>((services, client) =>
{
    var mail = services.GetRequiredService<IOptions<MailOptions>>().Value;
    client.BaseAddress = new Uri(mail.BaseUrl);
    client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", mail.ApiKey);
})
    .AddStandardResilienceHandler();
```

Τι να προσέξεις:

- Το `BindConfiguration("Mail")` γεμίζει κάθε ιδιότητα από το κλειδί με το ίδιο όνομα κάτω από το `Mail`, οπότε το `ApiKey` έρχεται από το `Mail:ApiKey`.
- Το `[Required]` απορρίπτει μια τιμή που λείπει και μια κενή τιμή: το `Mail__ApiKey=` απέτυχε με τον ίδιο τρόπο όπως όταν δεν υπήρχε καθόλου μεταβλητή.
- Το `[Url]` δέχεται μόνο μια απόλυτη διεύθυνση `http`, `https` ή `ftp`, γι' αυτό το `BaseUrl` είναι `string`. Με τύπο `Uri` και μόνο `[Required]`, όλες αυτές οι τιμές πέρασαν:
  - `localhost:5299`
  - `not a url`
  - `/relative`

  Το `/relative` απέτυχε αργότερα, στην πρώτη ολοκλήρωση, με `The base address must be an absolute URI`.
- Το `ValidateDataAnnotations()` ελέγχει αυτά τα attributes. Το `ValidateOnStart()` αποφασίζει πότε.

Δες τι προσθέτει κάθε γραμμή. Ο πίνακας δείχνει πώς συμπεριφέρεται η εφαρμογή με τρεις διαφορετικές καταχωρίσεις όταν λείπει το ίδιο κλειδί που έλειπε στην αρχή:

| Καταχώριση | Με το `Mail:ApiKey` να λείπει |
|---|---|
| Χωρίς κλάση options, όπως στην αρχή | ξεκινά· η πρώτη ολοκλήρωση απαντά `500` αφού ολοκληρωθεί η εργασία |
| Μόνο `ValidateDataAnnotations()` | ξεκινά· κάθε ολοκλήρωση απαντά `500` πριν αλλάξει η εργασία |
| `ValidateDataAnnotations()` και `ValidateOnStart()` | σταματά πριν αρχίσει να ακούει, με exit code 134 |

Με έλεγχο αλλά χωρίς `ValidateOnStart()`, ο έλεγχος τρέχει την πρώτη φορά που κάτι διαβάζει τα options. Σε μια ολοκλήρωση, αυτή η ανάγνωση έρχεται πριν αλλάξει η εργασία:

1. Το endpoint της ολοκλήρωσης ζητά ένα `IMailSender` πριν τρέξει ο κώδικάς του.
2. Η δημιουργία του client του email διαβάζει το `IOptions<MailOptions>.Value`.
3. Αυτή η ανάγνωση πετά exception, οπότε η εργασία μένει ως είχε.

Με το `ValidateOnStart()`, ο host τρέχει κάθε καταχωρισμένο έλεγχο πριν αρχίσει να ακούει. Το log τελειώνει με:

```text
OptionsValidationException: DataAnnotation validation failed for 'MailOptions' members: 'ApiKey' with the error: 'The ApiKey field is required.'.
```

Όταν έλειπαν και οι δύο ρυθμίσεις του `Mail`, το μήνυμα ανέφερε και τις δύο.

Οι ρυθμίσεις `Auth` και το connection string θέλουν την ίδια μεταχείριση. Το JwtBearer έχει ήδη μια κλάση options, το `JwtBearerOptions`, καταχωρισμένη με το όνομα `Bearer`, οπότε μπορείς να της προσθέσεις ελέγχους. Το connection string παίρνει έναν απλό έλεγχο εκεί όπου διαβάζεται:

```csharp
builder.Services.AddNpgsqlDataSource(builder.Configuration.GetConnectionString("TaskBoard")
    ?? throw new InvalidOperationException("ConnectionStrings:TaskBoard is missing."));

builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Validate(options => !string.IsNullOrEmpty(options.Authority), "Auth:Authority is required.")
    .Validate(options => !string.IsNullOrEmpty(options.Audience), "Auth:Audience is required.")
    .ValidateOnStart();
```

Τώρα καθεμία από τις προβληματικές ρυθμίσεις του προηγούμενου πίνακα σταματά την εφαρμογή στην εκκίνηση, με αυτά τα μηνύματα:

- `ConnectionStrings:TaskBoard is missing.`
- `Auth:Authority is required.`
- `Auth:Audience is required.`
- για το `flase`, το ίδιο σφάλμα μετατροπής με πριν

Η τιμή `flase` αποτυγχάνει στην εκκίνηση επειδή ο έλεγχος του `JwtBearerOptions` τρέχει τον κώδικα που διαβάζει το `Auth:RequireHttpsMetadata`.

Η εφαρμογή πλέον αρνείται να ξεκινήσει χωρίς κλειδί. Άρα και το μηχάνημα ενός developer χρειάζεται το κλειδί, σε ένα σημείο που δεν καταλήγει στο git.

## Το κλειδί έξω από το repository {#keeping-the-key-out-of-the-repository}

Το `appsettings.json` είναι το προφανές σημείο, και το λάθος. Μπαίνει σε commit, οπότε το κλειδί πηγαίνει όπου πηγαίνει το repository. Αν αφαιρέσεις το κλειδί αργότερα, δεν βγαίνει από το repository. Σε ένα αντίγραφο του repository, ένα commit πρόσθεσε το κλειδί στο `appsettings.json` και το επόμενο το αφαίρεσε. Το `git log -S mail-local-only` έδειχνε ακόμα και τα δύο commits. Το `git show HEAD~1:TaskBoard/appsettings.json` τύπωσε `"ApiKey": "mail-local-only"`. Το `dotnet publish` αντιγράφει επίσης το `appsettings.json` δίπλα στην εφαρμογή. Η σελίδα του GitHub για την αφαίρεση ευαίσθητων δεδομένων ξεκινά με: «αν τα ευαίσθητα δεδομένα που πρέπει να αφαιρέσεις είναι ένα secret (π.χ. κωδικός, token ή διαπιστευτήριο), όπως συμβαίνει συχνά, τότε το πρώτο βήμα είναι να ανακαλέσεις αυτό το secret, να το αντικαταστήσεις ή να κάνεις και τα δύο».

Για το μηχάνημα ενός developer, το .NET έχει τα **user secrets**:

```bash
dotnet user-secrets init --project TaskBoard
dotnet user-secrets set Mail:ApiKey mail-local-only --project TaskBoard
```

Τι να προσέξεις:

- Το `init` προσθέτει ένα `<UserSecretsId>` με ένα νέο GUID στο `TaskBoard.csproj`. Αυτό το ID δίνει όνομα σε έναν φάκελο έξω από το project.
- Το `set` γράφει το `~/.microsoft/usersecrets/<the ID>/secrets.json` σε Linux και macOS, και μόνο εσύ μπορείς να το διαβάσεις. Το αρχείο περιέχει `{ "Mail:ApiKey": "mail-local-only" }` σε απλό κείμενο. Η σελίδα της Microsoft λέει τι είναι: «Το Secret Manager δεν κρυπτογραφεί τα secrets που αποθηκεύει και δεν πρέπει να θεωρείται αξιόπιστο σημείο αποθήκευσης. Είναι μόνο για development».
- Το `secrets.json` είναι πηγή μόνο στο `Development`. Με το ίδιο build και το ίδιο secret, το `Development` ολοκλήρωσε μια εργασία με `204`. Το `Production`, και ένα τρέξιμο χωρίς ορισμένο περιβάλλον, σταμάτησαν με `The ApiKey field is required.`

Το task board δεν έχει `launchSettings.json`, οπότε και το `dotnet run` χρησιμοποιεί `Production`. Ένα τοπικό τρέξιμο ορίζει ρητά το περιβάλλον:

```bash
ASPNETCORE_ENVIRONMENT=Development Auth__RequireHttpsMetadata=false dotnet run --project TaskBoard
```

Τα tests συνάντησαν τον ίδιο κανόνα από την άλλη πλευρά. Το `WebApplicationFactory` τρέχει την εφαρμογή στο `Development`, οπότε αφού ορίστηκε το user secret, και τα 16 tests πέρασαν σε εκείνο το μηχάνημα. Με άδειο φάκελο home, όπως σε έναν build server, 10 απέτυχαν με το `OptionsValidationException`. Τα tests δεν πρέπει να εξαρτώνται από τα secrets ενός developer, οπότε το `TaskBoardApp` ορίζει δικό του κλειδί δίπλα στο connection string του:

```csharp
builder.UseSetting("Mail:ApiKey", "test-key");
```

και ένα νέο test ελέγχει τον ίδιο τον έλεγχο εκκίνησης:

```csharp
[Fact]
public void The_app_does_not_start_without_a_mail_api_key()
{
    var withoutKey = app.WithWebHostBuilder(builder => builder.UseSetting("Mail:ApiKey", ""));

    var exception = Assert.Throws<OptionsValidationException>(() => withoutKey.CreateClient());
    Assert.Contains("ApiKey", exception.Message);
}
```

Και τα 17 πέρασαν με άδειο φάκελο home. Όταν αφαιρέθηκε το `ValidateOnStart()`, το νέο test απέτυχε.

Η παραγωγή δεν έχει user secrets. Άρα η παραγωγή χρειάζεται δικό της τρόπο να δώσει το κλειδί στην εφαρμογή.

## Το κλειδί στην παραγωγή {#the-key-in-production}

Ας πούμε ότι το task board τρέχει σε ένα container που ξεκινά το Docker Compose, όπως στο [άρθρο για το Docker](/dump/blog/docker-behind-the-scenes/#run-the-three-services-with-compose). Το image αντιγράφει την εφαρμογή που έβγαλε το publish, δηλαδή την έξοδο του `dotnet publish TaskBoard -o app`, πάνω στο runtime image του ASP.NET Core από τη Microsoft:

```dockerfile
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY app/ .
ENTRYPOINT ["dotnet", "TaskBoard.dll"]
```

Ο πιο γρήγορος τρόπος είναι μια μεταβλητή περιβάλλοντος στο `compose.yaml`:

```yaml
services:
  taskboard:
    image: taskboard
    environment:
      Mail__ApiKey: mail-local-only
```

Αυτό δουλεύει: η ολοκλήρωση της Grace πήρε `204`, και το email στάλθηκε. Το κλειδί όμως διαβάζεται πλέον από αρκετά σημεία:

- Το `docker inspect` στο container το δείχνει σε απλό κείμενο, ως `Mail__ApiKey=mail-local-only`. Το τυπώνει και το `docker compose config`.
- Κάθε διεργασία στο container το κληρονομεί. Το `docker exec <container> printenv Mail__ApiKey` το τυπώνει.
- Σε έναν server που τρέχει την εφαρμογή χωρίς container, το κρατά το `/proc/<pid>/environ`, που μπορούν να το διαβάσουν ο ίδιος χρήστης και ο root. Το δείχνει και το `ps eww`.

Η τεκμηρίωση του Docker για τα secrets του Compose περιγράφει τον κίνδυνο: «Οι μεταβλητές περιβάλλοντος είναι συχνά διαθέσιμες σε όλες τις διεργασίες, και μπορεί να είναι δύσκολο να παρακολουθήσεις ποιος τις διαβάζει. Μπορεί επίσης να τυπωθούν σε logs, χωρίς να το ξέρεις, όταν κάνεις debugging σε σφάλματα».

Η εναλλακτική είναι ένα αρχείο. Τα `secrets` του Compose βάζουν τα περιεχόμενα ενός αρχείου του server μέσα στο container. Η σελίδα του Docker λέει πού: «Τα secrets γίνονται mount ως αρχείο στο /run/secrets/<secret_name> μέσα στο container».

```yaml
services:
  taskboard:
    image: taskboard
    secrets:
      - Mail__ApiKey
secrets:
  Mail__ApiKey:
    file: ./mail-api-key.txt
```

Το task board διαβάζει αυτόν τον φάκελο με μία ακόμα πηγή, αμέσως μετά το `CreateBuilder`. Το ASP.NET Core περιλαμβάνει ήδη αυτή την πηγή, οπότε δεν χρειάζεται κανένα package:

```csharp
builder.Configuration.AddKeyPerFile("/run/secrets", optional: true);
```

Τι να προσέξεις:

- Κάθε αρχείο είναι ένα κλειδί. Το όνομα του αρχείου είναι το κλειδί, με το `__` να διαβάζεται ως `:`. Τα περιεχόμενα είναι η τιμή. Άρα το αρχείο `/run/secrets/Mail__ApiKey` ορίζει το `Mail:ApiKey`.
- Ένα αρχείο γραμμένο με `echo` τελειώνει με αλλαγή γραμμής. Το `AddKeyPerFile` αφαιρεί αυτή την αλλαγή γραμμής. Το κλειδί από ένα τέτοιο αρχείο δούλεψε.
- Η πηγή προστίθεται μετά τις πηγές του `CreateBuilder`, οπότε ένα αρχείο κερδίζει μια μεταβλητή περιβάλλοντος με το ίδιο κλειδί.
- Το `optional: true` αφήνει την εφαρμογή να τρέχει εκεί όπου ο φάκελος δεν υπάρχει, όπως στα tests και στο μηχάνημα ενός developer.

Με το secret, η ολοκλήρωση της Grace πήρε ξανά `204`. Το `docker inspect` έδειξε μόνο το mount, από το `/…/mail-api-key.txt` στο `/run/secrets/Mail__ApiKey`, μόνο για ανάγνωση, χωρίς μεταβλητή περιβάλλοντος για το κλειδί. Μέσα στο container, το αρχείο κράτησε το `-rw-------` του αρχείου του host.

Η διαφορά είναι πραγματική αλλά μέτρια. Το κλειδί δεν βρίσκεται πλέον:

- στο περιβάλλον του container
- στο `docker inspect`
- σε κάθε θυγατρική διεργασία

Όποιος όμως μπορεί να τρέξει `docker exec` ή να διαβάσει το `mail-api-key.txt` στον server μπορεί ακόμα να διαβάσει το κλειδί. Τα προϊόντα vault παραδίδουν secrets με την ίδια ιδέα, μια πηγή που προστίθεται στο configuration, και από πάνω προσθέτουν έλεγχο πρόσβασης και audit logs.

Ένας κωδικός βάσης δεδομένων δουλεύει με τον ίδιο τρόπο. Σε μια PostgreSQL που απαιτεί κωδικό, δούλεψε ένα αρχείο με όνομα `ConnectionStrings__TaskBoard` που κρατούσε ένα connection string με `Password=`. Όταν ο κωδικός ήταν λάθος, στο log εμφανίστηκε `28P01: password authentication failed for user "postgres"`, χωρίς τον ίδιο τον κωδικό.

Η υπόλοιπη εφαρμογή κρατά από μόνη της τα secrets έξω από τα logs της. Με κάθε κατηγορία να γράφει log σε επίπεδο `Trace`, οι 484 γραμμές μιας ολοκλήρωσης δεν περιείχαν ούτε μία φορά το κλειδί: στο log του client του email, το header που φεύγει με το κλειδί εμφανίζεται ως `Authorization: *`. Ούτε ο κωδικός εμφανίστηκε σε 272 γραμμές. Η εξαίρεση είναι το `GetDebugView()`.

Όταν η υπηρεσία email αλλάζει το κλειδί, ένα restart διαβάζει το νέο αρχείο και ξανατρέχει τον έλεγχο εκκίνησης. Για να φορτώνεται ξανά χωρίς restart χρειάζονται το `AddKeyPerFile("/run/secrets", optional: true, reloadOnChange: true)` και κώδικας που διαβάζει την τρέχουσα τιμή. Όταν το αρχείο του κλειδιού ξαναγράφτηκε ενώ έτρεχε η εφαρμογή, το build που διάβαζε το `IOptions<MailOptions>.Value` κράτησε το παλιό κλειδί. Στο επόμενο request ολοκλήρωσης, η εφαρμογή αποθήκευσε την εργασία ως ολοκληρωμένη και απάντησε `500`, ακριβώς όπως στην αρχή. Ένα build που διάβαζε το `IOptionsMonitor<MailOptions>.CurrentValue` έστειλε το νέο κλειδί και πήρε `204`. Μια τιμή που φορτώνεται ξανά όμως παρακάμπτει τον έλεγχο εκκίνησης. Ένα κενό κλειδί γραμμένο στο αρχείο δεν καταγράφηκε πουθενά. Η επόμενη ολοκλήρωση απέτυχε με το `OptionsValidationException`. Το restart είναι η απλή λύση, αφού ξανατρέχει τον έλεγχο.

## Πίσω στο κλειδί που έλειπε {#back-to-the-missing-key}

Το κλειδί υποτίθεται ότι θα ερχόταν από το configuration της παραγωγής. Τίποτα δεν έκανε την εφαρμογή να ελέγξει ότι το είχε. Μια ρύθμιση που λείπει στο ASP.NET Core είναι `null`. Ο κώδικας της αρχής τη διάβαζε μόνο όταν έφτιαχνε έναν client του email, αφού η εργασία της Grace είχε ήδη ολοκληρωθεί.

Τώρα το ίδιο deployment χωρίς το κλειδί δεν φτάνει τόσο μακριά. Το container σταματά πριν αρχίσει να ακούει. Το `docker compose logs` δείχνει γιατί:

```text
Unhandled exception. Microsoft.Extensions.Options.OptionsValidationException: DataAnnotation validation failed for 'MailOptions' members: 'ApiKey' with the error: 'The ApiKey field is required.'.
```

Ένα rolling deployment αντικαθιστά τα instances που τρέχουν ένα ένα, όπως περιγράφει το [άρθρο για τις αλλαγές στο σχήμα](/dump/blog/changing-the-schema-without-breaking-the-app/#the-change-that-breaks-the-running-version). Αν λείπει το κλειδί σε ένα τέτοιο deployment, το πρώτο νέο instance δεν ξεκινά. Τα παλιά συνεχίζουν να απαντούν. Με το κλειδί στο `/run/secrets/Mail__ApiKey`, η ολοκλήρωση της Grace παίρνει `204`, και το email στέλνεται.

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Το `appsettings.json` ορίζει το `Mail:BaseUrl` σε `http://localhost:5299`, και το container ορίζει `Mail__BaseUrl=https://mail.example.com`. Ποια τιμή χρησιμοποιεί η εφαρμογή, και γιατί;** Την τιμή της μεταβλητής περιβάλλοντος. Οι μεταβλητές περιβάλλοντος είναι πηγή που έρχεται μετά το `appsettings.json`, και κερδίζει η τελευταία πηγή που ορίζει ένα κλειδί.
2. **Γιατί η έκδοση της αρχής ξεκίνησε, απάντησε στα requests που διαβάζουν εργασίες, και απέτυχε μόνο όταν η Grace ολοκλήρωσε μια εργασία;** Ένα κλειδί που δεν όρισε καμία πηγή είναι `null`, και τίποτα δεν το ελέγχει. Ο κώδικας που διάβαζε το `Mail:ApiKey` έτρεχε μόνο όταν η εφαρμογή δημιουργούσε έναν client του email. Αυτό έγινε πρώτη φορά σε μια ολοκλήρωση, αφού είχε αλλάξει η εργασία.
3. **Τι προσθέτει το `ValidateOnStart()` στο `ValidateDataAnnotations()`;** Μεταφέρει τον έλεγχο από την πρώτη ανάγνωση στην εκκίνηση. Χωρίς αυτό, η εφαρμογή ξεκινά και κάθε ολοκλήρωση αποτυγχάνει. Με αυτό, η εφαρμογή σταματά πριν αρχίσει να ακούει, με ένα μήνυμα που ονομάζει τη ρύθμιση που λείπει.
4. **Τα tests πέρασαν στο μηχάνημα ενός developer και απέτυχαν στον build server. Γιατί, και τι το διόρθωσε;** Το `WebApplicationFactory` τρέχει την εφαρμογή στο `Development`, όπου τα user secrets είναι πηγή, και μόνο εκείνος ο developer είχε το κλειδί στα δικά του. Όταν το `TaskBoardApp` ορίζει το κλειδί με το `UseSetting`, τα tests δεν εξαρτώνται από τα secrets κανενός.

## Πηγές και προτάσεις για διάβασμα {#sources-and-further-reading}

- Microsoft, [Configuration στο ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/configuration/?view=aspnetcore-10.0), [Options pattern στο ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/configuration/options?view=aspnetcore-10.0), [Ασφαλής αποθήκευση των secrets μιας εφαρμογής στο development](https://learn.microsoft.com/en-us/aspnet/core/security/app-secrets?view=aspnetcore-10.0), και [Χρήση πολλών περιβαλλόντων](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/environments?view=aspnetcore-10.0).
- Κώδικας του .NET, [HostingHostBuilderExtensions.cs στο v10.0.13](https://github.com/dotnet/runtime/blob/v10.0.13/src/libraries/Microsoft.Extensions.Hosting/src/HostingHostBuilderExtensions.cs), όπου προστίθενται οι προεπιλεγμένες πηγές.
- Docker, [Ασφαλής διαχείριση secrets στο Docker Compose](https://docs.docker.com/compose/how-tos/use-secrets/).
- GitHub, [Αφαίρεση ευαίσθητων δεδομένων από ένα repository](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).
- OWASP, [Σύντομος οδηγός για τη διαχείριση secrets](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html).
