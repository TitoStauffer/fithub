import { colors } from '@fithub/design-tokens';
import { render, screen } from '@testing-library/react-native';

import type { ClientExercise } from '../../lib/api';
import { ExerciseMedia, GIF_SIZE, hostedGifUrl, videoUrl } from './ExerciseMedia';

const GIF_PATH = '/fithub-exercise-media/0b6f3c2a-6f1e-4c39-9d1b-2f5f6a7e8c90.gif';

const imported: ClientExercise = {
    id: 'e-curl',
    name: 'Rosca direta com barra',
    muscleGroups: ['BICEPS'],
    mediaUrl: GIF_PATH,
    attribution: {
        source: 'exercises-dataset',
        license: 'MIT',
        author: 'Hasan Emir Yıldırım',
        mediaLicense: 'Gym visual',
        mediaAuthor: 'Gym visual',
    },
};

describe('endereço da mídia', () => {
    it('o GIF do catálogo vai na origem do training-service, sem o caminho da API', () => {
        expect(hostedGifUrl(GIF_PATH, 'https://fithub.app/api/training')).toBe(
            `https://fithub.app${GIF_PATH}`,
        );
    });

    it('link de fora, caminho fora do bucket ou nome que não é <uuid>.gif não viram GIF', () => {
        expect(
            hostedGifUrl('https://videos.example/rosca.mp4', 'https://fithub.app/api/training'),
        ).toBeUndefined();
        expect(
            hostedGifUrl(
                '/fithub-photos/0b6f3c2a-6f1e-4c39-9d1b-2f5f6a7e8c90.gif',
                'https://fithub.app/api/training',
            ),
        ).toBeUndefined();
        expect(
            hostedGifUrl('/fithub-exercise-media/rosca.gif', 'https://fithub.app/api/training'),
        ).toBeUndefined();
        expect(hostedGifUrl(undefined, 'https://fithub.app/api/training')).toBeUndefined();
    });

    it('só o link https do personal é vídeo para abrir fora', () => {
        expect(videoUrl('https://videos.example/rosca.mp4')).toBe('https://videos.example/rosca.mp4');
        expect(videoUrl(GIF_PATH)).toBeUndefined();
        expect(videoUrl(undefined)).toBeUndefined();
    });
});

describe('mídia do exercício', () => {
    it('mostra o GIF com o crédito da mídia, no tamanho dele', async () => {
        await render(<ExerciseMedia exercise={imported} size={400} />);

        const gif = screen.getByTestId('exercise-gif');
        expect(gif).toHaveStyle({ width: GIF_SIZE, height: GIF_SIZE });
        expect(screen.getByLabelText('Execução de Rosca direta com barra')).toBeOnTheScreen();
        expect(screen.getByText('© Gym visual')).toBeOnTheScreen();
        expect(screen.queryByTestId('exercise-placeholder')).toBeNull();
    });

    it('menor que o GIF quando quem usa pede', async () => {
        await render(<ExerciseMedia exercise={imported} size={96} />);

        expect(screen.getByTestId('exercise-gif')).toHaveStyle({ width: 96, height: 96 });
    });

    it('sem GIF mostra o ícone com o nome do grupo muscular, e não um espaço vazio', async () => {
        await render(
            <ExerciseMedia
                exercise={{ id: 'e-squat', name: 'Agachamento', muscleGroups: ['QUADRICEPS', 'GLUTES'] }}
            />,
        );

        // O quadro e o ícone nas cores da identidade: destaque suave no fundo, destaque no traço.
        expect(screen.getByLabelText('Sem vídeo; grupo: Quadríceps')).toHaveStyle({
            backgroundColor: colors.accentSoft,
        });
        expect(screen.getByTestId('exercise-group-icon-legs', { includeHiddenElements: true })).toHaveProp(
            'stroke',
            colors.accent,
        );
        expect(screen.getByText('Quadríceps')).toBeOnTheScreen();
        expect(screen.queryByTestId('exercise-gif')).toBeNull();
    });

    it.each([
        ['CALVES', 'legs'],
        ['GLUTES', 'legs'],
        ['CHEST', 'arms'],
        ['BACK', 'arms'],
        ['SHOULDERS', 'arms'],
        ['ABS', 'body'],
        ['LOWER_BACK', 'body'],
        ['FULL_BODY', 'body'],
    ] as const)('o grupo %s ganha o ícone da família %s', async (group, family) => {
        await render(<ExerciseMedia exercise={{ id: 'e', name: 'Exercício', muscleGroups: [group] }} />);

        expect(
            screen.getByTestId(`exercise-group-icon-${family}`, { includeHiddenElements: true }),
        ).toBeOnTheScreen();
    });

    it('com 96, o tamanho da lista do treino, o nome do grupo ainda aparece', async () => {
        await render(
            <ExerciseMedia
                exercise={{ id: 'e-squat', name: 'Agachamento', muscleGroups: ['CALVES'] }}
                size={96}
            />,
        );

        expect(screen.getByText('Panturrilhas')).toBeOnTheScreen();
    });

    it('o link do personal não vira GIF: o lugar fica com o ícone do grupo', async () => {
        await render(
            <ExerciseMedia
                exercise={{
                    id: 'e-own',
                    name: 'Remada do personal',
                    muscleGroups: ['BACK'],
                    mediaUrl: 'https://videos.example/remada.mp4',
                }}
            />,
        );

        expect(screen.getByLabelText('Sem vídeo; grupo: Costas')).toBeOnTheScreen();
        expect(screen.queryByTestId('exercise-gif')).toBeNull();
    });

    it('sem grupo nem mídia (exercício indisponível) ainda mostra o ícone', async () => {
        await render(
            <ExerciseMedia exercise={{ id: 'e-x', name: 'Exercício indisponível', muscleGroups: [] }} />,
        );

        expect(screen.getByLabelText('Sem vídeo')).toBeOnTheScreen();
        expect(
            screen.getByTestId('exercise-group-icon-body', { includeHiddenElements: true }),
        ).toBeOnTheScreen();
    });

    it('na miniatura o ícone vai sem o nome do grupo, que não caberia', async () => {
        await render(
            <ExerciseMedia
                exercise={{ id: 'e-squat', name: 'Agachamento', muscleGroups: ['CALVES'] }}
                size={72}
            />,
        );

        expect(screen.getByLabelText('Sem vídeo; grupo: Panturrilhas')).toBeOnTheScreen();
        expect(screen.queryByText('Panturrilhas')).toBeNull();
    });
});
