import express from 'express';
import webpush from 'web-push';
import PushSubscription from '../models/PushSubscription.js';

const router = express.Router();

// Set VAPID keys
webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:deepjas4471@gmail.com',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

export const sendPushNotification = async (employeeId, payload) => {
  console.log('Attempting to send push notification to employeeId:', employeeId);
  try {
    const subscription = await PushSubscription.findOne({ userId: employeeId });
    if (!subscription) {
      console.log('No push subscription found for employeeId:', employeeId);
      return false;
    }
    console.log('Push subscription found:', subscription._id);
    await webpush.sendNotification(subscription.subscription, JSON.stringify(payload));
    console.log('Push notification sent successfully to:', employeeId);
    return true;
  } catch (err) {
    console.error('Error sending push notification:', err);
    throw err;
  }
};

router.post('/subscribe', async (req, res) => {
  try {
    const { userId, subscription } = req.body;
    console.log('Subscribing user:', userId);
    await PushSubscription.findOneAndUpdate(
      { userId },
      { userId, subscription },
      { upsert: true, new: true }
    );
    console.log('Push subscription saved for user:', userId);
    res.status(200).json({ message: 'Subscription saved' });
  } catch (err) {
    console.error('Push subscription error:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.post('/test-notification', async (req, res) => {
  try {
    const { userId } = req.body;
    const sent = await sendPushNotification(userId, {
      title: 'Test Notification',
      body: 'This is a test push notification from HRMS',
      data: { url: '/dashboard' },
    });
    res.status(200).json({ message: sent ? 'Notification sent' : 'No subscription found' });
  } catch (err) {
    console.error('Test notification error:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

export default router;