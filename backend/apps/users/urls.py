"""URL patterns for the users module."""

from django.urls import path

from . import views

urlpatterns = [
    path("csrf/", views.csrf_token, name="csrf-token"),
    path("register/", views.register, name="register"),
    path("login/", views.login_view, name="login"),
    path("logout/", views.logout_view, name="logout"),
    path("me/", views.current_user, name="current-user"),
    path("roles/", views.roles, name="roles"),
    path("roles/<str:pk>/", views.role_detail, name="role-detail"),
    path("permissions/", views.available_permissions, name="available-permissions"),
    path("support/", views.support_messages, name="support-messages"),
    path("support/<str:pk>/", views.support_message_detail, name="support-message-detail"),
    path("", views.users, name="users"),
    path("<str:pk>/", views.user_detail, name="user-detail"),
]
