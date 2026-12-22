import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TERMS_VERSION } from '../../core/legal/terms-version';

@Component({
  selector: 'app-terms-of-service',
  templateUrl: './terms-of-service.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./terms-of-service.component.scss'],
  imports: [DatePipe, RouterLink, NgTemplateOutlet],
})
export class TermsOfServiceComponent {
  /** Only the sections, without the page header (used in dialogs). */
  readonly embedded = input(false);
  readonly termsVersion = TERMS_VERSION;
}
