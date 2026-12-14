import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
    createNavigationContainerRef,
    NavigationContainer,
    useFocusEffect,
    type NavigatorScreenParams,
} from '@react-navigation/native';
import {
    createNativeStackNavigator,
    type NativeStackNavigationOptions,
} from '@react-navigation/native-stack';
import Dumbbell from 'lucide-react-native/icons/dumbbell';
import House from 'lucide-react-native/icons/house';
import TrendingUp from 'lucide-react-native/icons/trending-up';
import User from 'lucide-react-native/icons/user';
import Utensils from 'lucide-react-native/icons/utensils';
import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import type { ClientProfile, HealthPeriod, HealthSummary, MealPlanToday } from '../../lib/api';
import { showPreviewFeatures } from '../../lib/previewFeatures';
import {
    Button,
    Card,
    iconSize,
    ListItem,
    Screen,
    ScreenTop,
    SectionTabs,
    space,
    Text,
    useStyles,
} from '../../ui';
import type { AccountApi } from '../account/accountApi';
import { TodayScreen } from '../home/TodayScreen';
import type { DataExportApi } from '../account/dataExport';
import { DeleteAccountScreen } from '../account/DeleteAccountScreen';
import { DownloadDataScreen, type ShareText } from '../account/DownloadDataScreen';
import { ConnectHealthScreen } from '../health/ConnectHealthScreen';
import type { HealthConsentsApi } from '../health/healthConsentsApi';
import { HealthConsentsScreen } from '../health/HealthConsentsScreen';
import { HealthDayCard } from '../health/HealthDayCard';
import type { HealthPanelApi } from '../health/healthPanel';
import { HealthPanelScreen } from '../health/HealthPanelScreen';
import type { HealthPlatform } from '../health/healthPlatform';
import type { AssessmentApi, PhotoSource } from '../assessments/assessmentApi';
import { OnlineAssessmentScreen } from '../assessments/OnlineAssessmentScreen';
import { PhotoComparisonScreen } from '../assessments/PhotoComparisonScreen';
import { AcceptInvitationScreen } from '../links/AcceptInvitationScreen';
import type { LinksApi } from '../links/linksApi';
import { LinksScreen } from '../links/LinksScreen';
import { MealLogScreen } from '../meals/MealLogScreen';
import type { MealPhotoSource } from '../meals/mealPhotoSource';
import type { MealsApi } from '../meals/mealsApi';
import { TodayMealsScreen } from '../meals/TodayMealsScreen';
import { MyProgressScreen, type ProgressSection } from '../progress/MyProgressScreen';
import type { PeriodWeeks, ProgressApi } from '../progress/progressApi';
import { HistoryScreen, SessionDetail } from '../workouts/HistoryScreen';
import { OwnPlanScreen } from '../workouts/OwnPlanScreen';
import type { OwnPlanApi } from '../workouts/ownPlanForm';
import { RecordsScreen } from '../workouts/RecordsScreen';
import { TodayWorkoutScreen } from '../workouts/TodayWorkoutScreen';
import type { HistoryApi, SessionApi, WorkoutsApi } from '../workouts/workoutsApi';
import { WorkoutSessionScreen } from '../workouts/WorkoutSessionScreen';
import { HealthFormScreen } from './HealthFormScreen';
import type { ProfileApi } from './profileApi';
import { fromProfile } from './profileForm';
import { navigationTheme, stackOptionsFor, tabBarOptionsFor } from './navigationTheme';
import type { AppIconPlatform } from '../plan/appIcon';
import { AppIconChoice, AppIconReset } from '../plan/AppIconChoice';
import { PlanCard } from '../plan/PlanCard';
import type { PlanApi } from '../plan/plan';
import { PlanProvider } from '../plan/PlanProvider';
import { ProfileHeader } from './ProfileHeader';
import { ThemeChoice } from './ThemeChoice';
import { ProfileFormScreen } from './ProfileFormScreen';

