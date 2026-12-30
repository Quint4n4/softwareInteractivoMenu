"""Configuración global de pytest.

Limpia el cache (donde DRF guarda los contadores de rate-limit/throttling)
antes de cada test, para que los límites no se acumulen entre tests y los
disparen con falsos 429.
"""
import pytest
from django.core.cache import cache


@pytest.fixture(autouse=True)
def _reset_throttle_cache():
    cache.clear()
    yield


@pytest.fixture
def negocios_completos():
    """Cada negocio que cree la prueba vende por su menú y por su catálogo."""
    from django.db.models.signals import post_save

    from apps.accounts.models import Modulo, Tenant, TenantModulo

    def activar(sender, instance, created, **kwargs):
        if not created:
            return
        for clave in ("menu", "pedidos", "catalogo"):
            modulo, _ = Modulo.objects.get_or_create(clave=clave, defaults={"nombre": clave})
            TenantModulo.objects.create(tenant=instance, modulo=modulo, extra=True)
        instance.modo_vitrina = "ambos"
        instance.save(update_fields=["modo_vitrina"])

    post_save.connect(activar, sender=Tenant)
    yield
    post_save.disconnect(activar, sender=Tenant)
