"""Casos de uso de pedidos (escrituras)."""
from __future__ import annotations

import secrets
from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.accounts.models import Tenant
from apps.accounts.selectors import tenant_active_modulos, tenant_has_modulo
from apps.catalog.models import Coleccion, Item, Variante
from apps.catalog.selectors import tipos_visibles

from .models import Pedido, PedidoItem

# Minutos de preparación que se asumen cuando el platillo no tiene configurado
# ``tiempo_preparacion`` (fallback razonable para el cálculo de ETA).
_ETA_FALLBACK_MIN: int = 10

# Minutos adicionales por cada línea extra (más platillos distintos = más coordinación).
_ETA_EXTRA_POR_LINEA: int = 2


@dataclass(frozen=True)
class Linea:
    """Un renglón del pedido, ya validado contra el catálogo del negocio."""
    item: Item
    cantidad: int
    notas: str
    variante: Variante | None = None
    extra: Decimal = Decimal("0")
    opciones_texto: str = ""
    precio_oferta: Decimal | None = None

    def _con_extras(self, base: Decimal) -> Decimal:
        extra = self.variante.precio_extra if self.variante else Decimal("0")
        return max(base + extra, Decimal("0")) + self.extra

    @property
    def precio_normal(self) -> Decimal:
        return self._con_extras(self.item.precio)

    @property
    def precio(self) -> Decimal:
        """La oferta baja el precio del producto; tamaño y extras se cobran completos."""
        return self.precio_normal if self.precio_oferta is None else self._con_extras(self.precio_oferta)

    @property
    def etiqueta(self) -> str:
        return f"{self.item.nombre} ({self.variante.nombre})" if self.variante else self.item.nombre


def _resolver_opciones(item: Item, elegidas: dict[str, list[str]]) -> tuple[Decimal, str]:
    """Valida lo elegido contra los grupos del producto.

    Devuelve cuánto suman los extras y el texto que verá la cocina. Los precios
    salen del producto: del cliente solo se aceptan ids.
    """
    grupos = {g["id"]: g for g in item.grupos}
    if any(ids and gid not in grupos for gid, ids in elegidas.items()):
        raise ValidationError(f"Las opciones de '{item.nombre}' cambiaron. Vuelve a elegirlas.")
    extra, nombres = Decimal("0"), []
    for gid, grupo in grupos.items():
        ids = set(elegidas.get(gid, []))
        opciones = [o for o in grupo["opciones"] if o["id"] in ids]
        if len(opciones) != len(ids):
            raise ValidationError(f"Las opciones de '{item.nombre}' cambiaron. Vuelve a elegirlas.")
        if len(ids) > grupo["max"] or (grupo["obligatorio"] and len(ids) < grupo["max"]):
            cuantas = f"{'' if grupo['obligatorio'] else 'hasta '}{grupo['max']}"
            raise ValidationError(f"Elige {cuantas} en '{grupo['nombre']}' de '{item.nombre}'.")
        extra += sum((Decimal(o["precio"]) for o in opciones), Decimal("0"))
        nombres += [o["nombre"] for o in opciones]
    return extra, ", ".join(nombres)


def _generar_numero(tenant: Tenant) -> str:
    n = Pedido.all_objects.filter(tenant=tenant).count() + 1
    return f"A-{n:03d}"


def _calcular_eta(lineas: list[Linea]) -> int:
    """Calcula el ETA del pedido en minutos.

    Fórmula: max(tiempo_preparacion de cada item, usando _ETA_FALLBACK_MIN cuando null)
    + _ETA_EXTRA_POR_LINEA * (número_de_líneas - 1).

    Args:
        lineas: Renglones del pedido.

    Returns:
        ETA estimado en minutos (entero ≥ 0).
    """
    if not lineas:
        return 0
    tiempos = [
        ln.item.tiempo_preparacion if ln.item.tiempo_preparacion is not None else _ETA_FALLBACK_MIN
        for ln in lineas
    ]
    return max(tiempos) + _ETA_EXTRA_POR_LINEA * (len(lineas) - 1)


