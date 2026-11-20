# Diseño propuesto para `authn`

## Objetivo

Diseñar una librería Angular `authn` para autenticación de usuarios con Firebase
Email/Password. Debe poder evolucionar de forma independiente y dejar límites
claros para una futura extracción a microfrontend, sin introducir ahora
infraestructura de microfrontends ni acoplarse a autorización (`authz`).

La librería será una librería Nx con una API pública explícita. Sus decisiones
de diseño priorizan las APIs estables y actuales de Angular, Firebase, NgRx,
Zod y Angular Material, delegando en esas herramientas en vez de implementar
abstracciones propias innecesarias.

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
estos conceptos con otras funcionalidades. Tampoco incluye proveedores OAuth
en la primera versión.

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
       Adaptador Firebase Authentication
                     │
              Firebase Auth SDK
```

### Dominio

- Define los tipos propios de `authn`, el estado de sesión y los errores/códigos
  de dominio.
- Contiene esquemas Zod para las entradas que sean invariantes del dominio.
- No importa Angular, Firebase, NgRx, Material ni APIs de la aplicación host.
- No contiene textos traducidos; los errores se expresan mediante códigos y
  metadatos estables.

### Aplicación

- Implementa los casos de uso: registro, inicio/cierre de sesión,
  restablecimiento, verificación, cambios de credenciales y eliminación.
- Depende de puertos definidos por la librería, no del SDK de Firebase.
- Coordina errores y resultados sin presentar textos de interfaz.

### Puertos

- Puerto de proveedor de identidad para las operaciones de autenticación.
- Puerto/flujo de cambios de sesión para observar el usuario autenticado y el
  estado de inicialización.
- Los contratos evitan exponer tipos Firebase. La representación pública del
  usuario será mínima (por ejemplo, identificador, email y estado de
  verificación), sin claims ni conceptos de autorización.

### Adaptador Firebase

- Usa directamente el SDK modular `firebase/auth`.
- Traduce operaciones y códigos de error Firebase a los resultados/códigos
  estables de `authn`.
- Encapsula persistencia de sesión, observación de cambios y reautenticación.
- Se integra con el Firebase App y los emuladores locales de la aplicación sin
  filtrar Firebase a dominio/aplicación.
- La configuración de emulador y proyecto permanece bajo las salvaguardas
  existentes del workspace; no se conecta ni modifica un proyecto remoto.

### API pública y UI

- La librería expone únicamente sus entradas soportadas desde su `index.ts`
  público: contratos/tipos necesarios, providers y componentes/facade previstos.
- La app host consume la API pública y configura el adaptador mediante providers;
  no importa archivos internos.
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

- Pruebas unitarias de esquemas y traducción de errores.
- Pruebas de casos de uso con un proveedor falso, incluyendo errores y estados de
  sesión.
- Pruebas del adaptador contra Firebase Auth Emulator para el ciclo principal,
  sin depender de recursos cloud.
- Pruebas de componentes/formularios para validación, accesibilidad, estados y
  mensajes localizados.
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
