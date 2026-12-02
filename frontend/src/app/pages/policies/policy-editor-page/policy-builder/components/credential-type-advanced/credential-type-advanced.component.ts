import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

/**
 * Eingeklappter Bereich „Erweitert“ mit der Typ-IRI des Credentials. Für die meisten Nutzer passt
 * die Vorbelegung; wer ein eigenes Credential nutzt, ändert sie hier.
 *
 * Bei einem Fehler klappt der Bereich automatisch auf, damit der Builder das fehlerhafte Feld
 * fokussieren kann und der Fehler sichtbar ist.
 */
@Component({
  selector: 'app-credential-type-advanced',
  imports: [FormsModule, TranslocoDirective, MatFormFieldModule, MatInputModule],
  templateUrl: './credential-type-advanced.component.html',
  styleUrl: './credential-type-advanced.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CredentialTypeAdvancedComponent {
  readonly credentialType = input.required<string>();
  /** Fehler aus der Submit-Validierung für das Feld, `null` ohne Fehler. */
  readonly errorKey = input<string | null>(null);
  /** Macht Feldnamen und IDs im Formular eindeutig. */
  readonly fieldId = input.required<string>();

  readonly credentialTypeChange = output<string>();

  readonly open = signal(false);

  readonly errorStateMatcher: ErrorStateMatcher = {
    isErrorState: () => !!this.errorKey(),
  };

  constructor() {
    effect(() => {
      if (this.errorKey()) this.open.set(true);
    });
  }

  onToggle(event: Event): void {
    this.open.set((event.target as HTMLDetailsElement).open);
  }
}
