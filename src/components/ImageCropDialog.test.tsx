import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ImageCropDialog } from './ImageCropDialog';

const pixels = { x: 4, y: 8, width: 200, height: 200 };

// jsdom no mide: el recortador falso entrega un recorte al montar y muestra sus props.
vi.mock('react-easy-crop', async () => {
  const { useEffect } = await import('react');
  function FakeCropper(props: {
    aspect: number;
    cropShape: string;
    zoom: number;
    zoomWithScroll?: boolean;
    onCropComplete?: (area: unknown, croppedPixels: unknown) => void;
  }) {
    useEffect(() => {
      props.onCropComplete?.({}, { x: 4, y: 8, width: 200, height: 200 });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
      <div
        data-aspect={props.aspect}
        data-scroll={String(props.zoomWithScroll)}
        data-shape={props.cropShape}
        data-testid="cropper"
        data-zoom={props.zoom}
      />
    );
  }
  return { default: FakeCropper };
});

const renderDialog = (overrides: Partial<Parameters<typeof ImageCropDialog>[0]> = {}) => {
  const onApply = vi.fn();
  const onCancel = vi.fn();
  render(
    <ImageCropDialog
      aspect={16 / 9}
      imageSrc="blob:original"
      onApply={onApply}
      onCancel={onCancel}
      shape="rect"
      title="Recortar banner"
      {...overrides}
    />,
  );
  return { onApply, onCancel };
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
});

describe('ImageCropDialog', () => {
  it('opens as a modal dialog with the focus on the labelled zoom slider', () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Recortar banner' })).toBeVisible();
    const zoom = screen.getByRole('slider', { name: 'Zoom' });
    expect(zoom).toHaveFocus();
    expect(zoom).toHaveAttribute('aria-valuetext', '100%');
    expect(screen.getByTestId('cropper').dataset.scroll).toBe('true');
  });

  it('the slider drives the zoom of the cropper', () => {
    renderDialog();
    fireEvent.change(screen.getByRole('slider', { name: 'Zoom' }), { target: { value: '2.5' } });
    expect(screen.getByTestId('cropper').dataset.zoom).toBe('2.5');
    expect(screen.getByRole('slider', { name: 'Zoom' })).toHaveAttribute('aria-valuetext', '250%');
  });

  it('Aplicar hands over the crop in pixels of the original image', async () => {
    const { onApply, onCancel } = renderDialog({ aspect: 1, shape: 'round' });
    expect(screen.getByTestId('cropper').dataset.shape).toBe('round');
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(pixels));
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('Cancelar and Escape cancel without applying', () => {
    const { onApply, onCancel } = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    const escape = new Event('cancel', { cancelable: true });
    fireEvent(screen.getByRole('dialog', { name: 'Recortar banner' }), escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onApply).not.toHaveBeenCalled();
  });
});
