"""HTTP views for recruitment statistics and saved reports."""

from datetime import date, datetime, time, timedelta
from typing import Any

from django.http import HttpRequest
from django.utils import timezone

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
from common.roles import COMPANY_ROLE, has_role
from apps.applications.models import Application
from apps.candidates.models import Candidate
from apps.interviews.models import Interview
from apps.vacancies.models import Vacancy
from .models import Report

FIELDS = ("title", "report_type", "filters")


def report_data(report: Report) -> dict[str, Any]:
    return {
        "id": report.pk,
        "title": report.title,
        "report_type": report.report_type,
        "filters": report.filters,
        "created_by_id": report.created_by_id,
        "created_at": report.created_at,
        "updated_at": report.updated_at,
    }


@api_endpoint(["GET"], staff_only=False, permission_model="reports.report")
def summary(request: HttpRequest) -> JsonResponse:
    applications = Application.objects.all()
    vacancies = Vacancy.objects.all()
    interviews = Interview.objects.all()
    candidates = Candidate.objects.all()
    if has_role(request.user, COMPANY_ROLE):
        applications = applications.filter(vacancy__created_by=request.user)
        vacancies = vacancies.filter(created_by=request.user)
        interviews = interviews.filter(application__vacancy__created_by=request.user)
        candidates = candidates.filter(
            applications__vacancy__created_by=request.user
        ).distinct()
    return JsonResponse(
        {
            "candidates": candidates.count(),
            "active_vacancies": vacancies.filter(status=Vacancy.Status.OPEN).count(),
            "applications": applications.count(),
            "interviews": interviews.count(),
            "hired_applications": applications.filter(
                status=Application.Status.HIRED
            ).count(),
        }
    )


