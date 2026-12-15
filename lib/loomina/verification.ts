/**
 * La relecture des noms après chaque appel (demande de Solal, 01/12/2026).
 *
 * Aux appels de Patricia, la transcription a écorché des noms que le récit a
 * gardés : « Mendis » pour Mandy's (la boîte de Tel-Aviv), « le Trimp » pour
 * le Tramp à Londres, « Saint-John's Oued » pour St John's Wood, et un fiancé
 * tantôt Jenny, tantôt Dany. Solal : « il faut une relecture automatique de
 * cette relecture. Tu regardes les hésitations et les choses que tu ne sais
 * pas du tout, et il faut envoyer un SMS au user : Loomina a besoin de toi. »
 *
 * Le circuit :
 *  1. Quand le récit d'un appel est écrit (et que l'écoute de l'appel est
 *     finie, ou trop longue), l'IA relit le récit, le transcript et la
 *     réécoute, et garde au plus six noms, lieux ou dates douteux : avec la
 *     bonne orthographe qu'elle propose quand elle en est sûre, ou plusieurs
 *     choix quand elle hésite (Jenny, Johnny ou Dany ?).
 *  2. Entre 9 h et 20 h, heure de Paris, l'auteur reçoit un SMS avec un lien
 *     vers /verifier/<jeton> ; la même demande s'affiche dans son espace.
 *  3. Ses réponses corrigent les récits concernés et le livre (par les
 *     remarques d'auteur, sans le prévenir pour chacune) et la mémoire des
 *     appels suivants.
 *
 * Tout passe par /api/jobs/process (toutes les 5 minutes). Rien ne lève.
 */

import { randomBytes } from 'node:crypto';
import OpenAI from 'openai';
import { db } from './db';
import type { Profile, Project } from './db';
import { normalizeContext, renderContext } from './context';
import { queueCorrection } from './corrections';
import { sendSms } from './sms';
import { isTestMeta } from './test-flag';
import { tokenUsage } from './usage';
import { tokensCostUsd } from '../admin/costs';
import { SITE } from '../../config/site';

export const VERIFY_MODEL = process.env.LOOMINA_VERIFY_MODEL?.trim() || 'gpt-5.5';
/** Au plus tant de questions : au-delà, la personne décroche. */
const MAX_ITEMS = 6;
/** Les appels plus anciens ne sont plus relus. */
const LOOKBACK_DAYS = 3;
/** On n'attend pas l'écoute de l'appel plus longtemps. */
const REVIEW_WAIT_MS = 20 * 60_000;

export interface CheckItem {
    id: string;
    /** Le mot tel qu'il est écrit dans le récit, à remplacer. */
    entendu: string;
    /** La bonne orthographe probable, ou null si on ne sait pas. */
    proposition: string | null;
    /** Plusieurs possibilités quand la transcription hésite. */
    choix: string[];
    /** La question, au tutoiement ou au vouvoiement. */
    question: string;
    /** La phrase du récit où il apparaît, pour situer. */
    extrait: string;
    reponse?: string | null;
    statut?: 'ok' | 'corrige' | 'inconnu' | null;
}

export interface VerificationRow {
    id: string;
    project_id: string;
    interview_id: string;
    status: 'ready' | 'sent' | 'answered' | 'none' | 'failed';
    token: string;
    items: CheckItem[];
    sent_at: string | null;
    answered_at: string | null;
    created_at: string;
}

