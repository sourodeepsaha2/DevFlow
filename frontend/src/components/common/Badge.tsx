import React from 'react';
import { JobStatus } from '../../types/api';
import {
  Clock,
  Layers,
  Play,
  CheckCircle2,
  AlertOctagon,
  RefreshCw,
  Ban,
} from 'lucide-react';

interface BadgeProps {
  status: JobStatus;
  size?: 'sm' | 'md';
}

export const Badge: React.FC<BadgeProps> = ({ status, size = 'md' }) => {
  const configs: Record<
    JobStatus,
    { label: string; bg: string; text: string; border: string; icon: React.ElementType }
  > = {
    PENDING: {
      label: 'Pending',
      bg: 'bg-stone-800/60',
      text: 'text-stone-300',
      border: 'border-stone-700/60',
      icon: Clock,
    },
    QUEUED: {
      label: 'Queued',
      bg: 'bg-amber-950/40',
      text: 'text-amber-300',
      border: 'border-amber-800/50',
      icon: Layers,
    },
    PROCESSING: {
      label: 'Processing',
      bg: 'bg-yellow-950/50',
      text: 'text-yellow-300',
      border: 'border-yellow-700/60',
      icon: Play,
    },
    COMPLETED: {
      label: 'Completed',
      bg: 'bg-emerald-950/40',
      text: 'text-emerald-300',
      border: 'border-emerald-800/50',
      icon: CheckCircle2,
    },
    FAILED: {
      label: 'Failed',
      bg: 'bg-rose-950/40',
      text: 'text-rose-300',
      border: 'border-rose-800/50',
      icon: AlertOctagon,
    },
    RETRYING: {
      label: 'Retrying',
      bg: 'bg-orange-950/40',
      text: 'text-orange-300',
      border: 'border-orange-800/50',
      icon: RefreshCw,
    },
    CANCELLED: {
      label: 'Cancelled',
      bg: 'bg-stone-900/60',
      text: 'text-stone-400',
      border: 'border-stone-800/60',
      icon: Ban,
    },
  };

  const config = configs[status] || configs.PENDING;
  const Icon = config.icon;
  const sizeClasses =
    size === 'sm' ? 'px-2 py-0.5 text-xs gap-1' : 'px-2.5 py-1 text-xs gap-1.5';

  return (
    <span
      className={`inline-flex items-center font-medium rounded-full border ${config.bg} ${config.text} ${config.border} ${sizeClasses}`}
    >
      <Icon className={`w-3.5 h-3.5 ${status === 'PROCESSING' || status === 'RETRYING' ? 'animate-spin' : ''}`} />
      <span>{config.label}</span>
    </span>
  );
};
