import mongoose from 'mongoose';
import Attendance from '../models/Attendance.js';
import RawPunchlog from '../models/RawPunchlog.js';
import Leave from '../models/Leave.js';
import OD from '../models/OD.js';
import Employee from '../models/Employee.js';
import ApologyCount from '../models/ApologyCount.js';


// Add this near the top with other helpers
const isShiftBOutPunch = (logTime, currentShift) => {
  if (currentShift !== 'Shift B (14:00-22:30)') return false;
  
  const [hours, minutes] = logTime.split(':').map(Number);
  const totalMins = hours * 60 + minutes;
  
  // Consider as OUT if:
  // 1. After 22:00 (likely end of shift)
  // 2. OR early morning 00:00 - 01:00 (overtime/late punch)
  return totalMins >= (22 * 60) || totalMins <= (1 * 60);
};

async function processShiftCAttendance(employee, todayStart, yesterdayStart, allLogs, isOTEligible) {
  const currentShift = 'Shift C (22:00-06:30)';
  
  // Split logs by date
  const yesterdayLogs = allLogs.filter(log => {
    const logDate = new Date(log.LogDate);
    const yesterdayEnd = new Date(yesterdayStart);
    yesterdayEnd.setUTCHours(23, 59, 59, 999);
    return logDate >= yesterdayStart && logDate <= yesterdayEnd;
  });

  const todayLogs = allLogs.filter(log => {
    const logDate = new Date(log.LogDate);
    const todayEnd = new Date(todayStart);
    todayEnd.setUTCHours(23, 59, 59, 999);
    return logDate >= todayStart && logDate <= todayEnd;
  });

  console.log(`\n=== Processing Shift C for ${employee.employeeId} (${employee.name}) ===`);
  console.log(`Yesterday's logs: ${yesterdayLogs.length}, Today's logs: ${todayLogs.length}`);

  // ========================================================================
  // PART 1: Complete YESTERDAY's Shift C using TODAY's EARLY MORNING punches (00:00 - 06:30)
  // ⚠️ IGNORE DIRECTION — treat ALL punches in this window as potential OUT for previous day
  // ========================================================================
  const todayEarlyMorningLogs = todayLogs.filter(log => {
    const [hours, minutes] = log.LogTime.split(':').map(Number);
    const totalMinutes = hours * 60 + minutes;
    return totalMinutes <= (7 * 60 + 30); // 06:30 inclusive
  });

  if (todayEarlyMorningLogs.length > 0) {
    console.log(`\nCompleting YESTERDAY's Shift C with ${todayEarlyMorningLogs.length} early morning punches (00:00-06:30) from TODAY`);

    // Sort ascending to find LAST punch (which should be closest to 06:30)
    todayEarlyMorningLogs.sort((a, b) => {
      return a.LogTime.localeCompare(b.LogTime);
    });

    todayEarlyMorningLogs.forEach(log => {
      console.log(`  Early morning punch: ${log.LogTime} [${log.Direction}] on ${new Date(log.LogDate).toISOString()} — TREATED AS OUT FOR PREVIOUS DAY`);
    });

    // Take the LATEST punch as timeOut for yesterday
    const lastPunch = todayEarlyMorningLogs[todayEarlyMorningLogs.length - 1];
    const timeOut = lastPunch.LogTime;

    // Validate time format
    if (!/^\d{2}:\d{2}:\d{2}$/.test(timeOut)) {
      console.warn(`  Invalid timeOut format: ${timeOut}. Skipping.`);
    } else {
      // Find YESTERDAY's attendance record
      let yesterdayAttendance = await Attendance.findOne({
        employeeId: employee.employeeId,
        logDate: yesterdayStart
      });

      if (yesterdayAttendance) {
        // Only update if no timeOut OR new timeOut is later (should always be true since we took latest)
        if (!yesterdayAttendance.timeOut || timeOut > yesterdayAttendance.timeOut) {
          yesterdayAttendance.timeOut = timeOut;

          // >>>>>>>>>>>> ✅ DEFINE shiftEndMins HERE — OUTSIDE CONDITIONALS <<<<<<<<<<<<
      const shiftEndMins = 7 * 60 + 30; // 06:30 → 390 mins

          // Calculate OT if eligible
          if (isOTEligible && yesterdayAttendance.timeIn) {
            const [outHours, outMinutes] = timeOut.split(':').map(Number);
            const outTotalMins = outHours * 60 + outMinutes; // e.g., 06:30 → 390 mins
            const shiftEndMins = 7 * 60 + 30; // 06:30 → 390 mins

            if (outTotalMins > shiftEndMins) {
              const otMinutes = outTotalMins - shiftEndMins;
              yesterdayAttendance.ot = otMinutes >= 60 ? Math.floor(otMinutes / 60) * 60 : 0;
              console.log(`  OT calculated: ${yesterdayAttendance.ot} minutes`);
            }
          }

           const [outHours, outMinutes] = timeOut.split(':').map(Number);
      const outTotalMins = outHours * 60 + outMinutes;

          // Update status based on timeIn (already set) + now timeOut
          if (yesterdayAttendance.timeIn) {
            const [inHours, inMinutes] = yesterdayAttendance.timeIn.split(':').map(Number);
            const inTotalMins = inHours * 60 + inMinutes;

            // Late if after 22:30 (1350 mins)
            const lateWindowMins = 22 * 60 + 30;
            let status = inTotalMins <= lateWindowMins ? 'Present' : 'First Half: Late Arrival';

            // If they worked full shift (timeOut >= 06:30), upgrade to "Present"
            if (outTotalMins >= shiftEndMins) {
              status = 'Present';
            }

            yesterdayAttendance.status = status;
          }

          await yesterdayAttendance.save();
          console.log(`  ✓ Updated YESTERDAY's attendance: timeOut=${timeOut}, status=${yesterdayAttendance.status}, OT=${yesterdayAttendance.ot}min`);
        } else {
          console.log(`  ⊘ YESTERDAY's timeOut already set to ${yesterdayAttendance.timeOut}, skipping`);
        }
      } else {
        console.log(`  ⚠ No attendance record found for YESTERDAY — cannot assign timeOut. Consider backfilling IN punch.`);
      }
    }

    // Mark ALL early morning logs as processed (even if we didn't use them all)
    const morningLogIds = todayEarlyMorningLogs.map(log => log._id);
    await RawPunchlog.updateMany(
      { _id: { $in: morningLogIds } },
      { $set: { processed: true } }
    );
    console.log(`  ✓ Marked ${morningLogIds.length} early morning logs as processed`);

    // ➕ ADD THIS:
for (let log of todayLogs) {
  if (morningLogIds.includes(log._id.toString())) {
    log.processed = true;
  }
}

 const todayLogs = allLogs.filter(log => {
    const logDate = new Date(log.LogDate);
    const todayEnd = new Date(todayStart);
    todayEnd.setUTCHours(23, 59, 59, 999);
    return logDate >= todayStart && logDate <= todayEnd;
  });
  }

  // ========================================================================
  // PART 2: Start TODAY's Shift C using YESTERDAY's EVENING punches (22:00 - 23:59)
  // ✅ RESPECT Direction === 'in'
  // ========================================================================
  const yesterdayEveningLogs = yesterdayLogs.filter(log => {
    const [hours] = log.LogTime.split(':').map(Number);
    return hours >= 22; // 22:00 - 23:59
  });

  if (yesterdayEveningLogs.length > 0) {
    console.log(`\nStarting TODAY's Shift C with ${yesterdayEveningLogs.length} evening punches from YESTERDAY`);
    
    yesterdayEveningLogs.sort((a, b) => a.LogTime.localeCompare(b.LogTime));
    
    yesterdayEveningLogs.forEach(log => {
      console.log(`  Evening punch: ${log.LogTime} [${log.Direction}] on ${new Date(log.LogDate).toISOString()}`);
    });

    // Only consider logs with Direction === 'in'
    const eveningInPunches = yesterdayEveningLogs.filter(log => 
      log.Direction && log.Direction.toLowerCase() === 'in'
    );

    let timeIn = null;
    let status = 'AWI';

    if (eveningInPunches.length > 0) {
      timeIn = eveningInPunches[0].LogTime;
      console.log(`  First IN time: ${timeIn}`);

      // Check if late (after 22:30)
      const [inHours, inMinutes] = timeIn.split(':').map(Number);
      const inTotalMins = inHours * 60 + inMinutes;
      const lateWindowMins = 22 * 60 + 30; // 22:30

      status = inTotalMins <= lateWindowMins ? 'Present' : 'First Half: Late Arrival';
      console.log(`  Status: ${status} (arrived at ${timeIn})`);
    } else {
      console.log(`  ⊘ No IN punches found in evening logs — will create AWI or wait for future logs`);
    }

    // Find or create TODAY's attendance record
    let todayAttendance = await Attendance.findOne({
      employeeId: employee.employeeId,
      logDate: todayStart
    });

    if (todayAttendance) {
      // Update timeIn if not set or if new time is earlier
      if (timeIn && (!todayAttendance.timeIn || timeIn < todayAttendance.timeIn)) {
        todayAttendance.timeIn = timeIn;
        todayAttendance.status = status;
        todayAttendance.currentShift = currentShift;
        todayAttendance.otEligible = isOTEligible;
        await todayAttendance.save();
        console.log(`  ✓ Updated TODAY's attendance: timeIn=${timeIn}, status=${status}`);
      } else {
        console.log(`  ⊘ TODAY's timeIn already set to ${todayAttendance.timeIn}, skipping`);
      }
    } else {
      // Create new attendance record for TODAY
      todayAttendance = await Attendance.create({
        employeeId: employee.employeeId,
        userId: employee.userId,
        name: employee.name,
        logDate: todayStart,
        timeIn: timeIn || null,
        timeOut: null,
        status,
        currentShift,
        halfDay: null,
        ot: 0,
        otEligible: isOTEligible
      });
      console.log(`  ✓ Created TODAY's attendance: timeIn=${timeIn}, status=${status}`);
    }

    // Mark evening logs as processed
    const eveningLogIds = yesterdayEveningLogs.map(log => log._id);
    await RawPunchlog.updateMany(
      { _id: { $in: eveningLogIds } },
      { $set: { processed: true } }
    );
    console.log(`  ✓ Marked ${eveningLogIds.length} evening logs as processed`);
  }

  // ========================================================================
  // PART 3: Handle TODAY's evening punches (22:00 - 23:59) — start TOMORROW’s shift
  // ========================================================================
  const todayEveningLogs = todayLogs.filter(log => {
    const [hours] = log.LogTime.split(':').map(Number);
    return hours >= 22; // 22:00 - 23:59
  });

  if (todayEveningLogs.length > 0) {
    console.log(`\nProcessing TODAY's evening punches (${todayEveningLogs.length}) for TOMORROW's shift`);
    
    todayEveningLogs.sort((a, b) => a.LogTime.localeCompare(b.LogTime));
    
    todayEveningLogs.forEach(log => {
      console.log(`  Evening punch: ${log.LogTime} [${log.Direction}] on ${new Date(log.LogDate).toISOString()}`);
    });

    const eveningInPunches = todayEveningLogs.filter(log => 
      log.Direction && log.Direction.toLowerCase() === 'in'
    );

    if (eveningInPunches.length > 0) {
      const timeIn = eveningInPunches[0].LogTime;
      const [inHours, inMinutes] = timeIn.split(':').map(Number);
      const inTotalMins = inHours * 60 + inMinutes;
      const lateWindowMins = 22 * 60 + 30;
      const status = inTotalMins <= lateWindowMins ? 'Present' : 'First Half: Late Arrival';

      // Calculate tomorrow's date
      const tomorrowStart = new Date(todayStart);
      tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 1);

      let tomorrowAttendance = await Attendance.findOne({
        employeeId: employee.employeeId,
        logDate: tomorrowStart
      });

      if (!tomorrowAttendance) {
        tomorrowAttendance = await Attendance.create({
          employeeId: employee.employeeId,
          userId: employee.userId,
          name: employee.name,
          logDate: tomorrowStart,
          timeIn: timeIn,
          timeOut: null,
          status,
          currentShift,
          halfDay: null,
          ot: 0,
          otEligible: isOTEligible
        });
        console.log(`  ✓ Created TOMORROW's attendance: timeIn=${timeIn}, status=${status}`);
      } else if (!tomorrowAttendance.timeIn || timeIn < tomorrowAttendance.timeIn) {
        tomorrowAttendance.timeIn = timeIn;
        tomorrowAttendance.status = status;
        tomorrowAttendance.currentShift = currentShift;
        tomorrowAttendance.otEligible = isOTEligible;
        await tomorrowAttendance.save();
        console.log(`  ✓ Updated TOMORROW's attendance: timeIn=${timeIn}, status=${status}`);
      }
    }

    // Mark evening logs as processed
    const eveningLogIds = todayEveningLogs.map(log => log._id);
    await RawPunchlog.updateMany(
      { _id: { $in: eveningLogIds } },
      { $set: { processed: true } }
    );
    console.log(`  ✓ Marked ${eveningLogIds.length} evening logs as processed`);
  }

  // ========================================================================
  // PART 4: Create AWI if no logs at all for today (optional safety net)
  // ========================================================================
  if (allLogs.length === 0) {
    const attendanceExists = await Attendance.exists({ 
      employeeId: employee.employeeId, 
      logDate: todayStart 
    });
    
    if (!attendanceExists) {
      console.log(`\nNo logs found - creating AWI record for TODAY`);
      await Attendance.create({
        employeeId: employee.employeeId,
        userId: employee.userId,
        name: employee.name,
        logDate: todayStart,
        timeIn: null,
        timeOut: null,
        status: 'AWI',
        currentShift,
        halfDay: null,
        ot: 0,
        otEligible: isOTEligible
      });
      console.log(`  ✓ Created AWI attendance`);
    }
  }

  // ========================================================================
