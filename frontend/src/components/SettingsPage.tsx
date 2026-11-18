import { useState, type FormEvent } from "react";
import { Save, ShieldCheck, UserRound } from "lucide-react";
import { ApiError, api, type AdminUser } from "../services/api";

type SettingsPageProps = {
  user: AdminUser;
  onUserUpdated: (user: AdminUser) => void;
};

export default function SettingsPage({ user, onUserUpdated }: SettingsPageProps) {
  const [firstName, setFirstName] = useState(user.first_name);
  const [lastName, setLastName] = useState(user.last_name);
  const [email, setEmail] = useState(user.email);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");

    try {
      const updatedUser = await api.update<AdminUser>("/api/users/", user.id, {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim(),
      });
      onUserUpdated(updatedUser);
      setMessage("Tus datos se actualizaron correctamente.");
    } catch (saveError: unknown) {
      setError(
        saveError instanceof ApiError
          ? saveError.message
          : "No se pudieron guardar tus datos.",
      );
    } finally {
      setSaving(false);
    }
  }

  const role = user.role || user.roles[0] || "Sin rol asignado";

  return (
    <section className="settings-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">CUENTA Y PREFERENCIAS</span>
          <h1>Configuración</h1>
          <p>Administra tus datos personales y consulta la información de tu cuenta.</p>
        </div>
      </div>

      <div className="settings-grid">
        <section className="panel settings-card">
          <div className="settings-card-heading">
            <span className="settings-icon"><UserRound size={20} /></span>
            <div>
              <h2>Datos personales</h2>
              <p>Actualiza el nombre y correo de tu cuenta.</p>
            </div>
          </div>

          <form className="settings-form" onSubmit={(event) => void handleSubmit(event)}>
            <label className="form-field">
              <span>Nombre</span>
              <input
                autoComplete="given-name"
                onChange={(event) => setFirstName(event.target.value)}
                value={firstName}
              />
            </label>
            <label className="form-field">
              <span>Apellido</span>
              <input
                autoComplete="family-name"
                onChange={(event) => setLastName(event.target.value)}
                value={lastName}
              />
            </label>
            <label className="form-field settings-field-wide">
              <span>Correo electrónico</span>
              <input
                autoComplete="email"
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </label>
            {error && <div className="form-error settings-field-wide" role="alert">{error}</div>}
            {message && <div className="settings-success settings-field-wide" role="status">{message}</div>}
            <div className="settings-actions settings-field-wide">
              <button className="primary-button settings-save-button" disabled={saving} type="submit">
                <Save size={16} />
                {saving ? "Guardando..." : "Guardar cambios"}
              </button>
            </div>
          </form>
        </section>

        <section className="panel settings-card account-settings-card">
          <div className="settings-card-heading">
            <span className="settings-icon"><ShieldCheck size={20} /></span>
            <div>
              <h2>Información de la cuenta</h2>
              <p>Detalles del acceso actual a NexHire.</p>
            </div>
          </div>

          <dl className="account-details">
            <div>
              <dt>Nombre de usuario</dt>
              <dd>{user.username}</dd>
            </div>
            <div>
              <dt>Tipo de cuenta</dt>
              <dd>{role}</dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd>
                <span className={`status ${user.is_active ? "status-active" : "status-inactive"}`}>
                  {user.is_active ? "Activa" : "Inactiva"}
                </span>
              </dd>
            </div>
            <div>
              <dt>Idioma</dt>
              <dd>Español</dd>
            </div>
          </dl>
          <p className="settings-security-note">
            Si necesitas cambiar tu contraseña o tienes problemas de acceso,
            solicita ayuda al administrador del sistema.
          </p>
        </section>
      </div>
    </section>
  );
}
