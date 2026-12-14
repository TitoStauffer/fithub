import { colors } from '@fithub/design-tokens';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// DEV-0348: o ícone do app é a variante principal do pacote de marca (maçã com halter). O build nativo só lê o
// app.json, então o teste confere que ele aponta para os arquivos certos, que existem, nas cores da paleta.
const root = join(__dirname, '..');
const config = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')) as {
    expo: {
        icon?: string;
        android?: {
            adaptiveIcon?: { foregroundImage?: string; monochromeImage?: string; backgroundColor?: string };
        };
    };
};

// Largura e altura de um PNG: ficam no cabeçalho IHDR, nos bytes 16 a 23 (inteiros de 32 bits, big-endian).
function pngSize(file: string): { width: number; height: number } {
    const bytes = readFileSync(join(root, file));
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('ícone do app', () => {
    it('usa o ícone de 1024 da variante principal', () => {
        expect(config.expo.icon).toBe('./assets/icon.png');
        expect(existsSync(join(root, 'assets', 'icon.png'))).toBe(true);
        // O tamanho do arquivo para o qual o app.json aponta, não só o nome: 1024 x 1024.
        expect(pngSize(config.expo.icon ?? '')).toEqual({ width: 1024, height: 1024 });
    });

    it('no Android, o ícone adaptativo tem a frente, a versão monocromática e o fundo no destaque da paleta', () => {
        const adaptive = config.expo.android?.adaptiveIcon;
        expect(adaptive?.foregroundImage).toBe('./assets/adaptive-icon-foreground.png');
        expect(adaptive?.monochromeImage).toBe('./assets/adaptive-icon-monochrome.png');
        expect(adaptive?.backgroundColor).toBe(colors.accent);
        expect(existsSync(join(root, 'assets', 'adaptive-icon-foreground.png'))).toBe(true);
        expect(existsSync(join(root, 'assets', 'adaptive-icon-monochrome.png'))).toBe(true);
        // A densidade xxxhdpi do pacote: 432 x 432, das quais o expo prebuild gera as outras.
        expect(pngSize(adaptive?.foregroundImage ?? '')).toEqual({ width: 432, height: 432 });
        expect(pngSize(adaptive?.monochromeImage ?? '')).toEqual({ width: 432, height: 432 });
    });
});
