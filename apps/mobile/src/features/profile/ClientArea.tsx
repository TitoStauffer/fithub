import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking } from 'react-native';

import { fetchMyHealthWeek, syncMyHealthDays, type ClientProfile, type HealthSummary } from '../../lib/api';
import { showPreviewFeatures } from '../../lib/previewFeatures';
import { Alert, Button, Screen, ScreenFooter, Text } from '../../ui';
import { accountApiFrom, type AccountApi } from '../account/accountApi';
import { dataExportApiFrom, type DataExportApi } from '../account/dataExport';
import type { ShareText } from '../account/DownloadDataScreen';
import { assessmentApiFrom, type AssessmentApi, type PhotoSource } from '../assessments/assessmentApi';
import { expoPhotoSource } from '../assessments/expoPhotoSource';
import { useSession } from '../auth/SessionProvider';
import { healthConsentsApiFrom, type HealthConsentsApi } from '../health/healthConsentsApi';
import { healthPanelApiFrom, type HealthPanelApi } from '../health/healthPanel';
import { nativeHealthPlatform, type HealthPlatform } from '../health/healthPlatform';
import { createHealthSync, secureSyncMarkerStore, tokenSubject, type HealthSync } from '../health/healthSync';
import { HealthSyncProvider } from '../health/HealthSyncProvider';
import type { LinkSource } from '../links/invitationLink';
import { linksApiFrom, tokenFromUrl, type LinksApi } from '../links/linksApi';
import { expoMealPhotoSource, type MealPhotoSource } from '../meals/mealPhotoSource';
import { mealsApiFrom, type MealsApi } from '../meals/mealsApi';
import { nativeAppIconPlatform, type AppIconPlatform } from '../plan/appIcon';
import { planApiFrom, type PlanApi } from '../plan/plan';
import { progressApiFrom, type ProgressApi } from '../progress/progressApi';
import { ownPlanApiFrom, type OwnPlanApi } from '../workouts/ownPlanForm';
import {
    historyApiFrom,
    sessionApiFrom,
    workoutsApiFrom,
    type HistoryApi,
    type SessionApi,
    type WorkoutsApi,
} from '../workouts/workoutsApi';
import { ClientTabs, type ClientApis } from './ClientTabs';
import { messageOf, profileApiFrom, type ProfileApi } from './profileApi';
import { ProfileFormScreen } from './ProfileFormScreen';

export type { LinkSource } from '../links/invitationLink';

/**
 * Área do cliente depois do login (DEV-0041): sem perfil, vai para o cadastro, antes de tudo; com perfil, para as abas
 * (DEV-0196). O link de convite (DEV-0042) que chega antes do cadastro fica guardado e abre o aceite depois dele; o que
 * chegou antes do login vem em `pendingInvitationToken` (DEV-0229).
 */
