import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ExerciseMedia } from './ExerciseMedia';
import { hostedGifUrl, videoUrl } from './mediaUrl';

const GIF = '/fithub-exercise-media/0193a1b2-0000-7000-8000-000000000001.gif';

const squat = {
    name: 'Agachamento livre',
    mediaUrl: GIF,
    muscleGroups: ['QUADRICEPS' as const],
    attribution: {
        source: 'exercises-dataset',
        license: 'MIT',
        author: 'Hasan Emir Yıldırım',
        mediaLicense: 'Gym visual',
        mediaAuthor: 'Gym visual',
    },
};

describe('endereço da mídia do exercício', () => {
    it('o GIF do catálogo vai na origem do training-service, sem o caminho da API', () => {
        expect(hostedGifUrl(GIF, 'https://fithub.example/api/training')).toBe(`https://fithub.example${GIF}`);
    });

    it('só o GIF do bucket das mídias é GIF: outro caminho, outro arquivo ou link de fora não', () => {
        expect(hostedGifUrl('/outro-bucket/0193a1b2-0000-7000-8000-000000000001.gif')).toBeUndefined();
        expect(
            hostedGifUrl('/fithub-exercise-media/0193a1b2-0000-7000-8000-000000000001.png'),
        ).toBeUndefined();
        expect(hostedGifUrl(`https://youtu.be/x${GIF}`)).toBeUndefined();
        expect(hostedGifUrl(null)).toBeUndefined();
    });

    it('o link de vídeo é só o https do personal, nunca o caminho do GIF', () => {
        expect(videoUrl('https://youtu.be/abc')).toBe('https://youtu.be/abc');
        expect(videoUrl(GIF)).toBeUndefined();
        expect(videoUrl(null)).toBeUndefined();
    });
});

describe('mídia do exercício', () => {
    it('mostra o GIF no tamanho dele, nunca esticado, com o crédito da mídia junto', () => {
        render(<ExerciseMedia exercise={squat} size={400} />);

        const gif = screen.getByRole('img', { name: 'Execução de Agachamento livre' });
        expect(gif).toHaveAttribute('src', `http://localhost:8083${GIF}`);
        expect(gif).toHaveAttribute('width', '180');
        expect(gif).toHaveAttribute('height', '180');
        expect(screen.getByText('© Gym visual')).toBeInTheDocument();
    });

    it('sem GIF mostra o ícone com o nome do grupo muscular, e não um espaço vazio', () => {
        render(<ExerciseMedia exercise={{ ...squat, mediaUrl: 'https://youtu.be/abc' }} />);

        expect(screen.queryByRole('img', { name: /Execução/ })).not.toBeInTheDocument();
        const placeholder = screen.getByRole('img', { name: 'Sem vídeo; grupo: Quadríceps' });
        expect(placeholder).toHaveStyle({ width: '180px', height: '180px' });
        // Nas cores da identidade: o quadro no destaque suave, e o ícone na cor do texto sobre ele.
        expect(placeholder).toHaveClass('bg-accent', 'text-accent-foreground');
        expect(screen.getByTestId('exercise-group-icon-legs')).toHaveAttribute('stroke', 'currentColor');
        expect(screen.getByText('Quadríceps')).toBeInTheDocument();
        expect(screen.queryByText('© Gym visual')).not.toBeInTheDocument();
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
    ] as const)('o grupo %s ganha o ícone da família %s', (group, family) => {
        render(<ExerciseMedia exercise={{ name: 'Exercício', muscleGroups: [group] }} />);

        expect(screen.getByTestId(`exercise-group-icon-${family}`)).toBeInTheDocument();
    });

    it('com 96 o nome do grupo ainda aparece; abaixo, só no rótulo', () => {
        render(<ExerciseMedia exercise={{ ...squat, mediaUrl: null }} size={96} />);
        expect(screen.getByText('Quadríceps')).toBeInTheDocument();
    });

    it('na miniatura o nome do grupo fica só no rótulo; sem grupo, só "Sem vídeo"', () => {
        const { unmount } = render(<ExerciseMedia exercise={{ ...squat, mediaUrl: null }} size={48} />);
        expect(screen.getByRole('img', { name: 'Sem vídeo; grupo: Quadríceps' })).toBeInTheDocument();
        expect(screen.queryByText('Quadríceps')).not.toBeInTheDocument();
        unmount();

        render(<ExerciseMedia exercise={{ name: 'Exercício indisponível', muscleGroups: [] }} />);
        expect(screen.getByRole('img', { name: 'Sem vídeo' })).toBeInTheDocument();
        expect(screen.getByTestId('exercise-group-icon-body')).toBeInTheDocument();
    });
});
