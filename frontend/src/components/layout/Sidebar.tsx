import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Layers,
  PlusCircle,
  Activity,
  LogOut,
  Cpu,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ onCloseMobile }) => {
  const { user, logout } = useAuth();

  const navItems = [
    { label: 'Overview', to: '/dashboard', icon: LayoutDashboard },
    { label: 'Jobs', to: '/jobs', icon: Layers },
    { label: 'New Job', to: '/jobs/new', icon: PlusCircle },
    { label: 'Monitoring', to: '/monitoring', icon: Activity },
  ];

  return (
    <aside className="w-64 h-full bg-stone-950 border-r border-stone-800/80 flex flex-col flex-shrink-0 select-none">
      {/* Brand Header */}
      <div className="h-16 px-6 flex items-center justify-between border-b border-stone-800/80">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-sm shadow-amber-950/50">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-base tracking-tight text-stone-100 flex items-center gap-2">
              DevFlow
              <span className="text-[10px] uppercase font-mono tracking-wider px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-800/60 text-amber-400 font-semibold">
                v1.0
              </span>
            </h1>
            <p className="text-[11px] text-stone-400 font-medium">Distributed Queue</p>
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-6 space-y-1.5 overflow-y-auto">
        <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-stone-500 font-mono">
          Platform
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20 font-semibold'
                    : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/60'
                }`
              }
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        <div className="pt-6 px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-stone-500 font-mono">
          Infrastructure
        </div>
        <a
          href="/health"
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium text-stone-400 hover:text-stone-200 hover:bg-stone-900/60 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Activity className="w-4 h-4 text-amber-400" />
            <span>Health Endpoint</span>
          </div>
          <ExternalLink className="w-3.5 h-3.5 text-stone-500" />
        </a>
      </nav>

      {/* User Section & Logout */}
      <div className="p-3 border-t border-stone-800/80 bg-stone-950/80">
        <div className="p-2 rounded-lg bg-stone-900/70 border border-stone-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-stone-800 border border-stone-700 flex items-center justify-center font-bold text-xs text-amber-300 flex-shrink-0">
              {user?.name ? user.name[0].toUpperCase() : user?.email[0].toUpperCase() || 'U'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-stone-200 truncate">
                {user?.name || user?.email.split('@')[0]}
              </p>
              <p className="text-[11px] text-stone-400 truncate">{user?.email}</p>
            </div>
          </div>
          <button
            onClick={logout}
            title="Sign Out"
            className="text-stone-400 hover:text-rose-400 p-1.5 rounded-md hover:bg-rose-950/40 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
