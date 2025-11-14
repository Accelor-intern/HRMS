import express from 'express';
import mongoose from 'mongoose';
import Attendance from '../models/Attendance.js';
import Employee from '../models/Employee.js';
import Leave from '../models/Leave.js';
import OD from '../models/OD.js';
import Department from '../models/Department.js';
import Notification from '../models/Notification.js';
import auth from '../middleware/auth.js';
import role from '../middleware/role.js';
import XLSX from 'xlsx';
import RawPunchlog from '../models/RawPunchlog.js';
import ApologyCount from '../models/ApologyCount.js';
import { sendPushNotification } from '../utils/fcmHelper.js';
const router = express.Router();
// Add this helper at the top of the file (after imports)
const safeSplit = (str) => str ? str.split(':').map(Number) : [0, 0];

const READ_ONLY_MANAGERS = ['24001', '23001', '23008'];
const NOTIFICATION_BYPASS_TARGET = '23006';
const HIDDEN_EMPLOYEE_IDS = ['T25012', '10001', '23006', '23005', '123456', '23009', '24022'];
// Updated SHIFT_CONFIG for routes
const SHIFT_CONFIG = {
  'General (09:00-17:30)': {
    firstHalfStart: '09:00',
    firstHalfLateWindow: '09:10',
    shiftEnd: '17:30',
    secondHalfStart: '13:30',
    secondHalfLateWindow: '13:40',
  },
  'Shift A (06:00-14:30)': {
    firstHalfStart: '06:00',
    firstHalfLateWindow: '06:10',
    shiftEnd: '14:30',
    secondHalfStart: '10:30',
    secondHalfLateWindow: '10:40',
  },
  'Shift B (14:00-22:30)': {
    firstHalfStart: '14:00',
    firstHalfLateWindow: '14:10',
    shiftEnd: '22:30',
    secondHalfStart: '18:00',
    secondHalfLateWindow: '18:10',
  },
  'Shift C (22:00-06:30)': {
    firstHalfStart: '22:00',
    firstHalfLateWindow: '22:10',
    shiftEnd: '06:30',
    secondHalfStart: '02:00',
    secondHalfLateWindow: '02:10',
  },
};

// Eligible departments and designations for OT
const ELIGIBLE_DEPARTMENTS = ['Production', 'Mechanical', 'AMETL','Testing','Inspection'];
const ELIGIBLE_DESIGNATIONS = ['Technician', 'Sr. Technician', 'Junior Engineer'];

// -----  NEW HELPER (add near the top of the file) -----
const toMins = (timeStr) => {
  if (!timeStr) return 0;
  const [h = 0, m = 0] = timeStr.split(':').map(Number);
  return h * 60 + m;
};

// router.get('/', auth, async (req, res) => {
//   try {
//     let filter = {};

//     // Apply role-based restrictions
//     if (req.user.loginType === 'Employee') {
//       filter = { employeeId: req.user.employeeId };
//     } else if (req.user.loginType === 'HOD') {
//       const user = await Employee.findById(req.user.id).populate('department');
//       if (!user.department?._id) {
//         return res.status(400).json({ message: 'HOD department not found' });
//       }
//       const employees = await Employee.find({ department: user.department._id }).select('employeeId');
//       filter = { employeeId: { $in: employees.map(e => e.employeeId) } };
//     }

//     // Apply employeeId filter if provided
//     if (req.query.employeeId) {
//       const employee = await Employee.findOne({ employeeId: req.query.employeeId });
//       if (!employee) {
//         return res.status(404).json({ message: 'Employee ID not found' });
//       }
//       if (req.query.departmentId) {
//         const department = await Department.findById(req.query.departmentId);
//         if (!department) {
//           return res.status(400).json({ message: 'Invalid department ID' });
//         }
//         if (!employee.department.equals(req.query.departmentId)) {
//           return res.status(400).json({ message: 'Employee does not belong to the selected department' });
//         }
//       }
//       filter.employeeId = req.query.employeeId;
//     } else if (req.query.departmentId) {
//       const department = await Department.findById(req.query.departmentId);
//       if (!department) {
//         return res.status(400).json({ message: 'Invalid department ID' });
//       }
//       const deptEmployees = await Employee.find({ department: req.query.departmentId }).select('employeeId');
//       if (deptEmployees.length === 0) {
//         return res.status(404).json({ message: 'No employees found in the selected department' });
//       }
//       filter.employeeId = { $in: deptEmployees.map(e => e.employeeId) };
//     }

//     // Apply name filter if provided
//     if (req.query.name) {
//       filter.name = { $regex: new RegExp(req.query.name, 'i') };
//     }

//     // Apply custom date range filter from frontend
//     if (req.query.fromDate) {
//       const fromDate = new Date(req.query.fromDate);
//       if (isNaN(fromDate)) {
//         return res.status(400).json({ message: 'Invalid fromDate format' });
//       }
//       const fromDateUTC = new Date(fromDate.getTime() - (5.5 * 60 * 60 * 1000));
//       fromDateUTC.setUTCHours(0, 0, 0, 0);
//       filter.logDate = { $gte: fromDateUTC };
//     }
//     if (req.query.toDate) {
//       const toDate = new Date(req.query.toDate);
//       if (isNaN(toDate)) {
//         return res.status(400).json({ message: 'Invalid toDate format' });
//       }
//       const toDateUTC = new Date(toDate.getTime() - (5.5 * 60 * 60 * 1000));
//       toDateUTC.setUTCHours(23, 59, 59, 999);
//       filter.logDate = filter.logDate ? { ...filter.logDate, $lte: toDateUTC } : { $lte: toDateUTC };
//     }

//     // Apply status filter
//     if (req.query.status && req.query.status !== 'all') {
//       filter.status = req.query.status;
//     }

//     console.log('Final filter being used:', JSON.stringify(filter, null, 2));
//     console.log('Status filter value:', req.query.status);
//     console.log('Date range:', {
//       fromDate: req.query.fromDate,
//       toDate: req.query.toDate || req.query.fromDate,
//     });

//     const attendance = await Attendance.find(filter).lean();

//     // Fetch employee data to determine shifts and OT eligibility
//     const employeeIds = [...new Set(attendance.map(record => record.employeeId))];
//     const employees = await Employee.find({ employeeId: { $in: employeeIds } })
//       .populate('department')
//       .lean();
//     const employeeMap = employees.reduce((map, emp) => {
//       map[emp.employeeId] = {
//         shift: emp.shift,
//         shiftEffectiveFrom: emp.shiftEffectiveFrom,
//         shiftValidUpto: emp.shiftValidUpto,
//         department: emp.department ? emp.department.name : 'Unknown',
//         designation: emp.designation,
//       };
//       return map;
//     }, {});

//     // Process attendance records to include shift and OT
//     const processedAttendance = attendance.map(record => {
//       const employee = employeeMap[record.employeeId] || {};
//       const logDate = new Date(record.logDate);
//       let currentShift = 'General (09:00-17:30)';

//       // Determine shift based on shiftEffectiveFrom and shiftValidUpto
//       if (
//         employee.shift &&
//         employee.shiftEffectiveFrom &&
//         (!employee.shiftValidUpto || new Date(employee.shiftValidUpto) >= logDate) &&
//         new Date(employee.shiftEffectiveFrom) <= logDate &&
//         Object.keys(SHIFT_CONFIG).includes(employee.shift)
//       ) {
//         currentShift = employee.shift;
//       } else {
//         console.warn(`Invalid or missing shift for employee ${record.employeeId} on ${logDate.toISOString().split('T')[0]}. Defaulting to General (09:00-17:30)`);
//       }

