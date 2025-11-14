// Update processUnclaimedOT.js to use new holiday logic and 4-hour threshold
// Note: Since compensatory is now claimed manually, remove auto-add for non-eligible. Instead, waste unclaimed OT on all cases if expired.
import Attendance from '../models/Attendance.js';
import Employee from '../models/Employee.js';
import OTClaim from '../models/OTClaim.js';
import Department from '../models/Department.js';
import { isHoliday } from '../utils/holidays.js';
import { sendPushNotification } from './fcmHelper.js';
import Notification from '../models/Notification.js'

// async function processUnclaimedOT() {
//   try {
//     console.log('Running processUnclaimedOT...');
//     const now = new Date();
//     const yesterday = new Date(now);
//     yesterday.setDate(now.getDate() - 1);
//     yesterday.setHours(0, 0, 0, 0);

//     const hol = isHoliday(yesterday);

//     const eligibleDepartments = ['Production', 'Mechanical', 'AMETL','Testing','Inspection'];
//     const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
//     const eligibleDeptIds = await Department.find({ name: { $in: eligibleDepartments } }).select('_id');

//     const attendanceRecords = await Attendance.find({
//       logDate: yesterday,
//       ot: { $gte: 60 },
//     });

//     for (const record of attendanceRecords) {
//       const otHours = record.ot / 60;

//       const employee = await Employee.findOne({ employeeId: record.employeeId }).populate('department');
//       if (!employee) continue;

//       const existingClaim = await OTClaim.findOne({
//         employeeId: record.employeeId,
//         date: yesterday,
//       });
//       if (existingClaim) continue;

//       const isEligible = eligibleDeptIds.some((id) => id.equals(employee.department._id)) &&
//         eligibleDesignations.includes(employee.designation);

//       const claimDeadline = new Date(yesterday);
//       claimDeadline.setDate(claimDeadline.getDate() + 1);
//       claimDeadline.setHours(23, 59, 59, 999);

//       if (now > claimDeadline) {
//         record.ot = 0;
//         await record.save();
//         console.log(`Wasted ${otHours}h unclaimed OT for employee ${record.employeeId} on ${yesterday.toISOString()}`);
//       }
//     }

//     console.log('processUnclaimedOT completed.');
//   } catch (err) {
//     console.error('Error processing unclaimed OT:', err);
//   }
// }

