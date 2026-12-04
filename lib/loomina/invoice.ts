import type Stripe from 'stripe';
import { SELLER } from '@/config/legal';

/**
 * La facture Stripe de chaque paiement (Solal, 4/12/2026 : « chaque client qui
 * fait un achat Stripe reçoit sa facture Stripe »).
 *
 * Sans `invoice_creation`, une session Checkout en mode « payment » ne crée
 * aucune facture : le client n'a au mieux qu'un reçu. Avec, Stripe crée une
 * facture payée et, si « Paiements réussis » est coché dans Paramètres >
 * E-mails clients, l'envoie au client avec le PDF de la facture et du reçu.
 *
 * Les mentions obligatoires d'une facture d'EI en franchise de TVA (vendeur,
 * SIRET, adresse, « TVA non applicable, art. 293 B du CGI ») viennent de
 * config/legal.ts, comme les mentions légales du site.
 */
export function invoiceCreation(kind: 'livre' | 'exemplaires'): Stripe.Checkout.SessionCreateParams.InvoiceCreation {
    return {
        enabled: true,
        invoice_data: {
            description: kind === 'livre' ? 'Votre livre Loomina. Merci pour votre commande.' : 'Exemplaires en plus de votre livre Loomina. Merci.',
            footer: [
                `${SELLER.brand}, marque de ${SELLER.name}, ${SELLER.form}.`,
                `SIRET ${SELLER.siret}. ${SELLER.address}. ${SELLER.email}`,
                `${SELLER.vat}.`,
            ].join('\n'),
            custom_fields: [
                { name: 'SIRET', value: SELLER.siret },
                { name: 'TVA', value: 'Non applicable, art. 293 B du CGI' },
            ],
            metadata: { kind },
        },
    };
}
