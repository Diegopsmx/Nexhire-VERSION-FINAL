"""URL patterns for the applications module."""

from django.urls import path

from . import views

urlpatterns = [
    path("", views.applications, name="applications"),
    path("<str:pk>/exam/", views.application_exam, name="application-exam"),
    path("<str:pk>/comparison/", views.application_comparison, name="application-comparison"),
    path("<str:pk>/", views.application_detail, name="application-detail"),
]
