import React, { useState } from 'react';
import { ExecutionLog } from '../../types/api';
import {
  CheckCircle2,
  AlertOctagon,
  Info,
  Clock,
  Layers,
  Play,
  RefreshCw,
  Ban,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';

interface ExecutionTimelineProps {
  logs: ExecutionLog[];
}

export const ExecutionTimeline: React.FC<ExecutionTimelineProps> = ({ logs }) => {
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedLogs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getEventStyle = (log: ExecutionLog) => {
    const msg = log.message.toLowerCase();

    if (msg.includes('cancelled')) {
      return {
        icon: Ban,
        color: 'text-stone-400',
        bg: 'bg-stone-900 border-stone-700',
      };
    }
    if (msg.includes('completed')) {
      return {
        icon: CheckCircle2,
        color: 'text-amber-400',
        bg: 'bg-amber-950/80 border-amber-800/80',
      };
    }
    if (log.level === 'ERROR' || msg.includes('permanently failed')) {
      return {
        icon: AlertOctagon,
        color: 'text-rose-400',
        bg: 'bg-rose-950/80 border-rose-800/80',
      };
    }
    if (log.level === 'WARN' || msg.includes('retry scheduled') || msg.includes('failed attempt')) {
      return {
        icon: RefreshCw,
        color: 'text-orange-400',
        bg: 'bg-orange-950/80 border-orange-800/80',
      };
    }
    if (msg.includes('processing started') || msg.includes('retry execution started')) {
      return {
        icon: Play,
        color: 'text-yellow-400',
        bg: 'bg-yellow-950/80 border-yellow-800/80',
      };
    }
    if (msg.includes('enqueued into redis')) {
      return {
        icon: Layers,
        color: 'text-amber-300',
        bg: 'bg-stone-900 border-amber-800/60',
      };
    }
    if (msg.includes('created')) {
      return {
        icon: Clock,
        color: 'text-stone-400',
        bg: 'bg-stone-900 border-stone-700',
      };
    }

    return {
      icon: Info,
      color: 'text-stone-400',
      bg: 'bg-stone-900 border-stone-700',
    };
  };

  if (!logs || logs.length === 0) {
    return (
      <div className="py-8 text-center text-stone-500 text-sm font-mono">
        No execution logs recorded yet.
      </div>
    );
  }

  return (
    <div className="relative pl-6 space-y-6 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-[2px] before:bg-stone-800">
      {logs.map((log) => {
        const style = getEventStyle(log);
        const Icon = style.icon;
        const hasMetadata = log.metadata && Object.keys(log.metadata).length > 0;
        const isExpanded = !!expandedLogs[log.id];

        const date = new Date(log.createdAt);
        const formattedTime = date.toLocaleTimeString('en-US', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        const formattedDate = date.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        });
        const ms = date.getMilliseconds().toString().padStart(3, '0');

        return (
          <div key={log.id} className="relative group">
            {/* Timeline Node Icon */}
            <div
              className={`absolute -left-[30px] top-1 w-6 h-6 rounded-full border flex items-center justify-center ${style.bg} ${style.color} shadow-md`}
            >
              <Icon className="w-3.5 h-3.5" />
            </div>

            {/* Event Content Box */}
            <div className="bg-stone-900/60 border border-stone-800/80 rounded-lg p-3.5 hover:border-stone-700/80 transition-all">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded font-bold ${
                        log.level === 'ERROR'
                          ? 'bg-rose-950 text-rose-400 border border-rose-800/60'
                          : log.level === 'WARN'
                          ? 'bg-orange-950 text-orange-400 border border-orange-800/60'
                          : 'bg-stone-800 text-stone-400 border border-stone-700'
                      }`}
                    >
                      {log.level}
                    </span>
                    <span className="text-xs font-mono text-stone-400">
                      {formattedDate} {formattedTime}.{ms}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-stone-200 leading-snug">
                    {log.message}
                  </p>
                </div>

                {hasMetadata && (
                  <button
                    onClick={() => toggleExpand(log.id)}
                    className="text-xs text-stone-400 hover:text-amber-300 flex items-center gap-1 px-2 py-1 rounded bg-stone-800/50 hover:bg-stone-800 transition-colors flex-shrink-0 font-mono"
                  >
                    <span>{isExpanded ? 'Hide Payload' : 'Inspect'}</span>
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              {/* Collapsible Metadata Viewer */}
              {hasMetadata && isExpanded && (
                <div className="mt-3 pt-3 border-t border-stone-800/80">
                  <p className="text-[10px] uppercase font-mono text-stone-500 font-semibold mb-1">
                    Log Metadata
                  </p>
                  <pre className="p-2.5 rounded bg-stone-950 border border-stone-800/80 text-[11px] font-mono text-stone-300 overflow-x-auto leading-relaxed">
                    {JSON.stringify(log.metadata, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
