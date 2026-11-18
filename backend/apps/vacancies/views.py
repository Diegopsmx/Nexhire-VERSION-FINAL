"""HTTP views for vacancy management."""

import io
import random
import re
import unicodedata
import uuid
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any
from zipfile import BadZipFile

from django.core.exceptions import ValidationError
from django.http import HttpRequest, HttpResponse
from django.db import IntegrityError
from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from lxml.etree import XMLSyntaxError

from common.api import (
    APIError,
    APIJsonResponse as JsonResponse,
    api_endpoint,
    apply_fields,
    paginate,
    read_json_object,
    scoped_record,
    save_validated,
)
from common.roles import CANDIDATE_ROLE, COMPANY_ROLE, has_role
from .models import HistoricalCandidateProfile, Vacancy, VacancyExam

FIELDS = (
    "title",
    "description",
    "department",
    "location",
    "employment_type",
    "status",
    "salary_min",
    "salary_max",
)


def vacancy_data(vacancy: Vacancy) -> dict[str, Any]:
    return {
        "id": vacancy.pk,
        "title": vacancy.title,
        "company_name": vacancy_company_name(vacancy),
        "description": vacancy.description,
        "department": vacancy.department,
        "location": vacancy.location,
        "employment_type": vacancy.employment_type,
        "status": vacancy.status,
        "salary_min": vacancy.salary_min,
        "salary_max": vacancy.salary_max,
        "created_by_id": vacancy.created_by_id,
        "created_at": vacancy.created_at,
        "updated_at": vacancy.updated_at,
    }


def vacancy_company_name(vacancy: Vacancy) -> str:
    if vacancy.created_by is None:
        return "NexHire"
    return vacancy.created_by.get_full_name().strip() or vacancy.created_by.username


def public_vacancy_data(vacancy: Vacancy) -> dict[str, Any]:
    return {
        "id": vacancy.pk,
        "title": vacancy.title,
        "company_name": vacancy_company_name(vacancy),
        "description": vacancy.description,
        "department": vacancy.department,
        "location": vacancy.location,
        "employment_type": vacancy.employment_type,
        "salary_min": vacancy.salary_min,
        "salary_max": vacancy.salary_max,
        "created_at": vacancy.created_at,
    }


@api_endpoint(["GET"], authenticated=False, staff_only=False)
def public_vacancies(request: HttpRequest) -> JsonResponse:
    queryset = Vacancy.objects.filter(status=Vacancy.Status.OPEN).select_related(
        "created_by"
    )
    results, pagination = paginate(request, queryset)
    return JsonResponse(
        {**pagination, "results": [public_vacancy_data(item) for item in results]}
    )


@api_endpoint(["GET"], authenticated=False, staff_only=False)
def public_vacancy_detail(request: HttpRequest, pk: str) -> JsonResponse:
    vacancy = scoped_record(
        Vacancy,
        pk,
        Vacancy.objects.filter(status=Vacancy.Status.OPEN).select_related("created_by"),
    )
    return JsonResponse(public_vacancy_data(vacancy))


@api_endpoint(["GET", "POST"], staff_only=False, permission_model="vacancies.vacancy")
def vacancies(request: HttpRequest) -> JsonResponse:
    queryset = Vacancy.objects.select_related("created_by")
    if has_role(request.user, CANDIDATE_ROLE):
        queryset = queryset.filter(status=Vacancy.Status.OPEN)
    elif has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(created_by=request.user)

    if request.method == "GET":
        results, pagination = paginate(request, queryset)
        return JsonResponse({**pagination, "results": [vacancy_data(item) for item in results]})

    if has_role(request.user, CANDIDATE_ROLE):
        raise APIError("Los candidatos solo pueden consultar vacantes.", status=403)

    vacancy = Vacancy(created_by=request.user)
    apply_fields(vacancy, read_json_object(request), FIELDS)
    save_validated(vacancy)
    return JsonResponse(vacancy_data(vacancy), status=201)


@api_endpoint(
    ["GET", "PATCH", "DELETE"],
    staff_only=False,
    permission_model="vacancies.vacancy",
)
def vacancy_detail(request: HttpRequest, pk: str) -> JsonResponse:
    queryset = Vacancy.objects.all()
    if has_role(request.user, CANDIDATE_ROLE):
        queryset = queryset.filter(status=Vacancy.Status.OPEN)
    elif has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(created_by=request.user)
    vacancy = scoped_record(Vacancy, pk, queryset)
    if request.method == "GET":
        return JsonResponse(vacancy_data(vacancy))
    if request.method == "DELETE":
        vacancy.delete()
        return JsonResponse({"deleted": pk})

    apply_fields(vacancy, read_json_object(request), FIELDS)
    save_validated(vacancy)
    return JsonResponse(vacancy_data(vacancy))


