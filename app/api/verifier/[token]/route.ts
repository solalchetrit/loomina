import { NextRequest, NextResponse } from 'next/server';
import { answerVerification, type CheckAnswer } from '@/lib/loomina/verification';
import { allow, clientIp, TOO_MANY } from '@/lib/loomina/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Les réponses de l'auteur à « Loomina a besoin de toi » (page /verifier/[token]). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
    const { token } = await params;
    if (!(await allow(`verifier:${clientIp(request.headers)}`, 600, 20))) return NextResponse.json({ error: TOO_MANY }, { status: 429 });
    const body = (await request.json().catch(() => null)) as { answers?: unknown } | null;
    const answers: CheckAnswer[] = (Array.isArray(body?.answers) ? body.answers : [])
        .slice(0, 40)
        .map((a) => (a ?? {}) as Record<string, unknown>)
        .filter((a) => typeof a.id === 'string' && (a.statut === 'ok' || a.statut === 'corrige' || a.statut === 'inconnu'))
        .map((a) => ({ id: String(a.id), statut: a.statut as CheckAnswer['statut'], reponse: typeof a.reponse === 'string' ? a.reponse : null }));
    if (!answers.length) return NextResponse.json({ error: 'Aucune réponse.' }, { status: 400 });
    const res = await answerVerification(token, answers);
    if (!res.ok) return NextResponse.json({ error: res.message }, { status: 400 });
    return NextResponse.json({ ok: true, fixed: res.fixed });
}
