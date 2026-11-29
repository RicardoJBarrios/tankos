import '@angular/compiler';
import { strict as assert } from 'node:assert';
import { AuthnStore, provideAuthnRuntime } from '@tankos/authn';
import { provideFirebaseAuthn } from '@tankos/authn/firebase';
import {
  AuthnSignInFormComponent,
  AuthnRecoveryFormComponent,
  AuthnAccountManagementComponent,
  provideAuthnTranslations,
} from '@tankos/authn/ui';
import {
  AuthnEmailAddressSchema,
  AuthnEmailPasswordCredentialsSchema,
  AuthnPasswordChangeSchema,
  AuthnEmailChangeSchema,
  AuthnEmailPasswordAccountDeletionSchema,
} from '@tankos/authn/validation';

assert.equal(typeof AuthnStore, 'function');
assert.equal(typeof provideAuthnRuntime, 'function');
assert.equal(typeof provideFirebaseAuthn, 'function');
assert.equal(typeof AuthnSignInFormComponent, 'function');
assert.equal(typeof AuthnRecoveryFormComponent, 'function');
assert.equal(typeof AuthnAccountManagementComponent, 'function');
assert.equal(typeof provideAuthnTranslations, 'function');
assert.equal(AuthnEmailAddressSchema.parse('person@example.com'), 'person@example.com');
assert.throws(() => AuthnEmailAddressSchema.parse('invalid'));
for (const schema of [
  AuthnEmailPasswordCredentialsSchema,
  AuthnPasswordChangeSchema,
  AuthnEmailChangeSchema,
  AuthnEmailPasswordAccountDeletionSchema,
]) assert.equal(typeof schema.parse, 'function');
console.log('Compiled authn entry points bundled and consumed successfully.');