def normalized_exam_questions(questions: Any) -> list[dict[str, Any]]:
    if not isinstance(questions, list):
        raise APIError("Envía una lista de preguntas.")
    if not questions:
        raise APIError("El examen debe incluir al menos una pregunta.")
    if len(questions) > 20:
        raise APIError("El examen puede tener como máximo 20 preguntas.")
    normalized_questions: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for question in questions:
        if not isinstance(question, dict) or set(question) - {
            "id",
            "prompt",
            "type",
            "options",
            "correct_answer",
            "review_guide",
        }:
            raise APIError("Una pregunta contiene campos no válidos.")
        question_id = question.get("id")
        prompt = question.get("prompt")
        question_type = question.get("type")
        if (
            not isinstance(question_id, str)
            or not question_id.strip()
            or question_id in seen_ids
        ):
            raise APIError("Cada pregunta necesita un identificador único.")
        if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 500:
            raise APIError("Cada pregunta debe tener un texto de hasta 500 caracteres.")
        if question_type not in {"choice", "text"}:
            raise APIError("El tipo de pregunta debe ser opción múltiple o respuesta abierta.")

        normalized: dict[str, Any] = {
            "id": question_id,
            "prompt": prompt.strip(),
            "type": question_type,
        }
        if question_type == "choice":
            options = question.get("options")
            correct_answer = question.get("correct_answer")
            if (
                not isinstance(options, list)
                or not 2 <= len(options) <= 6
                or any(not isinstance(option, str) or not option.strip() for option in options)
            ):
                raise APIError("Cada pregunta de opción múltiple requiere entre 2 y 6 opciones.")
            cleaned_options = [option.strip() for option in options]
            if len(set(cleaned_options)) != len(cleaned_options):
                raise APIError("Las opciones de respuesta deben ser distintas.")
            if not isinstance(correct_answer, str) or correct_answer not in cleaned_options:
                raise APIError("Indica una respuesta correcta que coincida con una opción.")
            if "review_guide" in question:
                raise APIError("Las preguntas cerradas no requieren una guía de revisión.")
            normalized.update(options=cleaned_options, correct_answer=correct_answer)
        else:
            if "options" in question or "correct_answer" in question:
                raise APIError("Las preguntas abiertas no utilizan opciones ni clave automática.")
            review_guide = question.get("review_guide", "")
            if not isinstance(review_guide, str) or len(review_guide) > 2000:
                raise APIError("La guía de revisión no puede superar 2000 caracteres.")
            if review_guide.strip():
                normalized["review_guide"] = review_guide.strip()
        seen_ids.add(question_id)
        normalized_questions.append(normalized)
    return normalized_questions


@api_endpoint(
    ["GET", "PUT"],
    staff_only=False,
    permission_model="vacancies.vacancy",
)
def vacancy_exam(request: HttpRequest, pk: str) -> JsonResponse:
    if not has_role(request.user, COMPANY_ROLE) and not request.user.is_staff:
        raise APIError("Solo la empresa puede configurar exámenes.", status=403)
    queryset = Vacancy.objects.all()
    if has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(created_by=request.user)
    vacancy = scoped_record(Vacancy, pk, queryset)
    exam = VacancyExam.objects.filter(vacancy=vacancy).first()
    if request.method == "GET":
        return JsonResponse(
            {
                "vacancy_id": vacancy.pk,
                "vacancy_title": vacancy.title,
                "questions": exam.questions if exam else [],
            }
        )

    data = read_json_object(request)
    if set(data) != {"questions"}:
        raise APIError("Envía únicamente la lista de preguntas.")
    normalized_questions = normalized_exam_questions(data["questions"])

    exam = exam or VacancyExam(vacancy=vacancy)
    exam.questions = normalized_questions
    try:
        save_validated(exam)
    except IntegrityError:
        exam = VacancyExam.objects.get(vacancy=vacancy)
        exam.questions = normalized_questions
        save_validated(exam)
    return JsonResponse(
        {
            "vacancy_id": vacancy.pk,
            "vacancy_title": vacancy.title,
            "questions": exam.questions,
        }
    )


