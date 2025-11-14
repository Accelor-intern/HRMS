// Create new model: models/CompensatoryClaim.js
import mongoose from 'mongoose';

const compensatoryClaimSchema = new mongoose.Schema({
  employeeId: { type: String, required: true },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  name: { type: String, required: true },
  department: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true }],
  date: { type: Date, required: true },
  hours: { type: Number, enum: [5, 8], required: true },
  projectName: { type: String, required: true },
  description: { type: String, required: true },

  // NEW – keep the entry that will be added to the employee
  compEntry:   { type: mongoose.Schema.Types.ObjectId, ref: 'Employee.compensatoryAvailable' },

  status: {
    hod: { type: String, enum: ['Pending', 'Approved', 'Rejected', 'Submitted'], default: 'Pending' },
    ceo: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
    admin: { type: String, enum: ['Pending', 'Acknowledged'], default: 'Pending' },
  },
  remarks: { type: String },
}, { timestamps: true });

export default mongoose.model('CompensatoryClaim', compensatoryClaimSchema);