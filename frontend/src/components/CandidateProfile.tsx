import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Download, FileText, Save, Upload, UserRound } from "lucide-react";
import { ApiError, api, type CandidateProfile as CandidateProfileData } from "../services/api";

const MAX_RESUME_SIZE = 5 * 1024 * 1024;
const ALLOWED_RESUME_EXTENSIONS = [".pdf", ".doc", ".docx"];

export default function CandidateProfile() {
  const [profile, setProfile] = useState<CandidateProfileData | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [summary, setSummary] = useState("");
  const [resume, setResume] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    api.list<CandidateProfileData>("/api/candidates/")
      .then((result) => {
        const candidate = result.results[0];
        if (!active) return;
        if (!candidate) {
          setError("No encontramos tu expediente de candidato.");
          return;
        }
        setProfile(candidate);
        setFullName(candidate.full_name);
        setPhone(candidate.phone);
        setSummary(candidate.summary);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof ApiError
            ? loadError.message
            : "No se pudo cargar tu perfil.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function handleResumeChange(file: File | null) {
    setResume(null);
    setError("");
    setNotice("");
    if (!file) return;
    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!ALLOWED_RESUME_EXTENSIONS.includes(extension)) {
      setError("El currículum debe ser PDF, DOC o DOCX.");
      return;
    }
    if (file.size > MAX_RESUME_SIZE) {
      setError("El currículum no puede superar 5 MB.");
      return;
    }
    setResume(file);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;

    setSaving(true);
    setError("");
    setNotice("");
    try {
      let updated: CandidateProfileData;
      if (resume) {
        const formData = new FormData();
        formData.set("full_name", fullName.trim());
        formData.set("phone", phone.trim());
        formData.set("summary", summary.trim());
        formData.set("resume", resume);
        updated = await api.uploadMultipart<CandidateProfileData>(
          `/api/candidates/${profile.id}/resume/`,
          formData,
        );
      } else {
        updated = await api.update<CandidateProfileData>(
          "/api/candidates/",
          profile.id,
          {
            full_name: fullName.trim(),
            phone: phone.trim(),
            summary: summary.trim(),
          },
        );
      }

      setProfile(updated);
      setFullName(updated.full_name);
      setPhone(updated.phone);
      setSummary(updated.summary);
      setResume(null);
      setNotice("Tu perfil se guardó correctamente.");
    } catch (saveError: unknown) {
      setError(
        saveError instanceof ApiError
          ? saveError.message
          : "No se pudieron guardar los cambios.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="candidate-profile-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">TU CUENTA</span>
          <h1>Mi perfil</h1>
          <p>Actualiza tus datos y mantén tu currículum listo para tus postulaciones.</p>
        </div>
      </div>

      {error && <div className="form-error candidate-profile-message" role="alert">{error}</div>}
      {notice && (
        <div className="application-success candidate-profile-message" role="status">
          <CheckCircle2 size={17} /> {notice}
        </div>
      )}

      {loading ? (
        <div className="empty-state panel">Cargando tu perfil...</div>
      ) : profile ? (
        <form className="candidate-profile-form panel" onSubmit={(event) => void handleSave(event)}>
          <section className="candidate-profile-section">
            <div className="candidate-profile-heading">
              <span><UserRound size={19} /></span>
              <div>
                <h2>Información básica</h2>
                <p>Estos datos ayudan a las empresas a conocerte.</p>
              </div>
            </div>

            <div className="candidate-profile-fields">
              <label className="form-field" htmlFor="candidate-full-name">
                <span>Nombre completo<b> *</b></span>
                <input
                  autoComplete="name"
                  id="candidate-full-name"
                  maxLength={160}
                  onChange={(event) => setFullName(event.target.value)}
                  required
                  value={fullName}
                />
              </label>
              <label className="form-field" htmlFor="candidate-email">
                <span>Correo electrónico</span>
                <input id="candidate-email" readOnly value={profile.email} />
                <small>El correo de acceso no se puede cambiar desde aquí.</small>
              </label>
              <label className="form-field" htmlFor="candidate-phone">
                <span>Teléfono</span>
                <input
                  autoComplete="tel"
                  id="candidate-phone"
                  maxLength={30}
                  onChange={(event) => setPhone(event.target.value)}
                  value={phone}
                />
              </label>
              <label className="form-field form-field-wide" htmlFor="candidate-summary">
                <span>Sobre mí</span>
                <textarea
                  id="candidate-summary"
                  onChange={(event) => setSummary(event.target.value)}
                  placeholder="Cuéntanos brevemente sobre tu experiencia y objetivos."
                  rows={5}
                  value={summary}
                />
              </label>
            </div>
          </section>

          <section className="candidate-profile-section candidate-resume-section">
            <div className="candidate-profile-heading">
              <span><FileText size={19} /></span>
              <div>
                <h2>Currículum</h2>
                <p>Sube o reemplaza tu archivo. Formatos PDF, DOC o DOCX, hasta 5 MB.</p>
              </div>
            </div>

            <div className="candidate-resume-card">
              <div className="candidate-resume-file">
                <FileText size={20} />
                <div>
                  <strong>
                    {(resume?.name ?? profile.resume_file_name) ||
                      (profile.resume_url ? "Currículum externo" : "Aún no has cargado tu currículum")}
                  </strong>
                  {resume && <small>{(resume.size / 1024 / 1024).toFixed(2)} MB · Listo para guardar</small>}
                </div>
              </div>
              <div className="candidate-resume-actions">
                {(profile.resume_file_url || profile.resume_url) && (
                  <a
                    className="outline-button"
                    href={profile.resume_file_url || profile.resume_url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <Download size={16} /> Descargar actual
                  </a>
                )}
                <label className="outline-button candidate-upload-button">
                  <Upload size={16} /> {profile.resume_file_name ? "Reemplazar archivo" : "Elegir archivo"}
                  <input
                    accept=".pdf,.doc,.docx"
                    aria-label="Subir currículum"
                    onChange={(event) => handleResumeChange(event.target.files?.[0] ?? null)}
                    type="file"
                  />
                </label>
              </div>
            </div>
          </section>

          <div className="candidate-profile-footer">
            <button className="primary-button" disabled={saving} type="submit">
              <Save size={17} /> {saving ? "Guardando..." : "Guardar cambios"}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
