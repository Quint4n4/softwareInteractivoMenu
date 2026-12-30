"""Compra de tienda: variantes, existencias, entrega y pedidos por WhatsApp."""
from decimal import Decimal

import pytest
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.catalog.models import Variante
from apps.catalog.tests.factories import CategoriaFactory, ColeccionFactory, ItemFactory
from apps.orders.models import Pedido
from apps.orders.services import pedido_create, pedido_set_estado

pytestmark = pytest.mark.django_db


def _producto(whatsapp: str = "5215512345678", **kwargs):
    cat = CategoriaFactory(coleccion=ColeccionFactory(tipo="catalogo", nombre="Tienda"))
    cat.tenant.whatsapp = whatsapp
    cat.tenant.save()
    kwargs.setdefault("precio", Decimal("100"))
    return ItemFactory(categoria=cat, **kwargs)


def _variante(item, nombre="Rojo", extra="0", stock=None):
    return Variante.objects.create(
        tenant=item.tenant, item=item, nombre=nombre, precio_extra=Decimal(extra), stock=stock
    )


def _pedir(item, cantidad=1, variante=None, **kwargs):
    renglon = {"item_id": item.id, "cantidad": cantidad}
    if variante is not None:
        renglon["variante_id"] = variante.id
    return pedido_create(tenant=item.tenant, nombre_cliente="Ana", items=[renglon], **kwargs)


# ---------------------------- Variantes ----------------------------
def test_la_variante_se_cobra_y_se_guarda():
    item = _producto()
    grande = _variante(item, "Grande", "50")
    pedido = _pedir(item, 2, grande)
    linea = pedido.lineas.get()
    assert pedido.total == Decimal("300")
    assert (linea.precio_unitario, linea.variante_nombre) == (Decimal("150"), "Grande")
    # Borrar la opción después no cambia lo que se vendió.
    grande.delete()
    linea.refresh_from_db()
    assert linea.variante_id is None and linea.variante_nombre == "Grande"


def test_producto_con_variantes_exige_elegir_una_propia():
    item = _producto()
    _variante(item)
    ajena = _variante(_producto(), "Ajena")
    with pytest.raises(ValidationError):
        _pedir(item)
    with pytest.raises(ValidationError):
        _pedir(item, variante=ajena)


# --------------------------- Existencias ---------------------------
def test_pedido_directo_baja_existencias_y_cancelar_las_devuelve():
    item = _producto(whatsapp="", stock=3)
    pedido = _pedir(item, 2)
    item.refresh_from_db()
    assert pedido.estado == "nuevo" and item.stock == 1
    pedido_set_estado(pedido=pedido, estado="en_proceso")
    item.refresh_from_db()
    assert item.stock == 1
    pedido_set_estado(pedido=pedido, estado="cancelado")
    pedido_set_estado(pedido=pedido, estado="cancelado")
    item.refresh_from_db()
    assert item.stock == 3


def test_no_se_vende_mas_de_lo_que_hay_ni_repartido_en_renglones():
    item = _producto(whatsapp="", stock=3)
    a, b = _variante(item, "A"), _variante(item, "B")
    with pytest.raises(ValidationError, match="Solo quedan 3"):
        pedido_create(tenant=item.tenant, nombre_cliente="Ana", items=[
            {"item_id": item.id, "variante_id": a.id, "cantidad": 2},
            {"item_id": item.id, "variante_id": b.id, "cantidad": 2},
        ])
    item.refresh_from_db()
    assert item.stock == 3 and not Pedido.all_objects.exists()


def test_existencias_por_variante_no_tocan_las_del_producto():
    item = _producto(whatsapp="", stock=10)
    rojo = _variante(item, "Rojo", stock=1)
    _pedir(item, 1, rojo)
    item.refresh_from_db()
    rojo.refresh_from_db()
    assert (item.stock, rojo.stock) == (10, 0)
    with pytest.raises(ValidationError, match="agotado"):
        _pedir(item, 1, rojo)


def test_pedido_anterior_a_esta_version_no_mueve_existencias_al_avanzar():
    item = _producto(whatsapp="", stock=5)
    pedido = _pedir(item, 2)
    Pedido.all_objects.filter(pk=pedido.pk).update(stock_descontado=False)
    item.stock = 0
    item.save()
    pedido_set_estado(pedido=pedido, estado="listo")
    pedido_set_estado(pedido=pedido, estado="cancelado")
    item.refresh_from_db()
    assert item.stock == 0


# ----------------------------- WhatsApp ----------------------------
def test_por_whatsapp_entra_por_confirmar_y_baja_existencias_al_confirmar():
    item = _producto(stock=2)
    pedido = _pedir(item, 2)
    item.refresh_from_db()
    assert (pedido.estado, pedido.canal, item.stock, pedido.eta_min) == ("por_confirmar", "whatsapp", 2, 0)
    pedido_set_estado(pedido=pedido, estado="nuevo")
    item.refresh_from_db()
    assert item.stock == 0
    with pytest.raises(ValidationError):
        pedido_set_estado(pedido=pedido, estado="por_confirmar")


def test_confirmar_falla_si_ya_no_alcanza():
    item = _producto(stock=1)
    uno, dos = _pedir(item), _pedir(item)
    pedido_set_estado(pedido=uno, estado="nuevo")
    with pytest.raises(ValidationError, match="agotado"):
        pedido_set_estado(pedido=dos, estado="nuevo")
    dos.refresh_from_db()
    assert dos.estado == "por_confirmar"


def test_menu_no_se_va_por_whatsapp():
    platillo = ItemFactory()
    platillo.tenant.whatsapp = "5215512345678"
    platillo.tenant.save()
    assert _pedir(platillo).estado == "nuevo"


# ----------------------------- Entrega -----------------------------
def test_entrega_pide_direccion_y_se_guarda():
    item = _producto()
    url = f"/api/public/{item.tenant.slug}/pedidos/"
    base = {"nombre_cliente": "Ana", "tipo": "llevar", "metodo_pago": "transferencia",
            "entrega": "domicilio", "items": [{"item_id": item.id, "cantidad": 1}]}
    assert APIClient().post(url, base, format="json").status_code == 400
    r = APIClient().post(url, {**base, "entrega_direccion": "Calle 1", "entrega_zona": "Centro"}, format="json")
    assert r.status_code == 201, r.data
    assert (r.data["entrega_label"], r.data["entrega_direccion"], r.data["entrega_zona"]) == (
        "Entrega a domicilio", "Calle 1", "Centro")


def test_entrega_que_el_negocio_no_ofrece():
    item = _producto()
    item.tenant.opciones_entrega = ["recoger"]
    item.tenant.save()
    with pytest.raises(ValidationError):
        _pedir(item, entrega="domicilio", entrega_direccion="Calle 1")
    assert _pedir(item, entrega="recoger").entrega == "recoger"
