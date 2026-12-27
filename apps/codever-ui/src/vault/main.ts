import { provideZoneChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { VaultAppComponent } from './vault-app.component';

// Entry point of the desktop app (apps/codever-desktop). It has no Keycloak,
// service worker or HTTP client: the vault works without a network.
bootstrapApplication(VaultAppComponent, {
  providers: [provideZoneChangeDetection()],
}).catch((error) => console.error(error));
