> **Status:** planned, not started. Review it once the MongoDB 9.0 upgrade is
> complete.

## Why

MongoDB only starts on data files from its own or the previous major version.
Anyone who runs Codever locally and pulls a newer version of the dev stack can
therefore end up with a database that doesn't start, and has to upgrade one
version at a time or delete the data.

An export doesn't depend on MongoDB's data files or Docker volumes. With an
easy way to export and import, local data can move to any newer version in one
step.

## What Changes

- Add two commands at the repository root for the local dev stack:
  - `npm run data:export` writes the local Codever database to one file.
  - `npm run data:import -- <file>` replaces the local database with it.
- Before an import, ask for confirmation and export the current data, so the
  import can be undone.
- Give the MongoDB volume of the dev stack a name per major version, for
  example `mongo_data_v9`. A new major version then starts on an empty volume
  instead of failing on old files, and the old volume stays as a backup.
- Describe the update of local data in the README, including what to do if the
  export was forgotten. This replaces the volume comment in
  `docker-compose.yml`, which points to pull request #155.

Not included: production databases, Keycloak users, and an export for users in
the app.

## Capabilities

### New Capabilities

- `local-data-transfer`: export and import of the local development database,
  independent of the MongoDB version and Docker volume.

### Modified Capabilities

None.

## Impact

- **Apps:** neither codever-api nor codever-ui changes. The commands belong to
  the repository root.
- **Routes and APIs:** no public or personal routes change.
- **Mongoose models:** none change.
- **Dependencies:** none are added. The commands need Docker and Node.js, and
  use the MongoDB tools of the running container.
- **Files:** root `package.json`, a new script, `docker-compose.yml`,
  `docker-compose.migration-test.yml`, `README.md` and the README of the
  MongoDB migration scripts.
- **Local setups:** after the volume gets its new name, the dev stack starts
  with the initial data until an export is imported. No existing volume is
  deleted.
