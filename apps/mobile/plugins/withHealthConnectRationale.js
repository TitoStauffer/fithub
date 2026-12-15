// Plugin próprio do app (DEV-0351): a justificativa das permissões do Health Connect abre a tela com o uso dos dados de
// saúde e a política de privacidade, que o Google Play exige, e não a tela principal.
//
// O plugin do `react-native-health-connect` liga as duas entradas da justificativa à MainActivity: a ação
// `ACTION_SHOW_PERMISSIONS_RATIONALE` (até o Android 13) e o alias `ViewPermissionUsageActivity` (a partir do 14). O
// React Native só repassa ao JavaScript o link de um `VIEW` com endereço, e essas entradas não trazem endereço: o app
// abriria na tela principal. Este plugin põe entre elas e o app uma activity mínima, que só reabre a MainActivity com o
// link `fithub://health-connect/rationale` e se fecha; o app trata o link como qualquer outro.
//
// Ele aplica o plugin do pacote por dentro, depois de registrar o próprio ajuste: no Expo, o ajuste registrado por
// último roda primeiro, então o do pacote põe as entradas e este as move. Por isso o `app.json` lista só este plugin.
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');
const withHealthConnect = require('react-native-health-connect/app.plugin');

const RATIONALE_ACTION = 'androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE';
const VIEW_PERMISSION_USAGE_ALIAS = 'ViewPermissionUsageActivity';
const RATIONALE_ACTIVITY = 'HealthConnectRationaleActivity';
/** O link que o app abre na tela da justificativa (`HEALTH_RATIONALE_URL`, em `features/health/healthRationale.ts`). */
const RATIONALE_URL = 'fithub://health-connect/rationale';

const hasAction = (intentFilter, name) =>
    (intentFilter.action ?? []).some((action) => action.$['android:name'] === name);

/** As entradas da justificativa saem da MainActivity e vão para a activity que abre o link. Idempotente. */
function moveRationaleEntries(manifest) {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);

    // Até o Android 13: a ação deixa a MainActivity (com ela nas duas, o Android perguntaria qual abrir).
    mainActivity['intent-filter'] = (mainActivity['intent-filter'] ?? []).filter(
        (intentFilter) => !hasAction(intentFilter, RATIONALE_ACTION),
    );
    const activities = (application.activity ?? []).filter(
        (activity) => activity.$['android:name'] !== `.${RATIONALE_ACTIVITY}`,
    );
    activities.push({
        $: {
            'android:name': `.${RATIONALE_ACTIVITY}`,
            'android:exported': 'true',
            'android:excludeFromRecents': 'true',
            'android:noHistory': 'true',
            'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
        },
        'intent-filter': [{ action: [{ $: { 'android:name': RATIONALE_ACTION } }] }],
    });
    application.activity = activities;

    // A partir do Android 14: o alias, protegido pela permissão que só o sistema tem, aponta para a mesma activity.
    const aliases = application['activity-alias'] ?? [];
    let alias = aliases.find((item) => item.$['android:name'] === VIEW_PERMISSION_USAGE_ALIAS);
    if (!alias) {
        alias = {
            $: {
                'android:name': VIEW_PERMISSION_USAGE_ALIAS,
                'android:exported': 'true',
                'android:permission': 'android.permission.START_VIEW_PERMISSION_USAGE',
            },
            'intent-filter': [
                {
                    action: [{ $: { 'android:name': 'android.intent.action.VIEW_PERMISSION_USAGE' } }],
                    category: [{ $: { 'android:name': 'android.intent.category.HEALTH_PERMISSIONS' } }],
                },
            ],
        };
        aliases.push(alias);
    }
    alias.$['android:targetActivity'] = `.${RATIONALE_ACTIVITY}`;
    application['activity-alias'] = aliases;
    return manifest;
}

/** O código da activity, no pacote da MainActivity, para chamá-la pelo nome. */
function rationaleActivitySource(packageName) {
    return `package ${packageName}

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

// Gerado pelo plugins/withHealthConnectRationale.js (DEV-0351). Não edite: o expo prebuild reescreve.
// Recebe a justificativa das permissões do Health Connect, reabre o app no link da tela e se fecha.
class ${RATIONALE_ACTIVITY} : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("${RATIONALE_URL}"), this, MainActivity::class.java))
        finish()
    }
}
`;
}

function withRationaleActivityFile(config) {
    return withDangerousMod(config, [
        'android',
        async (config) => {
            const mainActivity = await AndroidConfig.Paths.getMainActivityAsync(
                config.modRequest.projectRoot,
            );
            const packageName = /^package\s+([\w.]+)/m.exec(mainActivity.contents)?.[1];
            if (!packageName)
                throw new Error(`Pacote da MainActivity não encontrado em ${mainActivity.path}`);
            fs.writeFileSync(
                path.join(path.dirname(mainActivity.path), `${RATIONALE_ACTIVITY}.kt`),
                rationaleActivitySource(packageName),
            );
            return config;
        },
    ]);
}

function withHealthConnectRationale(config) {
    config = withAndroidManifest(config, (config) => {
        moveRationaleEntries(config.modResults);
        return config;
    });
    config = withRationaleActivityFile(config);
    return withHealthConnect(config);
}

module.exports = withHealthConnectRationale;
module.exports.RATIONALE_URL = RATIONALE_URL;
module.exports.RATIONALE_ACTIVITY = RATIONALE_ACTIVITY;