@api_endpoint(
    ["POST"],
    staff_only=False,
    permission_model="vacancies.vacancy",
)
def generate_vacancy_exam(request: HttpRequest, pk: str) -> JsonResponse:
    if not has_role(request.user, COMPANY_ROLE) and not request.user.is_staff:
        raise APIError("Solo la empresa puede generar exámenes.", status=403)
    queryset = Vacancy.objects.all()
    if has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(created_by=request.user)
    vacancy = scoped_record(Vacancy, pk, queryset)

    question_bank: dict[str, tuple[str, str, list[str]]] = {
        "Python": (
            "¿Cuál es una práctica adecuada al desarrollar una aplicación con Python?",
            "Escribir código claro y validar su comportamiento con pruebas.",
            ["Evitar pruebas para avanzar más rápido.", "Guardar credenciales dentro del código."],
        ),
        "Django": (
            "¿Qué aporta el ORM de Django en un proyecto web?",
            "Permite trabajar con datos mediante modelos y consultas del framework.",
            ["Reemplaza la necesidad de validar entradas.", "Convierte automáticamente cualquier dato en una API pública."],
        ),
        "React": (
            "¿Cuál es una responsabilidad común de React en una aplicación?",
            "Construir interfaces a partir de componentes reutilizables.",
            ["Administrar directamente el servidor de base de datos.", "Sustituir las pruebas de la aplicación."],
        ),
        "TypeScript": (
            "¿Qué ventaja principal aporta TypeScript al desarrollo?",
            "Detectar varios errores de tipos durante el desarrollo.",
            ["Evitar que una aplicación necesite pruebas.", "Almacenar datos sin una estructura definida."],
        ),
        "JavaScript": (
            "¿Dónde puede ejecutarse JavaScript actualmente?",
            "En navegadores y también en entornos de servidor como Node.js.",
            ["Únicamente dentro de hojas de estilo.", "Solo como lenguaje de consultas SQL."],
        ),
        "SQL": (
            "¿Para qué se utiliza principalmente SQL?",
            "Consultar y modificar datos en bases de datos relacionales.",
            ["Diseñar componentes visuales.", "Administrar versiones de archivos."],
        ),
        "PostgreSQL": (
            "¿Qué tipo de sistema es PostgreSQL?",
            "Un sistema gestor de bases de datos relacionales.",
            ["Un framework de interfaces.", "Un sistema de integración continua."],
        ),
        "MongoDB": (
            "¿Cómo organiza principalmente la información MongoDB?",
            "En documentos dentro de colecciones.",
            ["En hojas de estilo y componentes.", "En ramas de control de versiones."],
        ),
        "Docker": (
            "¿Para qué se usa Docker en desarrollo?",
            "Empaquetar aplicaciones y dependencias en contenedores.",
            ["Calificar automáticamente entrevistas.", "Sustituir el diseño de bases de datos."],
        ),
        "Kubernetes": (
            "¿Cuál es una función de Kubernetes?",
            "Orquestar y administrar aplicaciones en contenedores.",
            ["Escribir consultas para bases de datos relacionales.", "Crear prototipos de interfaces."],
        ),
        "AWS": (
            "¿Qué es AWS en un proyecto de software?",
            "Una plataforma de servicios de computación en la nube.",
            ["Un lenguaje de marcado.", "Una herramienta para revisar currículums."],
        ),
        "Azure": (
            "¿Qué ofrece Azure a un equipo de desarrollo?",
            "Servicios de nube para desplegar y operar soluciones.",
            ["Un lenguaje para consultas SQL.", "Un editor de documentos locales."],
        ),
        "Git": (
            "¿Para qué utiliza Git un equipo de desarrollo?",
            "Controlar cambios y colaborar sobre el código fuente.",
            ["Ejecutar consultas de producción.", "Diseñar redes neuronales automáticamente."],
        ),
        "REST": (
            "¿Qué caracteriza a una API de estilo REST?",
            "La interacción con recursos mediante convenciones HTTP.",
            ["La ejecución exclusiva de procedimientos gráficos.", "El almacenamiento de contraseñas en texto plano."],
        ),
        "Node.js": (
            "¿Qué permite Node.js?",
            "Ejecutar JavaScript fuera del navegador, por ejemplo en un servidor.",
            ["Convertir SQL en hojas de cálculo.", "Crear contenedores sin un runtime."],
        ),
        "Java": (
            "¿Cuál es una característica de Java en aplicaciones empresariales?",
            "Se ejecuta sobre la JVM y cuenta con un ecosistema amplio.",
            ["Solo puede usarse para consultas de bases de datos.", "No permite crear servicios de backend."],
        ),
        "C#": (
            "¿En qué ecosistema se utiliza comúnmente C#?",
            "En aplicaciones .NET y servicios empresariales.",
            ["Únicamente en hojas de estilo.", "Como formato estándar de documentos Word."],
        ),
        "CI/CD": (
            "¿Qué busca automatizar un flujo de CI/CD?",
            "Integración, validación y entrega continua de cambios.",
            ["La aprobación automática de todas las solicitudes de empleo.", "La eliminación de pruebas antes del despliegue."],
        ),
        "Linux": (
            "¿Qué práctica es recomendable al operar servicios en Linux?",
            "Administrar permisos y revisar registros para diagnosticar servicios.",
            ["Ejecutar cada proceso con permisos de administrador.", "Deshabilitar registros y monitoreo."],
        ),
    }
    vacancy_text = " ".join(
        (vacancy.title, vacancy.department, vacancy.description)
    )
    matched_skills = [
        skill
        for skill in question_bank
        if re.search(rf"(?<!\w){re.escape(skill)}(?!\w)", vacancy_text, re.IGNORECASE)
    ]
    questions: list[dict[str, Any]] = []
    for skill in matched_skills[:8]:
        prompt, correct_answer, distractors = question_bank[skill]
        options = [correct_answer, *distractors]
        random.shuffle(options)
        questions.append(
            {
                "id": str(uuid.uuid4()),
                "prompt": prompt,
                "type": "choice",
                "options": options,
                "correct_answer": correct_answer,
            }
        )
    if len(questions) < 5:
        generic_questions = [
            (
                f"Al comenzar una tarea para el puesto {vacancy.title}, ¿qué conviene hacer primero?",
                "Aclarar el objetivo y los criterios de aceptación.",
                ["Empezar sin entender el requerimiento.", "Publicar cambios sin revisarlos."],
            ),
            (
                "¿Qué práctica ayuda a entregar trabajo confiable?",
                "Validar los cambios con pruebas acordes al alcance.",
                ["Omitir las pruebas en todos los cambios.", "Compartir datos sensibles en el código."],
            ),
            (
                "Si detectas un riesgo técnico durante el trabajo, ¿qué deberías hacer?",
                "Documentarlo y comunicarlo con una propuesta de mitigación.",
                ["Ignorarlo hasta que afecte producción.", "Ocultarlo al equipo."],
            ),
            (
                "¿Cómo conviene abordar una herramienta nueva requerida por la vacante?",
                "Consultar documentación, practicar y validar su uso en el contexto del proyecto.",
                ["Usarla en producción sin familiarizarse.", "Asumir que todas las herramientas funcionan igual."],
            ),
            (
                "¿Qué acción facilita el trabajo colaborativo?",
                "Comunicar decisiones y mantener cambios revisables.",
                ["Evitar compartir el estado del trabajo.", "Sobrescribir cambios de otras personas sin revisión."],
            ),
        ]
        for prompt, correct_answer, distractors in generic_questions[
            : 5 - len(questions)
        ]:
            options = [correct_answer, *distractors]
            random.shuffle(options)
            questions.append(
                {
                    "id": str(uuid.uuid4()),
                    "prompt": prompt,
                    "type": "choice",
                    "options": options,
                    "correct_answer": correct_answer,
                }
            )
    return JsonResponse(
        {
            "vacancy_id": vacancy.pk,
            "vacancy_title": vacancy.title,
            "questions": questions,
            "message": "Borrador generado con información del puesto. Revísalo y ajústalo antes de guardarlo.",
        }
    )


