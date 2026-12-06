import React from 'react';
import { Link } from 'react-router-dom';
import { Compass, ArrowLeft } from 'lucide-react';
import { Button } from '../components/common/Button';

export const NotFoundPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-stone-900/60 border border-stone-800/80 rounded-xl p-8 text-center space-y-5 backdrop-blur-sm">
        <div className="w-12 h-12 mx-auto rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
          <Compass className="w-6 h-6 text-amber-400" />
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-mono tracking-widest uppercase text-amber-400">Error 404</p>
          <h1 className="text-xl font-semibold text-stone-100">Route Not Found</h1>
          <p className="text-sm text-stone-400">
            The orchestration view you requested does not exist or has moved.
          </p>
        </div>

        <div className="pt-1 flex justify-center">
          <Link to="/dashboard">
            <Button variant="primary" size="sm" icon={<ArrowLeft className="w-4 h-4" />}>
              Back to Dashboard
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
};
