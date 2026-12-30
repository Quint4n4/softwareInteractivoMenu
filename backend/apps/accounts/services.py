"""Casos de uso de cuentas (escrituras)."""
from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import ProtectedError
from django.utils import timezone
from django.utils.crypto import get_random_string
from django.utils.text import slugify

from rest_framework.exceptions import ValidationError

from .models import Membership, Modulo, PagoPlan, Plan, Tema, Tenant, TenantModulo
from .selectors import tenant_active_modulos, tenant_cobro_total, tenant_has_modulo, tenant_lleva_paquete

User = get_user_model()

# Caracteres legibles para contraseñas temporales (sin 0/O/1/l/I que confunden).
_PW_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghijkmnpqrstuvwxyz"

# Campos del negocio que no se cambian por un update genérico.
_TENANT_IMMUTABLE: frozenset[str] = frozenset(
    {"id", "slug", "activo", "plan", "creado", "actualizado"}
)
_TEMA_IMMUTABLE: frozenset[str] = frozenset({"id", "tenant", "tenant_id"})


def _unique_slug(base: str) -> str:
    slug, i = base, 2
    while Tenant.objects.filter(slug=slug).exists():
        slug = f"{base}-{i}"
        i += 1
    return slug


@transaction.atomic
def owner_register(
    *, username: str, email: str, password: str, nombre_negocio: str,
    slug: str | None = None,
) -> dict[str, Any]:
    """Crea de una vez: usuario dueño + negocio (tenant) + tema + membresía."""
    slug = _unique_slug(slug or slugify(nombre_negocio))
    user = User.objects.create_user(username=username, email=email, password=password)
    tenant = Tenant.objects.create(nombre=nombre_negocio, slug=slug)
    Tema.objects.create(tenant=tenant)
    Membership.objects.create(tenant=tenant, usuario=user, rol=Membership.Rol.OWNER)
    return {"user": user, "tenant": tenant}


def tenant_update(*, tenant: Tenant, **fields: Any) -> Tenant:
    """Ajustes del negocio (nombre, modo_vitrina, idiomas). El estado 'activo'
    y la identidad (slug/id) NO se tocan por aquí."""
    bad = set(fields) & _TENANT_IMMUTABLE
    if bad:
        raise ValidationError(f"No se pueden modificar los campos: {', '.join(sorted(bad))}.")
    for key, value in fields.items():
        setattr(tenant, key, value)
    tenant.full_clean(exclude=["plan"])
    tenant.save()
    return tenant


# ---------------- Plataforma (super-admin) ----------------
# Estos servicios cruzan negocios; las vistas que los usan exigen IsPlatformAdmin.
_TENANT_ADMIN_IMMUTABLE: frozenset[str] = frozenset(
    {"id", "slug", "activo", "creado", "actualizado"}
)


def tenant_suspend(*, tenant: Tenant) -> Tenant:
    """Suspende un negocio (estado explícito, NO por PATCH genérico)."""
    tenant.activo = False
    tenant.save(update_fields=["activo"])
    return tenant


def tenant_reactivate(*, tenant: Tenant) -> Tenant:
    tenant.activo = True
    tenant.save(update_fields=["activo"])
    return tenant


def _add_months(d: date, n: int) -> date:
    import calendar

    total = d.month - 1 + n
    y = d.year + total // 12
    m = total % 12 + 1
    return d.replace(year=y, month=m, day=min(d.day, calendar.monthrange(y, m)[1]))


DIAS_PRUEBA = 30
_CICLO_MESES = {"prueba": 3, "anual": 12}


def _plan_meses(tenant: Tenant) -> int:
    return _CICLO_MESES.get(tenant.plan.ciclo, 12) if tenant.plan else 12


@transaction.atomic
def tenant_register_payment(
    *, tenant: Tenant, monto: Decimal | None = None, metodo: str = PagoPlan.Metodo.TRANSFERENCIA,
    nota: str = "", usuario: Any = None,
) -> Tenant:
    """Guarda el pago, adelanta el próximo cobro según el ciclo del plan y reactiva."""
    hoy = timezone.localdate()
    base = tenant.proximo_cobro if tenant.proximo_cobro and tenant.proximo_cobro > hoy else hoy
    tenant.proximo_cobro = _add_months(base, _plan_meses(tenant))
    tenant.activo = True
    total = tenant_cobro_total(tenant=tenant) if monto is None else monto
    tarjetas = tenant.plan.tarjetas if tenant_lleva_paquete(tenant=tenant) else 0
    # Las tarjetas se cobran una vez: la renovación vuelve al precio del plan.
    tenant.en_prueba = tenant.con_tarjetas = False
    tenant.save(update_fields=["proximo_cobro", "activo", "en_prueba", "con_tarjetas"])
    PagoPlan.objects.create(
        tenant=tenant, monto=total, tarjetas=tarjetas,
        metodo=metodo, nota=nota.strip(), plan_nombre=tenant.plan.nombre if tenant.plan else "",
        cubre_hasta=tenant.proximo_cobro, registrado_por=usuario,
    )
    return tenant


