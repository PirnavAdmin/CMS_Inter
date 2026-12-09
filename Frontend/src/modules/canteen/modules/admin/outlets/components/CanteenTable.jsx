import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Edit, Power, Phone, Mail } from 'lucide-react';
import { DataTable } from '../../../../components/tables/DataTable';
import { StatusBadge } from '../../../../components/common/StatusBadge';
import { Button } from '../../../../components/common/Button';
import { Modal } from '../../../../components/modals/Modal';
import { formatTime12Hour, formatWorkingDays } from '../utils/canteenFormatters';
import { adminCanteenPath } from '../../../../utils/canteenPortalPaths';

const getAssignedStaff = (outlet) => {
  if (Array.isArray(outlet.assignedStaff) && outlet.assignedStaff.length) return outlet.assignedStaff;
  return [
    outlet.assignedChef ? { name: outlet.assignedChef, role: 'Chef' } : null,
    outlet.assignedCashier ? { name: outlet.assignedCashier, role: 'Cashier' } : null,
  ].filter(Boolean);
};

export const CanteenTable = ({
  canteens = [],
  loading = false,
  onToggleStatus,
  footer
}) => {
  const navigate = useNavigate();
  const [previewCanteen, setPreviewCanteen] = useState(null);

  const columns = [
    {
      key: 'name',
      header: 'Canteen Name',
      render: (val, row) => (
        <div style={{ display: 'flex', flexDirection: 'column', maxWidth: '150px', overflow: 'hidden' }}>
          <span
            onClick={() => setPreviewCanteen(row)}
            title={val}
            style={{
              fontSize: '12.5px',
              fontWeight: 600,
              color: 'var(--color-primary)',
              cursor: 'pointer',
              textDecoration: 'none',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              display: 'block'
            }}
            onMouseEnter={(e) => { e.target.style.textDecoration = 'underline'; }}
            onMouseLeave={(e) => { e.target.style.textDecoration = 'none'; }}
          >
            {val}
          </span>
          <span
            title={`Outlet Code: ${row.code}`}
            style={{
              fontSize: '10.5px',
              fontFamily: 'var(--font-mono)',
              fontWeight: 600,
              color: 'var(--text-muted)',
              marginTop: '2px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {row.code}
          </span>
        </div>
      )
    },
    {
      key: 'campus',
      header: 'Campus',
      render: (val) => {
        const campStr = typeof val === 'object' ? (val?.name || val?.id || '—') : (val || '—');
        return (
          <span
            title={campStr}
            style={{
              fontSize: '12px',
              fontWeight: 500,
              color: 'var(--text-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              display: 'block',
              maxWidth: '95px'
            }}
          >
            {campStr}
          </span>
        );
      }
    },
    {
      key: 'location',
      header: 'Location',
      render: (val) => (
        <span
          style={{
            fontSize: '11.5px',
            color: 'var(--text-secondary)',
            display: 'block',
            maxWidth: '120px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}
          title={val}
        >
          {val}
        </span>
      )
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (_, row) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '11px', maxWidth: '135px', overflow: 'hidden' }}>
          {row.contactPhone && (
            <span
              title={row.contactPhone}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap'
              }}
            >
              <Phone size={11} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.contactPhone}</span>
            </span>
          )}
          {row.contactEmail && (
            <span
              title={row.contactEmail}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                color: 'var(--text-muted)',
                whiteSpace: 'nowrap'
              }}
            >
              <Mail size={11} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {row.contactEmail}
              </span>
            </span>
          )}
        </div>
      )
    },
    {
      key: 'assignedStaff',
      header: 'Assigned Staff',
      render: (val, row) => {
        const staff = getAssignedStaff({ ...row, assignedStaff: Array.isArray(val) ? val : row.assignedStaff });
        if (staff.length === 0) {
          return <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Not assigned</span>;
        }
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', minWidth: '120px', maxWidth: '180px' }}>
            {staff.map((person, index) => (
              <div key={person.staffId ?? person.id ?? `${person.name}-${index}`} style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                <span
                  title={(person.name || '').replace(/\s*\([^)]*\)/g, '').trim() || '—'}
                  style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-primary)' }}
                >
                  {(person.name || '').replace(/\s*\([^)]*\)/g, '').trim() || '—'}
                </span>
                <span title={person.role || ''} style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                  {person.role || '—'}
                </span>
              </div>
            ))}
          </div>
        );
      }
    },
    {
      key: 'hours',
      header: 'Hours',
      render: (_, row) => (
        <div style={{ fontSize: '11px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
          <div>{formatTime12Hour(row.openingTime)}</div>
          <div style={{ color: 'var(--text-muted)' }}>to {formatTime12Hour(row.closingTime)}</div>
        </div>
      )
    },
    {
      key: 'workingDays',
      header: 'Days',
      render: (val) => {
        const formatted = formatWorkingDays(val);
        return (
          <span
            style={{
              fontSize: '11.5px',
              color: 'var(--text-secondary)',
              display: 'block',
              maxWidth: '95px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
            title={Array.isArray(val) ? val.join(', ') : formatted}
          >
            {formatted}
          </span>
        );
      }
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      render: (val) => <StatusBadge status={val} size="sm" />
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'center',
      width: '86px',
      render: (_, row) => {
        const isActive = row.status === 'Active';
        return (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
            <button
              type="button"
              onClick={() => setPreviewCanteen(row)}
              style={{
                background: 'none',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--border-radius-sm)',
                padding: '5px',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title="View Canteen Details"
              aria-label="View Canteen Details"
            >
              <Eye size={14} />
            </button>

            <button
              type="button"
              onClick={() => navigate(adminCanteenPath(`outlets/${row.id}/edit`))}
              style={{
                background: 'none',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--border-radius-sm)',
                padding: '5px',
                color: 'var(--color-accent)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title="Edit Canteen"
              aria-label="Edit Canteen"
            >
              <Edit size={14} />
            </button>

            <button
              type="button"
              onClick={() => onToggleStatus(row)}
              style={{
                border: `1px solid ${isActive ? 'var(--color-danger-border)' : 'var(--color-success-border)'}`,
                backgroundColor: isActive ? 'var(--color-danger-bg)' : 'var(--color-success-bg)',
                borderRadius: 'var(--border-radius-sm)',
                padding: '5px',
                color: isActive ? 'var(--color-danger)' : 'var(--color-success)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title={isActive ? 'Deactivate Canteen' : 'Activate Canteen'}
              aria-label={isActive ? 'Deactivate Canteen' : 'Activate Canteen'}
            >
              <Power size={14} />
            </button>
          </div>
        );
      }
    }
  ];

  const detailRows = previewCanteen ? [
    ['Canteen Name', previewCanteen.name],
    ['Outlet Code', previewCanteen.code],
    ['Campus', typeof previewCanteen.campus === 'object' ? previewCanteen.campus?.name : previewCanteen.campus],
    ['Location', previewCanteen.location],
    ['Contact Number', previewCanteen.contactPhone],
    ['Contact Email', previewCanteen.contactEmail],
    ['Opening Time', formatTime12Hour(previewCanteen.openingTime)],
    ['Closing Time', formatTime12Hour(previewCanteen.closingTime)],
    ['Working Days', formatWorkingDays(previewCanteen.workingDays)],
    ['Assigned Staff', getAssignedStaff(previewCanteen).map((person) => person.name).filter(Boolean).join(', ')],
    ['FSSAI License Number', previewCanteen.fssaiLicenseNumber],
    ['FSSAI Valid Till', previewCanteen.fssaiValidTill],
    ['Status', previewCanteen.status],
    ['Order Acceptance', previewCanteen.isOrderAcceptanceEnabled ? 'Accepting Orders' : 'Not Accepting Orders'],
  ] : [];

  return (
    <>
      <DataTable
        columns={columns}
        data={canteens}
        loading={loading}
        footer={footer}
        style={{ borderTopLeftRadius: 0, borderTopRightRadius: 0 }}
      />
      <Modal
        isOpen={Boolean(previewCanteen)}
        onClose={() => setPreviewCanteen(null)}
        title={previewCanteen?.name || 'Outlet Details'}
        subtitle="Outlet details"
        maxWidth="720px"
      >
        {previewCanteen && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px 20px' }}>
              {detailRows.map(([label, value]) => (
                <div key={label} style={{ minWidth: 0 }}>
                  <div style={{ marginBottom: '4px', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{label}</div>
                  <div style={{ fontSize: '13px', color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>
                    {label === 'Status' ? <StatusBadge status={value} size="sm" /> : (value || 'Not provided')}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '22px', paddingTop: '14px', borderTop: '1px solid var(--border-color)' }}>
              <Button
                variant="primary"
                onClick={() => {
                  const outletId = previewCanteen.id;
                  setPreviewCanteen(null);
              navigate(adminCanteenPath(`outlets/${outletId}/edit`));
                }}
              >
                Edit Outlet
              </Button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
};
