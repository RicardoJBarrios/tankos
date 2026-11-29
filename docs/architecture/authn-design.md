# Arquitectura y plan de `authn`

Este documento reúne la arquitectura actual y las tareas pendientes del informe
de seguridad. Describe el repositorio local; **no acredita la configuración
efectiva ni las reglas desplegadas en Firebase**. Los apartados de evolución
son objetivos, no funcionalidades ya implementadas.

## Objetivo

Una eliminación, cambio de credenciales o solicitud de recuperación con resultado desconocido no se confirma por observar una
sesión anónima: ese evento puede tener otra causa. El aviso neutral sobrevive
únicamente a la transición inmediata desde la sesión que inició la operación
hacia anónima; se oculta en cualquier transición posterior y no contiene datos
de identidad. Es estado local y no sobrevive a una recarga. Una operación
sensible pendiente mantiene el bloqueo hasta que el proveedor responda: no hay
cancelación, reintento automático ni tiempo máximo que garantice su resolución.
El inicio de sesión permanece deshabilitado mientras cualquiera de las acciones
de cuenta serializadas esté pendiente, incluso tras una transición de sesión.
Salir de la página no cancela una petición ya enviada.

Mantener una librería Angular `authn` para autenticación de usuarios, comenzando
con Firebase Email/Password y dejando el dominio y los puertos preparados para
añadir autenticación federada (por ejemplo, Google) u otros proveedores. Debe
poder evolucionar de forma independiente y dejar límites claros para una futura
extracción a microfrontend, sin introducir ahora infraestructura de
microfrontends ni acoplarse a autorización (`authz`).

La librería será una librería Nx con una API pública explícita. Sus decisiones
de diseño priorizan las APIs estables y actuales de Angular, Firebase, NgRx,
Zod y Angular Material, delegando en esas herramientas en vez de implementar
abstracciones propias innecesarias.

La independencia del dominio respecto a Firebase es un requisito, no una
invitación a diseñar una plataforma universal de identidad. Se implementarán
solo los conceptos, contratos y capacidades que `authn` utilice realmente.

## Alcance funcional inicial

- Las cuentas se crean administrativamente en el panel de Firebase; la app no
  ofrece autorregistro. El alta directa mediante la API debe bloquearse mediante
  configuración autoritativa de Firebase, no mediante la interfaz.
- Iniciar y cerrar sesión.
- Observar la sesión y restaurar el estado de autenticación al iniciar la app.
- Enviar correo de restablecimiento de contraseña.
- Enviar y volver a enviar verificación de email.
- Actualizar email y contraseña, incluyendo los requisitos de reautenticación
  que imponga Firebase.
- Eliminar la cuenta, sujeto a reautenticación cuando Firebase lo requiera.
- Representar errores de forma estable y traducible.

No incluye autorización, roles, permisos, políticas de acceso ni integración de
estos conceptos con otras funcionalidades. La primera implementación funcional
se limita a email/contraseña; Google y otros proveedores federados quedan para
iteraciones posteriores, pero su incorporación no debe exigir que el dominio
conozca Firebase ni una tecnología OAuth concreta.

## Arquitectura por capas

```text
UI de authn (Angular, Signal Forms, Material, i18n)
                     │
             API pública / facade
                     │
       Aplicación (casos de uso y coordinación)
                     │
          Dominio y puertos estables
                     ▲
       Adaptador(es) de proveedor
                     │
              Firebase Auth SDK
```

### Dominio

- Define los tipos propios de `authn`, como `AuthnIdentity` y los errores/códigos
  de dominio.
- Expresa conceptos neutrales al proveedor (por ejemplo, identidad).
  Un UID de Firebase se mapea a
  la identidad de `authn`; no se filtra al dominio como tipo o modelo Firebase.
- Contiene esquemas Zod para invariantes propias del dominio.
- No importa Angular, Firebase, NgRx, Material ni APIs de la aplicación host.
- No contiene textos traducidos; los errores se expresan mediante códigos y
  metadatos estables.

### Aplicación

