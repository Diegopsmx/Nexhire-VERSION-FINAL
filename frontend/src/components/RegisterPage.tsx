import { useState, type FormEvent } from "react";
import { BriefcaseBusiness, UserRoundPlus } from "lucide-react";
import { ApiError, api, type AdminUser } from "../services/api";
import LegalNotice, { type LegalTopic } from "./LegalNotice";

type RegisterPageProps = {
  onLogin: (user: AdminUser) => void;
  onBack: () => void;
  onSignIn: () => void;
};

export default function RegisterPage({
  onLogin,
  onBack,
  onSignIn,
}: RegisterPageProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [legalTopic, setLegalTopic] = useState<LegalTopic | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      onLogin(await api.registerCandidate({
        username,
        email,
        password,
        first_name: firstName,
        last_name: lastName,
        terms_accepted: termsAccepted,
      }));
    } catch (registerError: unknown) {
      setError(
        registerError instanceof ApiError
          ? registerError.message
          : "No se pudo crear la cuenta. Verifica que el servidor esté iniciado.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={(event) => void handleSubmit(event)}>
        <button className="auth-back-button" onClick={onBack} type="button">
          ← Volver a vacantes
        </button>
        <div className="login-brand">
          <div className="brand-icon"><BriefcaseBusiness size={23} /></div>
          <div><h1>NexHire</h1><span>Cuenta de candidato</span></div>
        </div>

        <div className="login-heading">
          <h2>Crea tu cuenta</h2>
          <p>Regístrate para postularte a las vacantes disponibles.</p>
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}

        <div className="register-name-fields">
          <label className="form-field">
            <span>Nombre</span>
            <input autoComplete="given-name" onChange={(event) => setFirstName(event.target.value)} required value={firstName} />
          </label>
          <label className="form-field">
            <span>Apellido</span>
            <input autoComplete="family-name" onChange={(event) => setLastName(event.target.value)} required value={lastName} />
          </label>
        </div>
        <label className="form-field">
          <span>Nombre de usuario</span>
          <input autoComplete="username" onChange={(event) => setUsername(event.target.value)} required value={username} />
        </label>
        <label className="form-field">
          <span>Correo electrónico</span>
          <input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        </label>
        <label className="form-field">
          <span>Contraseña</span>
          <input autoComplete="new-password" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
        </label>
        <div className="legal-consent">
          <input
            checked={termsAccepted}
            id="legal-consent"
            onChange={(event) => setTermsAccepted(event.target.checked)}
            required
            type="checkbox"
          />
          <div className="legal-consent-copy">
            <label htmlFor="legal-consent">Confirmo que leí y acepto los documentos:</label>
            <div>
              <button className="inline-auth-button" onClick={() => setLegalTopic("terms")} type="button">
                Términos y condiciones
              </button>
              {" · "}
              <button className="inline-auth-button" onClick={() => setLegalTopic("privacy")} type="button">
                Aviso de privacidad
              </button>
            </div>
          </div>
        </div>
        <button className="primary-button login-submit" disabled={submitting} type="submit">
          <UserRoundPlus size={17} />
          {submitting ? "Creando cuenta..." : "Crear cuenta de candidato"}
        </button>
        <p className="login-note">
          ¿Ya tienes cuenta? <button className="inline-auth-button" onClick={onSignIn} type="button">Inicia sesión</button>
        </p>
      </form>
      {legalTopic && (
        <LegalNotice onClose={() => setLegalTopic(null)} topic={legalTopic} />
      )}
    </main>
  );
}
