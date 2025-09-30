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
const router = express.Router();

// Shift configurations for backend validation
const SHIFT_CONFIG = {
  'General (09:00-17:30)': {
    graceStart: '08:00',
    shiftStart: '09:00',
    lateArrivalWindow: '09:15',
    shiftEnd: '17:30',
    afternoonStart: '13:30',
    afternoonLateWindow: '13:45',
  },
  'Shift A (06:00-14:30)': {
    graceStart: '05:00',
    shiftStart: '06:00',
    lateArrivalWindow: '06:15',
    shiftEnd: '14:30',
    afternoonStart: '10:30',
    afternoonLateWindow: '10:45',
  },
  'Shift B (14:00-22:30)': {
    graceStart: '13:00',
    shiftStart: '14:00',
    lateArrivalWindow: '14:15',
    shiftEnd: '22:30',
    afternoonStart: '18:00',
    afternoonLateWindow: '18:15',
  },
  'Shift C (22:00-06:30)': {
    graceStart: '21:00',
    shiftStart: '22:00',
    lateArrivalWindow: '22:15',
    shiftEnd: '06:30',
    afternoonStart: '02:00',
    afternoonLateWindow: '02:15',
  },
};

// Eligible departments and designations for OT
const ELIGIBLE_DEPARTMENTS = ['Production', 'Mechanical', 'AMETL','Testing','Inspection'];
const ELIGIBLE_DESIGNATIONS = ['Technician', 'Sr. Technician', 'Junior Engineer'];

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