//       // Validate shift exists in SHIFT_CONFIG
//       if (!SHIFT_CONFIG[currentShift]) {
//         console.error(`Shift ${currentShift} not found in SHIFT_CONFIG for employee ${record.employeeId}`);
//         currentShift = 'General (09:00-17:30)'; // Fallback to default shift
//       }

//       // Determine OT eligibility
//       const isOtEligible =
//         ELIGIBLE_DEPARTMENTS.includes(employee.department) &&
//         ELIGIBLE_DESIGNATIONS.includes(employee.designation);

//       // Calculate OT
//       let ot = 0;
//       if (isOtEligible && record.timeIn && record.timeOut) {
//         const config = SHIFT_CONFIG[currentShift];
//         const [outHours, outMins] = record.timeOut.split(':').map(Number);
//         const [shiftEndHours, shiftEndMins] = config.shiftEnd.split(':').map(Number);
//         let outTotalMins = outHours * 60 + outMins;
//         const shiftEndTotalMins = shiftEndHours * 60 + shiftEndMins;

//         // Handle Shift C (overnight)
//         if (currentShift === 'Shift C (22:00-06:30)') {
//           if (outTotalMins < 12 * 60) {
//             outTotalMins += 24 * 60; // Adjust for next day
//           }
//           if (outTotalMins > (6 * 60 + 30)) {
//             ot = outTotalMins - (6 * 60 + 30);
//           }
//         } else {
//           if (outTotalMins > shiftEndTotalMins) {
//             ot = outTotalMins - shiftEndTotalMins;
//           }
//         }
//         ot = ot >= 60 ? Math.floor(ot / 60) * 60 : 0; // OT in hours, minimum 1 hour
//       }

//       // Update status based on timeIn and shift
//       let status = record.status;
//       if (record.timeIn) {
//         const config = SHIFT_CONFIG[currentShift];
//         const [inHours, inMins] = record.timeIn.split(':').map(Number);
//         const totalMins = inHours * 60 + inMins;
//         const shiftStartMins = parseInt(config.shiftStart.split(':')[0]) * 60 + parseInt(config.shiftStart.split(':')[1]);
//         const lateWindowMins = parseInt(config.lateArrivalWindow.split(':')[0]) * 60 + parseInt(config.lateArrivalWindow.split(':')[1]);
//         const afternoonStartMins = parseInt(config.afternoonStart.split(':')[0]) * 60 + parseInt(config.afternoonStart.split(':')[1]);
//         const afternoonLateWindowMins = parseInt(config.afternoonLateWindow.split(':')[0]) * 60 + parseInt(config.afternoonLateWindow.split(':')[1]);
//         const graceStartMins = parseInt(config.graceStart.split(':')[0]) * 60 + parseInt(config.graceStart.split(':')[1]);

//         if (totalMins >= shiftStartMins && totalMins <= lateWindowMins) {
//           status = `FN: Late Arrival${record.laApproval ? ` (${record.laApproval})` : ''}`;
//         } else if (totalMins > lateWindowMins && totalMins < afternoonStartMins) {
//           status = 'FN: Late Arrival';
//         } else if (totalMins >= afternoonStartMins && totalMins <= afternoonLateWindowMins) {
//           status = `AN: Late Arrival${record.laApproval ? ` (${record.laApproval})` : ''}`;
//         } else if (totalMins > afternoonLateWindowMins) {
//           status = 'AN: Late Arrival';
//         } else if (totalMins >= graceStartMins) {
//           status = 'Present';
//         }
//       }

//       return {
//         ...record,
//         currentShift,
//         otEligible: isOtEligible,
//         ot: ot > 0 ? ot : 0,
//         status,
//       };
//     });

//     // Log duplicates for debugging
//     const keyCounts = {};
//     processedAttendance.forEach((record) => {
//       const key = `${record.employeeId}-${new Date(record.logDate).toISOString().split('T')[0]}`;
//       keyCounts[key] = (keyCounts[key] || 0) + 1;
//       if (keyCounts[key] > 1) {
//         console.warn(`Duplicate attendance record found in backend for key: ${key}`, record);
//       }
//     });

//     console.log(`Fetched ${processedAttendance.length} attendance records for filter:`, filter);
//     res.json({ attendance: processedAttendance, total: processedAttendance.length });
//   } catch (err) {
//     console.error('Error fetching attendance:', err);
//     res.status(500).json({ message: 'Server error', error: err.message });
//   }
// });


// routes/attendance.js - REPLACE the GET '/' route

