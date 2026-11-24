---
title: "Η υπογραφή δεν αρκεί: τι πρέπει να ελέγχει ένα API σε ASP.NET Core σε ένα token του Keycloak"
description: "Πώς ένα request λέει ποιος το έστειλε, πώς εκδίδει ένα token το Keycloak, τι αποδεικνύει μια υπογραφή JWT και τι όχι, και κάθε έλεγχος που κάνει ο JwtBearer handler του ASP.NET Core, ο καθένας με το token που απορρίπτει, μαζί με τους realm roles του Keycloak και tests που δεν χρειάζονται Keycloak."
pubDate: "2026-10-20T13:00:00Z"
updatedDate: "2026-11-24"
tags:
  - aspnet-core
  - dotnet
  - http
audience:
  - backend
---

Η Ada χρησιμοποιεί δύο εφαρμογές που κάνουν σύνδεση μέσω του ίδιου Keycloak: το task board και μια εφαρμογή Reports. Το API του task board μόλις άρχισε να ζητά token σε κάθε request. Το πρώτο πραγματικό token που έλαβε απορρίφθηκε με «The audience 'empty' is invalid». Έτσι κάποιος απενεργοποίησε αυτόν τον έναν έλεγχο, και όλα δούλεψαν.

Τώρα το token που έδωσε το Keycloak στην εφαρμογή Reports, ένα token που προορίζεται για το Reports, μπορεί να αλλάξει τις εργασίες της Ada:

```text
POST /tasks/1/start    Authorization: Bearer <the Reports app's token>
204 No Content
```

Η εργασία 1 πέρασε στο «In progress». Το Keycloak υπέγραψε εκείνο το token. Το API έλεγξε την υπογραφή. Μια υπογραφή όμως δείχνει μόνο ποιος έφτιαξε ένα token και ότι τίποτα μέσα του δεν άλλαξε. Δεν δείχνει αν το token προοριζόταν για αυτό το API. Αυτό το κοιτά ο έλεγχος του audience, αυτός που απενεργοποίησε κάποιος. Ελέγχει ότι το πεδίο audience του token, το `aud`, περιέχει το `taskboard-api`, το όνομα αυτού του API.

Θα χρειαστείς [το άρθρο για το HTTP](/dump/blog/http-from-tcp-to-fetch/) για τους headers, τα status codes και τα cookies, και [το άρθρο για το Docker](/dump/blog/docker-behind-the-scenes/) για να τρέξεις ένα container.

## Περιεχόμενα {#contents}

