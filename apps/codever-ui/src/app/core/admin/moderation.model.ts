import { CopyableField } from '../model/copyable-field';
import type { ContentReport, OwnerNotice } from '../personal-moderation.service';
import { AdminEntryRef } from './admin.model';

type ReportReason = ContentReport['reason'];
export const REPORT_LABELS: Record<ReportReason, string> = {
  spam: 'Spam or advertising',
  misleading: 'Misleading content',
  inappropriate: 'Inappropriate content',
  off_topic: 'Off-topic',
  other: 'Other',
};

export type ModerationClassification = OwnerNotice['reason'] | 'legitimate';
export type ModerationAction = 'keep' | 'unpublish' | 'delete';
export type ModerationResult = ModerationAction | 'unavailable';

export interface ModerationTarget extends AdminEntryRef {
  // Queue reviews start with a case ID. Card reviews discover it on load.
  caseId?: string;
}

export interface ModerationCase extends AdminEntryRef {
  caseId: string;
  title: string;
  openedAt: string;
  reportCount: number;
  countsByReason: Partial<Record<ReportReason, number>>;
  changed: boolean;
}

export interface ModerationPage {
  items: ModerationCase[];
  page: number;
  limit: number;
  total: number;
}

export interface ModerationReview extends Omit<ModerationCase, 'caseId' | 'openedAt'> {
  // Explicit null means the admin reviewed an entry with no open reports.
  caseId: string | null;
  openedAt: string | null;
  revision: string;
  entry: {
    name?: string;
    title?: string;
    location?: string;
    description?: string;
    descriptionHtml?: string;
    publishedOn?: string;
    sourceCodeURL?: string;
    language?: string;
    youtubeVideoId?: string;
    stackoverflowQuestionId?: string;
    reference?: string;
    sourceFileName?: string;
    content?: string;
    contentType?: 'markdown' | 'notebook';
    notebookContent?: string;
    tags?: string[];
    copyableFields?: CopyableField[];
  };
  reports: {
    reason: ReportReason;
    details?: string;
    createdAt: string;
    current: boolean;
  }[];
}

export interface ModerationDecision {
  revision: string;
  classification: ModerationClassification;
  action: ModerationAction;
  rationale: string;
  ownerMessage?: string;
}

export interface RecordedDecision {
  caseId: string;
  classification: ModerationClassification;
  action: ModerationAction;
  rationale: string;
  adminId: string;
  decidedAt: string;
}
