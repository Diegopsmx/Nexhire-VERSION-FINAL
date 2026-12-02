"""HTTP views for authentication and user management."""

import secrets
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.models import Group, Permission
from django.db import IntegrityError, transaction
from django.http import HttpRequest
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie

from apps.candidates.models import Candidate
from common.api import (
    APIError,
    APIJsonResponse as JsonResponse,
    api_endpoint,
    apply_fields,
    get_record,
    paginate,
    read_json_object,
    save_validated,
)
from common.roles import ADMIN_ROLE, CANDIDATE_ROLE, COMPANY_ROLE
from .models import LegalConsent, SupportMessage

User = get_user_model()
USER_FIELDS = ("email", "first_name", "last_name", "is_staff", "is_active")
ROLE_NAMES = (ADMIN_ROLE, COMPANY_ROLE, CANDIDATE_ROLE)
TERMS_VERSION = "2026-11-17"
PRIVACY_VERSION = "2026-11-17"


def permission_display_name(app_label: str, codename: str) -> str:
    action_labels = {
        "add": "Crear",
        "change": "Editar",
        "delete": "Eliminar",
        "view": "Consultar",
    }
    model_labels = {
        ("applications", "application"): "Postulaciones",
        ("candidates", "candidate"): "Candidatos",
        ("interviews", "interview"): "Entrevistas",
        ("reports", "report"): "Informes",
        ("users", "group"): "Roles y permisos",
        ("users", "user"): "Usuarios",
        ("vacancies", "vacancy"): "Vacantes",
    }
    action, separator, model_name = codename.partition("_")
    if not separator:
        return app_label.title()
    model_label = model_labels.get(
        (app_label, model_name),
        model_name.replace("_", " ").title(),
    )
    return (
        f"{model_label}: "
        f"{action_labels.get(action, action.title())}"
    )


def user_data(user: Any) -> dict[str, Any]:
    groups = list(user.groups.all())
    return {
        "id": user.pk,
        "username": user.get_username(),
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "is_staff": user.is_staff,
        "is_active": user.is_active,
        "roles": [group.name for group in groups],
        "role": next((group.name for group in groups if group.name in ROLE_NAMES), ""),
        "group_ids": [str(group.pk) for group in groups],
        "date_joined": user.date_joined,
    }


def permission_ids(value: Any) -> list[ObjectId]:
    if not isinstance(value, list) or any(
        not isinstance(permission_id, str)
        for permission_id in value
    ):
        raise APIError("permissions debe ser una lista de identificadores de MongoDB.")

    try:
        object_ids = [ObjectId(permission_id) for permission_id in value]
    except InvalidId:
        raise APIError("Uno o más permisos tienen un identificador inválido.") from None

    permissions = list(Permission.objects.filter(pk__in=object_ids))
    if len(permissions) != len(set(object_ids)):
        raise APIError("Uno o más permisos no existen.")
    return [permission.pk for permission in permissions]


def group_ids(value: Any) -> list[ObjectId]:
    if not isinstance(value, list) or any(
        not isinstance(group_id, str)
        for group_id in value
    ):
        raise APIError("group_ids debe ser una lista de identificadores de MongoDB.")

    try:
        object_ids = [ObjectId(group_id) for group_id in value]
    except InvalidId:
        raise APIError("Uno o más roles tienen un identificador inválido.") from None

    groups = list(Group.objects.filter(pk__in=object_ids))
    if len(groups) != len(set(object_ids)):
        raise APIError("Uno o más roles no existen.")
    return [group.pk for group in groups]


def role_data(group: Group) -> dict[str, Any]:
    permissions = group.permissions.select_related("content_type").order_by(
        "content_type__app_label",
        "codename",
    )
    return {
        "id": group.pk,
        "name": group.name,
        "permissions": [str(permission.pk) for permission in permissions],
        "permission_names": [
            {
                "app_label": permission.content_type.app_label,
                "codename": permission.codename,
                "name": permission.name,
                "display_name": permission_display_name(
                    permission.content_type.app_label,
                    permission.codename,
                ),
            }
            for permission in permissions
        ],
    }


