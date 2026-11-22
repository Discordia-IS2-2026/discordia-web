import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ImageViewer } from './ImageViewer';

const url = 'http://storage/discordia-media/attachment/1.png';

const setup = () => {
  const onClose = vi.fn();
  render(<ImageViewer name="foto.png" onClose={onClose} url={url} />);
  const image = screen.getByRole('img', { name: 'foto.png' });
  const scale = () => /scale\(([\d.]+)\)/.exec(image.style.transform)?.[1];
  return { onClose, image, scale };
};

describe('zoom del visor de imágenes', () => {
  it('un clic en la imagen acerca al doble y otro vuelve al tamaño normal, sin cerrar', async () => {
    const { image, scale, onClose } = setup();
    expect(scale()).toBe('1');

    await userEvent.click(image);
    expect(scale()).toBe('2');
    await userEvent.click(image);
    expect(scale()).toBe('1');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('la lupa acerca y aleja', async () => {
    const { scale } = setup();

    await userEvent.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(scale()).toBe('2');
    await userEvent.click(screen.getByRole('button', { name: 'Alejar' }));
    expect(scale()).toBe('1');
  });

  it('la rueda acerca y aleja, entre 1x y 4x', () => {
    const { scale } = setup();
    const stage = screen.getByTestId('image-viewer-stage');

    fireEvent.wheel(stage, { deltaY: -100 });
    expect(scale()).toBe('1.25');
    for (let i = 0; i < 20; i++) fireEvent.wheel(stage, { deltaY: -100 });
    expect(scale()).toBe('4');
    for (let i = 0; i < 20; i++) fireEvent.wheel(stage, { deltaY: 100 });
    expect(scale()).toBe('1');
  });

  it('+, - y 0 desde el teclado', async () => {
    const { scale } = setup();

    await userEvent.keyboard('+');
    expect(scale()).toBe('1.25');
    await userEvent.keyboard('-');
    expect(scale()).toBe('1');
    await userEvent.keyboard('++');
    await userEvent.keyboard('0');
    expect(scale()).toBe('1');
  });

  it('un clic fuera de la imagen cierra', async () => {
    const { onClose } = setup();

    await userEvent.click(screen.getByTestId('image-viewer-stage'));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
