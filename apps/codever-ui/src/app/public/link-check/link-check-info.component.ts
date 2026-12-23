import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Explains the link checker to site owners who find it in their logs. */
@Component({
  selector: 'app-link-check-info',
  templateUrl: './link-check-info.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
})
export class LinkCheckInfoComponent {}
