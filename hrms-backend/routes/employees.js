import express from 'express';
const router = express.Router();
import mongoose from 'mongoose';
import XLSX from 'xlsx';
import multer from 'multer';
import Employee from '../models/Employee.js';
import Department from '../models/Department.js';
import Leave from '../models/Leave.js';
import auth from '../middleware/auth.js';
import role from '../middleware/role.js';
import Audit from '../models/Audit.js';
import { upload, uploadToGridFS, gfsReady } from '../middleware/fileupload.js';
import { getGfs, gfsReady as gridFsReady } from '../utils/gridfs.js';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import numberToWords from 'number-to-words';
import moment from 'moment';

dotenv.config();

function parseExcelDate(value) {
  if (!value) return undefined;
  if (typeof value === 'number') {
    // Excel's epoch starts at 1900-01-01, treat as UTC
    const date = new Date(Date.UTC(1970, 0, 1));
    date.setUTCSeconds(Math.round((value - 25569) * 86400));
    return date;
  }
  // Parse as UTC
  return new Date(Date.parse(value + 'Z'));
}

// Middleware to check gfs readiness
const ensureGfs = (req, res, next) => {
  if (!gfsReady()) {
    console.error('GridFS not initialized');
    return res.status(503).json({ message: 'GridFS not initialized. Please try again later.' });
  }
  next();
};

// Middleware to ensure MongoDB connection is open
const ensureDbConnection = (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    console.error('MongoDB connection is not open, state:', mongoose.connection.readyState);
    return res.status(500).json({ message: 'Database connection is not open' });
  }
  next();
};

// Middleware to check if request contains files
const checkForFiles = (req, res, next) => {
  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('multipart/form-data')) {
    upload.fields([
      { name: 'profilePicture', maxCount: 1 },
      { name: 'tenthTwelfthDocs', maxCount: 1 },
      { name: 'graduationDocs', maxCount: 1 },
      { name: 'postgraduationDocs', maxCount: 1 },
      { name: 'experienceCertificate', maxCount: 1 },
      { name: 'salarySlips', maxCount: 1 },
      { name: 'panCard', maxCount: 1 },
      { name: 'aadharCard', maxCount: 1 },
      { name: 'bankPassbook', maxCount: 1 },
      { name: 'medicalCertificate', maxCount: 1 },
      { name: 'backgroundVerification', maxCount: 1 },
    ])(req, res, async (err) => {
      if (err instanceof multer.MulterError) {
        console.error('Multer error:', err);
        return res.status(400).json({ message: `Multer error: ${err.message}` });
      }
      if (err) {
        console.error('Upload error:', err);
        return res.status(400).json({ message: `Upload error: ${err.message}` });
      }
      // Manually upload files to GridFS
      req.uploadedFiles = {};
      try {
        if (!req.files || Object.keys(req.files).length === 0) {
          return next();
        }
        for (const field of Object.keys(req.files)) {
          req.uploadedFiles[field] = [];
          for (const file of req.files[field]) {
            if (!file.buffer || !file.originalname || !file.mimetype) {
              return res.status(400).json({ message: `Invalid file data for ${field}` });
            }
            const uploadedFile = await uploadToGridFS(file, {
              originalname: file.originalname,
              mimetype: file.mimetype,
              fieldname: file.fieldname,
              employeeId: req.body.employeeId || req.params.id || 'unknown',
            });
            if (!uploadedFile || !uploadedFile._id) {
              return res.status(500).json({ message: `GridFS upload failed for ${file.originalname}` });
            }
            req.uploadedFiles[field].push({
              id: uploadedFile._id,
              filename: uploadedFile.filename,
            });
          }
        }
        next();
      } catch (uploadErr) {
        console.error('GridFS upload error:', uploadErr);
        return res.status(500).json({ message: 'File upload to GridFS failed', error: uploadErr.message });
      }
    });
  } else {
    req.uploadedFiles = {};
    next();
  }
};

const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

