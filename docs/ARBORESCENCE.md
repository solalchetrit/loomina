# Arborescence de Loomina — 1er décembre 2026

État au jour du lancement (version de Noël en ligne, site sur #253, serveur vocal sur #252).
Remplace « Loomina_Architecture_Cible.md » (juillet 2026), qui décrit encore Make et Vapi : les deux sont sortis du circuit.

## 1. Les services

| Brique | Où | Rôle |
|---|---|---|
| Site + API | Vercel, projet « loomina », loomina.eu | Pages, commande, espaces auteur et famille, admin, écriture des récits et du livre |
| Serveur vocal | Render, « loomina-voice » (Francfort), branche serveur-vocal-sans-vapi | Les appels : Twilio ConversationRelay, voix ElevenLabs, écoute Deepgram, conversation gpt-4.1. Lance aussi les rendez-vous (chaque minute) et le rattrapage (toutes les 5 min) |
| Base | Supabase loomina-v2 | 19 tables, accès par le serveur seulement (RLS fermé) |
| Paiement | Stripe (compte Loomina, live) | Carte et Klarna intégrés au site, webhook « completed » + « expired » |
| Téléphone et SMS | Twilio, 01 59 16 93 57 | Appels entrants et sortants, codes de connexion, SMS |
| E-mails | contact@loomina.eu (o2switch) | Tous les e-mails clients et les récaps de l’équipe |
| Écriture | OpenAI (Directeur + Écrivain sur gpt-5.5) | Récit de chaque appel, mémoire, livre |
| Code | GitHub solalchetrit/loomina | main = site en ligne (déploiement automatique) |

## 2. Le site (app/)

**Pages publiques** : / (accueil), /offre, /experience, /faq, /about, /contact, /order (commande), /bienvenue (après paiement), /carte-cadeau, /blog et /blog/[article], pages guides (/biographe-familial, /cadeau-grands-parents, /ecrire-ses-memoires), /cgv, /legal, /privacy, /desinscription.

**Liens envoyés par SMS ou e-mail** : /recit/[jeton] (récit de la démo), /photos/[jeton] (photos des proches), /verifier/[jeton] (relecture des noms, nouveau le 1/12).

**Espaces** : /dashboard = connexion par SMS, puis espace auteur ou espace famille selon le numéro.
Numéros de test sans code : 06 12 34 56 78 (auteur), 07 12 34 56 78 (famille).

**Admin** (/admin, mot de passe) : Aujourd’hui, Suivi client, Clients (fiche, livre, écoute des appels), Livres, Mails, Démos, Codes promo, Parcours (La carte), Structure, Les IA, Audience, Coûts, Argent, Technique.

## 3. Les API (app/api/)

- **Commande** : checkout (crée la session Stripe), webhook/stripe (crée l’auteur, envoie les messages, relance les paniers), bienvenue.
- **Connexion** : auth/verify (code SMS), auth/logout.
- **Espace auteur** : user/* (aperçu, livre, PDF, plan, chapitres et corrections, photos, questions, proches, adresse, exemplaires, réglages).
- **Espace famille** : famille/* (aperçu, questions, exemplaires, réglages).
- **Tâches** : jobs/process (file des appels à traiter, démos, relecture des noms), jobs/book (livre étape par étape), jobs/ecoute. Lancées par le serveur vocal toutes les 5 min, et par Vercel une fois par jour à 3 h.
- **Admin** : admin/* (fiche client, remboursement, relance, espace, codes, prompts, récap…).
- **Divers** : contact, recit/[jeton], photos/[jeton], verifier/[jeton], desinscription. vapi/webhook est l’ancienne entrée, encore là, plus utilisée par les appels.

## 4. Le cœur (lib/loomina/)

- **Appel → récit** : pipeline, events (file et nouveaux essais), director (mémoire), writer (récit), corrections, verification (relecture des noms), spellings.
- **Livre** : book, book-plan, book-edition (livre écrit à la fin de chaque étape de Mémo), book-review (fidélité), book-pdf et book-print (PDF lecture et imprimeur), recit-pdf.
- **Appels** : assistant et voice-prompt (ce que dit Loomina, prix compris), phases, phase-plan, suggestion-phase, schedule et reminder (rendez-vous), call-length.
- **Démo** : demo, demo-story, demo-limit (une démo par numéro).
- **Clients** : author, giver et family-setup (cadeau, espace famille), photos et photo-invite, extra-copies, shipping, fulfillment, abandoned-cart, notify (e-mails), sms, magic-link, optout.
- **Sécurité** : session, secret, rate-limit, test-author, test-family, test-flag.
- **Mémo** : memo, weave.

Réglages dans config/ : offer.ts (prix 289 €, offre 199 € jusqu’au 24/12, interrupteur NOEL_LIVE), costs.ts, legal.ts, site.ts.
L’admin a son propre dossier lib/admin/ ; « La carte » est dans lib/admin/map.ts.

## 5. Le serveur vocal (voice/src/)

server (entrée Twilio /twilio/voice et WebSocket /relay), session (la conversation, fin d’appel quand l’auteur veut arrêter), speech, twiml, plan, report (envoie l’appel au site), scheduler (rendez-vous et rattrapage), config et env.

## 6. Ce qui dépend de quoi

1. Un client paie → Stripe prévient /api/webhook/stripe → profil + projet en base → SMS et e-mail de bienvenue.
2. L’auteur appelle (ou Loomina l’appelle au rendez-vous) → Render mène l’appel → fin d’appel envoyée au site → récit écrit → livre mis à jour à la fin de l’étape → SMS de relecture des noms si besoin.
3. Un inconnu appelle → démo de 5 minutes → récit par SMS + PDF par e-mail.

## 7. À redéployer plus tard

- 25/12 : site ET serveur vocal, pour repasser à 289 € (le serveur vocal lit le prix à son démarrage).
