# Tienda de puntos (API real)

Acceso desde el icono de regalo **Tienda de puntos**, junto a Premium en el panel
del usuario. Rutas autenticadas `/points` y `/points/return`, dentro del AppShell.
No usa el catálogo mock de Premium, no requiere variables VITE con credenciales.

## Contratos

`src/services/api/points.ts` usa `apiClient` y `getAuthHeaders` de Core por Gateway:

- GET `/billing/point-packages`: catálogo dinámico habilitado; no se fijan cuatro
  tarjetas ni precios en el código. Puede estar vacío o cambiar administrativamente.
- POST `/billing/me/point-purchases`, `{packageId}`, `Idempotency-Key`.
- GET `/billing/me/point-purchases/:purchaseId`: compra de la cuenta autenticada.
- GET `/billing/me/point-purchases?limit=100&cursor=...`: listado propio por lotes,
  orden descendente por fecha/ID. Incluye el snapshot, enlace vigente y clave
  original de cada intención. El adaptador admite el filtro opcional `status`;
  la recuperación usa todos los estados para detectar también acreditaciones tardías.
- GET `/billing/me/wallet`: saldo/version como strings enteros.
- GET `/billing/me/wallet/movements?limit=20&cursor=...`: orden ascendente y cursor
  exclusivo del servidor; botón Cargar más, sin descargar todo el historial.

Valida respuestas, identidad de compra/paquete, estados, fechas e importes string.
Formato es-AR con BigInt, sin convertir cantidades int64 a floats. Los movimientos
se muestran como hechos de Billing: no se calculan saldos ni acreditaciones locales.
Cada consulta tiene timeout de 20 s y cancelación al salir/cambiar de cuenta.

## Checkout e idempotencia

Cada intención `{packageId,key,purchaseId?}` se persiste antes del POST en una
entrada independiente `discordia.points.intents.v2:<actor>:<key>`. Se migra la
intención v1 con la misma clave e ID; solo después de persistirla se retira v1.
No se guardan tokens, URLs ni estados financieros. No hay un índice mutable compartido
que pueda sobrescribir compras creadas simultáneamente desde pestañas distintas.

**Comprar** inicia una intención nueva, aunque existan otras pendientes. **Retomar
pago** recupera exclusivamente la operación elegida, con su clave original.
Un ref evita doble clic antes del primer await; mientras hay un POST local se
bloquean otras creaciones. Web Locks serializa POSTs de la misma intención entre
pestañas si está disponible. Billing garantiza idempotencia por usuario y clave.
Dos compras explícitas en pestañas distintas son operaciones independientes.

Recargar, recuperar foco y recibir eventos storage nunca hace POST. Las intenciones
sin ID tras un timeout siguen guardadas: solo Retomar pago reenvía la misma clave.
Los eventos storage incorporan operaciones nuevas incluso durante un barrido activo.
Una compra nueva no invalida respuestas de otra; las respuestas de sesiones
abortadas se descartan. Las compras se aíslan por usuario.

Solo abre URLs HTTPS del checkout de Mercado Pago Argentina en
`/checkout/v1/redirect?order_id=...`, sin credenciales, puerto ni fragmento. Navega
en una nueva pestaña reservada durante el clic, antes del POST, y sin `window.opener`.
Si el navegador bloquea la apertura no se crea una compra; se informa cómo reintentar.
La pestaña vacía se cierra ante errores, respuestas sin enlace o cambio de cuenta.
Discordia conserva la intención y su clave. No se aceptan URLs arbitrarias.

Una intención incierta no se elimina ni se cambia silenciosamente de paquete.
Para continuar una compra con ID se puede consultar mediante GET. Con enlace
vigente confirmado por Billing, **Continuar en Mercado Pago** abre directamente ese
checkout en una pestaña segura: no hace POST ni crea una operación o clave nueva.
Revalida localmente identidad, estado, vencimiento y URL antes de abrir, incluyendo
que otra pestaña no haya reemplazado la intención. Si se necesita recuperar un
checkout en preparación o incierto, Retomar pago repite POST con la misma clave.
Una compra pendiente o en revisión no impide iniciar otra intención, ni siquiera
del mismo paquete. Eso no resuelve ni reemplaza la anterior: sigue recuperándose
internamente, aunque no tenga aviso visible. No se ofrece retomar un checkout vencido ni uno en revisión.
Ante almacenamiento inaccesible/corrupto se bloquea crear nuevas intenciones;
no borrar los datos del sitio mientras haya pagos pendientes.

## Presentación del catálogo e historial

La tienda se centra dentro del área de contenido de AppShell, sin compensar
manualmente el ancho de las barras laterales. El historial es un acordeón cerrado
por defecto, activable con teclado. Conserva su expansión durante los refrescos;
el encabezado no se desplaza y el cuerpo usa altura natural hasta 400 px. La
consulta inicial sigue pidiendo 20 movimientos y **Cargar más** utiliza el cursor
de Billing, sin descargar todo el historial al abrir el acordeón.

