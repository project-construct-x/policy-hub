import { describe, expect, it, vi, type MockedFunction } from 'vitest';

import { TranslocoService } from '@jsverse/transloco';
import { Constraint } from '@shared/types/constraint.model';
import { Policy } from '@shared/types/policy.model';

import {
  buildLegalClauses,
  buildLegalDescription,
  hasDivergingLegalText,
} from './legal-description.helper';

/**
 * Fake-TranslocoService: gibt den i18n-Key deterministisch zurück (bei Parametern als
 * `key[name=wert;...]`). So lässt sich die Kompositionslogik prüfen, ohne an den konkreten
 * de.json-Text zu koppeln — getestet wird, WAS zusammengesetzt wird, nicht die Übersetzung.
 */
function makeTransloco(): TranslocoService {
  return {
    translate: vi.fn((key: string, params?: Record<string, unknown>) => {
      if (!params) return key;
      const vals = Object.entries(params)
        .map(([k, v]) => `${k}=${v}`)
        .join(';');
      return `${key}[${vals}]`;
    }),
  } as unknown as TranslocoService;
}

type Draft = Pick<Policy, 'category' | 'constraints'>;

const MEMBERSHIP = 'https://w3id.org/constructx/credentials/v0.1/MembershipCredential';
const SITE_ACCESS = 'https://example.com/credentials/SiteAccessCredential';

function draft(category: Policy['category'], constraints: Constraint[]): Draft {
  return { category, constraints };
}

