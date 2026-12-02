import { TranslocoService } from '@jsverse/transloco';
import { alwaysApplies, Constraint, credentialValueKind } from '@shared/types/constraint.model';
import { logicalOperatorOf, Policy } from '@shared/types/policy.model';
import {
  CONSTRAINT_METADATA,
  keepKnownConstraints,
  orderConstraints,
} from '@features/policies/builder/metadata/constraint-metadata';
import { dataSubsetKindOption } from '@features/policies/builder/metadata/data-subset.data';
import {
  credentialOperatorOption,
  knownCredentialFor,
  knownPropertyDisplayValues,
  knownPropertyOf,
  knownPropertyOperator,
} from '@features/policies/builder/metadata/credential-attribute.data';
import {
  CREDENTIAL_ATTRIBUTE_PATH_PATTERN,
  CREDENTIAL_NUMBER_PATTERN,
  CREDENTIAL_TYPE_PATTERN,
  isValidCredentialValue,
  isValidDidWeb,
  isValidProjectId,
  parseDataSubsetSelector,
} from '@features/policies/builder/validators/constraint-validators';

/**
 * Anzeigewert für Constraint-Inhalte, die nicht aus der Metadaten-Registry stammen —
 * etwa weil das Backend einen ungültigen Wert geliefert hat.
 */
const UNKNOWN_VALUE = '—';

export interface LegalClause {
  /** Anzeigename des Constraints (Metadaten-Label), dient als Überschrift des Unterpunkts. */
  title: string;
  /** Juristischer Beschreibungssatz des Constraints. */
  text: string;
}

export interface LegalSection {
  intro: string;
  clauses: LegalClause[];
}

export interface LegalClauses {
  /**
   * Einleitungssatz (abhängig von Kategorie und Verknüpfung, bzw. der "unrestricted"-Text ohne
   * Bedingungen).
   */
  intro: string;
  /** Je Constraint eine eigenständige Klausel (Titel + Text); leer ohne Bedingungen. */
  clauses: LegalClause[];
  /**
   * Immer geltende Constraints (z.B. Teildatensatz), sofern es daneben Voraussetzungen gibt.
   * Eigener Abschnitt, damit sie bei ODER nicht unter "mindestens eine der folgenden
   * Voraussetzungen" fallen. Ohne weitere Voraussetzungen stehen sie in `clauses`.
   */
  additional: LegalSection | null;
}

/**
 * Zerlegt eine Policy in ihren juristischen Einleitungssatz und je Constraint eine eigenständige
 * Klausel. Grundlage für die Listendarstellung (ein Unterpunkt pro Bedingung) und für den
 * gespeicherten Text.
 *
 * Bei ODER-Verknüpfung und mehr als einer Bedingung lautet der Einleitungssatz "mindestens eine
 * der folgenden Voraussetzungen". Bei nur einer Bedingung sind UND und ODER gleichbedeutend; dann
 * bleibt es beim gewohnten Einleitungssatz.
 *
 * Immer geltende Constraints (`alwaysApplies()`) zählen nicht als Voraussetzung: Gibt es daneben
 * weitere Constraints, stehen sie in `additional` mit eigenem Einleitungssatz.
 *
 * Mit `lang` kann eine feste Sprache erzwungen werden (z.B. 'de' für den zu speichernden Text,
 * unabhängig von der aktiven UI-Sprache). Ohne `lang` wird die aktuell aktive Sprache verwendet.
 */
export function buildLegalClauses(
  policy: Pick<Policy, 'category' | 'constraints' | 'logicalOperator'>,
  transloco: TranslocoService,
  lang?: string,
): LegalClauses {
  // Constraints mit unbekanntem Typ übergehen: sie haben keinen Eintrag in der
  // Metadaten-Registry, und der Zugriff auf `labelKey`/`legalTextKey` würde werfen.
  // Für die Erläuterung ist Weglassen richtiger als ein Abbruch der ganzen Darstellung.
  const constraints = orderConstraints(keepKnownConstraints(policy.constraints));

  if (!constraints.length) {
    return {
      intro: transloco.translate('legalDescription.unrestricted', undefined, lang),
      clauses: [],
      additional: null,
    };
  }

  const toClause = (constraint: Constraint): LegalClause => ({
    title: transloco.translate(CONSTRAINT_METADATA[constraint.type].labelKey, undefined, lang),
    text: buildClause(constraint, transloco, lang),
  });

  const conditions = constraints.filter((constraint) => !alwaysApplies(constraint));
  const restrictions = constraints.filter((constraint) => alwaysApplies(constraint));

  if (!conditions.length) {
    return {
      intro: transloco.translate(introKey(policy.category, false), undefined, lang),
      clauses: restrictions.map(toClause),
      additional: null,
    };
  }

  const anyOf = logicalOperatorOf(policy) === 'OR' && conditions.length > 1;
  return {
    intro: transloco.translate(introKey(policy.category, anyOf), undefined, lang),
    clauses: conditions.map(toClause),
    additional: restrictions.length
      ? {
          intro: transloco.translate('legalDescription.introAlwaysApplies', undefined, lang),
          clauses: restrictions.map(toClause),
        }
      : null,
  };
}

