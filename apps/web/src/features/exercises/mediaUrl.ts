import { config } from '@/lib/config';
import type { Exercise } from '@/lib/trainingApi';

/** Caminho do GIF do catálogo importado, servido no mesmo domínio da API (ADR-018, DEV-0207). */
const HOSTED_GIF = /^\/fithub-exercise-media\/[0-9a-f-]{36}\.gif$/;

/** O que a mídia precisa do exercício: serve o do catálogo e o escolhido na montagem da ficha. */
export type ExerciseMediaSource = Pick<Exercise, 'name' | 'mediaUrl' | 'muscleGroups' | 'attribution'>;

/** O endereço do GIF hospedado, na origem do training-service; link de fora (vídeo do personal) não é GIF. */
export function hostedGifUrl(
    mediaUrl: string | null | undefined,
    apiUrl: string = config.trainingApiUrl,
): string | undefined {
    if (!mediaUrl || !HOSTED_GIF.test(mediaUrl)) return undefined;
    return `${new URL(apiUrl).origin}${mediaUrl}`;
}

/** Link de vídeo ou imagem que o personal colou no exercício próprio: abre em outra aba, como antes (ADR-010). */
export function videoUrl(mediaUrl: string | null | undefined): string | undefined {
    return mediaUrl?.startsWith('https://') ? mediaUrl : undefined;
}
