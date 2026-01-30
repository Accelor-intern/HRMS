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

// ============================================
// HELPER FUNCTIONS (Define ONCE at the top)
// ============================================

const safeSplit = (str) => str ? str.split(':').map(Number) : [0, 0];

const READ_ONLY_MANAGERS = ['24001', '23001', '23008'];
const NOTIFICATION_BYPASS_TARGET = '23006';
const HIDDEN_EMPLOYEE_IDS = ['T25012', '10001', '23006', '23005', '123456', '23009', '24022'];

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

const ELIGIBLE_DEPARTMENTS = ['Production', 'Mechanical', 'AMETL', 'Testing', 'Inspection'];
const ELIGIBLE_DESIGNATIONS = ['Technician', 'Sr. Technician', 'Junior Engineer'];

const toMins = (timeStr) => {
  if (!timeStr) return 0;
  const [h = 0, m = 0] = timeStr.split(':').map(Number);
  return h * 60 + m;
};

// ✅ SINGLE DEFINITION - Calculate total time helper
function calculateTotalTime(timeIn, timeOut) {
  if (!timeIn || !timeOut) return '00:00';
  const [inHours, inMins] = timeIn.split(':').map(Number);
  const [outHours, outMins] = timeOut.split(':').map(Number);
  const totalMins = (outHours * 60 + outMins) - (inHours * 60 + inMins);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
}

// ✅ SINGLE DEFINITION - Calculate detailed status
function calculateDetailedStatus(timeIn, timeOut, shift) {
  const config = SHIFT_CONFIG[shift] || SHIFT_CONFIG['General (09:00-17:30)'];
  
  let mainStatus = 'AWI';
  let shortLeaveMinutes = 0;
  let halfDayType = null;

  if (!timeIn && !timeOut) {
    return { mainStatus: 'AWI', shortLeaveMinutes: 0, halfDayType: null };
  }

  const toMinutes = (time) => {
    if (!time) return 0;
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  };

  const inMins = toMinutes(timeIn);
  const outMins = toMinutes(timeOut);
  const shiftStartMins = toMinutes(config.firstHalfStart);
  const shiftEndMins = toMinutes(config.shiftEnd);
  const afternoonStartMins = toMinutes(config.secondHalfStart);

  // Morning punch rules
  if (timeIn) {
    // Before or at 9:30 → Late Arrival
    if (inMins <= shiftStartMins + 30) {
      mainStatus = 'First Half: Late Arrival';
    }
    // After 9:30 but before afternoon → Short Leave
    else if (inMins > shiftStartMins + 30 && inMins < afternoonStartMins) {
      shortLeaveMinutes = inMins - shiftStartMins;
      mainStatus = 'First Half: Present (Short Leave)';
    }
    // After 13:00/13:30 → Half Day
    else if (inMins >= afternoonStartMins) {
      halfDayType = 'First Half Absent';
      mainStatus = 'Second Half: Present';
    }
    else {
      mainStatus = 'First Half: Present';
    }
  }

  // Evening punch rules
  if (timeOut) {
    // Left after 13:00 but before shift end → Check if half day
    if (outMins > afternoonStartMins && outMins < shiftEndMins) {
      // If left between 15:00-17:30 → Short Leave
      if (outMins >= toMinutes('15:00')) {
        shortLeaveMinutes += (shiftEndMins - outMins);
        if (mainStatus.includes('Present')) {
          mainStatus += ' (Short Leave)';
        }
      } else {
        // Left before 15:00 → Half Day
        halfDayType = 'Second Half Absent';
        if (mainStatus.includes('First Half')) {
          mainStatus = mainStatus.replace('First Half: Present', 'Half Day');
        } else {
          mainStatus = 'Half Day';
        }
      }
    }
    // Left before 13:00 → Half Day
    else if (outMins <= afternoonStartMins) {
      halfDayType = 'Second Half Absent';
      mainStatus = 'First Half: Present';
    }
  }

  // Combine status
  if (timeIn && timeOut) {
    const morningStatus = mainStatus.split(' & ')[0];
    
    if (halfDayType) {
      mainStatus = 'Half Day';
    } else if (shortLeaveMinutes > 0) {
      mainStatus = `${morningStatus} (Short Leave: ${Math.floor(shortLeaveMinutes / 60)}h ${shortLeaveMinutes % 60}m)`;
    }
  }

  return { mainStatus, shortLeaveMinutes, halfDayType };
}

