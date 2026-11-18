"""Application and recruitment pipeline models."""

from django.db import models
from django.utils import timezone

from common.models import TimeStampedModel


class Application(TimeStampedModel):
    class Status(models.TextChoices):
        RECEIVED = "received", "Recibida"
        EXAM = "exam", "Examen"
        REVIEW = "review", "En revisión"
        INTERVIEW = "interview", "En entrevista"
        OFFER = "offer", "Oferta"
        HIRED = "hired", "Contratada"
        REJECTED = "rejected", "Rechazada"

    candidate = models.ForeignKey(
        "candidates.Candidate",
        on_delete=models.PROTECT,
        related_name="applications",
    )
    vacancy = models.ForeignKey(
        "vacancies.Vacancy",
        on_delete=models.PROTECT,
        related_name="applications",
    )
    status = models.CharField(
        "estado",
        max_length=12,
        choices=Status.choices,
        default=Status.RECEIVED,
    )
    cover_letter = models.TextField("carta de presentación", blank=True)
    exam_answers = models.JSONField("respuestas del examen", default=dict, blank=True)
    exam_score = models.PositiveSmallIntegerField("aciertos del examen", null=True, blank=True)
    exam_total = models.PositiveSmallIntegerField("preguntas cerradas", null=True, blank=True)
    exam_attempts = models.PositiveSmallIntegerField("intentos del examen", default=0)
    exam_passed = models.BooleanField("examen aprobado", null=True, blank=True)
    exam_submitted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["candidate", "vacancy"],
                name="unique_candidate_vacancy_application",
            )
        ]

    def __str__(self) -> str:
        return f"{self.candidate} - {self.vacancy}"
