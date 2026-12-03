import {
  alwaysApplies,
  Constraint,
  CredentialRule,
  credentialValuesToJson,
  credentialValueKind,
} from '@shared/types/constraint.model';
import { logicalOperatorOf, Policy, PolicyCategory } from '@shared/types/policy.model';
import {
  PROJECT_ID_ATTRIBUTE,
  PROJECT_ROLES_ATTRIBUTE,
} from '@features/policies/builder/metadata/project-credential.data';

const CX_POLICY_NS = 'https://w3id.org/catenax/2025/9/policy/';
const ODRL_USE = 'odrl:use';
const CX_ACCESS = `${CX_POLICY_NS}access`;
/** Teilnehmer-Identität im EDC-Namespace; Format wie in der HTX Connector Management UI. */
const EDC_CONNECTOR = 'edc:connector';
/**
 * PLATZHALTER: Für die Teildatensatz-Auswahl gibt es (noch) keinen abgestimmten Left-Operand im
 * Construct-X-Vokabular. Der Policy Hub erzeugt nur das Template; Namespace und Name sind
 * mit dem ausliefernden Dienst abzustimmen und dann hier und im Backend zu ersetzen.
 */
const CON_X_DATA_SUBSET = 'https://w3id.org/construct-x/policy/DataSubset';

const ODRL_CONTEXT = {
  '@vocab': 'https://w3id.org/edc/v0.0.1/ns/',
  edc: 'https://w3id.org/edc/v0.0.1/ns/',
  odrl: 'http://www.w3.org/ns/odrl/2/',
};

export interface OdrlAtomicConstraint {
  'odrl:leftOperand': { '@id': string };
  'odrl:operator': { '@id': string };
  'odrl:rightOperand': string | string[];
}

export interface OdrlAndConstraint {
  'odrl:and': OdrlConstraintNode[];
}

export interface OdrlOrConstraint {
  'odrl:or': OdrlConstraintNode[];
}

export type OdrlConstraintGroup = OdrlAndConstraint | OdrlOrConstraint;

/** Element einer logischen Gruppe: ein atomarer Constraint oder eine verschachtelte Gruppe. */
export type OdrlConstraintNode = OdrlAtomicConstraint | OdrlConstraintGroup;

interface OdrlPermission {
  'odrl:action': { '@id': string };
  'odrl:constraint'?: OdrlConstraintGroup;
}

/**
 * EDC-PolicyDefinition-Envelope (Management-API `/v3/policydefinitions`).
 * Access- und Contract-Policy teilen dasselbe Envelope; sie unterscheiden sich per
 * Catena-X-Konvention nur über die `odrl:action` (Access = `access`, Contract = `odrl:use`).
 * Die endgültige Rolle wird technisch erst in der ContractDefinition festgelegt.
 */
export interface OdrlPolicyDefinition {
  '@context': typeof ODRL_CONTEXT;
  '@type': 'PolicyDefinition';
  '@id': string;
  policy: {
    '@context': 'http://www.w3.org/ns/odrl.jsonld';
    '@type': 'Set';
    'odrl:permission': OdrlPermission[];
    'odrl:prohibition': [];
    'odrl:obligation': [];
  };
}

/** Catena-X-Konvention: Access Policy -> `access`, Contract/Usage Policy -> `odrl:use`. */
export function actionForCategory(category: PolicyCategory): string {
  return category === 'ACCESS' ? CX_ACCESS : ODRL_USE;
}

/**
 * Übersetzt einen fachlichen Constraint in einen oder mehrere ODRL-Knoten, die per UND gelten.
 * Die meisten Typen liefern genau einen atomaren Constraint; ein `DATE_RANGE` liefert zwei (Start
 * via `gteq`, Ende via `lteq`), ein `CREDENTIAL_ATTRIBUTE` einen je Regel. Ein `PROJECT_ROLE` mit
 * mehreren Zuordnungen liefert einen einzigen `odrl:or`-Knoten. Mehrere Knoten eines Typs werden
 * in `odrlConstraintGroup` gruppiert.
 */
