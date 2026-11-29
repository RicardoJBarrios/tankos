# Inventario de mantenibilidad

Inventario de archivos propios JS/TS obtenidos con `git ls-files --cached --others
--exclude-standard`, incluyendo archivos sin seguimiento y excluyendo dependencias
ignoradas. Es una guía de revisión, no una certificación de que todos los archivos
se hayan auditado en detalle.

El indicador `tools/measure-branch-nesting.mjs` excluye ahora los archivos
seguidos que faltan en el árbol de trabajo: antes fallaba al intentar leer la
copia antigua del runtime Firebase trasladado. La selección incluye archivos
nuevos sin seguimiento y no silencia otros errores de lectura. Una ejecución
posterior analizó 124 archivos y 1525 funciones; los recuentos de las tablas
siguientes son históricos, no una comparación directa ni complejidad Sonar.

La revisión de `observeLazy` añadió una regresión para dos observadores que
comparten una carga: si uno se cancela antes de que esta termine con éxito,
no se registra ni recibe valores; el otro sí se registra y puede cancelarse
independientemente. `authn:test` pasó con 324 pruebas y el chequeo de límites.
La prueba usa un proveedor simulado y no demuestra el comportamiento de
todos los proveedores reales.

Se corrigió además una brecha en `observeLazy`: si el cargador lanzaba una
excepción antes de devolver su promesa, esta escapaba sin ofrecer cancelación ni
resultado neutral. Ahora se invoca el cargador inmediatamente y se trata esa
excepción como un rechazo asíncrono; la regresión comprueba el resultado neutral
y la cancelación inmediata. `authn:test` pasó con 325 pruebas y el chequeo de
límites; `authn:complexity` también pasó usando la caché de ESLint.

En `waitWithTimeout`, una duración inválida rechazaba inmediatamente sin
observar la promesa ya iniciada, de modo que un rechazo posterior podía quedar
sin manejar. La espera sigue rechazando con `RangeError`, pero registra un
observador del rechazo de la operación, sin cancelarla ni modificar la promesa
original. Una regresión cubre ese orden; `authn:test` pasó con 326 pruebas y
el chequeo de límites, y `authn:complexity` pasó con caché de ESLint. La
configuración pública ya valida el plazo antes de crear operaciones; este
caso protege el helper ante usos directos inválidos.

En la observación Firebase, un error tardío de una suscripción reemplazada
podría, si no se comprobara la generación, borrar la sesión activa o invalidar
su guardia. Una nueva regresión verifica que no notifica a ninguno de los dos
listeners ni invalida la guardia de la suscripción vigente. `authn:test` pasó
con 327 pruebas y el chequeo de límites. El SDK está simulado en esta prueba;
no acredita esa carrera con Firebase real ni con emuladores.

Se cubrió también la restauración del mismo usuario tras un error del
observador mientras sigue pendiente la reautenticación: para contraseña,
correo y eliminación, la guardia anterior no revive y la mutación no empieza.
Una guardia nueva sí puede capturarse para la sesión restaurada. Las tres
regresiones usan el adaptador real con SDK simulado; `authn:test` pasó con
330 pruebas y el chequeo arquitectónico, sin cambios de producción.

La revisión del validador arquitectónico detectó que los tipos TypeScript
`import('módulo').Tipo` y `typeof import('módulo')` no son llamadas dinámicas
en el AST y eludían la comprobación de límites. El validador ahora analiza
esas referencias: sus autopruebas cubren Firebase en el core, rutas privadas
en el host y tipos permitidos. `authn:architecture-test` y `authn:complexity`
pasaron (este último con caché de ESLint). Esto refuerza los límites estáticos
comprobados, pero no demuestra la neutralidad de todos los proveedores.

La integración de Firebase con el emulador local comprueba ahora que una
guardia capturada antes de cerrar sesión sigue invalidada después de volver a
entrar con la misma cuenta, mientras una guardia nueva es válida. Pasó
`authn:integration` con el SDK real y el proyecto de demostración local
`demo-tankos`. Esta secuencia no reproduce timeouts ni carreras de red y no
demuestra equivalencia con el servicio remoto ni con otros proveedores.

La misma integración verifica que un cambio de contraseña con credencial
actual incorrecta devuelve `invalid-credentials` y que inmediatamente después
se puede cambiar usando la contraseña anterior correcta. La secuencia pasó con
el SDK y el emulador locales, sin demostrar por sí sola que no se haya enviado
ninguna petición de mutación: esa ausencia se comprueba en pruebas con SDK
simulado. No cubre fallos de red ni timeouts.

La matriz neutral de operaciones de cuenta contenía ramas separadas para
comprobar estados solo cuando cambiaba la sesión. Se unificaron esas aserciones
y se añadió el caso sin transición: el error de timeout permanece visible
tras la resolución o el rechazo tardíos, mientras el bloqueo se libera solo
al terminar la operación. La prueba cubre cinco operaciones con proveedor
simulado; `authn:test` pasó con 330 pruebas y el chequeo arquitectónico, y
`authn:complexity` pasó con caché de ESLint. No se afirma una reducción global
de complejidad ni cobertura de carreras con proveedores reales.

En la recuperación de contraseña se añadieron pruebas neutrales para la
preparación pendiente: un timeout o cambio de sesión antes de que termine
impide iniciar el envío; tras timeout el bloqueo se mantiene hasta que la
preparación termina. La validación de entrada corresponde al caso de uso del
proveedor, no se presupone anterior a su carga. `authn:test` pasó con 332
pruebas y el chequeo arquitectónico; la preparación de estas regresiones es
simulada, no una carrera reproducida en el emulador.

Se contrastó de nuevo la frontera de distribución tras los cambios recientes:
`authn:package-test` compiló los cuatro entry points e instaló y consumió el
paquete fuera del workspace; su consumidor de tipos incluye un runtime
estructural independiente. `tankos:test` pasó 26 pruebas en 9 archivos. El
consumidor de tipos comprueba compatibilidad estructural, no que un proveedor
alternativo cumpla las guardias en ejecución; las pruebas del host tampoco
equivalen a una suite E2E. Los proyectos `authn` y `tankos` no exponen un
target Nx `lint`; la comprobación separada `authn:complexity` sí existe.

En el inicio de sesión optimizado se amplió la matriz de timeout con una
identidad observada después del plazo y antes de la resolución o el rechazo
tardíos: el error de la sesión anterior queda oculto, la nueva identidad se
conserva y el bloqueo solo se libera cuando termina el proveedor. `authn:test`
pasó con 334 pruebas y el chequeo arquitectónico. El runtime es simulado; esta
prueba no reproduce carreras de red con Firebase ni acredita otros proveedores.

Se añadió una regresión para `retryableLazy` con dos consumidores de una carga
que falla de forma diferida y dos reintentos concurrentes: ambos comparten un
único nuevo intento y el resultado exitoso queda en caché. Esto protege frente
a inicializaciones duplicadas tras un fallo compartido; `authn:test` pasó con
335 pruebas y el chequeo arquitectónico. Es una prueba aislada con promesas
controladas, no una prueba de red ni de comportamiento de proveedores reales.