- Implementa los casos de uso: inicio/cierre de sesión,
  restablecimiento, verificación, cambios de credenciales y eliminación.
- Depende de puertos definidos por la librería, no del SDK de Firebase.
- Define los contratos de entrada específicos de cada capacidad, como las
  credenciales email/contraseña; otros métodos de autenticación no requieren
  esos datos.
- Expone por un puerto el estado de sesión, incluido `initializing`, que
  representa la restauración inicial del estado del proveedor.
- Coordina errores y resultados sin presentar textos de interfaz.

### Puertos

- Puertos de capacidades para las operaciones de autenticación y para observar
  o terminar la sesión.
- Los contratos evitan exponer tipos Firebase. `AuthnIdentity` mantiene solo los
  datos que usa la aplicación: un identificador opaco, email y `displayName`.
  `id` y `displayName` son obligatorios; el adaptador normaliza el nombre si el
  proveedor no lo entrega. Se permiten identidades sin email; el email es
  opcional y nunca se inventa para completar el modelo. No incluye claims ni
  conceptos de autorización.
- Los puertos se definirán desde los casos de uso y capacidades actuales, no
  como una abstracción especulativa para todos los proveedores posibles. Cada
  adaptador implementará solo las operaciones requeridas. Añadir otro proveedor
  más adelante no debería exigir cambios al dominio si puede mapear sus
  capacidades a esos contratos.
- La autenticación federada se incorporará como una capacidad/intent neutral
  del puerto cuando se implemente; el adaptador traducirá, por ejemplo, una
  solicitud de Google al mecanismo correspondiente del proveedor. Los detalles
  de OAuth, redirect/popup, tokens y SDK quedan fuera del dominio.

### Adaptador Firebase

- Usa directamente el SDK modular `firebase/auth`.
- En la primera entrega implementa email/contraseña. Cuando se añada un
  proveedor federado, el adaptador podrá mapearlo a Firebase Auth o añadirse
  otro adaptador sin filtrar sus tipos al dominio.
- Traduce operaciones y códigos de error Firebase a los resultados/códigos
  estables de `authn`.
- Encapsula persistencia de sesión, observación de cambios y reautenticación.
- Se integra con el Firebase App y los emuladores locales de la aplicación sin
  filtrar Firebase a dominio/aplicación.
- La configuración de emulador y proyecto permanece bajo las salvaguardas
  existentes del workspace; no se conecta ni modifica un proyecto remoto.

### API pública y UI

- `@tankos/authn` expone el store; `@tankos/authn/ui` expone los componentes
  reutilizables. La entrada de UI importa el mismo `AuthnStore` público, y las
  rutas del host cargan los componentes bajo demanda.
- Convención de empaquetado: la entrada principal es `src/index.ts` y cada
  entrada secundaria usa `src/<nombre>-index.ts`, con su `ng-package.json` en
  la carpeta secundaria correspondiente. Los alias del workspace apuntan a esos
  mismos archivos; la implementación permanece bajo `src/lib/`.
- Los formularios realizan validaciones locales de presentación; los casos de
  uso mantienen la validación autoritativa antes de llamar al proveedor. Cuando
  cambien las reglas compartidas deben revisarse ambas validaciones.
- La librería expone `AuthnStore` y sus tipos públicos de estado/acción.
  `@tankos/authn/firebase` expone `provideFirebaseAuthn` para conectar el getter
  lazy del host; `provideAuthnRuntime` permite conectar un proveedor neutral
  alternativo, responsable de validar entradas y normalizar errores.
  Para migrar un runtime alternativo, `createUseCases()` debe devolver
  `signInValidated(credentials, assertCurrent)`: el store ya validó las
  credenciales y el método debe ejecutar la guarda inmediatamente antes del
  efecto del proveedor. Este requisito cambia el contrato anterior que solo
  devolvía `signIn`. Los consumidores directos del caso de uso siguen usando
  `signIn(input)`, que valida entradas no confiables.