// Get document metadata for an employee
router.get('/:id/documents', auth, ensureGfs, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    const employee = await Employee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    const gfs = getGfs();
    if (!gfs) {
      return res.status(503).json({ message: 'GridFS not initialized' });
    }
    const documentMetadata = [];
    for (const docId of employee.documents) {
      if (!mongoose.Types.ObjectId.isValid(docId)) {
        console.warn(`Invalid document ID: ${docId}`);
        continue;
      }
      const file = await gfs.find({ _id: new mongoose.Types.ObjectId(docId) }).toArray();
      if (file[0]) {
        documentMetadata.push({
          id: file[0]._id,
          filename: file[0].filename,
          fieldname: file[0].metadata?.fieldname || 'unknown',
        });
      }
    }
    res.json(documentMetadata);
  } catch (err) {
    console.error('Error fetching document metadata:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Updated employees.js route for GET /
router.get('/', auth, role(['Admin', 'CEO']), async (req, res) => {
  try {
    const employees = await Employee.find()
      .populate('department reportingManager approvalChain.approver odApprovalFlows.approvalChain.approver');
    res.json(employees);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Get employees in the same department, excluding those assigned to overlapping leaves or on leave themselves
router.get('/department', auth, role(['HOD', 'Employee']), async (req, res) => {
  try {
    const { id, loginType } = req.user;
    const { startDate, endDate, fromDuration, fromSession, toDuration, toSession } = req.query;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid user ID format' });
    }
    const user = await Employee.findById(id).populate('department');
    if (!user?.department?._id) {
      return res.status(400).json({ message: 'User department not found' });
    }

    const query = {
      department: user.department._id,
      _id: { $ne: id }, // Exclude logged-in user
    };
    if (loginType === 'Employee') {
      query.loginType = { $nin: ['HOD', 'CEO', 'Admin'] }; // Exclude HOD, CEO, Admin for regular employees
    } else if (loginType === 'HOD') {
      query.loginType = { $nin: ['CEO', 'Admin'] }; // Exclude CEO, Admin for HODs
    }

    let excludedEmployeeIds = [];
    if (startDate && endDate) {
      const parsedStart = new Date(Date.parse(startDate + 'T00:00:00Z'));
      const parsedEnd = new Date(Date.parse(endDate + 'T23:59:59.999Z'));

      if (isNaN(parsedStart.getTime()) || isNaN(parsedEnd.getTime())) {
        return res.status(400).json({ message: 'Invalid date format' });
      }
      if (parsedEnd < parsedStart) {
        return res.status(400).json({ message: 'End date must be after start date' });
      }

      console.log('Half-day session handling:', { fromDuration, fromSession, toDuration, toSession });

      // Optimized query combining chargeGivenTo and employee leaves
      const overlappingLeaves = await Leave.find({
        $or: [
          {
            $or: [
              { chargeGivenTo: { $exists: true } },
              { employee: { $exists: true } }
            ],
            'fullDay.from': { $lte: parsedEnd },
            'fullDay.to': { $gte: parsedStart },
            $and: [
              { 'status.hod': { $in: ['Pending', 'Approved'] } },
              { 'status.ceo': { $in: ['Pending', 'Approved'] } },
              { 'status.admin': { $in: ['Pending', 'Acknowledged'] } }
            ],
            $or: [
              { 'fullDay.fromDuration': 'full' },
              { 'fullDay.fromDuration': 'half', 'fullDay.fromSession': { $in: ['forenoon', 'afternoon'] } }
            ],
            ...(parsedStart.toISOString().split('T')[0] !== parsedEnd.toISOString().split('T')[0] && {
              $or: [
                { 'fullDay.toDuration': 'full' },
                { 'fullDay.toDuration': 'half', 'fullDay.toSession': 'forenoon' }
              ]
            })
          },
          {
            $or: [
              { chargeGivenTo: { $exists: true } },
              { employee: { $exists: true } }
            ],
            'fullDay.from': { $gte: parsedStart, $lte: parsedEnd },
            'fullDay.to': { $gte: parsedStart, $lte: parsedEnd },
            'fullDay.fromDuration': 'half',
            'fullDay.fromSession': { $in: ['forenoon', 'afternoon'] },
            $and: [
              { 'status.hod': { $in: ['Pending', 'Approved'] } },
              { 'status.ceo': { $in: ['Pending', 'Approved'] } },
              { 'status.admin': { $in: ['Pending', 'Acknowledged'] } }
            ]
          }
        ]
      }).select('chargeGivenTo employee');

      excludedEmployeeIds = [
        ...overlappingLeaves
          .map((leave) => leave.chargeGivenTo?.toString())
          .filter((id) => id && mongoose.Types.ObjectId.isValid(id)),
        ...overlappingLeaves
          .map((leave) => leave.employee?.toString())
          .filter((id) => id && mongoose.Types.ObjectId.isValid(id))
      ];
      excludedEmployeeIds = [...new Set(excludedEmployeeIds)];

      if (excludedEmployeeIds.includes('6831b42e22d3b8e6c3ce0fc0')) {
        console.log('Excluding employee 6831b42e22d3b8e6c3ce0fc0 due to existing leave on June 27, 2025');
      }
    }

    if (excludedEmployeeIds.length > 0) {
      query._id = { ...query._id, $nin: excludedEmployeeIds };
    }

    const employees = await Employee.find(query)
      .select('_id name employeeId gender department')
      .populate('department', 'name');
    console.log('Fetching department employees for:', loginType, user.department._id);
    console.log('Employees found:', employees.length);
    res.json(employees);
  } catch (err) {
    console.error('Error fetching department employees:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Get all departments
router.get('/departments', auth, role(['Admin', 'CEO']), async (req, res) => {
  try {
    const departments = await Department.find({}, '_id name');
    console.log('Fetching departments:', departments.length);
    res.json(departments);
  } catch (err) {
    console.error('Error fetching departments:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Update the GET single employee route to populate approvalChain.approver
router.get('/:id', auth, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    const employee = await Employee.findById(req.params.id)
      .populate('department reportingManager')
      .populate({ path: 'approvalChain.approver', select: 'name employeeId' });
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    res.json(employee);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Add the new PUT route for updating approval chain (Admin only)
router.put('/:id/approval-chain', auth, role(['Admin']), async (req, res) => {
  try {
    const { approvalChain } = req.body;

    if (!Array.isArray(approvalChain) || approvalChain.length < 1 || approvalChain.length > 5) {
      return res.status(400).json({ message: 'Approval chain must be an array of 1 to 5 items' });
    }

    // Validate levels are sequential from 1 to n
    const levels = approvalChain.map(c => c.level).sort((a, b) => a - b);
    for (let i = 0; i < levels.length; i++) {
      if (levels[i] !== i + 1) {
        return res.status(400).json({ message: 'Levels must be sequential starting from 1' });
      }
    }

    // Validate approvers: unique, valid ObjectId, not self
    const approvers = approvalChain.map(c => c.approver.toString());
    if (new Set(approvers).size !== approvers.length) {
      return res.status(400).json({ message: 'Duplicate approvers not allowed' });
    }
    if (approvers.includes(req.params.id)) {
      return res.status(400).json({ message: 'Self-approval not allowed' });
    }

    // Ensure approvers exist
    for (const approverId of approvers) {
      if (!mongoose.Types.ObjectId.isValid(approverId)) {
        return res.status(400).json({ message: 'Invalid approver ID' });
      }
      const approver = await Employee.findById(approverId);
      if (!approver) {
        return res.status(404).json({ message: `Approver ${approverId} not found` });
      }
    }

    // Update the employee
    const employee = await Employee.findByIdAndUpdate(
      req.params.id,
      { approvalChain },
      { new: true, runValidators: true }
    )
      .populate('department reportingManager')
      .populate({ path: 'approvalChain.approver', select: 'name employeeId' });

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Audit logging
    try {
      await Audit.create({
        action: 'update_approval_chain',
        user: req.user?.id || 'unknown',
        details: `Updated approval chain for employee ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    res.json(employee);
  } catch (err) {
    console.error('Error updating approval chain:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});
// Create employee (Admin only)
router.post('/', auth, role(['Admin']), ensureGfs, ensureDbConnection, checkForFiles, async (req, res) => {
  try {
    console.log('Received POST request body:', req.body);
    console.log('Received files:', req.uploadedFiles);
    const {
      employeeId, userId, email, password, name, dateOfBirth, fatherName, motherName,
      mobileNumber, permanentAddress, currentAddress, aadharNumber, bloodGroup, gender, maritalStatus,
      spouseName, emergencyContactName, emergencyContactNumber, dateOfJoining, reportingManager,
      status, dateOfResigning, employeeType, probationPeriod, confirmationDate, referredBy, loginType,
      designation, location, department, panNumber, pfNumber, uanNumber, esiNumber, paymentType,
      bankName, bankBranch, accountNumber, ifscCode, serviceAgreement, ctc, basic, inHand
    } = req.body;

    // Validate required fields
    const requiredFields = [
      'employeeId', 'userId', 'email', 'password', 'name', 'dateOfBirth', 'fatherName',
      'motherName', 'mobileNumber', 'permanentAddress', 'currentAddress', 'aadharNumber',
      'bloodGroup', 'gender', 'maritalStatus', 'emergencyContactName', 'emergencyContactNumber',
      'dateOfJoining', 'reportingManager', 'status', 'loginType', 'designation',
      'location', 'department', 'panNumber', 'paymentType', 'ctc', 'basic', 'inHand' //CHECK THE ISSUE FOR PAN NUMBER
    ];
    for (const field of requiredFields) {
      if (!req.body[field] || req.body[field].toString().trim() === '') {
        console.log(`Validation failed: ${field} is missing`);
        return res.status(400).json({ message: `${field} is required` });
      }
    }

    if (maritalStatus === 'Married' && (!spouseName || spouseName.trim() === '')) {
      return res.status(400).json({ message: 'Spouse name is required for married employees' });
    }

    if (status === 'Resigned' && (!dateOfResigning || dateOfResigning.trim() === '')) {
      return res.status(400).json({ message: 'Date of Resigning is required for Resigned status' });
    }

    if (status === 'Working' && (!employeeType || employeeType.trim() === '')) {
      return res.status(400).json({ message: 'Employee Type is required for Working status' });
    }

    if (status === 'Working' && employeeType === 'Probation' && (!probationPeriod || !confirmationDate)) {
      return res.status(400).json({ message: 'Probation period and confirmation date are required for Probation employee type' });
    }
    
    if (status === 'Working' && employeeType === 'OJT' && (!serviceAgreement || serviceAgreement.toString().trim() === '')) {
      return res.status(400).json({ message: 'Service Agreement is required for OJT employee type' });
    }

    if (paymentType === 'Bank Transfer' && (!bankName || !bankBranch || !accountNumber || !ifscCode)) {
      return res.status(400).json({ message: 'Bank details are required for bank transfer payment type' });
    }

    if (!/^\d{12}$/.test(aadharNumber)) {
      return res.status(400).json({ message: 'Aadhar Number must be exactly 12 digits' });
    }
    if (!/^\d{10}$/.test(mobileNumber)) {
      return res.status(400).json({ message: 'Mobile Number must be exactly 10 digits' });
    }
    if (password && password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long' });
    }
    if (!/^[A-Z0-9]{10}$/.test(panNumber)) {
      return res.status(400).json({ message: 'PAN Number must be 10 alphanumeric characters' });
    }
    if (pfNumber && !/^\d{18}$/.test(pfNumber)) {
      return res.status(400).json({ message: 'PF Number must be 18 digits' });
    }
    if (uanNumber && !/^\d{12}$/.test(uanNumber)) {
      return res.status(400).json({ message: 'UAN Number must be 12 digits' });
    }
    if (esiNumber && !/^\d{12}$/.test(esiNumber)) {
      return res.status(400).json({ message: 'ESI Number must be 12 digits' });
    }

    if (!['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].includes(bloodGroup)) {
      return res.status(400).json({ message: 'Invalid blood group' });
    }
    if (!['Intern', 'Confirmed', 'Contractual', 'Probation', 'Apprentice', 'OJT'].includes(employeeType)) {
      return res.status(400).json({ message: 'Invalid employee type' });
    }
    if (isNaN(ctc) || Number(ctc) < 0) {
      return res.status(400).json({ message: 'CTC must be a valid non-negative number' });
    }
    if (isNaN(basic) || Number(basic) < 0) {
      return res.status(400).json({ message: 'Basic must be a valid non-negative number' });
    }
    if (isNaN(inHand) || Number(inHand) < 0) {
      return res.status(400).json({ message: 'In Hand must be a valid non-negative number' });
    }

    if (!mongoose.Types.ObjectId.isValid(department)) {
      return res.status(400).json({ message: 'Invalid department ID format' });
    }
    const departmentExists = await Department.findById(department);
    if (!departmentExists) return res.status(400).json({ message: 'Invalid department' });

    if (!mongoose.Types.ObjectId.isValid(reportingManager)) {
      return res.status(400).json({ message: 'Invalid reporting manager ID format' });
    }
    const reportingManagerExists = await Employee.findById(reportingManager);
    if (!reportingManagerExists) return res.status(400).json({ message: 'Invalid reporting manager' });

    const files = req.uploadedFiles || {};
    console.log('Processed files:', files);
    if (!files.profilePicture && Object.keys(files).length === 0) {
      console.warn('No files uploaded');
    }
    const documentIds = [
      files.tenthTwelfthDocs ? files.tenthTwelfthDocs[0].id : null,
      files.graduationDocs ? files.graduationDocs[0].id : null,
      files.postgraduationDocs ? files.postgraduationDocs[0].id : null,
      files.experienceCertificate ? files.experienceCertificate[0].id : null,
      files.salarySlips ? files.salarySlips[0].id : null,
      files.panCard ? files.panCard[0].id : null,
      files.aadharCard ? files.aadharCard[0].id : null,
      files.bankPassbook ? files.bankPassbook[0].id : null,
      files.medicalCertificate ? files.medicalCertificate[0].id : null,
      files.backgroundVerification ? files.backgroundVerification[0].id : null,
    ].filter(id => id !== null);

    const employee = new Employee({
      employeeId,
      userId,
      email,
      password,
      name,
      dateOfBirth: new Date(Date.parse(dateOfBirth + 'T00:00:00Z')),
      fatherName,
      motherName,
      mobileNumber,
      permanentAddress,
      currentAddress,
      aadharNumber,
      bloodGroup,
      gender,
      maritalStatus,
      spouseName,
      emergencyContactName,
      emergencyContactNumber,
      dateOfJoining: new Date(Date.parse(dateOfJoining + 'T00:00:00Z')),
      reportingManager,
      status,
      dateOfResigning: status === 'Resigned' ? new Date(Date.parse(dateOfResigning + 'T00:00:00Z')) : null,
      employeeType: status === 'Working' ? employeeType : null,
      probationPeriod: status === 'Working' && employeeType === 'Probation' ? probationPeriod : null,
      confirmationDate: status === 'Working' && employeeType === 'Probation' ? new Date(Date.parse(confirmationDate + 'T00:00:00Z')) : null,
      referredBy,
      loginType,
      designation,
      location,
      department,
      panNumber,
      pfNumber,
      uanNumber,
      esiNumber,
      profilePicture: files.profilePicture ? files.profilePicture[0].id : null,
      documents: documentIds,
      paymentType,
      bankDetails: paymentType === 'Bank Transfer' ? {
        bankName,
        bankBranch,
        accountNumber,
        ifscCode,
      } : {},
      serviceAgreement: status === 'Working' && employeeType === 'OJT' ? Number(serviceAgreement) : null,
      ctc: Number(ctc),
      basic: Number(basic),
      inHand: Number(inHand),
      locked: true,
      basicInfoLocked: true,
      positionLocked: true,
      statutoryLocked: true,
      documentsLocked: true,
      paymentLocked: true,
      paidLeaves: 12,
      unpaidLeavesTaken: 0,
    });

    const newEmployee = await employee.save();
    console.log('Employee created:', newEmployee.employeeId);

    try {
      await Audit.create({
        action: 'create_employee',
        user: req.user?.id || 'unknown',
        details: `Created employee ${employeeId}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    res.status(201).json(newEmployee);
  } catch (err) {
    console.error('Error creating employee:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Update employee (Admin or authorized Employee)
router.put('/:id', auth, ensureGfs, ensureDbConnection, checkForFiles, async (req, res) => {
  try {
    console.log('Received PUT request body:', req.body);
    console.log('Received files:', req.uploadedFiles);
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    const employee = await Employee.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });

    const isAdmin = req.user.role === 'Admin';
    const isSelf = req.user.employeeId === employee.employeeId;

    if (!isAdmin && !isSelf) {
      return res.status(403).json({ message: 'Unauthorized to update this employee' });
    }

    const updates = req.body;
    const files = req.uploadedFiles || {};

    // Log file details for debugging
    if (files.profilePicture) {
      console.log('Profile picture details:', files.profilePicture);
      if (!files.profilePicture[0]?.id) {
        console.error('Profile picture file ID is missing');
        return res.status(500).json({ message: 'Failed to process profile picture upload' });
      }
    }

    // Define fields by section
    const basicInfoFields = [
      'employeeId', 'userId', 'email', 'password', 'name', 'dateOfBirth', 'fatherName',
      'motherName', 'mobileNumber', 'permanentAddress', 'currentAddress', 'aadharNumber',
      'bloodGroup', 'gender', 'maritalStatus', 'spouseName', 'emergencyContactName', 'emergencyContactNumber',
      'dateOfJoining', 'reportingManager', 'status', 'dateOfResigning', 'employeeType', 'probationPeriod', 'confirmationDate',
      'referredBy', 'loginType', 'serviceAgreement'
    ];
    const positionFields = ['designation', 'location', 'department'];
    const statutoryFields = ['panNumber', 'pfNumber', 'uanNumber', 'esiNumber'];
    const documentFields = [
      'tenthTwelfthDocs', 'graduationDocs', 'postgraduationDocs', 'experienceCertificate',
      'salarySlips', 'panCard', 'aadharCard', 'bankPassbook', 'medicalCertificate',
      'backgroundVerification', 'profilePicture',
    ];
    const paymentFields = ['paymentType', 'bankName', 'bankBranch', 'accountNumber', 'ifscCode', 'ctc', 'basic', 'inHand'];

    // Check lock status for each section
    if (!isAdmin) {
      const unauthorizedFields = [];
      if (employee.basicInfoLocked && basicInfoFields.some(field => updates[field] || files[field])) {
        unauthorizedFields.push('Basic Information');
      }
      if (employee.positionLocked && positionFields.some(field => updates[field])) {
        unauthorizedFields.push('Employee Position');
      }
      if (employee.statutoryLocked && statutoryFields.some(field => updates[field])) {
        unauthorizedFields.push('Statutory Information');
      }
      if (employee.documentsLocked && documentFields.some(field => files[field])) {
        unauthorizedFields.push('Document Upload');
      }
      if (employee.paymentLocked && paymentFields.some(field => updates[field])) {
        unauthorizedFields.push('Payment Information');
      }
      if (unauthorizedFields.length > 0) {
        return res.status(403).json({ message: `Cannot update locked sections: ${unauthorizedFields.join(', ')}` });
      }
    }

    // Validate updates
    if (updates.department) {
      if (!mongoose.Types.ObjectId.isValid(updates.department)) {
        return res.status(400).json({ message: 'Invalid department ID format' });
      }
      const departmentExists = await Department.findById(updates.department);
      if (!departmentExists) return res.status(400).json({ message: 'Invalid department' });
    }
    if (updates.reportingManager) {
      if (!mongoose.Types.ObjectId.isValid(updates.reportingManager)) {
        return res.status(400).json({ message: 'Invalid reporting manager ID format' });
      }
      const reportingManagerExists = await Employee.findById(updates.reportingManager);
      if (!reportingManagerExists) {
        return res.status(400).json({ message: 'Invalid reporting manager' });
      }
    }
    if (updates.aadharNumber && !/^\d{12}$/.test(updates.aadharNumber)) {
      return res.status(400).json({ message: 'Aadhar Number must be exactly 12 digits' });
    }
    if (updates.bloodGroup && !['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].includes(updates.bloodGroup)) {
      return res.status(400).json({ message: 'Invalid blood group' });
    }
    if (updates.mobileNumber && !/^\d{10}$/.test(updates.mobileNumber)) {
      return res.status(400).json({ message: 'Mobile Number must be 10 digits' });
    }
    if (updates.password && updates.password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long' });
    }
    if (updates.status === 'Resigned' && !updates.dateOfResigning) {
      return res.status(400).json({ message: 'Date of Resigning is required for Resigned status' });
    }
    if (updates.status === 'Working' && !updates.employeeType) {
      return res.status(400).json({ message: 'Employee Type is required for Working status' });
    }
    if (updates.status === 'Working' && updates.employeeType === 'Probation' && (!updates.probationPeriod || !updates.confirmationDate)) {
      return res.status(400).json({ message: 'Probation period and confirmation date are required for Probation' });
    }
    if (updates.status === 'Working' && updates.employeeType === 'OJT' && (!updates.serviceAgreement || updates.serviceAgreement.toString().trim() === '')) {
      return res.status(400).json({ message: 'Service Agreement is required for OJT employee type' });
    }
    if (updates.panNumber && !/^[A-Z0-9]{10}$/.test(updates.panNumber)) {
      return res.status(400).json({ message: 'PAN Number must be 10 alphanumeric characters' });
    }
    if (updates.pfNumber && !/^\d{18}$/.test(updates.pfNumber)) {
      return res.status(400).json({ message: 'PF Number must be 18 digits' });
    }
    if (updates.uanNumber && !/^\d{12}$/.test(updates.uanNumber)) {
      return res.status(400).json({ message: 'UAN Number must be 12 digits' });
    }
    if (updates.esiNumber && !/^\d{12}$/.test(updates.esiNumber)) {
      return res.status(400).json({ message: 'ESI Number must be 12 digits' });
    }
    if (updates.dateOfBirth) updates.dateOfBirth = new Date(Date.parse(updates.dateOfBirth + 'T00:00:00Z'));
    if (updates.dateOfJoining) updates.dateOfJoining = new Date(Date.parse(updates.dateOfJoining + 'T00:00:00Z'));
    if (updates.dateOfResigning) updates.dateOfResigning = new Date(Date.parse(updates.dateOfResigning + 'T00:00:00Z'));
    if (updates.confirmationDate) updates.confirmationDate = new Date(Date.parse(updates.confirmationDate + 'T00:00:00Z'));
    if (updates.paymentType === 'Bank Transfer' && (!updates.bankName || !updates.bankBranch || !updates.accountNumber || !updates.ifscCode)) {
      return res.status(400).json({ message: 'Bank details are required for bank transfer payment type' });
    }
    if (updates.ctc && (isNaN(updates.ctc) || Number(updates.ctc) < 0)) {
      return res.status(400).json({ message: 'CTC must be a valid non-negative number' });
    }
    if (updates.basic && (isNaN(updates.basic) || Number(updates.basic) < 0)) {
      return res.status(400).json({ message: 'Basic must be a valid non-negative number' });
    }
    if (updates.inHand && (isNaN(updates.inHand) || Number(updates.inHand) < 0)) {
      return res.status(400).json({ message: 'In Hand must be a valid non-negative number' });
    }

    // Handle file uploads
    if (files.profilePicture) {
      console.log('Processing profile picture upload:', files.profilePicture);
      if (employee.profilePicture) {
        console.log('Deleting old profile picture:', employee.profilePicture);
        try {
          if (mongoose.Types.ObjectId.isValid(employee.profilePicture)) {
            await getGfs().delete(new mongoose.Types.ObjectId(employee.profilePicture));
          } else {
            console.warn(`Invalid profile picture ID: ${employee.profilePicture}`);
          }
        } catch (err) {
          console.warn(`Failed to delete old profile picture: ${err.message}`);
        }
      }
      if (files.profilePicture[0]?.id) {
        employee.profilePicture = files.profilePicture[0].id;
      } else {
        console.error('Profile picture file ID is missing:', files.profilePicture);
        return res.status(500).json({ message: 'Failed to process profile picture upload' });
      }
    }

    const docFields = [
      'tenthTwelfthDocs', 'graduationDocs', 'postgraduationDocs', 'experienceCertificate',
      'salarySlips', 'panCard', 'aadharCard', 'bankPassbook', 'medicalCertificate',
      'backgroundVerification',
    ];
    const newDocumentIds = docFields
      .map(field => {
        if (files[field] && files[field][0]?.id) {
          return files[field][0].id;
        }
        return null;
      })
      .filter(id => id !== null);
    if (newDocumentIds.length > 0) {
      console.log('Processing new document uploads:', newDocumentIds);
      if (employee.documents.length > 0) {
        for (const docId of employee.documents) {
          console.log('Deleting old document:', docId);
          try {
            if (mongoose.Types.ObjectId.isValid(docId)) {
              await getGfs().delete(new mongoose.Types.ObjectId(docId));
            } else {
              console.warn(`Invalid document ID: ${docId}`);
            }
          } catch (err) {
            console.warn(`Failed to delete old document ${docId}: ${err.message}`);
          }
        }
      }
      employee.documents = newDocumentIds;
    }

    // Apply updates
    Object.assign(employee, updates);
    if (updates.paymentType) {
      employee.bankDetails = updates.paymentType === 'Bank Transfer' ? {
        bankName: updates.bankName,
        bankBranch: updates.bankBranch,
        accountNumber: updates.accountNumber,
        ifscCode: updates.ifscCode,
      } : {};
    }
    if (updates.status === 'Working' && updates.employeeType === 'OJT') {
      employee.serviceAgreement = Number(updates.serviceAgreement);
    } else {
      employee.serviceAgreement = null;
    }
    if (updates.ctc) employee.ctc = Number(updates.ctc);
    if (updates.basic) employee.basic = Number(updates.basic);
    if (updates.inHand) employee.inHand = Number(updates.inHand);

    const updatedEmployee = await employee.save();
    const populatedEmployee = await Employee.findById(employee._id).populate('department reportingManager');
    console.log('Employee updated successfully:', updatedEmployee.employeeId);

    try {
      await Audit.create({
        type: 'update_employee',
        action: 'update',
        user: req.user?.id || 'unknown',
        dept: 'HR',
        details: `Updated employee ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    res.json(populatedEmployee);
  } catch (err) {
    console.error('Error updating employee:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.get('/shift-allocations', auth, role(['Admin', 'HOD']), async (req, res) => {
  console.log('Received request for /shift-allocations with query:', req.query); // Log the incoming request
  try {
    const filter = {};
    if (req.query.departmentId) {
      if (!mongoose.Types.ObjectId.isValid(req.query.departmentId)) {
        console.log('Invalid department ID:', req.query.departmentId);
        return res.status(400).json({ message: 'Invalid department ID format' });
      }
      filter.department = req.query.departmentId;
      console.log('Applying department filter:', filter.department);
    } else {
      console.log('No departmentId provided, fetching all allocations');
    }

    const employees = await Employee.find(filter).select('employeeId name shift shiftEffectiveFrom shiftValidUpto');
    console.log('Fetched employees count:', employees.length);
    res.json(employees);
  } catch (err) {
    console.error('Error fetching shift allocations:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

//error yha se aa rha hai:
router.patch('/:id/shift', auth, role(['HOD', 'Admin']), async (req, res) => {
  try {
    const { shift, effectiveFrom, validUpto } = req.body;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    if (!['General (09:00-17:30)', 'Shift A (06:00-14:30)', 'Shift B (14:00-22:30)','Shift C (22:00-06:30)'].includes(shift)) {
      return res.status(400).json({ message: 'Invalid shift type' });
    }

    const employee = await Employee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Authorization check for HOD
    if (req.user.role === 'HOD') {
      const hod = await Employee.findById(req.user.id).populate('department');
      if (!hod?.department?._id) {
        return res.status(400).json({ message: 'HOD department not found' });
      }
      // Check if employee.department exists before calling toString()
      if (!employee.department) {
        return res.status(400).json({ message: 'Employee department not assigned' });
      }
      if (employee.department.toString() !== hod.department._id.toString()) {
        return res.status(403).json({ message: 'Not authorized to update shift for employees outside your department' });
      }
      if (employee.loginType !== 'Employee') {
        return res.status(403).json({ message: 'HOD can only update shifts for regular employees' });
      }
    }

    // Validate dates
    const effectiveDate = effectiveFrom ? new Date(effectiveFrom) : new Date();
    if (isNaN(effectiveDate.getTime())) {
      return res.status(400).json({ message: 'Invalid effectiveFrom date format' });
    }
    const validDate = validUpto ? new Date(validUpto) : null;
    if (validUpto && (isNaN(validDate.getTime()) || validDate <= effectiveDate)) {
      return res.status(400).json({ message: 'validUpto must be a future date after effectiveFrom' });
    }

    // Update shift and dates
    employee.shift = shift;
    employee.shiftEffectiveFrom = effectiveDate;
    employee.shiftValidUpto = validDate;
    const updatedEmployee = await employee.save();
    const populatedEmployee = await Employee.findById(employee._id).populate('department reportingManager');
    console.log(`Shift updated for employee ${employee.employeeId} to ${shift} from ${effectiveDate} to ${validDate || 'ongoing'}`);

    try {
      await Audit.create({
        action: 'update_shift',
        user: req.user.id || 'unknown',
        details: `Shift updated for employee ${employee.employeeId} to ${shift} from ${effectiveDate} to ${validDate || 'ongoing'}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging for shift update failed:', auditErr.message);
    }

    res.json(populatedEmployee);
  } catch (err) {
    console.error('Error updating employee shift:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// New GET route to fetch shift information
router.get('/:id/shift', auth, role(['HOD', 'Admin', 'Employee']), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }

   const employee = await Employee.findById(req.params.id).select('shift shiftEffectiveFrom shiftValidUpto department');

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }


  if (req.user.role === 'HOD') {
  const hod = await Employee.findById(req.user.id).populate('department');
  
  console.log('HOD dept:', hod?.department?._id?.toString());
  console.log('EMP dept:', employee.department?.toString());
  if (!hod) {
    return res.status(403).json({ message: 'HOD not found' });
  }

  if (!hod.department || !hod.department._id) {
    return res.status(400).json({ message: 'HOD department not found' });
  }

  if (!employee.department || employee.department.toString() !== hod.department._id.toString()) {
    return res.status(403).json({ message: 'Not authorized to view shift for this employee' });
  }
}
 else if (req.user.role === 'Employee' && req.user.id !== req.params.id) {
      return res.status(403).json({ message: 'Not authorized to view another employee\'s shift' });
    }

    res.json({
      shift: employee.shift,
      effectiveFrom: employee.shiftEffectiveFrom,
      validUpto: employee.shiftValidUpto
    });
  } catch (err) {
    console.error('Error fetching employee shift:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});



// Ensure this comes after /shift-allocations
router.get('/:id/shift', auth, role(['HOD', 'Admin', 'Employee']), async (req, res) => {
  // ... existing code ...
});


// Delete employee (Admin only)
router.delete('/:id', auth, role(['Admin']), ensureGfs, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    const employee = await Employee.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });

    if (employee.profilePicture) {
      console.log('Deleting profile picture:', employee.profilePicture);
      try {
        if (mongoose.Types.ObjectId.isValid(employee.profilePicture)) {
          await getGfs().delete(new mongoose.Types.ObjectId(employee.profilePicture));
        } else {
          console.warn(`Invalid profile picture ID: ${employee.profilePicture}`);
        }
      } catch (err) {
        console.warn(`Failed to delete profile picture: ${err.message}`);
      }
    }
    if (employee.documents && employee.documents.length > 0) {
      await Promise.all(
        employee.documents.map(docId => {
          console.log('Deleting document:', docId);
          try {
            if (mongoose.Types.ObjectId.isValid(docId)) {
              return getGfs().delete(new mongoose.Types.ObjectId(docId));
            } else {
              console.warn(`Invalid document ID: ${docId}`);
              return null;
            }
          } catch (err) {
            console.warn(`Failed to delete document ${docId}: ${err.message}`);
            return null;
          }
        })
      );
    }

    await Employee.findByIdAndDelete(req.params.id);
    console.log('Employee deleted:', req.params.id);

    try {
      await Audit.create({
        type: 'delete_employee',
        action: 'delete',
        user: req.user.id || 'unknown',
        dept: 'HR',
        details: `Deleted employee ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('Audit deletion failed:', auditErr.message);
    }

    res.status(200).json({ message: 'Employee deleted successfully' });
  } catch (err) {
    console.error('Error deleting employee:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Get file by ID (e.g., profile picture or document)
router.get('/files/:fileId', auth, ensureGfs, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.fileId)) {
      return res.status(400).json({ message: 'Invalid file ID format' });
    }
    const gfs = getGfs();
    const fileId = new mongoose.Types.ObjectId(req.params.fileId);

    const files = await gfs.find({ _id: fileId }).toArray();
    if (!files || files.length === 0) {
      return res.status(404).json({ message: 'File not found' });
    }

    console.log('Streaming file:', fileId);
    res.set('Content-Type', files[0].contentType);
    const downloadStream = gfs.openDownloadStream(fileId);
    downloadStream.on('error', (err) => {
      console.error('Download stream error:', err);
      res.status(500).json({ message: 'Error streaming file' });
    });
    downloadStream.pipe(res);
  } catch (err) {
    console.error('Error fetching file:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Lock/Unlock employee (Admin only)
router.patch('/:id/lock', auth, role(['Admin']), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    const employee = await Employee.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });

    employee.locked = !employee.locked;
    const updatedEmployee = await employee.save();
    const populatedEmployee = await Employee.findById(employee._id).populate('department reportingManager');
    console.log(`Employee ${employee.employeeId} lock toggled to: ${employee.locked}`);

    try {
      await Audit.create({
        action: 'lock_unlock_employee',
        user: req.user?.id || 'unknown',
        details: `Toggled lock for employee ${employee.employeeId} to ${employee.locked}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    res.json(populatedEmployee);
  } catch (err) {
    console.error('Error locking/unlocking employee:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Toggle section-specific locks (Admin only)
router.patch('/:id/lock-section', auth, role(['Admin']), async (req, res) => {
  try {
    const { section } = req.body;
    const validSections = ['basicInfo', 'position', 'statutory', 'documents', 'payment'];
    if (!validSections.includes(section)) {
      return res.status(400).json({ message: 'Invalid section' });
    }

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    const employee = await Employee.findById(req.params.id);
    if (!employee) return res.status(404).json({ message: 'Employee not found' });

    const lockField = `${section}Locked`;
    employee[lockField] = !employee[lockField];
    const updatedEmployee = await employee.save();
    const populatedEmployee = await Employee.findById(employee._id).populate('department reportingManager');
    console.log(`Section ${section} lock toggled for employee ${employee.employeeId} to: ${employee[lockField]}`);

    try {
      await Audit.create({
        action: 'lock_unlock_section',
        user: req.user?.id || 'unknown',
        details: `Toggled ${section} lock for employee ${employee.employeeId} to ${employee[lockField]}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    res.json(populatedEmployee);
  } catch (err) {
    console.error('Error toggling section lock:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.post('/upload-excel', auth, role(['Admin']), excelUpload.single('excel'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer', cellDates: true });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json(sheet);

    if (!jsonData || jsonData.length === 0) {
      return res.status(400).json({ message: 'Excel file is empty' });
    }

    const requiredFields = ['employeeId', 'userId', 'email', 'password', 'name', 'gender', 'designation', 'department'];
    const validGenders = ['Male', 'Female', 'Other'];
    const validLoginTypes = ['Employee', 'HOD', 'Admin', 'CEO'];
    const validEmployeeTypes = ['Intern', 'Confirmed', 'Contractual', 'Probation', 'Apprentice', 'OJT', 'Notice Period'];

    const departments = await Department.find({}, '_id name');
    const departmentMap = new Map(departments.map(d => [d.name.toLowerCase(), d._id]));

    const success = [];
    const errors = [];

    for (const [index, row] of jsonData.entries()) {
      try {
        // Validate required fields
        for (const field of requiredFields) {
          if (!row[field] || String(row[field]).trim() === '') {
            throw new Error(`Missing required field: ${field}`);
          }
        }

        // Validate unique fields
        const existingEmployee = await Employee.findOne({
          $or: [{ employeeId: row.employeeId }, { userId: row.userId }, { email: row.email }],
        });
        if (existingEmployee) {
          throw new Error('Employee ID, User ID, or Email already exists');
        }

        // Validate email
        if (!/^\S+@\S+\.\S+$/.test(row.email)) {
          throw new Error('Invalid email format');
        }

        // Validate password
        if (String(row.password).length < 6) {
          throw new Error('Password must be at least 6 characters');
        }

        // Validate gender
        if (!validGenders.includes(row.gender)) {
          throw new Error(`Invalid gender: ${row.gender}. Must be one of ${validGenders.join(', ')}`);
        }

        // Convert department name to ID
        const departmentName = String(row.department).trim().toLowerCase();
        const departmentId = departmentMap.get(departmentName);
        if (!departmentId) {
          throw new Error(`Invalid department: ${row.department}`);
        }

        const employee = new Employee({
          employeeId: row.employeeId,
          userId: row.userId,
          email: row.email,
          password: row.password,
          name: row.name,
          gender: row.gender,
          designation: row.designation,
          department: departmentId,
          status: 'Working', // Default value
          employeeType: validEmployeeTypes.includes(row.employeeType) ? row.employeeType : 'Intern', // Default to Intern to avoid probation fields
          loginType: validLoginTypes.includes(row.loginType) ? row.loginType : 'Employee', // Default to Employee if invalid
          locked: true,
          basicInfoLocked: true,
          positionLocked: true,
          statutoryLocked: true,
          documentsLocked: true,
          paymentLocked: true,
          paidLeaves: 12,
          unpaidLeavesTaken: 0,
        });

        const newEmployee = await employee.save();
        success.push(newEmployee);

        await Audit.create({
          action: 'create_employee_excel',
          user: req.user?.id || 'unknown',
          details: `Created employee ${row.employeeId} via Excel upload`,
        });
      } catch (err) {
        errors.push({ row: index + 2, error: err.message, data: row });
      }
    }

    res.status(200).json({
      success: success.map(emp => ({
        employeeId: emp.employeeId,
        name: emp.name,
      })),
      errors: errors.map(err => ({
        row: err.row,
        error: err.error,
        data: err.data,
      })),
    });
  } catch (err) {
    console.error('Error processing Excel upload:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.get('/:id/emergency-leave-permission-existing', auth, role(['Admin', 'HOD', 'CEO']), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    const employee = await Employee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    res.json({ canApplyEmergencyLeave: employee.canApplyEmergencyLeave });
  } catch (err) {
    console.error('Error fetching employee data:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Toggle Emergency Leave Permission (HOD for subordinates, CEO for HODs)
router.patch('/:id/emergency-leave-permission', auth, role(['Admin', 'HOD', 'CEO']), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    const employee = await Employee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    if (!mongoose.Types.ObjectId.isValid(req.user.id)) {
      return res.status(400).json({ message: 'Invalid user ID format' });
    }
    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Authorization checks
    if (req.user.role === 'HOD') {
      // HOD can only toggle for non-HOD employees in their department
      if (employee.loginType !== 'Employee' || employee.department.toString() !== user.department.toString()) {
        return res.status(403).json({ message: 'Not authorized to toggle Emergency Leave permission for this employee' });
      }
    } else if (req.user.role === 'CEO') {
      // CEO can only toggle for HODs
      if (employee.loginType !== 'HOD') {
        return res.status(400).json({ message: 'CEO can only toggle Emergency Leave permission for HODs' });
      }
    }

    // Toggle the canApplyEmergencyLeave field
    employee.canApplyEmergencyLeave = !employee.canApplyEmergencyLeave;
    // Update lastEmergencyLeaveToggle if toggling to true
    if (employee.canApplyEmergencyLeave) {
      employee.lastEmergencyLeaveToggle = new Date();
    } else {
      employee.lastEmergencyLeaveToggle = null;
    }
    const updatedEmployee = await employee.save();
    const populatedEmployee = await Employee.findById(updatedEmployee._id).populate('department reportingManager');

    console.log(`Emergency Leave permission for employee ${employee.employeeId} toggled to: ${updatedEmployee.canApplyEmergencyLeave}`);

    // Audit logging
    try {
      await Audit.create({
        action: 'toggle_emergency_leave_permission',
        user: req.user.id || 'unknown',
        details: `Toggled Emergency Leave permission for employee ${employee.employeeId} to ${employee.canApplyEmergencyLeave}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    res.json(populatedEmployee);
  } catch (err) {
    console.error('Error toggling Emergency Leave permission:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Immediately disable Emergency Leave permission after usage (user-triggered)
router.patch('/:id/emergency-leave-disable', auth, async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }

    // Only allow users to disable their own permission
    if (req.user.id !== id && req.user.role !== 'Admin') {
      return res.status(403).json({ message: 'You are not authorized to disable this permission' });
    }

    const employee = await Employee.findByIdAndUpdate(
      id,
      {
        canApplyEmergencyLeave: false,
        lastEmergencyLeaveToggle: null,
      },
      { new: true }
    ).populate('department reportingManager');

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Optional Audit Logging
    try {
      await Audit.create({
        action: 'auto_disable_emergency_leave',
        user: req.user.id,
        details: `Auto-disabled Emergency Leave permission for employee ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    res.json({ canApplyEmergencyLeave: false });
  } catch (err) {
    console.error('Error disabling Emergency Leave permission:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


// Generate letter for an employee (Admin only)
router.post('/generate-letter', auth, role(['Admin']), async (req, res) => {
  try {
    const { employeeId, letterType } = req.body;

    // Validate inputs
    if (!employeeId || !letterType) {
      return res.status(400).json({ message: 'Employee ID and letter type are required' });
    }
    if (!['appointment', 'confidentiality', 'training', 'service'].includes(letterType)) {
      return res.status(400).json({ message: 'Invalid letter type' });
    }

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    // Fetch employee
    const employee = await Employee.findById(employeeId).populate('department reportingManager');
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Map letter type to template file
    const templateMap = {
      appointment: 'Appointment Letter.docx',
      confidentiality: 'Confidentiality Agreement.docx',
      training: 'Training Agreement.docx',
      service: 'Service Agreement.docx',
    };
    const templatePath = path.join(process.cwd(), 'templates', templateMap[letterType]);
    
    // Check if template exists
    if (!fs.existsSync(templatePath)) {
      return res.status(500).json({ message: `Template file ${templateMap[letterType]} not found` });
    }

    // Prepare data for template
    const data = {
      name: employee.name || '',
      permanentAddress: employee.permanentAddress || '',
      mobileNumber: employee.mobileNumber || '',
      email: employee.email || '',
      designation: employee.designation || '',
      dateOfJoining: employee.dateOfJoining ? moment.utc(employee.dateOfJoining).format('DD MMMM YYYY') : '',
      fatherName: employee.fatherName || '',
      aadharNumber: employee.aadharNumber || '',
      serviceAgreement: employee.serviceAgreement ? employee.serviceAgreement : '',
      gender: employee.gender || '',
    };

    // Appointment Letter specific fields
    if (letterType === 'appointment') {
      data.prefix = employee.gender === 'Male' ? 'Mr.' : employee.gender === 'Female' ? 'Ms.' : '';
      data.ctcInLakhs = employee.ctc ? (employee.ctc / 100000) : 0;
      data.ctcInWords = employee.ctc ? numberToWords.toWords(Math.floor(employee.ctc / 100000)) : '';
      data.probationPeriod = employee.employeeType === 'Probation' && employee.probationPeriod ? employee.probationPeriod : 0;
    }

    // Training Agreement specific fields
    if (letterType === 'training') {
      data.parentPrefix = employee.gender === 'Male' ? 'S/o' : 'D/o';
    }

    // Load template
    const content = fs.readFileSync(templatePath, 'binary');
    const zip = new PizZip(content);
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
    });

    // Render document with data
    try {
      doc.render(data);
    } catch (error) {
      console.error('Error rendering document:', error);
      return res.status(500).json({ message: 'Error rendering document', error: error.message });
    }

    // Generate buffer
    const buf = doc.getZip().generate({ type: 'nodebuffer' });

    // Set headers for download
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename=${letterType}_${employee.employeeId}.docx`);

    // Audit logging
    try {
      await Audit.create({
        action: 'generate_letter',
        user: req.user?.id || 'unknown',
        details: `Generated ${letterType} letter for employee ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    // Send buffer
    res.send(buf);
  } catch (err) {
    console.error('Error generating letter:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.get('/by-department/:departmentId', auth, role(['HOD', 'Admin', 'CEO']), async (req, res) => {
  try {
    const { departmentId } = req.params;
    const { id, loginType } = req.user;

    // Validate departmentId
    if (!mongoose.Types.ObjectId.isValid(departmentId)) {
      return res.status(400).json({ message: 'Invalid department ID format' });
    }

    // Fetch the authenticated user
    const user = await Employee.findById(id).populate('department');
    if (!user?.department?._id) {
      return res.status(400).json({ message: 'User department not found' });
    }

    // Authorization check for HOD
    if (loginType === 'HOD' && user.department._id.toString() !== departmentId) {
      console.log(`Access denied: HOD ${user.employeeId} attempted to access department ${departmentId}`);
      return res.status(403).json({ message: 'Not authorized to access employees from this department' });
    }

    // Verify department exists
    const departmentExists = await Department.findById(departmentId);
    if (!departmentExists) {
      return res.status(404).json({ message: 'Department not found' });
    }

    // Fetch employees in the specified department
    const employees = await Employee.find({ 
      department: departmentId,
      loginType: { $nin: ['CEO', 'Admin'] } // Exclude CEO and Admin
    }).select('name employeeId');

    console.log(`Fetched ${employees.length} employees for department ${departmentId} by ${loginType} user ${user.employeeId}`);
    res.json(employees);
  } catch (err) {
    console.error('Error fetching employees by department:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


router.patch('/:id/od-flows', auth, role(['Admin']), async (req, res) => {
  try {
    const { id } = req.params;
    const { odApprovalFlows } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }

    if (!Array.isArray(odApprovalFlows)) {
      return res.status(400).json({ message: 'odApprovalFlows must be an array' });
    }

    // Validate odApprovalFlows
    const validOdTypes = ['hour', 'single', 'multiple', 'gatepass'];
    const validSubtypes = ['local', 'outstation'];
    for (const flow of odApprovalFlows) {
      if (!validOdTypes.includes(flow.odType)) {
        return res.status(400).json({ message: `Invalid odType: ${flow.odType}` });
      }
      if (['hour', 'gatepass'].includes(flow.odType) && flow.subtype) {
        return res.status(400).json({ message: `${flow.odType} should not have a subtype` });
      }
      if (!['hour', 'gatepass'].includes(flow.odType) && !validSubtypes.includes(flow.subtype)) {
        return res.status(400).json({ message: `Invalid subtype for ${flow.odType}: ${flow.subtype}` });
      }
      if (!Array.isArray(flow.approvalChain)) {
        return res.status(400).json({ message: `approvalChain must be an array for ${flow.odType}` });
      }
      const levels = flow.approvalChain.map(c => c.level);
      if (new Set(levels).size !== levels.length) {
        return res.status(400).json({ message: `Duplicate levels in approval chain for ${flow.odType} ${flow.subtype || ''}` });
      }
      if (levels.some(l => l < 1 || l > 5)) {
        return res.status(400).json({ message: `Levels must be between 1 and 5 for ${flow.odType} ${flow.subtype || ''}` });
      }
      for (const chain of flow.approvalChain) {
        if (!mongoose.Types.ObjectId.isValid(chain.approver)) {
          return res.status(400).json({ message: `Invalid approver ID in ${flow.odType} ${flow.subtype || ''}` });
        }
      }
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Prevent self-approval
    for (const flow of odApprovalFlows) {
      if (flow.approvalChain.some(c => c.approver.toString() === id)) {
        return res.status(400).json({ message: `Self-approval not allowed in ${flow.odType} ${flow.subtype || ''} flow` });
      }
    }

    employee.odApprovalFlows = odApprovalFlows;
    const updatedEmployee = await employee.save();

    // Audit logging
    try {
      await Audit.create({
        action: 'update_od_flows',
        user: req.user.id,
        details: `Updated OD approval flows for employee ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    res.json(updatedEmployee);
  } catch (err) {
    console.error('Error updating OD flows:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

export default router;