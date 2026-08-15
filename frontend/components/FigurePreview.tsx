'use client';

import React from 'react';

export interface Position {
  row: number;
  col: number;
}

interface FigurePreviewProps {
  cells: Position[];
  cellPx?: number;
  color?: string;
}

/** Renders a shape's cells as a small bordered mini-grid, sized to its own bounding box. */
export default function FigurePreview({ cells, cellPx = 14, color = 'bg-gray-800' }: FigurePreviewProps) {
  if (cells.length === 0) return null;

  const maxRow = Math.max(...cells.map((c) => c.row));
  const maxCol = Math.max(...cells.map((c) => c.col));
  const filled = new Set(cells.map((c) => `${c.row},${c.col}`));

  return (
    <div
      className="grid gap-[1px]"
      style={{
        gridTemplateColumns: `repeat(${maxCol + 1}, ${cellPx}px)`,
        gridTemplateRows: `repeat(${maxRow + 1}, ${cellPx}px)`,
      }}
    >
      {Array.from({ length: maxRow + 1 }, (_, row) =>
        Array.from({ length: maxCol + 1 }, (_, col) => {
          const isFilled = filled.has(`${row},${col}`);
          return (
            <div
              key={`${row}-${col}`}
              className={isFilled ? `${color} rounded-[1px]` : ''}
              style={{ width: cellPx, height: cellPx }}
            />
          );
        }),
      )}
    </div>
  );
}
