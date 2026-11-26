import React from 'react';
import { Menu, RefreshCw, Cpu } from 'lucide-react';

interface HeaderProps {
  title: string;
  subtitle?: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  onOpenMobile?: () => void;
  actions?: React.ReactNode;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  subtitle,
  onRefresh,
  isRefreshing = false,
  onOpenMobile,
  actions,
}) => {
  return (
    <header className="h-16 px-6 bg-stone-950/75 border-b border-stone-800/80 flex items-center justify-between backdrop-blur-md sticky top-0 z-20">
      <div className="flex items-center gap-3">
        {onOpenMobile && (
          <button
            onClick={onOpenMobile}
            className="md:hidden text-stone-400 hover:text-white p-1.5 rounded-lg border border-stone-800"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div>
          <h2 className="text-base font-semibold text-stone-100 flex items-center gap-2">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-stone-400 hidden sm:block">{subtitle}</p>}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {/* Live System Indicator */}
        <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-full bg-stone-900 border border-stone-800 text-[11px] font-mono text-stone-400">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shadow-sm shadow-amber-500/50" />
          <Cpu className="w-3.5 h-3.5 text-stone-400" />
          <span>BullMQ Polling</span>
        </div>

        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh Data"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-300 hover:text-stone-100 bg-stone-900 hover:bg-stone-800 border border-stone-800 rounded-lg transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-amber-400' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        )}

        {actions}
      </div>
    </header>
  );
};
