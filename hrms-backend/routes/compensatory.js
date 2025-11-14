// routes/compensatory.js - COMPLETE FIX
import express from 'express';
import mongoose from 'mongoose';
import CompensatoryClaim from '../models/CompensatoryClaim.js';
import Employee from '../models/Employee.js';
import Notification from '../models/Notification.js';
import Audit from '../models/Audit.js';
import Attendance from '../models/Attendance.js';
import auth from '../middleware/auth.js';
import role from '../middleware/role.js';
import { isHoliday } from '../utils/holidays.js';
import { sendPushNotification } from '../utils/fcmHelper.js';

const router = express.Router();

const normalizeDate = (d) => {
  const date = new Date(d);
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0));
};

// HARDCODED HOLIDAYS - **Guru Nanak Jayanti removed**
const HARDCODED_HOLIDAYS = [];

/**
 * Check if a date is a holiday and return holiday info
 * Checks both isHoliday() function and hardcoded holidays
 */
const getHolidayInfo = (date) => {
  const normalizedDate = normalizeDate(date);
  const dateStr = normalizedDate.toISOString().split('T')[0];

  // First check hardcoded holidays (now empty)
  const hardcodedHoliday = HARDCODED_HOLIDAYS.find(h => h.date === dateStr);
  if (hardcodedHoliday) {
    return {
      is: true,
      name: hardcodedHoliday.name,
      actualDate: new Date(hardcodedHoliday.date)
    };
  }

  // Then check isHoliday function
  const hol = isHoliday(normalizedDate);
  if (hol.is) {
    return {
      is: true,
      name: hol.name,
      actualDate: normalizedDate
    };
  }

  return { is: false };
};

/* --------------------------------------------------------------
   The rest of the file stays exactly the same – only the
   HARDCODED_HOLIDAYS array and the comment above it were changed.
   -------------------------------------------------------------- */

const findMatchingHoliday = (attendanceDate) => {
  const normalizedAttendance = normalizeDate(attendanceDate);

  let holidayInfo = getHolidayInfo(normalizedAttendance);
  if (holidayInfo.is) return holidayInfo;

  const previousDay = new Date(normalizedAttendance);
  previousDay.setDate(previousDay.getDate() - 1);
  holidayInfo = getHolidayInfo(previousDay);
  if (holidayInfo.is) return holidayInfo;

  return { is: false };
};

const extractDepartmentId = (department) => {
  if (!department) return null;
  if (Array.isArray(department)) {
    if (department.length === 0) return null;
    const firstDept = department[0];
    return firstDept._id || firstDept;
  }
  if (department._id) return department._id;
  return department;
};

/* --------------------------- POST --------------------------- */
router.post('/', auth, role(['Employee', 'HOD', 'Admin', 'CEO']), async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) return res.status(404).json({ message: 'Employee not found' });

    if (!user.department) {
      return res.status(400).json({ message: 'Employee department is required' });
    }

    const departmentId = extractDepartmentId(user.department);
    if (!departmentId) {
      return res.status(400).json({ message: 'Unable to determine employee department' });
    }

    const { date, hours, projectName, description } = req.body;
    if (!date || !hours || !projectName || !description) {
      return res.status(400).json({ error: 'Date, hours, project name, and description are required' });
    }

    if (![5, 8].includes(hours)) {
      return res.status(400).json({ error: 'Hours must be 5 (half day) or 8 (full day)' });
    }

    const compDate = new Date(date);
    if (isNaN(compDate.getTime())) return res.status(400).json({ error: 'Invalid date' });

    const normalizedCompDate = normalizeDate(compDate);

    const holidayInfo = getHolidayInfo(normalizedCompDate);
    if (!holidayInfo.is) {
      return res.status(400).json({ error: 'Compensatory claims are only allowed on Sundays or yearly holidays' });
    }

    const now = new Date();
    const offset = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(now.getTime() + offset);
    const claimDeadline = new Date(normalizedCompDate);
    claimDeadline.setDate(claimDeadline.getDate() + 1);
    claimDeadline.setHours(23, 59, 59, 999);
    const istDeadline = new Date(claimDeadline.getTime() + offset);

    if (istNow > istDeadline) {
      return res.status(400).json({ error: 'Compensatory claim must be submitted by 11:59:59 PM IST the next day' });
    }

    const startOfDay = new Date(normalizedCompDate);
    const endOfNextDay = new Date(normalizedCompDate);
    endOfNextDay.setDate(endOfNextDay.getDate() + 1);
    endOfNextDay.setUTCHours(23, 59, 59, 999);

    const attendanceRecord = await Attendance.findOne({
      employeeId: user.employeeId,
      logDate: { $gte: startOfDay, $lte: endOfNextDay },
    });

    if (!attendanceRecord) {
      return res.status(400).json({ error: 'No attendance recorded for this date' });
    }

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

    const workedHours = attendanceRecord.timeIn && attendanceRecord.timeOut
      ? calculateHours(attendanceRecord.timeIn, attendanceRecord.timeOut)
      : 0;

    if (workedHours < 5) {
      return res.status(400).json({
        error: `Worked hours (${workedHours.toFixed(1)}) must be at least 5 hours to be eligible for compensatory`
      });
    }

    if (workedHours < 8 && hours === 8) {
      return res.status(400).json({
        error: `Cannot claim 8 hours. Worked hours (${workedHours.toFixed(1)}) is less than 8. You can claim 5 hours instead.`
      });
    }

    if (hours > workedHours) {
      return res.status(400).json({
        error: `Claimed hours (${hours}) exceed worked hours (${workedHours.toFixed(1)})`
      });
    }

    const existingClaim = await CompensatoryClaim.findOne({
      employeeId: user.employeeId,
      date: normalizedCompDate,
    });

    if (existingClaim) {
      return res.status(400).json({ error: 'Compensatory already claimed for this date' });
    }

 // In POST route
