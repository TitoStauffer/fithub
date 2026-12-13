import { Linking, Platform } from 'react-native';

/**
 * Estado da conexão com o app de saúde do aparelho (DEV-0321):
 * - `connected`: o FitHub tem permissão para ler;
 * - `notConnected`: a permissão ainda não foi pedida (ou o aparelho não diz se foi negada);
 * - `denied`: a pessoa recusou o pedido; só os ajustes do aparelho mudam isso;
 * - `unavailable`: o aparelho não tem o app de saúde, ou o app roda sem os módulos nativos (Expo Go, Jest).
 */
export type HealthConnection = 'connected' | 'notConnected' | 'denied' | 'unavailable';

/**
 * A única porta do app para o módulo nativo de saúde: a tela fala com esta interface, e o teste a simula. Só leitura,
 * nunca escrita no app de saúde (FR-66).
 */
export interface HealthPlatform {
    /** O nome do app de saúde que a pessoa conhece: "Apple Saúde" ou "Health Connect". */
    readonly name: string;
    /**
     * Se o app de saúde conta que a leitura foi recusada. O Health Connect conta; o HealthKit não (privacidade da Apple),
     * e ali `connected` só quer dizer que o pedido já foi respondido.
     */
    readonly reportsDenial: boolean;
    /** O estado atual, sem pedir nada. Nunca rejeita: qualquer falha do módulo vira `unavailable`. */
    status(): Promise<HealthConnection>;
    /** Pede a permissão de leitura e devolve o estado depois da resposta da pessoa. */
    requestPermission(): Promise<Exclude<HealthConnection, 'notConnected'>>;
    /** Abre os ajustes onde a pessoa libera ou tira a permissão. */
    openSettings(): Promise<void>;
}

/**
 * As métricas do E15 (PRD FR-66, ADR-019 item 3), em leitura: passos, distância, calorias ativas, sono, atividades e a
 * frequência cardíaca, com a de repouso. O `app.json` declara as mesmas permissões (teste da configuração do app).
 */
export const HEALTH_CONNECT_READ_RECORDS = [
    'Steps',
    'Distance',
    'ActiveCaloriesBurned',
    'SleepSession',
    'ExerciseSession',
    'HeartRate',
    'RestingHeartRate',
] as const;

/** Os mesmos tipos no HealthKit, só em leitura (`toRead`), sem `toShare`. */
export const HEALTHKIT_READ_TYPES = [
    'HKQuantityTypeIdentifierStepCount',
    'HKQuantityTypeIdentifierDistanceWalkingRunning',
    'HKQuantityTypeIdentifierActiveEnergyBurned',
    'HKCategoryTypeIdentifierSleepAnalysis',
    'HKWorkoutTypeIdentifier',
    'HKQuantityTypeIdentifierHeartRate',
    'HKQuantityTypeIdentifierRestingHeartRate',
] as const;

// Os módulos nativos são carregados só na hora do uso, por `require` dentro de uma função assíncrona: no Expo Go e no Jest
// eles não existem, o carregamento falha como promessa rejeitada, e a tela mostra "indisponível no aparelho" em vez de
// quebrar o app. (O `import()` dinâmico não serve: o Jest do projeto não o suporta.)

/** Apple Saúde (HealthKit), pelo `@kingstinct/react-native-healthkit`. */
export function appleHealthPlatform(
    openAppSettings: () => Promise<void> = () => Linking.openSettings(),
): HealthPlatform {
    const load = async (): Promise<typeof import('@kingstinct/react-native-healthkit')> =>
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- carregado só no uso (comentário acima)
        require('@kingstinct/react-native-healthkit');
    const read = { toRead: HEALTHKIT_READ_TYPES };
    // O HealthKit não conta se a leitura foi negada (privacidade da Apple): depois do pedido, ele só diz que não precisa
    // pedir de novo. Por isso, no iPhone, a tela mostra conectado depois do pedido e oferece os ajustes para mudar.
    const current = async (): Promise<HealthConnection> => {
        const healthKit = await load();
        if (!healthKit.isHealthDataAvailable()) return 'unavailable';
        const request = await healthKit.getRequestStatusForAuthorization(read);
        return request === healthKit.AuthorizationRequestStatus.unnecessary ? 'connected' : 'notConnected';
    };
    return {
        name: 'Apple Saúde',
        reportsDenial: false,
        status: () => current().catch(() => 'unavailable' as const),
        requestPermission: async () => {
            if ((await current()) === 'unavailable') return 'unavailable';
            await (await load()).requestAuthorization(read);
            return (await current()) === 'connected' ? 'connected' : 'denied';
        },
        openSettings: openAppSettings,
    };
}

/** Health Connect, pelo `react-native-health-connect`. */
export function healthConnectPlatform(): HealthPlatform {
    const load = async (): Promise<typeof import('react-native-health-connect')> =>
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- carregado só no uso (comentário acima)
        require('react-native-health-connect');
    const permissions = HEALTH_CONNECT_READ_RECORDS.map((recordType) => ({
        accessType: 'read' as const,
        recordType,
    }));
    const anyReadGranted = (granted: readonly { accessType: string; recordType?: string }[]) =>
        granted.some(
            (permission) =>
                permission.accessType === 'read' &&
                (HEALTH_CONNECT_READ_RECORDS as readonly string[]).includes(permission.recordType ?? ''),
        );
    // Sem o Health Connect instalado, ou numa versão que pede atualização, o aparelho não tem o que ler.
    const ready = async () => {
        const healthConnect = await load();
        const sdk = await healthConnect.getSdkStatus();
        if (sdk !== healthConnect.SdkAvailabilityStatus.SDK_AVAILABLE) return undefined;
        return (await healthConnect.initialize()) ? healthConnect : undefined;
    };
    return {
        name: 'Health Connect',
        reportsDenial: true,
        status: async () => {
            try {
                const healthConnect = await ready();
                if (!healthConnect) return 'unavailable';
                return anyReadGranted(await healthConnect.getGrantedPermissions())
                    ? 'connected'
                    : 'notConnected';
            } catch {
                return 'unavailable';
            }
        },
        requestPermission: async () => {
            const healthConnect = await ready();
            if (healthConnect === undefined) return 'unavailable';
            // Depois de duas recusas, o Android nem mostra o pedido e devolve a lista vazia: fica negado.
            return anyReadGranted(await healthConnect.requestPermission(permissions))
                ? 'connected'
                : 'denied';
        },
        openSettings: async () => (await load()).openHealthConnectSettings(),
    };
}

/** Plataforma sem app de saúde (web): sempre indisponível. */
const unavailablePlatform: HealthPlatform = {
    name: 'app de saúde',
    reportsDenial: true,
    status: async () => 'unavailable',
    requestPermission: async () => 'unavailable',
    openSettings: () => Linking.openSettings(),
};

/** O app de saúde do aparelho em que o app roda. */
export function nativeHealthPlatform(os: string = Platform.OS): HealthPlatform {
    if (os === 'ios') return appleHealthPlatform();
    if (os === 'android') return healthConnectPlatform();
    return unavailablePlatform;
}
