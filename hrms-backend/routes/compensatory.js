// Create new route: routes/compensatory.js (similar to ot.js)
import express from 'express';
import CompensatoryClaim from '../models/CompensatoryClaim.js';
import Employee from '../models/Employee.js';
import Notification from '../models/Notification.js';
import Audit from '../models/Audit.js';
import Attendance from '../models/Attendance.js';
import auth from '../middleware/auth.js';
import role from '../middleware/role.js';
import { isHoliday } from '../utils/holidays.js';

const router = express.Router();

const normalizeDate = (d) => {
  const date = new Date(d);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};

// routes/compensatory.js (relevant section)
router.post('/', auth, role(['Employee', 'HOD', 'Admin', 'CEO']), async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) return res.status(404).json({ message: 'Employee not found' });
    if (!user.department) return res.status(400).json({ message: 'Employee department is required' });

    const { date, hours, projectName, description } = req.body;
    if (!date || !hours || !projectName || !description) return res.status(400).json({ error: 'Date, hours, project name, and description are required' });
    if (![4, 8].includes(hours)) return res.status(400).json({ error: 'Hours must be 4 or 8' });

    const compDate = new Date(date);
    if (isNaN(compDate.getTime())) return res.status(400).json({ error: 'Invalid date' });

    const normalizedCompDate = normalizeDate(compDate);
    const hol = isHoliday(normalizedCompDate);
    if (!hol.is) return res.status(400).json({ error: 'Compensatory claims are only allowed on Sundays or yearly holidays' });

    const now = new Date();
    const offset = 5.5 * 60 * 60 * 1000; // IST offset in ms
    const istNow = new Date(now.getTime() + offset);
    const claimDeadline = new Date(normalizedCompDate);
    claimDeadline.setDate(claimDeadline.getDate() + 1);
    claimDeadline.setHours(23, 59, 59, 999);
    const istDeadline = new Date(claimDeadline.getTime() + offset);
    if (istNow > istDeadline) return res.status(400).json({ error: 'Compensatory claim must be submitted by 11:59:59 PM IST the next day' });

    // Fetch attendance record and calculate worked hours from timeIn and timeOut
    const attendanceRecord = await Attendance.findOne({
      employeeId: user.employeeId,
      logDate: { $gte: normalizedCompDate, $lte: normalizedCompDate },
    });
    if (!attendanceRecord) return res.status(400).json({ error: 'No attendance recorded for this date' });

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
    console.log(`Calculated worked hours: ${workedHours.toFixed(2)} for ${user.employeeId} on ${normalizedCompDate}`);

    if (workedHours < hours) return res.status(400).json({ error: `Claimed hours (${hours}) exceed worked hours (${workedHours.toFixed(1)})` });
    if (workedHours < 4) return res.status(400).json({ error: 'Worked hours must be at least 4' });

    const existingClaim = await CompensatoryClaim.findOne({
      employeeId: user.employeeId,
      date: { $gte: normalizedCompDate, $lte: normalizedCompDate },
    });
    if (existingClaim) return res.status(400).json({ error: 'Compensatory already claimed for this date' });

    const status = {
      hod: req.user.loginType === 'Employee' ? 'Pending' : req.user.loginType === 'HOD' ? 'Submitted' : 'Approved',
      ceo: 'Pending',
      admin: 'Pending',
    };

    const compClaim = new CompensatoryClaim({
      employeeId: user.employeeId,
      employee: user._id,
      name: user.name,
      department: user.department._id,
      date: normalizedCompDate,
      hours,
      projectName,
      description,
      status,
    });

    await compClaim.save();
    console.log('Submitted Compensatory with payload:', compClaim);

    let notifier;
    if (req.user.loginType === 'Employee') {
      notifier = await Employee.findOne({ department: user.department._id, loginType: 'HOD' });
    } else if (req.user.loginType === 'HOD') {
      notifier = await Employee.findOne({ loginType: 'CEO' });
    }

    if (notifier) {
      await Notification.create({ userId: notifier.employeeId, message: `New compensatory claim from ${user.name}` });
      if (global._io) global._io.to(notifier.employeeId).emit('notification', { message: `New compensatory claim from ${user.name}` });
    }

    await Audit.create({ user: user.employeeId, action: 'Submit Compensatory', details: `Submitted compensatory claim for ${hours} hours on ${date}` });

    res.json(compClaim);
  } catch (err) {
    console.error('Compensatory Claim Error:', err.message, err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// routes/compensatory.js (relevant section)
router.get('/unclaimed', auth, role(['Employee']), async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'Employee not found' });

    const now = new Date();
    const offset = 5.5 * 60 * 60 * 1000; // IST offset in ms
    const istNow = new Date(now.getTime() + offset);
    console.log(`Fetching unclaimed records at IST: ${istNow.toISOString()}`);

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

    // Fetch all relevant attendance records for the employee
    const attendances = await Attendance.find({
      employeeId: user.employeeId,
      timeIn: { $exists: true, $ne: null },
      timeOut: { $exists: true, $ne: null },
    }).sort({ logDate: -1 });

    const unclaimedCompRecords = [];
    for (const record of attendances) {
      const hol = isHoliday(record.logDate);
      if (!hol.is) {
        console.log(`Skipping ${record._id} - not a holiday: ${record.logDate}`);
        continue;
      }

      const existingClaim = await CompensatoryClaim.findOne({
        employeeId: user.employeeId,
        date: normalizeDate(record.logDate),
      });
      if (existingClaim) {
        console.log(`Skipping ${record._id} - already claimed on ${record.logDate}`);
        continue;
      }

      const workedHours = record.ot > 0 ? record.ot / 60 : calculateHours(record.timeIn, record.timeOut);
      if (workedHours < 4) {
        console.log(`Skipping ${record._id} - worked hours ${workedHours} < 4`);
        continue;
      }

      const hours = workedHours >= 8 ? 8 : 4;
      const claimDeadline = new Date(record.logDate);
      claimDeadline.setDate(claimDeadline.getDate() + 1);
      claimDeadline.setHours(23, 59, 59, 999);
      const istDeadline = new Date(claimDeadline.getTime() + offset);
      console.log(`Record ${record._id} deadline IST: ${istDeadline.toISOString()}, Current IST: ${istNow.toISOString()}`);

      if (istNow > istDeadline) {
        console.log(`Skipping ${record._id} - past deadline on ${record.logDate}`);
        continue;
      }

      unclaimedCompRecords.push({
        _id: record._id,
        date: record.logDate,
        day: hol.name,
        hours,
        claimDeadline: istDeadline,
      });
    }

    console.log(`Found ${unclaimedCompRecords.length} unclaimed records for ${user.employeeId}`);
    res.json(unclaimedCompRecords);
  } catch (err) {
    console.error('Fetch unclaimed compensatory error:', err.message, err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Get all compensatory claims (for approval page, similar to OT)
router.get('/', auth, role(['HOD', 'CEO', 'Admin', 'Employee']), async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const { employeeId, departmentId, status, fromDate, toDate, page = 1, limit = 10 } = req.query;

    const query = {};
    if (employeeId) query.employeeId = employeeId;
    if (departmentId && departmentId !== 'all') {
      const department = await Department.findOne({ _id: departmentId });
      if (!department) return res.status(404).json({ message: 'Department not found' });
      query.department = departmentId;
    }

    if (user.loginType === 'Employee') {
      query.employeeId = user.employeeId;
    } else if (user.loginType === 'HOD') {
      query.department = user.department._id;
    }

    if (status && status !== 'all') {
      query.$or = [
        { 'status.hod': status },
        { 'status.ceo': status },
        { 'status.admin': status }
      ];
    }

    if (fromDate) {
      const startDate = new Date(fromDate);
      startDate.setHours(0, 0, 0, 0);
      query.date = { $gte: startDate };
    }

    if (toDate) {
      const endDate = new Date(toDate);
      endDate.setHours(23, 59, 59, 999);
      query.date = query.date || {};
      query.date.$lte = endDate;
    }

    const total = await CompensatoryClaim.countDocuments(query);
    const compClaims = await CompensatoryClaim.find(query)
      .populate('department', 'name')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.json({ compClaims, total });
  } catch (err) {
    console.error('Fetch compensatory claims error:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Approve/Reject/Acknowledge Compensatory Claim
router.put('/:id/approve', auth, role(['HOD', 'CEO', 'Admin']), async (req, res) => {
  try {
    const compClaim = await CompensatoryClaim.findById(req.params.id).populate('employee department');
    if (!compClaim) return res.status(404).json({ message: 'Compensatory claim not found' });

    const user = await Employee.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const { status, remarks } = req.body;
    const currentStage = req.user.loginType.toLowerCase();
    const validStatuses = currentStage === 'admin' ? ['Acknowledged'] : ['Approved', 'Rejected'];

    if (!validStatuses.includes(status)) return res.status(400).json({ message: `Invalid status. Must be one of ${validStatuses.join(', ')}` });

    if (compClaim.status[currentStage] !== 'Pending') return res.status(400).json({ message: `Compensatory claim is not pending ${currentStage.toUpperCase()} action` });

    if (status === 'Rejected' && ['hod', 'ceo'].includes(currentStage) && (!remarks || !remarks.trim())) return res.status(400).json({ message: 'Remarks are required for rejection' });

    if (req.user.loginType === 'HOD' && user.department._id.toString() !== compClaim.department._id.toString()) return res.status(403).json({ message: 'Not authorized for this department' });

    if (req.user.loginType === 'CEO' && !['Approved', 'Submitted'].includes(compClaim.status.hod)) return res.status(400).json({ message: 'Must be approved or submitted by HOD first' });

    if (req.user.loginType === 'Admin' && compClaim.status.ceo !== 'Approved') return res.status(400).json({ message: 'Must be approved by CEO first' });

    compClaim.status[currentStage] = status;
    if (status === 'Rejected' && ['hod', 'ceo'].includes(currentStage)) compClaim.remarks = remarks;

    if (['Approved', 'Submitted'].includes(status) && currentStage === 'hod') {
      compClaim.status.ceo = 'Pending';
      const ceo = await Employee.findOne({ loginType: 'CEO' });
      if (ceo) {
        await Notification.create({ userId: ceo.employeeId, message: `Compensatory claim from ${compClaim.name} awaiting CEO approval` });
        if (global._io) global._io.to(ceo.employeeId).emit('notification', { message: `Compensatory claim from ${compClaim.name} awaiting CEO approval` });
      }
    } else if (status === 'Approved' && currentStage === 'ceo') {
      compClaim.status.admin = 'Pending';
      const admin = await Employee.findOne({ loginType: 'Admin' });
      if (admin) {
        await Notification.create({ userId: admin.employeeId, message: `Compensatory claim from ${compClaim.name} awaiting Admin acknowledgment` });
        if (global._io) global._io.to(admin.employeeId).emit('notification', { message: `Compensatory claim from ${compClaim.name} awaiting Admin acknowledgment` });
      }
    } else if (status === 'Acknowledged' && currentStage === 'admin') {
      const employee = await Employee.findById(compClaim.employee);
      if (employee) {
        await employee.addCompensatoryLeave(compClaim.date, compClaim.hours);
      }
    }

    await compClaim.save();
    await Audit.create({ user: user.employeeId, action: `${status} Compensatory`, details: `${status} compensatory claim for ${compClaim.name}` });

    const employee = await Employee.findById(compClaim.employee);
    if (employee) {
      await Notification.create({ userId: employee.employeeId, message: `Your compensatory claim has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}` });
      if (global._io) global._io.to(employee.employeeId).emit('notification', { message: `Your compensatory claim has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}` });
    }

    res.json(compClaim);
  } catch (err) {
    console.error('Compensatory approval error:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

export default router;