describe('buildLegalDescription', () => {
  describe('ohne Bedingungen', () => {
    it('liefert den "unrestricted"-Text (kategorieunabhängig)', () => {
      const t = makeTransloco();
      expect(buildLegalDescription(draft('ACCESS', []), t)).toBe('legalDescription.unrestricted');
      expect(buildLegalDescription(draft('CONTRACT', []), t)).toBe('legalDescription.unrestricted');
    });
  });

  describe('Intro nach Kategorie', () => {
    it('ACCESS → introAccess', () => {
      const text = buildLegalDescription(
        draft('ACCESS', [{ type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] }]),
        makeTransloco(),
      );
      expect(text.startsWith('legalDescription.introAccess')).toBe(true);
    });

    it('CONTRACT → introContract', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [{ type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] }]),
        makeTransloco(),
      );
      expect(text.startsWith('legalDescription.introContract')).toBe(true);
    });
  });

  describe('Klausel je Bedingungstyp', () => {
    it('DATE_RANGE → interpoliert Start- und Enddatum formatiert', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [{ type: 'DATE_RANGE', startDate: '2026-06-01', endDate: '2027-12-31' }]),
        makeTransloco(),
      );
      expect(text).toContain('legalDescription.clause.dateRange[start=01.06.2026;end=31.12.2027]');
    });

    it('PARTICIPANT_DID → interpoliert die DIDs als kommagetrennte Liste', () => {
      const text = buildLegalDescription(
        draft('ACCESS', [
          { type: 'PARTICIPANT_DID', dids: ['did:web:a.example', 'did:web:b.example'] },
        ]),
        makeTransloco(),
      );
      expect(text).toContain(
        'legalDescription.clause.participantDid[dids=did:web:a.example, did:web:b.example]',
      );
    });

    it('DATA_SUBSET → listet je Eintrag die übersetzte Art und den Namen auf', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [{ type: 'DATA_SUBSET', selectors: ['field:a', 'submodel:urn:x#Y'] }]),
        makeTransloco(),
      );
      expect(text).toContain(
        'legalDescription.clause.dataSubset[selectors=' +
          'legalDescription.dataSubsetItem[kind=constraint.DATA_SUBSET.kind.field;identifier=a], ' +
          'legalDescription.dataSubsetItem[kind=constraint.DATA_SUBSET.kind.submodel;' +
          'identifier=urn:x#Y]]',
      );
    });
  });

  describe('CREDENTIAL_ATTRIBUTE', () => {
    it('beschreibt bekannte Merkmale fachlich über die Registry', () => {
      const text = buildLegalDescription(
        draft('ACCESS', [
          {
            type: 'CREDENTIAL_ATTRIBUTE',
            rules: [
              {
                credentialType: MEMBERSHIP,
                attributePath: 'memberType',
                operator: 'isAnyOf',
                value: '',
                values: ['consortium', 'associated'],
              },
              {
                credentialType: MEMBERSHIP,
                attributePath: 'workpackages',
                operator: 'isNoneOf',
                value: '',
                values: ['7', '8'],
              },
            ],
          },
        ]),
        makeTransloco(),
      );
      const known = (rule: string) =>
        'legalDescription.knownCredentialRuleItem[' +
        `credential=constraint.CREDENTIAL_ATTRIBUTE.membership.label;rule=${rule}]`;
      expect(text).toContain(
        'legalDescription.clause.credentialAttribute[rules=' +
          known(
            'legalDescription.membership.memberType.isAnyOf[values=' +
              'constraint.CREDENTIAL_ATTRIBUTE.membership.memberType.option.consortium, ' +
              'constraint.CREDENTIAL_ATTRIBUTE.membership.memberType.option.associated]',
          ) +
          '; ' +
          known('legalDescription.membership.workpackages.isNoneOf[values=7, 8]') +
          ']',
      );
    });

    it('ersetzt die Regeln durch "—", wenn ein bekanntes Merkmal einen unerlaubten Wert hat', () => {
      const text = buildLegalDescription(
        draft('ACCESS', [
          {
            type: 'CREDENTIAL_ATTRIBUTE',
            rules: [
              {
                credentialType: MEMBERSHIP,
                attributePath: 'memberType',
                operator: 'isAnyOf',
                value: '',
                values: ['partner'],
              },
            ],
          },
        ]),
        makeTransloco(),
      );
      expect(text).toContain('legalDescription.clause.credentialAttribute[rules=—]');
    });

    it('listet je Regel Credential, Attribut, übersetzten Vergleich und Wert auf', () => {
      const text = buildLegalDescription(
        draft('ACCESS', [
          {
            type: 'CREDENTIAL_ATTRIBUTE',
            rules: [
              {
                credentialType: MEMBERSHIP,
                attributePath: 'isMember',
                operator: 'eq',
                value: 'true',
                values: [],
              },
              {
                credentialType: SITE_ACCESS,
                attributePath: 'accessLevel',
                operator: 'gteq',
                value: '4',
                values: [],
              },
              {
                credentialType: SITE_ACCESS,
                attributePath: 'roles',
                operator: 'isAnyOf',
                value: '',
                values: ['A', 'B'],
              },
            ],
          },
        ]),
        makeTransloco(),
      );
      const item = (credential: string, attribute: string, operator: string, value: string) =>
        'legalDescription.credentialRuleItem[' +
        `credential=${credential};attribute=${attribute};` +
        `operator=constraint.CREDENTIAL_ATTRIBUTE.operator.${operator};value=${value}]`;
      const quoted = (value: string) => `legalDescription.credentialValue[value=${value}]`;
      expect(text).toContain(
        'legalDescription.clause.credentialAttribute[rules=' +
          item(MEMBERSHIP, 'isMember', 'eq', quoted('true')) +
          '; ' +
          item(SITE_ACCESS, 'accessLevel', 'gteq', '4') +
          '; ' +
          item(SITE_ACCESS, 'roles', 'isAnyOf', `${quoted('A')}, ${quoted('B')}`) +
          ']',
      );
    });

    it('ersetzt die Regeln durch "—", wenn eine Regel ungültig ist', () => {
      const text = buildLegalDescription(
        draft('ACCESS', [
          {
            type: 'CREDENTIAL_ATTRIBUTE',
            rules: [
              {
                credentialType: SITE_ACCESS,
                attributePath: 'accessLevel',
                operator: 'gteq',
                value: 'vier',
                values: [],
              },
            ],
          },
        ]),
        makeTransloco(),
      );
      expect(text).toContain('legalDescription.clause.credentialAttribute[rules=—]');
    });
  });

  describe('mehrere Bedingungen (nummerierte Liste mit Titel + Text)', () => {
    it('rendert je Bedingung einen nummerierten Unterpunkt (Titel) mit Text, in Reihenfolge', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [
          { type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] },
          { type: 'DATE_RANGE', startDate: '2026-06-01', endDate: '2027-12-31' },
        ]),
        makeTransloco(),
      );
      // Nummer + Constraint-Name als Überschrift, darunter der Beschreibungstext.
      expect(text).toContain('1. constraint.PARTICIPANT_DID.label');
      expect(text).toContain('2. constraint.DATE_RANGE.label');
      expect(text).toContain('legalDescription.clause.participantDid');
      expect(text).toContain('legalDescription.clause.dateRange');
      expect(text).not.toContain('legalDescription.and');
      const clause1Pos = text.indexOf('1. constraint.PARTICIPANT_DID.label');
      const clause2Pos = text.indexOf('2. constraint.DATE_RANGE.label');
      expect(clause1Pos).toBeGreaterThan(-1);
      expect(clause2Pos).toBeGreaterThan(clause1Pos);
    });

    it('trennt Einleitung, Titel und Text durch Zeilenumbrüche (kein Block-Text)', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [
          { type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] },
          { type: 'DATE_RANGE', startDate: '2026-06-01', endDate: '2027-12-31' },
        ]),
        makeTransloco(),
      );
      const lines = text.split('\n');
      expect(lines[0]).toBe('legalDescription.introContract');
      expect(lines[1]).toBe(''); // Leerzeile zwischen Intro und erstem Unterpunkt
      expect(lines[2]).toBe('1. constraint.PARTICIPANT_DID.label');
      expect(lines[3]).toBe('legalDescription.clause.participantDid[dids=did:web:a.example]');
      expect(lines[4]).toBe(''); // Leerzeile zwischen den Unterpunkten
      expect(lines[5]).toBe('2. constraint.DATE_RANGE.label');
      expect(lines[6].startsWith('legalDescription.clause.dateRange')).toBe(true);
    });
  });

  describe('buildLegalClauses (strukturiert für die Listendarstellung)', () => {
    it('liefert Intro nach Kategorie und je Constraint Titel + Text in Reihenfolge', () => {
      const result = buildLegalClauses(
        draft('ACCESS', [
          { type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] },
          { type: 'DATE_RANGE', startDate: '2026-06-01', endDate: '2027-12-31' },
        ]),
        makeTransloco(),
      );
      expect(result.intro).toBe('legalDescription.introAccess');
      expect(result.clauses).toHaveLength(2);
      expect(result.clauses[0]).toEqual({
        title: 'constraint.PARTICIPANT_DID.label',
        text: 'legalDescription.clause.participantDid[dids=did:web:a.example]',
      });
      expect(result.clauses[1].title).toBe('constraint.DATE_RANGE.label');
      expect(result.clauses[1].text).toContain('legalDescription.clause.dateRange');
    });

    it('liefert bei fehlenden Bedingungen den unrestricted-Text und keine Klauseln', () => {
      const result = buildLegalClauses(draft('CONTRACT', []), makeTransloco());
      expect(result.intro).toBe('legalDescription.unrestricted');
      expect(result.clauses).toEqual([]);
    });

    it('reicht den lang-Parameter durch (Titel und Text)', () => {
      const t = makeTransloco();
      buildLegalClauses(
        draft('ACCESS', [{ type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] }]),
        t,
        'de',
      );
      expect(t.translate).toHaveBeenCalledWith('legalDescription.introAccess', undefined, 'de');
      expect(t.translate).toHaveBeenCalledWith('constraint.PARTICIPANT_DID.label', undefined, 'de');
      expect(t.translate).toHaveBeenCalledWith(
        'constraint.PARTICIPANT_DID.legalText',
        undefined,
        'de',
      );
    });
  });

  describe('formatDate — Randfälle des gespeicherten Datums', () => {
    it('formatiert YYYY-MM-DD zeitzonenunabhängig zu dd.mm.yyyy', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [{ type: 'DATE_RANGE', startDate: '2027-01-05', endDate: '2027-02-10' }]),
        makeTransloco(),
      );
      // Regressionsschutz gegen UTC→lokal-Verschiebung (kein Off-by-one auf den 04.01.).
      expect(text).toContain('start=05.01.2027;end=10.02.2027');
    });

    it('leere Datumsangaben → Platzhalter "—"', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [{ type: 'DATE_RANGE', startDate: '', endDate: '' }]),
        makeTransloco(),
      );
      expect(text).toContain('start=—;end=—');
    });

    it('unparsebares Datum → Platzhalter "—" statt Rohwert', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [{ type: 'DATE_RANGE', startDate: 'not-a-date', endDate: 'not-a-date' }]),
        makeTransloco(),
      );
      expect(text).toContain('start=—;end=—');
    });
  });

  describe('erzwungene Sprache', () => {
    it('reicht den lang-Parameter an Transloco durch (für den gespeicherten de-Text)', () => {
      const t = makeTransloco();
      buildLegalDescription(
        draft('ACCESS', [{ type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] }]),
        t,
        'de',
      );
      expect(t.translate).toHaveBeenCalledWith('legalDescription.introAccess', undefined, 'de');
      expect(t.translate).toHaveBeenCalledWith(
        'constraint.PARTICIPANT_DID.legalText',
        undefined,
        'de',
      );
    });
  });

  /**
   * Transloco durchsucht das Ergebnis einer Ersetzung ERNEUT nach Platzhaltern:
   * `DefaultTranspiler.transpile()` läuft in einer `while`-Schleife über den bereits
   * ersetzten String, und `interpolationMatcher` ist ein Getter, der jedes Mal ein
   * frisches RegExp mit `lastIndex = 0` liefert. Ein Parameterwert, der selbst
   * `{{…}}` enthält, wird dadurch ein zweites Mal aufgelöst — im Fall
   * `{{start}}` → `{{start}}` ändert sich der String nie und die Schleife
   * terminiert nicht (eingefrorener Browser-Tab).
   *
   * Constraint-Werte stammen nicht nur aus der UI, sondern auch aus
   * `GET /v1/policies/:id`. Deshalb die Invariante: an `translate()` darf weder als
   * Key noch als Parameterwert jemals ein Interpolations-Delimiter gelangen.
   */
  describe('Schutz vor Transloco-Parameter-Injection', () => {
    const HOSTILE = '{{start}}';

    function argumentsPassedTo(t: TranslocoService): string[] {
      const calls = (t.translate as unknown as MockedFunction<TranslocoService['translate']>).mock
        .calls;
      return calls.flatMap(([key, params]) => [
        String(key),
        ...(params ? Object.values(params).map((v) => String(v)) : []),
      ]);
    }

    const hostileConstraints: [string, Constraint][] = [
      ['DATE_RANGE.startDate', { type: 'DATE_RANGE', startDate: HOSTILE, endDate: '2027-01-01' }],
      ['DATE_RANGE.endDate', { type: 'DATE_RANGE', startDate: '2027-01-01', endDate: HOSTILE }],
      ['PARTICIPANT_DID.dids', { type: 'PARTICIPANT_DID', dids: ['did:web:a.example', HOSTILE] }],
      [
        'DATA_SUBSET.selectors',
        { type: 'DATA_SUBSET', selectors: ['field:a', `field:${HOSTILE}`] },
      ],
      ...(['credentialType', 'attributePath', 'value'] as const).map(
        (field): [string, Constraint] => [
          `CREDENTIAL_ATTRIBUTE.rules[0].${field}`,
          {
            type: 'CREDENTIAL_ATTRIBUTE',
            rules: [
              {
                credentialType: SITE_ACCESS,
                attributePath: 'roles',
                operator: 'eq',
                value: 'Bauleitung',
                values: [],
                [field]: HOSTILE,
              },
            ],
          },
        ],
      ),
      [
        'CREDENTIAL_ATTRIBUTE.rules[0].values',
        {
          type: 'CREDENTIAL_ATTRIBUTE',
          rules: [
            {
              credentialType: SITE_ACCESS,
              attributePath: 'roles',
              operator: 'isAnyOf',
              value: '',
              values: ['Bauleitung', HOSTILE],
            },
          ],
        },
      ],
    ];

    for (const [label, constraint] of hostileConstraints) {
      it(`reicht keinen Interpolations-Delimiter an Transloco weiter: ${label}`, () => {
        const t = makeTransloco();
        buildLegalDescription(draft('CONTRACT', [constraint]), t, 'de');

        for (const arg of argumentsPassedTo(t)) {
          expect(arg).not.toContain('{{');
          expect(arg).not.toContain('}}');
        }
      });
    }

    it('ersetzt eine Teilnehmer-Liste mit ungültigem Eintrag durch den Platzhalter "—"', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [{ type: 'PARTICIPANT_DID', dids: ['did:web:a.example', 'kaputt'] }]),
        makeTransloco(),
      );
      expect(text).toContain('dids=—');
    });

    it('ersetzt eine Selektor-Liste mit ungültigem Eintrag durch den Platzhalter "—"', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [{ type: 'DATA_SUBSET', selectors: ['field:a', 'kaputt'] }]),
        makeTransloco(),
      );
      expect(text).toContain('selectors=—');
    });

    it('lässt bekannte Werte unverändert', () => {
      const text = buildLegalDescription(
        draft('CONTRACT', [{ type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] }]),
        makeTransloco(),
      );
      expect(text).toContain('dids=did:web:a.example');
    });
  });
});

