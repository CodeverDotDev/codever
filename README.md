<div align="center">
	<img width="560" src="documentation/img/codever-readme-header-560x120.png" alt="Codever">
</div>

<div align="center" style="font-size: large">
    <h2> ⚡🔖️ Notes and bookmarks for developers 🔖⚡️ </h2>
</div>

<br />

:point_right: Use our [**HowTo pages**](https://www.codever.dev/howto)
 to get you going and [start saving time and nerves](https://dev.to/ama/how-i-manage-my-dev-bookmarks-and-save-time-and-nerves-56ae) when managing
your bookmarks and code snippets. The following helpers and extensions will assist you along the way:

## Extensions

| [![Bookmarklet](documentation/img/bookmark-24.png)](https://www.codever.dev/howto/bookmarklets) | [![Chrome](documentation/img/chrome-24.png)](https://chrome.google.com/webstore/detail/codever/diofdblfhjbpgackifolmboaiccmebjb) | [![Firefox](documentation/img/fx-24.png)](https://addons.mozilla.org/addon/codever/) | [![IntelliJ Plugin](documentation/img/intellij-24.png)](https://plugins.jetbrains.com/plugin/14456-codever-snippets/) | [![VSCode extension](documentation/img/vscode-24.png)](https://marketplace.visualstudio.com/items?itemName=codever.vscode-codever) |
|:---:|:---:|:---:|:---:|:---:|
| [Bookmarklet](https://www.codever.dev/howto/bookmarklets) |  [Chromium Extension](https://chrome.google.com/webstore/detail/codever/diofdblfhjbpgackifolmboaiccmebjb) |  [Firefox Addon](https://addons.mozilla.org/addon/codever/) | [IntelliJ Plugin](https://plugins.jetbrains.com/plugin/14456-codever-snippets/) | [VSCode Extension](https://marketplace.visualstudio.com/items?itemName=codever.vscode-codever) |
    
### Chrome extension usage example - save snippet
 
 ![Save to Codever chrome extension usage](documentation/gif/codever-browser-extension-save-snippet-800x454.gif)
 
> The other extensions function more or less after the same principle


The [browser extension source](apps/codever-browser-extension) is maintained in this monorepo alongside the Codever web application and API.

## Public bookmarks

*******************************************************************************************************************************
Worthy public bookmarks are published regularly on Github at [CodeverDotDev/bookmarks](https://github.com/CodeverDotDev/bookmarks).
*******************************************************************************************************************************

## Setup (development or self hosting)

These instructions will get you a copy of the project up and running on your local machine for development and testing purposes.

The project is developed with the MEAN stack and [Keycloak](http://www.keycloak.org/) for authentication and authorization:
![components-graph](documentation/graphviz/components-graph.png)

The project contains two core apps and the browser extension source:

* [codever-ui](apps/codever-ui) which makes up the User Interface. This uses with Angular and Angular CLI.
* [codever-api](apps/codever-api) which is the API supporting the UI. It uses ExpressJS with MongoDB and Keycloak. See the [OpenAPI specification](https://www.codever.dev/api/docs)
* [codever-browser-extension](apps/codever-browser-extension) which contains the source for the Chrome and Firefox extension. It is independently loaded, tested, packaged, and published from this directory.

### Prerequisites

What you need to run this app:

* `node` and `npm` (we recommend using [NVM](https://github.com/creationix/nvm))
  * Ensure you're running Node at least (`v16.x.x`+) and NPM (`8.x.x`+)
* [nodemon](https://nodemon.io/) - `npm install -g nodemon`
* **Docker** - we recommend using [Docker Desktop](https://www.docker.com/products/docker-desktop)

> Docker and Docker-compose are currently used only for local development

### Installing (**development setup**)

#### Start MongoDB and Keycloak server

Keycloak starts with `start-dev --import-realm` (see the [docker-compose](docker-compose.yml) file) and loads the
initial setup (the `bookmarks` realm and its users) from
[docker-compose-setup/keycloak-export-import](docker-compose-setup/keycloak-export-import). Nothing needs to be
enabled for the first startup. See [Keycloak](#keycloak) for when the import is applied.

```bash
docker-compose up
```

> Use `-d` to run it in the background

It also starts [Mailpit](https://mailpit.axllent.org/), which catches the emails Keycloak sends (email verification,
password reset). Read them at [http://localhost:8025](http://localhost:8025); no mail leaves your machine.

#### Install and run (frontend & backend)

> ⚠️ **One-time setup:** the API requires an `env.json` config file (git-ignored) — create it from
> the provided example before the first start, otherwise the backend fails with
> `Cannot find module '../../env.json'`:
>
> ```shell
> cp apps/codever-api/env.json.example apps/codever-api/env.json
> ```
>
> Optional features (AI, MCP) are switched on in `feature-toggles.json`, also git-ignored. Without it they are
> all off. Create it the same way and add your Keycloak user ID to the features you want:
>
> ```shell
> cp apps/codever-api/feature-toggles.json.example apps/codever-api/feature-toggles.json
> ```

You want to have the backend API running first with the following commands:

```shell
# install
nvm use   #only if you are using nvm
npm install

# run
npm run frontend #to run the frontend
npm run backend #to run the backend

#alternatively run in parallel
npm start
```

or in one line `nvm use; npm install; npm start`

This starts

* the API with [nodemon](http://nodemon.io) at [http://localhost:3000/api](http://localhost:3000/api)
 and will watch for code changes in backend and automatically redeploy.
* the frontend available at [http://localhost:4200](http://localhost:4200). Login the user/password **`mock/mock`** configured
  for you in the initial Keycloak setup. Some bookmarks are initially loaded with your account, so you can start playing with them.
* the admin dashboard at [http://localhost:4200/admin](http://localhost:4200/admin). Login with **`mock_admin/mock_admin`**,
  a user with the `ROLE_ADMIN` realm role from the initial Keycloak setup. `mock` is a regular user and can't open it.

> You can create your own test user, or any other extra users by following the screenshots in
> [Add a Keycloak user](documentation/keycloak/add-keycloak-user.md) to create it.

> To be able to automatically add youtube videos published date and duration to the title you need to 
> create a _nodemon.json_ file based on the [backend/nodemon.json.example](apps/codever-api/nodemon.json.example) 
> and add your own youtube api key

### Keycloak

Keycloak Admin console reachable at [http://localhost:8480/auth/admin](http://localhost:8480/auth/admin) with the
user/password **`admin/Pa55w0rd`** (see the [docker-compose](docker-compose.yml) file).

The initial setup creates these users in the `bookmarks` realm:

| User/password | Realm roles | Use |
|---|---|---|
| `mock/mock` | `ROLE_USER` | regular user for local development |
| `mock_admin/mock_admin` | `ROLE_USER`, `ROLE_ADMIN` | opens the admin dashboard at `/admin` |
| `admin-integration-tests/admin-integration-tests` | `ROLE_USER`, `ROLE_ADMIN` | used by the API integration tests |

> :warning: &nbsp; Keycloak imports the initial setup only when the `bookmarks` realm doesn't exist yet; an existing
> realm is left unchanged. To get later changes of the setup, either add them in the admin console (for example create
> the `mock_admin` user and assign it the `ROLE_ADMIN` realm role, see
> [Add a Keycloak user](documentation/keycloak/add-keycloak-user.md)), or start from scratch with
> `docker-compose down -v`, which also deletes the local MongoDB data.


## Testing

### E2E tests with Playwright

Download the test browser once:

```bash
cd apps/codever-ui
npx playwright install chromium
```

Then run the tests from `apps/codever-ui`. They use the UI on port 4200, or start it if it isn't running.

```bash
npm run e2e:public   # public pages only; needs neither Docker nor the API
npm run e2e          # all tests, including those behind the login
npm run e2e:ui       # pick and debug tests in Playwright's UI mode
```

> For the tests behind the login, Keycloak, mongodb (`docker-compose up` command) and the API have to be running.
> They only read from the local API; writes are blocked unless a test mocks them.

The tests of the public pages also run in GitHub Actions on every pull request.

### API (backend)

### Integration tests

> Keycloak and mongodb have to be started as specified above (`docker-compose up` command)

Run the integration test by issuing the following command.

```bash
cd apps/codever-api
npm run integration-tests
```

A report will be generated.

## Database migrations

One-off MongoDB migration scripts (including the full-text search index definitions and
their search weights) live in
[`apps/codever-api/resources/db-migration/mongodb`](apps/codever-api/resources/db-migration/mongodb/README.md).
See that [README](apps/codever-api/resources/db-migration/mongodb/README.md) for how to run
the scripts both **locally** and in **production**, with examples for applying, verifying,
and rolling back changes.

## Debugging

### UI (Frontend)

#### Dev Tools in Chromium browsers

You can use the Dev Tools in Chromium based browsers (e.g. Chrome, Brave). Navigate to **Sources**
and the file you want to set your break points, like in the following example:

![chrome-dev-tools-debugging](documentation/debugging/frontend/debug-frontend-chrome-dev-tools-800x574.png)

#### IntelliJ

In IntelliJ you add Javascript Debug configuration as shown below:

![Intelli-frontend-debugging](documentation/debugging/frontend/debug-frontend-intellij.png)

### Backend

#### IntelliJ / Webstorm (Node.js plugin is required)

The `npm run debug` starts nodemon with the `--inspect` parameter so you can attach to this process,
by using the following configuration:

![nodejs-remote-debugging](documentation/debugging/backend/attach-to-nodemon-process.png)

#### Visual Studio Code

See [Node.js debugging in VS Code with Nodemon](https://github.com/microsoft/vscode-recipes/tree/master/nodemon)

## Blog

Blog posts related to Codever features and implementation details can be found on [Codepedia.org](https://www.codepedia.org/tags/#codever)
and [Dev.to](https://dev.to/codever)

## Contributing

Please read [CONTRIBUTING.md](CONTRIBUTING.md) for details on our code of conduct, and the process for submitting pull requests to us.

## Versioning

We use [SemVer](http://semver.org/) for versioning. For the versions available, see the [tags on this repository](https://github.com/CodeverDotDev/codever/tags).

## Changelog

The changelog is available in [CHANGELOG.md](CHANGELOG.md)

To update the changelog execute the following commands:

```shell
nvm use
standard-changelog
```

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

> All media materials used in the project fall under the copyright law
