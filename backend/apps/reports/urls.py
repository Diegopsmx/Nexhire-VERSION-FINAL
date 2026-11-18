"""URL patterns for the reports module."""

from django.urls import path

from . import views

urlpatterns = [
    path("analytics/", views.analytics, name="analytics"),
    path("summary/", views.summary, name="summary"),
    path("", views.reports, name="reports"),
    path("<str:pk>/", views.report_detail, name="report-detail"),
]
