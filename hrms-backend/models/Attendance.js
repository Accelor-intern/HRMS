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
      'Shift C (22:30-06:00)',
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
      'Week Off',
      'Absent', 
      'Half Day', 
      'AWI',
      'Shift B (14:00-22:30) & Second Half: AWI',
      'First Half: Present (LA: Allowed) & Second Half: Late Arrival',
      'Shift B (14:00-22:30) & Second Half: Late Arrival',
      'Shift A (06:00-14:30) & Second Half: AWI',
      'First Half: Present (LA: Approval Pending) & Second Half: AWI',
      'First Half: Present (LA) & Second Half: AWI',
      'First Half: Late Arrival [HD Deducted] & Second Half: AWI',
      'First Half: Present (LA: Allowed) & Second Half: AWI',
      'Shift C (22:00-06:30)',
      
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
      'FN: Late Arrival (Pending)',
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
      'First Half: Late Arrival & Second Half: Present',
      'First Half: Late Arrival & Second Half: AWI',
      'First Half: Present & Second Half: Late Arrival',
      
      // Leave statuses
      'Leave (Approved)', 
      'Leave (Approval Pending)',
      'Leave (Approved) & First Half: Present',
      'Leave (Approved) & Second Half: Present',
      'Leave (Approval Pending) & First Half: Present',
      'Leave (Approval Pending) & Second Half: Present',
      'First Half: Late Arrival [HD Deducted] & Second Half: Present',
      'Present (Newly added punch) & Second Half: Present',
      'First Half: Present (LA) & Second Half: Late Arrival',
      'Shift B (14:00-22:30) & Second Half: Present',
      
      // OD statuses
      'OD: Full Day',
      'OD: First Half',
      'OD: Second Half',
      'First Half: Present & OD: Second Half',
      'OD: First Half & Second Half: Present',
      'First Half: Late Arrival (Denied) (Denied)',
      'First Half: Late Arrival (Denied)',
      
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

  //✅ NEW FIELDS FOR ENHANCED TRACKING
  isManualEntry: { type: Boolean, default: false },
  manualEntryBy: { type: String }, // HR Employee ID
  manualEntryAt: { type: Date },
  hrRemarks: { type: String }, // HR can add custom remarks
  
  // Short Leave Tracking
  shortLeaveMinutes: { type: Number, default: 0 },
  shortLeaveReason: { type: String },
  
  // Half Day Details
  halfDayType: { 
    type: String, 
    enum: ['First Half Absent', 'Second Half Absent', null],
    default: null 
  },

  ot: { type: Number, default: 0 },
  otEligible: { type: Boolean, default: false },
  otCalculatedAt: { type: Date },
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
  
  // ✅ NEW: Edit History Tracking
  editHistory: [{
    editedBy: { type: String, required: true }, // Employee ID who made the edit
    editedAt: { type: Date, default: Date.now },
    field: { type: String, enum: ['timeIn', 'timeOut'], required: true },
    oldValue: { type: String }, // Format: HH:MM:SS
    newValue: { type: String, required: true }, // Format: HH:MM:SS
    reason: { type: String }
  }]
}, { timestamps: true });

// Add unique index to prevent duplicate attendance records
attendanceSchema.index({ employeeId: 1, logDate: 1 }, { unique: true });

// ✅ NEW: Virtual field for display status with color coding
attendanceSchema.virtual('displayStatus').get(function() {
  let status = this.status;
  let colorCode = 'default';
  
  if (this.shortLeaveMinutes > 0) {
    colorCode = 'pink';
    status += ` [SL: ${Math.floor(this.shortLeaveMinutes / 60)}h ${this.shortLeaveMinutes % 60}m]`;
  }
  
  if (this.halfDayType) {
    colorCode = 'yellow';
  }
  
  if (status.includes('Late Arrival')) {
    colorCode = 'orange';
  }
  
  if (this.isManualEntry) {
    status += ' [Manual Entry]';
  }
  
  return { text: status, color: colorCode };
});

export default mongoose.models.Attendance || mongoose.model('Attendance', attendanceSchema);