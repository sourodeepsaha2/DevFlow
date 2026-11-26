import React from 'react';
import { JobPriority } from '../../types/api';
import { Flame, ArrowUp, Minus, ArrowDown } from 'lucide-react';

interface PriorityBadgeProps {
  priority: JobPriority;
  size?: 'sm' | 'md';
}

export const PriorityBadge: React.FC<PriorityBadgeProps> = ({ priority, size = 'md' }) => {
  const configs: Record<
    JobPriority,
    { label: string; bg: string; text: string; border: string; icon: React.ElementType }
  > = {
    CRITICAL: {
      label: 'Critical',
      bg: 'bg-rose-950/40',
      text: 'text-rose-400',
      border: 'border-rose-800/60',
      icon: Flame,
    },
    HIGH: {
      label: 'High',
      bg: 'bg-amber-950/40',
      text: 'text-amber-400',
      border: 'border-amber-800/50',
      icon: ArrowUp,
    },
    NORMAL: {
      label: 'Normal',
      bg: 'bg-stone-800/50',
      text: 'text-stone-300',
      border: 'border-stone-700/60',
      icon: Minus,
    },
    LOW: {
      label: 'Low',
      bg: 'bg-stone-900/40',
      text: 'text-stone-400',
      border: 'border-stone-800/50',
      icon: ArrowDown,
    },
  };

  const config = configs[priority] || configs.NORMAL;
  const Icon = config.icon;
  const sizeClasses =
    size === 'sm' ? 'px-2 py-0.5 text-xs gap-1' : 'px-2.5 py-1 text-xs gap-1.5';

  return (
    <span
      className={`inline-flex items-center font-medium rounded border ${config.bg} ${config.text} ${config.border} ${sizeClasses}`}
    >
      <Icon className="w-3 h-3 flex-shrink-0" />
      <span>{config.label}</span>
    </span>
  );
};