@api_endpoint(
    ["POST"],
    staff_only=False,
    permission_model="vacancies.vacancy",
)
def import_vacancy_exam(request: HttpRequest, pk: str) -> JsonResponse:
    if not has_role(request.user, COMPANY_ROLE) and not request.user.is_staff:
        raise APIError("Solo la empresa puede importar cuestionarios.", status=403)
    queryset = Vacancy.objects.all()
    if has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(created_by=request.user)
    vacancy = scoped_record(Vacancy, pk, queryset)
    upload = request.FILES.get("file")
    if upload is None:
        raise APIError("Selecciona el cuestionario Word .docx.")
    if upload.name.rsplit(".", maxsplit=1)[-1].lower() != "docx":
        raise APIError("El cuestionario debe ser un documento Word .docx.")
    if upload.size > 5 * 1024 * 1024:
        raise APIError("El cuestionario Word no puede superar 5 MB.")
    try:
        document = Document(upload)
    except (PackageNotFoundError, BadZipFile, OSError, ValueError, XMLSyntaxError) as error:
        raise APIError("No se pudo leer el cuestionario. Verifica que sea un .docx válido.") from error

    def normalized_header(value: str) -> str:
        decomposed = unicodedata.normalize("NFKD", value.strip().lower())
        plain = "".join(
            character
            for character in decomposed
            if not unicodedata.combining(character)
        )
        return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", plain)).strip()

    aliases = {
        "prompt": {"pregunta", "enunciado"},
        "type": {"tipo", "tipo de pregunta"},
        "options": {
            "opciones",
            "opciones separadas por",
            "opciones separadas por barra vertical",
        },
        "answer": {
            "respuesta correcta o guia de revision",
            "respuesta correcta",
            "respuesta modelo",
        },
    }
    exam_table = None
    header_indexes: dict[str, int] = {}
    for table in document.tables:
        if not table.rows:
            continue
        headers = [normalized_header(cell.text) for cell in table.rows[0].cells]
        matched = {
            field: headers.index(alias)
            for field, names in aliases.items()
            for alias in names
            if alias in headers
        }
        if len(matched) == len(aliases) and len(headers) == len(aliases):
            exam_table = table
            header_indexes = matched
            break
    if exam_table is None:
        raise APIError(
            "El Word debe incluir una tabla con las columnas Pregunta, Tipo, Opciones y Respuesta correcta o guía de revisión. Usa la plantilla."
        )

    questions: list[dict[str, Any]] = []
    for row_number, row in enumerate(exam_table.rows[1:], start=2):
        values = {
            field: row.cells[index].text.strip()
            for field, index in header_indexes.items()
        }
        if not any(values.values()):
            continue
        normalized_type = normalized_header(values["type"])
        if normalized_type in {"cerrada", "opcion multiple", "choice", "multiple choice"}:
            options = [
                option.strip()
                for option in re.split(r"[|\n]", values["options"])
                if option.strip()
            ]
            questions.append(
                {
                    "id": str(uuid.uuid4()),
                    "prompt": values["prompt"],
                    "type": "choice",
                    "options": options,
                    "correct_answer": values["answer"],
                }
            )
        elif normalized_type in {"abierta", "respuesta abierta", "text", "open"}:
            if values["options"]:
                raise APIError(f"La pregunta abierta de la fila {row_number} no debe tener opciones.")
            question: dict[str, Any] = {
                "id": str(uuid.uuid4()),
                "prompt": values["prompt"],
                "type": "text",
            }
            if values["answer"]:
                question["review_guide"] = values["answer"]
            questions.append(question)
        else:
            raise APIError(
                f"El tipo de pregunta de la fila {row_number} debe ser Cerrada o Abierta."
            )
    normalized_questions = normalized_exam_questions(questions)
    exam = VacancyExam.objects.filter(vacancy=vacancy).first()
    exam = exam or VacancyExam(vacancy=vacancy)
    exam.questions = normalized_questions
    try:
        save_validated(exam)
    except IntegrityError:
        exam = VacancyExam.objects.get(vacancy=vacancy)
        exam.questions = normalized_questions
        save_validated(exam)
    return JsonResponse(
        {
            "vacancy_id": vacancy.pk,
            "vacancy_title": vacancy.title,
            "questions": exam.questions,
            "imported": len(normalized_questions),
        },
        status=201,
    )


