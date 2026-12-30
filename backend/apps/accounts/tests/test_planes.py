"""Los tres planes, los extras, los cobros y el paso de los datos anteriores."""
from datetime import timedelta
from decimal import Decimal
from importlib import import_module

import pytest
from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.accounts.models import Modulo, PagoPlan, Plan, Tenant, TenantModulo
from apps.accounts.selectors import platform_stats, tenant_active_modulos, tenant_get_any
from apps.accounts.services import (
    owner_register, plan_delete, plan_update, tenant_admin_update, tenant_set_modulo, tenant_suspend,
)
from apps.catalog.tests.factories import CategoriaFactory, ColeccionFactory, ItemFactory
from apps.orders.services import pedido_create

pytestmark = pytest.mark.django_db
HOY = timezone.localdate


@pytest.fixture(autouse=True)
def planes():
    call_command("seed_modulos")
    call_command("seed_planes")


def _negocio(plan=None, nombre="Uno"):
    t = owner_register(username=nombre, email=f"{nombre}@x.com", password="clave1234", nombre_negocio=nombre)["tenant"]
    if plan:
        tenant_admin_update(tenant=t, plan_id=Plan.objects.get(nombre=plan).id)
    return t


def _items(t):
    return {tipo: ItemFactory(categoria=CategoriaFactory(coleccion=ColeccionFactory(tenant=t, tipo=tipo, nombre=tipo)), precio="100")
            for tipo in ("menu", "catalogo")}


def _pedir(t, item):
    return pedido_create(tenant=t, nombre_cliente="Ana", items=[{"item_id": item.id, "cantidad": 1}])


def _publico(t):
    return APIClient().get(f"/api/public/{t.slug}/menu/").data


def _admin():
    c = APIClient()
    c.force_authenticate(get_user_model().objects.create_superuser("root", "root@x.com", "clave1234"))
    return c


@pytest.mark.parametrize("plan,ve,vende", [
    ("Catálogo", {"catalogo"}, {"catalogo"}),
    ("Menú digital", {"menu"}, set()),
    ("Restaurante completo", {"menu"}, {"menu"}),
    (None, {"menu"}, set()),
])
def test_cada_plan_muestra_y_vende_solo_lo_suyo(plan, ve, vende):
    t = _negocio(plan)
    items = _items(t)
    assert {c["tipo"] for c in _publico(t)["colecciones"]} == ve
    for tipo, item in items.items():
        if tipo in vende:
            assert _pedir(t, item).pk
        else:
            with pytest.raises(ValidationError):
                _pedir(t, item)


def test_los_seeds_no_reviven_planes_ni_pisan_precios():
    Plan.objects.filter(nombre="Catálogo").delete()
    Plan.objects.filter(nombre="Menú digital").update(precio_base=1500)
    call_command("seed_planes")
    assert list(Plan.objects.order_by("precio_base").values_list("nombre", "precio_base")) == [
        ("Menú digital", Decimal("1500")), ("Restaurante completo", Decimal("3990"))]


def test_editar_el_plan_llega_a_sus_negocios_y_conserva_extras():
    t = _negocio("Menú digital")
    tenant_set_modulo(tenant=t, clave="catalogo", activo=True, precio_aplicado=Decimal("500"))
    plan_update(plan=t.plan, modulos=["menu", "pedidos"])
    assert set(tenant_active_modulos(tenant=t)) == {"menu", "pedidos", "catalogo"}
    tenant_admin_update(tenant=t, plan_id=Plan.objects.get(nombre="Restaurante completo").id)
    assert set(tenant_active_modulos(tenant=t)) == {"menu", "pedidos", "promociones", "catalogo"}
    # Al pasar a un plan que ya lo trae, el extra deja de cobrarse.
    tenant_admin_update(tenant=t, plan_id=Plan.objects.get(nombre="Catálogo").id)
    tm = TenantModulo.objects.get(tenant=t, modulo__clave="catalogo")
    assert (tm.activo, tm.extra, tm.precio_aplicado) == (True, False, 0)


def test_borrar_el_plan_deja_menu_de_solo_ver():
    t = _negocio("Restaurante completo")
    plan_delete(plan=t.plan)
    t.refresh_from_db()
    assert (t.plan, t.proximo_cobro, tenant_active_modulos(tenant=t)) == (None, None, ["menu"])


def test_lo_incluido_no_se_apaga_y_pedidos_necesita_menu():
    with pytest.raises(ValidationError):
        tenant_set_modulo(tenant=_negocio("Menú digital"), clave="menu", activo=False)
    with pytest.raises(ValidationError):
        tenant_set_modulo(tenant=_negocio("Catálogo", "Dos"), clave="pedidos", activo=True)


