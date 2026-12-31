# Spec Delta

## MODIFIED Requirements

### Requirement: Confirm bookmark deletion
The system SHALL require confirmation before deleting a bookmark, and SHALL
offer the Delete action only to the bookmark's owner. Administrators remove
other users' public bookmarks through Moderate or the admin dashboard.

#### Scenario: Confirm deletion
- **WHEN** an authorized user selects Delete and confirms the dialog
- **THEN** the system proceeds with deletion

#### Scenario: Cancel deletion
- **WHEN** an authorized user selects Delete and cancels the dialog
- **THEN** the bookmark remains unchanged

#### Scenario: Unauthorized user views a bookmark
- **WHEN** a user who is not the bookmark's owner, including an
  administrator, views a bookmark
- **THEN** the card shows no Delete button
- **AND** an administrator sees Moderate instead if the bookmark is public
