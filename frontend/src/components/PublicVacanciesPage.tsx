import { useEffect, useState } from "react";
import {
  ArrowRight,
  Banknote,
  BriefcaseBusiness,
  Building2,
  Clock3,
  MapPin,
} from "lucide-react";
import { ApiError, api, type PublicVacancy } from "../services/api";

type PublicVacanciesPageProps = {
  onAuthenticate: (vacancyId: string, page: "login" | "register") => void;
};

const CURRENT_YEAR = new Date().getFullYear();

const employmentTypes: Record<string, string> = {
  full_time: "Tiempo completo",
  part_time: "Medio tiempo",
  contract: "Contrato",
  temporary: "Temporal",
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

export default function PublicVacanciesPage({
  onAuthenticate,
}: PublicVacanciesPageProps) {
  const [vacancies, setVacancies] = useState<PublicVacancy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    api.list<PublicVacancy>("/api/vacancies/public/")
      .then((response) => {
        if (mounted) setVacancies(response.results);
      })
      .catch((loadError: unknown) => {
        if (mounted) {
          setError(
            loadError instanceof ApiError
              ? loadError.message
              : "No se pudieron cargar las vacantes. Intenta de nuevo.",
          );
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <main className="public-page">
      <header className="public-header">
        <a className="public-brand" href="/" aria-label="NexHire inicio">
          <span className="brand-icon"><BriefcaseBusiness size={22} /></span>
          <span><strong>NexHire</strong><small>Conectamos talento y oportunidades</small></span>
        </a>
        <button className="public-login-button" onClick={() => onAuthenticate("", "login")} type="button">
          Iniciar sesión
        </button>
      </header>

      <section className="public-hero">
        <span className="public-eyebrow">TU SIGUIENTE PASO PROFESIONAL</span>
        <h1>Encuentra una oportunidad para crecer</h1>
        <p>Explora vacantes abiertas y encuentra el puesto ideal para tu talento.</p>
        <a className="hero-link" href="#vacantes">
          Explorar vacantes <ArrowRight size={17} />
        </a>
      </section>

      <section className="public-jobs" id="vacantes">
        <div className="public-section-heading">
          <div>
            <span className="public-eyebrow">OPORTUNIDADES</span>
            <h2>Vacantes disponibles</h2>
          </div>
          {!loading && <span className="vacancy-count">{vacancies.length} vacantes</span>}
        </div>

        {error && <div className="form-error public-error" role="alert">{error}</div>}
        {loading ? (
          <div className="public-empty">Cargando vacantes...</div>
        ) : vacancies.length === 0 && !error ? (
          <div className="public-empty">Por el momento no hay vacantes abiertas. Vuelve pronto.</div>
        ) : (
          <div className="public-vacancy-grid">
            {vacancies.map((vacancy) => (
              <article className="public-vacancy-card" key={vacancy.id}>
                <div className="vacancy-card-top">
                  <span className="vacancy-card-icon"><BriefcaseBusiness size={20} /></span>
                  <span className="vacancy-open-label">Abierta</span>
                </div>
                <h3>{vacancy.title}</h3>
                <p className="vacancy-company"><Building2 size={14} /> Publicada por {vacancy.company_name}</p>
                <p className="vacancy-department">{vacancy.department || "Oportunidad profesional"}</p>
                <p className="vacancy-description">{vacancy.description}</p>
                <div className="vacancy-meta">
                  {vacancy.location && <span><MapPin size={15} />{vacancy.location}</span>}
                  <span><Clock3 size={15} />{employmentTypes[vacancy.employment_type] ?? "Empleo"}</span>
                  <span><Banknote size={15} />{salaryLabel(vacancy)}</span>
                </div>
                <button
                  className="vacancy-details-button"
                  onClick={() => onAuthenticate(vacancy.id, "login")}
                  type="button"
                >
                  Ver más / Postularme <ArrowRight size={16} />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <footer className="public-footer">
        <span>© {CURRENT_YEAR} NexHire</span>
        <span>Tu próximo empleo puede empezar aquí.</span>
      </footer>
    </main>
  );
}