// PART 5: Handle TODAY's remaining punches (outside 00:00-06:30 and 22:00-23:59) 
// ⚠️ IGNORE DIRECTION — treat as potential IN for TODAY (covers cases like 21:21)
// ========================================================================
const todayRemainingLogs = todayLogs.filter(log => {
  // Skip if already processed (e.g., by Part 1 or elsewhere)
  if (log.processed) return false;

  const [hours, minutes] = log.LogTime.split(':').map(Number);
  const totalMinutes = hours * 60 + minutes;
  return totalMinutes > (6 * 60 + 30) && totalMinutes < (22 * 60); // 06:31 to 21:59
});

if (todayRemainingLogs.length > 0) {
  console.log(`\nProcessing TODAY's remaining punches (${todayRemainingLogs.length}) as potential IN for TODAY`);

  todayRemainingLogs.sort((a, b) => a.LogTime.localeCompare(b.LogTime));

  todayRemainingLogs.forEach(log => {
    console.log(`  Remaining punch: ${log.LogTime} [${log.Direction}] on ${new Date(log.LogDate).toISOString()} — TREATED AS IN FOR TODAY`);
  });

  // Take the EARLIEST punch as timeIn for today
  const firstPunch = todayRemainingLogs[0];
  const timeIn = firstPunch.LogTime;

  // Validate time format
  if (!/^\d{2}:\d{2}:\d{2}$/.test(timeIn)) {
    console.warn(`  Invalid timeIn format: ${timeIn}. Skipping.`);
  } else {
    // Find or create TODAY's attendance record
    let todayAttendance = await Attendance.findOne({
      employeeId: employee.employeeId,
      logDate: todayStart
    });

    const [inHours, inMinutes] = timeIn.split(':').map(Number);
    const inTotalMins = inHours * 60 + inMinutes;
    const lateWindowMins = 22 * 60 + 30; // 22:30
    const status = inTotalMins <= lateWindowMins ? 'Present' : 'First Half: Late Arrival';

    if (todayAttendance) {
      // Update timeIn if not set or if new time is earlier
      if (!todayAttendance.timeIn || timeIn < todayAttendance.timeIn) {
        todayAttendance.timeIn = timeIn;
        todayAttendance.status = status;
        todayAttendance.currentShift = currentShift;
        todayAttendance.otEligible = isOTEligible;
        await todayAttendance.save();
        console.log(`  ✓ Updated TODAY's attendance: timeIn=${timeIn}, status=${status}`);
      } else {
        console.log(`  ⊘ TODAY's timeIn already set to ${todayAttendance.timeIn}, skipping`);
      }
    } else {
      // Create new attendance record for TODAY
      todayAttendance = await Attendance.create({
        employeeId: employee.employeeId,
        userId: employee.userId,
        name: employee.name,
        logDate: todayStart,
        timeIn: timeIn,
        timeOut: null,
        status,
        currentShift,
        halfDay: null,
        ot: 0,
        otEligible: isOTEligible
      });
      console.log(`  ✓ Created TODAY's attendance: timeIn=${timeIn}, status=${status}`);
    }
  }

  // Mark ALL remaining logs as processed
  const remainingLogIds = todayRemainingLogs.map(log => log._id);
  await RawPunchlog.updateMany(
    { _id: { $in: remainingLogIds } },
    { $set: { processed: true } }
  );
  console.log(`  ✓ Marked ${remainingLogIds.length} remaining logs as processed`);
}

  console.log(`=== Completed Shift C processing for ${employee.employeeId} ===\n`);
}
// Main function
async function processPunchLogAttendance() {
  try {
    const now = new Date();
    console.log(`Running processPunchLogAttendance at ${now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })}...`);

    // Define eligible conditions for OT
    const ELIGIBLE_DEPARTMENTS = ['Production', 'Mechanical', 'AMETL', 'Testing', 'Inspection'];
    const ELIGIBLE_DESIGNATIONS = ['Technician', 'Sr. Technician', 'Junior Engineer'];

    // Get today's date in IST properly
    const istOffset = 5.5 * 60 * 60 * 1000;
    const nowIST = new Date(now.getTime() + istOffset);
    
    const todayStart = new Date(nowIST);
    todayStart.setUTCHours(0, 0, 0, 0);
    
    const todayEnd = new Date(nowIST);
    todayEnd.setUTCHours(23, 59, 59, 999);

    // Also get yesterday's range for Shift C processing
    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setUTCDate(yesterdayStart.getUTCDate() - 1);
    
    const yesterdayEnd = new Date(yesterdayStart);
    yesterdayEnd.setUTCHours(23, 59, 59, 999);

    console.log(`Processing date range (IST): ${todayStart.toISOString()} to ${todayEnd.toISOString()}`);

    // Fetch ALL employees
    const employees = await Employee.find({ status: { $ne: 'Inactive' } })
      .select('userId employeeId name shift shiftEffectiveFrom shiftValidUpto department designation')
      .lean();
    console.log(`Fetched ${employees.length} active employees`);

    // Fetch UNPROCESSED punch logs for today AND yesterday (for Shift C)
    const punchLogs = await RawPunchlog.find({
  LogDate: {
    $gte: yesterdayStart,
    $lte: todayEnd
  },
  processed: false
}); // ← Remove .lean()
    console.log(`Fetched ${punchLogs.length} UNPROCESSED punch logs`);

    // Group punches by UserID and Date
    const logsByUser = {};
    punchLogs.forEach(log => {
      const key = log.UserID;
      if (!logsByUser[key]) logsByUser[key] = [];
      logsByUser[key].push(log);
    });

    console.log(`Grouped logs for ${Object.keys(logsByUser).length} users`);

    // Shift configuration
    const SHIFT_CONFIG = {
      'General (09:00-17:30)': { shiftStart: '09:00:00', shiftEnd: '17:30:00', lateWindow: '09:30:00' },
      'Shift A (06:00-14:30)': { shiftStart: '06:00:00', shiftEnd: '14:30:00', lateWindow: '06:30:00' },
      'Shift B (14:00-22:30)': { shiftStart: '14:00:00', shiftEnd: '22:30:00', lateWindow: '14:30:00' },
      'Shift C (22:00-06:30)': { shiftStart: '22:00:00', shiftEnd: '06:30:00', lateWindow: '22:30:00' },
    };

    // Process EVERY employee
    for (const employee of employees) {
      const userId = employee.userId;
      const allLogs = logsByUser[userId] || [];

      // Determine current shift
      let currentShift = 'General (09:00-17:30)';
      if (employee.shift && employee.shiftEffectiveFrom) {
        const effectiveFrom = new Date(employee.shiftEffectiveFrom);
        effectiveFrom.setUTCHours(0, 0, 0, 0);
        
        const validUpto = employee.shiftValidUpto ? new Date(employee.shiftValidUpto) : null;
        if (validUpto) validUpto.setUTCHours(23, 59, 59, 999);

        if (todayStart >= effectiveFrom && (!validUpto || todayStart <= validUpto)) {
          currentShift = employee.shift;
        }
      }

      const department = employee.department || '';
      const designation = employee.designation || '';
      const isOTEligible = ELIGIBLE_DEPARTMENTS.includes(department) && ELIGIBLE_DESIGNATIONS.includes(designation);

      // SHIFT C SPECIAL HANDLING - Use dedicated function
      if (currentShift === 'Shift C (22:00-06:30)') {
        await processShiftCAttendance(employee, todayStart, yesterdayStart, allLogs, isOTEligible);
        continue; // Move to next employee
      }
// === STANDARD SHIFT PROCESSING (General, A, B) ===

// ✅ FIX: For Shift B, also check TOMORROW's early morning punches (00:00 - 01:00)
let logs = allLogs.filter(log => {
  const logDate = new Date(log.LogDate);
  return logDate >= todayStart && logDate <= todayEnd;
});

// ✅ NEW: If Shift B, fetch early morning punches from TOMORROW (00:00 - 01:00)
if (currentShift === 'Shift B (14:00-22:30)') {
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 1);
  
  const tomorrowEnd = new Date(tomorrowStart);
  tomorrowEnd.setUTCHours(1, 0, 0, 0); // Only check until 01:00 next day

  const tomorrowEarlyLogs = await RawPunchlog.find({
    UserID: userId,
    LogDate: { $gte: tomorrowStart, $lte: tomorrowEnd },
    processed: false
  });

  // Filter for early morning punches (00:00 - 01:00)
  const earlyMorningLogs = tomorrowEarlyLogs.filter(log => {
    const [hours] = log.LogTime.split(':').map(Number);
    return hours >= 0 && hours < 1; // 00:00 to 00:59
  });

  if (earlyMorningLogs.length > 0) {
    console.log(`  Found ${earlyMorningLogs.length} early morning punches for Shift B from TOMORROW`);
    logs = [...logs, ...earlyMorningLogs]; // Merge with today's logs
  }
}

if (logs.length > 0 || !await Attendance.exists({ employeeId: employee.employeeId, logDate: todayStart })) {
  console.log(`\nProcessing employee ${employee.employeeId} (${employee.name}) with ${logs.length} unprocessed logs`);
} else {
  continue;
}

      const shiftConfig = SHIFT_CONFIG[currentShift] || SHIFT_CONFIG['General (09:00-17:30)'];
      const [shiftStartHours, shiftStartMinutes] = shiftConfig.shiftStart.split(':').map(Number);
      const [shiftEndHours, shiftEndMinutes] = shiftConfig.shiftEnd.split(':').map(Number);
      const [lateWindowHours, lateWindowMinutes] = shiftConfig.lateWindow.split(':').map(Number);
      const lateWindowMins = lateWindowHours * 60 + lateWindowMinutes;
      const shiftEndMins = shiftEndHours * 60 + shiftEndMinutes;

      let attendance = await Attendance.findOne({
        employeeId: employee.employeeId,
        logDate: todayStart
      });

      let timeIn = null;
      let timeOut = null;
      let status = 'AWI';
      let ot = 0;

      if (logs.length > 0) {
        logs.sort((a, b) => a.LogTime.localeCompare(b.LogTime));

        const uniqueLogs = [];
        const seenTimes = new Set();
        logs.forEach(log => {
          if (!seenTimes.has(log.LogTime)) {
            uniqueLogs.push(log);
            seenTimes.add(log.LogTime);
          }
        });

        console.log(`  ${uniqueLogs.length} unique punch logs:`);
        uniqueLogs.forEach(log => {
          console.log(`    - ${log.LogTime} [${log.Direction}]`);
        });

      const inPunches = uniqueLogs.filter(log => 
  log.Direction && log.Direction.toLowerCase() === 'in'
);

// ✅ FIX: For Shift B, prioritize OUT punches near/after 22:30
let outPunches = uniqueLogs.filter(log => 
  log.Direction && log.Direction.toLowerCase() === 'out'
);

// ✅ NEW: For Shift B, if no OUT punch found in normal range, check early morning
if (currentShift === 'Shift B (14:00-22:30)' && outPunches.length === 0) {
  console.log(`  No OUT punch found for Shift B in normal range, checking early morning logs`);
  
  // Check if there are any logs after 22:00 that might be OUT
  const lateEveningLogs = uniqueLogs.filter(log => {
    const [hours] = log.LogTime.split(':').map(Number);
    return hours >= 22; // After 22:00
  });
  
  if (lateEveningLogs.length > 0) {
    // Treat the LAST late evening log as OUT (even if Direction is missing/wrong)
    outPunches = [lateEveningLogs[lateEveningLogs.length - 1]];
    console.log(`  Using late evening punch as OUT: ${outPunches[0].LogTime}`);
  }
}

timeIn = inPunches.length > 0 ? inPunches[0].LogTime : null;
timeOut = outPunches.length > 0 ? outPunches[outPunches.length - 1].LogTime : null;
    console.log(`  Extracted times: IN=${timeIn}, OUT=${timeOut}`);

// ✅ NEW: Shift B specific validation
if (currentShift === 'Shift B (14:00-22:30)' && timeIn && !timeOut) {
  console.warn(`  ⚠️ Shift B: IN punch found but no OUT punch. Checking if shift is still ongoing...`);
  
  // Check if current time is past shift end (22:30)
  const nowIST = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const [currentHours, currentMinutes] = [nowIST.getHours(), nowIST.getMinutes()];
  const currentTotalMins = currentHours * 60 + currentMinutes;
  const shiftEndMins = 22 * 60 + 30; // 22:30
  
  if (currentTotalMins < shiftEndMins) {
    console.log(`  Current time (${currentHours}:${currentMinutes}) is before shift end. Shift still ongoing.`);
  } else {
    console.warn(`  ⚠️ Current time is past shift end but no OUT punch found. May need manual intervention.`);
  }
}

        if (timeIn && !/^\d{2}:\d{2}:\d{2}$/.test(timeIn)) {
          console.warn(`  Invalid timeIn format: ${timeIn}. Ignoring.`);
          timeIn = null;
        }
        if (timeOut && !/^\d{2}:\d{2}:\d{2}$/.test(timeOut)) {
          console.warn(`  Invalid timeOut format: ${timeOut}. Ignoring.`);
          timeOut = null;
        }

        if (timeIn) {
          const [inHours, inMinutes] = timeIn.split(':').map(Number);
          const inTotalMins = inHours * 60 + inMinutes;
          status = inTotalMins <= lateWindowMins ? 'Present' : 'First Half: Late Arrival';
          console.log(`  Status calculated: ${status}`);
        }

        if (timeOut && isOTEligible && timeIn) {
          const [outHours, outMinutes] = timeOut.split(':').map(Number);
          const outTotalMins = outHours * 60 + outMinutes;

          if (outTotalMins > shiftEndMins) {
            const otMinutes = outTotalMins - shiftEndMins;
            ot = otMinutes >= 60 ? Math.floor(otMinutes / 60) * 60 : 0;
          }
          if (ot > 0) {
            console.log(`  OT calculated: ${ot} minutes`);
          }
        }

        const logIds = uniqueLogs.map(log => log._id);
        const markResult = await RawPunchlog.updateMany(
          { _id: { $in: logIds } },
          { $set: { processed: true } }
        );
        console.log(`  Marked ${markResult.modifiedCount}/${logIds.length} logs as processed`);
      }

      if (attendance) {
        let updated = false;
        
        if (timeIn) {
          if (!attendance.timeIn || timeIn < attendance.timeIn) {
            console.log(`  Updating timeIn: ${attendance.timeIn || 'null'} -> ${timeIn}`);
            attendance.timeIn = timeIn;
            updated = true;
          }
        }

        if (timeOut) {
          if (!attendance.timeOut || timeOut > attendance.timeOut) {
            console.log(`  Updating timeOut: ${attendance.timeOut || 'null'} -> ${timeOut}`);
            attendance.timeOut = timeOut;
            updated = true;
          }
        }

        if (attendance.timeIn) {
          const [inHours, inMinutes] = attendance.timeIn.split(':').map(Number);
          const inTotalMins = inHours * 60 + inMinutes;
          status = inTotalMins <= lateWindowMins ? 'Present' : 'First Half: Late Arrival';
        }

        attendance.status = status;
        attendance.currentShift = currentShift;
        attendance.ot = ot;
        attendance.otEligible = isOTEligible;

        await attendance.save();
        console.log(`  Updated attendance: status=${status}, shift=${currentShift}`);
      } else {
        attendance = await Attendance.create({
          employeeId: employee.employeeId,
          userId: employee.userId,
          name: employee.name,
          logDate: todayStart,
          timeIn: timeIn || null,
          timeOut: timeOut || null,
          status,
          currentShift,
          halfDay: null,
          ot,
          otEligible: isOTEligible
        });
        console.log(`  Created attendance: status=${status}, shift=${currentShift}, IN=${timeIn}, OUT=${timeOut}`);
      }
    }

    console.log(`\nprocessPunchLogAttendance completed at ${now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })}`);
  } catch (err) {
    console.error('Error processing punch log attendance:', err.message, err.stack);
    throw err;
  }
}

