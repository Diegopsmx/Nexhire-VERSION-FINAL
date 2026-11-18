"""Candidate profile and resume models."""

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files import File
from django.core.validators import FileExtensionValidator
from django.db import models

from common.models import TimeStampedModel


def validate_resume_size(resume: File) -> None:
    if resume.size > 5 * 1024 * 1024:
        raise ValidationError("El currículum no puede superar 5 MB.")


class Candidate(TimeStampedModel):
    class Status(models.TextChoices):
        ACTIVE = "active", "Activo"
        INACTIVE = "inactive", "Inactivo"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="candidate_profile",
        null=True,
        blank=True,
    )
    full_name = models.CharField("nombre completo", max_length=160)
    email = models.EmailField("correo electrónico", unique=True)
    phone = models.CharField("teléfono", max_length=30, blank=True)
    resume_url = models.URLField("URL del currículum", blank=True)
    resume = models.FileField(
        "currículum",
        upload_to="candidate-resumes/",
        blank=True,
        validators=[
            FileExtensionValidator(["pdf", "doc", "docx"]),
            validate_resume_size,
        ],
    )
    summary = models.TextField("resumen", blank=True)
    status = models.CharField(
        "estado",
        max_length=12,
        choices=Status.choices,
        default=Status.ACTIVE,
    )

    class Meta:
        ordering = ["full_name", "id"]

    def __str__(self) -> str:
        return self.full_name
