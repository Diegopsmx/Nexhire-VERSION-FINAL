import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, BriefcaseBusiness, CalendarRange, CheckCircle2 } from "lucide-react";
import { ApiError, api } from "../services/api";

type ReportMetric = {
  label: string;
  applications: number;
  interviews: number;
  hires: number;
};

type PositionMetric = {
  vacancy_id: string;
  vacancy_title: string;
  applications: number;
  interviews: number;
  hires: number;
};

type AnalyticsReport = {
  period: "week" | "month";
  start_date: string;
  end_date: string;
  timeline: ReportMetric[];
  positions: PositionMetric[];
  totals: Omit<ReportMetric, "label">;
};

const chartColors = {
  applications: "#5269e8",
  interviews: "#9b65d8",
  hires: "#36a77e",
};

export default function CompanyReportsPage() {
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.read<AnalyticsReport>(`/api/reports/analytics/?period=${period}`)
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof ApiError
              ? loadError.message
              : "No se pudieron cargar los reportes.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  const periodLabel = period === "week" ? "semanal" : "mensual";

  return (
    <section className="company-reports-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">ANÁLISIS DE RECLUTAMIENTO</span>
          <h1>Reportes de tu empresa</h1>
          <p>Compara postulaciones, entrevistas y contrataciones por periodo y vacante.</p>
        </div>
        <label className="company-report-period">
          <CalendarRange size={16} />
          <span>Vista</span>
          <select
            onChange={(event) => {
              setLoading(true);
              setError("");
              setPeriod(event.target.value as "week" | "month");
            }}
            value={period}
          >
            <option value="week">Semanal</option>
            <option value="month">Mensual</option>
          </select>
        </label>
      </div>

      {error && <div className="form-error" role="alert">{error}</div>}
      {loading || !report ? (
        <div className="empty-state panel">{loading ? "Preparando reportes..." : "No se pudo mostrar el reporte."}</div>
      ) : (
        <>
          <p className="company-report-range">
            Resumen {periodLabel}: {new Date(`${report.start_date}T12:00:00`).toLocaleDateString("es-MX")} –{" "}
            {new Date(`${report.end_date}T12:00:00`).toLocaleDateString("es-MX")}
          </p>
          <div className="company-report-stats">
            <article className="panel">
              <span><BriefcaseBusiness size={17} /> Postulaciones</span>
              <strong>{report.totals.applications}</strong>
              <small>recibidas en el periodo</small>
            </article>
            <article className="panel">
              <span><CalendarRange size={17} /> Entrevistas</span>
              <strong>{report.totals.interviews}</strong>
              <small>programadas en el periodo</small>
            </article>
            <article className="panel">
              <span><CheckCircle2 size={17} /> Contrataciones</span>
              <strong>{report.totals.hires}</strong>
              <small>registradas en el periodo</small>
            </article>
          </div>

          <section className="panel company-report-chart-panel">
            <div className="company-report-heading">
              <span><Activity size={18} /></span>
              <div>
                <h2>Tendencia {periodLabel}</h2>
                <p>Actividad de selección durante los últimos 12 periodos.</p>
              </div>
            </div>
            <div className="company-report-chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={report.timeline} margin={{ top: 16, right: 12, left: -14, bottom: 4 }}>
                  <CartesianGrid stroke="#edf0f5" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={{ fill: "#858ea1", fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fill: "#858ea1", fontSize: 10 }} />
                  <Tooltip />
                  <Legend />
                  <Line dataKey="applications" name="Postulaciones" stroke={chartColors.applications} strokeWidth={2.5} dot={false} />
                  <Line dataKey="interviews" name="Entrevistas" stroke={chartColors.interviews} strokeWidth={2.5} dot={false} />
                  <Line dataKey="hires" name="Contrataciones" stroke={chartColors.hires} strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="panel company-report-chart-panel">
            <div className="company-report-heading">
              <span><BriefcaseBusiness size={18} /></span>
              <div>
                <h2>Comparación por puesto</h2>
                <p>Vacantes con más actividad en el periodo seleccionado.</p>
              </div>
            </div>
            {report.positions.length === 0 ? (
              <div className="empty-state">Todavía no hay actividad de selección en este periodo.</div>
            ) : (
              <div className="company-report-chart company-report-bar-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.positions} margin={{ top: 14, right: 12, left: -14, bottom: 36 }}>
                    <CartesianGrid stroke="#edf0f5" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="vacancy_title"
                      interval={0}
                      angle={-18}
                      textAnchor="end"
                      height={55}
                      tick={{ fill: "#858ea1", fontSize: 9 }}
                    />
                    <YAxis allowDecimals={false} tick={{ fill: "#858ea1", fontSize: 10 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="applications" name="Postulaciones" fill={chartColors.applications} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="interviews" name="Entrevistas" fill={chartColors.interviews} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="hires" name="Contrataciones" fill={chartColors.hires} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="panel company-report-table-panel">
            <div className="company-report-heading">
              <span><BriefcaseBusiness size={18} /></span>
              <div>
                <h2>Detalle por vacante</h2>
                <p>Comparación de resultados en el mismo periodo.</p>
              </div>
            </div>
            {report.positions.length === 0 ? (
              <div className="empty-state">No hay vacantes con actividad para comparar.</div>
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr><th>PUESTO</th><th>POSTULACIONES</th><th>ENTREVISTAS</th><th>CONTRATACIONES</th></tr>
                  </thead>
                  <tbody>
                    {report.positions.map((position) => (
                      <tr key={position.vacancy_id}>
                        <td>{position.vacancy_title}</td>
                        <td>{position.applications}</td>
                        <td>{position.interviews}</td>
                        <td>{position.hires}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}
