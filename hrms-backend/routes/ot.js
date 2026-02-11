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
import { sendPushNotification } from '../utils/fcmHelper.js';

const router = express.Router();

// ============================================
// SHIFT CONFIGURATION
// ============================================
const SHIFT_CONFIG = {
  'General (09:00-17:30)': { 
    shiftStart: '09:00', 
    shiftEnd: '17:30',
    shiftDurationMinutes: 510,
    breakMinutes: 30 
  },
  'Shift A (06:00-14:30)': { 
    shiftStart: '06:00', 
    shiftEnd: '14:30',
    shiftDurationMinutes: 510,
    breakMinutes: 30 
  },
  'Shift B (14:00-22:30)': { 
    shiftStart: '14:00', 
    shiftEnd: '22:30',
    shiftDurationMinutes: 510,
    breakMinutes: 30 
  },
  'Shift C (22:00-06:30)': { 
    shiftStart: '22:00', 
    shiftEnd: '06:30',
    shiftDurationMinutes: 510,
    breakMinutes: 30,
    isNightShift: true 
  },
};

const STANDARD_SHIFT_MINUTES = 510;

// ============================================
// YEARLY HOLIDAYS DEFINITION
// ============================================
const YEARLY_HOLIDAYS = [
  { date: '01-26', name: 'Republic Day' },
  { date: '03-04', name: 'Holi' },
  { date: '08-15', name: 'Independence Day' },
  { date: '10-02', name: 'Gandhi Jayanti' },
  { date: '11-07', name: 'Diwali' },
  { date: '11-09', name: 'Vishwakarma Day' },
  { date: '11-24', name: 'Guru Nanak Jayanti' }
];

const ELIGIBLE_DEPARTMENTS = [
  'Production', 
  'Mechanical', 
  'AMETL', 
  'Testing', 
  'Inspection'
];

const ELIGIBLE_DESIGNATIONS = [
  'Technician', 
  'Sr. Technician', 
  'Junior Engineer'
];

const SPECIAL_ELIGIBLE_IDS = ['23001', '21003', '23010'];
const SUNDAY_ONLY_ELIGIBLE_IDS = ['16001'];

// ============================================
// HELPER FUNCTIONS
// ============================================

const timeToMinutes = (timeStr) => {
  if (!timeStr) return 0;
  const parts = timeStr.split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
};

/**
 * Check if a date is Sunday
 */
const isSunday = (dateObj) => {
  return dateObj.getUTCDay() === 0;
};

/**
 * Check if a date is a yearly holiday
 */
const isYearlyHoliday = (dateObj) => {
  const monthDay = String(dateObj.getUTCMonth() + 1).padStart(2, '0') + '-' + 
                   String(dateObj.getUTCDate()).padStart(2, '0');
  return YEARLY_HOLIDAYS.find(holiday => holiday.date === monthDay);
};

/**
 * ============================================
 * FIXED OT CALCULATION LOGIC
 * ============================================
 * Calculate OT from attendance record with Sunday and Holiday support
 * 
 * CRITICAL FIX:
 * - For early arrivals (before shift start): Use shift start time (no credit for early arrival)
 * - For late arrivals (after shift start): Floor to hour (avoid double penalty)
 * 
 * Returns { otMinutes, otHours, totalWorkedMinutes, isSpecialDay, specialDayType }
 */
