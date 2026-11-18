"""Saved report definitions."""

from django.conf import settings
from django.db import models

from common.models import TimeStampedModel


class Report(TimeStampedModel):
    class ReportType(models.TextChoices):
        SUMMARY = "summary", "Resumen general"
        CANDIDATES = "candidates", "Candidatos"
        VACANCIES = "vacancies", "Vacantes"
        APPLICATIONS = "applications", "Postulaciones"
        INTERVIEWS = "interviews", "Entrevistas"

    title = models.CharField("título", max_length=160)
    report_type = models.CharField(
        "tipo de informe",
        max_length=16,
        choices=ReportType.choices,
        default=ReportType.SUMMARY,
    )
    filters = models.JSONField("filtros", default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="saved_reports",
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return self.title
