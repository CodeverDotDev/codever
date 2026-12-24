import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import {
  LINK_CHECK_RESULT_LABELS,
  LinkCheckResultValue,
  LinkCheckRun,
  LinkCheckRunState,
  isLinkCheckActive,
} from '../../core/model/link-check';

const STATE_TEXTS: Record<LinkCheckRunState, string> = {
  running: 'Checking links…',
  paused: 'Paused, because the server cannot look up addresses right now.',
  finished: 'Finished',
  stopped: 'Stopped',
  failed: 'Ended early, because the server could not look up addresses.',
};

/** State, progress and counts of the latest link check, with Stop. */
@Component({
  selector: 'app-link-check-progress',
  templateUrl: './link-check-progress.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
})
export class LinkCheckProgressComponent {
  readonly run = input.required<LinkCheckRun>();
  readonly busy = input(false);
  readonly stopCheck = output<void>();

  readonly active = computed(() => isLinkCheckActive(this.run()));
  readonly stateText = computed(() => STATE_TEXTS[this.run().state]);
  readonly percent = computed(() => {
    const { done, total } = this.run();
    return total > 0 ? Math.round((done / total) * 100) : 100;
  });
  readonly counts = computed(() =>
    Object.entries(LINK_CHECK_RESULT_LABELS)
      .map(([result, label]) => ({
        label,
        count: this.run().counts?.[result as LinkCheckResultValue] ?? 0,
      }))
      .filter(({ count }) => count > 0)
  );
}
