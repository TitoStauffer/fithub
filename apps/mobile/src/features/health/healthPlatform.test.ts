import {
    appleHealthPlatform,
    healthConnectPlatform,
    HEALTH_CONNECT_READ_RECORDS,
    HEALTHKIT_READ_TYPES,
} from './healthPlatform';

// Os módulos nativos simulados: a camada traduz as respostas deles nos estados da tela (DEV-0321).
const mockHealthConnect = {
    SdkAvailabilityStatus: {
        SDK_UNAVAILABLE: 1,
        SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2,
        SDK_AVAILABLE: 3,
    },
    getSdkStatus: jest.fn(),
    initialize: jest.fn(),
    getGrantedPermissions: jest.fn(),
    requestPermission: jest.fn(),
    openHealthConnectSettings: jest.fn(),
};
jest.mock('react-native-health-connect', () => mockHealthConnect);

const mockHealthKit = {
    AuthorizationRequestStatus: { unknown: 0, shouldRequest: 1, unnecessary: 2 },
    isHealthDataAvailable: jest.fn(),
    getRequestStatusForAuthorization: jest.fn(),
    requestAuthorization: jest.fn(),
};
jest.mock('@kingstinct/react-native-healthkit', () => mockHealthKit);

const READ = (recordType: string) => ({ accessType: 'read', recordType });

describe('Health Connect', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockHealthConnect.getSdkStatus.mockResolvedValue(3);
        mockHealthConnect.initialize.mockResolvedValue(true);
        mockHealthConnect.getGrantedPermissions.mockResolvedValue([]);
        mockHealthConnect.requestPermission.mockResolvedValue([]);
    });

    it('sem leitura liberada, está não conectado; com uma leitura das métricas, conectado', async () => {
        const platform = healthConnectPlatform();
        await expect(platform.status()).resolves.toBe('notConnected');

        mockHealthConnect.getGrantedPermissions.mockResolvedValue([READ('HeartRate')]);
        await expect(platform.status()).resolves.toBe('connected');
    });

    it('uma permissão de escrita, ou de outra métrica, não conta como conectado', async () => {
        mockHealthConnect.getGrantedPermissions.mockResolvedValue([
            { accessType: 'write', recordType: 'Steps' },
            READ('Weight'),
        ]);

        await expect(healthConnectPlatform().status()).resolves.toBe('notConnected');
    });

    it.each([1, 2])(
        'sem o Health Connect pronto (estado %i do SDK), está indisponível e não pede nada',
        async (sdk) => {
            mockHealthConnect.getSdkStatus.mockResolvedValue(sdk);
            const platform = healthConnectPlatform();

            await expect(platform.status()).resolves.toBe('unavailable');
            await expect(platform.requestPermission()).resolves.toBe('unavailable');
            expect(mockHealthConnect.requestPermission).not.toHaveBeenCalled();
        },
    );

    it('se o Health Connect não inicia, está indisponível e não pede nada', async () => {
        mockHealthConnect.initialize.mockResolvedValue(false);
        const platform = healthConnectPlatform();

        await expect(platform.status()).resolves.toBe('unavailable');
        await expect(platform.requestPermission()).resolves.toBe('unavailable');
        expect(mockHealthConnect.requestPermission).not.toHaveBeenCalled();
    });

    it('uma falha do módulo na leitura do estado vira indisponível', async () => {
        mockHealthConnect.getGrantedPermissions.mockRejectedValue(new Error('SecurityException'));

        await expect(healthConnectPlatform().status()).resolves.toBe('unavailable');
    });

    it('pede só a leitura de cada métrica do E15', async () => {
        await healthConnectPlatform().requestPermission();

        expect(mockHealthConnect.requestPermission).toHaveBeenCalledWith(
            HEALTH_CONNECT_READ_RECORDS.map((recordType) => READ(recordType)),
        );
    });

    it('a resposta ao pedido sem nenhuma leitura é negado; com alguma, conectado', async () => {
        const platform = healthConnectPlatform();
        await expect(platform.requestPermission()).resolves.toBe('denied');

        mockHealthConnect.requestPermission.mockResolvedValue([READ('Steps')]);
        await expect(platform.requestPermission()).resolves.toBe('connected');
    });

    it('os ajustes abrem o Health Connect', async () => {
        await healthConnectPlatform().openSettings();

        expect(mockHealthConnect.openHealthConnectSettings).toHaveBeenCalledTimes(1);
    });
});

describe('Apple Saúde', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockHealthKit.isHealthDataAvailable.mockReturnValue(true);
        mockHealthKit.getRequestStatusForAuthorization.mockResolvedValue(1);
        mockHealthKit.requestAuthorization.mockResolvedValue(true);
    });

    it('antes do pedido, está não conectado; depois dele, conectado', async () => {
        const platform = appleHealthPlatform();
        await expect(platform.status()).resolves.toBe('notConnected');

        mockHealthKit.getRequestStatusForAuthorization.mockResolvedValue(2);
        await expect(platform.status()).resolves.toBe('connected');
    });

    it('sem o HealthKit no aparelho, está indisponível e não pede nada', async () => {
        mockHealthKit.isHealthDataAvailable.mockReturnValue(false);
        const platform = appleHealthPlatform();

        await expect(platform.status()).resolves.toBe('unavailable');
        await expect(platform.requestPermission()).resolves.toBe('unavailable');
        expect(mockHealthKit.requestAuthorization).not.toHaveBeenCalled();
    });

    it('uma falha do módulo na leitura do estado vira indisponível', async () => {
        mockHealthKit.getRequestStatusForAuthorization.mockRejectedValue(new Error('nitro'));

        await expect(appleHealthPlatform().status()).resolves.toBe('unavailable');
    });

    it('pede só a leitura (sem escrita) e, respondido o pedido, fica conectado', async () => {
        mockHealthKit.requestAuthorization.mockImplementation(async () => {
            mockHealthKit.getRequestStatusForAuthorization.mockResolvedValue(2);
            return true;
        });

        await expect(appleHealthPlatform().requestPermission()).resolves.toBe('connected');
        expect(mockHealthKit.requestAuthorization).toHaveBeenCalledWith({ toRead: HEALTHKIT_READ_TYPES });
    });

    it('se o pedido não foi respondido, fica negado', async () => {
        await expect(appleHealthPlatform().requestPermission()).resolves.toBe('denied');
    });

    it('não conta a recusa: a tela não afirma permissão no iPhone', () => {
        expect(appleHealthPlatform().reportsDenial).toBe(false);
        expect(healthConnectPlatform().reportsDenial).toBe(true);
    });

    it('os ajustes abrem os do app', async () => {
        const openAppSettings = jest.fn(async () => undefined);

        await appleHealthPlatform(openAppSettings).openSettings();

        expect(openAppSettings).toHaveBeenCalledTimes(1);
    });
});
