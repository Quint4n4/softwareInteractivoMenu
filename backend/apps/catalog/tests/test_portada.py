"""Portada: destacados e imagen de cada categoría."""
from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from apps.catalog.models import Destacado, Item
from apps.catalog.tests.factories import CategoriaFactory, ItemFactory
from apps.promociones.tests.test_apis import _auth_client, _crear_usuario_owner

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("negocios_completos")]


@pytest.fixture(autouse=True)
def _media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


def _foto(nombre="f.png"):
    buf = BytesIO()
    Image.new("RGB", (4, 4), "red").save(buf, "PNG")
    return SimpleUploadedFile(nombre, buf.getvalue(), content_type="image/png")


def _publico(tenant):
    return APIClient().get(f"/api/public/{tenant.slug}/menu/").data


# ----------------------------- Destacados -----------------------------
def test_destacados_se_reemplazan_en_orden_y_llegan_al_publico():
    a = ItemFactory()
    b = ItemFactory(categoria=a.categoria)
    c = _auth_client(_crear_usuario_owner(a.tenant))
    lista = [{"item_id": b.id, "titulo": "nuevo"}, {"item_id": a.id, "titulo": "mes"}]
    r = c.put("/api/destacados/", {"destacados": lista}, format="json")
    assert r.status_code == 200 and r.data == lista
    assert c.get("/api/destacados/").data == lista
    assert _publico(a.tenant)["destacados"] == lista
    # Invertir el orden y cambiar el título en un solo guardado.
    lista = [{"item_id": a.id, "titulo": "recomendado"}, {"item_id": b.id, "titulo": "nuevo"}]
    assert c.put("/api/destacados/", {"destacados": lista}, format="json").data == lista
    assert c.put("/api/destacados/", {"destacados": []}, format="json").data == []


def test_destacados_no_aceptan_productos_ajenos_ni_repetidos():
    propio, ajeno = ItemFactory(), ItemFactory()
    Destacado.objects.create(tenant=ajeno.tenant, item=ajeno)
    c = _auth_client(_crear_usuario_owner(propio.tenant))
    d = {"item_id": propio.id, "titulo": "mes"}
    assert c.put("/api/destacados/", {"destacados": [d]}, format="json").status_code == 200
    assert c.put("/api/destacados/", {"destacados": [{**d, "item_id": ajeno.id}]}, format="json").status_code == 404
    assert c.put("/api/destacados/", {"destacados": [d, d]}, format="json").status_code == 400
    assert c.put("/api/destacados/", {"destacados": [{**d, "titulo": "otro"}]}, format="json").status_code == 400
    assert Destacado.objects.count() == 2  # nada de lo rechazado cambió la portada de nadie
    assert APIClient().get("/api/destacados/").status_code == 401


def test_borrar_el_producto_lo_quita_de_la_portada():
    item = ItemFactory()
    Destacado.objects.create(tenant=item.tenant, item=item)
    item.delete()
    assert not Destacado.objects.exists()


# ------------------------- Imagen de categoría ------------------------
def test_elegir_ilustracion_foto_de_producto_subir_y_quitar():
    item = ItemFactory()
    item.imagen.save("p.png", _foto())
    cat = item.categoria
    c = _auth_client(_crear_usuario_owner(item.tenant))
    url = f"/api/categorias/{cat.id}/imagen/"
    ver = lambda: _publico(item.tenant)["colecciones"][0]["categorias"][0]  # noqa: E731

    r = c.put(url, {"ilustracion": "tacos"}, format="json")
    assert r.status_code == 200 and (r.data["ilustracion"], r.data["imagen"]) == ("tacos", None)
    assert ver()["ilustracion"] == "tacos"

    r = c.put(url, {"item_id": item.id}, format="json")
    assert (r.data["ilustracion"], r.data["imagen_item_id"], r.data["imagen"]) == ("", item.id, item.imagen.url)
    assert ver()["imagen"] == item.imagen.url

    r = c.post(url, {"imagen": _foto()}, format="multipart")
    assert "/categorias/" in r.data["imagen"] and r.data["imagen_item_id"] is None
    # Cambiar o quitar la imagen de la categoría nunca borra la foto del producto.
    c.put(url, {"item_id": item.id}, format="json")
    r = c.delete(url)
    assert (r.data["imagen"], r.data["imagen_item_id"], r.data["ilustracion"]) == (None, None, "")
    item.refresh_from_db()
    assert item.imagen.storage.exists(item.imagen.name)


def test_imagen_de_categoria_rechaza_lo_que_no_se_puede_mostrar():
    sin_foto, ajeno = ItemFactory(), ItemFactory()
    ajeno.imagen.save("p.png", _foto())
    c = _auth_client(_crear_usuario_owner(sin_foto.tenant))
    url = f"/api/categorias/{sin_foto.categoria_id}/imagen/"
    for datos, codigo in [
        ({}, 400), ({"ilustracion": "nave"}, 400), ({"item_id": sin_foto.id}, 400),
        ({"item_id": ajeno.id}, 404), ({"item_id": sin_foto.id, "ilustracion": "tacos"}, 400),
    ]:
        assert c.put(url, datos, format="json").status_code == codigo, datos
    assert c.put(f"/api/categorias/{ajeno.categoria_id}/imagen/", {"ilustracion": "tacos"}, format="json").status_code == 404


def test_si_se_borra_el_producto_la_categoria_vuelve_a_su_ilustracion():
    cat = CategoriaFactory()
    item = ItemFactory(categoria=cat)
    item.imagen.save("p.png", _foto())
    cat.imagen_item = item
    cat.save()
    Item.objects.filter(pk=item.pk).delete()
    cat.refresh_from_db()
    assert cat.imagen_url is None


def test_horario_del_negocio_se_guarda_en_marca():
    item = ItemFactory()
    c = _auth_client(_crear_usuario_owner(item.tenant))
    r = c.patch("/api/auth/branding/", {"negocio": {"zona_horaria": "America/Tijuana"}}, format="json")
    assert r.status_code == 200 and r.data["negocio"]["zona_horaria"] == "America/Tijuana"
    assert c.patch("/api/auth/branding/", {"negocio": {"zona_horaria": "Mars/Base"}}, format="json").status_code == 400
