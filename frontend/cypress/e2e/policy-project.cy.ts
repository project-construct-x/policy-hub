/// <reference types="cypress" />

// Bausteine „Projektmitgliedschaft“ und „Projektrolle“: Eingabe, Validierung, Darstellung im
// Detail und ODRL im Format der ABAC-Extension des Connectors.

const PROJECT_CREDENTIAL = 'https://w3id.org/construct-x/vc/project-credential/ProjectMembership';
const PROJECT_A = '58172aac-d8ba-11ed-83ef-0b6b7f4e4ce7';
const PROJECT_B = '1223523525326534636';

function openNewPolicyWith(type: 'PROJECT_MEMBERSHIP' | 'PROJECT_ROLE', id: string): void {
  cy.visitWithMode('/policies/new', 'few');
  cy.getByCy('policyId-input').type(id);
  cy.getByCy('category-access').click();
  cy.getByCy(`palette-${type}`).click();
  cy.getByCy(`constraint-card-${type}`).should('exist');
}

describe('Policy – Projektmitgliedschaft', () => {
  it('übernimmt Projektkennungen als Chips und erzeugt projectID isAnyOf', () => {
    openNewPolicyWith('PROJECT_MEMBERSHIP', 'e2e-projekt');

    cy.getByCy('project-id-input').type(`${PROJECT_A}{enter}`);
    cy.getByCy('project-id-input').type(`${PROJECT_B},`);
    cy.getByCy('project-id-chip').should('have.length', 2);

    cy.getByCy('submit-policy').click();

    cy.getByCy('snackbar-success').should('exist');
    cy.getByCy('cc-project-ids').find('li').should('have.length', 2);
    cy.getByCy('legal-text').should(
      'contain',
      'Mitglied in mindestens einem der folgenden Projekte',
    );
    cy.getByCy('odrl-panel-header').click();
    cy.getByCy('odrl-json')
      .should('contain', `${PROJECT_CREDENTIAL}.credentialSubject.projectID`)
      .and('contain', 'odrl:isAnyOf')
      .and('contain', `[\\"${PROJECT_A}\\",\\"${PROJECT_B}\\"]`);
  });

  it('übernimmt eine ungültige Kennung nicht und blockiert das Speichern ohne Projekt', () => {
    openNewPolicyWith('PROJECT_MEMBERSHIP', 'e2e-projekt-ungueltig');

    cy.getByCy('project-id-input').type('P#1{enter}');
    cy.getByCy('project-id-chip').should('not.exist');
    cy.getByCy('project-id-error').should('be.visible');

    cy.getByCy('project-id-input').clear();
    cy.getByCy('submit-policy').click();
    cy.location('pathname').should('eq', '/policies/new');
    cy.getByCy('project-id-error').should('be.visible');
  });

  it('erlaubt unter „Erweitert“ einen anderen Credential-Typ und prüft ihn', () => {
    openNewPolicyWith('PROJECT_MEMBERSHIP', 'e2e-projekt-iri');

    cy.getByCy('project-id-input').type('P1{enter}');
    // Standardmäßig eingeklappt.
    cy.get('details').should('not.have.attr', 'open');
    cy.getByCy('credential-type-advanced').click();
    cy.getByCy('credential-type-input')
      .should('have.value', PROJECT_CREDENTIAL)
      .clear()
      .type('https://example.com/vc#Project');

    cy.getByCy('submit-policy').click();
    cy.location('pathname').should('eq', '/policies/new');
    cy.getByCy('credential-type-error').should('be.visible');
    cy.getByCy('credential-type-input').should('have.focus');

    cy.getByCy('credential-type-input').clear().type('https://example.com/vc/OwnProjectCredential');
    cy.getByCy('submit-policy').click();
    cy.getByCy('snackbar-success').should('exist');
    cy.getByCy('odrl-panel-header').click();
    cy.getByCy('odrl-json').should(
      'contain',
      'https://example.com/vc/OwnProjectCredential.credentialSubject.projectID',
    );
  });
});

describe('Policy – Projektrolle', () => {
  it('legt zwei Zuordnungen an (ODER) und erzeugt odrl:or aus Projekt UND Rolle', () => {
    openNewPolicyWith('PROJECT_ROLE', 'e2e-projektrolle');

    cy.getByCy('project-role-remove-0').should('not.exist');
    cy.getByCy('project-role-project-0').type(PROJECT_A);
    cy.getByCy('project-role-role-0').type('Fach');
    cy.getByCy('project-role-suggestion-Fachplaner').click();
    cy.getByCy('project-role-role-0').should('have.value', 'Fachplaner');

    cy.getByCy('project-role-add').click();
    cy.getByCy('project-role-project-1').should('have.focus').type(PROJECT_B);
    cy.getByCy('project-role-role-1').type('Bauleitung').blur();
    cy.getByCy('project-role-connector').should('have.text', 'ODER');
    cy.getByCy('project-role-remove-0').should('be.visible');

    cy.getByCy('submit-policy').click();

    cy.getByCy('snackbar-success').should('exist');
    cy.getByCy('cc-project-roles')
      .find('li')
      .should('have.length', 2)
      .first()
      .should('contain.text', `${PROJECT_A} · Fachplaner`);
    cy.getByCy('odrl-panel-header').click();
    cy.getByCy('odrl-json')
      .should('contain', '"odrl:or"')
      .and('contain', `${PROJECT_CREDENTIAL}.credentialSubject.roles`)
      .and('contain', '[\\"Bauleitung\\"]');
  });

  it('meldet fehlende Rolle und doppelte Kombination', () => {
    openNewPolicyWith('PROJECT_ROLE', 'e2e-projektrolle-fehler');

    cy.getByCy('project-role-project-0').type('P1');
    cy.getByCy('submit-policy').click();
    cy.location('pathname').should('eq', '/policies/new');
    cy.getByCy('project-role-role-error-0').should('be.visible');

    cy.getByCy('project-role-role-0').type('Fachplaner');
    cy.getByCy('project-role-add').click();
    cy.getByCy('project-role-project-1').type('P1');
    cy.getByCy('project-role-role-1').type('Fachplaner').blur();
    cy.getByCy('submit-policy').click();
    cy.location('pathname').should('eq', '/policies/new');
    cy.getByCy('project-role-role-error-1').should('be.visible');

    cy.getByCy('project-role-remove-1').click();
    cy.getByCy('project-role-remove-0').should('not.exist');
    cy.getByCy('project-role-add').should('have.focus');
  });
});
