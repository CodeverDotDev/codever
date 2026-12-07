import {
  Component,
  Input,
  OnInit,
  ChangeDetectionStrategy,
} from '@angular/core';
import { UserDataService } from '../../../core/user-data.service';
import { UserDataProfile } from '../../../core/model/user-data-profile';
import { Observable } from 'rxjs';
import { RouterLink } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { profileImageOrDefault } from '../../../core/user/profile-image';

@Component({
  selector: 'app-following',
  templateUrl: './following.component.html',
  styleUrls: ['./following.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterLink, AsyncPipe],
})
export class FollowingComponent implements OnInit {
  @Input()
  userId: string;

  readonly profileImageOrDefault = profileImageOrDefault;

  followedUsers$: Observable<UserDataProfile[]>;

  constructor(private userDataService: UserDataService) {}

  ngOnInit() {
    this.followedUsers$ = this.userDataService.getFollowedUsers$(this.userId);
  }
}
