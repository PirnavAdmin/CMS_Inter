import React from 'react';
import { Mail, Phone, MapPin, Edit, Trash2 } from 'lucide-react';
import { DataTable } from '../../../../components/tables/DataTable';
import { StatusBadge } from '../../../../components/common/StatusBadge';

export const SuppliersTable = ({
  suppliers = [],
  loading = false,
  onEdit,
  onDelete,
  onDeactivate
}) => {
  const columns = [
    {
      key: 'name',
      header: 'Suppliers Name',
      render: (val, row) => (
        <strong style={{ fontSize: '13px', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
          {val || row.contactPerson}
        </strong>
      )
    },
    {
      key: 'contact',
      header: 'Details',
      render: (_, row) => (
        <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '4px', minWidth: '175px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}>
            <Phone size={12} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
            <span>{row.phone || '--'}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}>
            <Mail size={12} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
            <span>{row.email || '--'}</span>
          </div>
        </div>
      )
    },
    {
      key: 'suppliedCategories',
      header: 'Raw Materials',
      render: (val) => {
        const items = Array.isArray(val)
          ? val.map((item) => String(item).trim()).filter(Boolean)
          : String(val || '')
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean);

        if (items.length === 0) {
          return <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>--</span>;
        }

        const visibleItems = items.slice(0, 3).join(', ');
        const hasOverflow = items.length > 3;
        const fullListText = items.join(', ');

        return (
          <div
            title={fullListText}
            style={{
              fontSize: '12px',
              color: 'var(--text-secondary)',
              maxWidth: '280px',
              lineHeight: 1.4,
              cursor: hasOverflow ? 'help' : 'default'
            }}
          >
            <span>{visibleItems}</span>
            {hasOverflow && (
              <span
                title={fullListText}
                style={{
                  marginLeft: '4px',
                  fontWeight: 700,
                  color: 'var(--color-primary)'
                }}
              >
                ...
              </span>
            )}
          </div>
        );
      }
    },
    {
      key: 'address',
      header: 'Location / Warehouse',
      render: (val) => val ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11.5px', color: 'var(--text-muted)', maxWidth: '200px' }} className="text-truncate">
          <MapPin size={11} style={{ flexShrink: 0 }} />
          <span>{val}</span>
        </div>
      ) : (
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>--</span>
      )
    },
    {
      key: 'status',
      header: 'Status',
      render: (val) => <StatusBadge status={val} size="sm" />
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'center',
      width: '90px',
      render: (_, row) => (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => onEdit && onEdit(row)}
            title="Edit Supplier"
            aria-label="Edit Supplier"
            style={{
              background: 'none',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius-sm)',
              padding: '5px',
              color: 'var(--color-accent)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all var(--transition-fast)'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--bg-muted)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <Edit size={13} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (onDelete) onDelete(row);
              else if (onDeactivate) onDeactivate(row);
            }}
            title={onDelete ? "Delete Supplier" : (row.status === 'Inactive' ? 'Activate Supplier' : 'Deactivate Supplier')}
            aria-label="Delete Supplier"
            style={{
              background: 'none',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius-sm)',
              padding: '5px',
              color: 'var(--color-danger)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all var(--transition-fast)'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--color-danger-bg)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <Trash2 size={13} />
          </button>
        </div>
      )
    }
  ];

  return (
    <DataTable
      columns={columns}
      data={suppliers}
      loading={loading}
    />
  );
};

export default SuppliersTable;
