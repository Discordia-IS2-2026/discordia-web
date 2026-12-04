# Cancelación de compras de puntos: auditoría y plan (no implementado)

> **Propuesta descartada:** no se implementará cancelación remota para resolver
> avisos molestos. Se utiliza descarte visual persistente por usuario/compra, sin
> interrumpir pagos ni reconciliaciones. Las secciones siguientes conservan la
> auditoría y propuesta histórica; no representan un compromiso de implementación.
> El soporte de múltiples intenciones en Web es un cambio independiente.

## Estado comprobado

- Billing `src/modules/points/public.controller.ts`: expone catálogo, inicio y
  consulta de compra, wallet y movimientos. No hay endpoint de cancelación.
- `src/infra/payments/point-checkout-provider.ts`: solo createOrder, getOrder y
  findOrders; no hay operación remota de cancelación.
- `src/modules/points/public.service.ts`, purchase(): devuelve PENDING_PAYMENT y
  estado del checkout, pero no el estado financiero remoto ni cancelabilidad.
  READY no significa que el pago no haya empezado. Solo entrega URL cuando el
  providerStatus almacenado es created; ese snapshot puede quedar desactualizado.
- `src/modules/points/payments.repository.ts`, apply(): registra cobros verificados,
  acredita con WalletService dentro de la transacción y conserva la referencia única
  al movimiento. Fencing y watermark protegen contra verificadores atrasados.
  Recibe notificaciones posteriores incluso cuando el seguimiento intensivo terminó.
- Que exista el valor CANCELED en el DTO no implementa una cancelación remota.

La [referencia oficial de Checkout Pro Orders API](https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-pro/cancel-order/post)
documenta POST /v1/orders/{order_id}/cancel con X-Idempotency-Key. Solo admite
órdenes created o action_required; no permite tratar processing o processed como
un checkout sin pagar. No se hizo ninguna llamada financiera para esta auditoría.

## Contrato propuesto, sujeto a implementación y aprobación

- POST /billing/me/point-purchases/:purchaseId/cancel, autenticado y con
  Idempotency-Key. El usuario proviene de la identidad de Gateway; verificar ownership.
- GET de compra y POST anterior amplían el DTO con una operación de cancelación:
  estado NOT_REQUESTED / PENDING_VERIFICATION / CONFIRMED / REJECTED / REVIEW_REQUIRED;
  además cancelability UNKNOWN / AVAILABLE / UNAVAILABLE y un motivo público acotado.
  No exponer identificadores financieros ni decidir cancelabilidad en Web.
- Respuestas 200 si confirmada/replay; 202 ante resultado incierto persistido;
  409 si está procesándose, pagada o no cancelable; 404 para compra ajena/inexistente.
  Conflicto por misma clave con otros parámetros; errores transitorios con contrato
  explícito. GET de consulta no dispara operaciones financieras.
- Habilitar nuevas compras según decisión explícita de Billing. Conservar el actual
  tratamiento de compras acreditadas y otros terminales; no liberar una intención
  porque el cliente cerró el aviso, pasó tiempo o falló una solicitud de cancelación.

## Flujo mínimo en Billing

1. Persistir intención idempotente y lease con fencing en transacción local.
   Coordinar con creación/recuperación del checkout: si aún no se despachó, impedir
   su despacho atómicamente; si pudo despacharse, recuperar primero la orden real.
2. Fuera de transacciones SQL reintentables, consultar la orden con las credenciales
   de Puntos y validar identidad, referencia, vendedor/aplicación y términos.
3. Si está pagada, usar el verificador/acreditador existente y rechazar cancelación;
   si processing, no cancelar ni liberar la compra. Si created/action_required,
   solicitar cancelación remota con clave estable de esa operación.
4. Confirmar el resultado remoto antes de marcar cancelada. Timeout o fallo al
   guardar después de éxito remoto deja trabajo durable PENDING_VERIFICATION.
   Worker consulta antes de repetir, respeta backoff, leases y límites/revisión.
5. Webhooks tardíos siguen entrando por el inbox existente. Un pago verificado
   concurrente conserva prioridad financiera: nunca omitir su acreditación por una
   cancelación local, ni borrar ledger, ni acreditar dos veces. Inconsistencias o
   pagos múltiples requieren revisión sin perder la evidencia. Una cancelación no
   es reembolso ni invalida cobros ya iniciados.
6. Una pestaña externa abierta no se puede cerrar de forma fiable: la cancelación
   debe invalidar la orden en Mercado Pago, no solo bloquear un botón en Discordia.

## Etapas y pruebas

1. Billing: migración aditiva de operaciones, repositorio/servicio, adaptador y
   reconciliación, OpenAPI/ADR. Tests PostgreSQL de duplicados, claves distintas
   concurrentes, fencing, reinicio, timeout antes/después del efecto remoto y rollback.
2. Gateway: verificar proxy autenticado, limitación distribuida de solicitudes y
   preservación de errores, sin exponer credenciales al navegador.
3. Web: incorporar DTO validado y modal de confirmación existente del design system;
   conservar clave en reintentos inciertos; refrescar al recuperar foco; no borrar
   intención hasta confirmación. No implementar ese modal antes del endpoint real.
4. Regresiones: pago gana a cancelación, cancelación gana antes del pago, webhook
   duplicado/tardío/fuera de orden, varias pestañas, procesamiento no cancelable,
   error de red con controles estables y nuevas compras solo tras decisión de Billing.

No se modificaron Billing, Gateway, compras, wallets ni ledger en esta entrega.