- Como posible evolución, `authn` podría proveer otros widgets reutilizables de
  control de autenticación, no solo formularios: por ejemplo, badge/menú de
  usuario y controles para autenticarse o cerrar sesión, además de las vistas
  de acceso necesarias. Se definirían componentes standalone y
  accesibles, con inputs/outputs/APIs claros, evitando que cada feature
  reconstruya estos controles.
- Se distinguirán widgets de presentación de los que consumen estado/acciones
  de autenticación. Los widgets conectados al estado usarán la API/facade
  pública de `authn`; los presentacionales podrán recibir datos por inputs para
  no forzar la inicialización de Firebase cuando no sea necesaria.
- Los widgets y rutas se organizarán de forma que la app pueda cargarlos bajo
  demanda. Su uso en el shell global (por ejemplo, un badge en navegación)
  constituye una decisión explícita de cargar esa capacidad; las páginas
  públicas sin widgets de authn no deben cargarla.
- Se usarán componentes Angular Material existentes si están instalados y
  aportan valor; no se crearán controles propios por defecto. La UI de
  autenticación seguirá separada de los casos de uso para que puedan usarse sin
  la UI incluida o componerse de otra forma.
- No se permitirá que `authn` importe código privado de la aplicación host ni de
  otras features.

### Gestión de cuenta y aprobación de datos

- Los cambios de contraseña/email y la eliminación de cuenta se invocan
  exclusivamente mediante acciones de `AuthnStore`; la aplicación no consume
  casos de uso, puertos, adaptadores ni Firebase Auth directamente.
- Estas operaciones usan Firebase Auth y siguen disponibles mientras la
  aprobación de acceso a datos de la aplicación esté pendiente. La aprobación
  solo controla los datos protegidos de la app; no es un requisito para
  reautenticar, cambiar credenciales o eliminar la cuenta.
- El cambio de email requiere verificación. La eliminación depende de la
  reautenticación de Firebase y la sesión anónima resultante se observa desde
  Firebase, sin fabricar estado localmente.
- No se permite acceso a Firestore/Storage para estas operaciones; sus reglas
  deny-by-default no se modifican.

#### Integración actual

- `AuthnStore` es el único punto de integración Angular de `authn`: la app host
  observa su estado y llama sus acciones. Casos de uso, puertos y adaptadores
  Firebase permanecen internos y no se reexportan desde `index.ts`.
- El host configura `provideFirebaseAuthn` con el getter lazy de Firebase.
  `/sign-in` y `/account` son páginas del host cargadas con `loadComponent`.
  Los widgets implementados cubren acceso, recuperación y gestión de cuenta;
  no hay registro, menú, federación ni autorización.

## Sesión local y estado reactivo

- Firebase Auth es la autoridad de sesión. Se conserva la persistencia web
  predeterminada de `getAuth()` (local cuando está disponible), no una sesión
  limitada a una pestaña. En dispositivos compartidos se debe cerrar sesión.
  Es independiente de la caché Firestore, actualmente en memoria por defecto.
- No se guardarán contraseñas, tokens ni una copia persistida del usuario en
  SignalStore, localStorage u otro almacenamiento paralelo.
- SignalStore puede representar el estado compartido derivado de Firebase:
  inicializando, autenticado/no autenticado, usuario mínimo actual y estado de
  operaciones. El store se sincroniza con los eventos de Firebase.
- NgRx SignalStore proporciona el estado compartido; no se añade otra solución
  de estado solapada.
- Las operaciones asíncronas deben exponer estados de carga y errores sin
  efectos globales ocultos.

## Validación y formularios

- Signal Forms de Angular es la opción inicial para formularios nuevos en este
  workspace Angular 22.
- Zod define esquemas y tipos derivados para las entradas que requieran
  validación compartida en runtime. Se preferirá `zod/mini` cuando cubra las
  necesidades y sea compatible con la integración.
- Los formularios usan `validateStandardSchema` con los esquemas compartidos
  de `@tankos/authn/validation` basados en Zod Mini.