/** As APIs e fontes de foto que as telas das abas usam, montadas pela área do cliente. */
export interface ClientApis {
    profile: ProfileApi;
    links: LinksApi;
    assessments: AssessmentApi;
    photos: PhotoSource;
    workouts: WorkoutsApi;
    sessions: SessionApi;
    history: HistoryApi;
    ownPlans: OwnPlanApi;
    meals: MealsApi;
    mealPhotos: MealPhotoSource;
    progress: ProgressApi;
    plan: PlanApi;
    account: AccountApi;
    dataExport: DataExportApi;
    /** Quem vê os dados de saúde (DEV-0337). */
    healthConsents: HealthConsentsApi;
    /** O app de saúde do aparelho (DEV-0321). */
    healthPlatform: HealthPlatform;
    /** O resumo de saúde da semana, para o cartão "Seu dia" (DEV-0323). */
    healthWeek: () => Promise<HealthSummary>;
    /** O resumo de saúde do período e a proteína por dia, para o painel "Saúde" da Evolução (DEV-0324). */
    healthPanel: HealthPanelApi;
    /** O ícone do app, alternativo no Plus (DEV-0349). */
    appIcon: AppIconPlatform;
    shareText?: ShareText;
}

// Rotas de cada pilha.
type TodayStack = { Today: undefined };
type WorkoutStack = {
    WorkoutHome: { section?: WorkoutSection } | undefined;
    WorkoutSession: { sessionId: string };
    HistorySession: { sessionId: string };
};
type DietStack = {
    TodayMeals: undefined;
    MealLog: { today: MealPlanToday; position: number };
};
type ProgressStack = {
    ProgressHome: undefined;
    Assessment: undefined;
    Compare: undefined;
};
type ProfileStack = {
    ProfileMenu: undefined;
    EditProfile: undefined;
    Health: undefined;
    /** Quem vê os dados de saúde (DEV-0337): abre pelo Perfil e pelo bloco "Quem vê" do painel de saúde (DEV-0324). */
    HealthConsents: undefined;
    /** Conectar app de saúde (DEV-0321). */
    ConnectHealth: undefined;
    Links: undefined;
    Accept: { token?: string } | undefined;
    DownloadData: undefined;
    DeleteAccount: undefined;
};
type Tabs = {
    TodayTab: NavigatorScreenParams<TodayStack>;
    WorkoutTab: NavigatorScreenParams<WorkoutStack>;
    DietTab: NavigatorScreenParams<DietStack>;
    ProgressTab: NavigatorScreenParams<ProgressStack>;
    ProfileTab: NavigatorScreenParams<ProfileStack>;
};

const Tab = createBottomTabNavigator<Tabs>();
const Today = createNativeStackNavigator<TodayStack>();
const Workout = createNativeStackNavigator<WorkoutStack>();
const Diet = createNativeStackNavigator<DietStack>();
const Progress = createNativeStackNavigator<ProgressStack>();
const Profile = createNativeStackNavigator<ProfileStack>();

const navigation = createNavigationContainerRef<Tabs>();

/** O cabeçalho das pilhas no tema em uso. */
function useStackOptions(): NativeStackNavigationOptions {
    return useStyles(stackOptionsFor);
}

/** As abas, na ordem do guia, com o ícone de traço do Lucide escolhido pelo Tito (DEV-0196). */
const TABS: { name: keyof Tabs; label: string; Icon: ComponentType<{ size: number; color: string }> }[] = [
    { name: 'TodayTab', label: 'Hoje', Icon: House },
    { name: 'WorkoutTab', label: 'Treino', Icon: Dumbbell },
    { name: 'DietTab', label: 'Dieta', Icon: Utensils },
    { name: 'ProgressTab', label: 'Evolução', Icon: TrendingUp },
    { name: 'ProfileTab', label: 'Perfil', Icon: User },
];

/**
 * Área do cliente em abas (DEV-0196): Hoje, Treino, Dieta, Evolução e Perfil, cada uma com a própria pilha. O link de
 * convite que chega com o app aberto (ou antes do primeiro cadastro) abre o aceite na aba Perfil.
 */
