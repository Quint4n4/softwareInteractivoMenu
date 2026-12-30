import pytest


@pytest.fixture(autouse=True)
def _con_pedidos(negocios_completos):
    """Estas pruebas tratan de pedidos: qué plan los permite se prueba en accounts."""
