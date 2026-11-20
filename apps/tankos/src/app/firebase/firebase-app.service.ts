import { Service } from '@angular/core';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { environment } from '../../environments/environment';

@Service()
export class FirebaseAppService {
  readonly instance = getApps().some((app) => app.name === '[DEFAULT]')
    ? getApp()
    : initializeApp(environment.firebase);
}
