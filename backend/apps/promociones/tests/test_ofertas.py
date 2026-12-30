"""Ofertas por producto: cuándo aplican, cuánto se cobra y quién las administra."""
from __future__ import annotations

import datetime
from decimal import Decimal
from unittest import mock
from zoneinfo import ZoneInfo

import pytest
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.accounts.models import Modulo, TenantModulo
from apps.catalog.models import Variante
from apps.catalog.tests.factories import CategoriaFactory, ColeccionFactory, ItemFactory
from apps.orders.models import Pedido
from apps.orders.services import pedido_create
from apps.promociones.models import Oferta
from apps.promociones.selectors import ofertas_vigentes

from .factories import CuponFactory
from .test_apis import _activar_modulo, _auth_client, _crear_usuario_owner

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("negocios_completos")]
CDMX = "America/Mexico_City"


def _a_las(texto: str, zona: str = CDMX):
    """Congela el reloj en esa hora local. 2026-06-01 es lunes."""
    momento = datetime.datetime.fromisoformat(texto).replace(tzinfo=ZoneInfo(zona))
    return mock.patch("django.utils.timezone.now", return_value=momento.astimezone(datetime.UTC))


def _producto(precio="100", **kwargs):
    item = ItemFactory(precio=Decimal(precio), **kwargs)
    _activar_modulo(item.tenant)
    return item


def _oferta(item, valor="20", tipo="porcentaje", inicio=None, fin=None, **kwargs):
    hora = lambda h: h and datetime.time.fromisoformat(h)  # noqa: E731
    return Oferta.objects.create(
        tenant=item.tenant, item=item, tipo=tipo, valor=Decimal(valor),
        hora_inicio=hora(inicio), hora_fin=hora(fin), **kwargs,
    )


def _pedir(*renglones, **kwargs):
    items = [{"item_id": it.id, **extra} for it, extra in renglones]
    return pedido_create(tenant=renglones[0][0].tenant, nombre_cliente="Ana", items=items, **kwargs)


def _aplica(item) -> bool:
    return item.id in ofertas_vigentes(tenant=item.tenant)


# ------------------------------ Horario ------------------------------
@pytest.mark.parametrize(
    ("inicio", "fin", "dias", "cuando", "aplica"),
    [
        (None, None, [0], "2026-06-01T00:00", True),
        (None, None, [0], "2026-06-01T23:59:59", True),
        (None, None, [0], "2026-06-02T00:00", False),
        ("09:00", "18:00", [0], "2026-06-01T08:59:59", False),
        ("09:00", "18:00", [0], "2026-06-01T09:00", True),
        ("09:00", "18:00", [0], "2026-06-01T17:59:59", True),
        ("09:00", "18:00", [0], "2026-06-01T18:00", False),
        ("09:00", "18:00", [1], "2026-06-01T12:00", False),
        # De 8 pm a 2 am del lunes: la madrugada del martes todavía es "lunes".
        ("20:00", "02:00", [0], "2026-06-01T01:00", False),
        ("20:00", "02:00", [0], "2026-06-01T21:00", True),
        ("20:00", "02:00", [0], "2026-06-02T01:59", True),
        ("20:00", "02:00", [0], "2026-06-02T02:00", False),
        ("20:00", "02:00", [0], "2026-06-02T21:00", False),
        # Hasta la medianoche exacta.
        ("20:00", "00:00", [0], "2026-06-01T23:59", True),
        ("20:00", "00:00", [0], "2026-06-02T00:00", False),
    ],
)
def test_dias_y_horas(inicio, fin, dias, cuando, aplica):
    item = _producto()
    _oferta(item, inicio=inicio, fin=fin, dias=dias)
    with _a_las(cuando):
        assert _aplica(item) is aplica


def test_termina_incluye_el_ultimo_dia_y_su_madrugada():
    item = _producto()
    _oferta(item, inicio="20:00", fin="02:00", termina=datetime.date(2026, 6, 1))
    for cuando, aplica in [("2026-06-01T21:00", True), ("2026-06-02T01:00", True), ("2026-06-02T21:00", False)]:
        with _a_las(cuando):
            assert _aplica(item) is aplica


def test_usa_el_horario_del_negocio():
    item = _producto()
    _oferta(item, inicio="09:00", fin="18:00")
    with _a_las("2026-06-01T17:30"):  # 17:30 en CDMX son 18:30 en Cancún y 16:30 en Tijuana
        assert _aplica(item)
        item.tenant.zona_horaria = "America/Cancun"
        assert not _aplica(item)
        item.tenant.zona_horaria = "America/Tijuana"
        assert _aplica(item)