- Las reglas de interfaz (por ejemplo, mostrar/ocultar campos o errores de
  interacción) pertenecen al formulario; las invariantes compartidas se
  mantienen en el esquema/modelo. No se duplicarán reglas en Zod y Signal Forms
  sin una razón explícita.
- Los datos externos y resultados del adaptador se validan en límites de
  confianza cuando corresponda; los tipos TypeScript por sí solos no validan
  datos runtime.

## Internacionalización

- Con `ngx-translate`, `authn` mantiene catálogos
  propios en `libs/authn/src/lib/ui/i18n/`, cargados por idioma mediante imports
  dinámicos. El host controla el idioma y configura el servicio hijo conectado
  con `provideAuthnTranslations` en las páginas que consumen la UI.
- `provideAuthnTranslations` acepta reemplazos opcionales por idioma y clave,
  aplicados sobre los textos de la librería; por ejemplo,
  `provideAuthnTranslations({ es: { signIn: 'Acceder' } })`. Las claves no
  reemplazadas conservan el texto de la librería. El cambio de idioma conserva
  el estado del formulario; la precedencia del override se comprueba en tests
  unitarios. La composición con futuros microfrontends sigue pendiente.
- Todo texto visible —labels, botones, estados y errores presentados— debe ser
  localizable mediante la estrategia de traducción activa.
- Cada librería es propietaria de sus propios mensajes y traducciones: `authn`
  mantiene sus catálogos/fuentes de traducción dentro de su proyecto y no
  depende de catálogos privados de la app host ni de otras librerías. La
  composición final de esos mensajes durante build/runtime debe respetar esta
  propiedad y evitar copiar traducciones entre proyectos.
- La UI traduce códigos estables de error a mensajes; dominio y adaptadores no
  contienen textos ligados a un idioma.
- Los mensajes de validación de Signal Forms/Zod están localizados en los
  catálogos de la librería.
- La app host decide el idioma global en ejecución, pero no es dueña de los
  textos de `authn`. También se documentará cómo un host y un posible
  microfrontend compartirían la preferencia/locale sin centralizar catálogos de
  librerías.

## Independencia y preparación para microfrontend

- `authn` debe compilar y probarse como proyecto Nx con dependencias declaradas
  y una superficie pública estable.
- El store y el proveedor se conectan desde el bootstrap actual para observar
  sesión. Las páginas, widgets, catálogos, SDK y adaptador Firebase se cargan
  de forma diferida; no se afirma que todo el código de authn quede fuera del
  bundle inicial. El último build observado registró 311,40 kB iniciales y un
  chunk diferido para el adaptador.
- No debe asumir rutas, layout, estado privado, traducciones de otras
  librerías o configuración visual de la aplicación host. Sus propios mensajes
  traducibles pertenecen a `authn`.
- Los contratos/providers y `authn:architecture-test` restringen dependencias
  inversas y acceso del host a internals conocidos; la comprobación estática no
  cubre todos los aliases ni consumidores externos.
- Se busca que la librería pueda extraerse más adelante. Publicación, carga
  remota, despliegue independiente y protocolo entre microfrontends quedan fuera
  del alcance actual.

## Pruebas y validación

- **Unitarias:** esquemas, traducción de errores y casos de uso. Todas las
  dependencias externas de la unidad bajo prueba se sustituyen por mocks/fakes;
  no se carga el SDK de Firebase ni se inicia un emulador.
- **Integración del adaptador:** usar el SDK modular real de Firebase Auth contra
  Firebase Auth Emulator, sin UI ni recursos cloud. El target Nx
   `authn:integration` ejecuta los emuladores locales con el proyecto demo,
   excluye esta suite de `authn:test`, no usa caché y cubre login,
  envío de verificación, recuperación de contraseña, observación y cierre de
   sesión, cambio de contraseña, solicitud de verificación para el cambio de
   email y eliminación de cuenta reautenticada. La eliminación de Auth no purga
   datos de Firestore ni Storage; esos datos quedan fuera de esta capacidad.
   Ejecutar con `pnpm nx run authn:integration`. Las cuentas usan correo único
   y se aprovisionan mediante el emulador, con limpieza de respaldo si falla el flujo.
