# MongoDB migration scripts

This folder contains one-off MongoDB migration scripts for the Codever API. They adjust
schema-less data, rename fields, and (most commonly) create or re-weight the MongoDB
**text search indexes** used by bookmarks, snippets, and notes.

- [Script styles](#script-styles)
- [Prerequisites](#prerequisites)
- [Where backups live](#where-backups-live)
- [Running locally (Docker)](#running-locally-docker)
- [Running in production (Docker)](#running-in-production-docker)
- [Verifying the result](#verifying-the-result)
- [Rolling back](#rolling-back)
- [Writing new scripts](#writing-new-scripts)

## Script styles

There are two styles of script in this folder, and they are invoked differently:

| Style | Example | How it is written | How to run |
|---|---|---|---|
| **Shell script** | `full_text_search-indexes/*.js`, `1640761844872_replace-fulltext-indexes-DONE.js`, `*.mongo` | Uses the `mongosh` shell API directly (`db.bookmarks.createIndex(...)`) | Pipe the file into `mongosh` |
| **Reusable function** | `1791158400000_copyable-fields-text-indexes-DONE.js`, `1791158400001_adjust-bookmark-note-text-index-weights-DONE.js` | Exports an `async function(database, rollback)` so the Jest integration tests can call it with the Node.js driver handle | Pipe the file into `mongosh` **or** `require()` it in Node.js |

> **Why both exist:** the reusable scripts are covered by the integration tests
> (`src/routes/users/copyable-fields.integration-test.js`), which pass Mongoose's
> Node.js driver handle (`mongoose.connection.db`). Those scripts include small
> `getCollection()` / `listIndexes()` helpers so the **same file** works with both the
> Node.js driver (`db.collection(name)`, `collection.indexes()`) and the `mongosh`
> shell (`db.getCollection(name)`, `collection.getIndexes()`).

All commands below use `mongosh`, which is bundled inside the `mongo` Docker container
(`codever-mongo`), so you do not need `mongosh` installed on your host.

> All migrations marked `-DONE` have been applied to production. The commands below
> remain as examples and for setting up other databases.

> **Which copyable-fields script do I run in production?** Only
> `1791158400001_adjust-bookmark-note-text-index-weights-DONE.js`. It is **self-contained**: it
> recreates the full text index with the copyable fields (`copyableFields.label` /
> `copyableFields.value`, weight `1`) already included **and** applies the final search
> weights (`name`/`title` 21, `tags` 8) in a single step. It therefore **supersedes**
> `1791158400000_copyable-fields-text-indexes-DONE.js` — you do **not** need to run the earlier
> script first. (`1791158400000` only matters if you specifically want the interim
> `tags: 10` state, which is not the production target.)

## Prerequisites

The migrations connect as the MongoDB **root** user and authenticate against the `admin`
database. The connection values differ by environment:

| | Container | Username | Password | Database |
|---|---|---|---|---|
| **Local** (`docker-compose.yml`) | `codever-mongo` | `mongoadmin` | `secret` | `dev-bookmarks` |
| **Production** (`docker-compose.prod.yml`) | `codever-mongo` | `mongoadmin` | `$MONGO_ADMIN_PASSWORD` (from server `.env`) | value of `MONGODB_BOOKMARKS_COLLECTION` (defaults to `dev-bookmarks`) |

> The application itself connects as the less-privileged `bookmarks` user
> (see `src/app.js`), but index changes are run as the root `mongoadmin` user.

## Where backups live

Every backup command in this document writes a timestamped archive to a backup
folder: a fixed one locally, and one you choose in production:

| Environment | Folder | Why there |
|---|---|---|
| **Local** | `backups/mongodb/` at the repository root | `mongodump` is run from the repository root, so the path stays short; the folder is git-ignored and never committed |
| **Production** | `$BACKUP_DIR` on the host, set by the operator | Use the folder your regular backups already go to, outside the deploy checkout and outside the Mongo data directory |

```text
codever/                         # repository root (local)
├── apps/
├── backups/                     # git-ignored
│   └── mongodb/
│       └── codever-dev-bookmarks-20261011-083000.archive.gz
├── docker-compose.yml
└── package.json
```

The archive name already ends with a timestamp
(`codever-<db>-YYYYMMDD-HHMMSS.archive.gz`), so repeated runs never overwrite
an earlier backup. If a scheduled job cleans up old files in `$BACKUP_DIR`,
make sure it does not delete a pre-migration archive you still need.

> **A backup on the same disk is not a real backup.** Copy the archive off the
> host (or into object storage) before running a destructive migration, and
> prune old archives once the migration has been verified.

## Running locally (Docker)

Run all commands from the **repository root**. Make sure MongoDB is up:

```bash
docker compose up -d mongo
```

### 1. Back up the database

> Take a backup **before** running any migration, even locally. Some migrations
> rewrite documents (the `pinned` migration does); a backup is the only way
> back if the result is not what you expected.

```bash
mkdir -p backups/mongodb

docker exec codever-mongo \
  mongodump \
  --username mongoadmin \
  --password secret \
  --authenticationDatabase admin \
  --db dev-bookmarks \
  --archive --gzip \
  > "backups/mongodb/codever-dev-bookmarks-$(date +%Y%m%d-%H%M%S).archive.gz"
```

Restore it with `mongorestore --drop --archive=<file> --gzip` (same
credentials/db) if you need to roll back to the pre-migration state, for
example:

```bash
docker exec -i codever-mongo \
  mongorestore \
  --username mongoadmin \
  --password secret \
  --authenticationDatabase admin \
  --db dev-bookmarks \
  --drop --gzip \
  --archive \
  < backups/mongodb/codever-dev-bookmarks-20261011-083000.archive.gz
```

The archive is piped in over stdin, exactly like the migration scripts. The
container only mounts the Mongo data directory, so it cannot read a host path
such as `backups/mongodb/...` directly.

### 2. Run the migration

Run a migration by piping it into `mongosh` inside the container. Example with the
text-index weight migration:

```bash
docker exec -i codever-mongo \
  mongosh --quiet \
  --username mongoadmin \
  --password secret \
  --authenticationDatabase admin \
  dev-bookmarks \
  < apps/codever-api/resources/db-migration/mongodb/1791158400001_adjust-bookmark-note-text-index-weights-DONE.js
```

On success the reusable scripts print the applied index weights, for example:

```text
Text index weights updated successfully:
[
  { collection: 'bookmarks', name: 'full_text_search',       weights: { name: 21, tags: 8, ... } },
  { collection: 'notes',     name: 'notes_full_text_search', weights: { title: 21, tags: 8, ... } }
]
```

> The leading `[Function: ...]` / `[AsyncFunction: ...]` lines are just `mongosh`
> echoing each loaded definition and can be ignored.

## Running in production (Docker)

Run these on the production host from the directory that contains
`docker-compose.prod.yml` and the server-side `.env`.

### 1. Back up the database

> Do this **first**, before changing anything. A backup is the only way back if
> a migration rewrites documents (the `pinned` migration does); a text-index
> migration only drops and recreates recognized indexes.

First resolve the production database name:

```bash
export MONGODB_DB="$(sed -n 's/^MONGODB_BOOKMARKS_COLLECTION=//p' .env)"
# Fall back to the default if the variable is not set in .env:
: "${MONGODB_DB:=dev-bookmarks}"
echo "Using database: $MONGODB_DB"
```

Then read the Mongo admin password without printing it:

```bash
read -rsp 'Mongo admin password: ' MONGO_ADMIN_PASSWORD
printf '\n'
```

Then choose the backup folder (see [Where backups live](#where-backups-live))
and take the backup:

```bash
export BACKUP_DIR=/path/to/your/mongodb/backups   # adapt to your server
mkdir -p "$BACKUP_DIR"

docker exec codever-mongo \
  mongodump \
  --username mongoadmin \
  --password "$MONGO_ADMIN_PASSWORD" \
  --authenticationDatabase admin \
  --db "$MONGODB_DB" \
  --archive --gzip \
  > "$BACKUP_DIR/codever-${MONGODB_DB}-$(date +%Y%m%d-%H%M%S).archive.gz"

ls -lh "$BACKUP_DIR" | tail -5   # the new archive should be there and not empty
```

### 2. Run the migration

```bash
docker exec -i codever-mongo \
  mongosh --quiet \
  --username mongoadmin \
  --password "$MONGO_ADMIN_PASSWORD" \
  --authenticationDatabase admin \
  "$MONGODB_DB" \
  < apps/codever-api/resources/db-migration/mongodb/1791158400001_adjust-bookmark-note-text-index-weights-DONE.js
```

> If the migration file is not present in the production checkout, copy it from the
> repository first — do not retype it on the server.

## Verifying the result

The reusable scripts print the applied weights automatically. You can also inspect the
indexes directly at any time.

Local:

```bash
docker exec codever-mongo \
  mongosh --quiet \
  --username mongoadmin \
  --password secret \
  --authenticationDatabase admin \
  dev-bookmarks \
  --eval 'printjson({
    bookmarks: db.bookmarks.getIndexes().filter(index => index.weights),
    notes: db.notes.getIndexes().filter(index => index.weights)
  })'
```

Production (reusing `$MONGO_ADMIN_PASSWORD` and `$MONGODB_DB` from above):

```bash
docker exec codever-mongo \
  mongosh --quiet \
  --username mongoadmin \
  --password "$MONGO_ADMIN_PASSWORD" \
  --authenticationDatabase admin \
  "$MONGODB_DB" \
  --eval 'printjson({
    bookmarks: db.bookmarks.getIndexes().filter(index => index.weights),
    notes: db.notes.getIndexes().filter(index => index.weights)
  })'
```

Expected relevant values after the weight migration:

```text
bookmarks: name: 21, tags: 8
notes:     title: 21, tags: 8
```

## Rolling back

The weight migration is reversible. Put `TEXT_INDEX_WEIGHTS_ROLLBACK = true;` in front of
the script on stdin to restore the previous weights (`name`/`title` 13, `tags` 10).

> Do not set the flag with `--eval`: `mongosh` then ignores the script on stdin, prints
> `true` and changes nothing.

Local:

```bash
(echo 'TEXT_INDEX_WEIGHTS_ROLLBACK = true;'; \
 cat apps/codever-api/resources/db-migration/mongodb/1791158400001_adjust-bookmark-note-text-index-weights-DONE.js) \
| docker exec -i codever-mongo \
  mongosh --quiet \
  --username mongoadmin \
  --password secret \
  --authenticationDatabase admin \
  dev-bookmarks
```

Production: use the same command with `"$MONGO_ADMIN_PASSWORD"` and `"$MONGODB_DB"`.
On success the script prints `Text index weights rolled back successfully:`.

> The copyable-fields migration (`1791158400000_...`) uses `COPYABLE_FIELDS_ROLLBACK=true`
> for the same purpose.

The scripts perform a **preflight check** and abort before dropping anything if they find
an unexpected text index, so a misconfigured database fails safely instead of losing an
index.

## Writing new scripts

- Name files `<epoch-millis>_<short-description>.js`; append `-DONE` once applied to prod.
- Prefer the **reusable function** style for anything exercised by tests so the same file
  runs under both the Node.js driver and `mongosh`.
- Reuse the `getCollection()` / `listIndexes()` helpers from the copyable-fields scripts
  for cross-environment compatibility.
- Make index-only migrations idempotent with `createIndex()` and explicit names.
- Always preflight for unexpected indexes before dropping, and support a rollback flag.
