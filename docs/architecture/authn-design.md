# Diseño propuesto para `authn`

## Objetivo

Diseñar una librería Angular `authn` para autenticación de usuarios, comenzando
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

- Crear una cuenta con email y contraseña.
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

- Implementa los casos de uso: registro, inicio/cierre de sesión,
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

- La librería expone `AuthnStore` y sus tipos públicos de estado/acción. La
  aplicación host no consume casos de uso, puertos ni adaptadores y no configura
  capacidades de bajo nivel directamente; `provideAuthnRuntime` solo conecta el
  getter lazy durante la construcción de la librería.
- `authn` proveerá los widgets reutilizables propios de la experiencia y el
  control de autenticación, no solo formularios: por ejemplo, badge/menú de
  usuario y controles para autenticarse o cerrar sesión, además de las vistas
  de acceso/registro necesarias. Se definirán componentes standalone y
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

#### Decisión de integración y primer corte

- `AuthnStore` es el único punto de integración Angular de `authn`: la app host
  observa su estado y llama sus acciones. Casos de uso, puertos y adaptadores
  Firebase permanecen internos y no se reexportan desde `index.ts`.
- La app configura únicamente el getter lazy del servicio Firebase mediante
  `provideAuthnRuntime`; ese detalle de construcción no expone operaciones de
  bajo nivel al host. `/sign-in` es una página propiedad del host y se carga
  mediante `loadComponent`; Firebase Auth se carga de forma diferida al
  inicializar el store de autenticación que observa la sesión. El primer UI
  slice es exclusivamente el formulario accesible de acceso email/contraseña:
  no incluye registro, recuperación, menú, federación ni autorización.

## Sesión local y estado reactivo

- Firebase Auth es la única autoridad de sesión y gestiona su persistencia en el
  navegador. Se debe elegir y configurar explícitamente el modo deseado
  (persistencia local, de sesión o en memoria); la propuesta inicial es
  persistencia local para recordar la sesión en visitas posteriores, salvo que
  los requisitos de seguridad del producto indiquen lo contrario.
- No se guardarán contraseñas, tokens ni una copia persistida del usuario en
  SignalStore, localStorage u otro almacenamiento paralelo.
- SignalStore puede representar el estado compartido derivado de Firebase:
  inicializando, autenticado/no autenticado, usuario mínimo actual y estado de
  operaciones. El store se sincroniza con los eventos de Firebase.
- Antes de incorporar NgRx SignalStore se verificará si está instalado y se
  evaluará su valor frente a Signals de Angular para este alcance. Se evaluará
  igualmente `@signals-toolkit` u otra librería probada; no se añadirán dos
  soluciones que se solapen.
- Las operaciones asíncronas deben exponer estados de carga y errores sin
  efectos globales ocultos.

## Validación y formularios

- Signal Forms de Angular es la opción inicial para formularios nuevos en este
  workspace Angular 22.
- Zod define esquemas y tipos derivados para las entradas que requieran
  validación compartida en runtime. Se preferirá `zod/mini` cuando cubra las
  necesidades y sea compatible con la integración.
- Se probará `validateStandardSchema` de Signal Forms con la versión instalada
  de Zod. Solo si no cubre la conversión de errores requerida se añadirá un
  adaptador pequeño, local y probado.
- Las reglas de interfaz (por ejemplo, mostrar/ocultar campos o errores de
  interacción) pertenecen al formulario; las invariantes compartidas se
  mantienen en el esquema/modelo. No se duplicarán reglas en Zod y Signal Forms
  sin una razón explícita.
- Los datos externos y resultados del adaptador se validan en límites de
  confianza cuando corresponda; los tipos TypeScript por sí solos no validan
  datos runtime.

## Internacionalización

- Todo texto visible —labels, botones, estados y errores presentados— debe ser
  localizable mediante el sistema oficial de i18n de Angular.
- Cada librería es propietaria de sus propios mensajes y traducciones: `authn`
  mantiene sus catálogos/fuentes de traducción dentro de su proyecto y no
  depende de catálogos privados de la app host ni de otras librerías. La
  composición final de esos mensajes durante build/runtime debe respetar esta
  propiedad y evitar copiar traducciones entre proyectos.
- La UI traduce códigos estables de error a mensajes; dominio y adaptadores no
  contienen textos ligados a un idioma.
