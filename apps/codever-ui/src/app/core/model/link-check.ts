export type LinkCheckResultValue =
  | 'works'
  | 'moved-same-address'
  | 'moved-different-address'
  | 'suspect'
  | 'dead'
  | 'cant-tell'
  | 'internal';

export type LinkCheckGroup =
  | 'dead'
  | 'suspect'
  | 'suggestions'
  | 'updated'
  | 'unclear';

export type LinkCheckRunState =
  | 'running'
  | 'paused'
  | 'finished'
  | 'stopped'
  | 'failed';

export interface LinkCheckRun {
  _id: string;
  state: LinkCheckRunState;
  reportOnly?: boolean;
  startedAt: string;
  finishedAt?: string;
  total: number;
  done: number;
  counts: Partial<Record<LinkCheckResultValue, number>>;
  refusedDomains?: string[];
}

export interface LinkCheckState {
  run: LinkCheckRun | null;
  nextStartAt: string | null;
}

interface LinkCheckFinding {
  bookmarkId: string;
  name: string;
  location: string;
  /** Missing when the link was replaced and not checked since. */
  result?: LinkCheckResultValue;
  reason?: string;
  newLocation?: string;
  previousLocation?: string;
  checkedAt?: string;
}

export interface LinkCheckResult extends LinkCheckFinding {
  clash?: 'own' | 'public';
}

export interface LinkCheckResultList<T = LinkCheckResult> {
  results: T[];
  total: number;
}

export interface LinkCheckExclusions {
  sites: string[];
  bookmarks: { bookmarkId: string; name: string; location: string }[];
}

export interface AdminLinkCheckState {
  run: LinkCheckRun | null;
  hasFinishedRun: boolean;
}

export interface AdminLinkCheckResult extends LinkCheckFinding {
  ownerId: string;
  ownerName?: string;
  clash?: boolean;
}

export const LINK_CHECK_RESULT_LABELS: Record<LinkCheckResultValue, string> = {
  dead: 'Dead',
  suspect: 'Suspect',
  'moved-different-address': 'Moved, different address',
  'moved-same-address': 'Moved, same address',
  works: 'Works',
  internal: 'Internal',
  'cant-tell': "Can't tell",
};

const REASONS: Record<string, string> = {
  loads: 'The page loads.',
  'temporary-redirect': 'The page loads, after a temporary redirect.',
  'permanent-redirect': 'The site says that the page moved for good.',
  'page-gone': 'The site says that the page no longer exists.',
  'domain-gone': 'The whole domain no longer exists.',
  'private-network': 'The link only works inside a private network.',
  'host-unknown':
    'Not found on the internet. It may only work in your company network.',
  refused: 'The site refused the check. It may still work in your browser.',
  'server-error': 'The site answered with an error of its own.',
  'unexpected-answer': 'The site gave an answer that says nothing certain.',
  timeout: 'The site took too long to answer.',
  connection: 'The connection to the site failed.',
  certificate: "The site's security certificate has a problem.",
  'redirect-loop': 'The site redirects too often.',
  'name-lookup': 'The address of the site could not be looked up.',
  'unsupported-link': 'Only ordinary http and https links are checked.',
  'unusual-port': 'Links with an unusual port are not checked.',
  'blocked-domain': 'Codever does not check links to this site.',
  'domain-limit':
    'Left for a later check, to not send too many requests to this site.',
  'excluded-site': 'The link leads to a site that is excluded.',
  'domain-paused':
    'The site refused earlier checks, so it is left alone for a while.',
};

export function linkCheckReason(
  item: Pick<LinkCheckFinding, 'result' | 'reason'>
): string {
  return item.result ? REASONS[item.reason] ?? '' : 'Not checked yet.';
}

export function isLinkCheckActive(run: LinkCheckRun | null): boolean {
  return run?.state === 'running' || run?.state === 'paused';
}
