'use client';

import { useEffect, useState } from 'react';

interface AppealCountdownBadgeProps {
  deadline: string | Date;
  className?: string;
}

function getRemainingMs(deadline: Date): number {
  return Math.max(0, deadline.getTime() - Date.now());
}

function formatRemaining(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export default function AppealCountdownBadge({
  deadline,
  className = '',
}: AppealCountdownBadgeProps) {
  const deadlineDate = deadline instanceof Date ? deadline : new Date(deadline);
  const [remainingMs, setRemainingMs] = useState(() =>
    getRemainingMs(deadlineDate),
  );

  useEffect(() => {
    setRemainingMs(getRemainingMs(deadlineDate));
    const interval = setInterval(() => {
      setRemainingMs(getRemainingMs(deadlineDate));
    }, 1000);
    return () => clearInterval(interval);
  }, [deadlineDate.getTime()]);

  const expired = remainingMs <= 0;

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
        expired
          ? 'bg-red-100 text-red-800'
          : 'bg-amber-100 text-amber-800'
      } ${className}`}
      role="timer"
      aria-live="polite"
    >
      {expired ? 'Appeal window closed' : `Appeal closes in ${formatRemaining(remainingMs)}`}
    </span>
  );
}
