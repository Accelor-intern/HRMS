import express from 'express';
const router = express.Router();
import mongoose from 'mongoose';
import XLSX from 'xlsx';
import multer from 'multer';
import Employee from '../models/Employee.js';
import Department from '../models/Department.js';
import Leave from '../models/Leave.js';
import Notification from '../models/Notification.js';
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
import PasswordChangeCount from '../models/PasswordChangeCount.js';
import { sendPushNotification } from '../utils/fcmHelper.js';
import Attendance from '../models/Attendance.js';
import { filterResignedEmployees, getSearchTerm } from '../utils/employeeQueryHelper.js';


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

router.get('/managers', auth, role(['Admin', 'CEO', 'HOD']), async (req, res) => {
  try {
    const managers = await Employee.find({ 
      isManager: true,
      status: 'Working'
    })
    .select('employeeId name designation department')
    .populate('department', 'name')
    .sort({ name: 1 })
    .lean();

    console.log(`✅ Fetched ${managers.length} managers`);
    res.json(managers);
  } catch (err) {
    console.error('❌ Error fetching managers:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// PATCH: Toggle manager status
router.patch('/:id/manager-status', auth, role(['Admin']), async (req, res) => {
  try {
    const { id } = req.params;
    const { isManager } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    employee.isManager = isManager;
    await employee.save();

    try {
      await Audit.create({
        action: 'toggle_manager_status',
        user: req.user.id,
        details: `${isManager ? 'Granted' : 'Revoked'} manager status for ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('⚠️ Audit logging failed:', auditErr.message);
    }

    console.log(`✅ Manager status for ${employee.employeeId} set to: ${isManager}`);
    
    res.json({
      message: 'Manager status updated successfully',
      employeeId: employee.employeeId,
      name: employee.name,
      isManager: employee.isManager
    });
  } catch (err) {
    console.error('❌ Error updating manager status:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// PATCH: Assign manager to employee
router.patch('/:id/assign-manager', auth, role(['Admin', 'HOD']), async (req, res) => {
  try {
    const { id } = req.params;
    const { managerId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    if (managerId) {
      const manager = await Employee.findOne({ 
        employeeId: managerId,
        isManager: true 
      });
      
      if (!manager) {
        return res.status(400).json({ 
          message: 'Invalid manager ID or employee is not a manager' 
        });
      }

      if (employee.employeeId === managerId) {
        return res.status(400).json({ message: 'Cannot assign employee as their own manager' });
      }

      employee.managerId = managerId;
    } else {
      employee.managerId = null;
    }

    await employee.save();

    try {
      await Audit.create({
        action: 'assign_manager',
        user: req.user.id,
        details: `Assigned manager ${managerId || 'none'} to employee ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('⚠️ Audit logging failed:', auditErr.message);
    }

    console.log(`✅ Manager ${managerId || 'none'} assigned to ${employee.employeeId}`);
    
    res.json({
      message: 'Manager assigned successfully',
      employeeId: employee.employeeId,
      name: employee.name,
      managerId: employee.managerId
    });
  } catch (err) {
    console.error('❌ Error assigning manager:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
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

    console.log('');
    console.log('📄 Fetching documents for employee:', employee.employeeId);
    console.log('   Document IDs in array:', employee.documents?.length || 0);

    // ✅ STEP 1: Fetch ALL documents from GridFS
    const allDocuments = [];
    
    for (const docId of employee.documents || []) {
      if (!mongoose.Types.ObjectId.isValid(docId)) {
        console.warn(`   ⚠️ Invalid document ID: ${docId}`);
        continue;
      }
      
      try {
        const files = await gfs.find({ _id: new mongoose.Types.ObjectId(docId) }).toArray();
        if (files[0]) {
          allDocuments.push({
            id: files[0]._id,
            filename: files[0].filename,
            fieldname: files[0].metadata?.fieldname || 'unknown',
            uploadDate: files[0].uploadDate,
            employeeId: files[0].metadata?.employeeId
          });
        }
      } catch (err) {
        console.warn(`   ⚠️ Could not fetch document ${docId}:`, err.message);
      }
    }

    console.log(`   📊 Total documents found in GridFS: ${allDocuments.length}`);

    // ✅ STEP 2: Group by fieldname and keep ONLY the LATEST
    const documentsByFieldname = new Map();
    
    for (const doc of allDocuments) {
      const fieldname = doc.fieldname;
      
      if (!documentsByFieldname.has(fieldname)) {
        documentsByFieldname.set(fieldname, doc);
      } else {
        // Compare upload dates - keep the newer one
        const existing = documentsByFieldname.get(fieldname);
        if (doc.uploadDate > existing.uploadDate) {
          console.log(`   🔄 Replacing ${fieldname}: older (${existing.uploadDate}) with newer (${doc.uploadDate})`);
          documentsByFieldname.set(fieldname, doc);
        }
      }
    }

    // ✅ STEP 3: Convert to array
    const latestDocuments = Array.from(documentsByFieldname.values()).map(doc => ({
      id: doc.id,
      filename: doc.filename,
      fieldname: doc.fieldname
    }));

    console.log(`   ✅ Returning ${latestDocuments.length} unique documents (latest only)`);
    console.log('');

    res.json(latestDocuments);
  } catch (err) {
    console.error('Error fetching document metadata:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


// GET: Fetch all managers (employees with isManager = true)
router.get('/managers-list', auth, role(['Admin', 'CEO', 'HOD']), async (req, res) => {
  try {
    const { departmentId, search, excludeEmployeeId } = req.query;
    
    let query = { 
      isManager: true,
      status: 'Working'
    };
    
    // Optional: Filter by department
    if (departmentId && mongoose.Types.ObjectId.isValid(departmentId)) {
      query.department = departmentId;
    }
    
    // Optional: Search by name or employeeId
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { employeeId: { $regex: search, $options: 'i' } }
      ];
    }
    
    // Optional: Exclude a specific employee (to prevent self-assignment)
    if (excludeEmployeeId && mongoose.Types.ObjectId.isValid(excludeEmployeeId)) {
      query._id = { $ne: excludeEmployeeId };
    }
    
    const managers = await Employee.find(query)
      .select('_id employeeId name designation department loginType')
      .populate('department', 'name')
      .sort({ name: 1 })
      .lean();
    
    // Format department properly (handle array)
    const formattedManagers = managers.map(mgr => ({
      ...mgr,
      department: Array.isArray(mgr.department) && mgr.department.length > 0
        ? mgr.department[0]
        : mgr.department
    }));
    
    console.log(`✅ Fetched ${formattedManagers.length} managers`);
    res.json(formattedManagers);
  } catch (err) {
    console.error('❌ Error fetching managers:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Update the GET employees managed by logged-in user (for Managers) route
router.get('/my-team', auth, role(['Employee', 'HOD', 'Admin', 'CEO']), async (req, res) => {
  try {
    const { id, loginType } = req.user;

    // Fetch the logged-in user to get their employeeId
    const currentUser = await Employee.findById(id).select('employeeId managerId department').lean();
    if (!currentUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    let query = {};
    
    // Special handling for dual-role CEOs (10001, 23005) who should also act as managers
    const dualRoleCEOs = ['10001', '23005'];
    
    if (loginType === 'Employee') {
      // Check if this employee is a manager (has managerId field populated)
      const managerialIds = ['24004', '10001', '23005', '25012', '24024', '17001','23001','23008','24001','25018','26022'];
      
      if (!managerialIds.includes(currentUser.employeeId)) {
        return res.status(403).json({ 
          message: 'Access denied: You do not have managerial privileges' 
        });
      }

      // Find employees where managerId matches current user's employeeId
      query.managerId = currentUser.employeeId;
    } 
    else if (loginType === 'HOD') {
      const userDepts = Array.isArray(currentUser.department) 
        ? currentUser.department 
        : [currentUser.department];
      query.department = { $in: userDepts };
    }
    else if (loginType === 'CEO') {
      // For regular CEOs: no filter (can see all)
      // But for our special dual-role CEOs (10001, 23005), we want them to see only their direct reports
      if (dualRoleCEOs.includes(currentUser.employeeId)) {
        query.managerId = currentUser.employeeId;
      }
      // Other CEOs can see all (no filter needed)
    }
    // Admin can see all (no filter)

    query = filterResignedEmployees(query, { includeResigned: false });

    // ✅ FIXED: Properly populate department array
    const employees = await Employee.find(query)
      .populate('department', '_id name')  // Populate department array
      .select('_id employeeId name designation department shift canApplyEmergencyLeave loginType managerId')
      .lean();

    console.log(`✅ Manager/CEO ${currentUser.employeeId} fetched ${employees.length} team members`);
    
    // ✅ CRITICAL FIX: Handle department as array and return first element as object
    const formattedEmployees = employees.map(emp => {
      let departmentObj = null;
      
      if (emp.department) {
        if (Array.isArray(emp.department) && emp.department.length > 0) {
          // Department is array - take first element
          const firstDept = emp.department[0];
          departmentObj = {
            _id: firstDept._id ? firstDept._id.toString() : null,
            name: firstDept.name || 'Unknown'
          };
        } else if (emp.department._id) {
          // Department is single object (already populated)
          departmentObj = {
            _id: emp.department._id.toString(),
            name: emp.department.name || 'Unknown'
          };
        }
      }

      return {
        ...emp,
        department: departmentObj
      };
    });

    console.log('✅ Formatted employees with departments:', formattedEmployees.map(e => ({
      employeeId: e.employeeId,
      name: e.name,
      department: e.department
    })));

    res.json(formattedEmployees);
  } catch (err) {
    console.error('Error fetching managed team:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// ==================== ENHANCED MANAGER MANAGEMENT ROUTES ====================
// Add these routes to your employees.js file

// GET: Fetch all employees with comprehensive manager and role information
router.get('/manager-management/all', auth, role(['Admin']), async (req, res) => {
  try {
    const { search, filter } = req.query;
    
    let query = { status: 'Working' };
    
    // Apply filters
    if (filter === 'managers') {
      query.isManager = true;
    } else if (filter === 'non-managers') {
      query.isManager = { $ne: true };
    } else if (filter === 'has-manager') {
      query.managerId = { $exists: true, $ne: null };
    } else if (filter === 'no-manager') {
      query.$or = [
        { managerId: { $exists: false } },
        { managerId: null }
      ];
    }
    
    // Search functionality
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { employeeId: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }
    
    const employees = await Employee.find(query)
      .select('employeeId name email designation department loginType isManager managerId')
      .populate('department', 'name')
      .sort({ name: 1 })
      .lean();
    
    // Fetch all manager details for employees who have managers
    const managerIds = employees
      .map(emp => emp.managerId)
      .filter(Boolean);
    
    const managers = await Employee.find({ 
      employeeId: { $in: managerIds } 
    })
    .select('employeeId name designation loginType isManager')
    .lean();
    
    const managerMap = new Map(managers.map(m => [m.employeeId, m]));
    
    // Format response with complete manager details
    const formattedEmployees = employees.map(emp => {
      const managerDetails = emp.managerId ? managerMap.get(emp.managerId) : null;
      
      return {
        _id: emp._id,
        employeeId: emp.employeeId,
        name: emp.name,
        email: emp.email,
        designation: emp.designation,
        department: Array.isArray(emp.department) && emp.department.length > 0
          ? emp.department[0]
          : emp.department,
        loginType: emp.loginType,
        isManager: emp.isManager || false,
        managerId: emp.managerId,
        managerDetails: managerDetails ? {
          employeeId: managerDetails.employeeId,
          name: managerDetails.name,
          designation: managerDetails.designation,
          loginType: managerDetails.loginType,
          isManager: managerDetails.isManager
        } : null
      };
    });
    
    console.log(`✅ Fetched ${formattedEmployees.length} employees for manager management`);
    res.json(formattedEmployees);
  } catch (err) {
    console.error('❌ Error fetching employees:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET: Fetch available managers and leadership roles for assignment
router.get('/manager-management/assignable-list', auth, role(['Admin']), async (req, res) => {
  try {
    const { excludeEmployeeId, includeRoles = 'true' } = req.query;
    
    let query = { 
      status: 'Working'
    };
    
    // Build OR condition for managers and leadership roles
    const orConditions = [];
    
    // Include managers
    orConditions.push({ isManager: true });
    
    // Include leadership roles if requested
    if (includeRoles === 'true') {
      orConditions.push({ loginType: { $in: ['HOD', 'CEO', 'Admin'] } });
    }
    
    query.$or = orConditions;
    
    // Exclude specific employee (prevent self-assignment)
    if (excludeEmployeeId) {
      const excludeEmp = await Employee.findById(excludeEmployeeId).select('employeeId');
      if (excludeEmp) {
        query.employeeId = { $ne: excludeEmp.employeeId };
      }
    }
    
    const assignablePersons = await Employee.find(query)
      .select('employeeId name designation department loginType isManager managerId')
      .populate('department', 'name')
      .sort({ name: 1 })
      .lean();
    
    const formattedList = assignablePersons.map(person => {
      let roleLabel = person.loginType || 'Employee';
      if (person.isManager && person.loginType === 'Employee') {
        roleLabel = 'Manager';
      }
      
      return {
        _id: person._id,
        employeeId: person.employeeId,
        name: person.name,
        designation: person.designation,
        department: Array.isArray(person.department) && person.department.length > 0
          ? person.department[0]
          : person.department,
        loginType: person.loginType,
        isManager: person.isManager,
        managerId: person.managerId,
        roleLabel,
        displayName: `${person.name} (${person.employeeId}) - ${roleLabel}`
      };
    });
    
    console.log(`✅ Fetched ${formattedList.length} assignable persons (managers + leadership)`);
    res.json(formattedList);
  } catch (err) {
    console.error('❌ Error fetching assignable list:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// PATCH: Enhanced manager assignment with manager-to-manager support
router.patch('/manager-management/:id/assign-manager', auth, role(['Admin']), async (req, res) => {
  try {
    const { id } = req.params;
    const { managerId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const employee = await Employee.findById(id)
      .populate('department', 'name');
    
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    let managerDetails = null;

    if (managerId) {
      // Validate manager/leader exists
      const manager = await Employee.findOne({ 
        employeeId: managerId,
        status: 'Working'
      })
      .select('employeeId name designation isManager loginType managerId')
      .populate('department', 'name');
      
      if (!manager) {
        return res.status(400).json({ 
          message: 'Manager/Leader not found or not active' 
        });
      }

      // ✅ ALLOW manager-to-manager and manager-to-leadership reporting
      // No restriction on isManager anymore

      // Prevent self-assignment
      if (employee.employeeId === managerId) {
        return res.status(400).json({ 
          message: 'Employee cannot report to themselves' 
        });
      }

      // Prevent circular reporting (A → B → A)
      if (manager.managerId === employee.employeeId) {
        return res.status(400).json({ 
          message: `Circular reporting detected: ${manager.name} already reports to ${employee.name}` 
        });
      }

      // Prevent deep circular chains (A → B → C → A)
      const checkCircularChain = async (currentManagerId, targetEmployeeId, depth = 0) => {
        if (depth > 10) return false; // Prevent infinite loops
        if (!currentManagerId) return false;
        if (currentManagerId === targetEmployeeId) return true;

        const nextManager = await Employee.findOne({ 
          employeeId: currentManagerId 
        }).select('managerId');
        
        if (!nextManager || !nextManager.managerId) return false;
        return checkCircularChain(nextManager.managerId, targetEmployeeId, depth + 1);
      };

      const hasCircular = await checkCircularChain(managerId, employee.employeeId);
      if (hasCircular) {
        return res.status(400).json({ 
          message: 'Circular reporting chain detected in the hierarchy' 
        });
      }

      employee.managerId = managerId;
      managerDetails = {
        employeeId: manager.employeeId,
        name: manager.name,
        designation: manager.designation,
        isManager: manager.isManager,
        loginType: manager.loginType
      };

      console.log(`✅ Assigning ${manager.name} (${manager.employeeId}) as manager to ${employee.name} (${employee.employeeId})`);
      console.log(`   Manager is also a manager: ${manager.isManager}`);
      console.log(`   Manager reports to: ${manager.managerId || 'None'}`);
      console.log(`   Manager login type: ${manager.loginType}`);
    } else {
      // Remove manager assignment
      employee.managerId = null;
      console.log(`✅ Removing manager assignment from ${employee.name} (${employee.employeeId})`);
    }

    await employee.save();

    // Audit logging
    try {
      await Audit.create({
        action: 'assign_manager',
        user: req.user.id,
        details: managerId 
          ? `Assigned ${managerId} as manager to ${employee.employeeId} - ${employee.name}`
          : `Removed manager assignment from ${employee.employeeId} - ${employee.name}`,
      });
    } catch (auditErr) {
      console.warn('⚠️ Audit logging failed:', auditErr.message);
    }

    res.json({
      message: managerId 
        ? 'Manager assigned successfully' 
        : 'Manager assignment removed successfully',
      employee: {
        _id: employee._id,
        employeeId: employee.employeeId,
        name: employee.name,
        designation: employee.designation,
        department: Array.isArray(employee.department) && employee.department.length > 0
          ? employee.department[0]
          : employee.department,
        loginType: employee.loginType,
        isManager: employee.isManager,
        managerId: employee.managerId,
        managerDetails
      }
    });
  } catch (err) {
    console.error('❌ Error assigning manager:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// PATCH: Toggle manager status with validation
router.patch('/manager-management/:id/toggle-manager', auth, role(['Admin']), async (req, res) => {
  try {
    const { id } = req.params;
    const { isManager } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // If revoking manager status, check if anyone reports to this manager
    if (!isManager && employee.isManager) {
      const subordinates = await Employee.countDocuments({ 
        managerId: employee.employeeId,
        status: 'Working'
      });
      
      if (subordinates > 0) {
        return res.status(400).json({ 
          message: `Cannot revoke manager status. ${subordinates} employee(s) report to this manager. Please reassign them first.`,
          subordinateCount: subordinates
        });
      }
    }

    employee.isManager = isManager;
    await employee.save();

    // Audit logging
    try {
      await Audit.create({
        action: 'toggle_manager_status',
        user: req.user.id,
        details: `${isManager ? 'Granted' : 'Revoked'} manager status for ${employee.employeeId} - ${employee.name}`,
      });
    } catch (auditErr) {
      console.warn('⚠️ Audit logging failed:', auditErr.message);
    }

    console.log(`✅ Manager status for ${employee.employeeId} set to: ${isManager}`);
    
    res.json({
      message: `Manager status ${isManager ? 'granted' : 'revoked'} successfully`,
      employee: {
        _id: employee._id,
        employeeId: employee.employeeId,
        name: employee.name,
        isManager: employee.isManager,
        loginType: employee.loginType
      }
    });
  } catch (err) {
    console.error('❌ Error updating manager status:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// PATCH: Update employee role (loginType) with auto-manager assignment
router.patch('/manager-management/:id/update-role', auth, role(['Admin']), async (req, res) => {
  try {
    const { id } = req.params;
    const { loginType } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const validRoles = ['Employee', 'HOD', 'Admin', 'CEO'];
    if (!validRoles.includes(loginType)) {
      return res.status(400).json({ 
        message: `Invalid role. Must be one of: ${validRoles.join(', ')}` 
      });
    }

    const employee = await Employee.findById(id)
      .populate('department', 'name');
    
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const oldRole = employee.loginType;
    employee.loginType = loginType;

    // ✅ Auto-grant manager status for leadership roles
    if (['HOD', 'CEO', 'Admin'].includes(loginType)) {
      employee.isManager = true;
      console.log(`✅ Auto-granting manager status for ${loginType} role`);
    }

    await employee.save();

    // Audit logging
    try {
      await Audit.create({
        action: 'update_employee_role',
        user: req.user.id,
        details: `Changed role for ${employee.employeeId} - ${employee.name} from ${oldRole} to ${loginType}`,
      });
    } catch (auditErr) {
      console.warn('⚠️ Audit logging failed:', auditErr.message);
    }

    console.log(`✅ Role updated for ${employee.employeeId}: ${oldRole} → ${loginType}`);
    
    res.json({
      message: 'Role updated successfully',
      employee: {
        _id: employee._id,
        employeeId: employee.employeeId,
        name: employee.name,
        designation: employee.designation,
        department: Array.isArray(employee.department) && employee.department.length > 0
          ? employee.department[0]
          : employee.department,
        loginType: employee.loginType,
        isManager: employee.isManager,
        previousRole: oldRole
      }
    });
  } catch (err) {
    console.error('❌ Error updating role:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET: Fetch reporting hierarchy for an employee
router.get('/manager-management/:id/hierarchy', auth, role(['Admin']), async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const employee = await Employee.findById(id)
      .select('employeeId name designation managerId isManager loginType')
      .populate('department', 'name');
    
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Build upward chain (who this employee reports to)
    const upwardChain = [];
    let currentManagerId = employee.managerId;
    let depth = 0;
    const maxDepth = 10; // Prevent infinite loops

    while (currentManagerId && depth < maxDepth) {
      const manager = await Employee.findOne({ 
        employeeId: currentManagerId 
      })
      .select('employeeId name designation managerId isManager loginType')
      .populate('department', 'name');
      
      if (!manager) break;

      upwardChain.push({
        employeeId: manager.employeeId,
        name: manager.name,
        designation: manager.designation,
        department: Array.isArray(manager.department) && manager.department.length > 0
          ? manager.department[0].name
          : manager.department?.name || 'N/A',
        isManager: manager.isManager,
        loginType: manager.loginType,
        level: depth + 1
      });

      currentManagerId = manager.managerId;
      depth++;
    }

    // Build downward chain (who reports to this employee)
    const downwardChain = [];
    
    if (employee.isManager || ['HOD', 'CEO', 'Admin'].includes(employee.loginType)) {
      const directReports = await Employee.find({ 
        managerId: employee.employeeId,
        status: 'Working'
      })
      .select('employeeId name designation isManager loginType managerId')
      .populate('department', 'name')
      .sort({ name: 1 });

      for (const report of directReports) {
        downwardChain.push({
          employeeId: report.employeeId,
          name: report.name,
          designation: report.designation,
          department: Array.isArray(report.department) && report.department.length > 0
            ? report.department[0].name
            : report.department?.name || 'N/A',
          isManager: report.isManager,
          loginType: report.loginType,
          hasOwnReports: report.isManager || ['HOD', 'CEO'].includes(report.loginType),
          level: 1
        });
      }
    }

    res.json({
      employee: {
        employeeId: employee.employeeId,
        name: employee.name,
        designation: employee.designation,
        department: Array.isArray(employee.department) && employee.department.length > 0
          ? employee.department[0].name
          : employee.department?.name || 'N/A',
        isManager: employee.isManager,
        loginType: employee.loginType
      },
      reportsTo: upwardChain,
      directReports: downwardChain,
      totalLevelsAbove: upwardChain.length,
      totalDirectReports: downwardChain.length
    });
  } catch (err) {
    console.error('❌ Error fetching hierarchy:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET: Statistics for manager management dashboard
router.get('/manager-management/statistics', auth, role(['Admin']), async (req, res) => {
  try {
    const [
      totalEmployees,
      totalManagers,
      totalHODs,
      totalCEOs,
      employeesWithManagers,
      employeesWithoutManagers,
      managerToManagerReports
    ] = await Promise.all([
      Employee.countDocuments({ status: 'Working' }),
      Employee.countDocuments({ status: 'Working', isManager: true }),
      Employee.countDocuments({ status: 'Working', loginType: 'HOD' }),
      Employee.countDocuments({ status: 'Working', loginType: 'CEO' }),
      Employee.countDocuments({ 
        status: 'Working', 
        managerId: { $exists: true, $ne: null } 
      }),
      Employee.countDocuments({ 
        status: 'Working', 
        $or: [{ managerId: { $exists: false } }, { managerId: null }] 
      }),
      Employee.countDocuments({
        status: 'Working',
        isManager: true,
        managerId: { $exists: true, $ne: null }
      })
    ]);

    res.json({
      totalEmployees,
      totalManagers,
      totalHODs,
      totalCEOs,
      employeesWithManagers,
      employeesWithoutManagers,
      managerToManagerReports,
      percentageWithManagers: totalEmployees > 0 
        ? ((employeesWithManagers / totalEmployees) * 100).toFixed(1)
        : 0
    });
  } catch (err) {
    console.error('❌ Error fetching statistics:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Update the main GET '/' route
router.get('/', auth, role(['Admin', 'CEO', 'HOD']), async (req, res) => {
  try {
    let query = {};
    if (req.user.loginType === 'HOD') {
      let depts = [];
      if (req.query.departments) {
        const deptStrings = req.query.departments.split(',').filter(id => mongoose.Types.ObjectId.isValid(id));
        depts = deptStrings.map(id => new mongoose.Types.ObjectId(id));
      } else {
        const userEmp = await Employee.findById(req.user.id).select('department').lean();
        depts = Array.isArray(userEmp.department) ? userEmp.department : [userEmp.department];
      }
      if (depts.length === 0) {
        return res.status(403).json({ message: 'No departments assigned to HOD' });
      }
      query.department = { $in: depts };
    }
    
    if (req.query.search) {
      query.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { employeeId: { $regex: req.query.search, $options: 'i' } }
      ];
    }

    //✅ ADD THIS SECTION BEFORE filterResignedEmployees:
    // Check if we should show resigned employees (HR/CEO only)
    const showResigned = req.query.showResigned === 'true';
    
    const searchTerm = getSearchTerm(req.query);
    
    // ✅ MODIFY THIS LINE:
    // OLD: query = filterResignedEmployees(query, { searchQuery: searchTerm });
    // NEW:
    if (showResigned) {
      // Show ONLY resigned employees
      query.status = 'Resigned';
    } else {
      // Show only active employees (existing behavior)
      query = filterResignedEmployees(query, { searchQuery: searchTerm });
    }
    
    const employees = await Employee.find(query)
      .populate('department', '_id name')
      .populate('reportingManager designation approvalChain.approver odApprovalFlows.approvalChain.approver generalApprovalFlows.approvalChain.approver');
    
    // ✅ Format department as single object
    const formattedEmployees = employees.map(emp => {
      const empObj = emp.toObject();
      if (Array.isArray(empObj.department) && empObj.department.length > 0) {
        empObj.department = empObj.department[0];
      }
      return empObj;
    });
    
    res.json(formattedEmployees);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Updated GET employees in user's department(s)
router.get('/department', auth, role(['HOD', 'Employee']), async (req, res) => {
  try {
    const { id, loginType } = req.user;
    const { startDate, endDate } = req.query;

    // Validate user ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid user ID format' });
    }

    // Fetch user with department (lean for performance)
    const user = await Employee.findById(id).select('department loginType').lean();
    if (!user || (!user.department || (Array.isArray(user.department) && user.department.length === 0))) {
      return res.status(400).json({ message: 'User department not found' });
    }

    // Build base query for employees in the user's department(s)
    const depts = Array.isArray(user.department) ? user.department : [user.department];
    const query = {
      department: { $in: depts },
      _id: { $ne: id }, // Exclude logged-in user
    };
    if (loginType === 'Employee') {
      query.loginType = { $nin: ['HOD', 'CEO', 'Admin'] };
    } else if (loginType === 'HOD') {
      query.loginType = { $nin: ['CEO', 'Admin'] };
    }

    // Handle date-based filtering
    let excludedEmployeeIds = [];
    if (startDate && endDate) {
      const parsedStart = new Date(startDate + 'T00:00:00Z');
      const parsedEnd = new Date(endDate + 'T23:59:59.999Z');

      if (isNaN(parsedStart.getTime()) || isNaN(parsedEnd.getTime())) {
        return res.status(400).json({ message: 'Invalid date format' });
      }
      if (parsedEnd < parsedStart) {
        return res.status(400).json({ message: 'End date must be after start date' });
      }

      // Query leaves to exclude employees who are on leave or assigned as chargeGivenTo
      const overlappingLeaves = await Leave.find({
        $or: [
          {
            employee: { $exists: true },
            'approvalChain.status': { $in: ['Pending', 'Approved'] },
            $or: [
              { 'fullDay.from': { $lte: parsedEnd, $gte: parsedStart } },
              { 'fullDay.to': { $lte: parsedEnd, $gte: parsedStart } },
              { $and: [{ 'fullDay.from': { $lte: parsedStart } }, { 'fullDay.to': { $gte: parsedEnd } }] },
              { $and: [{ 'fullDay.from': { $gte: parsedStart, $lte: parsedEnd } }, { 'fullDay.to': null }] },
            ],
          },
          {
            chargeGivenTo: { $exists: true },
            'approvalChain.status': { $in: ['Pending', 'Approved'] },
            $or: [
              { 'fullDay.from': { $lte: parsedEnd, $gte: parsedStart } },
              { 'fullDay.to': { $lte: parsedEnd, $gte: parsedStart } },
              { $and: [{ 'fullDay.from': { $lte: parsedStart } }, { 'fullDay.to': { $gte: parsedEnd } }] },
              { $and: [{ 'fullDay.from': { $gte: parsedStart, $lte: parsedEnd } }, { 'fullDay.to': null }] },
            ],
          },
        ],
      })
        .select('employee chargeGivenTo')
        .lean();

      excludedEmployeeIds = [
        ...overlappingLeaves
          .map((leave) => leave.employee?.toString())
          .filter((id) => id && mongoose.Types.ObjectId.isValid(id)),
        ...overlappingLeaves
          .map((leave) => leave.chargeGivenTo?.toString())
          .filter((id) => id && mongoose.Types.ObjectId.isValid(id)),
      ];
      excludedEmployeeIds = [...new Set(excludedEmployeeIds)];

      if (excludedEmployeeIds.length > 0) {
        console.log('Excluded employees:', excludedEmployeeIds);
      }
    }

    // Add excluded IDs to query
    if (excludedEmployeeIds.length > 0) {
      query._id = { ...query._id, $nin: excludedEmployeeIds.map(id => new mongoose.Types.ObjectId(id)) };
    }

     const finalQuery = filterResignedEmployees(query, { includeResigned: false });
    
    let employees = await Employee.find(finalQuery)
      .select('_id name employeeId gender department')
      .lean();

    // Double-check to ensure the logged-in user is not included
    employees = employees.filter(emp => emp._id.toString() !== id);

    console.log(`Fetched ${employees.length} employees for departments ${depts} (loginType: ${loginType})`);
    res.status(200).json(employees);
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

// GET: Fetch genuine AWI (Absent Without Information) employees
router.get('/awi-list', auth, role(['Admin', 'HOD', 'CEO']), async (req, res) => {
  try {
    const { departmentId } = req.query;
    
    // ✅ EXCLUDED EMPLOYEE IDs (MD/CEO/Special Roles)
    const EXCLUDED_EMPLOYEE_IDS = [
      '10001', '23005', '23006', '123456', '23009', 
      '24011', '24022', 'PE25013', 'T25004'
    ];
    
    // Validate user access
    const user = await Employee.findById(req.user.id).select('employeeId name loginType department');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Build department filter based on user role
    let departmentFilter = null;
    if (req.user.loginType === 'HOD') {
      const userDepts = Array.isArray(user.department) 
        ? user.department.map(d => d.toString()) 
        : [user.department.toString()];
      departmentFilter = { $in: userDepts };
    } else if (departmentId && mongoose.Types.ObjectId.isValid(departmentId)) {
      departmentFilter = departmentId;
    }

    // ✅ Get current date in IST properly
    const now = new Date();
    const istOffset = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(now.getTime() + istOffset);
    const currentDateStr = istNow.toISOString().split('T')[0];
    const currentTime = istNow.toTimeString().split(' ')[0];

    console.log(`\n${'='.repeat(60)}`);
    console.log(`📅 AWI LIST REQUEST`);
    console.log(`${'='.repeat(60)}`);
    console.log(`UTC Now: ${now.toISOString()}`);
    console.log(`IST Date: ${currentDateStr}`);
    console.log(`IST Time: ${currentTime}`);

    // ✅ Create date range for logDate query
    const targetDate = new Date(currentDateStr + 'T00:00:00.000Z');
    
    console.log(`\n🔍 Querying Attendance for logDate: ${targetDate.toISOString()}`);

    // ✅ Query attendance with exact date match
    const awiAttendances = await Attendance.find({
      logDate: targetDate,
      status: 'AWI'
    }).lean();

    console.log(`📋 Found ${awiAttendances.length} AWI attendance records`);

    if (awiAttendances.length === 0) {
      console.log(`⚠️ No AWI records found for ${currentDateStr}`);
      
      return res.json({ 
        date: currentDateStr,
        currentTime: currentTime,
        genuineAWI: [],
        totalAWI: 0,
        filteredOut: 0,
        departments: await Department.find({}).select('_id name')
      });
    }

    // ✅ Extract employee IDs and EXCLUDE special IDs
    const allEmployeeIds = awiAttendances.map(a => a.employeeId);
    const employeeIds = allEmployeeIds.filter(id => !EXCLUDED_EMPLOYEE_IDS.includes(id));
    
    console.log(`\n👥 Employee IDs from AWI attendance (after exclusion):`);
    console.log(`   Total in attendance: ${allEmployeeIds.length}`);
    console.log(`   After excluding MD/CEO: ${employeeIds.length}`);
    console.log(`   Excluded: ${allEmployeeIds.length - employeeIds.length}`);

    // ✅ Create attendance map for quick lookup
    const attendanceMap = new Map();
    awiAttendances.forEach(att => {
      if (!EXCLUDED_EMPLOYEE_IDS.includes(att.employeeId)) {
        attendanceMap.set(att.employeeId, att);
      }
    });

    // Build query
    let query = { 
      employeeId: { $in: employeeIds }
    };
    
    if (departmentFilter) {
      query.department = departmentFilter;
    }

    console.log(`\n🔍 Employee query:`, JSON.stringify(query, null, 2));

    const employees = await Employee.find(query)
      .select('employeeId name designation department shift shiftEffectiveFrom shiftValidUpto upcomingShifts status')
      .populate('department', 'name')
      .lean();

    console.log(`✅ Found ${employees.length} employees from Employee collection`);

    // ✅ If no employees found, use attendance data directly
    if (employees.length === 0) {
      console.log(`\n⚠️ No employees found in Employee collection, using Attendance data directly`);
      
      const genuineAWI = [];
      
      for (const att of awiAttendances) {
        // Skip excluded IDs
        if (EXCLUDED_EMPLOYEE_IDS.includes(att.employeeId)) {
          continue;
        }
        
        const shiftStr = att.currentShift || 'Not Assigned';
        
        let shiftStarted = true;
        const match = shiftStr.match(/\((\d{2}:\d{2})-/);
        if (match) {
          const shiftStartTime = match[1] + ':00';
          shiftStarted = currentTime >= shiftStartTime;
        }

        if (shiftStarted) {
          genuineAWI.push({
            employeeId: att.employeeId,
            name: att.name || att.employeeId,
            designation: att.designation || 'N/A',
            department: null,
            shift: shiftStr,
            shiftStarted: true
          });
        }
      }

      console.log(`✅ Built ${genuineAWI.length} genuine AWI from attendance records`);

      return res.json({
        date: currentDateStr,
        currentTime: currentTime,
        genuineAWI: genuineAWI,
        totalAWI: awiAttendances.length - EXCLUDED_EMPLOYEE_IDS.filter(id => allEmployeeIds.includes(id)).length,
        filteredOut: awiAttendances.length - genuineAWI.length,
        departments: await Department.find({}).select('_id name')
      });
    }

    // ✅ Process employees and check shift timing
    const genuineAWI = [];
    const filteredOut = [];

    for (const emp of employees) {
      const attendanceRecord = attendanceMap.get(emp.employeeId);
      
      // ✅ FIX DEPARTMENT: Handle array of departments properly
      let department = null;
      if (emp.department) {
        if (Array.isArray(emp.department) && emp.department.length > 0) {
          // Department is array - take first element
          const firstDept = emp.department[0];
          department = {
            _id: firstDept._id ? firstDept._id.toString() : null,
            name: firstDept.name || 'Unknown'
          };
        } else if (emp.department._id) {
          // Department is single object (already populated)
          department = {
            _id: emp.department._id.toString(),
            name: emp.department.name || 'Unknown'
          };
        }
      }
      
      // Get shift from attendance record first (more accurate for today)
      const activeShift = attendanceRecord?.currentShift || emp.shift || 'Not Assigned';
      
      // Check if shift has started
      let shiftStarted = true;
      const match = activeShift.match(/\((\d{2}:\d{2})-/);
      
      if (match) {
        const shiftStartTime = match[1] + ':00';
        shiftStarted = currentTime >= shiftStartTime;
        
        console.log(`   ${emp.employeeId}: Shift "${activeShift}" starts at ${match[1]}, current: ${currentTime.substring(0,5)} → ${shiftStarted ? '✅ Started' : '⏳ Not yet'}`);
      }

      if (shiftStarted) {
        genuineAWI.push({
          employeeId: emp.employeeId,
          name: emp.name,
          designation: emp.designation || 'N/A',
          department: department,
          shift: activeShift,
          shiftStarted: true
        });
      } else {
        filteredOut.push({
          employeeId: emp.employeeId,
          name: emp.name,
          shift: activeShift
        });
      }
    }

    // ✅ Calculate excluded count
    const excludedCount = EXCLUDED_EMPLOYEE_IDS.filter(id => allEmployeeIds.includes(id)).length;

    console.log(`\n${'='.repeat(60)}`);
    console.log(`📊 FINAL SUMMARY`);
    console.log(`${'='.repeat(60)}`);
    console.log(`   Total AWI in Attendance: ${awiAttendances.length}`);
    console.log(`   Excluded (MD/CEO): ${excludedCount}`);
    console.log(`   Employees matched: ${employees.length}`);
    console.log(`   Genuine AWI (shift started): ${genuineAWI.length}`);
    console.log(`   Filtered out (shift not started): ${filteredOut.length}`);
    console.log(`${'='.repeat(60)}\n`);

    res.json({
      date: currentDateStr,
      currentTime: currentTime,
      genuineAWI: genuineAWI,
      totalAWI: awiAttendances.length - excludedCount,
      filteredOut: filteredOut.length,
      departments: await Department.find({}).select('_id name')
    });

  } catch (err) {
    console.error('❌ Error fetching AWI list:', err);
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


router.post('/change-password', async (req, res) => {
  try {
    const { email, oldPassword, newPassword } = req.body;

    if (!email || !oldPassword || !newPassword) {
      return res.status(400).json({ message: 'Email, old password, and new password are required' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long' });
    }

    const employee = await Employee.findOne({ email });
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    if (employee.password !== oldPassword) {
      return res.status(401).json({ message: 'Incorrect old password' });
    }

    // Check or initialize password change count for this employee
    let changeCount = await PasswordChangeCount.findOne({ employeeId: employee._id });
    if (!changeCount) {
      changeCount = new PasswordChangeCount({ employeeId: employee._id, count: 0 });
      await changeCount.save();
    }

    if (changeCount.count >= 3) {
      return res.status(403).json({ message: 'Password change limit of 3 reached for this employee' });
    }

    employee.password = newPassword;
    await employee.save();

    changeCount.count += 1;
    await changeCount.save();

    try {
      await Audit.create({
        action: 'change_password',
        user: 'system',
        details: `Password changed for employee ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    res.json({ message: 'Password changed successfully' });
  } catch (err) {
    console.error('Error changing password:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Toggle document lock (Admin only)
router.patch('/:id/lock-documents', auth, role(['Admin']), async (req, res) => {
  try {
    const { id } = req.params;
    
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Toggle the documentsLocked field
    employee.documentsLocked = !employee.documentsLocked;
    await employee.save();

    // Audit logging
    try {
      await Audit.create({
        action: 'toggle_documents_lock',
        user: req.user.id,
        details: `Toggled documents lock for employee ${employee.employeeId} to ${employee.documentsLocked}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    console.log(`✅ Documents lock for ${employee.employeeId} toggled to: ${employee.documentsLocked}`);

    // Return updated employee with populated fields
    const updatedEmployee = await Employee.findById(id)
      .populate('department', '_id name')
      .populate('reportingManager', '_id name')
      .lean();

    // Format department as single object
    let departmentObj = null;
    if (updatedEmployee.department) {
      if (Array.isArray(updatedEmployee.department) && updatedEmployee.department.length > 0) {
        departmentObj = {
          _id: updatedEmployee.department[0]._id,
          name: updatedEmployee.department[0].name
        };
      } else if (updatedEmployee.department._id) {
        departmentObj = {
          _id: updatedEmployee.department._id,
          name: updatedEmployee.department.name
        };
      }
    }

    res.json({
      ...updatedEmployee,
      department: departmentObj,
      message: `Documents ${employee.documentsLocked ? 'locked' : 'unlocked'} successfully`
    });
  } catch (err) {
    console.error('Error toggling documents lock:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});
// ✅ FIXED PUT ROUTE - Replace the existing PUT /:id route in your employees.js with this

// Toggle document lock (Admin only)
router.patch('/:id/lock-documents', auth, role(['Admin']), async (req, res) => {
  try {
    const { id } = req.params;
    
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Toggle the documentsLocked field
    employee.documentsLocked = !employee.documentsLocked;
    await employee.save();

    // Audit logging
    try {
      await Audit.create({
        action: 'toggle_documents_lock',
        user: req.user.id,
        details: `Toggled documents lock for employee ${employee.employeeId} to ${employee.documentsLocked}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    console.log(`✅ Documents lock for ${employee.employeeId} toggled to: ${employee.documentsLocked}`);

    // Return updated employee with populated fields
    const updatedEmployee = await Employee.findById(id)
      .populate('department', '_id name')
      .populate('reportingManager', '_id name')
      .lean();

    // Format department as single object
    let departmentObj = null;
    if (updatedEmployee.department) {
      if (Array.isArray(updatedEmployee.department) && updatedEmployee.department.length > 0) {
        departmentObj = {
          _id: updatedEmployee.department[0]._id,
          name: updatedEmployee.department[0].name
        };
      } else if (updatedEmployee.department._id) {
        departmentObj = {
          _id: updatedEmployee.department._id,
          name: updatedEmployee.department.name
        };
      }
    }

    res.json({
      ...updatedEmployee,
      department: departmentObj,
      message: `Documents ${employee.documentsLocked ? 'locked' : 'unlocked'} successfully`
    });
  } catch (err) {
    console.error('Error toggling documents lock:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.put('/:id', auth, ensureDbConnection, ensureGfs, checkForFiles, async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // ✅ CHECK: Only allow employees to edit their own profile (or Admin/HOD/CEO)
    if (req.user.id !== id && !['Admin', 'HOD', 'CEO'].includes(req.user.loginType)) {
      return res.status(403).json({ message: 'You can only edit your own profile' });
    }

    // ✅ REMOVED GLOBAL LOCK CHECK - Frontend handles section-specific locks
    // Employees can edit unlocked sections even if global lock is enabled

    // ✅ CRITICAL: Preserve locked fields (employees cannot change these)
    const lockedFields = [
      'employeeId',
      'userId',
      'email', // Username cannot be changed
      'dateOfJoining',
      'reportingManager',
      'status',
      'employeeType',
      'probationPeriod',
      'confirmationDate',
      'loginType',
      'referredBy',
      'designation',
      'department',
      'paymentType',
      'locked',
      'basicInfoLocked',
      'positionLocked',
      'statutoryLocked',
      'documentsLocked',
      'paymentLocked'
    ];

    // Update only non-locked fields
    Object.keys(req.body).forEach(key => {
      // Skip locked fields unless user is Admin
      if (lockedFields.includes(key) && req.user.loginType !== 'Admin') {
        return;
      }

      // Skip password if empty
      if (key === 'password' && !req.body[key]) return;

      // ✅ SPECIAL HANDLING: Department
      if (key === 'department') {
        if (typeof req.body[key] === 'string') {
          try {
            const deptData = JSON.parse(req.body[key]);
            if (req.user.loginType !== 'Admin') {
              return; // Employees cannot change department
            }
            if (deptData._id && mongoose.Types.ObjectId.isValid(deptData._id)) {
              employee.department = [deptData._id];
            }
          } catch (e) {
            console.warn('Failed to parse department JSON:', e);
          }
        }
        return;
      }

      // ✅ SPECIAL HANDLING: Reporting Manager
      if (key === 'reportingManager') {
        if (req.user.loginType === 'Admin') {
          if (typeof req.body[key] === 'string') {
            try {
              const managerData = JSON.parse(req.body[key]);
              if (managerData._id && mongoose.Types.ObjectId.isValid(managerData._id)) {
                employee.reportingManager = managerData._id;
              }
            } catch (e) {
              console.warn('Failed to parse reportingManager JSON:', e);
            }
          }
        }
        return;
      }

      // ✅ SPECIAL HANDLING: Bank Details
      if (key === 'bankDetails') {
        if (typeof req.body[key] === 'string') {
          try {
            const bankData = JSON.parse(req.body[key]);
            employee.bankDetails = {
              bankName: bankData.bankName || '',
              bankBranch: bankData.bankBranch || '',
              accountNumber: bankData.accountNumber || '',
              ifscCode: bankData.ifscCode || ''
            };
          } catch (e) {
            console.warn('Failed to parse bankDetails JSON:', e);
          }
        }
        return;
      }

      // Update other fields
      employee[key] = req.body[key];
    });

    // Handle profile picture (optional)
    if (req.uploadedFiles && req.uploadedFiles.profilePicture && req.uploadedFiles.profilePicture.length > 0) {
      employee.profilePicture = req.uploadedFiles.profilePicture[0].id;
    }

    // Handle documents (optional) - append new ones
    if (req.uploadedFiles) {
      const newDocuments = [];
      Object.keys(req.uploadedFiles).forEach(field => {
        if (field !== 'profilePicture' && req.uploadedFiles[field]) {
          req.uploadedFiles[field].forEach(file => {
            newDocuments.push(file.id);
          });
        }
      });
      if (newDocuments.length > 0) {
        employee.documents = [...employee.documents, ...newDocuments];
      }
    }

    // Save and validate via schema
    const updatedEmployee = await employee.save();

    // ✅ POPULATE AND FORMAT RESPONSE
    const populatedEmployee = await Employee.findById(updatedEmployee._id)
      .populate('department', '_id name')
      .populate('reportingManager', '_id name')
      .lean();

    // ✅ CRITICAL: Format department as single object (not array)
    let departmentObj = null;
    if (populatedEmployee.department) {
      if (Array.isArray(populatedEmployee.department) && populatedEmployee.department.length > 0) {
        departmentObj = {
          _id: populatedEmployee.department[0]._id,
          name: populatedEmployee.department[0].name
        };
      } else if (populatedEmployee.department._id) {
        departmentObj = {
          _id: populatedEmployee.department._id,
          name: populatedEmployee.department.name
        };
      }
    }

    // Audit logging
    try {
      await Audit.create({
        action: 'update_employee_profile',
        user: req.user.id,
        details: `${req.user.loginType === 'Admin' ? 'Admin updated' : 'Self-updated'} profile for employee ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    console.log(`✅ Profile updated for employee ${employee.employeeId} by ${req.user.loginType}`);

    // ✅ RETURN FORMATTED RESPONSE
    res.json({
      ...populatedEmployee,
      department: departmentObj,
      message: 'Profile updated successfully'
    });
  } catch (err) {
    console.error('Error updating employee:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// ✅ EXPORT NOTE:
// Replace the existing PUT /:id route in your employees.js file with this one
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

    let  assignedManagerId = null;
if (req.body.managerId) {
  // Validate manager exists and is actually a manager
  const manager = await Employee.findOne({ 
    employeeId: req.body.managerId,
    isManager: true,
    status: 'Working'
  });
  
  if (!manager) {
    return res.status(400).json({ 
      message: 'Invalid manager ID or the selected employee is not a manager' 
    });
  }
  
  assignedManagerId = req.body.managerId;
  console.log(`✅ Assigning manager ${manager.name} (${manager.employeeId}) to new employee`);
}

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
      managerId: assignedManagerId,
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

// ✅ UPDATED: GET route with intelligent date normalization and manager access
router.get('/:id/shift', auth, role(['HOD', 'Admin', 'Employee', 'CEO']), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }

    const employee = await Employee.findById(req.params.id).select('shift shiftEffectiveFrom shiftValidUpto department managerId');

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // ✅ Authorization checks
    if (req.user.loginType === 'HOD') {
      const hod = await Employee.findById(req.user.id).select('department').lean();
      if (!hod) {
        return res.status(403).json({ message: 'HOD not found' });
      }

      const hodDepts = Array.isArray(hod.department) ? hod.department.map(d => d.toString()) : hod.department ? [hod.department.toString()] : [];
      if (hodDepts.length === 0) {
        return res.status(400).json({ message: 'HOD department not found' });
      }

      const empDept = employee.department ? employee.department.toString() : null;
      if (!empDept || !hodDepts.includes(empDept)) {
        console.log(`Access denied: HOD ${req.user.employeeId} attempted to access shift for employee in department ${empDept}`);
        return res.status(403).json({ message: 'Not authorized to view shift for this employee' });
      }
    } else if (req.user.loginType === 'Employee') {
      // Allow if viewing own shift OR if user is a manager viewing subordinate's shift
      if (req.user.id !== req.params.id) {
        // Fetch current user to check if they're a manager
        const currentUser = await Employee.findById(req.user.id).select('employeeId').lean();
        const managerialIds = ['24004', '10001', '23005', '25012', '24024', '17001', '23001', '23008', '24001'];
        
        if (!managerialIds.includes(currentUser.employeeId)) {
          return res.status(403).json({ message: 'Not authorized to view another employee\'s shift' });
        }
        
        // Check if the employee reports to this manager
        if (employee.managerId !== currentUser.employeeId) {
          console.log(`Access denied: Manager ${currentUser.employeeId} attempted to access shift for employee who doesn't report to them`);
          return res.status(403).json({ message: 'Not authorized to view shift for this employee' });
        }
        
        console.log(`✅ Manager ${currentUser.employeeId} authorized to view shift for subordinate`);
      }
    }
    // Admin and CEO can view all shifts (no additional checks needed)

    // ✅ FIX: Normalize dates based on time component
    const normalizeDateForDisplay = (dateObj) => {
      if (!dateObj) return null;
      
      const date = new Date(dateObj);
      const hours = date.getUTCHours();
      const minutes = date.getUTCMinutes();
      
      console.log(`📅 Normalizing date: ${date.toISOString()}`);
      console.log(`   UTC Hours: ${hours}, Minutes: ${minutes}`);
      
      // If time is NOT midnight (00:00), it's a legacy date with timezone offset
      // Add 1 day to compensate
      if (hours !== 0 || minutes !== 0) {
        console.log(`   ⚠️ Non-midnight time detected - adding 1 day`);
        date.setUTCDate(date.getUTCDate() + 1);
      }
      
      // Return as YYYY-MM-DD format (date only)
      const normalized = date.toISOString().split('T')[0];
      console.log(`   ✅ Normalized to: ${normalized}`);
      return normalized;
    };

    const effectiveFrom = employee.shiftEffectiveFrom 
      ? normalizeDateForDisplay(employee.shiftEffectiveFrom)
      : null;
    
    const validUpto = employee.shiftValidUpto
      ? normalizeDateForDisplay(employee.shiftValidUpto)
      : null;

    res.json({
      shift: employee.shift || 'Not Assigned',
      effectiveFrom,
      validUpto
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

// routes/employees.js - ADD this route

router.get('/managed-by/:managerId', auth, async (req, res) => {
  try {
    const { managerId } = req.params;
    
    // Verify the requester is the manager or admin
    if (req.user.loginType !== 'Admin' && req.user.employeeId !== managerId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const managedEmployees = await Employee.find({ managerId })
      .select('employeeId name designation department')
      .populate('department', 'name')
      .lean();

    res.json(managedEmployees);
  } catch (err) {
    console.error('Error fetching managed employees:', err);
    res.status(500).json({ message: 'Server error' });
  }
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


// ═══════════════════════════════════════════════════════════════════════════
// ✅ COMPLETE DOCUMENT UPDATE FIX - BACKEND (employees.js)
// ═══════════════════════════════════════════════════════════════════════════
// This replaces your PATCH /:id route

router.patch('/:id', auth, role(['Admin', 'Employee']), ensureDbConnection, ensureGfs, checkForFiles, async (req, res) => {
  try {
    const { id } = req.params;
    
    console.log('');
    console.log('═══════════════════════════════════════════════════════');
    console.log('📝 EMPLOYEE DOCUMENT UPDATE - V2 FIX');
    console.log('═══════════════════════════════════════════════════════');
    console.log('Employee ID:', id);
    console.log('Request by:', req.user.loginType);
    console.log('Files uploaded:', req.uploadedFiles ? Object.keys(req.uploadedFiles) : 'None');
    
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    console.log('👤 Employee:', employee.employeeId, '-', employee.name);
    console.log('📄 Current documents count:', employee.documents?.length || 0);

    // Authorization checks
    const isAdmin = req.user.loginType === 'Admin';
    const isSelf = req.user.id === id;
    
    if (!isAdmin && !isSelf) {
      return res.status(403).json({ 
        message: 'You can only edit your own profile' 
      });
    }

    const hasDocumentUpload = req.uploadedFiles && Object.keys(req.uploadedFiles).length > 0;
    
    if (!isAdmin && hasDocumentUpload && employee.documentsLocked) {
      console.log('⚠️ Documents locked - upload denied');
      return res.status(403).json({ 
        message: 'Document uploads are locked by administrator. Contact HR.' 
      });
    }

    // Validate required fields
    if (!req.body.employeeId || !req.body.userId || !req.body.email) {
      return res.status(400).json({ message: 'Required fields missing' });
    }

    // ✅ CRITICAL: Initialize documents array
    if (!Array.isArray(employee.documents)) {
      employee.documents = [];
      console.log('📋 Initialized empty documents array');
    }

    // Update text fields (same as before - omitted for brevity)
    const textFields = [
      'employeeId', 'userId', 'name', 'dateOfBirth', 'fatherName', 'motherName',
      'mobileNumber', 'permanentAddress', 'currentAddress', 'email', 'aadharNumber',
      'bloodGroup', 'gender', 'maritalStatus', 'spouseName', 'emergencyContactName',
      'emergencyContactNumber', 'dateOfJoining', 'status', 'dateOfResigning',
      'employeeType', 'probationPeriod', 'confirmationDate', 'referredBy', 'loginType',
      'designation', 'location', 'panNumber', 'pfNumber', 'uanNumber', 'esiNumber',
      'paymentType', 'serviceAgreement', 'ctc', 'basic', 'inHand'
    ];

    const adminOnlyFields = [
      'employeeId', 'userId', 'email', 'dateOfJoining', 'status', 
      'employeeType', 'loginType', 'designation', 'ctc', 'basic', 'inHand'
    ];

    textFields.forEach(field => {
      if (req.body[field] !== undefined && req.body[field] !== '') {
        if (field === 'password' && !req.body[field]) return;
        if (!isAdmin && adminOnlyFields.includes(field)) return;
        employee[field] = req.body[field];
      }
    });

    // Handle department, reporting manager, bank details (same as before)
    if (req.body.department && isAdmin) {
      if (mongoose.Types.ObjectId.isValid(req.body.department)) {
        employee.department = [new mongoose.Types.ObjectId(req.body.department)];
        employee.markModified('department');
      }
    }
    
    if (req.body.reportingManager && isAdmin) {
      if (mongoose.Types.ObjectId.isValid(req.body.reportingManager)) {
        employee.reportingManager = new mongoose.Types.ObjectId(req.body.reportingManager);
      }
    }

    if (req.body.bankName || req.body.bankBranch || req.body.accountNumber || req.body.ifscCode) {
      if (!employee.bankDetails) employee.bankDetails = {};
      if (req.body.bankName !== undefined) employee.bankDetails.bankName = req.body.bankName;
      if (req.body.bankBranch !== undefined) employee.bankDetails.bankBranch = req.body.bankBranch;
      if (req.body.accountNumber !== undefined) employee.bankDetails.accountNumber = req.body.accountNumber;
      if (req.body.ifscCode !== undefined) employee.bankDetails.ifscCode = req.body.ifscCode;
      employee.markModified('bankDetails');
    }

    // ═══════════════════════════════════════════════════════
    // ✅✅✅ CRITICAL FIX: DOCUMENT REPLACEMENT LOGIC
    // ═══════════════════════════════════════════════════════
    
    const gfs = getGfs();
    const documentUpdates = [];

    if (hasDocumentUpload) {
      console.log('');
      console.log('📁 Processing file uploads with COMPLETE REPLACEMENT...');
      console.log('   Files to process:', Object.keys(req.uploadedFiles));
      
      // Profile Picture
      if (req.uploadedFiles.profilePicture && req.uploadedFiles.profilePicture.length > 0) {
        const newProfilePic = req.uploadedFiles.profilePicture[0];
        const newProfilePicId = new mongoose.Types.ObjectId(newProfilePic.id);
        
        console.log('🖼️ Processing profile picture...');
        console.log('   New ID:', newProfilePicId.toString());
        
        if (employee.profilePicture) {
          try {
            await gfs.delete(new mongoose.Types.ObjectId(employee.profilePicture));
            console.log('   🗑️ Deleted old profile picture');
          } catch (deleteErr) {
            console.warn('   ⚠️ Could not delete old profile picture:', deleteErr.message);
          }
        }
        
        employee.profilePicture = newProfilePicId;
        documentUpdates.push('profilePicture');
        console.log('   ✅ Profile picture updated');
      }

      // ✅✅✅ DOCUMENT FIELDS - CRITICAL REPLACEMENT LOGIC
      const documentFields = [
        'tenthTwelfthDocs',
        'graduationDocs',
        'postgraduationDocs',
        'experienceCertificate',
        'salarySlips',
        'panCard',
        'aadharCard',
        'bankPassbook',
        'medicalCertificate',
        'backgroundVerification'
      ];

      for (const fieldName of documentFields) {
        if (req.uploadedFiles[fieldName] && req.uploadedFiles[fieldName].length > 0) {
          const uploadedFile = req.uploadedFiles[fieldName][0];
          const newDocId = new mongoose.Types.ObjectId(uploadedFile.id);
          
          console.log('');
          console.log(`📄 Processing: ${fieldName}`);
          console.log(`   New document uploaded: ${newDocId.toString()}`);
          console.log(`   Employee: ${employee.employeeId}`);
          
          // ✅ STEP 1: Find ALL old GridFS files with this fieldname AND employeeId
          let oldDocsInGridFS = [];
          try {
            oldDocsInGridFS = await gfs.find({
              'metadata.fieldname': fieldName,
              'metadata.employeeId': employee.employeeId
            }).toArray();
            
            console.log(`   📊 Found ${oldDocsInGridFS.length} file(s) in GridFS with fieldname="${fieldName}"`);
            
            // Log each file found
            oldDocsInGridFS.forEach((doc, idx) => {
              console.log(`      [${idx}] ID: ${doc._id.toString()}, uploadDate: ${doc.uploadDate}`);
            });
            
          } catch (findErr) {
            console.warn(`   ⚠️ Error querying GridFS: ${findErr.message}`);
            oldDocsInGridFS = [];
          }
          
          // ✅ STEP 2: Delete ALL old files from GridFS (except the new one)
          let deletedFromGridFS = 0;
          for (const oldDoc of oldDocsInGridFS) {
            const oldDocIdStr = oldDoc._id.toString();
            const newDocIdStr = newDocId.toString();
            
            if (oldDocIdStr !== newDocIdStr) {
              try {
                await gfs.delete(oldDoc._id);
                console.log(`   🗑️ DELETED from GridFS: ${oldDocIdStr}`);
                deletedFromGridFS++;
              } catch (delErr) {
                console.error(`   ❌ Failed to delete from GridFS ${oldDocIdStr}:`, delErr.message);
              }
            }
          }
          
          console.log(`   ✅ Deleted ${deletedFromGridFS} old file(s) from GridFS`);
          
          // ✅ STEP 3: Get list of OLD document IDs to remove from array
          const oldDocIdsToRemove = oldDocsInGridFS
            .map(doc => doc._id.toString())
            .filter(docIdStr => docIdStr !== newDocId.toString());
          
          console.log(`   📋 Document IDs to remove from array: ${oldDocIdsToRemove.length}`);
          
          // ✅ STEP 4: Remove ALL old document IDs from employee.documents array
          const originalArrayLength = employee.documents.length;
          
          employee.documents = employee.documents.filter(docId => {
            if (!docId) return false; // Remove null/undefined
            const docIdStr = docId.toString();
            
            // Keep document if:
            // 1. It's NOT in the list of old documents to remove
            // 2. OR it's the newly uploaded document
            const shouldKeep = !oldDocIdsToRemove.includes(docIdStr) || docIdStr === newDocId.toString();
            
            if (!shouldKeep) {
              console.log(`      ❌ Removing from array: ${docIdStr}`);
            }
            
            return shouldKeep;
          });
          
          const removedFromArray = originalArrayLength - employee.documents.length;
          console.log(`   ✅ Removed ${removedFromArray} document ID(s) from array`);
          console.log(`   📊 Array length: ${originalArrayLength} → ${employee.documents.length}`);
          
          // ✅ STEP 5: Add the new document ID (if not already present)
          const newDocIdStr = newDocId.toString();
          const alreadyInArray = employee.documents.some(
            docId => docId && docId.toString() === newDocIdStr
          );
          
          if (!alreadyInArray) {
            employee.documents.push(newDocId);
            console.log(`   ✅ ADDED new document to array: ${newDocIdStr}`);
            console.log(`   📊 Final array length: ${employee.documents.length}`);
          } else {
            console.log(`   ℹ️ New document already in array (no duplicate added)`);
          }
          
          documentUpdates.push(fieldName);
        }
      }
      
      // ✅ CRITICAL: Mark as modified
      employee.markModified('documents');
      employee.markModified('profilePicture');
      
      console.log('');
      console.log('✅ File processing complete');
      console.log(`   Documents in array: ${employee.documents.length}`);
    }

    // ═══════════════════════════════════════════════════════
    // SAVE TO DATABASE
    // ═══════════════════════════════════════════════════════
    
    console.log('');
    console.log('💾 Saving to database...');
    console.log('   Documents to save:', employee.documents.length);

    let savedEmployee;
    try {
      savedEmployee = await employee.save();
      console.log('✅ SAVE SUCCESSFUL');
      console.log('   Saved documents count:', savedEmployee.documents?.length || 0);
    } catch (saveError) {
      console.error('❌ SAVE ERROR:', saveError);
      throw saveError;
    }

    // ═══════════════════════════════════════════════════════
    // VERIFICATION
    // ═══════════════════════════════════════════════════════
    
    const verifyEmployee = await Employee.findById(savedEmployee._id).lean();
    console.log('');
    console.log('🔍 POST-SAVE VERIFICATION:');
    console.log('   Documents in DB:', verifyEmployee.documents?.length || 0);
    console.log('   Document IDs:', verifyEmployee.documents?.slice(0, 3).map(d => d.toString()).join(', '));
    if (verifyEmployee.documents?.length > 3) {
      console.log('   ... and', verifyEmployee.documents.length - 3, 'more');
    }
    
    if (documentUpdates.length > 0 && verifyEmployee.documents?.length === 0) {
      console.error('❌ CRITICAL: Documents were NOT persisted to database!');
    }

    // Audit log
    try {
      await Audit.create({
        action: 'update_employee',
        user: req.user.id,
        details: `Updated employee ${savedEmployee.employeeId}. Documents: ${documentUpdates.join(', ') || 'none'}`,
      });
    } catch (auditErr) {
      console.warn('⚠️ Audit logging failed:', auditErr.message);
    }

    // Prepare response
    const populatedEmployee = await Employee.findById(savedEmployee._id)
      .populate('department', '_id name')
      .populate('reportingManager', '_id name')
      .lean();

    let departmentObj = null;
    if (populatedEmployee.department) {
      if (Array.isArray(populatedEmployee.department) && populatedEmployee.department.length > 0) {
        departmentObj = {
          _id: populatedEmployee.department[0]._id,
          name: populatedEmployee.department[0].name
        };
      } else if (populatedEmployee.department._id) {
        departmentObj = {
          _id: populatedEmployee.department._id,
          name: populatedEmployee.department.name
        };
      }
    }

    console.log('');
    console.log('📤 Sending response');
    console.log('═══════════════════════════════════════════════════════');
    console.log('');

    res.json({
      ...populatedEmployee,
      department: departmentObj,
      message: 'Employee updated successfully',
      documentsUpdated: documentUpdates
    });

  } catch (err) {
    console.error('');
    console.error('═══════════════════════════════════════════════════════');
    console.error('❌ UPDATE ERROR');
    console.error('═══════════════════════════════════════════════════════');
    console.error('Error:', err.message);
    console.error('Stack:', err.stack);
    console.error('═══════════════════════════════════════════════════════');
    
    res.status(500).json({ 
      message: 'Server error', 
      error: err.message 
    });
  }
});


// ═══════════════════════════════════════════════════════════════════════════
// ✅ HELPER ROUTE: Clean up duplicate documents (run this ONCE to fix existing data)
// ═══════════════════════════════════════════════════════════════════════════

router.post('/cleanup-duplicate-documents', auth, role(['Admin']), async (req, res) => {
  try {
    console.log('🧹 Starting document cleanup...');
    
    const employees = await Employee.find({}).select('employeeId documents');
    const gfs = getGfs();
    
    let totalCleaned = 0;
    let totalDeleted = 0;
    
    for (const employee of employees) {
      if (!employee.documents || employee.documents.length === 0) continue;
      
      console.log(`\nProcessing: ${employee.employeeId}`);
      console.log(`  Documents before: ${employee.documents.length}`);
      
      // Group documents by fieldname
      const docsByFieldname = new Map();
      
      for (const docId of employee.documents) {
        try {
          const files = await gfs.find({ _id: new mongoose.Types.ObjectId(docId) }).toArray();
          if (files.length > 0) {
            const fieldname = files[0].metadata?.fieldname || 'unknown';
            
            if (!docsByFieldname.has(fieldname)) {
              docsByFieldname.set(fieldname, []);
            }
            
            docsByFieldname.get(fieldname).push({
              id: docId,
              uploadDate: files[0].uploadDate
            });
          }
        } catch (err) {
          console.warn(`  ⚠️ Could not find document ${docId}:`, err.message);
        }
      }
      
      // Keep only the LATEST document for each fieldname
      const docsToKeep = [];
      const docsToDelete = [];
      
      for (const [fieldname, docs] of docsByFieldname.entries()) {
        if (docs.length > 1) {
          // Sort by upload date (newest first)
          docs.sort((a, b) => b.uploadDate - a.uploadDate);
          
          // Keep the first (newest) document
          docsToKeep.push(docs[0].id);
          
          // Delete the rest
          for (let i = 1; i < docs.length; i++) {
            docsToDelete.push(docs[i].id);
            console.log(`  🗑️ Will delete old ${fieldname}: ${docs[i].id}`);
          }
        } else {
          // Only one document for this fieldname, keep it
          docsToKeep.push(docs[0].id);
        }
      }
      
      // Delete old documents from GridFS
      for (const docId of docsToDelete) {
        try {
          await gfs.delete(new mongoose.Types.ObjectId(docId));
          totalDeleted++;
        } catch (err) {
          console.warn(`  ⚠️ Could not delete ${docId}:`, err.message);
        }
      }
      
      // Update employee's documents array
      if (docsToDelete.length > 0) {
        employee.documents = docsToKeep;
        await employee.save();
        totalCleaned++;
        console.log(`  ✅ Cleaned! Documents after: ${employee.documents.length}`);
      }
    }
    
    console.log('');
    console.log('═══════════════════════════════════════════════════════');
    console.log('🎉 Cleanup complete!');
    console.log(`   Employees cleaned: ${totalCleaned}`);
    console.log(`   Documents deleted: ${totalDeleted}`);
    console.log('═══════════════════════════════════════════════════════');
    
    res.json({
      message: 'Document cleanup completed',
      employeesCleaned: totalCleaned,
      documentsDeleted: totalDeleted
    });
    
  } catch (err) {
    console.error('Cleanup error:', err);
    res.status(500).json({ message: 'Cleanup failed', error: err.message });
  }
});

// UPDATE specific upcoming shift
router.patch('/:id/upcoming-shifts/:shiftId', auth, role(['Admin', 'CEO', 'HOD']), async (req, res) => {
  try {
    const { shift, effectiveFrom, validUpto } = req.body;
    const employee = await Employee.findById(req.params.id);

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const shiftIndex = employee.upcomingShifts.findIndex(
      us => us._id.toString() === req.params.shiftId
    );

    if (shiftIndex === -1) {
      return res.status(404).json({ message: 'Upcoming shift not found' });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const effectiveDate = new Date(effectiveFrom);
    effectiveDate.setHours(0, 0, 0, 0);

    // Prevent past dates
    if (effectiveDate < today) {
      return res.status(400).json({ message: 'Cannot schedule shifts for past dates' });
    }

    // Update the specific upcoming shift
    employee.upcomingShifts[shiftIndex] = {
      ...employee.upcomingShifts[shiftIndex].toObject(),
      shift,
      effectiveFrom: new Date(effectiveFrom),
      validUpto: validUpto ? new Date(validUpto) : null
    };

    // Sort by effectiveFrom
    employee.upcomingShifts.sort((a, b) => 
      new Date(a.effectiveFrom) - new Date(b.effectiveFrom)
    );

    await employee.save();
    
    res.json({
      message: 'Upcoming shift updated successfully',
      upcomingShifts: employee.upcomingShifts
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});



// GET upcoming shifts for an employee
router.get('/:id/upcoming-shifts', auth, async (req, res) => {
  try {
    const employee = await Employee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    res.json(employee.upcomingShifts || []);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ✅ SMART DATE-SPECIFIC OVERRIDE SYSTEM
router.patch('/:id/shift', auth, role(['Admin', 'CEO', 'HOD','Employee']), async (req, res) => {
  try {
    const { id } = req.params;
    const { shift, effectiveFrom, validUpto, force = true, managerId, isPartialOverride = false } = req.body;

    // Validation (same as before)
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }
    if (!shift || !effectiveFrom) {
      return res.status(400).json({ message: 'Shift and effective from date are required' });
    }

    const parseUTCDate = (dateStr) => {
      if (!dateStr) return null;
      return new Date(dateStr + 'T00:00:00.000Z');
    };

    const parsedEffectiveFrom = parseUTCDate(effectiveFrom);
    const parsedValidUpto = validUpto ? parseUTCDate(validUpto) : null;

    if (!parsedEffectiveFrom || isNaN(parsedEffectiveFrom.getTime())) {
      return res.status(400).json({ message: 'Invalid effective from date' });
    }
    if (parsedValidUpto && isNaN(parsedValidUpto.getTime())) {
      return res.status(400).json({ message: 'Invalid valid upto date' });
    }
    if (parsedValidUpto && parsedValidUpto < parsedEffectiveFrom) {
      return res.status(400).json({ message: 'Valid upto must be on or after effective from date' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Authorization checks (same as before - HOD/Manager/Admin/CEO)
    if (req.user.loginType === 'HOD') {
      const user = await Employee.findById(req.user.id).select('department').lean();
      if (!user || !user.department) {
        return res.status(400).json({ message: 'HOD department not found' });
      }
      const userDepts = Array.isArray(user.department) ? user.department.map(d => d.toString()) : [user.department.toString()];
      const empDept = employee.department ? employee.department.toString() : null;
      if (!empDept || !userDepts.includes(empDept)) {
        return res.status(403).json({ message: 'Not authorized to update shift for this employee' });
      }
    } else if (req.user.loginType === 'Employee') {
      const currentUser = await Employee.findById(req.user.id).select('employeeId').lean();
      const managerialIds = ['24004', '10001', '23005', '25012', '24024', '17001', '23001', '23008', '24001'];
      
      if (!managerialIds.includes(currentUser.employeeId)) {
        return res.status(403).json({ message: 'Access denied: Not a manager' });
      }
      
      if (employee.managerId !== currentUser.employeeId) {
        return res.status(403).json({ message: 'Access denied: Employee does not report to you' });
      }
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const effectiveDate = new Date(parsedEffectiveFrom);
    effectiveDate.setHours(0, 0, 0, 0);

    // ❌ Prevent past dates
    if (effectiveDate < today) {
      return res.status(400).json({ message: 'Cannot allocate shifts for past dates' });
    }

    // ✅ TODAY'S SHIFT: Update immediately
    if (effectiveDate.getTime() === today.getTime()) {
      const shiftTiming = shift.match(/\((\d{2}:\d{2})-/);
      if (shiftTiming) {
        const [hours, minutes] = shiftTiming[1].split(':').map(Number);
        const shiftStartTime = new Date();
        shiftStartTime.setHours(hours, minutes, 0, 0);
        const now = new Date();
        
        if (now >= shiftStartTime) {
          return res.status(400).json({ 
            message: 'Cannot modify shift that has already started today. Please schedule for tomorrow or later.' 
          });
        }
      }
      
      employee.shift = shift;
      employee.shiftEffectiveFrom = parsedEffectiveFrom;
      employee.shiftValidUpto = parsedValidUpto;

      const updatedEmployee = await employee.save();

      // Send notification (same as before)
      try {
        const notificationMessage = `[Shift Updated] Your shift has been updated to ${shift} effective from ${parsedEffectiveFrom.toLocaleDateString()}`;
        
        await Notification.create({
          userId: employee.employeeId,
          message: notificationMessage,
          read: false,
        });

        if (global._io) {
          global._io.to(employee.employeeId).emit('notification', {
            message: notificationMessage,
            type: 'shift_updated',
            timestamp: new Date(),
          });
        }

        if (updatedEmployee.fcmToken) {
          await sendPushNotification(
            updatedEmployee.fcmToken,
            "Shift Updated ⏰",
            `New Shift: ${shift} | Effective: ${parsedEffectiveFrom.toLocaleDateString()}`,
            {
              type: "shift_updated",
              employeeId: employee.employeeId,
              shift: shift,
              effectiveFrom: parsedEffectiveFrom.toISOString(),
              validUpto: parsedValidUpto ? parsedValidUpto.toISOString() : null
            }
          );
        }
      } catch (notifyErr) {
        console.warn('Failed to create shift update notification:', notifyErr.message);
      }

      await Audit.create({
        action: 'update_shift',
        user: req.user.id,
        details: `Updated shift for employee ${employee.employeeId} to ${shift}`,
      });

      return res.json({
        message: 'Shift updated successfully',
        shift: updatedEmployee.shift,
        effectiveFrom: updatedEmployee.shiftEffectiveFrom,
        validUpto: updatedEmployee.shiftValidUpto
      });
    }

    // ✅ FUTURE DATE: Smart Override Logic
    employee.upcomingShifts = employee.upcomingShifts || [];

    // 🔍 Find overlapping shifts
    const overlappingShifts = employee.upcomingShifts.filter(us => {
      const usEffective = new Date(us.effectiveFrom);
      usEffective.setHours(0, 0, 0, 0);
      const usValidUpto = us.validUpto ? new Date(us.validUpto) : new Date('9999-12-31');
      usValidUpto.setHours(0, 0, 0, 0);

      const newEffective = new Date(parsedEffectiveFrom);
      newEffective.setHours(0, 0, 0, 0);
      const newValidUpto = parsedValidUpto ? new Date(parsedValidUpto) : new Date('9999-12-31');
      newValidUpto.setHours(0, 0, 0, 0);

      // Check if there's overlap
      return !(newValidUpto < usEffective || newEffective > usValidUpto);
    });

    if (overlappingShifts.length > 0 && force) {
      console.log(`🔄 Smart override: Splitting existing schedules`);

      // ✅ SPLIT LOGIC: Preserve non-overlapping parts
      const newUpcomingShifts = [];

      for (const existingShift of employee.upcomingShifts) {
        const usEffective = new Date(existingShift.effectiveFrom);
        usEffective.setHours(0, 0, 0, 0);
        const usValidUpto = existingShift.validUpto ? new Date(existingShift.validUpto) : null;
        
        if (usValidUpto) {
          usValidUpto.setHours(0, 0, 0, 0);
        }

        const newEffective = new Date(parsedEffectiveFrom);
        newEffective.setHours(0, 0, 0, 0);
        const newValidUpto = parsedValidUpto ? new Date(parsedValidUpto) : null;
        
        if (newValidUpto) {
          newValidUpto.setHours(0, 0, 0, 0);
        }

        // Check if completely before or after
        const isCompletelyBefore = usValidUpto && usValidUpto < newEffective;
        const isCompletelyAfter = (!newValidUpto || usEffective > newValidUpto);

        if (isCompletelyBefore || isCompletelyAfter) {
          // Keep as is
          newUpcomingShifts.push(existingShift);
        } else {
          // ✅ SPLIT THE SCHEDULE
          
          // Part 1: Before the override (if exists)
          if (usEffective < newEffective) {
            const beforePart = new Date(newEffective);
            beforePart.setDate(beforePart.getDate() - 1);
            beforePart.setHours(0, 0, 0, 0);
            
            newUpcomingShifts.push({
              shift: existingShift.shift,
              effectiveFrom: existingShift.effectiveFrom,
              validUpto: beforePart,
              managerId: existingShift.managerId,
              createdAt: existingShift.createdAt
            });
            
            console.log(`✂️ Created BEFORE part: ${existingShift.shift} from ${existingShift.effectiveFrom} to ${beforePart.toISOString().split('T')[0]}`);
          }

          // Part 2: After the override (if exists)
          if (usValidUpto && newValidUpto && usValidUpto > newValidUpto) {
            const afterPart = new Date(newValidUpto);
            afterPart.setDate(afterPart.getDate() + 1);
            afterPart.setHours(0, 0, 0, 0);
            
            newUpcomingShifts.push({
              shift: existingShift.shift,
              effectiveFrom: afterPart,
              validUpto: existingShift.validUpto,
              managerId: existingShift.managerId,
              createdAt: existingShift.createdAt
            });
            
            console.log(`✂️ Created AFTER part: ${existingShift.shift} from ${afterPart.toISOString().split('T')[0]} to ${existingShift.validUpto}`);
          }
        }
      }

      employee.upcomingShifts = newUpcomingShifts;
    }

    // ✅ Add the new override shift
    employee.upcomingShifts.push({
      shift,
      effectiveFrom: parsedEffectiveFrom,
      validUpto: parsedValidUpto,
      managerId: managerId || req.user?.employeeId || null,
      createdAt: new Date()
    });

    // Sort by effective date
    employee.upcomingShifts.sort((a, b) => 
      new Date(a.effectiveFrom) - new Date(b.effectiveFrom)
    );

    console.log(`✅ Added override shift. Total upcoming: ${employee.upcomingShifts.length}`);

    const updatedEmployee = await employee.save();

    // Send notification
    try {
      const notificationMessage = `[Shift Scheduled] Your shift has been scheduled to ${shift} from ${parsedEffectiveFrom.toLocaleDateString()} to ${parsedValidUpto ? parsedValidUpto.toLocaleDateString() : 'ongoing'}`;
      
      await Notification.create({
        userId: employee.employeeId,
        message: notificationMessage,
        read: false,
      });

      if (global._io) {
        global._io.to(employee.employeeId).emit('notification', {
          message: notificationMessage,
          type: 'shift_scheduled',
          timestamp: new Date(),
        });
      }

      if (updatedEmployee.fcmToken) {
        await sendPushNotification(
          updatedEmployee.fcmToken,
          "Shift Scheduled 📅",
          `New Shift: ${shift} | From: ${parsedEffectiveFrom.toLocaleDateString()}`,
          {
            type: "shift_scheduled",
            employeeId: employee.employeeId,
            shift: shift,
            effectiveFrom: parsedEffectiveFrom.toISOString(),
            validUpto: parsedValidUpto ? parsedValidUpto.toISOString() : null
          }
        );
      }
    } catch (notifyErr) {
      console.warn('Failed to create upcoming shift notification:', notifyErr.message);
    }

    await Audit.create({
      action: 'schedule_future_shift',
      user: req.user.id,
      details: `Scheduled future shift ${shift} for employee ${employee.employeeId} from ${parsedEffectiveFrom}`,
    });

    res.json({
      message: 'Shift scheduled successfully (existing schedules preserved)',
      shift: updatedEmployee.shift,
      effectiveFrom: updatedEmployee.shiftEffectiveFrom,
      validUpto: updatedEmployee.shiftValidUpto,
      upcomingShifts: updatedEmployee.upcomingShifts
    });
  } catch (error) {
    console.error('❌ Shift allocation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// DELETE specific upcoming shift
router.delete('/:id/upcoming-shifts/:shiftId', auth, role(['Admin', 'CEO', 'HOD','Employee']), async (req, res) => {
  try {
    const employee = await Employee.findById(req.params.id);
    
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const initialLength = employee.upcomingShifts.length;
    employee.upcomingShifts = employee.upcomingShifts.filter(
      us => us._id.toString() !== req.params.shiftId
    );

    if (employee.upcomingShifts.length === initialLength) {
      return res.status(404).json({ message: 'Upcoming shift not found' });
    }

    await employee.save();
    res.json({ message: 'Upcoming shift deleted successfully', upcomingShifts: employee.upcomingShifts });
  } catch (error) {
    res.status(500).json({ message: error.message });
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

// Toggle Emergency Leave Permission (Managers, HOD, CEO, Admin)
router.patch('/:id/emergency-leave-permission', auth, role(['Admin', 'HOD', 'CEO', 'Employee']), async (req, res) => {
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
    const user = await Employee.findById(req.user.id).select('employeeId loginType department');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // ✅ Authorization checks
    if (user.loginType === 'Employee') {
      // Check if user is a manager
      const managerialIds = ['24004', '10001', '23005', '25012', '24024', '17001','23001','23008','24001'];
      if (!managerialIds.includes(user.employeeId)) {
        return res.status(403).json({ message: 'Access denied: Not a manager' });
      }
      
      // Check if employee reports to this manager
      if (employee.managerId !== user.employeeId) {
        return res.status(403).json({ message: 'Access denied: Employee does not report to you' });
      }
    } else if (user.loginType === 'HOD') {
      // HOD can only toggle for non-HOD employees in their department
      const userDepts = Array.isArray(user.department) 
        ? user.department.map(d => d.toString()) 
        : [user.department.toString()];
      const empDept = employee.department ? employee.department.toString() : null;
      
      if (employee.loginType === 'HOD' || !empDept || !userDepts.includes(empDept)) {
        return res.status(403).json({ message: 'Not authorized to toggle for this employee' });
      }
  } else if (user.loginType === 'CEO') {
  // CEO can toggle for:
  // 1. HODs (existing rule)
  // 2. Any employee who has THIS CEO as their managerId (new rule)
  const isDirectReport = employee.managerId === user.employeeId;
  
  if (employee.loginType !== 'HOD' && !isDirectReport) {
    return res.status(403).json({
      message: 'CEO can only toggle for HODs or direct reports'
    });
  }
}
    // Admin has no restrictions

    // Toggle the canApplyEmergencyLeave field
    employee.canApplyEmergencyLeave = !employee.canApplyEmergencyLeave;
    if (employee.canApplyEmergencyLeave) {
      employee.lastEmergencyLeaveToggle = new Date();
    } else {
      employee.lastEmergencyLeaveToggle = null;
    }
    
    const updatedEmployee = await employee.save();
 // 🔔 SEND NOTIFICATION TO THE EMPLOYEE
    try {
      const message = `Your Emergency Leave access has been ${employee.canApplyEmergencyLeave ? 'ENABLED' : 'DISABLED'} by ${user.name || user.employeeId}`;
      
      // In-app
      await Notification.create({
        userId: employee.employeeId,
        message: message,
        read: false,
      });

      // Socket.io
      if (global._io) {
        global._io.to(employee.employeeId).emit('notification', {
          message: message,
          type: 'emergency_leave_toggle',
          timestamp: new Date(),
        });
      }

      // 🔔 FCM PUSH
      if (employee.fcmToken) {
        console.log(`📤 Sending FCM to ${employee.name}: Emergency Leave ${employee.canApplyEmergencyLeave ? 'Enabled' : 'Disabled'}`);
        await sendPushNotification(
          employee.fcmToken,
          employee.canApplyEmergencyLeave ? "Emergency Leave Enabled 🚨" : "Emergency Leave Disabled 🚫",
          `${employee.canApplyEmergencyLeave ? 'You can now apply for emergency leave' : 'Emergency leave access has been revoked'}`,
          {
            type: "emergency_leave_toggle",
            employeeId: employee.employeeId,
            enabled: employee.canApplyEmergencyLeave,
            changedBy: user.name || user.employeeId
          }
        );
      }
    } catch (notifyErr) {
      console.warn('Failed to send emergency toggle notification:', notifyErr.message);
    }

    console.log(`✅ Emergency Leave permission for ${employee.employeeId} toggled to: ${updatedEmployee.canApplyEmergencyLeave} by ${user.employeeId}`);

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

    res.json({ 
      canApplyEmergencyLeave: updatedEmployee.canApplyEmergencyLeave,
      employeeId: employee.employeeId,
      name: employee.name
    });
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

// Updated GET employees by specific department ID
router.get('/by-department/:departmentId', auth, role(['HOD', 'Admin', 'CEO']), async (req, res) => {
  try {
    const { departmentId } = req.params;
    const { id, loginType } = req.user;

    // Validate departmentId
    if (!mongoose.Types.ObjectId.isValid(departmentId)) {
      return res.status(400).json({ message: 'Invalid department ID format' });
    }

    // Fetch the authenticated user with populated departments
    const user = await Employee.findById(id).populate('department');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Authorization check for HOD
    if (loginType === 'HOD') {
      const userDepts = Array.isArray(user.department) 
        ? user.department.map(d => d._id.toString()) 
        : user.department ? [user.department._id.toString()] : [];
      if (!userDepts.includes(departmentId)) {
        console.log(`Access denied: HOD ${user.employeeId} attempted to access department ${departmentId}`);
        return res.status(403).json({ message: 'Not authorized to access employees from this department' });
      }
    }

    // Verify department exists
    const departmentExists = await Department.findById(departmentId);
    if (!departmentExists) {
      return res.status(404).json({ message: 'Department not found' });
    }

    // ✅ MODIFY the query to include status filter
    const query = { 
      department: departmentId,
      loginType: { $nin: ['CEO', 'Admin'] }
    };
    
    const finalQuery = filterResignedEmployees(query, { includeResigned: false });
    
    const employees = await Employee.find(finalQuery).select('name employeeId');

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

// Updated employees.js (Express Router)
// Add a new PATCH route for /:id/general-flows, similar to /:id/od-flows.
// This is the dedicated router function you requested.
// It validates the input, checks for self-approval, duplicates, etc.
// Populates the response with approver details.
// Add this route at the end of the file, before export default router;

// Add this to the end of employees.js, before export default router;
// This defines the missing route that is causing the 404 error.

router.patch('/:id/general-flows', auth, role(['Admin']), async (req, res) => {
  try {
    const { id } = req.params;
    const { generalApprovalFlows } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }

    if (!Array.isArray(generalApprovalFlows)) {
      return res.status(400).json({ message: 'generalApprovalFlows must be an array' });
    }

    // Validate generalApprovalFlows
    const validTypes = ['ot', 'compensatory', 'punchMissed'];
    for (const flow of generalApprovalFlows) {
      if (!validTypes.includes(flow.type)) {
        return res.status(400).json({ message: `Invalid type: ${flow.type}` });
      }
      if (!Array.isArray(flow.approvalChain)) {
        return res.status(400).json({ message: `approvalChain must be an array for ${flow.type}` });
      }
      const levels = flow.approvalChain.map(c => c.level);
      if (new Set(levels).size !== levels.length) {
        return res.status(400).json({ message: `Duplicate levels in approval chain for ${flow.type}` });
      }
      if (levels.some(l => l < 1 || l > 5)) {
        return res.status(400).json({ message: `Levels must be between 1 and 5 for ${flow.type}` });
      }
      for (const chain of flow.approvalChain) {
        if (!mongoose.Types.ObjectId.isValid(chain.approver)) {
          return res.status(400).json({ message: `Invalid approver ID in ${flow.type}` });
        }
      }
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Prevent self-approval
    for (const flow of generalApprovalFlows) {
      if (flow.approvalChain.some(c => c.approver.toString() === id)) {
        return res.status(400).json({ message: `Self-approval not allowed in ${flow.type} flow` });
      }
    }

    employee.generalApprovalFlows = generalApprovalFlows;
    const updatedEmployee = await employee.save();

    // Populate approvers for response
    const populatedEmployee = await Employee.findById(updatedEmployee._id)
      .populate('department reportingManager')
      .populate({ path: 'approvalChain.approver', select: 'name employeeId' })
      .populate({ path: 'odApprovalFlows.approvalChain.approver', select: 'name employeeId' })
      .populate({ path: 'generalApprovalFlows.approvalChain.approver', select: 'name employeeId' });

    // Audit logging
    try {
      await Audit.create({
        action: 'update_general_flows',
        user: req.user.id,
        details: `Updated general approval flows for employee ${employee.employeeId}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    res.json(populatedEmployee);
  } catch (err) {
    console.error('Error updating general flows:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// This route should already exist in employees.js
router.get('/managed-by/:managerId', auth, async (req, res) => {
  try {
    const { managerId } = req.params;
    
    // Verify the requester is the manager or admin
    if (req.user.loginType !== 'Admin' && req.user.employeeId !== managerId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const managedEmployees = await Employee.find({ managerId })
      .select('employeeId name designation department shift shiftEffectiveFrom shiftValidUpto')
      .populate('department', 'name')
      .lean();

    res.json(managedEmployees);
  } catch (err) {
    console.error('Error fetching managed employees:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// Add these routes to your employees.js file

// ==================== SHIFT VIEWER ROUTES ====================

// Helper function to determine accessible departments based on employeeId
const getAccessibleDepartments = async (employeeId) => {
  const accessMap = {
    '24010': ['AMETL'], // Only AMETL
    '23005': ['Production', 'Testing', 'Inspection', 'AMETL'], // All departments
    '123456': ['Production', 'Testing', 'Inspection', 'AMETL'], // All departments
    '23006': ['Production', 'Testing', 'Inspection'] // All except AMETL
  };

  const allowedDeptNames = accessMap[employeeId];
  if (!allowedDeptNames) {
    return null; // User not authorized
  }

  // Fetch department IDs from database
  const departments = await Department.find({ 
    name: { $in: allowedDeptNames } 
  }).select('_id name');

  return {
    departmentIds: departments.map(d => d._id),
    departmentNames: allowedDeptNames,
    departments: departments
  };
};

// GET: Check if user has shift viewer access
router.get('/shift-viewer/access', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).select('employeeId name');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const accessInfo = await getAccessibleDepartments(user.employeeId);
    
    if (!accessInfo) {
      return res.status(403).json({ 
        hasAccess: false,
        message: 'You do not have access to shift viewer' 
      });
    }

    res.json({
      hasAccess: true,
      employeeId: user.employeeId,
      name: user.name,
      accessibleDepartments: accessInfo.departmentNames,
      departments: accessInfo.departments
    });
  } catch (err) {
    console.error('Error checking shift viewer access:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET: Fetch shift data for accessible departments with date-wise segregation
router.get('/shift-viewer/data', auth, async (req, res) => {
  try {
    const { startDate, endDate, departmentId } = req.query;

    // Validate user access
    const user = await Employee.findById(req.user.id).select('employeeId name');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const accessInfo = await getAccessibleDepartments(user.employeeId);
    if (!accessInfo) {
      return res.status(403).json({ message: 'Access denied to shift viewer' });
    }

    // Validate dates
    if (!startDate || !endDate) {
      return res.status(400).json({ message: 'Start date and end date are required' });
    }

    const parsedStart = new Date(startDate + 'T00:00:00.000Z');
    const parsedEnd = new Date(endDate + 'T23:59:59.999Z');

    if (isNaN(parsedStart.getTime()) || isNaN(parsedEnd.getTime())) {
      return res.status(400).json({ message: 'Invalid date format' });
    }

    // Build query
    let departmentFilter = { $in: accessInfo.departmentIds };
    
    // If specific department requested, validate access
    if (departmentId) {
      if (!mongoose.Types.ObjectId.isValid(departmentId)) {
        return res.status(400).json({ message: 'Invalid department ID' });
      }
      if (!accessInfo.departmentIds.some(id => id.toString() === departmentId)) {
        return res.status(403).json({ message: 'Access denied to this department' });
      }
      departmentFilter = departmentId;
    }

   // ✅ ADD THIS: Create query object with resigned filter
    let query = {
      department: departmentFilter,
      status: 'Working'  // 👈 This line excludes resigned employees
    };

    // Fetch employees with their shifts
    const employees = await Employee.find(query)  // 👈 Use the query object
    .select('employeeId name designation department shift shiftEffectiveFrom ...')
    .populate('department', 'name')
    .lean();

    console.log(`✅ Fetched ${employees.length} employees for shift viewer`);

    // Process shift data date-wise
    const processShiftData = (employee, startDate, endDate) => {
      const shifts = [];
      const currentDate = new Date(startDate);

      while (currentDate <= endDate) {
        const dateStr = currentDate.toISOString().split('T')[0];
        const dayName = currentDate.toLocaleDateString('en-US', { weekday: 'long' });

        // Determine which shift applies on this date
        let assignedShift = 'Not Assigned';
        let isCurrentShift = false;
        let isUpcomingShift = false;

        // Check current shift
        if (employee.shift && employee.shiftEffectiveFrom) {
          const effectiveFrom = new Date(employee.shiftEffectiveFrom);
          effectiveFrom.setHours(0, 0, 0, 0);
          const validUpto = employee.shiftValidUpto 
            ? new Date(employee.shiftValidUpto) 
            : new Date('9999-12-31');
          validUpto.setHours(23, 59, 59, 999);

          const checkDate = new Date(currentDate);
          checkDate.setHours(12, 0, 0, 0);

          if (checkDate >= effectiveFrom && checkDate <= validUpto) {
            assignedShift = employee.shift;
            isCurrentShift = true;
          }
        }

        // Check upcoming shifts
        if (employee.upcomingShifts && employee.upcomingShifts.length > 0) {
          for (const upcoming of employee.upcomingShifts) {
            const effectiveFrom = new Date(upcoming.effectiveFrom);
            effectiveFrom.setHours(0, 0, 0, 0);
            const validUpto = upcoming.validUpto 
              ? new Date(upcoming.validUpto) 
              : new Date('9999-12-31');
            validUpto.setHours(23, 59, 59, 999);

            const checkDate = new Date(currentDate);
            checkDate.setHours(12, 0, 0, 0);

            if (checkDate >= effectiveFrom && checkDate <= validUpto) {
              assignedShift = upcoming.shift;
              isCurrentShift = false;
              isUpcomingShift = true;
              break; // Use the first matching upcoming shift
            }
          }
        }

        shifts.push({
          date: dateStr,
          day: dayName,
          shift: assignedShift,
          isCurrentShift,
          isUpcomingShift
        });

        currentDate.setDate(currentDate.getDate() + 1);
      }

      return shifts;
    };

    // Build response data
    const shiftData = employees.map(emp => ({
      employeeId: emp.employeeId,
      name: emp.name,
      designation: emp.designation,
      department: emp.department ? {
        _id: emp.department._id,
        name: emp.department.name
      } : null,
      shifts: processShiftData(emp, parsedStart, parsedEnd)
    }));

    // Group by department and shift for summary
    const summary = {};
    accessInfo.departments.forEach(dept => {
      summary[dept.name] = {
        departmentId: dept._id,
        'Shift A (06:00-14:30)': {},
        'Shift B (14:00-22:30)': {},
        'Shift C (22:00-06:30)': {},
        'General (09:00-17:30)': {},
        'Not Assigned': {}
      };
    });

   // Populate summary
shiftData.forEach(emp => {
  if (!emp.department) {
    console.warn(`Employee ${emp.employeeId} has no department`);
    return;
  }
  
  const deptName = emp.department.name;
  
  // Ensure department exists in summary
  if (!summary[deptName]) {
    console.warn(`Department "${deptName}" not found in summary. Available: ${Object.keys(summary).join(', ')}`);
    return;
  }
  
  emp.shifts.forEach(shiftInfo => {
    const shift = shiftInfo.shift;
    
    // Map shift to valid key, default to 'Not Assigned'
    const validShifts = [
      'Shift A (06:00-14:30)',
      'Shift B (14:00-22:30)',
      'Shift C (22:00-06:30)',
      'General (09:00-17:30)',
      'General (09:00-17:30)',
            'Not Assigned'
    ];
    
    const shiftKey = validShifts.includes(shift) ? shift : 'Not Assigned';
    
    // Initialize date entry if it doesn't exist
    if (!summary[deptName][shiftKey][shiftInfo.date]) {
      summary[deptName][shiftKey][shiftInfo.date] = {
        date: shiftInfo.date,
        day: shiftInfo.day,
        employees: []
      };
    }
    
    // Add employee to the date entry
    summary[deptName][shiftKey][shiftInfo.date].employees.push({
      employeeId: emp.employeeId,
      name: emp.name,
      designation: emp.designation,
      isCurrentShift: shiftInfo.isCurrentShift,
      isUpcomingShift: shiftInfo.isUpcomingShift
    });
  });
});

    res.json({
      employeeId: user.employeeId,
      userName: user.name,
      accessibleDepartments: accessInfo.departmentNames,
      dateRange: {
        start: startDate,
        end: endDate
      },
      detailedData: shiftData,
      summary: summary
    });

  } catch (err) {
    console.error('Error fetching shift viewer data:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET: Fetch shift summary for a specific date
router.get('/shift-viewer/date-summary/:date', auth, async (req, res) => {
  try {
    const { date } = req.params;
    const { departmentId } = req.query;

    // Validate user access
    const user = await Employee.findById(req.user.id).select('employeeId name');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const accessInfo = await getAccessibleDepartments(user.employeeId);
    if (!accessInfo) {
      return res.status(403).json({ message: 'Access denied to shift viewer' });
    }

    // Validate date
    const targetDate = new Date(date + 'T12:00:00.000Z');
    if (isNaN(targetDate.getTime())) {
      return res.status(400).json({ message: 'Invalid date format' });
    }

    // Build query
    let departmentFilter = { $in: accessInfo.departmentIds };
    if (departmentId) {
      if (!mongoose.Types.ObjectId.isValid(departmentId)) {
        return res.status(400).json({ message: 'Invalid department ID' });
      }
      if (!accessInfo.departmentIds.some(id => id.toString() === departmentId)) {
        return res.status(403).json({ message: 'Access denied to this department' });
      }
      departmentFilter = departmentId;
    }

    // Fetch employees
    const employees = await Employee.find({
      department: departmentFilter,
      status: 'Working'
    })
    .select('employeeId name designation department shift shiftEffectiveFrom shiftValidUpto upcomingShifts')
    .populate('department', 'name')
    .lean();

    // Categorize by shift
    const shiftCategories = {
      'Shift A (06:00-14:30)': [],
      'Shift B (14:00-22:30)': [],
      'Shift C (22:00-06:30)': [],
      'General (09:00-17:30)': [],
      'Not Assigned': []
    };

    employees.forEach(emp => {
      let assignedShift = 'Not Assigned';
      let shiftSource = null;

      // Check current shift
      if (emp.shift && emp.shiftEffectiveFrom) {
        const effectiveFrom = new Date(emp.shiftEffectiveFrom);
        effectiveFrom.setHours(0, 0, 0, 0);
        const validUpto = emp.shiftValidUpto 
          ? new Date(emp.shiftValidUpto) 
          : new Date('9999-12-31');
        validUpto.setHours(23, 59, 59, 999);

        if (targetDate >= effectiveFrom && targetDate <= validUpto) {
          assignedShift = emp.shift;
          shiftSource = 'current';
        }
      }

      // Check upcoming shifts (override current if applicable)
      if (emp.upcomingShifts && emp.upcomingShifts.length > 0) {
        for (const upcoming of emp.upcomingShifts) {
          const effectiveFrom = new Date(upcoming.effectiveFrom);
          effectiveFrom.setHours(0, 0, 0, 0);
          const validUpto = upcoming.validUpto 
            ? new Date(upcoming.validUpto) 
            : new Date('9999-12-31');
          validUpto.setHours(23, 59, 59, 999);

          if (targetDate >= effectiveFrom && targetDate <= validUpto) {
            assignedShift = upcoming.shift;
            shiftSource = 'upcoming';
            break;
          }
        }
      }

      const category = shiftCategories[assignedShift] ? assignedShift : 'Not Assigned';
      shiftCategories[category].push({
        employeeId: emp.employeeId,
        name: emp.name,
        designation: emp.designation,
        department: emp.department ? emp.department.name : 'Unknown',
        shiftSource
      });
    });

    res.json({
      date: date,
      day: targetDate.toLocaleDateString('en-US', { weekday: 'long' }),
      departmentFilter: departmentId || 'All Accessible Departments',
      shifts: shiftCategories,
      totalEmployees: employees.length
    });

  } catch (err) {
    console.error('Error fetching date summary:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// ==================== LEAVE BALANCE MANAGEMENT ROUTES ====================
// Add these routes to your employees.js file

// GET: Fetch all employees with leave balances (optimized for leave management)
router.get('/leave-balances', auth, role(['Admin', 'HOD', 'CEO']), async (req, res) => {
  try {
    const { search, departmentId } = req.query;
    
    let query = { status: 'Working' };
    
    // Department filter
    if (departmentId && mongoose.Types.ObjectId.isValid(departmentId)) {
      query.department = departmentId;
    }
    
    // Search filter
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { employeeId: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }
    
    const employees = await Employee.find(query)
      .select('employeeId name email designation department employeeType paidLeaves medicalLeaves unpaidLeavesTaken restrictedHolidays compensatoryLeaves maternityClaims paternityClaims')
      .populate('department', 'name')
      .lean();
    
    // Format department (handle array)
    const formattedEmployees = employees.map(emp => ({
      ...emp,
      departmentName: Array.isArray(emp.department) && emp.department.length > 0
        ? emp.department[0].name
        : emp.department?.name || 'No Department'
    }));
    
    console.log(`✅ Fetched ${formattedEmployees.length} employees for leave balance management`);
    res.json(formattedEmployees);
  } catch (err) {
    console.error('Error fetching leave balances:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// PATCH: Update leave balances for a single employee
router.patch('/:id/leave-balances', auth, role(['Admin', 'HOD', 'CEO']), async (req, res) => {
  try {
    const { id } = req.params;
    const { paidLeaves, medicalLeaves, restrictedHolidays, compensatoryLeaves, unpaidLeavesTaken } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid employee ID format' });
    }

    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Authorization check for HOD
    if (req.user.loginType === 'HOD') {
      const user = await Employee.findById(req.user.id).select('department').lean();
      if (!user || !user.department) {
        return res.status(400).json({ message: 'HOD department not found' });
      }
      const userDepts = Array.isArray(user.department) 
        ? user.department.map(d => d.toString()) 
        : [user.department.toString()];
      const empDept = employee.department ? employee.department.toString() : null;
      if (!empDept || !userDepts.includes(empDept)) {
        return res.status(403).json({ message: 'Not authorized to update leave balances for this employee' });
      }
    }

    // Update only provided fields with validation
    if (paidLeaves !== undefined) {
      employee.paidLeaves = Math.max(0, Number(paidLeaves));
    }
    if (medicalLeaves !== undefined) {
      employee.medicalLeaves = Math.max(0, Number(medicalLeaves));
    }
    if (restrictedHolidays !== undefined) {
      employee.restrictedHolidays = Math.max(0, Number(restrictedHolidays));
    }
    if (compensatoryLeaves !== undefined) {
      employee.compensatoryLeaves = Math.max(0, Number(compensatoryLeaves));
    }
    if (unpaidLeavesTaken !== undefined) {
      employee.unpaidLeavesTaken = Math.max(0, Number(unpaidLeavesTaken));
    }

    await employee.save();

    // Audit logging
    try {
      await Audit.create({
        action: 'update_leave_balances',
        user: req.user.id,
        details: `Updated leave balances for employee ${employee.employeeId} - CL: ${employee.paidLeaves}, ML: ${employee.medicalLeaves}`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }

    console.log(`✅ Updated leave balances for employee ${employee.employeeId}`);
    
    const updatedEmployee = await Employee.findById(id)
      .select('employeeId name email designation department employeeType paidLeaves medicalLeaves unpaidLeavesTaken restrictedHolidays compensatoryLeaves')
      .populate('department', 'name')
      .lean();

    res.json(updatedEmployee);
  } catch (err) {
    console.error('Error updating leave balances:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// POST: Bulk update leave balances
router.post('/leave-balances/bulk-update', auth, role(['Admin', 'CEO']), async (req, res) => {
  try {
    const { employeeIds, updates } = req.body;

    if (!Array.isArray(employeeIds) || employeeIds.length === 0) {
      return res.status(400).json({ message: 'Employee IDs array is required' });
    }

    if (!updates || typeof updates !== 'object') {
      return res.status(400).json({ message: 'Updates object is required' });
    }

    // Validate all employee IDs
    const invalidIds = employeeIds.filter(id => !mongoose.Types.ObjectId.isValid(id));
    if (invalidIds.length > 0) {
      return res.status(400).json({ message: `Invalid employee IDs: ${invalidIds.join(', ')}` });
    }

    const results = {
      success: [],
      failed: []
    };

    for (const empId of employeeIds) {
      try {
        const employee = await Employee.findById(empId);
        if (!employee) {
          results.failed.push({ employeeId: empId, reason: 'Employee not found' });
          continue;
        }

        // Apply updates (additive)
        if (updates.paidLeaves !== undefined && updates.paidLeaves !== 0) {
          employee.paidLeaves = Math.max(0, (employee.paidLeaves || 0) + Number(updates.paidLeaves));
        }
        if (updates.medicalLeaves !== undefined && updates.medicalLeaves !== 0) {
          employee.medicalLeaves = Math.max(0, (employee.medicalLeaves || 0) + Number(updates.medicalLeaves));
        }
        if (updates.restrictedHolidays !== undefined && updates.restrictedHolidays !== 0) {
          employee.restrictedHolidays = Math.max(0, (employee.restrictedHolidays || 0) + Number(updates.restrictedHolidays));
        }
        if (updates.compensatoryLeaves !== undefined && updates.compensatoryLeaves !== 0) {
          employee.compensatoryLeaves = Math.max(0, (employee.compensatoryLeaves || 0) + Number(updates.compensatoryLeaves));
        }

        await employee.save();
        results.success.push({
          employeeId: employee.employeeId,
          name: employee.name,
          newBalances: {
            paidLeaves: employee.paidLeaves,
            medicalLeaves: employee.medicalLeaves,
            restrictedHolidays: employee.restrictedHolidays,
            compensatoryLeaves: employee.compensatoryLeaves
          }
        });

        // Audit logging
        try {
          await Audit.create({
            action: 'bulk_update_leave_balances',
            user: req.user.id,
            details: `Bulk updated leave balances for employee ${employee.employeeId}`,
          });
        } catch (auditErr) {
          console.warn('Audit logging failed:', auditErr.message);
        }
      } catch (err) {
        results.failed.push({ 
          employeeId: empId, 
          reason: err.message 
        });
      }
    }

    console.log(`✅ Bulk update completed: ${results.success.length} success, ${results.failed.length} failed`);
    
    res.json({
      message: 'Bulk update completed',
      totalProcessed: employeeIds.length,
      successCount: results.success.length,
      failedCount: results.failed.length,
      results
    });
  } catch (err) {
    console.error('Error in bulk update:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET: Export leave balances to CSV/JSON
router.get('/leave-balances/export', auth, role(['Admin', 'HOD', 'CEO']), async (req, res) => {
  try {
    const { format = 'json', departmentId } = req.query;
    
    let query = { status: 'Working' };
    
    if (departmentId && mongoose.Types.ObjectId.isValid(departmentId)) {
      query.department = departmentId;
    }
    
    const employees = await Employee.find(query)
      .select('employeeId name email designation department employeeType paidLeaves medicalLeaves unpaidLeavesTaken restrictedHolidays compensatoryLeaves maternityClaims paternityClaims')
      .populate('department', 'name')
      .sort({ name: 1 })
      .lean();
    
    // Format data
    const formattedData = employees.map(emp => ({
      employeeId: emp.employeeId || 'N/A',
      name: emp.name || 'N/A',
      email: emp.email || 'N/A',
      designation: emp.designation || 'N/A',
      department: Array.isArray(emp.department) && emp.department.length > 0
        ? emp.department[0].name
        : emp.department?.name || 'No Department',
      employeeType: emp.employeeType || 'N/A',
      paidLeaves: emp.paidLeaves || 0,
      medicalLeaves: emp.medicalLeaves || 0,
      unpaidLeavesTaken: emp.unpaidLeavesTaken || 0,
      restrictedHolidays: emp.restrictedHolidays || 0,
      compensatoryLeaves: emp.compensatoryLeaves || 0,
      maternityClaims: emp.maternityClaims || 0,
      paternityClaims: emp.paternityClaims || 0
    }));

    if (format === 'csv') {
      // Generate CSV
      const headers = [
        'Employee ID', 'Name', 'Email', 'Designation', 'Department', 
        'Employee Type', 'Paid Leaves (CL)', 'Medical Leaves', 
        'Unpaid Leaves', 'Restricted Holidays', 'Compensatory Leaves',
        'Maternity Claims', 'Paternity Claims'
      ];
      
      const csvRows = [
        headers.join(','),
        ...formattedData.map(emp => [
          emp.employeeId,
          `"${emp.name}"`,
          emp.email,
          `"${emp.designation}"`,
          `"${emp.department}"`,
          emp.employeeType,
          emp.paidLeaves,
          emp.medicalLeaves,
          emp.unpaidLeavesTaken,
          emp.restrictedHolidays,
          emp.compensatoryLeaves,
          emp.maternityClaims,
          emp.paternityClaims
        ].join(','))
      ];
      
      const csv = csvRows.join('\n');
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=leave_balances_${new Date().toISOString().split('T')[0]}.csv`);
      return res.send(csv);
    }
    
    // Default JSON response
    res.json({
      exportDate: new Date().toISOString(),
      totalEmployees: formattedData.length,
      data: formattedData
    });
  } catch (err) {
    console.error('Error exporting leave balances:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET: Leave balance summary/statistics
router.get('/leave-balances/summary', auth, role(['Admin', 'HOD', 'CEO']), async (req, res) => {
  try {
    const { departmentId } = req.query;
    
    let query = { status: 'Working' };
    
    if (departmentId && mongoose.Types.ObjectId.isValid(departmentId)) {
      query.department = departmentId;
    }
    
    const employees = await Employee.find(query)
      .select('paidLeaves medicalLeaves unpaidLeavesTaken restrictedHolidays compensatoryLeaves employeeType')
      .lean();
    
    const summary = {
      totalEmployees: employees.length,
      byEmployeeType: {},
      totalLeaves: {
        paidLeaves: 0,
        medicalLeaves: 0,
        unpaidLeavesTaken: 0,
        restrictedHolidays: 0,
        compensatoryLeaves: 0
      },
      averages: {
        paidLeaves: 0,
        medicalLeaves: 0,
        unpaidLeavesTaken: 0,
        restrictedHolidays: 0,
        compensatoryLeaves: 0
      }
    };
    
    employees.forEach(emp => {
      // By employee type
      if (!summary.byEmployeeType[emp.employeeType]) {
        summary.byEmployeeType[emp.employeeType] = {
          count: 0,
          totalPaidLeaves: 0,
          totalMedicalLeaves: 0
        };
      }
      summary.byEmployeeType[emp.employeeType].count++;
      summary.byEmployeeType[emp.employeeType].totalPaidLeaves += emp.paidLeaves || 0;
      summary.byEmployeeType[emp.employeeType].totalMedicalLeaves += emp.medicalLeaves || 0;
      
      // Total leaves
      summary.totalLeaves.paidLeaves += emp.paidLeaves || 0;
      summary.totalLeaves.medicalLeaves += emp.medicalLeaves || 0;
      summary.totalLeaves.unpaidLeavesTaken += emp.unpaidLeavesTaken || 0;
      summary.totalLeaves.restrictedHolidays += emp.restrictedHolidays || 0;
      summary.totalLeaves.compensatoryLeaves += emp.compensatoryLeaves || 0;
    });
    
    // Calculate averages
    if (employees.length > 0) {
      summary.averages.paidLeaves = (summary.totalLeaves.paidLeaves / employees.length).toFixed(2);
      summary.averages.medicalLeaves = (summary.totalLeaves.medicalLeaves / employees.length).toFixed(2);
      summary.averages.unpaidLeavesTaken = (summary.totalLeaves.unpaidLeavesTaken / employees.length).toFixed(2);
      summary.averages.restrictedHolidays = (summary.totalLeaves.restrictedHolidays / employees.length).toFixed(2);
      summary.averages.compensatoryLeaves = (summary.totalLeaves.compensatoryLeaves / employees.length).toFixed(2);
    }
    
    res.json(summary);
  } catch (err) {
    console.error('Error generating leave balance summary:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// POST: Reset leave balances (Admin only - for yearly reset)
router.post('/leave-balances/reset', auth, role(['Admin']), async (req, res) => {
  try {
    const { resetType, employeeIds } = req.body;
    
    if (!['paidLeaves', 'medicalLeaves', 'restrictedHolidays', 'all'].includes(resetType)) {
      return res.status(400).json({ message: 'Invalid reset type' });
    }
    
    let query = { status: 'Working' };
    
    if (employeeIds && Array.isArray(employeeIds) && employeeIds.length > 0) {
      query._id = { $in: employeeIds };
    }
    
    const updateFields = {};
    
    switch (resetType) {
      case 'paidLeaves':
        updateFields.paidLeaves = 12; // Default annual allocation
        updateFields.lastLeaveReset = new Date();
        break;
      case 'medicalLeaves':
        updateFields.medicalLeaves = 7; // Default annual allocation
        updateFields.lastMedicalReset = new Date();
        break;
      case 'restrictedHolidays':
        updateFields.restrictedHolidays = 1; // Default annual allocation
        updateFields.lastRestrictedHolidayReset = new Date();
        break;
      case 'all':
        updateFields.paidLeaves = 12;
        updateFields.medicalLeaves = 7;
        updateFields.restrictedHolidays = 1;
        updateFields.unpaidLeavesTaken = 0;
        updateFields.lastLeaveReset = new Date();
        updateFields.lastMedicalReset = new Date();
        updateFields.lastRestrictedHolidayReset = new Date();
        break;
    }
    
    const result = await Employee.updateMany(query, { $set: updateFields });
    
    // Audit logging
    try {
      await Audit.create({
        action: 'reset_leave_balances',
        user: req.user.id,
        details: `Reset ${resetType} for ${result.modifiedCount} employees`,
      });
    } catch (auditErr) {
      console.warn('Audit logging failed:', auditErr.message);
    }
    
    console.log(`✅ Reset ${resetType} for ${result.modifiedCount} employees`);
    
    res.json({
      message: 'Leave balances reset successfully',
      resetType,
      employeesAffected: result.modifiedCount
    });
  } catch (err) {
    console.error('Error resetting leave balances:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

export default router;