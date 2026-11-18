import { useEffect, useState, type ChangeEvent } from "react";
import {
  ClipboardCheck,
  FileUp,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import { ApiError, api, type ApiRecord } from "../services/api";

type VacancyOption = ApiRecord & { title: string };
type ExamQuestion = {
  id: string;
  prompt: string;
  type: "choice" | "text";
  options?: string[];
  correct_answer?: string;
  review_guide?: string;
};
type ExamQuestionDraft = {
  id: string;
  prompt: string;
  type: "choice" | "text";
  optionsText: string;
  correctAnswer: string;
  reviewGuide: string;
};

function toDraft(question: ExamQuestion): ExamQuestionDraft {
  return {
    id: question.id,
    prompt: question.prompt,
    type: question.type,
    optionsText: question.options?.join("\n") ?? "",
    correctAnswer: question.correct_answer ?? "",
    reviewGuide: question.review_guide ?? "",
  };
}

function newQuestion(): ExamQuestionDraft {
  return {
    id: crypto.randomUUID(),
    prompt: "",
    type: "choice",
    optionsText: "Opción 1\nOpción 2",
    correctAnswer: "",
    reviewGuide: "",
  };
}

export default function CompanyExamPage() {
  const [vacancies, setVacancies] = useState<VacancyOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [questions, setQuestions] = useState<ExamQuestionDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    api.list<VacancyOption>("/api/vacancies/")
      .then((result) => {
        if (!active) return;
        setVacancies(result.results);
        if (result.results[0]) setSelectedId(result.results[0].id);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof ApiError
              ? loadError.message
              : "No se pudieron cargar las vacantes.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    api.read<{ questions: ExamQuestion[] }>(`/api/vacancies/${selectedId}/exam/`)
      .then(async (result) => {
        if (!active) return;
        if (result.questions.length) {
          setQuestions(result.questions.map(toDraft));
          return;
        }
        setGenerating(true);
        const generated = await api.create<{
          questions: ExamQuestion[];
          message: string;
        }>(`/api/vacancies/${selectedId}/exam/generate/`, {});
        if (!active) return;
        setQuestions(generated.questions.map(toDraft));
        setNotice(generated.message);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof ApiError
              ? loadError.message
              : "No se pudo cargar o generar el examen para la vacante.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setGenerating(false);
        }
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  function updateQuestion(index: number, patch: Partial<ExamQuestionDraft>) {
    setQuestions((current) =>
      current.map((question, currentIndex) =>
        currentIndex === index ? { ...question, ...patch } : question,
      ),
    );
  }

  async function generateExam() {
    if (!selectedId) return;
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const generated = await api.create<{
        questions: ExamQuestion[];
        message: string;
      }>(`/api/vacancies/${selectedId}/exam/generate/`, {});
      setQuestions(generated.questions.map(toDraft));
      setNotice(generated.message);
    } catch (generateError: unknown) {
      setError(
        generateError instanceof ApiError
          ? generateError.message
          : "No se pudo generar el examen de la vacante.",
      );
    } finally {
      setGenerating(false);
    }
  }

  async function importQuestionnaire(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !selectedId) return;
    setImporting(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.set("file", file);
      const imported = await api.uploadMultipart<{
        questions: ExamQuestion[];
        imported: number;
      }>(`/api/vacancies/${selectedId}/exam/import/`, formData);
      setQuestions(imported.questions.map(toDraft));
      setNotice(`Se importaron y guardaron ${imported.imported} preguntas. Revisa o ajusta el examen antes de asignarlo.`);
    } catch (importError: unknown) {
      setError(
        importError instanceof ApiError
          ? importError.message
          : "No se pudo importar el cuestionario Word.",
      );
    } finally {
      setImporting(false);
    }
  }

  async function saveExam() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = questions.map((question) => {
        const prompt = question.prompt.trim();
        if (!prompt) throw new Error("Escribe el enunciado de todas las preguntas.");
        if (question.type === "text") {
          return {
            id: question.id,
            prompt,
            type: "text" as const,
            ...(question.reviewGuide.trim()
              ? { review_guide: question.reviewGuide.trim() }
              : {}),
          };
        }
        const options = question.optionsText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
        if (options.length < 2 || options.length > 6) {
          throw new Error("Cada pregunta cerrada debe tener entre 2 y 6 opciones.");
        }
        if (new Set(options).size !== options.length) {
          throw new Error("Las opciones de cada pregunta deben ser distintas.");
        }
        if (!options.includes(question.correctAnswer)) {
          throw new Error("Selecciona la respuesta correcta de cada pregunta cerrada.");
        }
        return {
          id: question.id,
          prompt,
          type: "choice" as const,
          options,
          correct_answer: question.correctAnswer,
        };
      });
      await api.replace(`/api/vacancies/${selectedId}/exam/`, { questions: payload });
      setNotice("El examen quedó guardado para esta vacante.");
    } catch (saveError: unknown) {
      setError(
        saveError instanceof ApiError || saveError instanceof Error
          ? saveError.message
          : "No se pudo guardar el examen.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="company-exam-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">EVALUACIÓN POR VACANTE</span>
          <h1>Exámenes</h1>
          <p>Genera un borrador según el puesto o importa y revisa tu cuestionario Word.</p>
        </div>
      </div>

      <div className="panel company-exam-config">
        <label className="form-field" htmlFor="exam-vacancy">
          <span>Vacante</span>
          <select
            id="exam-vacancy"
            onChange={(event) => {
              setLoading(true);
              setError("");
              setNotice("");
              setQuestions([]);
              setSelectedId(event.target.value);
            }}
            value={selectedId}
          >
            {vacancies.map((vacancy) => (
              <option key={vacancy.id} value={vacancy.id}>{vacancy.title}</option>
            ))}
          </select>
        </label>
        <div className="company-exam-tools">
          <button
            className="outline-button"
            disabled={!selectedId || generating || importing}
            onClick={() => void generateExam()}
            type="button"
          >
            <RefreshCw size={15} /> {generating ? "Generando..." : "Generar borrador"}
          </button>
          <label className={`outline-button exam-import-label ${!selectedId || importing ? "exam-control-disabled" : ""}`}>
            <FileUp size={15} /> {importing ? "Importando..." : "Importar Word"}
            <input
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              disabled={!selectedId || importing}
              onChange={(event) => void importQuestionnaire(event)}
              type="file"
            />
          </label>
          {selectedId && (
            <a className="exam-template-link" href={`/api/vacancies/${selectedId}/exam/template/`}>
              Descargar plantilla
            </a>
          )}
        </div>
        <p>El borrador se genera según los datos de la vacante; revisa las respuestas correctas antes de guardarlo. Se admiten hasta 20 preguntas. El candidato dispone de 2 intentos; las preguntas abiertas requieren revisión manual.</p>
      </div>

      {error && <div className="form-error" role="alert">{error}</div>}
      {notice && <div className="application-success" role="status">{notice}</div>}

      {loading || generating ? (
        <div className="empty-state panel">{generating ? "Preparando examen para la vacante..." : "Cargando configuración del examen..."}</div>
      ) : !selectedId ? (
        <div className="empty-state panel">Crea una vacante antes de configurar el examen.</div>
      ) : questions.length === 0 ? (
        <div className="empty-state panel company-exam-empty">
          <ClipboardCheck size={28} />
          <strong>No hay preguntas configuradas</strong>
          <span>Genera un examen para este puesto o importa tu cuestionario Word.</span>
        </div>
      ) : (
        <div className="company-exam-questions">
          {questions.map((question, index) => {
            const options = question.optionsText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
            return (
              <article className="panel company-exam-question" key={question.id}>
                <header>
                  <strong>Pregunta {index + 1}</strong>
                  <button
                    aria-label={`Eliminar pregunta ${index + 1}`}
                    className="icon-button danger-icon"
                    onClick={() => setQuestions((current) => current.filter((item) => item.id !== question.id))}
                    type="button"
                  >
                    <Trash2 size={16} />
                  </button>
                </header>
                <label className="form-field">
                  <span>Enunciado</span>
                  <textarea
                    maxLength={500}
                    onChange={(event) => updateQuestion(index, { prompt: event.target.value })}
                    rows={2}
                    value={question.prompt}
                  />
                </label>
                <label className="form-field">
                  <span>Tipo de pregunta</span>
                  <select
                    onChange={(event) => updateQuestion(index, {
                      type: event.target.value as "choice" | "text",
                      optionsText: event.target.value === "choice" ? "Opción 1\nOpción 2" : "",
                      correctAnswer: "",
                      reviewGuide: "",
                    })}
                    value={question.type}
                  >
                    <option value="choice">Cerrada · opción múltiple</option>
                    <option value="text">Abierta · revisión manual</option>
                  </select>
                </label>
                {question.type === "choice" ? (
                  <>
                    <label className="form-field">
                      <span>Opciones (una por línea; de 2 a 6)</span>
                      <textarea
                        onChange={(event) => updateQuestion(index, {
                          optionsText: event.target.value,
                          correctAnswer: event.target.value.split(/\r?\n/).map((item) => item.trim()).includes(question.correctAnswer)
                            ? question.correctAnswer
                            : "",
                        })}
                        rows={4}
                        value={question.optionsText}
                      />
                    </label>
                    <label className="form-field">
                      <span>Respuesta correcta</span>
                      <select
                        onChange={(event) => updateQuestion(index, { correctAnswer: event.target.value })}
                        value={question.correctAnswer}
                      >
                        <option value="">Selecciona la respuesta</option>
                        {options.map((option) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    </label>
                  </>
                ) : (
                  <label className="form-field">
                    <span>Guía de revisión (solo visible para la empresa)</span>
                    <textarea
                      maxLength={2000}
                      onChange={(event) => updateQuestion(index, { reviewGuide: event.target.value })}
                      placeholder="Criterios o respuesta esperada para apoyar la revisión"
                      rows={3}
                      value={question.reviewGuide}
                    />
                  </label>
                )}
              </article>
            );
          })}
        </div>
      )}

      <div className="company-exam-save-row">
        <button
          className="outline-button"
          disabled={!selectedId || questions.length >= 20 || loading || saving}
          onClick={() => setQuestions((current) => [...current, newQuestion()])}
          type="button"
        >
          <Plus size={16} /> Agregar pregunta
        </button>
        <button className="primary-button" disabled={!selectedId || loading || saving || questions.length === 0} onClick={() => void saveExam()} type="button">
          <Save size={17} /> {saving ? "Guardando..." : "Guardar examen"}
        </button>
      </div>
    </section>
  );
}
