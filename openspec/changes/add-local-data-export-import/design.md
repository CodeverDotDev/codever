## Context

See proposal.md for the motivation. What shapes the approach:

- The dev stack runs MongoDB in the container `codever-mongo` with the
  database `dev-bookmarks`. The login of the app is created by
  `init-mongo.js` and stored outside this database.
- `apps/codever-api/resources/db-migration/mongodb/README.md` already
  describes a manual dump to `backups/mongodb/`, with a file name pattern.
  `/backups/` is git-ignored.
- The MongoDB images contain `mongodump` and `mongorestore`.
- Entries belong to Keycloak user IDs. The supplied users have fixed IDs.
- The current volume `mongo_data_v5` is named after version 5.0, although it
  can hold 9.0 data by now.

## Goals / Non-Goals

**Goals:**

- One export and one import are enough for any supported version jump.
- A forgotten export is never the end of the data.

**Non-Goals:**

- Production. It has its own backups, and there an upgrade in place keeps the
  downtime and the risk lower.
- Moving Keycloak users between computers.
- Going back to an older MongoDB version with a newer export.
- Authentication, API routes and UI caching: nothing changes.

## Decisions

### Logical dump instead of copying the volume

`mongodump` and `mongorestore` write and read documents and index definitions,
not data files, so the version of the files doesn't matter.

- *Copying the volume* keeps the version problem.
- *JSON through `mongoexport`* works per collection, and loses indexes and some
  data types.
- *The export in the app* only covers one user and not every kind of data.

### One Node.js script without dependencies

`scripts/local-data.js` runs `docker exec` and connects the file to it with
Node.js streams. A shell script would need a second version for Windows, and
older PowerShell versions damage binary data in `>` redirections.

The container, database and login of the dev stack are constants. There are no
options for them, so the script can't be pointed at another database.

### Files

Exports go to `backups/mongodb/` with the existing name pattern
`codever-dev-bookmarks-<date>-<time>.archive.gz`. The script writes to a
temporary name and renames the file when `mongodump` has succeeded, so an
incomplete file never looks like an export.

### Import order

1. Check the file with `mongorestore --dryRun`, limited to `dev-bookmarks`.
2. Ask for confirmation; `--yes` answers it for scripts.
3. Export the current data.
4. Drop the database `dev-bookmarks`, then restore. `mongorestore --drop`
   alone would keep collections that aren't in the file.
5. Print the document counts, and the command to go back.

The app's login isn't in this database, so it survives step 4. The API should
be stopped during the import, and creates missing indexes on its next start.
The script says so before it asks.

If the dry run doesn't detect a damaged archive (task 1.3), the script reads
the whole file through gzip first.

### One volume per major version

`mongo_data_v5` becomes `mongo_data_v9`, and changes with every new major
version. Docker then creates an empty volume, `init-mongo.js` fills it with the
initial data, and the old volume stays.

- *Keeping one name* leads to the failed start this change wants to avoid.
- *Upgrading automatically at the start* would need every version in between,
  and changes the only copy of the data.

### Recovering a forgotten export

The README describes it: set the old image and volume name in
`docker-compose.yml`, start `mongo`, export, undo the edit, start again and
import. An option in the script isn't worth it for a rare case.

## Risks / Trade-offs

- [A jump over several versions may not restore cleanly] → Task 1.1 tests 5.0
  to 9.0 before anything is built, and task 1.2 checks MongoDB's documentation.
  If it fails, this change is reviewed before going on.
- [Someone who already uses 9.0 on `mongo_data_v5` sees the initial data after
  the rename] → The README and the pull request say to export first. The old
  volume stays.
- [An old export lacks newer data changes] → The README points to the MongoDB
  migration scripts, as after any other update.
- [Exports contain private notes] → They stay in the git-ignored folder, and
  the README says not to share them.
- [Old volumes and exports use disk space] → The README shows how to delete
  them once the new version works.
- [Entries of self-created users aren't visible with other Keycloak data] →
  Documented. Keycloak's volume isn't touched by this change.

## Migration Plan

1. Merge the script and documentation first, while the volume keeps its name,
   so everyone can export with the version they run.
2. Rename the volume in a second pull request. Its description starts with the
   export.

To go back, use the old volume name again; the old volume is unchanged.
