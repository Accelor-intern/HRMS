import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { jwtDecode } from 'jwt-decode';
import { AuthContext } from './AuthContext';
import notificationService from '../services/NotificationService';

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const isTokenExpired = (token) => {
    try {
      const decoded = jwtDecode(token);
      return decoded.exp * 1000 < Date.now();
    } catch (err) {
      return true;
    }
  };

  const fetchUserDetails = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      const userData = res.data;
      
      setUser(userData);
      localStorage.setItem('user', JSON.stringify(userData));
      
      console.log('✅ User details fetched:', userData.employeeId);
      
      return userData;
    } catch (err) {
      console.error('Error fetching user details:', err.response?.data || err.message);
      logout();
      throw err;
    }
  }, []);

  useEffect(() => {
    const initializeAuth = async () => {
      const token = localStorage.getItem('token');
      
      if (token && !isTokenExpired(token)) {
        api.defaults.headers.Authorization = `Bearer ${token}`;
        
        try {
          // 1️⃣ First fetch user data
          await fetchUserDetails();
          
          // 2️⃣ THEN initialize push notifications
          console.log('🔔 User authenticated, initializing push notifications...');
          const result = await notificationService.initPushNotifications();
          
          // 3️⃣ Retry any pending token saves
          if (result.success) {
            setTimeout(() => {
              notificationService.retryPendingToken();
            }, 1000);
          }
          
        } catch (err) {
          console.error('Failed to initialize auth:', err);
        }
      } else {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('pendingFcmToken'); // Clean up pending token
        setUser(null);
      }
      
      setLoading(false);
    };

    initializeAuth();
  }, [fetchUserDetails]);

  const login = async (email, password) => {
    try {
      const res = await api.post('/auth/login', { email, password });
      const { token } = res.data;
      
      // 1️⃣ Store token first
      localStorage.setItem('token', token);
      api.defaults.headers.Authorization = `Bearer ${token}`;
      
      // 2️⃣ Fetch user data
      const userData = await fetchUserDetails();
      
      // 3️⃣ Initialize push notifications AFTER auth is complete
      console.log('🔔 Login successful, initializing push notifications...');
      const result = await notificationService.initPushNotifications();
      
      // 4️⃣ Retry any pending token that was generated before login
      if (result.success) {
        setTimeout(() => {
          notificationService.retryPendingToken();
        }, 1000);
      }
      
      return userData;
      
    } catch (err) {
      const errorMessage = err.response?.data?.message || err.message || 'Login failed';
      console.error('Login error:', errorMessage);

      const e = new Error(errorMessage);
      e.response = err.response;
      throw e;
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('pendingFcmToken');
    delete api.defaults.headers.Authorization;
    setUser(null);
    
    notificationService.removeAllListeners();
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
};