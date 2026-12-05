/**
 * Les comptes « sans messages » (demande de Solal, 5/12/2026).
 *
 * Solal teste Loomina avec son propre numéro, mais il n'est pas auteur : il
 * ne veut recevoir ni les SMS ni les e-mails d'auteur (rappel avant appel,
 * récit prêt, étape prête, Mémo a grandi, corrections, relances…).
 *
 * Un compte est muet quand l'un de ses projets porte
 * `project_metadata.sans_messages === true`. Le réglage se met en base, à la
 * main. Tout SMS ou e-mail vers le numéro ou l'adresse de ce compte est alors
 * retenu par sendSms / sendEmail, sauf les alertes à l'équipe
 * (`team: true`), qui partent au même numéro et que Solal veut garder.
 *
 * Il peut toujours appeler Loomina lui-même : seul l'envoi est coupé.
 */

import { db, phoneVariants } from './db';

const TTL_MS = 60_000;
let cache: { at: number; phones: Set<string>; emails: Set<string> } | null = null;

async function load(): Promise<{ phones: Set<string>; emails: Set<string> }> {
    if (cache && Date.now() - cache.at < TTL_MS) return cache;
    const phones = new Set<string>();
    const emails = new Set<string>();
    const { data: projects, error } = await db().from('projects').select('user_id').eq('project_metadata->>sans_messages', 'true');
    if (error) throw new Error(error.message);
    const ids = [...new Set((projects ?? []).map((p) => p.user_id as string).filter(Boolean))];
    if (ids.length) {
        const { data: profiles, error: e2 } = await db().from('profiles').select('phone_number, email').in('id', ids);
        if (e2) throw new Error(e2.message);
        for (const p of profiles ?? []) {
            for (const v of phoneVariants((p.phone_number as string | null) ?? '')) phones.add(v);
            const email = (p.email as string | null)?.trim().toLowerCase();
            if (email) emails.add(email);
        }
    }
    cache = { at: Date.now(), phones, emails };
    return cache;
}

/** Vrai si ce numéro ou cette adresse appartient à un compte « sans messages ». En cas d'erreur de lecture : faux (on n'empêche pas un vrai client de recevoir son message). */
export async function isMutedRecipient(to: string): Promise<boolean> {
    const value = (to ?? '').trim();
    if (!value) return false;
    try {
        const { phones, emails } = await load();
        if (value.includes('@')) return emails.has(value.toLowerCase());
        return phoneVariants(value).some((v) => phones.has(v));
    } catch (err) {
        console.warn('[muet] lecture impossible :', err instanceof Error ? err.message : String(err));
        return false;
    }
}
