import {
  LogicalOperator,
  Policy,
  POLICY_ID_PREFIX,
  PolicyCategory,
} from '@shared/types/policy.model';
import { Constraint } from '@shared/types/constraint.model';
import { Page, PageRequest } from '@shared/types/page.model';
import { MEMBERSHIP_CREDENTIAL_TYPE } from '@features/policies/builder/metadata/credential-attribute.data';
import { DEFAULT_PROJECT_CREDENTIAL_TYPE } from '@features/policies/builder/metadata/project-credential.data';
import { BehaviorSubject } from 'rxjs';

export type PolicyMockMode = 'empty' | 'few' | 'many';

const MOCK_MODE_KEY = 'mock-policy-mode';
const DEFAULT_MOCK_MODE: PolicyMockMode = 'few';

/**
 * `localStorage` ist nicht immer verfügbar: bei blockiertem Site-Storage (Enterprise-Policy,
 * Safari-Lockdown) oder in einem eingebetteten `<iframe>` wirft schon der Zugriff einen
 * `SecurityError`. Das hier läuft beim Auswerten des Moduls — also noch vor
 * `bootstrapApplication()`, wo der `catch` in `main.ts` nicht mehr greifen würde.
 */
function readStoredMockMode(): PolicyMockMode {
  try {
    return (localStorage.getItem(MOCK_MODE_KEY) as PolicyMockMode) || DEFAULT_MOCK_MODE;
  } catch {
    return DEFAULT_MOCK_MODE;
  }
}

const policyMockMode$ = new BehaviorSubject<PolicyMockMode>(readStoredMockMode());

export function getPolicyMockMode$() {
  return policyMockMode$.asObservable();
}

export function getCurrentPolicyMockMode(): PolicyMockMode {
  return policyMockMode$.value;
}

export function setPolicyMockMode(mode: PolicyMockMode): void {
  try {
    localStorage.setItem(MOCK_MODE_KEY, mode);
  } catch {
    // Ohne Persistenz gilt der Modus nur für diese Session — kein Grund, den Switcher
    // scheitern zu lassen.
  }
  policyMockMode$.next(mode);
}

let policies: Policy[] = [];

function buildPolicy(params: {
  id: string;
  policyId: string;
  category: PolicyCategory;
  constraints: Constraint[];
  logicalOperator?: LogicalOperator;
  createdAt: string;
  updatedAt: string;
}): Policy {
  return { logicalOperator: 'AND', ...params, policyId: `${POLICY_ID_PREFIX}${params.policyId}` };
}

