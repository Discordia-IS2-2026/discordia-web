# Lo que quedó mockeado y lo que falta del backend

El frontend nuevo usa la API real para todo lo que ya existe. Lo de esta lista
se ve en la interfaz (como en el prototipo) pero no tiene backend: avisa que
todavía no está disponible o se simula diciéndolo.

## Mockeado: necesita backend

| Funcionalidad                      | Dónde se ve                                     | Qué hace hoy                                                                                                                                    | Qué haría falta                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Expulsar miembro**               | Administración → Miembros                       | Se simula: la confirmación avisa que es una simulación y el miembro sigue en el servidor (`ModerationService.kick` devuelve `persisted: false`) | `DELETE /servers/:serverId/members/:userId` en discordia-servers. Mismo flujo que `BansService.create` sin crear el `ServerBan`: autorizar con `BanPermissionChecker.canBan`, no al owner ni a uno mismo, cancelar transferencias pendientes hacia esa persona, borrar la `Membership` y emitir `membership.revoked` con `reason: 'KICKED'`. En la web: llamar al endpoint en `services/api/moderation.ts` y sacar el aviso de `MembersTab` |
| **Adjuntar archivos**              | Botón `+` del composer                          | Avisa que no está disponible                                                                                                                    | Propósito `attachment` en discordia-media y campo de adjuntos en los mensajes de messaging                                                                                                                                                                                                                                                                                                                                                  |
| **Regalos**                        | Botón de regalo del composer                    | Avisa que no está disponible                                                                                                                    | Decisión de producto; no hay servicio                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Amigos**                         | Mensajes directos → Amigos, contador del perfil | Avisa / muestra "—"                                                                                                                             | Servicio de amistades (solicitudes, lista)                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Nuevo mensaje directo**          | `+` en Mensajes directos                        | Explica que se inicia desde el menú de un miembro                                                                                               | Búsqueda de usuarios (`GET /users?query=`) para elegir a quién escribir                                                                                                                                                                                                                                                                                                                                                                     |
| **Llamadas y videollamadas en DM** | Cabecera de la conversación                     | Avisa que no están disponibles                                                                                                                  | Salas de voz para conversaciones privadas en discordia-voice                                                                                                                                                                                                                                                                                                                                                                                |
| **Mensajes enviados (contador)**   | Perfil                                          | "—"                                                                                                                                             | Contador por usuario en messaging                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Conexiones (cuentas externas)**  | Perfil → Acerca de mí                           | "Vincular cuentas todavía no está disponible"                                                                                                   | OAuth con terceros                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Explorar comunidades**           | Brújula del rail                                | Lleva a la home (crear o unirse con invitación)                                                                                                 | Directorio público de servidores                                                                                                                                                                                                                                                                                                                                                                                                            |

## Conectado, pero con limitaciones

- **Rol principal de cada miembro** (lista de miembros y Administración → Miembros):
  se calcula con `GET /servers/:id/roles` y `GET /servers/:id/roles/:roleId/members`
  (primera página de cada rol). Con más de 50 miembros en un rol, algunos quedan como
  "Miembro". Mejor: que `GET /servers/:id/members` devuelva los roles de cada miembro.
- **Colores de los roles:** el backend no los guarda; los grupos se colorean por
  jerarquía (el más alto rojo, después indigo, verde, ámbar).
- **"N conectados"** cuenta la presencia de los miembros ya cargados (páginas de 50).
- **Fecha de alta del perfil:** sale de `created_at`; si no viene, no se muestra.

## Solo del frontend (no requiere backend)

- **Ensordecer** (auriculares del prototipo): `VoiceProvider` no lo implementa.
  Se puede hacer del lado del cliente silenciando el audio remoto de LiveKit.
- **Proteger cambios sin guardar ante el botón atrás** del navegador (orden de
  roles): requiere pasar de `BrowserRouter` a un data router para usar `useBlocker`.
  Hoy se protegen el botón de cerrar, Esc y el cambio de pestaña.

## Endpoints en uso por la interfaz nueva

Servidores, canales y categorías (lectura, orden, edición), miembros, roles y
permisos, vetos (`POST/GET /servers/:id/bans`, `DELETE /servers/:id/bans/:userId`),
reportes (`GET/POST /servers/:id/reports`, `PATCH /servers/:id/reports/:reportId`),
transferencias de propiedad (crear, cancelar, aceptar, rechazar,
`GET /ownership-transfers/me`), mensajes de canal y directos (historial, envío,
edición, borrado, reacciones, búsqueda), bloqueos de DM, read-states,
notificaciones, presencia, voz, perfil propio y público, media (avatar, ícono y
banner), 2FA e invitaciones.
