import mongoose from 'mongoose';
import Attendance from '../models/Attendance.js';
import RawPunchlog from '../models/RawPunchlog.js';
import Leave from '../models/Leave.js';
import OD from '../models/OD.js';
import Employee from '../models/Employee.js';

async function processPreviousDayLogout() {
  try {
    const now = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
    console.log(`Running processPreviousDayLogout at ${now}...`);

    // Set date to yesterday in IST
    const yesterdayIST = new Date(now);
    yesterdayIST.setDate(yesterdayIST.getDate() - 1); // Set to August 27, 2025
    yesterdayIST.setUTCHours(0, 0, 0, 0); // Start of yesterday in UTC
    const startOfYesterdayUTC = new Date(yesterdayIST);
    const endOfYesterdayUTC = new Date(yesterdayIST);
    endOfYesterdayUTC.setUTCHours(23, 59, 59, 999);

    console.log(`Processing logout times for ${startOfYesterdayUTC.toISOString().split('T')[0]}`);

    // Fetch attendance records for yesterday
    const yesterdayAttendances = await Attendance.find({
      logDate: { $gte: startOfYesterdayUTC, $lte: endOfYesterdayUTC }
    }).lean();
    console.log(`Found ${yesterdayAttendances.length} attendance records for yesterday`);

    if (!yesterdayAttendances.length) {
      console.log('No attendance records found for yesterday.');
      return;
    }

    // Fetch unprocessed punch logs for yesterday (only 'out' direction)
    const yesterdayPunches = await RawPunchlog.find({
      LogDate: { $gte: startOfYesterdayUTC, $lte: endOfYesterdayUTC },
      processed: false,
      Direction: 'out'
    }).lean();
    console.log(`Fetched ${yesterdayPunches.length} unprocessed punch logs for yesterday`);

    // Group punches by UserID
    const logsByUser = {};
    yesterdayPunches.forEach(log => {
      const key = log.UserID;
      if (!logsByUser[key]) logsByUser[key] = [];
      logsByUser[key].push(log);
    });

    // Process each attendance record
    for (const attendance of yesterdayAttendances) {
      const employee = await Employee.findOne({ employeeId: attendance.employeeId }).lean();
      if (!employee) {
        console.warn(`No employee found for employeeId: ${attendance.employeeId}`);
        continue;
      }

      // Map employeeId or userId to UserID (adjust based on your schema)
      let userId = employee.userId || employee.employeeId; // Fallback to employeeId
      // If userId still doesn't match, check for a custom ESSL user ID field (e.g., esslUserId)
      if (!logsByUser[userId] || !logsByUser[userId].length) {
        const esslUserId = employee.esslUserId; // Add this field to Employee schema if needed
        userId = esslUserId || userId;
      }
      const logs = logsByUser[userId] || [];
      if (!logs.length) {
        console.log(`No punch logs found for employee ${attendance.employeeId} (userId: ${userId}), skipping update.`);
        continue;
      }

      // Sort punches by time to get the last 'out' punch
      logs.sort((a, b) => new Date(`1970-01-01T${a.LogTime}Z`) - new Date(`1970-01-01T${b.LogTime}Z`));
      const lastOutPunch = logs[logs.length - 1]; // Take the latest 'out' punch

      if (!lastOutPunch) {
        console.log(`No 'out' punch found for employee ${attendance.employeeId} (userId: ${userId}), skipping update.`);
        continue;
      }

      const timeOut = lastOutPunch.LogTime;
      if (!/^\d{2}:\d{2}:\d{2}$/.test(timeOut)) {
        console.warn(`Invalid timeOut format for employee ${attendance.employeeId}: ${timeOut}`);
        continue;
      }

      // Calculate status based on timeOut, only update if >= 17:30
      const [outHours, outMinutes] = timeOut.split(':').map(Number);
      const outTotalMinutes = outHours * 60 + outMinutes;

      let status = attendance.status;
      if (outTotalMinutes >= 1050) { // 17:30 or later
        const fnStatusMatch = status.match(/FN: (.*?)(?: & AN: .*|$)/);
        const fnStatus = fnStatusMatch ? fnStatusMatch[1] : status.includes('Present') ? status : null;
        status = fnStatus ? `FN: ${fnStatus} & AN: Present` : 'Present';
      } else {
        console.log(`timeOut ${timeOut} is before 17:30 for employee ${attendance.employeeId} (userId: ${userId}), skipping update.`);
        continue; // Skip update if timeOut < 17:30
      }

      // Update existing attendance record
      const updateFields = {
        timeOut,
        status,
        updatedAt: new Date()
      };

      const result = await Attendance.updateOne(
        { _id: attendance._id },
        { $set: updateFields }
      );

      if (result.modifiedCount > 0) {
        console.log(`Updated attendance for employee ${attendance.employeeId} (userId: ${userId}) with timeOut: ${timeOut}, status: ${status}`);
      } else {
        console.log(`No changes made for employee ${attendance.employeeId} (userId: ${userId})`);
      }

      // Mark logs as processed efficiently
      const logIds = logs.map(log => log._id);
      await RawPunchlog.updateMany(
        { _id: { $in: logIds } },
        { $set: { processed: true } }
      );
      console.log(`Marked ${logIds.length} logs as processed for employee ${userId}`);
    }

    console.log(`processPreviousDayLogout completed at ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })}`);
  } catch (err) {
    console.error('Error processing previous day logout:', err.message, err.stack);
    throw err;
  }
}

// data fetching but the issue is that marking awi for all
// async function processPunchLogAttendance() {
//   try {
//     const now = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
//     console.log(`Running processPunchLogAttendance at ${now}...`);

