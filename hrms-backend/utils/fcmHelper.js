import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// Get current directory in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

let isInitialized = false;

export function initializeFirebase() {
  if (isInitialized) {
    console.log('⚠️ Firebase already initialized');
    return;
  }

  try {
    // Read the service account file from the root directory
    const serviceAccountPath = join(__dirname, '../serviceAccountKey.json');
    const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8'));
    
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      projectId: serviceAccount.project_id
    });

    isInitialized = true;
    console.log('✅ Firebase Admin SDK initialized successfully');
    console.log(`   Project ID: ${serviceAccount.project_id}`);
    
  } catch (error) {
    console.error('❌ Firebase initialization error:', error.message);
    console.error('   Make sure serviceAccountKey.json exists in the root directory');
    throw error;
  }
}

// Simple function to send push notification
export async function sendPushNotification(fcmToken, title, body, data = {}) {
  try {
    // Initialize Firebase if not already done
    if (!isInitialized) {
      console.log('⚠️ Firebase not initialized, initializing now...');
      initializeFirebase();
    }

    // Validate inputs
    if (!fcmToken) {
      throw new Error('FCM token is required');
    }
    if (!title) {
      throw new Error('Notification title is required');
    }
    if (!body) {
      throw new Error('Notification body is required');
    }

    // Convert all data values to strings (FCM requirement)
    const stringifiedData = Object.entries(data).reduce((acc, [key, value]) => {
      acc[key] = String(value);
      return acc;
    }, {});

    const message = {
      token: fcmToken,
      notification: { 
        title, 
        body 
      },
      data: stringifiedData,
      android: {
        priority: 'high',
        notification: {
          sound: 'default',
          channelId: 'default',
          clickAction: 'FLUTTER_NOTIFICATION_CLICK'
        }
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            badge: 1
          }
        }
      }
    };

    console.log('📤 Sending FCM notification...');
    console.log('   Title:', title);
    console.log('   Body:', body);
    console.log('   Token:', fcmToken.substring(0, 30) + '...');

    const response = await admin.messaging().send(message);
    
    console.log('✅ Push notification sent successfully!');
    console.log('   Message ID:', response);

    return response;

  } catch (error) {
    console.error('❌ Error sending push notification:', error);
    
    // Provide helpful error messages
    if (error.code === 'messaging/invalid-registration-token') {
      console.error('   → Invalid or expired FCM token');
    } else if (error.code === 'messaging/registration-token-not-registered') {
      console.error('   → Device token is no longer registered');
    } else if (error.code === 'messaging/invalid-argument') {
      console.error('   → Invalid message payload');
    }
    
    throw error;
  }
}

// Auto-initialize when module is imported
try {
  initializeFirebase();
} catch (error) {
  console.warn('⚠️ Could not auto-initialize Firebase. Will initialize on first use.');
}