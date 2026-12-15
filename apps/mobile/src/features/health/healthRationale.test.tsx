import { act, render, screen, userEvent } from '@testing-library/react-native';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { privacyPolicyUrl, privacyPolicyUrlFrom } from '../../lib/privacyPolicy';
import { HEALTH_RATIONALE_URL, isHealthRationaleUrl, useHealthRationaleLink } from './healthRationale';
import { HealthRationaleScreen } from './HealthRationaleScreen';

const POLICY = 'https://fithub.exemplo.com.br/privacidade/';

describe('tela da justificativa do Health Connect (DEV-0351)', () => {
    it('mostra o resumo do uso dos dados de saúde, como no roteiro das lojas', async () => {
        await render(<HealthRationaleScreen onClose={jest.fn()} policyUrl={POLICY} />);

        expect(screen.getByRole('header', { name: 'Seus dados de saúde no FitHub' })).toBeOnTheScreen();
        // O que é lido, item por item, só leitura e só com o app aberto.
        for (const item of [
            'Passos',
            'Distância',
            'Calorias ativas',
            'Sono, com a duração e as fases',
            'Atividades, com o tipo e a duração',
            'Frequência cardíaca, com a de repouso',
        ]) {
            expect(screen.getByText(`• ${item}`)).toBeOnTheScreen();
        }
        expect(screen.getByText(/só para leitura e com o app aberto/)).toBeOnTheScreen();
        expect(
            screen.getByText(/nunca escreve no Health Connect, não lê em segundo plano/),
        ).toBeOnTheScreen();
        // Quem vê.
        expect(screen.getByText(/só vê se você aceitar, um\s+profissional de cada vez/)).toBeOnTheScreen();
        expect(screen.getByText(/A nutricionista vê só passos, calorias\s+ativas e sono/)).toBeOnTheScreen();
        // Guarda, exclusão e o que nunca acontece.
        expect(screen.getByText(/no Brasil, por 13 meses/)).toBeOnTheScreen();
        expect(screen.getByText(/exclui a conta, no\s+próprio app, eles são apagados/)).toBeOnTheScreen();
        expect(
            screen.getByText(/nunca usa seus dados de saúde em publicidade, não os vende/),
        ).toBeOnTheScreen();
    });

    it('o link abre a política de privacidade publicada', async () => {
        const openUrl = jest.fn(() => Promise.resolve());
        await render(<HealthRationaleScreen onClose={jest.fn()} policyUrl={POLICY} openUrl={openUrl} />);

        await userEvent.press(screen.getByRole('button', { name: 'Ler a política de privacidade' }));

        expect(openUrl).toHaveBeenCalledWith(POLICY);
        expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    });

    it('se a política não abre, avisa e deixa tentar de novo', async () => {
        const openUrl = jest.fn((): Promise<unknown> => Promise.reject(new Error('sem navegador')));
        await render(<HealthRationaleScreen onClose={jest.fn()} policyUrl={POLICY} openUrl={openUrl} />);

        await userEvent.press(screen.getByRole('button', { name: 'Ler a política de privacidade' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            /Não deu para abrir a política de privacidade/,
        );
        openUrl.mockImplementationOnce(() => Promise.resolve());
        await userEvent.press(screen.getByRole('button', { name: 'Ler a política de privacidade' }));
        expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    });

    it('sem a política configurada, mostra o resumo sem o link', async () => {
        await render(<HealthRationaleScreen onClose={jest.fn()} policyUrl={undefined} />);

        expect(screen.getByText('• Passos')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Ler a política de privacidade' })).not.toBeOnTheScreen();
    });

    it('"Voltar ao FitHub" fecha a tela', async () => {
        const onClose = jest.fn();
        await render(<HealthRationaleScreen onClose={onClose} policyUrl={POLICY} />);

        await userEvent.press(screen.getByRole('button', { name: 'Voltar ao FitHub' }));

        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

describe('endereço da política de privacidade (DEV-0351)', () => {
    it('só vale um endereço https', () => {
        expect(privacyPolicyUrlFrom(POLICY)).toBe(POLICY);
        expect(privacyPolicyUrlFrom(`  ${POLICY} `)).toBe(POLICY);
        expect(privacyPolicyUrlFrom('http://fithub.exemplo.com.br/privacidade/')).toBeUndefined();
        expect(privacyPolicyUrlFrom('javascript:alert(1)')).toBeUndefined();
        expect(privacyPolicyUrlFrom('https://')).toBeUndefined();
        expect(privacyPolicyUrlFrom('')).toBeUndefined();
        expect(privacyPolicyUrlFrom(undefined)).toBeUndefined();
    });

    describe('a configuração do app', () => {
        const original = process.env.EXPO_PUBLIC_FITHUB_PRIVACY_POLICY_URL;
        afterEach(() => {
            if (original === undefined) delete process.env.EXPO_PUBLIC_FITHUB_PRIVACY_POLICY_URL;
            else process.env.EXPO_PUBLIC_FITHUB_PRIVACY_POLICY_URL = original;
        });

        it('lê EXPO_PUBLIC_FITHUB_PRIVACY_POLICY_URL, e a tela mostra o link dela', async () => {
            process.env.EXPO_PUBLIC_FITHUB_PRIVACY_POLICY_URL = POLICY;
            expect(privacyPolicyUrl()).toBe(POLICY);

            const openUrl = jest.fn(() => Promise.resolve());
            await render(<HealthRationaleScreen onClose={jest.fn()} openUrl={openUrl} />);
            await userEvent.press(screen.getByRole('button', { name: 'Ler a política de privacidade' }));
            expect(openUrl).toHaveBeenCalledWith(POLICY);
        });
    });
});

describe('link da justificativa (DEV-0351)', () => {
    it('reconhece só o link da justificativa, com ou sem parâmetros', () => {
        expect(isHealthRationaleUrl(HEALTH_RATIONALE_URL)).toBe(true);
        expect(isHealthRationaleUrl(`${HEALTH_RATIONALE_URL}?origem=android`)).toBe(true);
        expect(isHealthRationaleUrl(`${HEALTH_RATIONALE_URL}#topo`)).toBe(true);
        expect(isHealthRationaleUrl(`${HEALTH_RATIONALE_URL}/mais`)).toBe(false);
        expect(isHealthRationaleUrl('fithub://convite/token-do-convite-1234567890')).toBe(false);
        expect(isHealthRationaleUrl(null)).toBe(false);
        expect(isHealthRationaleUrl(undefined)).toBe(false);
    });
});

// Aprendizado configuracao-nativa-confere-o-que-o-teste-simula: os testes acima simulam o link; estes conferem que o
// build Android leva as entradas da justificativa a uma activity que abre esse mesmo link.
describe('plugin da justificativa no Android (DEV-0351)', () => {
    type Node = { $: Record<string, string>; [child: string]: unknown };
    type IntentFilter = { action?: Node[]; category?: Node[]; data?: Node[] };
    type Activity = Node & { 'intent-filter'?: IntentFilter[] };
    type Manifest = {
        manifest: {
            $: Record<string, string>;
            application: (Node & { activity?: Activity[]; 'activity-alias'?: Activity[] })[];
        };
    };
    type Mod<T> = (config: object) => Promise<{ modResults: T }>;
    type Plugin = ((config: object) => {
        mods: { android: { manifest: Mod<Manifest>; dangerous: Mod<unknown> } };
    }) & { RATIONALE_URL: string; RATIONALE_ACTIVITY: string };

    const plugin = jest.requireActual<Plugin>('../../../plugins/withHealthConnectRationale');
    const RATIONALE_ACTION = 'androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE';

    /** O manifesto que o template do Expo gera: a MainActivity com o link do app. */
    function baseManifest(): Manifest {
        return {
            manifest: {
                $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
                application: [
                    {
                        $: { 'android:name': '.MainApplication' },
                        activity: [
                            {
                                $: { 'android:name': '.MainActivity', 'android:launchMode': 'singleTask' },
                                'intent-filter': [
                                    {
                                        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
                                        data: [{ $: { 'android:scheme': 'fithub' } }],
                                    },
                                ],
                            },
                        ],
                    },
                ],
            },
        };
    }

    // O plugin do pacote roda junto, pela cadeia de verdade do Expo: ele põe as entradas na MainActivity, e o nosso as
    // move.
    async function manifestAfterPlugins(manifest: Manifest = baseManifest()) {
        const config = plugin({ name: 'FitHub', slug: 'fithub' });
        const result = await config.mods.android.manifest({
            ...config,
            modResults: manifest,
            modRequest: { platform: 'android', modName: 'manifest', projectRoot: '.', introspect: true },
        });
        const application = result.modResults.manifest.application[0];
        const find = (list: Activity[] | undefined, name: string) =>
            list?.find((item) => item.$['android:name'] === name);
        return {
            main: find(application?.activity, '.MainActivity'),
            rationale: find(application?.activity, `.${plugin.RATIONALE_ACTIVITY}`),
            alias: find(application?.['activity-alias'], 'ViewPermissionUsageActivity'),
            activities: application?.activity ?? [],
        };
    }

    const actions = (activity: Activity | undefined) =>
        (activity?.['intent-filter'] ?? []).flatMap((filter) =>
            (filter.action ?? []).map((action) => action.$['android:name']),
        );

    it('o link que a activity abre é o que o app trata', () => {
        expect(plugin.RATIONALE_URL).toBe(HEALTH_RATIONALE_URL);
    });

    it('até o Android 13: a ação de justificativa sai da MainActivity e vai para a activity do link', async () => {
        const { main, rationale } = await manifestAfterPlugins();

        expect(actions(main)).toEqual(['android.intent.action.VIEW']);
        expect(actions(rationale)).toEqual([RATIONALE_ACTION]);
        expect(rationale?.$['android:exported']).toBe('true');
    });

    it('a partir do Android 14: o alias protegido pela permissão do sistema aponta para a activity do link', async () => {
        const { alias } = await manifestAfterPlugins();

        expect(alias?.$['android:targetActivity']).toBe(`.${plugin.RATIONALE_ACTIVITY}`);
        expect(alias?.$['android:permission']).toBe('android.permission.START_VIEW_PERMISSION_USAGE');
        expect(actions(alias)).toEqual(['android.intent.action.VIEW_PERMISSION_USAGE']);
        expect(alias?.['intent-filter']?.[0]?.category?.[0]?.$['android:name']).toBe(
            'android.intent.category.HEALTH_PERMISSIONS',
        );
    });

    it('aplicado de novo sobre o próprio resultado, não duplica nada', async () => {
        const first = await manifestAfterPlugins();
        const again = await manifestAfterPlugins({
            manifest: {
                $: {},
                application: [{ $: { 'android:name': '.MainApplication' }, activity: first.activities }],
            },
        });

        expect(
            again.activities.filter((item) => item.$['android:name'] === `.${plugin.RATIONALE_ACTIVITY}`),
        ).toHaveLength(1);
        expect(actions(again.main)).toEqual(['android.intent.action.VIEW']);
    });

    it('gera a activity no pacote da MainActivity, que reabre o app no link da justificativa e se fecha', async () => {
        const projectRoot = mkdtempSync(join(tmpdir(), 'fithub-rationale-'));
        try {
            const javaDir = join(
                projectRoot,
                'android',
                'app',
                'src',
                'main',
                'java',
                'com',
                'exemplo',
                'fithub',
            );
            mkdirSync(javaDir, { recursive: true });
            writeFileSync(
                join(javaDir, 'MainActivity.kt'),
                'package com.exemplo.fithub\n\nclass MainActivity\n',
            );
            const config = plugin({ name: 'FitHub', slug: 'fithub' });

            await config.mods.android.dangerous({
                ...config,
                modResults: {},
                modRequest: {
                    platform: 'android',
                    modName: 'dangerous',
                    projectRoot,
                    platformProjectRoot: join(projectRoot, 'android'),
                    introspect: false,
                },
            });

            const source = readFileSync(join(javaDir, `${plugin.RATIONALE_ACTIVITY}.kt`), 'utf8');
            expect(source).toMatch(/^package com\.exemplo\.fithub$/m);
            expect(source).toContain(`class ${plugin.RATIONALE_ACTIVITY} : Activity()`);
            expect(source).toContain(
                `startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("${HEALTH_RATIONALE_URL}"), this, MainActivity::class.java))`,
            );
            expect(source).toContain('finish()');
        } finally {
            rmSync(projectRoot, { recursive: true, force: true });
        }
    });
});

// O link que abriu o app e a volta ao app estão nos testes do App.test.tsx, com a tela inteira.
describe('justificativa com o app aberto (DEV-0351)', () => {
    it('o link que chega depois abre a tela', async () => {
        const handlers: ((event: { url: string }) => void)[] = [];
        const links = {
            getInitialURL: () => Promise.resolve(null),
            addEventListener: (_type: 'url', handler: (event: { url: string }) => void) => {
                handlers.push(handler);
                return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
            },
        };
        function Probe() {
            const [open] = useHealthRationaleLink(links);
            return open ? <HealthRationaleScreen onClose={jest.fn()} policyUrl={POLICY} /> : null;
        }
        await render(<Probe />);
        expect(screen.queryByText('• Passos')).not.toBeOnTheScreen();

        await act(() => handlers.forEach((handler) => handler({ url: HEALTH_RATIONALE_URL })));

        expect(screen.getByText('• Passos')).toBeOnTheScreen();
    });
});