def _verificar_que_recibe_pedidos(*, tenant: Tenant, tipos: set[str]) -> None:
    """Solo se vende lo que el cliente puede ver, y del menú solo si el negocio
    tiene pedidos en restaurante (sin ese módulo, el menú es de solo ver)."""
    recibe = set(tipos_visibles(tenant=tenant))
    if "pedidos" not in tenant_active_modulos(tenant=tenant):
        recibe.discard(Coleccion.Tipo.MENU)
    if tipos - recibe:
        raise ValidationError("Este negocio no recibe pedidos de esos artículos por aquí.")


def _verificar_limites_diarios(
    *, tenant: Tenant, lineas: list[Linea]
) -> None:
    """Valida que ninguna línea supere el límite diario del platillo.

    Lanza ``ValidationError`` con un mensaje claro si se detecta que la cantidad
    solicitada, sumada a lo ya vendido hoy, excede el ``limite_diario`` del item.

    Usa UNA query agregada para todos los items con límite, evitando N+1.
    Solo se ejecuta ANTES de crear el Pedido (dentro de la transacción atómica).
    """
    # Suma por platillo: puede venir en varios renglones (una opción distinta en cada uno).
    pedidas: dict[Item, int] = defaultdict(int)
    for ln in lineas:
        if ln.item.limite_diario is not None:
            pedidas[ln.item] += ln.cantidad
    items_con_limite = list(pedidas.items())
    if not items_con_limite:
        return

    hoy = timezone.localdate()
    ids_con_limite = [it.id for it, _ in items_con_limite]

    # Una sola query: suma vendida hoy por item_id, excluyendo cancelados y sin confirmar.
    vendidos_rows = (
        PedidoItem.all_objects.filter(
            item_id__in=ids_con_limite,
            pedido__tenant=tenant,
            pedido__creado__date=hoy,
        )
        .exclude(pedido__estado__in=Pedido.NO_ES_VENTA)
        .values("item_id")
        .annotate(total_vendido=Sum("cantidad"))
    )
    vendidos: dict[int, int] = {row["item_id"]: row["total_vendido"] for row in vendidos_rows}

    for it, cantidad in items_con_limite:
        vendido_hoy = vendidos.get(it.id, 0)
        assert it.limite_diario is not None  # narrowing de tipo
        restante = it.limite_diario - vendido_hoy
        if vendido_hoy + cantidad > it.limite_diario:
            raise ValidationError(
                f"'{it.nombre}' ya casi se agota hoy (quedan {max(restante, 0)})."
            )


def _descontar_stock(*, lineas: list[Linea], solo_revisar: bool = False) -> None:
    """Baja las existencias o rechaza el pedido si no alcanzan.

    Con ``solo_revisar`` valida que alcancen, pero no las mueve.

    Cada renglón usa las existencias de su opción; si la opción no las controla,
    usa las del producto. Los artículos deben venir bloqueados (select_for_update).
    """
    por_origen: dict[tuple[str, int], tuple[Item | Variante, str, int]] = {}
    for ln in lineas:
        origen: Item | Variante = ln.item
        etiqueta = ln.item.nombre
        if ln.variante is not None and ln.variante.stock is not None:
            origen, etiqueta = ln.variante, ln.etiqueta
        if origen.stock is None:
            continue
        clave = (type(origen).__name__, origen.pk)
        previo = por_origen[clave][2] if clave in por_origen else 0
        por_origen[clave] = (origen, etiqueta, previo + ln.cantidad)

    for origen, etiqueta, cantidad in por_origen.values():
        disponibles = max(origen.stock, 0)
        if cantidad > disponibles:
            raise ValidationError(
                f"'{etiqueta}' está agotado." if disponibles == 0
                else f"Solo quedan {disponibles} de '{etiqueta}'."
            )
    if solo_revisar:
        return
    for origen, _etiqueta, cantidad in por_origen.values():
        origen.stock -= cantidad
        origen.save(update_fields=["stock", "actualizado"])


def _lineas_de(pedido: Pedido) -> list[Linea]:
    """Renglones de un pedido guardado, con artículos y opciones bloqueados."""
    renglones = list(pedido.lineas.order_by("id"))
    items = {
        it.id: it for it in Item.all_objects.select_for_update()
        .filter(id__in=[r.item_id for r in renglones]).order_by("id")
    }
    variantes = {
        v.id: v for v in Variante.all_objects.select_for_update()
        .filter(id__in=[r.variante_id for r in renglones if r.variante_id]).order_by("id")
    }
    return [
        Linea(items[r.item_id], r.cantidad, r.notas, variantes.get(r.variante_id))
        for r in renglones
    ]


