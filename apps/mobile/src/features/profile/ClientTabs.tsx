import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
    createNavigationContainerRef,
    DefaultTheme,
    NavigationContainer,
    useFocusEffect,
    type NavigatorScreenParams,
    type Theme,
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

import type { ClientProfile, MealPlanToday } from '../../lib/api';
import {
    Button,
    Card,
    iconSize,
    ListItem,
    Screen,
    space,
    Text,
    useColors,
    useStyles,
    type ColorRoles,
} from '../../ui';
import { fontFaces } from '../../ui/theme';
import type { AccountApi } from '../account/accountApi';
import { TodayScreen } from '../home/TodayScreen';
import type { DataExportApi } from '../account/dataExport';
import { DeleteAccountScreen } from '../account/DeleteAccountScreen';
import { DownloadDataScreen, type ShareText } from '../account/DownloadDataScreen';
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
import { MyProgressScreen } from '../progress/MyProgressScreen';
import type { ProgressApi } from '../progress/progressApi';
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
    account: AccountApi;
    dataExport: DataExportApi;
    shareText?: ShareText;
}

// Rotas de cada pilha.
type TodayStack = { Today: undefined };
type WorkoutStack = {
    WorkoutMenu: undefined;
    TodayWorkout: undefined;
    WorkoutSession: { sessionId: string };
    OwnPlan: undefined;
    History: undefined;
    HistorySession: { sessionId: string };
    Records: undefined;
};
type DietStack = {
    TodayMeals: undefined;
    MealLog: { today: MealPlanToday; position: number };
};
type ProgressStack = {
    ProgressMenu: undefined;
    MyProgress: undefined;
    Assessment: undefined;
    Compare: undefined;
};
type ProfileStack = {
    ProfileMenu: undefined;
    EditProfile: undefined;
    Health: undefined;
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

/** Cores e fontes do navegador, do tema em uso: o fundo atrás das telas e o cartão na barra de abas. */
const navigationTheme = (colors: ColorRoles): Theme => ({
    ...DefaultTheme,
    colors: {
        ...DefaultTheme.colors,
        primary: colors.accent,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.divider,
        notification: colors.danger,
    },
    fonts: {
        regular: { fontFamily: fontFaces[400], fontWeight: '400' },
        medium: { fontFamily: fontFaces[500], fontWeight: '500' },
        bold: { fontFamily: fontFaces[600], fontWeight: '600' },
        heavy: { fontFamily: fontFaces[700], fontWeight: '700' },
    },
});

/**
 * Cabeçalho das pilhas, escolhido pelo Tito na DEV-0196: no iPhone, o título grande que encolhe ao rolar, como no Apple
 * Saúde, com a seta e o gesto de voltar do sistema.
 */
const stackOptionsFor = (colors: ColorRoles): NativeStackNavigationOptions => ({
    headerLargeTitle: true,
    headerLargeTitleShadowVisible: false,
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.background },
    headerLargeStyle: { backgroundColor: colors.background },
    headerTintColor: colors.accentText,
    headerTitleStyle: { fontFamily: fontFaces[600], color: colors.text },
    headerLargeTitleStyle: { fontFamily: fontFaces[700], color: colors.text },
    headerBackTitleStyle: { fontFamily: fontFaces[400] },
    contentStyle: { backgroundColor: colors.background },
});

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
    const colors = useColors();
    const navTheme = useStyles(navigationTheme);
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

    return (
        <NavigationContainer ref={navigation} theme={navTheme} onReady={() => setReady(true)}>
            <Tab.Navigator
                screenOptions={{
                    headerShown: false,
                    tabBarActiveTintColor: colors.accent,
                    tabBarInactiveTintColor: colors.controlBorder,
                    tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.divider },
                }}
            >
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

