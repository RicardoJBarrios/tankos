import { APP_ID, inject, InjectionToken } from '@angular/core';

// Scoped to the Angular application so server and client allocate IDs independently.
const VALIDATION_ID_COUNTER = new InjectionToken<{ next: number }>('authn validation IDs', {
  providedIn: 'root',
  factory: () => ({ next: 0 }),
});

export function validationIdPrefix(): string {
  const appId = inject(APP_ID);
  const counter = inject(VALIDATION_ID_COUNTER);
  return `${appId}-authn-validation-${counter.next++}`;
}
