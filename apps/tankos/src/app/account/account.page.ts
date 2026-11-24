import { Component } from '@angular/core';
import { AuthnAccountManagementComponent } from '@tankos/authn';

/** App-owned account page composed from the reusable authn controls. */
@Component({
  selector: 'app-account-page',
  standalone: true,
  imports: [AuthnAccountManagementComponent],
  template: '<main><h1>Account</h1><authn-account-management /></main>',
})
export class AccountPage {}
