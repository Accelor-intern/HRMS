import mongoose from 'mongoose';

const passwordChangeCountSchema = new mongoose.Schema({
  employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  count: { type: Number, default: 0 },
});

export default mongoose.model('PasswordChangeCount', passwordChangeCountSchema);