export function ClientTabs({
    apis,
    profile,
    onProfileSaved,
    invitationToken,
    onInvitationOpened,
    statusBanner,
    onSignOut,
    onAccountDeleted,
}: {
    apis: ClientApis;
    profile: ClientProfile;
    onProfileSaved: (profile: ClientProfile) => void;
    invitationToken?: string;
    onInvitationOpened: () => void;
    /** Aviso de serviço fora do ar, na aba Hoje; só aparece quando o app não alcança o FitHub. */
    statusBanner?: ReactNode;
    onSignOut: () => void;
    onAccountDeleted: () => void;
}) {
    const navTheme = useStyles(navigationTheme);
    const tabBarOptions = useStyles(tabBarOptionsFor);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        if (!ready || !invitationToken) return;
        navigation.navigate('ProfileTab', {
            screen: 'Accept',
            params: { token: invitationToken },
            initial: false,
            pop: true,
        });
        onInvitationOpened();
    }, [ready, invitationToken, onInvitationOpened]);

    // Funções de render, não componentes: um componente criado a cada render remontaria a pilha e perderia a tela aberta.
    const tabs: Record<keyof Tabs, () => ReactNode> = {
        TodayTab: () => <TodayTab apis={apis} profile={profile} statusBanner={statusBanner} />,
        WorkoutTab: () => <WorkoutTab apis={apis} />,
        DietTab: () => <DietTab apis={apis} />,
        ProgressTab: () => <ProgressTab apis={apis} />,
        ProfileTab: () => (
            <ProfileTab
                apis={apis}
                profile={profile}
                onProfileSaved={onProfileSaved}
                onSignOut={onSignOut}
                onAccountDeleted={onAccountDeleted}
            />
        ),
    };

    // O plano é lido uma vez para todas as abas: o cartão do Perfil e os avisos dos recursos travados (DEV-0237).
    return (
        <PlanProvider api={apis.plan}>
            <AppIconReset platform={apis.appIcon} />
            <NavigationContainer ref={navigation} theme={navTheme} onReady={() => setReady(true)}>
                <Tab.Navigator screenOptions={tabBarOptions}>
                    {TABS.map(({ name, label, Icon }, index) => (
                        <Tab.Screen
                            key={name}
                            name={name}
                            options={{
                                title: label,
                                tabBarAccessibilityLabel: `${label}, aba ${index + 1} de ${TABS.length}`,
                                tabBarIcon: ({ color }) => <Icon size={iconSize.regular} color={color} />,
                                // O rótulo ativo usa o destaque como texto: o destaque puro não dá 4,5:1 de texto.
                                tabBarLabel: ({ focused }) => (
                                    <Text variant="caption" color={focused ? 'accentText' : 'textSecondary'}>
                                        {label}
                                    </Text>
                                ),
                            }}
                        >
                            {tabs[name]}
                        </Tab.Screen>
                    ))}
                </Tab.Navigator>
            </NavigationContainer>
        </PlanProvider>
    );
}

/**
 * Remonta a tela quando ela volta a ficar visível, para reler a API: o treino de hoje depois da sessão ou da ficha nova,
 * as refeições depois do registro. Na pilha, a tela de baixo continua montada enquanto outra está por cima.
 */
function ReloadOnFocus({ children }: { children: (key: number) => ReactNode }) {
    const [key, setKey] = useState(0);
    const shown = useRef(false);
    useFocusEffect(
        useCallback(() => {
            if (shown.current) setKey((current) => current + 1);
            shown.current = true;
        }, []),
    );
    return children(key);
}

