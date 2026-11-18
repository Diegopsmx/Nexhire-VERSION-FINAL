import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Banknote,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Clock3,
  FileText,
  MapPin,
  Search,
  Send,
} from "lucide-react";
import { ApiError, api, type CandidateApplication, type PublicVacancy } from "../services/api";

type CandidatePortalProps = {
  view: "Dashboard" | "Vacantes" | "Postulaciones";
  userName: string;
  onNavigate: (view: "Vacantes" | "Postulaciones") => void;
};

const employmentTypes: Record<string, string> = {
  full_time: "Tiempo completo",
  part_time: "Medio tiempo",
  contract: "Contrato",
  temporary: "Temporal",
};

const applicationStatuses = [
  { value: "received", label: "Recibida" },
  { value: "exam", label: "Examen" },
  { value: "review", label: "En revisión" },
  { value: "interview", label: "Entrevista" },
  { value: "offer", label: "Oferta" },
  { value: "hired", label: "Contratada" },
  { value: "rejected", label: "No seleccionada" },
];

type CandidateExamQuestion = {
  id: string;
  prompt: string;
  type: "choice" | "text";
  options: string[];
};

function salaryLabel(vacancy: PublicVacancy): string {
  const minimum = vacancy.salary_min ? Number(vacancy.salary_min) : null;
  const maximum = vacancy.salary_max ? Number(vacancy.salary_max) : null;
  const format = (amount: number) =>
    amount.toLocaleString("es-MX", { maximumFractionDigits: 0 });

  if (minimum !== null && maximum !== null) {
    return `$${format(minimum)} - $${format(maximum)} MXN`;
  }
  if (minimum !== null) return `Desde $${format(minimum)} MXN`;
  if (maximum !== null) return `Hasta $${format(maximum)} MXN`;
  return "Sueldo a convenir";
}

function statusLabel(status: string): string {
  return applicationStatuses.find((item) => item.value === status)?.label ?? status;
}

