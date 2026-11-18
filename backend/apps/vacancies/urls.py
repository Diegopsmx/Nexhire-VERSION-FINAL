"""URL patterns for the vacancies module."""

from django.urls import path

from . import views

urlpatterns = [
    path("public/", views.public_vacancies, name="public-vacancies"),
    path("public/<str:pk>/", views.public_vacancy_detail, name="public-vacancy-detail"),
    path("history/template/", views.historical_profiles_template, name="historical-profiles-template"),
    path("history/", views.historical_profiles, name="historical-profiles"),
    path("<str:pk>/exam/generate/", views.generate_vacancy_exam, name="generate-vacancy-exam"),
    path("<str:pk>/exam/import/", views.import_vacancy_exam, name="import-vacancy-exam"),
    path("<str:pk>/exam/template/", views.vacancy_exam_template, name="vacancy-exam-template"),
    path("<str:pk>/exam/", views.vacancy_exam, name="vacancy-exam"),
    path("", views.vacancies, name="vacancies"),
    path("<str:pk>/", views.vacancy_detail, name="vacancy-detail"),
]
