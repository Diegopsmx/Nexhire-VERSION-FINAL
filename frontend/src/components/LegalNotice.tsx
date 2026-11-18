import { useState } from "react";
import { X } from "lucide-react";

export type LegalTopic = "terms" | "privacy";

type LegalNoticeProps = {
  topic: LegalTopic;
  onClose: () => void;
};

export default function LegalNotice({ topic, onClose }: LegalNoticeProps) {
  const [activeTopic, setActiveTopic] = useState(topic);
  const isPrivacy = activeTopic === "privacy";

  return (
    <div
      className="legal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-labelledby="legal-notice-title"
        aria-modal="true"
        className="legal-dialog"
        role="dialog"
      >
        <header className="legal-heading">
          <div>
            <span className="eyebrow">NEXHIRE · VERSIÓN 17/11/2026</span>
            <h2 id="legal-notice-title">
              {isPrivacy ? "Aviso de privacidad" : "Términos y condiciones"}
            </h2>
          </div>
          <button
            aria-label="Cerrar aviso"
            className="icon-button"
            onClick={onClose}
            type="button"
          >
            <X size={19} />
          </button>
        </header>

        <div aria-label="Documentos legales" className="legal-tabs" role="tablist">
          <button
            aria-selected={!isPrivacy}
            className={!isPrivacy ? "legal-tab-active" : ""}
            onClick={() => setActiveTopic("terms")}
            role="tab"
            type="button"
          >
            Términos
          </button>
          <button
            aria-selected={isPrivacy}
            className={isPrivacy ? "legal-tab-active" : ""}
            onClick={() => setActiveTopic("privacy")}
            role="tab"
            type="button"
          >
            Privacidad
          </button>
        </div>

        <div className="legal-content">
          {isPrivacy ? (
            <>
              <p>
                Este aviso explica cómo NexHire utiliza la información que proporcionas al
                crear tu cuenta y usar las funciones de reclutamiento.
              </p>
              <h3>Información que utilizamos</h3>
              <p>
                Datos de cuenta y contacto, perfil profesional, currículum y las vacantes y
                postulaciones que gestionas. También se procesa la información técnica
                necesaria para mantener tu sesión y proteger el servicio.
              </p>
              <h3>Para qué se utiliza</h3>
              <p>
                Para administrar tu cuenta, mostrarte oportunidades, tramitar postulaciones
                y facilitar que las empresas conozcan tu perfil cuando aplicas a sus vacantes.
                Los administradores pueden acceder a la información para operar y dar soporte
                a la plataforma.
              </p>
              <h3>Acceso, almacenamiento y control</h3>
              <p>
                Las empresas pueden consultar la información de postulaciones a sus propias
                vacantes. El operador de NexHire almacena la información en la infraestructura
                configurada para esta instalación. Puedes solicitar ayuda o ejercer consultas
                sobre tus datos desde el módulo Ayuda; el administrador de la instalación
                atenderá tu solicitud.
              </p>
              <p>
                No incluyas en tu currículum información que no sea necesaria para una
                postulación. La información se conserva mientras la cuenta y los procesos
                asociados estén activos, salvo que el operador deba conservarla por un plazo
                distinto conforme a sus obligaciones aplicables.
              </p>
            </>
          ) : (
            <>
              <p>
                Al utilizar NexHire aceptas estas reglas para el uso de la plataforma y de sus
                funciones de reclutamiento.
              </p>
              <h3>Cuenta y uso responsable</h3>
              <p>
                Proporciona información veraz, protege tus credenciales y utiliza únicamente
                las funciones autorizadas para tu rol. No intentes acceder a cuentas,
                vacantes o datos de otras personas sin autorización.
              </p>
              <h3>Perfil y postulaciones</h3>
              <p>
                Eres responsable del contenido que agregas a tu perfil y currículum. Al
                postularte, autorizas que la empresa que publicó esa vacante consulte la
                información necesaria para evaluar tu candidatura. Una postulación no
                garantiza una entrevista ni una oferta de empleo.
              </p>
              <h3>Disponibilidad y soporte</h3>
              <p>
                La plataforma puede cambiar o no estar disponible temporalmente por
                mantenimiento. Para reportar problemas, solicitar ayuda o preguntar sobre
                tus datos, utiliza el módulo Ayuda para contactar al administrador.
              </p>
            </>
          )}
          <p className="legal-disclaimer">
            Aviso informativo de esta instalación. El administrador responsable debe
            revisarlo y adaptarlo a la operación y legislación aplicables antes de usarlo
            como documento legal definitivo.
          </p>
        </div>
      </section>
    </div>
  );
}
