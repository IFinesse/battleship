'use client';

import React from 'react';

export type CellState = 'empty' | 'ship' | 'hit' | 'miss' | 'sunk';

export interface Position {
  row: number;
  col: number;
}

/** Cell pixel size, shrunk for larger boards so 30x30/40x40 stay usable without a full redesign. */
export function cellSizeForBoard(boardSize: number): number {
  if (boardSize <= 10) return 40;
  if (boardSize <= 20) return 28;
  if (boardSize <= 30) return 20;
  return 16;
}

interface GameBoardProps {
  grid: CellState[][];
  onCellClick?: (row: number, col: number) => void;
  showShips?: boolean;
  disabled?: boolean;
  label?: string;
  highlightCell?: { row: number; col: number } | null;
  /** Cells to overlay as a drag-preview ghost (e.g. a figure being dragged into place). */
  previewCells?: Position[];
  previewValid?: boolean;
  /** Attached to the div wrapping just the data-cell grid (excludes headers) — lets a drop target compute row/col from pointer position. */
  gridContainerRef?: React.Ref<HTMLDivElement>;
}

export default function GameBoard({
  grid,
  onCellClick,
  showShips = false,
  disabled = false,
  label,
  highlightCell,
  previewCells,
  previewValid = true,
  gridContainerRef,
}: GameBoardProps) {
  const boardSize = grid[0]?.length ?? 10;
  const cellPx = cellSizeForBoard(boardSize);
  const previewSet = new Set((previewCells ?? []).map((c) => `${c.row},${c.col}`));

  const getCellColor = (state: CellState): string => {
    switch (state) {
      case 'hit':
        return 'bg-red-500 hover:bg-red-600';
      case 'miss':
        return 'bg-gray-300';
      case 'ship':
        return showShips ? 'bg-gray-800' : 'bg-blue-50';
      case 'sunk':
        return 'bg-red-700';
      default:
        return 'bg-blue-50 hover:bg-blue-100';
    }
  };

  const getCellContent = (state: CellState): string => {
    switch (state) {
      case 'hit':
        return '✕';
      case 'miss':
        return '○';
      case 'sunk':
        return '✕';
      default:
        return '';
    }
  };

  return (
    <div className="flex flex-col items-center">
      {label && (
        <h3 className="text-lg font-semibold mb-2">{label}</h3>
      )}
      <div className="border-2 border-gray-800 max-w-full overflow-auto">
        <div className="flex">
          <div style={{ width: cellPx * 0.8 }}></div>
          {Array.from({ length: boardSize }, (_, i) => (
            <div
              key={i}
              className="flex items-center justify-center font-medium"
              style={{ width: cellPx, height: cellPx * 0.8, fontSize: Math.min(14, cellPx / 2.5) }}
            >
              {String.fromCharCode(65 + (i % 26))}
            </div>
          ))}
        </div>
        <div ref={gridContainerRef}>
          {grid.map((row, rowIndex) => (
            <div key={rowIndex} className="flex">
              <div
                className="flex items-center justify-center font-medium"
                style={{ width: cellPx * 0.8, height: cellPx, fontSize: Math.min(14, cellPx / 2.5) }}
              >
                {rowIndex + 1}
              </div>
              {row.map((cell, colIndex) => {
                const isLastMove =
                  highlightCell?.row === rowIndex && highlightCell?.col === colIndex;
                const isPreview = previewSet.has(`${rowIndex},${colIndex}`);
                return (
                  <button
                    key={`${rowIndex}-${colIndex}`}
                    onClick={() => !disabled && onCellClick?.(rowIndex, colIndex)}
                    disabled={disabled || cell === 'hit' || cell === 'miss'}
                    className={`relative border ${
                      isLastMove ? 'border-amber-500' : 'border-gray-400'
                    } ${getCellColor(cell)} ${
                      !disabled && cell !== 'hit' && cell !== 'miss'
                        ? 'cursor-pointer transition-colors'
                        : 'cursor-not-allowed opacity-75'
                    } flex items-center justify-center font-bold ${
                      cell === 'hit' || cell === 'sunk' ? 'text-white' : 'text-gray-700'
                    }`}
                    style={{ width: cellPx, height: cellPx, fontSize: Math.min(18, cellPx / 2.2) }}
                  >
                    {getCellContent(cell)}
                    {isLastMove && (
                      <span className="pointer-events-none absolute inset-0 rounded-[1px] ring-2 ring-amber-500 animate-[cellHighlight_0.9s_ease-out]" />
                    )}
                    {isPreview && (
                      <span
                        className={`pointer-events-none absolute inset-0 rounded-[1px] ${
                          previewValid ? 'bg-green-500/50 ring-2 ring-green-600' : 'bg-red-500/50 ring-2 ring-red-600'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