def _devolver_stock(*, lineas: list[Linea]) -> None:
    for ln in lineas:
        origen = ln.variante if ln.variante is not None and ln.variante.stock is not None else ln.item
        if origen.stock is not None:
            origen.stock += ln.cantidad
            origen.save(update_fields=["stock", "actualizado"])


@transaction.atomic
def pedido_create(
    *, tenant: Tenant, nombre_cliente: str, telefono: str = "", tipo: str = Pedido.Tipo.MESA,
    mesa_texto: str = "", nota: str = "", metodo_pago: str = Pedido.MetodoPago.EFECTIVO,
    propina: Decimal | None = None, items: list[dict[str, Any]],
    cupon_codigo: str = "", entrega: str = "", entrega_direccion: str = "",
    entrega_zona: str = "",
) -> Pedido:
    """Crea un pedido validando que los platillos sean del negocio y estén disponibles.

    El precio se toma del platillo actual, con la oferta que esté vigente en este
    momento (no se confía en el cliente). Si el renglón trae ``precio_visto`` y ya no
    es el que toca, el pedido no se crea: el cliente ve el nuevo y decide.
    Antes de crear el pedido verifica los límites diarios por platillo.
    Calcula y guarda el ETA estimado en ``pedido.eta_min``.

    Si ``cupon_codigo`` viene no vacío y el tenant tiene activo el módulo
    ``promociones``, valida y aplica el cupón descontando del total. Si el
    módulo no está activo, el cupón se ignora en silencio. El cupón solo cuenta
    los artículos sin oferta: los descuentos no se suman.

    Si todo es del catálogo y el negocio tiene WhatsApp, el pedido entra como
    ``por_confirmar``: el cliente aún debe enviar el mensaje. En ese caso las
    existencias se revisan ahora, pero bajan hasta que el negocio lo confirma.
    """
    if not items:
        raise ValidationError("El pedido no tiene platillos.")

    ids = [i["item_id"] for i in items]
    disponibles = {
        it.id: it for it in Item.all_objects.select_for_update(of=("self",))
        .filter(tenant=tenant, id__in=ids, disponible=True,
                categoria__activo=True, categoria__coleccion__activo=True)
        .select_related("categoria__coleccion").order_by("id")
    }
    variantes: dict[int, dict[int, Variante]] = defaultdict(dict)
    for v in Variante.all_objects.select_for_update().filter(
        tenant=tenant, item_id__in=list(disponibles)
    ).order_by("id"):
        variantes[v.item_id][v.id] = v

    from apps.promociones.selectors import ofertas_vigentes  # local import evita ciclo

    ofertas = ofertas_vigentes(tenant=tenant, items=list(disponibles.values()))
    lineas: list[Linea] = []
    subtotal = Decimal("0")
    for i in items:
        it = disponibles.get(i["item_id"])
        if it is None:
            raise ValidationError("Un artículo de tu pedido ya no está disponible. Quítalo e intenta de nuevo.")
        cantidad = int(i.get("cantidad", 1))
        if cantidad < 1:
            continue
        opciones = variantes.get(it.id, {})
        variante = opciones.get(i.get("variante_id"))
        if variante is None and (opciones or i.get("variante_id")):
            raise ValidationError(f"Elige una opción disponible de '{it.nombre}'.")
        extra, texto = _resolver_opciones(it, i.get("opciones") or {})
        oferta = ofertas.get(it.id)
        linea = Linea(
            it, cantidad, i.get("notas", ""), variante, extra, texto,
            precio_oferta=oferta.precio if oferta else None,
        )
        visto = i.get("precio_visto")
        if visto is not None and visto != linea.precio:
            raise ValidationError(
                f"El precio de '{it.nombre}' cambió: ahora es ${linea.precio:.2f}. Revisa tu pedido y confírmalo."
            )
        subtotal += linea.precio * cantidad
        lineas.append(linea)

    if not lineas:
        raise ValidationError("El pedido no tiene platillos válidos.")
    _verificar_que_recibe_pedidos(tenant=tenant, tipos={ln.item.categoria.coleccion.tipo for ln in lineas})

    # Verificar límites diarios ANTES de crear el pedido (dentro de la transacción).
    _verificar_limites_diarios(tenant=tenant, lineas=lineas)

    prop = Decimal(propina) if propina is not None else Decimal("0")
    if prop < 0:
        raise ValidationError("La propina no puede ser negativa.")

    # --- Cupón (solo si el módulo está activo) ---
    descuento = Decimal("0")
    codigo_canjeado = ""
    if cupon_codigo and tenant_has_modulo(tenant=tenant, clave="promociones"):
        from apps.promociones.services import cupon_aplicar  # local import evita ciclo

        sin_oferta = [ln for ln in lineas if ln.precio_oferta is None]
        if not sin_oferta:
            raise ValidationError("El cupón no se suma a los productos en oferta.")
        _cupon, descuento = cupon_aplicar(
            tenant=tenant,
            codigo=cupon_codigo,
            subtotal=sum((ln.precio * ln.cantidad for ln in sin_oferta), Decimal("0")),
        )
        codigo_canjeado = _cupon.codigo

    solo_catalogo = all(
        ln.item.categoria.coleccion.tipo == Coleccion.Tipo.CATALOGO for ln in lineas
    )
    por_whatsapp = solo_catalogo and bool(tenant.whatsapp)
    if entrega and entrega not in tenant.opciones_entrega:
        raise ValidationError("Este negocio no ofrece esa forma de entrega.")

    _descontar_stock(lineas=lineas, solo_revisar=por_whatsapp)

    eta = 0 if solo_catalogo else _calcular_eta(lineas)

    pedido = Pedido.objects.create(
        tenant=tenant, nombre_cliente=nombre_cliente, telefono=telefono, tipo=tipo,
        mesa_texto=mesa_texto, nota=nota, metodo_pago=metodo_pago,
        subtotal=subtotal, propina=prop, descuento=descuento,
        total=subtotal - descuento + prop,
        cupon_codigo=codigo_canjeado,
        numero=_generar_numero(tenant), token=secrets.token_urlsafe(12),
        eta_min=eta,
        canal=Pedido.Canal.WHATSAPP if por_whatsapp else Pedido.Canal.SISTEMA,
        estado=Pedido.Estado.POR_CONFIRMAR if por_whatsapp else Pedido.Estado.NUEVO,
        stock_descontado=not por_whatsapp,
        entrega=entrega, entrega_direccion=entrega_direccion.strip(),
        entrega_zona=entrega_zona.strip(),
    )
    for ln in lineas:
        PedidoItem.objects.create(
            tenant=tenant, pedido=pedido, item=ln.item, variante=ln.variante,
            variante_nombre=ln.variante.nombre if ln.variante else "",
            opciones_texto=ln.opciones_texto,
            cantidad=ln.cantidad, precio_unitario=ln.precio, notas=ln.notas,
            precio_normal=None if ln.precio_oferta is None else ln.precio_normal,
        )
    return pedido


