"""HTTP views for applications and their status."""

from typing import Any

from django.utils import timezone
from django.http import HttpRequest
from django.db import transaction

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
from apps.candidates.models import Candidate
from apps.vacancies.models import Vacancy, VacancyExam
from .models import Application

FIELDS = ("candidate_id", "vacancy_id", "status", "cover_letter")


def application_data(application: Application) -> dict[str, Any]:
    exam = VacancyExam.objects.filter(vacancy=application.vacancy).first()
    return {
        "id": application.pk,
        "candidate_id": application.candidate_id,
        "candidate_name": application.candidate.full_name,
        "vacancy_id": application.vacancy_id,
        "vacancy_title": application.vacancy.title,
        "company_name": (
            application.vacancy.created_by.get_full_name().strip()
            or application.vacancy.created_by.username
            if application.vacancy.created_by
            else "NexHire"
        ),
        "vacancy_department": application.vacancy.department,
        "vacancy_location": application.vacancy.location,
        "status": application.status,
        "cover_letter": application.cover_letter,
        "candidate_email": application.candidate.email,
        "candidate_phone": application.candidate.phone,
        "candidate_summary": application.candidate.summary,
        "candidate_resume_file_name": (
            application.candidate.resume.name.rsplit("/", maxsplit=1)[-1]
            if application.candidate.resume
            else ""
        ),
        "candidate_resume_url": (
            f"/api/candidates/{application.candidate_id}/resume/"
            if application.candidate.resume
            else ""
        ),
        "exam_available": bool(exam and exam.questions),
        "exam_submitted": application.exam_submitted_at is not None,
        "exam_attempts": application.exam_attempts,
        "exam_max_attempts": 2,
        "exam_score": application.exam_score,
        "exam_total": application.exam_total,
        "exam_passed": application.exam_passed,
        "created_at": application.created_at,
        "updated_at": application.updated_at,
    }


@api_endpoint(
    ["GET", "POST"],
    staff_only=False,
    permission_model="applications.application",
)
def applications(request: HttpRequest) -> JsonResponse:
    queryset = Application.objects.select_related("candidate", "vacancy")
    if has_role(request.user, CANDIDATE_ROLE):
        queryset = queryset.filter(candidate__user=request.user)
    elif has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(vacancy__created_by=request.user)

    if request.method == "GET":
        results, pagination = paginate(request, queryset)
        return JsonResponse(
            {**pagination, "results": [application_data(item) for item in results]}
        )

    application = Application()
    data = read_json_object(request)
    if has_role(request.user, CANDIDATE_ROLE):
        if set(data) - {"vacancy_id", "cover_letter"}:
            raise APIError("Solo puedes postularte con tu propia cuenta.")
        candidate = Candidate.objects.filter(user=request.user).first()
        if candidate is None:
            raise APIError("No se encontró tu expediente.", status=403)
        if candidate.status != Candidate.Status.ACTIVE:
            raise APIError("Tu expediente no está activo.", status=403)
        application.candidate = candidate
        apply_fields(application, data, ("vacancy_id", "cover_letter"))
        if application.vacancy.status != Vacancy.Status.OPEN:
            raise APIError("Solo puedes postularte a vacantes abiertas.", status=403)
    elif has_role(request.user, COMPANY_ROLE):
        raise APIError("Las empresas no pueden crear postulaciones.", status=403)
    else:
        apply_fields(application, data, FIELDS)
    save_validated(application)
    return JsonResponse(application_data(application), status=201)


@api_endpoint(
    ["GET", "PATCH", "DELETE"],
    staff_only=False,
    permission_model="applications.application",
)
def application_detail(request: HttpRequest, pk: str) -> JsonResponse:
    queryset = Application.objects.all()
    if has_role(request.user, CANDIDATE_ROLE):
        queryset = queryset.filter(candidate__user=request.user)
    elif has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(vacancy__created_by=request.user)
    application = scoped_record(Application, pk, queryset)
    if request.method == "GET":
        return JsonResponse(application_data(application))
    if request.method == "DELETE":
        application.delete()
        return JsonResponse({"deleted": pk})

    editable_fields = ("status",) if has_role(request.user, COMPANY_ROLE) else FIELDS
    data = read_json_object(request)
    if (
        has_role(request.user, COMPANY_ROLE)
        and data.get("status") == Application.Status.EXAM
    ):
        exam = VacancyExam.objects.filter(vacancy=application.vacancy).first()
        if exam is None or not exam.questions:
            raise APIError("Configura el examen de la vacante antes de invitar al candidato.")
        if application.status != Application.Status.EXAM:
            application.exam_answers = {}
            application.exam_score = None
            application.exam_total = None
            application.exam_attempts = 0
            application.exam_passed = None
            application.exam_submitted_at = None
    apply_fields(application, data, editable_fields)
    save_validated(application)
    return JsonResponse(application_data(application))


def public_exam_questions(questions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "id": question["id"],
            "prompt": question["prompt"],
            "type": question["type"],
            "options": question.get("options", []),
        }
        for question in questions
    ]