describe('buildLegalDescription — Projekt-Bausteine', () => {
  const credentialType = 'https://w3id.org/construct-x/vc/project-credential/ProjectMembership';

  it('PROJECT_MEMBERSHIP → listet die Projekte', () => {
    const text = buildLegalDescription(
      draft('ACCESS', [{ type: 'PROJECT_MEMBERSHIP', credentialType, projectIds: ['P1', 'P2'] }]),
      makeTransloco(),
    );
    expect(text).toContain(
      'legalDescription.clause.projectMembership[projects=' +
        'legalDescription.credentialValue[value=P1], legalDescription.credentialValue[value=P2]]',
    );
  });

  it('PROJECT_ROLE → listet je Zuordnung Projekt und Rolle', () => {
    const text = buildLegalDescription(
      draft('ACCESS', [
        {
          type: 'PROJECT_ROLE',
          credentialType,
          assignments: [
            { projectId: 'P1', role: 'Fachplaner' },
            { projectId: 'P2', role: 'Auftraggeber' },
          ],
        },
      ]),
      makeTransloco(),
    );
    expect(text).toContain(
      'legalDescription.clause.projectRole[assignments=' +
        'legalDescription.projectRoleItem[project=P1;role=Fachplaner]; ' +
        'legalDescription.projectRoleItem[project=P2;role=Auftraggeber]]',
    );
  });

  it('reicht keine ungeprüften Werte mit Interpolations-Delimitern weiter', () => {
    const transloco = makeTransloco();
    const text = buildLegalDescription(
      draft('ACCESS', [
        { type: 'PROJECT_MEMBERSHIP', credentialType, projectIds: ['{{start}}'] },
        {
          type: 'PROJECT_ROLE',
          credentialType,
          assignments: [{ projectId: 'P1', role: '{{start}}' }],
        },
      ]),
      transloco,
    );
    expect(text).toContain('projects=—');
    expect(text).toContain('assignments=—');
    expect(text).not.toContain('{{start}}');
  });
});

