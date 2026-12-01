-- Relecture des noms après chaque appel (demande de Solal, 01/12/2026, appels de Patricia).
--
-- Après un appel, l'IA relit le récit, le transcript et la réécoute, et garde
-- les noms, lieux et dates dont elle doute (« Mendis » pour Mandy's, « Saint-John's
-- Oued » pour St John's Wood, Jenny, Johnny ou Dany ?). L'auteur reçoit un SMS
-- « Loomina a besoin de toi » avec un lien vers une petite page où il valide ou
-- corrige. Ses réponses corrigent les récits, le livre et la mémoire des appels.
create table if not exists public.verifications (
    id uuid primary key default gen_random_uuid(),
    project_id uuid not null references public.projects(id) on delete cascade,
    interview_id uuid not null unique references public.interviews(id) on delete cascade,
    -- ready : questions prêtes, SMS pas encore parti ; sent : SMS parti ;
    -- answered : l'auteur a répondu ; none : rien à demander ; failed : erreur.
    status text not null default 'ready' check (status in ('ready', 'sent', 'answered', 'none', 'failed')),
    token text not null unique,
    items jsonb not null default '[]'::jsonb,
    cost_usd numeric,
    error text,
    sent_at timestamptz,
    answered_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index if not exists verifications_project_idx on public.verifications (project_id, created_at desc);
alter table public.verifications enable row level security;
comment on table public.verifications is 'Noms et lieux à faire valider par l’auteur après un appel (SMS « Loomina a besoin de toi »). Lu et écrit par le serveur seulement.';
