"""Interview scheduling and evaluation models."""

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from common.models import TimeStampedModel


class Interview(TimeStampedModel):
    class Status(models.TextChoices):
        SCHEDULED = "scheduled", "Programada"
        COMPLETED = "completed", "Completada"
        CANCELED = "canceled", "Cancelada"

    class Format(models.TextChoices):
        IN_PERSON = "in_person", "Presencial"
        VIDEO = "video", "Videollamada"
        PHONE = "phone", "Telefónica"

    application = models.ForeignKey(
        "applications.Application",
        on_delete=models.CASCADE,
        related_name="interviews",
    )
    scheduled_at = models.DateTimeField("fecha y hora")
    interviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="interviews",
        null=True,
        blank=True,
    )
    format = models.CharField(
        "modalidad",
        max_length=10,
        choices=Format.choices,
        default=Format.VIDEO,
    )
    location = models.CharField("ubicación", max_length=200, blank=True)
    meeting_url = models.URLField("enlace de la reunión", blank=True)
    notes = models.TextField("notas", blank=True)
    evaluation = models.PositiveSmallIntegerField(
        "evaluación",
        null=True,
        blank=True,
    )
    status = models.CharField(
        "estado",
        max_length=10,
        choices=Status.choices,
        default=Status.SCHEDULED,
    )

    class Meta:
        ordering = ["scheduled_at", "id"]

    def clean(self) -> None:
        super().clean()
        if self.evaluation is not None and not 1 <= self.evaluation <= 5:
            raise ValidationError(
                {"evaluation": "La evaluación debe estar entre 1 y 5."}
            )

    def __str__(self) -> str:
        return f"Entrevista {self.pk or ''} - {self.application}"