En `waitWithTimeout` se añadieron regresiones para resolución y rechazo un
milisegundo antes del plazo: se conserva el resultado original, se elimina el
temporizador y no se invoca después el callback de timeout. `authn:test` pasó
con 337 pruebas y el chequeo arquitectónico. Los temporizadores son simulados;
la prueba no determina el orden de eventos que coinciden exactamente ni
reproduce latencias reales de proveedores.

Se detectó una brecha en `observeLazy`: si el registro retenía el callback y
lanzaba antes de devolver la cancelación, podía emitir una sesión obsoleta
después del error neutral. Ahora se invalidan sus emisiones en cuanto falla
el registro. La regresión fallaba antes de la corrección y `authn:test` pasó
después con 338 pruebas; `authn:complexity` pasó con caché de ESLint. El
proveedor es simulado y, si no devuelve una función de cancelación, el helper
no puede liberar los recursos internos de ese proveedor. No se trata de una
prueba de timeout ni de una carrera de red real.

La matriz neutral de recuperación ahora incluye resolución y rechazo tardíos
sin transición de sesión: conserva `outcome-unknown` y mantiene el bloqueo
hasta la finalización real. Complementa los casos existentes con cambio de
sesión antes o después del plazo. `authn:test` pasó con 340 pruebas y el
chequeo arquitectónico. El proveedor es simulado y no reproduce un timeout
de red con Firebase ni acredita el comportamiento de todos los proveedores.

La integración del adaptador Firebase comprueba una reautenticación real con
el emulador, reteniendo artificialmente su resultado en el límite del SDK hasta
después del timeout de `waitWithTimeout`. La guardia vencida impide llamar a
`updatePassword`; la prueba posterior sigue usando la contraseña original.
`authn:integration` pasó en `demo-tankos`. El plazo empieza después de que el
emulador responde y la demora se inyecta en la prueba: no es latencia real de
red, no prueba el bloqueo del store ni equivale al servicio remoto.

Una segunda secuencia de integración conecta `AuthnStore` al adaptador Firebase
con reautenticación del SDK real contra el emulador y una respuesta retenida
artificialmente. Tras el timeout, el store conserva `outcome-unknown` y bloquea
otra operación hasta liberar la respuesta; la guardia impide la mutación y el
bloqueo se libera al terminar. `authn:integration` pasó con `demo-tankos`.
El runtime de prueba conecta el adaptador para este flujo, pero simula el
cierre de sesión concurrente; no reproduce latencia real ni valida el servicio
remoto o todos los proveedores.

La integración añade el orden inverso: el SDK completa realmente el cambio de
contraseña en el emulador y su respuesta se retiene artificialmente hasta
después del timeout del store. Se comprueba `outcome-unknown`, bloqueo de
otra operación hasta liberar la respuesta y una sola llamada de mutación; el
fixture restaura la contraseña después. `authn:integration` pasó con
`demo-tankos`. El cierre de sesión concurrente sigue simulado y la demora no
es latencia de red real; no acredita otros proveedores ni Firebase remoto.

Durante esa misma mutación aceptada, la integración cambia la sesión Firebase
real a anónima y vuelve a autenticar la misma cuenta mientras la respuesta
sigue retenida. El error anterior queda oculto, pero el bloqueo persiste hasta
la finalización tardía; después se conserva la identidad autenticada y se
restaura la contraseña del fixture. `authn:integration` pasó. La transición de
sesión usa el emulador, pero la demora de la respuesta se inyecta y la acción
de cierre de sesión del store permanece bloqueada por la operación.

También se cubre `signOut` a través del store y el adaptador: el SDK real cierra
la sesión en el emulador antes del timeout, pero la promesa queda retenida. El
selector muestra `pending` y oculta el error de la sesión anterior; otro
intento de sign-in queda bloqueado hasta liberar la promesa. `authn:integration`
pasó. La respuesta se retrasa artificialmente; no se prueba latencia real.

La integración también recorre `refreshSession` desde el store hasta el
adaptador Firebase: `user.reload()` termina contra el emulador y su continuación
se retiene hasta después del timeout. Se verifica el error `operation-failed`,
el bloqueo de otra operación mientras el runtime sigue pendiente y que la
guardia impide solicitar un token forzado tras liberar la continuación.
`authn:integration` pasó con `demo-tankos`. La retención es artificial y ocurre
después de la respuesta real de `reload`; no representa una red lenta ni verifica
Firebase remoto u otros proveedores.

En la misma ruta, otra regresión completa `reload()` contra el emulador y hace
que la llamada de SDK `getIdToken(true)` rechace con un error de proveedor
simulado. El store limpia `pending`, expone `operation-failed` y conserva la
identidad autenticada. Esto cubre la traducción y el estado ante rechazo en la
frontera Firebase-adaptador-store, no un token revocado ni un fallo real del
emulador o del servicio remoto.

La integración cubre además el cambio real de email a través del store: antes
de aplicar el código OOB del emulador, la identidad conserva la dirección
anterior; aplicar `applyActionCode` tampoco cambia por sí solo la identidad
observada activa. Tras `refreshSession`, el store observa la nueva dirección y
`emailVerified` queda activo. El código OOB y la transición son del emulador;
esta prueba no representa un correo entregado a una bandeja real ni valida
Firebase remoto.

El envío de verificación también se ejercita desde `AuthnStore` hasta el
adaptador Firebase: el emulador genera un código OOB `VERIFY_EMAIL` para la
cuenta y el selector de verificación mantiene `pending` mientras se retiene
artificialmente la respuesta del SDK; otra operación queda bloqueada. Al
liberarla, `pending` se limpia. Una segunda llamada inyecta un rechazo de red
simulado y comprueba la traducción a `outcome-unknown`. `authn:integration`
pasó en `demo-tankos`; solo el efecto exitoso es real en el emulador. La demora
y el error de red se simulan, no representan correo entregado ni latencia real.

Una prueba de integración aislada cubre el borrado desde el store: `deleteUser`
elimina la cuenta realmente en el emulador y la sesión pasa a anónima, pero la
promesa del SDK se retiene artificialmente. El timeout conserva
`outcome-unknown` y el bloqueo hasta liberar la promesa; después se limpia
`pending` y se mantiene visible el resultado incierto. El borrado y el cambio de
sesión son reales en `demo-tankos`; solo se simula la demora de respuesta, no
latencia de red.

El runtime Firebase de sign-in y su spec se renombraron a
`firebase-authn-sign-in-runtime.ts` y
`firebase-authn-sign-in-runtime.spec.ts` para distinguirlos del contrato
neutral. Los entry points y specs consumidores apuntan a las nuevas rutas.

