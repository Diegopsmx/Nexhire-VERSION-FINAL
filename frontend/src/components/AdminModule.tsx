import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { Pencil, Plus, Power, RefreshCw, Search, Trash2, X } from "lucide-react";
import { ApiError, api, type AdminUser, type ApiRecord } from "../services/api";

export type FieldOption = {
  label: string;
  value: string;
};

export type ModuleField = {
  key: string;
  label: string;
  type?: "text" | "email" | "number" | "date" | "datetime-local" | "select" | "multiselect" | "textarea" | "boolean" | "json" | "password";
  required?: boolean;
  min?: number;
  max?: number;
  options?: FieldOption[];
  optionsEndpoint?: string;
  optionValueKey?: string;
  optionLabelKey?: string;
  help?: string;
};

export type ModuleConfig = {
  title: string;
  description: string;
  endpoint: string;
  generatedPasswordRole?: string;
  fields: ModuleField[];
  columns: Array<{ key: string; label: string }>;
  createLabel: string;
  statusToggle?: {
    key: string;
    activeValue: string;
    inactiveValue: string;
  };
};

type AdminModuleProps = {
  config: ModuleConfig;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
};

function initialValues(record: ApiRecord | null, fields: ModuleField[]) {
  return Object.fromEntries(
    fields.map((field) => {
      const value = record?.[field.key];
      if (value === undefined && field.type === "select") {
        return [field.key, field.options?.[0]?.value ?? ""];
      }
      if (field.type === "multiselect") {
        return [field.key, JSON.stringify(Array.isArray(value) ? value : [])];
      }
      if (field.type === "json") {
        if (
          field.key === "permissions" &&
          Array.isArray(value) &&
          value.every((item) => typeof item === "object" && item !== null && "id" in item)
        ) {
          return [
            field.key,
            JSON.stringify(
              value.map((item) => (item as { id: string }).id),
            ),
          ];
        }
        return [field.key, value === undefined ? "" : JSON.stringify(value)];
      }
      if (field.type === "boolean") {
        return [field.key, value === undefined ? "true" : String(value)];
      }
      if (field.type === "datetime-local" && typeof value === "string") {
        return [field.key, value.slice(0, 16)];
      }
      return [field.key, value === undefined || value === null ? "" : String(value)];
    }),
  );
}

function fieldValue(field: ModuleField, value: string): unknown {
  if (field.type === "json" || field.type === "multiselect") {
    if (!value.trim()) return field.key === "filters" ? {} : [];
    try {
      return JSON.parse(value) as unknown;
    } catch {
      throw new Error(`${field.label}: escribe un JSON válido.`);
    }
  }
  if (field.type === "boolean") return value === "true";
  if (field.type === "number") return value === "" ? null : Number(value);
  if (field.key.endsWith("_id")) return value.trim() || null;
  if (field.type === "datetime-local") {
    return value ? new Date(value).toISOString() : "";
  }
  if (field.type === "password") return value || undefined;
  return value;
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (Array.isArray(value)) return value.join(", ") || "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function applicationProgress(status: unknown) {
  const stages = ["received", "exam", "review", "interview", "offer", "hired"];
  const currentStage = stages.indexOf(String(status));
  const rejected = status === "rejected";
  const percentage = rejected
    ? 100
    : Math.round((Math.max(currentStage + 1, 0) / stages.length) * 100);

  return {
    label: formatCell("status", status),
    percentage,
    rejected,
    hired: status === "hired",
  };
}

function selectedValues(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function formValues(fields: ModuleField[], values: Record<string, string>) {
  return Object.fromEntries(
    fields
      .filter((field) => field.type !== "password" || values[field.key])
      .map((field) => [field.key, fieldValue(field, values[field.key] ?? "")]),
  );
}

function formatCell(key: string, value: unknown): string {
  const statusLabels: Record<string, string> = {
    active: "Activo",
    inactive: "Inactivo",
    pending: "Pendiente",
    in_review: "En revisión",
    resolved: "Atendido",
    draft: "Borrador",
    open: "Abierta",
    closed: "Cerrada",
    received: "Recibida",
    exam: "Examen",
    review: "En revisión",
    interview: "Entrevista",
    offer: "Oferta",
    hired: "Contratada",
    rejected: "Rechazada",
    scheduled: "Programada",
    completed: "Completada",
    canceled: "Cancelada",
    full_time: "Tiempo completo",
    part_time: "Medio tiempo",
    contract: "Contrato",
    temporary: "Temporal",
    video: "Videollamada",
    in_person: "Presencial",
    phone: "Telefónica",
    summary: "Resumen general",
    candidates: "Candidatos",
    vacancies: "Vacantes",
    applications: "Postulaciones",
    interviews: "Entrevistas",
  };

  if (key === "permission_names" && Array.isArray(value)) {
    const readableNames = value
      .filter(
        (permission): permission is { display_name: string } =>
          typeof permission === "object" &&
          permission !== null &&
          "display_name" in permission &&
          typeof permission.display_name === "string",
      )
      .map((permission) => permission.display_name);
    return readableNames.join(", ") || "Sin permisos";
  }
  if (key === "progress") return applicationProgress(value).label;
  if (typeof value === "string" && statusLabels[value]) return statusLabels[value];
  if (typeof value === "string" && (key.endsWith("_at") || key === "date_joined")) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleString("es-MX", {
        dateStyle: "medium",
        timeStyle: key === "scheduled_at" ? "short" : undefined,
      });
    }
  }
  return displayValue(value);
}

