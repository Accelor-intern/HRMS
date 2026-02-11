import express from 'express';
import mongoose from 'mongoose';
import Leave from '../models/Leave.js';
import OD from '../models/OD.js';

const router = express.Router();

console.log('🟢 dailyattendancedashboard.js LOADED');

// Helper functions
const isSameDate = (date1, date2) => {
  const d1 = new Date(date1);
  const d2 = new Date(date2);
  return d1.getUTCFullYear() === d2.getUTCFullYear() &&
         d1.getUTCMonth() === d2.getUTCMonth() &&
         d1.getUTCDate() === d2.getUTCDate();
};

const isDateInRange = (checkDate, startDate, endDate) => {
  const check = new Date(checkDate);
  const start = new Date(startDate);
  const end = new Date(endDate);
  
  check.setUTCHours(0, 0, 0, 0);
  start.setUTCHours(0, 0, 0, 0);
  end.setUTCHours(0, 0, 0, 0);
  
  return check >= start && check <= end;
};

// TEST ROUTE
router.get('/test', (req, res) => {
  console.log('✅ /test route HIT!');
  res.json({ 
    status: 'success',
    message: 'Daily attendance dashboard is working!',
    timestamp: new Date().toISOString()
  });
});

// GET TODAY'S LEAVES
router.get('/leaves/today', async (req, res) => {
  console.log('HIT /leaves/today');

  try {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const allLeaves = await Leave.find()
      .populate('employee', 'name designation')
      .populate('department', 'name')
      .lean();

    console.log(`Total leaves in DB: ${allLeaves.length}`);

    const todayLeaves = allLeaves.filter(leave => {
      // Filter out cancelled leaves
      if (leave.status === 'Cancelled') {
        console.log(`SKIPPED (Cancelled) → ${leave.employeeId} ${leave.name}`);
        return false;
      }

      // Determine the effective start / end dates
      let startDate, endDate;

      // ✨ FIXED: Handle fullDay object properly for all genres
      if (leave.fullDay && leave.fullDay.from) {
        startDate = new Date(leave.fullDay.from);
        // For multiple days, use fullDay.to; for single day, use fullDay.from
        endDate = leave.fullDay.to ? new Date(leave.fullDay.to) : new Date(leave.fullDay.from);
      }
      // Fallback to old schema (from/to at root level)
      else if (leave.from) {
        startDate = new Date(leave.from);
        endDate = leave.to ? new Date(leave.to) : startDate;
      } else {
        console.log(`SKIPPED (No dates) → ${leave.employeeId} ${leave.name}`);
        return false;
      }

      // Normalize to UTC midnight
      startDate.setUTCHours(0, 0, 0, 0);
      endDate.setUTCHours(0, 0, 0, 0);

      // Check if today falls within the leave period
      const inside = startDate <= today && today <= endDate;
      
      if (inside) {
        console.log(
          `✅ MATCH → ${leave.employeeId} ${leave.name} ` +
          `genre:${leave.genre} status:${leave.status} ` +
          `hrEntry:${leave.hrEntry || false} ` +
          `range:${startDate.toISOString().split('T')[0]} → ${endDate.toISOString().split('T')[0]}`
        );
      } else {
        console.log(
          `SKIPPED (Date mismatch) → ${leave.employeeId} ${leave.name} ` +
          `range:${startDate.toISOString().split('T')[0]} → ${endDate.toISOString().split('T')[0]} ` +
          `(today: ${today.toISOString().split('T')[0]})`
        );
      }
      
      return inside;
    });

    console.log(`Filtered todayLeaves: ${todayLeaves.length}`);

  const formattedLeaves = todayLeaves.map(leave => {
  // ✨ Extract duration and session info properly
  const fromDuration = leave.fullDay?.fromDuration || leave.fromDuration || '';
  const fromSession = leave.fullDay?.fromSession || leave.fromSession || '';
  const toDuration = leave.fullDay?.toDuration || leave.toDuration || '';
  const toSession = leave.fullDay?.toSession || leave.toSession || '';
  
  console.log(`📋 Mapping leave for ${leave.employeeId} ${leave.name}:`, {
    genre: leave.genre,
    fromDuration,
    fromSession,
    fullDayObj: leave.fullDay
  });

  return {
    _id: leave._id,
    employeeId: leave.employeeId,
    name: leave.name || leave.employee?.name || 'N/A',
    designation: leave.designation || leave.employee?.designation || 'N/A',
    department: leave.department?.name || 'N/A',
    genre: leave.genre,
    leaveType: leave.leaveType,
    from: leave.fullDay?.from || leave.from,
    to: leave.fullDay?.to || leave.to,
    fromSession: fromSession, // ✨ Extracted value
    toSession: toSession, // ✨ Extracted value
    fromDuration: fromDuration, // ✨ Extracted value
    toDuration: toDuration, // ✨ Extracted value
    reason: leave.reason,
    status: leave.status,
    hrEntry: leave.hrEntry || false,
    approvalChain: leave.approvalChain || [],
    createdAt: leave.createdAt,
  };
});

console.log(`📤 Sending ${formattedLeaves.length} formatted leaves`);
    res.setHeader('Content-Type', 'application/json');
    res.json(formattedLeaves);
  } catch (err) {
    console.error('Error in /leaves/today:', err);
    res.status(500).json({ message: 'Error fetching leave data', error: err.message });
  }
});

// GET TODAY'S ODs
router.get('/ods/today', async (req, res) => {
  console.log('✅ /ods/today route HIT!');
  
  try {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const allODs = await OD.find()
      .populate('employee', 'name designation')
      .populate('department', 'name')
      .lean();

    console.log(`Found ${allODs.length} total ODs in database`);

    const todayODs = allODs.filter(od => {
      if (!od.dateOut || !od.dateIn) return false;

      const dateOut = new Date(od.dateOut);
      const dateIn = new Date(od.dateIn);

      if (isNaN(dateOut.getTime()) || isNaN(dateIn.getTime())) return false;

      dateOut.setUTCHours(0, 0, 0, 0);
      dateIn.setUTCHours(0, 0, 0, 0);

      return isSameDate(dateOut, today) || 
             isSameDate(dateIn, today) ||
             isDateInRange(today, dateOut, dateIn);
    });

    console.log(`Filtered to ${todayODs.length} ODs for today`);

    const formattedODs = todayODs.map(od => ({
      _id: od._id,
      employeeId: od.employeeId,
      name: od.name || od.employee?.name || 'N/A',
      designation: od.designation || od.employee?.designation || 'N/A',
      department: od.department?.name || 'N/A',
      dateOut: od.dateOut,
      timeOut: od.timeOut,
      dateIn: od.dateIn,
      timeIn: od.timeIn,
      purpose: od.purpose || 'N/A',
      placeUnitVisit: od.placeUnitVisit || 'N/A',
      odType: od.odType,
      subtype: od.subtype,
      numberOfDays: od.numberOfDays || 1,
      estimatedTime: od.estimatedTime,
      status: od.status,
      createdAt: od.createdAt
    }));

    console.log('✅ Sending ODs JSON response');
    res.setHeader('Content-Type', 'application/json');
    res.json(formattedODs);
    
  } catch (error) {
    console.error('❌ Error in /ods/today:', error);
    res.status(500).json({ 
      message: 'Error fetching OD data', 
      error: error.message 
    });
  }
});

console.log('🟢 dailyattendancedashboard.js routes REGISTERED');

export default router;