function TodayTab({
    apis,
    profile,
    statusBanner,
}: {
    apis: ClientApis;
    profile: ClientProfile;
    statusBanner?: ReactNode;
}) {
    // Os atalhos levam às telas das outras abas com `pop`, que volta à tela que já estiver na pilha em vez de empilhar
    // outra cópia, e `initial: false`, que deixa a tela inicial da aba embaixo para o gesto de voltar.
    const stackOptions = useStackOptions();
    return (
        <Today.Navigator screenOptions={stackOptions}>
            <Today.Screen name="Today" options={{ title: 'Hoje' }}>
                {() => (
                    <ReloadOnFocus>
                        {(key) => (
                            <TodayScreen
                                key={key}
                                profile={profile}
                                workouts={apis.workouts}
                                meals={apis.meals}
                                history={apis.history}
                                progress={apis.progress}
                                statusBanner={statusBanner}
                                healthCard={
                                    <HealthDayCard
                                        platform={apis.healthPlatform}
                                        loadWeek={apis.healthWeek}
                                        onConnect={() =>
                                            navigation.navigate('ProfileTab', {
                                                screen: 'ConnectHealth',
                                                initial: false,
                                                pop: true,
                                            })
                                        }
                                    />
                                }
                                onOpenSession={(sessionId) =>
                                    navigation.navigate('WorkoutTab', {
                                        screen: 'WorkoutSession',
                                        params: { sessionId },
                                        initial: false,
                                        pop: true,
                                    })
                                }
                                onOpenWorkout={() =>
                                    navigation.navigate('WorkoutTab', {
                                        screen: 'WorkoutHome',
                                        params: { section: 'today' },
                                        initial: false,
                                        pop: true,
                                    })
                                }
                                onLogMeal={(today, position) =>
                                    navigation.navigate('DietTab', {
                                        screen: 'MealLog',
                                        params: { today, position },
                                        initial: false,
                                        pop: true,
                                    })
                                }
                                onBuildOwnPlan={() =>
                                    navigation.navigate('WorkoutTab', {
                                        screen: 'WorkoutHome',
                                        params: { section: 'ownPlan' },
                                        initial: false,
                                        pop: true,
                                    })
                                }
                                onAcceptInvitation={() =>
                                    navigation.navigate('ProfileTab', {
                                        screen: 'Accept',
                                        params: {},
                                        initial: false,
                                        pop: true,
                                    })
                                }
                            />
                        )}
                    </ReloadOnFocus>
                )}
            </Today.Screen>
        </Today.Navigator>
    );
}

/** Seções da aba Treino (DEV-0249), na ordem da tela aprovada. */
type WorkoutSection = 'today' | 'ownPlan' | 'history' | 'records';
const WORKOUT_SECTIONS = [
    { key: 'today', label: 'Hoje' },
    { key: 'ownPlan', label: 'Minha ficha' },
    { key: 'history', label: 'Histórico' },
    { key: 'records', label: 'Recordes' },
] as const satisfies readonly { key: WorkoutSection; label: string }[];

function WorkoutTab({ apis }: { apis: ClientApis }) {
    const stackOptions = useStackOptions();
    // A seção escolhida vive aqui, fora da tela: abrir um treino e voltar, ou passar por outra aba, mantém a escolha
    // enquanto a sessão estiver aberta. Começa em Hoje.
    const [section, setSection] = useState<WorkoutSection>('today');
    return (
        <Workout.Navigator screenOptions={stackOptions}>
            <Workout.Screen name="WorkoutHome" options={{ title: 'Treino' }}>
                {({ navigation: stack, route }) => (
                    <WorkoutHome
                        apis={apis}
                        section={section}
                        requested={route.params?.section}
                        onSelect={setSection}
                        onOpenSession={(sessionId) => stack.navigate('WorkoutSession', { sessionId })}
                        onOpenHistorySession={(sessionId) => stack.navigate('HistorySession', { sessionId })}
                        onRequestHandled={() => stack.setParams({ section: undefined })}
                    />
                )}
            </Workout.Screen>
            {/* A sessão tem a barra do descanso embaixo da rolagem: o título compacto, sem o grande que acompanha a rolagem. */}
            <Workout.Screen name="WorkoutSession" options={{ title: 'Treino', headerLargeTitle: false }}>
                {({ navigation: stack, route }) => (
                    <WorkoutSessionScreen
                        api={apis.sessions}
                        sessionId={route.params.sessionId}
                        // Ao finalizar, volta às seções do treino, que relêem a ficha e mostram o próximo treino.
                        onFinished={() => stack.popTo('WorkoutHome', { section: 'today' })}
                        onBack={() => stack.goBack()}
                    />
                )}
            </Workout.Screen>
            <Workout.Screen name="HistorySession" options={{ title: 'Treino' }}>
                {({ navigation: stack, route }) => (
                    <SessionDetail
                        api={apis.sessions}
                        sessionId={route.params.sessionId}
                        onBack={() => stack.goBack()}
                    />
                )}
            </Workout.Screen>
        </Workout.Navigator>
    );
}

/**
 * As seções do Treino em abas no topo (DEV-0249), no lugar da tela de botões. Cada seção é a mesma tela de antes; as abas
 * entram no topo dela pelo `ScreenTop`, e o título do cabeçalho fica "Treino". Um atalho de outra aba (Hoje, Evolução)
 * chega com a seção pedida em `requested`.
 */
