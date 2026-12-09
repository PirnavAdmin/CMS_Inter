import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import { walletService } from '../../services/walletService';
import notificationHubService from '@/services/notificationHubService.js';

export const WalletBalanceBadge = ({ to = '/student-dashboard/canteen/wallet', compact = false, enabled = true }) => {
  const navigate = useNavigate();
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadWallet = useCallback(async () => {
    if (!enabled) return;
    try {
      const data = await walletService.getMyWallet();
      if (data && typeof data.balance !== 'undefined') {
        setWallet(data);
      }
    } catch {
      // Keep quiet on non-wallet or unauthenticated renders
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    loadWallet();
    const unsubSignalR = notificationHubService.subscribeCanteenWalletUpdates(() => loadWallet());
    const handleEvent = () => loadWallet();
    window.addEventListener('cms:wallet_updated', handleEvent);
    window.addEventListener('cms:order_created', handleEvent);
    window.addEventListener('cms:order_status_updated', handleEvent);
    window.addEventListener('campus-changed', handleEvent);
    window.addEventListener('academic-year-changed', handleEvent);
    window.addEventListener('cms-auth-login', handleEvent);
    return () => {
      unsubSignalR();
      window.removeEventListener('cms:wallet_updated', handleEvent);
      window.removeEventListener('cms:order_created', handleEvent);
      window.removeEventListener('cms:order_status_updated', handleEvent);
      window.removeEventListener('campus-changed', handleEvent);
      window.removeEventListener('academic-year-changed', handleEvent);
      window.removeEventListener('cms-auth-login', handleEvent);
    };
  }, [enabled, loadWallet]);

  if (!loading && wallet && wallet.campusWalletEnabled === false) {
    return null;
  }

  const balanceValue = Number(wallet?.balance ?? 0);
  const pendingCount = Number(wallet?.pendingTopUpCount ?? 0);

  return (
    <button
      type="button"
      onClick={() => navigate(to)}
      title={`Campus Wallet Balance: ₹${balanceValue.toFixed(2)}${pendingCount > 0 ? ` (${pendingCount} top-up pending verification)` : ''} — Click to open Wallet`}
      aria-label={`Campus Wallet Balance ₹${balanceValue.toFixed(2)}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '7px',
        height: compact ? '34px' : '36px',
        padding: compact ? '0 10px' : '0 12px',
        borderRadius: '999px',
        border: '1px solid rgba(124, 58, 237, 0.28)',
        background: 'linear-gradient(135deg, rgba(124, 58, 237, 0.1), rgba(99, 102, 241, 0.08))',
        color: '#6d28d9',
        fontSize: '12.5px',
        fontWeight: 700,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        flexShrink: 0,
        position: 'relative',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
      }}
    >
      <Wallet size={15} style={{ flexShrink: 0 }} />
      <span>{loading ? '₹...' : `₹${balanceValue.toFixed(2)}`}</span>
      {pendingCount > 0 && (
        <span
          style={{
            minWidth: '16px',
            height: '16px',
            borderRadius: '999px',
            backgroundColor: '#f59e0b',
            color: '#ffffff',
            fontSize: '10px',
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 4px',
          }}
        >
          {pendingCount}
        </span>
      )}
    </button>
  );
};

export default WalletBalanceBadge;
