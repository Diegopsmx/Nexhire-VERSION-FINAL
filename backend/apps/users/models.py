"""User support and legal-consent records."""

from django.conf import settings
from django.db import models
from django.utils import timezone

from common.models import TimeStampedModel


class LegalConsent(TimeStampedModel):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="legal_consents",
    )
    terms_version = models.CharField(max_length=32)
    privacy_version = models.CharField(max_length=32)
    accepted_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("user", "terms_version", "privacy_version"),
                name="unique_user_legal_consent_version",
            )
        ]


class SupportMessage(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "pending", "Pendiente"
        IN_REVIEW = "in_review", "En revisión"
        RESOLVED = "resolved", "Atendido"

    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="support_messages",
    )
    subject = models.CharField("asunto", max_length=120)
    message = models.TextField("mensaje", max_length=3000)
    status = models.CharField(
        "estado",
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
    )

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.subject} - {self.sender}"
