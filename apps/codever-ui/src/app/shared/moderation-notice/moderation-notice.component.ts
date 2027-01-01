import { Component, Input } from '@angular/core';
import type { OwnerNotice } from '../../core/personal-moderation.service';

// The admin preview and both owner views use the same wording. Off-topic
// explains the scope of the public collection, not a Terms violation.
const notices = {
  off_topic: {
    severity: 'Information',
    title: 'Off-topic',
    text: 'Public entries on Codever are for software development and related topics. This is not a Terms violation. You can keep this entry private, share it separately using a share link, or republish it if it fits that scope.',
  },
  spam: {
    severity: 'Warning',
    title: 'Spam or advertising',
    text: 'Please remove spam or advertising before republishing. Repeated violations may lead to account suspension.',
  },
  misleading: {
    severity: 'Warning',
    title: 'Misleading content',
    text: 'Please check the title, description, tags and any linked content for accuracy before republishing.',
  },
  inappropriate: {
    severity: 'Serious warning',
    title: 'Inappropriate content',
    text: 'Please review acceptable use before republishing. Serious or repeated violations may result in account suspension or termination.',
  },
  other_violation: {
    severity: 'Warning',
    title: 'Other policy violation',
    text: 'Please review the policy and resolve the issue before republishing.',
  },
} satisfies Record<OwnerNotice['reason'], {
  severity: 'Information' | 'Warning' | 'Serious warning';
  title: string;
  text: string;
}>;

@Component({
  selector: 'app-moderation-notice',
  templateUrl: './moderation-notice.component.html',
  styleUrls: ['./moderation-notice.component.scss'],
})
export class ModerationNoticeComponent {
  @Input({ required: true }) notice: OwnerNotice;
  readonly notices = notices;
}