El saldo conserva sus datos durante el refresco y el icono Actualizar indica la
consulta sin agregar bloques de carga. Los paquetes se ordenan por importe menor
a mayor; los extras se calculan con enteros contra la tarifa del paquete más
económico válido de la misma moneda, sin modificar importes ni puntos comprados.
Se muestran porcentajes enteros redondeados hacia abajo, solo si son positivos.

La compra pendiente permanece en una tarjeta desplegable amarilla con reloj,
nombre, puntos y precio del snapshot (no del catálogo actualizado). Se abre por
defecto y puede plegarse con mouse o teclado; los refrescos conservan su expansión
y sus datos. Se muestra como máximo un pendiente, exclusivamente de la **última
intención entre todas las compras**, no la última que aún siga pendiente. Si se
acredita, vence, termina o se descarta, no se recupera un aviso de una anterior.
No hay acordeón Compras pendientes ni acumulación de avisos históricos o vencidos.
Las operaciones, claves y consultas al recuperar foco se conservan internamente.

La X guarda una preferencia en localStorage por cuenta, compra y tipo de aviso:
el pendiente conserva `discordia.points.dismissed-pending.v1:<actor>:<purchaseId>`;
el éxito usa `discordia.points.notices.v1:<actor>:dismissed-success:<purchaseId>`.
Recargar, volver a la tienda o iniciar sesión no reactiva ninguno de esos descartes.
Descartar un pendiente permite mostrar su acreditación posterior como éxito;
descartar ese éxito evita que reaparezca. Cada nueva compra tiene sus propios avisos.
El descarte es local a ese navegador/origen; borrar sus datos elimina la preferencia.
Si no se puede guardar, se informa y el aviso no se oculta como si se hubiera persistido.
Consultar estado mantiene
su tamaño durante la consulta; Continuar en Mercado Pago solo se ofrece habilitado cuando
Billing entrega un enlace válido. Si la intención todavía no tiene un snapshot o
el checkout está en preparación/creación/resultado incierto, Retomar pago conserva
la misma clave para recuperar la operación existente. Un checkout READY sin enlace
no ofrece retomar: puede corresponder a una orden que ya está procesándose.
La actualización de catálogo/saldo/historial no cambia los botones Comprar. La
consulta de compra y la creación de checkout tienen indicadores independientes:
el icono de consulta ocupa siempre el mismo espacio y el spinner de Comprar se
superpone sin desplazar el texto. Estas acciones no usan la transformación de
pulsación que se interrumpía al deshabilitarse; conservan colores y foco accesible.
No hay botón Cancelar compra: no se cancela, reembolsa ni invalida ningún checkout.
El [plan anterior](points-cancellation-plan.md) quedó descartado como decisión de producto.
Solo se muestra un éxito, el de la acreditación nueva más reciente; cerrarlo no
destapa éxitos anteriores. Los recibos visuales `discordia.points.notices.v1:<actor>:...`
distinguen una intención iniciada localmente o antes observada sin acreditar de una
compra recuperada por primera vez ya pagada. Esta última se considera histórica
y no genera un aviso de éxito. Una acreditación tardía de cualquier compra antes
pendiente sí puede hacerlo. Estos metadatos nunca se usan como verdad financiera.
También conservan la fecha de creación para no promover una intención anterior
si falla la consulta de la última tras recargar. El vencimiento oculta el aviso
con un timer local; no cancela la compra ni hace consultas financieras.
La selección inicial espera la recuperación de compras para no mostrar una anterior
mientras llega el último snapshot. Los refrescos posteriores conservan los datos.
Los descartes se sincronizan entre pestañas. Una respuesta pendiente no degrada una acreditación
confirmada. La interfaz distingue expresamente Comprar (nuevo pago) de recuperar
uno existente. Ninguna de esas acciones acredita puntos por sí misma.
Una acreditación confirmada muestra la cantidad del snapshot de compra,
no ofrece consultas redundantes y no impide comprar nuevamente.

Los movimientos cargados se presentan por versión descendente, conservando cada
`balanceAfter` original. **Limitación del contrato:** Billing entrega páginas por
versión ascendente, empezando por las más antiguas. Invertir las filas cargadas no
permite obtener primero los últimos movimientos de toda la cuenta. La interfaz
lo aclara mientras quedan páginas; no descarga el ledger completo ni inventa un
cursor descendente. Para un historial global reciente primero se requiere una
variante de paginación descendente en Billing en una tarea independiente.

## Retorno y actualización

Configurar en Billing (no cambiado por esta entrega) la back URL de Puntos:
`https://<frontend>/points/return`. En Infra corresponde a
`BILLING_MERCADOPAGO_POINTS_BACK_URL`. La URL debe conservarse en despliegues SPA
(fallback a index.html de Cloudflare Pages/hosting existente).

