import mongoose from 'mongoose';
import Leave from './Leave.js';
import Audit from './Audit.js';

const employeeSchema = new mongoose.Schema({
  employeeId: { type: String, unique: true },
  userId: { type: String, unique: true },
  email: { type: String, unique: true },
  password: {
    type: String,
    minlength: [6, 'Password must be at least 6 characters long']
  },
  name: String,
  dateOfBirth: Date,
  fatherName: String,
  motherName: String,
  mobileNumber: { type: String, match: /^\d{10}$/ },
  permanentAddress: String,
  currentAddress: String,
  aadharNumber: { type: String, match: /^\d{12}$/ },
  bloodGroup: { type: String, enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] },
  gender: { type: String, enum: ['Male', 'Female', 'Other'] },
  maritalStatus: { type: String, enum: ['Single', 'Married'] },
  spouseName: { 
    type: String,
    required: function() { return this.maritalStatus === 'Married'; } 
  },
  // In Employee.js schema, add this field after managerId:

isManager: {
  type: Boolean,
  default: false,
  index: true  // For faster queries
},
  emergencyContactName: String,
  emergencyContactNumber: String,
  dateOfJoining: Date,
  reportingManager: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
  status: { type: String, enum: ['Working', 'Resigned'] },
  dateOfResigning: { 
    type: Date,
    required: function() { return this.status === 'Resigned'; } 
  },
  employeeType: { 
    type: String, 
    enum: ['Intern', 'Confirmed', 'Contractual', 'Probation', 'Apprentice', 'OJT', 'Notice Period'],
    required: function() { return this.status === 'Working'; }
  },
  probationPeriod: { 
    type: Number,
    required: function() { return this.status === 'Working' && this.employeeType === 'Probation'; } 
  },
  confirmationDate: { 
    type: Date,
    required: function() { return this.status === 'Working' && this.employeeType === 'Probation'; } 
  },
  serviceAgreement: {
    type: Number,
    required: function() { return this.status === 'Working' && this.employeeType === 'OJT'; }
  },
  referredBy: String,
  loginType: { type: String, enum: ['Employee', 'HOD', 'Admin', 'CEO'] },
  designation: String,
  location: String,
 department: [{
  type: mongoose.Schema.Types.ObjectId,
  ref: 'Department'
}],
  panNumber: { type: String, match: /^[A-Z0-9]{10}$/ },
  pfNumber: { type: String, match: /^\d{18}$/, sparse: true },
  uanNumber: { type: String, match: /^\d{12}$/, sparse: true },
  esiNumber: { type: String, match: /^\d{12}$/, sparse: true },
  profilePicture: { type: mongoose.Schema.Types.ObjectId, ref: 'Uploads.files' },
  documents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Uploads.files' }],
  paymentType: { type: String, enum: ['Cash', 'Bank Transfer'] },
  bankDetails: {
    bankName: { 
      type: String,
      required: function() { return this.paymentType === 'Bank Transfer'; } 
    },
    bankBranch: { 
      type: String,
      required: function() { return this.paymentType === 'Bank Transfer'; } 
    },
    accountNumber: { 
      type: String,
      required: function() { return this.paymentType === 'Bank Transfer'; } 
    },
    ifscCode: { 
      type: String,
      required: function() { return this.paymentType === 'Bank Transfer'; } 
    },
  },
  ctc: { type: Number },
  basic: { type: Number },
  inHand: { type: Number },
  locked: { type: Boolean, default: true },
  basicInfoLocked: { type: Boolean, default: true },
  positionLocked: { type: Boolean, default: true },
  statutoryLocked: { type: Boolean, default: true },
  documentsLocked: { type: Boolean, default: true },
  paymentLocked: { type: Boolean, default: true },
  paidLeaves: { type: Number, default: 0 },
  medicalLeaves: { type: Number, default: 0 },
  maternityClaims: { type: Number, default: 0 },
  paternityClaims: { type: Number, default: 0 },
  restrictedHolidays: { type: Number, default: 0 },
  unpaidLeavesTaken: { type: Number, default: 0 },
  compensatoryLeaves: { type: Number, default: 0 },
  compensatoryAvailable: [{
    date: { type: Date, required: true },
    hours: { type: Number, enum: [5, 8], required: true },
    status: { type: String, enum: ['Pending', 'Claimed', 'Used','Available'], default: 'Pending' },
usedInLeave: { type: mongoose.Schema.Types.ObjectId, ref: 'Leave' },
  usedAt: Date
}],
  lastCompensatoryReset: { type: Date },
  lastLeaveReset: { type: Date },
  lastMedicalReset: { type: Date },
  lastRestrictedHolidayReset: { type: Date },
  canApplyEmergencyLeave: { type: Boolean, default: false },
  lastEmergencyLeaveToggle: { type: Date },
  lastPunchMissedSubmission: { type: Date },
  shift: { 
    type: String, 
    enum: ['General (09:00-17:30)', 'Shift A (06:00-14:30)', 'Shift B (14:00-22:30)', 'Shift C (22:00-06:30)', 'Regular', 'C Shift', 'A Shift', 'B Shift', 'General'], 
    default: 'General (09:00-17:30)' 
  },
  shiftEffectiveFrom: { type: Date, default: Date.now },
  shiftValidUpto: { type: Date },
  upcomingShifts: [{
  shift: { 
    type: String, 
    enum: ['General (09:00-17:30)', 'Shift A (06:00-14:30)', 'Shift B (14:00-22:30)', 'Shift C (22:00-06:30)', 'Regular', 'C Shift', 'A Shift', 'B Shift', 'General']
  },
  effectiveFrom: { type: Date, required: true },
  validUpto: { type: Date },
  createdAt: { type: Date, default: Date.now }
}],

// 🆕 ADD ONLY THESE 3 FIELDS AT THE END
  fcmToken: {
    type: String,
    default: null
  },
  fcmTokenPlatform: {
    type: String,
    default: 'android'
  },
  fcmTokenUpdatedAt: {
    type: Date,
    default: null
  },

// 🆕 ADD THIS FIELD
  managerId: { 
    type: String, 
    ref: 'Employee',
    default: null,
    index: true  // For faster queries
  },
  attendanceHistory: [{
    date: { type: Date, required: true },
    status: { type: String, enum: ['Present', 'Absent', 'On Leave'], required: true },
    leaveType: { type: String, default: null },
    leaveId: { type: mongoose.Schema.Types.ObjectId, ref: 'Leave', default: null }
  }],
  approvalChain: [{
    level: { type: Number, min: 1, max: 5, required: true },
    approver: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true }
  }],
  odApprovalFlows: [{
    odType: { type: String, enum: ['hour', 'single', 'multiple', 'gatepass'], required: true },
    subtype: { type: String, enum: ['local', 'outstation', null] },
    approvalChain: [{
      level: { type: Number, min: 1, max: 5, required: true },
      approver: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true }
    }]
  }],
  generalApprovalFlows: [{
    type: { type: String, enum: ['ot', 'compensatory', 'punchMissed'], required: true },
    approvalChain: [{
      level: { type: Number, min: 1, max: 5, required: true },
      approver: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true }
    }]
  }]
}, { timestamps: true });

