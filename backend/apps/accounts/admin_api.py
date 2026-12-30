"""API del super-admin de PLATAFORMA.

Estas vistas operan POR ENCIMA de todos los negocios (alta, suspensión, planes).
TODAS exigen IsPlatformAdmin (super-admin). Vistas delgadas: parsean, llaman un
servicio/selector y responden. Cero lógica de negocio aquí.
"""
from __future__ import annotations

from typing import Any
from uuid import UUID

from rest_framework import status
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .permissions import IsPlatformAdmin
from .selectors import (
    modulo_list,
    pago_list,
    plan_get,
    plan_list,
    platform_stats,
    tenant_get_any,
    tenant_list_all,
    tenant_modulos_overview,
)
from .serializers import (
    AdminTenantOutput,
    AdminTenantUpdateInput,
    ModuloOutput,
    PagoInput,
    PagoOutput,
    PlanInput,
    PlanOutput,
    PruebaInput,
    RegisterInput,
    TenantModuloOverviewSerializer,
    TenantModuloSetInput,
)
from .services import (
    owner_register,
    plan_create,
    plan_delete,
    plan_update,
    tenant_admin_update,
    tenant_reactivate,
    tenant_register_payment,
    tenant_reset_owner_password,
    tenant_set_modulo,
    tenant_start_trial,
    tenant_suspend,
)

PLATFORM_PERMS = [IsAuthenticated, IsPlatformAdmin]


def _salida(tenant_id: UUID) -> dict[str, Any]:
    """El negocio recién leído: tras un cambio, el prefetch anterior ya no vale."""
    return AdminTenantOutput(tenant_get_any(tenant_id=tenant_id)).data


class AdminTenantListCreateApi(GenericAPIView):
    permission_classes = PLATFORM_PERMS
    serializer_class = AdminTenantOutput

    def get(self, request: Request) -> Response:
        page = self.paginate_queryset(tenant_list_all())
        return self.get_paginated_response(AdminTenantOutput(page, many=True).data)

    def post(self, request: Request) -> Response:
        """Alta de negocio: crea usuario dueño + negocio + tema + membresía."""
        s = RegisterInput(data=request.data)
        s.is_valid(raise_exception=True)
        result = owner_register(**s.validated_data)
        return Response(
            _salida(result["tenant"].id), status=status.HTTP_201_CREATED
        )


class AdminTenantDetailApi(APIView):
    permission_classes = PLATFORM_PERMS

    def get(self, request: Request, pk: UUID) -> Response:
        return Response(_salida(pk))

    def patch(self, request: Request, pk: UUID) -> Response:
        tenant = tenant_get_any(tenant_id=pk)
        s = AdminTenantUpdateInput(data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        tenant = tenant_admin_update(tenant=tenant, **s.validated_data)
        return Response(_salida(tenant.id))


class AdminTenantSuspendApi(APIView):
    permission_classes = PLATFORM_PERMS

    def post(self, request: Request, pk: UUID) -> Response:
        tenant = tenant_suspend(tenant=tenant_get_any(tenant_id=pk))
        return Response(_salida(tenant.id))


class AdminTenantReactivateApi(APIView):
    permission_classes = PLATFORM_PERMS

    def post(self, request: Request, pk: UUID) -> Response:
        tenant = tenant_reactivate(tenant=tenant_get_any(tenant_id=pk))
        return Response(_salida(tenant.id))


class AdminTenantPagoApi(APIView):
    """Historial de pagos (GET). Registrar uno (POST) adelanta el próximo cobro y reactiva."""
    permission_classes = PLATFORM_PERMS

    def get(self, request: Request, pk: UUID) -> Response:
        return Response(PagoOutput(pago_list(tenant=tenant_get_any(tenant_id=pk)), many=True).data)

    def post(self, request: Request, pk: UUID) -> Response:
        tenant = tenant_get_any(tenant_id=pk)
        s = PagoInput(data=request.data)
        s.is_valid(raise_exception=True)
        tenant = tenant_register_payment(tenant=tenant, usuario=request.user, **s.validated_data)
        return Response(_salida(tenant.id))


class AdminTenantPruebaApi(APIView):
    """Empieza la prueba gratis del plan asignado (30 días si no se indica otra cosa)."""
    permission_classes = PLATFORM_PERMS

    def post(self, request: Request, pk: UUID) -> Response:
        s = PruebaInput(data=request.data)
        s.is_valid(raise_exception=True)
        tenant = tenant_start_trial(tenant=tenant_get_any(tenant_id=pk), **s.validated_data)
        return Response(_salida(tenant.id))


class AdminTenantResetPasswordApi(APIView):
    """Genera una nueva contraseña para el dueño del negocio (soporte)."""
    permission_classes = PLATFORM_PERMS
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "reset_pw"

    def post(self, request: Request, pk: UUID) -> Response:
        password = tenant_reset_owner_password(tenant=tenant_get_any(tenant_id=pk))
        return Response({"password": password})


class AdminPlanListApi(APIView):
    permission_classes = PLATFORM_PERMS

    def get(self, request: Request) -> Response:
        return Response(PlanOutput(plan_list(), many=True).data)

    def post(self, request: Request) -> Response:
        s = PlanInput(data=request.data)
        s.is_valid(raise_exception=True)
        plan = plan_create(**s.validated_data)
        return Response(PlanOutput(plan).data, status=status.HTTP_201_CREATED)


class AdminPlanDetailApi(APIView):
    permission_classes = PLATFORM_PERMS

    def patch(self, request: Request, pk: int) -> Response:
        s = PlanInput(data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        plan = plan_update(plan=plan_get(plan_id=pk), **s.validated_data)
        return Response(PlanOutput(plan).data)

    def delete(self, request: Request, pk: int) -> Response:
        plan_delete(plan=plan_get(plan_id=pk))
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminStatsApi(APIView):
    """Métricas globales de la plataforma (tablero del super-admin)."""
    permission_classes = PLATFORM_PERMS
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "stats"

    def get(self, request: Request) -> Response:
        return Response(platform_stats())


class AdminModuloListApi(APIView):
    """Catálogo de módulos disponibles en la plataforma."""
    permission_classes = PLATFORM_PERMS

    def get(self, request: Request) -> Response:
        return Response(ModuloOutput(modulo_list(), many=True).data)


class AdminTenantModuloApi(APIView):
    """Módulos de un negocio: ver estado (GET) y activar/desactivar (POST)."""
    permission_classes = PLATFORM_PERMS

    def get(self, request: Request, pk: UUID) -> Response:
        tenant = tenant_get_any(tenant_id=pk)
        data = tenant_modulos_overview(tenant=tenant)
        return Response(TenantModuloOverviewSerializer(data, many=True).data)

    def post(self, request: Request, pk: UUID) -> Response:
        tenant = tenant_get_any(tenant_id=pk)
        s = TenantModuloSetInput(data=request.data)
        s.is_valid(raise_exception=True)
        tenant_set_modulo(tenant=tenant, **s.validated_data)
        data = tenant_modulos_overview(tenant=tenant)
        return Response(TenantModuloOverviewSerializer(data, many=True).data)