/**
 * Erzeugt aus den Constraints einer Policy den zu speichernden juristischen Text als nummerierte
 * Liste: Einleitungssatz, danach je Bedingung ein nummerierter Unterpunkt aus Überschrift
 * (`1. <Name>`) und darunter dem Beschreibungstext. Ohne Bedingungen wird nur der
 * "unrestricted"-Einleitungstext geliefert.
 *
 * Ein Abschnitt `additional` folgt mit eigenem Einleitungssatz; die Nummerierung läuft weiter.
 *
 * Rückgabe bleibt ein String (Backend-Vertrag `legalText`); die Nummerierung ist locale-neutral.
 */
export function buildLegalDescription(
  policy: Pick<Policy, 'category' | 'constraints' | 'logicalOperator'>,
  transloco: TranslocoService,
  lang?: string,
): string {
  const { intro, clauses, additional } = buildLegalClauses(policy, transloco, lang);
  if (!clauses.length) {
    return intro;
  }
  const list = (items: LegalClause[], offset: number) =>
    items
      .map((clause, position) => `${offset + position + 1}. ${clause.title}\n${clause.text}`)
      .join('\n\n');
  const text = `${intro}\n\n${list(clauses, 0)}`;
  return additional
    ? `${text}\n\n${additional.intro}\n\n${list(additional.clauses, clauses.length)}`
    : text;
}

/**
 * Prüft, ob die **gespeicherte** Erläuterung einer Policy noch zu ihren gespeicherten
 * Constraints passt.
 *
 * Angezeigt werden soll der Text, der beim Speichern übermittelt und persistiert wurde
 * (`CreatePolicyRequest.legalText`) — angezeigt wird auf der Detailseite dagegen eine bei
 * jedem Aufruf neu aus den Constraints abgeleitete Fassung. Solange beides über diese UI
 * entsteht, ist es identisch; bei einem anderen Client, nachträglich geänderten Daten oder
 * einer angepassten Ableitungslogik läuft es auseinander, ohne dass es jemandem auffällt.
 *
 * Verglichen wird gegen die deutsche Fassung, weil `legalText` genau so erzeugt wird
 * (siehe `PolicyBuilderComponent.submit`) — unabhängig von der aktiven UI-Sprache.
 *
 * Ohne gespeicherten Text (ältere Datensätze) gibt es nichts zu vergleichen: `false`.
 */
export function hasDivergingLegalText(
  policy: Pick<Policy, 'category' | 'constraints' | 'logicalOperator' | 'legalText'>,
  transloco: TranslocoService,
): boolean {
  if (policy.legalText === undefined || policy.legalText === null) return false;
  return policy.legalText !== buildLegalDescription(policy, transloco, 'de');
}

/** Transloco-Keys bewusst ausgeschrieben statt zusammengesetzt (i18n-Regel: keine dynamischen Keys). */
function introKey(category: Policy['category'], anyOf: boolean): string {
  if (category === 'ACCESS') {
    return anyOf ? 'legalDescription.introAccessAnyOf' : 'legalDescription.introAccess';
  }
  return anyOf ? 'legalDescription.introContractAnyOf' : 'legalDescription.introContract';
}

/**
 * WICHTIG — warum hier gegen Whitelists geprüft wird statt die Werte direkt zu verwenden:
 *
 * Transloco durchsucht das Ergebnis einer Platzhalter-Ersetzung ERNEUT nach Platzhaltern
 * (`DefaultTranspiler.transpile()` iteriert über den bereits ersetzten String, und
 * `interpolationMatcher` liefert bei jedem Zugriff ein frisches RegExp mit `lastIndex = 0`).
 * Ein Parameterwert, der selbst `{{…}}` enthält, wird dadurch ein zweites Mal aufgelöst:
 * `{{legalDescription.unrestricted}}` schiebt einen fremden Satz in die Erläuterung, und
 * `{{start}}` ersetzt sich endlos selbst — die Schleife terminiert nie und der Tab friert ein.
 *
 * Constraint-Werte stammen nicht nur aus der UI (dort sind sie durch die Eingabe-Validierung
 * gedeckelt), sondern auch aus `GET /v1/policies/:id`. Ein HTTP-Response ist Eingabe; der
 * `Constraint`-Typ ist nur ein Compile-Zeit-Versprechen. Deshalb: nur Werte weiterreichen,
 * die nachweislich aus der Metadaten-Registry stammen.
 */
