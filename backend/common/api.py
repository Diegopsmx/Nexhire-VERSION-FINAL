"""Shared helpers for JSON API endpoints."""

import json
from collections.abc import Callable, Collection
from functools import wraps
from typing import Any, TypeVar, cast

from bson import ObjectId
from bson.errors import InvalidId
from django.core.exceptions import ValidationError
from django.core.serializers.json import DjangoJSONEncoder
from django.db import IntegrityError
from django.http import HttpRequest, JsonResponse as DjangoJsonResponse
from django.db.models import Model


class APIJSONEncoder(DjangoJSONEncoder):
    def default(self, value: Any) -> Any:
        if isinstance(value, ObjectId):
            return str(value)
        return super().default(value)


class APIJsonResponse(DjangoJsonResponse):
    def __init__(self, data: Any, *args: Any, **kwargs: Any) -> None:
        kwargs.setdefault("encoder", APIJSONEncoder)
        super().__init__(data, *args, **kwargs)


ViewFunction = TypeVar("ViewFunction", bound=Callable[..., APIJsonResponse])


class APIError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        self.message = message
        self.status = status
        super().__init__(message)


def api_endpoint(
    methods: Collection[str],
    *,
    authenticated: bool = True,
    staff_only: bool = True,
    permission_model: str | None = None,
) -> Callable[[ViewFunction], ViewFunction]:
    """Apply consistent method, authentication, and error handling to a view."""
    allowed_methods = tuple(method.upper() for method in methods)

    def decorator(view: ViewFunction) -> ViewFunction:
        @wraps(view)
        def wrapped(request: HttpRequest, *args: Any, **kwargs: Any) -> APIJsonResponse:
            if request.method not in allowed_methods:
                response = APIJsonResponse(
                    {"error": "Método no permitido."},
                    status=405,
                )
                response["Allow"] = ", ".join(allowed_methods)
                return response

            if authenticated and not request.user.is_authenticated:
                return APIJsonResponse(
                    {"error": "Debes iniciar sesión."},
                    status=401,
                )

            if permission_model is not None:
                action = {
                    "GET": "view",
                    "POST": "add",
                    "PUT": "change",
                    "PATCH": "change",
                    "DELETE": "delete",
                }[request.method]
                app_label, model_name = permission_model.split(".", maxsplit=1)
                permission = f"{app_label}.{action}_{model_name}"
                if not request.user.is_staff and not request.user.has_perm(permission):
                    return APIJsonResponse(
                        {"error": "No tienes permiso para realizar esta acción."},
                        status=403,
                    )
            elif staff_only and not request.user.is_staff:
                return APIJsonResponse(
                    {"error": "No tienes permiso para realizar esta acción."},
                    status=403,
                )

            try:
                return view(request, *args, **kwargs)
            except APIError as error:
                return APIJsonResponse(
                    {"error": error.message},
                    status=error.status,
                )
            except ValidationError as error:
                details = (
                    error.message_dict
                    if hasattr(error, "message_dict")
                    else {"detail": error.messages}
                )
                return APIJsonResponse({"errors": details}, status=400)

        return cast(ViewFunction, wrapped)

    return decorator


def read_json_object(request: HttpRequest) -> dict[str, Any]:
    if request.content_type != "application/json":
        raise APIError("El contenido debe enviarse como application/json.")

    try:
        data = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise APIError("El cuerpo de la solicitud no contiene JSON válido.") from error

    if not isinstance(data, dict):
        raise APIError("El cuerpo JSON debe ser un objeto.")

    return data


def apply_fields(
    instance: Model,
    data: dict[str, Any],
    allowed_fields: Collection[str],
) -> None:
    unexpected_fields = set(data) - set(allowed_fields)
    if unexpected_fields:
        names = ", ".join(sorted(unexpected_fields))
        raise APIError(f"Campos no permitidos: {names}.")

    for field in data:
        setattr(instance, field, data[field])


def save_validated(instance: Model) -> None:
    instance.full_clean()
    try:
        instance.save()
    except IntegrityError as error:
        raise APIError(
            "El registro entra en conflicto con datos existentes.",
            status=409,
        ) from error


def get_record(model: type[Model], record_id: str) -> Model:
    try:
        object_id = ObjectId(record_id)
        return model.objects.get(pk=object_id)
    except (InvalidId, model.DoesNotExist, ValueError):
        raise APIError("No se encontró el registro solicitado.", status=404) from None


def scoped_record(model: type[Model], record_id: str, queryset: Any) -> Model:
    try:
        object_id = ObjectId(record_id)
        return queryset.get(pk=object_id)
    except (InvalidId, model.DoesNotExist, ValueError):
        raise APIError("No se encontró el registro solicitado.", status=404) from None


def paginate(request: HttpRequest, queryset: Any) -> tuple[list[Model], dict[str, int]]:
    try:
        limit = int(request.GET.get("limit", "50"))
        offset = int(request.GET.get("offset", "0"))
    except ValueError:
        raise APIError("limit y offset deben ser números enteros.") from None

    if limit < 1 or limit > 100 or offset < 0:
        raise APIError("limit debe estar entre 1 y 100 y offset no puede ser negativo.")

    count = queryset.count()
    results = list(queryset[offset : offset + limit])
    return results, {"count": count, "limit": limit, "offset": offset}
