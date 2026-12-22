import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Store, ChevronDown, CheckCircle2 } from 'lucide-react';
import { useCanteensContext } from '../../app/providers/CanteenProvider';
import { useAuth } from '../../app/providers/AuthProvider';

export function CanteenNavbarOutletPill({ allowSwitch = false, alignRight = false }) {
  const { user } = useAuth();
  const {
    canteens = [],
    authorizedOutlets,
    selectedOutlet,
    setSelectedOutlet,
    selectedOutletObj,
    myAssignedOutlet,
    myAssignedOutletLoaded,
    isRestrictedToAssignedOutlet,
  } = useCanteensContext();

  const [open, setOpen] = useState(false);
  const [panelPos, setPanelPos] = useState(null);
  const wrapRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const updatePosition = () => {
      if (!wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      setPanelPos({
        top: rect.bottom + 8,
        left: alignRight ? undefined : rect.left,
        right: alignRight ? Math.max(12, window.innerWidth - rect.right) : undefined,
      });
    };
    updatePosition();

    const handleOutside = (e) => {
      if (
        wrapRef.current?.contains(e.target) ||
        panelRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, alignRight]);

  const switchableOutlets =
    Array.isArray(authorizedOutlets) && authorizedOutlets.length > 0
      ? authorizedOutlets
      : canteens;
  const hasScopedOutlets =
    Array.isArray(authorizedOutlets) &&
    canteens.length > 0 &&
    authorizedOutlets.length < canteens.length;

  const isFixedOutlet = !allowSwitch || isRestrictedToAssignedOutlet;
  const assignedName =
    myAssignedOutlet?.name ||
    myAssignedOutlet?.outletName ||
    user?.outletName ||
    user?.assignedOutlet?.name ||
    '';

  const outletName = isFixedOutlet
    ? (selectedOutletObj?.name || assignedName || (myAssignedOutletLoaded ? 'No Outlet Assigned' : 'Loading...'))
    : (
      selectedOutletObj?.name ||
      (selectedOutlet === 'ALL' ? 'All Outlets' : '') ||
      myAssignedOutlet?.name ||
      user?.outletName ||
      user?.assignedOutlet?.name ||
      'Main Canteen'
    );

  const canSwitch = Boolean(allowSwitch && !isRestrictedToAssignedOutlet && switchableOutlets.length > 0);

  if (!canSwitch) {
    return (
      <div className="cms-academic-dropdown-wrap" ref={wrapRef}>
        <div
          className="cms-academic-btn"
          style={{ cursor: 'default', userSelect: 'none' }}
          aria-label="Assigned Canteen Outlet"
          title={outletName}
        >
          <div className="cms-academic-btn-icon">
            <Store size={16} color="var(--cms-primary)" />
          </div>
          <div className="cms-academic-btn-text">
            <span className="cms-academic-btn-label">Outlet</span>
            <span className="cms-academic-btn-value">{outletName}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="cms-academic-dropdown-wrap" ref={wrapRef} style={open ? { zIndex: 120 } : undefined}>
      <button
        type="button"
        className={`cms-academic-btn ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label="Select Canteen Outlet"
        aria-expanded={open}
        title={outletName}
      >
        <div className="cms-academic-btn-icon">
          <Store size={16} color="var(--cms-primary)" />
        </div>
        <div className="cms-academic-btn-text">
          <span className="cms-academic-btn-label">Outlet</span>
          <span className="cms-academic-btn-value">{outletName}</span>
        </div>
        <ChevronDown size={12} className="cms-academic-btn-arrow" />
      </button>

      {open && panelPos && typeof document !== 'undefined' && createPortal(
        <div
          ref={panelRef}
          className="cms-academic-dropdown-panel"
          style={{
            position: 'fixed',
            top: panelPos.top,
            left: panelPos.left ?? 'auto',
            right: panelPos.right ?? 'auto',
            zIndex: 9999,
            marginTop: 0,
          }}
        >
          <div className="cms-academic-panel-header">Select Canteen Outlet</div>
          <div className="cms-academic-panel-list">
            {!hasScopedOutlets && (
              <button
                type="button"
                className={`cms-academic-panel-item ${selectedOutlet === 'ALL' ? 'is-selected' : ''}`}
                onClick={() => {
                  setSelectedOutlet('ALL');
                  setOpen(false);
                }}
              >
                <span className="cms-academic-item-name">All Campus Outlets</span>
                {selectedOutlet === 'ALL' && <CheckCircle2 size={15} className="cms-academic-check" />}
              </button>
            )}
            {switchableOutlets.map((c) => {
              const cid = String(c.outletId ?? c.id);
              const isSelected = String(selectedOutlet) === cid;
              return (
                <button
                  key={cid}
                  type="button"
                  className={`cms-academic-panel-item ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => {
                    setSelectedOutlet(cid);
                    setOpen(false);
                  }}
                >
                  <span className="cms-academic-item-name">{c.name}</span>
                  {isSelected && <CheckCircle2 size={15} className="cms-academic-check" />}
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

export function CanteenCompactOutletSummary({ allowSwitch = false }) {
  const { user } = useAuth();
  const {
    selectedOutlet,
    selectedOutletObj,
    myAssignedOutlet,
    myAssignedOutletLoaded,
    isRestrictedToAssignedOutlet,
  } = useCanteensContext();

  const isFixedOutlet = !allowSwitch || isRestrictedToAssignedOutlet;
  const assignedName =
    myAssignedOutlet?.name ||
    myAssignedOutlet?.outletName ||
    user?.outletName ||
    user?.assignedOutlet?.name ||
    '';

  const outletName = isFixedOutlet
    ? (selectedOutletObj?.name || assignedName || (myAssignedOutletLoaded ? 'No Outlet' : 'Loading...'))
    : (
      selectedOutletObj?.name ||
      (selectedOutlet === 'ALL' ? 'All Outlets' : '') ||
      myAssignedOutlet?.name ||
      user?.outletName ||
      user?.assignedOutlet?.name ||
      'Main Canteen'
    );

  return <> • {outletName}</>;
}

export function CanteenCompactOutletSection({ allowSwitch = false, onClose }) {
  const { user } = useAuth();
  const {
    canteens = [],
    authorizedOutlets,
    selectedOutlet,
    setSelectedOutlet,
    selectedOutletObj,
    myAssignedOutlet,
    myAssignedOutletLoaded,
    isRestrictedToAssignedOutlet,
  } = useCanteensContext();

  const switchableOutlets =
    Array.isArray(authorizedOutlets) && authorizedOutlets.length > 0
      ? authorizedOutlets
      : canteens;
  const hasScopedOutlets =
    Array.isArray(authorizedOutlets) &&
    canteens.length > 0 &&
    authorizedOutlets.length < canteens.length;

  const isFixedOutlet = !allowSwitch || isRestrictedToAssignedOutlet;
  const assignedName =
    myAssignedOutlet?.name ||
    myAssignedOutlet?.outletName ||
    user?.outletName ||
    user?.assignedOutlet?.name ||
    '';

  const fixedOutletName =
    selectedOutletObj?.name || assignedName || (myAssignedOutletLoaded ? 'No Outlet Assigned' : 'Loading...');

  const canSwitch = Boolean(allowSwitch && !isRestrictedToAssignedOutlet && switchableOutlets.length > 0);

  return (
    <div className="cms-context-modal-section">
      <div className="cms-academic-panel-header">Select Canteen Outlet</div>
      <div className="cms-academic-panel-list">
        {!canSwitch ? (
          <div className="cms-academic-panel-item is-selected" style={{ cursor: 'default' }}>
            <span className="cms-academic-item-name">{fixedOutletName}</span>
            <CheckCircle2 size={15} className="cms-academic-check" />
          </div>
        ) : (
          <>
            {!hasScopedOutlets && (
              <button
                type="button"
                className={`cms-academic-panel-item ${selectedOutlet === 'ALL' ? 'is-selected' : ''}`}
                onClick={() => {
                  setSelectedOutlet('ALL');
                  onClose?.();
                }}
              >
                <span className="cms-academic-item-name">All Campus Outlets</span>
                {selectedOutlet === 'ALL' && <CheckCircle2 size={15} className="cms-academic-check" />}
              </button>
            )}
            {switchableOutlets.map((c) => {
              const cid = String(c.outletId ?? c.id);
              const isSelected = String(selectedOutlet) === cid;
              return (
                <button
                  key={cid}
                  type="button"
                  className={`cms-academic-panel-item ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => {
                    setSelectedOutlet(cid);
                    onClose?.();
                  }}
                >
                  <span className="cms-academic-item-name">{c.name}</span>
                  {isSelected && <CheckCircle2 size={15} className="cms-academic-check" />}
                </button>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

export default CanteenNavbarOutletPill;
