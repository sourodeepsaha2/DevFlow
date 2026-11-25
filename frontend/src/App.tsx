import { useEffect, useState } from 'react';
import { Activity, Database, Server, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';

interface HealthData {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  environment: string;
  services: {
    api: { status: string; uptime: number };
    database: { status: string; latencyMs?: number; error?: string };
    redis: { status: string; latencyMs?: number; error?: string };
  };
}

export default function App() {
  const [health, setHealth] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/health');
      const data = await res.json();
      setHealth(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reach API server');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, 10000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between">
      <header className="border-b border-slate-800 bg-slate-900/50 backdrop-blur px-6 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold">
            DF
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-white">DevFlow</h1>
            <p className="text-xs text-slate-400">Distributed Job Processing Platform</p>
          </div>
        </div>
        <div className="flex items-center space-x-4">
          <span className="text-xs px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
            Day 1 Foundation
          </span>
          <button
            onClick={fetchHealth}
            disabled={loading}
            className="flex items-center space-x-2 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-12 w-full flex-1">
        <div className="mb-8">
          <h2 className="text-2xl font-bold tracking-tight text-white mb-2">Infrastructure & System Health</h2>
          <p className="text-sm text-slate-400">
            Real-time status of DevFlow API server, PostgreSQL database, and Redis cache/queue backing store.
          </p>
        </div>

        {error && (
          <div className="p-4 mb-6 rounded-lg bg-red-950/50 border border-red-800/60 text-red-300 text-sm flex items-center space-x-3">
            <XCircle className="w-5 h-5 flex-shrink-0" />
            <span>Error connecting to backend: {error}</span>
          </div>
        )}

        {health && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* API Server Card */}
            <div className="p-6 rounded-xl bg-slate-900/80 border border-slate-800 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="p-2.5 rounded-lg bg-blue-500/10 text-blue-400">
                  <Server className="w-5 h-5" />
                </div>
                {health.services.api.status === 'healthy' ? (
                  <span className="inline-flex items-center space-x-1 text-xs text-emerald-400 font-medium">
                    <CheckCircle2 className="w-4 h-4 mr-1" /> Healthy
                  </span>
                ) : (
                  <span className="inline-flex items-center space-x-1 text-xs text-red-400 font-medium">
                    <XCircle className="w-4 h-4 mr-1" /> Unhealthy
                  </span>
                )}
              </div>
              <h3 className="text-base font-semibold text-white mb-1">API Server</h3>
              <p className="text-xs text-slate-400 mb-4">Express.js & TypeScript</p>
              <div className="text-xs text-slate-400 space-y-1 pt-3 border-t border-slate-800">
                <div className="flex justify-between">
                  <span>Uptime</span>
                  <span className="font-mono text-slate-200">{Math.floor(health.uptime)}s</span>
                </div>
                <div className="flex justify-between">
                  <span>Environment</span>
                  <span className="font-mono text-slate-200">{health.environment}</span>
                </div>
              </div>
            </div>

            {/* PostgreSQL Card */}
            <div className="p-6 rounded-xl bg-slate-900/80 border border-slate-800 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="p-2.5 rounded-lg bg-indigo-500/10 text-indigo-400">
                  <Database className="w-5 h-5" />
                </div>
                {health.services.database.status === 'healthy' ? (
                  <span className="inline-flex items-center space-x-1 text-xs text-emerald-400 font-medium">
                    <CheckCircle2 className="w-4 h-4 mr-1" /> Healthy
                  </span>
                ) : (
                  <span className="inline-flex items-center space-x-1 text-xs text-red-400 font-medium">
                    <XCircle className="w-4 h-4 mr-1" /> Degraded
                  </span>
                )}
              </div>
              <h3 className="text-base font-semibold text-white mb-1">PostgreSQL</h3>
              <p className="text-xs text-slate-400 mb-4">Prisma ORM Client</p>
              <div className="text-xs text-slate-400 space-y-1 pt-3 border-t border-slate-800">
                <div className="flex justify-between">
                  <span>Latency</span>
                  <span className="font-mono text-slate-200">
                    {health.services.database.latencyMs !== undefined
                      ? `${health.services.database.latencyMs}ms`
                      : 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Connection</span>
                  <span className="font-mono text-slate-200">
                    {health.services.database.status}
                  </span>
                </div>
              </div>
            </div>

            {/* Redis Card */}
            <div className="p-6 rounded-xl bg-slate-900/80 border border-slate-800 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="p-2.5 rounded-lg bg-red-500/10 text-red-400">
                  <Activity className="w-5 h-5" />
                </div>
                {health.services.redis.status === 'healthy' ? (
                  <span className="inline-flex items-center space-x-1 text-xs text-emerald-400 font-medium">
                    <CheckCircle2 className="w-4 h-4 mr-1" /> Healthy
                  </span>
                ) : (
                  <span className="inline-flex items-center space-x-1 text-xs text-red-400 font-medium">
                    <XCircle className="w-4 h-4 mr-1" /> Degraded
                  </span>
                )}
              </div>
              <h3 className="text-base font-semibold text-white mb-1">Redis Queue Store</h3>
              <p className="text-xs text-slate-400 mb-4">ioredis / BullMQ backend</p>
              <div className="text-xs text-slate-400 space-y-1 pt-3 border-t border-slate-800">
                <div className="flex justify-between">
                  <span>Latency</span>
                  <span className="font-mono text-slate-200">
                    {health.services.redis.latencyMs !== undefined
                      ? `${health.services.redis.latencyMs}ms`
                      : 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Connection</span>
                  <span className="font-mono text-slate-200">
                    {health.services.redis.status}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-800 px-6 py-4 text-center text-xs text-slate-500">
        DevFlow Foundation • Node.js / Express / TypeScript / PostgreSQL / Redis
      </footer>
    </div>
  );
}
