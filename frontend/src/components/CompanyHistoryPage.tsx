import { useEffect, useState, type FormEvent } from "react";
import { Database, Download, FileUp, ShieldCheck } from "lucide-react";
import { ApiError, api, type ApiRecord } from "../services/api";

type HistoricalProfile = ApiRecord & {
  job_title: string;
  skills: string[];
  years_experience: string | null;
};

export default function CompanyHistoryPage() {
  const [profiles, setProfiles] = useState<HistoricalProfile[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadProfiles() {
    const result = await api.list<HistoricalProfile>("/api/vacancies/history/");
    setProfiles(result.results);
  }

  useEffect(() => {
    let active = true;
    api.list<HistoricalProfile>("/api/vacancies/history/")
      .then((result) => {
        if (active) setProfiles(result.results);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof ApiError
              ? loadError.message
              : "No se pudieron cargar los datos históricos.",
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

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    const form = event.currentTarget;
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.set("file", file);
      const result = await api.uploadMultipart<{ imported: number; message: string }>(
        "/api/vacancies/history/",
        formData,
      );
      setFile(null);
      form.reset();
      setNotice(`Se importaron ${result.imported} perfiles laborales.`);
      try {
        await loadProfiles();
      } catch (refreshError: unknown) {
        setError(
          refreshError instanceof ApiError
            ? `Los datos se importaron, pero no se pudo actualizar la lista: ${refreshError.message}`
            : "Los datos se importaron, pero no se pudo actualizar la lista.",
        );
      }
    } catch (uploadError: unknown) {
      setError(
        uploadError instanceof ApiError
          ? uploadError.message
          : "No se pudo importar el documento Word.",
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="company-history-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">DATOS DE TU EMPRESA</span>
          <h1>Referencias históricas</h1>
          <p>Administra competencias laborales para comparar perfiles con vacantes similares.</p>
        </div>
      </div>

      <div className="panel company-history-upload">
        <div className="company-workflow-heading">
          <span><Database size={19} /></span>
          <div>
            <h2>Cargar perfiles históricos anonimizados</h2>
            <p>Completa la plantilla de Word con información laboral. No agregues nombres, correos, teléfonos ni otros datos personales.</p>
          </div>
        </div>
        <div className="history-word-guide">
          <strong>Documento Word requerido (.docx)</strong>
          <p>
            Descarga la plantilla y agrega una fila por perfil anterior. Solo
            necesitamos el puesto, las habilidades y los años de experiencia.
            Puedes escribir varias habilidades separadas por comas.
          </p>
          <p>
            Para comparar, usa el mismo nombre o uno similar al puesto de la
            vacante, por ejemplo “Desarrollador Backend” para
            “Desarrollador/a Backend Python”. El resultado indica qué puestos
            históricos se utilizaron.
          </p>
          <ul>
            <li>Conserva los encabezados de la tabla de la plantilla.</li>
            <li>Se aceptan hasta 1,000 perfiles y archivos de hasta 5 MB.</li>
            <li>Al importar, se reemplazan las referencias anteriores de tu empresa.</li>
          </ul>
          <a
            className="outline-button history-template-link"
            href="/api/vacancies/history/template/"
          >
            <Download size={15} /> Descargar plantilla Word
          </a>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {notice && <div className="application-success" role="status">{notice}</div>}
        <form className="company-history-form" onSubmit={(event) => void handleUpload(event)}>
          <label className="outline-button history-file-label">
            <FileUp size={16} /> {file?.name ?? "Seleccionar documento Word"}
            <input
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              required
              type="file"
            />
          </label>
          <button className="primary-button" disabled={!file || uploading} type="submit">
            {uploading ? "Importando..." : "Importar perfiles"}
          </button>
        </form>
      </div>

      <section className="panel company-history-table">
        <div className="company-workflow-heading">
          <span><ShieldCheck size={19} /></span>
          <div>
            <h2>Datos registrados</h2>
            <p>{profiles.length} referencias laborales disponibles para tu empresa.</p>
          </div>
        </div>
        {loading ? (
          <div className="empty-state">Cargando referencias...</div>
        ) : profiles.length === 0 ? (
          <div className="empty-state">Carga la plantilla de Word completada para habilitar las comparaciones de CV.</div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr><th>PUESTO</th><th>HABILIDADES</th><th>AÑOS DE EXPERIENCIA</th></tr>
              </thead>
              <tbody>
                {profiles.map((profile) => (
                  <tr key={profile.id}>
                    <td>{profile.job_title}</td>
                    <td>{profile.skills.join(", ")}</td>
                    <td>{profile.years_experience ?? "No indicado"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