function generatePolicies(mode: PolicyMockMode): Policy[] {
  switch (mode) {
    case 'empty':
      return [];
    case 'few':
      return [
        buildPolicy({
          id: '00000000-0000-0000-0000-000000000001',
          policyId: 'oeffentlicher-zugriff-projektdokumentation',
          category: 'ACCESS',
          constraints: [],
          createdAt: '2026-03-15T10:30:00Z',
          updatedAt: '2026-04-29T09:40:00Z',
        }),
        buildPolicy({
          id: '00000000-0000-0000-0000-000000000002',
          policyId: 'zugriff-konsortium-mitglieder',
          category: 'ACCESS',
          constraints: [
            {
              type: 'PARTICIPANT_DID',
              dids: ['did:web:bauunternehmen-sued.example', 'did:web:planungsbuero-west.example'],
            },
          ],
          createdAt: '2026-04-10T08:00:00Z',
          updatedAt: '2026-04-28T16:10:00Z',
        }),
        buildPolicy({
          id: '00000000-0000-0000-0000-000000000004',
          policyId: 'geodaten-bis-2027',
          category: 'CONTRACT',
          constraints: [
            { type: 'PARTICIPANT_DID', dids: ['did:web:vermessung-nord.example'] },
            { type: 'DATE_RANGE', startDate: '2026-06-01', endDate: '2027-12-31' },
          ],
          createdAt: '2026-02-05T13:15:00Z',
          updatedAt: '2026-04-02T10:00:00Z',
        }),
        buildPolicy({
          id: '00000000-0000-0000-0000-000000000005',
          policyId: 'vermessungsdaten-teilauszug',
          category: 'CONTRACT',
          constraints: [
            { type: 'DATA_SUBSET', selectors: ['submodel:Vermessungspunkt', 'field:koordinaten'] },
          ],
          createdAt: '2026-01-20T11:00:00Z',
          updatedAt: '2026-04-21T09:30:00Z',
        }),
        buildPolicy({
          id: '00000000-0000-0000-0000-000000000006',
          policyId: 'bim-koordination-q2-2027',
          category: 'CONTRACT',
          // Beispiel für eine ODER-Verknüpfung (Zeitraum wird im ODRL als inneres odrl:and ausgegeben).
          logicalOperator: 'OR',
          constraints: [
            { type: 'PARTICIPANT_DID', dids: ['did:web:bim-koordination.example'] },
            { type: 'DATE_RANGE', startDate: '2027-01-01', endDate: '2027-06-30' },
          ],
          createdAt: '2026-04-15T16:00:00Z',
          updatedAt: '2026-04-15T16:00:00Z',
        }),
        buildPolicy({
          id: '00000000-0000-0000-0000-000000000007',
          policyId: 'materialpruefberichte-pruefstellen',
          category: 'ACCESS',
          constraints: [
            { type: 'PARTICIPANT_DID', dids: ['did:web:pruefstelle-mitte.example'] },
            { type: 'DATE_RANGE', startDate: '2026-08-01', endDate: '2027-07-31' },
            {
              type: 'CREDENTIAL_ATTRIBUTE',
              rules: [
                {
                  credentialType: MEMBERSHIP_CREDENTIAL_TYPE,
                  attributePath: 'memberType',
                  operator: 'isAnyOf',
                  value: '',
                  values: ['consortium'],
                },
                {
                  credentialType: MEMBERSHIP_CREDENTIAL_TYPE,
                  attributePath: 'workpackages',
                  operator: 'isAnyOf',
                  value: '',
                  values: ['7', '8'],
                },
              ],
            },
          ],
          createdAt: '2026-03-01T09:00:00Z',
          updatedAt: '2026-04-20T14:30:00Z',
        }),
      ];
    case 'many':
      return [
        ...generatePolicies('few'),
        buildPolicy({
          id: '00000000-0000-0000-0000-000000000008',
          policyId: 'baustellendoku-alle-bedingungen',
          category: 'CONTRACT',
          constraints: [
            { type: 'PARTICIPANT_DID', dids: ['did:web:baustelle-ost.example'] },
            { type: 'DATE_RANGE', startDate: '2026-09-01', endDate: '2028-03-31' },
            { type: 'DATA_SUBSET', selectors: ['record:bautagebuch'] },
          ],
          createdAt: '2026-03-01T09:00:00Z',
          updatedAt: '2026-04-20T14:30:00Z',
        }),
        buildPolicy({
          id: '00000000-0000-0000-0000-000000000009',
          policyId: 'geodaten-flurstuecke-partner',
          category: 'ACCESS',
          constraints: [
            {
              type: 'PARTICIPANT_DID',
              dids: ['did:web:vermessung-nord.example', 'did:web:stadtwerke.example%3A8443:edc'],
            },
            {
              type: 'DATA_SUBSET',
              selectors: ['submodel:Flurstueck', 'field:flurstuecksnummer', 'record:2027-Q1'],
            },
          ],
          createdAt: '2026-01-15T13:00:00Z',
          updatedAt: '2026-03-30T09:15:00Z',
        }),
        buildPolicy({
          id: '00000000-0000-0000-0000-000000000010',
          policyId: 'qualitaetssicherung-befristet-2027',
          category: 'CONTRACT',
          constraints: [
            { type: 'DATE_RANGE', startDate: '2026-07-01', endDate: '2027-12-31' },
            {
              type: 'PROJECT_MEMBERSHIP',
              credentialType: DEFAULT_PROJECT_CREDENTIAL_TYPE,
              projectIds: ['58172aac-d8ba-11ed-83ef-0b6b7f4e4ce7'],
            },
            {
              type: 'PROJECT_ROLE',
              credentialType: DEFAULT_PROJECT_CREDENTIAL_TYPE,
              assignments: [
                { projectId: '58172aac-d8ba-11ed-83ef-0b6b7f4e4ce7', role: 'Fachplaner' },
                { projectId: '58172aac-d8ba-11ed-83ef-0b6b7f4e4ce7', role: 'Auftraggeber' },
              ],
            },
          ],
          createdAt: '2026-02-15T10:00:00Z',
          updatedAt: '2026-04-18T08:45:00Z',
        }),
      ];
  }
}

