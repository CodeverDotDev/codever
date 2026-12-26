## 1. Check the approach

- [ ] 1.1 Dump a dev database from MongoDB 5.0 and restore it directly into an
      empty 9.0; verify that document counts, indexes and text search results
      are the same. Stop and review this change if they aren't.
- [ ] 1.2 Read what MongoDB documents about dumps and restores between major
      versions; verify that the supported jumps are written down in design.md.
- [ ] 1.3 Run `mongorestore --dryRun` on a shortened, a damaged and an
      unrelated archive; verify which ones it detects, and update the import
      order in design.md if needed.

## 2. Script

- [ ] 2.1 Add the export to `scripts/local-data.js` and `data:export` to the
      root `package.json`; verify with `node --test` that a failed dump leaves
      no file, and by running it against the dev stack.
- [ ] 2.2 Add the import and `data:import`, with file check, confirmation,
      `--yes` and safety export; verify with `node --test` that nothing is
      changed without a confirmation, for a bad file or after a failed safety
      export.
- [ ] 2.3 Export the dev stack and import into an empty one in a separate
      Compose project; verify that counts and indexes are the same, that extra
      collections are gone, and that the API integration tests pass.
- [ ] 2.4 Stop an import midway; verify that the printed command brings the
      previous data back.
- [ ] 2.5 Run both commands in Windows PowerShell and on Linux; verify that the
      imported data is the same.

## 3. Documentation

- [ ] 3.1 Describe export, import, moving to a new version, the forgotten
      export and the Keycloak user IDs in the README; verify by following the
      steps on a copy of a 5.0 volume.
- [ ] 3.2 Point the local section of the MongoDB migration README to the new
      commands; verify that both use the same folder and file names.

## 4. Volume per major version (second pull request)

- [ ] 4.1 Rename the volume in `docker-compose.yml` to `mongo_data_v9`, shorten
      its comment, and add the version to the volume in
      `docker-compose.migration-test.yml`; verify that both start with existing
      older volumes on the computer, and that those are unchanged.
- [ ] 4.2 Start the pull request description with the export and import steps;
      verify that they work from the commit before the rename.
