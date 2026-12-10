import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { cartService } from '../services/cartService';
import { useAuth } from '../../../../app/providers/AuthProvider';

export const CartContext = createContext(null);

export const CartProvider = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.userId
    ? String(user.userId)
    : (user?.username || user?.rollNo || user?.facultyId || user?.email || 'guest');

  const [cartItems, setCartItems] = useState(() => cartService.getCart(userId));
  const [selectedOutlet, setSelectedOutletState] = useState(() => cartService.getSelectedOutlet());
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isDineIn, setIsDineIn] = useState(true);

  // Load live system settings for GST and packaging fee
  useEffect(() => {
    import('../../../admin/settings/services/settingsService')
      .then(m => m.settingsService.getSettings())
      .then(settings => {
        if (settings) {
          cartService.setSettings(settings);
          setCartItems(prev => [...prev]);
        }
      })
      .catch(() => {});
  }, []);

  // Sync / reload cart when the authenticated user changes (Student vs Faculty isolation)
  useEffect(() => {
    setCartItems(cartService.getCart(userId));
  }, [userId]);

  // Sync to local storage for the active authenticated user
  useEffect(() => {
    cartService.saveCart(cartItems, userId);
  }, [cartItems, userId]);

  const setSelectedOutlet = useCallback((outlet) => {
    if (typeof outlet === 'function') {
      setSelectedOutletState(prev => {
        const next = outlet(prev);
        cartService.setSelectedOutlet(next);
        return next;
      });
    } else {
      setSelectedOutletState(outlet);
      cartService.setSelectedOutlet(outlet);
    }
  }, []);

  const addToCart = useCallback((item, quantity = 1, variant = null, selectedAddOns = []) => {
    if (!item) return;
    const remaining = item.remainingCapacity !== undefined && item.remainingCapacity !== null
      ? Number(item.remainingCapacity)
      : (item.dailyCapacity !== undefined && item.dailyCapacity !== null ? Number(item.dailyCapacity) : null);
    if ((remaining !== null && remaining <= 0) || item.availability === 'SoldOut' || item.availability === 'Unavailable') {
      return;
    }

    setCartItems(prev => {
      // Build unique composite key for item + variant + addons
      const cartKey = `${item.id}-${variant?.id || 'std'}-${(selectedAddOns || []).map(a => a.id).sort().join('-')}`;
      
      const existingIdx = prev.findIndex(ci => ci.cartKey === cartKey);
      if (existingIdx > -1) {
        const updated = [...prev];
        const rawNext = updated[existingIdx].quantity + quantity;
        const maxAllowed = remaining !== null ? remaining : (updated[existingIdx].remainingCapacity ?? null);
        const newQty = maxAllowed !== null ? Math.min(rawNext, maxAllowed) : rawNext;
        updated[existingIdx] = {
          ...updated[existingIdx],
          remainingCapacity: maxAllowed,
          quantity: newQty
        };
        return updated;
      }

      const discount = Number(item.discountPercent || 0);
      let effectivePrice = variant?.price ? Number(variant.price) : Number(item.price);
      if (discount > 0 && !variant?.price) {
        effectivePrice = Math.round(effectivePrice * (1 - discount / 100) * 100) / 100;
      }

      const newItem = {
        cartKey,
        id: item.id,
        code: item.code || '',
        name: item.name,
        foodType: item.foodType || 'Veg',
        price: effectivePrice,
        basePrice: Number(item.price),
        discountPercent: discount,
        imageUrl: item.imageUrl,
        category: item.category,
        outletId: item.outletId || item.canteenId || (selectedOutlet && selectedOutlet.id !== 'ALL' ? selectedOutlet.id : 1),
        outletName: item.outletName || item.canteenName || (selectedOutlet && selectedOutlet.id !== 'ALL' && selectedOutlet.name && selectedOutlet.name !== 'All Outlets' && selectedOutlet.name !== 'All Campus Dining Halls' ? selectedOutlet.name : '') || 'Main Canteen',
        quantity: remaining !== null ? Math.min(quantity, remaining) : quantity,
        remainingCapacity: remaining,
        variant,
        selectedAddOns,
        servingSize: item.servingSize || item.ServingSize || '1 Serving',
        calories: item.calories || item.Calories || ''
      };

      return [...prev, newItem];
    });
  }, [selectedOutlet]);

  const updateQuantity = useCallback((cartKey, newQuantity) => {
    if (newQuantity <= 0) {
      setCartItems(prev => prev.filter(ci => ci.cartKey !== cartKey));
      return;
    }
    setCartItems(prev => prev.map(ci => {
      if (ci.cartKey !== cartKey) return ci;
      const maxAllowed = ci.remainingCapacity !== undefined && ci.remainingCapacity !== null
        ? Number(ci.remainingCapacity)
        : null;
      const safeQty = maxAllowed !== null ? Math.min(newQuantity, maxAllowed) : newQuantity;
      return { ...ci, quantity: safeQty };
    }));
  }, []);

  const removeFromCart = useCallback((cartKey) => {
    setCartItems(prev => prev.filter(ci => ci.cartKey !== cartKey));
  }, []);

  const clearCart = useCallback(() => {
    setCartItems([]);
    cartService.clearCart(userId);
  }, [userId]);

  const totals = useMemo(() => {
    return cartService.calculateTotals(cartItems, isDineIn);
  }, [cartItems, isDineIn]);

  const value = useMemo(() => ({
    cartItems,
    selectedOutlet,
    setSelectedOutlet,
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
    isDrawerOpen,
    setIsDrawerOpen,
    isDineIn,
    setIsDineIn,
    ...totals
  }), [cartItems, selectedOutlet, setSelectedOutlet, addToCart, updateQuantity, removeFromCart, clearCart, isDrawerOpen, isDineIn, setIsDineIn, totals]);

  return (
    <CartContext.Provider value={value}>
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};

export default CartContext;
