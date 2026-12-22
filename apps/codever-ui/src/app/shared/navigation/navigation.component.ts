import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { environment } from '../../../environments/environment';
import { KeycloakServiceWrapper } from '../../core/keycloak-service-wrapper.service';
import { UserInfoOidc } from '../../core/model/user-info.oidc';
import { UserInfoStore } from '../../core/user/user-info.store';
import { Observable } from 'rxjs';
import { AppService } from '../../app.service';
import { UserData } from '../../core/model/user-data';
import { UserDataStore } from '../../core/user/userdata.store';
import { localStorageKeys } from '../../core/model/localstorage.cache-keys';
import { LocalStorageService } from '../../core/cache/local-storage.service';
import { FeatureToggleService } from '../../core/feature-toggle.service';
import { NgClass, AsyncPipe } from '@angular/common';
import { RouterLinkActive, RouterLink } from '@angular/router';
import { SearchbarComponent } from '../search/searchbar.component';
import { SignOutService } from '../../core/auth/sign-out.service';

@Component({
  selector: 'app-navigation',
  templateUrl: './navigation.component.html',
  styleUrls: ['./navigation.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    NgClass,
    RouterLinkActive,
    RouterLink,
    SearchbarComponent,
    AsyncPipe,
  ],
})
export class NavigationComponent implements OnInit {
  isLoggedIn: boolean;
  isAdmin = false;
  userInfoOidc$: Observable<UserInfoOidc>;
  environment = environment;
  private readonly signOutService = inject(SignOutService);
  userData$: Observable<UserData>;
  aiAssistantEnabled$: Observable<boolean>;
  mcpServerEnabled$: Observable<boolean>;

  constructor(
    private appService: AppService,
    private keycloakService: AuthenticationService,
    private userInfoStore: UserInfoStore,
    private userDataStore: UserDataStore,
    private localStorageService: LocalStorageService,
    private keycloakServiceWrapper: KeycloakServiceWrapper,
    private featureToggleService: FeatureToggleService
  ) {}

  ngOnInit() {
    const isLoggedIn = this.keycloakService.isLoggedIn();
    if (isLoggedIn) {
      this.userInfoOidc$ = this.userInfoStore.getUserInfoOidc$();
      this.isLoggedIn = true;
      this.isAdmin = this.keycloakService.isUserInRole('ROLE_ADMIN');
      this.userData$ = this.userDataStore.getUserData$();
      this.aiAssistantEnabled$ =
        this.featureToggleService.isAiAssistantEnabled();
      this.mcpServerEnabled$ = this.featureToggleService.isMcpServerEnabled();
    } else {
      this.isLoggedIn = false;
    }
  }

  async doLogout() {
    await this.signOutService.signOut();
  }

  login() {
    this.keycloakServiceWrapper.login();
  }

  onLogoClick() {
    this.appService.clickLogo(true);
  }

  /**
   * Proactively clear userinfo cache entry when user selects entry
   */
  clearAccountCacheEntry() {
    this.localStorageService.cleanCachedKey(localStorageKeys.userInfoOidc);
  }
}