1. [Στήσιμο του παραδείγματος](#set-up-the-example)
2. [Πώς ένα request λέει ποιος το έστειλε](#how-a-request-says-who-sent-it)
3. [Πώς παίρνεις ένα token από το Keycloak](#getting-a-token-from-keycloak)
4. [Τι αποδεικνύει μια υπογραφή JWT](#what-a-jwt-signature-proves)
5. [Ο μικρότερος έλεγχος που δουλεύει](#the-smallest-working-check)
6. [Κάθε έλεγχος και τι πιάνει](#each-check-and-what-it-catches)
7. [Ρόλοι από το realm_access](#roles-from-realm_access)
8. [Tests για προστατευμένα endpoints](#testing-protected-endpoints)
9. [Πίσω στο token του Reports](#back-to-the-reports-token)

## Στήσιμο του παραδείγματος {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- το .NET 10 SDK (ASP.NET Core 10.0.13)
- το Microsoft.AspNetCore.Authentication.JwtBearer 10.0.13 (που φέρνει το Microsoft.IdentityModel 8.19.2)
- το Keycloak 26.8.1 σε ένα container του Docker
- το OpenSSL 3.6.4
- την PostgreSQL 18.6
- τον Chromium 152

Το API τρέχει στο περιβάλλον `Production`.

Ο κώδικας ξεκινά από το task board σε slices στο τέλος του [άρθρου για τις αλλαγές στο schema](/dump/blog/changing-the-schema-without-breaking-the-app/), που δεν έχει ακόμα authentication: όποιος φτάνει σε αυτό μπορεί να αλλάξει οποιαδήποτε εργασία. Το [άρθρο για την οργάνωση σε layers και σε slices](/dump/blog/layered-and-sliced-code-organization/) και το [άρθρο για τα endpoints](/dump/blog/resource-style-and-action-style-endpoints/) συγκρίνουν τη δομή του και το στυλ των endpoints του με τις εναλλακτικές. Τα tests του αναφέρονταν ακόμα στην ιδιότητα `Done` που αφαίρεσε εκείνο το άρθρο, οπότε δύο γραμμές στο `CompleteTaskTests.cs` ελέγχουν τώρα το `Status`.

Αυτά είναι εκτός του θέματος του άρθρου:

- η απόφαση αν ένας συγκεκριμένος χρήστης μπορεί να αλλάξει μια συγκεκριμένη εργασία
- η υλοποίηση της σύνδεσης, της ανανέωσης των tokens και της αποσύνδεσης στην εφαρμογή του browser
- η σύνδεση των χρηστών του Keycloak με τον πίνακα `users` του task board
- οι κλήσεις ανάμεσα σε services
- η λειτουργία του Keycloak σε production

## Πώς ένα request λέει ποιος το έστειλε {#how-a-request-says-who-sent-it}

Το HTTP δεν θυμάται τίποτα ανάμεσα στα requests. Όταν κάποιος συνδέεται, ο server δεν μπορεί να σημαδέψει τη σύνδεση ως «της Ada». Γι' αυτό κάθε επόμενο request πρέπει να κουβαλά τη δική του απόδειξη για το ποιος το έστειλε. Υπάρχουν δύο συνηθισμένοι τρόποι να την κουβαλά.

**Ένα session cookie.** Μετά τη σύνδεση, ο server απαντά με έναν header `Set-Cookie`. Ο browser αποθηκεύει το cookie και το επισυνάπτει μόνος του σε κάθε επόμενο request προς εκείνο το site. Ο κώδικας της σελίδας δεν το αγγίζει ποτέ. Ο cookie handler του ASP.NET Core, με τις προεπιλογές του, στέλνει:

```text
Set-Cookie: .AspNetCore.Cookies=CfDJ8…; path=/; samesite=lax; httponly
```

Η τιμή είναι 324 χαρακτήρες κρυπτογραφημένων δεδομένων που μόνο ο server μπορεί να διαβάσει. Τα δύο attributes μετά από αυτήν περιορίζουν πού μπορεί να πάει το cookie:

- Το `httponly` κρύβει το cookie από τη JavaScript, οπότε κανένα script στη σελίδα δεν μπορεί να διαβάσει την τιμή του.
- Το `samesite=lax` λέει στον browser να μην το επισυνάπτει σε requests `fetch` που ξεκινά μια σελίδα από άλλο site, όπως [εξηγεί το άρθρο για το HTTP](/dump/blog/http-from-tcp-to-fetch/#credentials-and-exposed-headers).

**Ένα bearer token.** Η εφαρμογή λαμβάνει το token ως string και το επισυνάπτει η ίδια, σε έναν header, σε κάθε request:

```text
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCIsImtpZCI6...
```

Το «Bearer» σημαίνει ότι όποιος κρατά το token μπορεί να το χρησιμοποιήσει, όπως όποιος κρατά ένα εισιτήριο μπαίνει μέσα. Ο browser δεν προσθέτει ποτέ μόνος του το token. Ο κώδικας της σελίδας διαβάζει το token από όπου το φυλάει και το βάζει στον header.

Οι δύο τρόποι αποτυγχάνουν διαφορετικά. Δύο επιθέσεις δείχνουν πώς:

1. **Ένα άλλο site στέλνει request στο API.** Μια σελίδα σε κάποιο άλλο site βάζει τον browser της Ada να στείλει `POST /tasks/1/start` στο task board.
   - Με cookie, ο browser θα μπορούσε να επισυνάψει μόνος του το cookie της Ada, και το request θα έτρεχε ως Ada. Αυτό είναι **request forgery**. Το `samesite` και οι έλεγχοι antiforgery υπάρχουν για να το σταματούν.
   - Με token, δεν γίνεται τίποτα. Ο κώδικας του άλλου site δεν μπορεί να διαβάσει το token του task board, και ο browser δεν το επισυνάπτει.
2. **Ένα script του επιτιθέμενου τρέχει μέσα στη σελίδα του task board.** Αυτό είναι **cross-site scripting**, ή XSS. Μπορεί να συμβεί, για παράδειγμα, όταν η σελίδα εισάγει τον τίτλο μιας εργασίας ως HTML αντί για κείμενο.
   - Με token, το script μπορεί να διαβάσει το token ακριβώς όπως ο κώδικας της ίδιας της εφαρμογής. Το script μπορεί να στείλει το token στον επιτιθέμενο, που μπορεί να το χρησιμοποιεί από οπουδήποτε μέχρι να λήξει.
   - Με ένα cookie `httponly`, το script δεν μπορεί να διαβάσει το cookie. Το script μπορεί ακόμα να στέλνει requests από τη σελίδα όσο η Ada την έχει ανοιχτή. Ο browser επισυνάπτει το cookie σε αυτά τα requests. Το script όμως δεν μπορεί να πάρει το cookie μαζί του.

Έτσι κάθε attribute απαντά σε μία επίθεση: το `samesite` στην πρώτη, το `httponly` στη δεύτερη.

Το RFC 10017, «OAuth 2.0 for Browser-Based Applications», που δημοσιεύτηκε τον Αύγουστο του 2026, ζυγίζει αυτές τις επιλογές για εφαρμογές που τρέχουν στον browser, όπως μια εφαρμογή Angular. Ένα **backend for frontend** είναι ένας μικρός server που:

- συνδέει τον χρήστη
- κρατά ο ίδιος τα tokens
- δίνει στον browser μόνο ένα cookie `HttpOnly`

Για ένα backend for frontend, το RFC 10017 λέει: «This architecture is strongly recommended for business applications, sensitive applications, and applications that handle personal data.» Για μια εφαρμογή του browser που λαμβάνει και αποθηκεύει η ίδια τα tokens, το RFC λέει: «This architecture is not recommended for business applications, sensitive applications, and applications that handle personal data.»

Και στις δύο σχεδιάσεις το API λαμβάνει το ίδιο πράγμα: ένα request με ένα access token στον header `Authorization`. Αυτό το request το στέλνει είτε το backend for frontend είτε η εφαρμογή του browser. Όλα από εδώ και πέρα αφορούν το τι κάνει το API με αυτό, κάτι που δεν εξαρτάται από το ποιος το επισύναψε.

## Πώς παίρνεις ένα token από το Keycloak {#getting-a-token-from-keycloak}

Το Keycloak είναι ένας **identity provider**: ο server όπου συνδέονται οι χρήστες και που εκδίδει tokens που λένε ποιοι είναι. Μιλά OpenID Connect, που η προδιαγραφή του το περιγράφει ως «a simple identity layer on top of the OAuth 2.0 protocol». Μερικοί όροι του Keycloak εμφανίζονται σε όλο το άρθρο:

- Ένα **realm** είναι ένα ξεχωριστό σύνολο από χρήστες, εφαρμογές και κλειδιά υπογραφής. Το realm του task board είναι το `taskboard`.
- Ένας **client** είναι μια εφαρμογή που επιτρέπεται να ζητά tokens από το Keycloak ή, στην περίπτωση του API, για την οποία μπορούν να εκδοθούν tokens. Αυτό το realm έχει τέσσερις:
  - `taskboard-api` (το API)
  - `taskboard-web` (η εφαρμογή Angular)
  - `taskboard-cli` (για δοκιμές με `curl` στο μηχάνημά σου)
  - `reports` (η άλλη εφαρμογή)
- Ένας **user** συνδέεται: η `ada`, που έχει τον ρόλο `editor`, και η `grace`, που δεν τον έχει.
- Ένας **realm role** είναι ένα όνομα όπως το `editor` που δίνεται σε χρήστες και που οι εφαρμογές μπορούν να χρησιμοποιήσουν για να αποφασίσουν τι επιτρέπεται να κάνει κάποιος.

Όλο το realm προέρχεται από ένα αρχείο, που το Keycloak εισάγει όταν ξεκινά:

<details>
<summary>Το πλήρες <code>keycloak/taskboard-realm.json</code></summary>

```json
{
  "realm": "taskboard",
  "enabled": true,
  "roles": {
    "realm": [{ "name": "editor", "description": "May create and change tasks" }]
  },
  "users": [
    {
      "username": "ada", "email": "ada@example.com", "firstName": "Ada", "lastName": "Example",
      "emailVerified": true, "enabled": true,
      "credentials": [{ "type": "password", "value": "ada-local-only", "temporary": false }],
      "realmRoles": ["default-roles-taskboard", "editor"]
    },
    {
      "username": "grace", "email": "grace@example.com", "firstName": "Grace", "lastName": "Example",
      "emailVerified": true, "enabled": true,
      "credentials": [{ "type": "password", "value": "grace-local-only", "temporary": false }],
      "realmRoles": ["default-roles-taskboard"]
    }
  ],
  "clients": [
    {
      "clientId": "taskboard-api", "name": "Task board API", "enabled": true,
      "publicClient": false, "standardFlowEnabled": false, "directAccessGrantsEnabled": false,
      "serviceAccountsEnabled": false
    },
    {
      "clientId": "taskboard-web", "name": "Task board", "enabled": true,
      "publicClient": true, "standardFlowEnabled": true, "directAccessGrantsEnabled": false,
      "redirectUris": ["http://localhost:4200/*"], "webOrigins": ["http://localhost:4200"],
      "attributes": { "pkce.code.challenge.method": "S256", "post.logout.redirect.uris": "http://localhost:4200/*" },
      "protocolMappers": [
        {
          "name": "taskboard-api audience", "protocol": "openid-connect", "protocolMapper": "oidc-audience-mapper",
          "config": { "included.client.audience": "taskboard-api", "access.token.claim": "true", "id.token.claim": "false" }
        }
      ],
      "fullScopeAllowed": false
    },
    {
      "clientId": "taskboard-cli", "name": "Task board local testing only", "enabled": true,
      "publicClient": true, "standardFlowEnabled": false, "directAccessGrantsEnabled": true,
      "protocolMappers": [
        {
          "name": "taskboard-api audience", "protocol": "openid-connect", "protocolMapper": "oidc-audience-mapper",
          "config": { "included.client.audience": "taskboard-api", "access.token.claim": "true", "id.token.claim": "false" }
        }
      ],
      "fullScopeAllowed": false
    },
    {
      "clientId": "reports", "name": "Reports", "enabled": true,
      "publicClient": true, "standardFlowEnabled": false, "directAccessGrantsEnabled": true,
      "fullScopeAllowed": false
    }
  ],
  "scopeMappings": [
    { "client": "taskboard-web", "roles": ["editor"] },
    { "client": "taskboard-cli", "roles": ["editor"] }
  ]
}
```

</details>

Οι κωδικοί πρόσβασης είναι μόνο για αυτό το τοπικό στήσιμο. Οι ρυθμίσεις `protocolMappers` και `fullScopeAllowed` μετράνε αργότερα, στον έλεγχο του audience. Ξεκίνα το Keycloak με το αρχείο σε έναν φάκελο `keycloak`:

```bash
docker run -d --name keycloak -p 127.0.0.1:8180:8080 \
  -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin-local-only \
  -v ./keycloak:/opt/keycloak/data/import:ro \
  quay.io/keycloak/keycloak:26.8.1 start-dev --import-realm --hostname=http://localhost:8180
```

Τι να προσέξεις:

- Το `start-dev` τρέχει το Keycloak πάνω από απλό HTTP με μια βάση δεδομένων στη μνήμη, κάτι που είναι μόνο για δοκιμές.
- Το `--hostname` σταθεροποιεί τη διεύθυνση που γράφει το Keycloak στα tokens του. Χωρίς αυτό, ένα token που ζητήθηκε μέσω του `http://127.0.0.1:8181` έλεγε ότι προήλθε από το `http://127.0.0.1:8181/realms/taskboard`. Ένα API ρυθμισμένο με `localhost` απέρριψε εκείνο το token.
- Αν το realm υπάρχει ήδη, η εισαγωγή παραλείπεται. Το log λέει `Strategy: IGNORE_EXISTING`. Αφού αλλάξεις το αρχείο, ξεκίνα από νέο container.

### Το authorization code flow {#the-authorization-code-flow}

Μια εφαρμογή του browser παίρνει τα tokens της μέσω του **authorization code flow**, σε τρία βήματα:

1. Η εφαρμογή στέλνει τον χρήστη στη σελίδα σύνδεσης του Keycloak.
2. Μετά τη σύνδεση, το Keycloak στέλνει τον browser πίσω στην εφαρμογή με έναν βραχύβιο **code** στο URL.
3. Η εφαρμογή ανταλλάσσει αυτόν τον code με tokens.

Το **PKCE** δένει τα δύο μισά μεταξύ τους. Πριν ξεκινήσει, η εφαρμογή φτιάχνει ένα τυχαίο μυστικό που λέγεται **verifier**. Στέλνει μόνο το SHA-256 hash του verifier, το **challenge**. Όταν ανταλλάσσει τον code, η εφαρμογή στέλνει τον ίδιο τον verifier. Το Keycloak ελέγχει ότι ο verifier ταιριάζει με το challenge. Όποιος υποκλέψει τον code δεν έχει τον verifier. Η υποκλοπή του code είναι η επίθεση που περιγράφει το RFC 7636: «OAuth 2.0 public clients utilizing the Authorization Code Grant are susceptible to the authorization code interception attack.»

Μπορείς να κάνεις όλο το flow με το χέρι. Φτιάξε τον verifier και το challenge:

```bash
verifier=$(openssl rand -base64 48 | tr '+/' '-_' | tr -d '=\n')
challenge=$(printf '%s' "$verifier" | openssl dgst -sha256 -binary | openssl base64 | tr '+/' '-_' | tr -d '=\n')
echo "http://localhost:8180/realms/taskboard/protocol/openid-connect/auth?client_id=taskboard-web&response_type=code&scope=openid&redirect_uri=http%3A%2F%2Flocalhost%3A4200%2F&code_challenge=$challenge&code_challenge_method=S256"
```

Άνοιξε το URL που τυπώθηκε σε έναν browser και συνδέσου ως `ada` με `ada-local-only`. Το Keycloak κάνει redirect στο `http://localhost:4200/?session_state=…&iss=…&code=…`. Στο port 4200 δεν τρέχει τίποτα, οπότε η σελίδα δεν φορτώνει. Ο code όμως είναι στη γραμμή διευθύνσεων. Αντάλλαξέ τον μέσα σε 60 δευτερόλεπτα, την προεπιλεγμένη διάρκεια ζωής ενός code στο realm:

```bash
curl -s http://localhost:8180/realms/taskboard/protocol/openid-connect/token \
  -d grant_type=authorization_code -d client_id=taskboard-web \
  -d redirect_uri=http://localhost:4200/ -d code="<the code>" -d code_verifier="$verifier"
```

Η απάντηση είναι JSON με `"token_type":"Bearer"`, `"expires_in":300` και τρία tokens:

- Το **access token** είναι για το API. Είναι αυτό που μπαίνει στον header `Authorization`.
- Το **ID token** λέει στην εφαρμογή ποιος συνδέθηκε. Είναι για την εφαρμογή, όχι για τα APIs.
- Το **refresh token** φέρνει νέα tokens όταν λήγει το access token, μετά από πέντε λεπτά εδώ.

Χωρίς το `code_verifier`, το Keycloak απέρριψε την ανταλλαγή με `{"error":"invalid_grant","error_description":"PKCE code verifier not specified"}`.

### Μια συντόμευση για το curl {#a-shortcut-for-curl}

Η σύνδεση μέσω browser για κάθε εντολή `curl` κουράζει γρήγορα. Ο client `taskboard-cli` επιτρέπει το **password grant**, όπου το `curl` στέλνει το username και τον κωδικό απευθείας στο Keycloak:

```bash
curl -s http://localhost:8180/realms/taskboard/protocol/openid-connect/token \
  -d grant_type=password -d client_id=taskboard-cli -d username=ada -d password=ada-local-only
```

Αυτό υπάρχει μόνο για να μένουν σύντομα τα παραδείγματα. Το RFC 9700, οι τρέχουσες βέλτιστες πρακτικές ασφαλείας του OAuth, λέει «The resource owner password credentials grant [RFC6749] MUST NOT be used». Το ίδιο λέει και η τεκμηρίωση του Keycloak. Ο client `reports` το επιτρέπει επίσης, μόνο για να μπορεί να αναπαραχθεί η αρχή του άρθρου με `curl`. Μια πραγματική εφαρμογή χρησιμοποιεί το code flow.

## Τι αποδεικνύει μια υπογραφή JWT {#what-a-jwt-signature-proves}

Το access token είναι ένα **JWT**, ένα JSON Web Token: τρία μέρη κωδικοποιημένα σε base64url και χωρισμένα με τελείες. Το **base64url** είναι ένας τρόπος να γράφεις bytes χρησιμοποιώντας μόνο γράμματα, ψηφία, `-` και `_`, ώστε να είναι ασφαλή σε έναν header ή ένα URL. Δεν είναι κρυπτογράφηση: ο καθένας μπορεί να το αποκωδικοποιήσει. Τα δύο πρώτα μέρη του token της Ada αποκωδικοποιούνται σε έναν header:

```json
{ "alg": "RS256", "typ": "JWT", "kid": "yh8QzCVFfirxVeQOvF_Qzh3SVtouvr5C9-GcCYRfQzU" }
```

και ένα payload, που τα πεδία του λέγονται **claims**:

```json
{
  "exp": 1792515500,
  "iat": 1792515200,
  "iss": "http://localhost:8180/realms/taskboard",
  "aud": "taskboard-api",
  "sub": "c7bdbf5d-de4d-4a66-8f9c-436e0b38e6eb",
  "azp": "taskboard-cli",
  "realm_access": { "roles": ["editor"] },
  "preferred_username": "ada",
  "…": "…"
}
```

- Το `iss`, ο **issuer**, είναι αυτός που έφτιαξε το token: η διεύθυνση του realm.
- Το `aud`, το **audience**, είναι αυτός για τον οποίο προορίζεται το token.
- Το `exp` και το `iat` είναι πότε λήγει και πότε εκδόθηκε, σε δευτερόλεπτα από το 1970.
- Το `sub` είναι το ID του χρήστη στο Keycloak.
- Το `azp` είναι ο client που ζήτησε το token.

Το τρίτο μέρος είναι η **υπογραφή**. Το Keycloak υπογράφει τα δύο πρώτα μέρη με το ιδιωτικό κλειδί του realm του, ένα κλειδί που έχει μόνο το Keycloak. Ο καθένας μπορεί να ελέγξει την υπογραφή με το αντίστοιχο δημόσιο κλειδί, που το Keycloak δημοσιεύει. Μια έγκυρη υπογραφή αποδεικνύει δύο πράγματα: την έφτιαξε το κλειδί του realm, και τίποτα στον header ή στο payload δεν άλλαξε από τότε.

Άρα η αποκωδικοποίηση ενός token δεν αποδεικνύει τίποτα, αφού ο καθένας μπορεί να γράψει ένα payload και να το κωδικοποιήσει. Μόνο ο έλεγχος της υπογραφής αποδεικνύει κάτι. Μπορείς να δεις και τα δύο με το `openssl`, χρησιμοποιώντας ένα δικό σου κλειδί:

```bash
b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out key.pem
openssl pkey -in key.pem -pubout -out pub.pem

header=$(printf '%s' '{"alg":"RS256","typ":"JWT"}' | b64url)
payload=$(printf '%s' '{"sub":"ada","aud":"taskboard-api","exp":1792512000}' | b64url)
signature=$(printf '%s.%s' "$header" "$payload" | openssl dgst -sha256 -sign key.pem | b64url)
```

Το `$header.$payload.$signature` είναι ένα πλήρες token, μήκους 450 χαρακτήρων. Ο έλεγχος της υπογραφής απέναντι στα ίδια δύο μέρη με το δημόσιο κλειδί τυπώνει `Verified OK`. Ο έλεγχός της απέναντι σε ένα payload όπου το `"sub":"ada"` άλλαξε σε `"sub":"grace"` τυπώνει `Verification failure`. Ένα token του Keycloak ελέγχεται με τον ίδιο τρόπο. Με το δημόσιο κλειδί από το `http://localhost:8180/realms/taskboard`, ο έλεγχος τυπώνει `Verified OK`. Με το κλειδί παραπάνω, τυπώνει `Verification failure`.

Ο JwtBearer, ο handler του ASP.NET Core που στήνεται στην επόμενη ενότητα, ελέγχει τις υπογραφές με τον ίδιο τρόπο. Απέρριψε κάθε πλαστή εκδοχή του token της Ada:

| Πλαστό token | Απάντηση |
|---|---|
| Ο header άλλαξε σε `"alg": "none"`, η υπογραφή αφαιρέθηκε | `401`, «The signature is invalid» |
| Το payload αλλάχτηκε: προστέθηκε ο ρόλος `admin`, ο χρήστης άλλαξε σε `grace` | `401`, «The signature is invalid» |
| Ξαναϋπογράφηκε με άλλο κλειδί, κρατώντας το `kid` του Keycloak | `401`, «The signature is invalid» |
| `HS256`, με το δημόσιο κλειδί του realm ως κοινό μυστικό | `401`, «The signature is invalid» |
| Ξαναϋπογράφηκε με άλλο κλειδί και νέο `kid` | `401`, «The signature key was not found» |
| Άλλο κλειδί, ενσωματωμένο στον header | `401`, «The signature key was not found» |

Δες όμως τι δεν λέει η υπογραφή. Δεν λέει ότι το token προορίζεται για αυτό το API. Το token της εφαρμογής Reports στην αρχή υπογράφηκε με το ίδιο κλειδί του realm. Δεν λέει ότι το token ισχύει ακόμα, ούτε ποιο realm έπρεπε να το έχει εκδώσει. Αυτές οι απαντήσεις βρίσκονται στα claims. Το API πρέπει να τα ελέγξει.

## Ο μικρότερος έλεγχος που δουλεύει {#the-smallest-working-check}

Ο JwtBearer handler του ASP.NET Core διαβάζει τον header `Authorization` και ελέγχει το token. Πρόσθεσε το package:

```bash
dotnet add TaskBoard package Microsoft.AspNetCore.Authentication.JwtBearer --version 10.0.13
```

και κατάχωρισέ τον στο `Program.cs`:

```csharp
builder.Services.AddAuthentication().AddJwtBearer(options =>
{
    options.Authority = builder.Configuration["Auth:Authority"];
    options.Audience = builder.Configuration["Auth:Audience"];
    options.RequireHttpsMetadata = builder.Configuration.GetValue("Auth:RequireHttpsMetadata", true);
});
builder.Services.AddAuthorization();
```

με τις τιμές στο `appsettings.json`:

```json
"Auth": {
  "Authority": "http://localhost:8180/realms/taskboard",
  "Audience": "taskboard-api"
}
```

Μετά ζήτα συνδεδεμένο χρήστη για κάθε endpoint των εργασιών, στο route group:

```csharp
var tasks = app.MapGroup("/tasks").WithTags("Tasks").RequireAuthorization();
```

Τι να προσέξεις:

- Το `Authority` είναι η διεύθυνση του realm. Στο πρώτο request, ο JwtBearer κατεβάζει από αυτήν το `/.well-known/openid-configuration`. Αυτό είναι ένα μικρό έγγραφο JSON που δίνει το ακριβές όνομα του issuer και τη διεύθυνση των δημόσιων κλειδιών του realm. Μετά ο JwtBearer κατεβάζει τα ίδια τα κλειδιά και κρατά και τα δύο στην cache.
- Το `Audience` είναι το όνομα που πρέπει να περιέχει το `aud` του token.
- Με minimal APIs, το ASP.NET Core προσθέτει μόνο του τα middleware για authentication και authorization, οπότε δεν υπάρχει κλήση `UseAuthentication()`.

Το `RequireHttpsMetadata` είναι `true` από προεπιλογή, που σημαίνει ότι το Authority πρέπει να χρησιμοποιεί HTTPS. Το Keycloak εδώ τρέχει πάνω από απλό HTTP. Με την προεπιλογή, κάθε request απαντήθηκε με `500` και κενό body, μαζί και το `/openapi/v1.json`. Το log έλεγε: `InvalidOperationException: The MetadataAddress or Authority must use HTTPS unless disabled for development by setting RequireHttpsMetadata=false.` Η ρύθμιση μένει στην προεπιλογή της στο `appsettings.json`. Η τοπική εκτέλεση την απενεργοποιεί με μια μεταβλητή περιβάλλοντος:

```bash
Auth__RequireHttpsMetadata=false dotnet run --project TaskBoard
```

Έτσι ένα API σε deployment δεν κατεβάζει ποτέ κατά λάθος κλειδιά πάνω από HTTP.

Μία ακόμα γραμμή ανήκει στο `appsettings.json`. Ο JwtBearer καταγράφει γιατί απέρριψε ένα token στο επίπεδο `Information`, κάτω από το `Microsoft.AspNetCore.Authentication`. Το `"Microsoft.AspNetCore": "Warning"` του template κρύβει αυτές τις γραμμές:

```json
"Logging": {
  "LogLevel": {
    "Default": "Information",
    "Microsoft.AspNetCore": "Warning",
    "Microsoft.AspNetCore.Authentication": "Information"
  }
}
```

Τα πρώτα requests:

```text
no Authorization header     401   WWW-Authenticate: Bearer
Ada's taskboard-cli token   200
"Bearer not-a-jwt"          401   WWW-Authenticate: Bearer error="invalid_token"
the Reports app's token     401   WWW-Authenticate: Bearer error="invalid_token", error_description="The audience 'empty' is invalid"
```

Τι να προσέξεις:

- Ένα `401` πρέπει να συνοδεύεται από έναν header `WWW-Authenticate` που λέει τι είδους credentials θέλει το API. Χωρίς κανένα token, ο header λέει μόνο `Bearer`. Το RFC 6750 λέει ότι όταν ένα request «lacks any authentication information», ο server «SHOULD NOT include an error code or other error information».
- Με ένα κακό token, προσθέτει το `error="invalid_token"` και, όταν μπορεί, μια περιγραφή. Τα bodies είναι κενά.
- Η γραμμή του log για το token του Reports λέει `IDX10206: Unable to validate audience. The 'audiences' parameter is empty.`

Αυτό είναι το request της αρχής, απορριμμένο. Κάθε έλεγχος που έκανε ο JwtBearer πιάνει διαφορετικό είδος κακού token.

## Κάθε έλεγχος και τι πιάνει {#each-check-and-what-it-catches}

### Υπογραφή και αλγόριθμος {#signature-and-algorithm}

Ο έλεγχος της υπογραφής είναι ενεργός από προεπιλογή και έπιασε κάθε πλαστογράφηση στον παραπάνω πίνακα. Μία ακόμα πλαστογράφηση όμως πέρασε. Ένα token με τον header `"alg": "PS256"` υπογράφηκε με το πραγματικό κλειδί του issuer, με διαφορετικό σχήμα υπογραφής RSA από αυτό που χρησιμοποιεί το Keycloak. Το API το δέχτηκε με `200`. Εκείνο το token δεν το πλαστογράφησε εδώ κάποιος τρίτος. Δείχνει όμως ότι το API δέχτηκε έναν αλγόριθμο που ο issuer δεν χρησιμοποιεί ποτέ. Το RFC 8725, οι βέλτιστες πρακτικές για τα JWT, λέει: «Libraries MUST enable the caller to specify a supported set of algorithms and MUST NOT use any other algorithms when performing cryptographic operations.» Μία γραμμή το κάνει αυτό:

```csharp
options.TokenValidationParameters.ValidAlgorithms = [SecurityAlgorithms.RsaSha256];
```

Μετά από αυτήν, το token με `PS256` πήρε `401`, «The signature is invalid».

### Issuer {#issuer}

Ο έλεγχος του issuer συγκρίνει το `iss` του token με τον issuer που ονομάζει το discovery document του realm. Ένα token από ένα δεύτερο realm στο ίδιο Keycloak, το `other`, ακόμα κι ένα με `aud: taskboard-api`, πήρε `401`, «The issuer 'http://localhost:8180/realms/other' is invalid». Κάθε realm έχει τα δικά του κλειδιά, οπότε ούτε η υπογραφή εκείνου του token ταίριαζε. Αν αποτύχουν δύο ή περισσότεροι έλεγχοι, η περιγραφή του σφάλματος αναφέρει το claim.

### Audience {#audience}

Ο έλεγχος του audience είναι αυτός που απενεργοποιήθηκε στην αρχή. Συγκρίνει το `aud` του token με το `Audience`. Το RFC 9700 εξηγεί γιατί μετράει: «every resource server is obliged to verify, for every request, whether the access token sent with that request was meant to be used for that particular resource server. If it was not, the resource server MUST refuse to serve the respective request.»

Χωρίς τον έλεγχο, δύο είδη token που δεν προορίζονται για το API δούλεψαν:

| Token | `aud` | Με έλεγχο του audience | Χωρίς έλεγχο του audience |
|---|---|---|---|
| Το access token της εφαρμογής Reports | κανένα | `401`, «The audience 'empty' is invalid» | `200` |
| Το ID token της Ada από το `taskboard-cli` | `taskboard-cli` | `401`, «The audience '(null)' is invalid» | `200` |

Το δεύτερο μήνυμα παραπλανά: το `aud` του ID token είναι `taskboard-cli`, όχι κενό. Από το Microsoft.IdentityModel 8.8, το μήνυμα παραλείπει τα audiences, εκτός αν είναι ενεργό ένα app context switch, το `Switch.Microsoft.IdentityModel.DoNotScrubExceptions`.

Γιατί λοιπόν απέτυχε το πρώτο πραγματικό token; Επειδή το Keycloak δεν βάζει μόνο του το API στο `aud`. Το Keycloak δεν μπορεί να ξέρει για ποιο API είναι τα tokens ενός client. Δύο ρυθμίσεις στο αρχείο του realm το διορθώνουν:

- Ένας **audience mapper** σε κάθε client που καλεί το API προσθέτει το `taskboard-api` στο `aud` των access tokens εκείνου του client. Το `taskboard-web` και το `taskboard-cli` έχουν από έναν. Το `reports` δεν έχει, οπότε τα tokens του συνεχίζουν να απορρίπτονται.
- Το `"fullScopeAllowed": false`, μαζί με ένα scope mapping για το `editor`, βάζει στα tokens ενός client μόνο τους ρόλους που χρειάζεται εκείνος ο client. Το token της Ada από το `taskboard-cli` κουβαλά `realm_access: {"roles": ["editor"]}` και τίποτε άλλο. Το token του Reports δεν κουβαλά κανέναν ρόλο.

### Διάρκεια ζωής {#lifetime}

Ο έλεγχος της διάρκειας ζωής συγκρίνει το `exp`, και το `nbf` («not before») αν υπάρχει, με το ρολόι του API. Ένα token χωρίς `exp` πήρε `401`, «The token has no expiration». Ένα token με `nbf` δέκα λεπτά στο μέλλον πήρε `401`, «The token is not valid before …».

Ο έλεγχος επιτρέπει πέντε λεπτά **clock skew**, γιατί το ρολόι του API και του Keycloak μπορεί να διαφέρουν λίγο. Το RFC 7519 λέει «Implementers MAY provide for some small leeway, usually no more than a few minutes, to account for clock skew.» Έτσι ένα token ζει λίγο περισσότερο από όσο λέει το `exp` του. Ένα token με διάρκεια ζωής 10 δευτερολέπτων, που στελνόταν κάθε πέντε δευτερόλεπτα, συνέχιζε να παίρνει `200` μέχρι 297 δευτερόλεπτα μετά το `exp` του. Το επόμενο request, 302 δευτερόλεπτα μετά το `exp` του, πήρε `401`, «The token expired at …». Το `TokenValidationParameters.ClockSkew` αλλάζει αυτό το περιθώριο. Τα πέντε λεπτά είναι εντάξει όταν τα δύο ρολόγια μένουν συγχρονισμένα.

### Rotation των κλειδιών {#key-rotation}

Το Keycloak μπορεί να αλλάξει το κλειδί υπογραφής του, κάτι που λέγεται **rotation**. Το realm δημοσιεύει όλα τα τρέχοντα δημόσια κλειδιά του. Ο header κάθε token ονομάζει στο `kid` αυτό που το υπέγραψε. Ο JwtBearer κρατά στην cache τα κλειδιά που κατέβασε. Όταν ένα token ονομάζει ένα `kid` που ο JwtBearer δεν έχει, ο JwtBearer κατεβάζει ξανά τα κλειδιά:

```text
new key added in Keycloak; token signed with it
19:50:43.263   401   "The signature key was not found"
19:50:43.592   200
19:50:43.949   200
```

Το πρώτο request απέτυχε. Η λήψη που ξεκίνησε άφησε να περάσει το επόμενο. Ο JwtBearer όμως ξανακατεβάζει τα κλειδιά το πολύ μία φορά κάθε πέντε λεπτά. Όταν ένα token με άγνωστο `kid` έφτασε ένα δευτερόλεπτο πριν από ένα πραγματικό rotation, τα νέα tokens απορρίπτονταν για λίγο περισσότερο από πέντε λεπτά. Με έλεγχο κάθε 10 δευτερόλεπτα, έπαιρναν `401` μέχρι 301 δευτερόλεπτα μετά από εκείνο το token και `200` 311 δευτερόλεπτα μετά από αυτό. Το Keycloak μπορεί να δημοσιεύσει ένα κλειδί ως **passive**, κάτι που το βάζει στα δημοσιευμένα κλειδιά χωρίς να υπογράφει τίποτα με αυτό. Αν δημοσιεύσεις έτσι το νέο κλειδί από πριν, τα APIs το έχουν ήδη όταν αρχίσει να υπογράφει. Στην αντίθετη κατεύθυνση, ο JwtBearer συνεχίζει να εμπιστεύεται ένα κλειδί που αφαίρεσε το Keycloak μέχρι την επόμενη προγραμματισμένη λήψη, που γίνεται κάθε 12 ώρες από προεπιλογή.

### Η λίστα ελέγχων {#the-checklist}

Οι παραπάνω έλεγχοι, όλοι μαζί:

| Έλεγχος | Τι πιάνει | Στο ASP.NET Core | Στο Keycloak |
|---|---|---|---|
| Υπογραφή | tokens που αλλάχτηκαν ή πλαστογραφήθηκαν | ενεργός | τα κλειδιά του realm, δημοσιευμένα αυτόματα |
| Αλγόριθμος | ένα token υπογεγραμμένο με τρόπο που ο issuer δεν χρησιμοποιεί ποτέ | `ValidAlgorithms = [RS256]` | RS256 από προεπιλογή |
| Issuer | tokens από άλλο realm ή άλλον server | από το `Authority` | σταθεροποιημένος με το `--hostname` |
| Audience | tokens για άλλη εφαρμογή, ID tokens | `Audience` | ένας audience mapper σε κάθε client που καλεί το API |
| Λήξη και έναρξη ισχύος (not-before) | tokens που έχουν λήξει ή που δεν ισχύουν ακόμα | ενεργός, με 5 λεπτά clock skew | access tokens 5 λεπτών από προεπιλογή |
| Κλειδιά υπογραφής | tokens υπογεγραμμένα με κλειδί που το realm δεν χρησιμοποιεί πια | κατεβαίνουν από το realm· ανανεώνονται σε άγνωστο `kid` το πολύ κάθε 5 λεπτά, αλλιώς κάθε 12 ώρες | δημοσίευσε πρώτα τα νέα κλειδιά ως passive |
| Τύπος token | ένα ID token ή άλλο JWT που χρησιμοποιείται ως access token | ανενεργός από προεπιλογή | στέλνει `typ: JWT`, εκτός αν το attribute του client `access.token.header.type.rfc9068` είναι `true`, οπότε γίνεται `at+jwt` |

Η τελευταία γραμμή είναι αυτή που δεν ελέγχει αυτό το στήσιμο, γιατί ο έλεγχος του audience απορρίπτει ήδη τα ID tokens. Το RFC 9068 ζητά από τα APIs να ελέγχουν ότι το `typ` είναι `at+jwt`. Το Keycloak στέλνει `JWT`, εκτός αν έχει οριστεί εκείνο το attribute του client. Με το attribute ορισμένο, το `TokenValidationParameters.ValidTypes = ["at+jwt"]` προσθέτει τον έλεγχο.

Μπορείς να συγκρίνεις με αυτόν τον πίνακα οποιονδήποτε κώδικα ελέγχει tokens:

- τον JwtBearer
- μια άλλη βιβλιοθήκη
- κώδικα γραμμένο με το χέρι

## Ρόλοι από το realm_access {#roles-from-realm_access}

Το API ξέρει τώρα ποιος καλεί. Για να αφήνει μόνο τους editors να δημιουργούν εργασίες, πρέπει επίσης να βλέπει τον ρόλο της Ada. Ένα μικρό endpoint δείχνει τι έφτιαξε το ASP.NET Core από το token:

```csharp
public record CurrentUser(string? Name, bool IsEditor, ClaimSummary[] Claims);

public record ClaimSummary(string Type, string Value);

public static class GetMe
{
    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me", Handle).RequireAuthorization();

    public static Ok<CurrentUser> Handle(ClaimsPrincipal user) =>
        TypedResults.Ok(new CurrentUser(user.Identity!.Name, user.IsInRole("editor"), [.. user.Claims.Select(c => new ClaimSummary(c.Type, c.Value))]));
}
```

Με το στήσιμο ως εδώ, το token της Ada δίνει `"name": null` και `"isEditor": false`. Τα claims περιλαμβάνουν:

```text
http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier = c7bdbf5d-de4d-4a66-8f9c-436e0b38e6eb
realm_access = {"roles":["editor"]}
name = Ada Example
preferred_username = ada
```

Τι να προσέξεις:

- Ο JwtBearer μετονόμασε κάποια claims στα μακριά ονόματα `ClaimTypes` του .NET, όπως το `sub` σε `…/nameidentifier`.
- Το `User.Identity.Name` διαβάζει έναν τύπο claim που αυτό το token δεν έχει, οπότε είναι `null`, παρόλο που το token έχει `name` και `preferred_username`.
- Το `realm_access` έφτασε ως ένα claim που η τιμή του είναι ένα string JSON. Το `IsInRole` ψάχνει για ξεχωριστά claims ρόλων, οπότε δεν βρίσκει τίποτα.

Τρεις ρυθμίσεις και ένα event το διορθώνουν:

```csharp
options.MapInboundClaims = false;
options.TokenValidationParameters.NameClaimType = "preferred_username";
options.TokenValidationParameters.RoleClaimType = "roles";
options.Events = new JwtBearerEvents { OnTokenValidated = KeycloakRoles.AddRealmRoles };
```

Το `MapInboundClaims = false` κρατά τα δικά του ονόματα claims του token. Το event τρέχει μία φορά για κάθε token που πέρασε όλους τους ελέγχους και προσθέτει ένα claim `roles` για κάθε realm role:

```csharp
public record RealmAccess(string[] Roles);

public static class KeycloakRoles
{
    public static Task AddRealmRoles(TokenValidatedContext context)
    {
        var identity = (ClaimsIdentity)context.Principal!.Identity!;
        var realmAccess = identity.FindFirst("realm_access");
        if (realmAccess is null)
        {
            return Task.CompletedTask;
        }

        var access = JsonSerializer.Deserialize<RealmAccess>(realmAccess.Value, JsonSerializerOptions.Web)!;
        foreach (var role in access.Roles)
        {
            identity.AddClaim(new Claim(identity.RoleClaimType, role));
        }

        return Task.CompletedTask;
    }
}
```

Τώρα το `/me` δίνει `{"name":"ada","isEditor":true}` για την Ada και `{"name":"grace","isEditor":false}` για την Grace, που το token της δεν έχει καθόλου `realm_access`. Το Keycloak μπορεί επίσης να γράψει τους ρόλους απευθείας σε ένα claim `roles` στο payload, μέσω ενός protocol mapper. Με το `roles` σε αυτό το σημείο, η εφαρμογή μπορεί να αφαιρέσει το event `OnTokenValidated`. Τότε η αντιστοίχιση γίνεται στις ρυθμίσεις του Keycloak. Άλλοι identity providers βάζουν τους ρόλους αλλού: το Entra ID σε ένα claim `roles` και το Auth0 σε ένα custom claim. Οι παραπάνω έλεγχοι όμως δεν αλλάζουν.

Μια **policy** δίνει όνομα σε έναν κανόνα που μπορούν να απαιτούν τα endpoints:

```csharp
builder.Services.AddAuthorizationBuilder()
    .AddPolicy("editor", policy => policy.RequireRole("editor"));

public static void Map(RouteGroupBuilder tasks) => tasks.MapPost("/", Handle).RequireAuthorization("editor");
```

```text
Ada    POST /tasks     201
Grace  POST /tasks     403   (empty body, no WWW-Authenticate)
Grace  GET /tasks/1    200
nobody POST /tasks     401   WWW-Authenticate: Bearer
```

Τι να προσέξεις:

- Το `401` σημαίνει «δεν ξέρω ποιος είσαι»: το token λείπει ή απέτυχε σε κάποιον έλεγχο. Το `403` σημαίνει «ξέρω ποιος είσαι, και δεν επιτρέπεται να το κάνεις αυτό». Το log για το request της Grace λέει `AuthenticationScheme: Bearer was forbidden.`
- Καμία από τις δύο απαντήσεις δεν έχει body. Οι clients πρέπει να βασιστούν στο status code και, για το `401`, στον header `WWW-Authenticate`.
- Το παραγόμενο έγγραφο OpenAPI δεν αναφέρει μόνο του τίποτα από αυτά. Δεν έχει security scheme. Το `POST /tasks` αναφέρει μόνο το `201`. Ένας document transformer σαν αυτόν στο [άρθρο για το OpenAPI](/dump/blog/openapi-spec-that-matches-the-code/#one-transformer-for-responses-that-follow-from-metadata) μπορεί να τα προσθέσει.

## Tests για προστατευμένα endpoints {#testing-protected-endpoints}

Τα tests του task board καλούν απευθείας τους handlers, οπότε δεν περνούν από το authentication και συνέχισαν να περνούν. Τα tests που στέλνουν HTTP requests στην εφαρμογή περνούν από αυτό. Δεν μπορούν να εξαρτώνται από ένα Keycloak που τρέχει. Φτιάχνουν αντί γι' αυτό το δικό τους κλειδί υπογραφής και το δίνουν στον JwtBearer στη θέση του discovery document του realm. Έτσι κάθε έλεγχος εκτός από τη λήψη τρέχει κανονικά:

```csharp
public static class TestTokens
{
    public const string Issuer = "https://keycloak.test/realms/taskboard";
    public static readonly RsaSecurityKey Key = new(RSA.Create(2048)) { KeyId = "test-key" };

    public static string For(string username, string[] roles, string audience = "taskboard-api")
    {
        var claims = new Dictionary<string, object>
        {
            ["sub"] = Guid.NewGuid().ToString(),
            ["preferred_username"] = username,
        };
        if (roles.Length > 0)
        {
            claims["realm_access"] = new Dictionary<string, object> { ["roles"] = roles };
        }

        return new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = audience,
            Claims = claims,
            Expires = DateTime.UtcNow.AddMinutes(5),
            SigningCredentials = new SigningCredentials(Key, SecurityAlgorithms.RsaSha256),
        });
    }
}
```

```csharp
public class TaskBoardApp : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:TaskBoard", TestDatabase.ConnectionString);
        builder.ConfigureTestServices(services =>
            services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                var configuration = new OpenIdConnectConfiguration { Issuer = TestTokens.Issuer };
                configuration.SigningKeys.Add(TestTokens.Key);
                options.Configuration = configuration;
            }));
    }
}
```

Τι να προσέξεις:

- Το `WebApplicationFactory`, από το package `Microsoft.AspNetCore.Mvc.Testing`, τρέχει όλη την εφαρμογή στη μνήμη. Το `CreateClient()` επιστρέφει ένα `HttpClient` που μιλά με αυτήν.
- Ο ορισμός του `options.Configuration` αντικαθιστά ό,τι θα κατέβαζε ο JwtBearer από το Authority, οπότε το κλειδί και ο issuer του test παίρνουν τη θέση αυτών του Keycloak. Αυτά μένουν της ίδιας της εφαρμογής:
  - το `Audience`
  - ο αλγόριθμος
  - η διάρκεια ζωής
  - η αντιστοίχιση των ρόλων
- Επειδή οι έλεγχοι τρέχουν κανονικά, ένα test μπορεί να πιάσει ένα λάθος σε αυτούς. Ένα από τα τέσσερα νέα tests στέλνει ένα token για άλλο audience και περιμένει `401`.

Τα τέσσερα νέα tests στέλνουν:

- κανένα token
- ένα token για το `reports`
- το token της Ada στο `POST /tasks`
- το ίδιο request με το token της Grace

Μαζί με τα έξι υπάρχοντα tests, και τα δέκα πέρασαν με το Keycloak σταματημένο.

## Πίσω στο token του Reports {#back-to-the-reports-token}

Η υπογραφή του Keycloak δεν αρκούσε. Μια υπογραφή αποδεικνύει ποιος έφτιαξε ένα token και ότι δεν αλλάχτηκε, όχι για ποιον φτιάχτηκε. Το token της εφαρμογής Reports ήταν ένα πραγματικό token του Keycloak, υπογεγραμμένο με το σωστό κλειδί, για τον σωστό χρήστη. Απλώς δεν προοριζόταν για το task board. Ο ένας έλεγχος που το λέει αυτό, ο έλεγχος του audience, ήταν απενεργοποιημένος.

Η απενεργοποίησή του ήταν αντίδραση στην προεπιλογή του Keycloak, που αφήνει το API έξω από το `aud`. Η διόρθωση ανήκει στο Keycloak: ένας audience mapper σε κάθε client που καλεί το API. Με αυτόν και με ορισμένο το `Audience`, το token του Reports παίρνει `401`, «The audience 'empty' is invalid». Οι εργασίες της Ada μένουν όπως είναι.

## Έλεγξε την κατανόησή σου {#check-your-understanding}

1. **Ένας συνάδελφος αποκωδικοποιεί το payload ενός token, βλέπει `"preferred_username": "ada"` και το εμπιστεύεται. Τι λείπει;** Ο έλεγχος της υπογραφής. Ο καθένας μπορεί να γράψει ένα payload και να το κωδικοποιήσει σε base64url. Μόνο μια έγκυρη υπογραφή από το κλειδί του realm δείχνει ότι το Keycloak έφτιαξε το token και ότι τίποτα μέσα του δεν άλλαξε.
2. **Ένα token έχει έγκυρη υπογραφή και δεν έχει λήξει. Γιατί μπορεί ακόμα να το απορρίψει το API;** Μπορεί να προορίζεται για άλλη εφαρμογή (`aud`), να προέρχεται από άλλο realm (`iss`) ή να χρησιμοποιεί αλγόριθμο που το API δεν δέχεται. Μια έγκυρη υπογραφή δεν καλύπτει κανένα από αυτά.
3. **Γιατί τα tokens του Keycloak απέτυχαν στην αρχή στον έλεγχο του audience, και πού ανήκει η διόρθωση;** Το Keycloak προσθέτει ένα API στο `aud` μόνο αν έχεις ρυθμίσει τον client γι' αυτό. Η διόρθωση είναι ένας audience mapper σε κάθε client που καλεί το API, όχι η απενεργοποίηση του ελέγχου.
4. **Η Grace παίρνει `403` στο `POST /tasks` και η Ada παίρνει `201`. Τι ήξερε το API για την καθεμία, και γιατί η απάντηση στη Grace δεν είναι `401`;** Και τα δύο tokens πέρασαν όλους τους ελέγχους, οπότε το API ήξερε ποια ήταν η καθεμία. Μόνο το token της Ada κουβαλούσε τον ρόλο `editor` που απαιτεί η policy. Το `401` θα σήμαινε ότι το API δεν ήξερε ποιος καλούσε.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- RFC 7519, [JSON Web Token](https://www.rfc-editor.org/rfc/rfc7519)· RFC 7515, [JSON Web Signature](https://www.rfc-editor.org/rfc/rfc7515)· RFC 8725, [JWT Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725)· RFC 9068, [JWT Profile for OAuth 2.0 Access Tokens](https://www.rfc-editor.org/rfc/rfc9068).
- RFC 6750, [Bearer Token Usage](https://www.rfc-editor.org/rfc/rfc6750)· RFC 7636, [PKCE](https://www.rfc-editor.org/rfc/rfc7636)· RFC 9700, [OAuth 2.0 Security Best Current Practice](https://www.rfc-editor.org/rfc/rfc9700)· RFC 10017, [OAuth 2.0 for Browser-Based Applications](https://www.rfc-editor.org/rfc/rfc10017).
- [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html).
- Microsoft, [ρύθμιση του JWT bearer authentication](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/configure-jwt-bearer-authentication) και [αντιστοίχιση, προσαρμογή και μετασχηματισμός claims](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/claims).
- Keycloak, [Server Administration Guide](https://www.keycloak.org/docs/latest/server_admin/index.html), [ρύθμιση του hostname](https://www.keycloak.org/server/hostname) και [εισαγωγή και εξαγωγή realms](https://www.keycloak.org/server/importExport).
- Microsoft.IdentityModel, [app context switches](https://github.com/AzureAD/azure-activedirectory-identitymodel-extensions-for-dotnet/wiki/App-Context-Switches-in-IdentityModel).
