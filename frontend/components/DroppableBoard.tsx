'use client';

import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import GameBoard, { CellState, Position } from './GameBoard';

export const BOARD_DROPPABLE_ID = 'board';

interface DroppableBoardProps {
  grid: CellState[][];
  label?: string;
  previewCells?: Position[];
  previewValid?: boolean;
  /** Also receives the grid container node, so the parent can read its bounding rect for drop-position math. */
  containerRef?: React.RefObject<HTMLDivElement | null>;
}

/**
 * Wraps GameBoard as a single dnd-kit droppable surface (not one droppable
 * per cell — with a 40x40 board that's 1600 potential targets, which is both
 * a performance and a precision problem). The consumer computes the target
 * cell from the dragged item's rect relative to this droppable's rect.
 */
export default function DroppableBoard({ grid, label, previewCells, previewValid, containerRef }: DroppableBoardProps) {
  const { setNodeRef } = useDroppable({ id: BOARD_DROPPABLE_ID });

  const mergedRef = (node: HTMLDivElement | null) => {
    setNodeRef(node);
    if (containerRef) {
      containerRef.current = node;
    }
  };

  return (
    <GameBoard
      grid={grid}
      showShips={true}
      disabled={true}
      label={label}
      previewCells={previewCells}
      previewValid={previewValid}
      gridContainerRef={mergedRef}
    />
  );
}