- Se verificará cómo se integran Angular i18n, los mensajes de validación de
  Signal Forms/Zod y Angular Material, manteniendo los recursos de cada
  librería en su propio límite.
- La app host puede decidir idioma/locale global y la estrategia de compilación,
  pero no será dueña de los textos de `authn`. Antes de fijar el mecanismo, se
  decidirá si basta la selección de idioma en build o si se requiere cambio de
  idioma en ejecución. También se documentará cómo un host y un posible
  microfrontend compartirían la preferencia/locale sin centralizar catálogos de
  librerías.

## Independencia y preparación para microfrontend

- `authn` debe compilar y probarse como proyecto Nx con dependencias declaradas
  y una superficie pública estable.
- La funcionalidad de autenticación debe cargarse bajo demanda. La app no
  importará componentes, stores, providers ni código de `authn` desde su ruta de
  arranque o desde el shell público; rutas y pantallas de autenticación usarán
  `loadChildren`/`loadComponent` con imports dinámicos de Angular Router.
- El SDK de Firebase Auth, su adaptador y la suscripción al estado de sesión no
  se inicializarán hasta que una funcionalidad de autenticación los solicite.
  Las rutas públicas no deben activar Auth únicamente para determinar si el
  visitante está autenticado. Si una futura característica pública necesita
  estado de usuario, deberá declararse como uso explícito de la capacidad de
  autenticación y evaluarse su impacto en carga.
- Se comprobará el bundle de producción para confirmar que el código de
  autenticación/Firebase Auth queda fuera del bundle inicial y se descarga solo
  al navegar o invocar una funcionalidad que lo requiera. Firebase App u otros
  productos no relacionados deben conservar su propia carga bajo demanda.
- No debe asumir rutas, layout, estado privado, traducciones de otras
  librerías o configuración visual de la aplicación host. Sus propios mensajes
  traducibles pertenecen a `authn`.
- Las dependencias entre capas se expresarán con contratos/providers; las reglas
  de tags y límites de Nx impedirán dependencias inversas o acceso a internals.
- Se busca que la librería pueda extraerse más adelante. Publicación, carga
  remota, despliegue independiente y protocolo entre microfrontends quedan fuera
  del alcance actual.

## Pruebas y validación

- **Unitarias:** esquemas, traducción de errores y casos de uso. Todas las
  dependencias externas de la unidad bajo prueba se sustituyen por mocks/fakes;
  no se carga el SDK de Firebase ni se inicia un emulador.
- **Integración del adaptador:** usar el SDK modular real de Firebase Auth contra
  Firebase Auth Emulator, sin UI ni recursos cloud. El target Nx
  `authn:integration` inicia el target local de emuladores como dependencia,
  excluye esta suite de `authn:test`, no usa caché y cubre registro, login,
  envío de verificación, recuperación de contraseña, observación y cierre de
   sesión, cambio de contraseña, solicitud de verificación para el cambio de
   email y eliminación de cuenta reautenticada. La eliminación de Auth no purga
   datos de Firestore ni Storage; esos datos quedan fuera de esta capacidad.
   Ejecutar con `pnpm nx run authn:integration`. Las cuentas usan correo único
   y se eliminan al terminar, con limpieza de respaldo si falla el flujo.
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

## Decisiones pendientes para cerrar antes de implementar

1. Confirmar persistencia local de Firebase como valor inicial o elegir sesión/
   memoria.
2. Confirmar la lista de operaciones de la primera entrega, en especial cambio
   de email/contraseña y eliminación de cuenta.
3. Decidir si el cambio de idioma debe funcionar en runtime; afecta la elección
   de estrategia i18n para una futura composición con microfrontends.
4. Verificar dependencias/versiones disponibles de NgRx SignalStore, Angular
   Material y `@signals-toolkit`, y elegir solo las que aporten valor.
5. Verificar compatibilidad concreta de Zod 4.6.7 (incluido `zod/mini`) con
   `validateStandardSchema` en Angular 22.2.
6. Confirmar las fronteras de carga diferida: qué rutas/features solicitan
   `authn`, cómo se carga su traducción y cómo comprobar la exclusión del bundle
   inicial.
7. Inventariar los widgets públicos de primera entrega y decidir cuáles son
   presentacionales y cuáles activan el estado/Firebase Auth.
