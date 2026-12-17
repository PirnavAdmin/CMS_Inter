import { customerCanteenPath } from '@/modules/canteen/utils/canteenPortalPaths.js';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  ShoppingCart,
  Star,
  Plus,
  Minus,
  Clock,
  LayoutGrid,
  UtensilsCrossed,
  X,
  Zap,
  ArrowRight,
  Store
} from 'lucide-react';
import { useAuth } from '../../../../app/providers/AuthProvider';
import { useTheme } from '../../../../hooks/useTheme';
import { useCustomerMenu } from '../../menu/hooks/useCustomerMenu';
import { useCart } from '../../cart/hooks/useCart';
import { customerOrderService } from '../../orders/services/customerOrderService';
import { feedbackService } from '../../../admin/feedback/services/feedbackService';
import { SafeImage } from '../../../../components/common/SafeImage';
import { FoodRatingModal, inMemoryRatedOrderIds } from '../../feedback/components/FoodRatingModal';
import { subscribeToOrderSync } from '../../../../utils/orderSync';
import { WalletBalanceBadge } from '../../../../components/common/WalletBalanceBadge';

export const CustomerDashboardPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isDark } = useTheme();
  const {
    canteens = [],
    selectedOutlet,
    setSelectedOutlet,
    allFoodItems = [],
    categories = [],
    selectedCategory,
    setSelectedCategory,
    selectedFoodType,
    setSelectedFoodType,
    loading = false
  } = useCustomerMenu();

  const {
    cartItems = [],
    addToCart,
    updateQuantity,
    removeFromCart,
    itemCount = 0,
    totalAmount = 0,
    setIsDrawerOpen
  } = useCart();

  const [orders, setOrders] = useState([]);
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedDiet, setSelectedDiet] = useState('ALL'); // 'ALL' | 'VEG' | 'NON_VEG'

  const todayOrdersCount = useMemo(() => {
    if (!Array.isArray(orders) || orders.length === 0) return 0;
    const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    return orders.filter((ord) => {
      const rawDate = ord?.orderDate || ord?.OrderDate || ord?.createdAt || ord?.CreatedAt || ord?.date;
      if (!rawDate) return false;
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) return false;
      const ordKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
      return ordKey === todayKey;
    }).length;
  }, [orders]);

  // Rating modal state
  const [isRatingModalOpen, setIsRatingModalOpen] = useState(false);
  const [orderToRate, setOrderToRate] = useState(null);
  const [ratedOrderIds, setRatedOrderIds] = useState(new Set());

  // Load existing feedback records from backend to know which orders are already rated
  useEffect(() => {
    let isMounted = true;
    const loadFeedback = () => {
      feedbackService.getAll().then((list) => {
        if (!isMounted) return;
        const ids = new Set((Array.isArray(list) ? list : []).map(f => String(f.orderId || '').trim()).filter(Boolean));
        setRatedOrderIds(ids);
      }).catch(() => {});
    };
    loadFeedback();
    window.addEventListener('campus-changed', loadFeedback);
    window.addEventListener('academic-year-changed', loadFeedback);
    window.addEventListener('cms-auth-login', loadFeedback);
    return () => {
      isMounted = false;
      window.removeEventListener('campus-changed', loadFeedback);
      window.removeEventListener('academic-year-changed', loadFeedback);
      window.removeEventListener('cms-auth-login', loadFeedback);
    };
  }, []);

  // Listen to new feedback submissions in real-time
  useEffect(() => {
    const handleFeedbackCreated = (e) => {
      const ordId = String(e.detail?.orderId || '').trim();
      if (ordId) {
        setRatedOrderIds(prev => new Set([...prev, ordId]));
      }
    };
    window.addEventListener('cms:feedback_created', handleFeedbackCreated);
    return () => window.removeEventListener('cms:feedback_created', handleFeedbackCreated);
  }, []);

  // Fetch orders on mount and update on order events (no continuous background hitting)
  useEffect(() => {
    let isMounted = true;
    const fetchOrders = async () => {
      try {
        const list = await customerOrderService.getCustomerOrders(user);
        if (isMounted) setOrders(Array.isArray(list) ? list : []);
      } catch (err) {
        console.warn('Could not load orders:', err);
      }
    };
    fetchOrders();

    const unsubscribe = subscribeToOrderSync(fetchOrders, fetchOrders);
    window.addEventListener('focus', fetchOrders);
    window.addEventListener('campus-changed', fetchOrders);
    window.addEventListener('academic-year-changed', fetchOrders);
    window.addEventListener('cms-auth-login', fetchOrders);

    return () => {
      isMounted = false;
      unsubscribe();
      window.removeEventListener('focus', fetchOrders);
      window.removeEventListener('campus-changed', fetchOrders);
      window.removeEventListener('academic-year-changed', fetchOrders);
      window.removeEventListener('cms-auth-login', fetchOrders);
    };
  }, [user]);

  // When a recent order is collected or completed, automatically prompt the feedback modal if not yet rated/skipped
  useEffect(() => {
    if (!Array.isArray(orders) || orders.length === 0) return;

    // Sort descending by time so the most recent order is checked first
    const sorted = [...orders].sort((a, b) => {
      const timeA = new Date(a.orderDate || a.createdAt || 0).getTime();
      const timeB = new Date(b.orderDate || b.createdAt || 0).getTime();
      return timeB - timeA;
    });

    const recentCollected = sorted.find(o => o && (o.status === 'Collected' || o.status === 'Completed'));
    if (recentCollected) {
      const orderId = String(recentCollected.id || recentCollected.orderId || '').trim();
      const isAlreadyRated = ratedOrderIds.has(orderId) ||
        inMemoryRatedOrderIds.has(orderId) ||
        (recentCollected.id && (ratedOrderIds.has(`ORD-${recentCollected.id}`) || inMemoryRatedOrderIds.has(`ORD-${recentCollected.id}`))) ||
        (recentCollected.orderId && (ratedOrderIds.has(String(recentCollected.orderId)) || inMemoryRatedOrderIds.has(String(recentCollected.orderId))));

      if (!isAlreadyRated) {
        const timer = setTimeout(() => {
          window.dispatchEvent(new CustomEvent('cms:open-dish-feedback', { detail: { order: recentCollected } }));
        }, 600);
        return () => clearTimeout(timer);
      }
    }
  }, [orders, ratedOrderIds]);

  // Listen to external manual review open triggers
  useEffect(() => {
    const handleOpenRating = (e) => {
      const target = e.detail?.order || orders.find(o => o.status === 'Collected' || o.status === 'Completed') || orders[0];
      if (target) {
        window.dispatchEvent(new CustomEvent('cms:open-dish-feedback', { detail: { order: target } }));
      }
    };
    window.addEventListener('cms:open-rating-modal', handleOpenRating);
    return () => window.removeEventListener('cms:open-rating-modal', handleOpenRating);
  }, [orders]);

  // Normalize category pills list from live backend categories
  const categoryPills = useMemo(() => {
    const list = Array.isArray(categories) ? categories : [];
    const normalized = list.map(c => {
      if (typeof c === 'string') return { id: c, name: c };
      return {
        id: c?.name || c?.id || 'Category',
        name: c?.name || c?.id || 'Category',
        status: c?.status
      };
    });

    const activeList = normalized.filter(c => c.status !== 'Inactive');

    if (!activeList.some(c => c.id === 'ALL')) {
      return [{ id: 'ALL', name: 'All Categories' }, ...activeList];
    }
    return activeList;
  }, [categories]);

  // Dietary filter helpers
  const isItemVeg = useCallback((item) => {
    if (!item) return false;
    if (item.isVeg === true || item.isVegetarian === true) return true;
    const ft = (item.foodType || item.dietary || item.category || '').toLowerCase();
    if (ft.includes('non') || ft.includes('egg') || ft.includes('meat') || ft.includes('chicken') || ft.includes('mutton') || ft.includes('fish')) {
      return false;
    }
    return ft.includes('veg');
  }, []);

  const isItemNonVeg = useCallback((item) => {
    if (!item) return false;
    if (item.isVeg === false || item.isVegetarian === false) return true;
    const ft = (item.foodType || item.dietary || item.category || '').toLowerCase();
    return ft.includes('non') || ft.includes('egg') || ft.includes('meat') || ft.includes('chicken') || ft.includes('mutton') || ft.includes('fish');
  }, []);

  const handleDietSelect = (dietKey) => {
    setSelectedDiet(dietKey);
    if (setSelectedFoodType) {
      if (dietKey === 'ALL') setSelectedFoodType('ALL');
      else if (dietKey === 'VEG') setSelectedFoodType('Veg');
      else if (dietKey === 'NON_VEG') setSelectedFoodType('Non-veg');
    }
  };

  // Pure live items without seed injection or fallback data
  const baseItems = useMemo(() => {
    return Array.isArray(allFoodItems) ? allFoodItems : [];
  }, [allFoodItems]);

  // Filter items according to the selected category pills, dietary option, and search filter
  const filteredDishes = useMemo(() => {
    return baseItems.filter(item => {
      if (!item) return false;

      // 1. Outlet Filter
      const matchesOutlet =
        !selectedOutlet ||
        selectedOutlet.id === 'ALL' ||
        String(item.outletId) === String(selectedOutlet.id) ||
        String(item.canteenId) === String(selectedOutlet.id);

      // 2. Category Filter (Matches selected category pill)
      const itemCat = typeof item.category === 'object'
        ? (item.category?.name || item.category?.id || '')
        : String(item.category || item.categoryName || '');
      const itemCatId = item.categoryId || (typeof item.category === 'object' ? item.category?.id : '');

      const matchesCategory =
        !selectedCategory ||
        selectedCategory === 'ALL' ||
        String(itemCat).toLowerCase() === String(selectedCategory).toLowerCase() ||
        String(itemCatId) === String(selectedCategory) ||
        String(itemCat).toLowerCase().includes(String(selectedCategory).toLowerCase());

      // 3. Dietary Filter
      let matchesDiet = true;
      if (selectedDiet === 'VEG') {
        matchesDiet = isItemVeg(item);
      } else if (selectedDiet === 'NON_VEG') {
        matchesDiet = isItemNonVeg(item);
      }

      // 4. Search Filter
      const q = searchFilter.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (item.name && item.name.toLowerCase().includes(q)) ||
        (item.description && item.description.toLowerCase().includes(q)) ||
        (itemCat && itemCat.toLowerCase().includes(q));

      return matchesOutlet && matchesCategory && matchesDiet && matchesSearch;
    });
  }, [baseItems, selectedOutlet, selectedCategory, selectedDiet, isItemVeg, isItemNonVeg, searchFilter]);

  // Cart quantity lookup helper
  const getCartQuantity = (itemId) => {
    const found = (cartItems || []).find(ci => ci && (ci.id === itemId || String(ci.id) === String(itemId)));
    return found ? found.quantity : 0;
  };

  const handleAddToCart = (item) => {
    const rem = item.remainingCapacity !== undefined && item.remainingCapacity !== null
      ? Number(item.remainingCapacity)
      : (item.dailyCapacity !== undefined && item.dailyCapacity !== null ? Number(item.dailyCapacity) : null);
    if ((rem !== null && rem <= 0) || item.availability === 'SoldOut' || item.availability === 'Unavailable') {
      return;
    }
    addToCart(item, 1);
  };

  const handleBuyNow = (item) => {
    const rem = item.remainingCapacity !== undefined && item.remainingCapacity !== null
      ? Number(item.remainingCapacity)
      : (item.dailyCapacity !== undefined && item.dailyCapacity !== null ? Number(item.dailyCapacity) : null);
    if ((rem !== null && rem <= 0) || item.availability === 'SoldOut' || item.availability === 'Unavailable') {
      return;
    }
    addToCart(item, 1);
    navigate(customerCanteenPath('checkout'));
  };

  const handleIncrement = (item) => {
    const rem = item.remainingCapacity !== undefined && item.remainingCapacity !== null
      ? Number(item.remainingCapacity)
      : (item.dailyCapacity !== undefined && item.dailyCapacity !== null ? Number(item.dailyCapacity) : null);
    const found = (cartItems || []).find(ci => ci && (ci.id === item.id || String(ci.id) === String(item.id)));
    if (found) {
      if (rem !== null && found.quantity >= rem) {
        return;
      }
      updateQuantity(found.cartKey, found.quantity + 1);
    } else {
      if (rem !== null && rem <= 0) return;
      addToCart(item, 1);
    }
  };

  const handleDecrement = (item) => {
    const found = (cartItems || []).find(ci => ci && (ci.id === item.id || String(ci.id) === String(item.id)));
    if (found) {
      if (found.quantity <= 1) {
        removeFromCart(found.cartKey);
      } else {
        updateQuantity(found.cartKey, found.quantity - 1);
      }
    }
  };

  // Dynamic greeting based on hour of day
  const greetingText = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning!';
    if (hour < 17) return 'Good Afternoon!';
    return 'Good Evening!';
  }, []);

  // Check if any recent order is collected or completed and not yet rated
  const completedOrder = useMemo(() => {
    if (!Array.isArray(orders)) return null;
    const sorted = [...orders].sort((a, b) => {
      const timeA = new Date(a.orderDate || a.createdAt || 0).getTime();
      const timeB = new Date(b.orderDate || b.createdAt || 0).getTime();
      return timeB - timeA;
    });
    return sorted.find(o => {
      if (!o || (o.status !== 'Collected' && o.status !== 'Completed')) return false;
      const key = String(o.id || o.orderId || '').trim();
      const isRated = ratedOrderIds.has(key) ||
        inMemoryRatedOrderIds.has(key) ||
        (o.id && (ratedOrderIds.has(`ORD-${o.id}`) || inMemoryRatedOrderIds.has(`ORD-${o.id}`))) ||
        (o.orderId && (ratedOrderIds.has(String(o.orderId)) || inMemoryRatedOrderIds.has(String(o.orderId))));
      return !isRated;
    }) || null;
  }, [orders, ratedOrderIds]);

  return (
    <div style={{ color: 'var(--text-primary)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* 1. Hero Banner (Theme-based) */}
      <div style={{
        minHeight: '130px',
        borderRadius: '16px',
        padding: '20px 28px',
        position: 'relative',
        overflow: 'hidden',
        background: 'linear-gradient(100deg, var(--color-primary-light) 0%, var(--bg-surface) 52%, var(--color-primary-light) 100%)',
        border: '1px solid var(--color-primary-border)',
        boxShadow: 'var(--shadow-sm)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ maxWidth: '62%', zIndex: 2 }}>
          <h2 style={{
            margin: '0 0 4px',
            fontSize: '28px',
            fontStyle: 'italic',
            fontWeight: 800,
            color: 'var(--color-primary)',
            letterSpacing: '-0.02em'
          }}>
            {greetingText}
          </h2>
          <p style={{
            margin: 0,
            fontSize: '14px',
            fontWeight: 500,
            color: 'var(--color-accent)',
            lineHeight: 1.4
          }}>
            Enjoy your meal, it&apos;s always better together!
          </p>
        </div>

        {/* Dish photo on the right */}
        <div style={{
          position: 'relative',
          width: '220px',
          height: '130px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          zIndex: 1
        }}>
          <img
            src="https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80"
            alt="Delicious Meal"
            style={{
              width: '160px',
              height: '160px',
              objectFit: 'cover',
              borderRadius: '50%',
              boxShadow: isDark ? '0 8px 24px rgba(0, 0, 0, 0.5)' : '0 10px 24px rgba(30, 58, 138, 0.22)',
              position: 'absolute',
              right: '-10px',
              top: '-15px'
            }}
          />
        </div>
      </div>

      {/* 2. Search & Dietary Bar (Small, Compact and Theme Based) */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '10px',
        backgroundColor: 'var(--bg-surface)',
        padding: '8px 14px',
        borderRadius: '12px',
        border: '1px solid var(--border-color)',
        boxShadow: 'var(--shadow-xs)'
      }}>
        {/* Search Input - Compact */}
        <div style={{ position: 'relative', flex: '1 1 180px', minWidth: '140px' }}>
          <Search
            size={14}
            style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }}
          />
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Search dishes (e.g. Masala Dosa, Veg Thali, Coffee)..."
            style={{
              width: '100%',
              height: '32px',
              padding: '0 28px 0 32px',
              borderRadius: '6px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-app)',
              color: 'var(--text-primary)',
              fontSize: '12px',
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
          {searchFilter && (
            <button
              type="button"
              onClick={() => setSearchFilter('')}
              style={{
                position: 'absolute',
                right: '8px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '2px'
              }}
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Wallet Balance Pill + My Orders Button between Search and Diet */}
        <WalletBalanceBadge to={customerCanteenPath('wallet')} compact />
        <button
          type="button"
          onClick={() => navigate(customerCanteenPath('orders'))}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            height: '32px',
            padding: '0 12px',
            borderRadius: '9999px',
            border: '1px solid var(--color-primary-border)',
            backgroundColor: 'var(--color-primary-light)',
            color: 'var(--color-primary)',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            flexShrink: 0,
            whiteSpace: 'nowrap'
          }}
        >
          <Clock size={14} />
          <span>My Orders</span>
          {todayOrdersCount > 0 && (
            <span style={{
              minWidth: '18px',
              height: '18px',
              padding: '0 5px',
              borderRadius: '9999px',
              backgroundColor: 'var(--color-primary)',
              color: '#ffffff',
              fontSize: '10.5px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              {todayOrdersCount}
            </span>
          )}
        </button>

        {/* Canteen Outlet Selector - Default First Outlet & Persists on Refresh */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <Store size={14} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>Outlet:</span>
          <select
            aria-label="Select Canteen Outlet"
            value={String(selectedOutlet?.id || canteens[0]?.id || '')}
            onChange={(e) => {
              const target = canteens.find((c) => String(c.id) === String(e.target.value));
              if (target && setSelectedOutlet) {
                setSelectedOutlet(target);
              }
            }}
            style={{
              height: '32px',
              padding: '0 26px 0 10px',
              borderRadius: '9999px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-app)',
              color: 'var(--text-primary)',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              outline: 'none',
              maxWidth: '190px'
            }}
          >
            {canteens.length === 0 ? (
              <option value="">Loading outlets...</option>
            ) : (
              canteens.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* 3. Category Filter Bar (Small, Compact and Theme Based) */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        overflowX: 'auto',
        paddingBottom: '2px',
        scrollbarWidth: 'none',
        msOverflowStyle: 'none'
      }}>
        {categoryPills.map((cat) => {
          const isSelected = selectedCategory === cat.id || (cat.id === 'ALL' && (!selectedCategory || selectedCategory === 'ALL'));
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                borderRadius: '9999px',
                border: isSelected ? '1px solid var(--color-accent)' : '1px solid var(--border-color)',
                backgroundColor: isSelected ? 'var(--color-accent)' : 'var(--bg-surface)',
                color: isSelected ? '#ffffff' : 'var(--text-secondary)',
                fontSize: '12px',
                fontWeight: isSelected ? 700 : 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                boxShadow: isSelected ? '0 2px 6px rgba(37, 99, 235, 0.25)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              {cat.id === 'ALL' && <UtensilsCrossed size={12} />}
              <span>{cat.name}</span>
            </button>
          );
        })}
      </div>

      {/* Optional Rate Recent Order Banner if completed order is present */}
      {completedOrder && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 16px',
          borderRadius: '10px',
          backgroundColor: isDark ? '#1e293b' : '#eff6ff',
          border: isDark ? '1px solid #334155' : '1px solid #bfdbfe'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '16px' }}>⭐</span>
            <div>
              <div style={{ fontSize: '12.5px', fontWeight: 700, color: isDark ? '#93c5fa' : '#1e3a8a' }}>
                Your order #{completedOrder.id || completedOrder.orderId} was {completedOrder.status === 'Collected' ? 'collected' : 'completed'}!
              </div>
              <div style={{ fontSize: '11px', color: isDark ? '#60a5fa' : '#3b82f6' }}>
                How was the taste and quality? Leave a quick review for the kitchen.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('cms:open-dish-feedback', { detail: { order: completedOrder } }));
            }}
            style={{
              padding: '5px 12px',
              backgroundColor: 'var(--color-accent)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              fontSize: '11.5px',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Rate Food
          </button>
        </div>
      )}

      {/* 4. Popular Items Section with Theme-based Cards */}
      <div>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '14px'
        }}>
          <h2 style={{
            margin: 0,
            fontSize: '18px',
            fontWeight: 700,
            color: 'var(--text-primary)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <Star size={18} fill="#f59e0b" color="#f59e0b" />
            <span>Popular Items</span>
          </h2>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {loading ? 'Loading dishes...' : `Showing ${filteredDishes.length} ${filteredDishes.length === 1 ? 'dish' : 'dishes'}`}
          </div>
        </div>

        {/* Product Cards Grid with Compact "+Cart" and "Buy" */}
        {loading && filteredDishes.length === 0 ? (
          <div style={{
            padding: '40px 20px',
            textAlign: 'center',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '14px',
            border: '1px dashed var(--border-color)',
            color: 'var(--text-muted)'
          }}>
            <p style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Loading campus menu items...
            </p>
          </div>
        ) : filteredDishes.length > 0 ? (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: '16px'
          }}>
            {filteredDishes.map((item) => {
              const qty = getCartQuantity(item.id);
              const numId = Number(item.id || 1);
              const rating = Number(item.rating || (4.6 + ((numId % 5) * 0.1)));
              const isVeg = (item.foodType || 'Veg').toLowerCase().includes('veg') && !(item.foodType || '').toLowerCase().includes('non');
              const prepTime = item.prepTime || '10m';
              const categoryTitle = typeof item.category === 'object'
                ? (item.category?.name || 'SPECIALS')
                : (item.category || item.categoryName || 'SPECIALS');

              // Remaining stock & capacity calculation from live menu API
              const rem = item.remainingCapacity !== undefined && item.remainingCapacity !== null
                ? Number(item.remainingCapacity)
                : (item.dailyCapacity !== undefined && item.dailyCapacity !== null ? Number(item.dailyCapacity) : null);
              const isOutOfStock = (rem !== null && rem <= 0) ||
                item.availability === 'SoldOut' ||
                item.availability === 'Unavailable' ||
                item.status === 'Inactive';
              const isLowStock = !isOutOfStock && rem !== null && rem > 0 && rem <= 10;

              return (
                <div
                  key={item.id}
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderRadius: '14px',
                    border: '1px solid var(--border-color)',
                    overflow: 'hidden',
                    boxShadow: 'var(--shadow-xs)',
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'transform 0.2s ease, box-shadow 0.2s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-2px)';
                    e.currentTarget.style.boxShadow = 'var(--shadow-md)';
                    const img = e.currentTarget.querySelector('img');
                    if (img) img.style.transform = 'scale(1.08)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow = 'var(--shadow-xs)';
                    const img = e.currentTarget.querySelector('img');
                    if (img) img.style.transform = 'scale(1)';
                  }}
                >
                  {/* Food Image Container */}
                  <div style={{
                    height: '155px',
                    width: '100%',
                    position: 'relative',
                    overflow: 'hidden',
                    backgroundColor: 'var(--bg-muted)'
                  }}>
                    <SafeImage
                      src={item.imageUrl}
                      alt={item.name}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        transition: 'transform 0.35s ease',
                        filter: isOutOfStock ? 'grayscale(0.4) opacity(0.85)' : 'none'
                      }}
                      fallback={
                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--bg-muted)', color: 'var(--text-muted)' }}>
                          <UtensilsCrossed size={28} />
                        </div>
                      }
                    />

                    {/* Low Stock (<= 10 left) or Out of Stock Badge */}
                    {isOutOfStock ? (
                      <div style={{
                        position: 'absolute',
                        bottom: '8px',
                        left: '8px',
                        backgroundColor: '#dc2626',
                        color: '#ffffff',
                        padding: '2.5px 8px',
                        borderRadius: '4px',
                        fontSize: '10.5px',
                        fontWeight: 800,
                        boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                        letterSpacing: '0.02em',
                        zIndex: 2
                      }}>
                        Out of Stock
                      </div>
                    ) : isLowStock ? (
                      <div style={{
                        position: 'absolute',
                        bottom: '8px',
                        left: '8px',
                        backgroundColor: '#ea580c',
                        color: '#ffffff',
                        padding: '2.5px 8px',
                        borderRadius: '4px',
                        fontSize: '10.5px',
                        fontWeight: 800,
                        boxShadow: '0 1px 4px rgba(0,0,0,0.25)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '3px',
                        zIndex: 2
                      }}>
                        <span>🔥 {rem} left</span>
                      </div>
                    ) : null}

                    {/* Veg / Non-veg Tag Badge */}
                    <div style={{
                      position: 'absolute',
                      top: '8px',
                      left: '8px',
                      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.9)' : 'rgba(255, 255, 255, 0.95)',
                      padding: '2px 7px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '11px',
                      fontWeight: 700,
                      boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
                    }}>
                      <span style={{
                        color: isVeg ? '#16a34a' : '#dc2626',
                        fontSize: '12px',
                        lineHeight: 1
                      }}>
                        {isVeg ? '●' : '▲'}
                      </span>
                      <span style={{ color: isDark ? '#e2e8f0' : '#334155' }}>
                        {isVeg ? 'Veg' : 'Non-veg'}
                      </span>
                    </div>

                    {/* Rating Badge */}
                    <div style={{
                      position: 'absolute',
                      top: '8px',
                      right: '8px',
                      backgroundColor: 'rgba(15, 23, 42, 0.85)',
                      color: '#ffffff',
                      padding: '2px 7px',
                      borderRadius: '999px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '10.5px',
                      fontWeight: 700,
                      boxShadow: '0 1px 4px rgba(0,0,0,0.2)'
                    }}>
                      <Star size={11} fill="#f59e0b" color="#f59e0b" />
                      <span>{rating.toFixed(1)}</span>
                    </div>
                  </div>

                  {/* Card Content Area */}
                  <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '5px', flex: 1 }}>
                    {/* Category Title & Quantity Count in place of calories */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{
                        fontSize: '10.5px',
                        fontWeight: 700,
                        color: 'var(--color-accent)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em'
                      }}>
                        {categoryTitle}
                      </span>
                      {rem !== null && (
                        <span style={{
                          fontSize: '11px',
                          fontWeight: isLowStock || isOutOfStock ? 800 : 600,
                          color: isOutOfStock
                            ? '#dc2626'
                            : (isLowStock ? '#ea580c' : 'var(--text-secondary)'),
                          backgroundColor: isOutOfStock
                            ? (isDark ? 'rgba(220, 38, 38, 0.15)' : '#fee2e2')
                            : (isLowStock ? (isDark ? 'rgba(234, 88, 12, 0.18)' : '#ffedd5') : (isDark ? '#1e293b' : '#f1f5f9')),
                          padding: '2px 8px',
                          borderRadius: '4px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '3px'
                        }}>
                          {isOutOfStock ? 'Out of Stock' : (isLowStock ? `🔥 ${rem} left` : `${rem} left`)}
                        </span>
                      )}
                    </div>

                    {/* Dish Name */}
                    <h4 style={{
                      margin: '2px 0 0',
                      fontSize: '14.5px',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }} title={item.name}>
                      {item.name}
                    </h4>

                    {/* Short Description */}
                    <p style={{
                      margin: '0 0 8px',
                      fontSize: '11.5px',
                      color: 'var(--text-secondary)',
                      lineHeight: 1.35,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      minHeight: '32px'
                    }}>
                      {item.description || 'Freshly prepared daily with institutional quality and authentic campus ingredients.'}
                    </p>

                    {/* Bottom Row: Price & Compact Action Buttons (+Cart and Buy) */}
                    <div style={{
                      marginTop: 'auto',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingTop: '6px',
                      borderTop: '1px solid var(--border-color)'
                    }}>
                      <div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Price
                        </div>
                        {(() => {
                          const basePrice = Number(item.price || 0);
                          const discount = Number(item.discountPercent || 0);
                          if (discount > 0) {
                            const discountedPrice = Math.round(basePrice * (1 - discount / 100) * 100) / 100;
                            return (
                              <div style={{ display: 'flex', alignItems: 'baseline', gap: '5px', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '16px', fontWeight: 800, color: '#16a34a' }}>
                                  ₹{discountedPrice.toFixed(2)}
                                </span>
                                <span style={{ fontSize: '11.5px', textDecoration: 'line-through', color: 'var(--text-muted)' }}>
                                  ₹{basePrice.toFixed(2)}
                                </span>
                                <span style={{
                                  fontSize: '9.5px',
                                  fontWeight: 700,
                                  color: '#dc2626',
                                  backgroundColor: '#fee2e2',
                                  padding: '1px 4px',
                                  borderRadius: '3px'
                                }}>
                                  -{discount}%
                                </span>
                              </div>
                            );
                          }
                          return (
                            <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>
                              ₹{basePrice.toFixed(2)}
                            </div>
                          );
                        })()}
                      </div>

                      {/* Action Buttons: Compact +Cart & Buy OR Out of Stock indicator */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {isOutOfStock ? (
                          <button
                            type="button"
                            disabled
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '5px 12px',
                              height: '30px',
                              backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : '#fee2e2',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              borderRadius: '6px',
                              color: '#ef4444',
                              fontSize: '11.5px',
                              fontWeight: 700,
                              cursor: 'not-allowed',
                              userSelect: 'none'
                            }}
                            title="Currently Out of Stock - Unable to order"
                            aria-disabled="true"
                          >
                            Out of Stock
                          </button>
                        ) : qty > 0 ? (
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            height: '30px',
                            backgroundColor: 'var(--color-primary-light, #eff6ff)',
                            border: '1px solid var(--color-accent, #2563eb)',
                            borderRadius: '6px',
                            padding: '0 6px',
                            boxSizing: 'border-box'
                          }}>
                            <button
                              type="button"
                              onClick={() => handleDecrement(item)}
                              style={{
                                border: 'none',
                                background: 'none',
                                cursor: 'pointer',
                                color: 'var(--color-accent, #1d4ed8)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                padding: '2px'
                              }}
                              title="Decrease quantity"
                            >
                              <Minus size={12} strokeWidth={3} />
                            </button>
                            <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--color-accent, #1d4ed8)', minWidth: '16px', textAlign: 'center' }}>
                              {qty}
                            </span>
                            <button
                              type="button"
                              disabled={rem !== null && qty >= rem}
                              onClick={() => handleIncrement(item)}
                              style={{
                                border: 'none',
                                background: 'none',
                                cursor: (rem !== null && qty >= rem) ? 'not-allowed' : 'pointer',
                                opacity: (rem !== null && qty >= rem) ? 0.5 : 1,
                                color: 'var(--color-accent, #1d4ed8)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                padding: '2px'
                              }}
                              title={rem !== null && qty >= rem ? `Only ${rem} portions available` : "Increase quantity"}
                            >
                              <Plus size={12} strokeWidth={3} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAddToCart(item)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: '32px',
                                height: '30px',
                                backgroundColor: 'var(--color-accent, #2563eb)',
                                border: 'none',
                                borderRadius: '6px',
                                color: '#ffffff',
                                cursor: 'pointer',
                                boxShadow: '0 1px 4px rgba(37, 99, 235, 0.25)',
                                transition: 'background-color 0.15s ease, transform 0.15s ease'
                              }}
                              title="Add to Cart"
                              aria-label={`Add ${item.name} to Cart`}
                              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#1d4ed8'; }}
                              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'var(--color-accent, #2563eb)'; }}
                            >
                              <Plus size={16} strokeWidth={2.5} />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleBuyNow(item)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '3px',
                                padding: '5px 12px',
                                height: '30px',
                                backgroundColor: 'var(--color-primary)',
                                border: 'none',
                                borderRadius: '6px',
                                color: '#ffffff',
                                fontSize: '12px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                boxShadow: 'var(--shadow-xs)',
                                transition: 'background-color 0.15s ease'
                              }}
                              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--color-primary-hover)'; }}
                              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'var(--color-primary)'; }}
                              title="Buy now and proceed straight to checkout"
                            >
                              <Zap size={12} fill="#ffffff" />
                              <span>Buy</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{
            padding: '40px 20px',
            textAlign: 'center',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '14px',
            border: '1px dashed var(--border-color)',
            color: 'var(--text-muted)'
          }}>
            <p style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
              No dishes found in &ldquo;{selectedCategory}&rdquo;
            </p>
            <p style={{ margin: 0, fontSize: '12.5px' }}>
              Try selecting &ldquo;All Categories&rdquo; or clearing the search filter.
            </p>
          </div>
        )}
      </div>

      {/* Floating Bottom Cart Bar */}
      {itemCount > 0 && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 999,
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            padding: '9px 18px',
            borderRadius: '9999px',
            backgroundColor: 'var(--color-primary)',
            color: '#ffffff',
            boxShadow: 'var(--shadow-lg)',
            border: '1px solid var(--color-primary-border)',
            animation: 'fadeInUp 0.2s ease-out'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                backgroundColor: '#f59e0b',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '11.5px',
                fontWeight: 700
              }}
            >
              {itemCount}
            </span>
            <span style={{ fontSize: '12.5px', fontWeight: 600 }}>
              {itemCount === 1 ? '1 item' : `${itemCount} items`}
            </span>
            <span style={{ opacity: 0.6 }}>•</span>
            <span style={{ fontSize: '13.5px', fontWeight: 700 }}>
              ₹{Number(totalAmount || 0).toFixed(2)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            style={{
              padding: '5px 14px',
              borderRadius: '9999px',
              backgroundColor: '#ffffff',
              color: 'var(--color-primary)',
              border: 'none',
              fontWeight: 700,
              fontSize: '12.5px',
              cursor: 'pointer',
              boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
            }}
          >
            View Cart & Checkout
          </button>
        </div>
      )}
    </div>
  );
};

export default CustomerDashboardPage;
