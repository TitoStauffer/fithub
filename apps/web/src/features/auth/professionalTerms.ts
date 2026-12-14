import type { Role } from './authClient';
import { useAuth } from './authContext';

/**
 * Como a web chama, para o profissional, quem ele acompanha (DEV-0356, decisão do Tito em 14/12/2026): o personal
 * vê "aluno", a nutricionista vê "paciente", e quem tem as duas profissões vê "alunos e pacientes" no texto comum.
 * Só o texto exibido muda: rota, API e eventos continuam `client`.
 *
 * Concordância (guia de identidade visual, "Voz"): o masculino genérico serve às duas palavras ("o aluno",
 * "o paciente", "nenhum paciente"), e o texto evita o pronome "ele" ou "ela" para quem é acompanhado.
 */
export interface ProfessionalTerms {
    /** "aluno", "paciente" ou "aluno ou paciente". */
    one: string;
    /** "alunos", "pacientes" ou "alunos e pacientes". */
    many: string;
    /** O singular com a primeira letra maiúscula, para título e início de frase. */
    One: string;
    /** O plural com a primeira letra maiúscula. */
    Many: string;
}

function capitalized(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

function terms(one: string, many: string): ProfessionalTerms {
    return { one, many, One: capitalized(one), Many: capitalized(many) };
}

/** Os termos pelos papéis do token. Sem profissão (a entrada pública), vale o texto comum às duas. */
export function professionalTerms(roles: readonly Role[]): ProfessionalTerms {
    const personal = roles.includes('personal');
    const nutritionist = roles.includes('nutritionist');
    if (personal && !nutritionist) return terms('aluno', 'alunos');
    if (nutritionist && !personal) return terms('paciente', 'pacientes');
    return terms('aluno ou paciente', 'alunos e pacientes');
}

/** Os termos do profissional logado. */
export function useProfessionalTerms(): ProfessionalTerms {
    const { user } = useAuth();
    return professionalTerms(user?.roles ?? []);
}
