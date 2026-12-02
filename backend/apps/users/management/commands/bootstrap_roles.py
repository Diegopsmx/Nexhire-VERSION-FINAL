"""Create NexHire's built-in roles and local demo accounts."""

import secrets
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group, Permission
from django.core.management import BaseCommand, CommandError
from django.db import IntegrityError, transaction

from apps.candidates.models import Candidate
from common.roles import ADMIN_ROLE, CANDIDATE_ROLE, COMPANY_ROLE

ROLE_PERMISSIONS = {
    CANDIDATE_ROLE: {
        "candidates": ("view_candidate", "change_candidate"),
        "vacancies": ("view_vacancy",),
        "applications": ("view_application", "add_application"),
        "interviews": ("view_interview",),
    },
    COMPANY_ROLE: {
        "candidates": ("view_candidate",),
        "vacancies": ("view_vacancy", "add_vacancy", "change_vacancy"),
        "applications": ("view_application", "change_application"),
        "interviews": ("view_interview", "add_interview", "change_interview"),
        "reports": ("view_report", "add_report", "change_report"),
    },
}

DEMO_ACCOUNTS = (
    {
        "username": "admin",
        "email": "admin@nexhire.local",
        "first_name": "Administrador",
        "last_name": "NexHire",
        "role": ADMIN_ROLE,
        "is_staff": True,
        "is_superuser": True,
    },
    {
        "username": "empresa",
        "email": "empresa@nexhire.local",
        "first_name": "Empresa",
        "last_name": "Demo",
        "role": COMPANY_ROLE,
        "is_staff": False,
        "is_superuser": False,
    },
    {
        "username": "candidato",
        "email": "candidato@nexhire.local",
        "first_name": "Candidato",
        "last_name": "Demo",
        "role": CANDIDATE_ROLE,
        "is_staff": False,
        "is_superuser": False,
    },
)


class Command(BaseCommand):
    help = "Crea los roles base y cuentas locales de demostración."

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--roles-only",
            action="store_true",
            help="Configura los roles sin crear cuentas de demostración.",
        )

    def handle(self, *args, **options) -> None:
        del args
        User = get_user_model()
        created_credentials: list[tuple[str, str, str]] = []

        try:
            with transaction.atomic():
                roles = {
                    name: Group.objects.get_or_create(name=name)[0]
                    for name in (ADMIN_ROLE, CANDIDATE_ROLE, COMPANY_ROLE)
                }
                roles[ADMIN_ROLE].permissions.set(Permission.objects.all())

                for role_name, app_permissions in ROLE_PERMISSIONS.items():
                    permissions = []
                    for app_label, codenames in app_permissions.items():
                        for codename in codenames:
                            try:
                                permissions.append(
                                    Permission.objects.get(
                                        content_type__app_label=app_label,
                                        codename=codename,
                                    )
                                )
                            except Permission.DoesNotExist as error:
                                raise CommandError(
                                    f"No existe el permiso {app_label}.{codename}. "
                                    "Ejecuta primero las migraciones."
                                ) from error
                    roles[role_name].permissions.set(permissions)

                if not options["roles_only"]:
                    for account in DEMO_ACCOUNTS:
                        password = self.ensure_account(User, roles, account)
                        if password is not None:
                            created_credentials.append(
                                (account["username"], account["email"], password)
                            )

                    candidate_user = User.objects.get(username="candidato")
                    Candidate.objects.update_or_create(
                        user=candidate_user,
                        defaults={
                            "full_name": "Candidato Demo",
                            "email": candidate_user.email,
                        },
                    )
        except IntegrityError as error:
            raise CommandError(
                "No se pudieron crear las cuentas. Verifica que los correos de "
                "demostración no estén asignados a otros expedientes."
            ) from error

        credentials_path = Path(settings.BASE_DIR) / ".demo-credentials.txt"
        if options["roles_only"]:
            self.stdout.write(self.style.SUCCESS("Roles de NexHire listos."))
        elif created_credentials:
            existing = credentials_path.read_text(encoding="utf-8") if credentials_path.exists() else ""
            if not existing:
                existing = (
                    "Credenciales locales de NexHire. No compartir ni subir a Git.\n\n"
                )
            additions = [
                f"Usuario: {username}\nCorreo: {email}\nContraseña: {password}\n"
                for username, email, password in created_credentials
            ]
            credentials_path.write_text(
                existing.rstrip() + "\n\n" + "\n".join(additions),
                encoding="utf-8",
            )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Se guardaron las contraseñas nuevas en {credentials_path}."
                )
            )
        else:
            self.stdout.write(
                f"Las cuentas ya existían; no se cambiaron contraseñas. "
                f"Consulta {credentials_path} o usa changepassword."
            )

        self.stdout.write(self.style.SUCCESS("Roles y cuentas de NexHire listos."))

    @staticmethod
    def ensure_account(User, roles, account: dict[str, object]) -> str | None:
        username = str(account["username"])
        email = str(account["email"])
        user = User.objects.filter(username=username).first()
        if user is not None and user.email != email:
            raise CommandError(
                f"El usuario {username!r} ya existe con otro correo; "
                "no se modificó por seguridad."
            )
        if user is None and User.objects.filter(email__iexact=email).exists():
            raise CommandError(
                f"El correo {email!r} ya pertenece a otra cuenta."
            )

        password = None
        if user is None:
            password = secrets.token_urlsafe(24)
            user = User.objects.create_user(
                username=username,
                email=email,
                password=password,
            )

        user.first_name = str(account["first_name"])
        user.last_name = str(account["last_name"])
        user.is_staff = bool(account["is_staff"])
        user.is_superuser = bool(account["is_superuser"])
        user.is_active = True
        user.save()
        user.groups.set([roles[str(account["role"])]])
        return password
