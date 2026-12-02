# Spec Delta

## MODIFIED Requirements

### Requirement: Download the original notebook file from note details

When viewing the details of a note whose content type is `notebook`, the system
SHALL offer a download action that saves that note's stored original notebook
JSON as a `.ipynb` file. The action SHALL be offered on note details only, and
SHALL NOT be offered in note list or summary views.

#### Scenario: Notebook note details offer a download
- **WHEN** a user opens the details of a note whose content type is `notebook`
- **THEN** a notebook download action is presented alongside the note's other
  detail actions

#### Scenario: Downloaded file is the original notebook
- **WHEN** the user activates the notebook download action
- **THEN** the system saves a file whose contents are the note's stored
  original notebook JSON and whose media type is `application/x-ipynb+json`,
  named from the note's source file name when it is set, otherwise from the
  note title with an `.ipynb` extension

#### Scenario: Markdown notes are unaffected
- **WHEN** a user opens the details of a note whose content type is `markdown`
- **THEN** no notebook download action is presented

#### Scenario: Notebook note without stored source
- **WHEN** a user opens the details of a notebook note that has no stored
  original notebook JSON
- **THEN** no notebook download action is presented and the note renders as it
  does today

#### Scenario: No download action in list or summary views
- **WHEN** a note whose content type is `notebook` is rendered in a list or
  summary context instead of note details
- **THEN** no notebook download action is presented

## ADDED Requirements

### Requirement: Notebook upload records the source file name

Uploading a `.ipynb` file in the note editor SHALL set the note's source file
name to the uploaded file's name. Removing the uploaded notebook SHALL clear
the source file name.

#### Scenario: Notebook upload sets the source file name
- **WHEN** the user uploads `analysis.ipynb` and saves the note
- **THEN** the saved notebook note's source file name is `analysis.ipynb`

#### Scenario: Removing the notebook clears the source file name
- **WHEN** the user removes the uploaded notebook in the editor and saves the
  note as markdown
- **THEN** the saved note has no source file name
