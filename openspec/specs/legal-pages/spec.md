# legal-pages Specification

## Purpose

The Terms of Service and Privacy Policy pages show the current legal text
with its version and effective date, so users know which version they
accept.

## Requirements

### Requirement: Terms of Service page shows the current version

The `/terms-and-conditions` page SHALL show the Terms of Service text of
the current version, with its version and effective date at the top. The
version and effective date SHALL match those returned by `GET
/api/public/terms`. The page SHALL be readable without signing in.

#### Scenario: Visit the Terms page

- **WHEN** anyone opens `/terms-and-conditions`
- **THEN** the page shows the Terms of Service with "Version 2.0" and its
  effective date at the top

#### Scenario: Same version as the API

- **WHEN** `GET /api/public/terms` returns version `2.0`
- **THEN** `/terms-and-conditions` shows version `2.0`

### Requirement: Privacy Policy page shows the current version

The `/privacy-policy` page SHALL show the Privacy Policy text, with its
version and effective date at the top, and SHALL be readable without
signing in. It SHALL name the operator and a contact email address, and list the
recipients of personal data, retention periods and the user's rights.

#### Scenario: Visit the Privacy page

- **WHEN** anyone opens `/privacy-policy`
- **THEN** the page shows the Privacy Policy with its version, effective
  date, operator and contact email

### Requirement: Legal pages contain no unfinished text

The Terms of Service and Privacy Policy pages SHALL NOT contain draft
markers, placeholders (text in `[[double brackets]]`) or empty values such
as a missing governing law.

#### Scenario: No placeholders

- **WHEN** either page is shown
- **THEN** it contains no `[[` or `]]` and no "DRAFT" notice
