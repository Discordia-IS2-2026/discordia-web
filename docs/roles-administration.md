# Administración de roles

Se abre desde **Servidor → Canales y roles**, o **Ajustes del servidor → Roles**.
Usa el mismo `ServerSettingsModal`, sin rutas globales ni otro modal de roles.
En escritorio muestra lista y editor; en pantallas pequeñas, selección y editor
son vistas sucesivas con «Volver a roles».

## Contratos

- GET `/servers/:serverId/roles/management-context`: capacidades del actor y por rol.
- POST `/servers/:serverId/roles`: solo `{ name }`, con trim y 1–100 caracteres.
- PUT `/servers/:serverId/roles/:roleId/permissions`: reemplazo completo de
  `{ permissions: [...] }`, incluyendo los permisos que se conservan.
- GET `/servers/:serverId/roles`: conserva su uso y contrato para menciones.
- PUT `/servers/:serverId/default-role`: `{ roleId: string | null }`, solo owner.
- GET `/servers/:serverId/roles/:roleId/members?limit=50&cursor=...`: asignaciones
  directas, `data`, `nextCursor` y `total`. No devuelve perfiles de Users.
- DELETE `/servers/:serverId/roles/:roleId`: 204 sin body; protege el predeterminado
  con 409 `DEFAULT_ROLE_CANNOT_BE_DELETED`.

No se calculan jerarquías ni facultades administrativas en la UI. El editor usa
`canEditPermissions`, `selectablePermissions` y `requiredPermissions` del backend.
Los ocho permisos actuales tienen descripciones; los desconocidos se muestran,
se conservan y bloquean el guardado para evitar borrarlos accidentalmente.
Los roles protegidos siguen disponibles en modo lectura.

El formulario general usa checkboxes: no confundirlo con overrides de canal
ALLOW/INHERIT/DENY, disponibles en la configuración individual del canal.

## Predeterminado, eliminación y miembros

`management-context.defaultRoleId` determina la etiqueta Predeterminado. Solo el
owner puede establecer, reemplazar directamente o quitarlo. Es opcional y afecta
únicamente ingresos nuevos; no equivale a Server.defaultPermissions. Se recarga
el contexto tras configurar y se confirma con el toast temporal existente.

La habilitación de DELETE reutiliza `canEditPermissions`, porque el backend usa
exactamente `canEditRolePermissions` también para borrar. No se reconstruyen
jerarquías ni permisos concedibles en Web. Si esa política cambia, deberá añadirse
una capacidad específica en el contrato. El predeterminado siempre queda bloqueado.

La confirmación sensible consulta una sola página (`limit=1`) para obtener total,
advierte sobre asignaciones, permisos y overrides, y no se cierra por backdrop.
Escape/cancelación restauran foco y no ejecutan DELETE; durante DELETE se bloquean.
Un conteo fallido impide confirmar hasta reintentarlo. El total es informativo.
Los errores 403/404/409 recargan el contexto, sin reintentar automáticamente el borrado.

Predeterminado y eliminación se bloquean si hay permisos u orden sin guardar.
El editor de permisos permanece montado al cambiar a Miembros para conservar el
borrador. Cambiar de rol sigue usando la confirmación existente. La pestaña de
miembros se ofrece a owner/ADMINISTRATOR/MANAGE_ROLES, incluso para roles superiores
que no pueden editar. Es solo lectura, pagina con cursor y usa useUserProfiles
para resolver nombres y avatares en lotes/cache; perfiles ausentes usan el ID.

`useRoleManagement` expone setDefaultRole/deleteRole y `useRoleMembers` encapsula
la paginación sin DOM. Un canal local de invalidación por cuenta/servidor actualiza
contextos de asignaciones, miembros por rol y permisos por canal. No es otra caché
de datos ni comunicación entre dispositivos. Al borrar, se invalida la revisión de
la caché compartida de menciones para que un GET anterior no restaure el rol.
Se recarga la jerarquía confirmada y se selecciona otro rol o el estado vacío.

Los borradores de canal no se descartan: un snapshot nuevo marca conflictos o
roles desaparecidos y bloquea su guardado hasta resolverlos explícitamente. Las
respuestas anteriores se abortan/ignoran. No se promete que abortar una petición
cancele una transacción ya recibida por el backend.

## Estado y errores

`useRoleManagement` mantiene un snapshot administrativo efímero y cancelable.
Las respuestas y mutaciones alimentan la caché existente de `useServerRoles`,
también observada por menciones; no hay una segunda caché persistente de roles.
Después de mutar se recargan capacidades y permisos del actor. Las cachés se
separan por cuenta/servidor y usan revisiones para ignorar lecturas obsoletas.
Al cambiar de servidor se desmonta el editor, se descarta su selección y se
cancelan lecturas anteriores. Una escritura en curso no se reenvía ni se supone
cancelada por abandonar la pantalla; su respuesta no altera la UI de otro servidor.

Si el POST/PUT se confirma y luego falla el GET de contexto, la escritura sigue
siendo exitosa: se informa el fallo de actualización y se reintenta solo la lectura.
Los errores 400/403/404/409 se muestran con mensajes seguros en español, sin
exponer detalles internos de Problem Details. Un 403 refresca capacidades, pero
conserva el borrador.

Cerrar, volver a General o seleccionar otro rol requiere confirmar el descarte
si hay cambios pendientes. Durante una escritura se bloquea la salida normal.
Se advierte también al cerrar/recargar la página. Los cambios de permisos remotos
detectados mientras hay un borrador bloquean el guardado hasta cancelar y revisar
la versión actual. No se agregan ETags ni versionado al contrato existente.

## Límites

Se conservan reordenamiento, asignaciones desde el menú de miembros y overrides
por canal existentes. No se agregan acciones de asignación en la pestaña Miembros,
edición de nombres ni nuevas rutas globales. Las capacidades son orientativas:
toda mutación sigue autorizándose en Servers y puede ser rechazada si cambió la
autoridad del actor. La paginación no comparte snapshot entre páginas y el total
puede variar. Cambios hechos en otras sesiones requieren recargar: no se incorpora
invalidación realtime. Mobile puede reutilizar APIs/hooks, pero debe implementar
sus pantallas y confirmaciones nativas; no se modificó ese repositorio.
