import { useEffect, useMemo, useState } from "react";
import { Download, Mail, MapPin, Phone, UserRound } from "lucide-react";
import { ApiError, api, type ApiRecord, type CandidateProfile } from "../services/api";

type CandidateVacancyApplication = ApiRecord & {
  candidate_id: string;
  vacancy_title: string;
};

export default function CompanyCandidatesPage() {
  const [candidates, setCandidates] = useState<CandidateProfile[]>([]);
  const [applications, setApplications] = useState<CandidateVacancyApplication[]>([]);
  const [selected, setSelected] = useState<CandidateProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      api.list<CandidateProfile>("/api/candidates/"),
      api.list<CandidateVacancyApplication>("/api/applications/"),
    ])
      .then(([candidateResult, applicationResult]) => {
        if (!active) return;
        setCandidates(candidateResult.results);
        setApplications(applicationResult.results);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof ApiError
            ? loadError.message
            : "No se pudieron cargar los candidatos de tus vacantes.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const applicationsByCandidate = useMemo(() => {
    const grouped = new Map<string, string[]>();
    for (const application of applications) {
      const current = grouped.get(application.candidate_id) ?? [];
      if (!current.includes(application.vacancy_title)) {
        current.push(application.vacancy_title);
      }
      grouped.set(application.candidate_id, current);
    }
    return grouped;
  }, [applications]);

  return (
    <section className="company-candidates-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">TU EQUIPO DE SELECCIÓN</span>
          <h1>Candidatos</h1>
          <p>Selecciona un perfil para consultar sus datos y vacantes postuladas.</p>
        </div>
      </div>

      {error && <div className="form-error" role="alert">{error}</div>}
      {loading ? (
        <div className="empty-state panel">Cargando candidatos...</div>
      ) : candidates.length === 0 ? (
        <div className="empty-state panel">Aún no hay candidatos para tus vacantes.</div>
      ) : (
        <div className="panel company-candidate-list">
          {candidates.map((candidate) => (
            <button
              className="company-candidate-row"
              key={candidate.id}
              onClick={() => setSelected(candidate)}
              type="button"
            >
              <span className="company-candidate-avatar">
                {candidate.full_name.slice(0, 1).toUpperCase()}
              </span>
              <span className="company-candidate-info">
                <strong>{candidate.full_name}</strong>
                <small>{candidate.email}</small>
              </span>
              <span className="company-candidate-vacancies">
                {applicationsByCandidate.get(candidate.id)?.join(", ") ?? "Vacante postulada"}
              </span>
              <span className="company-candidate-link">Ver perfil →</span>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelected(null);
          }}
        >
          <section
            aria-labelledby="company-candidate-title"
            aria-modal="true"
            className="company-candidate-modal"
            role="dialog"
          >
            <header className="candidate-detail-heading">
              <span className="company-candidate-avatar">
                <UserRound size={20} />
              </span>
              <div>
                <span className="eyebrow">PERFIL DEL CANDIDATO</span>
                <h2 id="company-candidate-title">{selected.full_name}</h2>
              </div>
              <button
                aria-label="Cerrar perfil"
                className="icon-button"
                onClick={() => setSelected(null)}
                type="button"
              >
                ×
              </button>
            </header>
            <div className="candidate-detail-body">
              <div className="candidate-detail-contacts">
                <span><Mail size={15} />{selected.email}</span>
                <span><Phone size={15} />{selected.phone || "Teléfono no proporcionado"}</span>
                <span>
                  <MapPin size={15} />
                  {applicationsByCandidate.get(selected.id)?.join(", ") || "Postulación registrada"}
                </span>
              </div>
              <section>
                <h3>Perfil profesional</h3>
                <p>{selected.summary || "El candidato aún no agregó un resumen profesional."}</p>
              </section>
              <section>
                <h3>Currículum</h3>
                {selected.resume_file_url ? (
                  <a
                    className="outline-button"
                    href={selected.resume_file_url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <Download size={16} />
                    {selected.resume_file_name || "Descargar currículum"}
                  </a>
                ) : selected.resume_url ? (
                  <a className="outline-button" href={selected.resume_url} rel="noreferrer" target="_blank">
                    <Download size={16} /> Abrir currículum externo
                  </a>
                ) : (
                  <p>El candidato aún no ha cargado su currículum.</p>
                )}
              </section>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