@api_endpoint(["GET"], staff_only=False, permission_model="reports.report")
def analytics(request: HttpRequest) -> JsonResponse:
    period = request.GET.get("period", "week")
    if period not in {"week", "month"}:
        raise APIError("period debe ser week o month.")

    today = timezone.localdate()
    if period == "week":
        current_start = today - timedelta(days=today.weekday())
        period_starts = [
            current_start - timedelta(weeks=offset)
            for offset in range(11, -1, -1)
        ]
        next_start = current_start + timedelta(days=7)
        bucket_for = lambda value: value - timedelta(days=value.weekday())
        labels = [f"Sem. {start:%d/%m}" for start in period_starts]
    else:
        current_start = today.replace(day=1)
        period_starts = []
        year, month = current_start.year, current_start.month
        for offset in range(11, -1, -1):
            absolute_month = year * 12 + month - 1 - offset
            bucket_year, month_index = divmod(absolute_month, 12)
            period_starts.append(date(bucket_year, month_index + 1, 1))
        next_start = (
            date(year + 1, 1, 1)
            if month == 12
            else date(year, month + 1, 1)
        )
        bucket_for = lambda value: value.replace(day=1)
        month_names = (
            "Enero",
            "Febrero",
            "Marzo",
            "Abril",
            "Mayo",
            "Junio",
            "Julio",
            "Agosto",
            "Septiembre",
            "Octubre",
            "Noviembre",
            "Diciembre",
        )
        labels = [month_names[start.month - 1] for start in period_starts]

    end_date = next_start
    start_datetime = timezone.make_aware(
        datetime.combine(period_starts[0], time.min),
        timezone.get_current_timezone(),
    )
    end_datetime = timezone.make_aware(
        datetime.combine(end_date, time.min),
        timezone.get_current_timezone(),
    )
    start_keys = set(period_starts)
    buckets = {
        start: {"label": label, "applications": 0, "interviews": 0, "hires": 0}
        for start, label in zip(period_starts, labels)
    }
    positions: dict[str, dict[str, Any]] = {}

    applications = Application.objects.filter(
        created_at__gte=start_datetime,
        created_at__lt=end_datetime,
    ).select_related("vacancy")
    if has_role(request.user, COMPANY_ROLE):
        applications = applications.filter(vacancy__created_by=request.user)
    for application in applications:
        bucket = bucket_for(timezone.localtime(application.created_at).date())
        position = positions.setdefault(
            str(application.vacancy_id),
            {
                "vacancy_id": str(application.vacancy_id),
                "vacancy_title": application.vacancy.title,
                "applications": 0,
                "interviews": 0,
                "hires": 0,
            },
        )
        if bucket in start_keys:
            buckets[bucket]["applications"] += 1
            position["applications"] += 1

    hired_applications = Application.objects.filter(
        status=Application.Status.HIRED,
        updated_at__gte=start_datetime,
        updated_at__lt=end_datetime,
    ).select_related("vacancy")
    if has_role(request.user, COMPANY_ROLE):
        hired_applications = hired_applications.filter(
            vacancy__created_by=request.user
        )
    for application in hired_applications:
        bucket = bucket_for(timezone.localtime(application.updated_at).date())
        if bucket not in start_keys:
            continue
        buckets[bucket]["hires"] += 1
        position = positions.setdefault(
            str(application.vacancy_id),
            {
                "vacancy_id": str(application.vacancy_id),
                "vacancy_title": application.vacancy.title,
                "applications": 0,
                "interviews": 0,
                "hires": 0,
            },
        )
        position["hires"] += 1

    interviews = Interview.objects.filter(
        scheduled_at__gte=start_datetime,
        scheduled_at__lt=end_datetime,
    ).select_related("application__vacancy")
    if has_role(request.user, COMPANY_ROLE):
        interviews = interviews.filter(
            application__vacancy__created_by=request.user
        )
    for interview in interviews:
        bucket = bucket_for(timezone.localtime(interview.scheduled_at).date())
        if bucket not in start_keys:
            continue
        buckets[bucket]["interviews"] += 1
        vacancy = interview.application.vacancy
        position = positions.setdefault(
            str(vacancy.pk),
            {
                "vacancy_id": str(vacancy.pk),
                "vacancy_title": vacancy.title,
                "applications": 0,
                "interviews": 0,
                "hires": 0,
            },
        )
        position["interviews"] += 1

    timeline = [buckets[start] for start in period_starts]
    position_comparison = sorted(
        positions.values(),
        key=lambda item: (-item["applications"], item["vacancy_title"].casefold()),
    )[:10]
    return JsonResponse(
        {
            "period": period,
            "start_date": period_starts[0],
            "end_date": end_date - timedelta(days=1),
            "timeline": timeline,
            "positions": position_comparison,
            "totals": {
                metric: sum(bucket[metric] for bucket in timeline)
                for metric in ("applications", "interviews", "hires")
            },
        }
    )


@api_endpoint(["GET", "POST"], staff_only=False, permission_model="reports.report")
def reports(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        queryset = Report.objects.select_related("created_by")
        if has_role(request.user, COMPANY_ROLE):
            queryset = queryset.filter(created_by=request.user)
        results, pagination = paginate(
            request,
            queryset,
        )
        return JsonResponse({**pagination, "results": [report_data(item) for item in results]})

    report = Report(created_by=request.user)
    apply_fields(report, read_json_object(request), FIELDS)
    if not isinstance(report.filters, dict):
        raise APIError("filters debe ser un objeto JSON.")
    save_validated(report)
    return JsonResponse(report_data(report), status=201)


@api_endpoint(
    ["GET", "PATCH", "DELETE"],
    staff_only=False,
    permission_model="reports.report",
)
def report_detail(request: HttpRequest, pk: str) -> JsonResponse:
    queryset = Report.objects.all()
    if has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(created_by=request.user)
    report = scoped_record(Report, pk, queryset)
    if request.method == "GET":
        return JsonResponse(report_data(report))
    if request.method == "DELETE":
        report.delete()
        return JsonResponse({"deleted": pk})

    apply_fields(report, read_json_object(request), FIELDS)
    if not isinstance(report.filters, dict):
        raise APIError("filters debe ser un objeto JSON.")
    save_validated(report)
    return JsonResponse(report_data(report))
