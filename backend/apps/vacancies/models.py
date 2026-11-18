"""Vacancy models and lifecycle states."""

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from common.models import TimeStampedModel


class Vacancy(TimeStampedModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "Borrador"
        OPEN = "open", "Abierta"
        CLOSED = "closed", "Cerrada"

    class EmploymentType(models.TextChoices):
        FULL_TIME = "full_time", "Tiempo completo"
        PART_TIME = "part_time", "Medio tiempo"
        CONTRACT = "contract", "Contrato"
        TEMPORARY = "temporary", "Temporal"

    title = models.CharField("título", max_length=160)
    description = models.TextField("descripción")
    department = models.CharField("área", max_length=120, blank=True)
    location = models.CharField("ubicación", max_length=160, blank=True)
    employment_type = models.CharField(
        "tipo de empleo",
        max_length=12,
        choices=EmploymentType.choices,
        default=EmploymentType.FULL_TIME,
    )
    status = models.CharField(
        "estado",
        max_length=10,
        choices=Status.choices,
        default=Status.DRAFT,
    )
    salary_min = models.DecimalField(
        "salario mínimo",
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
    )
    salary_max = models.DecimalField(
        "salario máximo",
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="created_vacancies",
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["-created_at", "-id"]

    def clean(self) -> None:
        super().clean()
        if (
            self.salary_min is not None
            and self.salary_max is not None
            and self.salary_min > self.salary_max
        ):
            raise ValidationError(
                {"salary_max": "El salario máximo no puede ser menor al mínimo."}
            )

    def __str__(self) -> str:
        return self.title


class VacancyExam(TimeStampedModel):
    vacancy = models.OneToOneField(
        Vacancy,
        on_delete=models.CASCADE,
        related_name="exam",
    )
    questions = models.JSONField("preguntas", default=list, blank=True)

    def __str__(self) -> str:
        return f"Examen - {self.vacancy.title}"


class HistoricalCandidateProfile(TimeStampedModel):
    company = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="historical_candidate_profiles",
    )
    job_title = models.CharField("puesto", max_length=160)
    skills = models.JSONField("habilidades", default=list)
    years_experience = models.DecimalField(
        "años de experiencia",
        max_digits=4,
        decimal_places=1,
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["job_title", "id"]

    def __str__(self) -> str:
        return f"{self.job_title} - {self.company}"
