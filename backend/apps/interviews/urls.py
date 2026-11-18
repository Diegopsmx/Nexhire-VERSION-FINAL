"""URL patterns for the interviews module."""

from django.urls import path

from . import views

urlpatterns = [
    path("", views.interviews, name="interviews"),
    path("<str:pk>/", views.interview_detail, name="interview-detail"),
]
