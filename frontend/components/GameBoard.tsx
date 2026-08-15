'use client';

import React from 'react';

export type CellState = 'empty' | 'ship' | 'hit' | 'miss' | 'sunk';

interface GameBoardProps {
  grid: CellState[][];
  onCellClick?: (row: number, col: number) => void;
  showShips?: boolean;
  disabled?: boolean;
  label?: string;
  highlightCell?: { row: number; col: number } | null;
}

export default function GameBoard({
  grid,
  onCellClick,
  showShips = false,
  disabled = false,
  label,
  highlightCell,
}: GameBoardProps) {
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
      <div className="border-2 border-gray-800">
        <div className="flex">
          <div className="w-8"></div>
          {Array.from({ length: 10 }, (_, i) => (
            <div
              key={i}
              className="w-10 h-8 flex items-center justify-center text-sm font-medium"
            >
              {String.fromCharCode(65 + i)}
            </div>
          ))}
        </div>
        {grid.map((row, rowIndex) => (
          <div key={rowIndex} className="flex">
            <div className="w-8 h-10 flex items-center justify-center text-sm font-medium">
              {rowIndex + 1}
            </div>
            {row.map((cell, colIndex) => {
              const isLastMove =
                highlightCell?.row === rowIndex && highlightCell?.col === colIndex;
              return (
                <button
                  key={`${rowIndex}-${colIndex}`}
                  onClick={() => !disabled && onCellClick?.(rowIndex, colIndex)}
                  disabled={disabled || cell === 'hit' || cell === 'miss'}
                  className={`relative w-10 h-10 border ${
                    isLastMove ? 'border-amber-500' : 'border-gray-400'
                  } ${getCellColor(cell)} ${
                    !disabled && cell !== 'hit' && cell !== 'miss'
                      ? 'cursor-pointer transition-colors'
                      : 'cursor-not-allowed opacity-75'
                  } flex items-center justify-center text-lg font-bold ${
                    cell === 'hit' || cell === 'sunk' ? 'text-white' : 'text-gray-700'
                  }`}
                >
                  {getCellContent(cell)}
                  {isLastMove && (
                    <span className="pointer-events-none absolute inset-0 rounded-[1px] ring-2 ring-amber-500 animate-[cellHighlight_0.9s_ease-out]" />
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