function ApplicationProgressBar({ status }: { status: unknown }) {
  const progress = applicationProgress(status);
  const variant = progress.rejected
    ? " application-admin-progress-rejected"
    : progress.hired
      ? " application-admin-progress-hired"
      : "";

  return (
    <div
      aria-label={`Progreso: ${progress.label}, ${progress.percentage}%`}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={progress.percentage}
      className={`application-admin-progress${variant}`}
      role="progressbar"
    >
      <div className="application-admin-progress-track">
        <span style={{ width: `${progress.percentage}%` }} />
      </div>
      <span className="application-admin-progress-label">
        {progress.label} · {progress.percentage}%
      </span>
    </div>
  );
}

export default function AdminModule({
  config,
  canCreate = true,
  canEdit = true,
  canDelete = true,
}: AdminModuleProps) {
  const [records, setRecords] = useState<ApiRecord[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<ApiRecord | null>(null);
  const [creating, setCreating] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    username: string;
    password: string;
  } | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [remoteOptions, setRemoteOptions] = useState<Record<string, FieldOption[]>>({});
  const [optionsLoaded, setOptionsLoaded] = useState(false);
  const [optionsError, setOptionsError] = useState("");
  const remoteFields = useMemo(
    () => config.fields.filter((field) => field.optionsEndpoint),
    [config.fields],
  );
  const optionsLoading = remoteFields.length > 0 && !optionsLoaded;

  useEffect(() => {
    if (remoteFields.length === 0) return;

    let active = true;
    Promise.all(
      remoteFields.map(async (field) => {
        const result = await api.list<ApiRecord>(field.optionsEndpoint!);
        const options = result.results.flatMap((record) => {
          const value = record[field.optionValueKey ?? "id"];
          const label = record[field.optionLabelKey ?? "name"];
          if (typeof value !== "string" && typeof value !== "number") return [];
          if (typeof label !== "string") return [];
          return [{ value: String(value), label }];
        });
        return [field.key, options] as const;
      }),
    )
      .then((entries) => {
        if (active) setRemoteOptions(Object.fromEntries(entries));
      })
      .catch((loadError: unknown) => {
        if (active) {
          setOptionsError(
            loadError instanceof ApiError
              ? loadError.message
              : "No se pudieron cargar las opciones del formulario.",
          );
        }
      })
      .finally(() => {
        if (active) setOptionsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [config.fields, remoteFields]);

  useEffect(() => {
    let active = true;
    api.list<ApiRecord>(config.endpoint)
      .then((result) => {
        if (!active) return;
        setRecords(result.results);
        setCount(result.count);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof ApiError
            ? loadError.message
            : "No se pudieron cargar los datos.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [config.endpoint]);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api.list<ApiRecord>(config.endpoint);
      setRecords(result.results);
      setCount(result.count);
    } catch (loadError) {
      setError(
        loadError instanceof ApiError
          ? loadError.message
          : "No se pudieron cargar los datos.",
      );
    } finally {
      setLoading(false);
    }
  }, [config.endpoint]);

  function openForm(record: ApiRecord | null) {
    setEditing(record);
    setCreating(record === null);
    setValues(initialValues(record, config.fields));
    setFormError("");
  }

  function closeForm() {
    setCreating(false);
    setEditing(null);
    setFormError("");
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError("");

    try {
      const payload = formValues(config.fields, values);
      if (creating) {
        const created = await api.create<AdminUser & { temporary_password?: string }>(
          config.endpoint,
          payload,
        );
        if (created.temporary_password) {
          setCreatedCredentials({
            username: created.username,
            password: created.temporary_password,
          });
        }
      } else if (editing) {
        await api.update(config.endpoint, editing.id, payload);
      }
      closeForm();
      await loadRecords();
    } catch (saveError) {
      if (saveError instanceof ApiError || saveError instanceof Error) {
        setFormError(saveError.message);
      } else {
        setFormError("No se pudo guardar el registro.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(record: ApiRecord) {
    if (!window.confirm(`¿Eliminar este registro de ${config.title.toLowerCase()}?`)) {
      return;
    }

    try {
      await api.delete(config.endpoint, record.id);
      await loadRecords();
    } catch (deleteError) {
      setError(
        deleteError instanceof ApiError
          ? deleteError.message
          : "No se pudo eliminar el registro.",
      );
    }
  }

  async function handleStatusToggle(record: ApiRecord) {
    const statusToggle = config.statusToggle;
    if (!statusToggle) return;

    const currentStatus = record[statusToggle.key];
    const nextStatus =
      currentStatus === statusToggle.activeValue
        ? statusToggle.inactiveValue
        : statusToggle.activeValue;

    setUpdatingStatusId(record.id);
    setError("");
    try {
      await api.update(config.endpoint, record.id, {
        [statusToggle.key]: nextStatus,
      });
      await loadRecords();
    } catch (toggleError: unknown) {
      setError(
        toggleError instanceof ApiError
          ? toggleError.message
          : "No se pudo cambiar el estado de la vacante.",
      );
    } finally {
      setUpdatingStatusId(null);
    }
  }

  const filteredRecords = records.filter((record) =>
    config.columns.some(({ key }) =>
      formatCell(key, record[key]).toLocaleLowerCase().includes(search.toLocaleLowerCase()),
    ),
  );

  return (
    <section className="admin-module">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">ADMINISTRACIÓN</span>
          <h1>{config.title}</h1>
          <p>{config.description}</p>
        </div>
        {canCreate && (
          <button className="primary-button" onClick={() => openForm(null)} type="button">
            <Plus size={18} />
            {config.createLabel}
          </button>
        )}
      </div>

      {createdCredentials && (
        <div className="application-success" role="alert">
          <span>
            <strong>Cuenta creada. Guarda estas credenciales; la contraseña no volverá a mostrarse.</strong>
            <br />
            Usuario: <code>{createdCredentials.username}</code>
            <br />
            Contraseña inicial: <code>{createdCredentials.password}</code>
          </span>
          <button
            aria-label="Ocultar las credenciales iniciales"
            onClick={() => setCreatedCredentials(null)}
            type="button"
          >
            ×
          </button>
        </div>
      )}

      <section className="panel data-panel">
        <div className="data-toolbar">
          <div>
            <h2>{config.title}</h2>
            <span>{count} registros</span>
          </div>
          <div className="data-actions">
            <label className="table-search">
              <Search size={16} />
              <input
                aria-label={`Buscar ${config.title.toLowerCase()}`}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar..."
                value={search}
              />
            </label>
            <button
              aria-label="Actualizar lista"
              className="icon-button"
              onClick={() => void loadRecords()}
              type="button"
            >
              <RefreshCw size={17} />
            </button>
          </div>
        </div>

        {error && (
          <div className="form-error module-error" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <div className="empty-state">Cargando {config.title.toLowerCase()}...</div>
        ) : !error && filteredRecords.length === 0 ? (
          <div className="empty-state">
            {search
              ? "No hay resultados para esa búsqueda."
              : canCreate
                ? "Aún no hay registros. Crea el primero."
                : "Aún no hay registros disponibles."}
          </div>
        ) : (
          <div className="table-wrapper admin-table-wrapper">
            <table className="admin-table">
              <thead>
                <tr>
                  {config.columns.map((column) => <th key={column.key}>{column.label}</th>)}
                  {(canEdit || canDelete) && <th className="actions-heading">ACCIONES</th>}
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((record) => (
                  <tr key={record.id}>
                    {config.columns.map((column) => (
                      <td
                        className={column.key === "message" ? "support-message-cell" : undefined}
                        key={column.key}
                      >
                        {column.key === "progress" ? (
                          <ApplicationProgressBar status={record.status} />
                        ) : column.key === "status" ? (
                          <span className={`status status-${String(record[column.key]).replaceAll("_", "-")}`}>
                            {formatCell(column.key, record[column.key])}
                          </span>
                        ) : (
                          formatCell(column.key, record[column.key])
                        )}
                      </td>
                    ))}
                    {(canEdit || canDelete) && (
                      <td>
                        <div className="row-actions">
                          {canEdit && (
                            <button
                              aria-label={`Editar registro ${record.id}`}
                              className="icon-button"
                              onClick={() => openForm(record)}
                              type="button"
                            >
                              <Pencil size={16} />
                            </button>
                          )}
                          {canEdit && config.statusToggle && (
                            <button
                              aria-label={
                                record[config.statusToggle.key] === config.statusToggle.activeValue
                                  ? "Desactivar vacante"
                                  : "Activar vacante"
                              }
                              className={`icon-button status-toggle-button ${
                                record[config.statusToggle.key] === config.statusToggle.activeValue
                                  ? "status-toggle-on"
                                  : "status-toggle-off"
                              }`}
                              disabled={updatingStatusId === record.id}
                              onClick={() => void handleStatusToggle(record)}
                              title={
                                record[config.statusToggle.key] === config.statusToggle.activeValue
                                  ? "Desactivar vacante"
                                  : "Activar vacante"
                              }
                              type="button"
                            >
                              <Power size={16} />
                              <span>
                                {record[config.statusToggle.key] === config.statusToggle.activeValue
                                  ? "Desactivar"
                                  : "Activar"}
                              </span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              aria-label={`Eliminar registro ${record.id}`}
                              className="icon-button danger-icon"
                              onClick={() => void handleDelete(record)}
                              type="button"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(creating || editing) && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeForm();
        }}>
          <section aria-labelledby="record-form-title" aria-modal="true" className="record-modal" role="dialog">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">{config.title.toUpperCase()}</span>
                <h2 id="record-form-title">{creating ? `Nuevo ${config.title.toLowerCase().replace(/s$/, "")}` : "Editar registro"}</h2>
              </div>
              <button aria-label="Cerrar formulario" className="icon-button" onClick={closeForm} type="button">
                <X size={19} />
              </button>
            </div>
            <form className="record-form" onSubmit={handleSave}>
              {config.fields.map((field) => {
                if (!creating && field.type === "password") return null;
                const commonProps = {
                  id: `field-${field.key}`,
                  name: field.key,
                  onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
                    setValues((current) => ({ ...current, [field.key]: event.target.value })),
                  required:
                    field.required &&
                    (creating || field.type !== "password") &&
                    !(
                      creating &&
                      field.type === "password" &&
                      values.role === config.generatedPasswordRole
                    ),
                  value: values[field.key] ?? "",
                };

                if (field.type === "multiselect") {
                  const selected = selectedValues(values[field.key] ?? "[]");
                  const options = remoteOptions[field.key] ?? field.options ?? [];
                  return (
                    <fieldset className="form-field form-field-wide multi-select-field" key={field.key}>
                      <legend>{field.label}{field.required && <b> *</b>}</legend>
                      {optionsLoading && <small>Cargando opciones...</small>}
                      {!optionsLoading && options.length === 0 && !optionsError && (
                        <small>No hay opciones disponibles.</small>
                      )}
                      <div className="multi-select-options">
                        {options.map((option) => (
                          <label className="multi-select-option" key={option.value}>
                            <input
                              checked={selected.includes(option.value)}
                              onChange={(event) => {
                                const next = event.target.checked
                                  ? [...selected, option.value]
                                  : selected.filter((item) => item !== option.value);
                                setValues((current) => ({
                                  ...current,
                                  [field.key]: JSON.stringify(next),
                                }));
                              }}
                              type="checkbox"
                            />
                            <span>{option.label}</span>
                          </label>
                        ))}
                      </div>
                      {field.help && <small>{field.help}</small>}
                      {optionsError && <small className="field-error">{optionsError}</small>}
                    </fieldset>
                  );
                }

                return (
                  <label className={`form-field ${field.type === "textarea" || field.type === "json" ? "form-field-wide" : ""}`} htmlFor={commonProps.id} key={field.key}>
                    <span>{field.label}{field.required && <b> *</b>}</span>
                    {field.type === "textarea" || field.type === "json" ? (
                      <textarea
                        {...commonProps}
                        placeholder={field.type === "json" ? '{"clave": "valor"}' : ""}
                        rows={field.type === "json" ? 4 : 3}
                      />
                    ) : field.type === "select" ? (
                      <select {...commonProps}>
                        {field.options?.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    ) : field.type === "boolean" ? (
                      <select {...commonProps}>
                        <option value="true">Sí</option>
                        <option value="false">No</option>
                      </select>
                    ) : (
                      <input
                        {...commonProps}
                        autoComplete={field.type === "password" ? "new-password" : undefined}
                        min={field.type === "number" ? String(field.min ?? 0) : undefined}
                        max={field.type === "number" && field.max !== undefined ? String(field.max) : undefined}
                        step={field.type === "number" ? "any" : undefined}
                        type={field.type ?? "text"}
                      />
                    )}
                    {field.help && <small>{field.help}</small>}
                  </label>
                );
              })}

                {optionsError && <div className="form-error form-field-wide" role="alert">{optionsError}</div>}
                {formError && <div className="form-error form-field-wide" role="alert">{formError}</div>}
                <div className="form-actions form-field-wide">
                  <button className="outline-button" onClick={closeForm} type="button">Cancelar</button>
                  <button className="primary-button" disabled={saving || optionsLoading || Boolean(optionsError)} type="submit">
                  {saving ? "Guardando..." : creating ? "Crear registro" : "Guardar cambios"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