function openai(): OpenAI {
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new Error('OPENAI_API_KEY manquante');
    return new OpenAI({ apiKey: key });
}

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const SYSTEM = `Tu es le relecteur de Loomina, un biographe au téléphone. Une voix d'IA a appelé une personne âgée qui raconte sa vie ; la transcription automatique écorche souvent les noms propres. Un récit a été écrit à partir de l'appel.

Ton travail : repérer dans LE RÉCIT les noms propres (personnes, lieux, villes, quartiers, établissements, boîtes de nuit, entreprises, écoles), les dates et les nombres dont l'orthographe ou la valeur est DOUTEUSE, pour les faire vérifier par la personne elle-même.

Un nom est douteux quand :
- il ne ressemble à aucun nom réel connu alors qu'un nom réel très proche colle au contexte (« Saint-John's Oued » à Londres = St John's Wood ; « Mendis » à Tel-Aviv, liée à Mandy Rice-Davies = Mandy's) : mets ce nom réel dans "proposition" ;
- la transcription l'a écrit de plusieurs façons dans l'appel (« Jenny », « Dany », « Ganie ») : mets les possibilités les plus probables dans "choix", sans "proposition" si tu ne peux pas trancher ;
- la réécoute de l'appel (plus fiable sur les noms) dit autre chose que le direct ;
- il est rare et n'a jamais été épelé ni confirmé.

Ne garde PAS : un nom épelé lettre par lettre dans l'appel, un nom déjà dans la MÉMOIRE sous la même forme et confirmé, un nom déjà corrigé par l'auteur (CORRECTIONS DE L'AUTEUR), un nom courant bien écrit (Paris, Londres, Israël), un détail sans importance pour le livre. Ne pose jamais de question sur un sujet sensible.
Au plus ${MAX_ITEMS} éléments, les plus importants pour le livre d'abord. S'il n'y a aucun doute, renvoie une liste vide : c'est souvent le cas.

Réponds en JSON :
{ "items": [ {
  "entendu": "le mot ou groupe de mots EXACTEMENT tel qu'il est écrit dans le récit (il sera remplacé tel quel)",
  "proposition": "la bonne orthographe probable, ou null",
  "choix": ["2 à 4 possibilités si tu hésites, sinon []"],
  "question": "une question courte et simple pour la personne, au {{politesse}}, qui dit pourquoi on demande. Loomina en parle à la troisième personne, jamais « je » (« Pour la boîte de nuit de Tel-Aviv, Loomina a noté « Mendis ». Était-ce plutôt « Mandy's » ? »)",
  "extrait": "la phrase du récit où il apparaît, raccourcie à 20 mots au plus"
} ] }`;

/** Demande à l'IA les noms douteux d'un appel. */
async function findDoubts(params: {
    name: string;
    tu: boolean;
    story: string;
    transcript: string;
    reecoute: string | null;
    mishearings: Array<{ entendu?: string; dit?: string }>;
    memory: string;
    corrections: string[];
}): Promise<{ items: CheckItem[]; costUsd: number }> {
    const user = [
        `# PERSONNE\n${params.name}, à qui on dit « ${params.tu ? 'tu' : 'vous'} ».`,
        `# RÉCIT ÉCRIT APRÈS L'APPEL\n${params.story.slice(0, 24000)}`,
        `# TRANSCRIPT DU DIRECT\n${params.transcript.slice(0, 30000)}`,
        params.reecoute ? `# RÉÉCOUTE (voix de la personne seule, plus fiable sur les noms)\n${params.reecoute.slice(0, 20000)}` : '# RÉÉCOUTE : pas disponible',
        params.mishearings.length
            ? `# MAL-ENTENDUS DÉJÀ RELEVÉS\n${params.mishearings.map((m) => `- entendu « ${m.entendu ?? ''} », dit « ${m.dit ?? ''} »`).join('\n')}`
            : '',
        `# MÉMOIRE DES APPELS\n${params.memory.slice(0, 8000)}`,
        `# CORRECTIONS DE L'AUTEUR\n${params.corrections.length ? params.corrections.join('\n') : 'Aucune'}`,
    ]
        .filter(Boolean)
        .join('\n\n');
    const reasoning = VERIFY_MODEL.startsWith('gpt-5');
    const completion = await openai().chat.completions.create({
        model: VERIFY_MODEL,
        ...(reasoning ? { reasoning_effort: 'low' as const } : {}),
        response_format: { type: 'json_object' },
        messages: [
            { role: 'system', content: SYSTEM.replace('{{politesse}}', params.tu ? 'tutoiement' : 'vouvoiement') },
            { role: 'user', content: user },
        ],
    });
    const usage = tokenUsage(VERIFY_MODEL, completion.usage);
    const raw = completion.choices[0]?.message?.content;
    if (!raw) throw new Error('relecture : réponse vide');
    const parsed = JSON.parse(raw) as { items?: unknown };
    const items: CheckItem[] = [];
    for (const entry of Array.isArray(parsed.items) ? parsed.items : []) {
        const e = (entry ?? {}) as Record<string, unknown>;
        const entendu = str(e.entendu, 120);
        const question = str(e.question, 300);
        // Seul un mot vraiment écrit dans le récit peut être remplacé.
        if (!entendu || !question || !params.story.toLowerCase().includes(entendu.toLowerCase())) continue;
        const proposition = str(e.proposition, 120) || null;
        const choix = (Array.isArray(e.choix) ? e.choix : [])
            .map((c) => str(c, 120))
            .filter((c, i, a) => c && a.indexOf(c) === i)
            .slice(0, 4);
        if (proposition && proposition.toLowerCase() === entendu.toLowerCase() && !choix.length) continue;
        items.push({ id: randomBytes(4).toString('hex'), entendu, proposition, choix, question, extrait: str(e.extrait, 240) });
        if (items.length >= MAX_ITEMS) break;
    }
    return { items, costUsd: usage ? tokensCostUsd(usage) : 0 };
}

