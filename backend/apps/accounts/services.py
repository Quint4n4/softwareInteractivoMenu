"""Casos de uso de cuentas (escrituras)."""
from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import ProtectedError
from django.utils.crypto import get_random_string
from django.utils.text import slugify

from rest_framework.exceptions import ValidationError

from .models import Membership, Modulo, Plan, Tema, Tenant, TenantModulo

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


_CICLO_MESES = {"prueba": 3, "anual": 12}


def _plan_meses(tenant: Tenant) -> int:
    return _CICLO_MESES.get(tenant.plan.ciclo, 12) if tenant.plan else 1


def tenant_register_payment(*, tenant: Tenant) -> Tenant:
    """Registra un pago: adelanta el próximo cobro según el ciclo del plan y reactiva."""
    hoy = date.today()
    base = tenant.proximo_cobro if tenant.proximo_cobro and tenant.proximo_cobro > hoy else hoy
    tenant.proximo_cobro = _add_months(base, _plan_meses(tenant))
    tenant.activo = True
    tenant.save(update_fields=["proximo_cobro", "activo"])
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


def plan_create(*, nombre: str, precio_base: Decimal, descripcion: str = "", ciclo: str = "anual", modulos: list[str] | None = None) -> Plan:
    plan = Plan.objects.create(nombre=nombre, precio_base=precio_base, descripcion=descripcion, ciclo=ciclo)
    _set_plan_modulos(plan, modulos or [])
    return plan


def plan_update(*, plan: Plan, **fields: Any) -> Plan:
    claves = fields.pop("modulos", None)
    for key, value in fields.items():
        setattr(plan, key, value)
    plan.save()
    if claves is not None:
        _set_plan_modulos(plan, claves)
    return plan


def plan_delete(*, plan: Plan) -> None:
    try:
        plan.delete()
    except ProtectedError:
        raise ValidationError("No se puede borrar: hay suscripciones que usan este plan.")


def _ajustar_modo_vitrina(tenant: Tenant) -> None:
    """Mantiene lo que ve el cliente en línea con el módulo Catálogo.

    Al activarlo, un negocio en "solo menú" pasa a mostrar ambos (si no, la tienda
    quedaría oculta). Al desactivarlo, vuelve a "solo menú".
    """
    activo = TenantModulo.objects.filter(
        tenant=tenant, modulo__clave=Modulo.Clave.CATALOGO, activo=True
    ).exists()
    if activo and tenant.modo_vitrina == Tenant.ModoVitrina.MENU:
        tenant.modo_vitrina = Tenant.ModoVitrina.AMBOS
    elif not activo and tenant.modo_vitrina != Tenant.ModoVitrina.MENU:
        tenant.modo_vitrina = Tenant.ModoVitrina.MENU
    else:
        return
    tenant.save(update_fields=["modo_vitrina"])


def _sync_modulos_to_plan(tenant: Tenant) -> None:
    """Activa EXACTAMENTE los módulos del plan asignado (desactiva los que no incluye)."""
    clave_catalogo = Modulo.Clave.CATALOGO
    tenia_catalogo = TenantModulo.objects.filter(
        tenant=tenant, modulo__clave=clave_catalogo, activo=True
    ).exists()
    incluidos = set(tenant.plan.modulos.values_list("id", flat=True)) if tenant.plan else set()
    for m in Modulo.objects.all():
        tm, _ = TenantModulo.objects.get_or_create(
            tenant=tenant, modulo=m, defaults={"activo": False, "precio_aplicado": 0}
        )
        activo = m.id in incluidos
        if tm.activo != activo:
            tm.activo = activo
            if activo:
                tm.precio_aplicado = m.precio_addon
            tm.save(update_fields=["activo", "precio_aplicado"])
    tiene_catalogo = TenantModulo.objects.filter(
        tenant=tenant, modulo__clave=clave_catalogo, activo=True
    ).exists()
    if tenia_catalogo != tiene_catalogo:  # respeta lo que el dueño ya eligió
        _ajustar_modo_vitrina(tenant)


def tenant_admin_update(*, tenant: Tenant, **fields: Any) -> Tenant:
    """Ajustes de plataforma de un negocio: nombre, tipo, modo y plan.
    El estado 'activo' y la identidad (slug/id) NO se tocan por aquí.
    Al cambiar el plan, sincroniza los módulos del negocio con los del plan."""
    bad = set(fields) & _TENANT_ADMIN_IMMUTABLE
    if bad:
        raise ValidationError(f"No se pueden modificar los campos: {', '.join(sorted(bad))}.")
    sync_plan = False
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
    tenant.full_clean(exclude=["plan"])
    tenant.save()
    if sync_plan:
        _sync_modulos_to_plan(tenant)
        # Asignar un plan inicia su periodo: fija el próximo cobro a hoy + ciclo.
        tenant.proximo_cobro = _add_months(date.today(), _plan_meses(tenant)) if tenant.plan else None
        tenant.save(update_fields=["proximo_cobro"])
    return tenant


def tenant_set_modulo(
    *, tenant: Tenant, clave: str, activo: bool, precio_aplicado: Decimal | None = None
) -> TenantModulo:
    """Activa/desactiva un módulo (add-on) para un negocio. Crea el TenantModulo
    si no existía. Al activar por primera vez sin precio, usa el precio del módulo."""
    try:
        modulo = Modulo.objects.get(clave=clave)
    except Modulo.DoesNotExist:
        raise ValidationError("El módulo indicado no existe.")
    estaba_activo = TenantModulo.objects.filter(
        tenant=tenant, modulo=modulo, activo=True
    ).exists()
    tenant_modulo, created = TenantModulo.objects.get_or_create(
        tenant=tenant,
        modulo=modulo,
        defaults={
            "activo": activo,
            "precio_aplicado": precio_aplicado if precio_aplicado is not None else modulo.precio_addon,
        },
    )
    if not created:
        tenant_modulo.activo = activo
        if precio_aplicado is not None:
            tenant_modulo.precio_aplicado = precio_aplicado
        tenant_modulo.save(update_fields=["activo", "precio_aplicado"])
    if clave == Modulo.Clave.CATALOGO and estaba_activo != activo:
        _ajustar_modo_vitrina(tenant)
    return tenant_modulo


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
