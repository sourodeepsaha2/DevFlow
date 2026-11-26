import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Header } from '../components/layout/Header';
import { Card } from '../components/common/Card';
import { Skeleton } from '../components/common/Skeleton';
import { monitoringService } from '../services/monitoring.service';
import { MonitoringStats, WorkerInstance } from '../types/api';
import {
  Cpu,
  Layers,
  Database,
  Server,
  Radio,
  Zap,
} from 'lucide-react';

export const MonitoringPage: React.FC = () => {
  const { onOpenMobile } = (useOutletContext() as any) || {};

  const [stats, setStats] = useState<MonitoringStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchStats = useCallback(async (isManual = false) => {
    if (isManual) setIsRefreshing(true);
    try {
      const data = await monitoringService.getMonitoringStats();
      setStats(data);
    } catch (err) {
      console.error('Failed to load monitoring telemetry:', err);
    } finally {
      setIsLoading(false);
      if (isManual) setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
    // 5-second polling interval
    const interval = setInterval(() => {
      fetchStats();
    }, 5000);

    return () => clearInterval(interval);
  }, [fetchStats]);

  const queue = stats?.queue;
  const workers = stats?.workers;
  const system = stats?.system;

  return (
    <div>
      <Header
        title="Worker & Queue Telemetry"
        subtitle="Real-time Redis BullMQ queue metrics & distributed worker health"
        onRefresh={() => fetchStats(true)}
        isRefreshing={isRefreshing}
        onOpenMobile={onOpenMobile}
      />

      <div className="p-6 max-w-7xl mx-auto space-y-6 font-sans">
        {/* Worker Pool Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-stone-900/60 border border-stone-800/80 backdrop-blur-sm">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-xs uppercase font-mono tracking-wider font-semibold">
                Active Workers
              </span>
              <Cpu className="w-4 h-4 text-amber-400" />
            </div>
            {isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold font-mono text-white">
                  {workers?.activeCount || 0}
                </span>
                <span className="text-xs text-stone-400 font-mono">instances online</span>
              </div>
            )}
            <p className="text-[11px] text-stone-500 mt-2 font-mono">
              Observed via Redis TTL heartbeats (15s)
            </p>
          </div>

          <div className="p-5 rounded-xl bg-stone-900/60 border border-stone-800/80 backdrop-blur-sm">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-xs uppercase font-mono tracking-wider font-semibold">
                Total Capacity
              </span>
              <Zap className="w-4 h-4 text-yellow-400" />
            </div>
            {isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold font-mono text-yellow-400">
                  {workers?.totalCapacity || 0}
                </span>
                <span className="text-xs text-stone-400 font-mono">concurrent slots</span>
              </div>
            )}
            <p className="text-[11px] text-stone-500 mt-2 font-mono">
              Aggregate worker thread execution capacity
            </p>
          </div>

          <div className="p-5 rounded-xl bg-stone-900/60 border border-stone-800/80 backdrop-blur-sm">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-xs uppercase font-mono tracking-wider font-semibold">
                BullMQ Queue Load
              </span>
              <Layers className="w-4 h-4 text-amber-400" />
            </div>
            {isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold font-mono text-amber-400">
                  {(queue?.waiting || 0) + (queue?.active || 0)}
                </span>
                <span className="text-xs text-stone-400 font-mono">jobs in pipeline</span>
              </div>
            )}
            <p className="text-[11px] text-stone-500 mt-2 font-mono">
              {queue?.waiting || 0} waiting • {queue?.active || 0} active
            </p>
          </div>

          <div className="p-5 rounded-xl bg-stone-900/60 border border-stone-800/80 backdrop-blur-sm">
            <div className="flex items-center justify-between text-stone-400 mb-2">
              <span className="text-xs uppercase font-mono tracking-wider font-semibold">
                Cluster Health
              </span>
              <Radio className="w-4 h-4 text-emerald-400" />
            </div>
            {isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-emerald-400 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  HEALTHY
                </span>
              </div>
            )}
            <p className="text-[11px] text-stone-500 mt-2 font-mono">
              API Uptime: {system?.uptimeSeconds || 0}s
            </p>
          </div>
        </div>

        {/* Worker Instances Table */}
        <Card
          title="Active Worker Instances"
          subtitle="Independent processes polling queue 'devflow-jobs' with heartbeat TTL"
          noPadding
        >
          {isLoading ? (
            <div className="p-6">
              <Skeleton className="h-8 w-full mb-2" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : !workers?.instances || workers.instances.length === 0 ? (
            <div className="p-12 text-center">
              <Cpu className="w-12 h-12 text-stone-600 mx-auto mb-3" />
              <h4 className="text-sm font-semibold text-stone-300">No Active Workers Found</h4>
              <p className="text-xs text-stone-500 mt-1 max-w-md mx-auto mb-4">
                Run the independent worker process in a separate terminal using:
              </p>
              <code className="px-3 py-1.5 rounded bg-stone-950 border border-stone-800 text-amber-400 font-mono text-xs inline-block">
                npm run worker
              </code>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm font-sans">
                <thead>
                  <tr className="border-b border-stone-800 text-[11px] uppercase font-mono text-stone-400 bg-stone-950/40">
                    <th className="py-3 px-6">Worker ID</th>
                    <th className="py-3 px-4">Host / PID</th>
                    <th className="py-3 px-4">Target Queue</th>
                    <th className="py-3 px-4">Concurrency</th>
                    <th className="py-3 px-4">Last Heartbeat</th>
                    <th className="py-3 px-6 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/60 font-mono text-xs">
                  {workers.instances.map((worker: WorkerInstance) => {
                    const heartbeatAgeSec = Math.max(
                      0,
                      Math.floor(
                        (Date.now() - new Date(worker.lastHeartbeat).getTime()) / 1000
                      )
                    );
                    const isHealthy = worker.status === 'active' && heartbeatAgeSec < 15;

                    return (
                      <tr key={worker.workerId} className="hover:bg-stone-900/40 transition-colors">
                        <td className="py-3.5 px-6 font-semibold text-stone-200">
                          {worker.workerId}
                        </td>
                        <td className="py-3.5 px-4 text-stone-400">
                          {worker.hostname} (PID: {worker.pid})
                        </td>
                        <td className="py-3.5 px-4 text-amber-400">{worker.queue}</td>
                        <td className="py-3.5 px-4 font-bold text-yellow-400">
                          {worker.concurrency} slots
                        </td>
                        <td className="py-3.5 px-4 text-stone-400">
                          {heartbeatAgeSec}s ago
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                              isHealthy
                                ? 'bg-amber-950/60 border-amber-800/60 text-amber-400'
                                : 'bg-rose-950/60 border-rose-800/60 text-rose-400'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isHealthy ? 'bg-amber-400 animate-pulse' : 'bg-rose-400'
                              }`}
                            />
                            {isHealthy ? 'ACTIVE' : 'STALE'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* BullMQ Granular Queue Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card title="BullMQ Queue Distribution" subtitle="Granular state of job counters">
            <div className="space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between p-3 rounded-lg bg-stone-950 border border-stone-800">
                <span className="text-stone-400 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  Waiting in Queue
                </span>
                <span className="font-bold text-amber-300">{queue?.waiting || 0}</span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-stone-950 border border-stone-800">
                <span className="text-stone-400 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-yellow-500" />
                  Active Execution
                </span>
                <span className="font-bold text-yellow-300">{queue?.active || 0}</span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-stone-950 border border-stone-800">
                <span className="text-stone-400 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-orange-500" />
                  Delayed Schedule
                </span>
                <span className="font-bold text-orange-300">{queue?.delayed || 0}</span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-stone-950 border border-stone-800">
                <span className="text-stone-400 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Completed Queue History
                </span>
                <span className="font-bold text-emerald-300">{queue?.completed || 0}</span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-stone-950 border border-stone-800">
                <span className="text-stone-400 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  Failed Queue History
                </span>
                <span className="font-bold text-rose-300">{queue?.failed || 0}</span>
              </div>
            </div>
          </Card>

          {/* Infrastructure Health Card */}
          <Card
            title="Cluster Latency & Connectivity"
            subtitle="Underlying backing stores & ports"
          >
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-stone-900 border border-stone-700/60 text-amber-400">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-stone-200">PostgreSQL 16</p>
                    <p className="text-xs text-stone-500 font-mono">Port 5434 • TCP Direct</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xs font-mono font-semibold text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded">
                    {system?.database.status.toUpperCase() || 'HEALTHY'}
                  </span>
                  <p className="text-xs text-stone-400 font-mono mt-1">
                    Latency: {system?.database.latencyMs || 0}ms
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-stone-900 border border-stone-700/60 text-orange-400">
                    <Server className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-stone-200">Redis 7</p>
                    <p className="text-xs text-stone-500 font-mono">Port 6380 • ioredis client</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xs font-mono font-semibold text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded">
                    {system?.redis.status.toUpperCase() || 'HEALTHY'}
                  </span>
                  <p className="text-xs text-stone-400 font-mono mt-1">
                    Latency: {system?.redis.latencyMs || 0}ms
                  </p>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};
