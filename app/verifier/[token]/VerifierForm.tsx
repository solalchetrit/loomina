"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import type { CheckItem } from "@/lib/loomina/verification";

type Answer = { statut: "ok" | "corrige" | "inconnu"; reponse?: string };

/** Une carte par nom : la proposition, les choix, « c'est bien écrit », « je ne sais pas », ou autre chose à taper. */
export default function VerifierForm({ token, items, tu }: { token: string; items: CheckItem[]; tu: boolean }) {
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [other, setOther] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (id: string, a: Answer) => setAnswers((prev) => ({ ...prev, [id]: a }));
  const answered = items.filter((i) => answers[i.id] && (answers[i.id].statut !== "corrige" || answers[i.id].reponse?.trim())).length;

  async function submit() {
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/verifier/${token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers: items.filter((i) => answers[i.id]).map((i) => ({ id: i.id, ...answers[i.id] })) }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Un problème est survenu.");
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Un problème est survenu.");
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div className="mt-10 rounded-[20px] bg-[var(--canvas)] px-6 py-6">
        <p className="text-[20px] font-extrabold">Merci, c’est noté.</p>
        <p className="mt-2 text-[17px] text-[var(--ink-2)]">
          {tu ? "Ton livre est corrigé dans les minutes qui viennent, et Loomina s’en souviendra aux prochains appels." : "Votre livre est corrigé dans les minutes qui viennent, et Loomina s’en souviendra aux prochains appels."}
        </p>
        <div className="mt-6">
          <Button href="/dashboard" size="lg">{tu ? "Lire mon livre" : "Lire mon livre"}</Button>
        </div>
      </div>
    );
  }

  const chip = (active: boolean) =>
    `press min-h-12 rounded-full border px-5 py-2.5 text-left text-[17px] font-bold transition-colors ${
      active ? "border-[var(--ink)] bg-[var(--ink)] text-white" : "border-[var(--line,#d9dce4)] bg-white text-[var(--ink)] hover:border-[var(--ink)]"
    }`;

  return (
    <div className="mt-6 space-y-5">
      {items.map((item, n) => {
        const a = answers[item.id];
        const options = [...(item.proposition ? [item.proposition] : []), ...item.choix.filter((c) => c !== item.proposition)].filter(
          (c) => c.toLowerCase() !== item.entendu.toLowerCase()
        );
        const typing = a?.statut === "corrige" && !options.includes(a.reponse ?? "");
        return (
          <fieldset key={item.id} className="rounded-[20px] border border-[var(--line,#d9dce4)] bg-white px-5 py-5 sm:px-6">
            <legend className="sr-only">Nom {n + 1}</legend>
            <p className="text-[18px] font-bold leading-snug">{item.question}</p>
            {item.extrait && <p className="mt-2 text-[16px] italic text-[var(--ink-3)]">« {item.extrait} »</p>}
            <div className="mt-4 flex flex-wrap gap-2.5">
              {options.map((o) => (
                <button key={o} type="button" className={chip(a?.statut === "corrige" && a.reponse === o)} onClick={() => set(item.id, { statut: "corrige", reponse: o })}>
                  {o}
                </button>
              ))}
              <button type="button" className={chip(a?.statut === "ok")} onClick={() => set(item.id, { statut: "ok" })}>
                {options.length ? `Non, c’est bien « ${item.entendu} »` : `Oui, c’est bien « ${item.entendu} »`}
              </button>
              <button type="button" className={chip(typing)} onClick={() => set(item.id, { statut: "corrige", reponse: other[item.id] ?? "" })}>
                Autre chose
              </button>
              <button type="button" className={chip(a?.statut === "inconnu")} onClick={() => set(item.id, { statut: "inconnu" })}>
                Je ne sais pas
              </button>
            </div>
            {typing && (
              <label className="mt-4 block">
                <span className="text-[16px] font-semibold text-[var(--ink-2)]">{tu ? "Comment ça s’écrit ?" : "Comment ça s’écrit ?"}</span>
                <input
                  autoFocus
                  value={other[item.id] ?? ""}
                  onChange={(e) => {
                    setOther((prev) => ({ ...prev, [item.id]: e.target.value }));
                    set(item.id, { statut: "corrige", reponse: e.target.value });
                  }}
                  className="mt-2 h-14 w-full rounded-[14px] border border-[var(--line,#d9dce4)] px-4 text-[18px]"
                  maxLength={120}
                />
              </label>
            )}
          </fieldset>
        );
      })}

      {error && (
        <p role="alert" className="rounded-[14px] bg-[#fbeae6] px-4 py-3 text-[16px] font-medium text-[var(--danger)]">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={!answered || sending}
        onClick={submit}
        className="press inline-flex h-14 items-center rounded-full bg-[var(--ink)] px-8 text-[17px] font-bold text-white disabled:opacity-40"
      >
        {sending ? "Envoi…" : answered < items.length ? `Envoyer (${answered} sur ${items.length})` : "Envoyer"}
      </button>
    </div>
  );
}
