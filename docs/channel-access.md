# Acceso efectivo a canales en Web/Core

## Contrato público

`GET /servers/:serverId/channels` conserva su array de canales y campos de
navegación. Servers devuelve únicamente canales con VIEW_CHANNEL efectivo para
el actor autenticado y agrega `effectivePermissions: string[]`. Owner y
ADMINISTRATOR están resueltos por Servers; el cliente no calcula roles, jerarquía
ni overrides. La respuesta y la petición usan no-store.

Core expone `VisibleChannel` para este listado. `Channel.effectivePermissions`
es opcional porque POST/PATCH no devuelven ese campo derivado. El adaptador
conserva todos los permisos string (incluidos permisos futuros), normaliza
duplicados y trata un campo ausente/malformado como vacío para envío. Un array
inválido o canales de otro servidor producen error, no un snapshot vacío.

## Snapshot y navegación

AppShell mantiene el único snapshot de navegación por identidad/servidor. No hay
una caché de permisos paralela. La carga inicial no abre historial ni sockets
hasta obtener un snapshot válido y encontrar el canal solicitado. Una URL ausente
redirige al inicio del servidor. Un canal que desaparece después de refrescar se
retira inmediatamente junto con su historial, socket y selección de no leídos.

Una falla transitoria conserva el snapshot, el canal y el borrador y muestra error;
no equivale a una lista vacía. El envío y los reintentos quedan bloqueados hasta
recuperar la consulta. Una denegación explícita 403/404 del servidor sí retira el
contenido privado y vuelve a una ruta segura; la suspensión conserva su flujo
existente. Las categorías y el orden persistido de canales se mantienen.

## Compositor y defensa reactiva

Para TEXT, el compositor y los reintentos requieren SEND_MESSAGES en el canal
actual y una consulta de acceso sin errores ni refrescos pendientes. Ante ausencia
del permiso se muestra «No tenés permiso para enviar mensajes en este canal».
Botón, Enter, formulario y el hook inmediatamente antes de la llamada HTTP aplican
el mismo bloqueo. Deshabilitar conserva el contenido del editor.

Un 403 posterior de Messaging bloquea publicación aunque el snapshot anterior
permitiera enviar. El contenido vuelve al borrador sin fila técnica de entrega;
también se conserva texto escrito durante la petición. Un 403 de historial
bloquea lectura, retira el canal y solicita un listado actualizado.

La revisión es un contador **local de solicitudes**, no una versión backend de
permisos. Un 403 fuerza una petición nueva y aborta/invalida lecturas anteriores.
Solo una respuesta vigente de esa lectura o una posterior puede liberar el
bloqueo, y únicamente si vuelve a incluir SEND_MESSAGES. Respuestas tardías,
incluso si ignoran AbortSignal, no restauran permisos. No hay reenvío automático.

VOICE conserva su comportamiento de conexión y compositor no editable. DM no usa
estos permisos ni estas comprobaciones de publicación.

## Actualización

- Cambio de servidor/identidad: nuevo scope, sin datos reutilizados de otro actor.
- Foco/visibilidad: el refresco de canales/categorías existente, con solicitudes
  simultáneas coalescidas; no polling.
- Operaciones locales de roles, asignaciones, orden, defaults y overrides:
  invalidación en proceso desde Core, aislada por actor/servidor, tras confirmar
  la mutación. No es un evento distribuido ni una nueva arquitectura realtime.
- General, creación, eliminación y movimiento de canales: recarga del listado
  confirmado, sin inventar permisos a partir de POST/PATCH.
- 403 de Messaging: refresco forzado posterior a la denegación.
- La comprobación del canal abierto reutiliza este refresco por servidor; no
  consulta el historial de cada canal ni el endpoint interno de membresía.

## Límites

Los cambios realizados desde otra sesión se detectan al recuperar foco,
mediante los mecanismos realtime de orden ya existentes o tras un rechazo real.
No se garantiza revocación instantánea en un cliente que permanece enfocado sin
interacción: el contrato es un snapshot, no una suscripción de permisos.
Messaging sigue autorizando cada envío y Servers sigue siendo dueño del cálculo.
Mobile puede reutilizar los tipos y adaptador; no se modificaron sus pantallas.
