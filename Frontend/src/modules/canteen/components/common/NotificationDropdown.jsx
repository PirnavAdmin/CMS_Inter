import { customerCanteenPath } from '@/modules/canteen/utils/canteenPortalPaths.js';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  Check,
  Trash2,
  Volume2,
  VolumeX,
  ExternalLink,
  ShoppingBag,
  Package,
  AlertTriangle,
  CheckCircle2,
  MessageSquare,
  X,
  Radio
} from 'lucide-react';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { useAuth } from '../../app/providers/AuthProvider';

const formatTimeAgo = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const now = new Date();
  const diffSec = Math.floor((now - date) / 1000);

  if (diffSec < 45) return 'Just now';
  if (diffSec < 90) return '1m ago';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays}d ago`;
};

export const NotificationDropdown = ({ align = 'right' }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('unread'); // 'unread' | 'all' | 'order' | 'inventory'
  const dropdownRef = useRef(null);
  const navigate = useNavigate();
  const { user } = useAuth();

  const {
    notifications,
    unreadCount,
    isConnected,
    soundEnabled,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearAll,
    toggleSound,
    requestDesktopPermission
  } = useNotifications();

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const filteredNotifications = useMemo(() => {
    if (!notifications || !Array.isArray(notifications)) return [];
    if (activeTab === 'unread') {
      return notifications.filter((n) => !n.isRead);
    }
    if (activeTab === 'order') {
      return notifications.filter((n) => n.category === 'Order');
    }
    if (activeTab === 'inventory') {
      return notifications.filter((n) => n.category === 'Inventory');
    }
    return notifications;
  }, [notifications, activeTab]);

  const handleNotificationClick = (notif) => {
    const notifId = notif.id ?? notif.notificationId;
    if (notifId && !notif.isRead) {
      markAsRead(notifId);
    }
    setIsOpen(false);

    // Resolve target path based on user role and notification payload
    const role = (user?.cmsRole || user?.role || '').toLowerCase();
    const cat = (notif.category || '').toLowerCase();
    const type = (notif.entityType || '').toLowerCase();
    const titleLower = (notif.title || '').toLowerCase();
    const msgLower = (notif.message || '').toLowerCase();
    const rawUrl = notif.actionUrl || '';
    const combinedText = `${cat} ${type} ${titleLower} ${msgLower} ${rawUrl}`.toLowerCase();

    const isAttendanceNotif = /attendance|punch|late arrival|early departure|shift/.test(combinedText);
    const isLeaveNotif = /leave/.test(combinedText);
    const isReimbursementNotif = /reimburse|expense|claim/.test(combinedText);
    const isHolidayNotif = /holiday/.test(combinedText);
    const isWalletNotif = cat === 'wallet' || type.includes('wallet') || rawUrl.includes('/wallet');
    const isOrderNotif = cat === 'order' || type === 'order' || rawUrl.includes('/orders') || /order accepted|new order|ready for pickup|order placed|order prepared/.test(titleLower);
    const isInventoryNotif = cat === 'inventory' || cat === 'stock' || type === 'stockrequest' || type === 'inventoryitem' || /stock|inventory|requisition|expiry/.test(titleLower);

    let targetUrl = rawUrl;

    if (isWalletNotif) {
      if (role === 'cashier') {
        targetUrl = '/cashier-dashboard/wallets';
      } else if (role.includes('canteen manager') || role.includes('canteen admin')) {
        targetUrl = '/canteen-manager/wallets';
      } else if (role === 'admin' || role === 'principal') {
        targetUrl = '/admin-dashboard/canteen/wallets';
      } else if (role.includes('non-teaching') || role.includes('nonteaching') || role.includes('reception')) {
        targetUrl = '/non-teaching-dashboard/canteen/wallet';
      } else if (role.includes('faculty') || role.includes('teacher') || role === 'hod') {
        targetUrl = '/faculty-dashboard/canteen/wallet';
      } else {
        targetUrl = customerCanteenPath('wallet');
      }
      navigate(targetUrl);
      return;
    }

    if (role === 'student' || role === 'faculty' || role === 'customer') {
      if (isOrderNotif) {
        targetUrl = customerCanteenPath('orders');
      } else if (!targetUrl) {
        targetUrl = customerCanteenPath('dashboard');
      }
    } else if (role === 'staff' || role.includes('chef') || role.includes('canteen staff')) {
      if (isAttendanceNotif) {
        targetUrl = '/canteen-staff-dashboard/attendance';
      } else if (isLeaveNotif) {
        targetUrl = '/canteen-staff-dashboard/leave';
      } else if (isReimbursementNotif) {
        targetUrl = '/canteen-staff-dashboard/reimbursements';
      } else if (isHolidayNotif) {
        targetUrl = '/canteen-staff-dashboard/holidays';
      } else if (isOrderNotif) {
        if (titleLower.includes('accepted') || titleLower.includes('start preparation') || titleLower.includes('preparing')) {
          targetUrl = '/canteen-staff-dashboard/kitchen';
        } else if (titleLower.includes('ready') || titleLower.includes('pickup')) {
          targetUrl = '/canteen-staff-dashboard/verify';
        } else {
          targetUrl = '/canteen-staff-dashboard/board';
        }
      } else if (isInventoryNotif) {
        targetUrl = '/canteen-staff-dashboard/inventory?view=request';
      } else if (!targetUrl || !targetUrl.startsWith('/canteen-staff-dashboard')) {
        targetUrl = '/canteen-staff-dashboard';
      }
    } else if (role === 'cashier') {
      if (isAttendanceNotif) {
        targetUrl = '/cashier-dashboard/my-attendance';
      } else if (isLeaveNotif) {
        targetUrl = '/cashier-dashboard/leave';
      } else if (isReimbursementNotif) {
        targetUrl = '/cashier-dashboard/reimbursements';
      } else if (isHolidayNotif) {
        targetUrl = '/cashier-dashboard/holidays';
      } else if (isOrderNotif) {
        targetUrl = '/cashier-dashboard/orders';
      } else if (!targetUrl || !targetUrl.startsWith('/cashier-dashboard')) {
        targetUrl = '/cashier-dashboard';
      }
    } else if (role.includes('canteen manager') || role.includes('canteen admin')) {
      if (isAttendanceNotif) {
        targetUrl = '/canteen-manager/my-attendance';
      } else if (isLeaveNotif) {
        targetUrl = '/canteen-manager/leave';
      } else if (isReimbursementNotif) {
        targetUrl = '/canteen-manager/reimbursements';
      } else if (isHolidayNotif) {
        targetUrl = '/canteen-manager/holidays';
      } else if (isOrderNotif) {
        targetUrl = '/canteen-manager/orders';
      } else if (isInventoryNotif) {
        targetUrl = '/canteen-manager/inventory';
      } else if (!targetUrl || !targetUrl.startsWith('/canteen-manager')) {
        targetUrl = '/canteen-manager';
      }
    } else if (role === 'admin') {
      if (isOrderNotif) {
        targetUrl = '/admin-dashboard/canteen/orders';
      } else if (isInventoryNotif) {
        targetUrl = '/admin-dashboard/canteen/inventory';
      } else if (!targetUrl) {
        targetUrl = '/admin-dashboard/canteen';
      }
    }

    if (targetUrl) {
      navigate(targetUrl);
    }
  };

  const getNotificationIcon = (notif) => {
    const title = (notif.title || '').toLowerCase();
    const type = notif.type;
    const cat = notif.category;

    if (title.includes('ready') || type === 'Success') {
      return <CheckCircle2 size={16} style={{ color: '#10b981' }} />;
    }
    if (type === 'Danger') {
      return <AlertTriangle size={16} style={{ color: '#ef4444' }} />;
    }
    if (type === 'Warning') {
      return <AlertTriangle size={16} style={{ color: '#f59e0b' }} />;
    }
    if (cat === 'Inventory') {
      return <Package size={16} style={{ color: '#6366f1' }} />;
    }
    if (cat === 'Feedback') {
      return <MessageSquare size={16} style={{ color: '#a855f7' }} />;
    }
    return <ShoppingBag size={16} style={{ color: 'var(--color-primary, #2563eb)' }} />;
  };

  return (
    <div style={{ position: 'relative', display: 'inline-block' }} ref={dropdownRef}>
      {/* Small Compact & Responsive Theme-Based Bell Trigger Button */}
      <button
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          requestDesktopPermission?.();
        }}
        title="Notifications"
        aria-label="Notifications"
        style={{
          position: 'relative',
          width: '32px',
          height: '32px',
          borderRadius: '50%',
          border: '1px solid var(--border-color)',
          backgroundColor: isOpen ? 'var(--bg-surface-hover)' : 'var(--bg-muted)',
          color: isOpen ? 'var(--color-primary)' : 'var(--text-secondary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          transition: 'all var(--transition-fast)',
          flexShrink: 0
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = 'var(--bg-surface-hover)';
          e.currentTarget.style.borderColor = 'var(--color-accent, #2563eb)';
          e.currentTarget.style.color = 'var(--text-primary)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = isOpen ? 'var(--bg-surface-hover)' : 'var(--bg-muted)';
          e.currentTarget.style.borderColor = isOpen ? 'var(--color-accent, #2563eb)' : 'var(--border-color)';
          e.currentTarget.style.color = isOpen ? 'var(--color-primary)' : 'var(--text-secondary)';
        }}
      >
        <Bell size={15} />

        {/* Small Count Indicator at TOP-RIGHT of Icon */}
        {unreadCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: '-3px',
              right: '-3px',
              backgroundColor: '#ef4444',
              color: '#ffffff',
              fontSize: '9px',
              fontWeight: 800,
              minWidth: '16px',
              height: '16px',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 3px',
              border: '1.5px solid var(--bg-surface, #ffffff)',
              boxShadow: '0 1px 4px rgba(0,0,0,0.25)',
              lineHeight: 1,
              zIndex: 2
            }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Notification Dropdown Modal (Matching second reference card style) */}
      {isOpen && (
        <>
          <div
            onClick={() => setIsOpen(false)}
            style={{ position: 'fixed', inset: 0, zIndex: 90 }}
          />
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              right: align === 'right' ? 0 : 'auto',
              left: align === 'left' ? 0 : 'auto',
              width: '360px',
              maxWidth: 'calc(100vw - 32px)',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius-md, 12px)',
              boxShadow: 'var(--shadow-md, 0 10px 25px rgba(0,0,0,0.15))',
              zIndex: 100,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              animation: 'fadeIn 0.15s ease'
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '12px 16px',
                borderBottom: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: 'var(--bg-app)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Notifications
                </span>
                {unreadCount > 0 ? (
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      backgroundColor: 'var(--color-primary-light, #eff6ff)',
                      color: 'var(--color-primary, #2563eb)',
                      padding: '1px 7px',
                      borderRadius: '10px',
                      border: '1px solid var(--color-primary-border, #bfdbfe)'
                    }}
                  >
                    {unreadCount} unread
                  </span>
                ) : (
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      color: 'var(--color-success, #16a34a)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '3px'
                    }}
                  >
                    <Check size={12} /> All caught up
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {/* Sound Toggle */}
                <button
                  type="button"
                  onClick={toggleSound}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '5px',
                    cursor: 'pointer',
                    color: soundEnabled ? 'var(--color-success, #10b981)' : 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    borderRadius: '6px'
                  }}
                  title={soundEnabled ? 'Mute notification sounds' : 'Unmute notification sounds'}
                >
                  {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                </button>

                {/* Mark all as read */}
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllAsRead}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: '5px',
                      cursor: 'pointer',
                      color: 'var(--color-primary, #2563eb)',
                      display: 'flex',
                      alignItems: 'center',
                      borderRadius: '6px'
                    }}
                    title="Mark all as read"
                  >
                    <CheckCheck size={16} />
                  </button>
                )}

                {/* Clear all */}
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAll}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: '5px',
                      cursor: 'pointer',
                      color: 'var(--text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      borderRadius: '6px'
                    }}
                    title="Clear all notifications"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* Filter Tabs */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '0 12px',
                borderBottom: '1px solid var(--border-color-subtle, #f1f5f9)',
                backgroundColor: 'var(--bg-surface)',
                gap: '4px'
              }}
            >
              {[
                { id: 'unread', label: `Unread (${unreadCount})` },
                { id: 'all', label: `All (${notifications.length})` },
                { id: 'order', label: 'Orders' },
                { id: 'inventory', label: 'Stock' }
              ].map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    style={{
                      padding: '8px 10px',
                      fontSize: '11.5px',
                      fontWeight: isSelected ? 700 : 500,
                      color: isSelected ? 'var(--color-primary, #2563eb)' : 'var(--text-secondary)',
                      background: 'none',
                      border: 'none',
                      borderBottom: isSelected ? '2px solid var(--color-primary, #2563eb)' : '2px solid transparent',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Scrollable Notifications List */}
            <div
              className="thin-scrollbar"
              style={{
                maxHeight: '340px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column'
              }}
            >
              {filteredNotifications.length === 0 ? (
                <div style={{ padding: '36px 16px', textAlign: 'center' }}>
                  <Bell size={28} style={{ color: 'var(--text-muted)', opacity: 0.4, margin: '0 auto 8px' }} />
                  <p style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {activeTab === 'unread' ? 'No unread notifications' : 'No notifications found'}
                  </p>
                  <p style={{ margin: '4px 0 0', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                    {activeTab === 'unread'
                      ? 'You are all caught up for now!'
                      : 'All notification alerts will appear here.'}
                  </p>
                </div>
              ) : (
                filteredNotifications.map((notif) => {
                  const isUnread = !notif.isRead;
                  return (
                    <div
                      key={notif.id}
                      onClick={() => handleNotificationClick(notif)}
                      style={{
                        padding: '10px 14px',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                        cursor: 'pointer',
                        backgroundColor: isUnread ? 'var(--color-primary-light, #eff6ff)' : 'transparent',
                        borderBottom: '1px solid var(--border-color-subtle, #f1f5f9)',
                        transition: 'background-color 0.15s ease',
                        position: 'relative'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = isUnread ? 'var(--color-primary-light, #eff6ff)' : 'var(--bg-muted)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = isUnread ? 'var(--color-primary-light, #eff6ff)' : 'transparent';
                      }}
                    >
                      {/* Category Icon */}
                      <div
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          backgroundColor: 'var(--bg-muted)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: '2px'
                        }}
                      >
                        {getNotificationIcon(notif)}
                      </div>

                      {/* Notification Body */}
                      <div style={{ flex: 1, minWidth: 0, paddingRight: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                          <span
                            style={{
                              fontSize: '12.5px',
                              fontWeight: isUnread ? 700 : 600,
                              color: 'var(--text-primary)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {notif.title}
                          </span>
                          <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                            {formatTimeAgo(notif.createdAt)}
                          </span>
                        </div>

                        <p
                          style={{
                            margin: '3px 0 0',
                            fontSize: '11.5px',
                            color: 'var(--text-secondary)',
                            lineHeight: 1.4,
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden'
                          }}
                        >
                          {notif.message}
                        </p>

                        <div style={{ marginTop: '4px' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleNotificationClick(notif);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              cursor: 'pointer',
                              fontSize: '11px',
                              fontWeight: 600,
                              color: 'var(--color-primary, #2563eb)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px'
                            }}
                          >
                            View details <ExternalLink size={11} />
                          </button>
                        </div>
                      </div>

                      {/* Delete / Dismiss Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNotification(notif.id);
                        }}
                        style={{
                          position: 'absolute',
                          top: '10px',
                          right: '8px',
                          background: 'none',
                          border: 'none',
                          color: 'var(--text-muted)',
                          cursor: 'pointer',
                          padding: '3px',
                          borderRadius: '4px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                        title="Dismiss notification"
                        aria-label="Dismiss notification"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer with connection status */}
            <div
              style={{
                padding: '8px 14px',
                borderTop: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-app)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '11px',
                color: 'var(--text-muted)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Radio size={12} style={{ color: isConnected ? 'var(--color-success, #10b981)' : 'var(--text-muted)' }} />
                <span>{isConnected ? 'Real-time WebSocket active' : 'Connecting WebSocket...'}</span>
              </div>
              <span>Sound: {soundEnabled ? 'ON' : 'OFF'}</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default NotificationDropdown;
