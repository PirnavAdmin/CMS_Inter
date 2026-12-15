import React from 'react';
import { RefreshCw, Store, Clock, WifiOff, ServerCrash, AlertTriangle } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { getAuthUser } from '@/modules/auth/authStorage.js';
import { isCanteenManagerRole } from '@/routes/ProtectedRoute.jsx';
import { getAdminOrManagerCanteenBase } from '../../../../utils/canteenPortalPaths';
import { Button } from '../../../../components/common/Button';
import { useDashboard } from '../hooks/useDashboard';
import { DashboardKPICards } from '../components/DashboardKPICards';
import { SalesAnalyticsChart } from '../components/SalesAnalyticsChart';
import { LiveOrderQueue } from '../components/LiveOrderQueue';
import { TopSellingItems } from '../components/TopSellingItems';
import { StockAlertsCard } from '../components/StockAlertsCard';
import { KitchenRequestsCard } from '../components/KitchenRequestsCard';
import { OutletSalesCard } from '../components/OutletSalesCard';
import { CanteenStaffCards } from '../components/CanteenStaffCards';
import { useCanteens } from '../../outlets/hooks/useCanteens';

const getTimeGreeting = (hour = new Date().getHours()) => {
  if (hour < 12) return { message: 'Good Morning', icon: '🌅' };
  if (hour < 17) return { message: 'Good Afternoon', icon: '☀️' };
  return { message: 'Good Evening', icon: '🌙' };
};