def tenant_start_trial(*, tenant: Tenant, dias: int = DIAS_PRUEBA) -> Tenant:
    """Prueba gratis del plan asignado. Al terminar toca cobrar, con los mismos días de gracia."""
    if tenant.plan is None:
        raise ValidationError("Elige primero el plan que va a probar.")
    if tenant.pagos_plan.exists():
        raise ValidationError("Este negocio ya tiene pagos registrados: la prueba es solo para nuevos.")
    tenant.en_prueba = True
    tenant.activo = True
    tenant.proximo_cobro = timezone.localdate() + timedelta(days=dias)
    tenant.save(update_fields=["en_prueba", "activo", "proximo_cobro"])
    return tenant


def tenant_reset_owner_password(*, tenant: Tenant) -> str:
    """Genera una contraseña temporal para el dueño del negocio (soporte) y la devuelve."""
    membership = (
        Membership.objects.filter(tenant=tenant, rol="owner")
        .select_related("usuario")
        .first()
    )
    if membership is None:
        raise ValidationError("Este negocio no tiene dueño.")
    password = get_random_string(10, _PW_ALPHABET)
    user = membership.usuario
    user.set_password(password)
    user.save(update_fields=["password"])
    return password


# ---------------- Planes (plataforma) ----------------
def _set_plan_modulos(plan: Plan, claves: list[str]) -> None:
    plan.modulos.set(Modulo.objects.filter(clave__in=claves))


def plan_create(*, nombre: str, precio_base: Decimal, descripcion: str = "", ciclo: str = "anual", modulos: list[str] | None = None,
                tarjetas: int = 0, precio_paquete: Decimal | None = None) -> Plan:
    plan = Plan.objects.create(nombre=nombre, precio_base=precio_base, descripcion=descripcion, ciclo=ciclo,
                               tarjetas=tarjetas, precio_paquete=precio_paquete)
    _set_plan_modulos(plan, modulos or [])
    return plan


@transaction.atomic
def plan_update(*, plan: Plan, **fields: Any) -> Plan:
    """Edita el plan. Si cambian sus módulos, se aplican a los negocios que ya lo tienen."""
    claves = fields.pop("modulos", None)
    for key, value in fields.items():
        setattr(plan, key, value)
    plan.save()
    if claves is not None:
        _set_plan_modulos(plan, claves)
        for tenant in plan.tenants.select_related("plan"):
            _sync_modulos_to_plan(tenant)
    return plan


@transaction.atomic
def plan_delete(*, plan: Plan) -> None:
    """Borra el plan. Sus negocios quedan sin plan, con el menú de solo ver y sus extras."""
    tenants = list(plan.tenants.all())
    try:
        plan.delete()
    except ProtectedError:
        raise ValidationError("No se puede borrar: hay suscripciones que usan este plan.")
    for tenant in tenants:
        tenant.plan = None
        tenant.proximo_cobro = None
        tenant.en_prueba = tenant.con_tarjetas = False
        tenant.save(update_fields=["proximo_cobro", "en_prueba", "con_tarjetas"])
        _sync_modulos_to_plan(tenant)


def _tiene_menu_y_catalogo(tenant: Tenant) -> bool:
    return {Modulo.Clave.MENU, Modulo.Clave.CATALOGO} <= set(tenant_active_modulos(tenant=tenant))


def _mostrar_ambos_si_es_nuevo(tenant: Tenant, tenia_ambos: bool) -> None:
    """Al juntarse menú y catálogo se muestran los dos; si no, lo recién contratado
    quedaría oculto. Después el dueño puede elegir, y eso se respeta."""
    if not tenia_ambos and _tiene_menu_y_catalogo(tenant):
        tenant.modo_vitrina = Tenant.ModoVitrina.AMBOS
        tenant.save(update_fields=["modo_vitrina"])


def _sync_modulos_to_plan(tenant: Tenant) -> None:
    """Deja activos los módulos del plan y los extras contratados aparte; nada más."""
    tenia_ambos = _tiene_menu_y_catalogo(tenant)
    incluidos = set(tenant.plan.modulos.values_list("id", flat=True)) if tenant.plan else set()
    for m in Modulo.objects.all():
        tm, _ = TenantModulo.objects.get_or_create(
            tenant=tenant, modulo=m, defaults={"activo": False, "precio_aplicado": 0}
        )
        if m.id in incluidos:  # ya viene en el plan: deja de cobrarse aparte
            tm.activo, tm.extra, tm.precio_aplicado = True, False, 0
        else:
            tm.activo = tm.extra
        tm.save(update_fields=["activo", "extra", "precio_aplicado"])
    _mostrar_ambos_si_es_nuevo(tenant, tenia_ambos)


