import { lazy, Suspense, useEffect, useState } from "react";
import {
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardCheck,
  CircleHelp,
  CreditCard,
  Database,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import AdminModule, { type ModuleConfig } from "./components/AdminModule";
import CandidatePortal from "./components/CandidatePortal";
import CandidateProfile from "./components/CandidateProfile";
import CompanyApplicationsPage from "./components/CompanyApplicationsPage";
import CompanyCandidatesPage from "./components/CompanyCandidatesPage";
import CompanyExamPage from "./components/CompanyExamPage";
import CompanyHistoryPage from "./components/CompanyHistoryPage";
import CompanyPlansPage from "./components/CompanyPlansPage";
import HelpPage from "./components/HelpPage";
import LoginPage from "./components/LoginPage";
import PublicVacanciesPage from "./components/PublicVacanciesPage";
import RegisterPage from "./components/RegisterPage";
import SettingsPage from "./components/SettingsPage";
import { ApiError, api, type AdminUser, type ApiRecord } from "./services/api";

const CURRENT_YEAR = new Date().getFullYear();
const CompanyReportsPage = lazy(() => import("./components/CompanyReportsPage"));

type ViewId =
  | "Dashboard"
  | "Candidatos"
  | "Vacantes"
  | "Postulaciones"
  | "Entrevistas"
  | "Exámenes"
  | "Datos históricos"
  | "Reportes"
  | "Planes"
  | "Usuarios"
  | "Roles"
  | "Ayuda"
  | "Configuración";

type DashboardSummary = {
  candidates: number;
  active_vacancies: number;
  applications: number;
  interviews: number;
  hired_applications: number;
};

type CandidateRecord = {
  id: string;
  full_name: string;
  email: string;
  status: string;
  created_at: string;
};

const mainNavigation = [
  { name: "Dashboard" as const, icon: LayoutDashboard },
  { name: "Candidatos" as const, icon: Users },
  { name: "Vacantes" as const, icon: BriefcaseBusiness },
  { name: "Postulaciones" as const, icon: FileText },
  { name: "Entrevistas" as const, icon: CalendarDays },
  { name: "Reportes" as const, icon: ChartNoAxesCombined },
];

function isCandidate(user: AdminUser): boolean {
  return !user.is_staff && user.roles.includes("Candidato");
}

function isCompany(user: AdminUser): boolean {
  return !user.is_staff && user.roles.includes("Empresa");
}

const companyNavigation = [
  { name: "Dashboard" as const, icon: LayoutDashboard },
  { name: "Candidatos" as const, icon: Users },
  { name: "Vacantes" as const, icon: BriefcaseBusiness },
  { name: "Postulaciones" as const, icon: FileText },
  { name: "Entrevistas" as const, icon: CalendarDays },
  { name: "Exámenes" as const, icon: ClipboardCheck },
  { name: "Datos históricos" as const, icon: Database },
  { name: "Reportes" as const, icon: ChartNoAxesCombined },
  { name: "Planes" as const, icon: CreditCard },
];

const modules: Partial<Record<ViewId, ModuleConfig>> = {
  Candidatos: {
    title: "Candidatos",
    description: "Administra expedientes y currículums de candidatos.",
    endpoint: "/api/candidates/",
    createLabel: "Nuevo candidato",
    fields: [
      { key: "full_name", label: "Nombre completo", required: true },
      { key: "email", label: "Correo electrónico", type: "email", required: true },
      { key: "phone", label: "Teléfono" },
      { key: "resume_url", label: "Enlace al currículum", type: "text" },
      { key: "summary", label: "Resumen", type: "textarea" },
      {
        key: "status",
        label: "Estado",
        type: "select",
        options: [
          { value: "active", label: "Activo" },
          { value: "inactive", label: "Inactivo" },
        ],
      },
    ],
    columns: [
      { key: "id", label: "ID" },
      { key: "full_name", label: "CANDIDATO" },
      { key: "email", label: "CORREO" },
      { key: "phone", label: "TELÉFONO" },
      { key: "status", label: "ESTADO" },
    ],
  },
  Vacantes: {
    title: "Vacantes",
    description: "Crea y administra las oportunidades de trabajo.",
    endpoint: "/api/vacancies/",
    createLabel: "Nueva vacante",
    fields: [
      { key: "title", label: "Título del puesto", required: true },
      { key: "department", label: "Área" },
      { key: "location", label: "Ubicación" },
      {
        key: "employment_type",
        label: "Tipo de empleo",
        type: "select",
        options: [
          { value: "full_time", label: "Tiempo completo" },
          { value: "part_time", label: "Medio tiempo" },
          { value: "contract", label: "Contrato" },
          { value: "temporary", label: "Temporal" },
        ],
      },
      {
        key: "status",
        label: "Estado",
        type: "select",
        options: [
          { value: "draft", label: "Borrador" },
          { value: "open", label: "Abierta" },
          { value: "closed", label: "Cerrada" },
        ],
      },
      { key: "salary_min", label: "Salario mínimo", type: "number" },
      { key: "salary_max", label: "Salario máximo", type: "number" },
      { key: "description", label: "Descripción", type: "textarea", required: true },
    ],
    columns: [
      { key: "id", label: "ID" },
      { key: "title", label: "PUESTO" },
      { key: "company_name", label: "EMPRESA" },
      { key: "department", label: "ÁREA" },
      { key: "location", label: "UBICACIÓN" },
      { key: "status", label: "ESTADO" },
    ],
    statusToggle: {
      key: "status",
      activeValue: "open",
      inactiveValue: "closed",
    },
  },
  Postulaciones: {
    title: "Postulaciones",
    description: "Da seguimiento a cada candidato dentro del proceso.",
    endpoint: "/api/applications/",
    createLabel: "Nueva postulación",
    fields: [
      {
        key: "candidate_id",
        label: "ID del candidato",
        required: true,
        help: "Copia el ID desde el módulo Candidatos.",
      },
      {
        key: "vacancy_id",
        label: "ID de la vacante",
        required: true,
        help: "Copia el ID desde el módulo Vacantes.",
      },
      {
        key: "status",
        label: "Etapa",
        type: "select",
        options: [
          { value: "received", label: "Recibida" },
          { value: "exam", label: "Examen" },
          { value: "review", label: "En revisión" },
          { value: "interview", label: "Entrevista" },
          { value: "offer", label: "Oferta" },
          { value: "hired", label: "Contratada" },
          { value: "rejected", label: "Rechazada" },
        ],
      },
      { key: "cover_letter", label: "Carta de presentación", type: "textarea" },
    ],
    columns: [
      { key: "candidate_name", label: "CANDIDATO" },
      { key: "vacancy_title", label: "VACANTE" },
      { key: "progress", label: "PROGRESO" },
      { key: "created_at", label: "FECHA" },
    ],
  },
  Entrevistas: {
    title: "Entrevistas",
    description: "Programa entrevistas y registra sus evaluaciones.",
    endpoint: "/api/interviews/",
    createLabel: "Nueva entrevista",
    fields: [
      {
        key: "application_id",
        label: "ID de la postulación",
        required: true,
        help: "Copia el ID desde el módulo Postulaciones.",
      },
      { key: "scheduled_at", label: "Fecha y hora", type: "datetime-local", required: true },
      { key: "interviewer_id", label: "ID del entrevistador" },
      {
        key: "format",
        label: "Modalidad",
        type: "select",
        options: [
          { value: "video", label: "Videollamada" },
          { value: "in_person", label: "Presencial" },
          { value: "phone", label: "Telefónica" },
        ],
      },
      { key: "location", label: "Ubicación" },
      { key: "meeting_url", label: "Enlace de reunión" },
      { key: "evaluation", label: "Evaluación (1 a 5)", type: "number", min: 1, max: 5 },
      {
        key: "status",
        label: "Estado",
        type: "select",
        options: [
          { value: "scheduled", label: "Programada" },
          { value: "completed", label: "Completada" },
          { value: "canceled", label: "Cancelada" },
        ],
      },
      { key: "notes", label: "Notas", type: "textarea" },
    ],
    columns: [
      { key: "id", label: "ID" },
      { key: "application_id", label: "POSTULACIÓN (ID)" },
      { key: "scheduled_at", label: "FECHA Y HORA" },
      { key: "format", label: "MODALIDAD" },
      { key: "status", label: "ESTADO" },
    ],
  },
  Reportes: {
    title: "Informes",
    description: "Consulta las métricas y administra informes guardados.",
    endpoint: "/api/reports/",
    createLabel: "Nuevo informe",
    fields: [
      { key: "title", label: "Nombre del informe", required: true },
      {
        key: "report_type",
        label: "Tipo de informe",
        type: "select",
        options: [
          { value: "summary", label: "Resumen general" },
          { value: "candidates", label: "Candidatos" },
          { value: "vacancies", label: "Vacantes" },
          { value: "applications", label: "Postulaciones" },
          { value: "interviews", label: "Entrevistas" },
        ],
      },
      {
        key: "filters",
        label: "Filtros (JSON)",
        type: "json",
        help: "Opcional. Ingresa un objeto JSON; por ejemplo: {\"period\": \"month\"}.",
      },
    ],
    columns: [
      { key: "title", label: "INFORME" },
      { key: "report_type", label: "TIPO" },
      { key: "filters", label: "FILTROS" },
      { key: "created_at", label: "CREADO" },
    ],
  },
  Usuarios: {
    title: "Usuarios",
    description: "Administra las cuentas. Para crear una empresa, deja vacía la contraseña y se generará una que solo se mostrará una vez.",
    endpoint: "/api/users/",
    createLabel: "Nuevo usuario",
    generatedPasswordRole: "Empresa",
    fields: [
      { key: "username", label: "Usuario", required: true },
      { key: "email", label: "Correo electrónico", type: "email" },
      { key: "first_name", label: "Nombre" },
      { key: "last_name", label: "Apellido" },
      {
        key: "password",
        label: "Contraseña inicial",
        type: "password",
        required: true,
        help: "Al crear una Empresa puedes dejarla vacía para generar una contraseña segura. Para los demás roles, escribe una contraseña segura.",
      },
      {
        key: "role",
        label: "Tipo de usuario",
        type: "select",
        required: true,
        options: [
          { value: "Empresa", label: "Empresa" },
          { value: "Administrador", label: "Administrador" },
          { value: "Candidato", label: "Candidato" },
        ],
      },
      { key: "is_active", label: "Cuenta activa", type: "boolean" },
    ],
    columns: [
      { key: "username", label: "USUARIO" },
      { key: "email", label: "CORREO" },
      { key: "role", label: "TIPO DE USUARIO" },
      { key: "is_staff", label: "ADMIN" },
      { key: "is_active", label: "ACTIVO" },
    ],
  },
  Roles: {
    title: "Roles y permisos",
    description: "Define los roles y permisos disponibles para el equipo.",
    endpoint: "/api/users/roles/",
    createLabel: "Nuevo rol",
    fields: [
      { key: "name", label: "Nombre del rol", required: true },
      {
        key: "permissions",
        label: "Permisos del rol",
        type: "multiselect",
        optionsEndpoint: "/api/users/permissions/",
        optionValueKey: "id",
        optionLabelKey: "display_name",
        help: "Selecciona los permisos que tendrá este rol.",
      },
    ],
    columns: [
      { key: "name", label: "ROL" },
      { key: "id", label: "ID" },
      { key: "permission_names", label: "PERMISOS" },
    ],
  },
  Ayuda: {
    title: "Mensajes de ayuda",
    description: "Revisa las consultas enviadas desde el centro de ayuda.",
    endpoint: "/api/users/support/",
    createLabel: "Nuevo mensaje",
    fields: [
      {
        key: "status",
        label: "Estado",
        type: "select",
        options: [
          { value: "pending", label: "Pendiente" },
          { value: "in_review", label: "En revisión" },
          { value: "resolved", label: "Atendido" },
        ],
      },
    ],
    columns: [
      { key: "sender_name", label: "USUARIO" },
      { key: "sender_email", label: "CORREO" },
      { key: "subject", label: "ASUNTO" },
      { key: "message", label: "MENSAJE" },
      { key: "status", label: "ESTADO" },
      { key: "created_at", label: "FECHA" },
    ],
  },
};

function Sidebar({
  active,
  onNavigate,
  open,
  user,
}: {
  active: ViewId;
  onNavigate: (view: ViewId) => void;
  open: boolean;
  user: AdminUser;
}) {
  const navigation = isCandidate(user)
    ? mainNavigation.filter((item) =>
        ["Dashboard", "Candidatos", "Vacantes", "Postulaciones", "Entrevistas"].includes(item.name),
      )
    : isCompany(user)
      ? companyNavigation
      : mainNavigation;
  const navigationLabel = (view: ViewId) => {
    if (!isCandidate(user)) return view;
    if (view === "Dashboard") return "Inicio";
    if (view === "Candidatos") return "Mi perfil";
    if (view === "Postulaciones") return "Mis postulaciones";
    if (view === "Entrevistas") return "Mis entrevistas";
    return view;
  };

  return (
    <>
    {open && <div className="sidebar-overlay" onClick={() => onNavigate(active)} />}
    <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
      <button className="brand brand-button" onClick={() => onNavigate("Dashboard")} type="button">
        <div className="brand-icon">N</div>
        <div>
          <h2>NexHire</h2>
          <span>{isCandidate(user) ? "Panel de usuario" : "Panel de administración"}</span>
        </div>
      </button>

      <div className="sidebar-scroll">
        <div className="nav-label">RECLUTAMIENTO</div>
        <nav className="nav-list" aria-label="Módulos de reclutamiento">
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                aria-current={active === item.name ? "page" : undefined}
                className={`nav-item ${active === item.name ? "active" : ""}`}
                key={item.name}
                onClick={() => onNavigate(item.name)}
                type="button"
              >
                <Icon size={19} />
                <span>{navigationLabel(item.name)}</span>
              </button>
            );
          })}
        </nav>

        <div className="nav-label settings-label">ADMINISTRACIÓN</div>
        <nav className="nav-list" aria-label="Administración de cuentas">
          {[
            { name: "Usuarios" as const, icon: Users },
            { name: "Roles" as const, icon: ShieldCheck },
          ].filter(() => user.is_staff).map((item) => {
            const Icon = item.icon;
            return (
              <button
                aria-current={active === item.name ? "page" : undefined}
                className={`nav-item ${active === item.name ? "active" : ""}`}
                key={item.name}
                onClick={() => onNavigate(item.name)}
                type="button"
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </button>
            );
          })}
        </nav>

        {!isCandidate(user) && (
          <>
            <div className="nav-label settings-label">PREFERENCIAS</div>
            <button
              className={`nav-item ${active === "Configuración" ? "active" : ""}`}
              onClick={() => onNavigate("Configuración")}
              type="button"
            >
              <Settings size={19} />
              <span>Configuración</span>
            </button>
          </>
        )}
        <div className="nav-label settings-label">{user.is_staff ? "SOPORTE" : "AYUDA"}</div>
        <button
          aria-current={active === "Ayuda" ? "page" : undefined}
          className={`nav-item ${active === "Ayuda" ? "active" : ""}`}
          onClick={() => onNavigate("Ayuda")}
          type="button"
        >
          <CircleHelp size={19} />
          <span>{user.is_staff ? "Mensajes de ayuda" : "Ayuda"}</span>
        </button>
      </div>

      <div className="sidebar-bottom">
        <div className="upgrade-card">
          <div className="upgrade-icon">✦</div>
          <strong>Centro de talento</strong>
          <p>Administra el proceso de reclutamiento en un solo lugar.</p>
        </div>
        <div className="sidebar-caption">NEXHIRE · ADMINISTRACIÓN</div>
      </div>
    </aside>
    </>
  );
}

