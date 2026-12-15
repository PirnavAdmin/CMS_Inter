import React, { useState, useEffect } from 'react';
import { Search, RotateCcw } from 'lucide-react';
import { ORDER_STATUS, PAYMENT_STATUS } from '../../../../constants/appConstants';
import { canteenService } from '../../outlets/services/canteenService';

export const OrderFilters = ({
  searchTerm = '',
  onSearchChange,
  selectedDate = 'TODAY',
  onDateChange,
  customStartDate = '',
  onCustomStartDateChange,
  customEndDate = '',
  onCustomEndDateChange,
  selectedStatus = 'ALL',
  onStatusChange,
  selectedPayment = 'ALL',
  onPaymentChange,
  selectedOutlet = 'ALL',
  onOutletChange,
  onReset,
  hideOutlet = false,
  hideDateFilter = false,
  statusOptions = null
}) => {
  const [outlets, setOutlets] = useState([]);

  useEffect(() => {
    let isMounted = true;
    canteenService.getAll().then((data) => {
      if (isMounted && Array.isArray(data)) setOutlets(data);
    }).catch(() => {});
    return () => { isMounted = false; };
  }, []);
  return (
    <div
      className="no-scrollbar"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderRadius: 'var(--border-radius-lg)',
        border: '1px solid var(--border-color)',
        padding: '10px 14px',
        marginBottom: '16px',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        flexWrap: 'nowrap',
        overflowX: 'auto',
        scrollbarWidth: 'none',
        msOverflowStyle: 'none',
        boxShadow: 'var(--shadow-xs)'
      }}
    >
      {/* Search Input */}
      <div style={{ position: 'relative', flex: '1 1 200px', minWidth: '160px' }}>
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search by token, order ID, or customer name..."
          style={{
            width: '100%',
            height: '34px',
            padding: '0 10px 0 30px',
            fontSize: '12.5px',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius-md)',
            backgroundColor: 'var(--bg-app)',
            color: 'var(--text-primary)',
            outline: 'none'
          }}
        />
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: '9px',
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-muted)'
          }}
        />
      </div>

      {/* Date Filter */}
      {!hideDateFilter && (
        <>
          <select
            value={selectedDate}
            onChange={(e) => onDateChange && onDateChange(e.target.value)}
            title="Filter by Order Date"
            style={{
              height: '34px',
              padding: '0 8px',
              fontSize: '12.5px',
              fontWeight: 600,
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius-md)',
              backgroundColor: 'var(--bg-surface)',
              color: selectedDate === 'TODAY' ? 'var(--color-primary)' : 'var(--text-secondary)',
              flexShrink: 0
            }}
          >
            <option value="TODAY">Today (IST)</option>
            <option value="YESTERDAY">Yesterday</option>
            <option value="LAST_7_DAYS">Last 7 Days</option>
            <option value="ALL">All Orders</option>
            <option value="CUSTOM">Custom Range</option>
          </select>

          {selectedDate === 'CUSTOM' && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              <input
                type="date"
                value={customStartDate}
                max={customEndDate || undefined}
                onChange={(e) => onCustomStartDateChange && onCustomStartDateChange(e.target.value)}
                aria-label="Start Date"
                title="Start Date"
                style={{
                  height: '34px',
                  padding: '0 8px',
                  fontSize: '12.5px',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-md)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  flexShrink: 0
                }}
              />
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>to</span>
              <input
                type="date"
                value={customEndDate}
                min={customStartDate || undefined}
                onChange={(e) => onCustomEndDateChange && onCustomEndDateChange(e.target.value)}
                aria-label="End Date"
                title="End Date"
                style={{
                  height: '34px',
                  padding: '0 8px',
                  fontSize: '12.5px',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-md)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  flexShrink: 0
                }}
              />
            </div>
          )}
        </>
      )}

      {/* Order Status */}
      <select
        value={selectedStatus}
        onChange={(e) => onStatusChange(e.target.value)}
        style={{
          height: '34px',
          padding: '0 8px',
          fontSize: '12.5px',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius-md)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
          flexShrink: 0
        }}
      >
        <option value="ALL">All Order Statuses</option>
        {(Array.isArray(statusOptions) && statusOptions.length > 0 ? statusOptions : Object.values(ORDER_STATUS)).map(st => (
          <option key={st} value={st}>{st}</option>
        ))}
      </select>

      {/* Payment Status */}
      <select
        value={selectedPayment}
        onChange={(e) => onPaymentChange(e.target.value)}
        style={{
          height: '34px',
          padding: '0 8px',
          fontSize: '12.5px',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius-md)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
          flexShrink: 0
        }}
      >
        <option value="ALL">All Payment Statuses</option>
        {Object.values(PAYMENT_STATUS).map(ps => (
          <option key={ps} value={ps}>{ps}</option>
        ))}
      </select>

      {/* Outlet */}
      {!hideOutlet && (
        <select
          value={selectedOutlet}
          onChange={(e) => onOutletChange(e.target.value)}
          style={{
            height: '34px',
            padding: '0 8px',
            fontSize: '12.5px',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius-md)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-secondary)',
            flexShrink: 0
          }}
        >
          <option value="ALL">All Outlets</option>
          {outlets.map(out => (
            <option key={out.outletId || out.id} value={out.outletId || out.id}>
              {out.name}
            </option>
          ))}
        </select>
      )}

      {/* Reset Icon Button */}
      <button
        type="button"
        onClick={onReset}
        title="Reset all filters"
        aria-label="Reset all filters"
        style={{
          width: '34px',
          height: '34px',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius-md)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          flexShrink: 0,
          transition: 'all var(--transition-fast)'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = 'var(--bg-muted)';
          e.currentTarget.style.color = 'var(--color-accent)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'var(--bg-surface)';
          e.currentTarget.style.color = 'var(--text-secondary)';
        }}
      >
        <RotateCcw size={14} />
      </button>
    </div>
  );
};

export default OrderFilters;
