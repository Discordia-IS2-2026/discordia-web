# Configuración individual de canales — editor simple de permisos

Cada canal TEXT o VOICE ofrece un menú con clic derecho, Shift+F10 / tecla
ContextMenu y el botón «Opciones de…». «Editar canal» abre General y «Editar
permisos» abre Permisos en el mismo `EditChannelModal`. El clic normal conserva
la navegación de texto o la conexión a voz. No se agregan rutas.

General reutiliza la edición de nombre, tema y categoría mediante
`PATCH /servers/:serverId/channels/:channelId`, y la confirmación de eliminación
existente mediante `DELETE` del mismo recurso. Cambiar de pestaña conserva el
borrador; cerrar con cambios requiere confirmación. Se mantiene el manejo de
errores seguro existente.

## Vista simple y contratos

`ChannelPermissionsEditor` usa un único `useChannelPermissions` de Core, con
snapshot confirmado y borradores por roleId. El hook vive en el modal, fuera de
la pestaña; cambiar de rol o pestaña conserva los borradores de ambas secciones.
La vista avanzada todavía no está disponible y podrá reutilizar el mismo estado.

- `GET /servers/:serverId/channels/:channelId/permissions`: snapshot con channelId,
  channelType, availablePermissions, version y data. Los roles se presentan en
  position DESC e ID ASC, manteniendo selección por ID.
- `PUT .../permissions/batch`: un solo request con expectedVersion y changes,
  únicamente para roles modificados. No se usan PUT/DELETE individuales.
- `availablePermissions` determina los controles TEXT/VOICE; nombres y
  descripciones reutilizan el catálogo visual existente. Radios nativos muestran
  Permitir/Heredar/Denegar con selección visible y soporte de teclado.
- Permitir agrega a allow; Denegar a deny; Heredar quita de ambos. Cada reemplazo
  envía los arrays completos y disjuntos, sin borrar otros permisos del rol.
- «Restablecer permisos del rol» es local: representa reset:true, no un PUT vacío.
  Puede deshacerse por rol o cancelarse junto con los demás cambios antes del
  único guardado. No se envía DELETE al presionar Restablecer.
- Cancelar permisos restaura el snapshot confirmado sin tocar General.
- Se bloquea el guardado si supera 50 roles modificados o 16 KiB de JSON UTF-8.
  Nunca se divide automáticamente el batch.
- Un permiso desconocido/incompatible bloquea la edición de ese rol para evitar
  su pérdida silenciosa, incluido el restablecimiento. Los demás roles siguen
  disponibles. Un rol desaparecido con borrador impide guardar; no se omite.

## Versiones, errores y sincronización

El batch usa la versión del snapshot confirmado. Solo una respuesta exitosa
reemplaza snapshot, versión y borradores. Se bloquean envíos duplicados y se
reutiliza el toast local de 4 segundos, sin alterar el layout. El progreso tiene
un espacio reservado; los errores son persistentes y no muestran detalles crudos.

409 CHANNEL_PERMISSIONS_VERSION_CONFLICT conserva el borrador y bloquea guardar.
«Consultar estado actualizado» obtiene una copia remota sin rebasar la versión ni
sobrescribir decisiones locales. «Descartar cambios y cargar estado remoto» pide
confirmación y adopta explícitamente ese estado. No hay merge automático. Otros
409 también requieren revisar el estado; 400/403/404 y errores de red conservan
los cambios. Un 403/404 bloquea mutaciones hasta una consulta exitosa.

La lectura se refresca al recuperar foco de ventana; si hay borradores actualiza
la presentación de jerarquía/nombres por separado. Una nueva versión de overrides
se trata como conflicto. Las lecturas/escrituras se acotan por cuenta/servidor/
canal y generación, se abortan al salir y descartan respuestas tardías. Abortar
una escritura no garantiza que no haya confirmado en el servidor.

No se guarda en la caché de defaults ni en la de roles: un override no cambia
esos contratos. No se implementan invalidación realtime ni actualización de
conexiones abiertas. La versión del backend no cubre cambios de jerarquía,
asignaciones o permisos base.

## Autorización separada

Owner puede editar ambas pestañas. AppShell usa canManage del GET de defaults
como señal inicial para permitir overrides a ADMINISTRATOR; no usa capacidades
de gestión de roles. General queda en lectura para administradores, sin botones
Guardar/Eliminar, creación de canales ni drag & drop. MANAGE_ROLES por sí solo
no habilita configuración de canales. El GET/batch sigue autorizando realmente
cada operación; no hay restricciones jerárquicas administrativas sobre overrides.

Guardar General no cierra el modal si existen borradores de Permisos. El borrador
de General y sus controles se conservan mientras se consulta o cancela Permisos.

El menú usa portal para evitar recortes, limita su posición al viewport, permite
flechas/Home/End y Escape, y devuelve el foco al canal o botón de origen. Se
cierra al navegar, cambiar de servidor, iniciar un drag, pulsar fuera, desplazar
la página o redimensionar. El modal se cierra al cambiar la ruta de canal o de
servidor; no se reutilizan borradores entre canales.

## Protección de navegación y límites

Cerrar/Cancelar/Escape y abrir la configuración de otro canal consultan el guard
del modal. Se interceptan clics normales en enlaces internos antes del router
para confirmar la pérdida de cambios; recarga, cierre y navegación externa usan
beforeunload. Mientras se escribe, los controles de salida normales se bloquean.

Limitación del BrowserRouter declarativo actual: Atrás/Adelante del navegador y
`navigate()` arbitrarios externos no se pueden bloquear antes del cambio usando
useBlocker sin migrar a un Data Router. Si fuerzan un cambio de identidad se
cierra el editor, se abortan requests y se ignoran respuestas antiguas, pero el
borrador no se persiste tras desmontar. Una integración posterior podrá cubrir
esas salidas con bloqueo central o borradores recuperables; no se reestructura
el router en esta etapa. No hay polling ni promesa de detección remota instantánea.
