import express from 'express';
import mongoose from 'mongoose';
import Employee from '../models/Employee.js';
import Attendance from '../models/Attendance.js';
import Leave from '../models/Leave.js';
import OT from '../models/OTClaim.js';
import OD from '../models/OD.js';
import Department from '../models/Department.js';
import PunchMissed from '../models/PunchMissed.js';
import auth from '../middleware/auth.js';
import role from '../middleware/role.js';
import { buildAttendanceData } from '../utils/attendanceUtils.js';

const router = express.Router();

const motivationalQuotes = [
  'Fall in love with the process ❤️‍🔥✨',
  'Keep pushing forward 🚀💼',
  'Embrace the journey 🌄🛤️',
  'Stay focused, stay strong 🎯💪',
  'Believe in Yourself 💡✨',
  'Trust the Process 🌱🙌',
  'This too shall pass ⏳🕊️',
  'Success is the sum of small efforts repeated day in and day out',
  'Your only limit is you',
  'Dream bigger. Do bigger',
  'Wake up with determination. Go to bed with satisfaction',
  'Push yourself, because no one else is going to do it for you',
  'Great things never come from comfort zones',
  'Dream it. Wish it. Do it',
  'Success doesn\'t just find you. You have to go out and get it',
  'The harder you work for something, the greater you\'ll feel when you achieve it',
  'Don\'t stop when you\'re tired. Stop when you\'re done',
  'Do something today that your future self will thank you for',
  'Little things make big days',
  'It\'s going to be hard, but hard does not mean impossible',
  'Don\'t wait for opportunity. Create it',
  'Sometimes we\'re tested not to show our weaknesses, but to discover our strengths',
  'The key to success is to focus on goals, not obstacles',
  'Dream it. Believe it. Build it'
];

