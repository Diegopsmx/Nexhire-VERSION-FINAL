"""Create a small set of public technology vacancies for local development."""

from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import BaseCommand

from apps.vacancies.models import Vacancy
from common.roles import COMPANY_ROLE

SAMPLE_VACANCIES = (
    {
        "title": "Desarrollador/a Frontend React",
        "department": "Ingeniería de software",
        "location": "Remoto - México",
        "employment_type": Vacancy.EmploymentType.FULL_TIME,
        "salary_min": Decimal("35000"),
        "salary_max": Decimal("50000"),
        "description": (
            "Construye interfaces web accesibles y responsivas con React y "
            "TypeScript. Colabora con diseño y backend para entregar nuevas "
            "funcionalidades y mejorar la experiencia de usuario."
        ),
    },
    {
        "title": "Desarrollador/a Backend Python",
        "department": "Plataforma y APIs",
        "location": "Ciudad de México / Híbrido",
        "employment_type": Vacancy.EmploymentType.FULL_TIME,
        "salary_min": Decimal("40000"),
        "salary_max": Decimal("60000"),
        "description": (
            "Diseña y mantiene APIs y servicios con Python y Django. "
            "Participa en decisiones de arquitectura, pruebas automatizadas "
            "e integración con bases de datos."
        ),
    },
    {
        "title": "Ingeniero/a de software Full Stack",
        "department": "Producto",
        "location": "Remoto - México",
        "employment_type": Vacancy.EmploymentType.FULL_TIME,
        "salary_min": Decimal("45000"),
        "salary_max": Decimal("70000"),
        "description": (
            "Desarrolla funcionalidades de extremo a extremo con "
            "JavaScript/TypeScript, React y servicios backend. Trabaja con "
            "el equipo de producto en entregas iterativas y mantenibles."
        ),
    },
    {
        "title": "QA Automation Engineer",
        "department": "Calidad de software",
        "location": "Guadalajara / Híbrido",
        "employment_type": Vacancy.EmploymentType.FULL_TIME,
        "salary_min": Decimal("30000"),
        "salary_max": Decimal("45000"),
        "description": (
            "Diseña y ejecuta pruebas automatizadas para aplicaciones web y "
            "APIs. Ayuda a integrar controles de calidad en los pipelines de "
            "entrega continua."
        ),
    },
    {
        "title": "Ingeniero/a DevOps y Cloud",
        "department": "Infraestructura",
        "location": "Remoto - México",
        "employment_type": Vacancy.EmploymentType.FULL_TIME,
        "salary_min": Decimal("45000"),
        "salary_max": Decimal("70000"),
        "description": (
            "Automatiza infraestructura y despliegues en la nube. Colabora "
            "en observabilidad, seguridad operativa y confiabilidad de los "
            "servicios de producción."
        ),
    },
    {
        "title": "Analista de datos",
        "department": "Datos y analítica",
        "location": "Monterrey / Híbrido",
        "employment_type": Vacancy.EmploymentType.FULL_TIME,
        "salary_min": Decimal("28000"),
        "salary_max": Decimal("42000"),
        "description": (
            "Transforma datos en métricas y reportes útiles para el negocio. "
            "Consulta bases de datos con SQL y desarrolla tableros para "
            "apoyar decisiones de producto y operación."
        ),
    },
)


class Command(BaseCommand):
    help = "Agrega vacantes tecnológicas de ejemplo sin duplicar registros existentes."

    def handle(self, *args, **options) -> None:
        del args, options
        created_count = 0
        company_user = (
            get_user_model()
            .objects.filter(groups__name=COMPANY_ROLE)
            .order_by("username")
            .first()
        )
        for vacancy_data in SAMPLE_VACANCIES:
            vacancy, created = Vacancy.objects.get_or_create(
                title=vacancy_data["title"],
                defaults={
                    **vacancy_data,
                    "status": Vacancy.Status.OPEN,
                    "created_by": company_user,
                },
            )
            created_count += int(created)
            if not created and vacancy.created_by_id is None and company_user is not None:
                vacancy.created_by = company_user
                vacancy.save(update_fields=["created_by"])

        self.stdout.write(
            self.style.SUCCESS(
                f"Vacantes tecnológicas listas: {created_count} nuevas; "
                f"{len(SAMPLE_VACANCIES) - created_count} ya existían."
            )
        )
