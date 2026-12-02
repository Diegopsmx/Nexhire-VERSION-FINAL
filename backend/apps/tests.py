"""Integration tests for the recruitment API modules."""

import json
import tempfile
from io import BytesIO

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group, Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from docx import Document

from apps.applications.models import Application
from apps.applications.services import job_titles_are_similar
from apps.candidates.models import Candidate
from apps.interviews.models import Interview
from apps.users.models import LegalConsent, SupportMessage
from apps.vacancies.models import HistoricalCandidateProfile, Vacancy, VacancyExam
from common.roles import CANDIDATE_ROLE, COMPANY_ROLE


class RecruitmentAPITests(TestCase):
    @classmethod
    def setUpTestData(cls) -> None:
        user_model = get_user_model()
        cls.staff_user = user_model.objects.create_user(
            username="recruiter",
            password="Secure-Test-Password-2026!",
            is_staff=True,
        )

    def setUp(self) -> None:
        self.client.force_login(self.staff_user)

    def post_json(self, url: str, data: dict[str, object]):
        return self.client.post(
            url,
            data=json.dumps(data),
            content_type="application/json",
        )

    def test_similar_full_stack_job_titles_are_matched(self) -> None:
        self.assertTrue(
            job_titles_are_similar(
                "Desarrollador Full Stack",
                "Ingeniero/a de software Full Stack",
            )
        )

    def create_role_user(
        self,
        role_name: str,
        username: str,
        email: str,
        permission_map: dict[str, tuple[str, ...]],
    ):
        role, _ = Group.objects.get_or_create(name=role_name)
        permissions = [
            Permission.objects.get(
                content_type__app_label=app_label,
                codename=codename,
            )
            for app_label, codenames in permission_map.items()
            for codename in codenames
        ]
        role.permissions.set(permissions)
        user = get_user_model().objects.create_user(
            username=username,
            email=email,
            password="Secure-Test-Password-2026!",
        )
        user.groups.add(role)
        return user

    def test_candidate_vacancy_application_and_interview_crud(self) -> None:
        candidate_response = self.post_json(
            "/api/candidates/",
            {"full_name": "Ana Pérez", "email": "ana@example.com"},
        )
        self.assertEqual(candidate_response.status_code, 201)
        candidate_id = candidate_response.json()["id"]

        vacancy_response = self.post_json(
            "/api/vacancies/",
            {
                "title": "Desarrolladora",
                "description": "Desarrollo de producto.",
                "status": "open",
            },
        )
        self.assertEqual(vacancy_response.status_code, 201)
        vacancy_id = vacancy_response.json()["id"]

        application_response = self.post_json(
            "/api/applications/",
            {"candidate_id": candidate_id, "vacancy_id": vacancy_id},
        )
        self.assertEqual(application_response.status_code, 201)
        application_id = application_response.json()["id"]
        self.assertEqual(application_response.json()["candidate_name"], "Ana Pérez")
        self.assertEqual(
            application_response.json()["vacancy_title"],
            "Desarrolladora",
        )

        interview_response = self.post_json(
            "/api/interviews/",
            {
                "application_id": application_id,
                "scheduled_at": "2026-11-17T10:00:00Z",
                "evaluation": 4,
            },
        )
        self.assertEqual(interview_response.status_code, 201)
        interview_id = interview_response.json()["id"]

        update_response = self.client.patch(
            f"/api/applications/{application_id}/",
            data=json.dumps({"status": "interview"}),
            content_type="application/json",
        )
        self.assertEqual(update_response.status_code, 200)
        self.assertEqual(update_response.json()["status"], "interview")

        delete_response = self.client.delete(f"/api/interviews/{interview_id}/")
        self.assertEqual(delete_response.status_code, 200)
        self.assertEqual(
            self.client.get("/api/candidates/?limit=10").json()["count"],
            1,
        )

    def test_report_crud_and_live_summary(self) -> None:
        response = self.post_json(
            "/api/reports/",
            {
                "title": "Resumen mensual",
                "report_type": "summary",
                "filters": {"period": "month"},
            },
        )
        self.assertEqual(response.status_code, 201)

        summary = self.client.get("/api/reports/summary/")
        self.assertEqual(summary.status_code, 200)
        self.assertEqual(summary.json()["candidates"], 0)
        self.assertEqual(summary.json()["applications"], 0)

        invalid_filters = self.post_json(
            "/api/reports/",
            {"title": "Filtros inválidos", "filters": ["month"]},
        )
        self.assertEqual(invalid_filters.status_code, 400)

    def test_public_vacancies_only_expose_open_jobs(self) -> None:
        open_vacancy = Vacancy.objects.create(
            title="Vacante pública",
            description="Descripción pública.",
            status=Vacancy.Status.OPEN,
            created_by=self.staff_user,
        )
        draft_vacancy = Vacancy.objects.create(
            title="Vacante en borrador",
            description="No debe publicarse.",
            status=Vacancy.Status.DRAFT,
            created_by=self.staff_user,
        )
        self.client.logout()

        listing = self.client.get("/api/vacancies/public/")
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.json()["count"], 1)
        self.assertEqual(listing.json()["results"][0]["id"], str(open_vacancy.pk))
        self.assertEqual(listing.json()["results"][0]["company_name"], "recruiter")
        self.assertNotIn("created_by_id", listing.json()["results"][0])

        detail = self.client.get(f"/api/vacancies/public/{open_vacancy.pk}/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["title"], "Vacante pública")
        self.assertEqual(
            self.client.get(f"/api/vacancies/public/{draft_vacancy.pk}/").status_code,
            404,
        )
        self.assertEqual(
            self.client.get("/api/vacancies/").status_code,
            401,
        )
        self.assertEqual(
            self.post_json(
                "/api/vacancies/",
                {"title": "No autorizada", "description": "Privada."},
            ).status_code,
            401,
        )

    def test_seed_vacancies_adds_technology_jobs_once(self) -> None:
        company = self.create_role_user(
            COMPANY_ROLE,
            "seed-company",
            "seed-company@example.com",
            {},
        )
        call_command("seed_vacancies")
        call_command("seed_vacancies")

        self.assertEqual(Vacancy.objects.count(), 6)
        self.assertEqual(
            Vacancy.objects.filter(status=Vacancy.Status.OPEN).count(),
            6,
        )
        self.assertTrue(
            Vacancy.objects.filter(title="Desarrollador/a Frontend React").exists()
        )
        self.assertTrue(
            Vacancy.objects.filter(title="Ingeniero/a DevOps y Cloud").exists()
        )
        self.assertEqual(
            Vacancy.objects.filter(created_by=company).count(),
            6,
        )

    def test_bootstrap_roles_only_does_not_create_demo_accounts(self) -> None:
        call_command("bootstrap_roles", "--roles-only")

        self.assertTrue(Group.objects.filter(name=COMPANY_ROLE).exists())
        self.assertTrue(Group.objects.filter(name=CANDIDATE_ROLE).exists())
        self.assertFalse(
            get_user_model().objects.filter(
                username__in=("admin", "empresa", "candidato")
            ).exists()
        )

    def test_user_registration_login_current_user_and_logout(self) -> None:
        candidate_role = Group.objects.create(name=CANDIDATE_ROLE)
        candidate_role.permissions.set(
            Permission.objects.filter(
                content_type__app_label__in=(
                    "candidates",
                    "vacancies",
                    "applications",
                    "interviews",
                ),
                codename__in=(
                    "view_candidate",
                    "change_candidate",
                    "view_vacancy",
                    "view_application",
                    "add_application",
                    "view_interview",
                ),
            )
        )
        self.client.logout()
        registration = self.post_json(
            "/api/users/register/",
            {
                "username": "new-recruiter",
                "email": "new@example.com",
                "password": "NexHire-Secure-Password-2026!",
                "first_name": "Nuevo",
                "terms_accepted": True,
            },
        )
        self.assertEqual(registration.status_code, 201)
        self.assertNotIn("password", registration.json())
        self.assertEqual(registration.json()["roles"], [CANDIDATE_ROLE])
        self.assertTrue(
            Candidate.objects.filter(
                user__username="new-recruiter",
                email="new@example.com",
            ).exists()
        )
        self.assertTrue(
            LegalConsent.objects.filter(
                user__username="new-recruiter",
                terms_version="2026-11-17",
                privacy_version="2026-11-17",
            ).exists()
        )

        login_response = self.post_json(
            "/api/users/login/",
            {
                "username": "new-recruiter",
                "password": "NexHire-Secure-Password-2026!",
            },
        )
        self.assertEqual(login_response.status_code, 200)
        self.assertEqual(
            self.client.get("/api/users/me/").json()["username"],
            "new-recruiter",
        )
        profile_update = self.client.patch(
            f"/api/users/{registration.json()['id']}/",
            data=json.dumps(
                {
                    "first_name": "Nombre actualizado",
                    "last_name": "Apellido actualizado",
                    "email": "actualizado@example.com",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(profile_update.status_code, 200)
        self.assertEqual(profile_update.json()["email"], "actualizado@example.com")
        self.assertEqual(
            Candidate.objects.get(user__username="new-recruiter").email,
            "actualizado@example.com",
        )

        logout_response = self.client.post("/api/users/logout/")
        self.assertEqual(logout_response.status_code, 200)

    def test_support_messages_are_delivered_only_to_administrators(self) -> None:
        candidate = self.create_role_user(
            CANDIDATE_ROLE,
            "support-candidate",
            "support-candidate@example.com",
            {},
        )
        self.client.force_login(candidate)
        candidate_list = self.client.get("/api/users/support/")
        self.assertEqual(candidate_list.status_code, 403)

        message = self.post_json(
            "/api/users/support/",
            {"subject": "Ayuda con mi CV", "message": "No puedo reemplazar mi currículum."},
        )
        self.assertEqual(message.status_code, 201)
        self.assertEqual(message.json()["sender_email"], candidate.email)
        self.assertEqual(message.json()["status"], SupportMessage.Status.PENDING)
        self.assertEqual(SupportMessage.objects.count(), 1)

        self.client.force_login(self.staff_user)
        inbox = self.client.get("/api/users/support/?limit=10")
        self.assertEqual(inbox.status_code, 200)
        self.assertEqual(inbox.json()["count"], 1)
        self.assertEqual(inbox.json()["results"][0]["message"], "No puedo reemplazar mi currículum.")
        update = self.client.patch(
            f"/api/users/support/{message.json()['id']}/",
            data=json.dumps({"status": SupportMessage.Status.RESOLVED}),
            content_type="application/json",
        )
        self.assertEqual(update.status_code, 200)
        self.assertEqual(update.json()["status"], SupportMessage.Status.RESOLVED)

        self.client.logout()
        rejected_registration = self.post_json(
            "/api/users/register/",
            {
                "username": "no-consent",
                "email": "no-consent@example.com",
                "password": "NexHire-Secure-Password-2026!",
            },
        )
        self.assertEqual(rejected_registration.status_code, 400)
        self.assertEqual(self.client.get("/api/users/me/").status_code, 401)

    def test_staff_can_manage_roles_and_assign_them_to_users(self) -> None:
        permission = Permission.objects.get(codename="add_candidate")
        role_response = self.post_json(
            "/api/users/roles/",
            {"name": "Reclutador", "permissions": [str(permission.pk)]},
        )
        self.assertEqual(role_response.status_code, 201)
        role_id = role_response.json()["id"]

        user_response = self.post_json(
            "/api/users/",
            {
                "username": "recruiter-two",
                "email": "recruiter-two@example.com",
                "password": "Another-Secure-Password-2026!",
                "group_ids": [role_id],
            },
        )
        self.assertEqual(user_response.status_code, 201)
        self.assertEqual(user_response.json()["roles"], ["Reclutador"])

        self.client.logout()
        self.client.login(
            username="recruiter-two",
            password="Another-Secure-Password-2026!",
        )
        permitted_create = self.post_json(
            "/api/candidates/",
            {"full_name": "Permiso limitado", "email": "limited@example.com"},
        )
        self.assertEqual(permitted_create.status_code, 201)
        denied_list = self.client.get("/api/candidates/")
        self.assertEqual(denied_list.status_code, 403)

        self.client.force_login(self.staff_user)
        update_response = self.client.patch(
            f"/api/users/roles/{role_id}/",
            data=json.dumps({"name": "Reclutador senior"}),
            content_type="application/json",
        )
        self.assertEqual(update_response.status_code, 200)
        self.assertEqual(update_response.json()["name"], "Reclutador senior")

        roles_response = self.client.get("/api/users/roles/")
        self.assertEqual(roles_response.status_code, 200)
        role = next(
            item
            for item in roles_response.json()["results"]
            if item["id"] == role_id
        )
        self.assertEqual(role["name"], "Reclutador senior")
        self.assertIn("permission_names", role)
        self.assertEqual(
            role["permission_names"][0]["display_name"],
            "Candidatos: Crear",
        )

        users_response = self.client.get("/api/users/")
        self.assertEqual(users_response.status_code, 200)
        self.assertGreater(users_response.json()["count"], 0)

        available_permissions = self.client.get("/api/users/permissions/")
        self.assertEqual(available_permissions.status_code, 200)
        self.assertGreater(available_permissions.json()["count"], 0)
        candidate_create_permission = next(
            item
            for item in available_permissions.json()["results"]
            if item["codename"] == "add_candidate"
        )
        self.assertEqual(
            candidate_create_permission["display_name"],
            "Candidatos: Crear",
        )

        Group.objects.get_or_create(name=COMPANY_ROLE)
        Group.objects.get_or_create(name=CANDIDATE_ROLE)
        Group.objects.get_or_create(name="Administrador")
        role_user = self.post_json(
            "/api/users/",
            {
                "username": "role-selection-user",
                "email": "role-selection@example.com",
                "password": "Another-Secure-Password-2026!",
                "role": COMPANY_ROLE,
            },
        )
        self.assertEqual(role_user.status_code, 201)
        self.assertEqual(role_user.json()["role"], COMPANY_ROLE)
        self.assertFalse(role_user.json()["is_staff"])

        promoted_user = self.client.patch(
            f"/api/users/{role_user.json()['id']}/",
            data=json.dumps({"role": "Administrador"}),
            content_type="application/json",
        )
        self.assertEqual(promoted_user.status_code, 200)
        self.assertEqual(promoted_user.json()["role"], "Administrador")
        self.assertTrue(promoted_user.json()["is_staff"])

    def test_staff_can_create_company_with_one_time_generated_password(self) -> None:
        Group.objects.get_or_create(name=COMPANY_ROLE)
        response = self.post_json(
            "/api/users/",
            {
                "username": "new-company",
                "email": "new-company@example.com",
                "role": COMPANY_ROLE,
            },
        )
        self.assertEqual(response.status_code, 201, response.content)
        response_data = response.json()
        temporary_password = response_data["temporary_password"]
        self.assertGreaterEqual(len(temporary_password), 32)
        self.assertNotIn("password", response_data)

        company = get_user_model().objects.get(username="new-company")
        self.assertTrue(company.check_password(temporary_password))
        self.assertEqual(company.groups.get().name, COMPANY_ROLE)
        self.assertNotIn("temporary_password", self.client.get(
            f"/api/users/{company.pk}/"
        ).json())

        other_company = self.create_role_user(
            COMPANY_ROLE,
            "other-company",
            "other-company@example.com",
            {},
        )
        self.client.force_login(other_company)
        denied = self.post_json(
            "/api/users/",
            {
                "username": "unauthorized-company",
                "role": COMPANY_ROLE,
            },
        )
        self.assertEqual(denied.status_code, 403)

    def test_candidate_and_company_roles_are_scoped_to_their_records(self) -> None:
        candidate_permissions = {
            "candidates": ("view_candidate", "change_candidate"),
            "vacancies": ("view_vacancy",),
            "applications": ("view_application", "add_application"),
            "interviews": ("view_interview",),
        }
        company_permissions = {
            "candidates": ("view_candidate",),
            "vacancies": ("view_vacancy", "add_vacancy", "change_vacancy"),
            "applications": ("view_application", "change_application"),
            "interviews": ("view_interview", "add_interview", "change_interview"),
            "reports": ("view_report", "add_report", "change_report"),
        }
        candidate = self.create_role_user(
            CANDIDATE_ROLE,
            "candidate-a",
            "candidate-a@example.com",
            candidate_permissions,
        )
        other_candidate = self.create_role_user(
            CANDIDATE_ROLE,
            "candidate-b",
            "candidate-b@example.com",
            candidate_permissions,
        )
        company = self.create_role_user(
            COMPANY_ROLE,
            "company-a",
            "company-a@example.com",
            company_permissions,
        )
        other_company = self.create_role_user(
            COMPANY_ROLE,
            "company-b",
            "company-b@example.com",
            company_permissions,
        )

        candidate_profile = Candidate.objects.create(
            user=candidate,
            full_name="Candidato A",
            email=candidate.email,
        )
        other_profile = Candidate.objects.create(
            user=other_candidate,
            full_name="Candidato B",
            email=other_candidate.email,
        )
        company_vacancy = Vacancy.objects.create(
            created_by=company,
            title="Vacante empresa A",
            description="Puesto A",
            status=Vacancy.Status.OPEN,
        )
        other_vacancy = Vacancy.objects.create(
            created_by=other_company,
            title="Vacante empresa B",
            description="Puesto B",
            status=Vacancy.Status.OPEN,
        )
        draft_vacancy = Vacancy.objects.create(
            created_by=company,
            title="Borrador empresa A",
            description="Puesto no publicado",
            status=Vacancy.Status.DRAFT,
        )
        company_application = Application.objects.create(
            candidate=candidate_profile,
            vacancy=company_vacancy,
        )
        other_application = Application.objects.create(
            candidate=other_profile,
            vacancy=other_vacancy,
        )
        other_interview = Interview.objects.create(
            application=other_application,
            scheduled_at="2026-11-18T10:00:00Z",
        )

        self.client.force_login(candidate)
        candidate_list = self.client.get("/api/candidates/").json()
        self.assertEqual(
            [item["id"] for item in candidate_list["results"]],
            [str(candidate_profile.pk)],
        )
        visible_vacancies = self.client.get("/api/vacancies/").json()
        self.assertEqual(visible_vacancies["count"], 2)
        self.assertNotIn(
            str(draft_vacancy.pk),
            [item["id"] for item in visible_vacancies["results"]],
        )
        self.assertEqual(
            self.client.get("/api/applications/").json()["count"],
            1,
        )
        self.assertEqual(
            self.client.get(
                f"/api/candidates/{other_profile.pk}/"
            ).status_code,
            404,
        )
        profile_update = self.client.patch(
            f"/api/candidates/{candidate_profile.pk}/",
            data=json.dumps({"full_name": "Candidato A actualizado"}),
            content_type="application/json",
        )
        self.assertEqual(profile_update.status_code, 200)
        self.assertEqual(
            profile_update.json()["full_name"],
            "Candidato A actualizado",
        )
        with tempfile.TemporaryDirectory() as media_root:
            with self.settings(MEDIA_ROOT=media_root):
                resume_upload = self.client.post(
                    f"/api/candidates/{candidate_profile.pk}/resume/",
                    data={
                        "full_name": "Candidato A actualizado",
                        "phone": "5551234567",
                        "summary": "Experiencia en desarrollo de software.",
                        "resume": SimpleUploadedFile(
                            "curriculum.pdf",
                            b"%PDF-1.4 test resume",
                            content_type="application/pdf",
                        ),
                    },
                )
                self.assertEqual(resume_upload.status_code, 200, resume_upload.content)
                resume_data = resume_upload.json()
                self.assertEqual(resume_data["resume_file_name"], "curriculum.pdf")
                self.assertEqual(
                    resume_data["summary"],
                    "Experiencia en desarrollo de software.",
                )
                resume_download = self.client.get(resume_data["resume_file_url"])
                self.assertEqual(resume_download.status_code, 200)
                self.assertEqual(b"".join(resume_download.streaming_content), b"%PDF-1.4 test resume")
                self.assertEqual(
                    self.client.get(
                        f"/api/candidates/{other_profile.pk}/resume/"
                    ).status_code,
                    404,
                )
                self.client.force_login(company)
                self.assertEqual(
                    self.client.get(resume_data["resume_file_url"]).status_code,
                    200,
                )
                self.client.force_login(other_company)
                self.assertEqual(
                    self.client.get(resume_data["resume_file_url"]).status_code,
                    404,
                )
                self.client.force_login(candidate)

                invalid_resume = self.client.post(
                    f"/api/candidates/{candidate_profile.pk}/resume/",
                    data={
                        "resume": SimpleUploadedFile(
                            "curriculum.exe",
                            b"not a resume",
                            content_type="application/octet-stream",
                        ),
                    },
                )
                self.assertEqual(invalid_resume.status_code, 400)
                missing_resume = self.client.post(
                    f"/api/candidates/{candidate_profile.pk}/resume/",
                )
                self.assertEqual(missing_resume.status_code, 400)
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{company_application.pk}/",
                data=json.dumps({"status": "hired"}),
                content_type="application/json",
            ).status_code,
            403,
        )
        candidate_application = self.post_json(
            "/api/applications/",
            {"vacancy_id": str(other_vacancy.pk), "cover_letter": "Me interesa"},
        )
        self.assertEqual(candidate_application.status_code, 201)
        self.assertEqual(
            candidate_application.json()["candidate_id"],
            str(candidate_profile.pk),
        )
        self.assertEqual(
            candidate_application.json()["candidate_name"],
            "Candidato A actualizado",
        )
        self.assertEqual(
            candidate_application.json()["vacancy_title"],
            "Vacante empresa B",
        )
        self.assertEqual(
            candidate_application.json()["company_name"],
            "company-b",
        )
        candidate_applications = self.client.get("/api/applications/").json()
        self.assertEqual(candidate_applications["count"], 2)
        self.assertIn(
            "vacancy_title",
            candidate_applications["results"][0],
        )

        self.client.force_login(company)
        visible_company_vacancies = self.client.get("/api/vacancies/").json()
        self.assertEqual(visible_company_vacancies["count"], 2)
        company_vacancy_ids = {
            vacancy["id"] for vacancy in visible_company_vacancies["results"]
        }
        self.assertEqual(
            company_vacancy_ids,
            {str(company_vacancy.pk), str(draft_vacancy.pk)},
        )
        self.assertEqual(
            self.client.get("/api/applications/").json()["count"],
            1,
        )
        self.assertEqual(
            self.client.get("/api/interviews/").json()["count"],
            0,
        )
        self.assertEqual(
            self.client.get("/api/candidates/").json()["count"],
            1,
        )
        self.assertEqual(
            self.client.get(
                f"/api/vacancies/{other_vacancy.pk}/"
            ).status_code,
            404,
        )
        activate_response = self.client.patch(
            f"/api/vacancies/{draft_vacancy.pk}/",
            data=json.dumps({"status": Vacancy.Status.OPEN}),
            content_type="application/json",
        )
        self.assertEqual(activate_response.status_code, 200)
        self.assertEqual(activate_response.json()["status"], Vacancy.Status.OPEN)
        self.assertEqual(
            self.client.patch(
                f"/api/vacancies/{other_vacancy.pk}/",
                data=json.dumps({"status": Vacancy.Status.CLOSED}),
                content_type="application/json",
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.delete(
                f"/api/vacancies/{company_vacancy.pk}/"
            ).status_code,
            403,
        )
        self.assertEqual(
            self.post_json(
                "/api/applications/",
                {
                    "candidate_id": str(candidate_profile.pk),
                    "vacancy_id": str(company_vacancy.pk),
                },
            ).status_code,
            403,
        )
        interview = self.post_json(
            "/api/interviews/",
            {
                "application_id": str(company_application.pk),
                "scheduled_at": "2026-11-17T10:00:00Z",
            },
        )
        self.assertEqual(interview.status_code, 201)
        self.assertEqual(self.client.get("/api/interviews/").json()["count"], 1)
        self.assertEqual(
            self.client.patch(
                f"/api/interviews/{interview.json()['id']}/",
                data=json.dumps({"application_id": str(other_application.pk)}),
                content_type="application/json",
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/applications/{company_application.pk}/",
                data=json.dumps({"status": "review"}),
                content_type="application/json",
            ).status_code,
            200,
        )
        self.assertEqual(other_application.candidate_id, other_profile.pk)
        self.assertNotEqual(other_interview.application_id, company_application.pk)

        self.client.force_login(self.staff_user)
        admin_vacancies = self.client.get("/api/vacancies/").json()
        self.assertEqual(admin_vacancies["count"], 3)
        self.assertEqual(
            {vacancy["id"] for vacancy in admin_vacancies["results"]},
            {
                str(company_vacancy.pk),
                str(other_vacancy.pk),
                str(draft_vacancy.pk),
            },
        )
        admin_toggle = self.client.patch(
            f"/api/vacancies/{other_vacancy.pk}/",
            data=json.dumps({"status": Vacancy.Status.CLOSED}),
            content_type="application/json",
        )
        self.assertEqual(admin_toggle.status_code, 200)
        self.assertEqual(admin_toggle.json()["status"], Vacancy.Status.CLOSED)

        self.client.force_login(candidate)
        candidate_interviews = self.client.get("/api/interviews/").json()["results"]
        self.assertEqual(len(candidate_interviews), 1)
        self.assertNotIn("notes", candidate_interviews[0])
        self.assertNotIn("evaluation", candidate_interviews[0])
        self.assertNotIn("interviewer_id", candidate_interviews[0])

    def test_company_exam_history_comparison_and_candidate_submission(self) -> None:
        candidate = self.create_role_user(
            CANDIDATE_ROLE,
            "exam-candidate",
            "exam-candidate@example.com",
            {
                "candidates": ("view_candidate", "change_candidate"),
                "vacancies": ("view_vacancy",),
                "applications": ("view_application", "add_application"),
            },
        )
        company_permissions = {
            "candidates": ("view_candidate",),
            "vacancies": ("view_vacancy", "add_vacancy", "change_vacancy"),
            "applications": ("view_application", "change_application"),
            "reports": ("view_report",),
        }
        company = self.create_role_user(
            COMPANY_ROLE,
            "exam-company",
            "exam-company@example.com",
            company_permissions,
        )
        other_company = self.create_role_user(
            COMPANY_ROLE,
            "other-exam-company",
            "other-exam-company@example.com",
            company_permissions,
        )
        candidate_profile = Candidate.objects.create(
            user=candidate,
            full_name="Candidato de prueba",
            email=candidate.email,
        )
        vacancy = Vacancy.objects.create(
            created_by=company,
            title="Desarrollador/a Backend Python",
            description="Experiencia con Python.",
            status=Vacancy.Status.OPEN,
        )
        other_vacancy = Vacancy.objects.create(
            created_by=other_company,
            title="Desarrollador Backend",
            description="Vacante privada.",
            status=Vacancy.Status.OPEN,
        )
        application = Application.objects.create(
            candidate=candidate_profile,
            vacancy=vacancy,
        )

        exam_payload = {
            "questions": [
                {
                    "id": "python-basics",
                    "prompt": "¿Qué tipo de lenguaje es Python?",
                    "type": "choice",
                    "options": ["Compilado", "Interpretado"],
                    "correct_answer": "Interpretado",
                },
                {
                    "id": "project",
                    "prompt": "Describe un proyecto relevante.",
                    "type": "text",
                    "review_guide": "Explica su aportación y resultados.",
                },
            ]
        }
        for index in range(1, 10):
            exam_payload["questions"].insert(
                index,
                {
                    "id": f"question-{index}",
                    "prompt": f"Pregunta cerrada {index}",
                    "type": "choice",
                    "options": ["Correcta", "Incorrecta"],
                    "correct_answer": "Correcta",
                },
            )
        self.client.force_login(company)
        generated_exam = self.client.post(
            f"/api/vacancies/{vacancy.pk}/exam/generate/",
            data="{}",
            content_type="application/json",
        )
        self.assertEqual(generated_exam.status_code, 200, generated_exam.content)
        self.assertGreaterEqual(len(generated_exam.json()["questions"]), 5)
        self.assertTrue(
            any("Python" in question["prompt"] for question in generated_exam.json()["questions"])
        )
        exam_response = self.client.put(
            f"/api/vacancies/{vacancy.pk}/exam/",
            data=json.dumps(exam_payload),
            content_type="application/json",
        )
        self.assertEqual(exam_response.status_code, 200, exam_response.content)
        self.assertEqual(VacancyExam.objects.get(vacancy=vacancy).questions, exam_payload["questions"])

        invite_response = self.client.patch(
            f"/api/applications/{application.pk}/",
            data=json.dumps({"status": Application.Status.EXAM}),
            content_type="application/json",
        )
        self.assertEqual(invite_response.status_code, 200, invite_response.content)

        self.client.force_login(candidate)
        candidate_exam = self.client.get(f"/api/applications/{application.pk}/exam/")
        self.assertEqual(candidate_exam.status_code, 200)
        self.assertNotIn(
            "correct_answer",
            candidate_exam.json()["questions"][0],
        )
        self.assertNotIn(
            "review_guide",
            candidate_exam.json()["questions"][-1],
        )
        first_answers = {
            f"question-{index}": "Incorrecta" if index <= 4 else "Correcta"
            for index in range(1, 10)
        }
        first_answers["python-basics"] = "Interpretado"
        first_answers["project"] = "Construí una API con Python."
        submission = self.post_json(
            f"/api/applications/{application.pk}/exam/",
            {"answers": first_answers},
        )
        self.assertEqual(submission.status_code, 200, submission.content)
        self.assertEqual(submission.json()["score"], 6)
        self.assertEqual(submission.json()["percentage"], 60)
        self.assertFalse(submission.json()["passed"])
        self.assertTrue(submission.json()["retry_allowed"])
        self.assertEqual(submission.json()["attempts_remaining"], 1)
        self.assertEqual(submission.json()["status"], Application.Status.EXAM)

        retry_answers = {
            f"question-{index}": "Incorrecta" if index <= 3 else "Correcta"
            for index in range(1, 10)
        }
        retry_answers["python-basics"] = "Interpretado"
        retry_answers["project"] = "Construí una API con Python."
        retry = self.post_json(
            f"/api/applications/{application.pk}/exam/",
            {"answers": retry_answers},
        )
        self.assertEqual(retry.status_code, 200, retry.content)
        self.assertTrue(retry.json()["passed"])
        self.assertEqual(retry.json()["score"], 7)
        self.assertEqual(retry.json()["percentage"], 70)
        self.assertEqual(retry.json()["attempts"], 2)
        self.assertFalse(retry.json()["retry_allowed"])
        self.assertEqual(retry.json()["status"], Application.Status.REVIEW)

        document_buffer = BytesIO()
        document = Document()
        document.add_paragraph("Tengo 5 años de experiencia.")
        resume_table = document.add_table(rows=1, cols=1)
        resume_table.cell(0, 0).text = "Python Django."
        document.save(document_buffer)
        with tempfile.TemporaryDirectory() as media_root:
            with self.settings(MEDIA_ROOT=media_root):
                upload = self.client.post(
                    f"/api/candidates/{candidate_profile.pk}/resume/",
                    data={
                        "resume": SimpleUploadedFile(
                            "candidate.docx",
                            document_buffer.getvalue(),
                            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        )
                    },
                )
                self.assertEqual(upload.status_code, 200, upload.content)

                self.client.force_login(company)
                history_document_buffer = BytesIO()
                history_document = Document()
                history_table = history_document.add_table(rows=1, cols=3)
                for cell, label in zip(
                    history_table.rows[0].cells,
                    ("Puesto", "Habilidades", "Años de experiencia"),
                ):
                    cell.text = label
                for values in (
                    ("Desarrollador Backend", "Python, Django, SQL", "4"),
                    ("Desarrollador Backend Sr.", "Python, FastAPI", "6"),
                ):
                    row = history_table.add_row()
                    for cell, value in zip(row.cells, values):
                        cell.text = value
                history_document.save(history_document_buffer)
                word_upload = self.client.post(
                    "/api/vacancies/history/",
                    data={
                        "file": SimpleUploadedFile(
                            "history.docx",
                            history_document_buffer.getvalue(),
                            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        )
                    },
                )
                self.assertEqual(word_upload.status_code, 201, word_upload.content)
                self.assertEqual(word_upload.json()["imported"], 2)
                self.assertEqual(
                    HistoricalCandidateProfile.objects.filter(company=company).count(),
                    2,
                )
                template = self.client.get("/api/vacancies/history/template/")
                self.assertEqual(template.status_code, 200)
                self.assertEqual(
                    template["Content-Type"],
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                )
                self.assertEqual(
                    self.client.get("/api/reports/analytics/?period=week").status_code,
                    200,
                )
                Interview.objects.create(
                    application=application,
                    scheduled_at=timezone.now(),
                )
                application.refresh_from_db()
                application.status = Application.Status.HIRED
                application.save()
                weekly_report = self.client.get("/api/reports/analytics/?period=week").json()
                self.assertEqual(len(weekly_report["timeline"]), 12)
                self.assertEqual(weekly_report["totals"]["applications"], 1)
                self.assertEqual(weekly_report["totals"]["interviews"], 1)
                self.assertEqual(weekly_report["totals"]["hires"], 1)
                self.assertEqual(weekly_report["positions"][0]["vacancy_title"], vacancy.title)
                monthly_report = self.client.get("/api/reports/analytics/?period=month").json()
                self.assertEqual(len(monthly_report["timeline"]), 12)
                self.assertEqual(monthly_report["totals"]["applications"], 1)
                self.assertEqual(
                    self.client.get("/api/reports/analytics/?period=invalid").status_code,
                    400,
                )
                comparison = self.client.get(
                    f"/api/applications/{application.pk}/comparison/"
                )
                self.assertEqual(comparison.status_code, 200, comparison.content)
                self.assertEqual(comparison.json()["match_percentage"], 50)
                self.assertEqual(comparison.json()["historical_profiles"], 2)
                self.assertEqual(
                    comparison.json()["matched_historical_job_titles"],
                    ["Desarrollador Backend", "Desarrollador Backend Sr."],
                )
                self.assertEqual(comparison.json()["candidate_experience"], 5.0)
                company_exam = self.client.get(
                    f"/api/applications/{application.pk}/exam/"
                )
                self.assertEqual(company_exam.status_code, 200)
                self.assertEqual(company_exam.json()["answers"]["project"], "Construí una API con Python.")
                self.assertEqual(company_exam.json()["score"], 7)
                self.assertEqual(company_exam.json()["attempts"], 2)
                self.assertTrue(company_exam.json()["passed"])
                self.assertEqual(
                    company_exam.json()["questions"][-1]["review_guide"],
                    "Explica su aportación y resultados.",
                )

                exam_template = self.client.get(
                    f"/api/vacancies/{vacancy.pk}/exam/template/"
                )
                self.assertEqual(exam_template.status_code, 200)
                self.assertIn("plantilla-examen-nexhire.docx", exam_template["Content-Disposition"])

                questionnaire_buffer = BytesIO()
                questionnaire = Document()
                question_table = questionnaire.add_table(rows=1, cols=4)
                for cell, label in zip(
                    question_table.rows[0].cells,
                    (
                        "Pregunta",
                        "Tipo",
                        "Opciones (separadas por |)",
                        "Respuesta correcta o guía de revisión",
                    ),
                ):
                    cell.text = label
                row = question_table.add_row()
                for cell, value in zip(
                    row.cells,
                    (
                        "¿Qué herramienta?",
                        "Cerrada",
                        "Django | Flask",
                        "Django",
                    ),
                ):
                    cell.text = value
                row = question_table.add_row()
                for cell, value in zip(
                    row.cells,
                    (
                        "Describe cómo revisarías el código.",
                        "Abierta",
                        "",
                        "Revisar claridad, pruebas y mantenibilidad.",
                    ),
                ):
                    cell.text = value
                questionnaire.save(questionnaire_buffer)
                import_response = self.client.post(
                    f"/api/vacancies/{vacancy.pk}/exam/import/",
                    data={
                        "file": SimpleUploadedFile(
                            "cuestionario.docx",
                            questionnaire_buffer.getvalue(),
                            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        )
                    },
                )
                self.assertEqual(import_response.status_code, 201, import_response.content)
                self.assertEqual(import_response.json()["imported"], 2)
                self.assertEqual(import_response.json()["questions"][1]["type"], "text")
                self.assertEqual(
                    import_response.json()["questions"][1]["review_guide"],
                    "Revisar claridad, pruebas y mantenibilidad.",
                )

                self.client.force_login(other_company)
                self.assertEqual(
                    self.client.get("/api/vacancies/history/").json()["count"],
                    0,
                )
                self.assertEqual(
                    self.client.get(f"/api/vacancies/{vacancy.pk}/exam/").status_code,
                    404,
                )
                self.assertEqual(
                    self.client.get(
                        f"/api/applications/{application.pk}/comparison/"
                    ).status_code,
                    404,
                )
                other_company_analytics = self.client.get(
                    "/api/reports/analytics/?period=week"
                )
                self.assertEqual(other_company_analytics.status_code, 200)
                self.assertEqual(
                    other_company_analytics.json()["totals"]["applications"],
                    0,
                )

    def test_endpoints_require_staff_and_validate_input(self) -> None:
        health_check = self.client.get("/api/health/")
        self.assertEqual(health_check.status_code, 200)
        self.assertEqual(health_check.json(), {"status": "ok"})

        self.client.logout()
        unauthenticated = self.client.get("/api/candidates/")
        self.assertEqual(unauthenticated.status_code, 401)
        self.assertEqual(
            unauthenticated.json(),
            {"error": "Debes iniciar sesión."},
        )

        self.client.force_login(self.staff_user)
        malformed_json = self.client.post(
            "/api/candidates/",
            data="{",
            content_type="application/json",
        )
        self.assertEqual(malformed_json.status_code, 400)
        self.assertEqual(
            malformed_json.json(),
            {"error": "El cuerpo de la solicitud no contiene JSON válido."},
        )

        invalid_pagination = self.client.get("/api/candidates/?limit=abc")
        self.assertEqual(invalid_pagination.status_code, 400)
        self.assertEqual(
            invalid_pagination.json(),
            {"error": "limit y offset deben ser números enteros."},
        )

        invalid_candidate = self.post_json(
            "/api/candidates/",
            {"full_name": "", "email": "not-an-email"},
        )
        self.assertEqual(invalid_candidate.status_code, 400)

        unsupported_method = self.client.put("/api/candidates/")
        self.assertEqual(unsupported_method.status_code, 405)
        self.assertEqual(unsupported_method["Allow"], "GET, POST")
        self.assertEqual(
            self.client.get("/api/candidates/not-an-object-id/").status_code,
            404,
        )