describe('buildLegalClauses — unbekannter Constraint-Typ aus der API', () => {
  const unknownConstraint = { type: 'FOO' } as unknown as Constraint;

  it('übergeht den unbekannten Typ, statt beim Metadaten-Zugriff zu werfen', () => {
    const { clauses } = buildLegalClauses(
      draft('CONTRACT', [
        unknownConstraint,
        { type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] },
      ]),
      makeTransloco(),
    );

    expect(clauses).toHaveLength(1);
    expect(clauses[0].title).toBe('constraint.PARTICIPANT_DID.label');
  });

  it('fällt auf den "unrestricted"-Text zurück, wenn nur unbekannte Typen übrig bleiben', () => {
    const { intro, clauses } = buildLegalClauses(
      draft('CONTRACT', [unknownConstraint]),
      makeTransloco(),
    );

    expect(intro).toBe('legalDescription.unrestricted');
    expect(clauses).toEqual([]);
  });
});

describe('hasDivergingLegalText', () => {
  const policy: Pick<Policy, 'category' | 'constraints' | 'legalText'> = {
    category: 'ACCESS',
    constraints: [{ type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] }],
  };

  /** Genau der Text, den PolicyBuilderComponent.submit() beim Speichern mitschickt. */
  function derived(): string {
    return buildLegalDescription(policy, makeTransloco(), 'de');
  }

  it('meldet keine Abweichung, wenn der gespeicherte Text der abgeleitete ist', () => {
    expect(hasDivergingLegalText({ ...policy, legalText: derived() }, makeTransloco())).toBe(false);
  });

  it('meldet eine Abweichung, wenn der gespeicherte Text nicht zu den Constraints passt', () => {
    expect(
      hasDivergingLegalText(
        { ...policy, legalText: 'Die Nutzung der Daten ist uneingeschränkt gestattet.' },
        makeTransloco(),
      ),
    ).toBe(true);
  });

  it('meldet eine Abweichung, wenn die Constraints nachträglich verändert wurden', () => {
    // Gespeicherter Text passt zur Teilnehmer-Policy, die Constraints sagen inzwischen
    // etwas anderes — der Fall, den die Detailseite sonst stillschweigend überschreiben würde.
    expect(
      hasDivergingLegalText(
        {
          category: 'ACCESS',
          constraints: [{ type: 'DATE_RANGE', startDate: '2026-06-01', endDate: '2027-12-31' }],
          legalText: derived(),
        },
        makeTransloco(),
      ),
    ).toBe(true);
  });

  it('meldet nichts, wenn kein Text gespeichert ist (ältere Datensätze)', () => {
    expect(hasDivergingLegalText(policy, makeTransloco())).toBe(false);
    expect(hasDivergingLegalText({ ...policy, legalText: undefined }, makeTransloco())).toBe(false);
  });

  it('behandelt einen leeren gespeicherten Text als Abweichung', () => {
    expect(hasDivergingLegalText({ ...policy, legalText: '' }, makeTransloco())).toBe(true);
  });
});

