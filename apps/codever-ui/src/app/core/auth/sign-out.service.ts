import { Injectable, inject } from '@angular/core';
import { AuthenticationService } from './authentication.service';
import { LocalStorageService } from '../cache/local-storage.service';
import { EditorProtectionRegistry } from '../editor-protection/editor-protection.registry';
import { reportDraftCleanupFailure } from '../editor-protection/draft-cleanup-notification';
import { environment } from '../../../environments/environment';

/** Signs the user out, cleaning up drafts and user-related local data. */
@Injectable({ providedIn: 'root' })
export class SignOutService {
  private readonly authenticationService = inject(AuthenticationService);
  private readonly localStorageService = inject(LocalStorageService);
  private readonly editorProtection = inject(EditorProtectionRegistry);

  async signOut(): Promise<void> {
    const keycloak = this.authenticationService.getKeycloakInstance();
    // Disarm unsaved-changes protection and clear tab drafts before redirecting
    const draftCleanup = this.editorProtection.handleLogout(keycloak.subject);
    if (!draftCleanup.ok) {
      reportDraftCleanupFailure();
    }
    this.localStorageService.cleanUserRelatedData();
    // keycloak-js 24 performs an OIDC-compliant RP-initiated logout: it sends
    // post_logout_redirect_uri (from `redirectUri`) and id_token_hint automatically,
    // and clears the local tokens — so no manual logout URL is needed anymore.
    await keycloak.logout({
      redirectUri: environment.APP_HOME_URL,
    });
  }
}
