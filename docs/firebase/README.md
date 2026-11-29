# Firebase local development

## Current setup

The repository includes the modular Firebase Web SDK (`firebase`), Firebase CLI (`firebase-tools`), and local Auth, Cloud Firestore, and Storage emulators. The registered web app in Firebase project `tankos` supplies the production client configuration. The SDK uses modular product entry points and Angular's `injectAsync` to lazy-load each Firebase service on first use; Auth, Firestore, and Storage are not initialized during application bootstrap.

`.firebaserc` keeps `demo-tankos` as the default and defines `production` as an alias for the real project `tankos`. Local development uses a demo configuration and connects to emulators; it does not access live Firebase resources. Production builds use the real project's registered web-app configuration. Firebase web configuration is included in client-side JavaScript and is not a secret; access control must come from Firebase Security Rules and service-specific authorization. Never put service-account keys or private credentials in the app.

| Nx target                              | Firebase configuration | Data destination               |
| -------------------------------------- | ---------------------- | ------------------------------ |
| `pnpm nx run tankos:serve`             | Development/demo       | Local emulators at `127.0.0.1` |
| `pnpm nx run tankos:build:development` | Development/demo       | Local emulators at `127.0.0.1` |
| `pnpm nx run tankos:build:production`  | Production             | Live project `tankos`          |

Production SDK configuration was retrieved from the existing registered web app. No cloud resources, remote rules, Auth settings, or deployment configuration were changed. Keep `demo-tankos` as the Firebase CLI default; any future live CLI mutation or deployment needs explicit authorization for that exact action.

## Start the emulators

Use the Nx target so the workspace remains the task orchestrator:

```sh
pnpm nx run tankos:firebase-emulators
```

Playwright starts these emulators automatically for E2E runs that need Firebase when invoked with `pnpm nx run tankos-e2e:e2e:firebase`. Standard E2E runs do not start them. See [the Playwright guide](../playwright/README.md).

Configured services and endpoints:

- Auth: `127.0.0.1:9099`
- Cloud Firestore: `127.0.0.1:8080`
- Cloud Storage: `127.0.0.1:9199`
- Emulator UI: `http://127.0.0.1:4000`

Firestore and Storage rules are deny-by-default in `firestore.rules` and `storage.rules`. Update them intentionally when implementing a product flow; do not switch to permissive rules as a test workaround. Emulator binaries are downloaded by Firebase CLI on first startup and cached outside the repository. Emulator data and logs are ignored by Git.

## Application integration

When a feature needs Firebase, inject `FIREBASE_SERVICES` from `apps/tankos/src/app/firebase/firebase-services.ts` and await only the required service (for example, `await inject(FIREBASE_SERVICES).firestore()`). `injectAsync` loads the corresponding auto-provided service and its modular Firebase product chunk on first use. The service initializes once and connects to its local emulator in development; production builds do not connect emulators. Keep the Firebase web config synchronized with the registered app when it changes. Do not add privileged credentials to the browser app. Any remote rule/configuration change or deployment requires explicit authorization.

## AI assistance

- The official `firebase-basics` skill is installed under `.agents/skills/` and adapted to this workspace. The upstream `firebase/agent-skills` repository does not currently offer `firebase-local-env-setup` as a separately installable skill; this guide and the root agent instructions cover local setup instead.
- OpenCode's `firebase-docs` MCP exposes only `developerknowledge_search_documents` and `developerknowledge_get_documents`. Keep its allowlist restricted to documentation unless a user authorizes additional capabilities for a specific task.
- Nx remains authoritative for workspace tasks. Do not run emulator startup or tests directly when a corresponding Nx target exists.
# Política de altas de Authentication

`firebase/auth-policy.json` contiene la política deseada para la configuración
de Identity Platform: deshabilitar el autorregistro y mantener habilitada la
eliminación de la propia cuenta. Es un cuerpo de configuración versionado,
**no una regla de Firebase CLI ni un despliegue**: añadirlo al repositorio no
aplica ni garantiza esta protección en ningún proyecto.

La API de administración de Identity Platform admite estos campos en la
configuración del proyecto. La aplicación requerirá una operación administrativa
autorizada por separado y una máscara de actualización limitada a
`client.permissions.disabledUserSignup,client.permissions.disabledUserDeletion`;
después debe comprobarse que el API cliente rechaza el alta y que sigue
permitiendo la eliminación. No se ha verificado que esta configuración sea
compatible con el plan Spark del proyecto. No cambiar de plan ni activar
Identity Platform sin autorización expresa.

Firebase CLI documenta despliegue de proveedores de Authentication, pero no
documenta esos campos de permisos en `firebase.json`. El emulador de Auth
documenta su propia configuración para `allowDuplicateEmails`, no una garantía
de aplicación de esta política. Por ello, sus pruebas no demuestran el bloqueo
en producción. Hasta que se aplique y verifique en el servidor, no se debe
considerar bloqueado el autorregistro: ocultar el formulario no es seguridad.

Referencia: https://cloud.google.com/identity-platform/docs/reference/rest/v2/Config
 y https://firebase.google.com/docs/auth/configure-providers-cli
