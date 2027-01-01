# Codever API (backend)

Back-end REST API for [www.codever.dev](http://www.codever.dev) based on
Node.js with ExspressJS

## Development

This section concerns about the local developemnt

### Troubleshooting

#### Restart backend

It might happen to have a zombie running nodejs running on the port `3000`
when trying to run `npm run debug`.
Kill the process and try again

```shell
lsof -i tcp:3000
kill -9 xxx # where xxx is the process number from the command above
npm run debug # restart the backend server as usual
```

## Testing

### Unit tests

Run the `test` npm task

```
npm run test
```

### Integration tests

To run the integration you have to prepare and start the local docker image
and node for backend as specified in the main [README](../../README.md) file.

When ready run the following command

```
npm run test:integration
```

## OpenAPI Docs

The API has an OpenAPI specification available at
[docs/openapi/openapi.yaml](docs/openapi/openapi.yaml)

Based on that a GUI is generated to test the API directly from browser:

- [local](http://localhost:3000/api/docs)
- [production](https://www.codever.dev/api/docs)

## Deployment

We currently use [pm2](https://pm2.keymetrics.io/) to start the project in
production

### Important – restart PM2 after deploying backend changes

PM2 keeps the old Node.js process running until explicitly restarted.
After pulling new backend code (e.g. body-parser limit changes), **always**
reload or restart the PM2 process:

```shell
pm2 reload pm2-process-cluster.json   # zero-downtime reload (preferred)
# or
pm2 restart pm2-process-cluster.json  # hard restart
```

> **Example:** The Express body-parser is configured to accept up to **6 MB**
> JSON payloads (`app.js`). If you deploy this change but forget to restart
> PM2, production still runs with the old default limit (100 KB) and larger
> requests (e.g. Jupyter notebook uploads) will fail with
> **413 Request Entity Too Large**.

### Nginx reverse proxy – large request bodies

If nginx sits in front of the API, its default `client_max_body_size` of
**1 MB** can also reject large requests before they reach Node.js. Add the
following to the nginx `server` or `location` block that proxies to the API:

```nginx
client_max_body_size 6m;
```

Then reload nginx:

```shell
sudo nginx -t && sudo systemctl reload nginx
```

Undo local changes if needed:

```
git fetch
git reset --hard origin/master
```

### PM2

#### Cluster

```shell script
## status
pm2 status

## start
pm2 start pm2-process-cluster.json

## restart - kills and restarts the process
pm2 restart pm2-process-cluster.json

## reload - in comparison with "restart", "reload" achieves
## 0-second-downtime reload
pm2 reload pm2-process-cluster.json

## stop
pm2 stop pm2-process-cluster.json
```

#### Single instance

```shell
# start
pm2 start pm2-process.json --env production --time

# restart
pm2 restart pm2-process.json --env production --time

# stop
pm2 stop pm2-process.json --env production
```

> Commited is a [pm2-process.exammple.json](pm2-process.exammple.json)
> example file

## Troubleshooting

### Reconcile an interrupted moderation decision

An HTTP 503 during enforcement does not prove that the action failed. Do
not retry the decision, run a separate unpublish or delete, or clear the
claim. On startup and every five minutes, the API checks `moderation_cases`
in state `resolving` and never repeats an action:

- A matching audit record finishes the decision.
- Without one, a claim older than five minutes is given up if the entry is
  public or the decision was Keep public. A reported case returns to the
  queue for a fresh review.
- Other outcomes are uncertain: the entry is private or gone, and nothing
  proves why. The log names the operation once per API process. Publishing
  the entry again releases the claim. Until then, reconcile it manually:

1. Confirm that no API worker is still handling the operation. Match the
   flagged case's `operationId` to `admin_audit_entries.operationId`.
   Check that the action, entry type and ID match. An entry's absence or
   private status alone is not proof of enforcement.
2. If the audit record matches, let recovery finish the case.
   Verify the case is `decided` and there is only one matching audit record.
3. If the audit record is missing or inconsistent, leave the claim in
   `resolving`. Have the database operator compare the proposed decision,
   entry and, for a delete, snapshot and reference cleanup with the
   operational logs. Do not copy report text, identities or owner messages
   into logs or tickets.
4. Only after confirming no action occurred may the operator release the
   claim for a fresh review (reopen a still-public reported case or remove
   the reportless direct claim). If enforcement occurred, reconcile any
   incomplete cleanup and audit record under the original operation ID,
   then verify recovery as above. If evidence is inconclusive, keep the
   claim blocked and escalate rather than replaying the action.

### Show pm2 logs

```shell
pm2 logs bookmarks.dev-api-node-10.15.0 --lines 1000
```

### Show morgan logs

```shell
tail -f n100 ~/projects/bookmarks.dev-bk/backend/log/access.log
```

### pm2 start errored

When `pm2 start pm2 start pm2-process.json --env production` has the status
`errored`, it might help to delete the app id
`pm2 delete bookmarks.dev-api-node-10.15.0` and then try again