export function constraintToOdrl(constraint: Constraint): OdrlConstraintNode[] {
  switch (constraint.type) {
    case 'DATE_RANGE':
      return [
        {
          'odrl:leftOperand': { '@id': `${CX_POLICY_NS}DataUsageStartDate` },
          'odrl:operator': { '@id': 'odrl:gteq' },
          'odrl:rightOperand': constraint.startDate,
        },
        {
          'odrl:leftOperand': { '@id': `${CX_POLICY_NS}DataUsageEndDate` },
          'odrl:operator': { '@id': 'odrl:lteq' },
          'odrl:rightOperand': constraint.endDate,
        },
      ];
    case 'PARTICIPANT_DID':
      // Komma-getrennter String statt Array: so erwartet es der Connector (die HTX Connector UI
      // schreibt und liest `edc:connector` genauso). did:web-Werte enthalten keine Kommas.
      return [
        {
          'odrl:leftOperand': { '@id': EDC_CONNECTOR },
          'odrl:operator': { '@id': 'odrl:eq' },
          'odrl:rightOperand': constraint.dids.join(','),
        },
      ];
    case 'DATA_SUBSET':
      return [
        {
          'odrl:leftOperand': { '@id': CON_X_DATA_SUBSET },
          'odrl:operator': { '@id': 'odrl:isAnyOf' },
          'odrl:rightOperand': [...constraint.selectors],
        },
      ];
    case 'CREDENTIAL_ATTRIBUTE':
      return constraint.rules.map(credentialRuleToOdrl);
    case 'PROJECT_MEMBERSHIP':
      // Ein Credential je Projekt: Mitglied, wenn die `projectID` eines Credentials passt.
      return [
        {
          'odrl:leftOperand': {
            '@id': projectAttribute(constraint.credentialType, PROJECT_ID_ATTRIBUTE),
          },
          'odrl:operator': { '@id': 'odrl:isAnyOf' },
          'odrl:rightOperand': JSON.stringify(constraint.projectIds),
        },
      ];
    case 'PROJECT_ROLE': {
      // Projekt und Rolle stammen aus demselben Credential (eines je Projekt); daher bindet das UND
      // innerhalb einer Zuordnung die Rolle an das Projekt.
      const groups = constraint.assignments.map((assignment): OdrlAtomicConstraint[] => [
        {
          'odrl:leftOperand': {
            '@id': projectAttribute(constraint.credentialType, PROJECT_ID_ATTRIBUTE),
          },
          'odrl:operator': { '@id': 'odrl:eq' },
          'odrl:rightOperand': assignment.projectId,
        },
        {
          'odrl:leftOperand': {
            '@id': projectAttribute(constraint.credentialType, PROJECT_ROLES_ATTRIBUTE),
          },
          'odrl:operator': { '@id': 'odrl:isAnyOf' },
          'odrl:rightOperand': JSON.stringify([assignment.role]),
        },
      ]);
      return groups.length === 1
        ? groups[0]
        : [{ 'odrl:or': groups.map((atomics) => ({ 'odrl:and': atomics })) }];
    }
  }
}

function projectAttribute(credentialType: string, attribute: string): string {
  return `${credentialType}.credentialSubject.${attribute}`;
}

/**
 * Eine Regel im Format der ABAC-Extension des Connectors:
 * `<Credential-Typ-URL>.credentialSubject.<pfad>`. Listen stehen als JSON-String im
 * rightOperand (z.B. `"[7,8]"` oder `"[\"A\",\"B\"]"`) — ein echtes JSON-Array wertet die Extension
 * nicht aus.
 */
function credentialRuleToOdrl(rule: CredentialRule): OdrlAtomicConstraint {
  return {
    'odrl:leftOperand': {
      '@id': `${rule.credentialType}.credentialSubject.${rule.attributePath}`,
    },
    'odrl:operator': { '@id': `odrl:${rule.operator}` },
    'odrl:rightOperand':
      credentialValueKind(rule.operator) === 'list'
        ? credentialValuesToJson(rule.values)
        : rule.value,
  };
}

/**
 * Bildet die Constraints einer Policy auf die logische Gruppe unter `odrl:constraint` ab.
 *
 * - `AND`: alle atomaren Constraints flach in `odrl:and` (identisch zur bisherigen Ausgabe).
 * - `OR`: je fachlichem Constraint ein Element in `odrl:or`. Liefert ein Constraint mehrere
 *   atomare Constraints (`DATE_RANGE`: Start UND Ende), werden sie in ein inneres `odrl:and`
 *   gewickelt — flach im `odrl:or` hieße es sonst "Startdatum ODER Enddatum".
 * - Immer geltende Constraints (`DATA_SUBSET`, siehe `alwaysApplies()`) stehen
 *   bei `OR` nicht im `odrl:or`, sondern werden per äußerem `odrl:and` angehängt:
 *   `{ odrl:and: [ { odrl:or: [...] }, <Teildatensatz> ] }`. Bleibt höchstens eine Voraussetzung
 *   übrig, ist UND gleichbedeutend und alles steht flach in `odrl:and`.
 *
 * Ohne Constraints gibt es keine Gruppe (`undefined`).
 */
export function odrlConstraintGroup(
  policy: Pick<Policy, 'constraints' | 'logicalOperator'>,
): OdrlConstraintGroup | undefined {
  if (policy.constraints.length === 0) return undefined;

  if (logicalOperatorOf(policy) === 'OR') {
    const conditions = policy.constraints.filter((constraint) => !alwaysApplies(constraint));
    const restrictions = policy.constraints.filter((constraint) => alwaysApplies(constraint));
    if (!restrictions.length) return orGroup(conditions);
    return {
      'odrl:and': [
        ...(conditions.length > 1 ? [orGroup(conditions)] : conditions.flatMap(constraintToOdrl)),
        ...restrictions.flatMap(constraintToOdrl),
      ],
    };
  }

  return { 'odrl:and': policy.constraints.flatMap(constraintToOdrl) };
}

function orGroup(constraints: readonly Constraint[]): OdrlOrConstraint {
  const nodes = constraints.map((constraint): OdrlConstraintNode => {
    const nodes = constraintToOdrl(constraint);
    return nodes.length === 1 ? nodes[0] : { 'odrl:and': nodes };
  });
  return { 'odrl:or': nodes };
}

export function policyToOdrl(policy: Policy): OdrlPolicyDefinition {
  const group = odrlConstraintGroup(policy);

  const permissionObj: OdrlPermission = {
    'odrl:action': { '@id': actionForCategory(policy.category) },
    ...(group && { 'odrl:constraint': group }),
  };

  return {
    '@context': ODRL_CONTEXT,
    '@type': 'PolicyDefinition',
    '@id': policy.policyId,
    policy: {
      '@context': 'http://www.w3.org/ns/odrl.jsonld',
      '@type': 'Set',
      'odrl:permission': [permissionObj],
      'odrl:prohibition': [],
      'odrl:obligation': [],
    },
  };
}
