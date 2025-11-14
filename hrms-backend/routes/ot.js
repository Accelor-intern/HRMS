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
import { sendPushNotification } from '../utils/fcmHelper.js';


// GET /ot/unclaimed - Fetch unclaimed OT records for logged-in employee
router.get('/unclaimed', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    console.log(`Fetching unclaimed OT for employee: ${user.employeeId}`);

    // Eligibility check
    const specialEligibleIds = ['23001', '21003', '23010'];
    const sundayOnlyEligibleIds = ['16001'];
    const eligibleDepartments = ['Production', 'Mechanical', 'AMETL', 'Testing', 'Inspection'];
    const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];

    let isEligible = false;

    if (specialEligibleIds.includes(user.employeeId)) {
      isEligible = true;
    } else if (sundayOnlyEligibleIds.includes(user.employeeId)) {
      isEligible = true;
    } else {
      const hasDepartment = user.department && (
        Array.isArray(user.department)
          ? user.department.some(dept => eligibleDepartments.includes(dept.name))
          : eligibleDepartments.includes(user.department.name)
      );
      const hasDesignation = eligibleDesignations.includes(user.designation);
      isEligible = hasDepartment && hasDesignation;
    }

    if (!isEligible) {
      console.log(`Employee ${user.employeeId} not eligible for OT`);
      return res.json([]);
    }

    // Get current date in UTC (matching database format)
    const now = new Date();
    
    // Get yesterday's date at 00:00:00 UTC
    const yesterday = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - 1,
      0, 0, 0, 0
    ));

    // Fetch ONLY yesterday's attendance records (for dashboard - current unclaimed)
    const attendanceRecords = await Attendance.find({
      employeeId: user.employeeId,
      logDate: yesterday,
      ot: { $gt: 0 },
      otEligible: true,
    });

    console.log(`Found ${attendanceRecords.length} attendance records with OT for ${user.employeeId} on ${yesterday.toISOString()}`);

    const unclaimedRecords = [];

    for (const record of attendanceRecords) {
      // Check if claim already exists
      const existingClaim = await OTClaim.findOne({
        employeeId: user.employeeId,
        date: record.logDate,
      });

      if (existingClaim) {
        continue;
      }

      // For Sunday-only eligible employees
      if (sundayOnlyEligibleIds.includes(user.employeeId)) {
        const dayOfWeek = new Date(record.logDate).getUTCDay();
        const isSunday = dayOfWeek === 0;
        const isHol = isHoliday(new Date(record.logDate));
        
        if (!isSunday && !isHol) {
          continue;
        }
      }

      // Calculate claim deadline (next day 11:59 PM in UTC)
      const claimDeadline = new Date(record.logDate);
      claimDeadline.setUTCDate(claimDeadline.getUTCDate() + 1);
      claimDeadline.setUTCHours(23, 59, 59, 999);

      // Check if expired
      const isExpired = now > claimDeadline;

      // Convert OT minutes to hours
      const hours = record.ot / 60;

      // Get day name from logDate
      const dayName = new Date(record.logDate).toLocaleDateString('en-US', { 
        weekday: 'long',
        timeZone: 'UTC'
      });

      unclaimedRecords.push({
        date: record.logDate,
        day: dayName,
        hours: hours,
        claimDeadline: claimDeadline,
        isExpired: isExpired,
        timeIn: record.timeIn,
        timeOut: record.timeOut,
        currentShift: record.currentShift,
      });
    }

    console.log(`Unclaimed OT records for ${user.employeeId}:`, unclaimedRecords.length);

    res.json(unclaimedRecords);
  } catch (error) {
    console.error('Error fetching unclaimed OT:', error);
    res.status(500).json({ 
      error: 'Failed to fetch unclaimed OT records',
      message: error.message 
    });
  }
});

