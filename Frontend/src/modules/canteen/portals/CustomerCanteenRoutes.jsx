import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CanteenProviders } from '../app/providers/CanteenProviders';
import {
  CustomerLayout,
  CustomerDashboardPage,
  CustomerMenuPage,
  ItemDetailsPage,
  CartPage,
  CheckoutPage,
  PaymentPage,
  MyOrdersPage,
  OrderHistoryPage,
  RateAndPrivacyPage,
  CustomerWalletPage,
} from '../modules/customer';

export default function CustomerCanteenRoutes() {
  return (
    <CanteenProviders embedded>
      <Routes>
        <Route element={<CustomerLayout />}>
          <Route index element={<CustomerDashboardPage />} />
          <Route path="dashboard" element={<Navigate to=".." replace />} />
          <Route path="menu" element={<CustomerMenuPage />} />
          <Route path="item/:itemId" element={<ItemDetailsPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="payment" element={<PaymentPage />} />
          <Route path="orders" element={<MyOrdersPage />} />
          <Route path="order-history" element={<OrderHistoryPage />} />
          <Route path="history" element={<OrderHistoryPage />} />
          <Route path="feedback" element={<RateAndPrivacyPage />} />
          <Route path="wallet" element={<CustomerWalletPage />} />
          <Route path="*" element={<Navigate to="." replace />} />
        </Route>
      </Routes>
    </CanteenProviders>
  );
}
