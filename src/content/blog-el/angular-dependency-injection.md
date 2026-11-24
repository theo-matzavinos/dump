---
title: "Dependency injection, από τις βασικές αρχές ως την Angular"
description: "Ακολούθησε ένα task API από απλή TypeScript ως την Angular για να δεις πώς τα tokens, οι providers και οι ιεραρχίες των injectors αποφασίζουν ποιο instance και ποιες ρυθμίσεις παίρνει μια κλάση."
pubDate: "2026-03-17"
updatedDate: "2026-11-24"
tags:
  - angular
  - dependency-injection
  - typescript
audience:
  - frontend
---

Μια σελίδα με αρχειοθετημένες εργασίες πρέπει να φορτώνει τις εργασίες της από διαφορετική διεύθυνση server, οπότε καταχωρεί δική της τιμή για το `API_URL` στους δικούς της `providers`. Η ίδια η σελίδα βλέπει τώρα `/archive-api`. Το service `TaskApi` που ζητά η σελίδα από την Angular όμως στέλνει ακόμα requests στο `/api`. Στο μεταξύ, δύο panels εργασιών στο ίδιο board κρατούν το καθένα τη δική του επιλεγμένη εργασία, παρόλο που και τα δύο κάνουν inject την ίδια κλάση service.

Και οι δύο συμπεριφορές προκύπτουν από ένα μικρό σύνολο κανόνων: ποιος δημιουργεί ένα αντικείμενο, και από πού παίρνει αυτό τις δικές του εξαρτήσεις. Αυτό το άρθρο χτίζει αυτούς τους κανόνες από την αρχή. Ξεκινά με μια απλή κλάση TypeScript που χρειάζεται έναν logger και μια διεύθυνση. Μετά μεταφέρει το ίδιο `TaskApi` στην Angular, μέχρι να βγάζει νόημα η τοπική τιμή της σελίδας με τις αρχειοθετημένες εργασίες.

Για να ακολουθήσεις, χρειάζεσαι τις κλάσεις της TypeScript. Για τα βασικά των Angular components και το σχήμα `Task` που χρησιμοποιείται εδώ, διάβασε επίσης το άρθρο [Χωρισμός μιας σελίδας εργασιών σε Angular components](/dump/blog/angular-component-composition/). Τα παραδείγματα σε Angular χρησιμοποιούν Angular 22.2.1 με standalone components και signals.

## Περιεχόμενα {#contents}