describe('buildLegalClauses — logische Verknüpfung (UND/ODER)', () => {
  const two: Constraint[] = [
    { type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] },
    { type: 'DATE_RANGE', startDate: '2026-06-01', endDate: '2027-12-31' },
  ];

  it('nutzt bei OR mit mehreren Bedingungen den "mindestens eine"-Einleitungssatz (ACCESS)', () => {
    const { intro } = buildLegalClauses(
      { category: 'ACCESS', constraints: two, logicalOperator: 'OR' },
      makeTransloco(),
    );
    expect(intro).toBe('legalDescription.introAccessAnyOf');
  });

  it('nutzt bei OR mit mehreren Bedingungen den "mindestens eine"-Einleitungssatz (CONTRACT)', () => {
    const { intro } = buildLegalClauses(
      { category: 'CONTRACT', constraints: two, logicalOperator: 'OR' },
      makeTransloco(),
    );
    expect(intro).toBe('legalDescription.introContractAnyOf');
  });

  it('bleibt bei AND und bei fehlendem logicalOperator beim gewohnten Einleitungssatz', () => {
    const t = makeTransloco();
    expect(
      buildLegalClauses({ category: 'ACCESS', constraints: two, logicalOperator: 'AND' }, t).intro,
    ).toBe('legalDescription.introAccess');
    expect(buildLegalClauses({ category: 'ACCESS', constraints: two }, t).intro).toBe(
      'legalDescription.introAccess',
    );
  });

  it('bleibt bei OR mit nur einer Bedingung beim gewohnten Einleitungssatz (UND = ODER)', () => {
    const { intro } = buildLegalClauses(
      { category: 'CONTRACT', constraints: [two[0]], logicalOperator: 'OR' },
      makeTransloco(),
    );
    expect(intro).toBe('legalDescription.introContract');
  });

  it('meldet eine Abweichung, wenn der gespeicherte Text zur anderen Verknüpfung gehört', () => {
    const t = makeTransloco();
    const andText = buildLegalDescription({ category: 'ACCESS', constraints: two }, t, 'de');
    expect(
      hasDivergingLegalText(
        { category: 'ACCESS', constraints: two, logicalOperator: 'OR', legalText: andText },
        t,
      ),
    ).toBe(true);
  });
});

