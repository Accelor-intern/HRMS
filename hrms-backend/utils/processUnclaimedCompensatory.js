import Attendance from '../models/Attendance.js';
import Employee from '../models/Employee.js';
import CompensatoryClaim from '../models/CompensatoryClaim.js';
import Department from '../models/Department.js';
import { isHoliday } from '../utils/holidays.js';

async function processUnclaimedCompensatory() {
  try {
    console.log('Running processUnclaimedCompensatory...');
    const now = new Date(); // Current UTC time
    const offset = 5.5 * 60 * 60 * 1000; // IST offset in ms
    const istNow = new Date(now.getTime() + offset);
    console.log(`Current IST time: ${istNow.toISOString()}`);

    // Calculate yesterday in IST
    const yesterdayISTStart = new Date(istNow.getFullYear(), istNow.getMonth(), istNow.getDate() - 1, 0, 0, 0, 0);
    const yesterdayISTEnd = new Date(yesterdayISTStart.getFullYear(), yesterdayISTStart.getMonth(), yesterdayISTStart.getDate(), 23, 59, 59, 999);
    console.log(`Yesterday IST start: ${yesterdayISTStart.toISOString()}`);
    console.log(`Yesterday IST end: ${yesterdayISTEnd.toISOString()}`);

    // Convert to UTC for query
    const yesterdayStartUTC = new Date(yesterdayISTStart.getTime() - offset);
    const yesterdayEndUTC = new Date(yesterdayISTEnd.getTime() - offset);
    console.log(`Querying logDate >= ${yesterdayStartUTC.toISOString()} and <= ${yesterdayEndUTC.toISOString()}`);

    const hol = isHoliday(yesterdayISTStart);
    console.log(`Is holiday/Sunday? ${hol.is} (${hol.name})`);

    if (!hol.is) {
      console.log('Not a holiday/Sunday - skipping processing.');
      return;
    }

    // Fetch attendance records for yesterday with timeIn and timeOut
    const attendanceRecords = await Attendance.find({
      logDate: { $gte: yesterdayStartUTC, $lte: yesterdayEndUTC },
      timeIn: { $exists: true, $ne: null },
      timeOut: { $exists: true, $ne: null },
    });
    console.log(`Found ${attendanceRecords.length} attendance records for yesterday.`);

    for (const record of attendanceRecords) {
      console.log(`Processing record ID: ${record._id}, employeeId: ${record.employeeId}, logDate: ${record.logDate.toISOString()}`);

      if (!record.timeIn || !record.timeOut) {
        console.log(`Skipping - no timeIn or timeOut for ${record.employeeId}`);
        continue;
      }

      // Calculate worked hours
      const calculateHours = (timeIn, timeOut) => {
        const parseTime = (t) => {
          const [h, m, s] = t.split(':').map(Number);
          return h * 3600 + m * 60 + s;
        };
        const secIn = parseTime(timeIn);
        const secOut = parseTime(timeOut);
        const diffSec = secOut - secIn;
        return diffSec > 0 ? diffSec / 3600 : 0;
      };
      const workedHours = calculateHours(record.timeIn, record.timeOut);
      console.log(`Calculated worked hours: ${workedHours.toFixed(2)} for ${record.employeeId}`);

      if (workedHours < 4) {
        console.log(`Skipping - worked less than 4 hours for ${record.employeeId}`);
        continue;
      }

      const employee = await Employee.findOne({ employeeId: record.employeeId }).populate('department');
      if (!employee) {
        console.log(`No employee found for employeeId: ${record.employeeId}`);
        continue;
      }

      // Check existing claim (normalize date to UTC start for comparison)
      const normalizedDate = new Date(record.logDate);
      const existingClaim = await CompensatoryClaim.findOne({
        employeeId: record.employeeId,
        date: normalizedDate,
      });
      if (existingClaim) {
        console.log(`Skipping - already claimed for ${record.employeeId} on ${normalizedDate.toISOString()}`);
        continue;
      }

      // Claim deadline (end of next day IST, converted to UTC)
      const nextDayISTEnd = new Date(yesterdayISTStart.getFullYear(), yesterdayISTStart.getMonth(), yesterdayISTStart.getDate() + 2, 23, 59, 59, 999);
      const claimDeadline = new Date(nextDayISTEnd.getTime() - offset - 24 * 60 * 60 * 1000); // Adjust back to UTC and correct for next day
      console.log(`Claim deadline UTC: ${claimDeadline.toISOString()} for ${record.employeeId}`);

      if (now > claimDeadline) {
        // Waste by clearing timeIn/timeOut
        record.timeIn = null;
        record.timeOut = null;
        record.ot = 0; // Ensure ot is reset
        await record.save();
        console.log(`Wasted ${workedHours.toFixed(2)}h unclaimed compensatory for employee ${record.employeeId} on ${yesterdayISTStart.toISOString()}`);
      } else {
        console.log(`Within deadline - no action needed for ${record.employeeId}`);
      }
    }

    console.log('processUnclaimedCompensatory completed.');
  } catch (err) {
    console.error('Error processing unclaimed compensatory:', err.message, err.stack);
  }
}

export { processUnclaimedCompensatory };