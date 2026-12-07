import { describe, expect, it, vi } from 'vitest';
import { waitForAsync, ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { UserPublicProfileComponent } from './user-public-profile.component';
import { UserPublicService } from './user-public.service';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { PublicBookmarksService } from '../bookmarks/public-bookmarks.service';
import { UserInfoStore } from '../../core/user/user-info.store';
import { UserDataStore } from '../../core/user/userdata.store';
import { UserDataWatchedTagsStore } from '../../core/user/userdata.watched-tags.store';
import { LoginDialogHelperService } from '../../core/login-dialog-helper.service';
import { MatDialog } from '@angular/material/dialog';
import { PaginationNotificationService } from '../../core/pagination-notification.service';
import { NEVER } from 'rxjs';
import { Meta } from '@angular/platform-browser';
import {
  DEFAULT_PROFILE_IMAGE,
  DEFAULT_PROFILE_SHARE_IMAGE,
} from '../../core/user/profile-image';

describe('UserPublicProfileComponent', () => {
  let component: UserPublicProfileComponent;
  let fixture: ComponentFixture<UserPublicProfileComponent>;
  let publicProfile: { displayName: string; imageUrl?: string };

  function render() {
    fixture = TestBed.createComponent(UserPublicProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function ogImage(): string {
    return TestBed.inject(Meta)
      .getTag('name="og:image"')
      ?.getAttribute('content');
  }

  function profileImgSrc(): string {
    return fixture.nativeElement
      .querySelector('.public-profile-header img')
      .getAttribute('src');
  }

  beforeEach(waitForAsync(() => {
    publicProfile = { displayName: 'Test' };
    TestBed.configureTestingModule({
      imports: [UserPublicProfileComponent],
      providers: [
        provideRouter([]),
        {
          provide: UserPublicService,
          useValue: {
            getUserPublicData$: () =>
              of({
                userId: 'test',
                publicProfile,
                followers: [],
                topUsedPublicTags: [],
              }),
          },
        },
        { provide: AuthenticationService, useValue: { isLoggedIn: () => false } },
        {
          provide: PublicBookmarksService,
          useValue: { searchPublicBookmarks: () => of([]) },
        },
        { provide: UserInfoStore, useValue: {} },
        { provide: UserDataStore, useValue: {} },
        { provide: UserDataWatchedTagsStore, useValue: {} },
        { provide: LoginDialogHelperService, useValue: {} },
        { provide: MatDialog, useValue: { open: () => ({}) } },
        {
          provide: PaginationNotificationService,
          useValue: {
            pageNavigationClicked$: NEVER,
            clickPageNavigation: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  }));

  it('should create', () => {
    render();
    expect(component).toBeTruthy();
  });

  it('shows the local default avatar and share image without a picture', () => {
    render();

    expect(profileImgSrc()).toBe(DEFAULT_PROFILE_IMAGE);
    expect(ogImage()).toBe(DEFAULT_PROFILE_SHARE_IMAGE);
    expect(fixture.nativeElement.innerHTML).not.toContain('gravatar');
  });

  it('shows the uploaded picture and uses it as share image', () => {
    const uploaded =
      'https://s3.eu-central-1.amazonaws.com/bookmarks.dev/user-profile-images/test.png';
    publicProfile.imageUrl = uploaded;
    render();

    expect(profileImgSrc()).toBe(uploaded);
    expect(ogImage()).toBe(uploaded);
  });
});
