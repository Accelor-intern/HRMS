import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { jwtDecode } from 'jwt-decode';
import { AuthContext } from './AuthContext';
import io from 'socket.io-client' ;
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

// const socket = io('http://localhost:5000');
const socket = io('http://ec2-13-203-215-133.ap-south-1.compute.amazonaws.com:5000');

// Convert base64 VAPID key to Uint8Array
const urlBase64ToUint8Array = (base64String) => {
  try {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  } catch (err) {
    console.error('Error converting VAPID key to Uint8Array:', err);
    throw err;
  }
};

const subscribeToPush = async (user) => {
  try {
    console.log('Checking notification permission for user:', user.employeeId);
    if (Notification.permission === 'denied') {
      console.log('Notification permission denied');
      return;
    }
    if (Notification.permission === 'default') {
      console.log('Requesting notification permission');
      const permission = await Notification.requestPermission();
      console.log('Notification permission result:', permission);
      if (permission !== 'granted') {
        console.log('Permission not granted');
        return;
      }
    }

    console.log('VITE_VAPID_PUBLIC_KEY:', process.env.VITE_VAPID_PUBLIC_KEY);
    if (!process.env.VITE_VAPID_PUBLIC_KEY) {
      throw new Error('VITE_VAPID_PUBLIC_KEY is not defined');
    }

    console.log('Subscribing to push notifications for user:', user.employeeId);
    const registration = await navigator.serviceWorker.register('/sw.js');
    console.log('Service Worker registered with scope:', registration.scope);

    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(process.env.VITE_VAPID_PUBLIC_KEY),
    });
    console.log('Push subscription created:', JSON.stringify(subscription));

    const response = await fetch('http://localhost:5000/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.employeeId, subscription }),
    });
    const result = await response.json();
    console.log('Push subscription response:', response.status, result);
    if (!response.ok) {
      throw new Error(`Failed to save subscription: ${result.message}`);
    }
  } catch (err) {
    console.error('Push subscription error:', err);
  }
};

// AuthProvider to manage authentication state
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

useEffect(() => {
    console.log('AuthProvider user:', user);
    if (user && 'serviceWorker' in navigator && 'PushManager' in window) {
      console.log('Triggering push subscription for user:', user.employeeId);
      subscribeToPush(user);
    }
  }, [user]);
  useEffect(() => {
    if (user && socket) {
      socket.on('connect', () => console.log('Socket.io connected'));
      socket.on('notification', (data) => {
        console.log('Socket.io notification received:', data);
        toast.info(data.message, { position: 'top-right' });
        // Display in UI, e.g., show toast
      });
      return () => {
        socket.off('notification');
        socket.off('connect');
      };
    }
  }, [user]);

  // Helper function to check token expiration
  const isTokenExpired = (token) => {
    try {
      const decoded = jwtDecode(token);
      return decoded.exp * 1000 < Date.now();
    } catch (err) {
      return true;
    }
  };

  // Fetch user details from /auth/me
  const fetchUserDetails = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      setUser(res.data);
    } catch (err) {
      console.error('Error fetching user details:', err.response?.data || err.message);
      logout(); // Log out if fetching user details fails
    }
  }, []);




// Add Socket.io listener for in-app notifications
useEffect(() => {
  if (user && socket) {
    socket.on('notification', (data) => {
      console.log('Socket.io notification received:', data);
      // Display in UI, e.g., update state or show toast
    });
    return () => socket.off('notification');
  }
}, [user, socket]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token && !isTokenExpired(token)) {
      api.defaults.headers.Authorization = `Bearer ${token}`;
      fetchUserDetails();
    } else {
      localStorage.removeItem('token'); // Remove expired or invalid token
    }
    setLoading(false);
  }, [fetchUserDetails]);

  // Login function to authenticate the user and set token
  const login = async (email, password) => {
    try {
      const res = await api.post('/auth/login', { email, password });
      const { token, user } = res.data;
      localStorage.setItem('token', token);
      api.defaults.headers.Authorization = `Bearer ${token}`;
      setUser(user);
      // Fetch full user details after login
      await fetchUserDetails();
      return user; // Return user data so caller can redirect correctly
    } catch (err) {
      const errorMessage = err.response?.data?.message || err.message || 'Login failed';
      console.error('Login error:', errorMessage);
      throw new Error('Login failed, please check your credentials and try again.');
    }
  };

  // Logout function to clear user and token
  const logout = () => {
    localStorage.removeItem('token');
    delete api.defaults.headers.Authorization;
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
};