- **E2E:** Playwright valida unos pocos recorridos críticos de usuario a través
  de la app completa, también contra el emulador. No debe duplicar toda la
  cobertura del adaptador; se ejecuta mediante
  `pnpm nx run tankos-e2e:e2e:firebase`.
- Los emuladores se orquestan mediante targets Nx, nunca iniciando Firebase CLI
  directamente. Para trabajo local, el workspace usa
  `pnpm nx run tankos:firebase-emulators`; la integración no selecciona ni
  modifica un proyecto remoto.
- **UI:** pruebas de componentes/formularios para validación, accesibilidad,
  estados y mensajes localizados.
- Validación de límites de dependencia y API pública Nx.
- Ejecutar build, test y lint mediante los targets Nx existentes o los que se
  definan para `authn`.

## Estado de seguridad, validación y tareas pendientes

### Admisión y operación

- No existe alta de usuario final en los puertos, casos de uso ni adaptador;
  los tests aprovisionan cuentas exclusivamente en el emulador. Esto **no bloquea
  la API remota**. Sigue pendiente comprobar, con autorización específica,
  `disabledUserSignup=true`, `disabledUserDeletion=false`, proveedores y
  tenants aplicables y verificar el comportamiento efectivo.
- La recuperación muestra resultado genérico incluso ante `auth/user-not-found`.
  Las pruebas locales cubren cuentas existentes y ausentes; no demuestran la
  protección remota contra enumeración ni diferencias de tiempo o respuestas API.
- Pendiente definir aprovisionamiento administrativo, baja idempotente, limpieza
  de datos de Firestore/Storage y revocación de sesiones. Eliminar una identidad
  no elimina sus datos ni garantiza revocación inmediata de todos los ID tokens.
- Pendiente evaluar política de contraseñas, reCAPTCHA/antiabuso, MFA, App Check,
  cuotas, alertas, costes y accesibilidad. App Check no sustituye autorización.
  El esquema de contraseña nueva solo exige un valor no vacío y no pretende
  representar la política remota.
- Rules de Firestore y Storage son deny-by-default localmente; las pruebas de
  emulador deniegan operaciones de clientes anónimos y autenticados. Cuando
  existan datos reales deben diseñarse reglas por UID/pertenencia, campos y
  consultas; los SDK administrativos omiten Rules y requieren IAM.
- Definir CSP/Trusted Types, telemetría sin secretos, protección de tokens y
  estrategia de revocación según riesgo. No consultar, cambiar ni desplegar
  recursos remotos sin autorización específica.

### Sesión y concurrencia

- `AuthnStore` expone `session`, `sessionVersion`, `identity`, `signInState`,
  `recovery`, `verification`, `signOutAction`, `sessionRefresh`,
  `credentialChangeState` y `accountDeletionState`. Los campos internos están
  ocultos en la API tipada, no protegidos como barrera de seguridad en runtime.
  `accountAction` fue eliminado: los consumidores deben migrar a los selectores
  específicos.
- Las operaciones de cuenta se excluyen mutuamente y del inicio de sesión;
  solicitudes duplicadas se rechazan. La recuperación tiene estado propio.
  Las versiones de sesión filtran errores y resultados tardíos, incluso tras
  salida y retorno del mismo UID; los formularios limpian contraseñas y feedback
  al cambiar de sesión, pero conservan su estado al cambiar de idioma.
- Los cambios de credenciales y la baja comprueban la sesión tras reautenticar y
  antes de la mutación Firebase. Esto depende de transiciones comunicadas por el
  observador; no cancela ni deshace solicitudes ya enviadas. Una transición
  aislada observada tampoco demuestra qué operación la causó.
- `retrySessionObservation()` reintenta el observador y `refreshSession()`
  recarga usuario y token sin exponerlo. La persistencia local de Auth no
  garantiza revocación inmediata. Continuar revisando carreras y transiciones.

### Accesibilidad e internacionalización

