import { describe, expect, it } from 'vitest';
import { waitForAsync, ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { FollowingComponent } from './following.component';
import { UserDataService } from '../../../core/user-data.service';
import { UserDataProfile } from '../../../core/model/user-data-profile';
import { DEFAULT_PROFILE_IMAGE } from '../../../core/user/profile-image';

describe('FollowingComponent', () => {
  let component: FollowingComponent;
  let fixture: ComponentFixture<FollowingComponent>;
  let users: UserDataProfile[];

  beforeEach(waitForAsync(() => {
    users = [];
    TestBed.configureTestingModule({
      imports: [FollowingComponent],
      providers: [
        provideRouter([]),
        { provide: UserDataService, useValue: { getFollowedUsers$: () => of(users) } },
      ],
    }).compileComponents();
  }));

  function render() {
    fixture = TestBed.createComponent(FollowingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function cardImageSources(): string[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll('.user-profile-card img')
    ).map((img: HTMLImageElement) => img.getAttribute('src'));
  }

  it('should create', () => {
    render();
    expect(component).toBeTruthy();
  });

  it('shows the uploaded picture or the local default avatar', () => {
    const uploaded =
      'https://s3.eu-central-1.amazonaws.com/bookmarks.dev/user-profile-images/a.png';
    users = [
      { userId: 'a', profile: { displayName: 'A', imageUrl: uploaded } },
      { userId: 'b', profile: { displayName: 'B' } },
    ] as UserDataProfile[];
    render();

    expect(cardImageSources()).toEqual([uploaded, DEFAULT_PROFILE_IMAGE]);
  });
});
