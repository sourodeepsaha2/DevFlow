import React, { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Header } from '../components/layout/Header';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { PriorityBadge } from '../components/common/PriorityBadge';
import { Button } from '../components/common/Button';
import { Skeleton } from '../components/common/Skeleton';
import { jobService } from '../services/job.service';
import { monitoringService } from '../services/monitoring.service';
import { Job, JobStats, MonitoringStats } from '../types/api';
import {
  Layers,
  Play,
  CheckCircle2,
  AlertOctagon,
  RefreshCw,
  Ban,
  Clock,
  PlusCircle,
  Database,
  Server,
  Cpu,
  ArrowRight,
} from 'lucide-react';

export const DashboardPage: React.FC = () => {
  const { onOpenMobile } = (useOutletContext() as any) || {};

  const [stats, setStats] = useState<JobStats | null>(null);
  const [monitoring, setMonitoring] = useState<MonitoringStats | null>(null);
  const [recentJobs, setRecentJobs] = useState<Job[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setIsRefreshing(true);
    try {
      const [statsRes, jobsRes, monRes] = await Promise.all([
        jobService.getJobStats().catch(() => null),
        jobService.getJobs({ page: 1, limit: 6 }).catch(() => ({ jobs: [] })),
        monitoringService.getMonitoringStats().catch(() => null),
      ]);

      if (statsRes) setStats(statsRes);
      if (jobsRes?.jobs) setRecentJobs(jobsRes.jobs);
      if (monRes) setMonitoring(monRes);
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
    } finally {
      setIsLoading(false);
      if (isManualRefresh) setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    // 5-second polling interval
    const interval = setInterval(() => {
      fetchData();
    }, 5000);

    return () => clearInterval(interval);
  }, [fetchData]);

  const kpis = [
    {
      label: 'Total Jobs',
      value: stats?.total ?? 0,
      icon: Layers,
      color: 'text-stone-200',
      bg: 'bg-stone-900/60 border-stone-800',
    },
    {
      label: 'Processing',
      value: stats?.processing ?? 0,
      icon: Play,
      color: 'text-yellow-400',
      bg: 'bg-yellow-950/30 border-yellow-800/40',
    },
    {
      label: 'Queued',
      value: stats?.queued ?? 0,
      icon: Layers,
      color: 'text-amber-400',
      bg: 'bg-amber-950/30 border-amber-800/40',
    },
    {
      label: 'Completed',
      value: stats?.completed ?? 0,
      icon: CheckCircle2,
      color: 'text-emerald-400',
      bg: 'bg-emerald-950/30 border-emerald-800/40',
    },
    {
      label: 'Failed',
      value: stats?.failed ?? 0,
      icon: AlertOctagon,
      color: 'text-rose-400',
      bg: 'bg-rose-950/30 border-rose-800/40',
    },
    {
      label: 'Retrying',
      value: stats?.retrying ?? 0,
      icon: RefreshCw,
      color: 'text-orange-400',
      bg: 'bg-orange-950/30 border-orange-800/40',
    },
    {
      label: 'Cancelled',
      value: stats?.cancelled ?? 0,
      icon: Ban,
      color: 'text-stone-400',
      bg: 'bg-stone-900/50 border-stone-800/60',
    },
    {
      label: 'Pending',
      value: stats?.pending ?? 0,
      icon: Clock,
      color: 'text-stone-400',
      bg: 'bg-stone-900/50 border-stone-800/60',
    },
  ];

  return (
    <div>
      <Header
        title="Dashboard Overview"
        subtitle="Real-time telemetry and execution statistics"
        onRefresh={() => fetchData(true)}
        isRefreshing={isRefreshing}
        onOpenMobile={onOpenMobile}
        actions={
          <Link to="/jobs/new">
            <Button variant="primary" size="sm" icon={<PlusCircle className="w-4 h-4" />}>
              Submit Job
            </Button>
          </Link>
        }
      />

      <div className="p-6 space-y-6 max-w-7xl mx-auto font-sans">
        {/* KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className={`p-3.5 rounded-xl border ${kpi.bg} flex flex-col justify-between transition-all`}
              >
                <div className="flex items-center justify-between text-stone-400 mb-2">
                  <span className="text-[11px] font-medium tracking-wide uppercase font-mono">
                    {kpi.label}
                  </span>
                  <Icon className={`w-3.5 h-3.5 ${kpi.color}`} />
                </div>
                {isLoading ? (
                  <Skeleton className="h-7 w-12" />
                ) : (
                  <span className="text-xl font-bold font-mono text-white tracking-tight">
                    {kpi.value.toLocaleString()}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Infrastructure & Queue Telemetry */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* System Health */}
          <Card title="System Health" subtitle="PostgreSQL, Redis & Node cluster status">
            <div className="space-y-4">
              {/* PostgreSQL */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-stone-950 border border-stone-800/80">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-md bg-stone-900 border border-stone-700/60 text-amber-400">
                    <Database className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-stone-200">PostgreSQL 16</p>
                    <p className="text-xs text-stone-500 font-mono">Port 5434 • Prisma Pool</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-mono font-medium bg-emerald-950/60 border border-emerald-800/60 text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {monitoring?.system.database.status || 'healthy'}
                  </span>
                  {monitoring?.system.database.latencyMs !== undefined && (
                    <p className="text-[10px] text-stone-400 font-mono mt-0.5">
                      {monitoring.system.database.latencyMs}ms
                    </p>
                  )}
                </div>
              </div>

              {/* Redis */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-stone-950 border border-stone-800/80">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-md bg-stone-900 border border-stone-700/60 text-orange-400">
                    <Server className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-stone-200">Redis 7</p>
                    <p className="text-xs text-stone-500 font-mono">Port 6380 • BullMQ Backing</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-mono font-medium bg-emerald-950/60 border border-emerald-800/60 text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {monitoring?.system.redis.status || 'healthy'}
                  </span>
                  {monitoring?.system.redis.latencyMs !== undefined && (
                    <p className="text-[10px] text-stone-400 font-mono mt-0.5">
                      {monitoring.system.redis.latencyMs}ms
                    </p>
                  )}
                </div>
              </div>

              {/* Distributed Workers */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-stone-950 border border-stone-800/80">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-md bg-stone-900 border border-stone-700/60 text-amber-300">
                    <Cpu className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-stone-200">Worker Engine</p>
                    <p className="text-xs text-stone-500 font-mono">
                      Queue: {monitoring?.queue.name || 'devflow-jobs'}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-mono font-medium ${
                      (monitoring?.workers.activeCount || 0) > 0
                        ? 'bg-amber-950/60 border border-amber-800/60 text-amber-400'
                        : 'bg-stone-900 border border-stone-800 text-stone-400'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        (monitoring?.workers.activeCount || 0) > 0
                          ? 'bg-amber-400 animate-pulse'
                          : 'bg-stone-500'
                      }`}
                    />
                    {monitoring?.workers.activeCount || 0} Active
                  </span>
                  <p className="text-[10px] text-stone-400 font-mono mt-0.5">
                    Capacity: {monitoring?.workers.totalCapacity || 0} concurrent
                  </p>
                </div>
              </div>
            </div>
          </Card>

          {/* Queue Metrics */}
          <Card
            title="BullMQ Queue Metrics"
            subtitle={`Live state for '${monitoring?.queue.name || 'devflow-jobs'}'`}
            className="lg:col-span-2"
            action={
              <Link
                to="/monitoring"
                className="text-xs text-amber-400 hover:text-amber-300 font-mono flex items-center gap-1"
              >
                <span>Full Telemetry</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            }
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-stone-950 border border-stone-800/80">
                <p className="text-xs text-stone-400 font-mono uppercase">Waiting Jobs</p>
                <p className="text-2xl font-bold font-mono text-amber-400 mt-1">
                  {monitoring?.queue.waiting ?? 0}
                </p>
                <p className="text-[10px] text-stone-500 mt-1">Ready for pickup</p>
              </div>

              <div className="p-4 rounded-xl bg-stone-950 border border-stone-800/80">
                <p className="text-xs text-stone-400 font-mono uppercase">Active Jobs</p>
                <p className="text-2xl font-bold font-mono text-yellow-400 mt-1">
                  {monitoring?.queue.active ?? 0}
                </p>
                <p className="text-[10px] text-stone-500 mt-1">Currently executing</p>
              </div>

              <div className="p-4 rounded-xl bg-stone-950 border border-slate-800/80">
                <p className="text-xs text-stone-400 font-mono uppercase">Delayed Jobs</p>
                <p className="text-2xl font-bold font-mono text-orange-400 mt-1">
                  {monitoring?.queue.delayed ?? 0}
                </p>
                <p className="text-[10px] text-stone-500 mt-1">Scheduled for future</p>
              </div>

              <div className="p-4 rounded-xl bg-stone-950 border border-stone-800/80">
                <p className="text-xs text-stone-400 font-mono uppercase">Total Processed</p>
                <p className="text-2xl font-bold font-mono text-emerald-400 mt-1">
                  {(monitoring?.queue.completed ?? 0) + (monitoring?.queue.failed ?? 0)}
                </p>
                <p className="text-[10px] text-stone-500 mt-1">
                  {monitoring?.queue.completed ?? 0} succ / {monitoring?.queue.failed ?? 0} fail
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Recent Jobs Table */}
        <Card
          title="Recent Jobs"
          subtitle="Latest jobs dispatched by your account"
          noPadding
          action={
            <Link
              to="/jobs"
              className="text-xs text-amber-400 hover:text-amber-300 font-mono flex items-center gap-1"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          }
        >
          {isLoading ? (
            <div className="p-6">
              <Skeleton className="h-6 w-full mb-3" />
              <Skeleton className="h-6 w-full mb-3" />
              <Skeleton className="h-6 w-full" />
            </div>
          ) : recentJobs.length === 0 ? (
            <div className="py-12 text-center">
              <Layers className="w-10 h-10 text-stone-600 mx-auto mb-3" />
              <p className="text-sm font-semibold text-stone-300">No jobs submitted yet</p>
              <p className="text-xs text-stone-500 mt-1 mb-4">
                Enqueue your first background job to start distributed execution.
              </p>
              <Link to="/jobs/new">
                <Button variant="primary" size="sm" icon={<PlusCircle className="w-4 h-4" />}>
                  Create First Job
                </Button>
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-800 text-[11px] uppercase font-mono text-stone-400 bg-stone-950/40">
                    <th className="py-3 px-6">Job</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Attempts</th>
                    <th className="py-3 px-4">Created</th>
                    <th className="py-3 px-6 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/60">
                  {recentJobs.map((job) => {
                    const createdDate = new Date(job.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    });

                    return (
                      <tr
                        key={job.id}
                        className="hover:bg-stone-900/40 transition-colors group"
                      >
                        <td className="py-3.5 px-6">
                          <Link
                            to={`/jobs/${job.id}`}
                            className="font-medium text-stone-200 hover:text-amber-400 flex items-center gap-2 group-hover:text-amber-400 transition-colors"
                          >
                            <span>{job.name}</span>
                          </Link>
                          <span className="text-[11px] font-mono text-stone-500 block mt-0.5">
                            {job.id.substring(0, 8)}...{job.id.substring(job.id.length - 4)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge status={job.status} size="sm" />
                        </td>
                        <td className="py-3.5 px-4">
                          <PriorityBadge priority={job.priority} size="sm" />
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono text-stone-300">
                          {job.attempts} / {job.maxAttempts}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono text-stone-400">
                          {createdDate}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <Link
                            to={`/jobs/${job.id}`}
                            className="inline-flex items-center gap-1 text-xs text-stone-400 hover:text-amber-400 font-mono transition-colors"
                          >
                            <span>Inspect</span>
                            <ArrowRight className="w-3 h-3" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