- Los errores de campos usan `aria-invalid` y `aria-describedby`, fuera de las
  etiquetas; Chromium verifica nombres, descripciones, idioma, foco y pegado.
  **Pendiente revisión manual con lector de pantalla y gestor de contraseñas.**
  Los identificadores dependen del orden de creación: verificar si se añade SSR
  con hidratación.
- El host sincroniza `document.lang` y, tras cargar Auth, `Auth.languageCode`.
  La reacción de idioma no garantiza el locale de una petición simultánea.
  El emulador confirma la cabecera española de recuperación, no la entrega ni
  contenido de correos remotos. Revisar calidad lingüística y composición futura.

### Paquete, CI y evidencia

- Entradas públicas: `@tankos/authn`, `@tankos/authn/ui`,
  `@tankos/authn/validation` y `@tankos/authn/firebase`. El target
  `authn:distribution` genera APF con compilación parcial; `authn:package-test`
  instala el paquete fuera del workspace, prueba peers, exports, tipos
  `bundler`/`nodenext`, traducciones y clase de error. Requiere registro npm y
  no demuestra compatibilidad de todas las versiones ni publicación.
- `authn:architecture-test` está conectado a `authn:test` y limita imports
  literales de las capas y del host, con pruebas negativas. No cubre todas las
  configuraciones TypeScript ni consumidores externos.
- En modo CI Playwright usa emuladores demo, rechaza `BASE_URL`, no reutiliza
  servidores y bloquea service workers. El fixture restringe HTTP del navegador
  y `request`, sin redirecciones; permite WebSocket solo al servidor local 4200
  y bloquea los demás. No controla todos los clientes Node, otros canales ni
  contextos creados fuera del fixture.
- `tankos-e2e:fixture-check` comprueba estáticamente los imports de los specs;
  los targets E2E ordinario y atomizados dependen de él. La regla atomizada en
  `nx.json` es global para `e2e-ci--src/**` y debe revisarse con otros proyectos.
  No impide imports indirectos ni ejecución fuera de Nx.
- Últimas verificaciones locales registradas: builds de `authn` y `tankos`,
  139 pruebas unitarias de `authn`, 10 de `tankos`, cinco E2E Chromium de
  accesibilidad, tres de aislamiento y cuatro de Storage/idioma; pasó también
  `tankos-e2e:typecheck`. La integración de Auth y las pruebas de distribución
  pasaron en ejecuciones anteriores. Persiste el aviso de presupuesto CSS en
  `nx-welcome.ts`. No se ha verificado la ejecución del workflow remoto.
- Pendiente volver a ejecutar las validaciones relevantes al finalizar cambios,
  revisar actualizaciones compatibles de Nx/Angular/TypeScript/Vitest/Firebase
  y comprobar la configuración remota únicamente con autorización específica.
# Observed account session continuity

Firebase account actions require an active successful session observation. The
adapter records the observed Firebase user before publishing the neutral
identity, and rejects a different `currentUser`, a mismatched identity ID, or
an invalidated observer. The store captures an optional provider-neutral
`AuthnRuntime.captureSessionGuard` synchronously before asynchronous account
preparation and checks it alongside its session version. Alternative runtimes
remain compatible without that optional hook, but must enforce their own
provider/session continuity before side effects. A Firebase adapter used
directly must observe the session before account actions; stopping or replacing
the observer invalidates captured guards.

Credential changes and deletion recheck after reauthentication; refresh checks
between reload and token refresh. These checks detect observed transitions and
reference mismatches, not all possible session replacements: Firebase can reuse a
user object or UID, and an unobserved transition cannot be inferred from either.
They are not atomic with provider operations and cannot cancel a request already
sent. Backend authorization and recent-login requirements remain authoritative.

After a successful verification or credential request, the store checks the
guard again. If continuity is lost, the returned error is `outcome-unknown`:
the provider may already have accepted the request, so retrying blindly is not
safe. Operation-state errors remain scoped to the initiating session; the
rejected promise carries this result even if a later session hides that state.
Confirmed sign-out and deletion retain their expected anonymous transition.
