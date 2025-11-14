import mongoose from 'mongoose';

const leaveSchema = new mongoose.Schema({
  employeeId: { type: String, required: true },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  name: { type: String, required: true },
  designation: { type: String, required: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
  genre: { 
    type: String, 
    enum: ['short', 'half', 'single', 'multiple', 'full','emergency','compensatory'], 
    required: true 
  },
  leaveType: {
    type: String,
    enum: [
      'Casual or LWP',
      'Medical',
      'Maternity',
      'Paternity',
      'Compensatory',
      'Restricted Holidays',
      'Leave Without Pay(LWP)',
      'Emergency'
    ],
    required: true
  },
  fullDay: {
    from: { type: Date, required: true },
    to: { type: Date },
    fromDuration: { type: String, enum: ['full', 'half', 'short'], default: 'full' },
    fromSession: { type: String, enum: ['forenoon', 'afternoon', 'morning', 'midday', 'evening', ''], default: '' },
    toDuration: { type: String, enum: ['full', 'half', 'short'] },
    toSession: { type: String, enum: ['forenoon', 'afternoon', 'morning', 'midday', 'evening', ''] }
  },
  reason: { type: String, required: true },
  hrEntry: { 
    type: Boolean, 
    default: false 
  }, 
  chargeGivenTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: false },
  emergencyContact: { type: String, required: false },
 compensatoryEntryId: { 
    type: mongoose.Schema.Types.ObjectId, 
    default: null 
  },
  compensatoryUsed: { // NEW FIELD
    hours: { type: Number },
    originalDate: { type: Date },
    usedForLeaveDate: { type: Date }
  },
  projectDetails: { type: String },
  restrictedHoliday: { type: String },
  medicalCertificate: { type: mongoose.Schema.Types.ObjectId, ref: 'Uploads.files', default: null },
  compositeLeaveId: { type: String, default: null },
  // ADD THIS STATUS FIELD
  status: { 
    type: String, 
    enum: ['Pending', 'Approved', 'Rejected', 'Partially Approved', 'Cancelled'], 
    default: 'Pending' 
  },
   approvalChain: [{
    approver: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    status: { type: String, enum: ['Pending', 'Approved', 'Rejected', 'N/A','Partially Approved','Acknowledged','Partial'], default: 'Pending' },
    remarks: { type: String, default: 'N/A' }
  }],
  remarks: { type: String, default: 'N/A' },
  approvedDates: [{ date: Date, duration: { type: String, enum: ['full', 'half', 'short', 'forenoon', 'afternoon'] } }],
  rejectedDates: [{ date: Date, duration: { type: String, enum: ['full', 'half', 'short', 'forenoon', 'afternoon'] } }],
  // Add these fields to leaveSchema
leaveBalanceBreakdown: {
  clDays: { type: Number, default: 0 },
  lwpDays: { type: Number, default: 0 },
  totalDays: { type: Number, default: 0 }
},
statusHistory: [{
  approverLevel: { type: Number },
  approver: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
  action: { type: String, enum: ['Approved', 'Rejected', 'Partially Approved', 'Acknowledged', 'Partial'] },
  approvedDates: [{ date: Date, duration: String, session: String }],
  rejectedDates: [{ date: Date, duration: String, session: String }],
  remarks: { type: String },
  timestamp: { type: Date, default: Date.now }
}],
cancellationReason: { type: String },
cancelledAt: { type: Date },
cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "Employee" }
}, { timestamps: true });

export default mongoose.model('Leave', leaveSchema);