@pytest.mark.parametrize("modulos", [[], ["promociones"], ["catalogo", "pedidos"], ["reservas"]])
def test_plan_invalido_se_rechaza(modulos):
    r = _admin().post("/api/admin/planes/", {"nombre": "X", "precio_base": "1", "modulos": modulos}, format="json")
    assert r.status_code == 400


def test_los_totales_cuentan_extras():
    t = _negocio("Menú digital")
    tenant_set_modulo(tenant=t, clave="catalogo", activo=True, precio_aplicado=Decimal("410"))
    s = platform_stats()
    assert (s["mrr"], Decimal(s["por_cobrar_mes"])) == ("200.00", 2400)
    tenant_suspend(tenant=t)
    s = platform_stats()
    assert (Decimal(s["mrr"]), Decimal(s["por_cobrar_mes"])) == (0, 0)


def test_vencido_tiene_siete_dias_y_luego_se_pausa_hasta_pagar():
    t = _negocio("Restaurante completo")
    item = _items(t)["menu"]
    c = _admin()
    url = f"/api/admin/negocios/{t.id}/"

    def vence_hace(dias):
        c.patch(url, {"proximo_cobro": str(HOY() - timedelta(days=dias))}, format="json")
        return c.get(url).data["estado_pago"], _publico(t)["disponible"]

    assert vence_hace(0) == ("por_cobrar", True)
    assert vence_hace(7) == ("vencido", True)
    assert vence_hace(8) == ("pausado", False)
    body = {"nombre_cliente": "Ana", "items": [{"item_id": item.id, "cantidad": 1}]}
    assert APIClient().post(f"/api/public/{t.slug}/pedidos/", body, format="json").status_code >= 400
    r = c.post(url + "pago/", {"metodo": "efectivo"}, format="json")
    assert r.data["estado_pago"] == "al_corriente" and _publico(t)["disponible"]


def test_registrar_pago_guarda_monto_e_historial():
    t = _negocio("Catálogo")
    c = _admin()
    url = f"/api/admin/negocios/{t.id}/pago/"
    assert c.post(url, {"monto": "-1"}, format="json").status_code == 400
    c.post(url, {"monto": "1500.50", "metodo": "transferencia", "nota": "Folio 8"}, format="json")
    c.post(url, {}, format="json")  # sin monto: lo que toca cobrar
    pagos = c.get(url).data
    assert [(p["monto"], p["nota"], p["plan_nombre"]) for p in pagos] == [("1990.00", "", "Catálogo"), ("1500.50", "Folio 8", "Catálogo")]
    t = tenant_get_any(tenant_id=t.id)
    assert t.proximo_cobro.year == HOY().year + 2
    assert Decimal(platform_stats()["cobrado_mes"]) == Decimal("3490.50")
    dueno = APIClient()
    dueno.force_authenticate(t.miembros.first().usuario)
    assert dueno.get(url).status_code == 403


def test_me_avisa_del_cobro_y_sus_modulos():
    t = _negocio("Catálogo")
    c = APIClient()
    c.force_authenticate(t.miembros.first().usuario)
    me = c.get("/api/auth/me/").data
    assert me["modulos"] == ["catalogo"] and me["tenant"]["modo_vitrina"] == "catalogo"
    assert me["cobro"]["en_linea"] is True and me["cobro"]["vencido"] is False


def test_migracion_de_los_planes_anteriores():
    PagoPlan.objects.all().delete()
    Plan.objects.all().delete()
    Modulo.objects.all().delete()
    viejos = {c: Modulo.objects.create(clave=c, nombre=c) for c in (
        "menu", "order_pay", "catalogo", "promociones", "reservas", "fidelidad", "resenas", "whatsapp", "reportes", "inventario", "sucursales")}
    planes = {}
    for nombre, precio, ciclo in (("Prueba", 0, "prueba"), ("Básico", 1990, "anual"), ("Pro", 4500, "anual"), ("Premium", 6990, "anual")):
        planes[nombre] = Plan.objects.create(nombre=nombre, precio_base=precio, ciclo=ciclo)
        planes[nombre].modulos.set(viejos.values())

    def negocio(nombre, plan, *claves):
        t = _negocio(nombre=nombre)
        Tenant.objects.filter(pk=t.pk).update(plan=plan)
        for c in claves:
            TenantModulo.objects.create(tenant=t, modulo=viejos[c], precio_aplicado=99)
        return t

    cafe = negocio("cafe", planes["Pro"], "menu", "catalogo", "order_pay", "promociones", "reservas")
    premium = negocio("premium", planes["Premium"], "menu")
    tienda = negocio("tienda", None, "catalogo", "promociones")
    sin_modulos = negocio("sinmodulos", None)
    _items(sin_modulos)

    m = import_module("apps.accounts.migrations.0009_datos_planes_reales")
    m.adelante(django_apps, None)

    assert set(Modulo.objects.values_list("clave", flat=True)) == {"menu", "pedidos", "catalogo", "promociones"}
    assert dict(Plan.objects.values_list("nombre", "precio_base")) == {
        "Menú digital": 1990, "Restaurante completo": 4500, "Catálogo": 1990}
    activos = lambda t: set(tenant_active_modulos(tenant=t))  # noqa: E731
    assert activos(cafe) == {"menu", "pedidos", "catalogo", "promociones"}
    assert TenantModulo.objects.get(tenant=cafe, modulo__clave="catalogo").extra
    premium.refresh_from_db()
    assert premium.plan.nombre == "Restaurante completo" and activos(premium) == {"menu", "pedidos", "promociones"}
    assert activos(tienda) == {"catalogo", "promociones"}
    assert activos(sin_modulos) == {"menu", "pedidos"}
    assert not TenantModulo.objects.exclude(precio_aplicado=0).exists()


