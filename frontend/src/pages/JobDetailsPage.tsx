import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate, useOutletContext } from 'react-router-dom';
import { Header } from '../components/layout/Header';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { PriorityBadge } from '../components/common/PriorityBadge';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { Skeleton } from '../components/common/Skeleton';
import { ExecutionTimeline } from '../components/timeline/ExecutionTimeline';
import { jobService } from '../services/job.service';
import { useToast } from '../context/ToastContext';
import { ExecutionLog, Job } from '../types/api';
import {
  ArrowLeft,
  RefreshCw,
  Ban,
  Trash2,
  Clock,
  AlertOctagon,
  Copy,
  Check,
  Timer,
} from 'lucide-react';

export const JobDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { onOpenMobile } = (useOutletContext() as any) || {};
  const { success, error: toastError } = useToast();

  const [job, setJob] = useState<Job | null>(null);
  const [logs, setLogs] = useState<ExecutionLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // Action Modals
  const [isRetryOpen, setIsRetryOpen] = useState(false);
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const fetchJobData = useCallback(
    async (isManual = false) => {
      if (!id) return;
      if (isManual) setIsRefreshing(true);

      try {
        const [jobRes, logsRes] = await Promise.all([
          jobService.getJobById(id),
          jobService.getJobLogs(id),
        ]);
        setJob(jobRes);
        setLogs(logsRes);
      } catch (err: any) {
        toastError('Failed to load job', err.message);
      } finally {
        setIsLoading(false);
        if (isManual) setIsRefreshing(false);
      }
    },
    [id, toastError]
  );

  useEffect(() => {
    fetchJobData();

    // Polling every 2.5s while active
    const interval = setInterval(() => {
      if (
        job?.status === 'PENDING' ||
        job?.status === 'QUEUED' ||
        job?.status === 'PROCESSING' ||
        job?.status === 'RETRYING' ||
        !job
      ) {
        fetchJobData();
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [fetchJobData, job?.status]);

  const handleCopyPayload = () => {
    if (!job?.payload) return;
    navigator.clipboard.writeText(JSON.stringify(job.payload, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyJobId = () => {
    if (!job?.id) return;
    navigator.clipboard.writeText(job.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleRetryConfirm = async () => {
    if (!job) return;
    try {
      setIsActionLoading(true);
      await jobService.retryJob(job.id);
      success('Retry Scheduled', `Job ${job.name} reset to PENDING and re-enqueued.`);
      setIsRetryOpen(false);
      fetchJobData(true);
    } catch (err: any) {
      toastError('Retry Failed', err.message);
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleCancelConfirm = async () => {
    if (!job) return;
    try {
      setIsActionLoading(true);
      await jobService.cancelJob(job.id);
      success('Job Cancelled', `Job ${job.name} cancelled successfully.`);
      setIsCancelOpen(false);
      fetchJobData(true);
    } catch (err: any) {
      toastError('Cancellation Failed', err.message);
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!job) return;
    try {
      setIsActionLoading(true);
      await jobService.deleteJob(job.id);
      success('Job Deleted', `Job ${job.name} and its logs were permanently removed.`);
      setIsDeleteOpen(false);
      navigate('/jobs', { replace: true });
    } catch (err: any) {
      toastError('Deletion Failed', err.message);
    } finally {
      setIsActionLoading(false);
    }
  };

  // Execution Duration calculation
  let executionDurationMs: number | null = null;
  if (job?.startedAt) {
    const end = job.completedAt || job.failedAt;
    if (end) {
      executionDurationMs = new Date(end).getTime() - new Date(job.startedAt).getTime();
    }
  }

  const canRetry = job?.status === 'FAILED';
  const canCancel =
    job?.status === 'PENDING' || job?.status === 'QUEUED' || job?.status === 'RETRYING';
  const canDelete =
    job?.status === 'COMPLETED' || job?.status === 'FAILED' || job?.status === 'CANCELLED';

  if (isLoading) {
    return (
      <div>
        <Header title="Job Details" onOpenMobile={onOpenMobile} />
        <div className="p-6 max-w-7xl mx-auto space-y-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  if (!job) {
    return (
      <div>
        <Header title="Job Not Found" onOpenMobile={onOpenMobile} />
        <div className="p-12 text-center">
          <AlertOctagon className="w-12 h-12 text-rose-500 mx-auto mb-3" />
          <h3 className="text-lg font-semibold text-stone-100">Job Not Found</h3>
          <p className="text-sm text-stone-400 mt-1 mb-6">
            The job ID requested does not exist or you do not have permission to view it.
          </p>
          <Link to="/jobs">
            <Button variant="primary">Return to Jobs</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Header
        title={job.name}
        subtitle={`ID: ${job.id}`}
        onRefresh={() => fetchJobData(true)}
        isRefreshing={isRefreshing}
        onOpenMobile={onOpenMobile}
        actions={
          <div className="flex items-center gap-2">
            <Link to="/jobs">
              <Button variant="outline" size="sm" icon={<ArrowLeft className="w-4 h-4" />}>
                Back
              </Button>
            </Link>

            {canRetry && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsRetryOpen(true)}
                icon={<RefreshCw className="w-4 h-4" />}
              >
                Retry Job
              </Button>
            )}

            {canCancel && (
              <Button
                variant="danger"
                size="sm"
                onClick={() => setIsCancelOpen(true)}
                icon={<Ban className="w-4 h-4" />}
              >
                Cancel Job
              </Button>
            )}

            {canDelete && (
              <Button
                variant="danger"
                size="sm"
                onClick={() => setIsDeleteOpen(true)}
                icon={<Trash2 className="w-4 h-4" />}
              >
                Delete
              </Button>
            )}
          </div>
        }
      />

      <div className="p-6 max-w-7xl mx-auto space-y-6 font-sans">
        {/* Status Banner Card */}
        <div className="bg-stone-900/60 border border-stone-800/80 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 backdrop-blur-sm">
          <div className="flex items-center gap-4">
            <Badge status={job.status} size="md" />
            <PriorityBadge priority={job.priority} size="md" />
            <span className="text-xs font-mono text-stone-400">
              Attempts: <span className="text-stone-200 font-bold">{job.attempts}</span> /{' '}
              {job.maxAttempts}
            </span>
          </div>

          <div className="flex items-center gap-6 text-xs font-mono text-stone-400">
            {executionDurationMs !== null && (
              <div className="flex items-center gap-1.5 text-amber-400">
                <Timer className="w-4 h-4" />
                <span>Duration: {executionDurationMs}ms</span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-stone-500" />
              <span>
                Created: {new Date(job.createdAt).toLocaleTimeString([], { hour12: false })}
              </span>
            </div>
          </div>
        </div>

        {/* Two-Column Details View */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Metadata & Payload (5 cols) */}
          <div className="lg:col-span-5 space-y-6">
            {/* Metadata Card */}
            <Card title="Job Metadata">
              <dl className="space-y-3 text-xs font-mono">
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-stone-800/60">
                  <dt className="text-stone-500 shrink-0">Job UUID</dt>
                  <dd className="text-stone-200 font-semibold flex items-center gap-1.5 min-w-0">
                    <span className="truncate select-all">{job.id}</span>
                    <button
                      type="button"
                      onClick={handleCopyJobId}
                      title="Copy Job UUID"
                      className="text-stone-400 hover:text-amber-400 transition-colors shrink-0"
                    >
                      {copiedId ? (
                        <Check className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </dd>
                </div>

                {job.idempotencyKey && (
                  <div className="flex items-center justify-between py-1.5 border-b border-stone-800/60">
                    <dt className="text-stone-500">Idempotency Key</dt>
                    <dd className="text-amber-400 font-semibold">{job.idempotencyKey}</dd>
                  </div>
                )}

                <div className="flex items-center justify-between py-1.5 border-b border-stone-800/60">
                  <dt className="text-stone-500">Scheduled At</dt>
                  <dd className="text-stone-300">
                    {job.scheduledAt
                      ? new Date(job.scheduledAt).toLocaleString()
                      : 'Immediate Execution'}
                  </dd>
                </div>

                <div className="flex items-center justify-between py-1.5 border-b border-stone-800/60">
                  <dt className="text-stone-500">Started At</dt>
                  <dd className="text-stone-300">
                    {job.startedAt ? new Date(job.startedAt).toLocaleString() : 'Not started'}
                  </dd>
                </div>

                <div className="flex items-center justify-between py-1.5 border-b border-stone-800/60">
                  <dt className="text-stone-500">Completed At</dt>
                  <dd className="text-emerald-400">
                    {job.completedAt ? new Date(job.completedAt).toLocaleString() : '—'}
                  </dd>
                </div>

                {job.failedAt && (
                  <div className="flex items-center justify-between py-1.5 border-b border-stone-800/60">
                    <dt className="text-stone-500">Failed At</dt>
                    <dd className="text-rose-400">{new Date(job.failedAt).toLocaleString()}</dd>
                  </div>
                )}
              </dl>
            </Card>

            {/* Task Payload Card */}
            <Card
              title="Task Payload"
              action={
                <button
                  onClick={handleCopyPayload}
                  className="flex items-center gap-1 text-xs font-mono text-stone-400 hover:text-amber-400 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-amber-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              }
            >
              <pre className="p-3.5 rounded-lg bg-stone-950 border border-stone-800 text-xs font-mono text-stone-300 overflow-x-auto leading-relaxed max-h-80 overflow-y-auto">
                {JSON.stringify(job.payload, null, 2)}
              </pre>
            </Card>
          </div>

          {/* Right Column: Execution Timeline (7 cols) */}
          <div className="lg:col-span-7">
            <Card
              title="Execution Timeline"
              subtitle="Chronological lifecycle transitions and worker logs"
            >
              <ExecutionTimeline logs={logs} />
            </Card>
          </div>
        </div>
      </div>

      {/* Confirmation Modals */}
      <Modal
        isOpen={isRetryOpen}
        onClose={() => setIsRetryOpen(false)}
        title="Schedule Manual Retry"
        description={`Re-enqueue job '${job.name}'? The status will reset to PENDING and attempts will reset to allow execution re-attempt.`}
        confirmText="Confirm Retry"
        onConfirm={handleRetryConfirm}
        isLoading={isActionLoading}
      />

      <Modal
        isOpen={isCancelOpen}
        onClose={() => setIsCancelOpen(false)}
        title="Cancel Job"
        description={`Cancel '${job.name}'? This will remove the job from Redis BullMQ and update status to CANCELLED.`}
        confirmText="Cancel Job"
        confirmVariant="danger"
        onConfirm={handleCancelConfirm}
        isLoading={isActionLoading}
      />

      <Modal
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        title="Delete Job Permanently"
        description={`Permanently delete '${job.name}' and all of its execution logs? This action cannot be undone.`}
        confirmText="Delete Permanently"
        confirmVariant="danger"
        onConfirm={handleDeleteConfirm}
        isLoading={isActionLoading}
      />
    </div>
  );
};
