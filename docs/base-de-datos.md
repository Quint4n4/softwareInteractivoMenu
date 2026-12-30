# Base de datos de GER — Mapa completo, análisis y diagramas

> Documento generado a partir del **esquema real** de la base de datos (introspección directa
> de PostgreSQL) y del código de los modelos Django. Última revisión: 2026-07-13.

Este documento explica, para cualquier persona del equipo (aunque sea principiante):

1. **Cómo está formada** la base de datos (todas las tablas y sus relaciones).
2. **Cómo funciona** (el aislamiento multi-tenant, las reglas de negocio en los datos).
3. **Si está bien normalizada** (formas normales 1FN / 2FN / 3FN).
4. **Qué reglas de seguridad e integridad** tiene y **cuáles le faltan**.
5. **Recomendaciones** priorizadas.

---

## 1. Resumen ejecutivo

| Concepto | Valor |
|---|---|
| Motor | **PostgreSQL** (en producción/Docker). SQLite solo como fallback local. |
| Tablas de negocio | **19** (sin contar las internas de Django: `django_*`, `auth_*`). |
| Apps de Django | `accounts`, `catalog`, `orders`, `promociones`, `analytics`, `core` (abstracta). |
| Modelo de arquitectura | **Multi-tenant** (varios negocios comparten la misma base de datos). |
| Aislamiento entre negocios | Por columna **`tenant_id`** + filtrado automático en la capa de aplicación. |
| Integridad referencial | ✅ Todas las llaves foráneas (FK) y `UNIQUE` existen a nivel de base de datos. |
| Row-Level Security (RLS) | ❌ **No activado** (el aislamiento depende solo del código, no de la BD). |
| Constraints `CHECK` | ❌ **No hay** (las validaciones viven en los serializers, no en la BD). |

