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
- GET `/billing/me/wallet`: saldo/version como strings enteros.
- GET `/billing/me/wallet/movements?limit=20&cursor=...`: orden ascendente y cursor
  exclusivo del servidor; botón Cargar más, sin descargar todo el historial.

Valida respuestas, identidad de compra/paquete, estados, fechas e importes string.
Formato es-AR con BigInt, sin convertir cantidades int64 a floats. Los movimientos
se muestran como hechos de Billing: no se calculan saldos ni acreditaciones locales.
Cada consulta tiene timeout de 20 s y cancelación al salir/cambiar de cuenta.

## Checkout e idempotencia

La intención `{packageId,key,purchaseId?}` se guarda en localStorage bajo
`discordia.points.intent.v1:<actor>`, **antes** del POST. No almacena tokens MP,
datos financieros ni URLs. Refresh/remontaje/reintento mantienen la misma clave;
un ref bloquea doble clic inmediatamente. No se reintenta POST automáticamente.
El historial/cuenta se aíslan por identidad y respuestas abortadas se descartan.

En navegadores con Web Locks se serializa también la preparación/POST entre
pestañas del mismo origen. Se relee la intención persistida antes de enviar y se
descartan resultados si otra pestaña cambió la clave. Sin Web Locks, la exclusión
entre dos pestañas que crean exactamente a la vez no es atómica; Billing sigue
garantizando idempotencia **por clave**, pero admite múltiples compras por usuario.
La protección normal de doble clic/refresh/reintentos no depende de Web Locks.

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
Solo estados terminales/acreditados habilitan comprar directamente otro paquete
(también el mismo), reemplazando la clave únicamente al presionar **Comprar** y
tras releer la intención dentro de Web Locks cuando está disponible. Los errores
autoritativos `POINT_PURCHASE_EXPIRED`/`POINT_PACKAGE_NOT_FOUND` mantienen la acción
explícita para iniciar otra compra. Se conservan los
estados en revisión sin invitar a otro pago. Nunca se renueva un checkout vencido
desde el frontend. Ante almacenamiento inaccesible/corrupto se impide crear otra
intención: no borrar los datos del sitio mientras haya pagos pendientes.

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
y sus datos. La X descarta únicamente el aviso pendiente: se guarda una preferencia
en localStorage por cuenta e ID de compra, sin modificar la intención, clave ni
estado financiero. Recargar, volver a la tienda o iniciar sesión nuevamente no lo
reactiva. La operación queda accesible en **Compras pendientes**, cerrada por defecto;
las consultas al recuperar foco siguen ejecutándose. Una acreditación confirmada
puede mostrar el aviso de éxito y cada nueva compra tiene una preferencia distinta.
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
La API ya admite varias compras por cuenta, pero Web todavía guarda una única
intención activa: este ajuste no habilita nuevas intenciones mientras otra esté
pendiente ni implementa un listado global de compras (ese endpoint no existe).
La sección recupera la operación que conserva el almacenamiento actual, no compras
de otros dispositivos ni IDs que Web haya perdido. El soporte multicompras requiere
evolucionar por separado el registro de intenciones y el retorno del checkout.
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

El retorno ignora parámetros de pago/estado de la URL y recupera únicamente la
intención local de esa cuenta. Consulta Billing con GET y hace hasta ocho consultas
adicionales, separadas por 3 s, hasta un estado terminal/revisión o un error.
No consulta sin ID propio guardado y no ejecuta POST por retornar. Ofrece reintento
manual mientras falta la acreditación. `/points/return` se abre en la pestaña del
checkout; la original permanece en Discordia. No necesita `window.opener` ni confía
en mensajes de la pestaña externa. Al salir se cancela el seguimiento; foco y
visibilidad se agrupan en una actualización. Primero se consulta la compra pendiente;
si confirma acreditación, esa misma lectura dispara un solo refresco del saldo e
historial, sin un segundo refresco redundante. No hay polling permanente.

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
5. Cuando Billing acredite, comprobar nuevo saldo/movimiento. Refrescar no debe
   crear otra compra. Probar también retorno sin pagar, sin red y reintento.
6. Consultar historial de más de 20 movimientos y cambiar de cuenta: no deben
   mezclarse páginas, intención, saldo ni respuestas de la cuenta anterior.

Si el retorno ocurre en otro dispositivo/origen, se borró el almacenamiento o se
perdió la intención, la API actual no permite listar compras propias: la pantalla
solo puede refrescar wallet/ledger e indicar que no se repita un pago. Recuperación
global de compras requeriría un contrato backend adicional; no se inventó uno.
No se agregan gastos de puntos, boosts, emojis ni recompensas.
