from django.apps import AppConfig


class InterviewsConfig(AppConfig):
    default_auto_field = "django_mongodb_backend.fields.ObjectIdAutoField"
    name = "apps.interviews"
    label = "interviews"