1. [Χρήση μιας εξάρτησης και δημιουργία της](#using-a-dependency-versus-creating-it)
2. [Σύνδεση με το χέρι και με έναν injector](#wiring-by-hand-and-with-an-injector)
3. [Πού μπορεί να τρέξει το inject()](#where-inject-can-run)
4. [Tokens και providers](#tokens-and-providers)
5. [Ιεραρχίες injectors και κοινά instances](#injector-hierarchies-and-shared-instances)
6. [Αλλαγή των ρυθμίσεων ενός service](#overriding-a-services-configuration)
7. [Τα queries χρησιμοποιούν τους ίδιους element injectors](#queries-use-the-same-element-injectors)
8. [Για περισσότερα: viewProviders και resolution modifiers](#going-further-viewproviders-and-resolution-modifiers)
9. [Λίστα ελέγχου για debugging](#debugging-checklist)

## Χρήση μιας εξάρτησης και δημιουργία της {#using-a-dependency-versus-creating-it}

Αυτό είναι ένα task API που γράφει μια γραμμή log κάθε φορά που φορτώνει εργασίες. Μια πραγματική εκδοχή θα καλούσε επίσης το `fetch`. Το logging όμως αρκεί για να παρακολουθήσεις τις εξαρτήσεις:

```ts
class Logger {
  log(message: string): void {
    console.log(message);
  }
}

class TaskApi {
  private readonly logger = new Logger();
  private readonly apiUrl = "/api";

  loadTasks(): void {
    this.logger.log(`Loading tasks from ${this.apiUrl}/tasks`);
  }
}
```

Το `TaskApi` χρησιμοποιεί έναν logger και μια διεύθυνση. Τα διαλέγει όμως κιόλας: δημιουργεί τον δικό του `Logger` και έχει γραμμένο μέσα στον κώδικα το `/api`. Οπότε αν ένα test θέλει να πιάσει τις γραμμές log, ή αν η σελίδα με τις αρχειοθετημένες εργασίες θέλει άλλη διεύθυνση, κάποιος πρέπει να αλλάξει το `TaskApi`.

Μια συνηθισμένη πρώτη διόρθωση είναι ένας κοινός logger που τον ξαναχρησιμοποιούν όλοι:

```ts
let sharedLogger: Logger | undefined;

function getLogger(): Logger {
  if (sharedLogger === undefined) {
    sharedLogger = new Logger();
  }
  return sharedLogger;
}
```

Αυτό είναι ένα **singleton**: ένα μοναδικό κοινό instance, που δημιουργείται την πρώτη φορά που κάποιος το ζητά. Εμποδίζει κάθε κλάση να δημιουργεί τον δικό της logger. Το `TaskApi` όμως θα καλούσε ακόμα το ίδιο το `getLogger()`, οπότε αποφασίζει ακόμα το ίδιο από πού έρχεται ο logger του.

Η άλλη επιλογή είναι να παίρνει το `TaskApi` ό,τι χρειάζεται τη στιγμή που δημιουργείται:

```ts
interface LogSink {
  log(message: string): void;
}

class TaskApi {
  constructor(
    private readonly logger: LogSink,
    private readonly apiUrl: string,
  ) {}

  loadTasks(): void {
    this.logger.log(`Loading tasks from ${this.apiUrl}/tasks`);
  }
}

const api = new TaskApi(console, "/api");
api.loadTasks(); // logs "Loading tasks from /api/tasks"
```

Τι να προσέξεις:

- Το `private readonly logger: LogSink` μέσα στη λίστα παραμέτρων του constructor είναι συντομογραφία της TypeScript. Δηλώνει ένα πεδίο `logger` και του αναθέτει το όρισμα, οπότε δεν χρειάζεται να γράψεις μόνος σου `this.logger = logger`.
- Το `console` περνά επειδή η TypeScript ελέγχει το σχήμα μιας τιμής, όχι το όνομα της κλάσης της. Αυτό λέγεται **structural typing**. Το `console` έχει μια μέθοδο `log(message)`, οπότε ταιριάζει στο `LogSink`.
- Το `TaskApi` δεν μπορεί να υπάρξει χωρίς τον logger και τη διεύθυνσή του. Κανείς που το καλεί δεν χρειάζεται να θυμηθεί να τα ορίσει πριν καλέσει το `loadTasks()`.

Ένα test μπορεί τώρα να περάσει έναν ψεύτικο logger που καταγράφει τα μηνύματα, χωρίς να αγγίξει το `TaskApi`:

```ts
const messages: string[] = [];
const api = new TaskApi(
  {
    log(message) {
      messages.push(message);
    },
  },
  "/test-api",
);

api.loadTasks();
console.log(messages); // ["Loading tasks from /test-api/tasks"]
```

Αυτό είναι το dependency injection. Δεν υπάρχουν decorators ούτε framework εδώ. Το `TaskApi` σταμάτησε να διαλέγει μόνο του τον logger και τη διεύθυνσή του. Αυτή την επιλογή την κάνει τώρα όποιος το δημιουργεί. Ό,τι προσθέτει η Angular αυτοματοποιεί αυτή τη μία ιδέα.

## Σύνδεση με το χέρι και με έναν injector {#wiring-by-hand-and-with-an-injector}

Σε ένα μικρό πρόγραμμα, δημιουργείς μόνος σου τα αντικείμενα και τα περνάς:

```ts
const logger = new Logger();
const taskApi = new TaskApi(logger, "/api");
const archiveApi = new TaskApi(logger, "/archive-api");
```

Και τα δύο APIs μοιράζονται έναν logger. Το καθένα έχει τη δική του διεύθυνση. Τα αποφάσισες όλα αυτά σε τρεις γραμμές.

Μια πραγματική εφαρμογή έχει εκατοντάδες τέτοια αντικείμενα. Πολλά από αυτά εξαρτώνται το ένα από το άλλο. Κάποιος κώδικας πρέπει πάλι να αποφασίσει:

- πώς δημιουργείται το καθένα
- ποια είναι κοινά
- ποια παίρνουν ειδικές ρυθμίσεις

Ένα **dependency injection container** κάνει αυτή τη σύνδεση για σένα, ακολουθώντας κανόνες που καταχωρείς από πριν.

Τα containers της Angular λέγονται **injectors**. Όταν κώδικας ζητά κάτι από έναν injector, ο injector:

1. βρίσκει τον κανόνα που ταιριάζει
2. δημιουργεί την τιμή (δημιουργώντας πρώτα ό,τι χρειάζεται η ίδια η τιμή)
3. κρατά την τιμή ώστε τα επόμενα αιτήματα να παίρνουν την ίδια

```mermaid
flowchart LR
    C[Ο κώδικας ζητά μια εξάρτηση] --> I[Ο injector βρίσκει τον κανόνα που ταιριάζει]
    I --> D[Δημιουργεί πρώτα τις εξαρτήσεις της εξάρτησης]
    D --> V[Δημιουργεί την τιμή, ή επιστρέφει αυτή που έχει ήδη φτιάξει]
```

Εσύ διαλέγεις ακόμα τι είναι κοινό και τι ρυθμίζεται διαφορετικά. Ο injector δίνει σε αυτές τις επιλογές ένα σημείο όπου ζουν, αντί να είναι σκορπισμένες σε κάθε κλάση.

## Πού μπορεί να τρέξει το inject() {#where-inject-can-run}

Στην Angular, μια κλάση ζητά μια εξάρτηση καλώντας το `inject()`. Αυτό είναι το task API ως service της Angular. Χρησιμοποιεί ακόμα κατευθείαν το `/api`. Η επόμενη ενότητα κάνει και τη διεύθυνση κάτι που μπορείς να κάνεις inject.

Αποθήκευσε το `logger.ts`:

```ts
import { Injectable } from "@angular/core";

@Injectable({ providedIn: "root" })
export class Logger {
  log(message: string): void {
    console.log(message);
  }
}
```

Αποθήκευσε το `task-api.ts`:

```ts
import { Injectable, inject } from "@angular/core";
import { Logger } from "./logger";

@Injectable({ providedIn: "root" })
export class TaskApi {
  private readonly logger = inject(Logger);
  readonly apiUrl = "/api";

  loadTasks(): void {
    this.logger.log(`Loading tasks from ${this.apiUrl}/tasks`);
  }
}
```

Το `@Injectable(...)` είναι ένας **decorator**: μια συνάρτηση που γράφεται με `@` πάνω από μια κλάση και της προσθέτει επιπλέον πληροφορίες. Ο compiler της Angular διαβάζει αυτές τις πληροφορίες για να μάθει πώς δημιουργείται το `TaskApi`. Το `providedIn: "root"` καταχωρεί την κλάση στον root injector της εφαρμογής, αυτόν στον οποίο φτάνει κάθε κομμάτι της εφαρμογής. Η επόμενη ενότητα εξετάζει πιο προσεκτικά την καταχώρηση.

Ένα component ζητά το service με τον ίδιο τρόπο:

```ts
import { Component, inject } from "@angular/core";
import { TaskApi } from "./task-api";

@Component({
  selector: "task-page",
  template: `<button type="button" (click)="reload()">Reload tasks</button>`,
})
export class TaskPage {
  private readonly api = inject(TaskApi);

  reload(): void {
    this.api.loadTasks();
  }
}
```

Ένα κλικ στο κουμπί κάνει log το `Loading tasks from /api/tasks`.

Πρόσεξε ότι το `inject(TaskApi)` βρίσκεται σε έναν initializer πεδίου. Το `reload()` χρησιμοποιεί μόνο το αποθηκευμένο πεδίο. Αυτή η θέση μετράει, επειδή το `inject()` δεν παίρνει όρισμα injector. Πώς ξέρει λοιπόν ποιον injector να ρωτήσει;

Ο μηχανισμός είναι αυτός. Όταν η Angular ετοιμάζεται να δημιουργήσει ένα component ή ένα service:

1. Αποθηκεύει σε μια κρυφή μεταβλητή ποιος injector κάνει τη δημιουργία.
2. Τρέχει τον constructor και τους initializers πεδίων της κλάσης.
3. Όταν τελειώσουν, βάζει πίσω την προηγούμενη τιμή.

Το `inject()` διαβάζει αυτή τη μεταβλητή. Ο κώδικας που τρέχει όσο η μεταβλητή έχει τιμή λέγεται **injection context**.

Ένας click handler τρέχει αργότερα, αφού έχει τελειώσει η δημιουργία και η μεταβλητή είναι άδεια:

```ts
reload(): void {
  const api = inject(TaskApi); // runs on click, after TaskPage was created
  api.loadTasks();
}
```

Ένα κλικ τώρα πετάει σφάλμα:

```text
NG0203: The `TaskApi` token injection failed. `inject()` function must be called from an injection context such as a constructor, a factory function, a field initializer, or a function used with `runInInjectionContext`.
```

Το ίδιο ισχύει για αυτά, επειδή όλα τρέχουν μετά τη δημιουργία:

- οι lifecycle μέθοδοι όπως το `ngOnInit()`
- οι timers
- οποιοσδήποτε κώδικας μετά από ένα `await`

Άρα το `inject()` δουλεύει:

- στους constructors και στους initializers πεδίων των κλάσεων που δημιουργεί η Angular·
- στις factory συναρτήσεις των providers, που θα δεις στην επόμενη ενότητα·
- σε callbacks του framework που τρέχει η Angular μέσα σε injection context, όπως τα functional router guards·
- σε οποιαδήποτε συνάρτηση καλείται από κάποιο από αυτά τα σημεία και εκτελείται εκείνη τη στιγμή, με σύγχρονη κλήση.

Το μοτίβο είναι αυτό που χρησιμοποιεί το `TaskPage`:

1. Ζήτα τις εξαρτήσεις όσο δημιουργείται η κλάση.
2. Αποθήκευσέ τες σε πεδία.
3. Χρησιμοποίησε τα πεδία αργότερα.

Για τον σπάνιο κώδικα που χρειάζεται injection context σε άλλη στιγμή, το `runInInjectionContext(injector, callback)` δίνει στη μεταβλητή τον injector που περνάς και τρέχει το callback. Είναι εξίσου σύγχρονο, οπότε το context τελειώνει στο πρώτο `await` του callback.

## Tokens και providers {#tokens-and-providers}

Όταν το `TaskPage` καλεί το `inject(TaskApi)`, η κλάση `TaskApi` είναι το κλειδί αναζήτησης. Η Angular λέει αυτό το κλειδί **token**. Ο κανόνας που λέει πώς παράγεται η τιμή για ένα token είναι ένας **provider**.

Το `providedIn: "root"` είναι ένας τρόπος να καταχωρήσεις έναν provider: λέει στον root injector «όταν κάποιος ζητήσει το `TaskApi`, δημιούργησε ένα με `new TaskApi()`». Η καταχώρηση δεν δημιουργεί ακόμα τίποτα. Ο root injector δημιουργεί το `TaskApi` την πρώτη φορά που κάτι το ζητά. Μετά κρατά αυτό το ένα instance.

Αυτός ο τρόπος καταχώρησης βοηθά επίσης το **tree-shaking**, το βήμα του build που αφαιρεί τον κώδικα που δεν χρησιμοποιείται πουθενά. Αν κανένας κώδικας δεν κάνει ποτέ inject ένα service που παρέχεται στο root, το build μπορεί να το αφήσει έξω από το bundle σου.

### Οι τιμές και τα interfaces χρειάζονται InjectionToken {#values-and-interfaces-need-an-injectiontoken}

Η διεύθυνση `/api` είναι string. Δεν υπάρχει κλάση να χρησιμοποιηθεί ως κλειδί της. Ούτε τα interfaces δουλεύουν ως κλειδιά. Η TypeScript τα σβήνει όταν κάνει compile σε JavaScript, οπότε στο runtime δεν έχει μείνει κανένα `LogSink` για να το αναζητήσει η Angular.

Γι' αυτές τις περιπτώσεις, δημιουργείς ένα αντικείμενο token με το `InjectionToken`. Αυτό είναι το τελικό `task-api.ts`, με τη διεύθυνση μεταφερμένη σε ένα token:

```ts
import { Injectable, InjectionToken, inject } from "@angular/core";
import { Logger } from "./logger";

export const API_URL = new InjectionToken<string>("api.url", {
  providedIn: "root",
  factory: () => "/api",
});

@Injectable({ providedIn: "root" })
export class TaskApi {
  private readonly logger = inject(Logger);
  readonly apiUrl = inject(API_URL);

  loadTasks(): void {
    this.logger.log(`Loading tasks from ${this.apiUrl}/tasks`);
  }
}
```

Τι να προσέξεις:

- Το `<string>` λέει στην TypeScript τι επιστρέφει το `inject(API_URL)`.
- Το `providedIn: "root"` μαζί με ένα `factory` δίνει στο token έναν προεπιλεγμένο provider στον root injector, οπότε κάθε εφαρμογή παίρνει `/api` εκτός αν κάτι το αλλάξει.
- Το κείμενο `"api.url"` εμφανίζεται μόνο σε μηνύματα σφάλματος. Η ταυτότητα του token είναι το ίδιο το αντικείμενο: δύο ξεχωριστές κλήσεις `new InjectionToken<string>("api.url")` δημιουργούν δύο διαφορετικά tokens. Κάνε export ένα και κάνε το import παντού.

### Συνταγές providers {#provider-recipes}

Μπορείς επίσης να γράψεις providers μόνος σου, ως αντικείμενα σε έναν πίνακα `providers`. Αυτός ο πίνακας μπορεί να βρίσκεται:

- στις ρυθμίσεις που περνάς στο `bootstrapApplication`
- σε ένα route
- στις επιλογές `@Component` ενός component

Το σημείο όπου τον βάζεις αποφασίζει ποιος injector τον κρατά. Η επόμενη ενότητα καλύπτει αυτούς τους injectors.

Αυτά τα παραδείγματα χρησιμοποιούν έναν δεύτερο logger:

```ts
import { Injectable } from "@angular/core";
import { Logger } from "./logger";

@Injectable()
export class TimestampLogger extends Logger {
  override log(message: string): void {
    console.log(`${new Date().toISOString()} ${message}`);
  }
}
```

Το `@Injectable()` χωρίς `providedIn` επιτρέπει στην Angular να δημιουργεί την κλάση, αλλά δεν την καταχωρεί πουθενά. Δουλεύει μόνο όταν εμφανιστεί σε έναν πίνακα `providers`.

| Provider                                            | Τι κάνει ο injector όταν του ζητούν το token                    |
| --------------------------------------------------- | --------------------------------------------------------------- |
| `Logger`                                            | Συντομογραφία του `{ provide: Logger, useClass: Logger }`        |
| `{ provide: Logger, useClass: TimestampLogger }`    | Δημιουργεί ένα `TimestampLogger` και το δίνει ως `Logger`        |
| `{ provide: API_URL, useValue: "/archive-api" }`    | Επιστρέφει ακριβώς αυτή την τιμή                                |
| `{ provide: API_URL, useFactory: apiUrlFactory }`   | Καλεί τη συνάρτηση μία φορά και επιστρέφει το αποτέλεσμά της    |
| `{ provide: Logger, useExisting: TimestampLogger }` | Αναζητά το `TimestampLogger` και επιστρέφει το ίδιο αντικείμενο |

Ένα factory είναι μια απλή συνάρτηση που διαλέγει την τιμή. Τρέχει μέσα σε injection context, οπότε θα μπορούσε επίσης να καλέσει το `inject()` για ό,τι χρειάζεται. Αυτό εδώ ελέγχει μόνο αν η εφαρμογή τρέχει σε development mode:

```ts
import { isDevMode } from "@angular/core";

function apiUrlFactory(): string {
  if (isDevMode()) {
    return "http://localhost:3000/api";
  }
  return "/api";
}
```

Το factory τρέχει μία φορά. Ο injector αποθηκεύει το αποτέλεσμα και δίνει την ίδια τιμή σε όποιον τη ζητήσει μετά. Το `useValue` δουλεύει με τον ίδιο τρόπο: όποιος τη ζητά παίρνει ακριβώς το ίδιο αντικείμενο, όχι αντίγραφο.

### Το useClass δημιουργεί, το useExisting δείχνει {#useclass-creates-useexisting-points}

Αυτοί οι δύο πίνακες μοιάζουν σχεδόν ίδιοι:

```ts
const separate = [TimestampLogger, { provide: Logger, useClass: TimestampLogger }];
const shared = [TimestampLogger, { provide: Logger, useExisting: TimestampLogger }];
```

Με το `separate`, αν ζητήσεις το `TimestampLogger` και το `Logger` παίρνεις δύο διαφορετικά αντικείμενα `TimestampLogger`, επειδή κάθε καταχώρηση δημιουργεί το δικό της. Με το `shared`, η καταχώρηση του `Logger` δείχνει στην καταχώρηση του `TimestampLogger`, οπότε και τα δύο tokens επιστρέφουν το ίδιο αντικείμενο. Αυτή η διαφορά μετράει μόλις το αντικείμενο κρατά κατάσταση, όπως μια λίστα με γραμμές log που περιμένουν να γραφτούν.

## Ιεραρχίες injectors και κοινά instances {#injector-hierarchies-and-shared-instances}

Η Angular δεν έχει έναν injector. Έχει δύο συνδεδεμένα δέντρα από injectors:

- Οι **environment injectors** κρατούν providers για όλη την εφαρμογή. Ο root injector είναι ένας από αυτούς. Τα routes με δικούς τους `providers` παίρνουν θυγατρικούς environment injectors κάτω από αυτόν.
- Οι **element injectors** ανήκουν σε elements μέσα σε templates. Ένα component ή ένα directive που έχει πίνακα `providers` δίνει στο element του δικό του injector με αυτούς τους providers. Ο element injector κρατά επίσης τα instances των components και των directives σε εκείνο το element.

Όταν ένα component καλεί το `inject()`, η Angular ελέγχει πρώτα τον δικό του element injector. Μετά ανεβαίνει στους element injectors των elements μέσα στα οποία βρίσκεται, συνεχίζοντας από κάθε template στο γονικό component που το χρησιμοποιεί. Αν κανένας τους δεν έχει provider για το token, η Angular προχωρά στους environment injectors, με αυτή τη σειρά:

1. του route
2. του root
3. του platform injector, που η Angular δημιουργεί μία φορά ανά σελίδα

Αν δεν ταιριάξει τίποτα, παίρνεις το σφάλμα NG0201, «No provider found».

```mermaid
flowchart BT
    Child[Το component καλεί το inject] --> Local[Ο δικός του element injector, μετά οι element injectors των γονικών components]
    Local -->|Καμία αντιστοιχία| Route[Environment injector του route, αν υπάρχει]
    Route --> Root[Root injector της εφαρμογής]
    Root --> Platform[Platform injector της σελίδας]
    Platform --> Missing[NG0201: Δεν βρέθηκε provider]
```

Κερδίζει ο πρώτος provider που βρίσκεται. Έτσι οι `providers` ενός component μπορούν να αντικαταστήσουν κάτι που είναι καταχωρημένο στο root.

### Ένα instance ανά injector {#one-instance-per-injector}

Ένα service που παρέχεται στο root, όπως το `TaskApi`, έχει ένα instance ανά εφαρμογή, επειδή ο root injector το δημιουργεί μία φορά. Είναι η ίδια ιδέα με το singleton `getLogger()` από πριν, μόνο που τη διαχειρίζεται ο injector.

Ένα component που βάζει ένα service στους δικούς του `providers` παίρνει ένα instance για κάθε αντίγραφο εκείνου του component. Αυτή είναι μια κατάσταση επιλογής που κρατά κάθε panel εργασιών για τον εαυτό του:

```ts
import { Injectable, signal } from "@angular/core";

@Injectable()
export class TaskSelection {
  readonly selectedId = signal<number | undefined>(undefined);
}
```

```ts
import { Component, inject, input } from "@angular/core";
import { TaskSelection } from "./task-selection";

@Component({
  selector: "task-panel",
  providers: [TaskSelection],
  template: `
    <h2>{{ title() }}</h2>
    <button type="button" (click)="selection.selectedId.set(1)">Select task 1</button>
    <p>Selected: {{ selection.selectedId() ?? "none" }}</p>
  `,
})
export class TaskPanel {
  readonly title = input.required<string>();
  readonly selection = inject(TaskSelection);
}
```

Κάνε render τα `<task-panel title="Today" />` και `<task-panel title="Later" />` το ένα δίπλα στο άλλο. Κάθε panel παίρνει το δικό του `TaskSelection`. Ένα κλικ στο Select στο Today αφήνει το Later στο `none`. Κάθε component μέσα σε ένα panel που κάνει inject το `TaskSelection` βρίσκει πρώτα το instance εκείνου του panel, οπότε μοιράζεται κατάσταση μόνο με το δικό του panel.

Όταν η Angular καταστρέφει ένα panel, καταστρέφει και το `TaskSelection` εκείνου του panel. Ένα service που κρατά πόρους, όπως timers ή subscriptions, πρέπει να τους απελευθερώνει σε ένα callback του `DestroyRef.onDestroy`.

Αυτό απαντά στη δεύτερη έκπληξη της αρχής. Δύο components που κάνουν inject την ίδια κλάση μοιράζονται ένα instance όταν το παρέχει ο ίδιος injector. Παίρνουν ξεχωριστά instances όταν το παρέχει ο injector του κάθε component.

## Αλλαγή των ρυθμίσεων ενός service {#overriding-a-services-configuration}

Πίσω τώρα στη σελίδα με τις αρχειοθετημένες εργασίες. Η σελίδα καταχωρεί δική της τιμή για το `API_URL`. Έπειτα ζητά την τιμή του token και το service:

```ts
import { Component, inject } from "@angular/core";
import { API_URL, TaskApi } from "./task-api";

@Component({
  selector: "archive-page",
  providers: [{ provide: API_URL, useValue: "/archive-api" }],
  template: `
    <p>Direct token: {{ directUrl }}</p>
    <p>TaskApi uses: {{ api.apiUrl }}</p>
  `,
})
export class ArchivePage {
  readonly directUrl = inject(API_URL);
  readonly api = inject(TaskApi);
}
```

Η σελίδα κάνει render:

```text
Direct token: /archive-api
TaskApi uses: /api
```

Γιατί; Ακολούθησε ποιος δημιουργεί τι:

1. Το `inject(API_URL)` στο `ArchivePage` ξεκινά από τον element injector της σελίδας. Εκεί έχει καταχωριστεί η τοπική τιμή. Άρα το `directUrl` είναι `/archive-api`.
2. Το `inject(TaskApi)` ξεκινά επίσης από τον element injector της σελίδας. Αυτός δεν έχει provider για το `TaskApi`, οπότε η αναζήτηση συνεχίζει προς τα πάνω μέχρι τον root injector, που έχει.
3. Ο root injector δημιουργεί το `TaskApi`. Όσο το κάνει, ο root injector είναι ο τρέχων injector, οπότε το `inject(API_URL)` μέσα στο `TaskApi` ρωτά τον root και παίρνει `/api`.

Δεν μετράει ότι η σελίδα με τις αρχειοθετημένες εργασίες ρώτησε πρώτη. Το αποτέλεσμα είναι ίδιο ακόμα κι όταν αυτή η σελίδα είναι ο πρώτος κώδικας που ζητά το `TaskApi`. Οι `providers` ενός component επηρεάζουν μόνο ό,τι δημιουργούν ο δικός του injector και οι injectors κάτω από αυτόν.

Για να πάρεις ένα `TaskApi` που χρησιμοποιεί τη διεύθυνση του API για τις αρχειοθετημένες εργασίες, άφησε τον injector της σελίδας να δημιουργήσει ένα:

```ts
providers: [TaskApi, { provide: API_URL, useValue: "/archive-api" }],
```

Τώρα ο injector της σελίδας έχει και τους δύο providers. Δημιουργεί το δικό του `TaskApi`. Το `inject(API_URL)` αυτού του `TaskApi` βρίσκει την τοπική τιμή στον ίδιο injector. Και οι δύο γραμμές δείχνουν `/archive-api`. Κάθε άλλη σελίδα παίρνει ακόμα το `TaskApi` του root με `/api`.

## Τα queries χρησιμοποιούν τους ίδιους element injectors {#queries-use-the-same-element-injectors}

Το `inject()` κοιτάζει προς τα πάνω από ένα component. Ένα **query**, όπως το `viewChildren`, κοιτάζει προς την άλλη κατεύθυνση: ζητά από την Angular να βρει πράγματα στο template του component και να τα δώσει στο component. Τα queries δουλεύουν πάνω στους ίδιους element injectors.

Δες πώς βρίσκει ένα query τα elements που ταιριάζουν. Για κάθε element στο template όπου ψάχνει, η Angular ρωτά τον injector εκείνου του element αν κρατά το token που πέρασες: μια κλάση component ή directive πάνω στο element, ή έναν provider στους `providers` του element. Είναι η ίδια αναζήτηση που κάνει το `inject()` σε κάθε βήμα. Ένα query όμως ελέγχει μόνο εκείνο το ένα element και δεν ανεβαίνει στους γονείς. Όταν ένα element ταιριάζει, η Angular διαβάζει την τιμή του token από τον injector εκείνου του element.

### Query με βάση το token ενός provider {#querying-by-a-provider-token}

Κάθε panel εργασιών παρέχει το δικό του `TaskSelection`. Το board βρίσκει με αυτό το token την επιλογή κάθε panel και την καθαρίζει:

```ts
import { Component, viewChildren } from "@angular/core";
import { TaskPanel } from "./task-panel";
import { TaskSelection } from "./task-selection";

@Component({
  selector: "task-board",
  imports: [TaskPanel],
  template: `
    <task-panel title="Today" />
    <task-panel title="Later" />
    <button type="button" (click)="clearSelections()">Clear selections</button>
  `,
})
export class TaskBoard {
  private readonly selections = viewChildren(TaskSelection);

  clearSelections(): void {
    for (const selection of this.selections()) {
      selection.selectedId.set(undefined);
    }
  }
}
```

Τι να προσέξεις:

- Το `viewChildren` επιστρέφει ένα signal. Η κλήση `this.selections()` δίνει έναν πίνακα με ένα `TaskSelection` ανά panel, με τη σειρά του template.
- Είναι ακριβώς τα αντικείμενα που πήρε κάθε panel από το δικό του `inject(TaskSelection)`. Το query δεν δημιούργησε τίποτα. Διάβασε ό,τι κρατούν ήδη οι element injectors των panels.
- Το `TaskBoard` δεν αναφέρει πουθενά πώς αποθηκεύουν εσωτερικά τα panels την επιλογή τους. Χρειάζεται μόνο το token.

Η επιλογή `read` ξεχωρίζει το «ποια elements ταιριάζουν» από το «ποια τιμή διαβάζεται από αυτά»:

```ts
readonly selections = viewChildren(TaskPanel, { read: TaskSelection });
```

Το query βρίσκει τα elements που έχουν component `TaskPanel`. Μετά ζητά το `TaskSelection` από τον element injector καθενός. Το αποτέλεσμα είναι τα ίδια δύο αντικείμενα. Με το `read` παίρνεις επίσης από ένα element που ταίριαξε το `ElementRef`, το αντικείμενο της Angular που κρατά το υποκείμενο DOM element.

Τα queries μένουν μέσα σε ένα template. Το `viewChildren` στο `TaskBoard` βρίσκει τα elements `task-panel` στο template του board, όχι όμως τα κουμπιά μέσα στο template του κάθε panel.

### Πώς ένα component παρέχει τον εαυτό του με ένα token {#providing-a-component-under-a-token}

Ένα component μπορεί επίσης να βάλει τον εαυτό του στον element injector του με ένα token, ώστε τα queries να το βρίσκουν χωρίς να ξέρουν την κλάση του. Αυτό το παράδειγμα χρησιμοποιεί **projected content**: markup που γράφει αυτός που χρησιμοποιεί ένα component ανάμεσα στα tags του component, και που το component το εμφανίζει όπου το template του έχει `<ng-content />`:

```html
<!-- the caller's template -->
<task-list>
  <task-item [task]="first" />
  <task-item [task]="second" />
</task-list>

<!-- task-list's own template -->
<p>{{ items().length }} tasks</p>
<ng-content />
```

Τα δύο elements `task-item` ανήκουν στο template του component που γράφει το `<task-list>`. Το `task-list` τα δείχνει εκεί όπου βρίσκεται το `<ng-content />`. Για query σε projected content, ένα component χρησιμοποιεί το `contentChildren` αντί για το `viewChildren`.

Αυτό είναι ένα token για οτιδήποτε αναπαριστά μια εργασία της λίστας:

```ts
import { InjectionToken } from "@angular/core";
import type { Task } from "./task";

export interface ListedTask {
  task(): Task;
}

export const LISTED_TASK = new InjectionToken<ListedTask>("listed.task");
```

Το στοιχείο της εργασίας καταχωρεί τον εαυτό του με αυτό το token μέσω του `useExisting`:

```ts
import { Component, forwardRef, inject, input } from "@angular/core";
import { LISTED_TASK, type ListedTask } from "./listed-task";
import type { Task } from "./task";
import { TaskSelection } from "./task-selection";

@Component({
  selector: "task-item",
  providers: [{ provide: LISTED_TASK, useExisting: forwardRef(() => TaskItem) }],
  template: `<button type="button" (click)="select()">{{ task().title }}</button>`,
})
export class TaskItem implements ListedTask {
  readonly task = input.required<Task>();
  private readonly selection = inject(TaskSelection);

  select(): void {
    this.selection.selectedId.set(this.task().id);
  }
}
```

Και η λίστα μετρά ό,τι καταχωρείται με το token:

```ts
import { Component, contentChildren } from "@angular/core";
import { LISTED_TASK } from "./listed-task";
import { TaskSelection } from "./task-selection";

@Component({
  selector: "task-list",
  providers: [TaskSelection],
  template: `
    <p>{{ items().length }} tasks</p>
    <ng-content />
  `,
})
export class TaskList {
  readonly items = contentChildren(LISTED_TASK);
}
```

Με τα δύο στοιχεία από αυτό το template, η λίστα δείχνει `2 tasks`. Τι να προσέξεις:

- Το `useExisting` κάνει το token να δείχνει στο instance του `TaskItem` που βρίσκεται ήδη σε εκείνο το element, οπότε το query παίρνει το ίδιο το component, όχι δεύτερο αντίγραφο.
- Το `forwardRef(() => TaskItem)` χρειάζεται επειδή οι επιλογές του decorator αποτιμώνται πριν υπάρξει η κλάση `TaskItem`. Αν γράψεις εκεί `useExisting: TaskItem`, παίρνεις το σφάλμα TS2449 της TypeScript, «Class 'TaskItem' used before its declaration». Το `forwardRef` βάζει την αναφορά μέσα σε μια συνάρτηση. Η Angular καλεί αυτή τη συνάρτηση αργότερα, αφού οριστεί η κλάση.
- Το `TaskList` δεν κάνει import το `TaskItem`. Θα μετρούσε οποιοδήποτε component παρέχει το `LISTED_TASK`.
- Το στοιχείο κάνει inject το `TaskSelection` και βρίσκει το instance της λίστας. Και οι δύο κατευθύνσεις περνούν από element injectors. Το στοιχείο κοιτάζει προς τα πάνω μέχρι τη λίστα με το `inject()`. Η λίστα κοιτάζει προς τα κάτω μέχρι τα στοιχεία με ένα query.
- Το `contentChildren` βρίσκει από προεπιλογή μόνο άμεσα παιδιά. Πέρασε `{ descendants: true }` για να ταιριάξει και elements που είναι εμφωλευμένα πιο βαθιά μέσα στο projected content.

## Για περισσότερα: viewProviders και resolution modifiers {#going-further-viewproviders-and-resolution-modifiers}

Μπορείς να παραλείψεις αυτή την ενότητα στο πρώτο διάβασμα. Καλύπτει δύο εργαλεία που περιορίζουν πού μπορεί να φτάσει μια αναζήτηση.

### viewProviders {#viewproviders}

Οι `providers` ενός component είναι ορατοί στο δικό του template και στο projected content. Γι' αυτό τα projected στοιχεία εργασιών παραπάνω μπορούν να κάνουν inject το `TaskSelection` της λίστας. Το `viewProviders` καταχωρεί providers που τους βλέπει μόνο το template του ίδιου του component.

Αν το `TaskList` χρησιμοποιούσε `viewProviders: [TaskSelection]`, κάθε projected `task-item` θα αποτύγχανε με NG0201, επειδή τα στοιχεία ανήκουν στο template του component που χρησιμοποιεί το `TaskList`. Τα queries επίσης δεν βρίσκουν providers που δηλώνονται στο `viewProviders`. Χρησιμοποίησέ τα όταν ένα component χρειάζεται ιδιωτική κατάσταση που δεν πρέπει να φτάνει στο περιεχόμενο που του περνά όποιος το χρησιμοποιεί.

### Επιλογές αναζήτησης εξαρτήσεων (resolution modifiers) {#resolution-modifiers}

Το `inject()` δέχεται επιλογές που αλλάζουν μία μόνο αναζήτηση:

| Επιλογή              | Αποτέλεσμα                                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------- |
| `{ optional: true }` | Επιστρέφει `null` αντί να πετάξει σφάλμα όταν τίποτα δεν παρέχει το token                                    |
| `{ self: true }`     | Ελέγχει μόνο τον τρέχοντα element injector                                                                   |
| `{ skipSelf: true }` | Παραλείπει τον τρέχοντα element injector και ξεκινά από τον γονέα του                                       |
| `{ host: true }`     | Σταματά στο component του οποίου το template περιέχει αυτό το element, και δεν πέφτει ποτέ στους environment injectors |

Για παράδειγμα, ένα στοιχείο εργασίας που πρέπει να δουλεύει και έξω από μια λίστα θα μπορούσε να γράψει `inject(TaskSelection, { optional: true })` και να χειριστεί το `null`.

## Λίστα ελέγχου για debugging {#debugging-checklist}

Πίσω στις δύο εκπλήξεις της αρχής. Η τοπική τιμή της σελίδας με τις αρχειοθετημένες εργασίες δεν έφτασε στο `TaskApi` επειδή ο root injector δημιούργησε το `TaskApi` και απάντησε στην κλήση του `inject(API_URL)` (σημείο 4). Τα δύο panels κράτησαν ξεχωριστές επιλογές επειδή ο injector κάθε panel δημιούργησε το δικό του `TaskSelection` με βάση τους `providers` του (σημείο 5).

Όταν το injection κάνει κάτι απρόσμενο, πέρνα από αυτά:

1. **Είναι το ίδιο αντικείμενο token;** Τα interfaces δεν υπάρχουν στο runtime. Δύο `InjectionToken`s με την ίδια περιγραφή είναι παρ' όλα αυτά διαφορετικά tokens.
2. **Έτρεξε το `inject()` κατά τη δημιουργία;** Το NG0203 σημαίνει ότι έτρεξε έξω από injection context, όπως σε έναν click handler ή μετά από ένα `await`.
3. **Πού είναι καταχωρημένος ο provider;** Έλεγξε:
   - το `providedIn`
   - τις ρυθμίσεις της εφαρμογής
   - τα routes
   - τους `providers` των components

   Το `@Injectable()` μόνο του δεν καταχωρεί τίποτα.
4. **Ποιος injector δημιουργεί το αντικείμενο;** Ένα service παίρνει τις δικές του εξαρτήσεις από τον injector που το δημιουργεί, όχι από το component που το ζήτησε.
5. **Δημιουργείται δεύτερο instance;** Οι τοπικοί `providers` ενός component και κάθε καταχώρηση `useClass` δημιουργούν νέα instances. Το `useExisting` δείχνει σε ένα που υπάρχει ήδη.
6. **Μπορεί η αναζήτηση να φτάσει στον provider;** Όλα αυτά αλλάζουν ποιους injectors επισκέπτεται μια αναζήτηση:
   - το projected content
   - το `viewProviders`
   - οι resolution modifiers
7. **Ψάχνει ένα query στο σωστό template;** Το `viewChildren` ψάχνει στο template του component. Το `contentChildren` ψάχνει στο projected content. Κανένα από τα δύο δεν κοιτάζει μέσα στα templates των θυγατρικών components.

Για να κάνεις test τη συμπεριφορά του injection, δημιούργησε το component ή το service μέσα από τις ρυθμίσεις injectors που χρησιμοποιείς στην πράξη. Μετά έλεγξε τι κάνει render ή ποιο instance πήρε. Αν φτιάχνεις κάθε αντικείμενο με το χέρι σε ένα test, παρακάμπτεις ακριβώς τις ρυθμίσεις providers που ήθελες να ελέγξεις.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Angular: επισκόπηση του dependency injection](https://angular.dev/guide/di)
- [Angular: ορισμός providers για εξαρτήσεις](https://angular.dev/guide/di/defining-dependency-providers)
- [Angular: injection context](https://angular.dev/guide/di/dependency-injection-context)
- [Angular: ιεραρχικοί injectors, ορατότητα και resolution modifiers](https://angular.dev/guide/di/hierarchical-dependency-injection)
- [Angular: queries των components](https://angular.dev/guide/components/queries)
- [Angular: runInInjectionContext](https://angular.dev/api/core/runInInjectionContext)
- [Angular: forwardRef](https://angular.dev/api/core/forwardRef)
