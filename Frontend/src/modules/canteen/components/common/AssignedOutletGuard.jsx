import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Store, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useCanteensContext } from '../../app/providers/CanteenProvider';

export const AssignedOutletGuard = ({ children, dashboardPath = '/cashier-dashboard' }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { myAssignedOutlet, myAssignedOutletLoaded, loading } = useCanteensContext();

  const roleStr = `${user?.role || ''} ${user?.roleCode || ''} ${user?.roleType || ''}`.toLowerCase();
  const isAdminOrManager =
    roleStr.includes('admin') ||
    roleStr.includes('manager') ||
    roleStr.includes('principal');
  const isOutletRestricted =
    !isAdminOrManager && /cashier|chef|canteen.?staff|canteen_chef/.test(roleStr);

  if (!isOutletRestricted) {
    return children;
  }

  if (!myAssignedOutletLoaded && loading) {
    return (
      <div
        style={{
          padding: '40px 24px',
          textAlign: 'center',
          color: 'var(--text-secondary)',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: '14px',
          border: '1px solid var(--border-color)',
        }}
      >
        Checking canteen assignment...
      </div>
    );
  }

  const hasAssignedOutlet = Boolean(myAssignedOutlet?.outletId || myAssignedOutlet?.id);
  if (!hasAssignedOutlet) {
    return (
      <div
        style={{
          padding: '48px 24px',
          textAlign: 'center',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: '16px',
          border: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '12px',
          maxWidth: '520px',
          margin: '32px auto',
        }}
      >
        <div
          style={{
            width: '52px',
            height: '52px',
            borderRadius: '14px',
            backgroundColor: 'rgba(245, 158, 11, 0.12)',
            color: '#b45309',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Store size={24} />
        </div>
        <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>
          No canteen assigned yet
        </h2>
        <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          You are not assigned to any canteen outlet yet. Please contact an administrator to assign you to a canteen outlet before accessing this module.
        </p>
        <button
          type="button"
          onClick={() => navigate(dashboardPath)}
          style={{
            marginTop: '6px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '9px 18px',
            borderRadius: '10px',
            border: 'none',
            backgroundColor: 'var(--color-primary, #6d28d9)',
            color: '#ffffff',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <ArrowLeft size={15} />
          Back to Dashboard
        </button>
      </div>
    );
  }

  return children;
};

export default AssignedOutletGuard;
