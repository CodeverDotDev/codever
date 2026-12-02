describe('header search', () => {
  it('shows the chip panel when the search box is focused', () => {
    cy.viewport(1280, 800);
    cy.visit('/');
    cy.get('[role=combobox]').click();
    cy.get('[data-test=search-panel]').should('be.visible');
    cy.get('[data-test=search-chip-public]').should('be.visible');
    cy.get('.search-panel-overlay').then(($pane) => {
      cy.get('[data-test=search-panel]')
        .invoke('outerWidth')
        .should('be.closeTo', Number($pane.innerWidth()), 1);
    });
  });

  it('opens the panel when typing into the autofocused search box', () => {
    cy.viewport(1280, 800);
    cy.visit('/');
    cy.focused().should('have.attr', 'role', 'combobox');
    cy.get('[data-test=search-panel]').should('not.exist');
    cy.focused().type('react');
    cy.get('[data-test=search-panel]').should('be.visible');
    cy.get('[data-test=search-chip-public]').should('be.visible');
  });

  it('suggests scopes while typing "in:"', () => {
    cy.viewport(1280, 800);
    cy.visit('/');
    cy.get('[role=combobox]').type('react in:p');
    cy.get('[data-test=search-suggestion-pinned]').should('be.visible');
    cy.get('[data-test=search-suggestion-history]').should('not.exist');
  });

  it('suggests favorites for "in:f"', () => {
    cy.viewport(1280, 800);
    cy.visit('/');
    cy.get('[role=combobox]').type('react in:f');
    cy.get('[data-test=search-suggestion-favorites]').should('be.visible');
    cy.get('[data-test=search-suggestion-pinned]').should('not.exist');
  });

  it('keeps an in: token when Public is tapped', () => {
    cy.viewport(1280, 800);
    cy.visit('/');
    cy.get('[role=combobox]').type('react in:pinned');
    cy.get('[data-test=search-chip-public]').click();
    cy.get('[role=combobox]').should('have.value', 'react in:pinned');
  });

  it('dims the scope chips for anonymous users', () => {
    cy.viewport(1280, 800);
    cy.visit('/');
    cy.get('[role=combobox]').click();
    cy.get('[data-test=search-chip-favorites]')
      .should('have.class', 'disabled-look')
      .and('have.attr', 'aria-disabled', 'true');
  });

  it('opens a full-width search sheet on small screens', () => {
    cy.viewport(375, 700);
    cy.visit('/');
    cy.get('[data-test=search-open-mobile]').click();
    cy.get('[data-test=search-sheet]').should('be.visible');
    cy.get('[data-test=search-panel]').should('be.visible');
    cy.get('[data-test=search-close-mobile]').click();
    cy.get('[data-test=search-sheet]').should('not.be.visible');
  });
});
