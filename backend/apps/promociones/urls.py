from django.urls import path

from .views import (
    CuponActivoApi,
    CuponDetailApi,
    CuponListCreateApi,
    OfertaActivoApi,
    OfertaDetailApi,
    OfertaListCreateApi,
    PublicCuponValidarApi,
)

urlpatterns = [
    # CRUD del dueño
    path("cupones/", CuponListCreateApi.as_view(), name="cupon-list-create"),
    path("cupones/<int:pk>/", CuponDetailApi.as_view(), name="cupon-detail"),
    path("cupones/<int:pk>/activo/", CuponActivoApi.as_view(), name="cupon-activo"),
    path("ofertas/", OfertaListCreateApi.as_view(), name="oferta-list-create"),
    path("ofertas/<int:pk>/", OfertaDetailApi.as_view(), name="oferta-detail"),
    path("ofertas/<int:pk>/activo/", OfertaActivoApi.as_view(), name="oferta-activo"),
    # Validación pública (sin auth)
    path(
        "public/<slug:slug>/cupon/",
        PublicCuponValidarApi.as_view(),
        name="public-cupon-validar",
    ),
]
