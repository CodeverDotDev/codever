import {
  Component,
  Input,
  OnInit,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Observable } from 'rxjs';
import { UserDataProfile } from '../../../core/model/user-data-profile';
import { UserDataService } from '../../../core/user-data.service';
import { RouterLink } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { profileImageOrDefault } from '../../../core/user/profile-image';

@Component({
  selector: 'app-followers',
  templateUrl: './followers.component.html',
  styleUrls: ['./followers.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterLink, AsyncPipe],
})
export class FollowersComponent implements OnInit {
  @Input()
  userId: string;

  readonly profileImageOrDefault = profileImageOrDefault;

  followers$: Observable<UserDataProfile[]>;

  constructor(private userDataService: UserDataService) {}

  ngOnInit() {
    this.followers$ = this.userDataService.getFollowers$(this.userId);
  }
}