@transaction.atomic
def tenant_admin_update(*, tenant: Tenant, **fields: Any) -> Tenant:
    """Ajustes de plataforma de un negocio: nombre, tipo, modo y plan.
    El estado 'activo' y la identidad (slug/id) NO se tocan por aquí.
    Al cambiar el plan, sincroniza los módulos (conserva los extras) y la fecha de cobro."""
    bad = set(fields) & _TENANT_ADMIN_IMMUTABLE
    if bad:
        raise ValidationError(f"No se pueden modificar los campos: {', '.join(sorted(bad))}.")
    sync_plan = False
    if "plan_id" in fields and fields["plan_id"] == tenant.plan_id:
        fields.pop("plan_id")  # el mismo plan: no se reinicia nada
    if "plan_id" in fields:
        plan_id = fields.pop("plan_id")
        if plan_id is None:
            tenant.plan = None
        else:
            try:
                tenant.plan = Plan.objects.get(id=plan_id)
            except Plan.DoesNotExist:
                raise ValidationError("El plan indicado no existe.")
        sync_plan = True
    for key, value in fields.items():
        setattr(tenant, key, value)
    sin_paquete = tenant.plan is None or tenant.plan.precio_paquete is None
    if fields.get("con_tarjetas") and sin_paquete:
        raise ValidationError("Este plan no tiene un paquete con tarjetas. Agrégalo en Planes.")
    if sin_paquete:
        tenant.con_tarjetas = False
    if tenant.plan is None or tenant.proximo_cobro is None:
        tenant.en_prueba = False
    tenant.full_clean(exclude=["plan"])
    tenant.save()
    if sync_plan:
        _sync_modulos_to_plan(tenant)
        hoy = timezone.localdate()
        if tenant.plan is None:
            tenant.proximo_cobro = None
        elif tenant.plan.ciclo == Plan.Ciclo.PRUEBA:
            tenant.proximo_cobro = _add_months(hoy, _plan_meses(tenant))
        elif not tenant.proximo_cobro or tenant.proximo_cobro < hoy:
            tenant.proximo_cobro = hoy  # se cobra al contratar; el pago abre el año
        # Con una fecha futura se respeta el periodo ya pagado (o la prueba en curso).
        tenant.save(update_fields=["proximo_cobro"])
    return tenant


@transaction.atomic
def tenant_set_modulo(
    *, tenant: Tenant, clave: str, activo: bool, precio_aplicado: Decimal | None = None
) -> TenantModulo:
    """Contrata o quita un módulo como extra del plan. Sin precio, usa el de lista."""
    try:
        modulo = Modulo.objects.get(clave=clave)
    except Modulo.DoesNotExist:
        raise ValidationError("El módulo indicado no existe.")
    if tenant.plan and tenant.plan.modulos.filter(pk=modulo.pk).exists():
        raise ValidationError(f"«{modulo.nombre}» viene incluido en el plan {tenant.plan.nombre}. Para quitarlo, cambia el plan.")
    if activo and clave == Modulo.Clave.PEDIDOS and not tenant_has_modulo(tenant=tenant, clave=Modulo.Clave.MENU):
        raise ValidationError("Los pedidos en restaurante necesitan el Menú digital: agrégalo primero.")
    tenia_ambos = _tiene_menu_y_catalogo(tenant)
    tm, _ = TenantModulo.objects.get_or_create(
        tenant=tenant, modulo=modulo, defaults={"activo": False, "precio_aplicado": 0}
    )
    if precio_aplicado is not None:
        tm.precio_aplicado = precio_aplicado
    elif activo and not tm.extra:
        tm.precio_aplicado = modulo.precio_addon
    tm.activo = tm.extra = activo
    tm.save(update_fields=["activo", "extra", "precio_aplicado"])
    _mostrar_ambos_si_es_nuevo(tenant, tenia_ambos)
    return tm


def tema_set_logo(*, tema: Tema, logo: Any) -> Tema:
    """Sube/reemplaza el logo del negocio. Con None lo elimina."""
    if tema.logo:
        tema.logo.delete(save=False)
    tema.logo = logo
    tema.save(update_fields=["logo"])
    return tema


def tema_update(*, tema: Tema, **fields: Any) -> Tema:
    bad = set(fields) & _TEMA_IMMUTABLE
    if bad:
        raise ValidationError(f"No se pueden modificar los campos: {', '.join(sorted(bad))}.")
    for key, value in fields.items():
        setattr(tema, key, value)
    tema.full_clean(exclude=["tenant", "logo", "portada"])
    tema.save()
    return tema
