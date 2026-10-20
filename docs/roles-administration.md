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

No se calculan jerarquías ni facultades administrativas en la UI. El editor usa
`canEditPermissions`, `selectablePermissions` y `requiredPermissions` del backend.
Los ocho permisos actuales tienen descripciones; los desconocidos se muestran,
se conservan y bloquean el guardado para evitar borrarlos accidentalmente.
Los roles protegidos siguen disponibles en modo lectura.

El formulario general usa checkboxes: no confundirlo con overrides de canal
ALLOW/INHERIT/DENY, que todavía no se implementan aquí.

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

## Fuera de esta entrega

No hay reordenamiento, asignación, eliminación, miembros por rol ni overrides de
canal. No se agregan controles simulados para esas operaciones. Las capacidades
son orientativas: toda mutación sigue autorizándose en Servers y puede ser
rechazada si cambió la autoridad del actor. No se incorpora invalidación realtime.
