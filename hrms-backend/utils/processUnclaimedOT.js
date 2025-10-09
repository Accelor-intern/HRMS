// Update processUnclaimedOT.js to use new holiday logic and 4-hour threshold
// Note: Since compensatory is now claimed manually, remove auto-add for non-eligible. Instead, waste unclaimed OT on all cases if expired.
import Attendance from '../models/Attendance.js';
import Employee from '../models/Employee.js';
import OTClaim from '../models/OTClaim.js';
import Department from '../models/Department.js';
import { isHoliday } from '../utils/holidays.js';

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
    
    // Get previous day at 00:00:00 UTC (matching database format)
    const yesterday = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - 1,
      0, 0, 0, 0
    ));
    
    console.log(`Processing for date: ${yesterday.toISOString()}`);
    
    // Check if yesterday was a holiday
    const holidayCheck = isHoliday(yesterday);
    const isHol = holidayCheck ? true : false; // Ensure boolean
    const isSunday = yesterday.getDay() === 0;
    
    // Eligibility criteria
    const eligibleDepartments = ['Production', 'Mechanical', 'AMETL', 'Testing', 'Inspection'];
    const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
    
    // Special employee IDs with full OT eligibility
    const specialEligibleIds = ['23001', '21003', '23010'];
    
    // Exception: Only Sunday/Holiday OT
    const sundayOnlyEligibleIds = ['16001'];
    
    // Get eligible department IDs
    const eligibleDeptIds = await Department.find({ 
      name: { $in: eligibleDepartments } 
    }).select('_id');
    
    // Fetch all attendance records for yesterday that have timeOut recorded
    const attendanceRecords = await Attendance.find({
      logDate: yesterday,
      timeOut: { $ne: null, $exists: true }
    });
    
    console.log(`Found ${attendanceRecords.length} attendance records for ${yesterday.toISOString()}`);
    
    // Shift timings (in 24-hour format) - matching database format with spaces
    const shifts = {
      'Shift A (06:00-14:30)': { end: '14:30' },
      'Shift B (14:00-22:30)': { end: '22:30' },
      'Shift C (22:00-06:30)': { end: '06:30', overnight: true },
      'General (09:00-17:30)': { end: '17:30' },
      'General (09:00 - 17:30)': { end: '17:30' } // Adding both formats to be safe
    };
    
    // Helper function to convert time string to minutes from midnight
    function timeToMinutes(timeStr) {
      const [hours, minutes] = timeStr.split(':').map(Number);
      return hours * 60 + minutes;
    }
    
    // Helper function to calculate OT (returns minutes in whole hours only)
    function calculateOT(timeOut, shiftEndTime, isOvernight = false) {
      const timeOutMinutes = timeToMinutes(timeOut);
      const shiftEndMinutes = timeToMinutes(shiftEndTime);
      
      let extraMinutes = 0;
      
      if (isOvernight) {
        // For overnight shifts (Shift C)
        // If timeOut is in the morning (< 12:00), add 24 hours worth of minutes
        if (timeOutMinutes < 720) { // Before 12:00 PM
          extraMinutes = Math.max(0, timeOutMinutes + 1440 - shiftEndMinutes);
        } else {
          extraMinutes = Math.max(0, timeOutMinutes - shiftEndMinutes);
        }
      } else {
        extraMinutes = Math.max(0, timeOutMinutes - shiftEndMinutes);
      }
      
      // Convert to whole hours only (round down)
      const wholeHours = Math.floor(extraMinutes / 60);
      return wholeHours * 60; // Return in minutes (60, 120, 180, etc.)
    }
    
    // Claim deadline: 23:59:59 of current day (today)
    const claimDeadline = new Date(now);
    claimDeadline.setHours(23, 59, 59, 999);
    
    const hasDeadlinePassed = now > claimDeadline;
    
    for (const record of attendanceRecords) {
      try {
        // Skip if no timeOut
        if (!record.timeOut) {
          continue;
        }
        
        // Fetch employee details with populated department array
        const employee = await Employee.findOne({ 
          employeeId: record.employeeId 
        }).populate('department');
        
        if (!employee) {
          console.log(`Employee not found: ${record.employeeId}`);
          continue;
        }
        
        // Debug log
        console.log(`Processing employee ${record.employeeId} - Designation: ${employee.designation}, Departments:`, 
          employee.department.map(d => d.name).join(', '));
        
        // Check if already claimed
        const existingClaim = await OTClaim.findOne({
          employeeId: record.employeeId,
          date: yesterday
        });
        
        if (existingClaim) {
          console.log(`OT already claimed for employee ${record.employeeId}`);
          continue;
        }
        
        // Determine eligibility
        let isEligible = false;
        
        // Check special employee IDs
        if (specialEligibleIds.includes(record.employeeId)) {
          isEligible = true;
          console.log(`Employee ${record.employeeId} eligible via special ID list`);
        }
        // Check Sunday/Holiday only employees
        else if (sundayOnlyEligibleIds.includes(record.employeeId)) {
          isEligible = isSunday || isHol;
          console.log(`Employee ${record.employeeId} - Sunday/Holiday only. Is eligible: ${isEligible}`);
        }
        // Check department and designation eligibility
        else {
          // Check if employee has any eligible department (department is an array)
          const isDeptEligible = employee.department && employee.department.length > 0 && employee.department.some((dept) => {
            const isMatch = eligibleDeptIds.some((eligibleId) => eligibleId.equals(dept._id));
            console.log(`  Checking dept: ${dept.name} (${dept._id}) - Match: ${isMatch}`);
            return isMatch;
          });
          
          const isDesignationEligible = eligibleDesignations.includes(
            employee.designation
          );
          
          isEligible = isDeptEligible && isDesignationEligible;
          
          console.log(`Employee ${record.employeeId} - Dept eligible: ${isDeptEligible}, Designation eligible: ${isDesignationEligible}, Overall: ${isEligible}`);
        }
        
        if (!isEligible) {
          console.log(`Employee ${record.employeeId} not eligible for OT`);
          continue;
        }
        
        // Get shift details
        const shiftInfo = shifts[record.currentShift];
        if (!shiftInfo) {
          console.log(`Unknown shift type: ${record.currentShift} for employee ${record.employeeId}`);
          continue;
        }
        
        // Calculate OT
        const otMinutes = calculateOT(
          record.timeOut, 
          shiftInfo.end, 
          shiftInfo.overnight
        );
        
        if (otMinutes > 0) {
          // Update the record with OT
          record.ot = otMinutes;
          record.otEligible = true;
          await record.save();
          
          const otHours = otMinutes / 60;
          console.log(`Calculated ${otMinutes} minutes (${otHours}h) OT for employee ${record.employeeId}`);
          
          // If deadline has passed, waste the OT
          if (hasDeadlinePassed) {
            record.ot = 0;
            record.otEligible = false;
            await record.save();
            console.log(`Wasted ${otHours.toFixed(2)}h unclaimed OT for employee ${record.employeeId} on ${yesterday.toISOString()}`);
          }
        } else {
          console.log(`No OT calculated for employee ${record.employeeId} (left on time or early)`);
        }
        
      } catch (recordErr) {
        console.error(`Error processing record for employee ${record.employeeId}:`, recordErr);
      }
    }
    
    console.log('processUnclaimedOT completed.');
  } catch (err) {
    console.error('Error processing unclaimed OT:', err);
  }
}

export { processUnclaimedOT };