export function initializePolicies(): void {
  policies = generatePolicies(getCurrentPolicyMockMode());
}

/** Bildet Spring Data `?sort=<property>,<asc|desc>` nach (ISO-Timestamps sortieren lexikalisch korrekt). */
function sortPolicies(list: Policy[], sort?: string): Policy[] {
  if (!sort) return [...list];
  const [property, direction] = sort.split(',');
  const key = property as keyof Policy;
  const sign = direction === 'desc' ? -1 : 1;
  return [...list].sort((a, b) => {
    const aValue = a[key] ?? '';
    const bValue = b[key] ?? '';
    if (aValue === bValue) return 0;
    return (aValue > bValue ? 1 : -1) * sign;
  });
}

export function getMockedPolicyPage(request: PageRequest = {}): Page<Policy> {
  if (policies.length === 0 && getCurrentPolicyMockMode() !== 'empty') {
    initializePolicies();
  }

  const size = request.size ?? 20;
  const number = request.page ?? 0;
  const sorted = sortPolicies(policies, request.sort);
  const totalElements = sorted.length;
  const totalPages = size > 0 ? Math.ceil(totalElements / size) : 0;
  const start = number * size;
  const content = sorted.slice(start, start + size);

  return {
    content,
    totalElements,
    totalPages,
    size,
    number,
    numberOfElements: content.length,
    first: number === 0,
    last: totalPages === 0 || number >= totalPages - 1,
    empty: content.length === 0,
  };
}

export function getMockedPolicyById(id: string): Policy | undefined {
  if (policies.length === 0 && getCurrentPolicyMockMode() !== 'empty') {
    initializePolicies();
  }
  return policies.find((p) => p.id === id);
}

export function createMockedPolicy(data: {
  policyId: string;
  category: PolicyCategory;
  constraints: Constraint[];
  logicalOperator?: LogicalOperator;
  legalText?: string;
}): Policy {
  if (policies.length === 0 && getCurrentPolicyMockMode() !== 'empty') {
    initializePolicies();
  }
  const now = new Date().toISOString();
  const newPolicy: Policy = {
    // Das Backend erwartet eine UUID als `@PathVariable UUID id` — eine andere Form
    // (z.B. `generated-100`) würde ein späteres GET/PUT/DELETE mit 400 ablehnen.
    id: crypto.randomUUID(),
    policyId: data.policyId,
    category: data.category,
    constraints: data.constraints ?? [],
    // Wie das Backend: fehlt das Feld (älterer Client), gilt AND.
    logicalOperator: data.logicalOperator ?? 'AND',
    createdAt: now,
    updatedAt: now,
    // Die Erläuterung der Constraints wird vom Client erzeugt und laut Backend-Vertrag unverändert
    // persistiert und wieder ausgeliefert — der Mock bildet genau das ab.
    legalText: data.legalText,
  };
  policies = [newPolicy, ...policies];
  return newPolicy;
}

export function updateMockedPolicy(
  id: string,
  data: {
    policyId: string;
    category: PolicyCategory;
    constraints: Constraint[];
    logicalOperator?: LogicalOperator;
    legalText?: string;
  },
): Policy | undefined {
  if (policies.length === 0 && getCurrentPolicyMockMode() !== 'empty') {
    initializePolicies();
  }
  const index = policies.findIndex((p) => p.id === id);
  if (index === -1) return undefined;

  const updated: Policy = {
    ...policies[index],
    policyId: data.policyId,
    category: data.category,
    constraints: data.constraints ?? [],
    logicalOperator: data.logicalOperator ?? 'AND',
    legalText: data.legalText,
    updatedAt: new Date().toISOString(),
  };
  policies[index] = updated;
  return updated;
}

export function deleteMockedPolicy(id: string): boolean {
  if (policies.length === 0 && getCurrentPolicyMockMode() !== 'empty') {
    initializePolicies();
  }
  const before = policies.length;
  policies = policies.filter((p) => p.id !== id);
  return policies.length < before;
}

// Re-initialize when mock mode changes
policyMockMode$.subscribe(() => {
  initializePolicies();
});
