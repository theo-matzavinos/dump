---
title: "Πίνακες, indexes και παράμετροι στην PostgreSQL: γιατί διαβάζει όλες τις εργασίες για να βρει εκείνες ενός ατόμου"
description: "Μάθε τι κάνει η PostgreSQL για να βρει γραμμές: πίνακες και keys, joins, πώς δουλεύει ένα B-tree index, πώς διαβάζεις ένα query plan, πότε ένα index δεν βοηθά, και γιατί οι παράμετροι σταματούν το SQL injection εκεί που το escaping δεν τα καταφέρνει."
pubDate: "2026-10-19T12:00:00Z"
updatedDate: "2026-11-24"
tags:
  - sql
  - postgresql
  - performance
  - security
audience:
  - backend
---

Ο πίνακας των εργασιών του task board έχει ένα foreign key από το `assignee_id` προς τον πίνακα των χρηστών, οπότε κάθε εργασία δείχνει σε ένα πραγματικό άτομο. Το endpoint του API που δείχνει τις ανοιχτές εργασίες σου τρέχει αυτό το query:

```sql
select id, title, due_on
from tasks
where assignee_id = 7 and not done
order by due_on
limit 20;
```

Με λίγες γραμμές για δοκιμή είναι ακαριαίο. Με ένα εκατομμύριο εργασίες παίρνει περίπου 30 milliseconds. Για να επιστρέψει αυτές τις 20 γραμμές, η PostgreSQL διαβάζει κάθε μία από τις 10.205 σελίδες του πίνακα. Πρόσθεσε μία γραμμή,

```sql
create index on tasks (assignee_id, due_on);
```

και το ίδιο query παίρνει 0,08 milliseconds και διαβάζει 119 σελίδες. Το foreign key ήταν εκεί όλη την ώρα. Στην PostgreSQL όμως ένα foreign key δεν δημιουργεί index, οπότε ο μόνος τρόπος να βρεθούν οι εργασίες του χρήστη 7 ήταν να διαβαστεί ολόκληρος ο πίνακας. Το plan που φτιάχνει η PostgreSQL για το query το δείχνει αυτό. Μπορείς να διαβάσεις αυτό το plan, με ρεαλιστικό όγκο δεδομένων, πριν το query φτάσει στο production.

Αυτό το άρθρο περνά από:

- το πώς η PostgreSQL αποθηκεύει και βρίσκει γραμμές
- το τι είναι στην πραγματικότητα ένα index
- το πώς διαβάζεις το plan που φτιάχνει η PostgreSQL για ένα query
- στο τέλος, το πώς πρέπει ο κώδικάς σου σε C# να στέλνει τιμές, ώστε ένα πεδίο αναζήτησης να μην μπορεί να τρέξει δικό του SQL

Θα χρειαστείς C# και τα βασικά των minimal APIs από το [Από τα bytes στον handler σου](/dump/blog/aspnet-core-request-pipeline/). Άλλα άρθρα καλύπτουν υπόβαθρο που χρησιμοποιεί αυτό:

- Το [Ποιος δημιουργεί τα services σου](/dump/blog/aspnet-core-dependency-injection/) εξηγεί γιατί η πηγή των συνδέσεων με τη βάση είναι singleton.
- Το [Αναμονή χωρίς μπλοκάρισμα](/dump/blog/aspnet-core-async-and-the-thread-pool/) εξηγεί το `CancellationToken` που περνά σε κάθε query.
- Το [Μία εργασία, διαφορετικά models](/dump/blog/api-responses-to-ui-models/) είναι εκεί όπου εμφανίστηκαν πρώτη φορά τα foreign keys και η διαφορά ανάμεσα σε μια χρονική στιγμή και μια ημερολογιακή μέρα.

Δεν χρειάζεται να ξέρεις καθόλου SQL.

## Περιεχόμενα {#contents}