| Área | Archivos | Pruebas `*.spec.*` | Situación |
| --- | ---: | ---: | --- |
| `libs/authn` | 56 | 20 | Revisados store, adaptador, runtime, formularios, esquemas, casos de uso y sus 20 specs; quedan entradas públicas y API completa por contrastar una por una. |
| `apps/tankos` | 21 | 6 | Revisados componentes de rutas, raíz, configuración y pruebas, servicios Firebase, entornos, arranque y componente generado. `nx-welcome` ahora usa CSS externo encapsulado; sigue el aviso de presupuesto CSS. |
| `apps/tankos-e2e` | 12 | 9 | Revisados los 9 specs, fixture, helpers, configuración y validadores, incluyendo Auth, reglas, idioma, accesibilidad, aislamiento, seed y página inicial. |
| `tools` | 6 | 0 | Revisados validadores de límites y fixtures, empaquetado, selector de gestor y consumidores de paquete. |

Hay además seis scripts `monitor-ci` en `.agents`, `.github` y `.opencode`,
dos por integración: los hashes de cada par de scripts coinciden en las tres
carpetas. Sus instrucciones los ejecutan desde `<skill_dir>/scripts`, por lo
que no se han sustituido por referencias externas que puedan romper una copia
distribuida por separado. La documentación de las tres copias decía 5 sondeos
sin progreso, pero el código aplica el límite de 13; se corrigió el texto sin
alterar la lógica. Los archivos de configuración no JS/TS y el resto de la
documentación no están evaluados aquí.

En esta pasada se volvió a ejecutar la suite de `monitor-ci`: la prueba
`standalone decision scripts remain identical` confirma igualdad exacta de las
tres copias de decisión, y los casos ejercitan cada copia. No se encontró
divergencia que justificara editar scripts; conservarlos separados es necesario
para su distribución autónoma y el test actúa como detector de drift.

La comprobación de alcance de los specs contó 20 pruebas bajo `libs/authn`,
6 bajo `apps/tankos` y 9 E2E. Las plantillas reutilizables de Auth están inline
en componentes TypeScript; no hay plantillas HTML externas en `libs/authn`,
y el host solo tiene `app.html` e `index.html`. Los estilos globales contienen
solo los resets mínimos de documento; el CSS de bienvenida se extrajo y quedó
encapsulado. Se revisaron los 9 specs E2E y los límites de red se mantienen
como pruebas separadas por política. El recuento de archivos y la revisión
dirigida no significan que cada condición de cada spec, script o plantilla
haya recibido una auditoría exhaustiva.

## Prioridades y decisiones

Las autocomprobaciones del validador de fixtures comparan ahora los errores
exactos, no solo su número, y comparten una única tabla de escenarios. Esto
detecta un motivo incorrecto sin duplicar bucles.

1. **Alta: preservar semántica de sesión.** `authn.store.ts` concentra carreras,
   bloqueos y resultados ambiguos. Se ha compartido la construcción de los tres
   estados con visibilidad ligada a sesión; cualquier nueva extracción debe
   conservar estas garantías y sus pruebas, no solo reducir una métrica.
2. **Media: pruebas E2E.** Se añadió una comprobación al seed, se sustituyó
   una lectura inmediata por una aserción con espera y se eliminó una rama
   inalcanzable en CI. Mantener separadas las políticas de seguridad diferentes.
3. **Media: scripts de skills.** Mantener sincronizadas las copias autónomas;
   valorar una comprobación automática de sincronización si se define un
   target apropiado. El consumidor de tipos comprueba todos los campos internos
   con prefijo `_`, evitando una lista manual desactualizada.
4. **Baja: inicialización Firebase del host.** Los productos tienen opciones y
   conexiones de emulador distintas; no se recomienda una abstracción común
   solo por su estructura similar.

En el cargador localizado de Auth, el idioma de reserva se calculaba por
separado al terminar la carga y al reaccionar a cambios. Se comparte la misma
selección, conservando la lectura reactiva incluso antes de cargar Auth. El
riesgo es asignar un idioma obsoleto o dejar de aplicar el inglés cuando falta
el idioma; las pruebas cubren carga perezosa, cambio durante la carga y retorno
a `null` después de cargar. No se modifican recursos Firebase remotos.

## Recuento de decisiones

Se repitió el recuento del AST de TypeScript sobre los 60 archivos JS/TS que
no son specs bajo `apps`, `libs` y `tools`: 218 funciones. Cada función parte
de 1 y suma decisiones `if`, condicionales, bucles, `catch`, `case` y
operadores `&&`, `||` y `??`; las decisiones de funciones anidadas se cuentan
en esas funciones, no en su contenedora. Es una aproximación, **no** una
medida de complejidad cognitiva ni un análisis de plantillas Angular, CSS,
specs o scripts de skills.

| Foco | Recuento | Evaluación |
| --- | ---: | --- |
| `checkModuleReference` en `tools/check-authn-boundaries.mjs` | 11 | Valida diversas formas de referencia a módulos; mantener las comprobaciones explícitas. |
| `checkCalls` en `tools/check-e2e-fixtures.mjs` | 9 | Validador de formas de importación; no reducir condiciones de seguridad para mejorar el número. |
| `assertCompletedOperation` y `signIn` en `authn.store.ts` | 8 cada una | Medición anterior a la extracción posterior de las reglas de finalización; conservar la semántica de cambios de sesión y resultados inciertos. |
| `updateCredential` en el componente de cuenta | 7 | Flujo compartido de credenciales, sujeto a guardas de sesión. |
| `accountOperation` en `authn.store.ts` | 6 | Orquesta bloqueo, guardas y limpieza; el recuento excluye callbacks anidados. |

En una revisión posterior, `assertCompletedOperation` se separó en reglas para
operaciones que terminan la sesión y para resultados inciertos. Su complejidad
cognitiva SonarJS era 7 antes del cambio; después no se notificó con un umbral
diagnóstico de 5. Este resultado no es comparable directamente con el recuento
AST de la tabla. Una regresión comprueba que un cambio de credenciales que
termina después de cambiar la sesión se informe como `outcome-unknown`;
`authn:test` pasó con 219 pruebas.

`accountOperation` y `requestPasswordReset` capturaban por separado la versión
y estado inicial de sesión, reconstruyendo la guarda de vigencia y la regla de
visibilidad del error. `captureSessionScope` comparte ese snapshot y sus dos
operaciones, sin mezclar el bloqueo de acciones de cuenta con recuperación. Se
añadió una regresión para ocultar fallos de acciones que llegan tras cambiar de
sesión; las pruebas de recuperación tardía siguen cubriendo el otro flujo.