const calculateOTFromAttendance = (attendance, user, dateObj) => {
  if (!attendance || !attendance.timeIn || !attendance.timeOut) {
    return { 
      otMinutes: 0, 
      otHours: 0, 
      totalWorkedMinutes: 0,
      isSpecialDay: false,
      specialDayType: null
    };
  }

  // Check if it's Sunday or Holiday
  const isSundayDate = isSunday(dateObj);
  const holidayInfo = isYearlyHoliday(dateObj);
  const isSpecialDay = isSundayDate || !!holidayInfo;
  const specialDayType = isSundayDate ? 'Sunday' : (holidayInfo ? holidayInfo.name : null);

  const inMins = timeToMinutes(attendance.timeIn);
  const outMins = timeToMinutes(attendance.timeOut);
  
  // Calculate total worked minutes
  let totalWorkedMinutes;
  
  // Handle overnight shifts
  if (outMins < inMins) {
    totalWorkedMinutes = (24 * 60 - inMins) + outMins;
  } else {
    totalWorkedMinutes = outMins - inMins;
  }

  // ============================================
  // SPECIAL DAY LOGIC (SUNDAY/HOLIDAY)
  // ============================================
  if (isSpecialDay) {
    // For Sunday and Holidays: All working hours are OT (in whole hours)
    const wholeHours = Math.floor(totalWorkedMinutes / 60);
    
    console.log(`🌟 SPECIAL DAY (${specialDayType}) - Full hours count as OT:`);
    console.log(`   Time In: ${attendance.timeIn}, Time Out: ${attendance.timeOut}`);
    console.log(`   Total Worked: ${totalWorkedMinutes} mins = ${wholeHours} hours (floored)`);
    
    return {
      otMinutes: wholeHours * 60,
      otHours: wholeHours,
      totalWorkedMinutes,
      isSpecialDay: true,
      specialDayType,
      shiftDurationMinutes: 0, // Not applicable for special days
      currentShift: attendance.currentShift || 'General (09:00-17:30)'
    };
  }

  // ============================================
  // REGULAR DAY LOGIC - FIXED
  // ============================================
  
  // Determine shift
  let currentShift = attendance.currentShift || 'General (09:00-17:30)';
  
  // Check if user has a custom shift assigned
  if (user && user.shift && SHIFT_CONFIG[user.shift]) {
    if (
      user.shiftEffectiveFrom &&
      (!user.shiftValidUpto || new Date(user.shiftValidUpto) >= dateObj) &&
      new Date(user.shiftEffectiveFrom) <= dateObj
    ) {
      currentShift = user.shift;
    }
  }

  const config = SHIFT_CONFIG[currentShift] || SHIFT_CONFIG['General (09:00-17:30)'];
  const shiftDurationMinutes = config.shiftDurationMinutes || STANDARD_SHIFT_MINUTES;

  // Parse shift start and end times
  const shiftStartMins = timeToMinutes(config.shiftStart);
  const shiftEndMins = timeToMinutes(config.shiftEnd);

  // ============================================
  // CRITICAL FIX: Handle early vs late arrivals
  // ============================================
  let effectiveInMins;
  
  if (inMins < shiftStartMins) {
    // EARLY ARRIVAL: Use shift start time (no credit for arriving early)
    effectiveInMins = shiftStartMins;
    console.log(`📊 EARLY ARRIVAL DETECTED:`);
    console.log(`   Actual Time In: ${attendance.timeIn} (${inMins} mins)`);
    console.log(`   Shift Start: ${config.shiftStart} (${shiftStartMins} mins)`);
    console.log(`   Effective Time In: ${config.shiftStart} (no credit for early arrival)`);
  } else {
    // LATE ARRIVAL: Floor to hour (avoid double penalty since late penalty exists)
    const flooredHour = Math.floor(inMins / 60);
    effectiveInMins = flooredHour * 60;
    console.log(`📊 LATE/ON-TIME ARRIVAL:`);
    console.log(`   Actual Time In: ${attendance.timeIn} (${inMins} mins)`);
    console.log(`   Floored Time In: ${Math.floor(flooredHour)}:00 (${effectiveInMins} mins)`);
  }
  
  // Recalculate total worked minutes from effective time-in
  let effectiveWorkedMinutes;
  if (outMins < effectiveInMins) {
    effectiveWorkedMinutes = (24 * 60 - effectiveInMins) + outMins;
  } else {
    effectiveWorkedMinutes = outMins - effectiveInMins;
  }

  // OT is work beyond shift duration
  const otMinutesTotal = Math.max(0, effectiveWorkedMinutes - shiftDurationMinutes);
  const wholeOTHours = Math.floor(otMinutesTotal / 60);

  console.log(`📊 REGULAR DAY OT Calculation:`);
  console.log(`   Time Out: ${attendance.timeOut} (${outMins} mins)`);
  console.log(`   Effective Worked: ${effectiveWorkedMinutes} mins`);
  console.log(`   Shift Duration: ${shiftDurationMinutes} mins`);
  console.log(`   OT: ${otMinutesTotal} mins = ${wholeOTHours} hours (floored)`);

  return {
    otMinutes: wholeOTHours * 60,
    otHours: wholeOTHours,
    totalWorkedMinutes: effectiveWorkedMinutes,
    isSpecialDay: false,
    specialDayType: null,
    shiftDurationMinutes,
    currentShift
  };
};

