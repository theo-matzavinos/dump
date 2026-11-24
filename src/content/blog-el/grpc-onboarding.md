---
title: "gRPC για frontend developers: protobuf, OpenAPI και generated clients"
description: "Ακολούθησε μία κλήση ενός task board μέσα από το OpenAPI, το protobuf και το gRPC: τι περιγράφει το καθένα, τι κάνει ο generated client, πώς φεύγει η κλήση από τον browser, και πώς αλλάζεις ένα message χωρίς να σπάσεις τους clients."
pubDate: "2026-09-30T09:00:00Z"
updatedDate: "2026-11-24"
tags:
  - grpc
  - protobuf
  - openapi
  - typescript
audience:
  - frontend
---

Ένα task board φορτώνει μία εργασία από το backend του και παίρνει πίσω JSON:

```json
{
  "id": 150,
  "title": "Read the DOM",
  "done": false
}
```

Το frontend έχει έναν τύπο `Task` γραμμένο με το χέρι, με `id`, `title` και `done`. Το template δείχνει το `task.title`. Μετά το backend μετονομάζει το `title` σε `name`. Ο τύπος της TypeScript λέει ακόμα `title`, οπότε το build περνάει. Η λίστα εργασιών δείχνει γραμμές χωρίς τίτλους. Τίποτα δεν είπε στο frontend ότι η απάντηση άλλαξε σχήμα.

Αυτό είναι το πρόβλημα που λύνουν τα αρχεία περιγραφής API:

1. Ένα αρχείο περιγράφει το API.
2. Εργαλεία παράγουν κώδικα και για τις δύο πλευρές από αυτό.
3. Μια αλλαγή στη μία πλευρά εμφανίζεται ως σφάλμα compile στην άλλη.

Σε αυτόν τον χώρο θα συναντήσεις τρία ονόματα. Η περισσότερη σύγχυση έρχεται όταν τα μπερδεύεις:

- Το **OpenAPI** περιγράφει ένα HTTP endpoint: «το `GET /tasks/{taskId}` επιστρέφει αυτό το JSON».
- Το **Protobuf** περιγράφει το σχήμα ενός κομματιού δεδομένων και πώς αυτό γίνεται συμπαγή bytes.
- Το **gRPC** περιγράφει μια συνάρτηση που μπορείς να καλέσεις σε άλλο μηχάνημα, με protobuf messages ως όρισμα και ως τιμή επιστροφής της.

Αυτό το άρθρο τα παίρνει ένα ένα, με μία μόνο κλήση: τη φόρτωση μιας εργασίας. Μετά ακολουθεί αυτή την κλήση από ένα Angular component μέχρι τον server και πίσω. Στο τέλος θα ξέρεις τι κάνει η μετονομασία του `title` με το protobuf και πώς να την κάνεις χωρίς να σπάσεις τίποτα σε κανέναν.

Θα χρειαστείς το [HTTP από το TCP ως το fetch](/dump/blog/http-from-tcp-to-fetch/) για το τι είναι ένα HTTP request και μια απάντηση JSON. Το σχήμα `Task` είναι αυτό που χρησιμοποιούν τα άρθρα με το task board, ξεκινώντας από το [HTML, το DOM και τα events](/dump/blog/html-dom-and-events/).

Οι code generators διαφέρουν στα ονόματα που παράγουν. Τα παραδείγματα σε TypeScript χρησιμοποιούν:

- Connect for Web 2.2 (`@connectrpc/connect` και `@connectrpc/connect-web`)
- κώδικα που παράγει το `protoc-gen-es` 2.16
- Angular 22.2.1

Με άλλον generator οι ιδέες ισχύουν, αλλά τα ονόματα των συναρτήσεων και των τύπων διαφέρουν.

## Περιεχόμενα {#contents}

