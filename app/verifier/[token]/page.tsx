import type { Metadata } from "next";
import Button from "@/components/ui/Button";
import { db } from "@/lib/loomina/db";
import { openVerifications, readVerification, type CheckItem } from "@/lib/loomina/verification";
import VerifierForm from "./VerifierForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Loomina a besoin de vous",
  robots: { index: false, follow: false },
};

/**
 * La page du SMS « Loomina a besoin de toi » (demande de Solal, 01/12/2026) :
 * les noms de ses derniers appels dont la transcription doute, à valider
 * ou corriger en un toucher. Toutes les vérifications en attente du livre
 * sont montrées ensemble.
 */
export default async function VerifierPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await readVerification(token);
  const open = row ? await openVerifications(row.project_id) : [];
  const items: CheckItem[] = open.flatMap((v) => (Array.isArray(v.items) ? v.items : []));

  let tu = false;
  let firstName: string | null = null;
  if (row) {
    const { data: project } = await db().from("projects").select("user_id").eq("id", row.project_id).maybeSingle();
    const { data: profile } = project ? await db().from("profiles").select("first_name, politeness_preference").eq("id", project.user_id).maybeSingle() : { data: null };
    tu = profile?.politeness_preference === "tu";
    firstName = (profile?.first_name as string | null)?.trim() || null;
  }

  return (
    <section className="page-top section-b w-full px-5 sm:px-6">
      <div className="rise mx-auto w-full max-w-[720px]">
        {!row ? (
          <>
            <h1 className="t-display">Ce lien ne fonctionne pas</h1>
            <p className="t-lead mt-6">Il est peut-être incomplet. Vous pouvez retrouver cette demande dans votre espace.</p>
            <div className="mt-10">
              <Button href="/dashboard" size="lg">Mon espace</Button>
            </div>
          </>
        ) : !items.length ? (
          <>
            <h1 className="t-display">C’est fait, merci</h1>
            <p className="t-lead mt-6">{tu ? "Tes réponses sont enregistrées. Ton livre est corrigé dans les minutes qui viennent." : "Vos réponses sont enregistrées. Votre livre est corrigé dans les minutes qui viennent."}</p>
            <div className="mt-10">
              <Button href="/dashboard" size="lg">{tu ? "Mon espace" : "Mon espace"}</Button>
            </div>
          </>
        ) : (
          <>
            <h1 className="t-display">{tu ? "Loomina a besoin de toi" : "Loomina a besoin de vous"}</h1>
            <p className="t-lead mt-6">
              {firstName ? `${firstName}, au` : "Au"} téléphone, certains noms sont difficiles à bien entendre.{" "}
              {tu ? "Dis-moi si je les ai bien écrits : ton livre sera corrigé tout seul." : "Dites-moi si je les ai bien écrits : votre livre sera corrigé tout seul."}
            </p>
            <VerifierForm token={token} items={items} tu={tu} />
          </>
        )}
      </div>
    </section>
  );
}
