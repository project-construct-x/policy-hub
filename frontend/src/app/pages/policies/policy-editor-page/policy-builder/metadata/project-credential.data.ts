/**
 * Vorbelegte Typ-IRI des Projekt-Credentials (ein Credential je Projekt mit `projectID` und
 * `roles`). Noch nicht verbindlich festgelegt; im Editor unter „Erweitert“ änderbar. Das Format
 * (`https://…/<Großbuchstabe…>`, ohne `#`) erkennt die ABAC-Extension des Connectors.
 */
export const DEFAULT_PROJECT_CREDENTIAL_TYPE =
  'https://w3id.org/construct-x/vc/project-credential/ProjectMembership';

/** Attribute des Projekt-Credentials im `credentialSubject`. */
export const PROJECT_ID_ATTRIBUTE = 'projectID';
export const PROJECT_ROLES_ATTRIBUTE = 'roles';

/**
 * Vorschläge für Rollen. VORLÄUFIG: abgeleitet aus dem Startvokabular der Participation-Ontologie
 * (conx-part) und Beispielen; das Rollen-Vokabular ist noch nicht veröffentlicht. Freie Eingabe
 * bleibt immer möglich. Die Werte werden genau so ins ODRL übernommen.
 */
export const PROJECT_ROLE_SUGGESTIONS: readonly string[] = [
  'Auftraggeber',
  'Auftragnehmer',
  'Lieferant',
  'Architekt',
  'Ingenieur',
  'Fachunternehmer',
  'Fachplaner',
];
