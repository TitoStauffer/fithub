/**
 * A política de privacidade publicada (DEV-0351), que a justificativa do Health Connect mostra. Ela fica na landing
 * (`/privacidade/`), e o endereço vem de `EXPO_PUBLIC_FITHUB_PRIVACY_POLICY_URL` porque o domínio ainda não existe.
 *
 * Só vale um endereço `https://`: sem ele, a tela mostra o resumo do uso dos dados sem o link.
 */
export function privacyPolicyUrlFrom(configured: string | undefined): string | undefined {
    const url = configured?.trim();
    return url && /^https:\/\/[^\s/]+/.test(url) ? url : undefined;
}

/** O endereço da política neste app. Lido a cada chamada, como as variáveis `EXPO_PUBLIC_*` do Expo. */
export function privacyPolicyUrl(): string | undefined {
    return privacyPolicyUrlFrom(process.env.EXPO_PUBLIC_FITHUB_PRIVACY_POLICY_URL);
}
