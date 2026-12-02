/**
 * Número de medida como o produto escreve (DEV-0221): vírgula decimal e sem separador de milhar, igual ao app
 * ("64,5 kg", "26,1%"). Sem valor, texto vazio.
 */
export function measureText(value: number | null | undefined): string {
    return value === null || value === undefined ? '' : String(value).replace('.', ',');
}