/** Prépare la relecture d'un appel. Écrit une ligne `verifications` (même vide). */
export async function prepareVerification(interviewId: string): Promise<'ready' | 'none' | 'wait' | 'failed'> {
    const { data: interview } = await db().from('interviews').select('id, project_id, transcript, created_at').eq('id', interviewId).maybeSingle();
    if (!interview?.project_id) return 'failed';
    const { data: chapters } = await db()
        .from('chapters')
        .select('content_markdown')
        .eq('latest_interview_id', interviewId)
        .neq('status', 'archived');
    const story = (chapters ?? []).map((c) => String(c.content_markdown ?? '')).join('\n\n').trim();
    if (!story) return 'wait';

    const { data: review } = await db().from('call_reviews').select('status, report, created_at').eq('interview_id', interviewId).maybeSingle();
    const age = Date.now() - new Date(String(interview.created_at)).getTime();
    if (review?.status === 'running' && age < REVIEW_WAIT_MS) return 'wait';
    if (!review && age < REVIEW_WAIT_MS && process.env.LOOMINA_AUTO_ECOUTE !== 'off') return 'wait';
    const report = (review?.status === 'done' ? review.report : null) as { reecoute?: string; mal_entendus?: Array<{ entendu?: string; dit?: string }> } | null;

    const { data: project } = await db().from('projects').select('*').eq('id', interview.project_id).maybeSingle();
    if (!project) return 'failed';
    const { data: profile } = await db().from('profiles').select('*').eq('id', (project as Project).user_id).maybeSingle();
    if (!profile) return 'failed';
    const p = profile as Profile;
    const context = normalizeContext((project as Project).context);
    const token = randomBytes(18).toString('base64url');

    try {
        const { items, costUsd } = await findDoubts({
            name: p.first_name?.trim() || 'la personne',
            tu: p.politeness_preference === 'tu',
            story,
            transcript: String(interview.transcript ?? ''),
            reecoute: report?.reecoute ?? null,
            mishearings: Array.isArray(report?.mal_entendus) ? report.mal_entendus : [],
            memory: renderContext(context),
            corrections: context.author_corrections ?? [],
        });
        const status = items.length ? 'ready' : 'none';
        const { error } = await db()
            .from('verifications')
            .upsert({ project_id: interview.project_id, interview_id: interviewId, status, token, items, cost_usd: costUsd, error: null, updated_at: new Date().toISOString() }, { onConflict: 'interview_id' });
        if (error) throw new Error(error.message);
        console.info(`[relecture] ${interviewId} : ${items.length} nom(s) à vérifier, ${costUsd.toFixed(3)} $`);
        return status;
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[relecture] ${interviewId} : ${message}`);
        await db()
            .from('verifications')
            .upsert({ project_id: interview.project_id, interview_id: interviewId, status: 'failed', token, error: message.slice(0, 500), updated_at: new Date().toISOString() }, { onConflict: 'interview_id' });
        return 'failed';
    }
}

/** L'adresse de la page de relecture. */
export function verificationUrl(token: string): string {
    return `${SITE.url.replace(/\/$/, '')}/verifier/${token}`;
}

/** Le SMS « Loomina a besoin de toi ». */
export function verificationSms(profile: Pick<Profile, 'first_name' | 'politeness_preference'>, count: number, token: string): string {
    const tu = profile.politeness_preference === 'tu';
    const name = profile.first_name?.trim();
    const hello = name ? `Bonjour ${name}` : 'Bonjour';
    const link = verificationUrl(token).replace(/^https?:\/\/(www\.)?/, '');
    const what = count > 1 ? `${count} noms` : 'un nom';
    return tu
        ? `${hello}, Loomina a besoin de toi : il a un doute sur ${what} de ton dernier appel. Une minute pour vérifier : ${link}`
        : `${hello}, Loomina a besoin de vous : il a un doute sur ${what} de votre dernier appel. Une minute pour vérifier : ${link}`;
}

/** Entre 9 h et 20 h, heure de Paris : on n'envoie pas de SMS la nuit. */
function daytimeInParis(now = new Date()): boolean {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(now));
    return hour >= 9 && hour < 20;
}

/**
 * Le passage toutes les 5 minutes : prépare la relecture des appels récents,
 * puis envoie les SMS en attente pendant la journée. Ne lève jamais.
 */
export async function sweepVerifications(limit = 2): Promise<{ prepared: number; sent: number }> {
    const out = { prepared: 0, sent: 0 };
    try {
        const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString();
        const { data: recent, error } = await db()
            .from('interviews')
            .select('id')
            .eq('processing_status', 'processed')
            .gte('created_at', since)
            .order('created_at', { ascending: true })
            .limit(40);
        if (error) throw new Error(error.message);
        const ids = (recent ?? []).map((r) => String(r.id));
        if (ids.length) {
            const { data: done, error: doneErr } = await db().from('verifications').select('interview_id').in('interview_id', ids);
            // Table absente (migration pas encore passée) : on ne fait rien.
            if (doneErr) throw new Error(doneErr.message);
            const known = new Set((done ?? []).map((d) => String(d.interview_id)));
            for (const id of ids.filter((i) => !known.has(i))) {
                if (out.prepared >= limit) break;
                const res = await prepareVerification(id);
                if (res !== 'wait') out.prepared += 1;
            }
        }

        if (!daytimeInParis()) return out;
        const { data: ready } = await db().from('verifications').select('id, project_id, items, token, created_at').eq('status', 'ready').order('created_at', { ascending: true }).limit(20);
        // Un seul SMS par livre et par passage : plusieurs appels le même jour
        // (Patricia, 01/12/2026 : trois appels en une heure) ne font qu'un SMS,
        // et la page du lien montre toutes les vérifications en attente du livre.
        const byProject = new Map<string, Array<{ id: string; items: CheckItem[]; token: string }>>();
        for (const row of ready ?? []) {
            const list = byProject.get(String(row.project_id)) ?? [];
            list.push({ id: String(row.id), items: (row.items ?? []) as CheckItem[], token: String(row.token) });
            byProject.set(String(row.project_id), list);
        }
        for (const [projectId, rows] of byProject) {
            const { data: project } = await db().from('projects').select('user_id, project_metadata').eq('id', projectId).maybeSingle();
            const { data: profile } = project ? await db().from('profiles').select('*').eq('id', project.user_id).maybeSingle() : { data: null };
            const phone = (profile as Profile | null)?.phone_number;
            const count = rows.reduce((n, r) => n + r.items.length, 0);
            let sent = false;
            if (profile && phone && !isTestMeta(project?.project_metadata as Record<string, unknown> | null)) {
                sent = await sendSms(phone, verificationSms(profile as Profile, count, rows[rows.length - 1].token));
            }
            await db()
                .from('verifications')
                .update({ status: 'sent', sent_at: sent ? new Date().toISOString() : null, error: sent ? null : 'SMS non envoyé (client de test, pas de numéro ou refus de Twilio) : la demande reste dans l’espace auteur', updated_at: new Date().toISOString() })
                .in('id', rows.map((r) => r.id));
            if (sent) out.sent += 1;
        }
    } catch (err) {
        console.error('[relecture] passage impossible :', err instanceof Error ? err.message : String(err));
    }
    return out;
}

/** La relecture d'un jeton, ou null. */
export async function readVerification(token: string): Promise<VerificationRow | null> {
    if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
    const { data } = await db().from('verifications').select('*').eq('token', token).maybeSingle();
    return (data as VerificationRow | null) ?? null;
}

/** Les relectures qui attendent une réponse de l'auteur (pour son espace). */
export async function openVerifications(projectId: string): Promise<VerificationRow[]> {
    const { data, error } = await db()
        .from('verifications')
        .select('*')
        .eq('project_id', projectId)
        .in('status', ['ready', 'sent'])
        .order('created_at', { ascending: false })
        .limit(5);
    if (error) return [];
    return (data ?? []) as VerificationRow[];
}

/**
 * Les formes sous lesquelles un nom mal entendu peut se trouver dans les
 * récits : le nom entier, et chacun de ses mots propres (4 lettres ou plus)
 * que la correction change. « Jenny Blum » → « Jamie Blum » : Jenny Blum, Jenny.
 */
export function nameVariants(from: string, to: string): string[] {
    const kept = new Set(to.toLowerCase().split(/[\s'’-]+/));
    const words = from
        .split(/[\s,]+/)
        .map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))
        .filter((w) => w.length >= 4 && /^\p{Lu}/u.test(w) && !kept.has(w.toLowerCase()));
    return [...new Set([from, ...words])];
}

/** Échappe un texte pour le remplacer à l'intérieur d'une chaîne JSON. */
function jsonInner(text: string): string {
    return JSON.stringify(text).slice(1, -1);
}

/** Une réponse de l'auteur sur un nom. */
export interface CheckAnswer {
    id: string;
    statut: 'ok' | 'corrige' | 'inconnu';
    reponse?: string | null;
}

/**
 * Enregistre les réponses de l'auteur et corrige ce qui doit l'être :
 * les récits qui contiennent le mot (par les remarques d'auteur, appliquées
 * par l'IA quelques minutes plus tard, sans message pour chacune), et la
 * mémoire des appels suivants tout de suite.
 *
 * `token` est celui du lien ; les réponses peuvent porter sur toutes les
 * vérifications en attente du même livre (la page les montre ensemble).
 */
export async function answerVerification(token: string, answers: CheckAnswer[]): Promise<{ ok: true; fixed: number } | { ok: false; message: string }> {
    const main = await readVerification(token);
    if (!main) return { ok: false, message: 'Ce lien ne fonctionne pas.' };
    const open = await openVerifications(main.project_id);
    const rows = open.length ? open : [];
    if (!rows.length) return { ok: false, message: 'Ces réponses sont déjà enregistrées. Merci.' };

    const byId = new Map(answers.map((a) => [a.id, a]));
    const fixes: Array<{ from: string; to: string }> = [];
    const updates: Array<{ id: string; items: CheckItem[] }> = [];
    for (const row of rows) {
        const items = row.items.map((item) => {
            const a = byId.get(item.id);
            if (!a || !['ok', 'corrige', 'inconnu'].includes(a.statut)) return item;
            const reponse = typeof a.reponse === 'string' ? a.reponse.trim().slice(0, 120) : null;
            return { ...item, statut: a.statut, reponse: a.statut === 'corrige' ? reponse : null };
        });
        // Ce qu'il faut remplacer : la réponse choisie ou tapée.
        for (const item of items) {
            const to = item.statut === 'corrige' ? item.reponse : null;
            if (to && to.toLowerCase() !== item.entendu.toLowerCase() && !fixes.some((f) => f.from === item.entendu)) fixes.push({ from: item.entendu, to });
        }
        updates.push({ id: row.id, items });
    }

    const { data: chapters } = await db()
        .from('chapters')
        .select('chapter_number, content_markdown')
        .eq('project_id', main.project_id)
        .neq('status', 'archived');
    for (const fix of fixes) {
        // Le même nom est souvent écrit autrement dans les récits des autres appels
        // (Patricia, 15/12/2026 : « Jenny Blum » corrigé en « Jamie Blum », mais deux
        // récits plus anciens disaient « Jenny » et « Jenny Blôme », restés faux).
        const variants = nameVariants(fix.from, fix.to);
        const text = `Erreur d'écoute confirmée par l'auteur : « ${fix.from} » s'écrit en réalité « ${fix.to} ». Remplace-le partout où il apparaît, y compris quand le même nom est écrit autrement pour la même personne ou la même chose (${variants.map((v) => `« ${v} »`).join(', ')}, une graphie voisine), sans rien changer d'autre.`;
        const touched = (chapters ?? []).filter((c) => {
            const content = String(c.content_markdown ?? '').toLowerCase();
            return variants.some((v) => content.includes(v.toLowerCase()));
        });
        for (const c of touched) await queueCorrection(main.project_id, Number(c.chapter_number), text, { quiet: true });
    }

    // La mémoire des appels suivants : le nom corrigé partout, et la correction notée.
    if (fixes.length) {
        const { data: project } = await db().from('projects').select('context, project_metadata').eq('id', main.project_id).single();
        let raw = JSON.stringify(project?.context ?? {});
        for (const fix of fixes) raw = raw.split(jsonInner(fix.from)).join(jsonInner(fix.to));
        const context = normalizeContext(JSON.parse(raw));
        const notes = fixes.map((f) => `Nom vérifié par l'auteur : « ${f.to} » (et non « ${f.from} »).`);
        const next = normalizeContext({ ...context, author_corrections: [...(context.author_corrections ?? []), ...notes] });
        // Les scènes racontées, les sujets et la prochaine question gardaient l'ancien nom,
        // et la voix le répétait à l'appel suivant.
        let meta = JSON.stringify(project?.project_metadata ?? {});
        for (const fix of fixes) meta = meta.split(jsonInner(fix.from)).join(jsonInner(fix.to));
        await db().from('projects').update({ context: next, project_metadata: JSON.parse(meta) }).eq('id', main.project_id);
    }

    const now = new Date().toISOString();
    for (const u of updates) {
        const { error } = await db().from('verifications').update({ items: u.items, status: 'answered', answered_at: now, updated_at: now }).eq('id', u.id);
        if (error) return { ok: false, message: 'Un problème nous a empêchés d’enregistrer vos réponses. Réessayez dans un instant.' };
    }
    return { ok: true, fixed: fixes.length };
}