function WorkoutHome({
    apis,
    section,
    requested,
    onSelect,
    onOpenSession,
    onOpenHistorySession,
    onRequestHandled,
}: {
    apis: ClientApis;
    section: WorkoutSection;
    requested?: WorkoutSection;
    onSelect: (section: WorkoutSection) => void;
    onOpenSession: (sessionId: string) => void;
    onOpenHistorySession: (sessionId: string) => void;
    onRequestHandled: () => void;
}) {
    useEffect(() => {
        if (!requested) return;
        onSelect(requested);
        onRequestHandled();
    }, [requested, onSelect, onRequestHandled]);

    const tabs = (
        <SectionTabs
            label="Seções do treino"
            items={WORKOUT_SECTIONS}
            selected={section}
            onSelect={onSelect}
        />
    );
    return (
        <ScreenTop value={tabs}>
            <ReloadOnFocus>
                {(key) => {
                    switch (section) {
                        case 'today':
                            return (
                                <TodayWorkoutScreen
                                    key={key}
                                    api={apis.workouts}
                                    onOpenSession={onOpenSession}
                                    onBuildOwnPlan={() => onSelect('ownPlan')}
                                    onDone={() => undefined}
                                />
                            );
                        case 'ownPlan':
                            return <OwnPlanScreen key={key} api={apis.ownPlans} onDone={() => undefined} />;
                        case 'history':
                            return (
                                <HistoryScreen
                                    key={key}
                                    api={apis.history}
                                    sessionApi={apis.sessions}
                                    onOpenSession={onOpenHistorySession}
                                    onDone={() => undefined}
                                />
                            );
                        case 'records':
                            return <RecordsScreen key={key} api={apis.history} onDone={() => undefined} />;
                    }
                }}
            </ReloadOnFocus>
        </ScreenTop>
    );
}

function DietTab({ apis }: { apis: ClientApis }) {
    const stackOptions = useStackOptions();
    return (
        <Diet.Navigator screenOptions={stackOptions}>
            <Diet.Screen name="TodayMeals" options={{ title: 'Refeições de hoje' }}>
                {({ navigation: stack }) => (
                    <ReloadOnFocus>
                        {(key) => (
                            <TodayMealsScreen
                                key={key}
                                api={apis.meals}
                                onLog={(today, position) => stack.navigate('MealLog', { today, position })}
                                onDone={() => stack.goBack()}
                            />
                        )}
                    </ReloadOnFocus>
                )}
            </Diet.Screen>
            <Diet.Screen name="MealLog" options={{ title: 'Registrar refeição' }}>
                {({ navigation: stack, route }) => (
                    <MealLogScreen
                        api={apis.meals}
                        photos={apis.mealPhotos}
                        today={route.params.today}
                        mealPosition={route.params.position}
                        onDone={() => stack.goBack()}
                    />
                )}
            </Diet.Screen>
        </Diet.Navigator>
    );
}

/** As seções da Evolução: as da DEV-0250 e a "Saúde" da DEV-0324. */
type ProgressTabSection = ProgressSection | 'health';

/** Seções da aba Evolução (DEV-0250), na ordem da tela aprovada. */
const PROGRESS_SECTIONS = [
    { key: 'training', label: 'Treino' },
    { key: 'diet', label: 'Dieta' },
    { key: 'body', label: 'Corpo' },
] as const satisfies readonly { key: ProgressTabSection; label: string }[];

/** Com a área em construção ligada (DEV-0339), a Evolução ganha a seção "Saúde" no fim (DEV-0324). */
const PROGRESS_SECTIONS_WITH_HEALTH = [
    ...PROGRESS_SECTIONS,
    { key: 'health', label: 'Saúde' },
] as const satisfies readonly { key: ProgressTabSection; label: string }[];

