import mongoose from 'mongoose';

const pushSubscriptionSchema = new mongoose.Schema({
  userId: { type: String, required: true }, // Matches employeeId (e.g., "24010")
  subscription: {
    type: {
      endpoint: { type: String, required: true },
      keys: {
        p256dh: { type: String, required: true },
        auth: { type: String, required: true },
      },
      expirationTime: { type: Date, default: null },
    },
    required: true,
  },
}, { timestamps: true });

export default mongoose.model('PushSubscription', pushSubscriptionSchema);