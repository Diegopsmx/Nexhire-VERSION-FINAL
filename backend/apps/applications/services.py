"""Business logic for applications and candidate progress."""

import re
import unicodedata
from collections import Counter
from io import BytesIO
from statistics import median
from typing import Any
from zipfile import BadZipFile

from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from apps.vacancies.models import HistoricalCandidateProfile


def extract_resume_text(candidate: Any) -> str:
    if not candidate.resume:
        raise ValueError(
            "El candidato aún no ha cargado un currículum. La comparación automática requiere un archivo PDF o DOCX."
        )

    extension = candidate.resume.name.rsplit(".", maxsplit=1)[-1].lower()
    try:
        with candidate.resume.open("rb") as resume_file:
            content = resume_file.read(10 * 1024 * 1024 + 1)
    except OSError as error:
        raise ValueError("No se pudo abrir el currículum del candidato.") from error
    if len(content) > 10 * 1024 * 1024:
        raise ValueError("El currículum supera el tamaño máximo de análisis de 10 MB.")
    if extension == "pdf":
        try:
            reader = PdfReader(BytesIO(content))
            resume_text = "\n".join(page.extract_text() or "" for page in reader.pages)
        except (PdfReadError, OSError, EOFError, ValueError) as error:
            raise ValueError("El archivo PDF está dañado o no se puede leer.") from error
    elif extension == "docx":
        try:
            document = Document(BytesIO(content))
            text_parts = [paragraph.text for paragraph in document.paragraphs]
            text_parts.extend(
                cell.text
                for table in document.tables
                for row in table.rows
                for cell in row.cells
            )
            resume_text = "\n".join(text_parts)
        except (PackageNotFoundError, BadZipFile, OSError, ValueError) as error:
            raise ValueError("El archivo DOCX está dañado o no se puede leer.") from error
    else:
        raise ValueError(
            "La comparación automática admite currículums PDF o DOCX. El archivo DOC puede descargarse para revisión manual."
        )
    if not resume_text.strip():
        raise ValueError(
            "No se pudo extraer texto del currículum. Si es un PDF escaneado, se requiere una versión con texto seleccionable."
        )
    return resume_text


def normalize_job_title(title: str) -> frozenset[str]:
    decomposed = unicodedata.normalize("NFKD", title).casefold()
    without_accents = "".join(
        character
        for character in decomposed
        if not unicodedata.combining(character)
    )
    stop_words = {
        "a",
        "al",
        "de",
        "del",
        "el",
        "en",
        "la",
        "las",
        "los",
        "y",
        "jr",
        "junior",
        "semi",
        "senior",
        "sr",
    }
    return frozenset(
        word
        for word in re.findall(r"[a-z0-9]+", without_accents)
        if word not in stop_words
    )


def job_titles_are_similar(first: str, second: str) -> bool:
    first_words = normalize_job_title(first)
    second_words = normalize_job_title(second)
    if not first_words or not second_words:
        return False
    if first_words == second_words:
        return True
    shared_words = len(first_words & second_words)
    return (
        shared_words >= 2
        and shared_words * 3 >= min(len(first_words), len(second_words)) * 2
    )


def compare_candidate_to_history(application: Any) -> dict[str, Any]:
    company_records = list(
        HistoricalCandidateProfile.objects.filter(
            company=application.vacancy.created_by
        )
    )
    records = [
        record
        for record in company_records
        if job_titles_are_similar(record.job_title, application.vacancy.title)
    ]
    if not records:
        historical_titles = sorted({record.job_title for record in company_records})
        message = (
            "Tu empresa no ha cargado datos históricos."
            if not company_records
            else (
                f"Hay {len(company_records)} perfiles históricos, pero ninguno "
                f"coincide con «{application.vacancy.title}». Puestos cargados: "
                f"{', '.join(historical_titles[:5])}. Revisa que sean del mismo "
                "tipo de puesto."
            )
        )
        return {
            "available": False,
            "message": message,
            "matched_historical_job_titles": [],
            "required_skills": [],
            "matched_skills": [],
            "missing_skills": [],
            "match_percentage": None,
            "historical_profiles": 0,
            "historical_median_experience": None,
            "candidate_experience": None,
        }

    skill_counts: Counter[str] = Counter()
    for record in records:
        skill_counts.update(
            skill.strip()
            for skill in record.skills
            if isinstance(skill, str) and skill.strip()
        )
    required_skills = sorted(skill_counts, key=lambda skill: (-skill_counts[skill], skill.casefold()))
    resume_text = extract_resume_text(application.candidate)

    matched_skills = [
        skill
        for skill in required_skills
        if re.search(rf"(?<!\w){re.escape(skill)}(?!\w)", resume_text, re.IGNORECASE)
    ]
    missing_skills = [skill for skill in required_skills if skill not in matched_skills]
    percentage = round(100 * len(matched_skills) / len(required_skills)) if required_skills else 0
    historical_experience = [
        float(record.years_experience)
        for record in records
        if record.years_experience is not None
    ]
    experience_match = re.search(
        r"(\d+(?:[.,]\d+)?)\s*(?:años?|anos?|years?)\s+(?:de\s+)?experiencia",
        resume_text,
        re.IGNORECASE,
    )
    candidate_experience = (
        float(experience_match.group(1).replace(",", "."))
        if experience_match
        else None
    )
    median_experience = median(historical_experience) if historical_experience else None
    return {
        "available": True,
        "job_title": application.vacancy.title,
        "required_skills": required_skills,
        "matched_skills": matched_skills,
        "missing_skills": missing_skills,
        "match_percentage": percentage,
        "historical_profiles": len(records),
        "matched_historical_job_titles": sorted(
            {record.job_title for record in records}
        ),
        "historical_median_experience": median_experience,
        "candidate_experience": candidate_experience,
        "experience_at_or_above_median": (
            candidate_experience >= median_experience
            if candidate_experience is not None and median_experience is not None
            else None
        ),
        "note": "La comparación es orientativa y utiliza solo habilidades y experiencia laboral; no debe decidir automáticamente una contratación.",
    }
