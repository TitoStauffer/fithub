import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';

import { tokenFromUrl } from './linksApi';

/** De onde chegam os links abertos pelo sistema (`fithub://convite/<token>`); injetável nos testes. */
export interface LinkSource {
    getInitialURL(): Promise<string | null | undefined>;
    addEventListener(type: 'url', handler: (event: { url: string }) => void): { remove(): void };
}

/**
 * O token do link de convite que chegou com ou sem sessão (DEV-0229): o link que abre o app, ou que chega com o app já
 * aberto na tela de entrada, não se perde até o aceite. `clear` esquece o token quando a área do cliente já o recebeu.
 */
export function usePendingInvitationToken(
    linkSource: LinkSource = Linking,
): [string | undefined, () => void] {
    const [token, setToken] = useState<string>();
    const clear = useCallback(() => setToken(undefined), []);

    useEffect(() => {
        let active = true;
        const open = (url: string | null | undefined) => {
            const found = tokenFromUrl(url);
            if (found && active) setToken(found);
        };
        void linkSource.getInitialURL().then(open, () => undefined);
        const subscription = linkSource.addEventListener('url', (event) => open(event.url));
        return () => {
            active = false;
            subscription.remove();
        };
    }, [linkSource]);

    return [token, clear];
}