//     // Set date range for today in IST (UTC+5:30)
//     const todayDate = new Date(now);
//     todayDate.setHours(0, 0, 0, 0);
//     const startOfDay = new Date(todayDate);
//     const endOfDay = new Date(todayDate);
//     endOfDay.setHours(23, 59, 59, 999);

//     // Fetch all employees
//     const employees = await Employee.find();
//     console.log(`Fetched ${employees.length} employees`);

//     // Fetch all punch logs for today (both processed and unprocessed)
//     const todayPunches = await RawPunchlog.find({
//       LogDate: { $gte: startOfDay, $lte: endOfDay }
//     });
//     console.log(`Fetched ${todayPunches.length} punch logs for ${todayDate.toISOString().split('T')[0]}`);

//     // Group punches by UserID
//     const logsByUser = {};
//     todayPunches.forEach(log => {
//       const key = log.UserID;
//       if (!logsByUser[key]) logsByUser[key] = [];
//       logsByUser[key].push(log);
//     });

//     // Process attendance for each employee
//     for (const employee of employees) {
//       const userId = employee.userId;
//       const logs = logsByUser[userId] || [];
//       console.log(`Processing employee ${userId} with ${logs.length} logs`);

//       // Skip if no logs
//       if (logs.length === 0) {
//         console.log(`No punch logs for employee ${employee.employeeId}. Skipping attendance update.`);
//         continue;
//       }

//       // Find existing attendance record
//       let attendance = await Attendance.findOne({
//         employeeId: employee.employeeId,
//         logDate: todayDate
//       });

//       // Sort punches by LogDate and LogTime
//       logs.sort((a, b) => {
//         const dateA = new Date(`${a.LogDate.toISOString().split('T')[0]}T${a.LogTime}Z`);
//         const dateB = new Date(`${b.LogDate.toISOString().split('T')[0]}T${b.LogTime}Z`);
//         return dateA - dateB;
//       });

//       // Deduplicate logs by LogTime
//       const uniqueLogs = [];
//       const seenTimes = new Set();
//       for (const log of logs) {
//         if (!seenTimes.has(log.LogTime)) {
//           uniqueLogs.push(log);
//           seenTimes.add(log.LogTime);
//         }
//       }

//       // Select first and last unique punches
//       const firstPunch = uniqueLogs[0];
//       const lastPunch = uniqueLogs[uniqueLogs.length - 1];

//       let timeIn = firstPunch ? firstPunch.LogTime : null;
//       let timeOut = (lastPunch && uniqueLogs.length > 1) ? lastPunch.LogTime : null; // Set timeOut only if multiple unique punches

//       let status = 'AWI'; // Default status

//       // Validate time formats
//       if (timeIn && !/^\d{2}:\d{2}:\d{2}$/.test(timeIn)) {
//         console.warn(`⚠️ Invalid timeIn format for employee ${employee.employeeId} on ${todayDate.toISOString().split('T')[0]}: ${timeIn}. Ignoring timeIn.`);
//         timeIn = null;
//       }
//       if (timeOut && !/^\d{2}:\d{2}:\d{2}$/.test(timeOut)) {
//         console.warn(`⚠️ Invalid timeOut format for employee ${employee.employeeId} on ${todayDate.toISOString().split('T')[0]}: ${timeOut}. Ignoring timeOut.`);
//         timeOut = null;
//       }

//       // Skip updating if no valid timeIn
//       if (!timeIn) {
//         console.log(`No valid timeIn for employee ${employee.employeeId}. Skipping attendance update.`);
//         continue;
//       }

//       // Create or update attendance record
//       if (attendance) {
//         // Preserve or update timeIn only if new is earlier
//         if (timeIn && (!attendance.timeIn || new Date(`1970-01-01T${timeIn}Z`) < new Date(`1970-01-01T${attendance.timeIn}Z`))) {
//           attendance.timeIn = timeIn;
//         }
//         // Update timeOut only if new is later than current timeOut
//         if (timeOut && (!attendance.timeOut || new Date(`1970-01-01T${timeOut}Z`) > new Date(`1970-01-01T${attendance.timeOut}Z`))) {
//           attendance.timeOut = timeOut;
//         }
//         // Determine status based on current timeIn and timeOut
//         if (attendance.timeIn) {
//           const [inHours, inMinutes] = attendance.timeIn.split(':').map(Number);
//           const inTotalMinutes = inHours * 60 + inMinutes;
//           if (inTotalMinutes <= 9 * 60) {
//             status = 'Present(-)';
//           }
//         }
//         if (attendance.timeOut) {
//           const [outHours, outMinutes] = attendance.timeOut.split(':').map(Number);
//           const outTotalMinutes = outHours * 60 + outMinutes;
//           if (outTotalMinutes >= 17.5 * 60) {
//             status = 'Present'; // Overrides Present(-)
//           }
//         }
//         attendance.status = status;
//         attendance.halfDay = null;
//         attendance.ot = 0;
//         await attendance.save();
//         console.log(`Updated attendance for employee ${employee.employeeId} with status: ${status}, timeIn: ${attendance.timeIn}, timeOut: ${attendance.timeOut}`);
//       } else {
//         // Create new attendance record
//         await Attendance.create({
//           employeeId: employee.employeeId,
//           userId,
//           name: employee.name,
//           logDate: todayDate,
//           timeIn: timeIn || null,
//           timeOut: timeOut || null,
//           status,
//           halfDay: null,
//           ot: 0
//         });
//         console.log(`Created attendance for employee ${employee.employeeId} with status: ${status}, timeIn: ${timeIn}, timeOut: ${timeOut}`);
//       }

//       // Mark only unprocessed logs as processed
//       const unprocessedLogs = uniqueLogs.filter(log => !log.processed);
//       for (const log of unprocessedLogs) {
//         log.processed = true;
//         await log.save();
//         console.log(`Marked log ${log._id} as processed for employee ${userId}`);
//       }
//     }

