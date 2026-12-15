import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';

import type { LinkSource } from '../links/invitationLink';

/**
 * O link que abre a justificativa do Health Connect (DEV-0351). No Android, quem o envia é a activity que o plugin
 * `plugins/withHealthConnectRationale.js` põe no lugar das entradas da justificativa (o mesmo `RATIONALE_URL` de lá).
 */
export const HEALTH_RATIONALE_URL = 'fithub://health-connect/rationale';

/** Se o link é o da justificativa, com ou sem parâmetros. */
export function isHealthRationaleUrl(url: string | null | undefined): boolean {
    return Boolean(url) && url?.split(/[?#]/)[0] === HEALTH_RATIONALE_URL;
}

/**
 * Se a justificativa do Health Connect está aberta: pelo link que abriu o app ou pelo que chegou com ele aberto, com ou
 * sem sessão. `close` volta ao app.
 */
export function useHealthRationaleLink(linkSource: LinkSource = Linking): [boolean, () => void] {
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);

    useEffect(() => {
        let active = true;
        const receive = (url: string | null | undefined) => {
            if (active && isHealthRationaleUrl(url)) setOpen(true);
        };
        void linkSource.getInitialURL().then(receive, () => undefined);
        const subscription = linkSource.addEventListener('url', (event) => receive(event.url));
        return () => {
            active = false;
            subscription.remove();
        };
    }, [linkSource]);

    return [open, close];
}
