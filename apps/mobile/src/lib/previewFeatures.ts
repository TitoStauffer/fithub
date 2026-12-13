/**
 * Áreas em construção (DEV-0339): aparecem só no desenvolvimento e no beta, nunca no build que vai para a revisão das
 * lojas (regra 2.1 da Apple, sobre função incompleta).
 *
 * `EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES` decide: `true` liga (o build do beta), `false` desliga (para ver no
 * desenvolvimento o app como vai para a loja). Sem ela, vale o modo: ligada no `pnpm --filter mobile start`, que roda
 * em desenvolvimento, e desligada no build de produção.
 */
export function previewFeaturesEnabled(dev: boolean, configured: string | undefined): boolean {
    if (configured === 'true') return true;
    if (configured === 'false') return false;
    return dev;
}

/** Se as áreas em construção aparecem neste app. Lida a cada chamada, como as variáveis `EXPO_PUBLIC_*` do Expo. */
export function showPreviewFeatures(): boolean {
    const dev = typeof __DEV__ !== 'undefined' && __DEV__;
    return previewFeaturesEnabled(dev, process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES);
}