1. [Στήσε το παράδειγμα](#set-up-the-example)
2. [Πίνακες, γραμμές και τα πρώτα queries](#tables-rows-and-the-first-queries)
3. [Primary keys, στήλες identity και foreign keys](#primary-keys-identity-columns-and-foreign-keys)
4. [Joins](#joins)
5. [Πώς αποθηκεύει η PostgreSQL τις γραμμές, και το πρώτο plan](#how-postgresql-stores-rows-and-the-first-plan)
6. [Πώς ένα B-tree index βρίσκει γραμμές](#how-a-b-tree-index-finds-rows)
7. [Indexes με περισσότερες από μία στήλες](#indexes-with-more-than-one-column)
8. [Πώς διαβάζεις ένα query plan](#reading-a-query-plan)
9. [Όταν ο planner δεν χρησιμοποιεί το index σου](#when-the-planner-doesnt-use-your-index)
10. [Το LIMIT και το κόστος των indexes](#limit-and-the-cost-of-indexes)
11. [Queries από C#](#queries-from-c)
12. [Το SQL injection και τι διορθώνουν οι παράμετροι](#sql-injection-and-what-parameters-fix)
13. [Πίσω στην αργή λίστα](#back-to-the-slow-list)

## Στήσε το παράδειγμα {#set-up-the-example}

Τα παραδείγματα χρησιμοποιούν:

- PostgreSQL 18.6
- το .NET 10 SDK
- τον data provider Npgsql 10.0.3

Τα query plans χρειάζονται PostgreSQL 18: οι παλιότερες εκδόσεις τα τυπώνουν διαφορετικά και τους λείπει ένα feature που δείχνει το άρθρο. Οι αριθμοί προέρχονται από ένα laptop με ολόκληρη τη βάση στη μνήμη, οπότε οι δικοί σου θα διαφέρουν. Οι αναλογίες ανάμεσά τους όμως πρέπει να ισχύουν.

Αυτά είναι εκτός του σκοπού αυτού του άρθρου:

- τα transactions
- οι αλλαγές του schema σε ζωντανούς πίνακες
- το EF Core
- το tuning της βάσης

Τρέξε την PostgreSQL σε Docker. Το [Docker στο παρασκήνιο](/dump/blog/docker-behind-the-scenes/) εξηγεί τα containers, αν δεν τα έχεις χρησιμοποιήσει:

```bash
docker run --name taskboard-db -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=taskboard -p 127.0.0.1:55460:5432 -d postgres:18.6-trixie
```

Το `POSTGRES_HOST_AUTH_METHOD=trust` αφήνει τις συνδέσεις να μπαίνουν χωρίς κωδικό. Αυτό είναι αποδεκτό μόνο επειδή το `127.0.0.1` κάνει το port προσβάσιμο μόνο από το μηχάνημά σου. Το port 55460 μένει μακριά από μια PostgreSQL που ίσως τρέχεις ήδη στο προεπιλεγμένο της port, το 5432.

Το container δεν έχει volume, οπότε τα δεδομένα εξαφανίζονται όταν το αφαιρέσεις. Εδώ αυτό είναι εντάξει, επειδή ένα script τα δημιουργεί όλα. Αποθήκευσε το παρακάτω script ως `seed.sql` και φόρτωσέ το. Η φόρτωση παίρνει περίπου επτά δευτερόλεπτα:

```bash
docker exec -i taskboard-db psql -U postgres -d taskboard < seed.sql
```

<details>
<summary>Ολόκληρο το <code>seed.sql</code></summary>

```sql
drop table if exists tasks;
drop table if exists users;

create table users (
    id integer generated always as identity primary key,
    name text not null,
    email text not null unique,
    active boolean not null default true
);

create table tasks (
    id integer generated always as identity primary key,
    title text not null,
    done boolean not null default false,
    assignee_id integer references users (id),
    due_on date,
    created_at timestamptz not null default now()
);

select setseed(0.42);

insert into users (name, email, active)
select 'User ' || n, 'user' || n || '@example.com', n % 10 <> 0
from generate_series(1, 1000) as n;

insert into tasks (title, done, assignee_id, due_on, created_at)
select
    (array['Review', 'Fix', 'Write', 'Plan', 'Test', 'Update', 'Document', 'Refactor'])[1 + floor(random() * 8)::int]
        || ' the '
        || (array['CSS layout', 'login form', 'task list', 'search page', 'API docs', 'release notes', 'database backup', 'error messages', 'date picker', 'settings page'])[1 + floor(random() * 10)::int]
        || ' #' || n,
    random() < 0.8,
    case when random() < 0.1 then null else 1 + floor(random() * 1000)::integer end,
    date '2026-01-01' + floor(random() * 900)::integer,
    timestamptz '2026-01-01 00:00:00+00' + random() * interval '650 days'
from generate_series(1, 1000000) as n;

update tasks set title = 'Audit keyboard accessibility #' || id where id % 50000 = 7;

vacuum analyze users;
vacuum analyze tasks;
```

</details>

Το script δημιουργεί 1.000 χρήστες, από τους οποίους το ένα δέκατο είναι ανενεργοί. Δημιουργεί επίσης 1.000.000 εργασίες:

- περίπου 10% χωρίς ανάθεση
- 80% ολοκληρωμένες
- με ημερομηνίες προθεσμίας και χρόνους δημιουργίας απλωμένους σε δύο χρόνια

Είκοσι εργασίες έχουν μια σπάνια λέξη, το «Audit», στον τίτλο τους.

Άνοιξε ένα prompt SQL με το **psql**, τον client γραμμής εντολών της PostgreSQL, και τρέξε εκεί τα queries του άρθρου:

```bash
docker exec -it taskboard-db psql -U postgres -d taskboard
```

## Πίνακες, γραμμές και τα πρώτα queries {#tables-rows-and-the-first-queries}

Ένας **πίνακας** (table) περιέχει γραμμές που έχουν όλες τις ίδιες στήλες. Κάθε στήλη έχει έναν τύπο. Αυτός είναι ο πίνακας των εργασιών από το `seed.sql`:

```sql
create table tasks (
    id integer generated always as identity primary key,
    title text not null,
    done boolean not null default false,
    assignee_id integer references users (id),
    due_on date,
    created_at timestamptz not null default now()
);
```

Τι να προσέξεις:

- Οι τύποι των στηλών είναι:
  - `integer`
  - `text`
  - `boolean`
  - `date`, μια ημερολογιακή μέρα
  - `timestamptz`, μια χρονική στιγμή
- Το `not null` σημαίνει ότι κάθε γραμμή πρέπει να έχει τιμή σε εκείνη τη στήλη. Οι άλλες στήλες μπορούν να έχουν **null**, που σημαίνει «καμία τιμή». Μια εργασία χωρίς ανάθεση έχει `assignee_id` null.
- Το `default` δίνει την τιμή που χρησιμοποιείται όταν ένα insert δεν δίνει τιμή.

Η ανάγνωση γραμμών γίνεται με ένα `select`. Κάθε κομμάτι του κάνει μία δουλειά:

- Το `select` ονομάζει τις στήλες που θέλεις.
- Το `where` κρατά τις γραμμές που ταιριάζουν σε μια συνθήκη.
- Το `order by` τις ταξινομεί.
- Το `limit` κρατά τις πρώτες λίγες.

Αυτό είναι το query της αρχής με `limit 3`:

```sql
select id, title, due_on
from tasks
where assignee_id = 7 and not done
order by due_on
limit 3;
```

Ένας κανόνας για το null μπερδεύει σχεδόν όλους κάποια στιγμή: το `assignee_id = null` δεν είναι ποτέ αληθές, ούτε καν για εργασίες χωρίς ανάθεση, επειδή η σύγκριση οποιασδήποτε τιμής με το «καμία τιμή» δίνει «άγνωστο». Για να βρεις τις εργασίες χωρίς ανάθεση, γράψε `where assignee_id is null`.

**SQL Server και MySQL:** ο SQL Server δεν έχει `limit`. Χρησιμοποιεί αντί γι' αυτό `select top 3 …` ή `offset 0 rows fetch next 3 rows only`. Ο τελεστής `ilike` που χρησιμοποιείται παρακάτω για αντιστοίχιση χωρίς διάκριση πεζών και κεφαλαίων υπάρχει μόνο στην PostgreSQL.

## Primary keys, στήλες identity και foreign keys {#primary-keys-identity-columns-and-foreign-keys}

Πολλοί πιστεύουν ότι ένα primary key είναι απλώς μια στήλη που οι τιμές της τυχαίνει να είναι μοναδικές. Είναι κάτι πιο συγκεκριμένο. Ένα **primary key** είναι η στήλη, ή οι στήλες, που ταυτοποιούν κάθε γραμμή. Οι τιμές του πρέπει να είναι μοναδικές και ποτέ null. Ένας πίνακας μπορεί να έχει μόνο ένα primary key. Όταν ένας άλλος πίνακας αναφέρεται σε αυτόν, αναφέρεται από προεπιλογή στο primary key.

Το `generated always as identity` κάνει την PostgreSQL να δίνει μόνη της τα ids, μετρώντας προς τα πάνω, οπότε ένα insert δεν δίνει id. Ο **SQL Server** το γράφει ως `IDENTITY`. Η **MySQL** το γράφει ως `AUTO_INCREMENT`.

Για να επιβάλλει γρήγορα τη μοναδικότητα, η PostgreSQL δημιουργεί ένα index για κάθε primary key και κάθε constraint `unique`. Θα δεις σε λίγο τι είναι ένα index. Για τώρα, δες τη λίστα τους με το `\di`, μια εντολή του psql:

```text
 public | tasks_pkey      | index | postgres | tasks | ...
 public | users_email_key | index | postgres | users | ...
 public | users_pkey      | index | postgres | users | ...
```

Το `users_email_key` προέρχεται από το `email text not null unique`.

Ένα **foreign key** λέει ότι η τιμή μιας στήλης πρέπει να υπάρχει στο key ενός άλλου πίνακα. Το `assignee_id integer references users (id)` σημαίνει ότι κάθε `assignee_id` που δεν είναι null πρέπει να είναι το id ενός πραγματικού χρήστη. Η PostgreSQL το επιβάλλει σε κάθε εγγραφή. Δοκίμασε να αναθέσεις μια εργασία σε χρήστη που δεν υπάρχει:

```sql
insert into tasks (title, assignee_id) values ('Ghost task', 99999);
```

```text
ERROR:  insert or update on table "tasks" violates foreign key constraint "tasks_assignee_id_fkey"
DETAIL:  Key (assignee_id)=(99999) is not present in table "users".
```

Δουλεύει και προς την άλλη κατεύθυνση: δεν μπορείς να σβήσεις έναν χρήστη που έχει ακόμα εργασίες.

```sql
delete from users where id = 7;
```

```text
ERROR:  update or delete on table "users" violates foreign key constraint "tasks_assignee_id_fkey" on table "tasks"
DETAIL:  Key (id)=(7) is still referenced from table "tasks".
```

Πολλοί developers υποθέτουν ότι όταν δηλώνεις ένα foreign key δημιουργείται και ένα index πάνω του. Στην PostgreSQL δεν δημιουργείται. Το `\d tasks` περιγράφει τον πίνακα:

```text
Indexes:
    "tasks_pkey" PRIMARY KEY, btree (id)
Foreign-key constraints:
    "tasks_assignee_id_fkey" FOREIGN KEY (assignee_id) REFERENCES users(id)
```

Υπάρχει index στο `id`, και κανένα στο `assignee_id`. Ούτε ο **SQL Server** δημιουργεί. Η **MySQL** με την προεπιλεγμένη storage engine της, την InnoDB, δημιουργεί ένα όταν δεν υπάρχει κατάλληλο index. Αυτό το index που λείπει είναι όλη η ιστορία της αρχής. Όπως θα δεις, το index που λείπει μετράει και για το delete που μόλις δοκίμασες.

## Joins {#joins}

Οι εργασίες αποθηκεύουν το id του assignee, αλλά το task board δείχνει ονόματα. Ένα **join** συνδυάζει γραμμές από δύο πίνακες. Αυτό εδώ ζευγαρώνει κάθε εργασία με τη γραμμή του assignee της:

```sql
select t.id, t.title, u.name
from tasks t
join users u on u.id = t.assignee_id;
```

Τα `t` και `u` είναι σύντομα ονόματα για τους πίνακες. Το `on` λέει ποιες γραμμές ανήκουν μαζί. Αυτό το query επιστρέφει 900.174 γραμμές, όχι 1.000.000. Ένα απλό `join`, που λέγεται και **inner join**, κρατά μόνο τις εργασίες που βρήκαν χρήστη που ταιριάζει, οπότε οι εργασίες χωρίς ανάθεση εξαφανίζονται.

Ένα **left join** κρατά κάθε γραμμή από τον αριστερό πίνακα, τις εργασίες, και γεμίζει τις στήλες του χρήστη με null όπου δεν υπάρχει αντιστοίχιση:

```sql
select t.id, t.title, u.name
from tasks t
left join users u on u.id = t.assignee_id;
```

Αυτό επιστρέφει και τις 1.000.000 εργασίες. Τώρα η παγίδα. Ας πούμε ότι το task board πρέπει να κρύβει τα ονόματα των ανενεργών χρηστών. Προσθέτεις μια συνθήκη:

```sql
select t.id, t.title, u.name
from tasks t
left join users u on u.id = t.assignee_id
where u.active;
```

Αυτό επιστρέφει 810.190 γραμμές. Οι εργασίες χωρίς ανάθεση χάθηκαν ξανά, και μαζί τους οι εργασίες των ανενεργών χρηστών. Βάλε `explain` μπροστά από το query για να δεις τι σχεδιάζει να κάνει η PostgreSQL. Το plan λέει `Hash Join`, όχι `Hash Left Join`. Η PostgreSQL μετέτρεψε το left join σου σε inner join.

Ο λόγος είναι η σειρά με την οποία γίνονται τα πράγματα. Οι συνθήκες στο `on` αποφασίζουν ποιες γραμμές ταιριάζουν κατά το join. Οι συνθήκες στο `where` φιλτράρουν το αποτέλεσμα του join μετά, και κρατούν μόνο τις γραμμές όπου η συνθήκη είναι αληθής. Για μια εργασία χωρίς ανάθεση, το `u.active` είναι null, οπότε το `where` πετάει τη γραμμή. Η PostgreSQL βλέπει ότι καμία γραμμή με null στις στήλες του χρήστη δεν θα μπορούσε να περάσει αυτό το φίλτρο, οπότε απλώς σχεδιάζει ένα inner join.

Η διόρθωση εξαρτάται από το τι εννοούσες:

- **Κράτα κάθε εργασία, αλλά μη δείχνεις όνομα για τους ανενεργούς χρήστες:** μετάφερε τη συνθήκη μέσα στο join, `left join users u on u.id = t.assignee_id and u.active`. Αυτό επιστρέφει και τις 1.000.000 γραμμές.
- **Κρύψε τις εργασίες των ανενεργών χρηστών, αλλά κράτα αυτές χωρίς ανάθεση:** πες ακριβώς αυτό, `where t.assignee_id is null or u.active`. Αυτό επιστρέφει 910.016 γραμμές.

## Πώς αποθηκεύει η PostgreSQL τις γραμμές, και το πρώτο plan {#how-postgresql-stores-rows-and-the-first-plan}

Για να καταλάβεις γιατί το query της αρχής διαβάζει κάθε σελίδα, πρέπει να ξέρεις πού ζουν οι γραμμές.

Η PostgreSQL αποθηκεύει τις γραμμές ενός πίνακα σε ένα αρχείο χωρισμένο σε **σελίδες** (pages) των 8 kB. Μια σελίδα χωράει όσες γραμμές μπορεί, εδώ περίπου εκατό. Οι γραμμές δεν κρατιούνται με κάποια συγκεκριμένη σειρά. Μια νέα γραμμή μπαίνει όπου υπάρχει χώρος. Αυτή η διάταξη λέγεται **heap**. Ο πίνακας των εργασιών είναι 80 MB σε 10.205 σελίδες. Κάθε γραμμή έχει μια κρυφή στήλη, το `ctid`, με τη θέση της:

```sql
select ctid, id, title from tasks order by id limit 3;
```

```text
 ctid  | id |           title
-------+----+----------------------------
 (0,1) |  1 | Update the search page #1
 (0,2) |  2 | Plan the search page #2
 (0,3) |  3 | Document the login form #3
```

Το `(0,1)` σημαίνει σελίδα 0, θέση 1.

Χωρίς index στο `assignee_id`, η PostgreSQL έχει μόνο έναν τρόπο να βρει τις εργασίες του χρήστη 7: να διαβάσει κάθε σελίδα και να ελέγξει κάθε γραμμή. Αυτό είναι ένα **sequential scan**. Μπορείς να το δεις να συμβαίνει με το `explain analyze`, που τρέχει το query και αναφέρει τι έκανε η PostgreSQL. Η PostgreSQL συνήθως μοιράζει ένα μεγάλο scan σε πολλές διεργασίες. Κλείσε το για λίγο, ώστε το πρώτο plan να είναι πιο απλό:

```sql
set max_parallel_workers_per_gather = 0;

explain analyze
select id, title, due_on
from tasks
where assignee_id = 7 and not done
order by due_on
limit 20;
```

```text
 Limit  (cost=22709.90..22709.95 rows=20 width=38) (actual time=54.936..54.939 rows=20.00 loops=1)
   Buffers: shared hit=10205
   ->  Sort  (cost=22709.90..22710.36 rows=184 width=38) (actual time=54.935..54.936 rows=20.00 loops=1)
         Sort Key: due_on
         Sort Method: top-N heapsort  Memory: 27kB
         Buffers: shared hit=10205
         ->  Seq Scan on tasks  (cost=0.00..22705.00 rows=184 width=38) (actual time=0.275..54.891 rows=160.00 loops=1)
               Filter: ((NOT done) AND (assignee_id = 7))
               Rows Removed by Filter: 999840
               Buffers: shared hit=10205
 Planning Time: 0.058 ms
 Execution Time: 54.955 ms
```

Η ενότητα [Πώς διαβάζεις ένα query plan](#reading-a-query-plan) περνά από κάθε αριθμό. Για τώρα, διάβασέ το από κάτω προς τα πάνω:

- Το **`Seq Scan on tasks`** διάβασε τον πίνακα. Το `Rows Removed by Filter: 999840` λέει ότι κοίταξε ένα εκατομμύριο γραμμές και κράτησε 160. Το `Buffers: shared hit=10205` λέει ότι άγγιξε και τις 10.205 σελίδες.
- Το **`Sort`** ταξινόμησε αυτές τις 160 γραμμές με βάση το `due_on`.
- Το **`Limit`** κράτησε τις πρώτες 20.

Τώρα ενεργοποίησε ξανά το παράλληλο scan με `reset max_parallel_workers_per_gather;` και τρέξε το ίδιο `explain analyze`:

```text
 Limit  (actual time=29.780..32.015 rows=20.00 loops=1)
   ->  Sort  (actual time=29.779..32.012 rows=20.00 loops=1)
         ->  Gather  (actual time=0.440..31.951 rows=160.00 loops=1)
               Workers Planned: 2
               Workers Launched: 2
               ->  Parallel Seq Scan on tasks  (actual time=0.815..27.285 rows=53.33 loops=3)
                     Rows Removed by Filter: 333280
                     Buffers: shared hit=10205
 Execution Time: 32.035 ms
```

(Οι εκτιμήσεις κόστους έχουν κοπεί.) Το `loops=3` σημαίνει ότι τρεις διεργασίες έκαναν scan η καθεμία στο ένα τρίτο του πίνακα. Το `rows=53.33` είναι ο μέσος όρος ανά διεργασία. Το `Gather` μάζεψε τα αποτελέσματά τους. Το παράλληλο plan είναι πιο γρήγορο, 32 ms αντί για 55. Είναι όμως η ίδια ποσότητα δουλειάς, και οι 10.205 σελίδες, μοιρασμένη στα τρία. Το υπόλοιπο άρθρο χρησιμοποιεί την προεπιλεγμένη παράλληλη ρύθμιση.

**SQL Server και MySQL:** και οι δύο συνήθως αποθηκεύουν τις γραμμές ενός πίνακα μέσα στο index του primary key του αντί σε ένα heap. Αυτό λέγεται **clustered index**. Το primary key του SQL Server παίρνει ένα από προεπιλογή. Η InnoDB της MySQL αποθηκεύει πάντα τους πίνακες με αυτόν τον τρόπο. Οι ιδέες παρακάτω για το πώς βρίσκεις γραμμές μέσω ενός index ισχύουν κι εκεί.

## Πώς ένα B-tree index βρίσκει γραμμές {#how-a-b-tree-index-finds-rows}

Ένα **index** είναι μια ξεχωριστή δομή που κρατά ένα αντίγραφο μίας ή περισσότερων στηλών, ταξινομημένο, και κάθε τιμή δείχνει στη θέση της γραμμής μέσα στον πίνακα. Το προεπιλεγμένο είδος της PostgreSQL είναι το **B-tree**. Ένα B-tree αποθηκεύει τις ταξινομημένες καταχωρήσεις σε σελίδες. Πάνω από αυτές υπάρχουν μερικά επίπεδα σελίδων που δουλεύουν σαν πίνακας περιεχομένων. Κάθε καταχώρηση σε αυτές τις πάνω σελίδες λέει ποια σελίδα από κάτω καλύπτει ποιο εύρος τιμών.

```mermaid
flowchart TD
    Root["Σελίδα ρίζας: ποια σελίδα καλύπτει ποιο εύρος ids"]
    I1["Εσωτερική σελίδα: ids 1 έως 500.000"]
    I2["Εσωτερική σελίδα: ids 500.001 έως 1.000.000"]
    L1["Σελίδα φύλλου: το id 41 βρίσκεται στο (0,41) …"]
    L2["Σελίδα φύλλου: …"]
    H["Σελίδα 0 του πίνακα: η ίδια η γραμμή"]
    Root --> I1
    Root --> I2
    I1 --> L1
    I1 --> L2
    L1 --> H
```

Το διάγραμμα είναι απλοποιημένο: κάθε σελίδα ενός πραγματικού index χωράει εκατοντάδες καταχωρήσεις, και γι' αυτό αρκούν λίγα επίπεδα. Το index του primary key σε ένα εκατομμύριο εργασίες έχει τρία επίπεδα. Για να βρει την εργασία 41, η PostgreSQL:

1. διαβάζει τη σελίδα ρίζας (root)
2. ακολουθεί την καταχώρηση που δείχνει στη σωστή σελίδα του επόμενου επιπέδου
3. από εκεί, ακολουθεί την καταχώρηση που δείχνει στη σελίδα φύλλου (leaf) με το 41 και τη θέση της γραμμής του
4. διαβάζει εκείνη τη μία σελίδα του πίνακα

Αυτό είναι το plan για αυτή την αναζήτηση:

```sql
explain analyze select id, title, done from tasks where id = 41;
```

```text
 Index Scan using tasks_pkey on tasks  (cost=0.42..8.44 rows=1 width=35) (actual time=0.006..0.006 rows=1.00 loops=1)
   Index Cond: (id = 41)
   Index Searches: 1
   Buffers: shared hit=4
 Execution Time: 0.012 ms
```

Τέσσερις σελίδες αντί για 10.205: τρία επίπεδα του index και μία σελίδα του πίνακα. Επειδή οι καταχωρήσεις είναι ταξινομημένες, η ίδια διαδρομή δουλεύει για:

- ισότητα (`id = 41`)
- εύρη (`id between 100 and 200`: βρες την πρώτη τιμή, μετά διάβασε διαδοχικά τις σελίδες φύλλων)
- ταξινόμηση (`order by id`: οι σελίδες φύλλων είναι ήδη στη σειρά)

Τώρα δημιούργησε ένα index στο `assignee_id` και τρέξε ξανά το query της αρχής:

```sql
create index tasks_assignee_id_idx on tasks (assignee_id);
```

```text
 Limit  (actual time=0.859..0.862 rows=20.00 loops=1)
   ->  Sort  (actual time=0.859..0.860 rows=20.00 loops=1)
         Sort Key: due_on
         ->  Bitmap Heap Scan on tasks  (actual time=0.285..0.830 rows=160.00 loops=1)
               Recheck Cond: (assignee_id = 7)
               Filter: (NOT done)
               Rows Removed by Filter: 728
               Heap Blocks: exact=856
               Buffers: shared hit=860
               ->  Bitmap Index Scan on tasks_assignee_id_idx  (actual time=0.194..0.195 rows=888.00 loops=1)
                     Index Cond: (assignee_id = 7)
 Execution Time: 0.872 ms
```

Τι να προσέξεις:

- Το **`Bitmap Index Scan`** βρήκε και τις 888 εργασίες του χρήστη 7 στο index και μάζεψε τις θέσεις τους.
- Το **`Bitmap Heap Scan`** διάβασε μετά τις 856 σελίδες του πίνακα όπου βρίσκονται αυτές οι γραμμές, κάθε σελίδα μία φορά και με τη σειρά των σελίδων. Αυτό είναι φθηνότερο από το να πηδάει στον πίνακα από γραμμή σε γραμμή.
- **`Filter: (NOT done)` με `Rows Removed by Filter: 728`**: το index ξέρει μόνο το `assignee_id`, οπότε το `not done` έπρεπε ακόμα να ελεγχθεί σε κάθε γραμμή.
- Ταξινομεί ακόμα 160 γραμμές για να κρατήσει 20. Αυτό διορθώνει η επόμενη ενότητα.

## Indexes με περισσότερες από μία στήλες {#indexes-with-more-than-one-column}

Ένα index μπορεί να καλύπτει πολλές στήλες. Ένα index στο `(assignee_id, due_on)` είναι ταξινομημένο πρώτα με βάση το `assignee_id` και, για κάθε assignee, με βάση το `due_on`, όπως ένας τηλεφωνικός κατάλογος ταξινομημένος με το επώνυμο και μετά με το όνομα. Αντικατέστησε το index της μίας στήλης με το index στο `(assignee_id, due_on)`:

```sql
create index tasks_assignee_id_due_on_idx on tasks (assignee_id, due_on);
drop index tasks_assignee_id_idx;
```

```text
 Limit  (actual time=0.022..0.070 rows=20.00 loops=1)
   Buffers: shared hit=119
   ->  Index Scan using tasks_assignee_id_due_on_idx on tasks  (actual time=0.022..0.068 rows=20.00 loops=1)
         Index Cond: (assignee_id = 7)
         Filter: (NOT done)
         Rows Removed by Filter: 96
         Index Searches: 1
         Buffers: shared hit=119
 Execution Time: 0.080 ms
```

Δεν υπάρχει πια `Sort`. Οι καταχωρήσεις του χρήστη 7 είναι ήδη στο index με τη σειρά της προθεσμίας. Έτσι η PostgreSQL τις διατρέχει με χρονολογική σειρά, από την πρώτη προθεσμία, και προσπερνά τις ολοκληρωμένες. Σταματά μόλις έχει 20 γραμμές. Αυτά είναι τα 0,08 ms και οι 119 σελίδες της αρχής.

Η σειρά των στηλών προκύπτει από τον τρόπο που είναι ταξινομημένο το index. Βάλε πρώτα τις στήλες που συγκρίνεις με `=`, και μετά τη στήλη με την οποία ταξινομείς ή συγκρίνεις με εύρος. Ένα index στο `(due_on, assignee_id)` θα ήταν ταξινομημένο πρώτα με την ημερομηνία, με τις εργασίες του χρήστη 7 σκορπισμένες σε όλο το μήκος του. Επίσης, επειδή το `(assignee_id, due_on)` ξεκινά με το `assignee_id`, εξυπηρετεί και queries μόνο στο `assignee_id`. Γι' αυτό μπορούσε να φύγει το index της μίας στήλης.

Συχνά θα διαβάσεις ότι ένα index δύο στηλών είναι άχρηστο αν το query δεν φιλτράρει με την πρώτη του στήλη. Η PostgreSQL 18 μπορεί να το χρησιμοποιήσει παρ' όλα αυτά, με μια τεχνική που λέγεται **skip scan**:

```sql
explain analyze select id, title from tasks where due_on = '2026-03-01';
```

```text
 Bitmap Heap Scan on tasks  (actual time=1.907..2.645 rows=1104.00 loops=1)
   Recheck Cond: (due_on = '2026-03-01'::date)
   ->  Bitmap Index Scan on tasks_assignee_id_due_on_idx  (actual time=1.804..1.804 rows=1104.00 loops=1)
         Index Cond: (due_on = '2026-03-01'::date)
         Index Searches: 1002
 Execution Time: 2.701 ms
```

Το `Index Searches: 1002` δείχνει πώς. Η PostgreSQL έψαξε στο index περίπου μία φορά για κάθε διαφορετικό `assignee_id`, περίπου χίλια, και σε καθένα έψαξε εκείνη την ημερομηνία. Αυτό αξίζει μόνο επειδή υπάρχουν μόλις χίλιοι διαφορετικοί assignees. Με ένα εκατομμύριο διαφορετικές τιμές στην πρώτη στήλη θα ήταν ένα εκατομμύριο αναζητήσεις. Γι' αυτό διάλεγε ακόμα τη σειρά των στηλών με βάση τα queries που πραγματικά τρέχεις. Η **MySQL 8.4** έχει κι αυτή skip scan.

Καμιά φορά το ίδιο το index περιέχει κάθε στήλη που χρειάζεται ένα query:

```sql
explain analyze select due_on from tasks where assignee_id = 7;
```

```text
 Index Only Scan using tasks_assignee_id_due_on_idx on tasks  (actual time=0.013..0.115 rows=888.00 loops=1)
   Index Cond: (assignee_id = 7)
   Heap Fetches: 82
```

Ένα **index-only scan** διαβάζει το `due_on` κατευθείαν από το index. Το `Heap Fetches: 82` λέει ότι το scan επισκέφτηκε παρ' όλα αυτά τον πίνακα για 82 γραμμές. Η PostgreSQL κρατά έναν χάρτη με τις σελίδες του πίνακα που είναι γνωστό ότι περιέχουν μόνο γραμμές ορατές σε κάθε transaction. Μόνο για αυτές τις σελίδες αρκεί να διαβάσει η PostgreSQL το index, χωρίς να διαβάσει τη σελίδα του πίνακα. Το `VACUUM`, που η PostgreSQL το τρέχει και αυτόματα στο παρασκήνιο, κρατά αυτόν τον χάρτη ενημερωμένο.

## Πώς διαβάζεις ένα query plan {#reading-a-query-plan}

Πριν τρέξει ένα query, ο **planner** της PostgreSQL εξετάζει διάφορους τρόπους να το εκτελέσει και διαλέγει αυτόν που εκτιμά ως φθηνότερο. Το `explain` δείχνει αυτό το plan. Το `explain analyze` επιπλέον τρέχει το query και προσθέτει τι συνέβη στην πραγματικότητα. Ένα plan είναι ένα δέντρο. Κάθε κόμβος με εσοχή παίρνει γραμμές από τους κόμβους κάτω του, οπότε διάβασέ το από τον πιο εσωτερικό κόμβο προς τα έξω.

Σε κάθε κόμβο:

- Το **`cost=0.42..8.44`** είναι η εκτίμηση του planner σε αυθαίρετες μονάδες: το κόστος πριν βγει η πρώτη γραμμή, και μετά το κόστος για όλες τις γραμμές. Είναι χρήσιμο μόνο για να συγκρίνεις plans για το ίδιο query.
- Το **`rows=184`** μέσα στην πρώτη παρένθεση είναι η εκτίμηση του planner για το πόσες γραμμές επιστρέφει ο κόμβος. Το **`actual … rows=160.00`** είναι αυτό που βγήκε πραγματικά.
- Το **`loops`** είναι πόσες φορές έτρεξε ο κόμβος. Με παράλληλους workers ή με κάποια joins, το `rows` είναι ο μέσος όρος ανά loop.
- Το **`Buffers: shared hit=…`** μετρά τις σελίδες που διαβάστηκαν από τη μνήμη της PostgreSQL. Το `read=…` σημαίνει σελίδες που χρειάστηκε να έρθουν από τον δίσκο ή από το λειτουργικό σύστημα. Η PostgreSQL 18 δείχνει τα buffers από προεπιλογή.
- Το **`Rows Removed by Filter`** μετρά τις γραμμές που διαβάστηκαν και μετά πετάχτηκαν. Ένας μεγάλος αριθμός εδώ, δίπλα σε ένα μικρό αποτέλεσμα, είναι το κλασικό σημάδι ενός index που λείπει.
- Τα **`Planning Time`** και **`Execution Time`** στο τέλος δείχνουν τον χρόνο που πέρασε στον server (wall-clock time).

Δύο προειδοποιήσεις. Το `explain analyze` τρέχει πραγματικά την εντολή. Γι' αυτό, για ένα `update` ή `delete`, τρέξ' το μέσα σε ένα transaction και μετά κάνε `rollback` για να αναιρέσεις τις αλλαγές:

```sql
begin;
explain analyze delete from tasks where id = 41;
rollback;
```

Επίσης, στο plan, το `~~*` είναι ο τρόπος που η PostgreSQL τυπώνει το `ilike`.

### Όταν η εκτίμηση είναι λάθος {#when-the-estimate-is-wrong}

Οι εκτιμήσεις του planner βγαίνουν από **στατιστικά** (statistics): δείγματα των τιμών κάθε στήλης, που τα μαζεύει η εντολή `analyze`. Η PostgreSQL τρέχει το `analyze` αυτόματα στο παρασκήνιο, αλλά όχι αμέσως. Κάνε import 300.000 εργασίες για τον χρήστη 7 και ρώτα αμέσως:

```sql
begin;
insert into tasks (title, assignee_id, due_on)
select 'Imported task #' || n, 7, date '2026-06-01' from generate_series(1, 300000) as n;

explain analyze select id, title, due_on from tasks where assignee_id = 7;
```

```text
 Bitmap Heap Scan on tasks  (cost=21.27..3459.41 rows=1141 width=38) (actual time=6.345..41.732 rows=300888.00 loops=1)
```

Ο planner περίμενε 1.141 γραμμές και πήρε 300.888, επειδή τα στατιστικά του περιγράφουν ακόμα τον πίνακα πριν από το import. Τρέξε `analyze tasks;` και η εκτίμηση γίνεται `rows=304417`. Εδώ το plan έτυχε να μείνει ίδιο. Μια λάθος εκτίμηση όμως είναι ο τρόπος με τον οποίο ο planner καταλήγει να διαλέξει ένα plan που είναι αργό για τα πραγματικά δεδομένα. Όταν ο εκτιμώμενος και ο πραγματικός αριθμός γραμμών διαφέρουν κατά τάξεις μεγέθους, υποψιάσου ότι τα στατιστικά είναι παλιά. Τρέξε εσύ `analyze` μετά από ένα μαζικό import. Τελείωσε το πείραμα με `rollback;`.

**SQL Server και MySQL:** το SQL Server Management Studio δείχνει τις ίδιες πληροφορίες ως actual execution plan. Η MySQL έχει κι αυτή `explain analyze`, με διαφορετική μορφή εξόδου.

## Όταν ο planner δεν χρησιμοποιεί το index σου {#when-the-planner-doesnt-use-your-index}

Είναι φυσικό να περιμένεις ότι ένα index κάνει πάντα ένα query πιο γρήγορο, και ότι η PostgreSQL θα το χρησιμοποιεί πάντα όταν υπάρχει. Κανένα από τα δύο δεν ισχύει. Ο planner συνήθως έχει δίκιο όταν προσπερνά το index.

**Μικροσκοπικοί πίνακες.** Δημιούργησε έναν πίνακα με tags που έχει τρεις γραμμές:

```sql
create table tags (id integer generated always as identity primary key, name text not null);
insert into tags (name) values ('frontend'), ('backend'), ('bug');
analyze tags;
```

Χωράει σε μία σελίδα. Ακόμα και με το index του primary key του, το `select * from tags where id = 3` παίρνει `Seq Scan`. Η ανάγνωση μίας σελίδας είναι φθηνότερη από τη διάσχιση ενός index για να βρεις την ίδια σελίδα.

**Συνθήκες που ταιριάζουν στις περισσότερες γραμμές.** Το 80% των εργασιών είναι ολοκληρωμένες. Πρόσθεσε ένα index με `create index on tasks (done);`. Το `select id from tasks where done` παίρνει ακόμα `Seq Scan` και κάνει 96 ms. Μπορείς να απαγορεύσεις τα sequential scans ως πείραμα με `set enable_seqscan = off`. Το plan με το index, που το επιβάλλεις έτσι, κάνει 117 ms. Όταν ένα query χρειάζεται το μεγαλύτερο μέρος του πίνακα, η ανάγνωση του πίνακα από την αρχή ως το τέλος κερδίζει τα πήγαινε-έλα ανάμεσα στο index και τον πίνακα. Χρησιμοποίησε το `enable_seqscan` μόνο για πειράματα, ποτέ για να διορθώσεις ένα query.

**Μια συνάρτηση στη στήλη με το index.** Πρόσθεσε ένα index με `create index on tasks (created_at);`. Αν ψάξεις τις εργασίες που δημιουργήθηκαν μια συγκεκριμένη μέρα με αυτόν τον τρόπο, το index αγνοείται:

```sql
select id, title from tasks where created_at::date = '2026-03-01';
```

```text
 Parallel Seq Scan on tasks
   Filter: ((created_at)::date = '2026-03-01'::date)
   Rows Removed by Filter: 332828
 Execution Time: 69.468 ms
```

Το index είναι ταξινομημένο με βάση το `created_at`, όχι με βάση το `created_at::date`, οπότε δεν μπορεί να απαντήσει σε μια ερώτηση για την τιμή μετά τη μετατροπή. Ρώτα για την ίδια τη στήλη, με ένα εύρος:

```sql
select id, title from tasks
where created_at >= '2026-03-01T00:00:00Z' and created_at < '2026-03-02T00:00:00Z';
```

```text
 Bitmap Heap Scan on tasks
   ->  Bitmap Index Scan on tasks_created_at_idx
 Execution Time: 1.566 ms
```

Ίσως δοκιμάσεις να βάλεις index στην τιμή μετά τη μετατροπή, με `create index on tasks ((created_at::date))`. Η PostgreSQL αρνείται: `functions in index expression must be marked IMMUTABLE`. Η ημερολογιακή μέρα στην οποία πέφτει μια χρονική στιγμή εξαρτάται από τη ζώνη ώρας της συνεδρίας, οπότε η ίδια γραμμή θα μπορούσε να δώσει διαφορετικές απαντήσεις. Ένα index δεν μπορεί να αποθηκεύσει μια απάντηση που αλλάζει. Το εύρος παραπάνω δίνει τα όριά του ως χρονικές στιγμές, με το `Z` να σημαίνει UTC. Έτσι το εύρος δεν εξαρτάται από τη ζώνη ώρας της συνεδρίας, και γι' αυτό είναι η σωστή διόρθωση εδώ. Για συναρτήσεις που δίνουν πάντα το ίδιο αποτέλεσμα, όπως το `lower(email)`, δουλεύει ένα index στην έκφραση, `create index on users (lower(email))`.

**Ένα wildcard στην αρχή ενός pattern.** Το `title ilike '%login%'` μπορεί να ταιριάξει οπουδήποτε στον τίτλο, οπότε η ταξινομημένη σειρά ενός B-tree index στο `title` δεν βοηθά να βρεθεί. Το extension `pg_trgm` προσθέτει είδη index που μπορούν. Είναι εκτός του σκοπού αυτού του άρθρου.

## Το LIMIT και το κόστος των indexes {#limit-and-the-cost-of-indexes}

Πολλοί πιστεύουν ότι το `limit` κάνει ένα query φθηνό, επειδή επιστρέφει μόνο λίγες γραμμές. Το κόστος του εξαρτάται από το πόσες γραμμές πρέπει να κοιτάξει η PostgreSQL για να βρει αυτές τις λίγες.

Οι 20 νεότερες εργασίες, χωρίς index στο `created_at`:

```sql
select id, title from tasks order by created_at desc limit 20;
```

Η PostgreSQL πρέπει να διαβάσει και τις 1.000.000 γραμμές για να ξέρει ποιες 20 είναι οι νεότερες: 77 έως 85 ms. Με ένα index στο `created_at`, διαβάζει το index από το τέλος, `Index Scan Backward`, και σταματά μετά από 20 καταχωρήσεις: 0,03 ms.

Η αναζήτηση στους τίτλους είναι πιο απρόσμενη. Με `limit 20` και `order by id`, η PostgreSQL διατρέχει το primary key με τη σειρά των ids και ελέγχει κάθε τίτλο μέχρι να βρει 20 που ταιριάζουν:

| Όρος αναζήτησης | Γραμμές που χρειάστηκε να κοιτάξει | Χρόνος |
|---|---|---|
| `login`, σε περίπου 1 στους 10 τίτλους | 214 | 0,22 ms |
| `audit`, σε 20 τίτλους | και τις 1.000.000 | 440 ms |

Ίδιο query, ίδιο `limit`, και η μία αναζήτηση παίρνει δύο χιλιάδες φορές περισσότερο χρόνο από την άλλη, μόνο εξαιτίας του πόσο συχνή είναι η λέξη.

### Τι κοστίζουν τα indexes {#what-indexes-cost}

Κάθε index κάνει κάποιες αναγνώσεις πιο γρήγορες και κάθε εγγραφή πιο αργή. Ο λόγος είναι ότι καθεμία από αυτές τις εντολές πρέπει να ενημερώσει και κάθε index του πίνακα:

- `insert`
- `update`
- `delete`

Εισαγωγή 100.000 γραμμών σε ένα αντίγραφο του πίνακα των εργασιών:

| Indexes στον πίνακα | Χρόνος εισαγωγής |
|---|---|
| Μόνο το primary key | περίπου 0,2 s |
| Και επιπλέον `(assignee_id, due_on)` και `created_at` | περίπου 0,47 s |
| Και επιπλέον ένα στο `title` | περίπου 1,1 s |

Πιάνουν επίσης χώρο: το index `(assignee_id, due_on)` σε ένα εκατομμύριο εργασίες είναι 18 MB, δίπλα σε έναν πίνακα 80 MB.

Κάποια indexes όμως αποδίδουν και στις εγγραφές. Θυμάσαι το delete που αρνήθηκε το foreign key; Αφού φύγουν οι εργασίες ενός χρήστη, η διαγραφή του χρήστη κάνει ακόμα την PostgreSQL να ελέγξει ότι καμία εργασία δεν αναφέρεται σε αυτόν. Αυτός ο έλεγχος είναι μια αναζήτηση στον `tasks` με βάση το `assignee_id`. Το `explain analyze` τον αναφέρει σε ξεχωριστή γραμμή:

```sql
begin;
delete from tasks where assignee_id = 13;
explain analyze delete from users where id = 13;
rollback;
```

```text
 Trigger for constraint tasks_assignee_id_fkey: time=61.341 calls=1
```

61 ms χωρίς index στο `assignee_id`, επειδή ο έλεγχος διάβασε ολόκληρο τον πίνακα των εργασιών. Με το index `(assignee_id, due_on)`, η ίδια γραμμή λέει 0,7 ms.

Άρα βάλε indexes για τα queries που πραγματικά τρέχει το API σου. Αυτό περιλαμβάνει τις στήλες των foreign keys που χρησιμοποιείς σε joins ή που ελέγχει η PostgreSQL όταν διαγράφεις από τον πίνακα στον οποίο δείχνουν. Μην προσθέτεις indexes «για καλό και για κακό». Κάθε index πρέπει να ξεπληρώνει αυτό που κοστίζει σε κάθε εγγραφή.

## Queries από C# {#queries-from-c}

Τώρα το API. Δημιούργησε ένα project και πρόσθεσε το πακέτο του Npgsql για dependency injection, που φέρνει μαζί και το ίδιο το Npgsql:

```bash
dotnet new web -o TaskBoard
cd TaskBoard
dotnet add package Npgsql.DependencyInjection --version 10.0.3
```

Κάνε register ένα **data source**, το αντικείμενο του Npgsql που κρατά το connection string και ένα pool από ανοιχτές συνδέσεις:

```csharp
using Npgsql;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddNpgsqlDataSource("Host=localhost;Port=55460;Username=postgres;Database=taskboard");

var app = builder.Build();
```

Το `AddNpgsqlDataSource` κάνει register το data source ως singleton. Το data source μπορεί με ασφάλεια να μοιράζεται ανάμεσα σε ταυτόχρονα requests. Αυτό το μοίρασμα είναι και το νόημά του: κάθε εντολή δανείζεται μια ανοιχτή σύνδεση από το pool του και την επιστρέφει, οπότε τα requests δεν πληρώνουν για νέα σύνδεση κάθε φορά. Μια πραγματική εφαρμογή διαβάζει το connection string από τη ρύθμιση, αντί να γράφει τον κωδικό μέσα στον κώδικα.

Το `TaskItem` είναι το record από τα προηγούμενα άρθρα, `public record TaskItem(int Id, string Title, bool Done);`. Αυτό είναι το endpoint για μία εργασία:

```csharp
app.MapGet("/tasks/{id:int}", async (int id, NpgsqlDataSource db, CancellationToken cancellationToken) =>
{
    await using var command = db.CreateCommand("select id, title, done from tasks where id = $1");
    command.Parameters.Add(new() { Value = id });

    await using var reader = await command.ExecuteReaderAsync(cancellationToken);
    if (!await reader.ReadAsync(cancellationToken))
    {
        return Results.NotFound();
    }

    var task = new TaskItem(reader.GetInt32(0), reader.GetString(1), reader.GetBoolean(2));
    return Results.Ok(task);
});
```

Τι να προσέξεις:

- Το **`$1`** είναι μια **παράμετρος** (parameter): ένα placeholder για μια τιμή που στέλνεται χωριστά από το κείμενο του SQL. Το `Parameters.Add` δίνει την τιμή της. Το `$1` είναι η σύνταξη που χρησιμοποιεί η ίδια η PostgreSQL για placeholders. Αυτή προτείνει και το Npgsql. Το Npgsql δέχεται επίσης παραμέτρους με όνομα όπως το `@id`, που τις ξαναγράφει σε `$1` πριν τις στείλει.
- Το **`ExecuteReaderAsync`** στέλνει το query και επιστρέφει έναν reader. Κάθε `ReadAsync` προχωρά στην επόμενη γραμμή και επιστρέφει `false` όταν δεν υπάρχουν άλλες. Το `GetInt32(0)` διαβάζει την πρώτη στήλη της τρέχουσας γραμμής.
- Το **`await using`** επιστρέφει την εντολή και τη σύνδεση του reader στο pool όταν τελειώσει ο handler.
- Το **`cancellationToken`** είναι το token του request, και περνά σε κάθε κλήση που το δέχεται.

```bash
curl http://localhost:5000/tasks/41
```

```text
{"id":41,"title":"Write the API docs #41","done":false}
```

Το token μετράει περισσότερο με μια βάση δεδομένων απ' ό,τι οπουδήποτε αλλού, επειδή ένα query συνεχίζει να δουλεύει στον server ακόμα κι όταν κανείς δεν περιμένει πια την απάντησή του. Αυτό είναι ένα report που είναι αργό επίτηδες. Το `pg_sleep(5)` κάνει την PostgreSQL να περιμένει πέντε δευτερόλεπτα:

```csharp
app.MapGet("/tasks/report", async (NpgsqlDataSource db, CancellationToken cancellationToken) =>
{
    await using var command = db.CreateCommand("select pg_sleep(5)");
    await command.ExecuteNonQueryAsync(cancellationToken);
    return "report ready\n";
});
```

Ζήτα το, αλλά τα παράτα μετά από ένα δευτερόλεπτο με `curl --max-time 1 http://localhost:5000/tasks/report`. Όταν ο client αποσυνδεθεί, το token πυροδοτείται. Το Npgsql το βλέπει και ζητά από την PostgreSQL να ακυρώσει την εντολή που τρέχει. Το log της PostgreSQL, που το βλέπεις με `docker logs taskboard-db`, το δείχνει:

```text
ERROR:  canceling statement due to user request
STATEMENT:  select pg_sleep(5)
```

Η PostgreSQL σταμάτησε να εκτελεί το query μετά από ένα δευτερόλεπτο αντί για πέντε. Χωρίς το token, θα συνέχιζε για όλα τα πέντε δευτερόλεπτα για έναν client που είχε ήδη αποσυνδεθεί.

## Το SQL injection και τι διορθώνουν οι παράμετροι {#sql-injection-and-what-parameters-fix}

Αυτό είναι ένα endpoint αναζήτησης γραμμένο με τον προφανή τρόπο, κολλώντας τον όρο αναζήτησης μέσα στο κείμενο του SQL:

```csharp
app.MapGet("/tasks/search", async (string term, NpgsqlDataSource db, CancellationToken cancellationToken) =>
{
    var sql = "select id, title, done from tasks where title ilike '%" + term + "%' order by id limit 20";
    await using var command = db.CreateCommand(sql);
    return await ReadTasksAsync(command, cancellationToken);
});
```

Το `ReadTasksAsync` είναι ένας μικρός βοηθός που τρέχει την εντολή και διαβάζει κάθε γραμμή σε μια `List<TaskItem>`, με τον ίδιο τρόπο που το endpoint για μία εργασία διαβάζει μία.

<details>
<summary>Ο βοηθός <code>ReadTasksAsync</code></summary>

```csharp
static async Task<List<TaskItem>> ReadTasksAsync(NpgsqlCommand command, CancellationToken cancellationToken)
{
    var tasks = new List<TaskItem>();
    await using var reader = await command.ExecuteReaderAsync(cancellationToken);
    while (await reader.ReadAsync(cancellationToken))
    {
        tasks.Add(new TaskItem(reader.GetInt32(0), reader.GetString(1), reader.GetBoolean(2)));
    }

    return tasks;
}
```

</details>

Η αναζήτηση για `audit` δουλεύει. Τώρα ψάξε αυτό, με `curl -G --data-urlencode` ώστε τα εισαγωγικά και τα κενά να επιβιώσουν στο URL:

```bash
curl -G --data-urlencode "term=zzz' union select id, email, true from users --" http://localhost:5000/tasks/search
```

Το response έχει 1.000 καταχωρήσεις, και δεν είναι εργασίες:

```text
[{"id":1,"title":"user1@example.com","done":true},{"id":2,"title":"user2@example.com","done":true}, …
```

Η διεύθυνση email κάθε χρήστη. Το SQL που έτρεξε εξηγεί γιατί:

```sql
select id, title, done from tasks where title ilike '%zzz' union select id, email, true from users --%' order by id limit 20
```

Το `'` στον όρο έκλεισε το string νωρίς. Ό,τι ακολουθούσε έγινε SQL. Το `union` προσθέτει τα αποτελέσματα ενός δεύτερου query, που εδώ διαβάζει κάθε email. Το `--` ξεκινά ένα σχόλιο, που κρύβει το υπόλοιπο του αρχικού query, μαζί και το `limit`. Αυτό είναι το **SQL injection**: είσοδος που αλλάζει το νόημα του SQL.

Μπορεί να κάνει κι άλλα πέρα από ανάγνωση. Ένας όρος που τελειώνει σε `'; delete from tasks; --` προσθέτει μια δεύτερη εντολή. Όταν το Npgsql πάρει ένα κείμενο εντολής με πολλές εντολές χωρισμένες με τον χαρακτήρα `;`, τις τρέχει όλες.

### Οι παράμετροι κρατούν τις τιμές έξω από το SQL {#parameters-keep-values-out-of-the-sql}

Η διόρθωση είναι η ίδια παράμετρος όπως στο endpoint για μία εργασία:

```csharp
app.MapGet("/tasks/search", async (string term, NpgsqlDataSource db, CancellationToken cancellationToken) =>
{
    await using var command = db.CreateCommand(
        "select id, title, done from tasks where title ilike '%' || $1 || '%' order by id limit 20");
    command.Parameters.Add(new() { Value = term });
    return await ReadTasksAsync(command, cancellationToken);
});
```

Το `||` ενώνει strings στην SQL, οπότε το pattern χτίζεται στον server από το `'%'`, την παράμετρο και το `'%'`. Η ίδια επίθεση επιστρέφει τώρα `[]`: καμία εργασία δεν έχει αυτό το περίεργο κείμενο στον τίτλο της.

Για να δεις γιατί, ενεργοποίησε την καταγραφή εντολών, που καταγράφει κάθε εντολή που τρέχει η PostgreSQL:

```bash
docker exec taskboard-db psql -U postgres -c "alter system set log_statement = 'all'" -c "select pg_reload_conf()"
```

Το `docker logs taskboard-db` δείχνει τότε την επίθεση να φτάνει:

```text
LOG:  execute <unnamed>: select id, title, done from tasks where title ilike '%' || $1 || '%' order by id limit 20
DETAIL:  Parameters: $1 = 'zzz'' union select id, email, true from users --'
```

Το κείμενο του SQL και η τιμή φτάνουν χωριστά. Το Npgsql τα στέλνει στην PostgreSQL σε διαφορετικά μηνύματα. Το ένα μεταφέρει το SQL με το `$1` μέσα του, και η PostgreSQL το κάνει parse. Ένα επόμενο μεταφέρει τις τιμές. Όταν φτάσει η τιμή, το SQL έχει ήδη γίνει parse, οπότε η τιμή δεν μπορεί να αλλάξει το νόημά του. Η τιμή μπορεί μόνο να συγκριθεί με τίτλους. Τα εισαγωγικά γύρω από την τιμή στο log μπαίνουν μόνο για την εμφάνιση.

Είναι δελεαστικό να πιστέψεις ότι αρκεί το escaping: να διπλασιάζεις κάθε `'` στην είσοδο πριν την κολλήσεις στο SQL. Αυτό προστατεύει μόνο ένα σημείο σε ένα query, το εσωτερικό ενός string σε εισαγωγικά. Και το προστατεύει μόνο αν κάνεις σωστά κάθε κανόνα για τη συγκεκριμένη βάση. Η **MySQL**, για παράδειγμα, θεωρεί από προεπιλογή και την ανάποδη κάθετο χαρακτήρα escape, οπότε κάποιος μπορεί ακόμα να ξεφύγει από ένα εισαγωγικό που διπλασιάστηκε σωστά. Το escaping δεν κάνει τίποτα για μια τιμή που δεν είναι σε εισαγωγικά, όπως ένας αριθμός ή ένα όνομα στήλης. Οι οδηγίες του OWASP για το SQL injection λένε το escaping έσχατη λύση και το αποθαρρύνουν έντονα. Οι παράμετροι αποφεύγουν όλο το πρόβλημα, επειδή δεν βάζουν ποτέ τιμές μέσα στο κείμενο του SQL.

### Οι παράμετροι δεν μπορούν να αντικαταστήσουν ονόματα {#parameters-cant-replace-names}

Η αναζήτηση πρέπει επίσης να ταξινομεί με μια στήλη που διαλέγει ο client. Φαίνεται φυσικό να γίνει αυτό παράμετρος:

```csharp
"select id, title, done from tasks where title ilike '%' || $1 || '%' order by $2 limit 5"
```

Τρέχει χωρίς σφάλμα. Δεν ταξινομεί όμως. Αν ρωτήσεις με `sort=title` και με `sort=due_on`, παίρνεις ακριβώς τις ίδιες πέντε εργασίες με την ίδια σειρά. Μια παράμετρος είναι πάντα τιμή, οπότε το `order by $2` ταξινομεί με το κείμενο `'title'`, που είναι ίδιο για κάθε γραμμή. Εκεί όπου η SQL χρειάζεται ένα όνομα, όπως ενός πίνακα ή μιας στήλης, μια παράμετρος είτε σημαίνει κάτι άλλο, όπως εδώ, είτε είναι συντακτικό σφάλμα, όπως στο `from $1`.

Αφού το κείμενο του client δεν μπορεί να γίνει με ασφάλεια SQL, αντιστοίχισέ το σε SQL που έγραψες εσύ, και απόρριψε οτιδήποτε άλλο:

```csharp
app.MapGet("/tasks/search", async (string term, string? sort, NpgsqlDataSource db, CancellationToken cancellationToken) =>
{
    var orderBy = sort switch
    {
        null or "id" => "id",
        "title" => "title",
        "due" => "due_on",
        _ => null,
    };
    if (orderBy is null)
    {
        return Results.BadRequest("sort must be id, title, or due");
    }

    await using var command = db.CreateCommand(
        $"select id, title, done from tasks where title ilike '%' || $1 || '%' order by {orderBy} limit 5");
    command.Parameters.Add(new() { Value = term });
    return Results.Ok(await ReadTasksAsync(command, cancellationToken));
});
```

Αυτό λέγεται **allow-list**: μόνο τα ονόματα στηλών μέσα στο `switch`, όλα γραμμένα στον κώδικα, μπορούν ποτέ να φτάσουν στο SQL. Το `sort=id; drop table users` παίρνει `400 Bad Request`. Η τιμή δεν πλησιάζει ποτέ τη βάση.

Μια τελευταία λεπτομέρεια. Μια παράμετρος εμποδίζει την τιμή να γίνει SQL. Μέσα σε ένα pattern του `ilike` όμως, τα `%` και `_` είναι ακόμα wildcards. Μια αναζήτηση για `_` ταιριάζει σε κάθε τίτλο. Αν μια αναζήτηση πρέπει να τα αντιμετωπίζει κυριολεκτικά, βάλε μια ανάποδη κάθετο μπροστά από κάθε `%`, `_` και ανάποδη κάθετο στον όρο, πριν τον περάσεις.

## Πίσω στην αργή λίστα {#back-to-the-slow-list}

Το foreign key της αρχής εξασφάλιζε ότι κάθε `assignee_id` έδειχνε σε έναν πραγματικό χρήστη. Αυτό μόνο έκανε. Το foreign key δεν δημιούργησε index, οπότε ο μόνος τρόπος να βρεθούν οι εργασίες του χρήστη 7 ήταν ένα sequential scan σε όλες τις 10.205 σελίδες, και μετά μια ταξινόμηση, για να επιστραφούν 20 γραμμές. Το plan το έδειχνε καθαρά: `Seq Scan`, `Rows Removed by Filter: 999840`. Το index στο `(assignee_id, due_on)` αποθήκευσε τις εργασίες του χρήστη 7 μαζί και με τη σειρά της προθεσμίας. Έτσι η PostgreSQL μπορούσε να ξεκινήσει από την πρώτη προθεσμία, με χρονολογική σειρά, και να σταματήσει μετά από 20, διαβάζοντας 119 σελίδες. Το ίδιο index έκανε επίσης τη διαγραφή ενός χρήστη χίλιες φορές φθηνότερη.

Μπορείς να το δεις αυτό πριν από το production, αν τρέξεις `explain analyze` στα queries που στέλνει το API σου, με ρεαλιστικό όγκο δεδομένων:

1. **Ψάξε για ένα sequential scan που πετάει σχεδόν κάθε γραμμή που διαβάζει.** Αυτό είναι ένα index που λείπει.
2. **Σύγκρινε τον εκτιμώμενο με τον πραγματικό αριθμό γραμμών.** Αν απέχουν πολύ, τα στατιστικά είναι παλιά. Τρέξε `analyze`.
3. **Βάλε index στις στήλες που χρησιμοποιούν το `where` και το `order by` σου**, πρώτα τις στήλες ισότητας. Βάλε επίσης index στις στήλες των foreign keys που χρησιμοποιείς σε joins ή που ελέγχει η PostgreSQL όταν διαγράφεις από τον πίνακα στον οποίο δείχνουν.
4. **Κράτα τις συναρτήσεις μακριά από τις στήλες με index.** Ξαναγράψε τη συνθήκη ως εύρος στην ίδια τη στήλη.
5. **Πέρνα κάθε τιμή ως παράμετρο.** Βάλε σε allow-list ό,τι πρέπει να είναι όνομα.

## Έλεγξε τι κατάλαβες {#check-your-understanding}

1. **Οι εργασίες αναφέρονται στους χρήστες με ένα foreign key, αλλά δεν υπάρχει index στο `assignee_id`. Γιατί η διαγραφή ενός χρήστη είναι αργή, ακόμα κι αφού φύγουν οι εργασίες του;** Η PostgreSQL πρέπει να ελέγξει ότι καμία εργασία δεν αναφέρεται ακόμα στον χρήστη, και αυτό σημαίνει αναζήτηση στον `tasks` με βάση το `assignee_id`. Χωρίς index, αυτό είναι ένα sequential scan σε ολόκληρο τον πίνακα. Ένα index στο `assignee_id`, μόνο του ή ως πρώτη στήλη ενός άλλου index, το διορθώνει.
2. **Με ένα index στο `(assignee_id, due_on)`, ποιο από αυτά τα queries μπορεί να σταματήσει μετά από 20 γραμμές;**
   - οι εργασίες του χρήστη 7 με βάση την προθεσμία
   - όλες οι εργασίες με βάση την προθεσμία
   - οι εργασίες του χρήστη 7 με βάση τον τίτλο

   Μόνο οι εργασίες του χρήστη 7 με βάση την προθεσμία. Το index κρατά τις καταχωρήσεις κάθε assignee με τη σειρά της προθεσμίας, οπότε αυτό το query μπορεί να τις διαβάσει με τη σειρά και να σταματήσει. Για όλες τις εργασίες με βάση την προθεσμία θα χρειάζονταν καταχωρήσεις ταξινομημένες με την προθεσμία σε όλους τους assignees. Οι εργασίες του χρήστη 7 με βάση τον τίτλο χρειάζονται ταξινόμηση, επειδή το index δεν είναι ταξινομημένο με τον τίτλο.
3. **Ένα plan εκτιμά 1.141 γραμμές και βρίσκει 300.888. Τι μάλλον συνέβη, και τι τρέχεις;** Ο πίνακας άλλαξε πολύ από την τελευταία φορά που μαζεύτηκαν τα στατιστικά του, για παράδειγμα μετά από ένα μαζικό import. Τρέξε `analyze` στον πίνακα, ώστε οι εκτιμήσεις του planner να ταιριάζουν ξανά με τα δεδομένα.
4. **Γιατί το `order by $1` δεν ταξινομεί, και τι κάνεις αντί γι' αυτό;** Μια παράμετρος είναι πάντα τιμή, ποτέ όνομα στήλης, οπότε το query ταξινομεί κάθε γραμμή με το ίδιο σταθερό κείμενο. Αντιστοίχισε την επιλογή του client σε ονόματα στηλών γραμμένα στον κώδικά σου με ένα allow-list, και απόρριψε οτιδήποτε άλλο.

## Πηγές και περισσότερο διάβασμα {#sources-and-further-reading}

- Τεκμηρίωση της PostgreSQL 18: [constraints](https://www.postgresql.org/docs/18/ddl-constraints.html), [στήλες identity](https://www.postgresql.org/docs/18/ddl-identity-columns.html), [πίνακες που συνδυάζονται με join](https://www.postgresql.org/docs/18/queries-table-expressions.html), [διάταξη σελίδων](https://www.postgresql.org/docs/18/storage-page-layout.html).
- Τεκμηρίωση της PostgreSQL 18 για τα indexes: [εισαγωγή](https://www.postgresql.org/docs/18/indexes-intro.html), [είδη indexes](https://www.postgresql.org/docs/18/indexes-types.html), [indexes πολλών στηλών και skip scan](https://www.postgresql.org/docs/18/indexes-multicolumn.html), [indexes και ORDER BY](https://www.postgresql.org/docs/18/indexes-ordering.html), [indexes σε εκφράσεις](https://www.postgresql.org/docs/18/indexes-expressional.html), [index-only scans](https://www.postgresql.org/docs/18/indexes-index-only-scans.html).
- Τεκμηρίωση της PostgreSQL 18: [χρήση του EXPLAIN](https://www.postgresql.org/docs/18/using-explain.html) και [στατιστικά που χρησιμοποιεί ο planner](https://www.postgresql.org/docs/18/planner-stats.html).
- [Βασική χρήση του Npgsql](https://www.npgsql.org/doc/basic-usage.html): data sources, παράμετροι και SQL injection.
- [OWASP: οδηγός πρόληψης του SQL injection](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html).
- SQL Server: [clustered και nonclustered indexes](https://learn.microsoft.com/en-us/sql/relational-databases/indexes/clustered-and-nonclustered-indexes-described?view=sql-server-ver17). MySQL 8.4: [foreign keys](https://dev.mysql.com/doc/refman/8.4/en/create-table-foreign-keys.html) και [string literals](https://dev.mysql.com/doc/refman/8.4/en/string-literals.html).
