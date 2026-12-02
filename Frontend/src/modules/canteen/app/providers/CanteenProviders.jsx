import React from 'react';
import '../../styles/global.css';
import { ThemeProvider } from './ThemeProvider';
import { ToastProvider } from './ToastProvider';
import { AuthProvider } from './AuthProvider';
import { CanteenProvider } from './CanteenProvider';
import { CategoryProvider } from './CategoryProvider';
import { NotificationProvider } from './NotificationProvider';
import { ToastContainer } from '../../components/common/Toast';

export const CanteenProviders = ({ children, embedded = false }) => {
  return (
    <ThemeProvider embedded={embedded}>
      <ToastProvider>
        <AuthProvider>
          <CanteenProvider>
            <CategoryProvider>
              <NotificationProvider>
                {children}
                <ToastContainer />
              </NotificationProvider>
            </CategoryProvider>
          </CanteenProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
};

export default CanteenProviders;