// Middleware to validate approval chain
employeeSchema.pre('save', async function(next) {
  if (this.isModified('approvalChain')) {
    const levels = this.approvalChain.map(c => c.level);
    if (new Set(levels).size !== levels.length) {
      return next(new Error('Duplicate levels in approval chain'));
    }
    if (levels.some(l => l < 1 || l > 5)) {
      return next(new Error('Levels must be between 1 and 5'));
    }
    if (this.approvalChain.some(c => c.approver.toString() === this._id.toString())) {
      return next(new Error('Self-approval is not allowed'));
    }
  }

  if (this.isModified('odApprovalFlows')) {
    const flowKeys = this.odApprovalFlows.map(f => `${f.odType}_${f.subtype || 'none'}`);
    if (new Set(flowKeys).size !== flowKeys.length) {
      return next(new Error('Duplicate OD flows for the same type/subtype'));
    }

    for (const flow of this.odApprovalFlows) {
      if (['hour', 'gatepass'].includes(flow.odType) && flow.subtype) {
        return next(new Error(`${flow.odType.charAt(0).toUpperCase() + flow.odType.slice(1)}-based OD should not have a subtype`));
      }
      if (!['hour', 'gatepass'].includes(flow.odType) && !flow.subtype) {
        return next(new Error('Single or multiple day OD must have a subtype (local/outstation)'));
      }

      const levels = flow.approvalChain.map(c => c.level);
      if (new Set(levels).size !== levels.length) {
        return next(new Error(`Duplicate levels in OD approval chain for ${flow.odType} ${flow.subtype || ''}`));
      }
      if (levels.some(l => l < 1 || l > 5)) {
        return next(new Error(`Levels must be between 1 and 5 for OD approval chain ${flow.odType} ${flow.subtype || ''}`));
      }
      if (flow.approvalChain.some(c => c.approver.toString() === this._id.toString())) {
        return next(new Error(`Self-approval not allowed in OD approval chain for ${flow.odType} ${flow.subtype || ''}`));
      }
    }
  }

   // New validation for generalApprovalFlows
  if (this.isModified('generalApprovalFlows')) {
    const flowTypes = this.generalApprovalFlows.map(f => f.type);
    if (new Set(flowTypes).size !== flowTypes.length) {
      return next(new Error('Duplicate general approval flows for the same type'));
    }

    for (const flow of this.generalApprovalFlows) {
      const levels = flow.approvalChain.map(c => c.level);
      if (new Set(levels).size !== levels.length) {
        return next(new Error(`Duplicate levels in general approval chain for ${flow.type}`));
      }
      if (levels.some(l => l < 1 || l > 5)) {
        return next(new Error(`Levels must be between 1 and 5 for general approval chain ${flow.type}`));
      }
      if (flow.approvalChain.some(c => c.approver.toString() === this._id.toString())) {
        return next(new Error(`Self-approval not allowed in general approval chain for ${flow.type}`));
      }
    }
  }

  next();
});