//     console.log(`processPunchLogAttendance completed at ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })}`);
//   } catch (err) {
//     console.error('❌ Error processing punch log attendance:', err.message, err.stack);
//     throw err;
//   }
// }

// async function processPunchLogAttendance() {
//   try {
//     const now = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
//     console.log(`Running processPunchLogAttendance at ${now}...`);

//     // Set date range for today in IST (UTC+5:30)
//     const todayDate = new Date(now);
//     todayDate.setHours(0, 0, 0, 0);
//     const startOfDay = new Date(todayDate);
//     const endOfDay = new Date(todayDate);
//     endOfDay.setHours(23, 59, 59, 999);

//     // Fetch all employees
//     const employees = await Employee.find();
//     console.log(`Fetched ${employees.length} employees`);

//     // Fetch all punch logs for today (both processed and unprocessed)
//     const todayPunches = await RawPunchlog.find({
//       LogDate: { $gte: startOfDay, $lte: endOfDay }
//     });
//     console.log(`Fetched ${todayPunches.length} punch logs for ${todayDate.toISOString().split('T')[0]}`);

//     // Group punches by UserID
//     const logsByUser = {};
//     todayPunches.forEach(log => {
//       const key = log.UserID;
//       if (!logsByUser[key]) logsByUser[key] = [];
//       logsByUser[key].push(log);
//     });

//     // Process attendance for each employee
//     for (const employee of employees) {
//       const userId = employee.userId;
//       const logs = logsByUser[userId] || [];
//       console.log(`Processing employee ${userId} with ${logs.length} logs`);

//       // Find existing attendance record
//       let attendance = await Attendance.findOne({
//         employeeId: employee.employeeId,
//         logDate: todayDate
//       });

//       // Sort punches by LogDate and LogTime
//       logs.sort((a, b) => {
//         const dateA = new Date(`${a.LogDate.toISOString().split('T')[0]}T${a.LogTime}Z`);
//         const dateB = new Date(`${b.LogDate.toISOString().split('T')[0]}T${b.LogTime}Z`);
//         return dateA - dateB;
//       });

//       // Deduplicate logs by LogTime
//       const uniqueLogs = [];
//       const seenTimes = new Set();
//       for (const log of logs) {
//         if (!seenTimes.has(log.LogTime)) {
//           uniqueLogs.push(log);
//           seenTimes.add(log.LogTime);
//         }
//       }

//       // Select first and last unique punches
//       const firstPunch = uniqueLogs[0];
//       const lastPunch = uniqueLogs[uniqueLogs.length - 1];

//       let timeIn = firstPunch ? firstPunch.LogTime : null;
//       let timeOut = (lastPunch && uniqueLogs.length > 1) ? lastPunch.LogTime : null; // Set timeOut only if multiple unique punches

//       // Validate time formats
//       if (timeIn && !/^\d{2}:\d{2}:\d{2}$/.test(timeIn)) {
//         console.warn(`⚠️ Invalid timeIn format for employee ${employee.employeeId} on ${todayDate.toISOString().split('T')[0]}: ${timeIn}. Ignoring timeIn.`);
//         timeIn = null;
//       }
//       if (timeOut && !/^\d{2}:\d{2}:\d{2}$/.test(timeOut)) {
//         console.warn(`⚠️ Invalid timeOut format for employee ${employee.employeeId} on ${todayDate.toISOString().split('T')[0]}: ${timeOut}. Ignoring timeOut.`);
//         timeOut = null;
//       }

//       let status = 'AWI'; // Default status

//       if (attendance) {
//         // Preserve or update timeIn only if new is earlier
//         if (timeIn && (!attendance.timeIn || new Date(`1970-01-01T${timeIn}Z`) < new Date(`1970-01-01T${attendance.timeIn}Z`))) {
//           attendance.timeIn = timeIn;
//         }
//         // Update timeOut only if new is later than current timeOut
//         if (timeOut && (!attendance.timeOut || new Date(`1970-01-01T${timeOut}Z`) > new Date(`1970-01-01T${attendance.timeOut}Z`))) {
//           attendance.timeOut = timeOut;
//         }
//         // Determine status based on current timeIn and timeOut
//         if (attendance.timeIn) {
//           status = 'Present(-)';
//         }
//         if (attendance.timeOut) {
//           const [outHours, outMinutes] = attendance.timeOut.split(':').slice(0, 2).map(Number);
//           const outTotalMinutes = outHours * 60 + outMinutes;
//           if (outTotalMinutes >= 17.5 * 60) {
//             status = 'Present'; // Overrides Present(-)
//           }
//         }
//         attendance.status = status;
//         attendance.halfDay = null;
//         attendance.ot = 0;
//         await attendance.save();
//         console.log(`Updated attendance for employee ${employee.employeeId} with status: ${status}, timeIn: ${attendance.timeIn}, timeOut: ${attendance.timeOut}`);
//       } else {
//         // Compute status for new record
//         if (timeIn) {
//           status = 'Present(-)';
//         }
//         if (timeOut) {
//           const [outHours, outMinutes] = timeOut.split(':').slice(0, 2).map(Number);
//           const outTotalMinutes = outHours * 60 + outMinutes;
//           if (outTotalMinutes >= 17.5 * 60) {
//             status = 'Present'; // Overrides Present(-)
//           }
//         }
//         // Create new attendance record
//         await Attendance.create({
//           employeeId: employee.employeeId,
//           userId,
//           name: employee.name,
//           logDate: todayDate,
//           timeIn: timeIn || null,
//           timeOut: timeOut || null,
//           status,
//           halfDay: null,
//           ot: 0
//         });
//         console.log(`Created attendance for employee ${employee.employeeId} with status: ${status}, timeIn: ${timeIn}, timeOut: ${timeOut}`);
//       }

