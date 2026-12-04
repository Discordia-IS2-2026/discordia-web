# Premium con Billing local

El servicio real es el predeterminado. Web utiliza `apiClient` y los headers de
sesión de Core para consumir `/billing/*` mediante Gateway; no debe apuntar al
puerto privado 4060 ni incluir secretos Mercado Pago en variables VITE.

```dotenv
VITE_API_URL=http://localhost:3000
VITE_PREMIUM_SOURCE=api
```

Levantar el Compose local de `discordia-infra` siguiendo su README y luego
`npm run dev` aquí. Iniciar sesión y abrir Premium desde el diamante o el perfil.
El catálogo debe venir de Billing (seed mensual ARS 9999.99). Sin credenciales MP
se pueden consultar catálogo, suscripción y beneficios; las mutaciones devuelven
un error de servicio no configurado. `VITE_PREMIUM_SOURCE=mock` habilita el demo
solo en desarrollo y de forma explícita; producción siempre consume la API real.

Checkout envía solo planId y payerEmail, con una clave idempotente por intento.
Con `npm run dev` se puede configurar un comprador de prueba en `.env.local`:

```dotenv
VITE_PREMIUM_TEST_PAYER_EMAIL=test_user_2200669740152402947@testuser.com
```

Reiniciar Vite después de cambiarlo. Si falta o está vacío se usa el email de
Discordia. También se usa en el build de producción si se define al buildear: hace falta
mientras billing use cuentas de prueba de MP, que rechaza un pagador real con un vendedor
de prueba. Para cobros reales no definirla. El ownership
sigue determinado por la identidad autenticada, nunca por payerEmail.
No se activa Premium por el retorno de MP: se consultan beneficios y
suscripción. El email comprador no debe ser la cuenta vendedora del proveedor.
`BILLING_MERCADOPAGO_BACK_URL` se configura en Infra, nunca desde el formulario,
con una URL HTTPS controlada por la aplicación hacia `/premium/success`.

El checkout se abre en una nueva pestaña, reservada durante el clic y con
`window.opener` eliminado antes de navegar a Mercado Pago. Si el navegador la
bloquea no se envía el POST; si falla la creación, no hay enlace todavía o se
cambia de sesión, se cierra la pestaña sin uso. La original conserva el modal y
el intento idempotente. El retorno `/premium/success` (y las rutas pending/failure
existentes) funciona dentro de la pestaña de pago: siempre consulta Billing y
nunca habilita beneficios por parámetros de URL. No cambiar la back URL a la API
ni al webhook. Al volver a la pestaña original, foco/visibilidad disparan una sola
consulta en curso de suscripción y beneficios, con los planes ya cacheados.

El modal permite cancelar futuras renovaciones con confirmación explícita. No
acepta IDs de usuario/contrato; el backend identifica al actor por Gateway. Reusa
la misma clave ante reintentos y bloquea doble envío/cierre durante la operación.
200/CONFIRMED muestra la cancelación; 202/PENDING_VERIFICATION o REVIEW_REQUIRED
muestra espera, no éxito, y ofrece consultar el estado. Conserva períodos pagados.
Después de una respuesta se vuelven a consultar suscripción y beneficios. Los
errores permanecen visibles. Cambiar de cuenta remonta el estado Premium y descarta
respuestas de la identidad anterior; volver a primer plano refresca el snapshot.

Las pruebas de UI/API usan servicios simulados: no disparan operaciones reales.
No está implementada la propagación de beneficios hacia otros microservicios,
la compra de puntos ni boosts. La base nueva de Infra no importa los pagos del
PostgreSQL independiente de Billing; no ejecutar ambos como una única fuente de
verdad contra la misma cuenta MP. Producción requiere una integración posterior.