En `nx-welcome.ts` se detectó una fuga global por `ViewEncapsulation.None` y un
`<style>` dentro del template. Se extrajo a `nx-welcome.css` y se restauró la
encapsulación Emulated predeterminada; las propiedades tipográficas quedaron en
`:host`, y solo `html { scroll-behavior: smooth }` y `body { margin: 0 }`
permanecen globales para conservar el comportamiento de documento. Una prueba
compara estilos calculados de un `summary` interno y otro externo: solo el
interno recibe `font-weight: 400`. El build pasó; el CSS de componente sigue en
6.53 kB frente al aviso de 4 kB (por debajo del límite de error de 8 kB).
Se redujo la duplicación literal de las listas de transición con dos custom
properties en `:host`; el build confirma una reducción de 0.31 kB sin cambiar
valores ni selectores. No se recortaron reglas visuales para forzar el presupuesto.

Las rutas de cuenta e inicio de sesión repetían el mismo mensaje de observación
de sesión y botón de reintento. Se extrajo esa presentación a
`SessionObservationStatusComponent`; las specs de ambas rutas comprueban carga,
error y reintento. `tankos:test` (13 pruebas) y el build de producción pasaron;
el aviso CSS continúa en 6.53 kB.

La revisión de plantillas de inicio de sesión, recuperación y gestión de
cuenta encontró condiciones de validación triplicadas entre atributos ARIA y
mensajes. Se han unificado las de inicio de sesión, recuperación y gestión de
cuenta con `@let`, manteniendo las asociaciones ARIA.
Esta revisión no cubre todavía todos los specs, CSS y scripts de skills con el
mismo nivel de detalle.

Se revisaron los dos scripts `monitor-ci` y los specs de los tres esquemas con
contraseña actual compartida. Los tests de cambio de correo y contraseña ahora
enumeran, como el de eliminación, valores vacíos, ausentes y nulos; las reglas
de correo y contraseña nuevos siguen verificándose por separado.

Los cinco contratos repetidos `parse(input: unknown): T` de los casos de uso
ahora reutilizan `AuthnInputParser<T>`; se conservan los aliases nominales por
dominio para no cambiar los tipos consumidos por cada coordinador. La suite
`authn:test` cubre delegación, guard opcional y rechazo ante entrada inválida.
La revisión posterior detectó y eliminó los bloques TSDoc duplicados que
quedaron sobre los aliases de parser al hacer esa extracción.

Los diez parámetros de guardado opcional `assertCurrent` ahora usan el tipo
compartido y documentado `AuthnOperationGuard`. Se mantienen los guards
opcionales y el forwarding condicional; las pruebas existentes verifican el
paso del guard en credenciales y eliminación, y se corrigió la indentación de
sus tags TSDoc.

El adaptador Firebase repetía el mapeo de `auth/network-request-failed` a
`network-error` en cuatro operaciones. Se comparte ahora una pareja tipada
`NETWORK_ERROR_CODE`; las operaciones cuyo resultado puede ser incierto
mantienen explícitamente su mapeo distinto a `outcome-unknown`. Se añadió una
regresión para sign-out y `authn:test` valida los 208 casos.

En el adaptador Firebase, el `User` observado y el ID correspondiente se
mantenían en propiedades paralelas, con escrituras emparejadas al iniciar,
fallar, notificar o cancelar la observación. Se consolidaron en un snapshot
nullable y se añadió una regresión que verifica la invalidación de una guardia
capturada cuando falla el observador. `authn:test` pasa con 210 casos.

La recuperación de contraseña ya hacía equivalentes las respuestas para
cuentas inexistentes, pero dejaba visible `auth/user-disabled`. Se normalizan
ambos errores a éxito genérico y el caso parametrizado prueba las dos respuestas,
para evitar que ese punto de entrada revele si existe una cuenta.

El store repetía la condición de exclusión entre una mutación de cuenta, el
inicio de sesión y el reintento de observación. `hasBusyAuthOperation()` comparte
ese predicado sin unificar sus resultados distintos (error para operaciones,
`false` para reintento); la regresión verifica que sign-in tampoco alcanza el
proveedor durante una mutación pendiente.

La página de cuenta repetía manualmente seis estados `pending` para deshabilitar
la recarga de sesión, pese a que la biblioteca ya tenía el predicado
`accountActionsPending`. La página ahora consume esa utilidad mediante el
subpath UI público; las pruebas existentes cubren los seis estados y la
deshabilitación de la acción de recarga.

Los catálogos de idioma del host estaban anidados dentro del método del loader;
se movieron a una constante tipada en `app.config.ts`, dejando la selección de
idioma como una expresión directa y preservando el fallback a inglés. `tankos`
añade una prueba para idioma no soportado; su suite pasa con 14 casos.

Los dos CSS independientes (`apps/tankos/src/styles.css` y
`apps/tankos/src/app/app.css`) no contienen reglas; el CSS del componente de
bienvenida fue revisado anteriormente. En los specs de casos de uso de Auth
se añadió cobertura para verificar que ningún cambio de credenciales alcanza el
proveedor cuando falla su parser, igual que ya se comprobaba para eliminación.
El spec de inicio de sesión comparte ahora un fixture local de acciones inactivas
y no simula el antiguo `signInSchema`, que el componente ya no utiliza. Los
scripts de `monitor-ci` siguen separados por distribución autónoma.
El spec de recuperación comparte su configuración tipada de `TestBed` sin
compartir el estado mutable ni ocultar los valores particulares de cada caso.
Los casos de mapeo de identidades Firebase se han tabulado y ahora incluyen
valores solo con espacios y propagación de errores del validador de dominio.
Los specs de reglas de Firestore y Storage sembraban fixtures aleatorios sin
borrarlos antes de cerrar el entorno. Sus teardowns ahora eliminan y verifican
la ausencia del documento/objeto bajo reglas deshabilitadas y cierran siempre
el entorno mediante `finally`.

Auth, Firestore y Storage repetían la dirección del emulador local. `FIREBASE_EMULATOR`
centraliza el host y los puertos por servicio; las integraciones conservan sus
guards de emulador y llamadas SDK específicas. La prueba de configuración verifica
los puertos y las URLs resultantes.

Los formularios de acceso y gestión de cuenta repetían la condición y el anuncio
de una operación sensible pendiente. `sensitiveOperationPending` comparte solo
la condición de cambio de credenciales/eliminación, sin incluir otras acciones
pendientes. Las pruebas cubren ambos casos y verifican que no se anuncien acciones
no sensibles.

Las páginas de acceso y cuenta repetían el dispatch de los estados de observación
`initializing` y `error`. `getSessionObservationStatus` centraliza esa decisión
tipada y ambas páginas conservan el renderizado específico de sus estados restantes.
Se agregó una regresión de carga en la página de cuenta para verificar que no expone
controles antes de terminar la observación.

