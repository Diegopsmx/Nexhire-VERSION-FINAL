"""HTTP views for interviews and evaluations."""

from typing import Any

from django.http import HttpRequest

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
from .models import Interview

FIELDS = (
    "application_id",
    "scheduled_at",
    "interviewer_id",
    "format",
    "location",
    "meeting_url",
    "notes",
    "evaluation",
    "status",
)


def interview_data(interview: Interview, *, candidate_view: bool = False) -> dict[str, Any]:
    data = {
        "id": interview.pk,
        "application_id": interview.application_id,
        "scheduled_at": interview.scheduled_at,
        "interviewer_id": interview.interviewer_id,
        "format": interview.format,
        "location": interview.location,
        "meeting_url": interview.meeting_url,
        "notes": interview.notes,
        "evaluation": interview.evaluation,
        "status": interview.status,
        "created_at": interview.created_at,
        "updated_at": interview.updated_at,
    }
    if candidate_view:
        for field in ("interviewer_id", "notes", "evaluation"):
            data.pop(field)
    return data


@api_endpoint(["GET", "POST"], staff_only=False, permission_model="interviews.interview")
def interviews(request: HttpRequest) -> JsonResponse:
    queryset = Interview.objects.select_related("application", "interviewer")
    if has_role(request.user, CANDIDATE_ROLE):
        queryset = queryset.filter(application__candidate__user=request.user)
    elif has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(application__vacancy__created_by=request.user)

    if request.method == "GET":
        results, pagination = paginate(request, queryset)
        return JsonResponse(
            {
                **pagination,
                "results": [
                    interview_data(
                        item,
                        candidate_view=has_role(request.user, CANDIDATE_ROLE),
                    )
                    for item in results
                ],
            }
        )

    if has_role(request.user, CANDIDATE_ROLE):
        raise APIError("Los candidatos solo pueden consultar sus entrevistas.", status=403)

    interview = Interview()
    apply_fields(interview, read_json_object(request), FIELDS)
    if has_role(request.user, COMPANY_ROLE):
        if interview.application.vacancy.created_by_id != request.user.pk:
            raise APIError("La postulación no pertenece a tu empresa.", status=404)
        interview.interviewer = request.user
    save_validated(interview)
    return JsonResponse(interview_data(interview), status=201)


@api_endpoint(
    ["GET", "PATCH", "DELETE"],
    staff_only=False,
    permission_model="interviews.interview",
)
def interview_detail(request: HttpRequest, pk: str) -> JsonResponse:
    queryset = Interview.objects.all()
    if has_role(request.user, CANDIDATE_ROLE):
        queryset = queryset.filter(application__candidate__user=request.user)
    elif has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(application__vacancy__created_by=request.user)
    interview = scoped_record(Interview, pk, queryset)
    if request.method == "GET":
        return JsonResponse(
            interview_data(
                interview,
                candidate_view=has_role(request.user, CANDIDATE_ROLE),
            )
        )
    if request.method == "DELETE":
        interview.delete()
        return JsonResponse({"deleted": pk})

    editable_fields = (
        tuple(field for field in FIELDS if field not in {"application_id", "interviewer_id"})
        if has_role(request.user, COMPANY_ROLE)
        else FIELDS
    )
    apply_fields(interview, read_json_object(request), editable_fields)
    save_validated(interview)
    return JsonResponse(interview_data(interview))
