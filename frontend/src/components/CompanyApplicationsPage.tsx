import { useEffect, useState, type FormEvent } from "react";
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Download,
  Mail,
  Phone,
  UserRound,
} from "lucide-react";
import { ApiError, api, type ApiRecord, type CandidateApplication } from "../services/api";

type ApplicationExam = {
  questions: Array<{
    id: string;
    prompt: string;
    type: "choice" | "text";
    options?: string[];
    correct_answer?: string;
    review_guide?: string;
  }>;
  answers: Record<string, string>;
  score: number | null;
  total_closed_questions: number | null;
  attempts: number;
  passed: boolean | null;
};

type CandidateComparison = {
  available: boolean;
  message?: string;
  job_title?: string;
  required_skills: string[];
  matched_skills: string[];
  missing_skills: string[];
  match_percentage: number | null;
  historical_profiles: number;
  matched_historical_job_titles: string[];
  historical_median_experience: number | null;
  candidate_experience: number | null;
  experience_at_or_above_median?: boolean | null;
  note?: string;
};

type CompanyInterview = ApiRecord & {
  application_id: string;
  scheduled_at: string;
  format: string;
  location: string;
  meeting_url: string;
  status: string;
};

const stages = [
  { value: "received", label: "Recibida" },
  { value: "exam", label: "Examen" },
  { value: "review", label: "En revisión" },
  { value: "interview", label: "Entrevista" },
  { value: "offer", label: "Oferta" },
  { value: "hired", label: "Contratada" },
  { value: "rejected", label: "Rechazada" },
];