// ✅ SINGLE DEFINITION - Calculate OT for a single day
function calculateOT(timeIn, timeOut, config, shift) {
  const toMinutes = (time) => {
    if (!time) return 0;
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  };

  const inMins = toMinutes(timeIn);
  let outMins = toMinutes(timeOut);
  const shiftStartMins = toMinutes(config.firstHalfStart);
  const shiftEndMins = toMinutes(config.shiftEnd);

  // Handle overnight shifts (Shift C)
  if (shift.includes('Shift C') && outMins < 12 * 60) {
    outMins += 24 * 60;
  }

  let otMinutes = 0;

  // Early arrival OT
  if (inMins < shiftStartMins) {
    otMinutes += (shiftStartMins - inMins);
  }

  // Late departure OT
  if (outMins > shiftEndMins) {
    otMinutes += (outMins - shiftEndMins);
  }

  // Round to nearest hour (minimum 1 hour)
  return otMinutes >= 60 ? Math.floor(otMinutes / 60) * 60 : 0;
}

// ============================================
// ROUTES START HERE
// ============================================

router.get('/', auth, async (req, res) => {
  try {
    console.log('\n=== 🚀 ATTENDANCE FETCH REQUEST DEBUG START ===');
    console.log('👤 User LoginType:', req.user?.loginType);
    console.log('🆔 User EmployeeID:', req.user?.employeeId);

    let filter = {};

    // Manager authorization
    if (req.user.loginType === 'Employee') {
      const managedEmployees = await Employee.find({ 
        managerId: req.user.employeeId 
      }).select('employeeId');

      if (managedEmployees.length > 0) {
        console.log(`👔 User is a MANAGER managing ${managedEmployees.length} employees`);
        const employeeIds = [
          req.user.employeeId,
          ...managedEmployees.map(e => e.employeeId)
        ];
        filter = { employeeId: { $in: employeeIds } };
      } else {
        filter = { employeeId: req.user.employeeId };
      }
      console.log('🎯 Filter for Employee/Manager:', filter);
    } 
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

    // Filter out hidden employees
    if (filter.employeeId && Array.isArray(filter.employeeId.$in)) {
      filter.employeeId.$in = filter.employeeId.$in.filter(
        id => !HIDDEN_EMPLOYEE_IDS.includes(id)
      );
    } else if (!filter.employeeId) {
      filter.employeeId = { $nin: HIDDEN_EMPLOYEE_IDS };
    } else if (HIDDEN_EMPLOYEE_IDS.includes(filter.employeeId)) {
      return res.json({ attendance: [], total: 0 });
    }

    // Apply other filters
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

    const attendance = await Attendance.find(filter)
      .select('employeeId name logDate timeIn timeOut status currentShift laApproval laReason approvalReason rejectionReason ot otEligible isManualEntry manualEntryBy hrRemarks shortLeaveMinutes halfDayType')
      .sort({ logDate: -1 })
      .lean()
      .maxTimeMS(5000);
    
    console.log(`📂 Fetched ${attendance.length} attendance records`);

    // Process attendance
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

      const isOtEligible = 
        ELIGIBLE_DEPARTMENTS.includes(employee.department) &&
        ELIGIBLE_DESIGNATIONS.includes(employee.designation);

      let ot = record.ot || 0;
      if (isOtEligible && record.timeIn && record.timeOut && ot === 0) {
        const outMins = toMins(record.timeOut);
        const inMins = toMins(record.timeIn);
        const endMins = toMins(config.shiftEnd);
        const startMins = toMins(config.firstHalfStart);

        let totalOT = 0;

        if (currentShift.includes('Shift C')) {
          const adj = outMins < 12 * 60 ? 24 * 60 : 0;
          totalOT = Math.max(0, outMins + adj - (6 * 60 + 30));
        } else {
          if (inMins < startMins) {
            totalOT += (startMins - inMins);
          }
          if (outMins > endMins) {
            totalOT += (outMins - endMins);
          }
        }

        if (totalOT > 0) {
          ot = Math.round(totalOT / 30) * 30;
        }
      }

      return {
        ...record,
        currentShift,
        otEligible: isOtEligible,
        ot: ot,
        status: record.status,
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

      const leaves = await Leave.find({
        employeeId: employee.employeeId,
        $or: [
          {
            leave_from: { $lte: today.toISOString() },
            leave_to: { $gte: fiveDaysAgo.toISOString() }
          }
        ]
      }).lean();

      const approvedLeaves = leaves.filter(leave => {
        if (leave.status && typeof leave.status === 'object') {
          return leave.status.ceo === 'Approved';
        }
        return leave.status === 'Approved';
      });

      const ods = await OD.find({
        employeeId: employee.employeeId,
        dateOut: { $lte: today },
        dateIn: { $gte: fiveDaysAgo },
      }).lean();

      const approvedODs = ods.filter(od => {
        if (od.status && typeof od.status === 'object') {
          return od.status.ceo === 'Approved';
        }
        return od.status === 'Approved';
      });

      const approvedDates = new Set();

      approvedLeaves.forEach(leave => {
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

      const unapprovedAbsences = attendanceRecords.filter(record => {
        const dateStr = new Date(record.logDate).toISOString().split('T')[0];
        return !approvedDates.has(dateStr);
      });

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

      const warningSent = consecutiveDays >= 3 ? await Notification.findOne({
        userId: employee.employeeId,
        alertType: 'warning',
        createdAt: { $gte: fiveDaysAgo },
      }) : null;

      if (consecutiveDays === 3 && !warningSent) {
        alerts.push({ employeeId: employee.employeeId, days: consecutiveDays });
      } else if (consecutiveDays === 5) {
        alerts.push({ employeeId: employee.employeeId, days: consecutiveDays });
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
          message: `Termination Notice: You have been absent without prior leave approval for 5 consecutive days.`,
        });
        if (hod) {
          global._io.to(hod.employeeId).emit('notification', {
            message: `Termination Notice: Employee ${employee.name} (${employee.employeeId}) has been absent for 5 consecutive days.`,
          });
        }
        if (ceo) {
          global._io.to(ceo.employeeId).emit('notification', {
            message: `Termination Notice: Employee ${employee.name} (${employee.employeeId}) has been absent for 5 consecutive days.`,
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

router.post('/test', auth, async (req, res) => {
  try {
    const { UserID, LogDate, LogTime, Direction, processed } = req.body;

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
      return res.status(400).json({ message: 'At least one field is required' });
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

    const employee = await Employee.findOne({ employeeId: attendance.employeeId }).populate('department');
    
    if (!employee) {
      return res.status(404).json({ message: 'Employee record not found for this attendance' });
    }

    console.log('Employee Department (raw):', employee.department);
    console.log('Employee Manager ID:', employee.managerId);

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

    // Block read-only managers
    const ALL_READONLY_MANAGERS = ['23004', '24001', '23001', '23008'];
    if (ALL_READONLY_MANAGERS.includes(req.user.employeeId) && laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
      return res.status(403).json({ 
        message: 'You are not authorized to approve/reject late arrivals.' 
      });
    }

    // Authorization checks
    let isAuthorized = false;
    let authorizationReason = '';

    if (attendance.employeeId === req.user.employeeId) {
      console.log('User updating own record');
      isAuthorized = true;
      authorizationReason = 'Own record';

      if (laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
        return res.status(403).json({ message: 'You cannot approve/reject your own late arrival' });
      }
    }
    else if (req.user.loginType === 'Employee' && laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
      console.log('Checking if user is manager...');
      if (employee.managerId === req.user.employeeId) {
        console.log('User is direct MANAGER');
        isAuthorized = true;
        authorizationReason = 'Manager approval';
      } else {
        return res.status(403).json({ 
          message: `Unauthorized: You are not the manager.` 
        });
      }
    }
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

      if (!employeeDeptId || hodDepartmentIds.length === 0) {
        return res.status(403).json({ message: 'Department info missing' });
      }

      if (!hodDepartmentIds.includes(employeeDeptId)) {
        return res.status(403).json({ message: `Unauthorized: Employee not in your department` });
      }

      isAuthorized = true;
      authorizationReason = 'HOD department access';

      if (laApproval && ['Allowed', 'Denied'].includes(laApproval) && attendance.employeeId === req.user.employeeId) {
        return res.status(403).json({ message: 'HOD cannot approve own request' });
      }
    }
    else if (req.user.loginType === 'CEO') {
      isAuthorized = true;
      authorizationReason = 'CEO access';
    }
    else if (req.user.loginType === 'Admin') {
      isAuthorized = true;
      authorizationReason = 'Admin access';
    }
    else {
      return res.status(403).json({ message: 'Unauthorized: No permission to update this record' });
    }

    console.log(`Authorization granted: ${authorizationReason}`);

    let approverName = req.user.name || req.user.employeeId || 'Unknown';
    if (!req.user.name && req.user.loginType !== 'Employee') {
      const fullUser = await Employee.findById(req.user.id);
      approverName = fullUser?.name || approverName;
    }

    // Handle apology submission
    if (laApproval === 'Pending' && laReason) {
      console.log('Employee submitting apology...');

      const now = new Date();
      const apologyCount = await ApologyCount.findOne({
        employeeId: attendance.employeeId,
        year: now.getFullYear(),
        month: now.getMonth() + 1,
      });

      if (apologyCount && apologyCount.count >= 3) {
        return res.status(400).json({ message: 'Apology limit (3 per month) reached.' });
      }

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

      attendance.status = newStatus;

      // Find approver
      let approver = null;
      const BYPASS_TO_23006 = ['24001', '23001', '23008'];
      const BYPASS_TO_24010 = ['23004'];

      if (employee.managerId && BYPASS_TO_23006.includes(employee.managerId)) {
        approver = await Employee.findOne({ employeeId: '23006' });
      } 
      else if (employee.managerId && BYPASS_TO_24010.includes(employee.managerId)) {
        approver = await Employee.findOne({ employeeId: '24010' });
      } 
      else if (employee.managerId) {
        approver = await Employee.findOne({ employeeId: employee.managerId });
      }

      if (!approver && employeeDeptId) {
        approver = await Employee.findOne({ 
          loginType: 'HOD',
          $or: [
            { department: employeeDeptId },
            { department: { $in: [employeeDeptId] } }
          ]
        });
      }

      if (!approver) {
        approver = await Employee.findOne({ employeeId: '24010' });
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

        if (approver.fcmToken) {
          try {
            await sendPushNotification(
              approver.fcmToken,
              "Late Arrival Apology",
              `${employee.name} | ${new Date(attendance.logDate).toLocaleDateString('en-GB')}`,
              { type: "late_arrival_apology_submitted", attendanceId: attendance._id.toString() }
            );
          } catch (fcmErr) {
            console.warn('⚠️ FCM Notification failed:', fcmErr.message);
          }
        }
      }
    }

    // Handle approval/rejection
    if (laApproval && ['Allowed', 'Denied'].includes(laApproval)) {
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
      let newStatus = attendance.status;

      if (laApproval === 'Allowed') {
        if (isFirstHalf) {
          newStatus = newStatus
            .replace(/First Half:\s*Present\s*\(LA:\s*Approval Pending\)/gi, 'First Half: Present (LA: Allowed)')
            .replace(/First Half:\s*Present\s*\(LA\)/gi, 'First Half: Present (LA: Allowed)')
            .replace(/FN:\s*Late Arrival\s*\(Approval Pending\)/gi, 'FN: Late Arrival (Allowed)')
            .replace(/FN:\s*Late Arrival/gi, 'FN: Late Arrival (Allowed)');
        } else {
          newStatus = newStatus
            .replace(/Second Half:\s*Present\s*\(LA:\s*Approval Pending\)/gi, 'Second Half: Present (LA: Allowed)')
            .replace(/Second Half:\s*Present\s*\(LA\)/gi, 'Second Half: Present (LA: Allowed)')
            .replace(/AN:\s*Late Arrival\s*\(Approval Pending\)/gi, 'AN: Late Arrival (Allowed)')
            .replace(/AN:\s*Late Arrival/gi, 'AN: Late Arrival (Allowed)');
        }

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
          try {
            await sendPushNotification(
              employee.fcmToken,
              "Late Arrival Approved",
              `${new Date(attendance.logDate).toLocaleDateString('en-GB')} - Approved by ${approverName}`,
              { type: "late_arrival_approved", attendanceId: attendance._id.toString() }
            );
          } catch (fcmErr) {
            console.warn('⚠️ FCM Approval notification failed:', fcmErr.message);
          }
        }
      } 
      else if (laApproval === 'Denied') {
        let deductionApplied = false;
        if (employee.paidLeaves >= 0.5) {
          employee.paidLeaves -= 0.5;
          deductionApplied = true;
        } 
        else if (employee.compensatoryAvailable?.some(e => e.status === 'Available' && e.hours >= 5)) {
          const entry = employee.compensatoryAvailable.find(e => e.status === 'Available' && e.hours >= 5);
          if (entry) {
            entry.status = 'Claimed';
            employee.compensatoryLeaves = (employee.compensatoryLeaves || 0) - 5;
            deductionApplied = true;
          }
        }

        if (isFirstHalf) {
          newStatus = newStatus
            .replace(/First Half:\s*Present\s*\(LA:\s*Approval Pending\)/gi, 'First Half: Late Arrival (Denied)')
            .replace(/First Half:\s*Present\s*\(LA\)(?!\s*\()/gi, 'First Half: Late Arrival (Denied)')
            .replace(/FN:\s*Late Arrival\s*\(Approval Pending\)/gi, 'FN: Late Arrival (Denied)')
            .replace(/FN:\s*Late Arrival(?!\s*\()/gi, 'FN: Late Arrival (Denied)');
        } else {
          newStatus = newStatus
            .replace(/Second Half:\s*Present\s*\(LA:\s*Approval Pending\)/gi, 'Second Half: Late Arrival (Denied)')
            .replace(/Second Half:\s*Present\s*\(LA\)(?!\s*\()/gi, 'Second Half: Late Arrival (Denied)')
            .replace(/AN:\s*Late Arrival\s*\(Approval Pending\)/gi, 'AN: Late Arrival (Denied)')
            .replace(/AN:\s*Late Arrival(?!\s*\()/gi, 'AN: Late Arrival (Denied)');
        }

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
          try {
            await sendPushNotification(
              employee.fcmToken,
              "Late Arrival Rejected",
              `${new Date(attendance.logDate).toLocaleDateString('en-GB')} - Rejected by ${approverName}`,
              { type: "late_arrival_rejected", attendanceId: attendance._id.toString() }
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

    if (laApproval === 'Denied') {
      await employee.save();
    }

    console.log('Attendance updated successfully');
    console.log('=== PUT REQUEST DEBUG END ===\n');

    res.json({ message: 'Attendance updated successfully', data: updatedAttendance });

  } catch (err) {
    console.error('💥 FULL ERROR IN ATTENDANCE UPDATE:', err);
    res.status(500).json({ 
      message: 'Server error while updating attendance',
      error: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
    });
  }
});

// ✅ SINGLE apology route (removed duplicate)
router.post('/apology', auth, async (req, res) => {
  try {
    const { employeeId } = req.body;
    if (!employeeId) {
      return res.status(400).json({ message: 'employeeId is required' });
    }

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;

    let record = await ApologyCount.findOne({ employeeId, year, month });
    if (!record) {
      record = new ApologyCount({ employeeId, year, month, count: 0 });
    }

    if (record.count >= 3) {
      return res.status(400).json({ message: 'Apology limit (3 per month) reached' });
    }

    record.count += 1;
    await record.save();

    console.log(`✅ Apology count updated for ${employeeId}: ${record.count}/3 for ${year}-${month}`);

    res.json({ success: true, count: record.count });
  } catch (err) {
    console.error('Error recording apology:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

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

router.post('/manual-entry', auth, role(['Admin', 'HR']), async (req, res) => {
  try {
    const { employeeId, logDate, timeIn, timeOut, remarks } = req.body;

    if (!employeeId || !logDate) {
      return res.status(400).json({ message: 'Employee ID and Log Date are required' });
    }

    const existingAttendance = await Attendance.findOne({ 
      employeeId, 
      logDate: new Date(logDate) 
    });

    if (existingAttendance) {
      return res.status(400).json({ message: 'Attendance record already exists for this date' });
    }

    const employee = await Employee.findOne({ employeeId }).populate('department');
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const logDateObj = new Date(logDate);
    let currentShift = 'General (09:00-17:30)';
    
    if (employee.shift && employee.shiftEffectiveFrom) {
      const effectiveFrom = new Date(employee.shiftEffectiveFrom);
      const validUpto = employee.shiftValidUpto ? new Date(employee.shiftValidUpto) : null;
      
      if (logDateObj >= effectiveFrom && (!validUpto || logDateObj <= validUpto)) {
        currentShift = employee.shift;
      }
    }

    const status = calculateDetailedStatus(timeIn, timeOut, currentShift);

    const newAttendance = new Attendance({
      employeeId,
      userId: employee.userId || employeeId,
      name: employee.name,
      logDate: logDateObj,
      timeIn: timeIn || null,
      timeOut: timeOut || null,
      currentShift,
      status: status.mainStatus,
      hrRemarks: remarks || '',
      isManualEntry: true,
      manualEntryBy: req.user.employeeId,
      manualEntryAt: new Date(),
      shortLeaveMinutes: status.shortLeaveMinutes,
      halfDayType: status.halfDayType,
    });

    await newAttendance.save();

    res.status(201).json({
      message: 'Manual attendance entry created successfully',
      data: newAttendance
    });

  } catch (err) {
    console.error('Error creating manual entry:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.get('/ot-summary/:employeeId/:month', auth, async (req, res) => {
  try {
    const { employeeId, month } = req.params;
    
    const [year, monthNum] = month.split('-').map(Number);
    const startDate = new Date(year, monthNum - 1, 1);
    const endDate = new Date(year, monthNum, 0, 23, 59, 59, 999);

    const employee = await Employee.findOne({ employeeId }).populate('department');
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const isOtEligible = 
      ELIGIBLE_DEPARTMENTS.includes(employee.department?.name) &&
      ELIGIBLE_DESIGNATIONS.includes(employee.designation);

    if (!isOtEligible) {
      return res.json({
        employeeId,
        month,
        totalOtMinutes: 0,
        totalOtHours: 0,
        dailyOt: [],
        message: 'Employee not eligible for OT'
      });
    }

    const attendance = await Attendance.find({
      employeeId,
      logDate: { $gte: startDate, $lte: endDate },
      timeIn: { $exists: true, $ne: null },
      timeOut: { $exists: true, $ne: null }
    }).sort({ logDate: 1 }).lean();

    const dailyOt = attendance.map(record => {
      const shift = record.currentShift || 'General (09:00-17:30)';
      const config = SHIFT_CONFIG[shift] || SHIFT_CONFIG['General (09:00-17:30)'];
      
      const otMinutes = calculateOT(record.timeIn, record.timeOut, config, shift);
      
      return {
        date: record.logDate,
        timeIn: record.timeIn,
        timeOut: record.timeOut,
        shift: shift,
        otMinutes,
        otHours: (otMinutes / 60).toFixed(2)
      };
    });

    const totalOtMinutes = dailyOt.reduce((sum, day) => sum + day.otMinutes, 0);
    const totalOtHours = (totalOtMinutes / 60).toFixed(2);

    res.json({
      employeeId,
      employeeName: employee.name,
      month,
      totalOtMinutes,
      totalOtHours,
      dailyOt,
      isOtEligible: true
    });

  } catch (err) {
    console.error('Error fetching OT summary:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.post('/recalculate-ot', auth, role(['Admin']), async (req, res) => {
  try {
    const { month } = req.body;
    
    const [year, monthNum] = month.split('-').map(Number);
    const startDate = new Date(year, monthNum - 1, 1);
    const endDate = new Date(year, monthNum, 0, 23, 59, 59, 999);

    const attendance = await Attendance.find({
      logDate: { $gte: startDate, $lte: endDate },
      timeIn: { $exists: true, $ne: null },
      timeOut: { $exists: true, $ne: null }
    });

    let updated = 0;
    for (const record of attendance) {
      const employee = await Employee.findOne({ employeeId: record.employeeId }).populate('department');
      if (!employee) continue;

      const isOtEligible = 
        ELIGIBLE_DEPARTMENTS.includes(employee.department?.name) &&
        ELIGIBLE_DESIGNATIONS.includes(employee.designation);

      if (isOtEligible) {
        const shift = record.currentShift || 'General (09:00-17:30)';
        const config = SHIFT_CONFIG[shift];
        const otMinutes = calculateOT(record.timeIn, record.timeOut, config, shift);

        record.ot = otMinutes;
        record.otEligible = true;
        record.otCalculatedAt = new Date();
        await record.save();
        updated++;
      }
    }

    res.json({ message: `Recalculated OT for ${updated} records` });
  } catch (err) {
    console.error('Error recalculating OT:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

router.put('/:id/add-punch', auth, role(['Admin', 'HR']), async (req, res) => {
  try {
    const { timeIn, timeOut, remarks } = req.body;
    
    const attendance = await Attendance.findById(req.params.id);
    if (!attendance) {
      return res.status(404).json({ message: 'Attendance record not found' });
    }

    const employee = await Employee.findOne({ employeeId: attendance.employeeId }).populate('department');
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const logDate = new Date(attendance.logDate);
    let currentShift = attendance.currentShift || 'General (09:00-17:30)';
    
    if (employee.shift && employee.shiftEffectiveFrom) {
      const effectiveFrom = new Date(employee.shiftEffectiveFrom);
      const validUpto = employee.shiftValidUpto ? new Date(employee.shiftValidUpto) : null;
      
      if (logDate >= effectiveFrom && (!validUpto || logDate <= validUpto)) {
        currentShift = employee.shift;
      }
    }

    let wasUpdated = false;
    
    if (!attendance.timeIn && timeIn) {
      attendance.timeIn = timeIn;
      wasUpdated = true;
      console.log(`✅ Added missing timeIn: ${timeIn}`);
    }
    
    if (!attendance.timeOut && timeOut) {
      attendance.timeOut = timeOut;
      wasUpdated = true;
      console.log(`✅ Added missing timeOut: ${timeOut}`);
    }

    if (!wasUpdated) {
      return res.status(400).json({ 
        message: 'No missing punch to update. Both timeIn and timeOut already exist.' 
      });
    }

    const status = calculateDetailedStatus(
      attendance.timeIn, 
      attendance.timeOut, 
      currentShift
    );

    attendance.status = status.mainStatus;
    attendance.shortLeaveMinutes = status.shortLeaveMinutes;
    attendance.halfDayType = status.halfDayType;
    attendance.currentShift = currentShift;
    attendance.isManualEntry = true;
    attendance.manualEntryBy = req.user.employeeId;
    attendance.manualEntryAt = new Date();
    
    if (remarks) {
      attendance.hrRemarks = remarks;
    }

    await attendance.save();

    console.log(`✅ Updated attendance for ${attendance.employeeId}:`, {
      timeIn: attendance.timeIn,
      timeOut: attendance.timeOut,
      status: attendance.status
    });

    res.json({
      message: 'Missing punch added successfully',
      data: attendance
    });

  } catch (err) {
    console.error('Error adding missing punch:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

export default router;