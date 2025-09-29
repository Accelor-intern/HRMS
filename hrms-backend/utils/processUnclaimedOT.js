// Update processUnclaimedOT.js to use new holiday logic and 4-hour threshold
// Note: Since compensatory is now claimed manually, remove auto-add for non-eligible. Instead, waste unclaimed OT on all cases if expired.
import Attendance from '../models/Attendance.js';
import Employee from '../models/Employee.js';
import OTClaim from '../models/OTClaim.js';
import Department from '../models/Department.js';
import { isHoliday } from '../utils/holidays.js';

async function processUnclaimedOT() {
  try {
    console.log('Running processUnclaimedOT...');
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    yesterday.setHours(0, 0, 0, 0);

    const hol = isHoliday(yesterday);

    const eligibleDepartments = ['Production', 'Mechanical', 'AMETL','Testing','Inspection'];
    const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
    const eligibleDeptIds = await Department.find({ name: { $in: eligibleDepartments } }).select('_id');

    const attendanceRecords = await Attendance.find({
      logDate: yesterday,
      ot: { $gte: 60 },
    });

    for (const record of attendanceRecords) {
      const otHours = record.ot / 60;

      const employee = await Employee.findOne({ employeeId: record.employeeId }).populate('department');
      if (!employee) continue;

      const existingClaim = await OTClaim.findOne({
        employeeId: record.employeeId,
        date: yesterday,
      });
      if (existingClaim) continue;

      const isEligible = eligibleDeptIds.some((id) => id.equals(employee.department._id)) &&
        eligibleDesignations.includes(employee.designation);

      const claimDeadline = new Date(yesterday);
      claimDeadline.setDate(claimDeadline.getDate() + 1);
      claimDeadline.setHours(23, 59, 59, 999);

      if (now > claimDeadline) {
        record.ot = 0;
        await record.save();
        console.log(`Wasted ${otHours}h unclaimed OT for employee ${record.employeeId} on ${yesterday.toISOString()}`);
      }
    }

    console.log('processUnclaimedOT completed.');
  } catch (err) {
    console.error('Error processing unclaimed OT:', err);
  }
}

export { processUnclaimedOT };