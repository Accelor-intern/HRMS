import mongoose from 'mongoose';

const apologyCountSchema = new mongoose.Schema({
  employeeId: { type: String, required: true, index: true },
  year: { type: Number, required: true },
  month: { type: Number, required: true, min: 1, max: 12 },
  count: { type: Number, default: 0 },
}, { timestamps: true });

// Compound index for fast lookup
apologyCountSchema.index({ employeeId: 1, year: 1, month: 1 }, { unique: true });

export default mongoose.models.ApologyCount || mongoose.model('ApologyCount', apologyCountSchema);