export const DashboardPage = () => {
  const { pathname } = useLocation();
  const { selectedOutlet, selectedOutletObj } = useCanteens();
  const authUser = getAuthUser();
  const isCanteenAdmin = isCanteenManagerRole(authUser?.role, authUser) || pathname.startsWith('/canteen-manager');
  const canteenBasePath = getAdminOrManagerCanteenBase(pathname);
  const displayName =
    authUser?.fullName || authUser?.name || authUser?.username || 'Admin';
  const greeting = getTimeGreeting();

  const selectedOutletName = (!selectedOutlet || selectedOutlet === 'ALL')
    ? 'All Campus Outlets'
    : (selectedOutletObj?.name || `Outlet #${selectedOutlet}`);

  const {
    loading,
    error,
    isOnline,
    connectionStatus,
    backendStatus,
    hasValidatedConnection,
    summary,
    salesData,
    liveOrders,
    topSelling,
    stockAlerts,
    kitchenRequests,
    outletSales,
    lastUpdated,
    refreshDashboard
  } = useDashboard(selectedOutlet);

  if (connectionStatus === 'checking' && !hasValidatedConnection) {
    return (
      <div role="status" aria-live="polite" aria-label="Loading dashboard">
        {isCanteenAdmin && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              marginBottom: '16px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div className="skeleton-box" style={{ width: '240px', height: '28px', borderRadius: '8px' }} />
              <div className="skeleton-box" style={{ width: '110px', height: '24px', borderRadius: '9999px' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div className="skeleton-box" style={{ width: '170px', height: '30px', borderRadius: '9999px' }} />
              <div className="skeleton-box" style={{ width: '148px', height: '36px', borderRadius: '8px' }} />
            </div>
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
            gap: '12px',
            marginBottom: '18px'
          }}
        >
          {Array.from({ length: 9 }).map((_, idx) => (
            <div
              key={idx}
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderRadius: '12px',
                border: '1px solid var(--border-color)',
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: '12px'
              }}
            >
              <div className="skeleton-box" style={{ width: '40px', height: '40px', borderRadius: '10px', flexShrink: 0 }} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div className="skeleton-box" style={{ width: '70%', height: '12px', borderRadius: '4px' }} />
                <div className="skeleton-box" style={{ width: '48%', height: '20px', borderRadius: '6px' }} />
              </div>
            </div>
          ))}
        </div>

        <div className="canteen-cards-grid-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderRadius: '14px',
                border: '1px solid var(--border-color)',
                padding: '18px',
                minHeight: '280px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div className="skeleton-box" style={{ width: '46%', height: '18px', borderRadius: '6px' }} />
                <div className="skeleton-box" style={{ width: '72px', height: '24px', borderRadius: '9999px' }} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
                <div className="skeleton-box" style={{ width: '100%', height: '46px', borderRadius: '10px' }} />
                <div className="skeleton-box" style={{ width: '100%', height: '46px', borderRadius: '10px' }} />
                <div className="skeleton-box" style={{ width: '100%', height: '46px', borderRadius: '10px' }} />
                <div className="skeleton-box" style={{ width: '82%', height: '46px', borderRadius: '10px' }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (connectionStatus !== 'connected') {
    const isOffline = !isOnline || connectionStatus === 'offline';
    const IconComp = isOffline ? WifiOff : connectionStatus === 'server_error' ? AlertTriangle : ServerCrash;

    return (
      <div
        role="alert"
        style={{
          minHeight: '420px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '18px',
          padding: '44px 24px',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: '14px',
          border: '1px solid var(--color-danger-border, #fecaca)',
          boxShadow: '0 8px 28px rgba(15, 23, 42, 0.06)',
          textAlign: 'center',
          maxWidth: '640px',
          margin: '24px auto'
        }}
      >
        <div
          style={{
            width: '60px',
            height: '60px',
            borderRadius: '50%',
            backgroundColor: 'var(--color-danger-bg, #fef2f2)',
            border: '1px solid var(--color-danger-border, #fecaca)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--color-danger-text, #dc2626)'
          }}
        >
          <IconComp size={28} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h2 style={{ margin: 0, fontSize: '21px', fontWeight: 700, color: 'var(--text-primary)' }}>
            Connection Unavailable
          </h2>
          <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.6, color: 'var(--text-secondary)' }}>
            Unable to connect to the server. Please check your internet connection and try again.
          </p>
          {error && error !== 'Unable to connect to the server. Please check your internet connection and try again.' && (
            <p style={{ margin: '4px 0 0 0', fontSize: '12.5px', color: 'var(--color-danger-text, #dc2626)', fontWeight: 600 }}>
              {error}
            </p>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '12px',
            padding: '12px 16px',
            borderRadius: '10px',
            backgroundColor: 'var(--bg-app)',
            border: '1px solid var(--border-color)',
            width: '100%'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}>
            <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Connection Status:</span>
            <span
              style={{
                padding: '2px 9px',
                borderRadius: '999px',
                fontWeight: 700,
                fontSize: '11.5px',
                backgroundColor: isOnline ? 'var(--color-success-bg, #dcfce7)' : 'var(--color-danger-bg, #fee2e2)',
                color: isOnline ? 'var(--color-success-text, #166534)' : 'var(--color-danger-text, #991b1b)'
              }}
            >
              {isOnline ? 'Online' : 'Offline'}
            </span>
          </div>

          <span style={{ color: 'var(--border-color)' }}>|</span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}>
            <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Backend Server Status:</span>
            <span
              style={{
                padding: '2px 9px',
                borderRadius: '999px',
                fontWeight: 700,
                fontSize: '11.5px',
                backgroundColor: 'var(--color-danger-bg, #fee2e2)',
                color: 'var(--color-danger-text, #991b1b)'
              }}
            >
              {backendStatus || 'Unreachable'}
            </span>
          </div>
        </div>

        <Button
          variant="primary"
          icon={RefreshCw}
          onClick={refreshDashboard}
          loading={loading}
        >
          Retry Connection
        </Button>
      </div>
    );
  }

  return (
    <div>
      {/* Header with Title and Actions aligned horizontally on the exact same row (Canteen Admin only) */}
      {isCanteenAdmin && (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        marginBottom: '16px'
      }}>
        {/* Left: Title + Outlet Badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <h1 style={{
            fontSize: '20px',
            fontWeight: 700,
            color: 'var(--text-primary)',
            letterSpacing: '-0.02em',
            margin: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <span aria-hidden="true">{greeting.icon}</span>
            <span>{greeting.message}, {displayName}!</span>
          </h1>
          {selectedOutlet !== 'ALL' && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '3px 9px',
                borderRadius: '9999px',
                backgroundColor: 'var(--color-primary-light)',
                color: 'var(--color-primary)',
                fontSize: '11.5px',
                fontWeight: 600,
                border: '1px solid var(--border-color)'
              }}
            >
              <Store size={12} />
              {selectedOutletObj?.name || 'Active Outlet'}
            </span>
          )}
        </div>

        {/* Right: Last Updated Badge & Refresh Dashboard Button aligned on same line */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {lastUpdated && (
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11.5px',
              color: 'var(--text-secondary)',
              backgroundColor: 'var(--bg-muted)',
              padding: '5px 10px',
              borderRadius: 'var(--border-radius-full)',
              border: '1px solid var(--border-color)',
              whiteSpace: 'nowrap'
            }}>
              <Clock size={12} style={{ color: 'var(--text-muted)' }} />
              <span>Last updated {lastUpdated.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}, {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </span>
          )}
          <Button
            variant="secondary"
            icon={RefreshCw}
            onClick={refreshDashboard}
            loading={loading}
          >
            Refresh Dashboard
          </Button>
        </div>
      </div>
      )}

      {/* KPI Stats Grid - 9 Compact, Linear & Responsive Cards */}
      <DashboardKPICards summary={summary || {}} loading={loading} />

      {/* Operational Cards Grid - 3 Cards Per Row, Same Size & Responsive */}
      <div className="canteen-cards-grid-3">
        <SalesAnalyticsChart salesData={salesData} loading={loading} />
        <LiveOrderQueue orders={liveOrders} loading={loading} />
        <TopSellingItems items={topSelling} loading={loading} />
        <OutletSalesCard outletSales={outletSales} loading={loading} selectedOutletName={selectedOutletName} />
        <StockAlertsCard alerts={stockAlerts} loading={loading} selectedOutletName={selectedOutletName} />
        <KitchenRequestsCard requests={kitchenRequests} loading={loading} selectedOutletName={selectedOutletName} />
        {isCanteenAdmin && <CanteenStaffCards basePath={canteenBasePath} />}
      </div>
    </div>
  );
};

export default DashboardPage;