async function processLateArrivalStatus() {
  try {
    // Set today to UTC 18:30:00 of the current or previous day
    const now = new Date();
    const todayIST = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const startOfDayUTC = new Date(Date.UTC(todayIST.getUTCFullYear(), todayIST.getUTCMonth(), todayIST.getUTCDate()));
    startOfDayUTC.setUTCHours(18, 30, 0, 0);
    if (startOfDayUTC > now) {
      startOfDayUTC.setUTCDate(startOfDayUTC.getUTCDate() - 1);
    }
    const endOfDayUTC = new Date(startOfDayUTC);
    endOfDayUTC.setUTCDate(startOfDayUTC.getUTCDate() + 1);

    console.log(`Processing records from ${startOfDayUTC.toISOString()} to ${endOfDayUTC.toISOString()}`);

    // Fetch today's attendance records
    const existingAttendances = await Attendance.find({
      logDate: { $gte: startOfDayUTC, $lt: endOfDayUTC }
    }).lean();

    if (!existingAttendances.length) {
      console.log('No attendance records found for today.');
      return;
    }

    // Get current month for apology count check
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    for (const attendance of existingAttendances) {
      const employee = await Employee.findOne({ employeeId: attendance.employeeId });
      if (!employee) {
        console.log(`Employee not found for ${attendance.employeeId}, skipping.`);
        continue;
      }

      // Skip if already processed
      if (attendance.laApproval === 'Allowed' || attendance.laApproval === 'Denied') {
        console.log(`Approval already processed for ${attendance.employeeId}, skipping.`);
        continue;
      }

      // Determine current shift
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

      // Define shift configurations with 10-minute late arrival windows
      const SHIFT_CONFIGS = {
        'General (09:00-17:30)': {
          firstHalfStart: '09:01',
          firstHalfLateWindow: '09:10',
          secondHalfStart: '13:30',
          secondHalfLateWindow: '13:40',
        },
        'Shift A (06:00-14:30)': {
          firstHalfStart: '06:01',
          firstHalfLateWindow: '06:10',
          secondHalfStart: '10:30',
          secondHalfLateWindow: '10:40',
        },
        'Shift B (14:00-22:30)': {
          firstHalfStart: '14:01',
          firstHalfLateWindow: '14:10',
          secondHalfStart: '18:00',
          secondHalfLateWindow: '18:10',
        },
        'Shift C (22:00-06:30)': {
          firstHalfStart: '22:01',
          firstHalfLateWindow: '22:10',
          secondHalfStart: '02:00',
          secondHalfLateWindow: '02:10',
        },
      };

      const config = SHIFT_CONFIGS[currentShift];
      if (!config) {
        console.log(`Invalid shift config for ${attendance.employeeId}, skipping.`);
        continue;
      }

      const timeIn = attendance.timeIn;
      if (!timeIn) {
        console.log(`No timeIn for ${attendance.employeeId}, skipping.`);
        continue;
      }

      const [hours, minutes] = timeIn.split(':').map(Number);
      let totalMinutes = hours * 60 + minutes;

      // Handle Shift C overnight logic
      if (currentShift === 'Shift C (22:00-06:30)' && hours < 12) {
        totalMinutes += 24 * 60;
      }

      // Convert config times to minutes
      const toMinutes = (time) => {
        const [h, m] = time.split(':').map(Number);
        let mins = h * 60 + m;
        // Adjust for Shift C second half (02:00)
        if (currentShift === 'Shift C (22:00-06:30)' && h < 12) {
          mins += 24 * 60;
        }
        return mins;
      };

      const firstHalfStartMins = toMinutes(config.firstHalfStart);
      const firstHalfLateMins = toMinutes(config.firstHalfLateWindow);
      const secondHalfStartMins = toMinutes(config.secondHalfStart);
      const secondHalfLateMins = toMinutes(config.secondHalfLateWindow);

      // Check apology count for current month
      const apologyCount = await ApologyCount.findOne({
        employeeId: attendance.employeeId,
        year: currentYear,
        month: currentMonth,
      });

      const currentApologies = apologyCount ? apologyCount.count : 0;
      const exceededLimit = currentApologies >= 3;

      let newStatus = attendance.status;
      let laApproval = attendance.laApproval;

      // First Half Late Arrival Check (10-minute window)
      if (totalMinutes >= firstHalfStartMins && totalMinutes <= firstHalfLateMins) {
        if (exceededLimit) {
          // Exceeded 3 apologies - automatic deduction
          newStatus = 'First Half: Present [LA: Auto-Deducted]';
          laApproval = 'Denied';
          
          // Deduct leave
          if (employee.paidLeaves >= 0.5) {
            employee.paidLeaves -= 0.5;
            await employee.save();
          }
        } else {
          // Within limit - allow apology window
          newStatus = 'First Half: Present (LA)';
          laApproval = null; // No approval status yet
        }
      }
      // First Half - Beyond window (>10 minutes late)
      else if (totalMinutes > firstHalfLateMins && totalMinutes < secondHalfStartMins) {
        newStatus = 'First Half: Late Arrival [HD Deducted]';
        laApproval = 'NotRequired';
        
        // Automatic half-day deduction
        if (employee.paidLeaves >= 0.5) {
          employee.paidLeaves -= 0.5;
          await employee.save();
        }
      }
      // Second Half Late Arrival Check (10-minute window)
      else if (totalMinutes >= secondHalfStartMins && totalMinutes <= secondHalfLateMins) {
        if (exceededLimit) {
          // Exceeded 3 apologies - automatic deduction
          newStatus = 'Second Half: Present [LA: Auto-Deducted]';
          laApproval = 'Denied';
          
          // Deduct leave
          if (employee.paidLeaves >= 0.5) {
            employee.paidLeaves -= 0.5;
            await employee.save();
          }
        } else {
          // Within limit - allow apology window
          newStatus = 'Second Half: Present (LA)';
          laApproval = null;
        }
      }
      // Second Half - Beyond window
      else if (totalMinutes > secondHalfLateMins) {
        newStatus = 'Second Half: Late Arrival [HD Deducted]';
        laApproval = 'NotRequired';
        
        // Automatic half-day deduction
        if (employee.paidLeaves >= 0.5) {
          employee.paidLeaves -= 0.5;
          await employee.save();
        }
      }

      // Update attendance if status changed
      if (attendance.status !== newStatus || attendance.laApproval !== laApproval) {
        await Attendance.updateOne(
          { _id: attendance._id },
          { 
            status: newStatus, 
            laApproval: laApproval,
            currentShift: currentShift 
          }
        );
        console.log(`Updated late arrival for ${attendance.employeeId}: ${newStatus}, approval: ${laApproval}`);
      }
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
    const startOfDay = new Date(today.getTime());
    const endOfDay = new Date(today.getTime() + 24 * 60 * 60 * 1000 - 1);

    console.log(`Today range: ${startOfDay.toISOString()} → ${endOfDay.toISOString()}`);

    // Query for absent records
    const absentAttendances = await Attendance.find({
      logDate: {
        $gte: startOfDay,
        $lt: new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000),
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
          $gte: startOfDay,
          $lt: new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000),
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

      console.log(`\n🔍 Processing attendance for employeeId: ${attendance.employeeId}`);

      // ✅ NEW QUERY: Look for leaves where fullDay.from falls within today
      const leave = await Leave.findOne({
        employeeId: attendance.employeeId,
        'fullDay.from': {
          $gte: startOfDay,
          $lt: new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000)
        },
        status: { $in: ['Approved', 'Pending'] } // ← status is STRING at root level
      }).lean();

      if (leave) {
        console.log(`✅ Found matching leave for ${attendance.employeeId}:`, {
          from: leave.fullDay?.from,
          leaveType: leave.leaveType,
          status: leave.status
        });

        // 🚨 NO NEED TO CHECK status.admin — your schema doesn't have it!
        const statusText = leave.status === 'Approved'
          ? `Leave (${leave.leaveType}) (Approval Done)`
          : `Leave (${leave.leaveType}) (Approval Pending)`;

        // Update attendance record
        const result = await Attendance.updateOne(
          { _id: attendance._id },
          { $set: { status: statusText, halfDay: null } }
        );

        if (result.modifiedCount > 0) {
          console.log(`🟢 Updated attendance for ${attendance.employeeId} → ${statusText}`);
        } else {
          console.warn(`🟡 Failed to update attendance for ${attendance.employeeId} (no modification)`);
        }
      } else {
        console.log(`❌ No leave found for employeeId ${attendance.employeeId} on ${startOfDay.toISOString()}`);

        // Debug: Show ALL leaves for this employee with actual date fields
        const allLeaves = await Leave.find({ employeeId: attendance.employeeId }).lean();
        console.log(`📋 All leaves for ${attendance.employeeId}:`, allLeaves.map(l => ({
          fullDay_from: l.fullDay?.from,
          leaveType: l.leaveType,
          status: l.status,
          _id: l._id
        })));
      }
    }

    console.log('\n✅ updateAttendanceWithLeaves completed successfully.');
  } catch (err) {
    console.error('❌ Error updating attendance with leaves:', err);
  }
}