function buildClause(constraint: Constraint, transloco: TranslocoService, lang?: string): string {
  const meta = CONSTRAINT_METADATA[constraint.type];
  const base = transloco.translate(meta.legalTextKey, undefined, lang);

  switch (constraint.type) {
    case 'DATE_RANGE':
      return transloco.translate(
        'legalDescription.clause.dateRange',
        { start: formatDate(constraint.startDate), end: formatDate(constraint.endDate) },
        lang,
      );
    case 'PARTICIPANT_DID':
      // Die DIDs sind Freitext und lassen sich nicht gegen eine Registry prüfen. Stattdessen
      // gilt das strikte Format aus `DID_WEB_PATTERN` (kein `{}`), sonst `UNKNOWN_VALUE`.
      return transloco.translate(
        'legalDescription.clause.participantDid',
        { dids: formatDids(constraint.dids) },
        lang,
      );
    case 'DATA_SUBSET':
      // Namen sind Freitext wie bei PARTICIPANT_DID: nur Werte im strikten Selektor-Format
      // (kein `{}`), die Art wird über die Registry übersetzt.
      return transloco.translate(
        'legalDescription.clause.dataSubset',
        { selectors: formatSelectors(constraint.selectors, transloco, lang) },
        lang,
      );
    case 'CREDENTIAL_ATTRIBUTE':
      // Typnamen, Pfade und Werte sind Freitext: nur Werte im strikten Format der Validierung
      // (kein `{}`), der Operator wird über die Registry übersetzt.
      return transloco.translate(
        'legalDescription.clause.credentialAttribute',
        { rules: formatCredentialRules(constraint.rules, transloco, lang) },
        lang,
      );
    case 'PROJECT_MEMBERSHIP':
      // Projektkennungen sind Freitext: nur im strikten Format (kein `{}`), sonst `UNKNOWN_VALUE`.
      return transloco.translate(
        'legalDescription.clause.projectMembership',
        { projects: formatProjectIds(constraint.projectIds, transloco, lang) },
        lang,
      );
    case 'PROJECT_ROLE':
      return transloco.translate(
        'legalDescription.clause.projectRole',
        { assignments: formatProjectRoleAssignments(constraint.assignments, transloco, lang) },
        lang,
      );
    default:
      return base;
  }
}

/** z.B. `Feld „materialName“`; bei einem ungültigen Eintrag `UNKNOWN_VALUE`. */
function formatSelectors(selectors: unknown, transloco: TranslocoService, lang?: string): string {
  if (!Array.isArray(selectors) || !selectors.length) return UNKNOWN_VALUE;
  const items: string[] = [];
  for (const selector of selectors) {
    const parsed = parseDataSubsetSelector(selector);
    if (!parsed) return UNKNOWN_VALUE;
    const kind = transloco.translate(dataSubsetKindOption(parsed.kind).labelKey, undefined, lang);
    items.push(
      transloco.translate(
        'legalDescription.dataSubsetItem',
        { kind, identifier: parsed.identifier },
        lang,
      ),
    );
  }
  return items.join(', ');
}

/** Regeln durch Semikolon getrennt; ist eine Regel ungültig, insgesamt `UNKNOWN_VALUE`. */
function formatCredentialRules(rules: unknown, transloco: TranslocoService, lang?: string): string {
  if (!Array.isArray(rules) || !rules.length) return UNKNOWN_VALUE;
  const items: string[] = [];
  for (const rule of rules) {
    const item = formatCredentialRule(rule, transloco, lang);
    if (item === null) return UNKNOWN_VALUE;
    items.push(item);
  }
  return items.join('; ');
}