// Get claimed OT records (existing OT claims) - Last 30 days only
router.get('/claims/my-claims', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Get only last 30 days of claims
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    thirtyDaysAgo.setHours(0, 0, 0, 0);

    const otClaims = await OTClaim.find({
      employeeId: user.employeeId,
      createdAt: { $gte: thirtyDaysAgo }
    })
    .populate('department', 'name')
    .sort({ createdAt: -1 })
    .limit(10); // Show only last 10 recent claims

    res.json({ otClaimRecords: otClaims });
  } catch (err) {
    console.error('Error fetching OT claims:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.post('/', auth, role(['Employee', 'HOD', 'Admin']), async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');

    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    if (!user.designation) {
      return res.status(400).json({ message: 'Employee designation is required' });
    }
    if (!user.department || (Array.isArray(user.department) && user.department.length === 0)) {
      return res.status(400).json({ message: 'Employee department is required' });
    }

    const { date, hours, projectDetails } = req.body;
    if (!date || !hours || !projectDetails) {
      return res.status(400).json({ error: 'Date, hours, and project details are required' });
    }

    // Parse date as UTC
    const otDate = new Date(date);
    if (isNaN(otDate.getTime())) return res.status(400).json({ error: 'Invalid date' });
    if (hours <= 0 || hours > 24) return res.status(400).json({ error: 'Hours must be between 0 and 24' });
    if (hours < 1) return res.status(400).json({ error: 'Hours must be at least 1' });

    const now = new Date();

    // Normalize otDate to UTC midnight
    const normalizedDate = new Date(Date.UTC(
      otDate.getUTCFullYear(),
      otDate.getUTCMonth(),
      otDate.getUTCDate(),
      0, 0, 0, 0
    ));

    // Check if claim already exists
    const existingClaim = await OTClaim.findOne({
      employeeId: user.employeeId,
      date: normalizedDate,
    });

    if (existingClaim) {
      return res.status(400).json({ error: 'OT claim already exists for this date' });
    }

    // Validate attendance record exists
    const attendanceRecord = await Attendance.findOne({
      employeeId: user.employeeId,
      logDate: normalizedDate
    });

    if (!attendanceRecord) {
      return res.status(400).json({ error: 'No attendance recorded for this date' });
    }

    const recordedOtHours = Math.floor(attendanceRecord.ot / 60);
    if (hours > recordedOtHours) {
      return res.status(400).json({ error: `Claimed hours (${hours}) exceed recorded OT (${recordedOtHours})` });
    }

    // Check eligibility
    const eligibleDepartments = ['Production', 'Mechanical', 'AMETL','Testing','Inspection'];
    const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
    const specialEligibleIds = ['23001', '21003', '23010'];
    const sundayOnlyEligibleIds = ['16001'];

    let isEligible = false;

    if (specialEligibleIds.includes(user.employeeId)) {
      isEligible = true;
    } else if (sundayOnlyEligibleIds.includes(user.employeeId)) {
      const dayOfWeek = normalizedDate.getUTCDay();
      const isSunday = dayOfWeek === 0;
      const isHol = isHoliday(normalizedDate);
      isEligible = isSunday || isHol;
    } else {
      const hasDepartment = Array.isArray(user.department)
        ? user.department.some(dept => eligibleDepartments.includes(dept.name))
        : eligibleDepartments.includes(user.department.name);
      const hasDesignation = eligibleDesignations.includes(user.designation);
      isEligible = hasDepartment && hasDesignation;
    }

    if (!isEligible) {
      return res.status(400).json({ error: 'You are not eligible for OT claims' });
    }

    // Compute claim deadline: next day 11:59 PM UTC
    const claimDeadline = new Date(normalizedDate);
    claimDeadline.setUTCDate(claimDeadline.getUTCDate() + 1);
    claimDeadline.setUTCHours(23, 59, 59, 999);

    if (now > claimDeadline) {
      return res.status(400).json({ error: 'OT claim deadline has passed (must be claimed by 11:59 PM next day)' });
    }

    // Calculate payment amount
    const paymentAmount = hours * 500 * 1.5;

    // Determine approval workflow status
    const status = {
      hod: req.user.role === "Employee" ? "Pending" : req.user.role === "HOD" ? "Submitted" : "Approved",
      ceo: 'Pending',
      admin: 'Pending'
    };

    // Get department ID (handle array)
    const departmentId = Array.isArray(user.department) 
      ? user.department[0]._id 
      : user.department._id;

    // Save OT claim with normalized UTC date
    const otClaim = new OTClaim({
      employeeId: user.employeeId,
      employee: user._id,
      name: user.name,
      department: departmentId, // Use extracted department ID
      date: normalizedDate,
      hours,
      projectDetails,
      compensatoryHours: 0,
      paymentAmount,
      status
    });

    await otClaim.save();

    // Send notifications
    if (req.user.role === 'HOD' || req.user.role === 'Admin') {
      const ceo = await Employee.findOne({ loginType: 'CEO' });
      if (ceo) {
        // In-app
        await Notification.create({ 
          userId: ceo.employeeId, 
          message: `New OT claim from ${user.name}` 
        });
        
        // Socket.io
        if (global._io) {
          global._io.to(ceo.employeeId).emit('notification', { 
            message: `New OT claim from ${user.name}` 
          });
        }
        
        // 🔔 FCM PUSH
        if (ceo.fcmToken) {
          console.log(`📤 Sending FCM to CEO: New OT Claim from ${user.name}`);
          await sendPushNotification(
            ceo.fcmToken,
            "New OT Claim",
            `From: ${user.name} | Hours: ${hours}`,
            {
              type: "ot_claim_submitted",
              otClaimId: otClaim._id.toString(),
              employeeId: user.employeeId,
              hours: hours,
              action: "review"
            }
          );
        }
      }
    } else {
      // Find HOD by department ID
      const hod = await Employee.findOne({ 
        department: departmentId, 
        loginType: 'HOD' 
      });
     if (hod) {
        // In-app
        await Notification.create({ 
          userId: hod.employeeId, 
          message: `New OT claim from ${user.name}` 
        });
        
        // Socket.io
        if (global._io) {
          global._io.to(hod.employeeId).emit('notification', { 
            message: `New OT claim from ${user.name}` 
          });
        }
        
        // 🔔 FCM PUSH
        if (hod.fcmToken) {
          console.log(`📤 Sending FCM to HOD (${hod.name}): New OT Claim from ${user.name}`);
          await sendPushNotification(
            hod.fcmToken,
            "New OT Claim",
            `From: ${user.name} | Hours: ${hours}`,
            {
              type: "ot_claim_submitted",
              otClaimId: otClaim._id.toString(),
              employeeId: user.employeeId,
              hours: hours,
              action: "approve"
            }
          );
        }
      }
    }


    await Audit.create({ 
      user: user.employeeId, 
      action: 'Submit OT', 
      details: `Submitted OT claim for ${hours} hours on ${normalizedDate.toDateString()}` 
    });

    res.status(201).json(otClaim);
  } catch (err) {
    console.error('OT submit error:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// In your ot.js router file, update the GET '/' route:

router.get('/', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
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

    // Role-based filtering
    if (req.user.role === 'Employee') {
      query.employeeId = user.employeeId;
    } else if (req.user.role === 'HOD') {
      // HOD sees only their department claims
      if (Array.isArray(user.department) && user.department.length > 0) {
        // Extract ObjectId correctly whether populated or not
        query.department = { 
          $in: user.department.map(d => {
            // If populated, d will be an object with _id, otherwise it's already an ObjectId
            return (d && d._id) ? d._id.toString() : d.toString();
          })
        };
      } else if (user.department) {
        // Handle single department (populated or not)
        query.department = (user.department._id) 
          ? user.department._id.toString() 
          : user.department.toString();
      } else {
        return res.status(400).json({ message: 'HOD has no assigned departments' });
      }
    } else if (req.user.role === 'CEO') {
      // CEO only sees claims that are NOT rejected by HOD
      query['status.hod'] = { $in: ['Approved', 'Submitted'] };
    } else if (req.user.role === 'Admin') {
      // Admin only sees claims approved by CEO
      query['status.hod'] = { $in: ['Approved', 'Submitted'] };
      query['status.ceo'] = 'Approved';
    }

    // Additional status filter from frontend
    if (status && status !== 'all') {
      if (req.user.role === 'CEO') {
        query['status.ceo'] = status;
      } else if (req.user.role === 'Admin') {
        query['status.admin'] = status;
      } else {
        query.$or = [
          { 'status.hod': status },
          { 'status.ceo': status },
          { 'status.admin': status }
        ];
      }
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
      .populate('employee', 'name employeeId')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean();

    // Transform to ensure department name is always accessible
    const transformedClaims = otClaims.map(claim => ({
      ...claim,
      departmentName: claim.department?.name || 'Unknown'
    }));

    res.json({ otClaims: transformedClaims, total });
  } catch (err) {
    console.error('Fetch OTs error:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});
// Fix for the OT approval authorization issue
// Replace the approval route in your ot.js file with this corrected version:

// Replace the approval route with this updated version:
router.put('/:id/approve', auth, role(['HOD', 'CEO', 'Admin']), async (req, res) => {
  try {
    const otClaim = await OTClaim.findById(req.params.id).populate('employee department');
    if (!otClaim) {
      return res.status(404).json({ message: 'OT claim not found' });
    }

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

    if (req.user.role === 'HOD') {
      if (!user.department || !otClaim.department) {
        return res.status(403).json({ message: 'Department information missing for authorization' });
      }
   const hodDeptIds = Array.isArray(user.department)
  ? user.department.map(d => (d && d._id ? d._id.toString() : d.toString())).filter(Boolean)
  : user.department
  ? [user.department.toString()]
  : [];

if (!hodDeptIds.includes(otClaim.department._id.toString())) {
        return res.status(403).json({ 
          message: `Not authorized to approve OT claims for ${otClaim.department.name} department. You can only approve claims for ${user.department.name} department.` 
        });
      }
    }

    if (req.user.role === "CEO" && !["Approved", "Submitted"].includes(otClaim.status.hod)) {
      return res.status(400).json({ message: 'OT claim must be approved or submitted by HOD first' });
    }

    if (req.user.role === 'Admin' && otClaim.status.ceo !== 'Approved') {
      return res.status(400).json({ message: 'OT claim must be approved by CEO first' });
    }

    otClaim.status[currentStage] = status;
    if (status === 'Rejected' && ['hod', 'ceo'].includes(currentStage)) {
      otClaim.remarks = remarks || ''; // Save remarks on rejection
      if (currentStage === 'hod') {
        otClaim.status.ceo = 'N/A';
        otClaim.status.admin = 'N/A';
      } else if (currentStage === 'ceo') {
        otClaim.status.admin = 'N/A';
      }
    }

    if (['Approved', 'Submitted'].includes(status) && currentStage === 'hod') {
      otClaim.status.ceo = 'Pending';
      const ceo = await Employee.findOne({ loginType: 'CEO' });
      if (ceo) {
        const msg = `OT claim from ${otClaim.name} awaiting CEO approval`;
        
        // In-app
        await Notification.create({ 
          userId: ceo.employeeId, 
          message: msg 
        });
        
        // Socket.io
        if (global._io) {
          global._io.to(ceo.employeeId).emit('notification', { message: msg });
        }
        
        // 🔔 FCM PUSH
        if (ceo.fcmToken) {
          console.log(`📤 Sending FCM to CEO: OT Forwarded from HOD`);
          await sendPushNotification(
            ceo.fcmToken,
            "OT Claim - CEO Approval Required",
            `From: ${otClaim.name} | Approved by HOD`,
            {
              type: "ot_forwarded_to_ceo",
              otClaimId: otClaim._id.toString(),
              employeeName: otClaim.name,
              hours: otClaim.hours,
              action: "approve"
            }
          );
        }
      }
    } else if (status === 'Approved' && currentStage === 'ceo') {
      otClaim.status.admin = 'Pending';
      const admin = await Employee.findOne({ loginType: 'Admin' });
     if (admin) {
        const msg = `OT claim from ${otClaim.name} awaiting Admin acknowledgment`;
        
        // In-app
        await Notification.create({ 
          userId: admin.employeeId, 
          message: msg 
        });
        
        // Socket.io
        if (global._io) {
          global._io.to(admin.employeeId).emit('notification', { message: msg });
        }
        
        // 🔔 FCM PUSH
        if (admin.fcmToken) {
          console.log(`📤 Sending FCM to Admin: OT Forwarded from CEO`);
          await sendPushNotification(
            admin.fcmToken,
            "OT Claim - Admin Acknowledgment",
            `From: ${otClaim.name} | Approved by CEO`,
            {
              type: "ot_forwarded_to_admin",
              otClaimId: otClaim._id.toString(),
              employeeName: otClaim.name,
              hours: otClaim.hours,
              paymentAmount: otClaim.paymentAmount,
              action: "acknowledge"
            }
          );
        }
      }
    } else if (status === 'Acknowledged' && currentStage === 'admin') {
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

    const employee = await Employee.findById(otClaim.employee);
    if (employee) {
      const msg = `Your OT claim has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}${remarks ? ` with remarks: ${remarks}` : ''}`;
      
      // In-app
      await Notification.create({ 
        userId: employee.employeeId, 
        message: msg 
      });
      
      // Socket.io
      if (global._io) {
        global._io.to(employee.employeeId).emit('notification', { message: msg });
      }
      
      // 🔔 FCM PUSH TO EMPLOYEE
      if (employee.fcmToken) {
        let title = "OT Claim Status Update";
        let emoji = "ℹ️";
        
        if (status === "Approved" || status === "Acknowledged") {
          title = "OT Claim Approved ✅";
          emoji = "✅";
        } else if (status === "Rejected") {
          title = "OT Claim Rejected ❌";
          emoji = "❌";
        }
        
        console.log(`📤 Sending FCM to Employee (${employee.name}): OT ${status}`);
        await sendPushNotification(
          employee.fcmToken,
          title,
          `${emoji} ${status} by ${currentStage.toUpperCase()}${remarks ? ` - ${remarks}` : ''}`,
          {
            type: `ot_${status.toLowerCase()}`,
            otClaimId: otClaim._id.toString(),
            approverStage: currentStage,
            status: status,
            hours: otClaim.hours,
            paymentAmount: otClaim.paymentAmount,
            remarks: remarks || "No remarks"
          }
        );
      }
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