// Plugin próprio do app (DEV-0321): o Health Connect (`react-native-health-connect`) exige o Android 8.0 (API 26), e o
// React Native do SDK 58 do Expo parte da API 24. Sem isto, o build Android quebra na junção dos manifestos. O Expo lê o
// `android.minSdkVersion` do `gradle.properties` gerado no prebuild; o plugin só sobe o mínimo, nunca o desce.
const { withGradleProperties } = require('expo/config-plugins');

const HEALTH_CONNECT_MIN_SDK = 26;

function withHealthConnectMinSdk(config) {
    return withGradleProperties(config, (gradle) => {
        const properties = gradle.modResults;
        const current = properties.find(
            (item) => item.type === 'property' && item.key === 'android.minSdkVersion',
        );
        if (!current) {
            properties.push({
                type: 'property',
                key: 'android.minSdkVersion',
                value: String(HEALTH_CONNECT_MIN_SDK),
            });
        } else if (Number(current.value) < HEALTH_CONNECT_MIN_SDK) {
            current.value = String(HEALTH_CONNECT_MIN_SDK);
        }
        return gradle;
    });
}

module.exports = withHealthConnectMinSdk;
module.exports.HEALTH_CONNECT_MIN_SDK = HEALTH_CONNECT_MIN_SDK;