def test_prueba_gratis_no_cuenta_como_ingreso_y_termina_al_pagar():
    t = _negocio("Restaurante completo")
    c = _admin()
    url = f"/api/admin/negocios/{t.id}/"
    r = c.post(url + "prueba/", {}, format="json")
    assert (r.data["estado_pago"], r.data["proximo_cobro"]) == ("prueba", str(HOY() + timedelta(days=30)))
    assert Decimal(platform_stats()["mrr"]) == 0
    # Cambiar de plan durante la prueba no la corta.
    r = c.patch(url, {"plan_id": Plan.objects.get(nombre="Menú digital").id}, format="json")
    assert r.data["estado_pago"] == "prueba"
    r = c.post(url + "pago/", {}, format="json")
    assert (r.data["estado_pago"], r.data["en_prueba"], r.data["tiene_pagos"]) == ("al_corriente", False, True)
    assert Decimal(platform_stats()["mrr"]) > 0
    assert c.post(url + "prueba/", {}, format="json").status_code == 400


def test_prueba_terminada_se_pausa_igual_y_exige_plan():
    t = _negocio("Menú digital")
    c = _admin()
    url = f"/api/admin/negocios/{t.id}/"
    c.post(url + "prueba/", {"dias": 15}, format="json")
    r = c.patch(url, {"proximo_cobro": str(HOY() - timedelta(days=8))}, format="json")
    assert r.data["estado_pago"] == "pausado" and not _publico(t)["disponible"]
    sin_plan = _negocio(nombre="Dos")
    assert c.post(f"/api/admin/negocios/{sin_plan.id}/prueba/", {}, format="json").status_code == 400


def test_paquete_con_tarjetas_se_cobra_una_vez():
    t = _negocio("Catálogo")
    tenant_set_modulo(tenant=t, clave="promociones", activo=True, precio_aplicado=Decimal("10"))
    c = _admin()
    url = f"/api/admin/negocios/{t.id}/"
    plan = f"/api/admin/planes/{t.plan_id}/"
    assert c.patch(url, {"con_tarjetas": True}, format="json").status_code == 400
    assert c.patch(plan, {"tarjetas": 5}, format="json").status_code == 400
    assert c.patch(plan, {"tarjetas": 5, "precio_paquete": "2500"}, format="json").status_code == 200
    r = c.patch(url, {"con_tarjetas": True}, format="json")
    assert Decimal(r.data["cobro_total"]) == 2510
    assert Decimal(platform_stats()["mrr"]) == Decimal("166.67")  # (1990 + 10) / 12, sin las tarjetas
    r = c.post(url + "pago/", {}, format="json")
    assert (Decimal(r.data["cobro_total"]), r.data["con_tarjetas"]) == (2000, False)
    pago = c.get(url + "pago/").data[0]
    assert (Decimal(pago["monto"]), pago["tarjetas"]) == (2510, 5)


def test_cupones_como_extra_de_un_vendedor():
    t = _negocio("Catálogo")
    assert "promociones" not in _publico(t)["modulos"]
    tenant_set_modulo(tenant=t, clave="promociones", activo=True)
    assert set(_publico(t)["modulos"]) == {"catalogo", "promociones"}


def test_lo_agotado_se_ve_pero_no_se_vende():
    t = _negocio("Restaurante completo")
    item = _items(t)["menu"]
    item.disponible = False
    item.save()
    publicado = _publico(t)["colecciones"][0]["categorias"][0]["items"]
    assert [(i["id"], i["agotado_hoy"]) for i in publicado] == [(item.id, True)]
    with pytest.raises(ValidationError):
        _pedir(t, item)
