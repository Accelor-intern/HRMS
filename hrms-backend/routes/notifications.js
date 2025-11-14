import express from 'express';
import Notification from '../models/Notification.js';
import Employee from '../models/Employee.js';
import auth from '../middleware/auth.js';

import { sendPushNotification } from '../utils/fcmHelper.js'; // We'll create this simple helper

const router = express.Router();

router.get('/', auth, async (req, res) => {
  try {
    const notifications = await Notification.find({ userId: req.user.employeeId }).sort({ createdAt: -1 });
    res.json(notifications);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

router.put('/:id/read', auth, async (req, res) => {
  try {
    const notification = await Notification.findById(req.params.id);
    if (!notification) return res.status(404).json({ message: 'Notification not found' });
    if (notification.userId !== req.user.employeeId) return res.status(403).json({ message: 'Not authorized' });

    notification.read = true;
    await notification.save();
    res.json(notification);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE ALL notifications for current user
router.delete('/clear-all', auth, async (req, res) => {
  try {
    await Notification.deleteMany({ userId: req.user.employeeId });
    res.json({ message: 'Notifications cleared successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// In notifications.js route
router.post('/save-fcm-token', auth, async (req, res) => {
  try {
    const { fcmToken, platform } = req.body;

    console.log('📥 FCM Token Save Request:');
    console.log('   Employee ID:', req.user.employeeId);
    console.log('   Token (first 30):', fcmToken?.substring(0, 30));
    console.log('   Platform:', platform);

    if (!fcmToken) {
      return res.status(400).json({ message: 'FCM token is required' });
    }

    const result = await Employee.findOneAndUpdate(
      { employeeId: req.user.employeeId },
      {
        fcmToken: fcmToken,
        fcmTokenPlatform: platform || 'android',
        fcmTokenUpdatedAt: new Date()
      },
      { new: true } // Return updated document
    );

    if (!result) {
      console.error('❌ Employee not found:', req.user.employeeId);
      return res.status(404).json({ message: 'Employee not found' });
    }

    console.log('✅ FCM token saved successfully for:', req.user.employeeId);
    res.json({ success: true, message: 'FCM token saved successfully' });

  } catch (error) {
    console.error('❌ Error saving FCM token:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// 🧪 Get FCM token info for testing
router.get('/test-fcm/:employeeId', async (req, res) => {
  try {
    const { employeeId } = req.params;
    
    console.log('🔍 Checking FCM token for:', employeeId);
    
    const employee = await Employee.findOne({ employeeId });
    
    if (!employee) {
      console.log('❌ Employee not found:', employeeId);
      return res.status(404).json({ 
        success: false,
        message: 'Employee not found',
        employeeId 
      });
    }

    if (!employee.fcmToken) {
      console.log('⚠️ No FCM token found for:', employeeId);
      return res.status(400).json({ 
        success: false,
        message: 'No FCM token found', 
        employeeId,
        hint: 'Employee needs to login on mobile app to register FCM token'
      });
    }

    console.log('✅ FCM token found for:', employee.name);
    
    res.json({
      success: true,
      employeeId,
      name: employee.name,
      hasFcmToken: true,
      fcmToken: employee.fcmToken.substring(0, 40) + '...',
      fullToken: employee.fcmToken, // REMOVE IN PRODUCTION
      platform: employee.fcmTokenPlatform,
      lastUpdated: employee.fcmTokenUpdatedAt
    });

  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({ 
      success: false,
      message: 'Server error',
      error: error.message 
    });
  }
});

// 🧪 Send test notification to specific employee
router.post('/test-push/:employeeId', async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { title, body, data } = req.body;
    
    console.log('🧪 Testing push notification for:', employeeId);
    console.log('   Title:', title || 'Test Notification');
    console.log('   Body:', body || 'Test message');
    
    // Find employee with FCM token
    const employee = await Employee.findOne({ employeeId });
    
    if (!employee) {
      console.log('❌ Employee not found:', employeeId);
      return res.status(404).json({ 
        success: false,
        message: 'Employee not found',
        employeeId 
      });
    }

    if (!employee.fcmToken) {
      console.log('⚠️ No FCM token for:', employeeId);
      return res.status(400).json({ 
        success: false,
        message: 'No FCM token found for this employee',
        employeeId,
        hint: 'Employee needs to login on mobile app first'
      });
    }

    console.log('📤 Sending notification to:', employee.name);
    console.log('   Token:', employee.fcmToken.substring(0, 30) + '...');

    // Send the notification
    const result = await sendPushNotification(
      employee.fcmToken,
      title || '🔔 Test Notification',
      body || 'This is a test message from HRMS backend!',
      data || {
        type: 'test',
        timestamp: new Date().toISOString(),
        employeeId: employeeId
      }
    );

    console.log('✅ Notification sent successfully!');
    console.log('   FCM Response:', result);

    res.json({
      success: true,
      message: 'Test notification sent successfully',
      employee: {
        id: employee.employeeId,
        name: employee.name,
        platform: employee.fcmTokenPlatform
      },
      notification: {
        title: title || '🔔 Test Notification',
        body: body || 'This is a test message from HRMS backend!'
      },
      fcmResponse: result
    });

  } catch (error) {
    console.error('❌ Error sending test notification:', error);
    res.status(500).json({ 
      success: false,
      message: 'Failed to send notification',
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});


// 🧪 BATCH TEST - Send to multiple employees
router.post('/test-push-batch', async (req, res) => {
  try {
    const { employeeIds, title, body } = req.body;
    
    if (!employeeIds || !Array.isArray(employeeIds)) {
      return res.status(400).json({ message: 'employeeIds array required' });
    }

    const results = [];
    
    for (const empId of employeeIds) {
      try {
        const employee = await Employee.findOne({ employeeId: empId });
        
        if (!employee || !employee.fcmToken) {
          results.push({
            employeeId: empId,
            success: false,
            reason: 'No FCM token'
          });
          continue;
        }

        await sendPushNotification(
          employee.fcmToken,
          title || 'Batch Test Notification',
          body || `Test message for ${employee.name}`,
          { type: 'batch_test', employeeId: empId }
        );

        results.push({
          employeeId: empId,
          name: employee.name,
          success: true
        });

      } catch (error) {
        results.push({
          employeeId: empId,
          success: false,
          error: error.message
        });
      }
    }

    res.json({
      success: true,
      total: employeeIds.length,
      sent: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
      results
    });

  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

export default router;
