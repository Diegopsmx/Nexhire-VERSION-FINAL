import { useState, type FormEvent } from "react";
import { CheckCircle2, CircleHelp, LifeBuoy, Send } from "lucide-react";
import { ApiError, api } from "../services/api";
import LegalNotice, { type LegalTopic } from "./LegalNotice";

const candidateFaqs = [
  {
    question: "¿Cómo me postulo a una vacante?",
    answer:
      "Inicia sesión con tu cuenta de candidato, abre Vacantes y pulsa Postularme. Puedes consultar el avance desde Mis postulaciones.",
  },
  {
    question: "¿Cómo actualizo mi currículum?",
    answer:
      "Abre Mi perfil, elige un archivo PDF, DOC o DOCX de hasta 5 MB y pulsa Guardar cambios. Puedes reemplazarlo cuando quieras.",
  },
  {
    question: "¿Qué significan las etapas de mi postulación?",
    answer:
      "Recibida confirma que se envió; En revisión indica evaluación; Entrevista y Oferta representan etapas posteriores. La empresa actualiza el estado desde su panel.",
  },
  {
    question: "¿Quién puede consultar mis datos y mi currículum?",
    answer:
      "El administrador opera la plataforma y la empresa puede consultar la información de las candidaturas que recibió para sus propias vacantes.",
  },
  {
    question: "¿Qué hago si no puedo entrar o necesito corregir mis datos?",
    answer:
      "Usa el formulario de contacto de esta página. El administrador podrá revisar tu solicitud desde la bandeja de mensajes de ayuda.",
  },
];

const companyFaqs = [
  {
    question: "¿Cómo publico y pauso una vacante?",
    answer:
      "Abre Vacantes para crearla. En la lista puedes cambiar su estado: Abierta la muestra a candidatos y Cerrada detiene nuevas postulaciones sin borrar el registro.",
  },
  {
    question: "¿Dónde encuentro a las personas que se postularon?",
    answer:
      "En Candidatos aparecen los perfiles vinculados a tus vacantes. En Postulaciones puedes abrir el proceso, consultar el resumen, correo, teléfono y currículum que compartió cada persona.",
  },
  {
    question: "¿Cómo invito a una persona a contestar un examen?",
    answer:
      "Primero crea las preguntas en Exámenes, seleccionando la vacante. Después, en Postulaciones, cambia la etapa de la persona a Examen. El candidato verá el examen en Mis postulaciones y, al enviarlo, su proceso pasará a En revisión.",
  },
  {
    question: "¿Cómo programo una entrevista?",
    answer:
      "En Postulaciones pulsa Programar entrevista, selecciona fecha, hora y modalidad. Agrega el enlace si es videollamada o el lugar/teléfono si corresponde. La entrevista también aparece en el módulo Entrevistas.",
  },
  {
    question: "¿Cómo comparo un currículum con la experiencia de la empresa?",
    answer:
      "En Datos históricos descarga la plantilla Word, completa su tabla con puestos, habilidades y experiencia sin incluir datos personales, e importa el .docx. Luego usa Comparar CV en la postulación. El resultado orienta la revisión; no decide contrataciones.",
  },
  {
    question: "¿Qué muestran los reportes semanales y mensuales?",
    answer:
      "Reportes presenta la tendencia de postulaciones, entrevistas y contrataciones de los últimos 12 periodos, además de comparar la actividad por vacante. Cambia la opción Vista para alternar entre semanas y meses.",
  },
  {
    question: "¿Quién puede ver los datos de mis candidatos y referencias?",
    answer:
      "Tu cuenta solo puede consultar candidatos postulados a tus vacantes y los datos históricos que cargó tu empresa. No incluyas información personal de candidatos anteriores en la plantilla.",
  },
];

type HelpPageProps = {
  audience?: "candidate" | "company";
};

export default function HelpPage({ audience = "candidate" }: HelpPageProps) {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [legalTopic, setLegalTopic] = useState<LegalTopic | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setError("");
    setNotice("");
    try {
      await api.create("/api/users/support/", {
        subject: subject.trim(),
        message: message.trim(),
      });
      setSubject("");
      setMessage("");
      setNotice("Tu mensaje fue enviado al administrador.");
    } catch (sendError: unknown) {
      setError(
        sendError instanceof ApiError
          ? sendError.message
          : "No se pudo enviar el mensaje. Inténtalo nuevamente.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="help-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">CENTRO DE AYUDA</span>
          <h1>{audience === "company" ? "Ayuda para tu empresa" : "¿Cómo podemos ayudarte?"}</h1>
          <p>
            {audience === "company"
              ? "Resuelve dudas sobre vacantes, selección, reportes y datos de tu empresa."
              : "Encuentra respuestas o envía un mensaje al administrador."}
          </p>
        </div>
      </div>

      <div className="help-legal-links">
        <span>Consulta cómo se usan y protegen tus datos:</span>
        <button className="inline-auth-button" onClick={() => setLegalTopic("terms")} type="button">
          Términos y condiciones
        </button>
        <button className="inline-auth-button" onClick={() => setLegalTopic("privacy")} type="button">
          Aviso de privacidad
        </button>
      </div>

      <div className="help-layout">
        <section className="panel help-faq-panel">
          <div className="help-section-heading">
            <span><CircleHelp size={19} /></span>
            <div>
              <h2>{audience === "company" ? "Guía para empresas" : "Preguntas frecuentes"}</h2>
              <p>
                {audience === "company"
                  ? "Pasos prácticos para administrar tu proceso de selección."
                  : "Respuestas sobre tu cuenta y tus postulaciones."}
              </p>
            </div>
          </div>
          <div className="help-faq-list">
            {(audience === "company" ? companyFaqs : candidateFaqs).map((faq) => (
              <details key={faq.question}>
                <summary>{faq.question}</summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <form className="panel help-contact-panel" onSubmit={(event) => void handleSubmit(event)}>
          <div className="help-section-heading">
            <span><LifeBuoy size={19} /></span>
            <div>
              <h2>Contactar al administrador</h2>
              <p>
                {audience === "company"
                  ? "Cuéntanos qué necesitas sobre tu cuenta o proceso de selección."
                  : "Tu mensaje quedará en la bandeja de soporte de NexHire."}
              </p>
            </div>
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}
          {notice && (
            <div className="application-success help-notice" role="status">
              <CheckCircle2 size={17} /> {notice}
            </div>
          )}

          <label className="form-field" htmlFor="support-subject">
            <span>Asunto</span>
            <input
              id="support-subject"
              maxLength={120}
              onChange={(event) => setSubject(event.target.value)}
              required
              value={subject}
            />
          </label>
          <label className="form-field" htmlFor="support-message">
            <span>Mensaje</span>
            <textarea
              id="support-message"
              maxLength={3000}
              onChange={(event) => setMessage(event.target.value)}
              required
              rows={6}
              value={message}
            />
            <small>{message.length}/3000 caracteres</small>
          </label>
          <button className="primary-button help-submit" disabled={sending} type="submit">
            <Send size={16} /> {sending ? "Enviando..." : "Enviar mensaje"}
          </button>
        </form>
      </div>
      {legalTopic && (
        <LegalNotice onClose={() => setLegalTopic(null)} topic={legalTopic} />
      )}
    </section>
  );
}
