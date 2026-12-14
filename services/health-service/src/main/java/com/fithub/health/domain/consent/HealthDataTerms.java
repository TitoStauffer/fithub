package com.fithub.health.domain.consent;

/**
 * Termo dos dados de saúde, com versão própria (DEV-0317, FR-68, ADR-019, item 5). O cliente o aceita ao ligar o aceite
 * de cada profissional. O texto é o mesmo de {@code docs/00-oficial/legal/termo-dados-de-saude.md}; mudar um exige
 * mudar o outro, com versão nova, e o aceite com a versão antiga passa a ser recusado. O aceite já ligado continua
 * valendo com a versão dele, que fica gravada; o cliente vê o texto novo quando liga de novo (v2: DEV-0328).
 */
public final class HealthDataTerms {

    public static final String CURRENT_VERSION = "v2";

    public static final String CURRENT_TEXT = """
            Ao ligar, você autoriza este profissional a ver os totais por dia que o FitHub lê do Apple Saúde ou do \
            Health Connect do seu celular. O personal vê passos, distância, calorias ativas, sono, frequência \
            cardíaca e atividades; a nutricionista vê só passos, calorias ativas e sono. Vale para todos os dias \
            guardados, inclusive os de antes de ligar. O FitHub só lê: nada é escrito no seu app de saúde. Você pode \
            desligar a qualquer hora em "Quem vê seus dados de saúde", no Perfil, sem encerrar o vínculo, e o fim do \
            vínculo desliga sozinho. Os totais ficam guardados por 13 meses, ou até você excluir a conta, e não são \
            usados em publicidade nem em métricas do FitHub, nem vendidos ou compartilhados com mais ninguém além dos \
            profissionais que você aceitar.""";

    private HealthDataTerms() {}

    public static boolean isCurrent(String version) {
        return CURRENT_VERSION.equals(version);
    }
}