Al entrar o recuperar foco se recuperan las compras propias desde Billing,
incluyendo las creadas desde otros dispositivos. Un barrido compartido agrupa
foco/storage y recorre páginas de hasta 100 compras, secuencialmente, sin polling
permanente ni consultas individuales al proveedor. Las compras incluidas en las
páginas no generan GET individuales redundantes; los IDs locales ausentes aún
pueden consultarse con el endpoint de detalle (máximo dos lecturas simultáneas).
Una ausencia o error de página no elimina intenciones locales ni preferencias.
Los intentos inciertos sin ID se vinculan por su clave original si aparecen en el
listado; si todavía no aparecen, solo Retomar pago repite el POST con esa misma
clave. No se generan POST al descubrir operaciones en el listado.

Se conservan los descartes locales por cuenta/ID y el estado de expansión. Una
lista atrasada no reemplaza un detalle o POST más reciente ni degrada una
acreditación. Las respuestas de sesiones cerradas se descartan antes de escribir
en el almacenamiento. No se persisten estados financieros ni enlaces como fuente
de verdad: se actualizan desde Billing. Las acreditaciones nuevas refrescan
saldo/historial al terminar el barrido. 429/503 establecen cooldown; los errores
del listado conservan las compras y ofrecen un reintento de consulta independiente.

El retorno ignora parámetros de pago/estado de la URL. La URL compartida no
identifica cuál de los checkouts abiertos terminó: nunca se atribuye el retorno
a la compra más reciente. Tras el barrido inicial hay hasta **ocho lecturas
adicionales en total**, separadas por 3 s, rotando entre las operaciones conocidas
no acreditadas (no ocho por compra). Termina si no hay operaciones consultables o
ante error/cooldown. No hace POST ni consulta sin ID; en ese caso Retomar pago
recupera el resultado con la clave original.

`/points/return` se abre en la pestaña del checkout; la original sigue en Discordia.
No se usa window.opener ni mensajes de la pestaña externa. Al salir se cancela
el seguimiento y foco/visibilidad se agrupan. No hay polling permanente.

Solo `PAYMENT_CONFIRMED` **y** `creditedAt` informado por Billing muestran éxito.
Tras ello se actualizan wallet e historial; no se agrega ningún movimiento ficticio.
Una consulta iniciada antes de la confirmación no impide solicitar un snapshot nuevo.
Errores de lectura conservan datos previos, marcados con error (no se muestran
como saldo cero ni se afirma éxito). Se representan pendiente, preparación,
incertidumbre, revisión, rechazo/cancelación y vencimiento; puede verificarse un
pago tardío sin ofrecer el checkout expirado.

429/503 conservan la clave y respetan Retry-After (o una espera de 5 s), con
contador y botón bloqueado temporalmente. Errores de red/timeouts indican resultado
desconocido y permiten reintentar manualmente la misma operación. Un 200/201/202
de creación no equivale a acreditación.

## Verificación manual (solo sandbox autorizado)

1. Integrar Billing/Gateway/Infra actualizados; configurar app MP de Puntos y
   webhook independiente. Habilitar Puntos y checkout; usar cuenta/credenciales de
   prueba con live mode false. No usar dinero real.
2. Abrir Web autenticado y el icono de regalo. Comprobar ofertas, ARS, saldo e
   historial obtenidos por Gateway. No hacen falta credenciales del proveedor en Web.
3. Comprar un paquete: observar un POST con una clave; abrir el checkout alojado.
4. Completar manualmente el pago sandbox y volver a `/points/return` en el mismo
   navegador/origen. Debe esperar la confirmación de Billing, no del query string.
5. Dejar dos compras pendientes, del mismo paquete o distintos: solo debe verse
   la última. Cerrar su aviso y recargar: no debe aparecer una anterior y deben
   conservarse claves, IDs y descartes. Al confirmar Billing una compra anterior,
   comprobar éxito, saldo y movimiento. Cerrar el éxito y recargar: no reaparece. Probar
   retorno sin pagar, varias pestañas, desconexión y Retomar pago tras un timeout.
6. Consultar historial de más de 20 movimientos y cambiar de cuenta: no deben
   mezclarse páginas, intención, saldo ni respuestas de la cuenta anterior.

7. Abrir la tienda en otro navegador/dispositivo autenticado con la misma cuenta,
   sin copiar localStorage: debe recuperar las compras desde Billing, conservar
   las claves originales y permitir continuar un enlace vigente sin otro POST.
   Probar error de una página y reintentar: no debe borrar intentos inciertos ni
   volver a mostrar avisos descartados en ese navegador. Los descartes no se
   sincronizan entre dispositivos, solo entre pestañas del mismo origen.

El retorno espera la recuperación inicial del listado antes de su seguimiento
acotado. Ni el listado ni los detalles consultan Mercado Pago: observan el estado
persistido por los workers y webhooks de Billing. No hay cancelaciones ni reembolsos.
No se agregan gastos de puntos, boosts, emojis ni recompensas.