/** Menu de uma aba: as telas dela como linhas de um cartão. */
function Menu({ title, items }: { title: string; items: [string, () => void][] }) {
    return (
        <Screen title={title}>
            <Card style={styles.list}>
                {items.map(([label, open], index) => (
                    <ListItem key={label} title={label} divider={index > 0} onPress={open} />
                ))}
            </Card>
        </Screen>
    );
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
                                        screen: 'TodayWorkout',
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
                                        screen: 'OwnPlan',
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

function WorkoutTab({ apis }: { apis: ClientApis }) {
    const stackOptions = useStackOptions();
    return (
        <Workout.Navigator screenOptions={stackOptions}>
            <Workout.Screen name="WorkoutMenu" options={{ title: 'Treino' }}>
                {({ navigation: stack }) => (
                    <Menu
                        title="Treino"
                        items={[
                            ['Treino de hoje', () => stack.navigate('TodayWorkout')],
                            ['Minha ficha', () => stack.navigate('OwnPlan')],
                            ['Histórico de treinos', () => stack.navigate('History')],
                            ['Recordes', () => stack.navigate('Records')],
                        ]}
                    />
                )}
            </Workout.Screen>
            <Workout.Screen name="TodayWorkout" options={{ title: 'Treino de hoje' }}>
                {({ navigation: stack }) => (
                    <ReloadOnFocus>
                        {(key) => (
                            <TodayWorkoutScreen
                                key={key}
                                api={apis.workouts}
                                onOpenSession={(sessionId) => stack.navigate('WorkoutSession', { sessionId })}
                                onBuildOwnPlan={() => stack.navigate('OwnPlan')}
                                onDone={() => stack.goBack()}
                            />
                        )}
                    </ReloadOnFocus>
                )}
            </Workout.Screen>
            {/* A sessão tem a barra do descanso embaixo da rolagem: o título compacto, sem o grande que acompanha a rolagem. */}
            <Workout.Screen name="WorkoutSession" options={{ title: 'Treino', headerLargeTitle: false }}>
                {({ navigation: stack, route }) => (
                    <WorkoutSessionScreen
                        api={apis.sessions}
                        sessionId={route.params.sessionId}
                        // Ao finalizar, volta ao treino de hoje, que relê a ficha e mostra o próximo treino.
                        onFinished={() => stack.popTo('TodayWorkout')}
                        onBack={() => stack.goBack()}
                    />
                )}
            </Workout.Screen>
            <Workout.Screen name="OwnPlan" options={{ title: 'Minha ficha' }}>
                {({ navigation: stack }) => (
                    <OwnPlanScreen api={apis.ownPlans} onDone={() => stack.goBack()} />
                )}
            </Workout.Screen>
            <Workout.Screen name="History" options={{ title: 'Histórico de treinos' }}>
                {({ navigation: stack }) => (
                    <HistoryScreen
                        api={apis.history}
                        sessionApi={apis.sessions}
                        onOpenSession={(sessionId) => stack.navigate('HistorySession', { sessionId })}
                        onDone={() => stack.goBack()}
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
            <Workout.Screen name="Records" options={{ title: 'Recordes' }}>
                {({ navigation: stack }) => (
                    <RecordsScreen api={apis.history} onDone={() => stack.goBack()} />
                )}
            </Workout.Screen>
        </Workout.Navigator>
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

function ProgressTab({ apis }: { apis: ClientApis }) {
    const stackOptions = useStackOptions();
    return (
        <Progress.Navigator screenOptions={stackOptions}>
            <Progress.Screen name="ProgressMenu" options={{ title: 'Evolução' }}>
                {({ navigation: stack }) => (
                    <Menu
                        title="Evolução"
                        items={[
                            ['Minha evolução', () => stack.navigate('MyProgress')],
                            ['Avaliação online', () => stack.navigate('Assessment')],
                            ['Comparar fotos', () => stack.navigate('Compare')],
                        ]}
                    />
                )}
            </Progress.Screen>
            <Progress.Screen name="MyProgress" options={{ title: 'Minha evolução' }}>
                {({ navigation: stack }) => (
                    <MyProgressScreen
                        api={apis.progress}
                        onRecords={() =>
                            navigation.navigate('WorkoutTab', {
                                screen: 'Records',
                                initial: false,
                                pop: true,
                            })
                        }
                        onDone={() => stack.goBack()}
                    />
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
    return (
        <Profile.Navigator screenOptions={stackOptions}>
            <Profile.Screen name="ProfileMenu" options={{ title: 'Perfil' }}>
                {({ navigation: stack }) => (
                    <Screen title="Perfil">
                        <ProfileHeader profile={profile} />
                        <ThemeChoice />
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
