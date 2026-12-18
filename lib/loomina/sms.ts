/**
 * Envoi de SMS par Twilio (API REST, sans dépendance).
 *
 * Expéditeur : `LOOMINA_SMS_FROM`. En France, un numéro fixe (01…) ne peut
 * pas envoyer de SMS ; un expéditeur alphanumérique (« Loomina ») le peut,
 * mais on ne peut pas lui répondre. Par défaut : « Loomina ».
 */

import type { Profile } from './db';
import { SITE } from '../../config/site';
import { magicLink } from './magic-link';
import { isMutedRecipient } from './muted';

const DASHBOARD = `${SITE.url.replace(/^https?:\/\//, '').replace(/^www\./, '')}/dashboard`;

/**
 * Chaque « loomina.eu/dashboard » d'un SMS devient un lien de connexion directe
 * pour le numéro qui le reçoit (lib/loomina/magic-link.ts, demande de Solal du
 * 20/11/2026) : un toucher ouvre son espace, sans code.
 */
export function personalizeSms(to: string, body: string): string {
    if (!body.includes(DASHBOARD)) return body;
    const link = magicLink(to);
    return body.replace(new RegExp(`(?:https?://)?(?:www\\.)?${DASHBOARD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w/])`, 'g'), link);
}

/**
 * `team: true` pour les alertes à l'équipe : elles partent même vers un compte
 * « sans messages » (lib/loomina/muted.ts), car c'est le numéro d'alerte de Solal.
 */
export async function sendSms(to: string, body: string, opts: { team?: boolean } = {}): Promise<boolean> {
    if (!opts.team && (await isMutedRecipient(to))) {
        console.log('[sms] compte sans messages : SMS non envoyé');
        return false;
    }
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.LOOMINA_SMS_FROM?.trim() || 'Loomina';
    if (!sid || !token) {
        console.warn('[sms] TWILIO_ACCOUNT_SID ou TWILIO_AUTH_TOKEN manquante : SMS non envoyé');
        return false;
    }
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
            Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ To: to, From: from, Body: personalizeSms(to, body).slice(0, 600) }),
    });
    if (!res.ok) {
        console.warn(`[sms] refusé par Twilio (${res.status}) : ${(await res.text().catch(() => '')).slice(0, 200)}`);
        return false;
    }
    return true;
}

/** Le texte du SMS « chapitre prêt », au tutoiement ou au vouvoiement. */
export function chapterReadyText(profile: Pick<Profile, 'first_name' | 'politeness_preference'>, title: string): string {
    const tu = profile.politeness_preference === 'tu';
    const name = profile.first_name?.trim();
    const hello = name ? `Bonjour ${name}` : 'Bonjour';
    const host = SITE.url.replace(/^https?:\/\//, '');
    return tu
        ? `${hello}, le récit de ton appel, « ${title} », est prêt. Tu peux le lire sur ${host}/dashboard. À bientôt, Loomina`
        : `${hello}, le récit de votre appel, « ${title} », est prêt. Vous pouvez le lire sur ${host}/dashboard. À bientôt, Loomina`;
}

/**
 * Prévient le narrateur qu'un chapitre l'attend. Désactivable dans les
 * réglages (`project_metadata.sms_chapter === false`). Ne lève jamais :
 * un SMS manqué ne doit pas faire échouer le traitement d'un appel.
 */
export async function notifyChapterReady(params: {
    profile: Profile;
    projectMetadata: Record<string, unknown> | null;
    title: string;
}): Promise<void> {
    try {
        if (params.projectMetadata?.sms_chapter === false) return;
        const to = params.profile.phone_number;
        if (!to) return;
        const sent = await sendSms(to, chapterReadyText(params.profile, params.title));
        if (sent) console.info('[sms] récit prêt : SMS envoyé');
    } catch (err) {
        console.warn('[sms] échec :', err instanceof Error ? err.message : String(err));
    }
}
