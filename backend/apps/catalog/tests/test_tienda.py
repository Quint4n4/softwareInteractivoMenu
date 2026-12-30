"""Catálogo de tienda: visibilidad, WhatsApp, fotos, existencias y borrado."""
from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import Modulo, Tenant
from apps.accounts.services import tenant_set_modulo
from apps.catalog.models import ItemFoto, Variante
from apps.catalog.tests.factories import CategoriaFactory, ColeccionFactory, ItemFactory
from apps.orders.services import pedido_create

pytestmark = pytest.mark.django_db


def _registrar(usuario="ana"):
    c = APIClient()
    r = c.post("/api/auth/register/", {
        "username": usuario, "email": f"{usuario}@x.com", "password": "clave1234",
        "nombre_negocio": f"Tienda {usuario}"}, format="json")
    c.credentials(HTTP_AUTHORIZATION="Bearer " + r.data["tokens"]["access"])
    return c, Tenant.objects.get(slug=r.data["tenant"]["slug"])


def _producto(tenant, **kwargs):
    col = ColeccionFactory(tenant=tenant, tipo="catalogo", nombre="Tienda")
    return ItemFactory(categoria=CategoriaFactory(coleccion=col), **kwargs)


def _foto():
    buf = BytesIO()
    Image.new("RGB", (2, 2)).save(buf, "PNG")
    return SimpleUploadedFile("f.png", buf.getvalue(), content_type="image/png")


def _menu(tenant):
    return APIClient().get(f"/api/public/{tenant.slug}/menu/").data


def test_activar_catalogo_lo_muestra_y_apagarlo_lo_oculta():
    _c, t = _registrar()
    _producto(t)
    for clave in ("menu", "catalogo"):
        Modulo.objects.get_or_create(clave=clave, defaults={"nombre": clave})
        tenant_set_modulo(tenant=t, clave=clave, activo=True)
    assert t.modo_vitrina == "ambos" and _menu(t)["colecciones"][0]["tipo"] == "catalogo"
    t.modo_vitrina = "menu"  # el dueño lo oculta: reactivar no lo pisa
    t.save()
    tenant_set_modulo(tenant=t, clave="catalogo", activo=True)
    assert t.modo_vitrina == "menu"
    t.modo_vitrina = "catalogo"
    t.save()
    tenant_set_modulo(tenant=t, clave="catalogo", activo=False)
    assert _menu(t)["negocio"]["modo_vitrina"] == "menu" and _menu(t)["colecciones"] == []


@pytest.mark.parametrize("entrada,esperado", [
    ("55 1234 5678", "525512345678"), ("+52 1 55 1234 5678", "5215512345678"), ("", ""),
])
def test_whatsapp_del_negocio_se_normaliza_y_es_publico(entrada, esperado):
    c, t = _registrar()
    r = c.patch("/api/auth/branding/", {"negocio": {"whatsapp": entrada, "opciones_entrega": ["punto"]}}, format="json")
    assert r.status_code == 200 and r.data["negocio"]["whatsapp"] == esperado
    assert _menu(t)["negocio"]["whatsapp"] == esperado
    assert _menu(t)["negocio"]["opciones_entrega"] == ["punto"]


def test_whatsapp_invalido_se_rechaza():
    c, _t = _registrar()
    for malo in ("123", "hola"):
        assert c.patch("/api/auth/branding/", {"negocio": {"whatsapp": malo}}, format="json").status_code == 400


def test_fotos_adicionales(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    c, t = _registrar()
    item = _producto(t)
    url = f"/api/items/{item.id}/fotos/"
    for _ in range(5):
        assert c.post(url, {"imagen": _foto()}, format="multipart").status_code == 201
    assert c.post(url, {"imagen": _foto()}, format="multipart").status_code == 400
    ajeno, _t2 = _registrar("beto")
    foto = ItemFoto.objects.filter(item=item).first()
    assert ajeno.delete(f"{url}{foto.id}/").status_code == 404
    assert c.delete(f"{url}{foto.id}/").status_code == 204
    assert len(c.get(f"/api/items/{item.id}/").data["fotos"]) == 4


def test_sin_existencias():
    _c, t = _registrar()
    item = _producto(t, stock=0)
    assert item.sin_existencias
    v = Variante.objects.create(tenant=t, item=item, nombre="Rojo", stock=2)
    assert not item.sin_existencias
    v.stock = 0
    v.save()
    assert item.sin_existencias


@pytest.mark.usefixtures("negocios_completos")
def test_borrar_producto_vendido_explica_en_vez_de_fallar():
    c, t = _registrar()
    item = _producto(t)
    pedido_create(tenant=t, nombre_cliente="Ana", items=[{"item_id": item.id, "cantidad": 1}])
    r = c.delete(f"/api/items/{item.id}/")
    assert r.status_code == 400 and "ventas" in str(r.data)
    assert c.delete(f"/api/categorias/{item.categoria_id}/").status_code == 400


def test_segunda_pagina_de_productos():
    c, t = _registrar()
    item = _producto(t)
    ItemFactory.create_batch(60, categoria=item.categoria)
    uno = c.get("/api/items/").data
    dos = c.get("/api/items/?page=2").data
    ids = {i["id"] for i in uno["results"]} | {i["id"] for i in dos["results"]}
    assert uno["count"] == len(ids) == 61