//       // Mark only unprocessed logs as processed
//       const unprocessedLogs = uniqueLogs.filter(log => !log.processed);
//       for (const log of unprocessedLogs) {
//         log.processed = true;
//         await log.save();
//         console.log(`Marked log ${log._id} as processed for employee ${userId}`);
//       }
//     }

//     console.log(`processPunchLogAttendance completed at ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })}`);
//   } catch (err) {
//     console.error('❌ Error processing punch log attendance:', err.message, err.stack);
//     throw err;
//   }
// }

async function processPunchLogAttendance() {
  try {
    const now = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
    console.log(`Running processPunchLogAttendance at ${now}...`);

    // Define eligible conditions for OT
    const ELIGIBLE_DEPARTMENTS = ['Production', 'Mechanical', 'AMETL','Testing','Inspection'];
    const ELIGIBLE_DESIGNATIONS = ['Technician', 'Sr. Technician', 'Junior Engineer'];

    // Get today and yesterday in IST (UTC+5:30)
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    // Fetch all employees with shift and department/designation details
    const employees = await Employee.find()
      .select('userId employeeId name shift shiftEffectiveFrom shiftValidUpto department designation')
      .lean();
    console.log(`Fetched ${employees.length} employees`);

    // Fetch punch logs for today and yesterday
    const startOfYesterday = new Date(yesterday);
    const endOfToday = new Date(today);
    endOfToday.setHours(23, 59, 59, 999);

    const punchLogs = await RawPunchlog.find({
      LogDate: {
        $gte: startOfYesterday.toISOString(),
        $lte: endOfToday.toISOString()
      }
    }).lean();
    console.log(`Fetched ${punchLogs.length} punch logs for ${yesterday.toISOString().split('T')[0]} and ${today.toISOString().split('T')[0]}`);

    // Group punches by UserID and date in IST
    const logsByUserAndDate = {};
    punchLogs.forEach(log => {
      const logDateIST = new Date(log.LogDate).toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }).split(' ')[0];
      const key = `${log.UserID}_${logDateIST}`;
      if (!logsByUserAndDate[key]) logsByUserAndDate[key] = [];
      logsByUserAndDate[key].push(log);
    });

    // Process attendance for each employee
    for (const employee of employees) {
      console.log(`Processing employee ${employee.employeeId} with userId ${employee.userId}`);
      const userId = employee.userId;
      const department = employee.department || '';
      const designation = employee.designation || '';
      const isOTEligible = ELIGIBLE_DEPARTMENTS.includes(department) && ELIGIBLE_DESIGNATIONS.includes(designation);

      // Determine current shift
      let currentShift = 'General (09:00-17:30)';
      const logDate = new Date(today);
      if (employee.shift && employee.shiftEffectiveFrom && (!employee.shiftValidUpto || logDate <= new Date(employee.shiftValidUpto)) && logDate >= new Date(employee.shiftEffectiveFrom)) {
        currentShift = employee.shift;
      }

      // Shift configuration
      const SHIFT_CONFIG = {
        'General (09:00-17:30)': { shiftStart: '09:00:00', shiftEnd: '17:30:00', lateWindow: '09:30:00' },
        'Shift A (06:00-14:30)': { shiftStart: '06:00:00', shiftEnd: '14:30:00', lateWindow: '06:30:00' },
        'Shift B (14:00-22:30)': { shiftStart: '14:00:00', shiftEnd: '22:30:00', lateWindow: '14:30:00' },
        'Shift C (22:00-06:30)': { shiftStart: '22:00:00', shiftEnd: '06:30:00', lateWindow: '22:30:00' },
      };
      const shiftConfig = SHIFT_CONFIG[currentShift] || SHIFT_CONFIG['General (09:00-17:30)'];
      const [shiftStartHours, shiftStartMinutes] = shiftConfig.shiftStart.split(':').map(Number);
      const [shiftEndHours, shiftEndMinutes] = shiftConfig.shiftEnd.split(':').map(Number);
      const [lateWindowHours, lateWindowMinutes] = shiftConfig.lateWindow.split(':').map(Number);
      const shiftStartMins = shiftStartHours * 60 + shiftStartMinutes;
      const shiftEndMins = shiftEndHours * 60 + shiftEndMinutes;
      const lateWindowMins = lateWindowHours * 60 + lateWindowMinutes;

      // Process yesterday and today
      for (const date of [yesterday, today]) {
        const dateKey = date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }).split(' ')[0];
        const logs = logsByUserAndDate[`${userId}_${dateKey}`] || [];
        console.log(`Processing employee ${employee.employeeId} for ${dateKey} with ${logs.length} logs`);

        // Sort and deduplicate logs
        logs.sort((a, b) => {
          const dateA = new Date(`${a.LogDate.toISOString().split('T')[0]}T${a.LogTime}Z`);
          const dateB = new Date(`${b.LogDate.toISOString().split('T')[0]}T${b.LogTime}Z`);
          return dateA - dateB;
        });
        const uniqueLogs = [];
        const seenTimes = new Set();
        logs.forEach(log => {
          if (!seenTimes.has(log.LogTime)) {
            uniqueLogs.push(log);
            seenTimes.add(log.LogTime);
          }
        });

        const firstPunch = uniqueLogs[0];
        const lastPunch = uniqueLogs[uniqueLogs.length - 1];

        let timeIn = firstPunch ? firstPunch.LogTime : null;
        let timeOut = (lastPunch && uniqueLogs.length > 1) ? lastPunch.LogTime : null;

        if (timeIn && !/^\d{2}:\d{2}:\d{2}$/.test(timeIn)) {
          console.warn(`Invalid timeIn format for employee ${employee.employeeId} on ${dateKey}: ${timeIn}. Ignoring timeIn.`);
          timeIn = null;
        }
        if (timeOut && !/^\d{2}:\d{2}:\d{2}$/.test(timeOut)) {
          console.warn(`Invalid timeOut format for employee ${employee.employeeId} on ${dateKey}: ${timeOut}. Ignoring timeOut.`);
          timeOut = null;
        }

        let status = 'AWI';
        let ot = 0;

        const attendance = await Attendance.findOne({
          employeeId: employee.employeeId,
          logDate: date
        });

        if (timeIn) {
          const [inHours, inMinutes] = timeIn.split(':').map(Number);
          const inTotalMins = inHours * 60 + inMinutes;
          status = inTotalMins <= lateWindowMins ? 'Present' : 'FN: Late Arrival';
        }

        if (timeOut) {
          const [outHours, outMinutes] = timeOut.split(':').map(Number);
          const outTotalMins = outHours * 60 + outMinutes;
          const shiftEndTime = new Date(`1970-01-01T${shiftConfig.shiftEnd}Z`);
          const outTime = new Date(`1970-01-01T${timeOut}Z`);
          if (outTime > shiftEndTime && isOTEligible) {
            const otMinutes = Math.max(0, outTotalMins - shiftEndMins);
            ot = Math.round(otMinutes / 60 * 100) / 100; // Convert to hours with 2 decimals
          }
        }

        if (attendance) {
          if (timeIn && (!attendance.timeIn || new Date(`1970-01-01T${timeIn}Z`) < new Date(`1970-01-01T${attendance.timeIn}Z`))) {
            attendance.timeIn = timeIn;
          }
          if (timeOut && (!attendance.timeOut || new Date(`1970-01-01T${timeOut}Z`) > new Date(`1970-01-01T${attendance.timeOut}Z`))) {
            attendance.timeOut = timeOut;
          }
          attendance.status = status;
          attendance.ot = ot;
          await attendance.save();
          console.log(`Updated attendance for employee ${employee.employeeId} on ${dateKey} with status: ${status}, timeIn: ${attendance.timeIn}, timeOut: ${attendance.timeOut}, OT: ${ot}h`);
        } else {
          await Attendance.create({
            employeeId: employee.employeeId,
            userId,
            name: employee.name,
            logDate: date,
            timeIn: timeIn || null,
            timeOut: timeOut || null,
            status,
            halfDay: null,
            ot,
            currentShift
          });
          console.log(`Created attendance for employee ${employee.employeeId} on ${dateKey} with status: ${status}, timeIn: ${timeIn}, timeOut: ${timeOut}, OT: ${ot}h`);
        }

        // Mark unprocessed logs as processed using update
        const unprocessedLogs = uniqueLogs.filter(log => !log.processed);
        for (const log of unprocessedLogs) {
          await RawPunchlog.findOneAndUpdate(
            { _id: log._id },
            { $set: { processed: true } },
            { new: true }
          );
          console.log(`Marked log ${log._id} as processed for employee ${userId} on ${dateKey}`);
        }
      }
    }

    console.log(`processPunchLogAttendance completed at ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })}`);
  } catch (err) {
    console.error('❌ Error processing punch log attendance:', err.message, err.stack);
    throw err;
  }
}

