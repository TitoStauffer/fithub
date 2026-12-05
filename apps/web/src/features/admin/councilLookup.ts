/**
 * Consulta pública de cada conselho (DEV-0269), conferida nos sites oficiais em 02/12/2026: a "Pesquisa de Registrados" do
 * CONFEF, que cobre os CREFs, e a "Consulta Nacional de Nutricionistas" do CFN, que cobre os CRNs. O admin busca pelo
 * nome ou pelo número que a tela mostra.
 */
export const COUNCIL_LOOKUP: Record<string, string> = {
    CREF: 'https://www.confef.org.br/registrados/',
    CRN: 'https://cnn.cfn.org.br/application/index/consulta-nacional',
};

export const PROFESSIONAL_TYPES: Record<string, string> = {
    PERSONAL: 'Personal',
    NUTRITIONIST: 'Nutricionista',
};
