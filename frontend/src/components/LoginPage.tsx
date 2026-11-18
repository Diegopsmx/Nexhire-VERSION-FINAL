import { useState, type FormEvent } from "react";
import { BriefcaseBusiness, LockKeyhole } from "lucide-react";
import { ApiError, api, type AdminUser } from "../services/api";
import LegalNotice, { type LegalTopic } from "./LegalNotice";

type LoginPageProps = {
  onLogin: (user: AdminUser) => void;
  onRegister: () => void;
  onBack: () => void;
};

export default function LoginPage({ onLogin, onRegister, onBack }: LoginPageProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [legalTopic, setLegalTopic] = useState<LegalTopic | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      onLogin(await api.login(username, password));
    } catch (loginError) {
      if (loginError instanceof ApiError) {
        setError(loginError.message);
      } else {
        setError("No se pudo conectar con el servidor. Verifica que esté iniciado.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <button className="auth-back-button" onClick={onBack} type="button">
          ← Volver a vacantes
        </button>
        <div className="login-brand">
          <div className="brand-icon"><BriefcaseBusiness size={23} /></div>
          <div>
            <h1>NexHire</h1>
            <span>Acceso a tu cuenta</span>
          </div>
        </div>

        <div className="login-heading">
          <h2>Inicia sesión</h2>
          <p>Accede para continuar con tu postulación o administrar tu cuenta.</p>
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}

        <label className="form-field">
          <span>Usuario</span>
          <input
            autoComplete="username"
            autoFocus
            onChange={(event) => setUsername(event.target.value)}
            required
            value={username}
          />
        </label>

        <label className="form-field">
          <span>Contraseña</span>
          <input
            autoComplete="current-password"
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </label>

        <button className="primary-button login-submit" disabled={submitting} type="submit">
          <LockKeyhole size={17} />
          {submitting ? "Ingresando..." : "Iniciar sesión"}
        </button>
        <p className="login-note">
          ¿Aún no tienes cuenta?{" "}
          <button className="inline-auth-button" onClick={onRegister} type="button">
            Crea una cuenta de candidato
          </button>
        </p>
        <p className="auth-legal-links">
          Al usar NexHire, consulta nuestros{" "}
          <button className="inline-auth-button" onClick={() => setLegalTopic("terms")} type="button">
            términos
          </button>{" "}
          y{" "}
          <button className="inline-auth-button" onClick={() => setLegalTopic("privacy")} type="button">
            aviso de privacidad
          </button>.
        </p>
      </form>
      {legalTopic && (
        <LegalNotice onClose={() => setLegalTopic(null)} topic={legalTopic} />
      )}
    </main>
  );
}
