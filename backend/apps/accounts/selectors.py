"""Lecturas de cuentas."""
from __future__ import annotations

import calendar
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.contrib.auth.models import AbstractBaseUser
from django.db.models import QuerySet, Sum
from django.utils import timezone
from rest_framework.exceptions import NotFound

from .models import Membership, Modulo, PagoPlan, Plan, Tema, Tenant, TenantModulo


def membership_for_user(*, user: AbstractBaseUser) -> Membership | None:
    return user.membresias.select_related("tenant").first()


def tema_get(*, tenant: Tenant) -> Tema:
    """El Tema se crea junto con el negocio; si faltara, se crea al vuelo."""
    tema, _ = Tema.objects.get_or_create(tenant=tenant)
    return tema


# ---------------- Plataforma (super-admin, cruza todos los negocios) ----------------
def tenant_list_all() -> QuerySet[Tenant]:
    """TODOS los negocios. Solo para el panel de plataforma (super-admin)."""
    return (
        Tenant.objects.select_related("plan")
        .prefetch_related("miembros__usuario", "modulos__modulo", "pagos_plan")
        .order_by("-creado")
    )


def tenant_get_any(*, tenant_id: UUID) -> Tenant:
    """Un negocio por id, sin filtrar por tenant del usuario (uso de plataforma)."""
    try:
        return (
            Tenant.objects.select_related("plan")
            .prefetch_related("miembros__usuario", "modulos__modulo", "pagos_plan")
            .get(id=tenant_id)
        )
    except Tenant.DoesNotExist:
        raise NotFound("Negocio no encontrado.")


def plan_list() -> QuerySet[Plan]:
    return Plan.objects.order_by("precio_base")


def plan_get(*, plan_id: int) -> Plan:
    try:
        return Plan.objects.get(id=plan_id)
    except Plan.DoesNotExist:
        raise NotFound("Plan no encontrado.")


# ---------------- Módulos (plataforma) ----------------
def modulo_list() -> QuerySet[Modulo]:
    return Modulo.objects.order_by("id")


def tenant_modulos_overview(*, tenant: Tenant) -> list[dict[str, Any]]:
    """Catálogo de módulos y cómo está cada uno en este negocio (sin N+1)."""
    asignados = {tm.modulo_id: tm for tm in TenantModulo.objects.filter(tenant=tenant)}
    del_plan = set(tenant.plan.modulos.values_list("id", flat=True)) if tenant.plan else set()
    overview: list[dict[str, Any]] = []
    for m in modulo_list():
        tm = asignados.get(m.id)
        overview.append(
            {
                "clave": m.clave,
                "nombre": m.nombre,
                "descripcion": m.descripcion,
                "precio_addon": m.precio_addon,
                "incluido": m.id in del_plan,
                "activo": bool(tm and tm.activo),
                "precio_aplicado": tm.precio_aplicado if tm else None,
            }
        )
    return overview


def tenant_active_modulos(*, tenant: Tenant) -> list[str]:
    """Claves de los módulos activos. Sin menú ni catálogo no habría página que
    mostrar, así que un negocio sin plan se queda con el menú de solo ver."""
    claves = list(
        TenantModulo.objects.filter(tenant=tenant, activo=True)
        .order_by("modulo_id").values_list("modulo__clave", flat=True)
    )
    if not {Modulo.Clave.MENU, Modulo.Clave.CATALOGO} & set(claves):
        claves.append(Modulo.Clave.MENU.value)
    return claves


def tenant_has_modulo(*, tenant: Tenant, clave: str) -> bool:
    return clave in tenant_active_modulos(tenant=tenant)


def modo_vitrina_efectivo(*, tenant: Tenant, modulos: list[str] | None = None) -> str:
    """Qué ve el cliente. El dueño solo elige cuando tiene menú Y catálogo."""
    claves = tenant_active_modulos(tenant=tenant) if modulos is None else modulos
    if Modulo.Clave.CATALOGO not in claves:
        return Tenant.ModoVitrina.MENU.value
    if Modulo.Clave.MENU not in claves:
        return Tenant.ModoVitrina.CATALOGO.value
    return tenant.modo_vitrina


