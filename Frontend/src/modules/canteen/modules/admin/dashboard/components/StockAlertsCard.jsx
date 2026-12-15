import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { adminCanteenPath } from '../../../../utils/canteenPortalPaths';

export const StockAlertsCard = ({ alerts = [], loading = false, selectedOutletName = 'All Campus Outlets' }) => {
  const navigate = useNavigate();

  if (loading) {
    return (
      <div style={{
        backgroundColor: 'var(--bg-surface)',
        borderRadius: 'var(--border-radius-md)',
        border: '1px solid var(--border-color)',
        padding: '12px 16px',
        boxShadow: 'var(--shadow-xs)',
        height: '300px',
        display: 'flex',
        flexDirection: 'column'
      }}>
        {/* Skeleton Header */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '10px',
          flexShrink: 0
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div className="skeleton-box" style={{ width: '16px', height: '16px', borderRadius: '4px' }} />
            <div className="skeleton-box" style={{ width: '160px', height: '14px' }} />
          </div>
          <div className="skeleton-box" style={{ width: '90px', height: '14px' }} />
        </div>

        {/* Skeleton Body: Shimmering Item Rows */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px', overflow: 'hidden' }}>
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              style={{
                padding: '7px 10px',
                borderRadius: 'var(--border-radius-sm)',
                border: '1px solid var(--border-color-subtle)',
                backgroundColor: 'var(--bg-app)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px'
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', flex: 1, minWidth: 0 }}>
                <div className="skeleton-box" style={{ width: '140px', height: '12px' }} />
                <div className="skeleton-box" style={{ width: '180px', height: '10px' }} />
              </div>
              <div className="skeleton-box" style={{ width: '60px', height: '20px', borderRadius: '4px', flexShrink: 0 }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const itemsList = Array.isArray(alerts) ? alerts : [];

  return (
    <div style={{
      backgroundColor: 'var(--bg-surface)',
      borderRadius: 'var(--border-radius-md)',
      border: '1px solid var(--border-color)',
      padding: '12px 16px',
      boxShadow: 'var(--shadow-xs)',
      height: '300px',
      display: 'flex',
      flexDirection: 'column'
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        marginBottom: '10px',
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1, overflow: 'hidden' }}>
          <AlertTriangle size={15} style={{ color: 'var(--color-danger)', flexShrink: 0 }} />
          <h3 style={{
            fontSize: '12px',
            fontWeight: 700,
            color: 'var(--text-primary)',
            margin: 0,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }} title="Inventory Stock & Expiry Alerts">
            Inventory Stock & Expiry Alerts
          </h3>
        </div>

        <button
          type="button"
          onClick={() => navigate(adminCanteenPath('inventory'))}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--color-accent)',
            fontSize: '11px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <span>Manage Inventory</span>
          <ArrowRight size={12} />
        </button>
      </div>

      <div
        className="thin-scrollbar"
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          overflowY: 'auto',
          paddingRight: '4px'
        }}
      >
        {itemsList.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--text-muted)', fontSize: '12.5px' }}>
            All ingredient stock levels are optimal for {selectedOutletName}.
          </div>
        ) : (
          itemsList.map((alert, idx) => {
            const isExpired =
              alert.status === 'Expired' ||
              (alert.daysUntilExpiry !== null && alert.daysUntilExpiry !== undefined && alert.daysUntilExpiry <= 0);
            const isExpiring =
              !isExpired &&
              (alert.status === 'Expiring Soon' ||
                (alert.daysUntilExpiry !== null && alert.daysUntilExpiry !== undefined && alert.daysUntilExpiry >= 1 && alert.daysUntilExpiry <= 7));

            let expiryMessage = null;
            if (isExpired) {
              expiryMessage = 'Item expired';
            } else if (isExpiring && alert.daysUntilExpiry !== null && alert.daysUntilExpiry !== undefined) {
              expiryMessage = `Item expires in ${alert.daysUntilExpiry} ${alert.daysUntilExpiry === 1 ? 'day' : 'days'}`;
            }

            return (
              <div
                key={alert.id || alert.itemId || idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '7px 10px',
                  borderRadius: 'var(--border-radius-sm)',
                  backgroundColor: isExpiring ? '#fffbeb' : '#fef2f2',
                  border: `1px solid ${isExpiring ? '#fde68a' : '#fecaca'}`,
                  gap: '8px'
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{
                    fontSize: '12.5px',
                    fontWeight: 600,
                    color: isExpiring ? '#92400e' : '#991b1b',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    {alert.ingredient || alert.ingredientName || 'Item'}
                  </div>
                  <div style={{
                    fontSize: '10.5px',
                    color: 'var(--text-secondary)',
                    marginTop: '1px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    {alert.outletName || (typeof alert.outlet === 'object' ? (alert.outlet?.name || alert.outlet?.id) : alert.outlet) || 'Central Warehouse (Admin Master Store)'} • Stock: <strong>{alert.available || `${alert.availableQuantity ?? 0} ${alert.unit || 'units'}`}</strong> (Reorder: {alert.reorderLevel ?? 0})
                  </div>
                  {expiryMessage && (
                    <div style={{
                      fontSize: '10px',
                      fontWeight: 600,
                      color: isExpired ? '#dc2626' : '#d97706',
                      marginTop: '2px'
                    }}>
                      {expiryMessage}
                    </div>
                  )}
                </div>

                <div style={{
                  padding: '2px 7px',
                  borderRadius: '4px',
                  fontSize: '10.5px',
                  fontWeight: 600,
                  backgroundColor: 'var(--bg-surface)',
                  color: isExpiring ? '#d97706' : '#dc2626',
                  border: `1px solid ${isExpiring ? '#fde68a' : '#fecaca'}`,
                  whiteSpace: 'nowrap',
                  flexShrink: 0
                }}>
                  {alert.status || 'Stock Alert'}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default StockAlertsCard;