async function processLateArrivalStatus() {
  try {
    // Set today to UTC 18:30:00 of the current or previous day
    const now = new Date();
    const todayIST = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const startOfDayUTC = new Date(Date.UTC(todayIST.getUTCFullYear(), todayIST.getUTCMonth(), todayIST.getUTCDate()));
    startOfDayUTC.setUTCHours(18, 30, 0, 0); // 6:30 PM UTC
    if (startOfDayUTC > now) {
      startOfDayUTC.setUTCDate(startOfDayUTC.getUTCDate() - 1);
    }
    const endOfDayUTC = new Date(startOfDayUTC);
    endOfDayUTC.setUTCDate(startOfDayUTC.getUTCDate() + 1);

    console.log(`Processing records from ${startOfDayUTC.toISOString()} to ${endOfDayUTC.toISOString()}`);

    // Fetch today's attendance records in UTC
    const existingAttendances = await Attendance.find({
      logDate: { $gte: startOfDayUTC, $lt: endOfDayUTC }
    });

    if (!existingAttendances.length) {
      console.log('No attendance records found for today in UTC range.');
      return;
    }

    // Fetch punches where LogTime > 9:00 AM
    const todayPunches = await RawPunchlog.find({
      LogDate: { $gte: startOfDayUTC, $lt: endOfDayUTC },
      LogTime: { $gt: '09:00:00' }
    });

    // Group punches by UserID
    const logsByUser = {};
    todayPunches.forEach(log => {
      const key = log.UserID;
      if (!logsByUser[key]) logsByUser[key] = [];
      logsByUser[key].push(log);
    });

    for (const attendance of existingAttendances) {
      const employee = await Employee.findOne({ employeeId: attendance.employeeId });
      if (!employee) {
        console.log(`Employee not found for ${attendance.employeeId}, skipping.`);
        continue;
      }

      const userId = employee.userId;
      const logs = logsByUser[userId] || [];
      if (!logs.length) {
        console.log(`No punches found for ${attendance.employeeId}, skipping update.`);
        continue;
      }

      // Skip if approval already processed
      if (attendance.approvalStatus === 'Approved' || attendance.approvalStatus === 'Rejected') {
        console.log(`Approval already processed for ${attendance.employeeId}, skipping update.`);
        continue;
      }

      // Parse timeIn from attendance
      const timeIn = attendance.timeIn;
      if (!timeIn) {
        console.log(`No timeIn for ${attendance.employeeId}, skipping update.`);
        continue;
      }
      const [hours, minutes] = timeIn.split(':').map(Number);
      const totalMinutes = hours * 60 + minutes;

      // Skip if timeIn is before or at 9:00 AM
      if (totalMinutes <= 540) {
        console.log(`Not a late arrival for ${attendance.employeeId} (timeIn: ${timeIn}), skipping update.`);
        continue;
      }

      // Determine FN status for late arrivals
      let fnStatus = null;
      let approvalStatus = attendance.approvalStatus;
      if (totalMinutes > 540) {
        if (totalMinutes >= 540 && totalMinutes <= 555) { // 9:00 to 9:15
          fnStatus = 'Present (LA)';
          approvalStatus = 'Pending';
        } else if (totalMinutes > 555) { // After 9:15
          fnStatus = 'Present (LA)';
          approvalStatus = 'NotRequired';
        }
      }

      // Parse existing status to preserve AN status
      let anStatus = null;
      const statusParts = attendance.status ? attendance.status.split(' & ') : [];
      if (statusParts.length === 2 && statusParts[1].startsWith('AN: ')) {
        anStatus = statusParts[1].replace('AN: ', '');
      }

      // Combine statuses, only updating FN portion
      const newFnStatus = fnStatus || (statusParts[0]?.startsWith('FN: ') ? statusParts[0].replace('FN: ', '') : 'Present');
      const newStatus = anStatus
        ? `FN: ${newFnStatus} & AN: ${anStatus}`
        : `FN: ${newFnStatus}`;

      // Update only if fnStatus or approvalStatus changed
      if (attendance.status !== newStatus || attendance.approvalStatus !== approvalStatus) {
        attendance.status = newStatus;
        attendance.approvalStatus = approvalStatus;
        // Preserve original logDate or align with startOfDayUTC
        attendance.logDate = attendance.logDate || startOfDayUTC;
        await attendance.save();
        console.log(`Updated late arrival for ${attendance.employeeId} to: ${newStatus}, approval: ${approvalStatus}`);
      } else {
        console.log(`No late arrival changes needed for ${attendance.employeeId}`);
      }
    }

    // Process HOD approvals for previous day's pending cases
    const previousDayUTC = new Date(startOfDayUTC);
    previousDayUTC.setUTCDate(startOfDayUTC.getUTCDate() - 1);
    const pendingAttendances = await Attendance.find({
      logDate: previousDayUTC,
      approvalStatus: 'Pending'
    });

    for (const attendance of pendingAttendances) {
      const approval = await Approval.findOne({
        attendanceId: attendance._id,
        approved: { $exists: true },
        approvalDate: { $gte: previousDayUTC, $lt: startOfDayUTC }
      });

      if (approval && approval.approved) {
        attendance.status = attendance.status.replace('Present (LA)', 'Present [LA (Allowed)]');
        attendance.approvalStatus = 'Approved';
      } else {
        attendance.status = attendance.status.replace('Present (LA)', 'Present [LA (Denied)]');
        attendance.approvalStatus = 'Rejected';
      }
      await attendance.save();
      console.log(`Processed approval for ${attendance.employeeId}: ${attendance.status}`);
    }

    console.log('Late arrival processing completed successfully.');
  } catch (error) {
    console.error('Error processing late arrival status:', error.message, error.stack);
    throw error;
  }
}