describe('buildLegalClauses — immer geltender Teildatensatz', () => {
  const participant: Constraint = { type: 'PARTICIPANT_DID', dids: ['did:web:a.example'] };
  const dateRange: Constraint = {
    type: 'DATE_RANGE',
    startDate: '2026-06-01',
    endDate: '2027-12-31',
  };
  const subset: Constraint = { type: 'DATA_SUBSET', selectors: ['field:a'] };

  it('steht ohne weitere Voraussetzungen als normale Klausel unter dem gewohnten Einleitungssatz', () => {
    const result = buildLegalClauses(
      { category: 'ACCESS', constraints: [subset], logicalOperator: 'OR' },
      makeTransloco(),
    );
    expect(result.intro).toBe('legalDescription.introAccess');
    expect(result.clauses.map((clause) => clause.title)).toEqual(['constraint.DATA_SUBSET.label']);
    expect(result.additional).toBeNull();
  });

  it('bildet bei OR einen eigenen Abschnitt und zählt nicht als ODER-Alternative', () => {
    const result = buildLegalClauses(
      {
        category: 'CONTRACT',
        constraints: [subset, participant, dateRange],
        logicalOperator: 'OR',
      },
      makeTransloco(),
    );
    expect(result.intro).toBe('legalDescription.introContractAnyOf');
    expect(result.clauses.map((clause) => clause.title)).toEqual([
      'constraint.PARTICIPANT_DID.label',
      'constraint.DATE_RANGE.label',
    ]);
    expect(result.additional?.intro).toBe('legalDescription.introAlwaysApplies');
    expect(result.additional?.clauses.map((clause) => clause.title)).toEqual([
      'constraint.DATA_SUBSET.label',
    ]);
  });

  it('nutzt bei OR mit nur einer weiteren Voraussetzung den gewohnten Einleitungssatz', () => {
    const { intro } = buildLegalClauses(
      { category: 'CONTRACT', constraints: [participant, subset], logicalOperator: 'OR' },
      makeTransloco(),
    );
    expect(intro).toBe('legalDescription.introContract');
  });

  it('nummeriert den zusätzlichen Abschnitt im gespeicherten Text fortlaufend', () => {
    const text = buildLegalDescription(
      {
        category: 'CONTRACT',
        constraints: [subset, participant, dateRange],
        logicalOperator: 'OR',
      },
      makeTransloco(),
    );
    const additionalIntro = text.indexOf('legalDescription.introAlwaysApplies');
    expect(text.indexOf('2. constraint.DATE_RANGE.label')).toBeLessThan(additionalIntro);
    expect(text.indexOf('3. constraint.DATA_SUBSET.label')).toBeGreaterThan(additionalIntro);
  });
});