En el runtime se añadió cobertura para cancelación durante el primer callback
síncrono del observador: se comprueba la limpieza y que no lleguen eventos tardíos.
En `ci-poll-decide.mjs`, se eliminó el filtrado E2E duplicado conservando las
tres copias autónomas. `tools/test-monitor-ci.mjs` comprueba su identidad y la
clasificación de tareas verificadas, E2E, mixtas y nombres ambiguos en cada
copia. Se ejecuta con `pnpm nx exec -p authn -- node --test ../../tools/test-monitor-ci.mjs`.
Esta cobertura no sustituye una revisión completa de los demás escenarios de CI.
Se amplió después la cobertura de decisiones para estados terminales,
prioridades de timeout, circuit breaker, autorreparación y espera; el bloque de
espera se extrajo de la clasificación principal sin cambiar su precedencia.
Para `ci-state-update.mjs` se añadieron pruebas de presupuestos, acciones,
ciclos, entradas inválidas e identidad de las tres copias autónomas en
`tools/test-monitor-ci-state.mjs`; la construcción duplicada de resultados de
los límites se unificó sin cambiar sus mensajes ni contadores. Se ejecutan con
`pnpm nx exec -p authn -- node --test ../../tools/test-monitor-ci.mjs ../../tools/test-monitor-ci-state.mjs`.
La revisión adicional del spec del runtime sustituyó una espera temporizada por
la sincronización explícita con la promesa controlada. Los specs de verificación
y esquemas de identidad, correo y credenciales se revisaron sin cambios: sus
aserciones cubren responsabilidades distintas y no requieren una abstracción
común. Las pruebas de `monitor-ci` incluyen ahora JSON inválido, detección por
commit y salida mínima sin cambios de estado.
El spec de gestión de cuenta repite la configuración del componente en varios
escenarios; se ha extraído un fixture local para los primeros cinco, conservando
los stores y aserciones propios de cada prueba. La revisión del spec de
integración Firebase mantiene su cola y espera acotada: sincronizan eventos
reales del emulador, por lo que no conviene sustituirlos por mocks de unidad.
Los tests del monitor cubren además backoff, reinicio y conservación del contador,
y el formato detallado. Quedan por revisar el resto del fixture de cuenta y otros
specs y ramas; no se ha completado una medición cognitiva homogénea.
Se reutilizó el mismo fixture en otros cinco escenarios de cuenta; los casos que
usan una configuración mínima o esperan la estabilización inicial conservan su
configuración explícita. Los tests del monitor cubren también el cálculo de
timeout alternativo cuando falta o es inválido el tiempo transcurrido y la
prioridad del reloj real cuando está disponible.
La revisión de `authn-translations.spec.ts` detectó que solo se comprobaban
traducciones españolas no vacías: ahora se valida también el catálogo inglés y
el extractor de parámetros se declara una sola vez. En `ci-poll-decide.mjs`,
JSON válido que no sea objeto se rechaza mediante el mismo resultado controlado
que JSON inválido; las tres copias tienen pruebas para null, listas y escalares.
Las propiedades consumidas se validan ahora por tipo antes de clasificar: las
listas presentes deben contener cadenas y los escalares opcionales admiten null.
Los estados textuales desconocidos y propiedades adicionales siguen admitiéndose.
Las pruebas detectaron excepciones y clasificaciones potencialmente engañosas
con tipos inválidos; ahora producen el error controlado. No se validan las
relaciones semánticas entre estados. En `ci-state-update.mjs` los argumentos
numéricos de presupuestos y ciclos se validan como enteros no negativos seguros;
si son inválidos, el gate deniega la acción y el control de ciclos indica parada.
En `ci-poll-decide.mjs`, contadores y límites inválidos detienen el sondeo;
el tiempo transcurrido inválido conserva el cálculo alternativo por cadencia.
Se limita el rango para que las conversiones y multiplicaciones sean seguras.
Prioridad alta: en la clasificación de correcciones, un estado de verificación
desconocido o ausente podía producir `fix_apply_ready`; ahora solo se clasifican
como aplicables tareas con verificación `COMPLETED`. La prueba cubre también
verificación pendiente sin autoaplicación. La autoaplicación omitida solo se
describe como verificada con `COMPLETED`; si sigue pendiente, se continúa
sondeando. Se aceptan estados futuros como entrada, sin asumir éxito.
Prioridad media: `post-action` entraba en espera sin URL anterior o SHA esperado,
con lo que no podía identificar el intento nuevo. Ahora rechaza el identificador
ausente, vacío o sustituido accidentalmente por otra opción; la skill indica parar
ante el error. Se prueban las ocho acciones en las tres copias. El SHA por sí solo
no demuestra que un intento sea nuevo si ya existía otro para ese mismo commit.
Cuando se dispone de la URL anterior, `post-action` la conserva también para
acciones basadas en SHA y la detección exige una URL distinta; sin URL anterior,
la coincidencia de SHA sigue siendo una señal insuficiente para demostrarlo.
Las pruebas cubren URL anterior, nueva y ausente en las tres copias.
Prioridad alta: para una corrección no autoaplicada, listas de tareas omitidas o
sin fallos no prueban que todas estén verificadas. La clasificación exige
ambas listas presentes y al menos una tarea fallida antes de ofrecer aplicar;
si faltan evidencias devuelve `fix_needs_review`. Se mantienen los casos de
tareas E2E y verificadas explícitamente, y la rama de autoaplicación del proveedor.
Prioridad media: la skill guardaba `action:code` como estado anterior, pero el
script comparaba tres estados separados, por lo que la salida mínima no suprimía
mensajes repetidos. El script devuelve ahora `statusKey` y la skill lo reutiliza
sin reconstruirlo. Las pruebas cubren estados iguales y distintos.
Prioridad media: en los casos de red y carreras de reautenticación del spec del
adaptador Firebase se repetía la selección de tres mutaciones con ternarios
anidados. Una tabla compartida declara operación, llamada y método del SDK,
manteniendo independientes las aserciones de cada escenario. Se revisaron estos
casos y los del spec de inicio de sesión/recuperación de los casos de uso; este
último ya separa validación correcta y errores de parser sin duplicación relevante.
La revisión no cubre aún todo el spec del adaptador ni constituye una medición
homogénea de complejidad cognitiva.

Prioridad alta: en espera de un SHA concreto, una URL nueva de otro commit
podía finalizar la espera. Ahora se exige el SHA esperado y, si se conoce la
URL anterior, también una URL diferente; con SHA ausente o distinto se sigue
esperando. Las tres copias tienen pruebas de ambas situaciones. Si no se conoce
la URL anterior, el SHA sigue sin demostrar por sí solo que el intento sea nuevo.
En el resto del spec del adaptador se revisaron delegación, mapeo de errores y
observación de sesión: una prueba de eliminación ejecutaba dos veces la mutación
para verificar el mismo error. Ahora comprueba código y ausencia de detalles
privados sobre un único resultado y verifica una sola llamada al SDK. Se
mantienen separados los escenarios con semánticas diferentes.

Prioridad media: los dos escenarios integrados de carreras al principio de
`authn.store.spec.ts` repetían ternarios para escoger mutaciones. Usan ahora
tablas explícitas reutilizadas; la prueba de transición exige además el código
`operation-failed`, en lugar de aceptar cualquier rechazo. Se revisó esta parte
del spec, no el archivo completo; el resto sigue pendiente de revisión.