def tenant_en_linea(*, slug: str) -> Tenant | None:
    """El negocio, solo si su página está en línea (ni suspendido ni pausado)."""
    tenant = Tenant.objects.filter(slug=slug).first()
    return tenant if tenant is not None and tenant.en_linea else None


# ---------------- Cobros (plataforma) ----------------
def tenant_extras_total(*, tenant: Tenant) -> Decimal:
    """Precio anual de los módulos contratados aparte (usa el prefetch)."""
    return sum((tm.precio_aplicado for tm in tenant.modulos.all() if tm.activo and tm.extra), Decimal("0"))


def tenant_anual_total(*, tenant: Tenant) -> Decimal:
    """Lo que paga cada año: plan + extras. En un plan de prueba, solo el precio del plan."""
    if tenant.plan and tenant.plan.ciclo == Plan.Ciclo.PRUEBA:
        return tenant.plan.precio_base
    return (tenant.plan.precio_base if tenant.plan else Decimal("0")) + tenant_extras_total(tenant=tenant)


def tenant_lleva_paquete(*, tenant: Tenant) -> bool:
    return bool(tenant.con_tarjetas and tenant.plan and tenant.plan.precio_paquete is not None)


def tenant_cobro_total(*, tenant: Tenant) -> Decimal:
    """Lo que toca cobrar ahora: lo del año o, si lleva tarjetas NFC, el paquete + extras."""
    if tenant_lleva_paquete(tenant=tenant):
        return tenant.plan.precio_paquete + tenant_extras_total(tenant=tenant)
    return tenant_anual_total(tenant=tenant)


def pago_list(*, tenant: Tenant) -> QuerySet[PagoPlan]:
    return PagoPlan.objects.filter(tenant=tenant)


def platform_stats() -> dict[str, Any]:
    """Métricas globales para el tablero del super-admin (cruza TODOS los negocios)."""
    from apps.orders.models import Pedido

    hoy = timezone.localdate()
    fin_mes = date(hoy.year, hoy.month, calendar.monthrange(hoy.year, hoy.month)[1])
    tenants = list(tenant_list_all())
    # Un suspendido a mano ya no se cobra; uno pausado por falta de pago, sí.
    cobrables = [t for t in tenants if t.activo]

    # Ingreso mensual equivalente: lo anual (plan + extras) entre 12.
    # Las pruebas no aportan, y las tarjetas NFC tampoco: se venden una sola vez.
    mensual = sum(
        (tenant_anual_total(tenant=t) / 12 for t in cobrables
         if not t.pausado and not t.en_prueba and not (t.plan and t.plan.ciclo == Plan.Ciclo.PRUEBA)),
        Decimal("0"),
    ).quantize(Decimal("0.01"))
    por_cobrar = sum(
        (tenant_cobro_total(tenant=t) for t in cobrables if t.proximo_cobro and t.proximo_cobro <= fin_mes),
        Decimal("0"),
    )
    cobrado = PagoPlan.objects.filter(fecha__year=hoy.year, fecha__month=hoy.month).aggregate(s=Sum("monto"))["s"]

    # Ventas de toda la plataforma (sin cancelados), cruzando tenants.
    pedidos = Pedido.all_objects.exclude(estado__in=Pedido.NO_ES_VENTA)
    meses: list[tuple[int, int]] = []
    y, m = hoy.year, hoy.month
    for _ in range(6):
        meses.insert(0, (y, m))
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)

    def total(qs: QuerySet) -> str:
        return str(qs.aggregate(s=Sum("total"))["s"] or Decimal("0"))

    en_linea = sum(1 for t in tenants if t.en_linea)
    return {
        "negocios_total": len(tenants),
        "negocios_activos": en_linea,
        "negocios_suspendidos": len(tenants) - en_linea,
        "negocios_vencidos": sum(1 for t in cobrables if t.vencido),
        "mrr": str(mensual),
        "ventas_total": total(pedidos),
        "pedidos_total": pedidos.count(),
        "ventas_por_mes": [
            {"mes": f"{mm:02d}/{yy % 100:02d}", "total": total(pedidos.filter(creado__year=yy, creado__month=mm))}
            for yy, mm in meses
        ],
        "por_cobrar_mes": str(por_cobrar),
        "cobrado_mes": str(cobrado or Decimal("0")),
    }