function ProgressTab({ apis }: { apis: ClientApis }) {
    const stackOptions = useStackOptions();
    // O painel de saúde fica atrás da área em construção, como a conexão e a sincronização (DEV-0321, DEV-0322).
    const withHealth = showPreviewFeatures();
    // A seção e o período de cada seção vivem aqui, fora da tela: abrir a avaliação e voltar, ou passar por outra aba,
    // mantém as escolhas enquanto a sessão estiver aberta. Começa no Treino, com 4 semanas; a Saúde, na semana.
    const [section, setSection] = useState<ProgressTabSection>('training');
    const [weeks, setWeeks] = useState<Record<ProgressSection, PeriodWeeks>>({
        training: 4,
        diet: 4,
        body: 4,
    });
    const [healthPeriod, setHealthPeriod] = useState<HealthPeriod>('week');
    return (
        <Progress.Navigator screenOptions={stackOptions}>
            <Progress.Screen name="ProgressHome" options={{ title: 'Evolução' }}>
                {({ navigation: stack }) => (
                    <ScreenTop
                        value={
                            <SectionTabs
                                label="Seções da evolução"
                                items={withHealth ? PROGRESS_SECTIONS_WITH_HEALTH : PROGRESS_SECTIONS}
                                selected={section}
                                onSelect={setSection}
                            />
                        }
                    >
                        {section === 'health' ? (
                            <HealthPanelScreen
                                api={apis.healthPanel}
                                progress={apis.progress}
                                consents={apis.healthConsents}
                                period={healthPeriod}
                                onPeriod={setHealthPeriod}
                                onOpenConsents={() => openProfileScreen('HealthConsents')}
                                onConnect={() => openProfileScreen('ConnectHealth')}
                            />
                        ) : (
                            <MyProgressScreen
                                key={section}
                                api={apis.progress}
                                section={section}
                                weeks={weeks[section]}
                                onWeeks={(chosen) =>
                                    setWeeks((current) => ({ ...current, [section]: chosen }))
                                }
                                onRecords={() =>
                                    navigation.navigate('WorkoutTab', {
                                        screen: 'WorkoutHome',
                                        params: { section: 'records' },
                                        initial: false,
                                        pop: true,
                                    })
                                }
                                onAssessment={() => stack.navigate('Assessment')}
                                onCompare={() => stack.navigate('Compare')}
                            />
                        )}
                    </ScreenTop>
                )}
            </Progress.Screen>
            <Progress.Screen name="Assessment" options={{ title: 'Avaliação online' }}>
                {({ navigation: stack }) => (
                    <OnlineAssessmentScreen
                        api={apis.assessments}
                        photos={apis.photos}
                        onDone={() => stack.goBack()}
                    />
                )}
            </Progress.Screen>
            <Progress.Screen name="Compare" options={{ title: 'Comparar fotos' }}>
                {({ navigation: stack }) => (
                    <PhotoComparisonScreen api={apis.assessments} onDone={() => stack.goBack()} />
                )}
            </Progress.Screen>
        </Progress.Navigator>
    );
}

/**
 * Abre uma tela de saúde da pilha do Perfil a partir de outra aba (o painel de saúde da Evolução, DEV-0324), com o
 * Perfil embaixo para o gesto de voltar.
 */
function openProfileScreen(screen: 'HealthConsents' | 'ConnectHealth') {
    navigation.navigate('ProfileTab', { screen, initial: false, pop: true });
}