Se revisó después el resto de `authn.store.spec.ts`: prioridad media para tres
esperas basadas en un número fijo de microtareas, sustituidas por la observación
de la llamada simulada; las pruebas de bloqueo comprueban ahora el código de
error. Los seis cruces de operación y orden de transición anónima son casos
independientes, sin reiniciar manualmente TestBed dentro de un bucle. Quedan
ternarios en otras pruebas parametrizadas que pueden simplificarse si se hace
sin ocultar la relación entre operación, proveedor y estado. Esta revisión no
equivale a una medición cognitiva homogénea de los archivos restantes.

Se eliminó el foco de ternarios de las pruebas parametrizadas de invalidación
de guardas y resultado desconocido: cada caso comparte la asociación explícita
entre operación, proveedor simulado y estado. La invalidación ahora exige el
código `operation-failed` y se conserva la comprobación del estado pendiente.
La revisión y la medición cognitiva homogénea del resto del inventario siguen
pendientes.
La prueba de resultado desconocido tardío para otra identidad reutiliza ahora
la misma tabla de operaciones en lugar de seleccionar proveedor, llamada y
estado con ternarios. Se añadió el cambio de correo junto con contraseña y
recuperación, y se comprueban el código exacto y la liberación de `pending`.
El riesgo cubierto es filtrar el resultado de una sesión previa a otra identidad;
la prueba no demuestra que la petición ya enviada se haya cancelado.
En el spec del formulario de recuperación, cinco secuencias duplicadas de
entrada y envío usan ahora un helper local. El riesgo sería ocultar diferencias
en la sincronización o en la validación accesible: las esperas y aserciones
siguen en cada caso, incluidos el correo inválido, el resultado incierto y los
cambios de sesión antes y después de mostrar la confirmación.
El spec de inicio de sesión compartía la configuración de TestBed en siete
pruebas. Un fixture local crea un store nuevo con las sobrescrituras de cada
caso, sin compartir señales mutables ni alterar esperas; la prueba de instancias
múltiples conserva su configuración explícita. El riesgo de una abstracción
excesiva sería ocultar diferencias de sesión o accesibilidad: esas aserciones
permanecen en cada prueba.

Prioridad media: los specs de cambios de credenciales y eliminación usaban la
misma entrada como resultado del parser, por lo que no detectaban una delegación
accidental de datos sin validar. Ahora distinguen ambos valores y verifican que
el proveedor recibe el resultado validado. También comprueban que los errores
del proveedor se propagan sin reintento. El spec de verificación ya comprueba
por separado delegación y propagación de errores.

Prioridad baja: revisadas las cuatro entradas públicas de `authn`; se agruparon
las reexportaciones del store sin cambiar la API. El contrato del paquete
aislado verifica ahora también los tipos públicos de sesión, estado, runtime,
errores, cargador Firebase y traducciones en ambas resoluciones TypeScript.
Las entradas secundarias siguen separadas para preservar sus límites.

Prioridad baja: en `tools/check-e2e-fixtures.mjs`, la selección de directorios
y specs usaba un ternario anidado. Dos retornos anticipados mantienen las mismas
ramas con lectura más lineal. Aplicando al callback antes y después el mismo
recuento local del AST (cada `if` o ternario suma 1 más la profundidad de
decisiones), el resultado es 3 → 2. Es un indicador limitado a este foco,
no una implementación de una métrica estándar de complejidad cognitiva ni una
evaluación homogénea de todo el workspace. `tankos-e2e:fixture-check` verifica
las comprobaciones internas y los nueve specs.

## Indicador reproducible de anidamiento

`pnpm nx exec -p authn -- node ../../tools/measure-branch-nesting.mjs` analiza
archivos JS/TS propios registrados o no ignorados de `apps`, `libs`, `tools` y
las tres carpetas de skills, incluidos specs y las extensiones `.js`, `.mjs`,
`.cjs`, `.jsx`, `.ts`, `.mts`, `.cts` y `.tsx`. Cuenta por función cada `if`,
ternario, bucle, `catch` y `case` como 1 más la profundidad de esas ramas; las
funciones anidadas se cuentan independientemente. No cuenta operadores lógicos,
plantillas Angular ni CSS; incluye una comprobación interna del contador.
Es un indicador uniforme de selección de focos, **no complejidad cognitiva
estándar ni auditoría automática de code smells**.

Línea base del estado local del 26 de noviembre de 2026: **115 archivos,
1198 funciones y máximo 12** (`tools/check-e2e-fixtures.mjs:125`). La ejecución
de `pnpm nx run authn:complexity --skipNxCache --output-style=static` también
pasó con el umbral SonarJS configurado de 15; eso no proporciona una
puntuación global ni equivale al indicador de anidamiento.

Para identificar los contenidos medidos, el siguiente comando calcula SHA-256
sobre las rutas ordenadas por bytes y el hash de cada archivo. Para cada ruta
incorpora su longitud en ocho bytes big-endian, la ruta y los 32 bytes del
hash de contenido. Incluye archivos locales sin seguimiento no ignorados:

```sh
python3 -c 'import subprocess,hashlib,re,pathlib; ps=subprocess.check_output(["git","ls-files","-z","--cached","--others","--exclude-standard"]).split(b"\0"); paths=sorted(p for p in ps if re.match(rb"^(apps|libs|tools|\.agents/skills|\.github/skills|\.opencode/skills)/",p) and re.search(rb"\.(?:[cm]?[jt]s|[jt]sx)$",p)); h=hashlib.sha256(); [(h.update(len(p).to_bytes(8,"big")),h.update(p),h.update(hashlib.sha256(pathlib.Path(p.decode()).read_bytes()).digest())) for p in paths]; print(f"files={len(paths)} snapshot_sha256={h.hexdigest()}")'
```

Resultado: `files=115 snapshot_sha256=a0db9a42596f388e58ad007b2a771ac4a3ff261a931674dc16e6ce980ad25948`.
La huella identifica esta instantánea, no prueba que otros estados tengan el
mismo alcance. Para comparar resultados posteriores hay que conservar y
contrastar la lista de archivos, la versión del medidor y la configuración;
las cifras históricas siguientes no establecen una reducción global.

En una ejecución anterior analizó 106 archivos y 1104 funciones. El foco mayor era
`classify` de las tres copias de `monitor-ci` (11), seguido por
`check-e2e-fixtures.mjs` (10); se mantienen como prioridades de revisión, sin
eliminar condiciones de seguridad por reducir el indicador. El autocheck cubre
las ocho extensiones y rechaza `.json`; esto incluye `.mts` y `.cts`, que antes
se omitían.
Las pruebas de monitor cubren explícitamente los estados de verificación fallida
y no ejecutable, además de conservar las comprobaciones de identidad de copias.