async function processUnclaimedOT() {
  try {
    console.log('Running processUnclaimedOT...');
    const now = new Date();
    
    // Get TODAY's date in YYYY-MM-DD format (local system date)
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1); // Yesterday's calendar date
    
    const twoDaysAgo = new Date(today);
    twoDaysAgo.setDate(today.getDate() - 2); // Two days ago calendar date

    // Create logDate targets at 00:00:00 UTC for those calendar dates
    const yesterdayLogDate = new Date(Date.UTC(
      yesterday.getFullYear(),
      yesterday.getMonth(),
      yesterday.getDate()
    ));

    const twoDaysAgoLogDate = new Date(Date.UTC(
      twoDaysAgo.getFullYear(),
      twoDaysAgo.getMonth(),
      twoDaysAgo.getDate()
    ));

    console.log(`🎯 Processing non-Shift C for: ${yesterdayLogDate.toISOString()} (IST Calendar: ${yesterday.toLocaleDateString('en-CA')})`);
    console.log(`🎯 Processing Shift C for: ${twoDaysAgoLogDate.toISOString()} (IST Calendar: ${twoDaysAgo.toLocaleDateString('en-CA')})`);

    // Holiday & Sunday checks using local (IST) calendar dates
    const isHolYesterday = !!isHoliday(yesterday);
    const isHolTwoDaysAgo = !!isHoliday(twoDaysAgo);
    const isSundayYesterday = yesterday.getDay() === 0;
    const isSundayTwoDaysAgo = twoDaysAgo.getDay() === 0;

    // Eligibility criteria
    const eligibleDepartments = ['Production', 'Mechanical', 'AMETL', 'Testing', 'Inspection'];
    const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
    const specialEligibleIds = ['23001', '21003', '23010'];
    const sundayOnlyEligibleIds = ['16001'];
    
    const eligibleDeptIds = await Department.find({ 
      name: { $in: eligibleDepartments } 
    }).select('_id');

    const shifts = {
      'Shift A (06:00-14:30)': { end: '14:30' },
      'Shift B (14:00-22:30)': { end: '22:30' },
      'Shift C (22:00-06:30)': { end: '06:30', overnight: true },
      'General (09:00-17:30)': { end: '17:30' },
      'General (09:00 - 17:30)': { end: '17:30' }
    };

    function timeToMinutes(timeStr) {
      if (!timeStr) return 0;
      const [hours, minutes] = timeStr.split(':').map(Number);
      return hours * 60 + minutes;
    }

    function calculateOT(timeOut, shiftEndTime, isOvernight = false) {
      const timeOutMinutes = timeToMinutes(timeOut);
      const shiftEndMinutes = timeToMinutes(shiftEndTime);
      
      let extraMinutes = 0;
      
      if (isOvernight) {
        if (timeOutMinutes < 720) {
          extraMinutes = Math.max(0, timeOutMinutes + 1440 - shiftEndMinutes);
        } else {
          extraMinutes = Math.max(0, timeOutMinutes - shiftEndMinutes);
        }
      } else {
        extraMinutes = Math.max(0, timeOutMinutes - shiftEndMinutes);
      }
      
      const wholeHours = Math.floor(extraMinutes / 60);
      return wholeHours * 60;
    }

    // Deadline check: has today (IST) ended?
    const nowIST = new Date(now.getTime() + (5.5 * 60 * 60 * 1000));
    const deadlineIST = new Date(nowIST);
    deadlineIST.setHours(23, 59, 59, 999);
    const deadlineUTC = new Date(deadlineIST.getTime() - (5.5 * 60 * 60 * 1000));
    const hasDeadlinePassed = now > deadlineUTC;

    // ================================
    // QUERY DATABASE
    // ================================
    const nonShiftCRecords = await Attendance.find({
      logDate: yesterdayLogDate,
      currentShift: { $ne: 'Shift C (22:00-06:30)' },
      timeOut: { $ne: null, $exists: true }
    });

    const shiftCRecords = await Attendance.find({
      logDate: twoDaysAgoLogDate,
      currentShift: 'Shift C (22:00-06:30)',
      timeOut: { $ne: null, $exists: true }
    });

    console.log(`📊 Found ${nonShiftCRecords.length} non-Shift C records for ${yesterdayLogDate.toISOString()}`);
    console.log(`📊 Found ${shiftCRecords.length} Shift C records for ${twoDaysAgoLogDate.toISOString()}`);

    // Process batches
    await processOTBatch(
      nonShiftCRecords,
      yesterdayLogDate,
      isHolYesterday,
      isSundayYesterday,
      eligibleDeptIds,
      eligibleDesignations,
      specialEligibleIds,
      sundayOnlyEligibleIds,
      shifts,
      calculateOT,
      hasDeadlinePassed
    );

    await processOTBatch(
      shiftCRecords,
      twoDaysAgoLogDate,
      isHolTwoDaysAgo,
      isSundayTwoDaysAgo,
      eligibleDeptIds,
      eligibleDesignations,
      specialEligibleIds,
      sundayOnlyEligibleIds,
      shifts,
      calculateOT,
      hasDeadlinePassed
    );

    console.log('✅ processUnclaimedOT completed.');

  } catch (err) {
    console.error('❌ Error processing unclaimed OT:', err);
  }
}

// Keep your existing processOTBatch function — no changes needed

