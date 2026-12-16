import Link from "next/link";
import { Section, SectionHead } from "@/components/ui/Section";
import Accordion from "@/components/ui/Accordion";
import WhatYouGet from "@/components/home/WhatYouGet";
import Compare from "@/components/home/Compare";
import ChristmasOffer from "@/components/home/ChristmasOffer";
import Closing from "@/components/Closing";
import { OFFER, GUARANTEE } from "@/config/offer";

const FAQ = [
  {
    q: "Combien de temps ça prend ?",
    a: `En général ${OFFER.delay} entre le premier appel et le livre validé, à votre rythme : certains avancent vite, d’autres prennent leur temps. Ensuite, ${OFFER.printDelay} pour l’impression et l’acheminement.`,
  },
  {
    q: "Puis-je modifier le texte ?",
    a: "Oui, autant de fois que vous le souhaitez. Vous relisez le récit de chaque appel dans votre espace auteur : vous corrigez un passage vous-même, ou vous dites à Loomina, au prochain appel, ce qu’il faut changer.",
  },
  {
    q: "Puis-je l’offrir ?",
    a: "Oui. À la commande, choisissez « C’est pour offrir » et indiquez le prénom et le numéro de la personne qui racontera. C’est elle qui appellera Loomina, depuis ce numéro, quand elle le souhaite.",
  },
  {
    q: "Y a-t-il une garantie ?",
    a: `Oui. ${GUARANTEE} Vous disposez aussi du droit de rétractation légal de ${OFFER.withdrawalDays} jours.`,
  },
];

export default function OffrePage() {
  return (
    <>
      {/* Haut de page : l'offre de Noël (Solal, 16/12/2026 : la carte « Votre livre, tout compris » est retirée). */}
      <ChristmasOffer top />

      <WhatYouGet
        showDetailLink={false}
        photo="mains"
        title="Ce que comprend la formule"
        features={[
          { icon: "phone", title: "Autant d’appels qu’il vous faut", text: "Les entretiens par téléphone, quand vous voulez." },
          { icon: "pen", title: "Le récit de chaque appel", text: "Écrit dans vos mots, à relire et corriger." },
          { icon: "check", title: "Relu par notre équipe", text: "Votre livre est relu, et vos photos placées, avant l’impression." },
          { icon: "book", title: "Le livre imprimé, livré chez vous", text: `${OFFER.format}, avec sa version ${OFFER.digital}.` },
        ]}
      />

      <Compare />

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
          <SectionHead
            title="Avant de commander"
            text={
              <>
                Les autres réponses sont dans les{" "}
                <Link href="/faq" className="link">
                  questions fréquentes
                </Link>
                .
              </>
            }
          />
          <Accordion items={FAQ} />
        </div>
      </Section>

      <Closing title={`Pas encore sûr ? Essayez ${OFFER.demoMinutes} minutes`} />
    </>
  );
}