@api_endpoint(
    ["GET"],
    staff_only=False,
    permission_model="vacancies.vacancy",
)
def vacancy_exam_template(request: HttpRequest, pk: str) -> HttpResponse:
    if not has_role(request.user, COMPANY_ROLE) and not request.user.is_staff:
        raise APIError("Solo la empresa puede descargar esta plantilla.", status=403)
    queryset = Vacancy.objects.all()
    if has_role(request.user, COMPANY_ROLE):
        queryset = queryset.filter(created_by=request.user)
    scoped_record(Vacancy, pk, queryset)
    document = Document()
    document.add_heading("Plantilla de examen - NexHire", 0)
    document.add_paragraph(
        "Agrega una pregunta por fila. En Tipo escribe Cerrada o Abierta. "
        "Para preguntas cerradas, escribe de 2 a 6 opciones separadas por | y "
        "la respuesta correcta exacta. Para las abiertas, deja Opciones vacío; "
        "puedes agregar una guía de respuesta para que la empresa la use al revisar."
    )
    document.add_paragraph(
        "La clave correcta y la guía de revisión nunca se muestran al candidato. "
        "El sistema califica automáticamente las preguntas cerradas; las abiertas "
        "son revisadas por la empresa."
    )
    table = document.add_table(rows=1, cols=4)
    table.style = "Light Shading Accent 1"
    for cell, label in zip(
        table.rows[0].cells,
        (
            "Pregunta",
            "Tipo",
            "Opciones (separadas por |)",
            "Respuesta correcta o guía de revisión",
        ),
    ):
        cell.text = label
    examples = (
        (
            "¿Qué práctica ayuda a mantener un servicio confiable?",
            "Cerrada",
            "Probar los cambios | Omitir validaciones | Compartir claves",
            "Probar los cambios",
        ),
        (
            "Describe cómo investigarías un error difícil de reproducir.",
            "Abierta",
            "",
            "Revisar evidencia, intentar reproducirlo, documentar hallazgos y comunicar solución.",
        ),
    )
    for values in examples:
        row = table.add_row()
        for cell, value in zip(row.cells, values):
            cell.text = value
    document.add_paragraph(
        "El candidato tendrá hasta 2 intentos. Un resultado menor a 70% en preguntas "
        "cerradas permite un segundo intento; las preguntas abiertas requieren revisión manual."
    )
    content = io.BytesIO()
    document.save(content)
    response = HttpResponse(
        content.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    response["Content-Disposition"] = 'attachment; filename="plantilla-examen-nexhire.docx"'
    return response


@api_endpoint(
    ["GET", "POST"],
    staff_only=False,
    permission_model="vacancies.vacancy",
)
def historical_profiles(request: HttpRequest) -> JsonResponse:
    if not has_role(request.user, COMPANY_ROLE) and not request.user.is_staff:
        raise APIError("Solo la empresa puede gestionar sus datos históricos.", status=403)
    if request.method == "GET":
        queryset = HistoricalCandidateProfile.objects.all()
        if has_role(request.user, COMPANY_ROLE):
            queryset = queryset.filter(company=request.user)
        results, pagination = paginate(request, queryset)
        return JsonResponse(
            {
                **pagination,
                "results": [
                    {
                        "id": item.pk,
                        "job_title": item.job_title,
                        "skills": item.skills,
                        "years_experience": item.years_experience,
                    }
                    for item in results
                ],
            }
        )

    if not has_role(request.user, COMPANY_ROLE):
        raise APIError("Solo una empresa puede cargar datos históricos.", status=403)
    upload = request.FILES.get("file")
    if upload is None:
        raise APIError("Selecciona un documento Word .docx.")
    if Path(upload.name).suffix.lower() != ".docx":
        raise APIError("El documento debe estar en formato Word .docx.")
    if upload.size > 5 * 1024 * 1024:
        raise APIError("El documento Word no puede superar 5 MB.")
    try:
        document = Document(upload)
    except (
        PackageNotFoundError,
        BadZipFile,
        OSError,
        ValueError,
        XMLSyntaxError,
    ) as error:
        raise APIError("No se pudo leer el documento Word. Verifica que sea un .docx válido.") from error

    def normalized_header(value: str) -> str:
        decomposed = unicodedata.normalize("NFKD", value.strip().lower())
        without_accents = "".join(
            character for character in decomposed
            if not unicodedata.combining(character)
        )
        return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", without_accents)).strip()

    expected_headers = {
        "puesto": {"puesto", "nombre del puesto"},
        "habilidades": {"habilidades", "competencias", "habilidades requeridas"},
        "anios_experiencia": {
            "anos de experiencia",
            "experiencia en anos",
            "anios de experiencia",
        },
    }
    data_table = None
    header_indexes: dict[str, int] = {}
    for table in document.tables:
        if not table.rows:
            continue
        headers = [normalized_header(cell.text) for cell in table.rows[0].cells]
        matched = {
            field: headers.index(alias)
            for field, aliases in expected_headers.items()
            for alias in aliases
            if alias in headers
        }
        if len(matched) == len(expected_headers) and len(headers) == len(expected_headers):
            data_table = table
            header_indexes = matched
            break
    if data_table is None:
        raise APIError(
            "El documento debe incluir una tabla de 3 columnas: Puesto, Habilidades y Años de experiencia. Usa la plantilla descargable."
        )

    imported: list[HistoricalCandidateProfile] = []
    for row_number, row in enumerate(data_table.rows[1:], start=2):
        if row_number > 1001:
            raise APIError("El documento puede contener hasta 1000 perfiles.")
        values = {field: row.cells[index].text.strip() for field, index in header_indexes.items()}
        if not any(values.values()):
            continue
        title = values["puesto"]
        raw_skills = values["habilidades"]
        raw_experience = values["anios_experiencia"]
        skills = list(
            dict.fromkeys(
                skill.strip()
                for skill in re.split(r"[;,]", raw_skills)
                if skill.strip()
            )
        )
        if not title or len(title) > 160 or not skills or len(skills) > 50:
            raise APIError(
                f"La fila {row_number} requiere un puesto y de 1 a 50 habilidades separadas por coma o punto y coma."
            )
        try:
            years = Decimal(raw_experience) if raw_experience else None
        except InvalidOperation:
            raise APIError(f"Los años de experiencia en la fila {row_number} no son válidos.") from None
        if years is not None and not Decimal("0") <= years <= Decimal("80"):
            raise APIError(f"Los años de experiencia en la fila {row_number} deben estar entre 0 y 80.")
        imported.append(
            HistoricalCandidateProfile(
                company=request.user,
                job_title=title,
                skills=skills,
                years_experience=years,
            )
        )
    if not imported:
        raise APIError("La tabla no contiene perfiles históricos para importar.")

    existing_ids = list(
        HistoricalCandidateProfile.objects.filter(company=request.user).values_list(
            "pk",
            flat=True,
        )
    )
    HistoricalCandidateProfile.objects.bulk_create(imported)
    if existing_ids:
        HistoricalCandidateProfile.objects.filter(
            company=request.user,
            pk__in=existing_ids,
        ).delete()
    return JsonResponse(
        {
            "imported": len(imported),
            "message": "El conjunto histórico fue reemplazado correctamente.",
        },
        status=201,
    )


@api_endpoint(
    ["GET"],
    staff_only=False,
    permission_model="vacancies.vacancy",
)
def historical_profiles_template(request: HttpRequest) -> HttpResponse:
    if not has_role(request.user, COMPANY_ROLE) and not request.user.is_staff:
        raise APIError("Solo la empresa puede descargar esta plantilla.", status=403)
    document = Document()
    document.add_heading("Plantilla de perfiles laborales históricos - NexHire", 0)
    document.add_paragraph(
        "Completa una fila por perfil anterior. Los datos se usarán como referencia "
        "para comparar habilidades y experiencia con candidatos de vacantes similares."
    )
    document.add_heading("Privacidad", level=1)
    document.add_paragraph(
        "No incluyas nombres, correos, teléfonos, currículums, identificadores ni "
        "ningún otro dato que identifique a una persona. Solo se requiere información "
        "profesional anonimizada."
    )
    document.add_heading("Cómo llenar la tabla", level=1)
    document.add_paragraph(
        "Escribe el puesto, las habilidades separadas por coma y los años de experiencia. "
        "Si no conoces los años, deja esa celda vacía. Puedes agregar hasta 1,000 filas."
    )
    table = document.add_table(rows=1, cols=3)
    table.style = "Light Shading Accent 1"
    for cell, label in zip(
        table.rows[0].cells,
        ("Puesto", "Habilidades", "Años de experiencia"),
    ):
        cell.text = label
    for values in (
        ("Desarrollador Backend", "Python, Django, SQL", "4"),
        ("QA Automation Engineer", "Playwright, TypeScript, CI/CD", "3"),
    ):
        row = table.add_row()
        for cell, value in zip(row.cells, values):
            cell.text = value
    document.add_paragraph(
        "Conserva los encabezados de la tabla. El archivo debe ser .docx y no superar 5 MB. "
        "Al importar, este conjunto sustituirá las referencias anteriores de la empresa."
    )
    content = io.BytesIO()
    document.save(content)
    response = HttpResponse(
        content.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    response["Content-Disposition"] = 'attachment; filename="plantilla-historicos-nexhire.docx"'
    return response
