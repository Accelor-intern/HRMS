import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  userId: { 
    type: String, 
    required: true,
    index: true // Faster queries for user's notifications
  },
  message: { 
    type: String, 
    required: true 
  },
  alertType: { 
    type: String, 
    enum: [
      'warning',
      'termination',
      'leave_request',
      'leave_approved',
      'leave_rejected',
      'od_request',
      'od_approved',
      'od_rejected',
      'late_arrival_request',      // 🆕 Employee submits apology
      'late_arrival_approved',     // 🆕 HOD approves LA
      'late_arrival_rejected',     // 🆕 HOD rejects LA
      'late_arrival_auto_deducted', // 🆕 Exceeded 3 apologies
      'general',
      'ot_available',
      'compensatory_available'
    ],
    default: 'general'
  },
  relatedId: {
    type: mongoose.Schema.Types.ObjectId,
    // Reference to attendance, leave, or OD record
  },
  read: { 
    type: Boolean, 
    default: false 
  },
  createdAt: { 
    type: Date, 
    default: Date.now,
    index: true // Faster sorting by date
  }
}, { 
  timestamps: true 
});

// Index for efficient querying of unread notifications
notificationSchema.index({ userId: 1, read: 1, createdAt: -1 });

export default mongoose.models.Notification || 
               mongoose.model('Notification', notificationSchema);