1. [Περιγραφή ενός HTTP endpoint με OpenAPI](#describing-an-http-endpoint-with-openapi)
2. [Περιγραφή δεδομένων με protobuf](#describing-data-with-protobuf)
3. [Περιγραφή μεθόδων που καλούνται με gRPC](#describing-callable-methods-with-grpc)
4. [Τι κάνει ο generated κώδικας](#what-the-generated-code-does)
5. [Κλήση του GetTask από την Angular](#calling-gettask-from-angular)
6. [Πώς φτάνει η κλήση από τον browser στον server](#how-the-call-gets-from-the-browser-to-the-server)
7. [Τι ταξιδεύει στο δίκτυο](#what-travels-over-the-network)
8. [Αλλαγή ενός message χωρίς να σπάσουν οι clients](#changing-a-message-without-breaking-clients)
9. [Όταν το «δεν στάλθηκε» και το «άδειο» μοιάζουν ίδια](#when-not-sent-and-empty-look-the-same)
10. [Σφάλματα και deadlines](#errors-and-deadlines)
11. [Κλήσεις streaming](#streaming-calls)
12. [Επιλογή ανάμεσα σε OpenAPI και gRPC](#choosing-between-openapi-and-grpc)
13. [Λίστα ελέγχου για ανάγνωση και αλλαγή αρχείων `.proto`](#checklist-for-reading-and-editing-proto-files)
14. [Τι γίνεται με τη μετονομασία](#what-happens-to-the-rename)

## Περιγραφή ενός HTTP endpoint με OpenAPI {#describing-an-http-endpoint-with-openapi}

Το OpenAPI είναι μια μορφή για την περιγραφή ενός HTTP API σε ένα αρχείο JSON ή ένα αρχείο YAML. Το YAML είναι μια μορφή κειμένου σαν το JSON που χρησιμοποιεί εσοχές αντί για άγκιστρα. Το αρχείο λέει:

- ποια URLs υπάρχουν
- ποιες HTTP μεθόδους δέχονται
- ποιες παραμέτρους παίρνουν
- πώς μοιάζουν οι απαντήσεις

Αυτό είναι το κομμάτι ενός αρχείου OpenAPI που περιγράφει τη φόρτωση μιας εργασίας:

```yaml
paths:
  /tasks/{taskId}:
    get:
      operationId: getTask
      parameters:
        - name: taskId
          in: path
          required: true
          schema:
            type: integer
      responses:
        "200":
          description: The task
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Task"
        "404":
          description: No task with that id
```

Τι να προσέξεις:

- Το URL και η μέθοδος, `GET /tasks/{taskId}`, είναι το API. Όλα τα υπόλοιπα κρέμονται από αυτά.
- Το `{taskId}` είναι ένα path parameter. Ο client βάζει το id μέσα στο ίδιο το URL, όπως στο `/tasks/150`.
- Οι απαντήσεις παρατίθενται ανά HTTP status code: `200` με μια εργασία, ή `404`.
- Το `$ref` δείχνει σε ένα schema `Task` που ορίζεται μία φορά, πιο κάτω στο ίδιο αρχείο, ώστε να μπορούν να το ξαναχρησιμοποιήσουν και άλλα endpoints.

```yaml
components:
  schemas:
    Task:
      type: object
      required: [id, title, done]
      properties:
        id:
          type: integer
        title:
          type: string
        done:
          type: boolean
```

Το schema παραθέτει τα κλειδιά του JSON με το όνομά τους, οπότε η μετονομασία της αρχής φαίνεται εδώ. Το αρχείο του backend θα έγραφε `name` εκεί που το frontend περιμένει `title`. Ένα πλήρες αρχείο ξεκινά επίσης με μια γραμμή έκδοσης `openapi` και ένα block `info`, που παραλείπονται εδώ.

Εργαλεία διαβάζουν αυτό το αρχείο και παράγουν πράγματα από αυτό:

- σελίδες τεκμηρίωσης
- δοκιμαστικούς servers που προσομοιώνουν το API (mock servers)
- clients σε TypeScript

Ένας generated client μετατρέπει το operation σε μια συνάρτηση όπως η `getTask(taskId)`. Αυτή η συνάρτηση:

1. φτιάχνει το URL
2. στέλνει το request
3. επιστρέφει το JSON που έκανε parse, με τύπο `Task`

Αν ξαναπαράγεις τον client μετά τη μετονομασία, κάθε `task.title` στον κώδικά σου γίνεται σφάλμα compile. Αυτός είναι ο σκοπός της παραγωγής κώδικα από ένα κοινό αρχείο.

Το OpenAPI δεν απαιτεί ένα συγκεκριμένο στιλ API. Μπορεί να περιγράψει εξίσου URLs με στιλ resource, όπως το `GET /tasks/150`, που συχνά λέγεται REST, και URLs με στιλ ενέργειας, όπως το `POST /completeTask`. Σε κάθε περίπτωση, αυτό που περιγράφει είναι ένα HTTP request και η απάντησή του.

## Περιγραφή δεδομένων με protobuf {#describing-data-with-protobuf}

Τα Protocol Buffers, που συνήθως λέγονται protobuf, περιγράφουν δομημένα δεδομένα σε ένα αρχείο `.proto` και ορίζουν πώς αυτά τα δεδομένα γίνονται συμπαγή bytes. Αυτή είναι η εργασία ως **message** του protobuf, που είναι η λέξη του protobuf για έναν τύπο δεδομένων:

```proto
syntax = "proto3";

package tasks.v1;

message Task {
  int32 id = 1;
  string title = 2;
  bool done = 3;
}
```

Τι να προσέξεις:

- Το `syntax = "proto3"` διαλέγει την έκδοση της γλώσσας. Το proto3 είναι αυτό που θα βλέπεις συνήθως.
- Το `package tasks.v1` δίνει όνομα σε αυτή την ομάδα ορισμών. Το `v1` αφήνει χώρο ώστε μια μελλοντική ασύμβατη έκδοση να ζει δίπλα του ως `tasks.v2`.
- Το `message Task` έχει τρία πεδία. Το `int32` είναι ένας ακέραιος 32 bit, οπότε στην TypeScript γίνεται `number`.
- Κάθε πεδίο έχει ένα όνομα και έναν αριθμό (`= 1`, `= 2`, `= 3`). Το όνομα είναι για τους ανθρώπους και για τον generated κώδικα. Ο αριθμός είναι αυτό που πραγματικά ταξιδεύει στο δίκτυο, όπως δείχνει η ενότητα [Τι ταξιδεύει στο δίκτυο](#what-travels-over-the-network).

Ένας compiler που λέγεται `protoc` διαβάζει το αρχείο `.proto`. Ένα plugin για τη γλώσσα σου παράγει κώδικα από αυτό. Για την TypeScript παίρνεις έναν τύπο `Task` και συναρτήσεις που κάνουν **serialize** και **parse** μια εργασία. Serialize σημαίνει ότι το αντικείμενο της μνήμης γίνεται bytes για αποστολή, όπως κάνει το `JSON.stringify`. Το parse μετατρέπει τα bytes πάλι σε αντικείμενο, όπως το `JSON.parse`.

Γιατί να χρησιμοποιήσεις ένα schema και έναν compiler αντί για το `JSON.stringify`; Δύο λόγοι μετράνε στην καθημερινή δουλειά. Πρώτον, το frontend και το backend παράγουν κώδικα από το ίδιο αρχείο `.proto`. Έτσι, αν το backend μετονομάσει ένα πεδίο και ξαναπαράγεις τον κώδικα, η TypeScript σου σταματά να κάνει compile αντί να παίρνει σιωπηλά `undefined` στο runtime. Δεύτερον, τα ονόματα των πεδίων δεν στέλνονται, οπότε τα messages είναι μικρότερα και γίνονται parse πιο γρήγορα. Αυτό μετράει κυρίως ανάμεσα σε backend services που ανταλλάσσουν εκατομμύρια messages, και πολύ λιγότερο σε μια σελίδα που κάνει λίγες κλήσεις.

Μόνο του, το protobuf περιγράφει μόνο δεδομένα. Μπορείς να αποθηκεύεις protobuf messages σε αρχεία ή να τα στέλνεις μέσα από ένα message queue χωρίς καθόλου gRPC. Πάντως θα τα συναντάς πιο συχνά στο gRPC.

## Περιγραφή μεθόδων που καλούνται με gRPC {#describing-callable-methods-with-grpc}

Το gRPC είναι ένα framework για **remote procedure calls**, ή RPC. Ο κώδικάς σου καλεί μια συνάρτηση, και αυτή η συνάρτηση στην πραγματικότητα τρέχει σε άλλο μηχάνημα. Στον κώδικά σου μοιάζει με μια συνηθισμένη κλήση συνάρτησης. Το όρισμα όμως ταξιδεύει στο δίκτυο, και το αποτέλεσμα γυρίζει με τον ίδιο τρόπο.

Περιγράφεις αυτές τις συναρτήσεις στο ίδιο αρχείο `.proto`, με ένα block `service`. Κατά σύμβαση το αρχείο βρίσκεται σε έναν φάκελο που ταιριάζει με το package του, οπότε αυτό εδώ είναι το `tasks/v1/tasks.proto`. Αυτό είναι το πλήρες αρχείο που χρησιμοποιεί το υπόλοιπο άρθρο:

```proto
syntax = "proto3";

package tasks.v1;

service TaskService {
  rpc GetTask(GetTaskRequest) returns (GetTaskResponse);
}

message GetTaskRequest {
  int32 task_id = 1;
}

message GetTaskResponse {
  Task task = 1;
}

message Task {
  int32 id = 1;
  string title = 2;
  bool done = 3;
}
```

Τι να προσέξεις:

- Το `service TaskService` ομαδοποιεί σχετικές μεθόδους. Το `rpc GetTask(...) returns (...)` δηλώνει μία μέθοδο. Παίρνει ένα `GetTaskRequest` και επιστρέφει ένα `GetTaskResponse`.
- Κάθε μέθοδος παίρνει ακριβώς ένα message και επιστρέφει ακριβώς ένα message. Ακόμα και ένα μόνο id μπαίνει μέσα σε ένα `GetTaskRequest`. Αυτό αφήνει χώρο για να προστεθούν πεδία αργότερα χωρίς να αλλάξει η μέθοδος.
- Το `GetTaskResponse` περιέχει ένα ολόκληρο `Task`. Τα messages μπορούν να περιέχουν άλλα messages.

Σύγκρινέ το με το OpenAPI. Και τα δύο καταλήγουν να καλείς κάτι σαν `getTask(150)`. Η διαφορά είναι από πού ξεκινούν. Στο OpenAPI, αυτό που περιγράφει το αρχείο είναι το HTTP endpoint `GET /tasks/{taskId}`. Το `getTask` είναι το βολικό όνομα της συνάρτησης που το καλεί. Στο gRPC, το αρχείο ορίζει τη μέθοδο `TaskService.GetTask`. Ο generated client αναλαμβάνει να στείλει την κλήση μέσω HTTP.

## Τι κάνει ο generated κώδικας {#what-the-generated-code-does}

Από το `tasks.proto`, ένας code generator παράγει:

- τους τύπους των messages:
  - `Task`
  - `GetTaskRequest`
  - `GetTaskResponse`
- μια περιγραφή του `TaskService`

Μια βιβλιοθήκη client μετατρέπει αυτή την περιγραφή σε ένα αντικείμενο με μια μέθοδο `getTask`. Μια βιβλιοθήκη server χρησιμοποιεί την ίδια περιγραφή για να καταχωρήσει τη δική σου υλοποίηση του `GetTask`.

```mermaid
flowchart LR
  Proto["tasks.proto"] --> Types["Τύποι των messages"]
  Proto --> Client["Client με getTask()"]
  Proto --> Server["Θέση στον server για το GetTask"]
  Client -->|bytes του request| Handler["Ο κώδικας του server σου"]
  Handler -->|bytes της απάντησης| Client
```

Τα generated αρχεία είναι συνηθισμένη TypeScript που έγραψε ένα εργαλείο για σένα. Η δουλειά τους είναι η μετάφραση ανάμεσα στα αντικείμενα με τα οποία δουλεύεις και στα bytes που ταξιδεύουν στο δίκτυο. Ξαναφτιάχνονται από το αρχείο `.proto` κάθε φορά που αλλάζει, οπότε μια αλλαγή με το χέρι χάνεται στο επόμενο τρέξιμο. Η ροή δουλειάς είναι πάντα ίδια:

1. Άλλαξε το αρχείο `.proto`.
2. Τρέξε τον generator.
3. Ενημέρωσε τον κώδικα που καλεί ή υλοποιεί τις generated συναρτήσεις.

Αν ο generated κώδικας φαίνεται λάθος, κοίτα το αρχείο `.proto` και τις ρυθμίσεις του generator, όχι το generated αρχείο.

Όταν ο κώδικάς σου καλεί το `getTask`, ο generated client:

1. φτιάχνει ένα `GetTaskRequest` από το απλό αντικείμενο που περνάς·
2. το κάνει serialize·
3. το στέλνει στον server πάνω από HTTP·
4. κάνει parse τα bytes της απάντησης σε ένα `GetTaskResponse`·
5. κάνει resolve το promise του με αυτό το αντικείμενο, ή το κάνει reject με ένα σφάλμα που κουβαλά ένα gRPC status code, όπως καλύπτει η ενότητα [Σφάλματα και deadlines](#errors-and-deadlines).

Ο server κάνει το αντίστροφο:

1. κάνει parse το request·
2. καλεί τη συνάρτησή σου με ένα `GetTaskRequest` με τύπο·
3. κάνει serialize το `GetTaskResponse` που επιστρέφει η συνάρτησή σου.

## Κλήση του GetTask από την Angular {#calling-gettask-from-angular}

Με το Connect, ο generator γράφει τους τύπους και την περιγραφή του service στο `gen/tasks/v1/tasks_pb.ts`. Δημιουργείς τον client μία φορά, σε δικό του αρχείο:

```ts
// task-client.ts
import { createClient } from "@connectrpc/connect";
import { createGrpcWebTransport } from "@connectrpc/connect-web";
import { TaskService } from "./gen/tasks/v1/tasks_pb";

const transport = createGrpcWebTransport({
  baseUrl: "https://api.example.test",
});

export const taskClient = createClient(TaskService, transport);
```

Τι να προσέξεις:

- Το `TaskService` είναι generated. Περιγράφει τις μεθόδους του service και τους τύπους των messages τους.
- Το **transport** αποφασίζει ποιο πρωτόκολλο μιλά ο client πάνω από HTTP. Αυτό εδώ μιλά gRPC-Web, που το εξηγεί η επόμενη ενότητα.
- Το `createClient` συνδυάζει τα δύο σε ένα αντικείμενο με μία μέθοδο για κάθε γραμμή `rpc`: `taskClient.getTask(...)`.

Ένα page component μετά διαβάζει το id της εργασίας από το URL και καλεί τον client:

```ts
// task-detail.ts
import { Component, inject, signal } from "@angular/core";
import { ActivatedRoute } from "@angular/router";
import type { Task } from "./gen/tasks/v1/tasks_pb";
import { taskClient } from "./task-client";

@Component({
  selector: "app-task-detail",
  template: `
    @if (task(); as task) {
      <h1>{{ task.title }}</h1>
      @if (task.done) {
        <p>Done</p>
      }
    } @else {
      <p>Loading…</p>
    }
  `,
})
export class TaskDetail {
  private readonly route = inject(ActivatedRoute);

  protected readonly task = signal<Task | undefined>(undefined);

  constructor() {
    void this.load();
  }

  private async load() {
    const taskId = Number(this.route.snapshot.paramMap.get("taskId"));
    const response = await taskClient.getTask({ taskId });
    this.task.set(response.task);
  }
}
```

Τι να προσέξεις:

- Το `getTask` παίρνει ένα απλό αντικείμενο. Το `task_id` του αρχείου `.proto` γίνεται εδώ `taskId`, επειδή ο generator μετατρέπει τα ονόματα πεδίων από snake_case σε camelCase. Το snake_case ενώνει τις λέξεις με κάτω παύλες. Το camelCase, που χρησιμοποιεί συνήθως ο κώδικας TypeScript, ξεκινά κάθε επόμενη λέξη με κεφαλαίο γράμμα.
- Το route σου δίνει το id ως κείμενο από το URL, οπότε το `Number(...)` το μετατρέπει ώστε να ταιριάζει με το πεδίο `int32`.
- Το `response.task` έχει τύπο `Task | undefined`. Ένα πεδίο που κρατά ένα message μπορεί να λείπει, οπότε ο generated τύπος το επιτρέπει.
- Η κλήση επιστρέφει ένα promise, οπότε το component αποθηκεύει το αποτέλεσμα σε ένα signal και το template διαβάζει το signal.

Το component καλεί το `getTask`, όχι το `fetch("/tasks/150")`. Δεν υπάρχει URL να φτιάξεις ούτε JSON να κάνεις parse με το χέρι. Το export του client ως σταθεράς κρατά το παράδειγμα σύντομο. Σε μια εφαρμογή με tests, συνήθως θα τον έδινες μέσω του [dependency injection](/dump/blog/angular-dependency-injection/) της Angular, ώστε ένα test να μπορεί να βάλει στη θέση του έναν ψεύτικο.

Αν ο server χρησιμοποιεί κι αυτός TypeScript με Connect, η μέθοδος υλοποιείται έτσι:

```ts
// task-routes.ts
import { Code, ConnectError, type ConnectRouter } from "@connectrpc/connect";
import { TaskService } from "./gen/tasks/v1/tasks_pb";
import { findTask } from "./task-store";

export default function routes(router: ConnectRouter) {
  router.service(TaskService, {
    async getTask(request) {
      const task = await findTask(request.taskId);

      if (!task) {
        throw new ConnectError("task not found", Code.NotFound);
      }

      return { task };
    },
  });
}
```

Ο server παίρνει ένα `GetTaskRequest` με τύπο και πρέπει να επιστρέψει κάτι που ταιριάζει στο `GetTaskResponse`. Αν επιστρέψεις τιμή λάθος τύπου, όπως έναν αριθμό για το `title`, ο κώδικας του server δεν κάνει compile. Ο server μετατρέπει το `ConnectError` που πετιέται στο status της κλήσης. Ο client λαμβάνει αυτό το status. Η ενότητα [Σφάλματα και deadlines](#errors-and-deadlines) δείχνει πώς να το χειριστείς.

## Πώς φτάνει η κλήση από τον browser στον server {#how-the-call-gets-from-the-browser-to-the-server}

Το συνηθισμένο gRPC τρέχει πάνω από HTTP/2, την έκδοση του HTTP που μπορεί να μεταφέρει πολλά requests και απαντήσεις ταυτόχρονα πάνω από μία σύνδεση. Το gRPC βασίζεται σε δύο πράγματα που οι browsers δεν δίνουν στη JavaScript. Πρώτον, το gRPC στέλνει το τελικό status κάθε κλήσης, είτε `OK` είτε έναν κωδικό σφάλματος, σε **trailers**: headers που φτάνουν μετά το σώμα της απάντησης αντί για πριν από αυτό. Το `fetch` σου δίνει τα headers της απάντησης και το σώμα, αλλά κανέναν τρόπο να διαβάσεις τα trailers. Δεύτερον, το gRPC χρειάζεται λεπτό έλεγχο στο πώς το HTTP/2 στέλνει δεδομένα και προς τις δύο κατευθύνσεις. Κανένα API του browser δεν δίνει αυτόν τον έλεγχο. Άρα μια σελίδα δεν μπορεί να μιλήσει απευθείας gRPC. Τα frontend projects χρησιμοποιούν αντί γι' αυτό ένα από τα παρακάτω:

| Επιλογή          | Πώς δουλεύει                                                                                      | Τι χρειάζεται το backend                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| gRPC-Web         | Μια παραλλαγή του gRPC που μεταφέρει το status μέσα στο σώμα της απάντησης, όπου το `fetch` μπορεί να το διαβάσει. | Έναν proxy όπως ο Envoy: έναν server στη μέση που μεταφράζει κάθε request gRPC-Web σε gRPC. Οι servers που μιλούν οι ίδιοι gRPC-Web, όπως οι servers του Connect, δεν χρειάζονται proxy. |
| Πρωτόκολλο Connect | Ένα πρωτόκολλο από το project Connect. Μια κλήση με ένα request και μία απάντηση είναι ένα απλό HTTP `POST` με σώμα JSON ή binary. | Έναν server που υλοποιεί το πρωτόκολλο Connect. Οι servers του Connect μιλούν επίσης gRPC και gRPC-Web.                           |
| JSON gateway     | Το backend εκθέτει συνηθισμένα JSON endpoints και τα μεταφράζει εσωτερικά σε κλήσεις gRPC.        | Ένα gateway μπροστά από τα gRPC services. Το frontend βλέπει ένα κανονικό JSON API, που συχνά περιγράφεται με OpenAPI.            |

Η αλλαγή ανάμεσα στις δύο πρώτες σημαίνει μόνο ότι βάζεις το `createConnectTransport` στη θέση του `createGrpcWebTransport` στο `task-client.ts`. Το component καλεί ακόμα το `taskClient.getTask`. Ένα JSON gateway δουλεύει διαφορετικά. Εκθέτει συνηθισμένα URLs όπως το `GET /tasks/150`, που ένας client του Connect δεν καλεί. Οπότε το frontend χρησιμοποιεί αντί γι' αυτό έναν HTTP client, όπως το `HttpClient` της Angular ή έναν client που παράγεται από OpenAPI. Για να μείνει αμετάβλητη η κλήση `getTask` του component, θα χρειαζόσουν έναν adapter: ένα μικρό κομμάτι κώδικα που προσφέρει την ίδια μέθοδο και κάνει από κάτω την κλήση HTTP.

Τρία πρακτικά όρια προκύπτουν από το ότι τρέχεις σε browser:

- **Streaming:** οι browsers δεν υποστηρίζουν με συνέπεια την αποστολή του σώματος ενός request ως stream. Έτσι το gRPC-Web και το Connect σε browser υποστηρίζουν μόνο κλήσεις που στέλνουν ένα request: τις unary κλήσεις, με μία απάντηση, και τις κλήσεις server streaming, όπου ο server στέλνει μια σειρά από απαντήσεις. Η ενότητα [Κλήσεις streaming](#streaming-calls) εξηγεί αυτά τα σχήματα.
- **CORS:** αν το API βρίσκεται σε διαφορετικό origin από τη σελίδα, ο browser δεν αφήνει τη σελίδα να διαβάσει την απάντηση, εκτός αν το επιτρέπει ο server. Το origin είναι διαφορετικό όταν διαφέρει οποιοδήποτε από αυτά:
  - το scheme
  - ο host
  - η θύρα

  Ο κανόνας για την ανάγνωση απαντήσεων από άλλο origin λέγεται CORS. Ο server ή ο proxy πρέπει να επιτρέπει τα επιπλέον headers που στέλνει το gRPC-Web ή το Connect.
- **DevTools:** το transport του gRPC-Web στέλνει binary σώματα, που το panel Network τα δείχνει ως bytes που δεν διαβάζονται. Το transport του πρωτοκόλλου Connect στέλνει JSON από προεπιλογή, οπότε μπορείς να διαβάσεις αυτά τα requests απευθείας στο Network.

## Τι ταξιδεύει στο δίκτυο {#what-travels-over-the-network}

Αυτή είναι η ίδια εργασία, `{ id: 150, title: "Read the DOM", done: false }`, και στις δύο μορφές. Ως κείμενο JSON είναι 46 bytes:

```json
{"id":150,"title":"Read the DOM","done":false}
```

Ως protobuf είναι 17 bytes. Τα raw bytes γράφονται συνήθως στο δεκαεξαδικό, με βάση το 16, με δύο ψηφία ανά byte, χρησιμοποιώντας `0`–`9` και μετά `a`–`f`. Άρα:

- το `08` είναι 8
- το `0c` είναι 12
- το `96` είναι 150

Αυτά είναι τα 17 bytes:

```text
08 96 01 12 0c 52 65 61 64 20 74 68 65 20 44 4f 4d
```

| Bytes                                  | Σημασία                                                  |
| -------------------------------------- | -------------------------------------------------------- |
| `08`                                   | Tag για το πεδίο 1 (`id`). Η τιμή του είναι varint.      |
| `96 01`                                | Ο αριθμός 150, γραμμένος ως varint.                      |
| `12`                                   | Tag για το πεδίο 2 (`title`). Ακολουθεί το μήκος της τιμής. |
| `0c`                                   | Το μήκος: τα επόμενα 12 bytes είναι η τιμή.              |
| `52 65 61 64 20 74 68 65 20 44 4f 4d`  | Το κείμενο `Read the DOM`, ένα byte ανά χαρακτήρα.       |

Ένα **varint** είναι ο τρόπος που χρησιμοποιεί το protobuf για να γράψει έναν ακέραιο μόνο με όσα bytes χρειάζονται. Οι μικροί αριθμοί πιάνουν ένα byte, και οι μεγαλύτεροι πιάνουν περισσότερα.

Τι να προσέξεις:

- Ούτε το `id` ούτε το `title` εμφανίζονται ως κείμενο. Τα bytes λένε μόνο «πεδίο 1» και «πεδίο 2». Ο παραλήπτης χρειάζεται το ίδιο αρχείο `.proto` για να ξέρει ότι το πεδίο 2 είναι το `title`.
- Το `done` δεν υπάρχει καθόλου. Είναι `false`, η προεπιλογή για ένα `bool`. Το proto3 δεν στέλνει ένα απλό πεδίο που κρατά την προεπιλεγμένη του τιμή. Ο παραλήπτης βάζει `false` στο πεδίο που λείπει. Η ενότητα [Όταν το «δεν στάλθηκε» και το «άδειο» μοιάζουν ίδια](#when-not-sent-and-empty-look-the-same) επιστρέφει σε αυτό.
- Όταν ένας παραλήπτης συναντά έναν αριθμό πεδίου που δεν ξέρει, παραλείπει αυτό το πεδίο. Αυτό επιτρέπει σε έναν νεότερο server να προσθέτει πεδία χωρίς να σπάει τους παλιότερους clients.

Επειδή οι αριθμοί κουβαλούν τη σημασία, ένας αριθμός πεδίου δεν μπορεί ποτέ να αλλάξει σημασία. Αν μια επόμενη έκδοση του `tasks.proto` χρησιμοποιούσε το `2` για κάτι άλλο, κάθε παλιός client θα διάβαζε αυτό το κάτι άλλο ως τίτλο.

### Προαιρετικά: αποκωδικοποίηση των πρώτων τριών bytes με το χέρι {#optional-decoding-the-first-three-bytes-by-hand}

Δεν το χρειάζεσαι για να χρησιμοποιήσεις το gRPC, αλλά δείχνει ακριβώς πού καταλήγουν οι αριθμοί των πεδίων.

Κάθε πεδίο ξεκινά με ένα tag που απαντά σε δύο ερωτήσεις: ποιο πεδίο είναι αυτό, και πώς πρέπει να διαβαστούν τα επόμενα bytes; Η δεύτερη απάντηση λέγεται **wire type**. Το wire type `0` σημαίνει «ακολουθεί ένα varint». Το wire type `2` σημαίνει «ακολουθεί ένα μήκος, και μετά τόσα bytes». Το protobuf βάζει και τις δύο απαντήσεις σε έναν αριθμό:

```text
tag = (field_number << 3) | wire_type
```

Το `<< 3` μετακινεί τα bits του αριθμού πεδίου τρεις θέσεις προς τα αριστερά, που είναι το ίδιο με πολλαπλασιασμό επί 8. Η μετακίνηση αφήνει άδεια τα τρία χαμηλότερα bits. Το `|` (bitwise OR) μετά βάζει το wire type σε αυτά τα τρία bits. Για το `id`, που είναι το πεδίο 1 και ένα `int32`:

| Βήμα         | Τιμή                                       | Γιατί                                                         |
| ------------ | ------------------------------------------ | ------------------------------------------------------------- |
| αριθμός πεδίου | `1`, δυαδικό `00000001`                  | `id = 1` στο αρχείο `.proto`.                                 |
| μετακίνηση 3 αριστερά | `1 << 3`, δυαδικό `00001000`      | Κάνει χώρο για τα τρία bits του wire type στο τέλος.          |
| wire type    | `0`, δυαδικό `000`                         | Οι τιμές `int32` γράφονται ως varints.                        |
| bitwise OR   | `00001000 \| 00000000` δίνει `00001000`    | Βάζει το wire type στα τρία χαμηλότερα bits.                  |
| byte του tag | δυαδικό `00001000`, δεκαδικό 8, δεκαεξαδικό `08` | Μικρά tags σαν αυτό χωρούν σε ένα byte.                 |

Για το `title`, το πεδίο 2 με wire type 2, τα ίδια βήματα δίνουν 2 × 8 + 2 = 18, που είναι `12` στο δεκαεξαδικό.

Ο παραλήπτης κάνει αυτή τη διαδικασία ανάποδα:

- Τα τρία χαμηλότερα bits του `08` δίνουν wire type `0`.
- Τα υπόλοιπα bits δίνουν αριθμό πεδίου `1`.
- Το αρχείο `.proto` λέει ότι το πεδίο `1` είναι το `id`.

Μετά έρχεται το varint `96 01`. Κάθε byte κουβαλά 7 bits του αριθμού. Το πάνω bit του λέει αν ακολουθεί άλλο byte:

- Το `0x96` είναι δυαδικό `1001 0110`. Το πάνω bit είναι `1`, οπότε ακολουθούν κι άλλα bytes. Τα 7 χαμηλά bits, `001 0110`, κάνουν 22.
- Το `0x01` είναι δυαδικό `0000 0001`. Το πάνω bit είναι `0`, οπότε αυτό είναι το τελευταίο byte. Είναι η δεύτερη ομάδα των 7 bits, οπότε η τιμή του 1 μετράει ως 1 × 128.
- 22 + 128 = 150.

## Αλλαγή ενός message χωρίς να σπάσουν οι clients {#changing-a-message-without-breaking-clients}

Κατά τη διάρκεια ενός deploy, παλιές και νέες εκδόσεις τρέχουν δίπλα δίπλα. Ο νέος server μπορεί να είναι ήδη live ενώ κάποιος έχει ακόμα ανοιχτό σε μια καρτέλα το παλιό frontend, ή το ανάποδο. Άρα κάθε αλλαγή στο `tasks.proto` πρέπει να δουλεύει και προς τις δύο κατευθύνσεις.

Η προσθήκη ενός πεδίου είναι συνήθως ασφαλής:

```proto
message Task {
  int32 id = 1;
  string title = 2;
  bool done = 3;
  optional string notes = 4;
}
```

Ένας παλιός client που διαβάζει binary protobuf λαμβάνει το πεδίο 4. Δεν ξέρει το πεδίο, οπότε το παραλείπει. Ο JSON reader του Connect παραλείπει με τον ίδιο τρόπο τα άγνωστα κλειδιά. Ο τυπικός JSON parser του protobuf είναι πιο αυστηρός. Από προεπιλογή απορρίπτει ένα message με κλειδί που δεν ξέρει. Αν κάποιοι clients διαβάζουν JSON με αυτόν τον τρόπο, δώσε τους το ενημερωμένο αρχείο `.proto` πριν ο server αρχίσει να στέλνει το νέο πεδίο. Ένας νέος client που μιλά με έναν παλιό server δεν λαμβάνει ποτέ το πεδίο. Επειδή το πεδίο είναι σημαδεμένο ως `optional`, ο generated τύπος είναι `notes?: string`, οπότε ο client μπορεί να δει ότι λείπει.

Η επαναχρησιμοποίηση ενός αριθμού δεν είναι ασφαλής:

```proto
message Task {
  int32 id = 1;
  // BAD if field 2 used to be title.
  // Old clients will show the assignee as the task's title.
  string assignee = 2;
  bool done = 3;
}
```

Όταν διαγράφεις ένα πεδίο, κάνε reserve τον αριθμό και το όνομά του:

```proto
message Task {
  int32 id = 1;
  bool done = 3;

  reserved 2;
  reserved "title";
}
```

Το `reserved` κάνει το `protoc` να απορρίπτει κάθε μεταγενέστερο πεδίο που χρησιμοποιεί τον αριθμό 2 ή το όνομα `title`. Το όνομα μετράει επειδή το protobuf έχει και μια μορφή JSON που χρησιμοποιεί τα ονόματα των πεδίων. Το transport του Connect στέλνει αυτό το JSON από προεπιλογή.

| Κανόνας                                     | Γιατί μετράει                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Μην ξαναχρησιμοποιείς ποτέ αριθμούς πεδίων. | Τα παλιά δεδομένα και οι παλιοί clients διαβάζουν τη νέα τιμή ως το παλιό πεδίο.            |
| Μην αλλάζεις τι σημαίνει ένα πεδίο.         | Ο ίδιος αριθμός σημαίνει πλέον κάτι άλλο. Το σφάλμα μπορεί να περάσει απαρατήρητο.          |
| Κάνε reserve τους αριθμούς των πεδίων που διαγράφεις. | Το `protoc` εμποδίζει τότε οποιονδήποτε να τους ξαναχρησιμοποιήσει κατά λάθος.    |
| Κάνε reserve τα ονόματα των πεδίων που διαγράφεις. | Η μορφή JSON του protobuf χρησιμοποιεί ονόματα, οπότε ένα παλιό όνομα που επιστρέφει σημαίνει το παλιό πράγμα. |
| Πρόσθεσε νέα δεδομένα ως νέα πεδία.         | Οι binary clients τα παραλείπουν, και με το `optional` οι νέοι clients καταλαβαίνουν πότε λείπουν. |
| Ονόμασε τη μηδενική τιμή ενός enum `UNSPECIFIED`. | Ένα πεδίο enum που λείπει διαβάζεται ως η μηδενική του τιμή, οπότε το μηδέν δεν πρέπει να σημαίνει πραγματική κατάσταση. |

Ένα **enum** στην τελευταία γραμμή είναι μια σταθερή λίστα από τιμές με όνομα, όπως `TASK_PRIORITY_UNSPECIFIED = 0; TASK_PRIORITY_HIGH = 1;`. Το proto3 απαιτεί η πρώτη να είναι `0`.

## Όταν το «δεν στάλθηκε» και το «άδειο» μοιάζουν ίδια {#when-not-sent-and-empty-look-the-same}

Στο JSON, το `{}` και το `{"done": false}` είναι διαφορετικά. Στο proto3, ένα απλό πεδίο δεν μπορεί να τα ξεχωρίσει. Όπως έδειξε η ενότητα [Τι ταξιδεύει στο δίκτυο](#what-travels-over-the-network), ένα απλό πεδίο που κρατά την προεπιλεγμένη του τιμή δεν στέλνεται. Έτσι ο παραλήπτης δεν μπορεί να ξέρει αν ο αποστολέας το όρισε.

Αυτό μετράει σε μια ενημέρωση που αλλάζει μόνο κάποια πεδία. Το task board μπορεί, για παράδειγμα, να μετονομάσει μια εργασία:

```proto
message UpdateTaskRequest {
  int32 task_id = 1;
  string title = 2;
  bool done = 3;
}
```

Το dialog μετονομασίας στέλνει `{ taskId: 150, title: "Read the DOM again" }`. Παραλείπει το `done`, επειδή ο χρήστης δεν άγγιξε το checkbox. Ο server λαμβάνει το `done` ως `false`, που μοιάζει ακριβώς με «σημείωσε αυτή την εργασία ως μη ολοκληρωμένη». Έτσι μια τελειωμένη εργασία ανοίγει ξανά.

Για να το διορθώσεις, σημάδεψε τα πεδία ως `optional`:

```proto
message UpdateTaskRequest {
  int32 task_id = 1;
  optional string title = 2;
  optional bool done = 3;
}
```

Ο generated τύπος της TypeScript έχει τώρα `title?: string` και `done?: boolean`. Ένα πεδίο που παραλείπει ο client φτάνει ως `undefined` αντί για `""` ή `false`. Ο server μπορεί να ενημερώσει μόνο τα πεδία που στάλθηκαν πραγματικά.

Αυτό σου δίνει ένα απλό πεδίο του proto3 όταν δεν στάλθηκε τίποτα:

| Τύπος                    | Τιμή όταν δεν στάλθηκε | Τι να προσέχεις                                                  |
| ------------------------ | ------------------- | ------------------------------------------------------------------ |
| `string`                 | `""`                | Δεν ξεχωρίζει το «δεν στάλθηκε» από ένα άδειο string, εκτός αν είναι `optional`. |
| `int32` και άλλοι αριθμοί | `0`                | Δεν ξεχωρίζει το «δεν στάλθηκε» από το μηδέν, εκτός αν είναι `optional`. |
| `bool`                   | `false`             | Δεν ξεχωρίζει το «δεν στάλθηκε» από το `false`, εκτός αν είναι `optional`. |
| enum                     | η μηδενική τιμή     | Γι' αυτό η μηδενική τιμή πρέπει να σημαίνει «δεν έχει οριστεί».         |
| message                  | `undefined`         | Τα πεδία τύπου message καταγράφουν πάντα αν στάλθηκαν.             |
| `repeated` (λίστα)       | `[]`                | Δεν υπάρχει τρόπος να ξεχωρίσεις το «δεν στάλθηκε» από μια άδεια λίστα. |

Τα μεγαλύτερα APIs στέλνουν μερικές φορές ένα field mask, δηλαδή μια λίστα με τα ονόματα των πεδίων που πρέπει να ενημερωθούν. Για λίγα πεδία, το `optional` είναι η μικρότερη διόρθωση.

## Σφάλματα και deadlines {#errors-and-deadlines}

Κάθε κλήση gRPC τελειώνει με ένα status: `OK` για επιτυχία, ή έναν από ένα σταθερό σύνολο κωδικών σφάλματος. Με το Connect, μια κλήση που αποτυγχάνει κάνει reject το promise της με ένα `ConnectError`. Η ιδιότητα `code` του σφάλματος κρατά το status. Αυτή είναι ξανά η μέθοδος `load` του component, που τώρα χειρίζεται μια εργασία που λείπει και έναν αργό server:

```ts
// task-detail.ts (load method)
private async load() {
  const taskId = Number(this.route.snapshot.paramMap.get("taskId"));

  try {
    const response = await taskClient.getTask({ taskId }, { timeoutMs: 5000 });
    this.task.set(response.task);
  } catch (error) {
    if (error instanceof ConnectError && error.code === Code.NotFound) {
      this.notFound.set(true);
      return;
    }

    throw error;
  }
}
```

Τι να προσέξεις:

- Το `Code.NotFound` είναι το status που όρισε ο κώδικας του server με το `throw new ConnectError("task not found", Code.NotFound)`.
- Το `notFound` είναι ένα δεύτερο signal, `signal(false)`, που το template μπορεί να ελέγξει για να δείξει ένα μήνυμα «task not found». Τα `Code` και `ConnectError` γίνονται import από το `@connectrpc/connect`.
- Το `{ timeoutMs: 5000 }` ορίζει ένα **deadline**. Αν η απάντηση δεν έχει φτάσει μετά από 5 δευτερόλεπτα, η κλήση σταματά και κάνει reject με `Code.DeadlineExceeded`. Χωρίς deadline, ένας server που έχει κολλήσει αφήνει τη σελίδα να δείχνει «Loading…» για όσο μένει ανοιχτή η σύνδεση. Το timeout ταξιδεύει επίσης στον server, ώστε αυτός να μπορεί να σταματήσει να δουλεύει σε μια κλήση που δεν την περιμένει πια κανείς.
- Κάθε άλλο σφάλμα πετιέται ξανά, ώστε να μη χάνεται σιωπηλά.

Οι κωδικοί που θα βλέπεις πιο συχνά, με το HTTP status που είναι πιο κοντά στη σημασία τους:

| Κωδικός gRPC          | Πότε τον χρησιμοποιεί ο server                                   | Πιο κοντινό HTTP status |
| --------------------- | ---------------------------------------------------------------- | ------------------- |
| `INVALID_ARGUMENT`    | Το request είναι λάθος σε όποια κατάσταση κι αν είναι το σύστημα. | `400`               |
| `NOT_FOUND`           | Αυτό που ζητήθηκε δεν υπάρχει, ή αυτός που καλεί δεν μπορεί να το δει. | `404`         |
| `PERMISSION_DENIED`   | Ο server ξέρει ποιος καλεί, αλλά δεν του επιτρέπεται.            | `403`               |
| `UNAUTHENTICATED`     | Αυτός που καλεί δεν έχει έγκυρα credentials.                     | `401`               |
| `FAILED_PRECONDITION` | Το σύστημα πρέπει πρώτα να βρεθεί σε άλλη κατάσταση.             | `400` ή `409`       |
| `UNAVAILABLE`         | Το service είναι προς το παρόν εκτός λειτουργίας· μια νέα προσπάθεια μπορεί να πετύχει. | `503` |
| `DEADLINE_EXCEEDED`   | Η κλήση κράτησε περισσότερο απ' όσο ήθελε να περιμένει ο client. | `504`               |
| `INTERNAL`            | Κάτι που υπέθετε ο server αποδείχτηκε λάθος.                     | `500`               |

Στην TypeScript τα ονόματα είναι μέλη του `Code` σε camelCase, όπως `Code.NotFound` και `Code.Unavailable`.

Εκτός από messages, μια κλήση μπορεί να κουβαλά **metadata**: ζεύγη κλειδιού και τιμής που στέλνονται σαν HTTP headers, συχνά για ένα auth token. Ο server μπορεί να στείλει πίσω metadata πριν από την απάντηση, ως headers, και μετά από αυτήν, ως trailers.

## Κλήσεις streaming {#streaming-calls}

Κάθε κλήση μέχρι εδώ είναι **unary**: ένα request, μία απάντηση. Ένα αρχείο `.proto` μπορεί επίσης να σημαδέψει το request, την απάντηση ή και τα δύο με `stream`, που σημαίνει ότι εκείνη η πλευρά στέλνει μια σειρά από messages αντί για ένα:

| Σχήμα                   | Παράδειγμα                                                       | Τι γίνεται                                           | Από browser |
| ----------------------- | ---------------------------------------------------------------- | ---------------------------------------------------- | -------------- |
| Unary                   | `rpc GetTask(GetTaskRequest) returns (GetTaskResponse);`         | Ένα request, μία απάντηση.                           | Ναι            |
| Server streaming        | `rpc WatchTasks(WatchTasksRequest) returns (stream TaskEvent);`  | Ένα request, και μετά ο server στέλνει ενημερώσεις στο πέρασμα του χρόνου. | Ναι |
| Client streaming        | `rpc ImportTasks(stream Task) returns (ImportTasksResponse);`    | Ο client στέλνει πολλά messages, ο server απαντά μία φορά. | Όχι      |
| Bidirectional streaming | `rpc SyncTasks(stream TaskChange) returns (stream TaskChange);`  | Και οι δύο πλευρές στέλνουν messages όποτε θέλουν.   | Όχι            |

Με το Connect, μια μέθοδος server streaming επιστρέφει κάτι που διαβάζεις με `for await (const event of taskClient.watchTasks({}))`, ένα message σε κάθε επανάληψη.

Τα περισσότερα APIs έχουν κυρίως unary κλήσεις, οπότε μάθε πρώτα καλά τις unary κλήσεις:

- το request
- την απάντηση
- τα σφάλματα
- τα deadlines
- τον generated client
- τον κώδικα του server

Το streaming μπορεί να περιμένει μέχρι ένα αρχείο `.proto` με το οποίο δουλεύεις να χρησιμοποιεί πραγματικά `stream`.

## Επιλογή ανάμεσα σε OpenAPI και gRPC {#choosing-between-openapi-and-grpc}

| Ερώτηση                            | OpenAPI                                                         | gRPC με protobuf                                                                    |
| ---------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Τι περιγράφει το αρχείο;           | HTTP requests: URLs, μεθόδους, παραμέτρους, σώματα, status codes. | Services, μεθόδους, και τα messages που παίρνουν και επιστρέφουν.                  |
| Τι ταξιδεύει συνήθως στο δίκτυο;   | Κείμενο JSON.                                                   | Binary protobuf. Η μορφή JSON του protobuf είναι δυνατή σε κάποιες ρυθμίσεις.       |
| Τι κάνει ο generated client;       | Φτιάχνει HTTP requests και κάνει parse απαντήσεις JSON.         | Κάνει serialize messages, μιλά το πρωτόκολλο RPC, και μετατρέπει τα status σε σφάλματα. |
| Πώς αναφέρονται τα σφάλματα;       | Με HTTP status codes και σώματα απαντήσεων.                     | Με gRPC status codes, ένα μήνυμα, και προαιρετικές λεπτομέρειες.                    |
| Τι σπάει τη συμβατότητα;           | Η αλλαγή URLs, μεθόδων, ονομάτων κλειδιών JSON, ή υποχρεωτικών πεδίων. | Η αλλαγή αριθμών ή τύπων πεδίων, ή η επαναχρησιμοποίηση αριθμών. Τα ονόματα μετράνε για τη μορφή JSON. |
| Το καλεί απευθείας ένας browser;   | Ναι, με `fetch` ή `HttpClient`.                                 | Όχι. Χρειάζεται gRPC-Web, το πρωτόκολλο Connect, ή ένα JSON gateway.                |
| Μπορείς να το δοκιμάσεις με το χέρι; | Ναι, με curl, Postman, ή το panel Network του browser.        | Κυρίως μέσα από generated clients ή εργαλεία ειδικά για gRPC.                       |
| Έχει ενσωματωμένο streaming;       | Όχι στην ίδια την περιγραφή· το streaming χρησιμοποιεί ξεχωριστές δυνατότητες του browser, όπως τα Server-Sent Events ή τα WebSockets. | Ναι: unary και τρία σχήματα streaming.                  |
| Πού ταιριάζει καλύτερα;            | Σε δημόσια APIs και σε APIs σχεδιασμένα για browsers, όταν τα καλούν πολλοί clients που δεν γνωρίζεις. | Σε κλήσεις ανάμεσα σε backend services, που συχνά είναι γραμμένα σε διάφορες γλώσσες. |

Το gRPC αξίζει το στήσιμό του όταν:

- πολλά services σε διαφορετικές γλώσσες μοιράζονται τα ίδια messages
- θέλεις clients με τύπους και κώδικα server από ένα αρχείο
- χρειάζεσαι ενσωματωμένο streaming και deadlines

Το protobuf μπορεί επίσης να μειώσει το μέγεθος των messages και τη δουλειά του parsing, αλλά αυτό μετράει μόνο αφού το μετρήσεις στη δική σου κίνηση. Το OpenAPI με JSON ταιριάζει συνήθως καλύτερα για:

- δημόσια APIs
- απλά endpoints για δημιουργία, ανάγνωση, ενημέρωση και διαγραφή
- κάθε περίπτωση όπου άνθρωποι πρέπει να καλούν το API με το χέρι χωρίς generated client

## Λίστα ελέγχου για ανάγνωση και αλλαγή αρχείων `.proto` {#checklist-for-reading-and-editing-proto-files}

Όταν διαβάζεις ένα service:

- Βρες πρώτα το block `service`. Παραθέτει τις μεθόδους που μπορείς να καλέσεις.
- Για κάθε γραμμή `rpc`, κοίτα τα messages του request και της απάντησης.
- Έλεγξε για `stream`, που σου λέει αν η κλήση είναι unary.
- Διάβασε τα σχόλια. Πολλοί generators τα αντιγράφουν στον generated κώδικα, οπότε εμφανίζονται στον editor σου.

Όταν αλλάζεις ένα message:

- Δώσε στα νέα πεδία νέους αριθμούς, και μην ξαναχρησιμοποιείς ποτέ έναν αριθμό.
- Σημάδεψε ένα πεδίο ως `optional` όταν το «δεν στάλθηκε» πρέπει να σημαίνει κάτι διαφορετικό από την προεπιλογή.
- Κάνε reserve τους αριθμούς και τα ονόματα των πεδίων που διαγράφεις.
- Μην αλλάζεις τον τύπο ή τη σημασία ενός πεδίου κρατώντας τον ίδιο αριθμό.
- Ξαναπαράγαγε τον κώδικα και ενημέρωσε μαζί τον κώδικα που καλεί και τον κώδικα που υλοποιεί.

Όταν μια κλήση αποτυγχάνει:

- Διάβασε πρώτα το status code. Αυτοί οι κωδικοί δείχνουν προς πολύ διαφορετικές κατευθύνσεις:
  - `NOT_FOUND`
  - `INVALID_ARGUMENT`
  - `UNAVAILABLE`
- Έλεγξε τα ονόματα των πεδίων στο αντικείμενο του request. Είναι σε camelCase στην TypeScript ακόμα κι όταν το αρχείο `.proto` χρησιμοποιεί snake_case.
- Έλεγξε αν έληξε κάποιο deadline.
- Από browser, έλεγξε το transport και τον proxy, και ψάξε για σφάλματα CORS στην κονσόλα.
- Κατά τη διάρκεια ενός deploy, έλεγξε αν παλιές και νέες εκδόσεις του αρχείου `.proto` μιλούν μεταξύ τους.

## Τι γίνεται με τη μετονομασία {#what-happens-to-the-rename}

Πίσω στην αρχή: το backend μετονομάζει το `title` σε `name`. Με το protobuf, η αλλαγή μοιάζει έτσι:

```proto
message Task {
  int32 id = 1;
  string name = 2;
  bool done = 3;
}
```

Ο αριθμός του πεδίου μένει `2`, οπότε τα binary bytes δεν αλλάζουν καθόλου. Ένας client που χρησιμοποιεί τη binary μορφή του gRPC-Web συνεχίζει να δουλεύει χωρίς να το καταλάβει. Λέει ακόμα το πεδίο `title`. Όταν ξαναπαράγεις τον κώδικα του frontend, κάθε `task.title` γίνεται σφάλμα compile. Έτσι βρίσκεις κάθε σημείο που πρέπει να ενημερωθεί πριν κάνεις deploy τη νέα έκδοση, κάτι που ακριβώς δεν μπορούσε να κάνει ο τύπος `Task` γραμμένος με το χέρι.

Η μορφή JSON του protobuf είναι διαφορετική, επειδή χρησιμοποιεί τα ονόματα των πεδίων. Ένα frontend που χρησιμοποιεί το προεπιλεγμένο JSON transport του Connect λαμβάνει τώρα `"name"` εκεί που περιμένει `"title"`. Το Connect αγνοεί τα κλειδιά που δεν ξέρει, οπότε ένα παλιό αντίγραφο του frontend που είναι ακόμα ανοιχτό στην καρτέλα κάποιου δείχνει εργασίες με άδειους τίτλους, ακριβώς όπως το JSON API της αρχής. Ένας client που χρησιμοποιεί τον τυπικό JSON parser του protobuf αποτυγχάνει, επειδή αυτός ο parser απορρίπτει το άγνωστο κλειδί `"name"`.

Άρα ο ασφαλής τρόπος για μια μετονομασία είναι να κρατήσεις και τα δύο ονόματα για ένα διάστημα:

1. Πρόσθεσε το νέο πεδίο δίπλα στο παλιό, ως `string name = 4;`. Οι binary clients και ο JSON reader του Connect το παραλείπουν. Οι clients που χρησιμοποιούν τον τυπικό JSON parser του protobuf όμως χρειάζονται το ενημερωμένο αρχείο `.proto` πριν ο server αρχίσει να το στέλνει.
2. Ξαναπαράγαγε τον κώδικα του server και βάλε τον server να συμπληρώνει και τα δύο πεδία. Μετά, για το frontend:
   1. Ξαναπαράγαγε τον κώδικα.
   2. Ενημέρωσε το frontend ώστε να διαβάζει το `name`.
   3. Κάνε deploy τη νέα έκδοση του frontend.
3. Μόλις κανένας client σε λειτουργία δεν διαβάζει πια το `title`, διάγραψέ το και πρόσθεσε `reserved 2;` και `reserved "title";`.

Το protobuf προσθέτει δύο πράγματα. Ένα κοινό αρχείο `.proto` και ο generated κώδικάς του μετατρέπουν μια αναντιστοιχία σε σφάλμα compile αντί για άδειες γραμμές εργασιών. Οι αριθμοί των πεδίων επιτρέπουν στη binary μορφή να επιβιώσει από μια μετονομασία που θα έσπαγε το JSON.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- [Επισκόπηση των Protocol Buffers](https://protobuf.dev/overview/)
- [Οδηγός της γλώσσας proto3](https://protobuf.dev/programming-guides/proto3/)
- [Οδηγός κωδικοποίησης των Protocol Buffers](https://protobuf.dev/programming-guides/encoding/)
- [Protocol Buffers: πότε ένα πεδίο θεωρείται παρόν](https://protobuf.dev/programming-guides/field_presence/)
- [Εισαγωγή στο gRPC](https://grpc.io/docs/what-is-grpc/introduction/)
- [Βασικές έννοιες του gRPC](https://grpc.io/docs/what-is-grpc/core-concepts/)
- [Status codes του gRPC](https://grpc.io/docs/guides/status-codes/)
- [Τα βασικά του gRPC-Web](https://grpc.io/docs/platforms/web/basics/)
- [README του gRPC-Web: υποστηριζόμενα είδη κλήσεων και proxies](https://github.com/grpc/grpc-web)
- [Connect for Web: χρήση clients](https://connectrpc.com/docs/web/using-clients)
- [Connect for Web: επιλογή πρωτοκόλλου](https://connectrpc.com/docs/web/choosing-a-protocol)
- [Connect for Web: ακύρωση και timeouts](https://connectrpc.com/docs/web/cancellation-and-timeouts)
- [Τι είναι το OpenAPI;](https://www.openapis.org/what-is-openapi)
- [Η τελευταία έκδοση του OpenAPI Specification](https://spec.openapis.org/oas/latest.html)