// Middleware for shift changes
employeeSchema.pre('save', async function(next) {
  if (this.isModified('shift') && !this.isNew) {
    try {
      await Audit.create({
        action: 'update_shift',
        user: 'system',
        details: `Shift changed for employee ${this.employeeId} to ${this.shift} from ${this.shiftEffectiveFrom} to ${this.shiftValidUpto || 'ongoing'}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging for shift change failed:', auditErr.message);
    }
  }
  next();
});

// Middleware for leave allocation and resets
employeeSchema.pre('save', async function(next) {
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  today.setHours(0, 0, 0, 0);

  if (this.canApplyEmergencyLeave && this.lastEmergencyLeaveToggle) {
    const toggleDate = new Date(this.lastEmergencyLeaveToggle);
    toggleDate.setHours(0, 0, 0, 0);
    if (today > toggleDate) {
      this.canApplyEmergencyLeave = false;
      this.lastEmergencyLeaveToggle = null;
      try {
        await Audit.create({
          action: 'auto_reset_emergency_leave',
          user: 'system',
          details: `Auto-reset Emergency Leave permission for employee ${this.employeeId} to false`,
        });
      } catch (auditErr) {
        console.warn('Audit logging for Emergency Leave auto-reset failed:', auditErr.message);
      }
    }
  }

  if (!this.isNew && this.employeeType === 'Probation' && this.confirmationDate) {
    const confirmationDate = new Date(this.confirmationDate);
    confirmationDate.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    if (today >= confirmationDate) {
      this.employeeType = 'Confirmed';
      this.probationPeriod = null;
      this.confirmationDate = null;
      const joinDate = new Date(this.dateOfJoining);
      const joinMonth = joinDate.getMonth();
      const joinDay = joinDate.getDate();
      const leavesForYear = joinMonth === 11 ? 0 : 12 - (joinMonth + (joinDay > 15 ? 1 : 0));
      this.paidLeaves = Math.min(this.paidLeaves + leavesForYear, 12);
      this.lastLeaveReset = new Date(currentYear, currentMonth, 1);
      const remainingMonths = 12 - currentMonth;
      this.medicalLeaves = Math.floor((remainingMonths / 12) * 7);
      this.lastMedicalReset = new Date(currentYear, 0, 1);
      this.maternityClaims = 0;
      this.paternityClaims = 0;
      try {
        await Audit.create({
          action: 'auto_confirm_employee',
          user: 'system',
          details: `Employee ${this.employeeId} transitioned from Probation to Confirmed`,
        });
      } catch (auditErr) {
        console.warn('Audit logging for Probation-to-Confirmed transition failed:', auditErr.message);
      }
    }
  }

  if (this.isNew) {
    const joinDate = new Date(this.dateOfJoining);
    const joinDay = joinDate.getDate();
    const joinMonth = joinDate.getMonth();
    const joinYear = joinDate.getFullYear();
    if (this.employeeType === 'Confirmed') {
      const leavesForYear = joinMonth === 11 ? 0 : 12 - (joinMonth + 1);
      this.paidLeaves = joinDay > 15 ? 0 : 1;
      this.lastLeaveReset = new Date(joinYear, joinDay > 15 ? joinMonth + 1 : joinMonth, 1);
    } else if (['Intern', 'Contractual', 'Probation', 'Apprentice', 'OJT'].includes(this.employeeType)) {
      this.paidLeaves = joinDay > 15 ? 0 : 1;
      this.lastLeaveReset = new Date(joinYear, joinDay > 15 ? joinMonth + 1 : joinMonth, 1);
    }
    if (this.employeeType === 'Confirmed') {
      this.medicalLeaves = 7;
      this.lastMedicalReset = new Date(joinYear, 0, 1);
    } else {
      this.medicalLeaves = 0;
    }
    this.maternityClaims = this.employeeType === 'Confirmed' ? 0 : 0;
    this.paternityClaims = this.employeeType === 'Confirmed' ? 0 : 0;
    this.restrictedHolidays = 1;
    this.lastRestrictedHolidayReset = new Date(joinYear, 0, 1);
    this.compensatoryLeaves = 0;
  }

  if (this.employeeType === 'Confirmed') {
    const lastMedicalResetYear = this.lastMedicalReset ? new Date(this.lastMedicalReset).getFullYear() : null;
    if (!lastMedicalResetYear || lastMedicalResetYear < currentYear) {
      this.medicalLeaves = 7;
      this.lastMedicalReset = new Date(currentYear, 0, 1);
    }
  }

  const lastRestrictedResetYear = this.lastRestrictedHolidayReset ? new Date(this.lastRestrictedHolidayReset).getFullYear() : null;
  if (!lastRestrictedResetYear || lastRestrictedResetYear < currentYear) {
    this.restrictedHolidays = 1;
    this.lastRestrictedHolidayReset = new Date(currentYear, 0, 1);
  }

  if (this.isModified('status') && this.status === 'Resigned') {
    const joinDate = new Date(this.dateOfJoining);
    const resignDate = new Date(this.dateOfResigning);
    const joinYear = joinDate.getFullYear();
    const joinMonth = joinDate.getMonth();
    const joinDay = joinDate.getDate();
    const resignYear = resignDate.getFullYear();
    const resignMonth = resignDate.getMonth();
    const resignDay = resignDate.getDate();

    if (joinYear <= resignYear) {
      let entitledLeaves = 0;
      if (this.employeeType === 'Confirmed') {
        entitledLeaves = joinDay > 15 ? 12 - (joinMonth + 1) : 12 - joinMonth;
      } else {
        entitledLeaves = joinDay > 15 ? resignMonth - (joinMonth + 1) + 1 : resignMonth - joinMonth + 1;
      }
      if (resignDay < 15) {
        entitledLeaves = Math.max(0, entitledLeaves - 1);
      }

      const leaves = await Leave.find({
        employeeId: this.employeeId,
        leaveType: 'Casual',
        'status.hod': 'Approved',
        'status.admin': 'Acknowledged',
        'status.ceo': 'Approved',
        $or: [
          { 'fullDay.from': { $gte: new Date(resignYear, 0, 1), $lte: new Date(resignYear, 11, 31) } },
          { 'halfDay.date': { $gte: new Date(resignYear, 0, 1), $lte: new Date(resignYear, 11, 31) } },
        ],
      });

      let totalPaidLeavesTaken = 0;
      for (const leave of leaves) {
        if (leave.halfDay?.date) {
          totalPaidLeavesTaken += 0.5;
        } else if (leave.fullDay?.from && leave.fullDay?.to) {
          const from = new Date(leave.fullDay.from);
          const to = new Date(leave.fullDay.to);
          from.setHours(0, 0, 0, 0);
          to.setHours(0, 0, 0, 0);
          totalPaidLeavesTaken += ((to - from) / (1000 * 60 * 60 * 24)) + 1;
        }
      }

      const overAndAboveLeaves = Math.max(0, totalPaidLeavesTaken - entitledLeaves);
      if (overAndAboveLeaves > 0) {
        this.paidLeaves = Math.max(0, this.paidLeaves - overAndAboveLeaves);
        this.unpaidLeavesTaken = (this.unpaidLeavesTaken || 0) + overAndAboveLeaves;
      }
    }
  }

  next();
});

// REPLACE the existing shift activation middleware with this improved version
employeeSchema.pre('save', async function(next) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Auto-activate upcoming shifts
  if (this.upcomingShifts && this.upcomingShifts.length > 0) {
    // Sort by effectiveFrom
    this.upcomingShifts.sort((a, b) => new Date(a.effectiveFrom) - new Date(b.effectiveFrom));
    
    // Find the most recent shift that should be active today
    let shiftToActivate = null;
    const remainingShifts = [];

    for (const upcomingShift of this.upcomingShifts) {
      const effectiveDate = new Date(upcomingShift.effectiveFrom);
      effectiveDate.setHours(0, 0, 0, 0);
      
      if (effectiveDate <= today) {
        // This shift should be activated (keep the latest one)
        shiftToActivate = upcomingShift;
      } else {
        // Keep future shifts
        remainingShifts.push(upcomingShift);
      }
    }

    // Activate the shift if found
    if (shiftToActivate) {
      this.shift = shiftToActivate.shift;
      this.shiftEffectiveFrom = shiftToActivate.effectiveFrom;
      this.shiftValidUpto = shiftToActivate.validUpto;
      
      // Update upcomingShifts array (remove activated shifts)
      this.upcomingShifts = remainingShifts;
      
      try {
        await Audit.create({
          action: 'auto_activate_shift',
          user: 'system',
          details: `Auto-activated shift ${shiftToActivate.shift} for employee ${this.employeeId} (effective from ${shiftToActivate.effectiveFrom})`,
        });
      } catch (auditErr) {
        console.warn('Audit logging failed:', auditErr.message);
      }
    }
  }
  
  next();
});

// Updated comparePassword method for plain text comparison
employeeSchema.methods.comparePassword = async function(password) {
  return this.password === password;
};

employeeSchema.methods.checkConsecutivePaidLeaves = async function(newLeaveStart, newLeaveEnd) {
  const normalizeDate = (date) => {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  };

  const holidayList = [
    { month: 0, day: 26 }, // Republic Day
    { month: 2, day: 14 }, // Holi
    { month: 7, day: 15 }, // Independence Day
    { month: 9, day: 2 }, // Gandhi Jayanti
    { month: 9, day: 21 }, // Dussehra
    { month: 9, day: 22 }, // Diwali
    { month: 10, day: 5 }, // Guru Nanak Jayanti
  ];

  const isHoliday = (date) => {
    return (
      holidayList.some((h) => date.getDate() === h.day && date.getMonth() === h.month) ||
      date.getDay() === 0
    );
  };

  newLeaveStart = normalizeDate(newLeaveStart);
  newLeaveEnd = normalizeDate(newLeaveEnd);

  let newLeaveDays = 0;
  let current = new Date(newLeaveStart);
  while (current <= newLeaveEnd) {
    if (!isHoliday(current)) {
      newLeaveDays += 1;
    }
    current.setDate(current.getDate() + 1);
  }

  const leave = await Leave.findOne({
    employeeId: this.employeeId,
    $or: [
      { 'fullDay.from': newLeaveStart, 'fullDay.to': newLeaveEnd },
      { 'halfDay.date': newLeaveStart },
    ],
  });

  if (leave && leave.fullDay) {
    if (leave.fullDay.fromDuration === 'half') newLeaveDays -= 0.5;
    if (leave.fullDay.toDuration === 'half' && leave.fullDay.to) newLeaveDays -= 0.5;
  }

  if (newLeaveDays > 3) {
    return false;
  }

  const leaves = await Leave.find({
    employeeId: this.employeeId,
    leaveType: { $in: ['Casual', 'Medical', 'Maternity', 'Paternity', 'Restricted Holidays', 'Emergency'] },
    'status.hod': 'Approved',
    'status.admin': 'Acknowledged',
    'status.ceo': 'Approved',
    $or: [
      {
        'fullDay.from': { $lte: newLeaveEnd },
        'fullDay.to': { $gte: newLeaveStart },
      },
      {
        'halfDay.date': { $gte: newLeaveStart, $lte: newLeaveEnd },
      },
    ],
  });

  let totalDays = newLeaveDays;
  for (const leave of leaves) {
    if (leave.halfDay?.date) {
      const date = normalizeDate(leave.halfDay.date);
      if (!isHoliday(date)) totalDays += 0.5;
    } else if (leave.fullDay?.from && leave.fullDay?.to) {
      let from = normalizeDate(leave.fullDay.from);
      let to = normalizeDate(leave.fullDay.to);
      let days = 0;
      while (from <= to) {
        if (!isHoliday(from)) {
          days += 1;
        }
        from.setDate(from.getDate() + 1);
      }
      if (leave.fullDay.fromDuration === 'half') days -= 0.5;
      if (leave.fullDay.toDuration === 'half' && leave.fullDay.to) days -= 0.5;
      totalDays += days;
    }
  }

  return totalDays <= 3;
};

employeeSchema.methods.deductPaidLeaves = async function(leaveStart, leaveEnd, leaveType, daysToDeduct) {
  console.log(`Deducting ${daysToDeduct} days for ${leaveType || 'Casual'} leave from ${leaveStart.toISOString()} to ${leaveEnd.toISOString()} for employee ${this.employeeId}`);
  this.paidLeaves = Math.max(0, this.paidLeaves - daysToDeduct);
  await this.save();
};
employeeSchema.methods.deductMedicalLeaves = async function(leave, days) {
  if (this.employeeType !== 'Confirmed') {
    throw new Error('Medical leaves are only allowed for Confirmed employees');
  }
  this.medicalLeaves = Math.max(0, this.medicalLeaves - days);

  const startDate = new Date(leave.fullDay.from);
  const endDate = new Date(leave.fullDay.to);
  startDate.setHours(0, 0, 0, 0);
  endDate.setHours(0, 0, 0, 0);

  const attendanceRecords = [];
  for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
    attendanceRecords.push({
      date: new Date(d),
      status: 'Leave',
      leaveType: 'Medical',
      leaveId: leave._id
    });
  }

  this.attendanceHistory.push(...attendanceRecords);
  await this.save();
};


employeeSchema.methods.deductRestrictedHolidays = async function() {
  this.restrictedHolidays = Math.max(0, this.restrictedHolidays - 1);
  await this.save();
};

employeeSchema.methods.addCompensatoryLeave = async function(date, hours) {
  if (![5, 8].includes(hours)) {
    throw new Error('Compensatory leave must be 5 or 8 hours');
  }
  this.compensatoryAvailable.push({ date, hours, status: 'Available' });
  this.compensatoryLeaves = (this.compensatoryLeaves || 0) + hours;
  await this.save();
};

employeeSchema.methods.deductCompensatoryLeaves = async function(entryId) {
  const entry = this.compensatoryAvailable.find(e => e._id.toString() === entryId && e.status === 'Available');
  if (!entry) {
    throw new Error('Invalid or already claimed compensatory leave entry');
  }
  entry.status = 'Claimed';
  this.compensatoryLeaves = Math.max(0, this.compensatoryLeaves - entry.hours);
  const days = entry.hours === 5 ? 0.5 : 1;
  this.paidLeaves = (this.paidLeaves || 0) + days;
  await this.save();
};
employeeSchema.methods.recordMaternityClaim = async function() {
  if (this.employeeType !== 'Confirmed') {
    throw new Error('Maternity leaves are only allowed for Confirmed employees');
  }
  this.maternityClaims = (this.maternityClaims || 0) + 1;
  await this.save();
};

employeeSchema.methods.recordPaternityClaim = async function() {
  if (this.employeeType !== 'Confirmed') {
    throw new Error('Paternity leaves are only allowed for Confirmed employees');
  }
  this.paternityClaims = (this.paternityClaims || 0) + 1;
  await this.save();
};

// In Employee.js, replace the incrementUnpaidLeaves method
employeeSchema.methods.incrementUnpaidLeaves = async function(leaveStart, leaveEnd, leaveType, days) {
  console.log(`Incrementing ${days} days for ${leaveType || 'Unpaid'} leave from ${leaveStart.toISOString()} to ${leaveEnd.toISOString()} for employee ${this.employeeId}`);
  if (isNaN(days) || days < 0) {
    throw new Error(`Invalid days value for unpaid leave: ${days}`);
  }
  this.unpaidLeavesTaken = (this.unpaidLeavesTaken || 0) + days;
  await this.save();
};


export default mongoose.model('Employee', employeeSchema);