router.get('/', auth, async (req, res) => {
  try {
    console.log('\n=== 🚀 ATTENDANCE FETCH REQUEST DEBUG START ===');
    console.log('👤 User LoginType:', req.user?.loginType);
    console.log('🆔 User EmployeeID:', req.user?.employeeId);

    let filter = {};

    // ============================================
    // 🔥 NEW: MANAGER AUTHORIZATION
    // ============================================
    if (req.user.loginType === 'Employee') {
      // Check if this employee is also a manager
      const managedEmployees = await Employee.find({ 
        managerId: req.user.employeeId 
      }).select('employeeId');

      if (managedEmployees.length > 0) {
        console.log(`👔 User is a MANAGER managing ${managedEmployees.length} employees`);
        
        // Manager can see their own + subordinates' attendance
        const employeeIds = [
          req.user.employeeId,
          ...managedEmployees.map(e => e.employeeId)
        ];
        
        filter = { employeeId: { $in: employeeIds } };
      } else {
        // Regular employee - only their own
        filter = { employeeId: req.user.employeeId };
      }
      
      console.log('🎯 Filter for Employee/Manager:', filter);
    } 
    
    // HOD logic (unchanged)
    else if (req.user.loginType === 'HOD') {
      const user = await Employee.findById(req.user.id).populate('department');
      
      if (!user) {
        return res.status(400).json({ message: 'HOD user record not found' });
      }

      let departmentIds = [];

      if (Array.isArray(user.department)) {
        departmentIds = user.department.map(d => d._id);
      } else if (user.department?._id) {
        departmentIds = [user.department._id];
      }

      if (departmentIds.length === 0) {
        return res.status(400).json({ message: 'HOD department not found' });
      }

      const employees = await Employee.find({ 
        department: { $in: departmentIds } 
      }).select('employeeId');
      
      filter = { employeeId: { $in: employees.map(e => e.employeeId) } };
      console.log('🎯 Final filter for HOD:', JSON.stringify(filter, null, 2));
    }

    // ✅ FIX 3: FILTER OUT HIDDEN EMPLOYEES
    if (filter.employeeId && Array.isArray(filter.employeeId.$in)) {
      filter.employeeId.$in = filter.employeeId.$in.filter(
        id => !HIDDEN_EMPLOYEE_IDS.includes(id)
      );
    } else if (!filter.employeeId) {
      filter.employeeId = { $nin: HIDDEN_EMPLOYEE_IDS };
    } else if (HIDDEN_EMPLOYEE_IDS.includes(filter.employeeId)) {
      return res.json({ attendance: [], total: 0 });
    }

    // Apply other filters (employeeId, name, date, status)
    if (req.query.employeeId && req.query.employeeId.trim() !== '') {
      const employee = await Employee.findOne({ employeeId: req.query.employeeId });
      if (!employee) {
        return res.status(404).json({ message: 'Employee ID not found' });
      }
      filter.employeeId = req.query.employeeId;
    }

    if (req.query.name && req.query.name.trim() !== '') {
      filter.name = { $regex: new RegExp(req.query.name, 'i') };
    }

    if (req.query.fromDate) {
      const fromDate = new Date(req.query.fromDate);
      if (isNaN(fromDate.getTime())) {
        return res.status(400).json({ message: 'Invalid fromDate format' });
      }
      fromDate.setHours(0, 0, 0, 0);
      filter.logDate = { $gte: fromDate };
    }

    if (req.query.toDate) {
      const toDate = new Date(req.query.toDate);
      if (isNaN(toDate.getTime())) {
        return res.status(400).json({ message: 'Invalid toDate format' });
      }
      toDate.setHours(23, 59, 59, 999);
      filter.logDate = filter.logDate 
        ? { ...filter.logDate, $lte: toDate } 
        : { $lte: toDate };
    }

    if (req.query.status && req.query.status !== 'all') {
      filter.status = req.query.status;
    }

    console.log('\n✅ FINAL FILTER:', JSON.stringify(filter, null, 2));

  // With this optimized version:
const attendance = await Attendance.find(filter)
   .select('employeeId name logDate timeIn timeOut status currentShift laApproval laReason approvalReason rejectionReason ot')
  .sort({ logDate: 1 })// ✅ Sort by date descending
  .lean()
  .maxTimeMS(5000); // ✅ Add timeout
    console.log(`📂 Fetched ${attendance.length} attendance records`);

    // Process attendance (shift validation, OT calculation)
    const employeeIds = [...new Set(attendance.map(record => record.employeeId))];
    const employees = await Employee.find({ employeeId: { $in: employeeIds } })
      .populate('department')
      .lean();

    const employeeMap = employees.reduce((map, emp) => {
      map[emp.employeeId] = {
        shift: emp.shift,
        shiftEffectiveFrom: emp.shiftEffectiveFrom,
        shiftValidUpto: emp.shiftValidUpto,
        department: emp.department ? emp.department.name : 'Unknown',
        designation: emp.designation,
      };
      return map;
    }, {});

   const processedAttendance = attendance.map(record => {
  const employee = employeeMap[record.employeeId] || {};
  const logDate = new Date(record.logDate);
  logDate.setHours(0, 0, 0, 0);
  
  let currentShift = record.currentShift || 'General (09:00-17:30)';
  
  if (employee.shift && employee.shiftEffectiveFrom) {
    const effectiveFrom = new Date(employee.shiftEffectiveFrom);
    effectiveFrom.setHours(0, 0, 0, 0);
    
    const validUpto = employee.shiftValidUpto ? new Date(employee.shiftValidUpto) : null;
    if (validUpto) validUpto.setHours(23, 59, 59, 999);

    if (logDate >= effectiveFrom && (!validUpto || logDate <= validUpto)) {
      currentShift = employee.shift;
    }
  }

  const config = SHIFT_CONFIG[currentShift] || SHIFT_CONFIG['General (09:00-17:30)'];

  // ---- FIX: Calculate isOtEligible HERE, per employee ----
  const isOtEligible = 
    ELIGIBLE_DEPARTMENTS.includes(employee.department) &&
    ELIGIBLE_DESIGNATIONS.includes(employee.designation);

  // ---- OT calculation (safe) ----
  let ot = 0;
  if (isOtEligible && record.timeIn && record.timeOut) {
    const outMins = toMins(record.timeOut);
    const endMins = toMins(config.shiftEnd);

    if (currentShift.includes('Shift C')) {
      const adj = outMins < 12 * 60 ? 24 * 60 : 0;
      ot = Math.max(0, outMins + adj - (6 * 60 + 30)); // 06:30
    } else {
      ot = Math.max(0, outMins - endMins);
    }
    ot = ot >= 60 ? Math.floor(ot / 60) * 60 : 0; // Round down to nearest hour
  }

 // ---- ✅ FIXED: status re-calc with SECONDS & strict > comparison ----
// ---- ✅ FIXED: Late arrival starts from 09:01:00 onwards ----
let status = record.status;
if (record.timeIn) {
  // Parse time with seconds if available
  const [inHours, inMins, inSecs = 0] = record.timeIn.split(':').map(Number);
  const totalSeconds = inHours * 3600 + inMins * 60 + inSecs;

  // Parse config times (assume no seconds, so set to 0)
  const [startHours, startMins] = config.firstHalfStart.split(':').map(Number);
  const startSeconds = startHours * 3600 + startMins * 60; // 09:00:00 = 32400 seconds

  const [lateHours, lateMins] = config.firstHalfLateWindow.split(':').map(Number);
  const lateSeconds = lateHours * 3600 + lateMins * 60; // 09:01:00 = 32460 seconds

  const [afternoonStartHours, afternoonStartMins] = config.secondHalfStart.split(':').map(Number);
  const afternoonStartSeconds = afternoonStartHours * 3600 + afternoonStartMins * 60;

  const [afternoonLateHours, afternoonLateMins] = config.secondHalfLateWindow.split(':').map(Number);
  const afternoonLateSeconds = afternoonLateHours * 3600 + afternoonLateMins * 60;

  // ✅ FIX: Use >= for late window to allow 09:00:00 - 09:01:00 as on-time
  if (totalSeconds >= lateSeconds && totalSeconds < afternoonStartSeconds) {
    // Late if >= 09:01:00 and before afternoon start
    status = 'FN: Late Arrival';
  } else if (totalSeconds >= afternoonStartSeconds && totalSeconds <= afternoonLateSeconds) {
    // Afternoon late arrival window
    status = `AN: Late Arrival${record.laApproval ? ` (${record.laApproval})` : ''}`;
  } else if (totalSeconds > afternoonLateSeconds) {
    // Eventually late
    status = 'Eventually Late Arrival';
  }
  // ✅ If < 09:01:00 (i.e., 09:00:00 - 09:00:59) → remains "Present"
}

  return {
    ...record,
    currentShift,
    otEligible: isOtEligible,
    ot: ot > 0 ? ot : 0,
    status,
  };
});

    console.log(`✅ Returning ${processedAttendance.length} processed records`);
    res.json({ attendance: processedAttendance, total: processedAttendance.length });

  } catch (err) {
    console.error('🔥 ERROR in /attendance route:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.get('/absence-alerts', auth, role(['Admin']), async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const fiveDaysAgo = new Date(today);
    fiveDaysAgo.setDate(today.getDate() - 5);

    console.log(`Checking absence alerts from ${fiveDaysAgo.toISOString()} to ${today.toISOString()}`);

    const employees = await Employee.find({ status: 'Working' }).select('employeeId department');
    const alerts = [];

    for (const employee of employees) {
      const attendanceRecords = await Attendance.find({
        employeeId: employee.employeeId,
        logDate: { $gte: fiveDaysAgo, $lte: today },
        status: 'AWI',
      }).sort({ logDate: 1 }).lean();

      // Fetch approved leaves - FIX: Convert dates to Date objects
      const leaves = await Leave.find({
        employeeId: employee.employeeId,
        $or: [
          {
            leave_from: { 
              $lte: today.toISOString() 
            },
            leave_to: { 
              $gte: fiveDaysAgo.toISOString() 
            }
          }
        ]
      }).lean();

      // Filter leaves by approval status
      const approvedLeaves = leaves.filter(leave => {
        // Handle both nested status object and flat status
        if (leave.status && typeof leave.status === 'object') {
          return leave.status.ceo === 'Approved';
        }
        return leave.status === 'Approved';
      });

      // Fetch approved ODs
      const ods = await OD.find({
        employeeId: employee.employeeId,
        dateOut: { $lte: today },
        dateIn: { $gte: fiveDaysAgo },
      }).lean();

      // Filter ODs by approval status
      const approvedODs = ods.filter(od => {
        // Handle both nested status object and flat status
        if (od.status && typeof od.status === 'object') {
          return od.status.ceo === 'Approved';
        }
        return od.status === 'Approved';
      });

      // Create a map of approved leave/OD dates
      const approvedDates = new Set();

      approvedLeaves.forEach(leave => {
        // Parse leave dates properly
        let leaveFrom = new Date(leave.leave_from);
        let leaveTo = new Date(leave.leave_to);
        
        leaveFrom.setHours(0, 0, 0, 0);
        leaveTo.setHours(0, 0, 0, 0);

        let current = new Date(leaveFrom);
        while (current <= leaveTo) {
          approvedDates.add(current.toISOString().split('T')[0]);
          current.setDate(current.getDate() + 1);
        }
      });

      approvedODs.forEach(od => {
        let odFrom = new Date(od.dateOut);
        let odTo = new Date(od.dateIn);
        
        odFrom.setHours(0, 0, 0, 0);
        odTo.setHours(0, 0, 0, 0);

        let current = new Date(odFrom);
        while (current <= odTo) {
          approvedDates.add(current.toISOString().split('T')[0]);
          current.setDate(current.getDate() + 1);
        }
      });

      console.log(`Employee ${employee.employeeId}: ${attendanceRecords.length} AWI records, ${approvedDates.size} approved dates`);

      // Filter unapproved absences
      const unapprovedAbsences = attendanceRecords.filter(record => {
        const dateStr = new Date(record.logDate).toISOString().split('T')[0];
        return !approvedDates.has(dateStr);
      });

      console.log(`  └─ ${unapprovedAbsences.length} unapproved absences`);

      // Check for consecutive absences
      let consecutiveDays = 0;
      let lastDate = null;
      for (const record of unapprovedAbsences) {
        const currentDate = new Date(record.logDate);
        currentDate.setHours(0, 0, 0, 0);
        if (lastDate && (currentDate - lastDate) / (1000 * 60 * 60 * 24) === 1) {
          consecutiveDays++;
        } else {
          consecutiveDays = 1;
        }
        lastDate = currentDate;
      }

      console.log(`  └─ Max consecutive days: ${consecutiveDays}`);

      // Check if a warning notification was already sent for 3-day absence
      const warningSent = consecutiveDays >= 3 ? await Notification.findOne({
        userId: employee.employeeId,
        alertType: 'warning',
        createdAt: { $gte: fiveDaysAgo },
      }) : null;

      if (consecutiveDays === 3 && !warningSent) {
        alerts.push({
          employeeId: employee.employeeId,
          days: consecutiveDays,
        });
      } else if (consecutiveDays === 5) {
        alerts.push({
          employeeId: employee.employeeId,
          days: consecutiveDays,
        });
      }
    }

    console.log(`Found ${alerts.length} absence alerts`);
    res.json(alerts);
  } catch (err) {
    console.error('Error fetching absence alerts:', err);
    res.status(500).json({ message: 'Failed to fetch absence alerts', error: err.message });
  }
});
router.post('/send-absence-notification', auth, role(['Admin']), async (req, res) => {
  try {
    const { employeeId, alertType } = req.body;
    if (!employeeId || !['warning', 'termination'].includes(alertType)) {
      return res.status(400).json({ message: 'Invalid employeeId or alertType' });
    }

    const employee = await Employee.findOne({ employeeId }).populate('department');
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    if (alertType === 'warning') {
      await Notification.create({
        userId: employee.employeeId,
        message: `Warning: You have been absent without prior leave approval for 3 consecutive days. Please contact HR immediately.`,
        alertType: 'warning',
      });
      if (global._io) {
        global._io.to(employee.employeeId).emit('notification', {
          message: `Warning: You have been absent without prior leave approval for 3 consecutive days. Please contact HR immediately.`,
        });
      }
    } else if (alertType === 'termination') {
      const hod = await Employee.findOne({ department: employee.department._id, loginType: 'HOD' });
      const ceo = await Employee.findOne({ loginType: 'CEO' });

      await Notification.create([
        {
          userId: employee.employeeId,
          message: `Termination Notice: You have been absent without prior leave approval for 5 consecutive days. Your employment may be terminated. Please contact HR immediately.`,
          alertType: 'termination',
        },
        ...(hod ? [{
          userId: hod.employeeId,
          message: `Termination Notice: Employee ${employee.name} (${employee.employeeId}) has been absent without prior leave approval for 5 consecutive days.`,
          alertType: 'termination',
        }] : []),
        ...(ceo ? [{
          userId: ceo.employeeId,
          message: `Termination Notice: Employee ${employee.name} (${employee.employeeId}) has been absent without prior leave approval for 5 consecutive days.`,
          alertType: 'termination',
        }] : []),
      ]);

      if (global._io) {
        global._io.to(employee.employeeId).emit('notification', {
          message: `Termination Notice: You have been absent without prior leave approval for 5 consecutive days. Your employment may be terminated. Please contact HR immediately.`,
        });
        if (hod) {
          global._io.to(hod.employeeId).emit('notification', {
            message: `Termination Notice: Employee ${employee.name} (${employee.employeeId}) has been absent without prior leave approval for 5 consecutive days.`,
          });
        }
        if (ceo) {
          global._io.to(ceo.employeeId).emit('notification', {
            message: `Termination Notice: Employee ${employee.name} (${employee.employeeId}) has been absent without prior leave approval for 5 consecutive days.`,
          });
        }
      }
    }

    res.json({ message: 'Notification sent successfully' });
  } catch (err) {
    console.error('Error sending absence notification:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.get('/download', auth, async (req, res) => {
  try {
    // ✅ BUILD FILTER (same logic as GET /)
    let filter = {};

    if (req.user.loginType === 'Employee') {
      const managedEmployees = await Employee.find({ 
        managerId: req.user.employeeId 
      }).select('employeeId');

      if (managedEmployees.length > 0) {
        filter = { 
          employeeId: { 
            $in: [req.user.employeeId, ...managedEmployees.map(e => e.employeeId)] 
          } 
        };
      } else {
        filter = { employeeId: req.user.employeeId };
      }
    } else if (req.user.loginType === 'HOD') {
      const user = await Employee.findById(req.user.id).populate('department');
      const deptIds = Array.isArray(user.department) 
        ? user.department.map(d => d._id) 
        : [user.department._id];
      
      const employees = await Employee.find({ 
        department: { $in: deptIds } 
      }).select('employeeId');
      
      filter = { employeeId: { $in: employees.map(e => e.employeeId) } };
    }

    // Apply query filters
    if (req.query.employeeId?.trim()) {
      filter.employeeId = req.query.employeeId;
    }
    if (req.query.name?.trim()) {
      filter.name = { $regex: new RegExp(req.query.name, 'i') };
    }
    if (req.query.fromDate) {
      const fromDate = new Date(req.query.fromDate);
      fromDate.setHours(0, 0, 0, 0);
      filter.logDate = { $gte: fromDate };
    }
    if (req.query.toDate) {
      const toDate = new Date(req.query.toDate);
      toDate.setHours(23, 59, 59, 999);
      filter.logDate = filter.logDate 
        ? { ...filter.logDate, $lte: toDate } 
        : { $lte: toDate };
    }
    if (req.query.status && req.query.status !== 'all') {
      filter.status = req.query.status;
    }

    console.log('📥 Download filter:', filter);

    const attendance = await Attendance.find(filter).lean();

    // Process for Excel
    const employeeIds = [...new Set(attendance.map(r => r.employeeId))];
    const employees = await Employee.find({ employeeId: { $in: employeeIds } })
      .populate('department')
      .lean();

    const employeeMap = employees.reduce((m, e) => {
      m[e.employeeId] = {
        shift: e.shift,
        department: e.department?.name ?? 'Unknown',
        designation: e.designation,
      };
      return m;
    }, {});

    const rows = attendance.map(r => {
      const e = employeeMap[r.employeeId] || {};
      const cfg = SHIFT_CONFIG[e.shift] || SHIFT_CONFIG['General (09:00-17:30)'];
      
      return {
        'Employee ID': r.employeeId,
        'Name': r.name,
        'Date': new Date(r.logDate).toLocaleDateString('en-GB'),
        'Shift': e.shift || 'General (09:00-17:30)',
        'Time In': r.timeIn || '-',
        'Time Out': r.timeOut || '-',
        'Status': r.status,
        'Total': r.timeIn && r.timeOut 
          ? `${Math.floor((toMins(r.timeOut) - toMins(r.timeIn)) / 60)}h` 
          : '-',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
    const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' });

    res.setHeader(
      'Content-Disposition',
      'attachment; filename=Attendance_' + new Date().toISOString().split('T')[0] + '.xlsx'
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.send(buffer);

  } catch (err) {
    console.error('📥 Download error:', err);
    res.status(500).json({ message: 'Failed to generate Excel', error: err.message });
  }
});

// Helper function to calculate total time
function calculateTotalTime(timeIn, timeOut) {
  if (!timeIn || !timeOut) return '00:00';
  const [inHours, inMins] = timeIn.split(':').map(Number);
  const [outHours, outMins] = timeOut.split(':').map(Number);
  const totalMins = (outHours * 60 + outMins) - (inHours * 60 + inMins);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
}

router.post('/test', auth, async (req, res) => {
  try {
    const {
      
      UserID,
      LogDate,
     LogTime,
      Direction,
      processed,
      
    } = req.body;

    const newAttendance = new RawPunchlog({
     UserID,
      LogDate,
     LogTime,
      Direction,
      processed,
    });

    const savedAttendance = await newAttendance.save();
    res.status(201).json({
      message: 'Attendance record saved successfully',
      data: savedAttendance,
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server Error' });
  }
});
//OG Late Arrival Function whose refinement is going on!!!
// router.put('/:id', auth, async (req, res) => {
//   try {
//     const { status, laApproval, laReason, approvalReason, rejectionReason } = req.body;
//     if (!status && !laApproval && !laReason && !approvalReason && !rejectionReason) {
//       return res.status(400).json({ message: 'At least one field (status, laApproval, laReason, approvalReason, or rejectionReason) is required' });
//     }

//     const attendance = await Attendance.findById(req.params.id);
//     if (!attendance) {
//       return res.status(404).json({ message: 'Attendance record not found' });
//     }

//     // Log user and attendance details for debugging
//     console.log('User:', req.user);
//     console.log('Attendance:', attendance);

//     // Authorization check
//     if (['Employee', 'Intern'].includes(req.user.loginType) && attendance.employeeId !== req.user.employeeId) {
//       return res.status(403).json({ message: 'Unauthorized: Employees and Interns can only update their own records' });
//     } else if (req.user.loginType === 'HOD') {
//       const user = await Employee.findById(req.user.id).populate('department');
//       const employee = await Employee.findOne({ employeeId: attendance.employeeId });
//       if (!employee || !employee.department || !user.department?._id.equals(employee.department)) {
//         return res.status(403).json({ message: 'Unauthorized: HOD can only update records in their department' });
//       }// Restrict HOD from approving/rejecting their own late arrival
//   if (laApproval && ['Allowed', 'Denied'].includes(laApproval) && attendance.employeeId === req.user.employeeId) {
//     return res.status(403).json({ message: 'HOD cannot approve or reject their own late arrival request; please escalate to CEO' });
//   }
// } else if (req.user.loginType === 'CEO') {
//   const employee = await Employee.findOne({ employeeId: attendance.employeeId });
//   if (employee && employee.loginType === 'HOD' && laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
//     // Allow CEO to approve/reject HOD late arrivals
//   } else if (laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
//     return res.status(403).json({ message: 'Only the CEO can approve or reject late arrival requests for HODs' });
//   }
// } else if (!['Admin', 'Employee', 'Intern', 'HOD', 'CEO'].includes(req.user.loginType)) {
//   return res.status(403).json({ message: 'Unauthorized access' });
// }

//     // Validate status if provided using the model
//     if (status) {
//       const validStatuses = [
//         'Present', 'Absent', 'Half Day', 'Present (HD)', 'Present & Absent (HD)', 'Present(-)', 
//         'Present (HD: First Half)', 'Present (HD: Afternoon)', 'Present & Absent (HD: Afternoon)', 
//         'AWI', 'LA', 'FN: Late Arrival', 'AN: Late Arrival', 'FN: Present', 'FN: AWI & AN: LA', 
//         'FN: LA', 'Leave (Approved)', 'Leave (Approval Pending)', 'Leave (Approved) & Present (HD)', 
//         'Leave (Approval Pending) & Present (HD)', 'Leave (Approved) & Present (HD: Afternoon)', 
//         'Leave (Approval Pending) & Present (HD: Afternoon)', 'Present (OD: 9:00 to 5:30)', 
//         '- & OD: 09:15 to 13:54', 'OD: 13:00 to 17:30 & -', 'FN: Present & AN: AWI', 
//         'FN: Late Arrival & AN: Present', 'FN: Late Arrival & AN: AWI', 'FN: AWI & AN: Present', 
//         'FN: AWI & AN: Late Arrival', 'FN: AWI & AN: AWI', 'FN: Present & AN: Late Arrival', 
//         'FN: Late Arrival (Allowed)', 'FN: Late Arrival (Denied)', 'AN: Late Arrival (Allowed)', 
//         'AN: Late Arrival (Denied)', 'FN: Late Arrival (Allowed) & AN: Present', 
//         'FN: Late Arrival (Denied) & AN: Present', 'FN: Present & AN: Late Arrival (Allowed)', 
//         'FN: Present & AN: Late Arrival (Denied)', 'FN: Late Arrival (Allowed) & AN: AWI', 
//         'FN: Late Arrival (Denied) & AN: AWI', 'FN: AWI & AN: Late Arrival (Allowed)', 
//         'FN: AWI & AN: Late Arrival (Denied)', 'Leave (Approved) & FN: Present', 
//         'Leave (Approval Pending) & FN: Present', 'Leave (Approved) & AN: Present', 
//         'Leave (Approval Pending) & AN: Present', 'OD: 9:00 to 17:30 & FN: Present', 
//         'OD: 9:00 to 17:30 & AN: Present','FN: Late Arrival (Approval Pending) & AN: Present', 'FN: LA(Paid)'
//       ];
//       if (!validStatuses.includes(status)) {
//         return res.status(400).json({ message: `Invalid status value: ${status}` });
//       }
//     }

//     // Validate laApproval if provided
//     if (laApproval && !['Pending', 'Allowed', 'Denied', null].includes(laApproval)) {
//       return res.status(400).json({ message: `Invalid laApproval value: ${laApproval}` });
//     }

//     // Update fields
//     if (status) attendance.status = status;
//     if (laApproval) attendance.laApproval = laApproval;
//     if (laReason) attendance.laReason = laReason;
//     if (approvalReason) attendance.approvalReason = approvalReason; // New field
//     if (rejectionReason) attendance.rejectionReason = rejectionReason; // New field

//     const updatedAttendance = await attendance.save();

    
//     res.json({ message: 'Attendance updated successfully', data: updatedAttendance });
//   } catch (err) {
//     console.error('Error updating attendance:', err);
//     res.status(500).json({ message: 'Server error', error: err.message, stack: err.stack });
//   }
// });

// routes/attendance.js - COMPLETE UPDATED PUT '/:id' route
router.put('/:id', auth, async (req, res) => {
  try {
    const { status, laApproval, laReason, approvalReason, rejectionReason } = req.body;

    console.log('\n=== PUT REQUEST DEBUG START ===');
    console.log('Request User:', {
      loginType: req.user.loginType,
      employeeId: req.user.employeeId,
      id: req.user.id,
      name: req.user.name || 'Unknown'
    });
    console.log('Request Body:', req.body);
    console.log('Attendance ID:', req.params.id);

    if (!status && !laApproval && !laReason && !approvalReason && !rejectionReason) {
      return res.status(400).json({ 
        message: 'At least one field is required' 
      });
    }

    const attendance = await Attendance.findById(req.params.id);
    if (!attendance) {
      return res.status(404).json({ message: 'Attendance record not found' });
    }

    console.log('Attendance Record:', {
      employeeId: attendance.employeeId,
      status: attendance.status,
      laApproval: attendance.laApproval,
      timeIn: attendance.timeIn
    });

    // Populate employee with department
    const employee = await Employee.findOne({ employeeId: attendance.employeeId }).populate('department');
    
    if (!employee) {
      return res.status(404).json({ message: 'Employee record not found for this attendance' });
    }

    console.log('Employee Department (raw):', employee.department);
    console.log('Employee Manager ID:', employee.managerId);

    // Extract employee department ID safely
    let employeeDeptId = null;
    if (Array.isArray(employee.department)) {
      if (employee.department.length > 0) {
        const firstDept = employee.department[0];
        employeeDeptId = firstDept?._id?.toString() || firstDept.toString();
      }
    } else if (employee.department?._id) {
      employeeDeptId = employee.department._id.toString();
    } else if (typeof employee.department === 'string') {
      employeeDeptId = employee.department;
    }

    console.log('Extracted Employee Department ID:', employeeDeptId);

    // Determine current shift
    const logDate = new Date(attendance.logDate);
    if (isNaN(logDate.getTime())) {
      return res.status(400).json({ message: 'Invalid logDate in attendance record' });
    }

    let currentShift = 'General (09:00-17:30)';
    if (
      employee.shift &&
      employee.shiftEffectiveFrom &&
      (!employee.shiftValidUpto || new Date(employee.shiftValidUpto) >= logDate) &&
      new Date(employee.shiftEffectiveFrom) <= logDate &&
      SHIFT_CONFIG[employee.shift]
    ) {
      currentShift = employee.shift;
    }

    const config = SHIFT_CONFIG[currentShift] || SHIFT_CONFIG['General (09:00-17:30)'];

    // ============================================
    // ✅ BLOCK READ-ONLY MANAGERS FROM APPROVAL/REJECTION
    // ============================================
    const ALL_READONLY_MANAGERS = ['23004', '24001', '23001', '23008'];
    if (ALL_READONLY_MANAGERS.includes(req.user.employeeId) && laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
      return res.status(403).json({ 
        message: 'You are not authorized to approve/reject late arrivals. Requests are automatically routed to the appropriate manager.' 
      });
    }

    // ============================================
    // AUTHORIZATION CHECKS
    // ============================================
    let isAuthorized = false;
    let authorizationReason = '';

    // CASE 1: Self update (apology submission)
    if (attendance.employeeId === req.user.employeeId) {
      console.log('User updating own record');
      isAuthorized = true;
      authorizationReason = 'Own record';

      if (laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
        return res.status(403).json({ 
          message: 'You cannot approve/reject your own late arrival' 
        });
      }
    }
    // CASE 2: Manager approving subordinate
    else if (req.user.loginType === 'Employee' && laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
      console.log('Checking if user is manager...');
      console.log(`  Employee managerId: ${employee.managerId}`);
      console.log(`  Current user ID: ${req.user.employeeId}`);

      if (employee.managerId === req.user.employeeId) {
        console.log('User is direct MANAGER');
        isAuthorized = true;
        authorizationReason = 'Manager approval';
      } else {
        return res.status(403).json({ 
          message: `Unauthorized: You are not the manager. Manager ID: ${employee.managerId}, Your ID: ${req.user.employeeId}` 
        });
      }
    }
    // CASE 3: HOD in same department
    else if (req.user.loginType === 'HOD') {
      const hodUser = await Employee.findById(req.user.id).populate('department');
      
      if (!hodUser) {
        return res.status(403).json({ message: 'HOD user record not found' });
      }

      let hodDepartmentIds = [];
      if (Array.isArray(hodUser.department)) {
        hodDepartmentIds = hodUser.department.map(dept => 
          dept?._id?.toString() || dept.toString()
        );
      } else if (hodUser.department?._id) {
        hodDepartmentIds = [hodUser.department._id.toString()];
      } else if (typeof hodUser.department === 'string') {
        hodDepartmentIds = [hodUser.department];
      }

      console.log('HOD Departments:', hodDepartmentIds);
      console.log('Employee Dept:', employeeDeptId);

      if (!employeeDeptId || hodDepartmentIds.length === 0) {
        return res.status(403).json({ message: 'Department info missing' });
      }

      if (!hodDepartmentIds.includes(employeeDeptId)) {
        return res.status(403).json({ 
          message: `Unauthorized: Employee not in your department` 
        });
      }

      console.log('HOD authorization passed');
      isAuthorized = true;
      authorizationReason = 'HOD department access';

      if (laApproval && ['Allowed', 'Denied'].includes(laApproval) && attendance.employeeId === req.user.employeeId) {
        return res.status(403).json({ 
          message: 'HOD cannot approve own request' 
        });
      }
    }
    // CASE 4: CEO
    else if (req.user.loginType === 'CEO') {
      console.log('CEO authorization passed');
      isAuthorized = true;
      authorizationReason = 'CEO access';
    }
    // CASE 5: Admin
    else if (req.user.loginType === 'Admin') {
      console.log('Admin authorization passed');
      isAuthorized = true;
      authorizationReason = 'Admin access';
    }
    // REJECT
    else {
      return res.status(403).json({ 
        message: 'Unauthorized: No permission to update this record' 
      });
    }

    console.log(`Authorization granted: ${authorizationReason}`);

    // ============================================
    // DETERMINE APPROVER NAME (FOR NOTIFICATIONS)
    // ============================================
    let approverName = req.user.name || req.user.employeeId || 'Unknown';
    let approverEmployeeId = req.user.employeeId;

    if (!req.user.name && req.user.loginType !== 'Employee') {
      const fullUser = await Employee.findById(req.user.id);
      approverName = fullUser?.name || approverName;
    }

    // ============================================
    // HANDLE APOLOGY SUBMISSION
    // ============================================
    if (laApproval === 'Pending' && laReason) {
      console.log('Employee submitting apology...');

      const now = new Date();
      const apologyCount = await ApologyCount.findOne({
        employeeId: attendance.employeeId,
        year: now.getFullYear(),
        month: now.getMonth() + 1,
      });

      if (apologyCount && apologyCount.count >= 3) {
        return res.status(400).json({ 
          message: 'Apology limit (3 per month) reached.' 
        });
      }

      // ✅ SAFELY PARSE TIME IN
      const [inHours, inMins] = safeSplit(attendance.timeIn);
      let totalMins = inHours * 60 + inMins;

      // Handle overnight shift
      if (currentShift === 'Shift C (22:00-06:30)' && inHours < 12) {
        totalMins += 24 * 60;
      }

      const toMinutes = (timeStr) => {
        if (!timeStr) return 0;
        const [h, m] = safeSplit(timeStr);
        let mins = h * 60 + m;
        if (currentShift === 'Shift C (22:00-06:30)' && h < 12) mins += 24 * 60;
        return mins;
      };

      const secondHalfStartMins = toMinutes(config.secondHalfStart);
      const isFirstHalf = totalMins < secondHalfStartMins;

      // Update status safely
      let newStatus = attendance.status || '';

      if (isFirstHalf) {
        newStatus = newStatus
          .replace(/FN:\s*Late Arrival/gi, 'First Half: Present (LA: Approval Pending)')
          .replace(/First Half:\s*Present\s*\(LA\)/gi, 'First Half: Present (LA: Approval Pending)')
          .replace(/First Half:\s*Late Arrival/gi, 'First Half: Present (LA: Approval Pending)');
      } else {
        newStatus = newStatus
          .replace(/AN:\s*Late Arrival/gi, 'Second Half: Present (LA: Approval Pending)')
          .replace(/Second Half:\s*Present\s*\(LA\)/gi, 'Second Half: Present (LA: Approval Pending)')
          .replace(/Second Half:\s*Late Arrival/gi, 'Second Half: Present (LA: Approval Pending)');
      }

      console.log(`✅ Status updated: "${attendance.status}" → "${newStatus}"`);
      attendance.status = newStatus;

      // ============================================
      // ✅ FIND APPROVER WITH SPECIAL BYPASS LOGIC
      // ============================================
      let approver = null;
      
      // Special bypass cases
      const BYPASS_TO_23006 = ['24001', '23001', '23008'];
      const BYPASS_TO_24010 = ['23004'];

      if (employee.managerId && BYPASS_TO_23006.includes(employee.managerId)) {
        // Bypass these managers, send to 23006
        approver = await Employee.findOne({ employeeId: '23006' });
        if (approver) console.log(`Manager ${employee.managerId} bypassed → sending to 23006: ${approver.name}`);
      } 
      else if (employee.managerId && BYPASS_TO_24010.includes(employee.managerId)) {
        // Bypass 23004, send to 24010
        approver = await Employee.findOne({ employeeId: '24010' });
        if (approver) console.log(`Manager ${employee.managerId} (23004) bypassed → sending to 24010: ${approver.name}`);
      } 
      else if (employee.managerId) {
        // Normal manager flow
        approver = await Employee.findOne({ employeeId: employee.managerId });
        if (approver) console.log(`Found Manager: ${approver.name}`);
      }

      // If no manager or manager not found, try HOD
      if (!approver && employeeDeptId) {
        approver = await Employee.findOne({ 
          loginType: 'HOD',
          $or: [
            { department: employeeDeptId },
            { department: { $in: [employeeDeptId] } }
          ]
        });
        if (approver) console.log(`Found HOD: ${approver.name}`);
      }

      // Final fallback to 24010
      if (!approver) {
        approver = await Employee.findOne({ employeeId: '24010' });
        if (approver) console.log(`Fallback to employeeId 24010: ${approver.name}`);
      }

      if (approver) {
        const message = `Late Arrival Apology: ${employee.name} submitted for ${new Date(attendance.logDate).toLocaleDateString('en-GB')}. Reason: ${laReason}`;

        await Notification.create({
          userId: approver.employeeId,
          message,
          alertType: 'late_arrival_request',
          relatedId: attendance._id,
        });

        if (global._io) {
          global._io.to(approver.employeeId).emit('notification', {
            message,
            type: 'late_arrival_request',
            timestamp: new Date(),
          });
        }

        // ✅ WRAP FCM IN TRY/CATCH
        if (approver.fcmToken) {
          try {
            await sendPushNotification(
              approver.fcmToken,
              "Late Arrival Apology",
              `${employee.name} | ${new Date(attendance.logDate).toLocaleDateString('en-GB')}`,
              {
                type: "late_arrival_apology_submitted",
                attendanceId: attendance._id.toString(),
                employeeId: employee.employeeId,
                employeeName: employee.name,
                date: attendance.logDate,
                reason: laReason,
                action: "review"
              }
            );
          } catch (fcmErr) {
            console.warn('⚠️ FCM Notification failed for approver:', fcmErr.message);
          }
        }
      } else {
        console.warn(`No approver found for employee ${employee.employeeId}`);
      }
    }

    // ============================================
    // ✅ HANDLE APPROVAL / REJECTION WITH PROPER STATUS UPDATES
    // ============================================
    if (laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
      // ✅ SAFELY PARSE TIME IN
      const [inHours, inMins] = safeSplit(attendance.timeIn);
      let totalMins = inHours * 60 + inMins;

      if (currentShift === 'Shift C (22:00-06:30)' && inHours < 12) {
        totalMins += 24 * 60;
      }

      const toMinutes = (timeStr) => {
        if (!timeStr) return 0;
        const [h, m] = safeSplit(timeStr);
        let mins = h * 60 + m;
        if (currentShift === 'Shift C (22:00-06:30)' && h < 12) mins += 24 * 60;
        return mins;
      };

      const secondHalfStartMins = toMinutes(config.secondHalfStart);
      const isFirstHalf = totalMins < secondHalfStartMins;
      let newStatus = attendance.status; // Use existing status from DB

      if (laApproval === 'Allowed') {
        console.log('Approving late arrival...');
        console.log(`Original status: "${newStatus}"`);
        
        // Replace ALL possible pending variations
        if (isFirstHalf) {
          newStatus = newStatus
            .replace(/First Half:\s*Present\s*\(LA:\s*Approval Pending\)/gi, 'First Half: Present (LA: Allowed)')
            .replace(/First Half:\s*Present\s*\(LA\)/gi, 'First Half: Present (LA: Allowed)')
            .replace(/First Half:\s*Late Arrival/gi, 'First Half: Present (LA: Allowed)')
            .replace(/FN:\s*Late Arrival\s*\(Approval Pending\)/gi, 'FN: Late Arrival (Allowed)')
            .replace(/FN:\s*Late Arrival/gi, 'FN: Late Arrival (Allowed)');
        } else {
          newStatus = newStatus
            .replace(/Second Half:\s*Present\s*\(LA:\s*Approval Pending\)/gi, 'Second Half: Present (LA: Allowed)')
            .replace(/Second Half:\s*Present\s*\(LA\)/gi, 'Second Half: Present (LA: Allowed)')
            .replace(/Second Half:\s*Late Arrival/gi, 'Second Half: Present (LA: Allowed)')
            .replace(/AN:\s*Late Arrival\s*\(Approval Pending\)/gi, 'AN: Late Arrival (Allowed)')
            .replace(/AN:\s*Late Arrival/gi, 'AN: Late Arrival (Allowed)');
        }

        console.log(`✅ Status after approval: "${attendance.status}" → "${newStatus}"`);

        const msg = `Late Arrival Approved: Your request for ${new Date(attendance.logDate).toLocaleDateString('en-GB')} was APPROVED by ${approverName}.`;
        await Notification.create({
          userId: employee.employeeId,
          message: msg,
          alertType: 'late_arrival_approved',
          relatedId: attendance._id,
        });

        if (global._io) {
          global._io.to(employee.employeeId).emit('notification', { message: msg, type: 'late_arrival_approved' });
        }

        if (employee.fcmToken) {
          console.log(`Sending FCM Approval to ${employee.name}`);
          try {
            await sendPushNotification(
              employee.fcmToken,
              "Late Arrival Approved",
              `${new Date(attendance.logDate).toLocaleDateString('en-GB')} - Approved by ${approverName}`,
              {
                type: "late_arrival_approved",
                attendanceId: attendance._id.toString(),
                date: attendance.logDate,
                approverName: approverName,
                reason: approvalReason || 'No reason'
              }
            );
          } catch (fcmErr) {
            console.warn('⚠️ FCM Approval notification failed:', fcmErr.message);
          }
        }
      } 
      else if (laApproval === 'Denied') {
        console.log('Rejecting late arrival...');
        console.log(`Original status: "${newStatus}"`);

        // Deduct leave — only if available
        let deductionApplied = false;
        if (employee.paidLeaves >= 0.5) {
          employee.paidLeaves -= 0.5;
          deductionApplied = true;
          console.log(`Deducted 0.5 days from ${employee.employeeId}`);
        } 
        else if (employee.compensatoryAvailable?.some(e => e.status === 'Available' && e.hours >= 5)) {
          const entry = employee.compensatoryAvailable.find(e => e.status === 'Available' && e.hours >= 5);
          if (entry) {
            entry.status = 'Claimed';
            employee.compensatoryLeaves = (employee.compensatoryLeaves || 0) - 5;
            deductionApplied = true;
            console.log(`Deducted 5 hrs compensatory from ${employee.employeeId}`);
          }
        }

       // ✅ FIXED: Replace ALL possible pending/LA variations for DENIAL
if (isFirstHalf) {
  newStatus = newStatus
    .replace(/First Half:\s*Present\s*\(LA:\s*Approval Pending\)/gi, 'First Half: Late Arrival (Denied)')
    .replace(/First Half:\s*Present\s*\(LA\)(?!\s*\()/gi, 'First Half: Late Arrival (Denied)') // Added negative lookahead
    .replace(/FN:\s*Late Arrival\s*\(Approval Pending\)/gi, 'FN: Late Arrival (Denied)')
    .replace(/FN:\s*Late Arrival(?!\s*\()/gi, 'FN: Late Arrival (Denied)'); // Added negative lookahead
} else {
  newStatus = newStatus
    .replace(/Second Half:\s*Present\s*\(LA:\s*Approval Pending\)/gi, 'Second Half: Late Arrival (Denied)')
    .replace(/Second Half:\s*Present\s*\(LA\)(?!\s*\()/gi, 'Second Half: Late Arrival (Denied)') // Added negative lookahead
    .replace(/AN:\s*Late Arrival\s*\(Approval Pending\)/gi, 'AN: Late Arrival (Denied)')
    .replace(/AN:\s*Late Arrival(?!\s*\()/gi, 'AN: Late Arrival (Denied)'); // Added negative lookahead
}

        console.log(`✅ Status after denial: "${attendance.status}" → "${newStatus}"`);

        const msg = `Late Arrival Denied: Your request for ${new Date(attendance.logDate).toLocaleDateString('en-GB')} was REJECTED by ${approverName}${deductionApplied ? '. 0.5 day deducted.' : '.'}`;
        await Notification.create({
          userId: employee.employeeId,
          message: msg,
          alertType: 'late_arrival_rejected',
          relatedId: attendance._id,
        });

        if (global._io) {
          global._io.to(employee.employeeId).emit('notification', { message: msg, type: 'late_arrival_rejected' });
        }

        if (employee.fcmToken) {
          console.log(`Sending FCM Rejection to ${employee.name}`);
          try {
            await sendPushNotification(
              employee.fcmToken,
              "Late Arrival Rejected",
              `${new Date(attendance.logDate).toLocaleDateString('en-GB')} - Rejected by ${approverName}${deductionApplied ? ' | 0.5 day deducted' : ''}`,
              {
                type: "late_arrival_rejected",
                attendanceId: attendance._id.toString(),
                date: attendance.logDate,
                approverName: approverName,
                reason: rejectionReason || 'No reason',
                deduction: deductionApplied ? "0.5 days" : "none"
              }
            );
          } catch (fcmErr) {
            console.warn('⚠️ FCM Rejection notification failed:', fcmErr.message);
          }
        }
      }

      attendance.status = newStatus;
    } 
    else if (status) {
      attendance.status = status;
    }

    // Update fields
    attendance.currentShift = currentShift;
    if (laApproval !== undefined) attendance.laApproval = laApproval;
    if (laReason !== undefined) attendance.laReason = laReason;
    if (approvalReason !== undefined) attendance.approvalReason = approvalReason;
    if (rejectionReason !== undefined) attendance.rejectionReason = rejectionReason;

    const updatedAttendance = await attendance.save();

    // Save employee if leave was deducted
    if (laApproval === 'Denied') {
      await employee.save();
    }

    console.log('Attendance updated successfully');
    console.log('=== PUT REQUEST DEBUG END ===\n');

    res.json({ 
      message: 'Attendance updated successfully', 
      data: updatedAttendance 
    });

  } catch (err) {
    console.error('💥💥💥 FULL ERROR IN ATTENDANCE UPDATE 💥💥💥');
    console.error(err);

    res.status(500).json({ 
      message: 'Server error while updating attendance',
      error: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error',
      stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });
  }
});

// 🔔 ENHANCED: Apology submission with immediate notification
router.post('/apology', auth, async (req, res) => {
  try {
    const { employeeId } = req.body;
    if (!employeeId) {
      return res.status(400).json({ message: 'employeeId is required' });
    }

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;

    // Find or create record
    let record = await ApologyCount.findOne({ employeeId, year, month });
    if (!record) {
      record = new ApologyCount({ employeeId, year, month, count: 0 });
    }

    // Check limit
    if (record.count >= 3) {
      return res.status(400).json({ message: 'Apology limit (3 per month) reached' });
    }

    // Increment
    record.count += 1;
    await record.save();

    console.log(`✅ Apology count updated for ${employeeId}: ${record.count}/3 for ${year}-${month}`);

    res.json({ success: true, count: record.count });
  } catch (err) {
    console.error('Error recording apology:', err);
    res.status(500).json({ message: 'Server error' });
  }
});


// GET /api/attendance/apology-counts?month=YYYY-MM
router.get('/apology-counts', auth, async (req, res) => {
  try {
    const { month } = req.query;
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ message: 'Invalid month format. Use YYYY-MM' });
    }

    const [yearStr, monthStr] = month.split('-');
    const year = parseInt(yearStr, 10);
    const monthNum = parseInt(monthStr, 10);

    const counts = await ApologyCount.find({ year, month: monthNum }).lean();
    
    // Convert to map for frontend
    const countMap = {};
    counts.forEach(c => {
      countMap[c.employeeId] = { count: c.count };
    });

    res.json(countMap);
  } catch (err) {
    console.error('Error fetching apology counts:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// 🔔 ENHANCED: Apology submission with immediate notification
router.post('/apology', auth, async (req, res) => {
  try {
    const { employeeId } = req.body;
    if (!employeeId) {
      return res.status(400).json({ message: 'employeeId is required' });
    }

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;

    // Find or create record
    let record = await ApologyCount.findOne({ employeeId, year, month });
    if (!record) {
      record = new ApologyCount({ employeeId, year, month, count: 0 });
    }

    // Check limit
    if (record.count >= 3) {
      return res.status(400).json({ message: 'Apology limit (3 per month) reached' });
    }

    // Increment
    record.count += 1;
    await record.save();

    console.log(`✅ Apology count updated for ${employeeId}: ${record.count}/3 for ${year}-${month}`);

    res.json({ success: true, count: record.count });
  } catch (err) {
    console.error('Error recording apology:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
