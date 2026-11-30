import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchAccountHealth } from './accountHealth';
import { ServiceStatus } from './ServiceStatus';

function renderWithQuery(ui: ReactNode) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('ServiceStatus (DEV-0213)', () => {
    it('verificando ou com o FitHub no ar, não mostra nada', async () => {
        const check = vi.fn(() => Promise.resolve(true));
        const { container } = renderWithQuery(<ServiceStatus checkHealth={check} />);

        expect(container).toBeEmptyDOMElement();
        await waitFor(() => expect(check).toHaveBeenCalled());
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(container).toBeEmptyDOMElement();
    });

    it('com o FitHub fora do ar, avisa e tenta de novo pelo botão; de volta, o aviso some', async () => {
        const checkHealth = vi
            .fn<() => Promise<boolean>>()
            .mockRejectedValueOnce(new Error('rede'))
            .mockResolvedValueOnce(true);
        renderWithQuery(<ServiceStatus checkHealth={checkHealth} />);

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Não conseguimos falar com o FitHub agora. Confira a internet e tente de novo.',
        );
        await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

        await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
        expect(checkHealth).toHaveBeenCalledTimes(2);
    });

    it('o health que responde fora do ar também avisa', async () => {
        renderWithQuery(<ServiceStatus checkHealth={() => Promise.resolve(false)} />);
        expect(await screen.findByRole('alert')).toBeInTheDocument();
    });
});

describe('fetchAccountHealth', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('só considera disponível quando o health responde UP', async () => {
        const fetchMock = vi.fn<typeof fetch>();
        vi.stubGlobal('fetch', fetchMock);

        fetchMock.mockResolvedValueOnce(Response.json({ status: 'UP' }));
        await expect(fetchAccountHealth('http://api.test')).resolves.toBe(true);
        expect(fetchMock).toHaveBeenLastCalledWith('http://api.test/actuator/health');

        fetchMock.mockResolvedValueOnce(Response.json({ status: 'DOWN' }, { status: 503 }));
        await expect(fetchAccountHealth('http://api.test')).resolves.toBe(false);

        fetchMock.mockResolvedValueOnce(Response.json({ status: 'OUT_OF_SERVICE' }));
        await expect(fetchAccountHealth('http://api.test')).resolves.toBe(false);
    });
});
