"""Vistas delgadas del módulo de Promociones."""
from __future__ import annotations

from decimal import Decimal

from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Tenant
from apps.accounts.permissions import HasTenantAccess
from apps.accounts.selectors import tenant_en_linea, tenant_has_modulo

from . import services
from .selectors import cupon_get, cupon_list, oferta_get, oferta_list
from .serializers import (
    CuponInput,
    CuponOutput,
    CuponUpdateInput,
    CuponValidarInput,
    CuponValidarOutput,
    OfertaActivoInput,
    OfertaInput,
    OfertaOutput,
)

PANEL_PERMS = [IsAuthenticated, HasTenantAccess]
_MODULO_CLAVE = "promociones"


def _require_modulo(tenant: Tenant) -> Response | None:
    """Devuelve un 403 si el tenant no tiene activo el módulo de promociones."""
    if not tenant_has_modulo(tenant=tenant, clave=_MODULO_CLAVE):
        return Response(
            {"detail": "El módulo de promociones no está activo en tu plan."},
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


# ---------------------------------------------------------------------------
# CRUD del dueño
# ---------------------------------------------------------------------------

class CuponListCreateApi(APIView):
    permission_classes = PANEL_PERMS

    def get(self, request: Request) -> Response:
        gate = _require_modulo(request.tenant)
        if gate is not None:
            return gate
        cupones = cupon_list(tenant=request.tenant)
        return Response(CuponOutput(cupones, many=True).data)

    def post(self, request: Request) -> Response:
        gate = _require_modulo(request.tenant)
        if gate is not None:
            return gate
        s = CuponInput(data=request.data)
        s.is_valid(raise_exception=True)
        cupon = services.cupon_create(tenant=request.tenant, **s.validated_data)
        return Response(CuponOutput(cupon).data, status=status.HTTP_201_CREATED)


class CuponDetailApi(APIView):
    permission_classes = PANEL_PERMS

    def patch(self, request: Request, pk: int) -> Response:
        gate = _require_modulo(request.tenant)
        if gate is not None:
            return gate
        cupon = cupon_get(tenant=request.tenant, cupon_id=pk)
        s = CuponUpdateInput(data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        cupon = services.cupon_update(cupon=cupon, **s.validated_data)
        return Response(CuponOutput(cupon).data)

    def delete(self, request: Request, pk: int) -> Response:
        gate = _require_modulo(request.tenant)
        if gate is not None:
            return gate
        cupon = cupon_get(tenant=request.tenant, cupon_id=pk)
        services.cupon_delete(cupon=cupon)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CuponActivoApi(APIView):
    """Activa o pausa un cupón (toggle explícito, como la disponibilidad de platillos)."""

    permission_classes = PANEL_PERMS

    def post(self, request: Request, pk: int) -> Response:
        gate = _require_modulo(request.tenant)
        if gate is not None:
            return gate
        cupon = cupon_get(tenant=request.tenant, cupon_id=pk)
        cupon = services.cupon_set_activo(cupon=cupon, activo=bool(request.data.get("activo", True)))
        return Response(CuponOutput(cupon).data)


# ---------------------------------------------------------------------------
# Ofertas por producto
# ---------------------------------------------------------------------------

class OfertaListCreateApi(APIView):
    permission_classes = PANEL_PERMS

    def get(self, request: Request) -> Response:
        gate = _require_modulo(request.tenant)
        if gate is not None:
            return gate
        return Response(OfertaOutput(oferta_list(tenant=request.tenant), many=True).data)

    def post(self, request: Request) -> Response:
        gate = _require_modulo(request.tenant)
        if gate is not None:
            return gate
        s = OfertaInput(data=request.data)
        s.is_valid(raise_exception=True)
        oferta = services.oferta_guardar(tenant=request.tenant, **s.validated_data)
        return Response(OfertaOutput(oferta).data, status=status.HTTP_201_CREATED)


class OfertaDetailApi(APIView):
    permission_classes = PANEL_PERMS

    def put(self, request: Request, pk: int) -> Response:
        gate = _require_modulo(request.tenant)
        if gate is not None:
            return gate
        oferta = oferta_get(tenant=request.tenant, oferta_id=pk)
        s = OfertaInput(data=request.data)
        s.is_valid(raise_exception=True)
        oferta = services.oferta_guardar(tenant=request.tenant, oferta=oferta, **s.validated_data)
        return Response(OfertaOutput(oferta).data)

    def delete(self, request: Request, pk: int) -> Response:
        gate = _require_modulo(request.tenant)
        if gate is not None:
            return gate
        services.oferta_delete(oferta=oferta_get(tenant=request.tenant, oferta_id=pk))
        return Response(status=status.HTTP_204_NO_CONTENT)


class OfertaActivoApi(APIView):
    """Enciende o apaga una oferta sin tocar su horario."""

    permission_classes = PANEL_PERMS

    def post(self, request: Request, pk: int) -> Response:
        gate = _require_modulo(request.tenant)
        if gate is not None:
            return gate
        s = OfertaActivoInput(data=request.data)
        s.is_valid(raise_exception=True)
        oferta = oferta_get(tenant=request.tenant, oferta_id=pk)
        oferta = services.oferta_set_activo(oferta=oferta, **s.validated_data)
        return Response(OfertaOutput(oferta).data)


# ---------------------------------------------------------------------------
# Endpoint público de validación (sin auth, antes de confirmar el pedido)
# ---------------------------------------------------------------------------

class PublicCuponValidarApi(APIView):
    """Valida un cupón SIN consumirlo. Ruta pública por slug del negocio."""

    permission_classes = [AllowAny]
    # Hereda AnonRateThrottle del DEFAULT_THROTTLE_CLASSES (240/min por IP).

    def post(self, request: Request, slug: str) -> Response:
        tenant = tenant_en_linea(slug=slug)
        if tenant is None:
            return Response({"detail": "Negocio no encontrado."}, status=404)

        # Si el tenant no tiene el módulo activo, el cupón siempre es inválido.
        if not tenant_has_modulo(tenant=tenant, clave=_MODULO_CLAVE):
            data = {
                "valido": False,
                "descuento": "0.00",
                "codigo": request.data.get("codigo", ""),
                "mensaje": "Los cupones no están disponibles en este negocio.",
            }
            return Response(CuponValidarOutput(data).data)

        s = CuponValidarInput(data=request.data)
        s.is_valid(raise_exception=True)

        resultado = services.cupon_validar(
            tenant=tenant,
            codigo=s.validated_data["codigo"],
            subtotal=Decimal(str(s.validated_data["subtotal"])),
        )
        return Response(CuponValidarOutput(resultado).data)
