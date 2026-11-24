import { Component } from '@angular/core';
import { AuthnSignInFormComponent } from '@tankos/authn';

/** Host-owned sign-in route composed from the reusable authentication form. */
@Component({
  selector: 'app-sign-in-page',
  standalone: true,
  imports: [AuthnSignInFormComponent],
  template: '<main><h1>Sign in</h1><authn-sign-in-form /></main>',
})
export class SignInPage {}
