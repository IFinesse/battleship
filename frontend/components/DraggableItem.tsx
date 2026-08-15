'use client';

import React from 'react';
import { useDraggable } from '@dnd-kit/core';

interface DraggableItemProps {
  id: string;
  data?: Record<string, unknown>;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}

export default function DraggableItem({ id, data, disabled, children, className }: DraggableItemProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id, data, disabled });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`${className ?? ''} ${isDragging ? 'opacity-30' : ''} ${disabled ? '' : 'cursor-grab active:cursor-grabbing'}`}
    >
      {children}
    </div>
  );
}
