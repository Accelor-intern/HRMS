import mongoose from 'mongoose';

const attendanceSchema = new mongoose.Schema({
  employeeId: { type: String, required: true, ref: 'Employee' },
  userId: { type: String, required: true },
  name: { type: String, required: true },
  logDate: { type: Date, required: true },
  timeIn: { type: String },
  timeOut: { type: String },
  currentShift: { 
    type: String, 
    enum: [
      'General (09:00-17:30)', 
      'Shift A (06:00-14:30)', 
      'Shift B (14:00-22:30)', 
      'Shift C (22:00-06:30)', 
      'Regular',
      'C Shift', 
      'A Shift', 
      'B Shift'
    ], 
    default: 'General (09:00-17:30)' 
  },
  status: { 
    type: String, 
    enum: [
      // Basic statuses
      'Present', 
      'Absent', 
      'Half Day', 
      'AWI',
      
      // First Half statuses
      'First Half: Present',
      'First Half: Present (LA)',
      'First Half: Present (LA: Approval Pending)',
      'First Half: Present (LA: Allowed)',
      'First Half: Present (LA: Denied)',
      'First Half: Present [LA: Auto-Deducted]',
      'First Half: Late Arrival',
      'First Half: Late Arrival [HD Deducted]',
      'First Half: AWI',
      
      // Second Half statuses
      'Second Half: Present',
      'Second Half: Present (LA)',
      'Second Half: Present (LA: Approval Pending)',
      'Second Half: Present (LA: Allowed)',
      'Second Half: Present (LA: Denied)',
      'Second Half: Present [LA: Auto-Deducted]',
      'Second Half: Late Arrival',
      'Second Half: Late Arrival [HD Deducted]',
      'Second Half: AWI',
      
      // Combined statuses (for when both halves are present)
      'First Half: Present & Second Half: Present',
      'First Half: Present (LA) & Second Half: Present',
      'First Half: Present & Second Half: Present (LA)',
      'First Half: Present (LA) & Second Half: Present (LA)',
      'First Half: Present (LA: Approval Pending) & Second Half: Present',
      'First Half: Present & Second Half: Present (LA: Approval Pending)',
      'First Half: Present (LA: Allowed) & Second Half: Present',
      'First Half: Present & Second Half: Present (LA: Allowed)',
      'First Half: Present (LA: Denied) & Second Half: Present',
      'First Half: Present & Second Half: Present (LA: Denied)',
      'First Half: AWI & Second Half: Present',
      'First Half: Present & Second Half: AWI',
      'First Half: AWI & Second Half: AWI',
      
      // Leave statuses
      'Leave (Approved)', 
      'Leave (Approval Pending)',
      'Leave (Approved) & First Half: Present',
      'Leave (Approved) & Second Half: Present',
      'Leave (Approval Pending) & First Half: Present',
      'Leave (Approval Pending) & Second Half: Present',
      
      // OD statuses
      'OD: Full Day',
      'OD: First Half',
      'OD: Second Half',
      'First Half: Present & OD: Second Half',
      'OD: First Half & Second Half: Present',
      
      // Legacy statuses (for backward compatibility)
      'FN: Present',
      'AN: Present',
      'FN: Late Arrival',
      'AN: Late Arrival',
      'FN: Late Arrival (Approval Pending)',
      'AN: Late Arrival (Approval Pending)',
      'FN: Late Arrival (Allowed)',
      'AN: Late Arrival (Allowed)',
      'FN: Late Arrival (Denied)',
      'AN: Late Arrival (Denied)',
      'FN: AWI',
      'FN: Present (LA) & AN: -',
      'AN: AWI',
      'FN: Present & AN: Present',
      'FN: Late Arrival & AN: Present',
      'FN: Present & AN: Late Arrival',
    ], 
    required: true 
  },
  halfDay: { 
    type: String, 
    enum: ['First Half', 'Second Half', null, ""], 
    default: null 
  },
  ot: { type: Number, default: 0 },
  otEligible: { type: Boolean, default: false },
  od: {
    timeIn: { type: String },
    timeOut: { type: String },
  },
  laReason: { type: String },
  laApproval: { 
    type: String, 
    enum: ['Pending', 'Allowed', 'Denied', 'NotRequired', null], 
    default: null 
  },
  approvalReason: { type: String },
  rejectionReason: { type: String },
}, { timestamps: true });

// Add unique index to prevent duplicate attendance records
attendanceSchema.index({ employeeId: 1, logDate: 1 }, { unique: true });

export default mongoose.models.Attendance || mongoose.model('Attendance', attendanceSchema);