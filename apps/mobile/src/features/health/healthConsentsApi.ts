import {
    changeMyHealthConsent,
    fetchMyHealthConsents,
    fetchMyLinks,
    type ClientLink,
    type HealthConsent,
    type HealthConsentRequest,
    type HealthConsents,
} from '../../lib/api';
import type { ApiFetch } from '../../lib/apiFetch';

/** O que a tela "Quem vê seus dados de saúde" precisa das APIs (DEV-0337); injetável nos testes. */
export interface HealthConsentsApi {
    /** O termo vigente e o aceite de cada vínculo ativo, no health-service. */
    consents(): Promise<HealthConsents>;
    /** Os vínculos do client-service, de onde vêm o nome e o tipo do profissional. */
    links(): Promise<ClientLink[]>;
    change(professionalId: string, body: HealthConsentRequest): Promise<HealthConsent>;
}

export function healthConsentsApiFrom(apiFetch: ApiFetch): HealthConsentsApi {
    return {
        consents: () => fetchMyHealthConsents(apiFetch),
        links: () => fetchMyLinks(apiFetch),
        change: (professionalId, body) => changeMyHealthConsent(apiFetch, professionalId, body),
    };
}

export type ProfessionalType = NonNullable<HealthConsent['professionalType']>;

/** Uma linha da tela: o aceite do health com o nome e o tipo do profissional vindos do vínculo. */
export interface ConsentRow {
    linkId: string;
    professionalId?: string;
    /** Sem o nome quando a lista de vínculos não veio ou não tem o vínculo. */
    name?: string;
    type?: ProfessionalType;
    granted: boolean;
}

/**
 * Junta os aceites com os vínculos pelo `linkId` (o health não guarda o nome, ADR-019, item 7). Sem a lista de vínculos,
 * cada linha fica com o tipo que o health conhece.
 */
export function consentRows(consents: HealthConsent[], links: ClientLink[] | undefined): ConsentRow[] {
    const byId = new Map((links ?? []).map((link) => [link.id, link]));
    return consents.map((consent) => {
        const link = consent.linkId ? byId.get(consent.linkId) : undefined;
        return {
            linkId: consent.linkId ?? '',
            professionalId: consent.professionalId,
            name: link?.professionalName,
            type: link?.professionalType ?? consent.professionalType ?? undefined,
            granted: consent.granted ?? false,
        };
    });
}