/** z.B. `Credential SiteAccessCredential, Attribut „accessLevel“ größer oder gleich 4`. */
function formatCredentialRule(
  rule: unknown,
  transloco: TranslocoService,
  lang?: string,
): string | null {
  if (typeof rule !== 'object' || rule === null) return null;
  const knownItem = formatKnownCredentialRule(rule, transloco, lang);
  if (knownItem !== undefined) return knownItem;

  const { credentialType, attributePath, operator, value, values } = rule as Record<
    string,
    unknown
  >;
  const option = credentialOperatorOption(operator);
  if (
    !option ||
    typeof credentialType !== 'string' ||
    !CREDENTIAL_TYPE_PATTERN.test(credentialType) ||
    typeof attributePath !== 'string' ||
    !CREDENTIAL_ATTRIBUTE_PATH_PATTERN.test(attributePath)
  ) {
    return null;
  }

  const quote = (text: string) =>
    transloco.translate('legalDescription.credentialValue', { value: text }, lang);
  let formattedValue: string;
  switch (credentialValueKind(option.operator)) {
    case 'number':
      if (typeof value !== 'string' || !CREDENTIAL_NUMBER_PATTERN.test(value)) return null;
      formattedValue = value;
      break;
    case 'text':
      if (!isValidCredentialValue(value)) return null;
      formattedValue = quote(value);
      break;
    case 'list':
      if (!Array.isArray(values) || !values.length || !values.every(isValidCredentialValue)) {
        return null;
      }
      formattedValue = values.map(quote).join(', ');
      break;
  }

  return transloco.translate(
    'legalDescription.credentialRuleItem',
    {
      credential: credentialType,
      attribute: attributePath,
      operator: transloco.translate(option.labelKey, undefined, lang),
      value: formattedValue,
    },
    lang,
  );
}

/**
 * Regel auf ein bekanntes Merkmal in fachlicher Sprache, z.B. `Mitgliedschaft: an mindestens einem
 * der Arbeitspakete 7, 8 beteiligt`. `undefined`, wenn die Regel kein bekanntes Merkmal betrifft;
 * `null`, wenn ein Wert nicht erlaubt ist.
 */
function formatKnownCredentialRule(
  rule: object,
  transloco: TranslocoService,
  lang?: string,
): string | null | undefined {
  const property = knownPropertyOf(rule);
  if (!property) return undefined;
  const operator = knownPropertyOperator(property, (rule as Record<string, unknown>)['operator']);
  const credential = knownCredentialFor(property);
  const displayValues = knownPropertyDisplayValues(
    property,
    (rule as Record<string, unknown>)['values'],
  );
  if (!operator || !credential || !displayValues) return null;

  const values = displayValues
    .map((item) =>
      'labelKey' in item ? transloco.translate(item.labelKey, undefined, lang) : item.text,
    )
    .join(', ');
  return transloco.translate(
    'legalDescription.knownCredentialRuleItem',
    {
      credential: transloco.translate(credential.labelKey, undefined, lang),
      rule: transloco.translate(operator.legalKey, { values }, lang),
    },
    lang,
  );
}

/** z.B. `„P1“, „P2“`; bei einem ungültigen Eintrag `UNKNOWN_VALUE`. */
function formatProjectIds(projectIds: unknown, transloco: TranslocoService, lang?: string): string {
  if (!Array.isArray(projectIds) || !projectIds.length || !projectIds.every(isValidProjectId)) {
    return UNKNOWN_VALUE;
  }
  return projectIds
    .map((projectId) =>
      transloco.translate('legalDescription.credentialValue', { value: projectId }, lang),
    )
    .join(', ');
}

/** z.B. `Projekt „P1“ als „Fachplaner“; Projekt „P2“ als „Bauleitung“`. */
function formatProjectRoleAssignments(
  assignments: unknown,
  transloco: TranslocoService,
  lang?: string,
): string {
  if (!Array.isArray(assignments) || !assignments.length) return UNKNOWN_VALUE;
  const items: string[] = [];
  for (const assignment of assignments) {
    const { projectId, role } = (
      typeof assignment === 'object' && assignment !== null ? assignment : {}
    ) as Record<string, unknown>;
    if (!isValidProjectId(projectId) || !isValidCredentialValue(role)) return UNKNOWN_VALUE;
    items.push(
      transloco.translate('legalDescription.projectRoleItem', { project: projectId, role }, lang),
    );
  }
  return items.join('; ');
}

function formatDids(dids: unknown): string {
  if (!Array.isArray(dids) || !dids.length || !dids.every(isValidDidWeb)) return UNKNOWN_VALUE;
  return dids.join(', ');
}

function formatDate(iso: string): string {
  if (!iso) return UNKNOWN_VALUE;
  // Reine Datumsangaben (YYYY-MM-DD, das Format der DATE_RANGE-Eingabe) direkt formatieren,
  // ohne sie durch `new Date()` in UTC-Mitternacht zu wandeln. Sonst kippt der lokale Tag
  // in Zeitzonen westlich von UTC um einen Tag — beim gespeicherten Text unzulässig.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    return `${day}.${month}.${year}`;
  }
  const d = new Date(iso);
  // Kein Rohwert-Fallback: ein unparsebarer Wert würde sonst ungeprüft als
  // Transloco-Parameter in die Erläuterung gelangen (siehe Hinweis an `buildClause`).
  if (isNaN(d.getTime())) return UNKNOWN_VALUE;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}
