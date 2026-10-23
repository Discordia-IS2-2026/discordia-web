# Acceso efectivo a canales: integración parcial y contrato pendiente

## Contratos verificados

- `GET /servers/:serverId/channels` verifica pertenencia al servidor, pero hoy
  devuelve todos sus canales, sin filtrar `VIEW_CHANNEL` ni exponer permisos
  efectivos del actor.
- `GET /servers/:serverId/permissions` informa permisos base del servidor/actor.
  No incluye overrides de cada canal y no autoriza a deducir acceso efectivo.
- `GET .../channels/:channelId/permissions` es un snapshot **administrativo** de
  overrides. No es una consulta de acceso para miembros comunes.
- Servers sí calcula `allowed`, `channelType` y `permissions` en
  `GET /internal/channels/:channelId/membership?userId=...`. Es un contrato entre
  servicios y el Gateway no lo expone al navegador. Web no lo llama directamente
  ni permite elegir otro usuario para consultar autorizaciones.
- Messaging autoriza historial y handshake con `allowed` (`VIEW_CHANNEL`).
  Crear mensajes exige además `SEND_MESSAGES` y devuelve 403 al denegar.

## Implementado sin cambiar backend

- Un 403 de envío activa una restricción local de publicación, bloquea compositor
  y reintentos y devuelve el texto al borrador, conservando texto escrito mientras
  la petición estaba en curso. No se presenta como un error técnico de entrega.
- Un 403 de historial inicial, paginación, reconexión o comprobación de lectura
  elimina el contenido visible. La navegación real de ServersPage/AppShell sale
  al inicio del servidor, oculta el canal conocido en la barra lateral y evita
  reabrir esa URL durante la sesión. La selección activa de notificaciones se
  limpia al desmontar la conversación.
- Estas denegaciones conocidas están aisladas por usuario y servidor, en memoria.
  No representan un catálogo completo de canales autorizados. No se consultan
  todos los canales para construirlo ni se persisten permisos en localStorage.
- Al recuperar foco/visibilidad se verifica **solo el canal abierto**, mediante
  un historial de un elemento. No hay polling. Una falla de red bloquea envío y
  reintentos hasta recuperar esa comprobación, sin borrar el borrador. Las cargas
  iniciales de historial fallidas también bloquean el compositor.
- Una lectura exitosa nunca levanta una denegación de envío: probar VIEW_CHANNEL
  no prueba SEND_MESSAGES. No se envían mensajes de prueba ni se reintenta el
  contenido automáticamente. Para volver a comprobar escritura tras una nueva
  concesión hace falta el contrato de acceso descrito debajo; recargar/reabrir
  actualmente vuelve al flujo previo, sujeto a la autorización de Messaging.
- Los callbacks y el bloqueo de publicación de Core son opt-in para la UI de
  canales. DM no utiliza esta ruta ni estos controles. No se añadieron eventos ni
  mecanismos nuevos de invalidación de WebSockets.

## Bloqueo y cambio mínimo propuesto (no implementado)

No es posible cumplir preventivamente el filtrado completo de navegación ni
bloquear SEND_MESSAGES antes del primer rechazo con los contratos públicos
actuales, sin duplicar el algoritmo de Servers o introducir N+1. Un historial
200 tampoco proporciona el catálogo de permisos para decidirlo.

Propuesta mínima: extender `GET /servers/:serverId/channels` para que conserve su
array de canales, pero devuelva únicamente los visibles para el actor autenticado
y agregue `effectivePermissions: string[]` a cada canal. El actor debe derivarse
de la identidad verificada por Gateway, no de un userId controlado por el cliente.
El backend debe resolver roles y overrides en consultas por conjunto, no por
canal. Revisar los consumidores antes de acordar esta extensión.

Con ese contrato Web puede, en una sola lectura:

1. Filtrar TEXT/VOICE y validar URLs/selección automática antes de abrir historial.
2. Bloquear envío y reintentos por falta de SEND_MESSAGES antes de intentar enviar.
3. Refrescar al recuperar foco y tras mutaciones/invalidationes existentes de
   roles/overrides, sin inferir autorizaciones ni realizar polling agresivo.
4. Retirar el canal activo cuando desaparece del snapshot y restaurar acciones
   cuando el servidor confirme que se recuperaron permisos.

Hasta acordarlo, los canales inaccesibles todavía pueden aparecer antes de una
denegación real y una revocación exclusiva de SEND_MESSAGES se detecta con el
primer envío rechazado, no con una comprobación de lectura exitosa. No se afirma
una invalidación inmediata por eventos remotos ni una solución completa para voz.
