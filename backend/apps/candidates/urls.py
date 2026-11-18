"""URL patterns for the candidates module."""

from django.urls import path

from . import views

urlpatterns = [
    path("", views.candidates, name="candidates"),
    path("<str:pk>/resume/", views.candidate_resume, name="candidate-resume"),
    path("<str:pk>/", views.candidate_detail, name="candidate-detail"),
]
