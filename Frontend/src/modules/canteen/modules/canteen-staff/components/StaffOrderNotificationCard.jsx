import React from 'react';
import { BellRing, Clock, X } from 'lucide-react';
import { useStaffOrderNotifications } from '../hooks/useStaffOrderNotifications';
import styles from '../styles/staff.module.css';

/**
 * Floating top-center order alert card scoped strictly to the Canteen Staff portal.
 * Displays unconditionally above headers/sidebars/pages whenever Cashier accepts an order,
 * staying visible for 30 seconds without stealing focus or disrupting staff workflows.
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
          ? `New Order Received! ${activeNotification.orderName}, Token: ${activeNotification.token}`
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
                    <span className={styles.orderNotifCountdown} aria-label={`${secondsLeft} seconds remaining`}>
                      <Clock size={11} aria-hidden="true" />
                      {secondsLeft}s
                    </span>
                    <button
                      type="button"
                      onClick={dismissNotification}
                      className={styles.orderNotifClose}
                      aria-label="Close order notification"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className={styles.orderNotifDetails}>
                  <div className={styles.orderNotifName}>{activeNotification.orderName}</div>
                  <span className={styles.orderNotifToken}>
                    Token: {activeNotification.token}
                  </span>
                </div>
              </div>
            </div>

            <div className={styles.orderNotifProgressTrack} aria-hidden="true">
              <div className={styles.orderNotifProgressBar} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StaffOrderNotificationCard;