async function updateAttendanceWithLeaves() {
  try {
    console.log(`Running updateAttendanceWithLeaves at ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })}...`);
    
    // Set date to midnight UTC for the current day
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    // Query for absent records
    const absentAttendances = await Attendance.find({
      logDate: {
        $gte: today,
        $lt: new Date(today.getTime() + 24 * 60 * 60 * 1000),
      },
      status: 'AWI',
      $or: [
        { timeIn: null },
        { timeIn: 'null' },
      ],
      $or: [
        { timeOut: null },
        { timeOut: 'null' },
      ],
    }).lean();

    console.log(`Found ${absentAttendances.length} absent records for ${today.toISOString()}`);

    if (!absentAttendances.length) {
      console.log('No absent records found to update.');
      const allAttendance = await Attendance.find({
        logDate: {
          $gte: today,
          $lt: new Date(today.getTime() + 24 * 60 * 60 * 1000),
        },
      }).lean();
      console.log(`Total attendance records for ${today.toISOString()}: ${allAttendance.length}`);
      console.log(`Sample attendance records: ${JSON.stringify(allAttendance.slice(0, 2))}`);
      return;
    }

    for (const attendance of absentAttendances) {
      const employee = await Employee.findOne({ employeeId: attendance.employeeId }).lean();
      if (!employee) {
        console.warn(`No employee found for employeeId: ${attendance.employeeId}`);
        continue;
      }

      // Normalize logDate to start of day in UTC
      const logDate = new Date(attendance.logDate);
      logDate.setUTCHours(0, 0, 0, 0);
      const startOfDay = new Date(logDate.getTime());
      const endOfDay = new Date(logDate.getTime() + 24 * 60 * 60 * 1000 - 1);

      console.log(`Processing attendance for employeeId ${attendance.employeeId}, logDate: ${logDate.toISOString()}`);
      console.log(`Querying leaves with startOfDay: ${startOfDay.toISOString()}, endOfDay: ${endOfDay.toISOString()}`);

      // Query leave records, handling string dates with +00:00
      const leave = await Leave.findOne({
        employeeId: attendance.employeeId,
        leave_from: { $lte: endOfDay.toISOString().replace('Z', '+00:00') },
        leave_to: { $gte: startOfDay.toISOString().replace('Z', '+00:00') },
        'status.ceo': { $in: ['Approved', 'Pending'] },
      }).lean();

      if (leave) {
        // Validate status.ceo field
        if (!leave.status || !leave.status.ceo) {
          console.warn(`Invalid status field for leave record: ${JSON.stringify(leave)}`);
          continue;
        }

        // Determine new status
        const status = leave.status.ceo === 'Approved' && leave.status.admin=== 'Acknowledged'
          ? `Leave (${leave.leaveType}) (Approval Done)`
          : `Leave (${leave.leaveType}) (Approval Pending)`;

        // Update attendance record
        const result = await Attendance.updateOne(
          { _id: attendance._id },
          { $set: { status, halfDay: null } }
        );

        if (result.modifiedCount > 0) {
          console.log(`Updated attendance for employeeId ${attendance.employeeId} to status: ${status}`);
        } else {
          console.warn(`Failed to update attendance for employeeId ${attendance.employeeId}`);
        }
      } else {
        console.log(`No leave found for employeeId ${attendance.employeeId} on ${logDate.toISOString()}`);
        // Debug: Log all leaves for this employee
        const allLeaves = await Leave.find({ employeeId: attendance.employeeId }).lean();
        console.log(`All leaves for employeeId ${attendance.employeeId}: ${JSON.stringify(allLeaves.map(l => ({
          leave_from: l.leave_from,
          leave_to: l.leave_to,
          leaveType: l.leaveType,
          status: l.status,
        })))}`);
        // Debug: Test leave query manually
        const testLeave = await Leave.find({
          employeeId: attendance.employeeId,
          leave_from: { $lte: endOfDay.toISOString().replace('Z', '+00:00') },
          leave_to: { $gte: startOfDay.toISOString().replace('Z', '+00:00') },
        }).lean();
        console.log(`Test leave query result: ${JSON.stringify(testLeave)}`);
      }
    }

    console.log('updateAttendanceWithLeaves completed.');
  } catch (err) {
    console.error('Error updating attendance with leaves:', err);
  }
}