export default function CompanyApplicationsPage() {
  const [applications, setApplications] = useState<CandidateApplication[]>([]);
  const [interviews, setInterviews] = useState<CompanyInterview[]>([]);
  const [exam, setExam] = useState<ApplicationExam | null>(null);
  const [comparison, setComparison] = useState<CandidateComparison | null>(null);
  const [scheduleFor, setScheduleFor] = useState<CandidateApplication | null>(null);
  const [scheduledAt, setScheduledAt] = useState("");
  const [format, setFormat] = useState("video");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [location, setLocation] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadApplications() {
    const [applicationResult, interviewResult] = await Promise.all([
      api.list<CandidateApplication>("/api/applications/"),
      api.list<CompanyInterview>("/api/interviews/"),
    ]);
    setApplications(applicationResult.results);
    setInterviews(interviewResult.results);
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      api.list<CandidateApplication>("/api/applications/"),
      api.list<CompanyInterview>("/api/interviews/"),
    ])
      .then(([applicationResult, interviewResult]) => {
        if (!active) return;
        setApplications(applicationResult.results);
        setInterviews(interviewResult.results);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof ApiError
              ? loadError.message
              : "No se pudieron cargar las postulaciones de tu empresa.",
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

  async function updateStage(application: CandidateApplication, status: string) {
    setBusyId(application.id);
    setError("");
    setNotice("");
    try {
      await api.update("/api/applications/", application.id, { status });
    } catch (updateError: unknown) {
      setError(
        updateError instanceof ApiError
          ? updateError.message
          : "No se pudo actualizar la etapa.",
      );
      setBusyId("");
      return;
    }
    setNotice(`Etapa de ${application.candidate_name} actualizada.`);
    try {
      await loadApplications();
    } catch (refreshError: unknown) {
      setError(
        refreshError instanceof ApiError
          ? `La etapa se actualizó, pero no se pudo refrescar la lista: ${refreshError.message}`
          : "La etapa se actualizó, pero no se pudo refrescar la lista.",
      );
    } finally {
      setBusyId("");
    }
  }

  async function showExam(application: CandidateApplication) {
    setBusyId(application.id);
    setError("");
    setExam(null);
    setComparison(null);
    try {
      setExam(await api.read<ApplicationExam>(`/api/applications/${application.id}/exam/`));
    } catch (loadError: unknown) {
      setError(
        loadError instanceof ApiError
          ? loadError.message
          : "No se pudo cargar la evaluación.",
      );
    } finally {
      setBusyId("");
    }
  }

  async function compareResume(application: CandidateApplication) {
    setBusyId(application.id);
    setError("");
    setExam(null);
    setComparison(null);
    try {
      setComparison(
        await api.read<CandidateComparison>(
          `/api/applications/${application.id}/comparison/`,
        ),
      );
    } catch (compareError: unknown) {
      setError(
        compareError instanceof ApiError
          ? compareError.message
          : "No se pudo comparar el currículum.",
      );
    } finally {
      setBusyId("");
    }
  }

  async function scheduleInterview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scheduleFor) return;
    setBusyId(scheduleFor.id);
    setError("");
    setNotice("");
    try {
      await api.create<CompanyInterview>("/api/interviews/", {
        application_id: scheduleFor.id,
        scheduled_at: new Date(scheduledAt).toISOString(),
        format,
        location,
        meeting_url: meetingUrl,
      });
    } catch (scheduleError: unknown) {
      setError(
        scheduleError instanceof ApiError
          ? scheduleError.message
          : "No se pudo programar la entrevista.",
      );
      setBusyId("");
      return;
    }
    setScheduleFor(null);
    setScheduledAt("");
    setMeetingUrl("");
    setLocation("");
    setNotice(`Entrevista programada para ${scheduleFor.candidate_name}.`);
    try {
      if (scheduleFor.status !== "interview") {
        await api.update("/api/applications/", scheduleFor.id, { status: "interview" });
      }
    } catch (stageError: unknown) {
      setError(
        stageError instanceof ApiError
          ? `La entrevista se guardó, pero no se pudo cambiar la etapa: ${stageError.message}`
          : "La entrevista se guardó, pero no se pudo cambiar la etapa.",
      );
    }
    try {
      await loadApplications();
    } catch (refreshError: unknown) {
      setError(
        refreshError instanceof ApiError
          ? `La entrevista se guardó, pero no se pudo refrescar la lista: ${refreshError.message}`
          : "La entrevista se guardó, pero no se pudo refrescar la lista.",
      );
    } finally {
      setBusyId("");
    }
  }

  function closeDetails() {
    setExam(null);
    setComparison(null);
  }

  return (
    <section className="company-applications-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">PROCESO DE SELECCIÓN</span>
          <h1>Postulaciones</h1>
          <p>Revisa perfiles, administra etapas, exámenes y entrevistas de tus vacantes.</p>
        </div>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {notice && <div className="application-success" role="status">{notice}</div>}

      {loading ? (
        <div className="empty-state panel">Cargando postulaciones...</div>
      ) : applications.length === 0 ? (
        <div className="empty-state panel">Aún no hay postulaciones para tus vacantes.</div>
      ) : (
        <div className="company-application-list">
          {applications.map((application) => {
            const interview = interviews.find((item) => item.application_id === application.id && item.status !== "canceled");
            return (
              <article className="panel company-application-card" key={application.id}>
                <header className="company-application-heading">
                  <span className="company-candidate-avatar"><UserRound size={18} /></span>
                  <div className="company-application-candidate">
                    <strong>{application.candidate_name}</strong>
                    <span>{application.vacancy_title}</span>
                  </div>
                  <label className="company-stage-select">
                    <span>Etapa</span>
                    <select
                      disabled={busyId === application.id}
                      onChange={(event) => void updateStage(application, event.target.value)}
                      value={application.status}
                    >
                      {stages.map((stage) => (
                        <option key={stage.value} value={stage.value}>{stage.label}</option>
                      ))}
                    </select>
                  </label>
                </header>
                <div className="company-application-details">
                  <span><Mail size={14} />{application.candidate_email || "Correo no proporcionado"}</span>
                  <span><Phone size={14} />{application.candidate_phone || "Teléfono no proporcionado"}</span>
                  <span>Postulada el {new Date(application.created_at).toLocaleDateString("es-MX")}</span>
                  <span>ID de postulación: {application.id}</span>
                </div>
                {application.candidate_summary && (
                  <p className="company-application-summary">{application.candidate_summary}</p>
                )}
                {interview && (
                  <div className="company-interview-reminder">
                    <CalendarDays size={15} />
                    <span>
                      Entrevista: {new Date(interview.scheduled_at).toLocaleString("es-MX")}
                      {interview.meeting_url && <> · <a href={interview.meeting_url} rel="noreferrer" target="_blank">Enlace</a></>}
                      {interview.location && <> · {interview.location}</>}
                    </span>
                  </div>
                )}
                <div className="company-application-actions">
                  {application.candidate_resume_url && (
                    <a
                      className="outline-button"
                      href={application.candidate_resume_url}
                      rel="noreferrer"
                      target="_blank"
                    >
                      <Download size={15} /> CV
                    </a>
                  )}
                  {application.exam_available && (
                    <button className="outline-button" disabled={busyId === application.id} onClick={() => void showExam(application)} type="button">
                      <ClipboardList size={15} /> Resultado de examen
                    </button>
                  )}
                  <button className="outline-button" disabled={busyId === application.id} onClick={() => void compareResume(application)} type="button">
                    <BarChart3 size={15} /> Comparar CV
                  </button>
                  <button
                    className="primary-button"
                    disabled={busyId === application.id}
                    onClick={() => {
                      setError("");
                      setScheduleFor(application);
                    }}
                    type="button"
                  >
                    <CalendarDays size={15} /> Programar entrevista
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {(exam || comparison) && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeDetails();
        }}>
          <section aria-label={exam ? "Resultado del examen" : "Comparación de currículum"} aria-modal="true" className="company-detail-modal" role="dialog">
            <header>
              <div>
                <span className="eyebrow">{exam ? "EVALUACIÓN" : "COMPARACIÓN ORIENTATIVA"}</span>
                <h2>{exam ? "Respuestas del candidato" : "Coincidencia con datos históricos"}</h2>
              </div>
              <button aria-label="Cerrar" className="icon-button" onClick={closeDetails} type="button">×</button>
            </header>
            {exam ? (
              <div className="company-exam-result">
                {exam.score !== null && (
                  <div className="exam-score-badge">
                    <CheckCircle2 size={17} /> {exam.score} aciertos de {exam.total_closed_questions ?? 0} preguntas cerradas
                  </div>
                )}
                <p>Intentos realizados: {exam.attempts}/2 · {exam.passed === true ? "Aprobado" : exam.passed === false ? "No alcanzó el 70%" : "Pendiente de revisión manual"}</p>
                {exam.questions.map((question, index) => (
                  <article key={question.id}>
                    <strong>{index + 1}. {question.prompt}</strong>
                    <p>{exam.answers[question.id] || "Sin respuesta"}</p>
                    {question.type === "choice" && (
                      <p className="exam-answer-key">Respuesta correcta: {question.correct_answer}</p>
                    )}
                    {question.type === "text" && question.review_guide && (
                      <p className="exam-answer-key">Guía de revisión: {question.review_guide}</p>
                    )}
                  </article>
                ))}
                <p className="company-comparison-note">Las preguntas cerradas se califican automáticamente. Revisa manualmente las respuestas abiertas y usa la guía como referencia.</p>
              </div>
            ) : comparison ? (
              comparison.available ? (
                <div className="company-comparison-result">
                  <div className="comparison-percentage">{comparison.match_percentage ?? 0}%<span>de coincidencia de habilidades</span></div>
                  <p>{comparison.historical_profiles} perfiles históricos para <strong>{comparison.job_title}</strong></p>
                  <p>Puestos históricos utilizados: {comparison.matched_historical_job_titles.join(", ")}</p>
                  <div>
                    <h3>Habilidades coincidentes</h3>
                    <p>{comparison.matched_skills.join(", ") || "No se detectaron coincidencias."}</p>
                  </div>
                  <div>
                    <h3>Habilidades por revisar</h3>
                    <p>{comparison.missing_skills.join(", ") || "No hay habilidades faltantes."}</p>
                  </div>
                  <p className="company-comparison-note">{comparison.note}</p>
                </div>
              ) : (
                <p className="company-comparison-note">{comparison.message}</p>
              )
            ) : null}
          </section>
        </div>
      )}

      {scheduleFor && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setScheduleFor(null);
        }}>
          <section aria-labelledby="schedule-interview-title" aria-modal="true" className="company-detail-modal" role="dialog">
            <header>
              <div>
                <span className="eyebrow">SIGUIENTE ETAPA</span>
                <h2 id="schedule-interview-title">Entrevista con {scheduleFor.candidate_name}</h2>
              </div>
              <button aria-label="Cerrar" className="icon-button" onClick={() => setScheduleFor(null)} type="button">×</button>
            </header>
            <form className="company-interview-form" onSubmit={(event) => void scheduleInterview(event)}>
              <label className="form-field">
                <span>Fecha y hora</span>
                <input onChange={(event) => setScheduledAt(event.target.value)} required type="datetime-local" value={scheduledAt} />
              </label>
              <label className="form-field">
                <span>Modalidad</span>
                <select onChange={(event) => setFormat(event.target.value)} value={format}>
                  <option value="video">Videollamada</option>
                  <option value="in_person">Presencial</option>
                  <option value="phone">Telefónica</option>
                </select>
              </label>
              {format === "video" ? (
                <label className="form-field">
                  <span>Enlace de reunión</span>
                  <input onChange={(event) => setMeetingUrl(event.target.value)} type="url" value={meetingUrl} />
                </label>
              ) : (
                <label className="form-field">
                  <span>{format === "phone" ? "Teléfono de contacto" : "Lugar"}</span>
                  <input onChange={(event) => setLocation(event.target.value)} value={location} />
                </label>
              )}
              <button className="primary-button" disabled={busyId === scheduleFor.id} type="submit">
                <CalendarDays size={16} /> {busyId === scheduleFor.id ? "Guardando..." : "Confirmar entrevista"}
              </button>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