@transaction.atomic
def pedido_set_estado(*, pedido: Pedido, estado: str) -> Pedido:
    """Cambia el estado y mantiene las existencias al día.

    Confirmar un pedido (o reabrir uno cancelado) las baja; cancelarlo las devuelve.
    """
    valid = {c[0] for c in Pedido.Estado.choices}
    if estado not in valid:
        raise ValidationError("Estado inválido.")
    # Bloquea la fila para que dos toques seguidos no muevan existencias dos veces.
    actual = Pedido.all_objects.select_for_update().get(pk=pedido.pk)
    if estado == Pedido.Estado.POR_CONFIRMAR and actual.estado != estado:
        raise ValidationError("Un pedido confirmado no puede volver a 'por confirmar'.")
    pedido.stock_descontado = actual.stock_descontado
    if estado == Pedido.Estado.CANCELADO:
        if actual.stock_descontado:
            _devolver_stock(lineas=_lineas_de(pedido))
            pedido.stock_descontado = False
    elif (
        estado not in Pedido.NO_ES_VENTA
        and actual.estado in Pedido.NO_ES_VENTA
        and not actual.stock_descontado
    ):
        _descontar_stock(lineas=_lineas_de(pedido))
        pedido.stock_descontado = True
    pedido.estado = estado
    pedido.save(update_fields=["estado", "stock_descontado", "actualizado"])
    return pedido
