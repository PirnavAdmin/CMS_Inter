import React, { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export const Modal = ({
  isOpen = false,
  onClose,
  title,
  subtitle,
  children,
  footer = null,
  respectNavbar = false,
  maxWidth = '540px'
}) => {
  const [bounds, setBounds] = useState({ top: 0, left: 0 });

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    if (!isOpen) return undefined;

    const scrollTargets = [
      document.documentElement,
      document.body,
      ...Array.from(document.querySelectorAll('.cms-content, .cms-main'))
    ].filter(Boolean);

    const previousStyles = scrollTargets.map((el) => ({
      el,
      overflow: el.style.overflow,
      overflowY: el.style.overflowY,
    }));

    scrollTargets.forEach((el) => {
      el.style.overflow = 'hidden';
      el.style.overflowY = 'hidden';
    });

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      previousStyles.forEach(({ el, overflow, overflowY }) => {
        el.style.overflow = overflow;
        el.style.overflowY = overflowY;
      });
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useLayoutEffect(() => {
    if (!isOpen || !respectNavbar || typeof window === 'undefined') return undefined;

    const measureBounds = () => {
      const topbar = document.querySelector('.cms-topbar');
      const mainEl = document.querySelector('.cms-main') || document.querySelector('.cms-content');
      const top = topbar ? Math.max(0, Math.ceil(topbar.getBoundingClientRect().bottom)) : 0;
      const left = mainEl ? Math.max(0, Math.floor(mainEl.getBoundingClientRect().left)) : 0;
      setBounds((prev) => (prev.top === top && prev.left === left ? prev : { top, left }));
    };

    measureBounds();
    window.addEventListener('resize', measureBounds);

    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measureBounds);
      const topbar = document.querySelector('.cms-topbar');
      const mainEl = document.querySelector('.cms-main');
      if (topbar) observer.observe(topbar);
      if (mainEl) observer.observe(mainEl);
    }

    return () => {
      window.removeEventListener('resize', measureBounds);
      observer?.disconnect();
    };
  }, [isOpen, respectNavbar]);

  if (!isOpen) return null;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      style={
        respectNavbar
          ? {
              position: 'fixed',
              top: `${bounds.top}px`,
              left: `${bounds.left}px`,
              right: 0,
              bottom: 0,
              zIndex: 35,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 'clamp(12px, 2vh, 20px) clamp(12px, 2vw, 20px)',
              boxSizing: 'border-box',
              overflow: 'hidden',
              overscrollBehavior: 'contain'
            }
          : {
              position: 'fixed',
              inset: 0,
              zIndex: 1000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px'
            }
      }
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: respectNavbar ? 'absolute' : 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.6)',
          backdropFilter: 'blur(3px)',
          animation: 'fadeIn 0.2s ease'
        }}
      />

      {/* Modal Box */}
      <div
        style={{
          position: 'relative',
          backgroundColor: 'var(--modal-bg)',
          color: 'var(--text-primary)',
          borderRadius: 'var(--border-radius-xl)',
          boxShadow: 'var(--shadow-modal)',
          width: '100%',
          maxWidth,
          maxHeight: respectNavbar ? '100%' : '90vh',
          marginBlock: 'auto',
          display: 'flex',
          flexDirection: 'column',
          zIndex: respectNavbar ? 1 : 1001,
          animation: 'scaleIn 0.2s ease',
          overflow: 'hidden',
          border: '1px solid var(--border-color)'
        }}
      >
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: respectNavbar ? '16px 20px' : '18px 24px',
          borderBottom: '1px solid var(--border-color)',
          backgroundColor: 'var(--bg-app)',
          flexShrink: 0
        }}>
          <div>
            <h3 style={{
              margin: 0,
              fontSize: '16px',
              fontWeight: 600,
              color: 'var(--text-primary)'
            }}>
              {title}
            </h3>
            {subtitle && (
              <p style={{
                margin: '2px 0 0 0',
                fontSize: '12.5px',
                color: 'var(--text-muted)'
              }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              padding: '6px',
              borderRadius: 'var(--border-radius-sm)',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            title="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div
          className="thin-scrollbar"
          style={{
            padding: respectNavbar ? '18px 20px' : '24px',
            overflowY: 'auto',
            overflowX: 'hidden',
            overscrollBehavior: 'contain',
            flex: '1 1 auto',
            minHeight: 0
          }}
        >
          {children}
        </div>

        {footer && (
          <div style={{
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
            padding: respectNavbar ? '14px 20px' : '16px 24px',
            borderTop: '1px solid var(--border-color)',
            backgroundColor: 'var(--bg-app)',
            flexShrink: 0
          }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  if (respectNavbar && typeof document !== 'undefined') {
    const portalRoot = document.querySelector('.canteen-portal-root') || document.body;
    return createPortal(modalContent, portalRoot);
  }

  return modalContent;
};