const status = {
  hod: req.user.loginType === 'Employee' ? 'Pending' : 'Pending', // HOD also sees as Pending
  ceo: 'Pending',
  admin: 'Pending',
};

    const compClaim = new CompensatoryClaim({
      employeeId: user.employeeId,
      employee: user._id,
      name: user.name,
      department: departmentId,
      date: normalizedCompDate,
      hours,
      projectName,
      description,
      status,
    });

    await compClaim.save();

    let notifier;
    if (req.user.loginType === 'Employee') {
      notifier = await Employee.findOne({ department: departmentId, loginType: 'HOD' });
    } else if (req.user.loginType === 'HOD') {
      notifier = await Employee.findOne({ loginType: 'CEO' });
    }

    if (notifier) {
      const msg = `New compensatory claim from ${user.name}`;
      await Notification.create({ userId: notifier.employeeId, message: msg });
      if (global._io) {
        global._io.to(notifier.employeeId).emit('notification', { message: msg });
      }
      if (notifier.fcmToken) {
        await sendPushNotification(
          notifier.fcmToken,
          "New Compensatory Claim",
          `From: ${user.name} | Hours: ${hours}`,
          {
            type: "compensatory_claim_submitted",
            compClaimId: compClaim._id.toString(),
            employeeId: user.employeeId,
            hours: hours,
            action: "approve"
          }
        );
      }
    }

    await Audit.create({
      user: user.employeeId,
      action: 'Submit Compensatory',
      details: `Submitted compensatory claim for ${hours} hours on ${date}`
    });

    res.json(compClaim);
  } catch (err) {
    console.error('Compensatory Claim Error:', err.message, err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

/* --------------------------- GET /unclaimed --------------------------- */
router.get('/unclaimed', auth, role(['Employee']), async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'Employee not found' });

    const now = new Date();
    const offset = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(now.getTime() + offset);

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

    console.log(`\n=== FETCHING UNCLAIMED FOR ${user.employeeId} ===`);

    const allHolidays = [];

    // Add dynamic holidays from last 30 days
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    for (let d = new Date(thirtyDaysAgo); d <= now; d.setDate(d.getDate() + 1)) {
      const hol = isHoliday(d);
      if (hol.is) {
        const dateStr = normalizeDate(d).toISOString().split('T')[0];
        if (!allHolidays.some(h => h.date.toISOString().split('T')[0] === dateStr)) {
          allHolidays.push({
            date: normalizeDate(d),
            name: hol.name,
            source: 'dynamic'
          });
        }
      }
    }

    console.log(`Found ${allHolidays.length} holidays to check`);

    const unclaimedCompRecords = [];

  for (const holiday of allHolidays) {
  const holidayDate = normalizeDate(holiday.date);
  const holidayDateStr = holidayDate.toISOString().split('T')[0];

  // BLOCK WRONG GURU NANAK JAYANTI DATE (2025-11-06)
  if (holidayDateStr === '2025-11-06') {
    console.log(`BLOCKED: Fake Guru Nanak Jayanti on ${holidayDateStr}`);
    continue;
  }

  console.log(`\n--- Checking holiday: ${holidayDateStr} (${holiday.name}) ---`);

  const existingClaim = await CompensatoryClaim.findOne({
    employeeId: user.employeeId,
    date: holidayDate,
  });

      if (existingClaim) {
    console.log(`Already claimed on ${holidayDateStr}`);
    continue;
  }

  const holidayStart = new Date(holidayDate);
  const searchEnd = new Date(holidayDate);
  searchEnd.setDate(searchEnd.getDate() + 1);
  searchEnd.setHours(23, 59, 59, 999);

  const attendance = await Attendance.findOne({
    employeeId: user.employeeId,
    logDate: { $gte: holidayStart, $lte: searchEnd },
    timeIn: { $exists: true, $ne: null },
    timeOut: { $exists: true, $ne: null },
  });

  if (!attendance) {
    console.log(`No attendance found for ${holidayDateStr}`);
    continue;
  }
      console.log(`Found attendance: logDate=${attendance.logDate.toISOString()}`);

      const workedHours = attendance.ot > 0
        ? attendance.ot / 60
        : calculateHours(attendance.timeIn, attendance.timeOut);

      console.log(`Worked hours: ${workedHours.toFixed(2)}`);

      if (workedHours < 5) {
        console.log(`Insufficient hours (< 5)`);
        continue;
      }

      const hours = workedHours >= 8 ? 8 : 5;

      const claimDeadline = new Date(holidayDate);
      claimDeadline.setDate(claimDeadline.getDate() + 1);
      claimDeadline.setHours(23, 59, 59, 999);
      const istDeadline = new Date(claimDeadline.getTime() + offset);

      // ---------- ALSO BLOCK NEXT-DAY CLAIM WINDOW (2025-11-06) ----------
      const deadlineStr = new Date(istDeadline.getTime() - offset).toISOString().split('T')[0];
      if (deadlineStr === '2025-11-06') {
        console.log(`Skipping blocked claim window: ${deadlineStr}`);
        continue;
      }
      // -------------------------------------------------------------------

      console.log(`Deadline: ${istDeadline.toISOString()}, Now: ${istNow.toISOString()}`);

      if (istNow > istDeadline) {
        console.log(`Past deadline`);
        continue;
      }

      console.log(`ELIGIBLE - Adding to unclaimed list`);

      unclaimedCompRecords.push({
        _id: attendance._id,
        date: holidayDate,
        day: holiday.name,
        hours,
        workedHours: parseFloat(workedHours.toFixed(2)),
        claimDeadline: istDeadline,
      });
    }

    console.log(`\n=== RESULT: ${unclaimedCompRecords.length} unclaimed records ===\n`);
    res.json(unclaimedCompRecords);
  } catch (err) {
    console.error('Fetch unclaimed compensatory error:', err.message, err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

/* --------------------------- GET (all claims) --------------------------- */
router.get('/', auth, role(['HOD', 'CEO', 'Admin', 'Employee']), async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const { employeeId, departmentId, status, fromDate, toDate, page = 1, limit = 10 } = req.query;

    const query = {};
    if (employeeId) query.employeeId = employeeId;
    if (departmentId && departmentId !== 'all') {
      query.department = departmentId;
    }

    const loginType = user.loginType;

    if (loginType === 'HOD') {
      const userDeptIds = Array.isArray(user.department)
        ? user.department.map(d => d._id || d)
        : [user.department._id || user.department];
      query.department = { $in: userDeptIds };
      query['status.hod'] = 'Pending';
    } else if (loginType === 'CEO') {
      query['status.hod'] = { $in: ['Approved', 'Submitted'] };
      query['status.ceo'] = 'Pending';
    } else if (loginType === 'Admin') {
      query['status.ceo'] = 'Approved';
      query['status.admin'] = 'Pending';
    } else if (loginType === 'Employee') {
      query.employeeId = user.employeeId;
    }

    if (status && status !== 'all') {
      delete query['status.hod'];
      delete query['status.ceo'];
      delete query['status.admin'];
      query.$or = [
        { 'status.hod': status },
        { 'status.ceo': status },
        { 'status.admin': status }
      ];
    }

    if (fromDate) {
      const startDate = new Date(fromDate);
      startDate.setHours(0, 0, 0, 0);
      query.date = { ...(query.date || {}), $gte: startDate };
    }
    if (toDate) {
      const endDate = new Date(toDate);
      endDate.setHours(23, 59, 59, 999);
      query.date = { ...(query.date || {}), $lte: endDate };
    }

    const total = await CompensatoryClaim.countDocuments(query);
    const compClaims = await CompensatoryClaim.find(query)
      .populate({ path: 'department', select: 'name' })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.json({ compClaims, total });
  } catch (err) {
    console.error('Fetch compensatory claims error:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

/* --------------------------- PUT /:id/approve (UNCHANGED) --------------------------- */
router.put('/:id/approve', auth, role(['HOD','CEO','Admin']), async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const claim = await CompensatoryClaim.findById(req.params.id)
      .populate('employee department')
      .session(session);
    if (!claim) return res.status(404).json({ message: 'Claim not found' });

    const actor = await Employee.findById(req.user.id).session(session);
    if (!actor) return res.status(404).json({ message: 'User not found' });

    const { status, remarks } = req.body;
    const stage = req.user.loginType.toLowerCase();
  const valid = stage === 'admin' 
  ? ['Acknowledged'] 
  : stage === 'hod'
    ? ['Approved', 'Rejected']  // HOD ONLY: Approve or Reject
    : ['Approved', 'Rejected']; // CEO fallback
    if (!valid.includes(status))
      return res.status(400).json({ message: `Invalid status for ${stage}` });

    if (claim.status[stage] !== 'Pending')
      return res.status(400).json({ message: `Not pending ${stage} action` });

    if (status === 'Rejected' && ['hod','ceo'].includes(stage) && (!remarks?.trim()))
      return res.status(400).json({ message: 'Remarks required for rejection' });

    if (stage === 'hod' && !claim.department.some(d => actor.department.some(a => a._id.toString() === d._id.toString())))
      return res.status(403).json({ message: 'Not authorized for this department' });

    if (stage === 'ceo' && !['Approved','Submitted'].includes(claim.status.hod))
      return res.status(400).json({ message: 'HOD must approve first' });

    if (stage === 'admin' && claim.status.ceo !== 'Approved')
      return res.status(400).json({ message: 'CEO must approve first' });

    claim.status[stage] = status;
    if (status === 'Rejected' && ['hod','ceo'].includes(stage)) {
      claim.remarks = remarks.trim();
    }

   // HOD APPROVES → Grants leave immediately
if (stage === 'hod' && status === 'Approved') {
  if (!claim.compEntry) {
    const entry = { date: claim.date, hours: claim.hours, status: 'Claimed' };
    const emp = await Employee.findById(claim.employee).session(session);
    emp.compensatoryAvailable.push(entry);
    await emp.save({ session });
    claim.compEntry = emp.compensatoryAvailable[emp.compensatoryAvailable.length - 1]._id;
  }

  // AUTO-APPROVE CEO
  claim.status.ceo = 'Approved';
  claim.status.admin = 'Pending';

  await notifyNext('Admin', claim, `Compensatory approved by HOD for ${claim.name}`, session);
}

// Admin ACKNOWLEDGES → Finalizes
if (stage === 'admin' && status === 'Acknowledged' && claim.compEntry) {
  const emp = await Employee.findById(claim.employee).session(session);
  const entry = emp.compensatoryAvailable.id(claim.compEntry);
  if (!entry) throw new Error('Compensatory entry missing');
  entry.status = 'Used';
  const days = entry.hours === 5 ? 0.5 : 1;
  emp.paidLeaves = (emp.paidLeaves || 0) + days;
  emp.compensatoryLeaves = Math.max(0, (emp.compensatoryLeaves || 0) - entry.hours);
  await emp.save({ session });
}

    await claim.save({ session });
    await Audit.create([{
      user: actor.employeeId,
      action: `${status} Compensatory`,
      details: `${status} claim for ${claim.name}`
    }], { session });

    await notifyEmployee(claim.employee, `Your compensatory claim has been ${status.toLowerCase()} by ${stage.toUpperCase()}`, session);

    await session.commitTransaction();
    res.json(claim);
  } catch (err) {
    await session.abortTransaction();
    console.error('Compensatory approval error:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  } finally {
    session.endSession();
  }

  async function notifyNext(role, claim, msg, session) {
    const next = await Employee.findOne({ loginType: role }).session(session);
    if (!next) return;
    await Notification.create([{ userId: next.employeeId, message: msg }], { session });
    if (global._io) {
      global._io.to(next.employeeId).emit('notification', { message: msg });
    }
    if (next.fcmToken) {
      await sendPushNotification(
        next.fcmToken,
        "Compensatory Claim Pending",
        `From: ${claim.name} | Hours: ${claim.hours}`,
        { type: "compensatory_forwarded", compClaimId: claim._id.toString(), employeeName: claim.name, hours: claim.hours, action: role === 'Admin' ? 'acknowledge' : 'approve' }
      );
    }
  }

  async function notifyEmployee(empId, msg, session) {
    const emp = await Employee.findById(empId).session(session);
    if (!emp) return;
    await Notification.create([{ userId: emp.employeeId, message: msg }], { session });
    if (global._io) {
      global._io.to(emp.employeeId).emit('notification', { message: msg });
    }
    if (emp.fcmToken) {
      let title = "Compensatory Status Update";
      let emoji = "Info";
      if (msg.includes('approved')) {
        title = "Compensatory Approved Success";
        emoji = "Success";
      } else if (msg.includes('rejected')) {
        title = "Compensatory Rejected Cross";
        emoji = "Cross";
      } else if (msg.includes('acknowledged')) {
        title = "Compensatory Acknowledged Success";
        emoji = "Success";
      }
      await sendPushNotification(emp.fcmToken, title, `${emoji} ${msg}`, { type: "compensatory_status_update", message: msg });
    }
  }
});

export default router;