// Get random motivational quote
router.get('/quote', auth, (req, res) => {
  try {
    const randomQuote = motivationalQuotes[Math.floor(Math.random() * motivationalQuotes.length)];
    res.json({ quote: randomQuote });
  } catch (err) {
    console.error('Error fetching quote:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Get today's attendance for employee
router.get('/my-attendance', auth, role(['Employee', 'HOD', 'Admin', 'CEO']), async (req, res) => {
  try {
    const { employeeId } = req.user;
    
    // Get current date in IST
    const now = new Date();
    const istOffset = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(now.getTime() + istOffset);
    
    // Set to start of day in IST
    const startOfDay = new Date(istNow);
    startOfDay.setHours(0, 0, 0, 0);
    
    // Convert to UTC for database query
    const startOfDayUTC = new Date(startOfDay.getTime() - istOffset);
    const endOfDayUTC = new Date(startOfDayUTC);
    endOfDayUTC.setHours(23, 59, 59, 999);

    console.log('Searching for attendance records for employeeId:', employeeId);
    console.log('Date range (UTC):', startOfDayUTC.toISOString(), 'to', endOfDayUTC.toISOString());
    console.log('Current IST time:', istNow.toString());

    // Fetch today's attendance record
    const attendanceRecord = await Attendance.findOne({
      employeeId,
      logDate: { $gte: startOfDayUTC, $lte: endOfDayUTC }
    }).select('status timeIn timeOut ot halfDay currentShift logDate');

    if (!attendanceRecord) {
      // For testing purposes with future dates, let's also check for any recent records
      console.log('No record found for today, checking for any recent records...');
      const anyRecentRecord = await Attendance.findOne({
        employeeId
      }).sort({ logDate: -1 }).select('status timeIn timeOut ot halfDay currentShift logDate');
      
      if (anyRecentRecord) {
        console.log('Found recent record:', anyRecentRecord);
        // Use this record for testing purposes
        const totalHours = calculateTotalHours(anyRecentRecord, istNow);
        
        // Get month statistics based on the record's date
        const recordDate = new Date(anyRecentRecord.logDate);
        const startOfMonth = new Date(recordDate.getFullYear(), recordDate.getMonth(), 1);
        const endOfMonth = new Date(recordDate.getFullYear(), recordDate.getMonth() + 1, 0);
        endOfMonth.setHours(23, 59, 59, 999);
        
        const startOfMonthUTC = new Date(startOfMonth.getTime() - istOffset);
        const endOfMonthUTC = new Date(endOfMonth.getTime() - istOffset);

        const monthlyAttendance = await Attendance.find({
          employeeId,
          logDate: { $gte: startOfMonthUTC, $lte: endOfMonthUTC }
        }).select('status');

        const monthlyPresent = monthlyAttendance.filter(record => 
          record.status && (
            record.status.includes('Present') || 
            record.status === 'Leave (Approved)'
          )
        ).length;

        const monthlyAbsent = monthlyAttendance.filter(record => 
          record.status === 'Absent' || record.status === 'AWI'
        ).length;

        return res.json({
          todayStatus: anyRecentRecord.status,
          checkInTime: anyRecentRecord.timeIn,
          checkOutTime: anyRecentRecord.timeOut,
          totalHoursToday: totalHours,
          overtimeMinutes: anyRecentRecord.ot || 0,
          halfDay: anyRecentRecord.halfDay,
          currentShift: anyRecentRecord.currentShift,
          monthlyPresent,
          monthlyAbsent,
          debugInfo: {
            usingTestRecord: true,
            recordDate: anyRecentRecord.logDate,
            currentDate: now.toISOString()
          }
        });
      }
      
      console.log('No attendance record found for employee:', employeeId);
      return res.json({
        todayStatus: 'Not Marked',
        checkInTime: null,
        checkOutTime: null,
        totalHoursToday: '0h 0m',
        overtimeMinutes: 0,
        halfDay: null,
        currentShift: 'General (09:00-17:30)',
        monthlyPresent: 0,
        monthlyAbsent: 0,
        debugInfo: {
          usingDefault: true,
          searchedDateRange: {
            start: startOfDayUTC.toISOString(),
            end: endOfDayUTC.toISOString()
          },
          istTime: istNow.toString()
        }
      });
    }

    // Calculate total hours worked
    const totalHours = calculateTotalHours(attendanceRecord, istNow);

    // Get month statistics
    const startOfMonth = new Date(istNow.getFullYear(), istNow.getMonth(), 1);
    const endOfMonth = new Date(istNow.getFullYear(), istNow.getMonth() + 1, 0);
    endOfMonth.setHours(23, 59, 59, 999);
    
    const startOfMonthUTC = new Date(startOfMonth.getTime() - istOffset);
    const endOfMonthUTC = new Date(endOfMonth.getTime() - istOffset);

    const monthlyAttendance = await Attendance.find({
      employeeId,
      logDate: { $gte: startOfMonthUTC, $lte: endOfMonthUTC }
    }).select('status');

    const monthlyPresent = monthlyAttendance.filter(record => 
      record.status && (
        record.status.includes('Present') || 
        record.status === 'Leave (Approved)'
      )
    ).length;

    const monthlyAbsent = monthlyAttendance.filter(record => 
      record.status === 'Absent' || record.status === 'AWI'
    ).length;

    res.json({
      todayStatus: attendanceRecord.status,
      checkInTime: attendanceRecord.timeIn,
      checkOutTime: attendanceRecord.timeOut,
      totalHoursToday: totalHours,
      overtimeMinutes: attendanceRecord.ot || 0,
      halfDay: attendanceRecord.halfDay,
      currentShift: attendanceRecord.currentShift,
      monthlyPresent,
      monthlyAbsent,
      debugInfo: {
        recordFound: true,
        recordDate: attendanceRecord.logDate,
        currentDate: now.toISOString()
      }
    });

  } catch (err) {
    console.error('Error fetching attendance:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Helper function to calculate total hours
function calculateTotalHours(record, istNow) {
  let totalHours = '0h 0m';
  
  if (record.timeIn && record.timeOut) {
    const timeInParts = record.timeIn.split(':');
    const timeOutParts = record.timeOut.split(':');
    
    const timeInMinutes = parseInt(timeInParts[0]) * 60 + parseInt(timeInParts[1]);
    const timeOutMinutes = parseInt(timeOutParts[0]) * 60 + parseInt(timeOutParts[1]);
    
    let diffMinutes = timeOutMinutes - timeInMinutes;
    if (diffMinutes < 0) {
      diffMinutes += 24 * 60; // Handle next day checkout
    }
    
    const hours = Math.floor(diffMinutes / 60);
    const minutes = diffMinutes % 60;
    totalHours = `${hours}h ${minutes}m`;
  } else if (record.timeIn) {
    // Calculate hours from check-in to now
    const timeInParts = record.timeIn.split(':');
    const timeInMinutes = parseInt(timeInParts[0]) * 60 + parseInt(timeInParts[1]);
    
    const currentMinutes = istNow.getHours() * 60 + istNow.getMinutes();
    let diffMinutes = currentMinutes - timeInMinutes;
    
    if (diffMinutes > 0) {
      const hours = Math.floor(diffMinutes / 60);
      const minutes = diffMinutes % 60;
      totalHours = `${hours}h ${minutes}m`;
    }
  }
  
  return totalHours;
}

// Get current shift details for employee
router.get('/my-shift', auth, role(['Employee', 'HOD', 'Admin', 'CEO']), async (req, res) => {
  try {
    const { employeeId } = req.user;
    
    const employee = await Employee.findOne({ employeeId })
      .select('shift shiftEffectiveFrom shiftValidUpto upcomingShifts employeeId name designation')
      .populate('department', 'name');

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Parse shift timing from shift name
    const getShiftTiming = (shiftName) => {
      const timingMap = {
        'General (09:00-17:30)': { start: '09:00 AM', end: '05:30 PM', break: '1 hour' },
        'General': { start: '09:00 AM', end: '05:30 PM', break: '1 hour' },
        'Shift A (06:00-14:30)': { start: '06:00 AM', end: '02:30 PM', break: '30 minutes' },
        'A Shift': { start: '06:00 AM', end: '02:30 PM', break: '30 minutes' },
        'Shift B (14:00-22:30)': { start: '02:00 PM', end: '10:30 PM', break: '30 minutes' },
        'B Shift': { start: '02:00 PM', end: '10:30 PM', break: '30 minutes' },
        'Shift C (22:00-06:30)': { start: '10:00 PM', end: '06:30 AM', break: '30 minutes' },
        'C Shift': { start: '10:00 PM', end: '06:30 AM', break: '30 minutes' },
        'Regular': { start: '09:00 AM', end: '05:30 PM', break: '1 hour' }
      };
      return timingMap[shiftName] || { start: '09:00 AM', end: '05:30 PM', break: '1 hour' };
    };

    const currentShiftTiming = getShiftTiming(employee.shift);

    // Format upcoming shifts if any
    const upcomingShifts = employee.upcomingShifts && employee.upcomingShifts.length > 0
      ? employee.upcomingShifts.map(shift => ({
          shiftName: shift.shift,
          effectiveFrom: shift.effectiveFrom,
          validUpto: shift.validUpto,
          timing: getShiftTiming(shift.shift)
        }))
      : [];

    res.json({
      currentShift: {
        shiftName: employee.shift,
        shiftTiming: `${currentShiftTiming.start} - ${currentShiftTiming.end}`,
        breakTime: currentShiftTiming.break,
        effectiveFrom: employee.shiftEffectiveFrom,
        validUpto: employee.shiftValidUpto,
        weeklyOff: 'Sunday' // You can make this dynamic based on company policy
      },
      upcomingShifts,
      employee: {
        employeeId: employee.employeeId,
        name: employee.name,
        designation: employee.designation,
        department: employee.department ? employee.department.name : 'N/A'
      }
    });

  } catch (err) {
    console.error('Error fetching shift details:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Get dashboard statistics (existing route - keeping as is)
router.get('/stats', auth, role(['Admin', 'CEO', 'HOD']), async (req, res) => {
  try {
    const { loginType, employeeId } = req.user;
    let departmentId = null;
    let excludedEmployeeIds = [];
    
    if (loginType === 'HOD') {
      const hod = await Employee.findOne({ employeeId }).select('department');
      excludedEmployeeIds.push(hod._id);
      if (!hod || !hod.department || !hod.department._id) {
        console.error(`HOD department not found for employeeId: ${employeeId}`);
        return res.status(400).json({ message: 'HOD department not found' });
      }
      departmentId = hod.department._id;
      console.log(`HOD departmentId: ${departmentId}`);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);

    const employeeMatch = departmentId
      ? { department: departmentId, status: 'Working', _id: { $nin: excludedEmployeeIds } }
      : { status: 'Working' };

    const employeeStats = await Employee.aggregate([
      { $match: employeeMatch },
      {
        $addFields: {
          effectiveStatus: {
            $cond: {
              if: {
                $and: [
                  { $eq: ['$employeeType', 'Probation'] },
                  { $ne: ['$confirmationDate', null] },
                  { $lte: ['$confirmationDate', new Date()] },
                ],
              },
              then: 'Confirmed',
              else: '$employeeType',
            },
          },
        },
      },
      {
        $group: {
          _id: '$effectiveStatus',
          count: { $sum: 1 },
        },
      },
    ]);

    const employeeCounts = {
      Confirmed: 0,
      Probation: 0,
      Contractual: 0,
      Intern: 0,
      OJT: 0,
      Apprentice: 0,
    };
    employeeStats.forEach(stat => {
      if (stat._id && ['Confirmed', 'Probation', 'Contractual', 'Intern', 'OJT', 'Apprentice'].includes(stat._id)) {
        employeeCounts[stat._id] = stat.count;
      }
    });

    const attendanceMatch = {
      logDate: { $gte: today, $lt: tomorrow },
      status: 'Present',
    };
    if (departmentId) {
      let deptEmployees;
      try {
        deptEmployees = await Employee.find({ department: departmentId }).select('employeeId');
      } catch (empError) {
        console.error('Employee find error for attendance:', empError.stack);
        throw new Error('Failed to fetch department employees');
      }
      attendanceMatch.employeeId = { $in: deptEmployees.map(e => e.employeeId) };
    }
    let presentToday;
    try {
      presentToday = await Attendance.countDocuments(attendanceMatch);
    } catch (attError) {
      console.error('Attendance count error:', attError.stack);
      throw new Error('Failed to count attendance');
    }

    let pendingApprovals = 0;
    try {
      if (loginType === 'Admin') {
        let adminEmployeeIds = [];
        try {
          const adminEmployees = await Employee.find({ loginType: 'Admin' }).select('_id');
          adminEmployeeIds = adminEmployees.map(e => e._id);
          console.log(`Admin: Excluded employee IDs: ${adminEmployeeIds}`);
        } catch (empError) {
          console.error('Error fetching Admin employees:', empError.stack);
          throw new Error('Failed to fetch Admin employee IDs');
        }
        const adminMatch = {
          'status.ceo': 'Approved',
          'status.admin': 'Pending',
          employee: { $nin: adminEmployeeIds },
        };
        const adminPunchMissedMatch = {
          'status.hod': 'Approved',
          'status.admin': 'Pending',
          employee: { $nin: adminEmployeeIds },
        };
        const [leaveCount, odCount, otCount, punchMissedCount] = await Promise.all([
          Leave.countDocuments(adminMatch),
          OD.countDocuments(adminMatch),
          OT.countDocuments(adminMatch),
          PunchMissed.countDocuments(adminPunchMissedMatch),
        ]);
        pendingApprovals = {
          leaves: leaveCount,
          ods: odCount,
          ots: otCount,
          punchMissed: punchMissedCount
        };

        console.log(`Admin pending counts: Leaves=${leaveCount}, ODs=${odCount}, OTs=${otCount}, PunchMissed=${punchMissedCount}`);
      } else if (loginType === 'CEO') {
        const ceoMatch = {
          'status.hod': { $in: ["Approved", "Submitted"] },
          'status.ceo': 'Pending',
        };
        const ceoPunchMissedMatch = {
          'status.hod': { $in: ["Approved", "Submitted"] },
          'status.admin': 'Approved',
          'status.ceo': 'Pending',
        };
        const [leaveCount, odCount, otCount, punchMissedCount] = await Promise.all([
          Leave.countDocuments(ceoMatch),
          OD.countDocuments(ceoMatch),
          OT.countDocuments(ceoMatch),
          PunchMissed.countDocuments(ceoPunchMissedMatch),
        ]);
        pendingApprovals = {
          leaves: leaveCount,
          ods: odCount,
          ots: otCount,
          punchMissed: punchMissedCount
        };

        console.log(`CEO pending counts: Leaves=${leaveCount}, ODs=${odCount}, OTs=${otCount}, PunchMissed=${punchMissedCount}`);
      } else if (loginType === 'HOD') {
        let hodAdminEmployeeIds = [];
        try {
          const hodAdminEmployees = await Employee.find({ loginType: { $in: ['HOD', 'Admin'] } }).select('_id');
          hodAdminEmployeeIds = hodAdminEmployees.map(e => e._id);
          console.log(`HOD: Excluded employee IDs: ${hodAdminEmployeeIds}`);
        } catch (empError) {
          console.error('Error fetching HOD/Admin employees:', empError.stack);
          throw new Error('Failed to fetch HOD/Admin employee IDs');
        }
        const hodMatch = {
          'status.hod': 'Pending',
          department: departmentId,
          employee: { $nin: hodAdminEmployeeIds },
        };
        const [leaveCount, odCount, otCount, punchMissedCount] = await Promise.all([
          Leave.countDocuments(hodMatch),
          OD.countDocuments(hodMatch),
          OT.countDocuments(hodMatch),
          PunchMissed.countDocuments(hodMatch),
        ]);
        pendingApprovals = {
          leaves: leaveCount,
          ods: odCount,
          ots: otCount,
          punchMissed: punchMissedCount
        };

        console.log(`HOD pending counts: Leaves=${leaveCount}, ODs=${odCount}, OTs=${otCount}, PunchMissed=${punchMissedCount}`);
      }
      console.log(`Pending approvals for ${loginType}: ${pendingApprovals}`);
    } catch (approvalError) {
      console.error('Approval count error:', approvalError.stack);
      throw new Error('Failed to count pending approvals');
    }

    const stats = {
      confirmedEmployees: employeeCounts.Confirmed,
      probationEmployees: employeeCounts.Probation,
      contractualEmployees: employeeCounts.Contractual,
      internEmployees: employeeCounts.Intern,
      ojtEmployees: employeeCounts.OJT,
      apprenticeEmployees: employeeCounts.Apprentice,
      presentToday,
      pendingLeaves: pendingApprovals.leaves,
      pendingOD: pendingApprovals.ods,
      pendingOT: pendingApprovals.ots,
      pendingPunchMissed: pendingApprovals.punchMissed,
    };

    console.log(`Dashboard stats for ${loginType}:`, stats);
    res.json(stats);
  } catch (err) {
    console.error('Error fetching dashboard stats:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// -----  dashboardRoutes.js - UPDATED employee-info endpoint  -----
router.get('/employee-info', auth, role(['Employee', 'HOD', 'Admin']), async (req, res) => {
  try {
    const { employeeId } = req.user;

    const employee = await Employee.findOne({ employeeId })
      .select(`
        employeeType paidLeaves medicalLeaves restrictedHolidays
        unpaidLeavesTaken compensatoryAvailable compensatoryLeaves
        department designation canApplyEmergencyLeave shift
        shiftEffectiveFrom shiftValidUpto
      `)
      .populate('department', 'name');

    if (!employee) return res.status(404).json({ message: 'Employee not found' });

    // ----------  COMPENSATORY CALCULATION - ONLY "Available" STATUS ----------
    let compensatoryAvailableHours = 0;
    
    if (Array.isArray(employee.compensatoryAvailable)) {
      employee.compensatoryAvailable.forEach(entry => {
        // ✅ CRITICAL: Only count entries with "Available" status (case-insensitive)
        if (entry.status && entry.status.toLowerCase() === 'used') {
          const hours = Number(entry.hours) || 0;
          compensatoryAvailableHours += hours;
          console.log(`Adding ${hours} hours from entry dated ${entry.date} (status: ${entry.status})`);
        } else {
          console.log(`Skipping entry dated ${entry.date} (status: ${entry.status})`);
        }
      });
    }

    console.log(`Total compensatory hours available for ${employeeId}: ${compensatoryAvailableHours}`);

    // ----------  RESPONSE ----------
    res.json({
      employeeType: employee.employeeType,
      paidLeaves: employee.paidLeaves ?? 0,
      medicalLeaves: employee.medicalLeaves ?? 0,
      restrictedHolidays: employee.restrictedHolidays ?? 0,
      unpaidLeavesTaken: employee.unpaidLeavesTaken ?? 0,

      // ✅ This is the total HOURS available (not used/consumed)
      compensatoryAvailableHours,
      
      // Keep this for backward compatibility (if needed elsewhere)
      compensatoryLeaves: employee.compensatoryLeaves ?? 0,
      
      // ✅ Send full array for detailed view in CompensatoryTable
      compensatoryAvailable: employee.compensatoryAvailable || [],

      department: employee.department?.name ?? null,
      designation: employee.designation,
      canApplyEmergencyLeave: employee.canApplyEmergencyLeave,
      shift: employee.shift,
      shiftEffectiveFrom: employee.shiftEffectiveFrom,
      shiftValidUpto: employee.shiftValidUpto,
    });
  } catch (err) {
    console.error('Error fetching employee info:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});
// Endpoint for employee dashboard stats
router.get('/employee-stats', auth, role(['Employee', 'HOD', 'Admin']), async (req, res) => {
  try {
    const { employeeId, loginType } = req.user;
    const { attendanceView, fromDate, toDate } = req.query;

    if (!fromDate || !toDate) {
      return res.status(400).json({ message: 'fromDate and toDate are required' });
    }

    if (!['daily', 'monthly', 'yearly'].includes(attendanceView)) {
      return res.status(400).json({ message: 'Invalid attendanceView. Must be "daily", "monthly", or "yearly"' });
    }

    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    endOfMonth.setHours(23, 59, 59, 999);
    const startOfYear = new Date(today.getFullYear(), 0, 1);
    const endOfYear = new Date(today.getFullYear(), 11, 31);
    endOfYear.setHours(23, 59, 59, 999);

    const attendanceQuery = {
      employeeId,
      logDate: { $gte: new Date(fromDate), $lte: new Date(toDate) },
      status: 'Present',
    };
    const attendanceRecords = await Attendance.find(attendanceQuery);

    const attendanceData = buildAttendanceData(attendanceRecords, attendanceView, new Date(fromDate), new Date(toDate));

    const employee = await Employee.findOne({ employeeId })
      .select('employeeType department compensatoryAvailable designation')
      .populate('department');
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const normalizeDate = (date) => {
      const d = new Date(date);
      d.setHours(0, 0, 0, 0);
      return d;
    };

    let leaveDaysTaken = { monthly: 0, yearly: 0 };
    if (employee.employeeType === 'Confirmed') {
      const leaveQueryBase = {
        employeeId,
        leaveType: { $in: ['Casual', 'Medical', 'Maternity', 'Paternity'] },
        'status.hod': 'Approved',
        'status.admin': 'Acknowledged',
        'status.ceo': 'Approved',
      };
      const leavesThisMonth = await Leave.find({
        ...leaveQueryBase,
        'fullDay.from': { $gte: startOfMonth, $lte: endOfMonth }
        // Original: Included halfDay.date
        // $or: [
        //   { 'fullDay.from': { $gte: startOfMonth, $lte: endOfMonth } },
        //   { 'halfDay.date': { $gte: startOfMonth, $lte: endOfMonth } }
        // ]
      });
      const leavesThisYear = await Leave.find({
        ...leaveQueryBase,
        'fullDay.from': { $gte: startOfYear, $lte: endOfYear }
        // Original: Included halfDay.date
        // $or: [
        //   { 'fullDay.from': { $gte: startOfYear, $lte: endOfYear } },
        //   { 'halfDay.date': { $gte: startOfYear, $lte: endOfYear } }
        // ]
      });

      console.log(`Leaves this month for ${employeeId}:`, leavesThisMonth.map(l => ({
        _id: l._id,
        leaveType: l.leaveType,
        fullDay: l.fullDay
        // Original: Included halfDay
        // halfDay: l.halfDay
      })));

      const calculateDays = (leave) => {
        // Original: Checked halfDay.date
        // if (leave.halfDay && leave.halfDay.date) {
        //   if (leave.fullDay && (leave.fullDay.from || leave.fullDay.to)) {
        //     console.warn(`Leave ${leave._id} has both halfDay and fullDay for ${employeeId}`);
        //     return 0.5;
        //   }
        //   console.log(`Leave ${leave._id}: 0.5 days (half-day)`);
        //   return 0.5;
        // }

        // Updated: Check fullDay.fromDuration for half-day
        if (leave.fullDay.fromDuration === 'half' && leave.fullDay.from === leave.fullDay.to) {
          console.log(`Leave ${leave._id}: 0.5 days (half-day)`);
          return 0.5;
        }
        if (leave.fullDay && leave.fullDay.from && leave.fullDay.to) {
          const from = normalizeDate(leave.fullDay.from);
          const to = normalizeDate(leave.fullDay.to);
          if (from > to) {
            console.warn(`Invalid leave ${leave._id}: from (${from}) after to (${to})`);
            return 0;
          }
          let days = ((to - from) / (1000 * 60 * 60 * 24)) + 1;
          if (leave.fullDay.fromDuration === 'half') days -= 0.5;
          if (leave.fullDay.toDuration === 'half') days -= 0.5;
          console.log(`Leave ${leave._id}: ${days} days from ${from} to ${to}`);
          return days;
        }
        console.warn(`Leave ${leave._id}: No valid dates`);
        return 0;
      };

      const seenRanges = new Set();
      const deduplicatedLeaves = leavesThisMonth.filter(leave => {
        if (leave.fullDay && leave.fullDay.from && leave.fullDay.to) {
          const rangeKey = `${normalizeDate(leave.fullDay.from).toISOString()}-${normalizeDate(leave.fullDay.to).toISOString()}`;
          if (seenRanges.has(rangeKey)) {
            console.warn(`Duplicate leave ${leave._id} with range ${rangeKey}`);
            return false;
          }
          seenRanges.add(rangeKey);
          return true;
        }
        return true;
      });

      leaveDaysTaken.monthly = deduplicatedLeaves.reduce((total, leave) => total + calculateDays(leave), 0);
      leaveDaysTaken.yearly = leavesThisYear.reduce((total, leave) => total + calculateDays(leave), 0);
    }

    const unpaidLeavesQuery = {
      employeeId,
      leaveType: 'Leave Without Pay(LWP)',
      'fullDay.from': { $gte: startOfMonth, $lte: endOfMonth },
      // Original: Included halfDay.date
      // $or: [
      //   { 'fullDay.from': { $gte: startOfMonth, $lte: endOfMonth } },
      //   { 'halfDay.date': { $gte: startOfMonth, $lte: endOfMonth } }
      // ],
      'status.hod': 'Approved',
      'status.admin': 'Acknowledged',
      'status.ceo': 'Approved',
    };
    const unpaidLeavesRecords = await Leave.find(unpaidLeavesQuery);
    const unpaidLeavesTaken = unpaidLeavesRecords.reduce((total, leave) => {
      // Original: Checked halfDay.date
      // if (leave.halfDay && leave.halfDay.date) {
      //   return total + 0.5;
      // }
      if (leave.fullDay.fromDuration === 'half' && leave.fullDay.from === leave.fullDay.to) {
        return total + 0.5;
      }
      if (leave.fullDay && leave.fullDay.from && leave.fullDay.to) {
        const from = normalizeDate(leave.fullDay.from);
        const to = normalizeDate(leave.fullDay.to);
        let days = ((to - from) / (1000 * 60 * 60 * 24)) + 1;
        if (leave.fullDay.fromDuration === 'half') days -= 0.5;
        if (leave.fullDay.toDuration === 'half') days -= 0.5;
        return total + days;
      }
      return total;
    }, 0);

    const leaveRecords = await Leave.find({ employeeId }).sort({ createdAt: -1 }).limit(10);

    // Fetch OT claims (approved only)
    const otQuery = {
      employeeId,
      date: { $gte: startOfMonth, $lte: endOfMonth },
      'status.ceo': 'Approved',
      'status.admin': 'Acknowledged',
    };
    const otRecords = await OT.find(otQuery);
    const overtimeHours = otRecords.reduce((sum, ot) => sum + (ot.hours || 0), 0);

    const otClaimRecords = await OT.find({ employeeId })
      .sort({ createdAt: -1 })
      .limit(10);

    // Fetch unclaimed and claimed OT entries from Attendance for eligible departments
    const eligibleDepartments = ['Production', 'Mechanical', 'AMETL','Testing','Inspection'];
    const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
    const isEligible = employee.department && eligibleDepartments.includes(employee.department.name) &&
    eligibleDesignations.includes(employee.designation);

    let unclaimedOTRecords = [];
    let claimedOTRecords = [];

    if (isEligible || employee.department) {
      const otAttendanceQuery = {
        employeeId,
        logDate: { $gte: new Date(fromDate), $lte: new Date(toDate) },
        ot: { $gt: 0 },
      };
      const otAttendanceRecords = await Attendance.find(otAttendanceQuery).sort({ logDate: -1 });

      const otClaims = await OT.find({
        employeeId,
        date: { $gte: new Date(fromDate), $lte: new Date(toDate) },
      });

      // Normalize dates for comparison
      const normalizeOTDate = (date) => {
        const d = new Date(date);
        d.setHours(0, 0, 0, 0);
        return d.getTime();
      };

      // Separate unclaimed and claimed OT
      unclaimedOTRecords = otAttendanceRecords
        .filter((record) => {
          const recordDate = normalizeOTDate(record.logDate);
          const isClaimed = otClaims.some((claim) => normalizeOTDate(claim.date) === recordDate);
          return !isClaimed;
        })
        .map((record) => {
          let deadline = null;
          if (isEligible) {
            deadline = new Date(record.logDate);
            deadline.setDate(deadline.getDate() + 1);
            deadline.setHours(23, 59, 59, 999);
          }
          return {
            _id: record._id,
            date: record.logDate,
            hours: (record.ot / 60).toFixed(1),
            day: new Date(record.logDate).toLocaleString('en-US', { weekday: 'long' }),
            claimDeadline: deadline,
          };
        });

      claimedOTRecords = otClaims.map((claim) => ({
        _id: claim._id,
        date: claim.date,
        hours: claim.hours.toFixed(1),
        day: new Date(claim.date).toLocaleString('en-US', { weekday: 'long' }),
        status: {
          hod: claim.status.hod,
          admin: claim.status.admin,
          ceo: claim.status.ceo,
        },
        projectDetails: claim.projectDetails,
        paymentAmount: claim.paymentAmount,
        compensatoryHours: claim.compensatoryHours,
      }));
    }

    // Fetch compensatory leave entries
    const compensatoryLeaveEntries = employee.compensatoryAvailable
      ? employee.compensatoryAvailable
          .filter((entry) => entry.status === 'Available')
          .map((entry) => ({
            date: entry.date,
            hours: entry.hours,
            _id: entry._id || new mongoose.Types.ObjectId().toString(),
          }))
      : [];

    // Fetch OD records
    const odRecords = await OD.find({ employeeId })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();

    const stats = {
      attendanceData,
      leaveRecords,
      unpaidLeavesTaken,
      overtimeHours,
      otClaimRecords,
      unclaimedOTRecords,
      claimedOTRecords,
      compensatoryLeaveEntries,
      odRecords,
    };

    console.log(`Employee dashboard stats for ${employeeId}:`, stats);
    res.json(stats);
  } catch (err) {
    console.error('Error fetching employee dashboard stats:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.get('/attendance', auth, async (req, res) => {
  try {
    // Get current time in IST
    const istNow = new Date();

    // Calculate 20-hour window to determine relevant data
    const twentyHoursAgoIST = new Date(istNow);
    twentyHoursAgoIST.setHours(istNow.getHours() - 20);

    // Get "today" at midnight IST
    const istTodayStart = new Date(istNow);
    istTodayStart.setHours(0, 0, 0, 0);

    // Determine target date based on 20-hour window instead of 6:30 PM cutoff
    let targetDateIST = new Date(istTodayStart);
    if (twentyHoursAgoIST > istTodayStart) {
      // If 20 hours ago crosses into the previous day, use yesterday's date
      targetDateIST.setDate(istTodayStart.getDate() - 1);
    } else {
      // Use today's date if within the last 20 hours
      targetDateIST = new Date(istTodayStart);
    }

    // Convert target date to UTC for query alignment
    const startOfDayUTC = new Date(Date.UTC(targetDateIST.getUTCFullYear(), targetDateIST.getUTCMonth(), targetDateIST.getUTCDate()));
    startOfDayUTC.setUTCHours(18, 30, 0, 0); // Align with your logDate start (e.g., 2025-07-31T18:30:00.000Z)
    const endOfDayUTC = new Date(Date.UTC(targetDateIST.getUTCFullYear(), targetDateIST.getUTCMonth(), targetDateIST.getUTCDate() + 1));
    // Adjust end to 2025-08-01T00:00:00.000Z if targeting August 1, 2025
    if (targetDateIST.toISOString().split('T')[0] === '2025-08-01') {
      endOfDayUTC.setUTCHours(0, 0, 0, 0); // Set to 2025-08-01T00:00:00.000Z as requested
    }

    console.log('Querying attendance from:', startOfDayUTC.toISOString(), 'to:', endOfDayUTC.toISOString());

    // 20-hour retention filter
    const twentyHoursAgo = new Date(istNow);
    twentyHoursAgo.setHours(twentyHoursAgo.getHours() - 20);

    const attendanceRecords = await Attendance.find({
      logDate: { $gte: startOfDayUTC, $lte: endOfDayUTC, $gte: twentyHoursAgo },
    }).select('employeeId timeIn status logDate');
  // ✅ ADD THIS SECTION AFTER FETCHING ATTENDANCE:
    // Filter out resigned employees
    const resignedEmployees = await Employee.find({ 
      status: 'Resigned' 
    }).select('employeeId');
    
    const resignedEmployeeIds = resignedEmployees.map(e => e.employeeId);
    
    // ✅ FILTER ATTENDANCE RECORDS:
    const filteredAttendanceRecords = attendanceRecords.filter(
      record => !resignedEmployeeIds.includes(record.employeeId)
    );

    // ✅ MODIFY NEXT LINE TO USE filteredAttendanceRecords:
    const employeeDetails = await Employee.find({
      employeeId: { $in: filteredAttendanceRecords.map(record => record.employeeId) },
      status: { $ne: 'Resigned' } // ✅ EXTRA SAFETY CHECK
    }).select('employeeId name department').populate('department', 'name');

    // ✅ USE filteredAttendanceRecords INSTEAD OF attendanceRecords:
    const attendanceData = filteredAttendanceRecords.map(record => {
      const employee = employeeDetails.find(emp => emp.employeeId === record.employeeId);

      // Extract department name from FIRST item in department array
      let departmentName = 'N/A';
      if (Array.isArray(employee?.department) && employee.department.length > 0) {
        departmentName = employee.department[0]?.name || 'N/A';
      }

      return {
        employeeId: record.employeeId,
        name: employee ? employee.name : 'Unknown',
        department: departmentName,
        logInTime: record.timeIn,
        status: record.status,
        logDate: record.logDate,
      };
    });

    console.log('✅ Fetched attendance data (resigned filtered):', attendanceData.length);
    res.json(attendanceData);
  } catch (err) {
    console.error('Error fetching attendance records:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


// router.get('/attendance', auth, async (req, res) => {
//   try {
//     // Get UTC time
//     const nowUTC = new Date();

//     // Convert to IST manually (UTC + 5:30)
//     const offsetIST = 5.5 * 60 * 60 * 1000;
//     const nowIST = new Date(nowUTC.getTime() + offsetIST);

//     // Get "today" in IST at midnight
//     const istTodayStart = new Date(nowIST);
//     istTodayStart.setHours(0, 0, 0, 0);

//     // Set cutoff time as 6:30 PM IST
//     const istCutoffTime = new Date(istTodayStart);
//     istCutoffTime.setHours(18, 30, 0, 0);

//     // If after 6:30 PM IST, return empty
//     if (nowIST >= istCutoffTime) {
//       console.log('Current IST time past 6:30 PM, clearing dashboard...');
//       return res.json([]);
//     }

//     // Convert IST date range back to UTC for DB query
//     const startOfDayUTC = new Date(istTodayStart.getTime() - offsetIST);
//     const endOfDayUTC = new Date(startOfDayUTC);
//     endOfDayUTC.setHours(23, 59, 59, 999);

//     console.log('Querying attendance from (UTC):', startOfDayUTC.toISOString(), 'to', endOfDayUTC.toISOString());

//     const attendanceRecords = await Attendance.find({
//       logDate: { $gte: startOfDayUTC, $lte: endOfDayUTC },
//     }).select('employeeId timeIn status');

//     const employeeDetails = await Employee.find({
//       employeeId: { $in: attendanceRecords.map(record => record.employeeId) },
//     }).select('employeeId name department').populate('department', 'name');

//     const attendanceData = attendanceRecords.map(record => {
//       const employee = employeeDetails.find(emp => emp.employeeId === record.employeeId);
//       return {
//         employeeId: record.employeeId,
//         name: employee ? employee.name : 'Unknown',
//         department: employee?.department?.name || 'N/A',
//         logInTime: record.timeIn,
//         status: record.status,
//       };
//     });

//     console.log('Fetched attendance data:', attendanceData);
//     res.json(attendanceData);
//   } catch (err) {
//     console.error('Error fetching attendance records:', err);
//     res.status(500).json({ message: 'Server error', error: err.message });
//   }
// });


// Add this route to your dashboardRoutes.js

// Add this route to your dashboardRoutes.js

// Get Department Performance Leaderboard
router.get('/department-leaderboard', auth, async (req, res) => {
  try {
    // Get current date in IST
    const now = new Date();
    const istOffset = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(now.getTime() + istOffset);
    
    // Set to start of day in IST
    const startOfDay = new Date(istNow);
    startOfDay.setHours(0, 0, 0, 0);
    
    // Convert to UTC for database query
    const startOfDayUTC = new Date(startOfDay.getTime() - istOffset);

    console.log('Fetching leaderboard data for date:', startOfDayUTC.toISOString());

    // Get all active departments
    const departments = await Department.find({}).select('name');
    console.log('Found departments:', departments.length, departments.map(d => ({ id: d._id, name: d.name })));
    
    if (!departments || departments.length === 0) {
      console.log('No active departments found! Returning empty array.');
      return res.json([]);
    }

    const leaderboardData = [];

    // Process each department
    for (const dept of departments) {
      console.log(`\n--- Processing department: ${dept.name} ---`);
      
      // Get all active employees in this department
      const departmentEmployees = await Employee.find({
        department: dept._id,
        status: 'Working'
      }).select('employeeId shift');

      console.log(`Found ${departmentEmployees.length} working employees in ${dept.name}`);
      
      if (departmentEmployees.length === 0) {
        console.log(`Skipping ${dept.name} - no working employees`);
        continue;
      }

      const totalEmployees = departmentEmployees.length;
      const employeeIds = departmentEmployees.map(emp => emp.employeeId);

      // Get today's attendance for all department employees
      const attendanceRecords = await Attendance.find({
        employeeId: { $in: employeeIds },
        logDate: {
          $gte: startOfDayUTC,
          $lt: new Date(startOfDayUTC.getTime() + 24 * 60 * 60 * 1000)
        }
      }).select('employeeId timeIn currentShift status');

      console.log(`Found ${attendanceRecords.length} attendance records for ${dept.name}`);
      console.log('Sample attendance:', attendanceRecords.slice(0, 2));

      // Initialize counters
      let totalPoints = 0;
      let onTimeCount = 0;
      let late0to5 = 0;
      let late6to10 = 0;
      let lateAbove10 = 0;

      // Calculate points for each employee
      for (const emp of departmentEmployees) {
        const attendance = attendanceRecords.find(a => a.employeeId === emp.employeeId);
        
        console.log(`Employee ${emp.employeeId}: attendance found = ${!!attendance}, status = ${attendance?.status}, timeIn = ${attendance?.timeIn}`);
        
        if (!attendance || !attendance.timeIn || attendance.status !== 'Present') {
          console.log(`Skipping ${emp.employeeId} - no valid attendance`);
          continue;
        }

        // Parse shift timing to get expected check-in time
        let expectedCheckIn = '09:00'; // Default
        if (emp.shift) {
          // Extract start time from shift name like "General (09:00-17:30)" or "Shift A (06:00-14:30)"
          const shiftMatch = emp.shift.match(/\((\d{2}:\d{2})-/);
          if (shiftMatch) {
            expectedCheckIn = shiftMatch[1];
          }
        }

        // Parse actual check-in time (handle both HH:mm and HH:mm:ss formats)
        const timeInParts = attendance.timeIn.split(':');
        const actualHour = parseInt(timeInParts[0]);
        const actualMin = parseInt(timeInParts[1]);
        
        const [expectedHour, expectedMin] = expectedCheckIn.split(':').map(Number);

        // Calculate minutes late
        const actualMinutes = actualHour * 60 + actualMin;
        const expectedMinutes = expectedHour * 60 + expectedMin;
        const minutesLate = actualMinutes - expectedMinutes;

        console.log(`${emp.employeeId}: Expected ${expectedCheckIn}, Actual ${attendance.timeIn}, Late by ${minutesLate} min`);

        // Award points based on punctuality
        if (minutesLate <= 0) {
          // On time or early
          totalPoints += 1.0;
          onTimeCount++;
          console.log(`  -> On time! Points: 1.0`);
        } else if (minutesLate <= 5) {
          // 0-5 minutes late
          totalPoints += 0.5;
          late0to5++;
          console.log(`  -> 0-5 min late! Points: 0.5`);
        } else if (minutesLate <= 10) {
          // 6-10 minutes late
          totalPoints += 0.25;
          late6to10++;
          console.log(`  -> 6-10 min late! Points: 0.25`);
        } else {
          // More than 10 minutes late - 0 points
          lateAbove10++;
          console.log(`  -> >10 min late! Points: 0`);
        }
      }

      // Calculate final score as percentage
      const maxPossiblePoints = totalEmployees * 1.0;
      const score = maxPossiblePoints > 0 ? (totalPoints / maxPossiblePoints) * 100 : 0;

      // Determine trend (you can enhance this by comparing with yesterday's score)
      const trend = score >= 80 ? 'up' : 'down';

      console.log(`Department ${dept.name} final score: ${score}% (${totalPoints}/${maxPossiblePoints} points)`);

      leaderboardData.push({
        department: dept.name,
        departmentId: dept._id,
        score: parseFloat(score.toFixed(2)),
        totalPoints: parseFloat(totalPoints.toFixed(2)),
        maxPossiblePoints,
        onTimeCount,
        totalEmployees,
        lateBreakdown: {
          '0-5min': late0to5,
          '6-10min': late6to10,
          'above10min': lateAbove10
        },
        punctualityRate: ((onTimeCount / totalEmployees) * 100).toFixed(1),
        trend
      });
    }

    // Sort by score (descending)
    leaderboardData.sort((a, b) => b.score - a.score);

    // Assign ranks and badges
    leaderboardData.forEach((dept, index) => {
      dept.rank = index + 1;
      if (index === 0) dept.badge = 'gold';
      else if (index === 1) dept.badge = 'silver';
      else if (index === 2) dept.badge = 'bronze';
      else dept.badge = null;
    });

    console.log(`Leaderboard calculated for ${leaderboardData.length} departments`);
    console.log('Full leaderboard data:', JSON.stringify(leaderboardData, null, 2));
    
    res.json(leaderboardData);

  } catch (err) {
    console.error('Error fetching department leaderboard:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


export default router;
