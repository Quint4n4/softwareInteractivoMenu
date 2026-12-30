"""Grupos de opciones de un producto e imagen de la categoría."""
from decimal import Decimal
from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.accounts.models import Membership
from apps.accounts.tests.factories import UserFactory
from apps.catalog.tests.factories import CategoriaFactory, ItemFactory
from apps.orders.serializers import PedidoOutput
from apps.orders.services import pedido_create

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("negocios_completos")]

GRUPOS = [
    {"id": "pic", "nombre": "¿Qué tan picante?", "obligatorio": True, "max": 1, "opciones": [
        {"id": "sua", "nombre": "Suave", "precio": "0.00"},
        {"id": "muy", "nombre": "Muy picante", "precio": "0.00"}]},
    {"id": "ext", "nombre": "Extras", "obligatorio": False, "max": 2, "opciones": [
        {"id": "pol", "nombre": "Pollo", "precio": "25.00"},
        {"id": "agu", "nombre": "Aguacate", "precio": "20.50"},
        {"id": "que", "nombre": "Queso", "precio": "15.00"}]},
]


def _pedir(item, opciones, cantidad=1):
    return pedido_create(tenant=item.tenant, nombre_cliente="Ana", items=[
        {"item_id": item.id, "cantidad": cantidad, "opciones": opciones}])


def _dueno(tenant):
    client = APIClient()
    user = UserFactory()
    Membership.objects.create(tenant=tenant, usuario=user)
    client.force_authenticate(user)
    return client


def test_los_extras_se_cobran_y_se_ven_en_el_pedido():
    item = ItemFactory(precio=Decimal("95"), grupos=GRUPOS)
    pedido = _pedir(item, {"pic": ["sua"], "ext": ["agu", "pol"]}, 2)
    assert pedido.total == Decimal("281.00")
    nombre = PedidoOutput(pedido).data["lineas"][0]["nombre"]
    assert nombre == "Ceviche · Suave, Pollo, Aguacate"
    # Cambiar las opciones después no altera lo vendido.
    item.grupos = []
    item.save()
    assert pedido.lineas.get().opciones_texto == "Suave, Pollo, Aguacate"


@pytest.mark.parametrize("opciones", [
    {},                                             # falta la obligatoria
    {"pic": []},
    {"pic": ["sua", "muy"]},                        # más de las permitidas
    {"pic": ["sua"], "ext": ["pol", "agu", "que"]},
    {"pic": ["pol"]},                               # de otro grupo
    {"pic": ["sua"], "otro": ["x"]},                # grupo que no existe
])
def test_elecciones_invalidas_se_rechazan(opciones):
    with pytest.raises(ValidationError):
        _pedir(ItemFactory(grupos=GRUPOS), opciones)


def test_repetir_un_extra_no_lo_cobra_dos_veces():
    item = ItemFactory(precio=Decimal("10"), grupos=GRUPOS)
    assert _pedir(item, {"pic": ["sua"], "ext": ["pol", "pol"]}).total == Decimal("35")


def test_el_dueno_guarda_grupos_y_el_publico_los_recibe():
    item = ItemFactory()
    client = _dueno(item.tenant)
    r = client.patch(f"/api/items/{item.id}/", {"grupos": [
        {"nombre": "Leche", "obligatorio": True, "opciones": [
            {"nombre": "Entera"}, {"nombre": "Avena", "precio": "10"}]}]}, format="json")
    assert r.status_code == 200, r.data
    grupo = r.data["grupos"][0]
    assert grupo["id"] and grupo["max"] == 1 and grupo["opciones"][1]["precio"] == "10.00"
    # Al volver a guardar se conservan los ids.
    otra = client.patch(f"/api/items/{item.id}/", {"grupos": r.data["grupos"]}, format="json")
    assert otra.data["grupos"] == r.data["grupos"]
    # Editar otro campo no los borra.
    assert client.patch(f"/api/items/{item.id}/", {"nombre": "X"}, format="json").data["grupos"]
    menu = APIClient().get(f"/api/public/{item.tenant.slug}/menu/").data
    assert menu["colecciones"][0]["categorias"][0]["items"][0]["grupos"] == r.data["grupos"]


@pytest.mark.parametrize("grupo", [
    {"nombre": "Vacío", "opciones": []},
    {"opciones": [{"nombre": "A"}]},
    {"nombre": "Sin nombre", "opciones": [{"precio": "5"}]},
    {"nombre": "Dos de una", "max": 2, "opciones": [{"nombre": "A"}]},
    {"nombre": "Negativo", "opciones": [{"nombre": "A", "precio": "-5"}]},
    {"nombre": "Repetido", "opciones": [{"id": "a", "nombre": "A"}, {"id": "a", "nombre": "B"}]},
    {"nombre": "Id raro", "opciones": [{"id": "a:b", "nombre": "A"}]},
])
def test_grupos_mal_armados_se_rechazan(grupo):
    item = ItemFactory()
    r = _dueno(item.tenant).patch(f"/api/items/{item.id}/", {"grupos": [grupo]}, format="json")
    assert r.status_code == 400


def test_imagen_de_categoria_se_sube_y_se_quita(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    cat, ajena = CategoriaFactory(), CategoriaFactory()
    client = _dueno(cat.tenant)
    buf = BytesIO()
    Image.new("RGB", (4, 4)).save(buf, "PNG")

    def subir(pk):
        archivo = SimpleUploadedFile("c.png", buf.getvalue(), content_type="image/png")
        return client.post(f"/api/categorias/{pk}/imagen/", {"imagen": archivo}, format="multipart")

    r = subir(cat.id)
    assert r.status_code == 200 and "/categorias/" in r.data["imagen"]
    assert subir(ajena.id).status_code == 404
    assert client.delete(f"/api/categorias/{cat.id}/imagen/").data["imagen"] is None
    assert not list(tmp_path.rglob("*.png"))