function Header({
  active,
  user,
  onLogout,
  onMenu,
}: {
  active: ViewId;
  user: AdminUser;
  onLogout: () => void;
  onMenu: () => void;
}) {
  const displayName = [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username;
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  const activeLabel =
    isCandidate(user) && active === "Dashboard"
      ? "Inicio"
      : isCandidate(user) && active === "Candidatos"
        ? "Mi perfil"
        : isCandidate(user) && active === "Postulaciones"
          ? "Mis postulaciones"
          : isCandidate(user) && active === "Entrevistas"
            ? "Mis entrevistas"
            : active === "Ayuda" && user.is_staff
              ? "Mensajes de ayuda"
            : active;

  return (
    <header className="header">
      <div className="header-left">
        <button aria-label="Abrir menú" className="mobile-menu" onClick={onMenu} type="button">
          <Menu size={21} />
        </button>
        <span className="breadcrumb">NexHire /</span>
        <strong>{activeLabel}</strong>
      </div>
      <div className="header-right">
        <span className="admin-badge">
          <ShieldCheck size={15} /> {user.is_staff ? "Administrador" : user.roles[0] ?? "Usuario"}
        </span>
        <div className="header-user" title={displayName}>{initials}</div>
        <span className="header-username">{displayName}</span>
        <button className="logout-button" onClick={onLogout} type="button">
          <LogOut size={17} />
          <span>Salir</span>
        </button>
      </div>
    </header>
  );
}

function Dashboard({
  user,
  onNavigate,
}: {
  user: AdminUser;
  onNavigate: (view: ViewId) => void;
}) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [candidates, setCandidates] = useState<CandidateRecord[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const request = isCandidate(user)
      ? Promise.all([
          api.list<CandidateRecord>("/api/candidates/"),
          api.list<ApiRecord>("/api/vacancies/"),
          api.list<ApiRecord>("/api/applications/"),
          api.list<ApiRecord>("/api/interviews/"),
        ]).then(([candidateResult, vacancyResult, applicationResult, interviewResult]) => ({
          summary: {
            candidates: candidateResult.count,
            active_vacancies: vacancyResult.count,
            applications: applicationResult.count,
            interviews: interviewResult.count,
            hired_applications: applicationResult.results.filter(
              (record) => record.status === "hired",
            ).length,
          },
          candidates: candidateResult.results,
        }))
      : Promise.all([
          api.summary(),
          api.list<CandidateRecord>("/api/candidates/"),
        ]).then(([summary, candidateResult]) => ({
          summary,
          candidates: candidateResult.results,
        }));

    request
      .then(({ summary: summaryResult, candidates: candidateResults }) => {
        if (!active) return;
        setSummary(summaryResult);
        setCandidates(candidateResults.slice(0, 5));
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof ApiError
            ? loadError.message
            : "No se pudieron cargar las métricas. Intenta actualizar el panel.",
        );
      });

    return () => {
      active = false;
    };
  }, [user]);

  const greetingName = user.first_name || user.username;
  const candidateAccount = isCandidate(user);
  const stats = candidateAccount
    ? [
        { title: "Vacantes disponibles", value: summary?.active_vacancies, icon: BriefcaseBusiness, color: "purple", view: "Vacantes" as const },
        { title: "Mis postulaciones", value: summary?.applications, icon: FileText, color: "orange", view: "Postulaciones" as const },
        { title: "Mis entrevistas", value: summary?.interviews, icon: CalendarDays, color: "green", view: "Entrevistas" as const },
      ]
    : [
        { title: "Candidatos", value: summary?.candidates, icon: Users, color: "blue", view: "Candidatos" as const },
        { title: "Vacantes activas", value: summary?.active_vacancies, icon: BriefcaseBusiness, color: "purple", view: "Vacantes" as const },
        { title: "Postulaciones", value: summary?.applications, icon: FileText, color: "orange", view: "Postulaciones" as const },
        { title: "Entrevistas", value: summary?.interviews, icon: CalendarDays, color: "green", view: "Entrevistas" as const },
      ];

  return (
    <>
      <div className="welcome-row">
        <div>
          <span className="eyebrow">{candidateAccount ? "PORTAL DE CANDIDATO" : "PANEL DE ADMINISTRACIÓN"}</span>
          <h1>Hola, {greetingName}</h1>
          <p>{candidateAccount ? "Consulta tus vacantes, postulaciones y entrevistas." : "Este es el resumen actual de tu proceso de reclutamiento."}</p>
        </div>
        {!candidateAccount && (
          <button className="primary-button" onClick={() => onNavigate("Vacantes")} type="button">
            <BriefcaseBusiness size={17} />
            Crear vacante
          </button>
        )}
      </div>

      {error && <div className="form-error dashboard-error" role="alert">{error}</div>}

      <section className="stats-grid">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <button className="stat-card stat-card-button" key={stat.title} onClick={() => onNavigate(stat.view)} type="button">
              <div className="stat-top">
                <span>{stat.title}</span>
                <div className={`stat-icon ${stat.color}`}><Icon size={20} /></div>
              </div>
              <h2>{stat.value === undefined ? "—" : stat.value.toLocaleString("es-MX")}</h2>
              <div className="stat-bottom"><span>Ver módulo</span></div>
            </button>
          );
        })}
      </section>

      <section className="middle-grid">
        <article className="panel overview-panel">
          <div className="panel-heading">
            <div>
              <h3>Resumen de selección</h3>
              <p>Indicadores conectados con los registros actuales</p>
            </div>
            <ChartNoAxesCombined size={21} />
          </div>
          <div className="overview-metrics">
            <div>
              <span>Contrataciones</span>
              <strong>{summary?.hired_applications ?? "—"}</strong>
            </div>
            <div>
              <span>Vacantes publicadas</span>
              <strong>{summary?.active_vacancies ?? "—"}</strong>
            </div>
            <div>
              <span>Postulaciones en proceso</span>
              <strong>
                {summary
                  ? Math.max(summary.applications - summary.hired_applications, 0)
                  : "—"}
              </strong>
            </div>
          </div>
          {!candidateAccount && (
            <button className="text-button" onClick={() => onNavigate("Reportes")} type="button">
              Abrir informes →
            </button>
          )}
        </article>

        <article className="panel quick-actions-panel">
          <div className="panel-heading">
            <div>
              <h3>Accesos rápidos</h3>
              <p>Gestiona los módulos principales</p>
            </div>
          </div>
          {(candidateAccount
            ? [
                { label: "Consultar vacantes", view: "Vacantes" as const, icon: BriefcaseBusiness },
                { label: "Mis postulaciones", view: "Postulaciones" as const, icon: FileText },
                { label: "Mi expediente", view: "Candidatos" as const, icon: Users },
              ]
            : [
                { label: "Revisar candidatos", view: "Candidatos" as const, icon: Users },
                { label: "Publicar vacante", view: "Vacantes" as const, icon: BriefcaseBusiness },
                { label: "Revisar postulaciones", view: "Postulaciones" as const, icon: FileText },
              ]).map((action) => {
            const Icon = action.icon;
            return (
              <button className="quick-action" key={action.view} onClick={() => onNavigate(action.view)} type="button">
                <span><Icon size={17} />{action.label}</span>
                <span aria-hidden="true">→</span>
              </button>
            );
          })}
        </article>
      </section>

      <section className="panel candidates-panel">
        <div className="panel-heading">
          <div>
            <h3>{candidateAccount ? "Mi expediente" : "Candidatos recientes"}</h3>
            <p>{candidateAccount ? "Tu información de candidato" : "Expedientes disponibles en el sistema"}</p>
          </div>
          <button className="outline-button" onClick={() => onNavigate("Candidatos")} type="button">
            {candidateAccount ? "Ver expediente" : "Ver candidatos"}
          </button>
        </div>

        {candidates.length === 0 ? (
          <div className="empty-state dashboard-empty">
            {summary ? "Aún no hay candidatos registrados." : "Cargando candidatos..."}
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr><th>CANDIDATO</th><th>CORREO</th><th>ESTADO</th><th>REGISTRO</th></tr>
              </thead>
              <tbody>
                {candidates.map((candidate) => (
                  <tr key={candidate.id}>
                    <td>{candidate.full_name}</td>
                    <td>{candidate.email}</td>
                    <td><span className={`status status-${candidate.status}`}>{candidate.status === "active" ? "Activo" : "Inactivo"}</span></td>
                    <td>{candidate.created_at ? new Date(candidate.created_at).toLocaleDateString("es-MX") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="footer">
        <span>© {CURRENT_YEAR} NexHire</span>
        <span>Panel de administración</span>
      </footer>
    </>
  );
}

function App() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [active, setActive] = useState<ViewId>("Dashboard");
  const [publicPage, setPublicPage] = useState<"home" | "login" | "register">("home");
  const [pendingVacancyId, setPendingVacancyId] = useState<string | null>(null);
  const [applicationMessage, setApplicationMessage] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const activeModule = modules[active];
  const candidateAccount = user ? isCandidate(user) : false;
  const companyAccount = Boolean(user && !user.is_staff && user.roles.includes("Empresa"));
  const moduleForUser =
    activeModule && candidateAccount
      ? {
          ...activeModule,
          title: active === "Candidatos" ? "Mi expediente" : activeModule.title,
          description:
            active === "Candidatos"
              ? "Consulta y actualiza tu información de candidato."
              : activeModule.description,
          fields: activeModule.fields.filter((field) => {
            if (active === "Candidatos") {
              return ["full_name", "phone", "resume_url", "summary"].includes(field.key);
            }
            if (active === "Postulaciones") {
              if (companyAccount) return field.key === "status";
              return ["vacancy_id", "cover_letter"].includes(field.key);
            }
            if (companyAccount && active === "Entrevistas") {
              return field.key !== "interviewer_id";
            }
            return true;
          }),
        }
      : activeModule;
  const canCreate =
    Boolean(user?.is_staff) ||
    (candidateAccount && active === "Postulaciones") ||
    (companyAccount && ["Vacantes", "Entrevistas", "Reportes"].includes(active));
  const canEdit =
    Boolean(user?.is_staff) ||
    (candidateAccount && active === "Candidatos") ||
    (companyAccount &&
      ["Vacantes", "Postulaciones", "Entrevistas", "Reportes"].includes(active));
  const canDelete = Boolean(user?.is_staff);

  useEffect(() => {
    let mounted = true;
    api.currentUser()
      .then((currentUser) => {
        if (mounted) setUser(currentUser);
      })
      .catch((error: unknown) => {
        if (!mounted) return;
        if (!(error instanceof ApiError) || error.status !== 401) {
          setSessionError(
            error instanceof Error ? error.message : "No se pudo verificar la sesión.",
          );
        }
      })
      .finally(() => {
        if (mounted) setCheckingSession(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  async function handleLogin(nextUser: AdminUser) {
    const vacancyId = pendingVacancyId;
    setPendingVacancyId(null);
    setUser(nextUser);
    setApplicationMessage("");
    setPublicPage("home");

    if (!vacancyId) {
      setSessionError("");
      return;
    }
    if (!isCandidate(nextUser)) {
      setSessionError("Solo las cuentas de candidato pueden postularse a una vacante.");
      return;
    }

    setSessionError("");
    setActive("Postulaciones");
    try {
      await api.create("/api/applications/", { vacancy_id: vacancyId });
      setApplicationMessage("Tu postulación se envió correctamente.");
    } catch (error: unknown) {
      setSessionError(
        error instanceof Error ? error.message : "No se pudo enviar la postulación.",
      );
    }
  }

  function handlePublicAuthentication(
    vacancyId: string,
    page: "login" | "register",
  ) {
    setPendingVacancyId(vacancyId || null);
    setPublicPage(page);
  }

  async function handleLogout() {
    try {
      await api.logout();
      setUser(null);
      setActive("Dashboard");
      setSessionError("");
      setApplicationMessage("");
    } catch (logoutError) {
      setSessionError(
        logoutError instanceof Error ? logoutError.message : "No se pudo cerrar la sesión.",
      );
    }
  }

  if (checkingSession) {
    return <main className="session-loading">Cargando NexHire...</main>;
  }

  if (!user) {
    return (
      <>
        {sessionError && <div className="session-error" role="alert">{sessionError}</div>}
        {publicPage === "login" ? (
          <LoginPage
            onBack={() => {
              setPendingVacancyId(null);
              setPublicPage("home");
            }}
            onLogin={handleLogin}
            onRegister={() => setPublicPage("register")}
          />
        ) : publicPage === "register" ? (
          <RegisterPage
            onBack={() => {
              setPendingVacancyId(null);
              setPublicPage("home");
            }}
            onLogin={handleLogin}
            onSignIn={() => setPublicPage("login")}
          />
        ) : (
          <PublicVacanciesPage onAuthenticate={handlePublicAuthentication} />
        )}
      </>
    );
  }

  return (
    <div className="app">
      <Sidebar
        active={active}
        onNavigate={(view) => {
          setActive(view);
          setSidebarOpen(false);
        }}
        open={sidebarOpen}
        user={user}
      />
      <main className="main-content">
        <Header
          active={active}
          onLogout={() => void handleLogout()}
          onMenu={() => setSidebarOpen(true)}
          user={user}
        />
        <div className="page-content">
          {sessionError && (
            <div className="form-error dashboard-error" role="alert">
              <span>{sessionError}</span>
              <button
                aria-label="Cerrar mensaje"
                className="icon-button"
                onClick={() => setSessionError("")}
                type="button"
              >
                ×
              </button>
            </div>
          )}
          {applicationMessage && (
            <div className="application-success" role="status">
              <span>{applicationMessage}</span>
              <button onClick={() => setApplicationMessage("")} type="button" aria-label="Cerrar">
                ×
              </button>
            </div>
          )}
          {active === "Ayuda" && !user.is_staff ? (
            <HelpPage audience={companyAccount ? "company" : "candidate"} />
          ) : candidateAccount && active === "Candidatos" ? (
            <CandidateProfile key="candidate-profile" />
          ) : companyAccount && active === "Candidatos" ? (
            <CompanyCandidatesPage key="company-candidates" />
          ) : companyAccount && active === "Postulaciones" ? (
            <CompanyApplicationsPage key="company-applications" />
          ) : companyAccount && active === "Exámenes" ? (
            <CompanyExamPage key="company-exams" />
          ) : companyAccount && active === "Datos históricos" ? (
            <CompanyHistoryPage key="company-history" />
          ) : companyAccount && active === "Reportes" ? (
            <Suspense fallback={<div className="empty-state panel">Cargando reportes...</div>}>
              <CompanyReportsPage key="company-reports" />
            </Suspense>
          ) : companyAccount && active === "Planes" ? (
            <CompanyPlansPage key="company-plans" />
          ) : candidateAccount && ["Dashboard", "Vacantes", "Postulaciones"].includes(active) ? (
            <CandidatePortal
              key={active}
              onNavigate={setActive}
              userName={[user.first_name, user.last_name].filter(Boolean).join(" ")}
              view={active as "Dashboard" | "Vacantes" | "Postulaciones"}
            />
          ) : active === "Dashboard" ? (
            <Dashboard onNavigate={setActive} user={user} />
          ) : active === "Configuración" ? (
            <SettingsPage onUserUpdated={setUser} user={user} />
          ) : moduleForUser ? (
            <AdminModule
              canCreate={active === "Ayuda" ? false : canCreate}
              canDelete={canDelete}
              canEdit={canEdit}
              config={moduleForUser}
              key={active}
            />
          ) : (
            <section className="placeholder panel">
              <h2>Módulo no disponible</h2>
              <p>Esta sección aún no tiene una vista administrativa configurada.</p>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
