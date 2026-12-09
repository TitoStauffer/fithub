package com.fithub.health.domain.consent;

/**
 * Termo dos dados de saúde, com versão própria (DEV-0317, FR-68, ADR-019, item 5). O cliente o aceita ao ligar o aceite
 * de cada profissional. O texto é o mesmo de {@code docs/00-oficial/legal/termo-dados-de-saude.md}; mudar um exige
 * mudar o outro, com versão nova, e o aceite com a versão antiga passa a ser recusado.
 */
public final class HealthDataTerms {

    public static final String CURRENT_VERSION = "v1";

    public static final String CURRENT_TEXT = """
            Ao ligar, você autoriza este profissional a ver os totais de saúde que o FitHub guarda do seu celular: \
            passos, distância, calorias ativas, sono, frequência cardíaca e atividades, conforme o tipo de \
            profissional. Vale para todos os dias guardados, inclusive os de antes de ligar. Você pode desligar a \
            qualquer hora, sem encerrar o vínculo, e o fim do vínculo desliga sozinho. Os totais ficam guardados por \
            13 meses e não são usados em publicidade nem em métricas do FitHub, nem vendidos ou compartilhados com \
            mais ninguém.""";

    private HealthDataTerms() {}

    public static boolean isCurrent(String version) {
        return CURRENT_VERSION.equals(version);
    }
}
