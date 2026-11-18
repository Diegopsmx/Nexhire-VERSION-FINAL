"""Names and helpers for the built-in NexHire roles."""

from typing import Any

ADMIN_ROLE = "Administrador"
CANDIDATE_ROLE = "Candidato"
COMPANY_ROLE = "Empresa"


def has_role(user: Any, role_name: str) -> bool:
    return (
        user.is_authenticated
        and not user.is_staff
        and user.groups.filter(name=role_name).exists()
    )
