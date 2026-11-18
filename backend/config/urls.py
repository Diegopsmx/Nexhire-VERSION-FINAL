"""Root URL configuration for the NexHire backend."""

from django.contrib import admin
from django.http import HttpRequest, JsonResponse
from django.urls import include, path


def health_check(_request: HttpRequest) -> JsonResponse:
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health_check, name="health-check"),
    path("api/users/", include("apps.users.urls")),
    path("api/candidates/", include("apps.candidates.urls")),
    path("api/vacancies/", include("apps.vacancies.urls")),
    path("api/applications/", include("apps.applications.urls")),
    path("api/interviews/", include("apps.interviews.urls")),
    path("api/reports/", include("apps.reports.urls")),
]
