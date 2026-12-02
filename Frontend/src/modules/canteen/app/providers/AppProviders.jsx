import React from 'react';
import { ThemeProvider } from './ThemeProvider';
import { AuthProvider } from './AuthProvider';
import { ToastProvider } from './ToastProvider';
import { CanteenProvider } from './CanteenProvider';
import { CategoryProvider } from './CategoryProvider';
import { NotificationProvider } from './NotificationProvider';
import { ToastContainer } from '../../components/common/Toast';

export const AppProviders = ({ children }) => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <NotificationProvider>
            <CanteenProvider>
              <CategoryProvider>
                {children}
                <ToastContainer />
              </CategoryProvider>
            </CanteenProvider>
          </NotificationProvider>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default AppProviders;
