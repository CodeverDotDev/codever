import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PRIVACY_POLICY_VERSION } from '../../core/legal/terms-version';

@Component({
  selector: 'app-privacy-policy',
  templateUrl: './privacy-policy.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./privacy-policy.component.scss'],
  imports: [DatePipe, RouterLink, NgTemplateOutlet],
})
export class PrivacyPolicyComponent {
  /** Only the sections, without the page header (used in dialogs). */
  readonly embedded = input(false);
  readonly privacyPolicyVersion = PRIVACY_POLICY_VERSION;
}
