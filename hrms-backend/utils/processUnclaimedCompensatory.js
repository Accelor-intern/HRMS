// utils/processUnclaimedCompensatory.js - FIXED VERSION
import Attendance from '../models/Attendance.js';
import Employee from '../models/Employee.js';
import CompensatoryClaim from '../models/CompensatoryClaim.js';
import { isHoliday } from '../utils/holidays.js';
import Notification from '../models/Notification.js';
import { sendPushNotification } from './fcmHelper.js';

async function processUnclaimedCompensatory() {
  try {
    console.log('Running processUnclaimedCompensatory...');
    const now = new Date(); // Current UTC time
    const offset = 5.5 * 60 * 60 * 1000; // IST offset in ms
    
    // Get current time in IST
    const istNow = new Date(now.getTime() + offset);
    console.log(`Current IST time: ${istNow.toISOString()}`);

    // Calculate yesterday's date in IST
    const istYear = istNow.getUTCFullYear();
    const istMonth = istNow.getUTCMonth();
    const istDate = istNow.getUTCDate();
    
    // Create yesterday's date at midnight IST
    const yesterdayIST = new Date(Date.UTC(istYear, istMonth, istDate - 1, 0, 0, 0, 0));
    console.log(`Yesterday IST date (for holiday check): ${yesterdayIST.toISOString()}`);

    // Check if yesterday was a holiday
    let hol = isHoliday(yesterdayIST);
    
    // Hardcoded holidays not in holidays.js
    const hardcodedHolidays = [
      { date: '2025-11-05', name: 'Guru Nanak Jayanti' }
    ];
    
    const yesterdayStr = yesterdayIST.toISOString().split('T')[0];
    const hardcodedHoliday = hardcodedHolidays.find(h => h.date === yesterdayStr);
    
    if (hardcodedHoliday) {
      hol = { is: true, name: hardcodedHoliday.name };
    }
    
    console.log(`Is holiday/Sunday? ${hol.is} (${hol.name || 'N/A'})`);

    if (!hol.is) {
      console.log('Not a holiday/Sunday - skipping processing.');
      return;
    }

    // Create the actual date stored in DB (yesterday at 00:00:00 UTC)
    const yesterdayDateInDB = new Date(Date.UTC(istYear, istMonth, istDate - 1, 0, 0, 0, 0));
    
    // For querying, we need the full day range
    const startOfDay = new Date(yesterdayDateInDB);
    const endOfDay = new Date(yesterdayDateInDB);
    endOfDay.setUTCHours(23, 59, 59, 999);
    
    console.log(`Querying logDate >= ${startOfDay.toISOString()} and <= ${endOfDay.toISOString()}`);

    // Fetch attendance records for yesterday with timeIn and timeOut
    const attendanceRecords = await Attendance.find({
      logDate: { $gte: startOfDay, $lte: endOfDay },
      timeIn: { $exists: true, $ne: null },
      timeOut: { $exists: true, $ne: null },
    });
    console.log(`Found ${attendanceRecords.length} attendance records for yesterday.`);

    // Calculate claim deadline (end of tomorrow in IST, converted to UTC)
    // Deadline: tomorrow 23:59:59 IST
    const deadlineIST = new Date(Date.UTC(istYear, istMonth, istDate + 1, 18, 29, 59, 999)); // +1 day, 23:59:59 IST = 18:29:59 UTC
    const claimDeadline = deadlineIST;
    console.log(`Claim deadline UTC: ${claimDeadline.toISOString()}`);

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
          return h * 3600 + m * 60 + (s || 0);
        };
        const secIn = parseTime(timeIn);
        const secOut = parseTime(timeOut);
        const diffSec = secOut - secIn;
        return diffSec > 0 ? diffSec / 3600 : 0;
      };
      
      const workedHours = calculateHours(record.timeIn, record.timeOut);
      console.log(`Calculated worked hours: ${workedHours.toFixed(2)} for ${record.employeeId}`);

      // Must work at least 5 hours
      if (workedHours < 5) {
        console.log(`Skipping - worked less than 5 hours (${workedHours.toFixed(2)}) for ${record.employeeId}`);
        continue;
      }

      const employee = await Employee.findOne({ employeeId: record.employeeId }).populate('department');
      if (!employee) {
        console.log(`No employee found for employeeId: ${record.employeeId}`);
        continue;
      }

      // Check existing claim using the same date format as DB
      const existingClaim = await CompensatoryClaim.findOne({
        employeeId: record.employeeId,
        date: { $gte: startOfDay, $lte: endOfDay },
      });
      
      if (existingClaim) {
        console.log(`Skipping - already claimed for ${record.employeeId} on ${yesterdayDateInDB.toISOString()}`);
        continue;
      }

      // Check if within claim deadline
      if (now <= claimDeadline) {
        // SEND NOTIFICATION (within deadline, not yet claimed)
        const compHours = workedHours.toFixed(1);

        // 1. IN-APP NOTIFICATION
        await Notification.create({
          userId: employee.employeeId,
          message: `Compensatory of ${compHours} h earned on ${yesterdayDateInDB.toLocaleDateString('en-GB')}. Claim before deadline!`,
          alertType: 'compensatory_available',
          relatedId: record._id,
        });

        // 2. SOCKET (real-time)
        if (global._io) {
          global._io.to(employee.employeeId).emit('notification', {
            message: `Compensatory of ${compHours} h earned on ${yesterdayDateInDB.toLocaleDateString('en-GB')}.`,
            type: 'compensatory_available',
            timestamp: new Date()
          });
        }

        // 3. FCM PUSH
        if (employee.fcmToken) {
          await sendPushNotification(
            employee.fcmToken,
            'Compensatory Available',
            `${compHours} Comp hours for ${yesterdayDateInDB.toLocaleDateString('en-GB')}`,
            {
              type: 'compensatory_available',
              attendanceId: record._id.toString(),
              employeeId: employee.employeeId,
              date: yesterdayDateInDB.toISOString(),
              hours: workedHours.toString(),
              action: 'claim'
            }
          );
        }

        console.log(`Compensatory notification sent to ${employee.employeeId} (${compHours}h)`);
      } else {
        // WASTE (deadline passed, not claimed)
        record.timeIn = null;
        record.timeOut = null;
        record.ot = 0;
        await record.save();
        console.log(`Wasted ${workedHours.toFixed(2)}h unclaimed compensatory for employee ${record.employeeId} on ${yesterdayDateInDB.toISOString()}`);
      }
    }

    console.log('processUnclaimedCompensatory completed.');
  } catch (err) {
    console.error('Error processing unclaimed compensatory:', err.message, err.stack);
  }
}

export { processUnclaimedCompensatory };