Revisión posterior: `gate` compartía validación y cálculo de presupuesto entre
los dos tipos de acción. La función `budgetResult` concentra esa lógica; se
mantienen límites, nombres de contador y mensajes específicos. Se probaron también
presupuesto cero y contador superior al límite en las tres copias. El generador
`buildOutput` se revisó sin modificarlo: sus ramas deciden campos y retardos
distintos, y dividirlas solo para reducir la puntuación no aportaría claridad.
La ejecución posterior analizó 103 archivos y 1038 funciones; `gate` dejó de
aparecer entre los focos de puntuación 6 o superior.

La clasificación de correcciones completadas se extrajo de `classify` a
`classifyCompletedFix`: mantiene la exigencia de verificación completa y listas
explícitas de tareas antes de decidir si se puede aplicar. Se añadieron pruebas
de precedencia para autoaplicación completa y pendiente en las tres copias.
El indicador de anidamiento de `classify` pasó de 25 a 19; la función extraída
se mide por separado, por lo que esa diferencia no representa una reducción
equivalente de complejidad global. La revisión exhaustiva sigue pendiente.

En una revisión posterior de `classify` se encontró la misma comparación de
estados `NOT_STARTED` e `IN_PROGRESS` en CI, autorreparación y verificación.
Las tres copias reutilizan `isPending`, sin cambiar el orden de decisiones ni
la condición adicional que excluye una autorreparación omitida. Las pruebas
incluyen ambos estados, la prioridad de CI y el caso omitido. El indicador de
anidamiento de `classify` permanece en 19: no cuenta operadores lógicos y no
refleja la eliminación de estas comparaciones duplicadas.

La detección de cambios de estado del monitor repetía cuatro veces la misma
condición. `hasStateChanged` compara ahora pares de valores anterior/actual con
una única regla en las tres copias autónomas. El riesgo es reiniciar
incorrectamente el contador de falta de progreso y alterar el circuit breaker:
las pruebas conservan los cuatro cambios independientes y añaden estados iguales
y valor anterior vacío, que no deben reiniciarlo. No se ha alterado el orden de
clasificación ni el cálculo de backoff.

Se revisó también el recorrido y las comprobaciones de
`tools/check-authn-boundaries.mjs`. El riesgo de este foco es permitir imports
privados o dependencias Firebase en el núcleo, o rechazar entradas públicas
legítimas. Se sustituyó el ternario anidado del recorrido por retornos
anticipados, conservando la exclusión de specs, y se añadió una autoprueba
positiva para las cuatro entradas públicas, complementaria a las negativas
existentes. La comprobación por AST sigue sin demostrar límites para formas de
carga que no reconozca; no se presenta como auditoría de seguridad exhaustiva.
La lista de entradas secundarias y las rutas normalizadas se calculan ahora una
sola vez en el comprobador. El riesgo es permitir accidentalmente una ruta privada
bajo una entrada pública o permitir que el núcleo importe el runtime Firebase;
las autopruebas incluyen ambos casos, además de las cuatro entradas públicas.
Esta reutilización no amplía el alcance del análisis estático.
Las autopruebas que esperan una sola violación comparten ahora el helper
`expectOneViolation`, que compara el conteo previo con el posterior sin ocultar
los casos específicos de imports, aliases y sintaxis.

En el store se revisó la orquestación de cambios de contraseña y correo: ambos
duplicaban la carga perezosa, la guarda y la llamada al caso de uso. La función
privada `changeCredential` comparte esa secuencia, manteniendo métodos públicos
y validaciones separados. Una guarda omitida podría iniciar una mutación para
una sesión obsoleta; la prueba de cambio de identidad durante la carga ahora cubre
ambas operaciones y verifica el error exacto y la ausencia de llamada al proveedor.
Las comprobaciones idénticas de versión previa al envío en inicio de sesión,
recuperación y acciones de cuenta comparten ahora `assertSessionVersion`. El
riesgo de esta extracción es permitir una petición para una sesión obsoleta o
perder la guarda adicional del proveedor; esta última permanece en las acciones
de cuenta y las políticas de transición al completar siguen separadas.

En el runtime de sesión se revisó la cancelación del observador. Invocar varias
veces la función de cancelación repetía la limpieza del proveedor; ahora las
llamadas posteriores son inocuas. Las pruebas comprueban una única limpieza tras
el registro normal y tras cancelar durante el callback síncrono, preservando la
supresión de eventos tardíos. Esto no cancela operaciones remotas ya enviadas.
La misma revisión en el adaptador Firebase detectó que su cancelación también
repetía la limpieza del SDK. Se hizo idempotente por observador: la prueba cancela
dos veces uno reemplazado y comprueba que no desconecta ni invalida el nuevo;
después cancela dos veces el nuevo y verifica una sola limpieza y la supresión
de sus eventos tardíos. La guarda por generación sigue siendo necesaria para
evitar que un observador antiguo altere la sesión vigente.

En la utilidad E2E de cuentas del emulador se eliminó un cast que asumía un
`idToken` válido en la respuesta de creación. Se valida ahora como cadena no
vacía antes de devolverlo, sin mostrar su contenido en errores; pruebas con
respuestas simuladas cubren cuerpo nulo, campo ausente, vacío y no textual.
Si la cuenta se creó pero el token falta, el fallo es explícito, pero no se
garantiza su limpieza automática: no se dispone de un identificador para borrarla.
La suite con emuladores locales también verifica el camino real de éxito.

En `tools/check-e2e-fixtures.mjs`, las llamadas dinámicas con argumentos
calculados podían ocultar un import de Playwright que el validador no podía
resolver. El análisis de llamadas se ha separado del recorrido y ahora rechaza
esos argumentos de forma conservadora; imports literales de otros módulos siguen
permitidos. Las autopruebas cubren ambas formas y el mensaje de rechazo; el
target valida los nueve specs actuales. Esta política puede requerir reformular
un futuro import dinámico legítimo, y no detecta todas las formas indirectas de
carga ni sustituye el aislamiento de red del fixture.
Una revisión adicional detectó que la sintaxis TypeScript
`import nombre = require('@playwright/test')` no era reconocida como llamada
por ese recorrido y podía eludir la comprobación de imports directos. El
validador la rechaza ahora cuando es una importación de ejecución; las
autopruebas conservan permitidas la variante solo de tipos y la de otro módulo.
En aquella revisión la comprobación no seguía imports indirectos a través de
helpers; esa limitación se abordó después mediante recorrido del grafo.
También se rechazan las reexportaciones de ejecución directamente desde
`@playwright/test`, que podían exponer el test sin fixture; se permiten las
reexportaciones declaradas `export type` y las de otros módulos. Se conserva
deliberadamente el rechazo conservador de imports con especificadores `type`
individuales: según la configuración de compilación pueden conservar una carga
del módulo.
El código del validador reutiliza ahora la identificación de la referencia
estática y el mensaje de rechazo para sus distintas sintaxis. Las autopruebas
comprueban además el mensaje exacto en import estático, dinámico, import-equals
y reexportación; el recorrido de helpers se añadió después.

