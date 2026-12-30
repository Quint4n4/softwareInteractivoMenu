"""Lecturas del catálogo. Toda lectura por id pasa por aquí (evita IDOR)."""
from __future__ import annotations

from django.db.models import Q, QuerySet, Sum
from django.utils import timezone
from rest_framework.exceptions import NotFound

from apps.accounts.models import Tenant
from apps.accounts.selectors import modo_vitrina_efectivo

from .models import Categoria, Coleccion, Destacado, Item, Variante


# --------------------------- Colección ---------------------------
def coleccion_list(*, tenant: Tenant) -> QuerySet[Coleccion]:
    return Coleccion.all_objects.filter(tenant=tenant).order_by("orden", "id")


def coleccion_get(*, tenant: Tenant, coleccion_id: int) -> Coleccion:
    try:
        return Coleccion.all_objects.get(tenant=tenant, id=coleccion_id)
    except Coleccion.DoesNotExist:
        raise NotFound("Colección no encontrada.")


# --------------------------- Categoría ---------------------------
def categoria_list(*, tenant: Tenant) -> QuerySet[Categoria]:
    return (
        Categoria.all_objects.filter(tenant=tenant)
        .select_related("coleccion", "imagen_item")
        .order_by("orden", "id")
    )


def categoria_get(*, tenant: Tenant, categoria_id: int) -> Categoria:
    try:
        return Categoria.all_objects.get(tenant=tenant, id=categoria_id)
    except Categoria.DoesNotExist:
        raise NotFound("Categoría no encontrada.")


# ----------------------------- Item ------------------------------
def item_list(*, tenant: Tenant) -> QuerySet[Item]:
    return (
        Item.all_objects.filter(tenant=tenant)
        .select_related("categoria")
        .prefetch_related("variantes", "fotos")
        .order_by("orden", "id")
    )


def item_get(*, tenant: Tenant, item_id: int) -> Item:
    try:
        return Item.all_objects.prefetch_related("variantes", "fotos").get(
            tenant=tenant, id=item_id
        )
    except Item.DoesNotExist:
        raise NotFound("Item no encontrado.")


# ---------------------------- Portada ----------------------------
def destacado_list(*, tenant: Tenant) -> QuerySet[Destacado]:
    return Destacado.all_objects.filter(tenant=tenant).order_by("orden", "id")


# --------------------------- Variante ----------------------------
def variante_list(*, tenant: Tenant) -> QuerySet[Variante]:
    return Variante.all_objects.filter(tenant=tenant).select_related("item").order_by("id")


def variante_get(*, tenant: Tenant, variante_id: int) -> Variante:
    try:
        return Variante.all_objects.get(tenant=tenant, id=variante_id)
    except Variante.DoesNotExist:
        raise NotFound("Variante no encontrada.")


# --------------------- Vitrina pública (por slug) ----------------
def public_tenant(*, slug: str) -> Tenant | None:
    """Negocio por slug, INCLUYE suspendidos (la vista decide qué mostrar)."""
    return Tenant.objects.select_related("tema").filter(slug=slug).first()


def items_agotados_hoy(*, tenant: Tenant) -> dict[int, bool]:
    """Devuelve un dict {item_id: True} para los items del tenant que hoy alcanzaron
    su límite diario de ventas.

    Usa UNA sola query agregada (SUM de cantidad) filtrada por fecha local de hoy,
    excluyendo pedidos cancelados. Solo evalúa items con ``limite_diario`` no nulo.
    """
    from django.db.models import IntegerField, OuterRef, Subquery
    from apps.orders.models import Pedido, PedidoItem  # import local para evitar ciclo

    hoy = timezone.localdate()

    # Items del tenant que tienen límite diario configurado.
    items_con_limite = Item.all_objects.filter(
        tenant=tenant,
        limite_diario__isnull=False,
    ).values("id", "limite_diario")

    if not items_con_limite:
        return {}

    ids_con_limite = [row["id"] for row in items_con_limite]

    # Suma de cantidades vendidas hoy por item, excluyendo pedidos cancelados.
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
    vendidos: dict[int, int] = {
        row["item_id"]: row["total_vendido"] for row in vendidos_rows
    }

    agotados: dict[int, bool] = {}
    for row in items_con_limite:
        item_id = row["id"]
        limite = row["limite_diario"]
        vendido = vendidos.get(item_id, 0)
        if vendido >= limite:
            agotados[item_id] = True

    return agotados


def tipos_visibles(*, tenant: Tenant) -> list[str]:
    """Qué listas ve el cliente: las de sus módulos, según el modo elegido."""
    modo = modo_vitrina_efectivo(tenant=tenant)
    if modo == Tenant.ModoVitrina.AMBOS:
        return [Coleccion.Tipo.MENU, Coleccion.Tipo.CATALOGO]
    return [Coleccion.Tipo.CATALOGO if modo == Tenant.ModoVitrina.CATALOGO else Coleccion.Tipo.MENU]


def public_colecciones_for(*, tenant: Tenant) -> list[Coleccion]:
    """Colecciones visibles para el cliente."""
    tipos = tipos_visibles(tenant=tenant)
    return list(
        Coleccion.all_objects.filter(tenant=tenant, activo=True, tipo__in=tipos)
        .prefetch_related(
            "categorias__items__variantes", "categorias__items__fotos", "categorias__imagen_item"
        )
        .order_by("orden", "id")
    )
