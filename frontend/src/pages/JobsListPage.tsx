import React, { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Header } from '../components/layout/Header';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { PriorityBadge } from '../components/common/PriorityBadge';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { TableSkeleton } from '../components/common/Skeleton';
import { jobService } from '../services/job.service';
import { useToast } from '../context/ToastContext';
import { Job } from '../types/api';
import {
  Search,
  PlusCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Layers,
  Calendar,
  X,
} from 'lucide-react';

export const JobsListPage: React.FC = () => {
  const { onOpenMobile } = (useOutletContext() as any) || {};
  const { success, error: toastError } = useToast();

  const [jobs, setJobs] = useState<Job[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Modals
  const [cancelModalJob, setCancelModalJob] = useState<Job | null>(null);
  const [retryModalJob, setRetryModalJob] = useState<Job | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchJobs = useCallback(
    async (page = pagination.page, isManual = false) => {
      if (isManual) setIsRefreshing(true);
      try {
        const res = await jobService.getJobs({
          page,
          limit: pagination.limit,
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          priority: priorityFilter === 'ALL' ? undefined : priorityFilter,
          search: debouncedSearch || undefined,
        });

        setJobs(res.jobs);
        if (res.pagination) {
          setPagination(res.pagination);
        }
      } catch (err: any) {
        toastError('Failed to load jobs', err.message);
      } finally {
        setIsLoading(false);
        if (isManual) setIsRefreshing(false);
      }
    },
    [pagination.page, pagination.limit, statusFilter, priorityFilter, debouncedSearch, toastError]
  );

  useEffect(() => {
    fetchJobs(1);
  }, [statusFilter, priorityFilter, debouncedSearch]);

  const hasActiveFilters =
    Boolean(search.trim()) || statusFilter !== 'ALL' || priorityFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setStatusFilter('ALL');
    setPriorityFilter('ALL');
  };

  const handleRetryConfirm = async () => {
    if (!retryModalJob) return;
    try {
      setActionLoading(true);
      await jobService.retryJob(retryModalJob.id);
      success('Retry Scheduled', `Job ${retryModalJob.name} re-enqueued into BullMQ.`);
      setRetryModalJob(null);
      fetchJobs(pagination.page);
    } catch (err: any) {
      toastError('Retry Failed', err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancelModalJob) return;
    try {
      setActionLoading(true);
      await jobService.cancelJob(cancelModalJob.id);
      success('Job Cancelled', `Job ${cancelModalJob.name} has been cancelled.`);
      setCancelModalJob(null);
      fetchJobs(pagination.page);
    } catch (err: any) {
      toastError('Cancellation Failed', err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Client-side search filter across job name and id
  const filteredJobs = jobs.filter((j) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return j.name.toLowerCase().includes(q) || j.id.toLowerCase().includes(q);
  });

  return (
    <div>
      <Header
        title="Jobs Orchestration"
        subtitle="Manage, monitor, and filter background tasks"
        onRefresh={() => fetchJobs(pagination.page, true)}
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

      <div className="p-6 space-y-5 max-w-7xl mx-auto font-sans">
        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-stone-900/60 border border-stone-800/80 rounded-xl p-3 backdrop-blur-sm">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by job name or UUID..."
              className="w-full bg-stone-950 border border-stone-800 rounded-lg pl-9 pr-3.5 py-1.5 text-xs text-stone-200 placeholder-stone-500 focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>

          {/* Filters */}
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1 sm:pb-0">
            {/* Status Filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-mono text-stone-400">Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-stone-950 border border-stone-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-stone-200 focus:outline-none focus:border-amber-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="QUEUED">Queued</option>
                <option value="PROCESSING">Processing</option>
                <option value="COMPLETED">Completed</option>
                <option value="FAILED">Failed</option>
                <option value="RETRYING">Retrying</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>

            {/* Priority Filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-mono text-stone-400">Priority:</span>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="bg-stone-950 border border-stone-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-stone-200 focus:outline-none focus:border-amber-500"
              >
                <option value="ALL">All Priorities</option>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="NORMAL">Normal</option>
                <option value="LOW">Low</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-mono text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/20 rounded-lg transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Jobs Table Card */}
        <Card noPadding>
          {isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={8} />
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="py-16 text-center">
              <Layers className="w-12 h-12 text-stone-600 mx-auto mb-3" />
              <p className="text-base font-semibold text-stone-300">No matching jobs found</p>
              <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto mb-4">
                {search || statusFilter !== 'ALL' || priorityFilter !== 'ALL'
                  ? 'Try broadening your filters or clearing the search query.'
                  : 'Get started by creating your first background job.'}
              </p>
              <Link to="/jobs/new">
                <Button variant="primary" size="sm" icon={<PlusCircle className="w-4 h-4" />}>
                  Submit Job
                </Button>
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-800 text-[11px] uppercase font-mono text-stone-400 bg-stone-950/60">
                    <th className="py-3 px-5">Job ID / Name</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Attempts</th>
                    <th className="py-3 px-4">Created At</th>
                    <th className="py-3 px-4">Scheduled</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/60 font-sans">
                  {filteredJobs.map((job) => {
                    const created = new Date(job.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    });

                    const scheduled = job.scheduledAt
                      ? new Date(job.scheduledAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Immediate';

                    const canRetry = job.status === 'FAILED';
                    const canCancel =
                      job.status === 'PENDING' ||
                      job.status === 'QUEUED' ||
                      job.status === 'RETRYING';

                    return (
                      <tr
                        key={job.id}
                        className="hover:bg-stone-900/40 transition-colors group"
                      >
                        <td className="py-3 px-5">
                          <Link
                            to={`/jobs/${job.id}`}
                            className="font-medium text-stone-200 hover:text-amber-400 block transition-colors"
                          >
                            {job.name}
                          </Link>
                          <span className="text-[11px] font-mono text-stone-500">
                            {job.id}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <Badge status={job.status} size="sm" />
                        </td>
                        <td className="py-3 px-4">
                          <PriorityBadge priority={job.priority} size="sm" />
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-stone-300">
                          {job.attempts} / {job.maxAttempts}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-stone-400">
                          {created}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-stone-400">
                          <div className="flex items-center gap-1.5">
                            {job.scheduledAt && (
                              <Calendar className="w-3.5 h-3.5 text-amber-400" />
                            )}
                            <span>{scheduled}</span>
                          </div>
                        </td>
                        <td className="py-3 px-5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {canRetry && (
                              <button
                                onClick={() => setRetryModalJob(job)}
                                title="Retry Job"
                                className="px-2 py-1 text-xs font-mono text-amber-400 hover:text-amber-300 bg-amber-950/40 hover:bg-amber-900/40 border border-amber-800/50 rounded transition-colors"
                              >
                                Retry
                              </button>
                            )}

                            {canCancel && (
                              <button
                                onClick={() => setCancelModalJob(job)}
                                title="Cancel Job"
                                className="px-2 py-1 text-xs font-mono text-stone-400 hover:text-rose-400 bg-stone-900 hover:bg-rose-950/40 border border-stone-800 hover:border-rose-800/50 rounded transition-colors"
                              >
                                Cancel
                              </button>
                            )}

                            <Link
                              to={`/jobs/${job.id}`}
                              className="px-2.5 py-1 text-xs font-mono text-stone-300 hover:text-amber-300 bg-stone-800/60 hover:bg-stone-700/60 border border-stone-700/80 rounded transition-colors inline-flex items-center gap-1"
                            >
                              <span>View</span>
                              <ArrowRight className="w-3 h-3" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Controls */}
          <div className="px-5 py-3.5 border-t border-stone-800/80 flex items-center justify-between text-xs text-stone-400 font-mono bg-stone-950/40">
            <span>
              Showing {filteredJobs.length} of {pagination.total} jobs
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page <= 1 || isLoading}
                onClick={() => fetchJobs(pagination.page - 1)}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </Button>
              <span className="px-2 text-stone-300">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.totalPages || isLoading}
                onClick={() => fetchJobs(pagination.page + 1)}
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Confirmation Modals */}
      <Modal
        isOpen={!!retryModalJob}
        onClose={() => setRetryModalJob(null)}
        title="Schedule Manual Retry"
        description={`Are you sure you want to re-enqueue job '${retryModalJob?.name}'? Its status will reset to PENDING and be processed by an available worker.`}
        confirmText="Confirm Retry"
        onConfirm={handleRetryConfirm}
        isLoading={actionLoading}
      />

      <Modal
        isOpen={!!cancelModalJob}
        onClose={() => setCancelModalJob(null)}
        title="Cancel Job"
        description={`Are you sure you want to cancel '${cancelModalJob?.name}'? It will be removed from BullMQ queue and cannot be processed.`}
        confirmText="Cancel Job"
        confirmVariant="danger"
        onConfirm={handleCancelConfirm}
        isLoading={actionLoading}
      />
    </div>
  );
};