**Veredicto rápido de normalización:** la base está **bien normalizada (cumple 3FN en lo esencial)**.
Las pocas desviaciones son *denormalizaciones intencionales y correctas* (fotos/snapshots de precios en los
pedidos) más **2 redundancias reales** que conviene limpiar (el plan y la fecha de cobro guardados en dos
lugares). Detalle en la [sección 6](#6-análisis-de-normalización).

**Veredicto rápido de seguridad de datos:** integridad referencial y unicidad **sólidas**. El punto débil es
que el **aislamiento entre negocios vive solo en el código** (no en la base de datos). Detalle en la
[sección 7](#7-análisis-de-seguridad-e-integridad).

---

## 2. Diagrama Entidad-Relación completo

> Cada caja es una tabla. `PK` = llave primaria, `FK` = llave foránea, `UK` = parte de una clave única.
> Las líneas `||--o{` significan "uno a muchos"; `||--||` es "uno a uno".

```mermaid
erDiagram
    USER ||--o{ MEMBERSHIP : "es miembro"
    TENANT ||--o{ MEMBERSHIP : "tiene miembros"
    TENANT ||--|| TEMA : "branding"
    PLAN ||--o{ TENANT : "plan asignado"
    PLAN ||--o{ PLAN_MODULOS : ""
    MODULO ||--o{ PLAN_MODULOS : ""
    TENANT ||--o{ TENANTMODULO : "módulos activos"
    MODULO ||--o{ TENANTMODULO : ""
    TENANT ||--o{ SUSCRIPCION : "facturación"
    PLAN ||--o{ SUSCRIPCION : ""

    TENANT ||--o{ COLECCION : "menús/catálogos"
    COLECCION ||--o{ CATEGORIA : "secciones"
    CATEGORIA ||--o{ ITEM : "platillos/productos"
    ITEM ||--o{ VARIANTE : "tamaños"
    TENANT ||--o{ CODIGOQR : "QR"

    TENANT ||--o{ MESA : "mesas"
    CODIGOQR ||--o| MESA : "QR de mesa"
    TENANT ||--o{ PEDIDO : "pedidos"
    MESA ||--o{ PEDIDO : ""
    PEDIDO ||--o{ PEDIDOITEM : "líneas"
    ITEM ||--o{ PEDIDOITEM : ""
    PEDIDO ||--|| PAGO : "cobro"
    TENANT ||--o{ CUPON : "cupones"
    TENANT ||--o{ EVENTOVISTA : "métricas"
    ITEM ||--o{ EVENTOVISTA : ""

    TENANT {
        uuid id PK
        string nombre
        string slug UK
        string dominio_propio UK
        string tipo_negocio
        string modo_vitrina
        int num_mesas
        date proximo_cobro
        bool activo
        int plan_id FK
    }
    PLAN {
        int id PK
        string nombre
        decimal precio_base
        string ciclo
    }
    MODULO {
        int id PK
        string clave UK
        string nombre
        decimal precio_addon
    }
    PLAN_MODULOS {
        int id PK
        int plan_id FK
        int modulo_id FK
    }
    TENANTMODULO {
        int id PK
        int tenant_id FK
        int modulo_id FK
        bool activo
        bool extra
        decimal precio_aplicado
    }
    SUSCRIPCION {
        int id PK
        int tenant_id FK
        int plan_id FK
        string estado
        date inicia
        date proximo_cobro
    }
    MEMBERSHIP {
        int id PK
        int tenant_id FK
        int usuario_id FK
        string rol
    }
    TEMA {
        int id PK
        int tenant_id FK
        string color_primario
    }
    COLECCION {
        int id PK
        int tenant_id FK
        string tipo
        string nombre
    }
    CATEGORIA {
        int id PK
        int tenant_id FK
        int coleccion_id FK
        string nombre
        json i18n
    }
    ITEM {
        int id PK
        int tenant_id FK
        int categoria_id FK
        string nombre
        decimal precio
        bool disponible
        int tiempo_preparacion
        int limite_diario
        int stock
    }
    VARIANTE {
        int id PK
        int tenant_id FK
        int item_id FK
        string nombre
        decimal precio_extra
    }
    CODIGOQR {
        int id PK
        int tenant_id FK
        string tipo
        uuid token UK
    }
    MESA {
        int id PK
        int tenant_id FK
        string numero
        int qr_id FK
    }
    PEDIDO {
        int id PK
        int tenant_id FK
        string token
        string nombre_cliente
        int mesa_id FK
        string estado
        decimal subtotal
        decimal descuento
        string cupon_codigo
        decimal total
        int eta_min
    }
    PEDIDOITEM {
        int id PK
        int tenant_id FK
        int pedido_id FK
        int item_id FK
        int cantidad
        decimal precio_unitario
    }
    PAGO {
        int id PK
        int tenant_id FK
        int pedido_id FK
        string estado
        decimal monto
    }
    CUPON {
        int id PK
        int tenant_id FK
        string codigo
        string tipo
        decimal valor
        bool activo
        int usos
    }
    EVENTOVISTA {
        int id PK
        int tenant_id FK
        int item_id FK
        string tipo
    }
```

---

## 3. Los cuatro dominios (grupos de tablas)

La base de datos se organiza en **cuatro dominios** claros:

```mermaid
flowchart TB
    subgraph A["🏢 CUENTAS Y SUSCRIPCIONES · app accounts"]
        Tenant --- Membership
        Tenant --- Tema
        Tenant --- Plan
        Plan --- Modulo
        Tenant --- TenantModulo
        Tenant --- Suscripcion
    end
    subgraph B["📖 CATÁLOGO · app catalog"]
        Coleccion --> Categoria --> Item --> Variante
        CodigoQR
    end
    subgraph C["🧾 PEDIDOS · app orders"]
        Mesa --> Pedido --> PedidoItem
        Pedido --> Pago
    end
    subgraph D["🎟️ PROMOS + 📊 MÉTRICAS"]
        Cupon
        EventoVista
    end
    A -.el negocio dueño de todo.-> B
    A -.-> C
    A -.-> D
    B -.Item se vende en.-> C
```

1. **Cuentas y suscripciones** (`accounts`): quién es cada negocio, quién lo administra, qué plan paga y qué módulos tiene activos.
2. **Catálogo** (`catalog`): el contenido que ve el cliente — menús/catálogos, categorías, platillos/productos, variantes y códigos QR.
3. **Pedidos** (`orders`): mesas, pedidos, líneas de pedido y pagos.
4. **Promociones y métricas** (`promociones`, `analytics`): cupones, ofertas y eventos de vista del menú.

---

## 4. Detalle tabla por tabla

> Convención: **PK** llave primaria · **FK** llave foránea · **UK** parte de índice único · el resto son
> columnas normales. El campo `tenant_id` aparece en casi todas (menos `plan`, `modulo` y la tabla puente
> `plan_modulos`, que son globales de la plataforma).
>
> Todas las tablas de negocio heredan de `TenantModel`, que añade `tenant_id`, `creado` y `actualizado`.
> `Plan` y `Modulo` heredan solo de `TimeStamped` (`creado`, `actualizado`), porque son globales.

### 4.1 Dominio Cuentas y Suscripciones (`accounts`)

#### `accounts_tenant` — el negocio (14 columnas)
La tabla raíz. Cada fila es un restaurante/tienda. Su `id` es un **UUID** (no un número consecutivo), lo cual es más seguro (no se pueden adivinar los IDs de otros negocios).

| Columna | Tipo | Para qué |
|---|---|---|
| `id` | UUID **PK** | Identificador no adivinable del negocio. |
| `nombre` | texto | Nombre comercial. |
| `slug` | slug **UK** | Subdominio: `<slug>.tudominio.com`. **Único** en toda la plataforma. |
| `dominio_propio` | texto **UK** | Dominio propio opcional (ej. `menu.mirestaurante.com`). **Único**. |
| `tipo_negocio` | enum | `restaurante` / `tienda` / `otro`. |
| `modo_vitrina` | enum | `menu` / `catalogo` / `ambos`. |
| `idioma_default`, `idiomas` | texto / **JSON** | Idioma base y lista de idiomas (`["es","en"]`). |
| `num_mesas` | entero | Número de mesas (para generar un QR por mesa). |
| `proximo_cobro` | fecha | Próximo cobro. ⚠️ *También existe en `suscripcion` (ver sección 6).* |
| `activo` | booleano | Si está deshabilitado, el middleware no resuelve su vitrina. |
| `plan_id` | **FK** → `plan` | Plan asignado. `ON DELETE SET NULL` (si se borra el plan, el negocio queda sin plan pero no se borra). |

#### `accounts_tema` — branding del negocio (relación 1‑a‑1)
Un tenant tiene **exactamente un** tema (`OneToOneField`, por eso `tenant_id` es **único**). Guarda logo, portada, colores y tipografía. Así cada negocio tiene "un frontend distinto" solo cambiando configuración.

#### `accounts_membership` — usuarios ↔ negocio
Relaciona un usuario de Django (`auth_user`) con un tenant y su rol (`owner` / `staff`).
**Único (`tenant_id`, `usuario_id`)**: un usuario no puede estar dos veces en el mismo negocio. Esta tabla es la que decide **a qué negocio puede entrar cada quien** en el panel.

#### `accounts_plan` — planes de la plataforma (global)
`nombre`, `precio_base`, `ciclo` (`prueba` = 3 meses / `anual`) y un **Many-to-Many** con `Modulo` (qué módulos incluye el plan).

#### `accounts_modulo` — catálogo de módulos (global)
La lista de módulos: `menu`, `pedidos`, `catalogo`, `promociones`. `clave` es **única**. `precio_addon` = costo si se contrata suelto.

#### `accounts_plan_modulos` — tabla puente Plan↔Módulo
Generada automáticamente por el Many-to-Many. **Único (`plan_id`, `modulo_id`)**. Define qué módulos trae "de fábrica" cada plan.

#### `accounts_tenantmodulo` — módulos activos por negocio
El **feature flag + facturación** real: qué módulos tiene encendidos *este* negocio (venga del plan o contratado como extra). **Único (`tenant_id`, `modulo_id`)**. `precio_aplicado` guarda el precio que se le cobró (foto). Es la tabla que consulta `tenant_has_modulo(...)` para decidir si activar una función (ej. Cupones). `extra` marca lo contratado aparte del plan: se conserva al cambiarlo o editarlo.

#### `accounts_pagoplan` — pagos recibidos de cada negocio
`tenant_id`, `fecha`, `monto`, `metodo`, `nota`, `plan_nombre` (como se llamaba ese día), `cubre_hasta` y `registrado_por`.

#### `accounts_suscripcion` — estado de la facturación
`estado` (`prueba`/`activa`/`suspendida`/`cancelada`), `inicia`, `proximo_cobro`, `plan_id` (**`ON DELETE PROTECT`**: no se puede borrar un plan que tenga suscripciones). Pertenece a un tenant.

### 4.2 Dominio Catálogo (`catalog`)

> **Idea clave:** el menú y el catálogo **comparten la misma estructura**. Lo que cambia es el campo `tipo`.

- **`catalog_coleccion`** — un menú o un catálogo (`tipo` = `menu`/`catalogo`), con `nombre`, `activo`, `orden`.
- **`catalog_categoria`** — secciones dentro de una colección (FK → `coleccion`). Tiene `i18n` (JSON) para traducciones. Su imagen es la primera que haya de: `imagen` (subida), `imagen_item` (foto de un producto, `SET_NULL`), `ilustracion` (clave) o una según el nombre.
- **`catalog_destacado`** — producto de la portada (`item` único, `titulo`, `orden`).
- **`catalog_item`** — el platillo o producto (21 columnas, la tabla más rica). FK → `categoria`. Incluye:
  - Comerciales: `nombre`, `descripcion`, `precio`, `moneda`, `imagen`, `disponible`, `destacado`, `etiqueta`, `orden`.
  - Paquete/combo: `es_paquete`, `incluye` (JSON lista).
  - **Operación (nuevo):** `tiempo_preparacion` (min) y `limite_diario` (máx. por día, `null` = sin límite).
  - Catálogo/inventario: `sku`, `stock` (`null` = no se controla).
  - `i18n` (JSON) para traducciones.
- **`catalog_variante`** — tamaños/opciones con `precio_extra` (ej. chico/grande). FK → `item`.
- **`catalog_codigoqr`** — QR de vitrina o de mesa. `token` es un **UUID único** (no adivinable).

### 4.3 Dominio Pedidos (`orders`)

- **`orders_mesa`** — mesa física. `numero` + FK 1‑a‑1 opcional a un `CodigoQR` (**`qr_id` único**).
- **`orders_pedido`** — el pedido (20 columnas). Puntos importantes:
  - `token` (texto, **indexado**): identificador **opaco y no adivinable** para el seguimiento público del pedido. Reemplazó al `numero` en las URLs públicas para evitar que un cliente adivine pedidos ajenos.
  - Cliente: `nombre_cliente`, `telefono` (WhatsApp), `tipo` (`mesa`/`llevar`), `mesa_texto`, `mesa_id` (FK).
  - Dinero (fotos del momento): `subtotal`, `propina`, `descuento`, `cupon_codigo`, `total`.
  - `estado` (`nuevo`→`en_proceso`→`listo`→`entregado`/`cancelado`), `metodo_pago` (`efectivo`/`tarjeta`), `eta_min` (tiempo estimado calculado al crear).
- **`orders_pedidoitem`** — cada renglón del pedido. FK → `pedido` (CASCADE) y FK → `item` (**`PROTECT`**: no se puede borrar un platillo que ya está en pedidos). Guarda `cantidad` y `precio_unitario` (**foto del precio** al momento de pedir).
- **`orders_pago`** — cobro asociado 1‑a‑1 al pedido (**`pedido_id` único**). `pasarela`, `referencia`, `estado`, `monto`.

> Nota: el docstring del modelo aún dice "FASE 2, no se expone en el MVP", pero **Pedidos ya está activo** (se crean pedidos y se aplican cupones). Conviene actualizar ese comentario.

### 4.4 Dominios Promociones y Métricas

- **`promociones_oferta`** — precio especial de un producto (FK → `item`, CASCADE): `tipo`, `valor`, `dias` (JSON), `hora_inicio`, `hora_fin`, `termina`, `activo`. Las horas son las de `accounts_tenant.zona_horaria`.
- **`promociones_cupon`** — cupón de descuento. **Único (`tenant_id`, `codigo`)**: el mismo código puede existir en negocios distintos, pero no repetido dentro del mismo. `tipo` (`porcentaje`/`monto`), `valor`, `activo`, `min_compra`, `expira`, `usos_max`, `usos` (contador que sube atómicamente al canjear).
- **`analytics_eventovista`** — evento de métrica (ej. `vista_menu`). FK opcional → `item` (`ON DELETE SET NULL`: si se borra el platillo, el evento histórico se conserva). Usa `creado` como timestamp del evento.

---

## 5. Cómo funciona el aislamiento multi-tenant (lo más importante de entender)

Todos los negocios comparten **una sola base de datos**. Lo que impide que un negocio vea los datos de otro es una combinación de **dos capas de código** (no de la base de datos). Así fluye una petición a la vitrina pública:

```mermaid
sequenceDiagram
    participant C as Cliente (navegador)
    participant M as TenantMiddleware
    participant CtX as Contexto (thread-local)
    participant Mgr as TenantManager (.objects)
    participant DB as PostgreSQL

    C->>M: GET pizzaluigi.qarta.com/menu
    M->>M: resolve_tenant("pizzaluigi.qarta.com")
    M->>CtX: set_current_tenant(Tenant "pizzaluigi")
    Note over Mgr: Item.objects.all()
    Mgr->>CtX: get_current_tenant()
    Mgr->>DB: SELECT * FROM catalog_item WHERE tenant_id = 'pizzaluigi'
    DB-->>C: solo los platillos de Pizza Luigi
    M->>CtX: clear_current_tenant() (al terminar)
```

**Las dos capas de defensa:**

1. **Vitrina pública** → el `TenantMiddleware` lee el subdominio/dominio, resuelve el `Tenant` y lo guarda en un *thread-local*. El `TenantManager` (el `.objects` de cada modelo) **añade solo `WHERE tenant_id = <actual>`** a cada consulta automáticamente.
2. **Panel del dueño** → aquí **no** se confía en el subdominio. Las vistas exigen `IsAuthenticated + HasTenantAccess` (revisan la `Membership` del usuario) y **filtran explícitamente por `request.tenant`**. El super-admin usa `all_objects` (sin filtro) a propósito.

> ⚠️ **Riesgo de diseño (importante):** si el contexto de tenant **no** está puesto, `TenantManager` **no filtra** y devuelve *todas* las filas de todos los negocios. Por eso la seguridad depende de que **cada vista** ponga el contexto o filtre por `request.tenant` a mano. Un solo `.objects` mal usado en una vista autenticada sin filtro podría exponer datos de otros negocios. La base de datos **no** tiene una red de seguridad debajo (ver sección 7, RLS).

---

## 6. Análisis de normalización

**Objetivo de normalizar:** que cada dato viva en **un solo lugar** para evitar contradicciones. Se mide en "formas normales" (1FN, 2FN, 3FN).

### ¿Cumple las formas normales?

| Forma normal | ¿Se cumple? | Comentario |
|---|:---:|---|
| **1FN** — valores atómicos, sin grupos repetidos | ✅ (con matiz) | Todas las columnas escalares son atómicas. **Matiz:** hay columnas **JSON** (`idiomas`, `incluye`, `i18n`) que guardan listas/objetos. Técnicamente rompen la 1FN estricta, pero es una **denormalización aceptada** para traducciones y configuración (no son datos que se consulten relacionalmente). ✔️ OK. |
| **2FN** — sin dependencias parciales de una parte de la clave | ✅ | Todas las tablas usan una **llave primaria artificial** (`id`). No hay claves compuestas de las que dependan columnas parcialmente. Se cumple de forma trivial. |
| **3FN** — sin dependencias transitivas (columnas que dependen de otra columna no-clave) | ⚠️ Mayormente sí | Cumple en casi todo. Las excepciones son de dos tipos: *denormalización intencional buena* y *redundancia real a corregir* (abajo). |

### 6.1 Denormalizaciones **intencionales y correctas** (déjalas así ✅)

Estas "rompen" la 3FN a propósito, y está **bien** que lo hagan, porque son **fotos históricas**: el precio de un platillo puede cambiar mañana, pero el pedido de ayer debe conservar el precio de ayer.

- `orders_pedidoitem.precio_unitario` — foto del precio cobrado al momento de pedir. `precio_normal` guarda lo que costaba sin la oferta (`NULL` = sin oferta).
- `orders_pedido.subtotal`, `descuento`, `total` — el `total` es un valor **calculado** (`subtotal − descuento + propina`) que se guarda. Se almacena para tener el importe histórico exacto y no recalcularlo.
- `orders_pedido.cupon_codigo` — se guarda el **código** del cupón (texto), no una FK al `Cupon`. Así el ticket histórico sobrevive aunque luego se borre el cupón.
- `accounts_tenantmodulo.precio_aplicado` — foto del precio que se cobró por el módulo.

> Regla general: en tablas de **transacciones/tickets** (pedidos, pagos) las fotos de precio son una **buena práctica**, no un error.

### 6.2 Redundancias **reales** a corregir (deuda técnica)

Aquí el **mismo dato vive en dos tablas** y podrían contradecirse:

1. **El plan del negocio está en dos lugares:** `accounts_tenant.plan_id` **y** `accounts_suscripcion.plan_id`. ¿Cuál manda si difieren? Recomendación: definir la **suscripción como la única fuente de verdad** del plan y derivar el del tenant desde ahí (o eliminar `tenant.plan_id`).
2. **La fecha de próximo cobro está duplicada:** `accounts_tenant.proximo_cobro` **y** `accounts_suscripcion.proximo_cobro`. Misma recomendación: dejarla solo en `suscripcion`.

### 6.3 Redundancias menores (aceptables, pero anótalas)

- `orders_pedido.mesa_texto` (texto) coexiste con `mesa_id` (FK). El texto es útil para pedidos "para llevar" sin mesa asignada; se puede dejar, pero documentado.

**Conclusión de normalización:** la base está **bien normalizada (nivel 3FN en la práctica)**. Las fotos de precio son correctas; solo hay que resolver las **2 duplicaciones** de la sección 6.2 para evitar inconsistencias en facturación.

---

## 7. Análisis de seguridad e integridad

Aquí "seguridad" tiene dos caras: **integridad** (que los datos no queden rotos/huérfanos) y **aislamiento** (que un negocio no vea a otro).

### 7.1 Lo que la base **sí** protege ✅

| Regla | Estado | Detalle |
|---|:---:|---|
| **Integridad referencial** (FK) | ✅ | Las **28 llaves foráneas** están definidas a nivel de PostgreSQL. No pueden quedar filas huérfanas. |
| **Reglas de borrado** (`on_delete`) | ✅ | Bien pensadas: `PROTECT` en `Item`↔`PedidoItem` y `Plan`↔`Suscripcion` (no borras algo en uso); `SET NULL` en históricos (`analytics`, `tenant.plan`); `CASCADE` en dependientes (categorías, líneas de pedido). |
| **Unicidad** (`UNIQUE`) | ✅ | Cobertura correcta: `slug`, `dominio_propio`, `qr.token`, y **uniques por tenant** (`cupon(tenant,codigo)`, `membership(tenant,usuario)`, `tenantmodulo(tenant,modulo)`). |
| **IDs no adivinables** donde importa | ✅ | `Tenant.id` = UUID, `CodigoQR.token` = UUID, `Pedido.token` opaco e indexado para el seguimiento público. |
| **Aislamiento por tenant** (código) | ✅ | `tenant_id` presente en todas las tablas de negocio + `TenantManager` + chequeo de `Membership` en el panel. |

### 7.2 Lo que **falta** o es un riesgo ⚠️

| Riesgo | Severidad | Explicación y recomendación |
|---|:---:|---|
| **Sin Row-Level Security (RLS)** en PostgreSQL | 🔴 Alta | El aislamiento entre negocios vive **solo en el código**. Si una vista usa `.objects` sin contexto de tenant, o alguien hace una consulta cruda, **la BD devuelve filas de todos los negocios**. Tus otros proyectos (Maily, POS) ya usan RLS con `SET LOCAL`. **Recomendación:** activar RLS por `tenant_id` como *defensa en profundidad* (segunda red de seguridad debajo del código). |
| **Sin constraints `CHECK`** | 🟡 Media | Reglas como "precio ≥ 0", "porcentaje ≤ 100", "cantidad > 0" solo se validan en los **serializers**. Una escritura por el admin de Django, un script o una migración podría meter datos inválidos. **Recomendación:** añadir `CHECK` a nivel BD para los invariantes de dinero y cantidades. |
| **Duplicación plan/cobro** (sección 6.2) | 🟡 Media | Puede causar inconsistencias de facturación. Elegir una única fuente de verdad. |
| **Índices de rendimiento** | 🟢 Baja | Existen los índices automáticos de PK/FK/UNIQUE y `Pedido.token`. A futuro, para paneles con muchos datos, convendrán índices compuestos como `(tenant_id, estado)` en `pedido` o `(tenant_id, disponible, orden)` en `item`. |
| **`on_delete` se ejecuta en la app, no en la BD** | 🟢 Baja | PostgreSQL reporta `NO ACTION` porque Django hace el borrado en cascada en Python. Un `DELETE` por SQL directo se saltaría esa lógica. Con RLS + `CHECK` este riesgo baja aún más. |

### 7.3 Checklist de seguridad de datos

- [x] Llaves foráneas en todas las relaciones
- [x] Constraints `UNIQUE` (globales y por tenant)
- [x] `on_delete` correcto (PROTECT / CASCADE / SET NULL según el caso)
- [x] IDs no adivinables (UUID / token opaco) donde hay exposición pública
- [x] Columna `tenant_id` en todas las tablas de negocio
- [ ] **Row-Level Security (RLS) por `tenant_id`** ← *pendiente, recomendado*
- [ ] **Constraints `CHECK`** para dinero y cantidades ← *pendiente*
- [ ] **Resolver duplicación** de `plan`/`proximo_cobro` ← *pendiente*

---

## 8. Recomendaciones priorizadas

| # | Acción | Impacto | Esfuerzo |
|---|---|---|---|
| 1 | **Activar RLS** por `tenant_id` en las tablas de negocio (patrón `SET LOCAL` que ya usas en Maily/POS). | 🔴 Alto (blindaje real del aislamiento) | Medio |
| 2 | **Resolver la duplicación** `tenant.plan` vs `suscripcion.plan` y `proximo_cobro` (elegir fuente de verdad). | 🟡 Medio (evita errores de cobro) | Bajo |
| 3 | Añadir **`CHECK`** de base de datos: `precio ≥ 0`, `valor` de cupón `%` ≤ 100, `cantidad > 0`, `descuento ≤ subtotal`. | 🟡 Medio (datos siempre válidos) | Bajo |
| 4 | Añadir **índices compuestos** para paneles (`pedido(tenant_id, estado)`, `item(tenant_id, disponible, orden)`). | 🟢 Bajo (rendimiento a escala) | Bajo |
| 5 | Actualizar el **comentario "FASE 2"** del modelo `orders` (ya está en uso). | 🟢 Cosmético | Trivial |

---

## 9. Cómo se regeneró esta información

Para volver a verificar el esquema real en cualquier momento:

```bash
# Listar tablas
docker exec agencysoftware-db-1 psql -U vitrina -d vitrina -c "\dt"

# Ver una tabla a detalle (columnas, tipos, índices, FKs)
docker exec agencysoftware-db-1 psql -U vitrina -d vitrina -c "\d+ orders_pedido"

# Comprobar si hay RLS activado
docker exec agencysoftware-db-1 psql -U vitrina -d vitrina -c \
  "SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname='public' AND rowsecurity;"
```

Los diagramas de este documento usan **Mermaid**, que GitHub y la mayoría de editores Markdown renderizan
automáticamente. Si tu visor no los muestra, pega el bloque en <https://mermaid.live>.

## Campos de tienda

- `accounts.Tenant`: `whatsapp` (dígitos con lada), `opciones_entrega` (lista).
- `catalog.Variante.stock`: existencias de la opción; vacío = usa las del producto. `catalog.ItemFoto`: fotos adicionales.
- `orders.Pedido`: `canal`, `entrega`, `entrega_direccion`, `entrega_zona`, `stock_descontado` y el estado `por_confirmar`.
- `orders.PedidoItem`: `variante` (se vacía si se borra) y `variante_nombre` (se conserva).
- `catalog.Categoria.imagen`: imagen de la categoría; vacía = ilustración. `catalog.Item.grupos` (JSON): preguntas con opciones y precio extra; formato en [api.md](api.md#grupos-de-opciones).
- `orders.PedidoItem.opciones_texto`: lo elegido en esos grupos, conservado aunque el producto cambie.
