# user-profile-pictures Specification

## Purpose

Defines which profile picture Codever shows for a user and makes sure that
showing it never sends user or viewer data to a third-party avatar service.

## Requirements

### Requirement: New accounts have no third-party profile picture
When Codever creates the user data for a new account, it SHALL NOT set a
profile picture URL, and SHALL NOT derive any value from the user's email
address for that purpose.

#### Scenario: First sign-in creates user data without a picture
- **WHEN** a user signs in for the first time and their user data is created
- **THEN** the stored profile has no picture URL
- **AND** no request is made to gravatar.com or any other avatar service

### Requirement: Default avatar is served by Codever
Wherever a user's profile picture is shown (public profile page, followers
list, following list, profile settings), the system SHALL show the user's
uploaded picture if one is set, and otherwise a default avatar image served
from Codever's own domain.

#### Scenario: User without a picture on the public profile page
- **WHEN** anyone opens the public profile of a user who has no picture URL
- **THEN** the page shows the Codever default avatar
- **AND** the browser loads no image from gravatar.com

#### Scenario: User with an uploaded picture
- **WHEN** a user has uploaded a profile picture
- **THEN** that picture is shown on the public profile page, in followers
  and following lists, and in profile settings

#### Scenario: Followers and following lists
- **WHEN** a followers or following list contains a user with no picture URL
- **THEN** that user's card shows the Codever default avatar

### Requirement: Share image of a public profile
The public profile page SHALL set its `og:image` to the user's uploaded
picture if one is set, and otherwise to the Codever default share image.

#### Scenario: Profile without a picture is shared
- **WHEN** the public profile of a user without a picture URL is rendered
- **THEN** `og:image` is
  `https://www.codever.dev/assets/img/og-image/codever-og-image.jpeg`

### Requirement: Existing Gravatar pictures are removed
A one-off data migration SHALL remove the profile picture URL of every user
whose URL points to gravatar.com, and SHALL leave every other picture URL
unchanged. Running it again SHALL change nothing.

#### Scenario: Gravatar URL is removed
- **WHEN** the migration runs and a user's picture URL starts with
  `https://gravatar.com/` or `https://www.gravatar.com/`
- **THEN** that user's profile no longer has a picture URL

#### Scenario: Uploaded picture is kept
- **WHEN** the migration runs and a user's picture URL points to the
  Codever S3 bucket
- **THEN** that URL is unchanged

#### Scenario: Dry run
- **WHEN** the migration runs in dry-run mode
- **THEN** it reports how many users would change and modifies nothing

### Requirement: No admin endpoint writes Gravatar URLs
The API SHALL NOT offer an endpoint that sets profile pictures from a hash
of users' email addresses.

#### Scenario: Removed admin endpoint
- **WHEN** an administrator calls `PUT /api/admin/users/profile/image-url`
- **THEN** the API responds 404 Not Found
