## ADDED Requirements

### Requirement: Encrypted notes cannot be shared

Creating a sharing link for an encrypted note SHALL be refused with HTTP 409
and the code `ENCRYPTED_NOTE`, and SHALL create no link. The web app SHALL
NOT offer sharing for encrypted notes.

#### Scenario: Link is requested
- **WHEN** the owner requests a sharing link for an encrypted note through
  the API
- **THEN** the response is HTTP 409 with `ENCRYPTED_NOTE` and no link exists
