import { BadgeCheck, Building2, Users } from "lucide-react";

const plans = [
  {
    name: "Inicial",
    price: "$2,400.00",
    audience: "Para negocios pequeños",
    description:
      "Registra candidatos, consulta currículums y lleva un seguimiento sencillo.",
    icon: Building2,
  },
  {
    name: "Profesional",
    price: "$4,800.00",
    audience: "Para empresas con varias vacantes",
    description:
      "Busca y compara perfiles, y da seguimiento a tus candidatos.",
    icon: BadgeCheck,
    featured: true,
  },
  {
    name: "Corporativo",
    price: "$9,500.00",
    audience: "Para organizaciones de alto volumen",
    description:
      "Más capacidad para varios reclutadores y candidatos, con soporte prioritario.",
    icon: Users,
  },
];

export default function CompanyPlansPage() {
  return (
    <section className="company-plans-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">OPCIONES PARA TU EMPRESA</span>
          <h1>Planes de suscripción mensual</h1>
          <p>Conoce las opciones disponibles para tu equipo. Precios en pesos mexicanos (MXN).</p>
        </div>
      </div>
      <div className="subscription-grid">
        {plans.map((plan) => {
          const PlanIcon = plan.icon;
          return (
            <article
              className={`panel subscription-card${plan.featured ? " subscription-card-featured" : ""}`}
              key={plan.name}
            >
              <div className="subscription-card-heading">
                <span className="subscription-icon"><PlanIcon size={20} /></span>
                <span>{plan.audience}</span>
              </div>
              <h2>Plan {plan.name}</h2>
              <p className="subscription-price">
                {plan.price}
                <span> MXN / mes</span>
              </p>
              <p className="subscription-description">{plan.description}</p>
              <p className="subscription-information">
                Información de plan; no se realiza ningún cobro desde esta pantalla.
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
