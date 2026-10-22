import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';

export interface RoleDragGeometry {
  width: number;
  height: number;
  left: number;
  top: number;
  host: Element;
  topLayer: boolean;
}

/** Purely visual: never captures pointer events, changes focus or participates in hit testing. */
export function RoleDragOverlay({
  geometry,
  overlayRef,
  name,
  summary,
}: {
  geometry: RoleDragGeometry;
  overlayRef: RefObject<HTMLDivElement | null>;
  name: string;
  summary: string;
}) {
  useLayoutEffect(() => {
    const element = overlayRef.current;
    if (!geometry.topLayer || !element) return;
    // A body portal alone is behind showModal(). A manual popover places the
    // visual above the dialog, outside overflow/transform clipping ancestors.
    element.showPopover();
    return () => {
      if (element.isConnected) element.hidePopover();
    };
  }, [geometry.topLayer, overlayRef]);

  return createPortal(
    <div
      className="role-drag-ghost"
      ref={overlayRef}
      aria-hidden="true"
      popover={geometry.topLayer ? 'manual' : undefined}
      style={{
        width: geometry.width,
        height: geometry.height,
        transform: `translate3d(${geometry.left}px, ${geometry.top}px, 0)`,
      }}
    >
      <strong>{name}</strong>
      <span>{summary}</span>
    </div>,
    geometry.host,
  );
}