async function updateAttendanceWithOD() {
  try {
    // Use UTC midnight to match most DB date storage patterns
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    console.log(`=== OD Attendance Update started for ${today.toISOString().split('T')[0]} (UTC midnight) ===`);
    console.log(`Server local time: ${new Date().toISOString()}`);

    const attendances = await Attendance.find({ logDate: today }).lean();
    console.log(`Found ${attendances.length} attendance records for today`);

    if (attendances.length === 0) {
      console.log('No attendances to process today.');

      // Debug: check if records exist around this date
      const nearby = await Attendance.find({
        logDate: {
          $gte: new Date(today.getTime() - 2 * 24 * 60 * 60 * 1000),
          $lte: new Date(today.getTime() + 2 * 24 * 60 * 60 * 1000),
        }
      }).lean().limit(5);
      console.log(`Sample nearby attendance records (for debug): ${nearby.length}`);
      if (nearby.length > 0) {
        console.log(JSON.stringify(nearby.map(a => ({
          employeeId: a.employeeId,
          logDate: a.logDate?.toISOString?.(),
          status: a.status
        })), null, 2));
      }

      return;
    }

    const odsCollection = mongoose.connection.collection('ods');

    for (const attendance of attendances) {
      const employeeId = attendance.employeeId?.toString();
      const currentStatus = attendance.status || 'Unknown';

      console.log(`\nProcessing employee: ${employeeId} | Current status: ${currentStatus}`);

      if (currentStatus.includes('OD') || currentStatus.includes('Present (OD)')) {
        console.log('→ Already has OD status, skipping');
        continue;
      }

      // Removed leave check - let updateAttendanceWithLeaves handle it

      const odQuery = {
        employeeId: employeeId,
        dateOut: { $lte: today },
        dateIn: { $gte: today },
        initialStatus: { $nin: ['Rejected', 'Cancelled'] }
      };

      console.log('OD query:', JSON.stringify(odQuery, null, 2));

      const od = await odsCollection.findOne(odQuery, { sort: { createdAt: -1 } });

      if (!od) {
        console.log('→ No matching OD found');
        // Only set AWI if it was Absent/AWI and no OD
        if (currentStatus === 'Absent' || currentStatus === 'AWI') {
          console.log('→ Setting status to AWI');
          await Attendance.updateOne(
            { _id: attendance._id },
            { $set: { status: 'AWI' } }
          );
        }
        continue;
      }

      console.log('→ OD FOUND!', {
        _id: od._id.toString(),
        employeeId: od.employeeId,
        dateOut: new Date(od.dateOut).toISOString().split('T')[0],
        dateIn: new Date(od.dateIn).toISOString().split('T')[0],
        odType: od.odType,
        initialStatus: od.initialStatus,
        numberOfDays: od.numberOfDays
      });

      let odStatus = 'Present (OD)';
      if (od.initialStatus === 'Pending') {
        odStatus = 'Present (OD - Pending)';
      }

      if (od.odType === 'hour') {
        const timeOut = od.timeOut || '??:??';
        const timeIn = od.timeIn || '??:??';
        odStatus = `OD: ${timeOut} to ${timeIn}`;
        if (od.initialStatus === 'Pending') {
          odStatus += ' (Pending)';
        }
      }

      const finalStatus =
        (currentStatus === 'Absent' || currentStatus === 'AWI')
          ? odStatus
          : `${currentStatus} & ${odStatus}`;

      await Attendance.updateOne(
        { _id: attendance._id },
        { $set: { status: finalStatus } }
      );

      console.log(`→ Updated status → ${finalStatus}`);
    }

    console.log('=== OD attendance update completed successfully ===');
  } catch (err) {
    console.error('Error in updateAttendanceWithOD:', err.stack || err);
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

export {updateAttendanceWithShift, updateAttendanceWithLeaves, updateAttendanceWithOD, processLateArrivalStatus, processPunchLogAttendance, processPunchLogOD};