function ProfileTab({
    apis,
    profile,
    onProfileSaved,
    onSignOut,
    onAccountDeleted,
}: {
    apis: ClientApis;
    profile: ClientProfile;
    onProfileSaved: (profile: ClientProfile) => void;
    onSignOut: () => void;
    onAccountDeleted: () => void;
}) {
    const stackOptions = useStackOptions();
    // As telas de saúde em construção (DEV-0339) ficam no Perfil só com a configuração ligada: os aceites dos dados de
    // saúde (DEV-0337), enquanto o termo é o rascunho v1, ainda sem a revisão jurídica, e a conexão com o app de saúde
    // (DEV-0321), com a sincronização (DEV-0322), até o termo revisado. O aviso "Saúde, Em construção" saiu na DEV-0324:
    // o painel de saúde é a seção "Saúde" da Evolução, atrás da mesma configuração.
    const preview = showPreviewFeatures();
    return (
        <Profile.Navigator screenOptions={stackOptions}>
            <Profile.Screen name="ProfileMenu" options={{ title: 'Perfil' }}>
                {({ navigation: stack }) => (
                    <Screen title="Perfil">
                        <ProfileHeader profile={profile} />
                        <PlanCard />
                        <ThemeChoice />
                        <AppIconChoice platform={apis.appIcon} />
                        <Card style={styles.list}>
                            {(
                                [
                                    ['Editar perfil', 'EditProfile'],
                                    ['Perfil de saúde', 'Health'],
                                    ['Meus vínculos', 'Links'],
                                    ['Aceitar convite', 'Accept'],
                                ] as const
                            ).map(([label, target], index) => (
                                <ListItem
                                    key={target}
                                    title={label}
                                    divider={index > 0}
                                    onPress={() => stack.navigate(target)}
                                />
                            ))}
                        </Card>
                        {preview ? (
                            <Card style={styles.list}>
                                <ListItem
                                    title="Conectar app de saúde"
                                    onPress={() => stack.navigate('ConnectHealth')}
                                />
                                <ListItem
                                    title="Quem vê seus dados de saúde"
                                    divider
                                    onPress={() => stack.navigate('HealthConsents')}
                                />
                            </Card>
                        ) : null}
                        {/* O que é raro ou perigoso fica no fim do Perfil (guia de identidade visual). */}
                        <Card style={styles.list}>
                            <ListItem
                                title="Baixar meus dados"
                                onPress={() => stack.navigate('DownloadData')}
                            />
                            <ListItem
                                title="Excluir minha conta"
                                divider
                                destructive
                                onPress={() => stack.navigate('DeleteAccount')}
                            />
                        </Card>
                        <Button variant="quiet" onPress={onSignOut}>
                            Sair
                        </Button>
                    </Screen>
                )}
            </Profile.Screen>
            <Profile.Screen name="EditProfile" options={{ title: 'Editar perfil' }}>
                {({ navigation: stack }) => (
                    <ProfileFormScreen
                        api={apis.profile}
                        initial={fromProfile(profile)}
                        onSaved={(updated) => {
                            onProfileSaved(updated);
                            stack.goBack();
                        }}
                        onCancel={() => stack.goBack()}
                    />
                )}
            </Profile.Screen>
            <Profile.Screen name="Health" options={{ title: 'Perfil de saúde' }}>
                {({ navigation: stack }) => (
                    <HealthFormScreen api={apis.profile} onDone={() => stack.goBack()} />
                )}
            </Profile.Screen>
            {preview ? (
                <Profile.Screen name="HealthConsents" options={{ title: 'Quem vê seus dados de saúde' }}>
                    {() => <HealthConsentsScreen api={apis.healthConsents} />}
                </Profile.Screen>
            ) : null}
            {preview ? (
                <Profile.Screen name="ConnectHealth" options={{ title: 'Conectar app de saúde' }}>
                    {({ navigation: stack }) => (
                        <ConnectHealthScreen
                            platform={apis.healthPlatform}
                            onOpenConsents={() => stack.navigate('HealthConsents')}
                        />
                    )}
                </Profile.Screen>
            ) : null}
            <Profile.Screen name="Links" options={{ title: 'Meus vínculos' }}>
                {({ navigation: stack }) => <LinksScreen api={apis.links} onDone={() => stack.goBack()} />}
            </Profile.Screen>
            <Profile.Screen name="Accept" options={{ title: 'Aceitar convite' }}>
                {({ navigation: stack, route }) => (
                    <AcceptInvitationScreen
                        key={route.params?.token ?? 'codigo'}
                        api={apis.links}
                        token={route.params?.token}
                        onDone={(accepted) =>
                            accepted ? stack.replace('Links') : stack.popTo('ProfileMenu')
                        }
                    />
                )}
            </Profile.Screen>
            <Profile.Screen name="DownloadData" options={{ title: 'Baixar meus dados' }}>
                {({ navigation: stack }) => (
                    <DownloadDataScreen
                        api={apis.dataExport}
                        share={apis.shareText}
                        onDone={() => stack.goBack()}
                    />
                )}
            </Profile.Screen>
            <Profile.Screen name="DeleteAccount" options={{ title: 'Excluir minha conta' }}>
                {({ navigation: stack }) => (
                    <DeleteAccountScreen
                        api={apis.account}
                        onDeleted={onAccountDeleted}
                        onCancel={() => stack.goBack()}
                    />
                )}
            </Profile.Screen>
        </Profile.Navigator>
    );
}

const styles = StyleSheet.create({
    // Os itens têm o próprio espaço vertical e o divisor entre eles.
    list: { gap: 0, paddingVertical: space[1] },
});
