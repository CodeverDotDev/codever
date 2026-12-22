## MODIFIED Requirements

### Requirement: Dashboard landing page guides users to personal sections

The authenticated `/dashboard` page SHALL present an overview rather than
rendering a personal section inside a tab group. It SHALL group links to
bookmarks, notes, and tags under "Your content"; saved searches under
"Search"; and following, followers, and Shared by me under "Community".
Each link SHALL include a brief description of its destination. A fourth
group, "Your data & account", SHALL offer exporting and importing data and
the account actions described in the `account-data-self-service`
capability. The "Your content" links SHALL stay plain links to their
sections, without action buttons inside them.

#### Scenario: User opens the dashboard landing page
- **WHEN** an authenticated user navigates to `/dashboard`
- **THEN** the page displays the four groups and their descriptions
- **AND** each of the seven personal sections has a visible navigation link
- **AND** the "Your data & account" group is shown

#### Scenario: User opens the dashboard with an old tab query
- **WHEN** an authenticated user navigates to `/dashboard?tab=notes`
- **THEN** the dashboard displays its overview page
- **AND** the query parameter does not select or render a section
