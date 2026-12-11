import React from 'react';
import { BellRing, Clock, X } from 'lucide-react';
import { useStaffOrderNotifications } from '../hooks/useStaffOrderNotifications';
import styles from '../styles/staff.module.css';

/**
 * Floating bottom-right single order alert card scoped strictly to the Canteen Staff portal.
 * Always displays only the latest new order notification without queuing multiple popups,
 * preserving the existing bottom-right placement, animation, and styling.
 */
export const StaffOrderNotificationCard = () => {
  const {
    activeNotification,
    secondsLeft,
    isExiting,
    dismissNotification
  } = useStaffOrderNotifications();

  return (
    <div role="region" aria-label="New Order Notifications">
      {/* Screen-reader live region without stealing user focus */}
      <div className={styles.srOnly} aria-live="polite" aria-atomic="true">
        {activeNotification
          ? `New Order Received! ${activeNotification.orderName}, Customer: ${activeNotification.customerName}, Token: ${activeNotification.token}`
          : ''}
      </div>

      {activeNotification && (
        <div className={styles.orderNotifPopover}>
          <div
            key={activeNotification.key}
            className={`${styles.orderNotifCard} ${isExiting ? styles.orderNotifExiting : ''}`}
          >
            <div className={styles.orderNotifContent}>
              <div className={styles.orderNotifIcon} aria-hidden="true">
                <BellRing size={20} />
                <span className={styles.orderNotifPulse} />
              </div>

              <div className={styles.orderNotifBody}>
                <div className={styles.orderNotifHeader}>
                  <span className={styles.orderNotifHeading}>New Order Received!</span>
                  <div className={styles.orderNotifActions}>
                    <span
                      className={styles.orderNotifCountdown}
                      aria-label={`${secondsLeft} seconds remaining`}
                    >
                      <Clock size={11} aria-hidden="true" />
                      {secondsLeft}s
                    </span>
                    <button
                      type="button"
                      onClick={dismissNotification}
                      className={styles.orderNotifClose}
                      aria-label={`Close order notification for token ${activeNotification.token}`}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className={styles.orderNotifDetails}>
                  <div className={styles.orderNotifName} title={activeNotification.itemsSummary}>
                    {activeNotification.orderName}
                  </div>
                  <span className={styles.orderNotifToken}>
                    Token: {activeNotification.token}
                  </span>
                </div>

                {activeNotification.orderNumber && (
                  <div className={styles.orderNotifToken}>Order: {activeNotification.orderNumber}</div>
                )}

                <div
                  style={{
                    fontSize: '11.5px',
                    color: 'var(--text-secondary, #475569)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                  title={`${activeNotification.customerName} • ${activeNotification.orderDetails} — ${activeNotification.message}`}
                >
                  {activeNotification.customerName} • {activeNotification.orderDetails}
                </div>
                <div style={{ marginTop: 3, fontSize: '11px', color: 'var(--text-muted, #64748b)' }}>
                  Ordered: {activeNotification.orderDateTime}
                </div>
                <div
                  style={{
                    marginTop: 3,
                    fontSize: '11px',
                    color: 'var(--text-secondary, #475569)',
                    overflowWrap: 'anywhere'
                  }}
                  title={activeNotification.itemsSummary}
                >
                  Items: {activeNotification.itemsSummary}
                </div>
                <div style={{ marginTop: 3, fontSize: '11px', color: 'var(--text-muted, #64748b)' }}>
                  {activeNotification.message}
                </div>
              </div>
            </div>

            <div className={styles.orderNotifProgressTrack} aria-hidden="true">
              <div key={`bar-${activeNotification.key}`} className={styles.orderNotifProgressBar} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StaffOrderNotificationCard;
