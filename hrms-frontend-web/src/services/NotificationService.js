import { PushNotifications } from '@capacitor/push-notifications';
import { Capacitor } from '@capacitor/core';

class NotificationService {
  constructor() {
    this.fcmToken = null;
    this.isInitialized = false;
    this.pendingToken = null; // Store token if auth not ready
  }

  /**
   * Initialize Push Notifications
   * Call this once when app starts
   */
  async initPushNotifications() {
    // Only run on native platforms (Android/iOS)
    if (!Capacitor.isNativePlatform()) {
      console.log('Not a native platform, skipping push notifications');
      return { success: false, message: 'Web platform detected' };
    }

    try {
      // Check current permission status
      let permStatus = await PushNotifications.checkPermissions();
      console.log('Current permission status:', permStatus);

      // Request permission if not granted
      if (permStatus.receive === 'prompt') {
        permStatus = await PushNotifications.requestPermissions();
      }

      if (permStatus.receive !== 'granted') {
        console.warn('Push notification permission denied');
        return { success: false, message: 'Permission denied' };
      }

      console.log('✅ Push notification permission granted');

      // Register with FCM
      await PushNotifications.register();
      console.log('📱 Registered for push notifications');

      // Set up listeners
      this.setupListeners();
      
      this.isInitialized = true;
      return { success: true, message: 'Notifications initialized' };

    } catch (error) {
      console.error('❌ Error initializing push notifications:', error);
      return { success: false, message: error.message };
    }
  }

  /**
   * Setup all notification listeners
   */
  setupListeners() {
    // ✅ Successfully registered - get FCM token
    PushNotifications.addListener('registration', (token) => {
      console.log('🎯 FCM Token received:', token.value);
      this.fcmToken = token.value;
      
      // Try to send token, but store if auth not ready
      this.sendTokenToBackend(token.value);
    });

    // ❌ Registration error
    PushNotifications.addListener('registrationError', (error) => {
      console.error('❌ Registration error:', error);
    });

    // 📩 Notification received (app in FOREGROUND)
    PushNotifications.addListener('pushNotificationReceived', (notification) => {
      console.log('📩 Notification received (foreground):', notification);
      this.handleForegroundNotification(notification);
    });

    // 👆 Notification tapped (app was in BACKGROUND or CLOSED)
    PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      console.log('👆 Notification tapped:', action);
      this.handleNotificationTap(action);
    });
  }

  /**
   * Send FCM token to your backend - WITH RETRY LOGIC
   */
  async sendTokenToBackend(token, retryCount = 0) {
    const MAX_RETRIES = 3;
    
    try {
      // Check if auth token exists
      const authToken = localStorage.getItem('token');
      
      if (!authToken) {
        console.warn('⚠️ No auth token found, storing FCM token for later');
        this.pendingToken = token; // Store for later
        localStorage.setItem('pendingFcmToken', token);
        return;
      }

      // Get user data
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      const employeeId = user.employeeId;

      if (!employeeId) {
        console.error('❌ No employeeId found in user data');
        this.pendingToken = token;
        return;
      }

      console.log('📤 Sending FCM token to backend for employee:', employeeId);
      console.log('🔑 Auth token (first 20 chars):', authToken.substring(0, 20) + '...');
      
      const apiUrl = import.meta.env.VITE_APP_API_URL || 'http://52.66.243.94/api';
      
      const response = await fetch(`${apiUrl}/notifications/save-fcm-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({
          fcmToken: token,
          platform: Capacitor.getPlatform(),
        })
      });
      
      if (response.ok) {
        console.log('✅ FCM token saved successfully on backend');
        this.pendingToken = null;
        localStorage.removeItem('pendingFcmToken');
      } else {
        const errorData = await response.json().catch(() => ({ message: 'Unknown error' }));
        console.error('❌ Backend rejected token save:', errorData);
        
        // Retry logic for 401/403 errors
        if ((response.status === 401 || response.status === 403) && retryCount < MAX_RETRIES) {
          console.log(`🔄 Retrying FCM token save (attempt ${retryCount + 1}/${MAX_RETRIES})...`);
          setTimeout(() => {
            this.sendTokenToBackend(token, retryCount + 1);
          }, 2000 * (retryCount + 1)); // Exponential backoff
        }
      }
    } catch (error) {
      console.error('❌ Network error saving FCM token:', error);
      
      // Store for retry
      if (retryCount < MAX_RETRIES) {
        console.log(`🔄 Retrying FCM token save (attempt ${retryCount + 1}/${MAX_RETRIES})...`);
        setTimeout(() => {
          this.sendTokenToBackend(token, retryCount + 1);
        }, 2000 * (retryCount + 1));
      }
    }
  }

  /**
   * Manually retry sending pending token (call after login success)
   */
  async retryPendingToken() {
    const pendingToken = this.pendingToken || localStorage.getItem('pendingFcmToken');
    
    if (pendingToken) {
      console.log('🔄 Retrying pending FCM token save after auth...');
      await this.sendTokenToBackend(pendingToken);
    }
  }

  /**
   * Handle notification when app is in FOREGROUND
   */
  handleForegroundNotification(notification) {
    console.log('📱 Handling foreground notification:', notification);
    this.showCustomNotification(notification);

    if (notification.data) {
      this.handleNotificationData(notification.data);
    }
  }

  /**
   * Show custom in-app notification
   */
  showCustomNotification(notification) {
    const notificationDiv = document.createElement('div');
    notificationDiv.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: #333;
      color: white;
      padding: 16px 20px;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      z-index: 9999;
      max-width: 300px;
      animation: slideIn 0.3s ease;
    `;
    
    notificationDiv.innerHTML = `
      <strong style="display: block; margin-bottom: 4px;">${notification.title}</strong>
      <span style="font-size: 14px;">${notification.body}</span>
    `;
    
    document.body.appendChild(notificationDiv);
    
    setTimeout(() => {
      notificationDiv.style.animation = 'slideOut 0.3s ease';
      setTimeout(() => notificationDiv.remove(), 300);
    }, 5000);
  }

  /**
   * Handle notification tap
   */
  handleNotificationTap(action) {
    console.log('👆 User tapped notification:', action);
    
    const notification = action.notification;
    const data = notification.data;

    if (data && data.type) {
      switch (data.type) {
        case 'leave_approval':
          window.location.href = `/approvals?id=${data.leaveId}`;
          break;
        case 'attendance':
          window.location.href = '/attendance';
          break;
        default:
          window.location.href = '/dashboard';
      }
    }
  }

  /**
   * Handle notification data
   */
  handleNotificationData(data) {
    console.log('📦 Processing notification data:', data);
    const event = new CustomEvent('notificationReceived', { detail: data });
    window.dispatchEvent(event);
  }

  /**
   * Get current FCM token
   */
  getToken() {
    return this.fcmToken;
  }

  /**
   * Remove all listeners
   */
  async removeAllListeners() {
    await PushNotifications.removeAllListeners();
    console.log('🧹 All notification listeners removed');
  }
}

const notificationService = new NotificationService();
export default notificationService;