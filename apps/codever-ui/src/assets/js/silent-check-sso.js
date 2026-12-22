// Keycloak silent check-sso: hand the redirect URL back to the app.
// Loaded as a file, not inline, so the Content Security Policy can forbid
// inline scripts.
parent.postMessage(location.href, location.origin);