def sync_candidate_profile(user: Any) -> None:
    is_candidate = user.groups.filter(name=CANDIDATE_ROLE).exists()
    profile = Candidate.objects.filter(user=user).first()

    if not is_candidate:
        if profile is not None:
            profile.user = None
            profile.save(update_fields=["user"])
        return

    if not user.email:
        raise APIError("Las cuentas de candidato necesitan correo electrónico.")

    profile_by_email = Candidate.objects.filter(email__iexact=user.email).first()
    if profile_by_email and profile_by_email.user_id not in (None, user.pk):
        raise APIError("Ese expediente ya pertenece a otra cuenta.", status=409)

    profile = profile or profile_by_email or Candidate()
    profile.user = user
    profile.email = user.email
    if not profile.full_name:
        profile.full_name = " ".join(
            part for part in (user.first_name, user.last_name) if part
        ) or user.get_username()
    profile.save()


@api_endpoint(["GET"], authenticated=False, staff_only=False)
@ensure_csrf_cookie
def csrf_token(request: HttpRequest) -> JsonResponse:
    return JsonResponse({"csrfToken": get_token(request)})


@api_endpoint(["POST"], authenticated=False, staff_only=False)
def register(request: HttpRequest) -> JsonResponse:
    data = read_json_object(request)
    username = data.get("username")
    email = data.get("email", "")
    password = data.get("password")
    first_name = data.get("first_name", "")
    last_name = data.get("last_name", "")
    terms_accepted = data.get("terms_accepted")

    if not isinstance(username, str) or not username.strip():
        raise APIError("username es obligatorio.")
    if not isinstance(email, str):
        raise APIError("email debe ser texto.")
    if not isinstance(password, str) or not password:
        raise APIError("password es obligatorio.")
    if not isinstance(first_name, str) or not isinstance(last_name, str):
        raise APIError("first_name y last_name deben ser texto.")
    if terms_accepted is not True:
        raise APIError("Debes aceptar los términos y el aviso de privacidad.")
    if set(data) - {
        "username",
        "email",
        "password",
        "first_name",
        "last_name",
        "terms_accepted",
    }:
        raise APIError("La solicitud contiene campos no permitidos.")
    if not email.strip():
        raise APIError("email es obligatorio.")

    username = username.strip()
    email = email.strip().lower()
    if User.objects.filter(email__iexact=email).exists():
        raise APIError("Ya existe una cuenta con ese correo electrónico.", status=409)

    candidate_role = Group.objects.filter(name=CANDIDATE_ROLE).first()
    if candidate_role is None:
        raise APIError(
            "Los roles no están configurados. Ejecuta el comando de configuración.",
            status=503,
        )

    user = User(username=username, email=email, first_name=first_name, last_name=last_name)
    validate_password(password, user)
    user.full_clean(exclude=["password"])
    try:
        with transaction.atomic():
            user = User.objects.create_user(
                username=username,
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
            )
            user.groups.add(candidate_role)
            sync_candidate_profile(user)
            LegalConsent.objects.create(
                user=user,
                terms_version=TERMS_VERSION,
                privacy_version=PRIVACY_VERSION,
            )
    except IntegrityError:
        raise APIError("Ya existe una cuenta con ese nombre de usuario.", status=409) from None

    return JsonResponse(user_data(user), status=201)


@api_endpoint(["POST"], authenticated=False, staff_only=False)
def login_view(request: HttpRequest) -> JsonResponse:
    data = read_json_object(request)
    username = data.get("username")
    password = data.get("password")
    if not isinstance(username, str) or not isinstance(password, str):
        raise APIError("username y password son obligatorios.")

    user = authenticate(request, username=username, password=password)
    if user is None:
        raise APIError("Usuario o contraseña incorrectos.", status=401)

    login(request, user)
    return JsonResponse(user_data(user))


@api_endpoint(["POST"], staff_only=False)
def logout_view(request: HttpRequest) -> JsonResponse:
    logout(request)
    return JsonResponse({"message": "Sesión cerrada."})


@api_endpoint(["GET"], staff_only=False)
def current_user(request: HttpRequest) -> JsonResponse:
    return JsonResponse(user_data(request.user))


