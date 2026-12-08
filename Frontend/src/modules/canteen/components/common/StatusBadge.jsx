import React from 'react';
import { CheckCircle2, CheckCheck, XCircle, AlertCircle, Clock, BellRing, ChefHat } from 'lucide-react';

export const StatusBadge = ({ status, size = 'md' }) => {
  const isStatusActive = status === 'Active' || status === true || status === 'true';
  const isStatusInactive = status === 'Inactive' || status === false || status === 'false';

  const normalized = String(status || '').toLowerCase();
  const isSuccess = isStatusActive || [
    'collected',
    'completed',
    'open',
    'in stock',
    'resolved',
    'paid',
    'present',
    'approved',
    'punched in',
    'punched out',
    'upcoming',
    'ongoing',
  ].includes(normalized);
  const isWarning = [
    'fast filling',
    'expiring soon',
    'paused',
    'pending',
    'under review',
    'refunded',
    'late',
    'half day',
    'half-day',
    'on leave',
  ].includes(normalized);
  const isDanger = [
    'full',
    'low stock',
    'out of stock',
    'cancelled',
    'dismissed',
    'absent',
    'rejected',
    'missed checkout',
  ].includes(normalized);
  const isMuted = isStatusInactive || ['closed', 'past', 'not punched in', 'not punched'].includes(normalized);

  const style = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: size === 'sm' ? '3px' : '5px',
    borderRadius: 'var(--border-radius-full)',
    fontWeight: 600,
    fontSize: size === 'sm' ? '10.5px' : '12px',
    padding: size === 'sm' ? '2px 7px' : '3px 10px',
    letterSpacing: '0.01em',
    lineHeight: 1.2,
    whiteSpace: 'nowrap'
  };

  const iconSize = size === 'sm' ? 11 : 13;

  if (isSuccess) {
    const isCompleted = ['collected', 'completed'].includes(normalized);
    const SuccessIcon = isCompleted ? CheckCheck : CheckCircle2;
    return (
      <span
        style={{
          ...style,
          backgroundColor: 'var(--color-success-bg)',
          color: 'var(--color-success-text)',
          border: '1px solid var(--color-success-border)'
        }}
      >
        <SuccessIcon size={iconSize} />
        {isStatusActive ? 'Active' : status}
      </span>
    );
  }

  if (isMuted) {
    return (
      <span
        style={{
          ...style,
          backgroundColor: 'var(--bg-muted)',
          color: 'var(--text-muted)',
          border: '1px solid var(--border-color)'
        }}
      >
        <XCircle size={iconSize} />
        {isStatusInactive ? 'Inactive' : status}
      </span>
    );
  }

  if (isWarning) {
    return (
      <span
        style={{
          ...style,
          backgroundColor: 'var(--color-warning-bg)',
          color: 'var(--color-warning-text)',
          border: '1px solid var(--color-warning-border)'
        }}
      >
        <Clock size={iconSize} />
        {status}
      </span>
    );
  }

  if (isDanger) {
    return (
      <span
        style={{
          ...style,
          backgroundColor: 'var(--color-danger-bg)',
          color: 'var(--color-danger-text)',
          border: '1px solid var(--color-danger-border)'
        }}
      >
        <AlertCircle size={iconSize} />
        {status}
      </span>
    );
  }

  if (normalized === 'ready for pickup' || normalized === 'ready') {
    return (
      <span
        style={{
          ...style,
          backgroundColor: 'var(--color-info-bg)',
          color: 'var(--color-info-text)',
          border: '1px solid var(--color-info-border)'
        }}
      >
        <BellRing size={iconSize} />
        {status}
      </span>
    );
  }

  if (normalized === 'preparing') {
    return (
      <span
        style={{
          ...style,
          backgroundColor: 'var(--color-info-bg)',
          color: 'var(--color-info-text)',
          border: '1px solid var(--color-info-border)'
        }}
      >
        <ChefHat size={iconSize} />
        {status}
      </span>
    );
  }

  if (normalized === 'accepted') {
    return (
      <span
        style={{
          ...style,
          backgroundColor: 'var(--color-info-bg)',
          color: 'var(--color-info-text)',
          border: '1px solid var(--color-info-border)'
        }}
      >
        <CheckCircle2 size={iconSize} />
        {status}
      </span>
    );
  }

  return (
    <span
      style={{
        ...style,
        backgroundColor: 'var(--color-info-bg)',
        color: 'var(--color-info-text)',
        border: '1px solid var(--color-info-border)'
      }}
    >
      <AlertCircle size={iconSize} />
      {status || 'Unknown'}
    </span>
  );
};

