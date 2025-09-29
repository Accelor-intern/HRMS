import express from 'express';
import OTClaim from '../models/OTClaim.js';
import Employee from '../models/Employee.js';
import Notification from '../models/Notification.js';
import Audit from '../models/Audit.js';
import Attendance from '../models/Attendance.js';
import auth from '../middleware/auth.js';
import role from '../middleware/role.js';
import Department from '../models/Department.js';
import { isHoliday } from '../utils/holidays.js';
const router = express.Router();

router.get('/unclaimed', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const eligibleDepartments = ['Production', 'Mechanical', 'AMETL','Testing'];
    const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
    
    // Check if user is eligible for OT
    const isEligible = eligibleDepartments.includes(user.department.name) &&
                     eligibleDesignations.includes(user.designation);
    
    if (!isEligible) {
      return res.json([]); // Return empty array for non-eligible employees
    }

    // Get attendance records with OT >= 60 minutes for the last 30 days
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    thirtyDaysAgo.setHours(0, 0, 0, 0);

    const attendanceRecords = await Attendance.find({
      employeeId: user.employeeId,
      logDate: { $gte: thirtyDaysAgo },
      ot: { $gte: 60 } // At least 1 hour OT
    }).sort({ logDate: -1 });

    // Get existing OT claims to filter out already claimed dates
    const existingClaims = await OTClaim.find({
      employeeId: user.employeeId,
      date: { $gte: thirtyDaysAgo }
    }).select('date');

    const claimedDates = new Set(
      existingClaims.map(claim => claim.date.toISOString().split('T')[0])
    );

    // Filter unclaimed records
    const unclaimedRecords = attendanceRecords
      .filter(record => {
        const recordDate = new Date(record.logDate).toISOString().split('T')[0];
        return !claimedDates.has(recordDate);
      })
      .map(record => {
        const logDate = new Date(record.logDate);
        const otHours = Math.floor(record.ot / 60);
        
        // Calculate claim deadline (next day 11:59 PM)
        const claimDeadline = new Date(logDate);
        claimDeadline.setDate(claimDeadline.getDate() + 1);
        claimDeadline.setHours(23, 59, 59, 999);
        
        const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        
        return {
          _id: record._id,
          date: logDate,
          day: dayNames[logDate.getDay()],
          hours: otHours,
          claimDeadline: claimDeadline,
          isExpired: new Date() > claimDeadline
        };
      });

    res.json(unclaimedRecords);
  } catch (err) {
    console.error('Error fetching unclaimed OT records:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Get claimed OT records (existing OT claims)
router.get('/claims/my-claims', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const otClaims = await OTClaim.find({
      employeeId: user.employeeId
    })
    .populate('department', 'name')
    .sort({ createdAt: -1 })
    .limit(50); // Limit to last 50 claims

    res.json({ otClaimRecords: otClaims });
  } catch (err) {
    console.error('Error fetching OT claims:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Submit OT (Updated)
router.post('/', auth, role(['Employee', 'HOD', 'Admin']), async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    if (!user.designation) {
      return res.status(400).json({ message: 'Employee designation is required' });
    }
    if (!user.department) {
      return res.status(400).json({ message: 'Employee department is required' });
    }

    const { date, hours, projectDetails } = req.body;
    if (!date || !hours || !projectDetails) {
      return res.status(400).json({ error: 'Date, hours, and project details are required' });
    }

    const otDate = new Date(date);
    if (isNaN(otDate.getTime())) return res.status(400).json({ error: 'Invalid date' });
    if (hours <= 0 || hours > 24) return res.status(400).json({ error: 'Hours must be between 0 and 24' });
    if (hours < 1) return res.status(400).json({ error: 'Hours must be at least 1' });

    const normalizeDate = (d) => {
      const date = new Date(d);
      return new Date(date.getFullYear(), date.getMonth(), date.getDate());
    };
    const normalizedOtDate = normalizeDate(otDate);
    const now = new Date();
    
    // Check if claim already exists
    const existingClaim = await OTClaim.findOne({
      employeeId: user.employeeId,
      date: normalizedOtDate
    });
    
    if (existingClaim) {
      return res.status(400).json({ error: 'OT claim already exists for this date' });
    }

    // Validate attendance record exists and has sufficient OT
    const attendanceRecord = await Attendance.findOne({
      employeeId: user.employeeId,
      logDate: { $gte: normalizedOtDate, $lte: normalizedOtDate },
    });
    
    if (!attendanceRecord) {
      return res.status(400).json({ error: 'No attendance recorded for this date' });
    }
    
    const recordedOtHours = Math.floor(attendanceRecord.ot / 60);
    if (hours > recordedOtHours) {
      return res.status(400).json({ error: `Claimed hours (${hours}) exceed recorded OT (${recordedOtHours})` });
    }

    const eligibleDepartments = ['Production', 'Mechanical', 'AMETL'];
    const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
    const isEligible = eligibleDepartments.includes(user.department.name) &&
                     eligibleDesignations.includes(user.designation);
    
    if (!isEligible) {
      return res.status(400).json({ error: 'You are not eligible for OT claims' });
    }

    // Check claim deadline (next day 11:59 PM)
    const claimDeadline = new Date(normalizedOtDate);
    claimDeadline.setDate(claimDeadline.getDate() + 1);
    claimDeadline.setHours(23, 59, 59, 999);

    if (now > claimDeadline) {
      return res.status(400).json({ error: 'OT claim deadline has passed (must be claimed by 11:59 PM next day)' });
    }

    // Calculate payment amount (eligible employees get payment)
    const paymentAmount = hours * 500 * 1.5; // Base rate * 1.5x multiplier

    // Determine approval workflow status
    const status = {
      hod: req.user.role === "Employee" ? "Pending" : req.user.role === "HOD" ? "Submitted" : "Approved",
      ceo: 'Pending',
      admin: 'Pending'
    };

    const otClaim = new OTClaim({
      employeeId: user.employeeId,
      employee: user._id,
      name: user.name,
      department: user.department._id,
      date: normalizedOtDate,
      hours,
      projectDetails,
      compensatoryHours: 0, // Only payment for eligible employees
      paymentAmount,
      status
    });

    await otClaim.save();

    // Send notifications based on user role
    if (req.user.role === 'HOD' || req.user.role === 'Admin') {
      const ceo = await Employee.findOne({ loginType: 'CEO' });
      if (ceo) {
        await Notification.create({ userId: ceo.employeeId, message: `New OT claim from ${user.name}` });
        if (global._io) global._io.to(ceo.employeeId).emit('notification', { message: `New OT claim from ${user.name}` });
      }
    } else {
      const hod = await Employee.findOne({ department: user.department._id, loginType: 'HOD' });
      if (hod) {
        await Notification.create({ userId: hod.employeeId, message: `New OT claim from ${user.name}` });
        if (global._io) global._io.to(hod.employeeId).emit('notification', { message: `New OT claim from ${user.name}` });
      }
    }

    await Audit.create({ 
      user: user.employeeId, 
      action: 'Submit OT', 
      details: `Submitted OT claim for ${hours} hours on ${otDate.toDateString()}` 
    });

    res.status(201).json(otClaim);
  } catch (err) {
    console.error('OT submit error:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


// Get OTs (existing function - no changes needed)
router.get('/', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    let query = {};
    const {
      employeeId,
      departmentId,
      status,
      fromDate,
      toDate,
      page = 1,
      limit = 10
    } = req.query;

    if (employeeId) {
      if (!/^[A-Za-z0-9]+$/.test(employeeId)) {
        return res.status(400).json({ message: 'Invalid Employee ID format' });
      }
      const employee = await Employee.findOne({ employeeId });
      if (!employee) {
        return res.status(404).json({ message: 'Employee not found' });
      }
      query.employeeId = employeeId;
    }

    if (departmentId && departmentId !== 'all') {
      const department = await Department.findById(departmentId);
      if (!department) {
        return res.status(404).json({ message: 'Department not found' });
      }
      query.department = departmentId;
    }

    if (req.user.role === 'Employee') {
      query.employeeId = user.employeeId;
    } else if (req.user.role === 'HOD') {
      query.department = user.department;
    }

    if (status && status !== 'all') {
      query.$or = [
        { 'status.hod': status },
        { 'status.ceo': status },
        { 'status.admin': status }
      ];
    }

    if (fromDate) {
      const startDate = new Date(fromDate);
      startDate.setHours(0, 0, 0, 0);
      query.date = { $gte: startDate };
    }

    if (toDate) {
      const endDate = new Date(toDate);
      endDate.setHours(23, 59, 59, 999);
      query.date = query.date || {};
      query.date.$lte = endDate;
    }

    const total = await OTClaim.countDocuments(query);
    const otClaims = await OTClaim.find(query)
      .populate('department', 'name')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.json({ otClaims, total });
  } catch (err) {
    console.error('Fetch OTs error:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Fix for the OT approval authorization issue
// Replace the approval route in your ot.js file with this corrected version:

router.put('/:id/approve', auth, role(['HOD', 'CEO', 'Admin']), async (req, res) => {
  try {
    const otClaim = await OTClaim.findById(req.params.id).populate('employee department');
    if (!otClaim) {
      return res.status(404).json({ message: 'OT claim not found' });
    }

    // Make sure to populate the user's department
    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { status, remarks } = req.body;
    const currentStage = req.user.role.toLowerCase();
    const validStatuses = req.user.role === 'Admin' ? ['Acknowledged'] : ['Approved', 'Rejected'];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: `Invalid status. Must be one of ${validStatuses.join(', ')}` });
    }

    if (otClaim.status[currentStage] !== 'Pending') {
      return res.status(400).json({ message: `OT claim is not pending ${currentStage.toUpperCase()} approval` });
    }

    if (status === 'Rejected' && ['hod', 'ceo'].includes(currentStage) && (!remarks || remarks.trim() === '')) {
      return res.status(400).json({ message: 'Remarks are required for rejection' });
    }

    // FIXED: Better authorization check for HOD
    if (req.user.role === 'HOD') {
      console.log('HOD Department Check:', {
        hodDepartmentId: user.department?._id?.toString(),
        claimDepartmentId: otClaim.department?._id?.toString(),
        hodDepartmentName: user.department?.name,
        claimDepartmentName: otClaim.department?.name
      });

      if (!user.department || !otClaim.department) {
        return res.status(403).json({ message: 'Department information missing for authorization' });
      }

      // Compare the ObjectIds properly
      if (user.department._id.toString() !== otClaim.department._id.toString()) {
        return res.status(403).json({ 
          message: `Not authorized to approve OT claims for ${otClaim.department.name} department. You can only approve claims for ${user.department.name} department.` 
        });
      }
    }

    // CEO validation - Fixed the variable name bug
    if (req.user.role === "CEO" && !["Approved", "Submitted"].includes(otClaim.status.hod)) {
      return res.status(400).json({ message: 'OT claim must be approved or submitted by HOD first' });
    }

    if (req.user.role === 'Admin' && otClaim.status.ceo !== 'Approved') {
      return res.status(400).json({ message: 'OT claim must be approved by CEO first' });
    }

    otClaim.status[currentStage] = status;
    if (status === 'Rejected' && ['hod', 'ceo'].includes(currentStage)) {
      otClaim.remarks = remarks;
    }

    // Handle workflow progression
    if (['Approved', 'Submitted'].includes(status) && currentStage === 'hod') {
      otClaim.status.ceo = 'Pending';
      const ceo = await Employee.findOne({ loginType: 'CEO' });
      if (ceo) {
        await Notification.create({ userId: ceo.employeeId, message: `OT claim from ${otClaim.name} awaiting CEO approval` });
        if (global._io) global._io.to(ceo.employeeId).emit('notification', { message: `OT claim from ${otClaim.name} awaiting CEO approval` });
      }
    } else if (status === 'Approved' && currentStage === 'ceo') {
      otClaim.status.admin = 'Pending';
      const admin = await Employee.findOne({ loginType: 'Admin' });
      if (admin) {
        await Notification.create({ userId: admin.employeeId, message: `OT claim from ${otClaim.name} awaiting Admin acknowledgment` });
        if (global._io) global._io.to(admin.employeeId).emit('notification', { message: `OT claim from ${otClaim.name} awaiting Admin acknowledgment` });
      }
    } else if (status === 'Acknowledged' && currentStage === 'admin') {
      // Final approval - add payment/compensation to employee account
      const employee = await Employee.findById(otClaim.employee);
      if (employee && otClaim.paymentAmount > 0) {
        console.log(`Adding payment of ₹${otClaim.paymentAmount} for employee ${employee.employeeId}`);
        
        await Audit.create({ 
          user: 'system', 
          action: 'OT Payment', 
          details: `Added OT payment of ₹${otClaim.paymentAmount} for employee ${employee.employeeId}` 
        });
      }
    }

    await otClaim.save();
    await Audit.create({ user: user.employeeId, action: `${status} OT`, details: `${status} OT claim for ${otClaim.name}` });

    // Notify employee
    const employee = await Employee.findById(otClaim.employee);
    if (employee) {
      await Notification.create({ userId: employee.employeeId, message: `Your OT claim has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}` });
      if (global._io) global._io.to(employee.employeeId).emit('notification', { message: `Your OT claim has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}` });
    }

    res.json(otClaim);
  } catch (err) {
    console.error('OT approval error:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Also add a debug route to check department relationships:
router.get('/debug/departments', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    const allClaims = await OTClaim.find().populate('department employee');
    
    res.json({
      currentUser: {
        id: user._id,
        name: user.name,
        role: req.user.role,
        department: user.department
      },
      sampleClaims: allClaims.slice(0, 3).map(claim => ({
        id: claim._id,
        employee: claim.employee?.name,
        department: claim.department,
        status: claim.status
      }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;