// Reusable batch processor for OT calculation
async function processOTBatch(
  records,
  targetDateUTC,
  isHol,
  isSunday,
  eligibleDeptIds,
  eligibleDesignations,
  specialEligibleIds,
  sundayOnlyEligibleIds,
  shifts,
  calculateOT,
  hasDeadlinePassed
) {
  for (const record of records) {
    try {
      // Fetch employee with populated department
      const employee = await Employee.findOne({ 
        employeeId: record.employeeId 
      }).populate('department');
      
      if (!employee) {
        console.warn(`⚠️ Employee not found: ${record.employeeId}`);
        continue;
      }
      
      // Log employee info for debugging
      const deptNames = employee.department?.map(d => d.name).join(', ') || 'None';
      console.log(`\n📝 Processing employee ${record.employeeId} - Designation: "${employee.designation}", Departments: [${deptNames}]`);

      // Skip if OT already claimed
      const existingClaim = await OTClaim.findOne({
        employeeId: record.employeeId,
        date: targetDateUTC
      });
      
      if (existingClaim) {
        console.log(`✅ OT already claimed for employee ${record.employeeId}`);
        continue;
      }
      
      // Determine eligibility
      let isEligible = false;
      
      if (specialEligibleIds.includes(record.employeeId)) {
        isEligible = true;
        console.log(`⭐ Employee ${record.employeeId} eligible via special ID list`);
      }
      else if (sundayOnlyEligibleIds.includes(record.employeeId)) {
        isEligible = isSunday || isHol;
        console.log(`📆 Employee ${record.employeeId} - Sunday/Holiday only. Is eligible: ${isEligible}`);
      }
      else {
        // Check department eligibility (handles array of departments)
        const isDeptEligible = employee.department && 
          employee.department.some(dept => 
            eligibleDeptIds.some(eligibleId => eligibleId.equals(dept._id))
          );
        
        const isDesignationEligible = eligibleDesignations.includes(employee.designation);
        isEligible = isDeptEligible && isDesignationEligible;
        
        console.log(`📋 Employee ${record.employeeId} - Dept eligible: ${isDeptEligible}, Designation eligible: ${isDesignationEligible}, Overall: ${isEligible}`);
      }
      
      if (!isEligible) {
        console.log(`🚫 Employee ${record.employeeId} not eligible for OT`);
        continue;
      }
      
      // Validate shift
      const shiftInfo = shifts[record.currentShift];
      if (!shiftInfo) {
        console.log(`❓ Unknown shift type: "${record.currentShift}" for employee ${record.employeeId}`);
        continue;
      }
      
      // Calculate OT
      const otMinutes = calculateOT(
        record.timeOut, 
        shiftInfo.end, 
        shiftInfo.overnight
      );
      
      if (otMinutes > 0) {
        // Save OT to attendance record
        record.ot = otMinutes;
        record.otEligible = true;
        await record.save();


        if (otMinutes > 0 && !existingClaim && !hasDeadlinePassed) {
  const otHours = otMinutes / 60;

  // ---- IN-APP NOTIFICATION ----
  await Notification.create({
    userId: employee.employeeId,
    message: `OT of ${otHours.toFixed(1)} h available for ${new Date(targetDateUTC).toLocaleDateString('en-GB')}. Claim before deadline!`,
    alertType: 'ot_available',
    relatedId: record._id,
  });

  // ---- SOCKET ----
  if (global._io) {
    global._io.to(employee.employeeId).emit('notification', {
      message: `OT of ${otHours.toFixed(1)} h available for ${new Date(targetDateUTC).toLocaleDateString('en-GB')}.`,
      type: 'ot_available',
      timestamp: new Date(),
    });
  }

  // ---- FCM PUSH ----
  if (employee.fcmToken) {
    await sendPushNotification(
      employee.fcmToken,
      'OT Available to Claim',
      `${otHours.toFixed(1)} OT hours for ${new Date(targetDateUTC).toLocaleDateString('en-GB')}`,
      {
        type: 'ot_available',
        attendanceId: record._id.toString(),
        employeeId: employee.employeeId,
        date: targetDateUTC.toISOString(),
        hours: otHours.toString(),
        action: 'claim',
      }
    );
  }
}
        const otHours = otMinutes / 60;
        console.log(`💰 Calculated ${otMinutes} minutes (${otHours}h) OT for employee ${record.employeeId}`);
        
        // If deadline passed, waste the OT
        if (hasDeadlinePassed) {
          record.ot = 0;
          record.otEligible = false;
          await record.save();
          console.log(`🗑️ Wasted ${otHours.toFixed(2)}h unclaimed OT for employee ${record.employeeId} on ${targetDateUTC.toISOString()}`);
        }
      } else {
        console.log(`⏱️ No OT calculated for employee ${record.employeeId} (left on time or early)`);
      }
      
    } catch (recordErr) {
      console.error(`❌ Error processing record for employee ${record?.employeeId || 'unknown'}:`, recordErr.message);
    }
  }
}

export { processUnclaimedOT };