async function updateAttendanceWithOD() {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const employees = await Employee.find();
    for (const employee of employees) {
      const employeeId = employee.employeeId;
      const attendance = await Attendance.findOne({ employeeId, logDate: today });

      if (!attendance) continue;

      // Check leave records
      const leave = await Leave.findOne({
        employeeId,
        $or: [
          { 'fullDay.from': { $lte: today }, 'fullDay.to': { $gte: today } },
          { 'halfDay.date': today },
        ],
        'status.ceo': 'Approved',
      });

      if (leave) continue;

      // Get OD record from 'ods' collection
      const odRecord = await mongoose.connection.db.collection('ods').findOne({ employeeId });

      if (!odRecord) {
        if (attendance.status === 'Absent' && !leave) {
          attendance.status = 'AWI';
          await attendance.save();
        }
        continue;
      }

      const odDateOut = new Date(odRecord.dateOut);
      odDateOut.setHours(0, 0, 0, 0);
      const odDateIn = new Date(odRecord.dateIn);
      odDateIn.setHours(0, 0, 0, 0);

      if (odDateOut.toDateString() !== attendance.logDate.toDateString()) {
        if (attendance.status === 'Absent' && !leave) {
          attendance.status = 'AWI';
          await attendance.save();
        }
        continue;
      }

      // ✅ SKIP if OD already present
if (attendance.status.includes('OD:') || attendance.status.includes('Present (OD')) {
  continue;
}
      // Extract OD timing logic
      const [outHours, outMinutes] = odRecord.timeOut.split(':').map(Number);
      const [inHours, inMinutes] = odRecord.timeIn.split(':').map(Number);

      // Pull actual OD timings
      const actualTimeIn = odRecord.actualTimeIn || odRecord.timeIn;
      const actualTimeOut = odRecord.actualTimeOut || odRecord.timeOut;

      let odStatus = '';
      if (odDateOut.toDateString() !== odDateIn.toDateString()) {
        odStatus = 'Present (OD: 9:00 to 5:30)';
      } else if (outHours * 60 + outMinutes <= 13.5 * 60) {
        odStatus = `- & OD: ${actualTimeIn} to ${actualTimeOut}`;
      } else if (inHours * 60 + inMinutes >= 13 * 60) {
        odStatus = `OD: ${actualTimeIn} to ${actualTimeOut} & -`;
      }

      // Final status assignment
      if (attendance.status === 'Absent') {
        attendance.status = odStatus;
      } else if (odStatus) {
        attendance.status += ` & ${odStatus}`;
      }

      await attendance.save();
    }
  } catch (err) {
    console.error('Error updating attendance with OD:', err);
  }
}

