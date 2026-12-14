import React, { useState } from 'react';
import { Edit, Power, Globe, GlobeLock, Trash2, Utensils, MoreVertical, PackagePlus } from 'lucide-react';
import { DataTable } from '../../../../components/tables/DataTable';
import { StatusBadge } from '../../../../components/common/StatusBadge';
import { formatCurrency, formatNumber } from '../../../../utils/formatters';
import { SafeImage } from '../../../../components/common/SafeImage';

export const MenuTable = ({
  items = [],
  loading = false,
  onView,
  onEdit,
  onToggleStatus,
  onTogglePublish,
  onDelete,
  onRestock,
  footer
}) => {
  const [popoverState, setPopoverState] = useState(null);

  const handleOpenPopover = (e, row) => {
    if (popoverState?.row?.id === row.id) {
      setPopoverState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const openUpward = rect.bottom + 145 > window.innerHeight - 12;
    setPopoverState({
      row,
      top: openUpward ? undefined : rect.bottom + 4,
      bottom: openUpward ? window.innerHeight - rect.top + 4 : undefined,
      right: Math.max(12, window.innerWidth - rect.right)
    });
  };

  const columns = [
    {
      key: 'name',
      header: 'Menu Item',
      width: '205px',
      render: (val, row) => {
        const typeColor = row.foodType === 'Veg' ? '#059669' : row.foodType === 'Non-veg' ? '#dc2626' : row.foodType === 'Egg' ? '#d97706' : '#7c3aed';
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
            {/* Small format dish photo in the list */}
            <div
              onClick={() => onView(row)}
              style={{
                position: 'relative',
                width: '38px',
                height: '38px',
                borderRadius: 'var(--border-radius-md)',
                overflow: 'hidden',
                backgroundColor: 'var(--bg-muted)',
                border: '1px solid var(--border-color)',
                flexShrink: 0,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: 'var(--shadow-xs)'
              }}
              title={`View ${val} details`}
            >
              {row.imageUrl ? (
                <SafeImage
                  src={row.imageUrl}
                  alt={val}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  fallback={
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '100%',
                      height: '100%',
                      backgroundColor: 'var(--bg-muted)',
                      color: 'var(--text-muted)'
                    }}>
                      <Utensils size={15} />
                    </div>
                  }
                />
              ) : (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '100%',
                  height: '100%',
                  backgroundColor: 'var(--bg-muted)',
                  color: 'var(--text-muted)'
                }}>
                  <Utensils size={15} />
                </div>
              )}
            </div>

            {/* Dish text with ellipsis and tooltip */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
                {/* Dietary badge */}
                <div style={{
                  width: '11px',
                  height: '11px',
                  border: `1.5px solid ${typeColor}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '1px',
                  flexShrink: 0
                }} title={row.foodType}>
                  <div style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: typeColor }} />
                </div>

                <span
                  onClick={() => onView(row)}
                  title={`Dish: ${val} (Click to view details)`}
                  style={{
                    fontWeight: 600,
                    color: 'var(--color-primary)',
                    cursor: 'pointer',
                    fontSize: '13px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    display: 'block',
                    maxWidth: '140px'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.textDecoration = 'underline'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.textDecoration = 'none'; }}
                >
                  {val}
                </span>
              </div>

              <div
                title={`Outlet: ${row.outletName || 'Main Campus Dining'}`}
                style={{
                  fontSize: '11px',
                  color: 'var(--text-muted)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '145px'
                }}
              >
                {row.outletName || 'Main Campus Dining'}
              </div>
            </div>
          </div>
        );
      }
    },
    {
      key: 'code',
      header: 'Code',
      width: '70px',
      render: (val) => (
        <code
          title={`SKU Code: ${val}`}
          style={{
            backgroundColor: 'var(--bg-muted)',
            padding: '2px 5px',
            borderRadius: '4px',
            fontSize: '11px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            whiteSpace: 'nowrap'
          }}
        >
          {val}
        </code>
      )
    },
    {
      key: 'category',
      header: 'Category',
      width: '100px',
      render: (val) => {
        const catStr = typeof val === 'object' ? (val?.name || val?.id || '') : String(val || '');
        return (
          <span
            title={`Category: ${catStr}`}
            style={{
              fontSize: '12px',
              color: 'var(--text-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              display: 'block',
              maxWidth: '95px'
            }}
          >
            {catStr}
          </span>
        );
      }
    },
    {
      key: 'price',
      header: 'Price',
      width: '95px',
      render: (val, row) => {
        const discount = Number(row?.discountPercent || 0);
        if (discount > 0) {
          const discounted = Math.round(Number(val) * (1 - discount / 100) * 100) / 100;
          return (
            <div style={{ whiteSpace: 'nowrap' }}>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#16a34a' }}>
                {formatCurrency(discounted)}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '1px' }}>
                <span style={{ fontSize: '11px', textDecoration: 'line-through', color: 'var(--text-muted)' }}>
                  {formatCurrency(val)}
                </span>
                <span style={{ fontSize: '9.5px', fontWeight: 700, color: '#dc2626', backgroundColor: '#fee2e2', padding: '1px 3px', borderRadius: '3px' }}>
                  -{discount}%
                </span>
              </div>
            </div>
          );
        }
        return (
          <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
            {formatCurrency(val)}
          </span>
        );
      }
    },
    {
      key: 'dailyCapacity',
      header: 'Capacity',
      width: '100px',
      render: (val, row) => {
        const baseCap = Number(val || 0);
        const remaining = Number(row.remainingCapacity ?? baseCap);
        const extraToday = Math.max(0, Number(row.extraCapacityToday || 0), Math.max(0, remaining - baseCap));
        const effectiveTotal = Math.max(Number(row.effectiveDailyCapacity ?? (baseCap + extraToday)), remaining);
        const percent = Math.min(100, Math.round((remaining / (effectiveTotal || 1)) * 100));
        return (
          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', whiteSpace: 'nowrap', minWidth: '85px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
              <span><strong>{formatNumber(remaining)}</strong>/{formatNumber(effectiveTotal)}</span>
              <span style={{ color: 'var(--text-muted)' }}>{percent}%</span>
            </div>
            <div
              title={extraToday > 0 ? `${remaining} of ${effectiveTotal} remaining today (Base: ${val} + Restocked: ${extraToday})` : `${remaining} of ${effectiveTotal} portions remaining`}
              style={{
                width: '100%',
                height: '5px',
                backgroundColor: 'var(--bg-muted)',
                borderRadius: '999px',
                overflow: 'hidden'
              }}
            >
              <div style={{
                width: `${percent}%`,
                height: '100%',
                backgroundColor: percent <= 20 ? 'var(--color-danger)' : percent <= 50 ? 'var(--color-warning)' : '#10b981',
                borderRadius: '999px'
              }} />
            </div>
            {extraToday > 0 && (
              <div style={{ marginTop: '3px', fontSize: '10px', color: '#047857', fontWeight: 600 }}>
                +{extraToday} today (Base {formatNumber(val)})
              </div>
            )}
            {(remaining <= 0 || row.availability === 'SoldOut') && onRestock && (
              <button
                type="button"
                onClick={() => onRestock(row)}
                style={{
                  marginTop: '4px',
                  padding: '2px 6px',
                  fontSize: '10px',
                  fontWeight: 700,
                  borderRadius: '4px',
                  border: '1px solid #059669',
                  backgroundColor: '#ecfdf5',
                  color: '#047857',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px'
                }}
                title="Add portions for today only (resets tomorrow)"
              >
                <PackagePlus size={10} /> Restock
              </button>
            )}
          </div>
        );
      }
    },
    {
      key: 'publicationStatus',
      header: 'Publish',
      width: '95px',
      render: (val) => {
        const isPub = val === 'Published';
        return (
          <span
            title={`Publication state: ${val}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '2px 7px',
              borderRadius: 'var(--border-radius-full)',
              fontSize: '11px',
              fontWeight: 600,
              backgroundColor: isPub ? 'var(--color-primary-light)' : 'var(--bg-muted)',
              color: isPub ? 'var(--color-primary)' : 'var(--text-muted)',
              border: `1px solid ${isPub ? 'var(--color-primary-border)' : 'var(--border-color)'}`,
              whiteSpace: 'nowrap'
            }}
          >
            {isPub ? <Globe size={11} /> : <GlobeLock size={11} />}
            <span>{val}</span>
          </span>
        );
      }
    },
    {
      key: 'status',
      header: 'Status',
      width: '80px',
      render: (val) => <StatusBadge status={val} size="sm" />
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'center',
      width: '74px',
      render: (_, row) => {
        if (!canEdit && !canDelete) {
          return <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>—</span>;
        }
        return (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
            {/* Primary Action: Edit Item */}
            {canEdit && (
              <button
                type="button"
                onClick={() => onEdit(row)}
                style={{
                  background: 'none',
                  border: '1px solid var(--border-color)',
                  borderRadius: '4px',
                  padding: '4px 5px',
                  color: 'var(--color-accent)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                title="Edit Item"
              >
                <Edit size={13} />
              </button>
            )}

            {/* Three Dots Button: Opens Floating Popover at Column */}
            {(canEdit || canDelete) && (
              <button
                type="button"
                onClick={(e) => handleOpenPopover(e, row)}
                style={{
                  background: popoverState?.row?.id === row.id ? 'var(--bg-muted)' : 'none',
                  border: '1px solid var(--border-color)',
                  borderRadius: '4px',
                  padding: '4px 5px',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                title="More actions"
                aria-label="More actions"
              >
                <MoreVertical size={13} />
              </button>
            )}
          </div>
        );
      }
    }
  ];

  const targetRow = popoverState?.row;
  const isActive = targetRow?.status === 'Active';
  const isPublished = targetRow?.publicationStatus === 'Published';

  return (
    <>
      <DataTable
        columns={columns}
        data={items}
        loading={loading}
        footer={footer}
      />

      {/* Floating Action Popover anchored directly at the 3-dots column */}
      {popoverState && (
        <>
          <div
            onClick={() => setPopoverState(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 75
            }}
          />
          <div
            style={{
              position: 'fixed',
              top: popoverState.top,
              bottom: popoverState.bottom,
              right: popoverState.right,
              backgroundColor: 'var(--modal-bg)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius-md)',
              boxShadow: 'var(--shadow-modal)',
              zIndex: 80,
              minWidth: '175px',
              padding: '4px',
              display: 'flex',
              flexDirection: 'column',
              gap: '2px'
            }}
          >
            {onRestock && (
              <button
                type="button"
                onClick={() => {
                  setPopoverState(null);
                  onRestock(targetRow);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '7px 10px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: 'none',
                  background: 'none',
                  color: '#047857',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  width: '100%',
                  textAlign: 'left'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-muted)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
              >
                <PackagePlus size={14} />
                <span>Restock (Today Only)</span>
              </button>
            )}

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPopoverState(null);
                    onTogglePublish(targetRow);
                  }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '7px 10px',
                borderRadius: 'var(--border-radius-sm)',
                border: 'none',
                background: 'none',
                color: isPublished ? 'var(--color-warning)' : 'var(--color-primary)',
                fontSize: '12.5px',
                fontWeight: 500,
                cursor: 'pointer',
                width: '100%',
                textAlign: 'left'
              }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-muted)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
            >
              {isPublished ? <GlobeLock size={14} /> : <Globe size={14} />}
              <span>{isPublished ? 'Unpublish (Draft)' : 'Publish Item'}</span>
            </button>

                <button
                  type="button"
                  onClick={() => {
                    setPopoverState(null);
                    onToggleStatus(targetRow);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '7px 10px',
                    borderRadius: 'var(--border-radius-sm)',
                    border: 'none',
                    background: 'none',
                    color: isActive ? 'var(--color-danger)' : 'var(--color-success)',
                    fontSize: '12.5px',
                    fontWeight: 500,
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'left'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--bg-muted)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                >
                  <Power size={14} />
                  <span>{isActive ? 'Deactivate Dish' : 'Activate Dish'}</span>
                </button>
              </>
            )}

            {canEdit && canDelete && (
              <div style={{ height: '1px', backgroundColor: 'var(--border-color)', margin: '2px 0' }} />
            )}

            {canDelete && (
              <button
                type="button"
                onClick={() => {
                  setPopoverState(null);
                  onDelete(targetRow);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '7px 10px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: 'none',
                  background: 'none',
                  color: 'var(--color-danger)',
                  fontSize: '12.5px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  width: '100%',
                  textAlign: 'left'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--color-danger-bg)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
              >
                <Trash2 size={14} />
                <span>Delete Menu Item</span>
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
};

export default MenuTable;