export function ClientArea({
    api: injected,
    linksApi: injectedLinks,
    linkSource = Linking,
    pendingInvitationToken,
    assessmentApi: injectedAssessments,
    photoSource = expoPhotoSource,
    workoutsApi: injectedWorkouts,
    sessionApi: injectedSessions,
    historyApi: injectedHistory,
    ownPlanApi: injectedOwnPlans,
    mealsApi: injectedMeals,
    mealPhotoSource = expoMealPhotoSource,
    progressApi: injectedProgress,
    planApi: injectedPlan,
    accountApi: injectedAccount,
    onAccountDeleted,
    dataExportApi: injectedExport,
    healthConsentsApi: injectedHealthConsents,
    healthPlatform: injectedHealthPlatform,
    healthSync: injectedHealthSync,
    healthWeek: injectedHealthWeek,
    healthPanelApi: injectedHealthPanel,
    appIconPlatform: injectedAppIcon,
    shareText,
    onSignOut,
    statusBanner,
}: {
    api?: ProfileApi;
    linksApi?: LinksApi;
    linkSource?: LinkSource;
    /** O link de convite que chegou antes do login (DEV-0229); abre o aceite depois do perfil, como o link de agora. */
    pendingInvitationToken?: string;
    assessmentApi?: AssessmentApi;
    photoSource?: PhotoSource;
    workoutsApi?: WorkoutsApi;
    sessionApi?: SessionApi;
    historyApi?: HistoryApi;
    ownPlanApi?: OwnPlanApi;
    mealsApi?: MealsApi;
    mealPhotoSource?: MealPhotoSource;
    progressApi?: ProgressApi;
    /** O plano do cliente (DEV-0237). */
    planApi?: PlanApi;
    accountApi?: AccountApi;
    /** Depois da exclusão da conta (DEV-0164); por padrão, encerra a sessão. */
    onAccountDeleted?: () => void;
    dataExportApi?: DataExportApi;
    /** Quem vê os dados de saúde (DEV-0337). */
    healthConsentsApi?: HealthConsentsApi;
    /** O app de saúde do aparelho (DEV-0321); por padrão, o Apple Saúde ou o Health Connect, pelo módulo nativo. */
    healthPlatform?: HealthPlatform;
    /** A sincronização dos dados de saúde (DEV-0322); por padrão, a do app de saúde acima com o marco no cofre. */
    healthSync?: HealthSync;
    /** O resumo de saúde da semana, para o cartão "Seu dia" (DEV-0323); por padrão, o do health-service. */
    healthWeek?: () => Promise<HealthSummary>;
    /** O resumo de saúde do período e a proteína por dia, para o painel "Saúde" (DEV-0324); por padrão, os das APIs. */
    healthPanelApi?: HealthPanelApi;
    /** O ícone do app, alternativo no Plus (DEV-0349); por padrão, o do módulo nativo. */
    appIconPlatform?: AppIconPlatform;
    /** Compartilhamento do arquivo de dados (DEV-0168); por padrão, o do sistema. */
    shareText?: ShareText;
    /** "Sair", no Perfil e no fim das telas de antes das abas; por padrão, encerra a sessão. */
    onSignOut?: () => void;
    /** Aviso de serviço fora do ar (o app passa o `ServiceStatus`), na aba Hoje e antes das abas. */
    statusBanner?: ReactNode;
}) {
    const { apiFetch, session } = useSession();
    const apis = useMemo<ClientApis>(
        () => ({
            profile: injected ?? profileApiFrom(apiFetch),
            links: injectedLinks ?? linksApiFrom(apiFetch),
            assessments: injectedAssessments ?? assessmentApiFrom(apiFetch),
            photos: photoSource,
            workouts: injectedWorkouts ?? workoutsApiFrom(apiFetch),
            sessions: injectedSessions ?? sessionApiFrom(apiFetch),
            history: injectedHistory ?? historyApiFrom(apiFetch),
            ownPlans: injectedOwnPlans ?? ownPlanApiFrom(apiFetch),
            meals: injectedMeals ?? mealsApiFrom(apiFetch),
            mealPhotos: mealPhotoSource,
            progress: injectedProgress ?? progressApiFrom(apiFetch),
            plan: injectedPlan ?? planApiFrom(apiFetch),
            account: injectedAccount ?? accountApiFrom(apiFetch),
            dataExport: injectedExport ?? dataExportApiFrom(apiFetch),
            healthConsents: injectedHealthConsents ?? healthConsentsApiFrom(apiFetch),
            healthPlatform: injectedHealthPlatform ?? nativeHealthPlatform(),
            healthWeek: injectedHealthWeek ?? (() => fetchMyHealthWeek(apiFetch)),
            healthPanel: injectedHealthPanel ?? healthPanelApiFrom(apiFetch),
            appIcon: injectedAppIcon ?? nativeAppIconPlatform(),
            shareText,
        }),
        [
            apiFetch,
            injected,
            injectedLinks,
            injectedAssessments,
            photoSource,
            injectedWorkouts,
            injectedSessions,
            injectedHistory,
            injectedOwnPlans,
            injectedMeals,
            mealPhotoSource,
            injectedProgress,
            injectedPlan,
            injectedAccount,
            injectedExport,
            injectedHealthConsents,
            injectedHealthPlatform,
            injectedHealthWeek,
            injectedHealthPanel,
            injectedAppIcon,
            shareText,
        ],
    );
    // Uma sincronização por área aberta, com o mesmo app de saúde da tela de conexão.
    const healthSync = useMemo(
        () =>
            injectedHealthSync ??
            createHealthSync({
                platform: apis.healthPlatform,
                send: (days) => syncMyHealthDays(apiFetch, days),
                store: secureSyncMarkerStore(async () => tokenSubject(await session.getAccessToken())),
            }),
        [injectedHealthSync, apis.healthPlatform, apiFetch, session],
    );
    const signOut = onSignOut ?? (() => void session.signOut());
    // Token do convite aberto pelo link (DEV-0042): vale depois do perfil, que o aceite exige.
    const [invitationToken, setInvitationToken] = useState<string | undefined>(pendingInvitationToken);
    const [profile, setProfile] = useState<ClientProfile | null>();
    const [loadError, setLoadError] = useState<string>();
    const [attempt, setAttempt] = useState(0);
    const invitationOpened = useCallback(() => setInvitationToken(undefined), []);

    useEffect(() => {
        let active = true;
        apis.profile.fetchProfile().then(
            (found) => active && setProfile(found),
            (error) => active && setLoadError(messageOf(error)),
        );
        return () => {
            active = false;
        };
    }, [apis.profile, attempt]);

    useEffect(() => {
        const open = (url: string | null | undefined) => {
            const token = tokenFromUrl(url);
            if (token) setInvitationToken(token);
        };
        void linkSource.getInitialURL().then(open, () => undefined);
        const subscription = linkSource.addEventListener('url', (event) => open(event.url));
        return () => subscription.remove();
    }, [linkSource]);

    if (profile) {
        // A sincronização roda com o perfil pronto (o app aberto na área do cliente) e fica atrás da área em construção,
        // como a conexão com o app de saúde (DEV-0321).
        return (
            <HealthSyncProvider sync={healthSync} enabled={showPreviewFeatures()}>
                <ClientTabs
                    apis={apis}
                    profile={profile}
                    onProfileSaved={setProfile}
                    invitationToken={invitationToken}
                    onInvitationOpened={invitationOpened}
                    statusBanner={statusBanner}
                    onSignOut={signOut}
                    onAccountDeleted={onAccountDeleted ?? signOut}
                />
            </HealthSyncProvider>
        );
    }

    // Antes das abas, o aviso de serviço e o "Sair" ficam no fim da tela.
    return (
        <ScreenFooter
            value={
                <>
                    {statusBanner}
                    <Button variant="quiet" onPress={signOut}>
                        Sair
                    </Button>
                </>
            }
        >
            {loadError ? (
                <Screen title="FitHub">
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
                </Screen>
            ) : profile === undefined ? (
                <Screen title="FitHub">
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando seu perfil…
                    </Text>
                </Screen>
            ) : (
                <ProfileFormScreen api={apis.profile} onSaved={setProfile} />
            )}
        </ScreenFooter>
    );
}