@api_endpoint(
    ["GET", "POST"],
    staff_only=False,
    permission_model="applications.application",
)
def application_exam(request: HttpRequest, pk: str) -> JsonResponse:
    queryset = Application.objects.select_related("candidate", "vacancy")
    if has_role(request.user, CANDIDATE_ROLE):
        queryset = queryset.filter(candidate__user=request.user)
    elif has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(vacancy__created_by=request.user)
    application = scoped_record(Application, pk, queryset)
    exam = VacancyExam.objects.filter(vacancy=application.vacancy).first()
    if exam is None or not exam.questions:
        raise APIError("La vacante aún no tiene un examen configurado.", status=404)

    if request.method == "GET":
        if has_role(request.user, CANDIDATE_ROLE):
            if application.status != Application.Status.EXAM:
                raise APIError("No tienes un examen pendiente para esta postulación.", status=403)
            return JsonResponse(
                {
                    "application_id": application.pk,
                    "vacancy_title": application.vacancy.title,
                    "questions": public_exam_questions(exam.questions),
                    "submitted": application.exam_submitted_at is not None,
                    "attempts": application.exam_attempts,
                    "max_attempts": 2,
                    "score": application.exam_score,
                    "total_closed_questions": application.exam_total,
                    "passed": application.exam_passed,
                }
            )
        return JsonResponse(
            {
                "application_id": application.pk,
                "vacancy_title": application.vacancy.title,
                "candidate_name": application.candidate.full_name,
                "questions": exam.questions,
                "answers": application.exam_answers,
                "score": application.exam_score,
                "total_closed_questions": application.exam_total,
                "attempts": application.exam_attempts,
                "passed": application.exam_passed,
                "submitted_at": application.exam_submitted_at,
            }
        )

    if not has_role(request.user, CANDIDATE_ROLE):
        raise APIError("Solo el candidato puede contestar el examen.", status=403)
    data = read_json_object(request)
    responses = data.get("answers")
    if set(data) != {"answers"} or not isinstance(responses, dict):
        raise APIError("Envía las respuestas del examen.")

    with transaction.atomic():
        application = (
            Application.objects.select_for_update()
            .select_related("candidate", "vacancy")
            .get(pk=application.pk)
        )
        exam = VacancyExam.objects.filter(vacancy=application.vacancy).first()
        if exam is None or not exam.questions:
            raise APIError("La vacante aún no tiene un examen configurado.", status=404)
        if application.status != Application.Status.EXAM:
            raise APIError("Este examen no está abierto para respuestas.", status=403)
        if application.exam_attempts >= 2:
            raise APIError("Ya utilizaste los 2 intentos disponibles.", status=409)
        question_ids = {question["id"] for question in exam.questions}
        if set(responses) != question_ids:
            raise APIError("Responde todas las preguntas antes de enviar el examen.")

        normalized_answers: dict[str, str] = {}
        score = 0
        total_closed_questions = 0
        for question in exam.questions:
            answer = responses[question["id"]]
            if not isinstance(answer, str) or not answer.strip():
                raise APIError("Todas las respuestas son obligatorias.")
            if question["type"] == "choice":
                if answer not in question["options"]:
                    raise APIError("Una respuesta de opción múltiple no es válida.")
                total_closed_questions += 1
                if answer == question["correct_answer"]:
                    score += 1
            elif len(answer.strip()) > 2000:
                raise APIError("Las respuestas abiertas no pueden superar 2000 caracteres.")
            normalized_answers[question["id"]] = answer.strip()

        attempt = application.exam_attempts + 1
        percentage = (
            round(score * 100 / total_closed_questions)
            if total_closed_questions
            else None
        )
        passed = percentage >= 70 if percentage is not None else None
        application.exam_answers = normalized_answers
        application.exam_score = score
        application.exam_total = total_closed_questions
        application.exam_attempts = attempt
        application.exam_passed = passed
        application.exam_submitted_at = timezone.now()
        if passed is True or passed is None or attempt >= 2:
            application.status = Application.Status.REVIEW
        save_validated(application)
    return JsonResponse(
        {
            "submitted": True,
            "score": score,
            "total_questions": total_closed_questions,
            "percentage": percentage,
            "passed": passed,
            "attempts": attempt,
            "max_attempts": 2,
            "attempts_remaining": 2 - attempt,
            "retry_allowed": passed is False and attempt < 2,
            "manual_review_required": any(
                question["type"] == "text" for question in exam.questions
            ),
            "status": application.status,
        }
    )


@api_endpoint(
    ["GET"],
    staff_only=False,
    permission_model="applications.application",
)
def application_comparison(request: HttpRequest, pk: str) -> JsonResponse:
    if not has_role(request.user, COMPANY_ROLE):
        raise APIError("Solo la empresa puede consultar la comparación.", status=403)
    application = scoped_record(
        Application,
        pk,
        Application.objects.filter(vacancy__created_by=request.user).select_related(
            "candidate",
            "vacancy",
        ),
    )
    from .services import compare_candidate_to_history

    try:
        comparison = compare_candidate_to_history(application)
    except ValueError as error:
        raise APIError(str(error)) from error
    return JsonResponse(comparison)
