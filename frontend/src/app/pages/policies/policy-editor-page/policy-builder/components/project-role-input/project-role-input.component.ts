import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { ConXButtonComponent } from '@ui/button/con-x-button.component';
import { ProjectRoleAssignment } from '@shared/types/constraint.model';
import { ValidationError } from '@features/policies/builder/validators/constraint-validators';
import { PROJECT_ROLE_SUGGESTIONS } from '@features/policies/builder/metadata/project-credential.data';

type AssignmentField = 'projectId' | 'role';

/**
 * Zuordnungen aus Projekt und Rolle. Jede Zeile ist eine Kombination; mehrere Zeilen sind per ODER
 * verknüpft. Die Rolle wird frei eingegeben, Vorschläge kommen aus `PROJECT_ROLE_SUGGESTIONS`.
 * Es gibt immer mindestens eine Zeile; der Papierkorb erscheint erst ab zwei Zeilen.
 */
@Component({
  selector: 'app-project-role-input',
  imports: [
    FormsModule,
    TranslocoDirective,
    MatAutocompleteModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ConXButtonComponent,
  ],
  templateUrl: './project-role-input.component.html',
  styleUrl: './project-role-input.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectRoleInputComponent {
  readonly assignments = input.required<readonly ProjectRoleAssignment[]>();
  /** Index des Constraints in der Policy; macht die Feldnamen im Formular eindeutig. */
  readonly constraintIndex = input.required<number>();
  /** Fehler aus der Submit-Validierung dieses Constraints, leer ohne Fehler. */
  readonly errors = input<readonly ValidationError[]>([]);

  readonly assignmentsChange = output<ProjectRoleAssignment[]>();

  private readonly liveAnnouncer = inject(LiveAnnouncer);
  private readonly transloco = inject(TranslocoService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly assignmentsErrorKey = computed(
    () => this.errors().find((error) => error.field.endsWith('.assignments'))?.messageKey ?? null,
  );

  private readonly matchers = new Map<string, ErrorStateMatcher>();

  errorKey(assignmentIndex: number, field: AssignmentField): string | null {
    const suffix = `.assignments[${assignmentIndex}].${field}`;
    return this.errors().find((error) => error.field.endsWith(suffix))?.messageKey ?? null;
  }

  errorStateMatcher(assignmentIndex: number, field: AssignmentField): ErrorStateMatcher {
    const key = `${assignmentIndex}.${field}`;
    let matcher = this.matchers.get(key);
    if (!matcher) {
      matcher = { isErrorState: () => !!this.errorKey(assignmentIndex, field) };
      this.matchers.set(key, matcher);
    }
    return matcher;
  }

  fieldName(assignmentIndex: number, field: AssignmentField): string {
    return `project-role-${this.constraintIndex()}-${assignmentIndex}-${field}`;
  }

  /** Vorschläge, gefiltert nach der bisherigen Eingabe. */
  roleSuggestions(role: string): readonly string[] {
    const query = role.trim().toLowerCase();
    return PROJECT_ROLE_SUGGESTIONS.filter((suggestion) =>
      suggestion.toLowerCase().includes(query),
    );
  }

  update(assignmentIndex: number, patch: Partial<ProjectRoleAssignment>): void {
    this.assignmentsChange.emit(
      this.assignments().map((assignment, index) =>
        index === assignmentIndex ? { ...assignment, ...patch } : assignment,
      ),
    );
  }

  /** Leerraum am Rand entfernen, sobald das Feld verlassen wird (beim Tippen bleibt er erhalten). */
  trimField(assignmentIndex: number, field: AssignmentField): void {
    const value = this.assignments()[assignmentIndex]?.[field] ?? '';
    if (value !== value.trim()) this.update(assignmentIndex, { [field]: value.trim() });
  }

  addAssignment(): void {
    const newIndex = this.assignments().length;
    this.assignmentsChange.emit([...this.assignments(), { projectId: '', role: '' }]);
    void this.liveAnnouncer.announce(this.transloco.translate('a11y.projectRole.added'));
    this.focusAfterRender(`[data-cy="project-role-project-${newIndex}"]`);
  }

  removeAssignment(assignmentIndex: number): void {
    if (this.assignments().length <= 1) return;
    this.assignmentsChange.emit(
      this.assignments().filter((_assignment, index) => index !== assignmentIndex),
    );
    void this.liveAnnouncer.announce(this.transloco.translate('a11y.projectRole.removed'));
    // Der gedrückte Button verschwindet; der Fokus geht auf „Zuordnung hinzufügen“.
    this.focusAfterRender('[data-cy="project-role-add"]');
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