def test_apagada_o_sin_modulo_no_aplica():
    item = _producto()
    oferta = _oferta(item)
    assert _aplica(item)
    TenantModulo.objects.filter(tenant=item.tenant, modulo__clave="promociones").update(activo=False)
    assert not _aplica(item) and _pedir((item, {})).total == Decimal("100")
    TenantModulo.objects.filter(tenant=item.tenant).update(activo=True)
    Oferta.objects.filter(pk=oferta.pk).update(activo=False)
    assert not _aplica(item)


def test_el_publico_recibe_precio_hora_y_cuanto_falta():
    item, otro = _producto("89"), None
    otro = ItemFactory(categoria=item.categoria, precio=Decimal("50"))
    _oferta(item, inicio="09:00", fin="18:00")
    with _a_las("2026-06-01T17:00"):
        r = APIClient().get(f"/api/public/{item.tenant.slug}/menu/")
    items = {i["id"]: i for i in r.data["colecciones"][0]["categorias"][0]["items"]}
    assert items[item.id]["oferta"] == {"precio": "71.20", "hasta": "18:00", "segundos": 3600}
    assert items[item.id]["precio"] == "89.00"
    assert items[otro.id]["oferta"] is None


# ------------------------------- Cobro -------------------------------
def test_se_cobra_la_oferta_y_se_guarda_el_precio_normal():
    item = _producto("89")
    _oferta(item)
    pedido = _pedir((item, {"cantidad": 3, "precio_visto": Decimal("71.20")}))
    linea = pedido.lineas.get()
    assert (linea.precio_unitario, linea.precio_normal) == (Decimal("71.20"), Decimal("89"))
    assert pedido.subtotal == pedido.total == Decimal("213.60")


def test_sin_oferta_no_hay_precio_normal_guardado():
    item = _producto()
    assert _pedir((item, {})).lineas.get().precio_normal is None


def test_tamano_y_extras_no_llevan_descuento():
    item = _producto(grupos=[{
        "id": "g", "nombre": "Extras", "nombre_en": "", "obligatorio": False, "max": 1,
        "opciones": [{"id": "q", "nombre": "Queso", "nombre_en": "", "precio": "15.00"}],
    }])
    grande = Variante.objects.create(tenant=item.tenant, item=item, nombre="Grande", precio_extra=Decimal("30"))
    _oferta(item, valor="50")
    linea = _pedir((item, {"variante_id": grande.id, "opciones": {"g": ["q"]}})).lineas.get()
    assert linea.precio_unitario == Decimal("95")  # 50 + 30 + 15
    assert linea.precio_normal == Decimal("145")


def test_gana_la_oferta_mas_barata():
    item = _producto()
    _oferta(item, valor="10")
    _oferta(item, valor="60", tipo="precio")
    _oferta(item, valor="20")
    assert _pedir((item, {})).total == Decimal("60")


def test_oferta_que_ya_no_baja_el_precio_se_ignora():
    item = _producto("50")
    _oferta(item, valor="60", tipo="precio")
    assert not _aplica(item) and _pedir((item, {})).total == Decimal("50")


def test_si_la_oferta_termino_no_se_cobra_sin_avisar():
    item = _producto(stock=5)
    _oferta(item, inicio="09:00", fin="18:00")
    renglon = {"precio_visto": Decimal("80")}
    with _a_las("2026-06-01T18:00"):
        with pytest.raises(ValidationError, match=r"ahora es \$100\.00"):
            _pedir((item, renglon))
        assert not Pedido.objects.exists()
        # Con el precio nuevo a la vista, el cliente ya puede confirmar.
        assert _pedir((item, {"precio_visto": Decimal("100")})).total == Decimal("100")
    with _a_las("2026-06-01T17:59"):
        assert _pedir((item, renglon)).total == Decimal("80")


def test_precio_visto_por_la_api():
    item = _producto()
    _oferta(item)
    url = f"/api/public/{item.tenant.slug}/pedidos/"

    def enviar(**extra):
        return APIClient().post(url, {
            "nombre_cliente": "Ana", "tipo": "llevar", "items": [{"item_id": item.id, "cantidad": 1, **extra}],
        }, format="json")

    assert enviar(precio_visto="100.00").status_code == 400
    r = enviar(precio_visto="80.00")
    assert r.status_code == 201
    assert (r.data["lineas"][0]["precio_unitario"], r.data["lineas"][0]["precio_normal"]) == ("80.00", "100.00")
    # Una página abierta de la versión anterior no manda el precio: paga el vigente.
    assert enviar().data["total"] == "80.00"


# --------------------------- Con cupones -----------------------------
def test_el_cupon_solo_descuenta_lo_que_no_esta_en_oferta():
    item = _producto()
    otro = ItemFactory(categoria=item.categoria, precio=Decimal("200"))
    _oferta(item)
    CuponFactory(tenant=item.tenant, codigo="DIEZ", valor=Decimal("10"))
    pedido = _pedir((item, {}), (otro, {}), cupon_codigo="DIEZ")
    assert (pedido.subtotal, pedido.descuento, pedido.total) == (Decimal("280"), Decimal("20"), Decimal("260"))