const checkOTEligibility = (user, date) => {
  if (SPECIAL_ELIGIBLE_IDS.includes(user.employeeId)) {
    return true;
  }
  
  if (SUNDAY_ONLY_ELIGIBLE_IDS.includes(user.employeeId)) {
    const dayOfWeek = new Date(date).getUTCDay();
    const isSundayDate = dayOfWeek === 0;
    const isHol = isHoliday(new Date(date));
    return isSundayDate || isHol;
  }
  
  const hasDepartment = Array.isArray(user.department)
    ? user.department.some(dept => ELIGIBLE_DEPARTMENTS.includes(dept.name))
    : ELIGIBLE_DEPARTMENTS.includes(user.department?.name);
  const hasDesignation = ELIGIBLE_DESIGNATIONS.includes(user.designation);
  
  return hasDepartment && hasDesignation;
};

// ============================================
// ROUTES
// ============================================

// GET /ot/unclaimed
router.get('/unclaimed', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    console.log(`Fetching unclaimed OT for employee: ${user.employeeId}`);

    let isEligible = false;

    if (SPECIAL_ELIGIBLE_IDS.includes(user.employeeId)) {
      isEligible = true;
    } else if (SUNDAY_ONLY_ELIGIBLE_IDS.includes(user.employeeId)) {
      isEligible = true;
    } else {
      const hasDepartment = user.department && (
        Array.isArray(user.department)
          ? user.department.some(dept => ELIGIBLE_DEPARTMENTS.includes(dept.name))
          : ELIGIBLE_DEPARTMENTS.includes(user.department.name)
      );
      const hasDesignation = ELIGIBLE_DESIGNATIONS.includes(user.designation);
      isEligible = hasDepartment && hasDesignation;
    }

    if (!isEligible) {
      console.log(`Employee ${user.employeeId} not eligible for OT`);
      return res.json([]);
    }

    const now = new Date();
    
    const yesterday = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - 1,
      0, 0, 0, 0
    ));

    // Fetch attendance records
    const attendanceRecords = await Attendance.find({
      employeeId: user.employeeId,
      logDate: yesterday,
      timeIn: { $exists: true, $ne: null },
      timeOut: { $exists: true, $ne: null }
    });

    console.log(`Found ${attendanceRecords.length} attendance records for ${user.employeeId} on ${yesterday.toISOString()}`);

    const unclaimedRecords = [];

    for (const record of attendanceRecords) {
      // Calculate OT with FIXED logic
      const otCalc = calculateOTFromAttendance(record, user, record.logDate);
      
      if (otCalc.otHours < 1) {
        continue;
      }

      const existingClaim = await OTClaim.findOne({
        employeeId: user.employeeId,
        date: record.logDate,
      });

      if (existingClaim) {
        continue;
      }

      if (SUNDAY_ONLY_ELIGIBLE_IDS.includes(user.employeeId)) {
        const dayOfWeek = new Date(record.logDate).getUTCDay();
        const isSundayDate = dayOfWeek === 0;
        const isHol = isHoliday(new Date(record.logDate));
        
        if (!isSundayDate && !isHol) {
          continue;
        }
      }

      const claimDeadline = new Date(record.logDate);
      claimDeadline.setUTCDate(claimDeadline.getUTCDate() + 1);
      claimDeadline.setUTCHours(23, 59, 59, 999);

      const isExpired = now > claimDeadline;

      const dayName = new Date(record.logDate).toLocaleDateString('en-US', { 
        weekday: 'long',
        timeZone: 'UTC'
      });

      unclaimedRecords.push({
        date: record.logDate,
        day: dayName,
        hours: otCalc.otHours,
        claimDeadline: claimDeadline,
        isExpired: isExpired,
        timeIn: record.timeIn,
        timeOut: record.timeOut,
        currentShift: otCalc.currentShift,
        totalWorkedMinutes: otCalc.totalWorkedMinutes,
        isSpecialDay: otCalc.isSpecialDay,
        specialDayType: otCalc.specialDayType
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

// GET /ot/claims/my-claims
router.get('/claims/my-claims', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    thirtyDaysAgo.setHours(0, 0, 0, 0);

    const otClaims = await OTClaim.find({
      employeeId: user.employeeId,
      createdAt: { $gte: thirtyDaysAgo }
    })
    .populate('department', 'name')
    .sort({ createdAt: -1 })
    .limit(10);

    res.json({ otClaimRecords: otClaims });
  } catch (err) {
    console.error('Error fetching OT claims:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// ============================================
// POST /ot - Submit new OT claim (UPDATED WITH FIXED LOGIC)
// ============================================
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

    const otDate = new Date(date);
    if (isNaN(otDate.getTime())) return res.status(400).json({ error: 'Invalid date' });
    if (hours <= 0 || hours > 24) return res.status(400).json({ error: 'Hours must be between 0 and 24' });
    if (hours < 1) return res.status(400).json({ error: 'Hours must be at least 1' });

    const now = new Date();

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

    // Fetch attendance record
    const attendanceRecord = await Attendance.findOne({
      employeeId: user.employeeId,
      logDate: normalizedDate
    });

    if (!attendanceRecord) {
      return res.status(400).json({ error: 'No attendance recorded for this date' });
    }

    if (!attendanceRecord.timeIn || !attendanceRecord.timeOut) {
      return res.status(400).json({ error: 'Incomplete attendance record (missing timeIn or timeOut)' });
    }

    // ============================================
    // CALCULATE OT WITH FIXED LOGIC
    // ============================================
    const otCalc = calculateOTFromAttendance(attendanceRecord, user, normalizedDate);
    const calculatedOtHours = otCalc.otHours;

    console.log(`📊 OT Claim Validation for ${user.employeeId}:`);
    console.log(`   Date: ${normalizedDate.toISOString()}`);
    console.log(`   Is Special Day: ${otCalc.isSpecialDay} (${otCalc.specialDayType || 'N/A'})`);
    console.log(`   Time In: ${attendanceRecord.timeIn}, Time Out: ${attendanceRecord.timeOut}`);
    console.log(`   Total Worked: ${otCalc.totalWorkedMinutes} mins`);
    console.log(`   Calculated OT: ${calculatedOtHours} hours`);
    console.log(`   Claimed Hours: ${hours}`);

    if (hours > calculatedOtHours) {
      return res.status(400).json({ 
        error: `Claimed hours (${hours}) exceed calculated OT (${calculatedOtHours} hours). Total worked: ${Math.floor(otCalc.totalWorkedMinutes/60)}h ${otCalc.totalWorkedMinutes%60}m${otCalc.isSpecialDay ? ' (Special Day: ' + otCalc.specialDayType + ')' : ', Shift: ' + otCalc.shiftDurationMinutes + ' mins'}.`
      });
    }

    // Check eligibility
    const isEligible = checkOTEligibility(user, normalizedDate);

    if (!isEligible) {
      return res.status(400).json({ error: 'You are not eligible for OT claims' });
    }

    if (normalizedDate > now) {
      return res.status(400).json({ error: 'Cannot claim OT for future dates' });
    }

    const maxLookbackDays = 90;
    const oldestAllowedDate = new Date(now);
    oldestAllowedDate.setDate(oldestAllowedDate.getDate() - maxLookbackDays);

    if (normalizedDate < oldestAllowedDate) {
      return res.status(400).json({ 
        error: `Cannot claim OT for dates older than ${maxLookbackDays} days` 
      });
    }

    // ============================================
    // UPDATE ATTENDANCE RECORD WITH CALCULATED OT
    // ============================================
    if (attendanceRecord.ot !== otCalc.otMinutes) {
      attendanceRecord.ot = otCalc.otMinutes;
      attendanceRecord.otEligible = isEligible;
      await attendanceRecord.save();
      console.log(`   ✅ Updated attendance.ot to ${otCalc.otMinutes} mins`);
    }

    const paymentAmount = hours * 500 * 1.5;

    const status = {
      hod: req.user.role === "Employee" ? "Pending" : req.user.role === "HOD" ? "Submitted" : "Approved",
      ceo: 'Pending',
      admin: 'Pending'
    };

    const departmentId = Array.isArray(user.department) 
      ? user.department[0]._id 
      : user.department._id;

    const otClaim = new OTClaim({
      employeeId: user.employeeId,
      employee: user._id,
      name: user.name,
      department: departmentId,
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
        await Notification.create({ 
          userId: ceo.employeeId, 
          message: `New OT claim from ${user.name}` 
        });
        
        if (global._io) {
          global._io.to(ceo.employeeId).emit('notification', { 
            message: `New OT claim from ${user.name}` 
          });
        }
        
        if (ceo.fcmToken) {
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
      const hod = await Employee.findOne({ 
        department: departmentId, 
        loginType: 'HOD' 
      });
      if (hod) {
        await Notification.create({ 
          userId: hod.employeeId, 
          message: `New OT claim from ${user.name}` 
        });
        
        if (global._io) {
          global._io.to(hod.employeeId).emit('notification', { 
            message: `New OT claim from ${user.name}` 
          });
        }
        
        if (hod.fcmToken) {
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
      details: `Submitted OT claim for ${hours} hours on ${normalizedDate.toDateString()}${otCalc.isSpecialDay ? ' (' + otCalc.specialDayType + ')' : ''}` 
    });

    res.status(201).json(otClaim);
  } catch (err) {
    console.error('OT submit error:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


// ============================================
// GET /ot - Get all OT claims (UPDATED WITH SEARCH BY NAME)
// ============================================
router.get('/', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    let query = {};
    const {
      employeeId,
      searchTerm,
      departmentId,
      status,
      fromDate,
      toDate,
      page = 1,
      limit = 10,
      sortOrder = 'asc'
    } = req.query;

    // Search by name or employee ID
    if (searchTerm && searchTerm.trim()) {
      const searchRegex = new RegExp(searchTerm.trim(), 'i');
      
      // Find employees matching the search term
      const matchingEmployees = await Employee.find({
        $or: [
          { name: searchRegex },
          { employeeId: searchRegex }
        ]
      }).select('employeeId');
      
      const matchingEmployeeIds = matchingEmployees.map(emp => emp.employeeId);
      
      if (matchingEmployeeIds.length > 0) {
        query.employeeId = { $in: matchingEmployeeIds };
      } else {
        // No matching employees, return empty result
        return res.json({ otClaims: [], total: 0 });
      }
    }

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
      if (Array.isArray(user.department) && user.department.length > 0) {
        query.department = { 
          $in: user.department.map(d => {
            return (d && d._id) ? d._id.toString() : d.toString();
          })
        };
      } else if (user.department) {
        query.department = (user.department._id) 
          ? user.department._id.toString() 
          : user.department.toString();
      } else {
        return res.status(400).json({ message: 'HOD has no assigned departments' });
      }
    } else if (req.user.role === 'CEO') {
      query['status.hod'] = { $in: ['Approved', 'Submitted'] };
    } else if (req.user.role === 'Admin') {
      // IMPORTANT: Admin can now view records after HOD approval (not just after CEO approval)
      // This allows Admin to see and sum up records early to avoid end-of-day chaos
      query['status.hod'] = { $in: ['Approved', 'Submitted'] };
    }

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
    
    // Build sort object based on sortOrder
    const sort = { date: sortOrder === 'asc' ? 1 : -1 };
    
    const otClaims = await OTClaim.find(query)
      .populate('department', 'name')
      .populate('employee', 'name employeeId')
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean();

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

// PUT /ot/:id/approve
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
          message: `Not authorized to approve OT claims for ${otClaim.department.name} department.` 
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
      otClaim.remarks = remarks || '';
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
        await Notification.create({ userId: ceo.employeeId, message: msg });
        if (global._io) {
          global._io.to(ceo.employeeId).emit('notification', { message: msg });
        }
        if (ceo.fcmToken) {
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
        await Notification.create({ userId: admin.employeeId, message: msg });
        if (global._io) {
          global._io.to(admin.employeeId).emit('notification', { message: msg });
        }
        if (admin.fcmToken) {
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
        await Audit.create({ 
          user: 'system', 
          action: 'OT Payment', 
          details: `Added OT payment of ₹${otClaim.paymentAmount} for employee ${employee.employeeId}` 
        });
      }
    }

    await otClaim.save();
    await Audit.create({ 
      user: user.employeeId, 
      action: `${status} OT`, 
      details: `${status} OT claim for ${otClaim.name}` 
    });

    const employee = await Employee.findById(otClaim.employee);
    if (employee) {
      const msg = `Your OT claim has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}${remarks ? ` with remarks: ${remarks}` : ''}`;
      await Notification.create({ userId: employee.employeeId, message: msg });
      if (global._io) {
        global._io.to(employee.employeeId).emit('notification', { message: msg });
      }
      if (employee.fcmToken) {
        let title = "OT Claim Status Update";
        if (status === "Approved" || status === "Acknowledged") {
          title = "OT Claim Approved ✅";
        } else if (status === "Rejected") {
          title = "OT Claim Rejected ❌";
        }
        await sendPushNotification(
          employee.fcmToken,
          title,
          `${status} by ${currentStage.toUpperCase()}${remarks ? ` - ${remarks}` : ''}`,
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

// Debug route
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

// Check if claim exists
router.get('/check-claim', auth, async (req, res) => {
  try {
    const { employeeId, date } = req.query;
    
    if (!date) {
      return res.status(400).json({ message: 'Date is required' });
    }

    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const targetEmployeeId = employeeId || user.employeeId;
    if (req.user.loginType === 'Employee' && targetEmployeeId !== user.employeeId) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    const normalizedDate = new Date(Date.UTC(
      new Date(date).getUTCFullYear(),
      new Date(date).getUTCMonth(),
      new Date(date).getUTCDate()
    ));

    const existingClaim = await OTClaim.findOne({
      employeeId: targetEmployeeId,
      date: normalizedDate
    });

    res.json({ exists: !!existingClaim, claim: existingClaim });
  } catch (err) {
    console.error('Error checking OT claim:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// POST /api/ot/recalculate-ot
router.post('/recalculate-ot', auth, async (req, res) => {
  try {
    const { date } = req.body;
    
    if (!date) {
      return res.status(400).json({ error: 'Date is required' });
    }

    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const normalizedDate = new Date(Date.UTC(
      new Date(date).getUTCFullYear(),
      new Date(date).getUTCMonth(),
      new Date(date).getUTCDate()
    ));

    const attendance = await Attendance.findOne({
      employeeId: user.employeeId,
      logDate: normalizedDate
    });

    if (!attendance) {
      return res.status(404).json({ error: 'No attendance record found' });
    }

    if (!attendance.timeIn || !attendance.timeOut) {
      return res.status(400).json({ error: 'Incomplete attendance record' });
    }

    const otCalc = calculateOTFromAttendance(attendance, user, normalizedDate);
    const isEligible = checkOTEligibility(user, normalizedDate);

    attendance.ot = otCalc.otMinutes;
    attendance.otEligible = isEligible;
    await attendance.save();

    res.json({
      success: true,
      ot: otCalc.otMinutes,
      otHours: otCalc.otHours,
      otEligible: isEligible,
      totalWorkedMinutes: otCalc.totalWorkedMinutes,
      shiftDurationMinutes: otCalc.shiftDurationMinutes,
      isSpecialDay: otCalc.isSpecialDay,
      specialDayType: otCalc.specialDayType,
      message: 'OT recalculated successfully'
    });

  } catch (err) {
    console.error('OT recalculation error:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// ============================================
// POST /api/ot/calculate-ot-from-punches
// UPDATED WITH SUNDAY & HOLIDAY LOGIC
// ============================================
router.post('/calculate-ot-from-punches', auth, async (req, res) => {
  try {
    const { date } = req.body;
    
    if (!date) {
      return res.status(400).json({ error: 'Date is required' });
    }

    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const normalizedDate = new Date(Date.UTC(
      new Date(date).getUTCFullYear(),
      new Date(date).getUTCMonth(),
      new Date(date).getUTCDate()
    ));

    const attendance = await Attendance.findOne({
      employeeId: user.employeeId,
      logDate: normalizedDate
    });

    if (!attendance) {
      return res.status(404).json({ error: 'No attendance record found for this date' });
    }

    if (!attendance.timeIn || !attendance.timeOut) {
      return res.status(400).json({ 
        error: 'Incomplete attendance record',
        hasTimeIn: !!attendance.timeIn,
        hasTimeOut: !!attendance.timeOut
      });
    }

    // Calculate OT with FIXED logic (early arrival = use shift start time)
    const otCalc = calculateOTFromAttendance(attendance, user, normalizedDate);
    const isEligible = checkOTEligibility(user, normalizedDate);
    const paymentAmount = otCalc.otHours * 500 * 1.5;

    const totalWorkedHours = Math.floor(otCalc.totalWorkedMinutes / 60);
    const totalWorkedMins = otCalc.totalWorkedMinutes % 60;

    console.log(`📊 OT Calculation Response for ${user.employeeId}:`);
    console.log(`   Date: ${normalizedDate.toISOString()}`);
    console.log(`   Is Special Day: ${otCalc.isSpecialDay} (${otCalc.specialDayType || 'N/A'})`);
    console.log(`   Time In: ${attendance.timeIn}, Time Out: ${attendance.timeOut}`);
    console.log(`   Total Worked: ${totalWorkedHours}h ${totalWorkedMins}m`);
    console.log(`   OT: ${otCalc.otMinutes} mins = ${otCalc.otHours} hours`);
    console.log(`   Payment: ₹${paymentAmount}`);

    // Update attendance record
    if (attendance.ot !== otCalc.otMinutes) {
      attendance.ot = otCalc.otMinutes;
      attendance.otEligible = isEligible;
      await attendance.save();
      console.log(`   ✅ Updated attendance.ot in database`);
    }

    res.json({
      success: true,
      attendance: {
        employeeId: attendance.employeeId,
        name: attendance.name,
        logDate: attendance.logDate,
        timeIn: attendance.timeIn,
        timeOut: attendance.timeOut,
        currentShift: otCalc.currentShift,
        status: attendance.status,
      },
      ot: otCalc.otMinutes,
      otHours: otCalc.otHours,
      otEligible: isEligible,
      paymentAmount,
      isSpecialDay: otCalc.isSpecialDay,
      specialDayType: otCalc.specialDayType,
      calculation: {
        timeInMinutes: timeToMinutes(attendance.timeIn),
        timeOutMinutes: timeToMinutes(attendance.timeOut),
        totalWorkedMinutes: otCalc.totalWorkedMinutes,
        totalWorkedFormatted: `${totalWorkedHours}h ${totalWorkedMins}m`,
        shiftDurationMinutes: otCalc.shiftDurationMinutes,
        shiftDurationFormatted: otCalc.shiftDurationMinutes > 0 
          ? `${Math.floor(otCalc.shiftDurationMinutes/60)}h ${otCalc.shiftDurationMinutes%60}m`
          : 'N/A (Special Day)',
        overtimeMinutes: otCalc.otMinutes,
        overtimeHours: otCalc.otHours
      }
    });

  } catch (err) {
    console.error('OT calculation error:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

export default router;