import React, { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Header } from '../components/layout/Header';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { jobService } from '../services/job.service';
import { useToast } from '../context/ToastContext';
import { JobPriority } from '../../src/types/api';
import {
  Send,
  Code,
  Sparkles,
  AlertCircle,
  Clock,
  Key,
} from 'lucide-react';

export const JobCreatePage: React.FC = () => {
  const { onOpenMobile } = (useOutletContext() as any) || {};
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();

  const [name, setName] = useState('');
  const [priority, setPriority] = useState<JobPriority>('NORMAL');
  const [maxAttempts, setMaxAttempts] = useState<number>(3);
  const [scheduledAt, setScheduledAt] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [payloadText, setPayloadText] = useState(
    JSON.stringify(
      {
        taskType: 'report-generation',
        simulatedDurationMs: 150,
        options: { format: 'pdf', compress: true },
      },
      null,
      2
    )
  );

  const [jsonError, setJsonError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Preset templates
  const presets = [
    {
      label: 'Standard Success',
      name: 'Render PDF Invoice',
      priority: 'NORMAL' as JobPriority,
      maxAttempts: 3,
      payload: {
        invoiceId: 4402,
        recipient: 'customer@devflow.local',
        simulatedDurationMs: 100,
      },
    },
    {
      label: 'Retryable Failure Test',
      name: 'Webhook Gateway Dispatch',
      priority: 'HIGH' as JobPriority,
      maxAttempts: 3,
      payload: {
        targetUrl: 'https://api.external.service/webhook',
        shouldFail: true,
        failReason: 'Downstream HTTP 503 Service Unavailable',
        simulatedDurationMs: 50,
      },
    },
    {
      label: 'Delayed Execution (15s)',
      name: 'Scheduled Reminder Digest',
      priority: 'LOW' as JobPriority,
      maxAttempts: 2,
      payload: {
        reminderId: 'rem-900',
        message: 'Your delayed background workflow has completed!',
        simulatedDurationMs: 80,
      },
      scheduleDelaySeconds: 15,
    },
    {
      label: 'Critical Priority Task',
      name: 'Process Security Revocation',
      priority: 'CRITICAL' as JobPriority,
      maxAttempts: 5,
      payload: {
        action: 'revoke-jwt-tokens',
        userId: 'usr-admin-99',
        simulatedDurationMs: 200,
      },
    },
  ];

  const handleApplyPreset = (p: typeof presets[0]) => {
    setName(p.name);
    setPriority(p.priority);
    setMaxAttempts(p.maxAttempts);
    setPayloadText(JSON.stringify(p.payload, null, 2));
    setJsonError(null);

    if (p.scheduleDelaySeconds) {
      const future = new Date(Date.now() + p.scheduleDelaySeconds * 1000);
      const localIso = new Date(future.getTime() - future.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
      setScheduledAt(localIso);
    } else {
      setScheduledAt('');
    }
  };

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(payloadText);
      setPayloadText(JSON.stringify(parsed, null, 2));
      setJsonError(null);
    } catch (err: any) {
      setJsonError(`JSON Syntax Error: ${err.message}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJsonError(null);

    if (!name.trim()) {
      toastError('Validation Failed', 'Job name is required.');
      return;
    }

    let parsedPayload: any;
    try {
      parsedPayload = JSON.parse(payloadText);
    } catch (err: any) {
      setJsonError(`Invalid JSON: ${err.message}`);
      return;
    }

    try {
      setIsSubmitting(true);

      const job = await jobService.createJob({
        name: name.trim(),
        payload: parsedPayload,
        priority,
        maxAttempts,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
        idempotencyKey: idempotencyKey.trim() || undefined,
      });

      success('Job Created Successfully', `Dispatched to queue '${job.name}'`);
      navigate(`/jobs/${job.id}`);
    } catch (err: any) {
      toastError('Job Creation Failed', err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      <Header
        title="Submit New Job"
        subtitle="Enqueue an asynchronous task into Redis BullMQ"
        onOpenMobile={onOpenMobile}
      />

      <div className="p-6 max-w-4xl mx-auto space-y-6 font-sans">
        {/* Presets Bar */}
        <div className="flex items-center gap-2 overflow-x-auto p-3 rounded-xl bg-stone-900/60 border border-stone-800/80 backdrop-blur-sm">
          <div className="flex items-center gap-1.5 text-xs font-mono text-amber-400 font-semibold px-2 flex-shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Presets:</span>
          </div>
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => handleApplyPreset(p)}
              className="px-3 py-1.5 rounded-lg text-xs font-mono bg-stone-950 border border-stone-800 text-stone-300 hover:text-amber-300 hover:border-amber-700/60 whitespace-nowrap transition-colors flex-shrink-0"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Creation Form Card */}
        <form onSubmit={handleSubmit}>
          <Card title="Job Configuration" subtitle="Define execution parameters and payload">
            <div className="space-y-5">
              {/* Job Name */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                  Job Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ingest Telemetry Batch"
                  required
                  className="w-full bg-stone-950 border border-stone-800 rounded-lg px-3.5 py-2 text-sm text-stone-100 placeholder-stone-600 focus:outline-none focus:border-amber-500 font-sans"
                />
              </div>

              {/* Priority & Max Attempts Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                    Priority Level
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as JobPriority)}
                    className="w-full bg-stone-950 border border-stone-800 rounded-lg px-3.5 py-2 text-sm text-stone-200 focus:outline-none focus:border-amber-500 font-mono"
                  >
                    <option value="CRITICAL">CRITICAL (Priority 1 - Highest)</option>
                    <option value="HIGH">HIGH (Priority 2)</option>
                    <option value="NORMAL">NORMAL (Priority 3 - Default)</option>
                    <option value="LOW">LOW (Priority 4 - Deferred)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                    Max Retry Attempts (1–10)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={maxAttempts}
                    onChange={(e) => setMaxAttempts(parseInt(e.target.value, 10) || 1)}
                    className="w-full bg-stone-950 border border-stone-800 rounded-lg px-3.5 py-2 text-sm text-stone-200 focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>
              </div>

              {/* Scheduled Time & Idempotency Key */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-stone-500" />
                    <span>Scheduled Execution (Optional)</span>
                  </label>
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-800 rounded-lg px-3.5 py-2 text-xs text-stone-200 focus:outline-none focus:border-amber-500 font-mono"
                  />
                  <p className="text-[11px] text-stone-500 mt-1">
                    Leave empty for immediate asynchronous execution.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-stone-500" />
                    <span>Idempotency Key (Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={idempotencyKey}
                    onChange={(e) => setIdempotencyKey(e.target.value)}
                    placeholder="req-xyz-12345"
                    className="w-full bg-stone-950 border border-stone-800 rounded-lg px-3.5 py-2 text-sm text-stone-200 focus:outline-none focus:border-amber-500 font-mono"
                  />
                  <p className="text-[11px] text-stone-500 mt-1">
                    Guarantees exactly-once enqueueing for identical submissions.
                  </p>
                </div>
              </div>

              {/* JSON Payload Editor */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                    <Code className="w-3.5 h-3.5 text-stone-500" />
                    <span>JSON Task Payload</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleFormatJson}
                    className="text-xs font-mono text-amber-400 hover:text-amber-300"
                  >
                    Format JSON
                  </button>
                </div>

                <div className="relative">
                  <textarea
                    rows={8}
                    value={payloadText}
                    onChange={(e) => {
                      setPayloadText(e.target.value);
                      if (jsonError) setJsonError(null);
                    }}
                    className={`w-full bg-stone-950 border rounded-lg p-3 text-xs font-mono text-stone-200 focus:outline-none focus:ring-1 transition-colors leading-relaxed ${
                      jsonError
                        ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500'
                        : 'border-stone-800 focus:border-amber-500 focus:ring-amber-500'
                    }`}
                  />
                </div>

                {jsonError && (
                  <div className="mt-2 p-2 rounded bg-rose-950/60 border border-rose-800/60 flex items-center gap-2 text-rose-300 text-xs font-mono">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{jsonError}</span>
                  </div>
                )}
              </div>

              {/* Submit Button */}
              <div className="pt-4 border-t border-stone-800/80 flex items-center justify-end gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => navigate('/jobs')}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isSubmitting}
                  icon={<Send className="w-4 h-4" />}
                >
                  Enqueue Job to Worker
                </Button>
              </div>
            </div>
          </Card>
        </form>
      </div>
    </div>
  );
};