def test_cupon_con_todo_en_oferta_se_explica_y_no_se_gasta():
    item = _producto()
    _oferta(item)
    cupon = CuponFactory(tenant=item.tenant, codigo="DIEZ")
    with pytest.raises(ValidationError, match="no se suma"):
        _pedir((item, {}), cupon_codigo="DIEZ")
    cupon.refresh_from_db()
    assert cupon.usos == 0


# --------------------------- Panel del dueño --------------------------
def _datos(item, **kwargs):
    return {"item_id": item.id, "tipo": "porcentaje", "valor": "20", **kwargs}


def test_crear_editar_apagar_y_borrar():
    item = _producto()
    c = _auth_client(_crear_usuario_owner(item.tenant))
    r = c.post("/api/ofertas/", _datos(item, dias=[4, 0, 4], hora_inicio="09:00", hora_fin="18:00"), format="json")
    assert r.status_code == 201, r.data
    assert (r.data["precio"], r.data["dias"], r.data["activo"]) == ("80.00", [0, 4], True)
    url = f"/api/ofertas/{r.data['id']}/"
    r = c.put(url, _datos(item, tipo="precio", valor="75"), format="json")
    assert (r.data["precio"], r.data["hora_inicio"], r.data["dias"], r.data["vigente"]) == ("75.00", None, [0, 1, 2, 3, 4, 5, 6], True)
    r = c.post(url + "activo/", {"activo": False}, format="json")
    assert r.data["activo"] is False and r.data["vigente"] is False
    assert [o["id"] for o in c.get("/api/ofertas/").data] == [r.data["id"]]
    assert c.delete(url).status_code == 204 and not Oferta.objects.exists()


@pytest.mark.parametrize("cambio", [
    {"valor": "0"}, {"valor": "100"}, {"valor": "-5"}, {"tipo": "precio", "valor": "100"}, {"tipo": "precio", "valor": "120"},
    {"dias": []}, {"dias": [7]}, {"hora_inicio": "09:00"}, {"hora_inicio": "09:00", "hora_fin": "09:00"},
])
def test_rechaza_ofertas_sin_sentido(cambio):
    item = _producto()
    c = _auth_client(_crear_usuario_owner(item.tenant))
    assert c.post("/api/ofertas/", _datos(item, **cambio), format="json").status_code == 400


def test_termina_se_marca_como_terminada():
    item = _producto()
    c = _auth_client(_crear_usuario_owner(item.tenant))
    _oferta(item, termina=datetime.date(2020, 1, 1))
    o = c.get("/api/ofertas/").data[0]
    assert o["terminada"] is True and o["vigente"] is False


def test_no_toca_ofertas_ni_productos_de_otro_negocio():
    ajeno, propio = _producto(), _producto()
    oferta = _oferta(ajeno)
    c = _auth_client(_crear_usuario_owner(propio.tenant))
    assert c.get("/api/ofertas/").data == []
    assert c.post("/api/ofertas/", _datos(ajeno), format="json").status_code == 404
    url = f"/api/ofertas/{oferta.id}/"
    assert c.put(url, _datos(propio), format="json").status_code == 404
    assert c.post(url + "activo/", {"activo": False}, format="json").status_code == 404
    assert c.delete(url).status_code == 404
    # Una oferta mal asociada tampoco cambia el precio de otro negocio.
    assert not _aplica(propio)


def test_sin_modulo_responde_403():
    item = ItemFactory()
    c = _auth_client(_crear_usuario_owner(item.tenant))
    assert c.get("/api/ofertas/").status_code == 403
    assert c.post("/api/ofertas/", _datos(item), format="json").status_code == 403


def test_menu_de_solo_ver_muestra_la_oferta():
    item = _producto()
    _oferta(item)
    TenantModulo.objects.filter(tenant=item.tenant, modulo__clave__in=["pedidos", "catalogo"]).update(activo=False)
    r = APIClient().get(f"/api/public/{item.tenant.slug}/menu/")
    assert r.data["colecciones"][0]["categorias"][0]["items"][0]["oferta"]["precio"] == "80.00"
    assert Modulo.Clave.PEDIDOS not in r.data["modulos"]


def test_menu_no_hace_mas_consultas_con_mas_ofertas(django_assert_max_num_queries):
    cat = CategoriaFactory(coleccion=ColeccionFactory())
    _activar_modulo(cat.tenant)
    for _ in range(8):
        _oferta(ItemFactory(categoria=cat))
    with django_assert_max_num_queries(14):
        APIClient().get(f"/api/public/{cat.tenant.slug}/menu/")
