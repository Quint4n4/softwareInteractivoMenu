from django.urls import path

from .views import (
    CategoriaDetailApi,
    CategoriaImagenApi,
    CategoriaListCreateApi,
    ColeccionDetailApi,
    ColeccionListCreateApi,
    DestacadosApi,
    ItemDetailApi,
    ItemDisponibilidadApi,
    ItemFotoCreateApi,
    ItemFotoDetailApi,
    ItemImagenApi,
    ItemListCreateApi,
    PublicMenuApi,
    VarianteDetailApi,
    VarianteListCreateApi,
)

urlpatterns = [
    path("colecciones/", ColeccionListCreateApi.as_view(), name="coleccion-list"),
    path("colecciones/<int:pk>/", ColeccionDetailApi.as_view(), name="coleccion-detail"),
    path("categorias/", CategoriaListCreateApi.as_view(), name="categoria-list"),
    path("categorias/<int:pk>/", CategoriaDetailApi.as_view(), name="categoria-detail"),
    path("categorias/<int:pk>/imagen/", CategoriaImagenApi.as_view(), name="categoria-imagen"),
    path("items/", ItemListCreateApi.as_view(), name="item-list"),
    path("items/<int:pk>/", ItemDetailApi.as_view(), name="item-detail"),
    path("items/<int:pk>/disponibilidad/", ItemDisponibilidadApi.as_view(), name="item-disponibilidad"),
    path("items/<int:pk>/imagen/", ItemImagenApi.as_view(), name="item-imagen"),
    path("items/<int:pk>/fotos/", ItemFotoCreateApi.as_view(), name="item-fotos"),
    path("items/<int:pk>/fotos/<int:foto_id>/", ItemFotoDetailApi.as_view(), name="item-foto-detail"),
    path("destacados/", DestacadosApi.as_view(), name="destacados"),
    path("variantes/", VarianteListCreateApi.as_view(), name="variante-list"),
    path("variantes/<int:pk>/", VarianteDetailApi.as_view(), name="variante-detail"),
    path("public/<slug:slug>/menu/", PublicMenuApi.as_view(), name="public-menu"),
]