El validador sigue ahora dependencias de ejecución resueltas por TypeScript
desde cada spec, incluidos aliases configurados en TypeScript, además de
reexportaciones, imports dinámicos literales e import-equals. Detecta ciclos y
rechaza aliases internos que no resuelve; ignora paquetes externos. El fixture
compartido sigue siendo la única excepción confiable. Se detectan llamadas
directas a `createRequire` (también importada con alias) como cargas calculadas
no verificables. La clasificación de llamadas a `import()`, `require()` y
`createRequire` se comparte entre la validación y el recorrido del grafo; las
autopruebas verifican que los imports locales dinámicos y con `require` alcancen
dependencias que omiten el fixture. También cubren ambos caminos, imports
transitivos por alias y sintaxis, ciclos, imports de tipos y fallos de
resolución. Para impedir aliases indirectos de `createRequire`, se rechazan
conservadoramente las referencias de ejecución a ese export y los imports
namespace o default de `node:module`/`module`, además de las cargas dinámicas
literales y reexportaciones que pueden exponerlo. Esto también restringe usos
inocuos de esas formas; las autopruebas cubren alias y destructuración tanto
directos como transitivos. Una autoprueba también resuelve un alias `@helpers/*`
y detecta un helper que importa Playwright directamente. El recorrido se limita
a archivos dentro del directorio E2E; no analiza el destino de una llamada
`require` calculada y no garantiza
detectar toda forma de carga indirecta. No demuestra por sí solo el aislamiento de
red: se conserva la protección del fixture y la revisión de su política.

El fixture de aislamiento comprueba ahora que sus rechazos de política no
reemplacen el error original del test: la aserción de orígenes bloqueados se
ejecuta tras el `use()` exitoso, y hay regresiones para fallo primario y
violación de aislamiento tras éxito.

Los tres flujos de accesibilidad que crean cuentas temporales del emulador
reutilizan ahora `withEmulatorAccount` para garantizar su limpieza sin duplicar
el `try/finally`; una regresión comprueba que el error del flujo se conserva y
que la cuenta queda eliminada.

En una comprobación inicial `require.resolve` no encontró ESLint, el plugin de
SonarJS ni `@sonarjs/jsts`; tampoco `sonar-scanner`, semgrep o ESLint en el PATH.
Después se incorporaron ESLint, `eslint-plugin-sonarjs` y el parser TypeScript
como dependencias de desarrollo, con `sonarjs/cognitive-complexity` y el umbral
estándar de 15. La primera ejecución encontró `validate` en
`tools/check-e2e-fixtures.mjs` con complejidad 25; se extrajeron la recolección
de errores de llamadas, la detección de aliases `createRequire` y la revisión
de declaraciones. Una ejecución posterior encontró `classify` en
`ci-poll-decide.mjs` con 22; se dividió en clasificadores por responsabilidad y
un dispatcher ordenado que conserva la precedencia, replicado en las tres
copias autónomas. El target `authn:complexity` analiza ahora todas las
extensiones JS/TS compatibles (`ts`, `tsx`, `mts`, `cts`, `js`, `jsx`, `mjs`,
`cjs`) bajo `apps`, `libs` y `tools`, incluida la configuración Playwright y los
specs, además de `eslint.config.mjs` y los seis scripts distribuidos de
`monitor-ci`. La ejecución ampliada pasó en 7.3 segundos sin hallazgos sobre
15; los tests funcionales de esos scripts también pasaron (641/641). El análisis
no puntúa plantillas Angular inline, HTML, CSS, Markdown, YAML, ni código
generado/dependencias; estar bajo el umbral no significa complejidad cero ni
certifica ausencia general de code smells. `@sonarjs/jsts` no existe en el
registro consultado (404), por lo que se usa la regla mantenida por el plugin
ESLint de SonarJS.

Prioridad media: al seguir un commit, `post-action` conservaba una opción
`--cipe-url` malformada como URL anterior (incluso si su supuesto valor era la
opción siguiente). Ahora rechaza URL opcionales vacías o sin valor, pero sigue
permitiendo omitirlas. Se comparte la validación con el identificador obligatorio
y se prueban los tres casos en las copias autónomas.

## Revisión dirigida: inicio de sesión y timeout

En `authn.store.ts`, `signIn` mantiene dos ramas para el runtime optimizado y
el compatible. Ambas invocan `assertCurrent`, pero no son una duplicación que
convenga mover antes del condicional: la rama compatible espera
`createUseCases()` y debe comprobar la sesión **después** de esa espera; la
optimizada comprueba antes de invocar `signInValidated`. Las pruebas de contrato
`blocks ... provider effect after ... preparation` cubren ambas ramas ante timeout
y cambio de sesión, y comprueban que no se inicia el efecto antiguo.

La limpieza de `_pending` permanece en el `finally` de la operación real, no en
el retorno por timeout: moverla simplificaría el flujo aparente pero permitiría
otra operación mientras el proveedor sigue pendiente. Las pruebas parametrizadas
de resolución y rechazo tardíos comprueban ese bloqueo. La espera limitada no
cancela la solicitud remota. Se conservan las ramas explícitas: no se identificó
una extracción que mejore la claridad sin ocultar esas diferencias temporales.
Esta revisión afecta solo a este foco y no demuestra una reducción de complejidad
global ni la corrección de proveedores no probados.

En `wait-with-timeout.ts`, una excepción de `onTimeout` escapaba del callback
del temporizador y dejaba la espera sin resultado. Ahora rechaza la promesa de
espera con el error original y mantiene observada la operación ya iniciada.
Los callbacks actuales solo marcan el timeout; la regresión cubre expresamente
la excepción, la limpieza del temporizador y un rechazo tardío de la operación.
Esta corrección no cancela la operación ni demuestra integración con proveedores.

La observación diferida también se revisó ante un fallo de carga compartida:
si un observador se cancela y otro lo reemplaza antes del rechazo, solo el
vigente recibe el error neutral; una suscripción posterior puede reintentar la
carga. Una regresión del runtime Firebase ejercita la secuencia con Auth
simulado. No se detectó una corrección de producción necesaria para este caso
y la prueba no equivale a una carrera reproducida contra el emulador.

Revisión dirigida del mapeo de errores Firebase: la red durante la
reautenticación se traduce a `network-error`, mientras que un fallo durante
una mutación iniciada se traduce a `outcome-unknown`. Unificar ambas ramas
perdería información sobre si se llegó a invocar la mutación. La prueba
parametrizada de contraseña, correo y eliminación comprueba ahora también que
el primer fallo no inicia la mutación, que el segundo la invoca una sola vez y
que no se propagan detalles del proveedor. Se conserva el mapeo específico de
Firebase en su adaptador; la cobertura usa el SDK simulado y no demuestra el
comportamiento de red real ni de otros proveedores.
