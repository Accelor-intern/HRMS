// OD.js (model) - no changes needed
import mongoose from 'mongoose';

const odSchema = new mongoose.Schema({
  employeeId: { type: String, required: true },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  name: { type: String, required: true },
  designation: { type: String, required: true },
department: [{
  type: mongoose.Schema.Types.ObjectId,
  ref: 'Department',
  required: true
}],
  dateOut: { type: Date, required: true },
  timeOut: { type: String, required: true },
  dateIn: { type: Date, required: true },
  timeIn: { type: String },
  purpose: { type: String, required: true },
  placeUnitVisit: { type: String, required: true },
  odType: { type: String, enum: ['hour', 'single', 'multiple'], required: true },
  subtype: { type: String, enum: ['local', 'outstation'] },
  numberOfDays: { type: Number },
  estimatedTime: { type: Number },
initialStatus: { type: String, enum: ['Pending', 'Allowed', 'Denied','Approved', 'Rejected','Acknowledged','Cancelled','acknowledge'], default: 'Pending' },
status: { 
  type: Map, 
  of: { 
    status: { 
      type: String, 
      enum: ['Pending', 'Allowed', 'Denied', 'Approved', 'Rejected', 'Acknowledged', 'N/A', 'Cancelled'] 
    }, 
    approverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' } 
  }, 
  default: {} 
},
  statusHistory: [{
    stage: { type: String, enum: ['initial', 'level1', 'level2', 'level3', 'level4', 'level5', 'finalAdmin'], required: true },
    status: { type: String, enum: ['Pending', 'Allowed', 'Denied', 'Approved', 'Rejected', 'Acknowledged', 'N/A','Cancelled'], required: true },
    reason: { type: String, required: false },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    changedAt: { type: Date, default: Date.now }
  }],
  actualPunchTimes: [{
    actualTimeOut: { type: Date },
    actualTimeIn: { type: Date },
    punchId: { type: String, default: () => new mongoose.Types.ObjectId().toString() },
    recordedAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

const OD = mongoose.models.OD || mongoose.model('OD', odSchema);

export default OD;