@api_endpoint(["GET", "POST"])
def users(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        results = User.objects.order_by("id")
        return JsonResponse(
            {"results": [user_data(user) for user in results[:100]], "count": results.count()}
        )

    data = read_json_object(request)
    requested_role = data.pop("role", None)
    requested_group_ids = data.pop("group_ids", [])
    if requested_role is not None and "group_ids" in data:
        raise APIError("Selecciona un rol o group_ids, no ambos.")
    username = data.get("username")
    password = data.get("password")
    if not isinstance(username, str) or not username.strip():
        raise APIError("username es obligatorio.")
    generated_company_password = (
        requested_role == COMPANY_ROLE and password is None
    )
    if generated_company_password:
        password = secrets.token_urlsafe(24)
    if not isinstance(password, str) or not password:
        raise APIError("password es obligatorio.")

    user = User(username=username.strip())
    apply_fields(
        user,
        {key: value for key, value in data.items() if key not in {"username", "password"}},
        USER_FIELDS,
    )
    validate_password(password, user)
    if requested_role is not None:
        if requested_role not in ROLE_NAMES:
            raise APIError("Selecciona un rol válido.")
        role = Group.objects.filter(name=requested_role).first()
        if role is None:
            raise APIError("El rol seleccionado no está configurado.", status=503)
        resolved_group_ids = [role.pk]
        user.is_staff = requested_role == "Administrador"
    else:
        resolved_group_ids = group_ids(requested_group_ids)
    user.set_password(password)
    user.full_clean()
    try:
        with transaction.atomic():
            user.save()
            user.groups.set(resolved_group_ids)
            sync_candidate_profile(user)
    except IntegrityError:
        raise APIError("Ya existe una cuenta con ese nombre de usuario.", status=409) from None
    response_data = user_data(user)
    if generated_company_password:
        response_data["temporary_password"] = password
    return JsonResponse(response_data, status=201)


@api_endpoint(["GET", "PATCH", "DELETE"], staff_only=False)
def user_detail(request: HttpRequest, pk: str) -> JsonResponse:
    if not request.user.is_staff and str(request.user.pk) != pk:
        raise APIError("No tienes permiso para consultar esta cuenta.", status=403)
    if not request.user.is_staff and request.method == "DELETE":
        raise APIError("No tienes permiso para eliminar esta cuenta.", status=403)

    user = get_record(User, pk)
    if request.method == "GET":
        return JsonResponse(user_data(user))
    if request.method == "DELETE":
        user.delete()
        return JsonResponse({"deleted": pk})

    data = read_json_object(request)
    if not request.user.is_staff and set(data) - {"email", "first_name", "last_name"}:
        raise APIError(
            "Solo puedes actualizar tu nombre, apellido y correo electrónico.",
            status=403,
        )
    requested_role = data.pop("role", None)
    if requested_role is not None and "group_ids" in data:
        raise APIError("Selecciona un rol o group_ids, no ambos.")
    has_group_ids = "group_ids" in data
    requested_group_ids = data.pop("group_ids", None)
    apply_fields(user, data, USER_FIELDS)
    if requested_role is not None:
        if requested_role not in ROLE_NAMES:
            raise APIError("Selecciona un rol válido.")
        role = Group.objects.filter(name=requested_role).first()
        if role is None:
            raise APIError("El rol seleccionado no está configurado.", status=503)
        user.is_staff = requested_role == "Administrador"
    user.full_clean()
    resolved_group_ids = (
        [role.pk]
        if requested_role is not None
        else group_ids(requested_group_ids)
        if has_group_ids
        else None
    )
    with transaction.atomic():
        user.save()
        if resolved_group_ids is not None:
            user.groups.set(resolved_group_ids)
        sync_candidate_profile(user)
    return JsonResponse(user_data(user))


@api_endpoint(["GET", "POST"])
def roles(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        results = Group.objects.order_by("name")
        return JsonResponse(
            {
                "count": results.count(),
                "results": [role_data(role) for role in results[:100]],
            }
        )

    data = read_json_object(request)
    name = data.get("name")
    requested_permissions = data.get("permissions", [])
    if set(data) - {"name", "permissions"}:
        raise APIError("La solicitud contiene campos no permitidos.")
    if not isinstance(name, str) or not name.strip():
        raise APIError("name es obligatorio.")

    resolved_permission_ids = permission_ids(requested_permissions)
    try:
        with transaction.atomic():
            role = Group.objects.create(name=name.strip())
            role.permissions.set(resolved_permission_ids)
    except IntegrityError:
        raise APIError("Ya existe un rol con ese nombre.", status=409) from None
    return JsonResponse(role_data(role), status=201)


@api_endpoint(["GET", "PATCH", "DELETE"])
def role_detail(request: HttpRequest, pk: str) -> JsonResponse:
    role = get_record(Group, pk)
    if request.method == "GET":
        return JsonResponse(role_data(role))
    if request.method == "DELETE":
        role.delete()
        return JsonResponse({"deleted": pk})

    data = read_json_object(request)
    has_permissions = "permissions" in data
    requested_permissions = data.pop("permissions", None)
    if set(data) - {"name"}:
        raise APIError("La solicitud contiene campos no permitidos.")
    if "name" in data:
        if not isinstance(data["name"], str) or not data["name"].strip():
            raise APIError("name no puede estar vacío.")
        role.name = data["name"].strip()
    if has_permissions:
        resolved_permission_ids = permission_ids(requested_permissions)
    try:
        role.full_clean()
        with transaction.atomic():
            role.save()
            if has_permissions:
                role.permissions.set(resolved_permission_ids)
    except IntegrityError:
        raise APIError("Ya existe un rol con ese nombre.", status=409) from None
    return JsonResponse(role_data(role))


@api_endpoint(["GET"])
def available_permissions(request: HttpRequest) -> JsonResponse:
    del request
    permissions = Permission.objects.select_related("content_type").order_by(
        "content_type__app_label",
        "codename",
    )
    return JsonResponse(
        {
            "count": permissions.count(),
            "results": [
                {
                    "id": permission.pk,
                    "app_label": permission.content_type.app_label,
                    "codename": permission.codename,
                    "name": permission.name,
                    "display_name": permission_display_name(
                        permission.content_type.app_label,
                        permission.codename,
                    ),
                }
                for permission in permissions
            ],
        }
    )


def support_message_data(message: SupportMessage) -> dict[str, Any]:
    sender_name = message.sender.get_full_name().strip() or message.sender.get_username()
    return {
        "id": message.pk,
        "sender_name": sender_name,
        "sender_email": message.sender.email,
        "subject": message.subject,
        "message": message.message,
        "status": message.status,
        "created_at": message.created_at,
    }


@api_endpoint(["GET", "POST"], staff_only=False)
def support_messages(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        if not request.user.is_staff:
            raise APIError("Solo el administrador puede consultar los mensajes.", status=403)
        results, pagination = paginate(
            request,
            SupportMessage.objects.select_related("sender"),
        )
        return JsonResponse(
            {**pagination, "results": [support_message_data(item) for item in results]}
        )

    data = read_json_object(request)
    if set(data) != {"subject", "message"}:
        raise APIError("Indica un asunto y un mensaje.")
    subject = data["subject"]
    body = data["message"]
    if not isinstance(subject, str) or not subject.strip():
        raise APIError("El asunto es obligatorio.")
    if not isinstance(body, str) or not body.strip():
        raise APIError("El mensaje es obligatorio.")
    if len(subject.strip()) > 120 or len(body.strip()) > 3000:
        raise APIError(
            "El asunto debe tener hasta 120 caracteres y el mensaje hasta 3000."
        )

    support_message = SupportMessage(
        sender=request.user,
        subject=subject.strip(),
        message=body.strip(),
    )
    save_validated(support_message)
    return JsonResponse(support_message_data(support_message), status=201)


@api_endpoint(["GET", "PATCH"], staff_only=False)
def support_message_detail(request: HttpRequest, pk: str) -> JsonResponse:
    if not request.user.is_staff:
        raise APIError(
            "Solo el administrador puede gestionar los mensajes.",
            status=403,
        )
    support_message = get_record(SupportMessage, pk)
    if request.method == "GET":
        return JsonResponse(support_message_data(support_message))

    data = read_json_object(request)
    if set(data) != {"status"}:
        raise APIError("Solo se puede actualizar el estado del mensaje.")
    status = data["status"]
    if not isinstance(status, str) or status not in SupportMessage.Status.values:
        raise APIError("Selecciona un estado válido.")
    support_message.status = status
    save_validated(support_message)
    return JsonResponse(support_message_data(support_message))
