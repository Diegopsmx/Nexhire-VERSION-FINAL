"""HTTP views for candidate records."""

from pathlib import Path
from typing import Any

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import UploadedFile
from django.http import FileResponse, HttpRequest, HttpResponse

from common.api import (
    APIError,
    APIJsonResponse as JsonResponse,
    api_endpoint,
    apply_fields,
    paginate,
    read_json_object,
    scoped_record,
    save_validated,
)
from common.roles import CANDIDATE_ROLE, COMPANY_ROLE, has_role
from apps.applications.models import Application
from .models import Candidate

FIELDS = ("full_name", "email", "phone", "resume_url", "summary", "status")


def candidate_data(candidate: Candidate) -> dict[str, Any]:
    return {
        "id": candidate.pk,
        "full_name": candidate.full_name,
        "email": candidate.email,
        "phone": candidate.phone,
        "resume_url": candidate.resume_url,
        "resume_file_name": Path(candidate.resume.name).name if candidate.resume else "",
        "resume_file_url": (
            f"/api/candidates/{candidate.pk}/resume/" if candidate.resume else ""
        ),
        "resume_download_url": (
            f"/api/candidates/{candidate.pk}/resume/" if candidate.resume else ""
        ),
        "summary": candidate.summary,
        "status": candidate.status,
        "created_at": candidate.created_at,
        "updated_at": candidate.updated_at,
    }


@api_endpoint(["GET", "POST"], staff_only=False, permission_model="candidates.candidate")
def candidates(request: HttpRequest) -> JsonResponse:
    queryset = Candidate.objects.all()
    if has_role(request.user, CANDIDATE_ROLE):
        queryset = queryset.filter(user=request.user)
    elif has_role(request.user, COMPANY_ROLE):
        candidate_ids = Application.objects.filter(
            vacancy__created_by=request.user
        ).values_list("candidate_id", flat=True)
        queryset = queryset.filter(pk__in=candidate_ids)

    if request.method == "GET":
        results, pagination = paginate(request, queryset)
        return JsonResponse(
            {**pagination, "results": [candidate_data(item) for item in results]}
        )

    if has_role(request.user, CANDIDATE_ROLE):
        raise APIError("No puedes crear otro expediente de candidato.")

    candidate = Candidate()
    apply_fields(candidate, read_json_object(request), FIELDS)
    save_validated(candidate)
    return JsonResponse(candidate_data(candidate), status=201)


@api_endpoint(
    ["GET", "PATCH", "DELETE"],
    staff_only=False,
    permission_model="candidates.candidate",
)
def candidate_detail(request: HttpRequest, pk: str) -> JsonResponse:
    queryset = Candidate.objects.all()
    if has_role(request.user, CANDIDATE_ROLE):
        queryset = queryset.filter(user=request.user)
    elif has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(
            applications__vacancy__created_by=request.user
        ).distinct()
    candidate = scoped_record(Candidate, pk, queryset)
    if request.method == "GET":
        return JsonResponse(candidate_data(candidate))
    if request.method == "DELETE":
        candidate.delete()
        return JsonResponse({"deleted": pk})

    is_candidate = has_role(request.user, CANDIDATE_ROLE)
    editable_fields = (
        ("full_name", "phone", "resume_url", "summary")
        if is_candidate
        else FIELDS
    )
    apply_fields(candidate, read_json_object(request), editable_fields)
    save_validated(candidate)
    return JsonResponse(candidate_data(candidate))


def candidate_resume(request: HttpRequest, pk: str) -> HttpResponse:
    if request.method not in {"GET", "POST"}:
        response = JsonResponse({"error": "Método no permitido."}, status=405)
        response["Allow"] = "GET, POST"
        return response
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Debes iniciar sesión."}, status=401)
    permission_action = "change" if request.method == "POST" else "view"
    if not request.user.is_staff and not request.user.has_perm(
        f"candidates.{permission_action}_candidate"
    ):
        return JsonResponse(
            {"error": "No tienes permiso para realizar esta acción."},
            status=403,
        )

    queryset = Candidate.objects.all()
    if has_role(request.user, CANDIDATE_ROLE):
        queryset = queryset.filter(user=request.user)
    elif has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(
            applications__vacancy__created_by=request.user
        ).distinct()
    try:
        candidate = scoped_record(Candidate, pk, queryset)
    except APIError as error:
        return JsonResponse({"error": error.message}, status=error.status)
    if request.method == "POST":
        if not has_role(request.user, CANDIDATE_ROLE):
            return JsonResponse(
                {"error": "Solo el candidato puede actualizar su currículum."},
                status=403,
            )
        unexpected_files = set(request.FILES) - {"resume"}
        uploaded_resume: UploadedFile | None = request.FILES.get("resume")
        if unexpected_files or uploaded_resume is None:
            return JsonResponse(
                {"error": "Selecciona un archivo de currículum válido."},
                status=400,
            )
        try:
            apply_fields(
                candidate,
                request.POST.dict(),
                ("full_name", "phone", "summary"),
            )
            previous_resume = candidate.resume
            candidate.resume = uploaded_resume
            save_validated(candidate)
        except APIError as error:
            return JsonResponse({"error": error.message}, status=error.status)
        except ValidationError as error:
            details = (
                error.message_dict
                if hasattr(error, "message_dict")
                else {"detail": error.messages}
            )
            return JsonResponse({"errors": details}, status=400)
        if previous_resume and previous_resume.name != candidate.resume.name:
            previous_resume.delete(save=False)
        return JsonResponse(candidate_data(candidate))

    if not candidate.resume:
        return JsonResponse(
            {"error": "El candidato aún no ha cargado su currículum."},
            status=404,
        )

    response = FileResponse(candidate.resume.open("rb"), as_attachment=True)
    response["X-Content-Type-Options"] = "nosniff"
    return response