function CandidateVacancyList({
  vacancies,
  applications,
  onApply,
  applyingId,
}: {
  vacancies: PublicVacancy[];
  applications: CandidateApplication[];
  onApply: (vacancy: PublicVacancy) => void;
  applyingId: string | null;
}) {
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [location, setLocation] = useState("");
  const [employmentType, setEmploymentType] = useState("");

  const departments = useMemo(
    () => [...new Set(vacancies.map((vacancy) => vacancy.department).filter(Boolean))].sort(),
    [vacancies],
  );
  const locations = useMemo(
    () => [...new Set(vacancies.map((vacancy) => vacancy.location).filter(Boolean))].sort(),
    [vacancies],
  );
  const filteredVacancies = vacancies.filter((vacancy) => {
    const query = search.trim().toLocaleLowerCase();
    const matchesSearch =
      !query ||
      [vacancy.title, vacancy.department, vacancy.description, vacancy.location, vacancy.company_name]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query);
    return (
      matchesSearch &&
      (!department || vacancy.department === department) &&
      (!location || vacancy.location === location) &&
      (!employmentType || vacancy.employment_type === employmentType)
    );
  });
  const appliedVacancyIds = new Set(applications.map((application) => application.vacancy_id));

  return (
    <>
      <section className="candidate-filter-panel" aria-label="Filtrar vacantes">
        <label className="candidate-search">
          <Search size={17} />
          <input
            aria-label="Buscar puesto"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Puesto, tecnología o palabra clave"
            value={search}
          />
        </label>
        <label className="candidate-filter">
          <span>Área</span>
          <select onChange={(event) => setDepartment(event.target.value)} value={department}>
            <option value="">Todas las áreas</option>
            {departments.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="candidate-filter">
          <span>Ubicación</span>
          <select onChange={(event) => setLocation(event.target.value)} value={location}>
            <option value="">Todas</option>
            {locations.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="candidate-filter">
          <span>Tipo de empleo</span>
          <select onChange={(event) => setEmploymentType(event.target.value)} value={employmentType}>
            <option value="">Todos</option>
            {Object.entries(employmentTypes).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </section>

      <div className="candidate-results-heading">
        <h2>Vacantes disponibles</h2>
        <span>{filteredVacancies.length} resultados</span>
      </div>

      {filteredVacancies.length === 0 ? (
        <div className="candidate-empty">
          <BriefcaseBusiness size={27} />
          <strong>No encontramos vacantes con esos filtros</strong>
          <span>Prueba cambiando el puesto, área o ubicación.</span>
        </div>
      ) : (
        <div className="candidate-vacancy-grid">
          {filteredVacancies.map((vacancy) => {
            const alreadyApplied = appliedVacancyIds.has(vacancy.id);
            return (
              <article className="candidate-vacancy-card" key={vacancy.id}>
                <div className="vacancy-card-top">
                  <span className="vacancy-card-icon"><BriefcaseBusiness size={20} /></span>
                  <span className="vacancy-open-label">Abierta</span>
                </div>
                <h3>{vacancy.title}</h3>
                <p className="vacancy-company">
                  <Building2 size={14} /> Publicada por {vacancy.company_name}
                </p>
                <p className="candidate-vacancy-description">{vacancy.description}</p>
                <div className="candidate-vacancy-meta">
                  {vacancy.department && <span>{vacancy.department}</span>}
                  {vacancy.location && <span><MapPin size={14} />{vacancy.location}</span>}
                  <span><Clock3 size={14} />{employmentTypes[vacancy.employment_type] ?? "Empleo"}</span>
                  <span><Banknote size={14} />{salaryLabel(vacancy)}</span>
                </div>
                <button
                  className={`candidate-apply-button ${alreadyApplied ? "candidate-applied-button" : ""}`}
                  disabled={alreadyApplied || applyingId === vacancy.id}
                  onClick={() => onApply(vacancy)}
                  type="button"
                >
                  {alreadyApplied ? <><CheckCircle2 size={16} /> Ya postulada</> : (
                    <>{applyingId === vacancy.id ? "Enviando..." : "Postularme"} <ArrowRight size={16} /></>
                  )}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function CandidatePortal({
  view,
  userName,
  onNavigate,
}: CandidatePortalProps) {
  const [vacancies, setVacancies] = useState<PublicVacancy[]>([]);
  const [applications, setApplications] = useState<CandidateApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeExam, setActiveExam] = useState<CandidateApplication | null>(null);
  const [examQuestions, setExamQuestions] = useState<CandidateExamQuestion[]>([]);
  const [examAnswers, setExamAnswers] = useState<Record<string, string>>({});
  const [examBusy, setExamBusy] = useState(false);

  async function loadPortalData() {
    const [vacancyResult, applicationResult] = await Promise.all([
      api.list<PublicVacancy>("/api/vacancies/public/"),
      api.list<CandidateApplication>("/api/applications/"),
    ]);
    setVacancies(vacancyResult.results);
    setApplications(applicationResult.results);
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      api.list<PublicVacancy>("/api/vacancies/public/"),
      api.list<CandidateApplication>("/api/applications/"),
    ])
      .then(([vacancyResult, applicationResult]) => {
        if (!active) return;
        setVacancies(vacancyResult.results);
        setApplications(applicationResult.results);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof ApiError
            ? loadError.message
            : "No se pudieron cargar las vacantes y postulaciones.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function applyToVacancy(vacancy: PublicVacancy) {
    setApplyingId(vacancy.id);
    setError("");
    setNotice("");
    try {
      await api.create("/api/applications/", { vacancy_id: vacancy.id });
      await loadPortalData();
      setNotice(`Tu postulación a "${vacancy.title}" fue enviada.`);
    } catch (applyError: unknown) {
      setError(
        applyError instanceof ApiError
          ? applyError.message
          : "No se pudo enviar la postulación.",
      );
    } finally {
      setApplyingId(null);
    }
  }

  async function openExam(application: CandidateApplication) {
    setExamBusy(true);
    setError("");
    setNotice("");
    try {
      const exam = await api.read<{
        questions: CandidateExamQuestion[];
        submitted: boolean;
      }>(`/api/applications/${application.id}/exam/`);
      setExamQuestions(exam.questions);
      setExamAnswers({});
      setActiveExam(application);
    } catch (examError: unknown) {
      setError(
        examError instanceof ApiError
          ? examError.message
          : "No se pudo cargar el examen.",
      );
    } finally {
      setExamBusy(false);
    }
  }

  async function submitExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeExam) return;
    setExamBusy(true);
    setError("");
    try {
      const result = await api.create<{
        score: number;
        total_questions: number;
        percentage: number | null;
        passed: boolean | null;
        attempts: number;
        max_attempts: number;
        attempts_remaining: number;
        retry_allowed: boolean;
        manual_review_required: boolean;
      }>(`/api/applications/${activeExam.id}/exam/`, { answers: examAnswers });
      setActiveExam(null);
      const outcome = result.passed === true
        ? `Aprobaste con ${result.percentage}%. La empresa revisará tus respuestas abiertas.`
        : result.passed === false && result.retry_allowed
          ? `Obtuviste ${result.percentage}%. Puedes volver a intentarlo; te queda 1 intento.`
          : result.passed === false
            ? `Obtuviste ${result.percentage}% en tu segundo intento. La empresa revisará tu proceso.`
            : "Tus respuestas se enviaron. La empresa revisará las respuestas abiertas.";
      setNotice(outcome);
      try {
        await loadPortalData();
      } catch (refreshError: unknown) {
        setError(
          refreshError instanceof ApiError
            ? `Tus respuestas se enviaron, pero no se pudo actualizar el seguimiento: ${refreshError.message}`
            : "Tus respuestas se enviaron, pero no se pudo actualizar el seguimiento.",
        );
      }
    } catch (submitError: unknown) {
      setError(
        submitError instanceof ApiError
          ? submitError.message
          : "No se pudieron enviar tus respuestas.",
      );
    } finally {
      setExamBusy(false);
    }
  }

  const candidateName = userName || "candidato";
  const title =
    view === "Postulaciones" ? "Mis postulaciones" : "Vacantes para ti";

  return (
    <section className="candidate-portal">
      {view === "Dashboard" && (
        <div className="candidate-hero">
          <span className="public-eyebrow">PORTAL DE CANDIDATO</span>
          <h1>Hola, {candidateName}</h1>
          <p>Encuentra tu próxima oportunidad y consulta el avance de tus postulaciones.</p>
          <button className="candidate-hero-link" onClick={() => onNavigate("Postulaciones")} type="button">
            <FileText size={16} /> Mis postulaciones
            <span>{applications.length}</span>
          </button>
        </div>
      )}

      <div className="candidate-page-heading">
        <div>
          <span className="eyebrow">{view === "Postulaciones" ? "SEGUIMIENTO" : "OPORTUNIDADES"}</span>
          <h1>{view === "Dashboard" ? "Todas las vacantes" : title}</h1>
          <p>
            {view === "Postulaciones"
              ? "Consulta el estado de cada postulación según la vacante que elegiste."
              : "Filtra por puesto, área, ubicación o tipo de empleo."}
          </p>
        </div>
        {view === "Dashboard" && (
          <button className="outline-button" onClick={() => onNavigate("Vacantes")} type="button">
            Ver todas <ArrowRight size={15} />
          </button>
        )}
      </div>

      {error && <div className="form-error candidate-message" role="alert">{error}</div>}
      {notice && <div className="application-success candidate-message" role="status">{notice}</div>}

      {loading ? (
        <div className="candidate-empty">Cargando tu portal...</div>
      ) : view === "Postulaciones" ? (
        applications.length === 0 ? (
          <div className="candidate-empty">
            <FileText size={27} />
            <strong>Aún no tienes postulaciones</strong>
            <span>Explora las vacantes y postúlate a las que te interesen.</span>
            <button className="primary-button" onClick={() => onNavigate("Vacantes")} type="button">
              Buscar vacantes
            </button>
          </div>
        ) : (
          <div className="candidate-applications">
            {applications.map((application) => {
              const isRejected = application.status === "rejected";
              const currentStep = applicationStatuses.findIndex(
                (status) => status.value === application.status,
              );
              return (
                <article className="candidate-application-card" key={application.id}>
                  <div className="candidate-application-heading">
                    <div className="candidate-application-icon"><BriefcaseBusiness size={19} /></div>
                    <div>
                      <h2>{application.vacancy_title}</h2>
                      <p><Building2 size={14} /> {application.company_name}</p>
                    </div>
                    <span className={`application-status-badge application-status-${application.status}`}>
                      {statusLabel(application.status)}
                    </span>
                  </div>
                  <div className="candidate-application-meta">
                    {application.vacancy_department && <span>{application.vacancy_department}</span>}
                    {application.vacancy_location && <span><MapPin size={14} />{application.vacancy_location}</span>}
                    <span>Postulada el {new Date(application.created_at).toLocaleDateString("es-MX")}</span>
                  </div>
                  {application.exam_attempts > 0 && (
                    <p className={`candidate-exam-result-note ${application.exam_passed === true ? "candidate-exam-result-passed" : ""}`}>
                      {application.exam_total
                        ? `Último resultado: ${application.exam_score ?? 0}/${application.exam_total} preguntas cerradas · intento ${application.exam_attempts}/${application.exam_max_attempts}.`
                        : `Intento ${application.exam_attempts}/${application.exam_max_attempts} enviado; la empresa revisará tus respuestas abiertas.`}
                      {application.exam_passed === true && " Aprobado."}
                      {application.exam_passed === false && application.exam_attempts >= application.exam_max_attempts && " Se agotaron los intentos; la empresa revisará tu proceso."}
                    </p>
                  )}
                  {application.status === "exam" &&
                    application.exam_available &&
                    application.exam_attempts < application.exam_max_attempts && (
                    <button
                      className="candidate-exam-button"
                      disabled={examBusy}
                      onClick={() => void openExam(application)}
                      type="button"
                    >
                      <FileText size={15} /> {examBusy ? "Cargando examen..." : application.exam_attempts ? "Reintentar examen" : "Contestar examen"}
                    </button>
                  )}
                  {isRejected ? (
                    <p className="application-terminal-note">Este proceso ha finalizado.</p>
                  ) : (
                    <ol className="application-progress" aria-label={`Seguimiento de ${application.vacancy_title}`}>
                      {applicationStatuses.slice(0, 6).map((status, index) => {
                        const completed = index <= currentStep;
                        return (
                          <li className={completed ? "application-step-complete" : ""} key={status.value}>
                            <span>{index + 1}</span>
                            <small>{status.label}</small>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : (
        <CandidateVacancyList
          applications={applications}
          applyingId={applyingId}
          onApply={(vacancy) => void applyToVacancy(vacancy)}
          vacancies={vacancies}
        />
      )}
      {activeExam && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !examBusy) setActiveExam(null);
        }}>
          <section aria-labelledby="candidate-exam-title" aria-modal="true" className="candidate-exam-modal" role="dialog">
            <header>
              <span className="eyebrow">EXAMEN DE SELECCIÓN</span>
              <h2 id="candidate-exam-title">{activeExam.vacancy_title}</h2>
              <p>Responde todas las preguntas. Tienes hasta 2 intentos; para aprobar se requiere al menos 70% de aciertos en preguntas cerradas. Las respuestas abiertas las revisará la empresa.</p>
            </header>
            <form onSubmit={(event) => void submitExam(event)}>
              {examQuestions.map((question, index) => (
                <fieldset className="candidate-exam-question" key={question.id}>
                  <legend>{index + 1}. {question.prompt}</legend>
                  {question.type === "choice" ? (
                    question.options.map((option) => (
                      <label className="candidate-exam-option" key={option}>
                        <input
                          checked={examAnswers[question.id] === option}
                          name={question.id}
                          onChange={() => setExamAnswers((current) => ({ ...current, [question.id]: option }))}
                          required
                          type="radio"
                          value={option}
                        />
                        {option}
                      </label>
                    ))
                  ) : (
                    <textarea
                      maxLength={2000}
                      onChange={(event) => setExamAnswers((current) => ({ ...current, [question.id]: event.target.value }))}
                      required
                      rows={4}
                      value={examAnswers[question.id] ?? ""}
                    />
                  )}
                </fieldset>
              ))}
              <div className="candidate-exam-actions">
                <button className="outline-button" disabled={examBusy} onClick={() => setActiveExam(null)} type="button">Cancelar</button>
                <button className="primary-button" disabled={examBusy} type="submit">
                  <Send size={15} /> {examBusy ? "Enviando..." : "Enviar respuestas"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