async function processPunchLogOD() {
  try {
    console.log(`Running processPunchLogOD at ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })}...`);

    // Current date in IST (UTC+5:30) for processing current day's records
    const today = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
    const todayDate = new Date(today);
    todayDate.setHours(0, 0, 0, 0);

    // Fetch all employees
    const employees = await Employee.find();
    console.log(`Fetched ${employees.length} employees`);

    // Fetch unprocessed punch logs for today
    const todayPunches = await RawPunchlog.find({ LogDate: todayDate, processed: false });
    console.log(`Fetched ${todayPunches.length} unprocessed punch logs for ${todayDate}`);

    // Group punches by UserID
    const logsByUser = {};
    todayPunches.forEach(log => {
      const key = log.UserID;
      if (!logsByUser[key]) logsByUser[key] = [];
      logsByUser[key].push(log);
    });

    // Process OD records for each employee
    for (const employee of employees) {
      const userId = employee.userId;
      const logs = logsByUser[userId] || [];
      console.log(`Processing employee ${userId} with ${logs.length} logs`);

      if (logs.length === 0) {
        console.log(`No punch logs for employee ${employee.employeeId}, skipping OD creation`);
        continue;
      }

      // Sort punches by time
      logs.sort((a, b) => new Date(`1970-01-01T${a.LogTime}Z`) - new Date(`1970-01-01T${b.LogTime}Z`));

      // Group punches into in/out pairs
      const punchPairs = [];
      let currentIn = null;
      for (const log of logs) {
        if (log.Direction === 'in') {
          currentIn = log;
        } else if (log.Direction === 'out' && currentIn) {
          punchPairs.push({ inPunch: currentIn, outPunch: log });
          currentIn = null;
        }
      }

      // If there's an unpaired 'in' punch, add it with null out time
      if (currentIn) {
        punchPairs.push({ inPunch: currentIn, outPunch: null });
      }

      // Create or update OD record
      let odRecord = await OD.findOne({
        employeeId: employee.employeeId,
        dateOut: todayDate,
      });

      const actualPunchTimes = punchPairs.map(pair => ({
        actualTimeOut: pair.outPunch ? new Date(`${todayDate.toISOString().split('T')[0]}T${pair.outPunch.LogTime}Z`) : null,
        actualTimeIn: new Date(`${todayDate.toISOString().split('T')[0]}T${pair.inPunch.LogTime}Z`),
        punchId: new mongoose.Types.ObjectId().toString(),
        recordedAt: new Date(),
      }));

      if (odRecord) {
        // Update existing OD record by appending new punch times
        odRecord.actualPunchTimes.push(...actualPunchTimes);
        await odRecord.save();
        console.log(`Updated OD record for employee ${employee.employeeId} with ${actualPunchTimes.length} new punch pairs`);
      } else {
        // Create new OD record
        await OD.create({
          employeeId: employee.employeeId,
          employee: employee._id,
          name: employee.name,
          designation: employee.designation || 'N/A', // Adjust based on Employee schema
          department: employee.department || null, // Adjust based on Employee schema
          dateOut: todayDate,
          timeOut: punchPairs[punchPairs.length - 1]?.outPunch?.LogTime || null,
          dateIn: todayDate,
          timeIn: punchPairs[0]?.inPunch?.LogTime || '00:00:00',
          purpose: 'Official Duty', // Default, adjust as needed
          placeUnitVisit: 'On-Site', // Default, adjust as needed
          status: {
            hod: 'Pending',
            admin: 'Pending',
            ceo: 'Pending',
          },
          actualPunchTimes,
        });
        console.log(`Created OD record for employee ${employee.employeeId} with ${actualPunchTimes.length} punch pairs`);
      }

      // Mark logs as processed
      for (const log of logs) {
        log.processed = true;
        await log.save();
        console.log(`Marked log ${log._id} as processed for employee ${userId}`);
      }
    }

    console.log(`processPunchLogOD at ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })} completed.`);
  } catch (err) {
    console.error('❌ Error processing punch log OD:', err.message, err.stack);
  }
}

async function updateAttendanceWithShift() {
  try {
    console.log(`Running updateAttendanceWithShift at ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })}...`);

    // Get current date in IST and normalize to UTC midnight
    const now = new Date();
    const todayIST = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    todayIST.setUTCHours(0, 0, 0, 0);
    const todayUTC = new Date(Date.UTC(todayIST.getUTCFullYear(), todayIST.getUTCMonth(), todayIST.getUTCDate()));

    // Adjust for Attendance table's logDate (previous day 18:30:00 UTC)
    const attendanceLogDate = new Date(todayUTC);
    attendanceLogDate.setUTCHours(18, 30, 0, 0);
    if (attendanceLogDate > todayUTC) {
      attendanceLogDate.setUTCDate(attendanceLogDate.getUTCDate() - 1);
    }

    console.log(`Processing shift updates for attendance logDate: ${attendanceLogDate.toISOString()}`);

    // Fetch attendance records with AWI status for the logDate
    const awiAttendances = await Attendance.find({
      logDate: attendanceLogDate,
      status: 'AWI'
    }).lean();

    console.log(`Found ${awiAttendances.length} AWI attendance records for ${attendanceLogDate.toISOString()}`);

    if (!awiAttendances.length) {
      console.log('No AWI attendance records found to update.');
      return;
    }

    for (const attendance of awiAttendances) {
      // Fetch employee with shift details
      const employee = await Employee.findOne({ employeeId: attendance.employeeId }).lean();
      if (!employee) {
        console.warn(`No employee found for employeeId: ${attendance.employeeId}`);
        continue;
      }

      // Check if shift exists and current date is within shiftEffectiveFrom and shiftValidUpto (inclusive)
      if (employee.shift && employee.shiftEffectiveFrom && employee.shiftValidUpto) {
        const shiftStart = new Date(employee.shiftEffectiveFrom);
        const shiftEnd = new Date(employee.shiftValidUpto);
        shiftEnd.setUTCHours(23, 59, 59, 999); // Include entire end date

        if (todayUTC >= shiftStart && todayUTC <= shiftEnd) {
          // Update attendance status to shift value
          const result = await Attendance.updateOne(
            { _id: attendance._id },
            { $set: { status: employee.shift } }
          );
          if (result.modifiedCount > 0) {
            console.log(`Updated attendance for employeeId ${attendance.employeeId} to status: ${employee.shift}`);
          } else {
            console.warn(`Failed to update attendance for employeeId ${attendance.employeeId}`);
          }
        } else {
          console.log(`Date ${todayUTC.toISOString()} outside shift range for employeeId ${attendance.employeeId}`);
        }
      } else {
        console.log(`No shift details found for employeeId ${attendance.employeeId}, leaving AWI unchanged`);
      }
    }

    console.log('updateAttendanceWithShift completed.');
  } catch (err) {
    console.error('Error updating attendance with shift:', err.message, err.stack);
    throw err;
  }
}

export {updateAttendanceWithShift, processPreviousDayLogout,updateAttendanceWithLeaves, updateAttendanceWithOD, processLateArrivalStatus, processPunchLogAttendance, processPunchLogOD};

