import { useEffect, useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import type { ClientProfile, MealPlanToday } from '../../lib/api';
import { accountApiFrom, type AccountApi } from '../account/accountApi';
import { dataExportApiFrom, type DataExportApi } from '../account/dataExport';
import { DeleteAccountScreen } from '../account/DeleteAccountScreen';
import { DownloadDataScreen, type ShareText } from '../account/DownloadDataScreen';
import { assessmentApiFrom, type AssessmentApi, type PhotoSource } from '../assessments/assessmentApi';
import { expoPhotoSource } from '../assessments/expoPhotoSource';
import { OnlineAssessmentScreen } from '../assessments/OnlineAssessmentScreen';
import { PhotoComparisonScreen } from '../assessments/PhotoComparisonScreen';
import { useSession } from '../auth/SessionProvider';
import { AcceptInvitationScreen } from '../links/AcceptInvitationScreen';
import { linksApiFrom, tokenFromUrl, type LinksApi } from '../links/linksApi';
import { LinksScreen } from '../links/LinksScreen';
import { MealLogScreen } from '../meals/MealLogScreen';
import { expoMealPhotoSource, type MealPhotoSource } from '../meals/mealPhotoSource';
import { TodayMealsScreen } from '../meals/TodayMealsScreen';
import { mealsApiFrom, type MealsApi } from '../meals/mealsApi';
import { MyProgressScreen } from '../progress/MyProgressScreen';
import { progressApiFrom, type ProgressApi } from '../progress/progressApi';
import { HistoryScreen } from '../workouts/HistoryScreen';
import { OwnPlanScreen } from '../workouts/OwnPlanScreen';
import { ownPlanApiFrom, type OwnPlanApi } from '../workouts/ownPlanForm';
import { RecordsScreen } from '../workouts/RecordsScreen';
import { TodayWorkoutScreen } from '../workouts/TodayWorkoutScreen';
import {
    historyApiFrom,
    sessionApiFrom,
    workoutsApiFrom,
    type HistoryApi,
    type SessionApi,
    type WorkoutsApi,
} from '../workouts/workoutsApi';
import { WorkoutSessionScreen } from '../workouts/WorkoutSessionScreen';
import { HealthFormScreen } from './HealthFormScreen';
import { messageOf, profileApiFrom, type ProfileApi } from './profileApi';
import { fromProfile } from './profileForm';
import { ProfileFormScreen } from './ProfileFormScreen';
import { Alert, Button, Card, ListItem, Screen as ScreenView, space, Text } from '../../ui';

type Screen =
    | 'home'
    | 'editProfile'
    | 'health'
    | 'accept'
    | 'links'
    | 'assessment'
    | 'compare'
    | 'workout'
    | 'session'
    | 'history'
    | 'records'
    | 'ownPlan'
    | 'meals'
    | 'mealLog'
    | 'progress'
    | 'deleteAccount'
    | 'downloadData';

/** De onde chegam os links abertos pelo sistema (`fithub://convite/<token>`); injetável nos testes. */
export interface LinkSource {
    getInitialURL(): Promise<string | null | undefined>;
    addEventListener(type: 'url', handler: (event: { url: string }) => void): { remove(): void };
}

/**
 * Área do cliente depois do login (DEV-0041): sem perfil, vai para o cadastro; com perfil, para a tela inicial,
 * de onde edita o perfil e o perfil de saúde.
 */
export function ClientArea({
    api: injected,
    linksApi: injectedLinks,
    linkSource = Linking,
    assessmentApi: injectedAssessments,
    photoSource = expoPhotoSource,
    workoutsApi: injectedWorkouts,
    sessionApi: injectedSessions,
    historyApi: injectedHistory,
    ownPlanApi: injectedOwnPlans,
    mealsApi: injectedMeals,
    mealPhotoSource = expoMealPhotoSource,
    progressApi: injectedProgress,
    accountApi: injectedAccount,
    onAccountDeleted,
    dataExportApi: injectedExport,
    shareText,
}: {
    api?: ProfileApi;
    linksApi?: LinksApi;
    linkSource?: LinkSource;
    assessmentApi?: AssessmentApi;
    photoSource?: PhotoSource;
    workoutsApi?: WorkoutsApi;
    sessionApi?: SessionApi;
    historyApi?: HistoryApi;
    ownPlanApi?: OwnPlanApi;
    mealsApi?: MealsApi;
    mealPhotoSource?: MealPhotoSource;
    progressApi?: ProgressApi;
    accountApi?: AccountApi;
    /** Depois da exclusão da conta (DEV-0164); por padrão, encerra a sessão. */
    onAccountDeleted?: () => void;
    dataExportApi?: DataExportApi;
    /** Compartilhamento do arquivo de dados (DEV-0168); por padrão, o do sistema. */
    shareText?: ShareText;
}) {
    const { apiFetch, session } = useSession();
    const api = useMemo(() => injected ?? profileApiFrom(apiFetch), [injected, apiFetch]);
    const linksApi = useMemo(() => injectedLinks ?? linksApiFrom(apiFetch), [injectedLinks, apiFetch]);
    const assessmentApi = useMemo(
        () => injectedAssessments ?? assessmentApiFrom(apiFetch),
        [injectedAssessments, apiFetch],
    );
    const workoutsApi = useMemo(
        () => injectedWorkouts ?? workoutsApiFrom(apiFetch),
        [injectedWorkouts, apiFetch],
    );
    const sessionApi = useMemo(
        () => injectedSessions ?? sessionApiFrom(apiFetch),
        [injectedSessions, apiFetch],
    );
    const historyApi = useMemo(
        () => injectedHistory ?? historyApiFrom(apiFetch),
        [injectedHistory, apiFetch],
    );
    const ownPlanApi = useMemo(
        () => injectedOwnPlans ?? ownPlanApiFrom(apiFetch),
        [injectedOwnPlans, apiFetch],
    );
    const mealsApi = useMemo(() => injectedMeals ?? mealsApiFrom(apiFetch), [injectedMeals, apiFetch]);
    const accountApi = useMemo(
        () => injectedAccount ?? accountApiFrom(apiFetch),
        [injectedAccount, apiFetch],
    );
    const dataExportApi = useMemo(
        () => injectedExport ?? dataExportApiFrom(apiFetch),
        [injectedExport, apiFetch],
    );
    const progressApi = useMemo(
        () => injectedProgress ?? progressApiFrom(apiFetch),
        [injectedProgress, apiFetch],
    );
    // Refeição aberta no registro (DEV-0090): o plano de hoje como estava na tela e a posição da refeição.
    const [mealToLog, setMealToLog] = useState<{ today: MealPlanToday; position: number }>();
    // Treino aberto no registro por série (DEV-0071).
    const [sessionId, setSessionId] = useState<string>();
    // Token do convite aberto pelo link (DEV-0042): vale depois do perfil, que o aceite exige.
    const [invitationToken, setInvitationToken] = useState<string>();
    const [profile, setProfile] = useState<ClientProfile | null>();
    const [loadError, setLoadError] = useState<string>();
    const [screen, setScreen] = useState<Screen>('home');
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        api.fetchProfile().then(
            (found) => active && setProfile(found),
            (error) => active && setLoadError(messageOf(error)),
        );
        return () => {
            active = false;
        };
    }, [api, attempt]);

    useEffect(() => {
        const open = (url: string | null | undefined) => {
            const token = tokenFromUrl(url);
            if (token) {
                setInvitationToken(token);
                setScreen('accept');
            }
        };
        void linkSource.getInitialURL().then(open, () => undefined);
        const subscription = linkSource.addEventListener('url', (event) => open(event.url));
        return () => subscription.remove();
    }, [linkSource]);

    if (loadError) {
        return (
            <ScreenView title="FitHub">
                <Alert>{loadError}</Alert>
                <Button
                    variant="primary"
                    onPress={() => {
                        setLoadError(undefined);
                        setAttempt((current) => current + 1);
                    }}
                >
                    Tentar de novo
                </Button>
            </ScreenView>
        );
    }
    if (profile === undefined) {
        return (
            <ScreenView title="FitHub">
                <Text accessibilityLiveRegion="polite" color="textSecondary">
                    Carregando seu perfil…
                </Text>
            </ScreenView>
        );
    }

    const saved = (updated: ClientProfile) => {
        setProfile(updated);
        setScreen('home');
    };

    if (profile === null) return <ProfileFormScreen api={api} onSaved={saved} />;
    if (screen === 'editProfile') {
        return (
            <ProfileFormScreen
                api={api}
                initial={fromProfile(profile)}
                onSaved={saved}
                onCancel={() => setScreen('home')}
            />
        );
    }
    if (screen === 'downloadData') {
        return <DownloadDataScreen api={dataExportApi} share={shareText} onDone={() => setScreen('home')} />;
    }
    if (screen === 'deleteAccount') {
        return (
            <DeleteAccountScreen
                api={accountApi}
                // Encerra a sessão: apaga a local primeiro e tenta revogar no Keycloak, sem falhar se o login já saiu
                // (DEV-0161); na conta que também é de profissional, o login fica e o refresh token é revogado.
                onDeleted={onAccountDeleted ?? (() => void session.signOut())}
                onCancel={() => setScreen('home')}
            />
        );
    }
    if (screen === 'health') return <HealthFormScreen api={api} onDone={() => setScreen('home')} />;
    if (screen === 'accept') {
        return (
            <AcceptInvitationScreen
                api={linksApi}
                token={invitationToken}
                onDone={(accepted) => {
                    setInvitationToken(undefined);
                    setScreen(accepted ? 'links' : 'home');
                }}
            />
        );
    }
    if (screen === 'links') return <LinksScreen api={linksApi} onDone={() => setScreen('home')} />;
    if (screen === 'workout') {
        return (
            <TodayWorkoutScreen
                api={workoutsApi}
                onOpenSession={(opened) => {
                    setSessionId(opened);
                    setScreen('session');
                }}
                onBuildOwnPlan={() => setScreen('ownPlan')}
                onDone={() => setScreen('home')}
            />
        );
    }
    if (screen === 'meals') {
        return (
            <TodayMealsScreen
                api={mealsApi}
                onLog={(today, position) => {
                    setMealToLog({ today, position });
                    setScreen('mealLog');
                }}
                onDone={() => setScreen('home')}
            />
        );
    }
    if (screen === 'mealLog' && mealToLog) {
        return (
            <MealLogScreen
                api={mealsApi}
                photos={mealPhotoSource}
                today={mealToLog.today}
                mealPosition={mealToLog.position}
                onDone={() => setScreen('meals')}
            />
        );
    }
    if (screen === 'ownPlan') return <OwnPlanScreen api={ownPlanApi} onDone={() => setScreen('home')} />;
    if (screen === 'session' && sessionId) {
        // Ao finalizar, volta ao treino de hoje, que relê a ficha e mostra o próximo treino.
        return (
            <WorkoutSessionScreen
                api={sessionApi}
                sessionId={sessionId}
                onFinished={() => setScreen('workout')}
                onBack={() => setScreen('workout')}
            />
        );
    }
    if (screen === 'history') {
        return <HistoryScreen api={historyApi} sessionApi={sessionApi} onDone={() => setScreen('home')} />;
    }
    if (screen === 'records') return <RecordsScreen api={historyApi} onDone={() => setScreen('home')} />;
    if (screen === 'progress') {
        return (
            <MyProgressScreen
                api={progressApi}
                onRecords={() => setScreen('records')}
                onDone={() => setScreen('home')}
            />
        );
    }
    if (screen === 'compare') {
        return <PhotoComparisonScreen api={assessmentApi} onDone={() => setScreen('home')} />;
    }
    if (screen === 'assessment') {
        return (
            <OnlineAssessmentScreen
                api={assessmentApi}
                photos={photoSource}
                onDone={() => setScreen('home')}
            />
        );
    }

    // Menu da tela inicial agrupado como as abas que vêm na DEV-0196: treino, dieta, evolução e perfil.
    const menu: { title: string; items: [string, Screen][] }[] = [
        {
            title: 'Treino',
            items: [
                ['Treino de hoje', 'workout'],
                ['Minha ficha', 'ownPlan'],
                ['Histórico de treinos', 'history'],
                ['Recordes', 'records'],
            ],
        },
        { title: 'Dieta', items: [['Refeições de hoje', 'meals']] },
        {
            title: 'Evolução',
            items: [
                ['Minha evolução', 'progress'],
                ['Avaliação online', 'assessment'],
                ['Comparar fotos', 'compare'],
            ],
        },
        {
            title: 'Perfil',
            items: [
                ['Editar perfil', 'editProfile'],
                ['Perfil de saúde', 'health'],
                ['Aceitar convite', 'accept'],
                ['Meus vínculos', 'links'],
                ['Baixar meus dados', 'downloadData'],
                ['Excluir minha conta', 'deleteAccount'],
            ],
        },
    ];

    return (
        <ScreenView>
            <Text variant="display" accessibilityRole="header">
                Olá, {profile.name}
            </Text>
            <Text color="textSecondary">{profile.age} anos</Text>
            {menu.map((section) => (
                <View key={section.title} style={styles.section}>
                    <Text variant="subtitle">{section.title}</Text>
                    <Card style={styles.list}>
                        {section.items.map(([title, target], index) => (
                            <ListItem
                                key={target}
                                title={title}
                                divider={index > 0}
                                onPress={() => setScreen(target)}
                            />
                        ))}
                    </Card>
                </View>
            ))}
        </ScreenView>
    );
}

const styles = StyleSheet.create({
    section: { gap: space[2] },
    // Os itens têm o próprio espaço vertical e o divisor entre eles.
    list: { gap: 0, paddingVertical: space[1] },
});