router.get('/', auth, async (req, res) => {
  try {
    let filter = {};

    // Apply role-based restrictions
    if (req.user.loginType === 'Employee') {
      filter = { employeeId: req.user.employeeId };
    } else if (req.user.loginType === 'HOD') {
      const user = await Employee.findById(req.user.id).populate('department');
      if (!user.department?._id) {
        return res.status(400).json({ message: 'HOD department not found' });
      }
      const employees = await Employee.find({ department: user.department._id }).select('employeeId');
      filter = { employeeId: { $in: employees.map(e => e.employeeId) } };
    }

    // Apply employeeId filter if provided
    if (req.query.employeeId) {
      const employee = await Employee.findOne({ employeeId: req.query.employeeId });
      if (!employee) {
        return res.status(404).json({ message: 'Employee ID not found' });
      }
      if (req.query.departmentId) {
        const department = await Department.findById(req.query.departmentId);
        if (!department) {
          return res.status(400).json({ message: 'Invalid department ID' });
        }
        if (!employee.department.equals(req.query.departmentId)) {
          return res.status(400).json({ message: 'Employee does not belong to the selected department' });
        }
      }
      filter.employeeId = req.query.employeeId;
    } else if (req.query.departmentId) {
      const department = await Department.findById(req.query.departmentId);
      if (!department) {
        return res.status(400).json({ message: 'Invalid department ID' });
      }
      const deptEmployees = await Employee.find({ department: req.query.departmentId }).select('employeeId');
      if (deptEmployees.length === 0) {
        return res.status(404).json({ message: 'No employees found in the selected department' });
      }
      filter.employeeId = { $in: deptEmployees.map(e => e.employeeId) };
    }

    // Apply name filter if provided
    if (req.query.name) {
      filter.name = { $regex: new RegExp(req.query.name, 'i') };
    }

    // Apply custom date range filter from frontend
    if (req.query.fromDate) {
      const fromDate = new Date(req.query.fromDate);
      if (isNaN(fromDate)) {
        return res.status(400).json({ message: 'Invalid fromDate format' });
      }
      fromDate.setHours(0, 0, 0, 0);
      filter.logDate = { $gte: fromDate };
    }
    if (req.query.toDate) {
      const toDate = new Date(req.query.toDate);
      if (isNaN(toDate)) {
        return res.status(400).json({ message: 'Invalid toDate format' });
      }
      toDate.setHours(23, 59, 59, 999);
      filter.logDate = filter.logDate ? { ...filter.logDate, $lte: toDate } : { $lte: toDate };
    }

    // Apply status filter
    if (req.query.status && req.query.status !== 'all') {
      filter.status = req.query.status;
    }

    console.log('Final filter being used:', JSON.stringify(filter, null, 2));

    const attendance = await Attendance.find(filter).lean();

    // Fetch employee data to verify shifts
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

    // Process attendance records - use currentShift from DB or recalculate
    const processedAttendance = attendance.map(record => {
      const employee = employeeMap[record.employeeId] || {};
      const logDate = new Date(record.logDate);
      logDate.setHours(0, 0, 0, 0);
      
      // Use currentShift from attendance record if available, otherwise recalculate
      let currentShift = record.currentShift || 'General (09:00-17:30)';
      
      // Verify shift is still valid for this date
      if (employee.shift && employee.shiftEffectiveFrom) {
        const effectiveFrom = new Date(employee.shiftEffectiveFrom);
        effectiveFrom.setHours(0, 0, 0, 0);
        
        const validUpto = employee.shiftValidUpto ? new Date(employee.shiftValidUpto) : null;
        if (validUpto) validUpto.setHours(23, 59, 59, 999);

        if (logDate >= effectiveFrom && (!validUpto || logDate <= validUpto)) {
          currentShift = employee.shift;
        }
      }

      // Determine OT eligibility
      const isOtEligible =
        ELIGIBLE_DEPARTMENTS.includes(employee.department) &&
        ELIGIBLE_DESIGNATIONS.includes(employee.designation);

      return {
        ...record,
        currentShift,
        otEligible: isOtEligible,
        ot: record.ot || 0,
      };
    });

    console.log(`Fetched ${processedAttendance.length} attendance records`);
    res.json({ attendance: processedAttendance, total: processedAttendance.length });
  } catch (err) {
    console.error('Error fetching attendance:', err);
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

// Update the download route to include shift and OT
router.get('/download', auth, async (req, res) => {
  try {
    let filter = {};

    // Apply role-based restrictions
    if (req.user.loginType === 'Employee') {
      filter = { employeeId: req.user.employeeId };
    } else if (req.user.loginType === 'HOD') {
      const user = await Employee.findById(req.user.id).populate('department');
      if (!user.department?._id) {
        return res.status(400).json({ message: 'HOD department not found' });
      }
      const employees = await Employee.find({ department: user.department._id }).select('employeeId');
      filter = { employeeId: { $in: employees.map(e => e.employeeId) } };
    }

    // Apply employeeId filter if provided
    if (req.query.employeeId) {
      const employee = await Employee.findOne({ employeeId: req.query.employeeId });
      if (!employee) {
        return res.status(404).json({ message: 'Employee ID not found' });
      }
      if (req.query.departmentId) {
        const department = await Department.findById(req.query.departmentId);
        if (!department) {
          return res.status(400).json({ message: 'Invalid department ID' });
        }
        if (!employee.department.equals(req.query.departmentId)) {
          return res.status(400).json({ message: 'Employee does not belong to the selected department' });
        }
      }
      filter.employeeId = req.query.employeeId;
    } else if (req.query.departmentId) {
      const department = await Department.findById(req.query.departmentId);
      if (!department) {
        return res.status(400).json({ message: 'Invalid department ID' });
      }
      const deptEmployees = await Employee.find({ department: req.query.departmentId }).select('employeeId');
      if (deptEmployees.length === 0) {
        return res.status(404).json({ message: 'No employees found in the selected department' });
      }
      filter.employeeId = { $in: deptEmployees.map(e => e.employeeId) };
    }

    // Apply date range filter
    if (req.query.fromDate) {
      const fromDate = new Date(req.query.fromDate);
      if (isNaN(fromDate)) {
        return res.status(400).json({ message: 'Invalid fromDate format' });
      }
      const fromDateUTC = new Date(fromDate.getTime() - (5.5 * 60 * 60 * 1000));
      fromDateUTC.setUTCHours(0, 0, 0, 0);
      const toDate = req.query.toDate ? new Date(req.query.toDate) : new Date(fromDate);
      if (isNaN(toDate)) {
        return res.status(400).json({ message: 'Invalid toDate format' });
      }
      const toDateUTC = new Date(toDate.getTime() - (5.5 * 60 * 60 * 1000));
      toDateUTC.setUTCHours(23, 59, 59, 999);
      filter.logDate = { $gte: fromDateUTC, $lte: toDateUTC };
    }

    // Apply status filter
    if (req.query.status && req.query.status !== 'all') {
      filter.status = req.query.status;
    }

    const attendance = await Attendance.find(filter).lean();

    // Fetch employee details for department, shift, and OT eligibility
    const employeeIds = [...new Set(attendance.map(record => record.employeeId))];
    const employees = await Employee.find({ employeeId: { $in: employeeIds } })
      .populate('department')
      .lean();
    const employeeMap = employees.reduce((map, emp) => {
      map[emp.employeeId] = {
        department: emp.department ? emp.department.name : 'Unknown',
        shift: emp.shift,
        shiftEffectiveFrom: emp.shiftEffectiveFrom,
        shiftValidUpto: emp.shiftValidUpto,
        designation: emp.designation,
      };
      return map;
    }, {});

    // Process attendance for Excel
    const processedAttendance = attendance.map(record => {
      const employee = employeeMap[record.employeeId] || {};
      const logDate = new Date(record.logDate);
      let currentShift = 'General (09:00-17:30)';

      // Determine shift
      if (
        employee.shift &&
        employee.shiftEffectiveFrom &&
        (!employee.shiftValidUpto || new Date(employee.shiftValidUpto) >= logDate) &&
        new Date(employee.shiftEffectiveFrom) <= logDate
      ) {
        currentShift = employee.shift;
      }

      // Determine OT eligibility
      const isOtEligible =
        ELIGIBLE_DEPARTMENTS.includes(employee.department) &&
        ELIGIBLE_DESIGNATIONS.includes(employee.designation);

      // Calculate OT
      let ot = 0;
      if (isOtEligible && record.timeIn && record.timeOut) {
        const config = SHIFT_CONFIG[currentShift];
        const [outHours, outMins] = record.timeOut.split(':').map(Number);
        const [shiftEndHours, shiftEndMins] = config.shiftEnd.split(':').map(Number);
        let outTotalMins = outHours * 60 + outMins;
        const shiftEndTotalMins = shiftEndHours * 60 + shiftEndMins;

        // Handle Shift C (overnight)
        if (currentShift === 'Shift C (22:00-06:30)') {
          if (outTotalMins < 12 * 60) {
            outTotalMins += 24 * 60; // Adjust for next day
          }
          if (outTotalMins > (6 * 60 + 30)) {
            ot = outTotalMins - (6 * 60 + 30);
          }
        } else {
          if (outTotalMins > shiftEndTotalMins) {
            ot = outTotalMins - shiftEndTotalMins;
          }
        }
        ot = ot >= 60 ? Math.floor(ot / 60) * 60 : 0; // OT in hours
      }

      // Update status based on timeIn
      let status = record.status;
      if (record.timeIn) {
        const config = SHIFT_CONFIG[currentShift];
        const [inHours, inMins] = record.timeIn.split(':').map(Number);
        const totalMins = inHours * 60 + inMins;
        const shiftStartMins = parseInt(config.shiftStart.split(':')[0]) * 60 + parseInt(config.shiftStart.split(':')[1]);
        const lateWindowMins = parseInt(config.lateArrivalWindow.split(':')[0]) * 60 + parseInt(config.lateArrivalWindow.split(':')[1]);
        const afternoonStartMins = parseInt(config.afternoonStart.split(':')[0]) * 60 + parseInt(config.afternoonStart.split(':')[1]);
        const afternoonLateWindowMins = parseInt(config.afternoonLateWindow.split(':')[0]) * 60 + parseInt(config.afternoonLateWindow.split(':')[1]);

        if (totalMins >= shiftStartMins && totalMins <= lateWindowMins) {
          status = `FN: Late Arrival${record.laApproval ? ` (${record.laApproval})` : ''}`;
        } else if (totalMins > lateWindowMins && totalMins < afternoonStartMins) {
          status = 'FN: Late Arrival';
        } else if (totalMins >= afternoonStartMins && totalMins <= afternoonLateWindowMins) {
          status = `AN: Late Arrival${record.laApproval ? ` (${record.laApproval})` : ''}`;
        } else if (totalMins > afternoonLateWindowMins) {
          status = 'AN: Late Arrival';
        } else if (totalMins >= parseInt(config.graceStart.split(':')[0]) * 60 + parseInt(config.graceStart.split(':')[1])) {
          status = 'Present';
        }
      }

      return {
        EmployeeID: record.employeeId,
        Name: record.name,
        Date: new Date(record.logDate).toLocaleDateString('en-GB'),
        Shift: currentShift,
        TimeIn: record.timeIn || '-',
        TimeOut: record.timeOut || '-',
        Status: status,
        TotalTime: record.timeIn && record.timeOut ? calculateTotalTime(record.timeIn, record.timeOut) : '-',
        OT: ot > 0 ? `${Math.floor(ot / 60)}:${(ot % 60).toString().padStart(2, '0')}` : '0:00',
        Department: employee.department,
      };
    });

    // Generate Excel
    const ws = XLSX.utils.json_to_sheet(processedAttendance);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
    const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' });
    res.setHeader('Content-Disposition', `attachment; filename=attendance_${req.query.fromDate || 'all'}.xlsx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  } catch (err) {
    console.error('Error generating Excel:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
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

router.put('/:id', auth, async (req, res) => {
  try {
    const { status, laApproval, laReason, approvalReason, rejectionReason } = req.body;
    if (!status && !laApproval && !laReason && !approvalReason && !rejectionReason) {
      return res.status(400).json({ message: 'At least one field (status, laApproval, laReason, approvalReason, or rejectionReason) is required' });
    }

    const attendance = await Attendance.findById(req.params.id);
    if (!attendance) {
      return res.status(404).json({ message: 'Attendance record not found' });
    }

    const employee = await Employee.findOne({ employeeId: attendance.employeeId });
    if (!employee) {
      return res.status(404).json({ message: 'Employee record not found' });
    }

    // Determine shift
    const logDate = new Date(attendance.logDate);
    let currentShift = 'General (09:00-17:30)';
    if (
      employee.shift &&
      employee.shiftEffectiveFrom &&
      (!employee.shiftValidUpto || new Date(employee.shiftValidUpto) >= logDate) &&
      new Date(employee.shiftEffectiveFrom) <= logDate
    ) {
      currentShift = employee.shift;
    }

    // Authorization check
    if (['Employee', 'Intern'].includes(req.user.loginType) && attendance.employeeId !== req.user.employeeId) {
      return res.status(403).json({ message: 'Unauthorized: Employees and Interns can only update their own records' });
    } else if (req.user.loginType === 'HOD') {
      const user = await Employee.findById(req.user.id).populate('department');
      if (!employee.department || !user.department?._id.equals(employee.department)) {
        return res.status(403).json({ message: 'Unauthorized: HOD can only update records in their department' });
      }
      if (laApproval && ['Allowed', 'Denied'].includes(laApproval) && attendance.employeeId === req.user.employeeId) {
        return res.status(403).json({ message: 'HOD cannot approve or reject their own late arrival request; please escalate to CEO' });
      }
    } else if (req.user.loginType === 'CEO') {
      if (employee.loginType === 'HOD' && laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
        // Allow CEO to approve/reject HOD late arrivals
      } else if (laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
        return res.status(403).json({ message: 'Only the CEO can approve or reject late arrival requests for HODs' });
      }
    } else if (!['Admin', 'Employee', 'Intern', 'HOD', 'CEO'].includes(req.user.loginType)) {
      return res.status(403).json({ message: 'Unauthorized access' });
    }

    // Validate status if provided
    if (status && !mongoose.models.Attendance.schema.path('status').enumValues.includes(status)) {
      return res.status(400).json({ message: `Invalid status value: ${status}` });
    }

    // Validate laApproval if provided
    if (laApproval && !['Pending', 'Allowed', 'Denied', null].includes(laApproval)) {
      return res.status(400).json({ message: `Invalid laApproval value: ${laApproval}` });
    }

    // Handle LA status updates
    if (laApproval) {
      const config = SHIFT_CONFIG[currentShift];
      const [inHours, inMins] = attendance.timeIn ? attendance.timeIn.split(':').map(Number) : [0, 0];
      const totalMins = inHours * 60 + inMins;
      const afternoonStartMins = parseInt(config.afternoonStart.split(':')[0]) * 60 + parseInt(config.afternoonStart.split(':')[1]);
      let newStatus = status || attendance.status;
      const statusParts = newStatus.split(' & ');
      let fnStatus = statusParts[0] || newStatus;
      let anStatus = statusParts[1] || '';

      if (laApproval === 'Pending') {
        if (totalMins < afternoonStartMins) {
          fnStatus = fnStatus.replace(/FN: Late Arrival/, 'FN: Late Arrival (Approval Pending)');
          newStatus = anStatus ? `${fnStatus} & ${anStatus}` : fnStatus;
        } else {
          anStatus = anStatus.replace(/AN: Late Arrival/, 'AN: Late Arrival (Approval Pending)');
          newStatus = fnStatus ? `${fnStatus} & ${anStatus}` : anStatus;
        }
      } else if (laApproval === 'Allowed') {
        if (totalMins < afternoonStartMins) {
          fnStatus = fnStatus.replace(/FN: Late Arrival \(Approval Pending\)/, 'FN: Late Arrival (Allowed)');
          newStatus = anStatus ? `${fnStatus} & ${anStatus}` : fnStatus;
        } else {
          anStatus = anStatus.replace(/AN: Late Arrival \(Approval Pending\)/, 'AN: Late Arrival (Allowed)');
          newStatus = fnStatus ? `${fnStatus} & ${anStatus}` : anStatus;
        }
      } else if (laApproval === 'Denied') {
        if (employee.paidLeaves >= 0.5) {
          employee.paidLeaves -= 0.5;
          if (totalMins < afternoonStartMins) {
            fnStatus = fnStatus.replace(/FN: Late Arrival \(Approval Pending\)/, 'FN: Late Arrival (Denied)');
            newStatus = anStatus ? `${fnStatus} & ${anStatus}` : fnStatus;
          } else {
            anStatus = anStatus.replace(/AN: Late Arrival \(Approval Pending\)/, 'AN: Late Arrival (Denied)');
            newStatus = fnStatus ? `${fnStatus} & ${anStatus}` : anStatus;
          }
          await employee.save();
        } else if (employee.compensatoryAvailable.some(entry => entry.status === 'Available' && entry.hours >= 5)) {
          const entry = employee.compensatoryAvailable.find(entry => entry.status === 'Available' && entry.hours >= 5);
          entry.status = 'Claimed';
          employee.compensatoryLeaves -= 5;
          if (totalMins < afternoonStartMins) {
            fnStatus = fnStatus.replace(/FN: Late Arrival \(Approval Pending\)/, 'FN: Late Arrival (Denied)');
            newStatus = anStatus ? `${fnStatus} & ${anStatus}` : fnStatus;
          } else {
            anStatus = anStatus.replace(/AN: Late Arrival \(Approval Pending\)/, 'AN: Late Arrival (Denied)');
            newStatus = fnStatus ? `${fnStatus} & ${anStatus}` : anStatus;
          }
          await employee.save();
        } else {
          if (totalMins < afternoonStartMins) {
            fnStatus = fnStatus.replace(/FN: Late Arrival \(Approval Pending\)/, 'FN: Late Arrival (Denied)');
            newStatus = anStatus ? `${fnStatus} & ${anStatus}` : fnStatus;
          } else {
            anStatus = anStatus.replace(/AN: Late Arrival \(Approval Pending\)/, 'AN: Late Arrival (Denied)');
            newStatus = fnStatus ? `${fnStatus} & ${anStatus}` : anStatus;
          }
        }
      }
      attendance.status = newStatus;
    } else if (status) {
      attendance.status = status;
    }

    // Update other fields
    attendance.currentShift = currentShift;
    if (laApproval) attendance.laApproval = laApproval;
    if (laReason) attendance.laReason = laReason;
    if (approvalReason) attendance.approvalReason = approvalReason;
    if (rejectionReason) attendance.rejectionReason = rejectionReason;

    const updatedAttendance = await attendance.save();

    res.json({ message: 'Attendance updated successfully', data: updatedAttendance });
  } catch (err) {
    console.error('Error updating attendance:', err);
    res.status(500).json({ message: 'Server error', error: err.message, stack: err.stack });
  }
});

export default router;
