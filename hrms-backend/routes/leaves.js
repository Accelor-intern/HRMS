import express from "express";
import mongoose from "mongoose" ;
import Leave from "../models/Leave.js";
import Employee from "../models/Employee.js";
import Notification from "../models/Notification.js";
import Audit from "../models/Audit.js";
import auth from "../middleware/auth.js";
import role from "../middleware/role.js";
import Department from "../models/Department.js";
import { upload, uploadToGridFS, gfsReady } from "../middleware/fileupload.js";
import { getGfs } from "../utils/gridfs.js";
import generateNextCompositeLeaveId from "../utils/generateCompositeLeaveId.js";
import { sendPushNotification } from "../utils/fcmHelper.js";
import CompensatoryClaim from "../models/CompensatoryClaim.js";

const router = express.Router();
const FIXED_HOLIDAYS = [
  new Date(2026, 0, 26),  // Republic Day (Jan 26)
  new Date(2026, 2, 4),   // Holi (Mar 4) - month is 0-indexed
  new Date(2026, 7, 15),  // Independence Day (Aug 15)
  new Date(2026, 9, 2),   // Gandhi Jayanti (Oct 2)
  new Date(2026, 10, 7),  // Diwali (Nov 7 - Saturday)
  new Date(2026, 10, 9),  // Vishwakarma Jayanti (Nov 9 - Monday)
  new Date(2026, 10, 24), // Guru Nanak Jayanti (Nov 24)
];
const RH_DATES = [
  new Date("2026-02-16T00:00:00Z"), // Maha Shivratri
  new Date("2026-03-21T00:00:00Z"), // Id-ul-Fitr
  new Date("2026-08-28T00:00:00Z"), // Rakshabandhan
  new Date("2026-09-04T00:00:00Z"), // Janmashtami
  new Date("2026-10-29T00:00:00Z"), // Karva Chauth
  new Date("2026-12-25T00:00:00Z"), // Christmas
];
const FIXED_HOLIDAYS_STR = [
  "2026-01-26", // Republic Day
  "2026-03-04", // Holi
  "2026-08-15", // Independence Day
  "2026-10-02", // Gandhi Jayanti
  "2026-11-07", // Diwali (Saturday)
  "2026-11-09", // Vishwakarma Jayanti (Monday)
  "2026-11-24", // Guru Nanak Jayanti
];

const RH_DATES_STR = [
  "2026-02-16", // Maha Shivratri
  "2026-03-21", // Id-ul-Fitr
  "2026-08-28", // Rakshabandhan
  "2026-09-04", // Janmashtami
  "2026-10-29", // Karva Chauth
  "2026-12-25", // Christmas
];

const FORBIDDEN_DIWALI_WEEKEND_EXTENSION = ["2026-11-06", "2026-11-10"];

const isHoliday = (date) => {
  const dateStr = date.toISOString().split("T")[0];
  return date.getUTCDay() === 0 || FIXED_HOLIDAYS_STR.includes(dateStr);
};
const isValidRHDate = (dateStr) => {
  return RH_DATES_STR.includes(dateStr);
};

// Make sure you have this helper function defined at the top of your file (after the other helpers):
const hasDailyConflict = (duration1, session1, duration2, session2) => {
  // If either is full day, there's always a conflict
  if (duration1 === "full" || duration2 === "full") {
    return true;
  }
  
  // Map sessions to time slots for comparison
  const getTimeSlot = (duration, session) => {
    if (duration === "half") {
      return session === "forenoon" ? "morning" : "afternoon";
    } else if (duration === "short") {
      return session === "morning" ? "morning" : "evening";
    }
    return "full"; // Default case
  };
  
  const slot1 = getTimeSlot(duration1, session1);
  const slot2 = getTimeSlot(duration2, session2);
  
  // Conflict only if SAME time slot
  return slot1 === slot2;
};

// This should be your hasSessionOverlap function
const hasSessionOverlap = (leave1Start, leave1End, leave1FromDuration, leave1FromSession, leave1ToDuration, leave1ToSession,
                           leave2Start, leave2End, leave2FromDuration, leave2FromSession, leave2ToDuration, leave2ToSession) => {
  
  // Normalize dates to midnight for comparison
  const normalizeDate = (date) => {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  
  const l1Start = normalizeDate(leave1Start);
  const l1End = normalizeDate(leave1End || leave1Start); // Handle single day
  const l2Start = normalizeDate(leave2Start);
  const l2End = normalizeDate(leave2End || leave2Start); // Handle single day
  
  // Check if dates overlap
  const datesOverlap = l1Start <= l2End && l2Start <= l1End;
  if (!datesOverlap) return false;
  
  // For multi-day leaves, check each overlapping day individually
  if (l1Start !== l1End || l2Start !== l2End) {
    let currentDay = Math.max(l1Start, l2Start);
    const lastDay = Math.min(l1End, l2End);
    
    while (currentDay <= lastDay) {
      // Determine duration and session for leave 1 on this day
      let dur1, sess1;
      if (currentDay === l1Start) {
        dur1 = leave1FromDuration;
        sess1 = leave1FromSession;
      } else if (currentDay === l1End && l1Start !== l1End) {
        dur1 = leave1ToDuration;
        sess1 = leave1ToSession;
      } else {
        // Middle day of multi-day leave - full day by default
        dur1 = "full";
        sess1 = "";
      }
      
      // Determine duration and session for leave 2 on this day
      let dur2, sess2;
      if (currentDay === l2Start) {
        dur2 = leave2FromDuration;
        sess2 = leave2FromSession;
      } else if (currentDay === l2End && l2Start !== l2End) {
        dur2 = leave2ToDuration;
        sess2 = leave2ToSession;
      } else {
        // Middle day of multi-day leave - full day by default
        dur2 = "full";
        sess2 = "";
      }
      
      // Check for conflict on this specific day
      if (hasDailyConflict(dur1, sess1, dur2, sess2)) {
        return true;
      }
      
      currentDay += 24 * 60 * 60 * 1000; // Move to next day
    }
    
    return false;
  }
  
  // Single day overlap - check sessions directly
  return hasDailyConflict(leave1FromDuration, leave1FromSession, leave2FromDuration, leave2FromSession);
};


router.post(
  "/",
  auth,
  role(["Employee", "HOD", "Admin"]),
  upload.any(),
  async (req, res) => {
    try {
    const user = await Employee.findById(req.user.id)
  .populate("approvalChain.approver");
      if (!user) return res.status(404).json({ message: "Employee not found" });
      if (!user.designation) return res.status(400).json({ message: "Employee designation is required" });
      if (!user.department) return res.status(400).json({ message: "Employee department is required" });

      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const sevenDaysAgo = new Date(today);
      sevenDaysAgo.setDate(today.getDate() - 7);
      const sevenDaysFuture = new Date(today);
      sevenDaysFuture.setDate(today.getDate() + 7);

      if (!req.body.leaveData) {
        return res.status(400).json({ message: "Missing leaveData" });
      }
      let leaveData;
      try {
        leaveData = JSON.parse(req.body.leaveData);
      } catch (parseErr) {
        console.error("JSON parse error:", parseErr);
        return res.status(400).json({ message: "Invalid leaveData format" });
      }
      const leaveSegments = leaveData.segments || [];
      const reason = leaveData.reason;
      const chargeGivenTo = leaveData.chargeGivenTo;
      const emergencyContact = leaveData.emergencyContact;
      const genre = leaveData.genre;

      if (!leaveSegments.length) {
        return res.status(400).json({ message: "No leave segments provided" });
      }
      if (!reason) return res.status(400).json({ message: "Reason is required" });
      if (!chargeGivenTo) return res.status(400).json({ message: "Charge Given To is required" });
      if (!emergencyContact) return res.status(400).json({ message: "Emergency Contact is required" });
      if (!genre) return res.status(400).json({ message: "Genre is required" });

      (req.files || []).forEach((file) => {
        const match = file.fieldname.match(/medicalCertificate\[(\d+)\]/);
        if (match) {
          const index = parseInt(match[1]);
          if (leaveSegments[index]) {
            leaveSegments[index].medicalCertificate = file;
          }
        }
      });

      let compositeLeaveId = leaveSegments.length > 1 ? await generateNextCompositeLeaveId() : null;
      if (leaveSegments.length > 1 && !compositeLeaveId) {
        return res.status(500).json({ message: "Failed to generate composite leave ID" });
      }

      const istOffsetMs = 5.5 * 60 * 60 * 1000;
      const nowIst = new Date(Date.now() + istOffsetMs);
      const todayStr = nowIst.toISOString().split('T')[0];
      const errors = [];
      const savedLeaves = [];
      let totalWorkingDays = 0;

     const RH_DATES = [
  new Date("2026-02-16T00:00:00Z"), // Maha Shivratri
  new Date("2026-03-21T00:00:00Z"), // Id-ul-Fitr
  new Date("2026-08-28T00:00:00Z"), // Rakshabandhan
  new Date("2026-09-04T00:00:00Z"), // Janmashtami
  new Date("2026-10-29T00:00:00Z"), // Karva Chauth
  new Date("2026-12-25T00:00:00Z"), // Christmas
];

      for (const [index, segment] of leaveSegments.entries()) {
        try {
          segment.isEmergency = !!segment.isEmergency;
          if (!segment.leaveType) segment.leaveType = "Leave Without Pay(LWP)";
          if (!segment.fullDay.from) throw new Error("From date is required");
          if (!/^\d{4}-\d{2}-\d{2}$/.test(segment.fullDay.from)) {
            throw new Error("Invalid from date format");
          }
       const leaveStart = new Date(segment.fullDay.from + "T00:00:00.000Z");
          if (isNaN(leaveStart.getTime())) throw new Error("Invalid from date");
          const fromDuration = segment.fullDay.fromDuration || "full";
          const fromSession = segment.fullDay.fromSession || "";
          if (!["full", "half", "short"].includes(fromDuration)) {
            throw new Error("Invalid fromDuration");
          }
          if ((fromDuration === "half" || fromDuration === "short") && !["forenoon", "afternoon", "morning", "evening"].includes(fromSession)) {
            throw new Error("Invalid fromSession");
          }
          if ((fromDuration === "half" || fromDuration === "short") && !fromSession) {
            throw new Error("fromSession is required for half/short-day");
          }

          let leaveEnd = new Date(leaveStart);
          let toDuration = segment.fullDay.toDuration || "full";
          let toSession = segment.fullDay.toSession || "";
          let segmentDays = 0;
          let workingDays = 0;
          let totalDays = 0;

if (segment.fullDay.to) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(segment.fullDay.to)) {
    throw new Error("Invalid to date format");
  }
  leaveEnd = new Date(segment.fullDay.to + "T00:00:00.000Z");
  if (isNaN(leaveEnd.getTime())) throw new Error("Invalid to date");

  // Single day check
  if (leaveStart.getTime() === leaveEnd.getTime()) {
    totalDays = 1;
    if (!isHoliday(leaveStart) || ["Medical", "Restricted Holidays"].includes(segment.leaveType)) {
      segmentDays = fromDuration === "full" ? 1 : fromDuration === "half" ? 0.5 : 0.25;
      workingDays = segmentDays;
    }
  } else {
    // ===== NEW CODE STARTS HERE =====
    // Validate toDuration and toSession
    if (!["full", "half", "short"].includes(toDuration)) {
      throw new Error("Invalid toDuration");
    }
    if ((toDuration === "half" || toDuration === "short") && !["forenoon", "afternoon", "morning", "evening"].includes(toSession)) {
      throw new Error("Invalid toSession");
    }
    if ((toDuration === "half" || toDuration === "short") && !toSession) {
      throw new Error("toSession is required for half/short-day toDuration");
    }

    // Normalize dates
    leaveStart.setUTCHours(0, 0, 0, 0);
leaveEnd.setUTCHours(0, 0, 0, 0);
let current = new Date(leaveStart);
while (current <= leaveEnd) {
  const currentDateStr = current.toISOString().split("T")[0];
      totalDays += 1;
      
      const isWorkingDay = !isHoliday(current);
      const allowNonWorkingDay = ["Medical", "Restricted Holidays"].includes(segment.leaveType);
      
      if (isWorkingDay || allowNonWorkingDay) {
        const currentTime = current.getTime();
        const startTime = leaveStart.getTime();
        const endTime = leaveEnd.getTime();
        
        const isFirstDay = currentTime === startTime;
        const isLastDay = currentTime === endTime;
        
        if (isFirstDay) {
          // First day - use fromDuration
          if (isWorkingDay) {
            workingDays += fromDuration === "full" ? 1 : fromDuration === "half" ? 0.5 : 0.25;
          }
        } else if (isLastDay) {
          // Last day - use toDuration
          if (isWorkingDay) {
            workingDays += toDuration === "full" ? 1 : toDuration === "half" ? 0.5 : 0.25;
          }
        } else {
          // Middle days - always full
          if (isWorkingDay) {
            workingDays += 1;
          }
        }
      }
      current.setDate(current.getDate() + 1);
    }
    segmentDays = workingDays;
    // ===== NEW CODE ENDS HERE =====
  }
} else {
  // Single day without 'to' date
  totalDays = 1;
  if (!isHoliday(leaveStart) || ["Medical", "Restricted Holidays"].includes(segment.leaveType)) {
    segmentDays = fromDuration === "full" ? 1 : fromDuration === "half" ? 0.5 : 0.25;
    workingDays = segmentDays;
  }
}

          totalWorkingDays += segmentDays;

          if (segment.fullDay.to && leaveStart > leaveEnd) {
            throw new Error("Leave start date cannot be after end date");
          }

         // ============================================
// EMERGENCY VS NON-EMERGENCY DATE VALIDATION
// ============================================
if (segment.isEmergency || segment.leaveType === "Emergency") {
  // Emergency leave: must be for today's date only
  const fromDateStr = segment.fullDay.from;
  const todayStr = nowIst.toISOString().split('T')[0];
  
  if (fromDateStr !== todayStr) {
    throw new Error("Emergency leave can only be applied for today's date.");
  }
  
  // Check if emergency leave toggle is enabled by HOD
  const employeeForEmergency = await Employee.findById(user._id);
  if (!employeeForEmergency.canApplyEmergencyLeave) {
    throw new Error("Emergency leave not enabled. Please contact your HOD.");
  }
} else {
  // For non-emergency leaves, past dates not allowed
  if (leaveStart < today) {
    throw new Error("From date must be today or in the future for non-emergency leave");
  }
}

          if (segmentDays === 0 && !["Medical", "Restricted Holidays"].includes(segment.leaveType)) {
            throw new Error("Cannot apply leave on non-working days (Sundays or Yearly Holidays), Refer for YH List below.");
          }

if (segment.leaveType === "Medical") {
  if (totalDays > 7) {
    throw new Error("Medical leave cannot exceed 7 days, including Sundays");
  }
  if (!segment.fullDay.to) throw new Error("To date required for Medical leave");
  if (leaveSegments.some((s, i) => i !== index && s.leaveType !== "Medical")) {
    throw new Error("Medical leave cannot be combined with other leave types");
  }
  if (leaveStart < sevenDaysAgo || leaveStart > sevenDaysFuture) {
    throw new Error("Medical leave must be within ±7 days from today");
  }
} else {
  // Calculate actual calendar days span (including weekends/holidays)

  

  const calendarDaysSpan = segment.fullDay.to ? 
    Math.ceil((leaveEnd.getTime() - leaveStart.getTime()) / (24 * 60 * 60 * 1000)) + 1 : 1;
  
  // Check if this is a valid 4-day scenario
  // Valid 4-day scenario: First day ends in afternoon/evening AND Last day starts in forenoon/morning
  const isValidFourDayScenario = calendarDaysSpan === 4 && 
    ((fromDuration === "half" && fromSession === "afternoon") || 
     (fromDuration === "short" && fromSession === "evening")) &&
    segment.fullDay.to && // Must have to date
    ((toDuration === "half" && toSession === "forenoon") || 
     (toDuration === "short" && toSession === "morning"));
  
  // Validate days limit
  if (calendarDaysSpan > 4) {
    throw new Error("Maximum 4 consecutive calendar days allowed, including Sundays and holidays");
  }
  
  // Only throw error if it's more than 3 days AND not a valid 4-day scenario
  if (calendarDaysSpan > 3 && !isValidFourDayScenario) {
    throw new Error("Maximum 3 consecutive calendar days allowed, unless: (1) First day is half-afternoon or short-evening, (2) Last day is half-forenoon or short-morning");
  }
  
  // Still enforce maximum 3 working days (actual leave deduction)
  if (workingDays > 3) {
    throw new Error("Maximum 3 working days allowed for leave deduction");
  }
  
if (calendarDaysSpan === 3 && !isValidFourDayScenario && !isHoliday(leaveStart) && !isHoliday(leaveEnd)) {
  const startDay = leaveStart.getUTCDay();
  const expectedThirdDay = new Date(leaveStart.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
  const actualToDay = leaveEnd.toISOString().split("T")[0];
  if (
    (startDay === 1 && actualToDay === expectedThirdDay) ||
    (startDay === 4 && actualToDay === expectedThirdDay)
  ) {
    throw new Error("Cannot take Monday-Tuesday-Wednesday or Thursday-Friday-Saturday in a stretch");
  }
}

// IMMEDIATELY AFTER THE ABOVE CODE, ADD THIS NEW BLOCK:

// ============================================
// NEW: DIWALI WEEKEND RESTRICTION CHECK
// ============================================
const forbiddenDatesInRange = [];
let currentCheck = new Date(leaveStart);
while (currentCheck <= leaveEnd) {
  const dateStr = currentCheck.toISOString().split("T")[0];
  if (FORBIDDEN_DIWALI_WEEKEND_EXTENSION.includes(dateStr)) {
    forbiddenDatesInRange.push(dateStr);
  }
  currentCheck.setDate(currentCheck.getDate() + 1);
}

if (forbiddenDatesInRange.length > 0) {
  throw new Error(
    `❌ FORBIDDEN: Cannot take leave on ${forbiddenDatesInRange.join(", ")}. ` +
    `Diwali weekend (7-9 Nov) is already a 3-day break (Sat-Sun-Mon). ` +
    `Taking Friday (6th) or Tuesday (10th) would create a 5-day extended weekend, which is not allowed.`
  );
}

  
  // Add this debug logging before the calendarDaysSpan validation
console.log("Leave Validation Debug:", {
  fromDate: leaveStart.toISOString().split("T")[0],
  toDate: segment.fullDay.to ? leaveEnd.toISOString().split("T")[0] : null,
  calendarDaysSpan: calendarDaysSpan,
  fromDuration: fromDuration,
  fromSession: fromSession,
  toDuration: toDuration,
  toSession: toSession,
  isValidFourDayScenario: isValidFourDayScenario,
  workingDays: workingDays
});

}

// Find this block and REPLACE it:
if (segment.leaveType === "Restricted Holidays") {
  const restrictedHolidayDate = segment.restrictedHoliday;
  
  console.log("🔍 RH Validation:", {
    restrictedHolidayDate: restrictedHolidayDate,
    fromDate: segment.fullDay.from,
    leaveType: segment.leaveType
  });
  
  // Check if restrictedHoliday field is provided
  if (!restrictedHolidayDate) {
    throw new Error("Restricted Holiday date must be selected from the dropdown");
  }
  
  // Check if date is a valid RH
  if (!isValidRHDate(restrictedHolidayDate)) {
    throw new Error(`Selected date "${restrictedHolidayDate}" is not a valid restricted holiday. Valid dates: ${RH_DATES_STR.join(", ")}`);
  }
  
  // Check 3-month planning window
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const threeMonthsFromToday = new Date(today);
  threeMonthsFromToday.setMonth(today.getMonth() + 3);
  
  const rhDate = new Date(restrictedHolidayDate + "T00:00:00.000Z");
  
  if (rhDate <= today) {
    throw new Error("Restricted Holiday must be a future date");
  }
  
  if (rhDate > threeMonthsFromToday) {
    throw new Error("Restricted Holiday can only be planned up to 3 months in advance");
  }
  
  // Ensure from date matches the selected RH
  if (segment.fullDay.from !== restrictedHolidayDate) {
    throw new Error(`From date (${segment.fullDay.from}) must match the selected Restricted Holiday (${restrictedHolidayDate})`);
  }
  
  // Ensure it's a single day
  if (segment.fullDay.to && segment.fullDay.to !== segment.fullDay.from) {
    throw new Error("Restricted Holidays must be for a single day only");
  }
  
  console.log("✅ RH Validation PASSED");
}

// Check for overlapping leaves - MODIFIED to exclude rejected AND cancelled leaves
const overlappingLeaves = await Leave.find({
  employee: user._id,
  status: { $nin: ["Rejected", "Cancelled"] }, // Exclude both rejected and cancelled
  $and: [{
    $or: [
      { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } },
      { "fullDay.to": { $lte: leaveEnd, $gte: leaveStart } },
      { $and: [{ "fullDay.from": { $lte: leaveStart } }, { "fullDay.to": { $gte: leaveEnd } }] },
      { $and: [{ "fullDay.to": null }, { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } }] },
    ]
  }]
});
          if (overlappingLeaves.length > 0) {
            throw new Error(`Leave already applied for overlapping dates: ${overlappingLeaves.map((l) => l.fullDay.from.toISOString().split("T")[0]).join(", ")}`);
          }

 // Check if user is currently assigned as Charge Given To (excluding cancelled and rejected leaves)
const overlappingChargeAssignments = await Leave.find({
  chargeGivenTo: user._id,
  status: { $nin: ["Rejected", "Cancelled"] }, // FIXED: Exclude both Rejected AND Cancelled
  $or: [
    { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } },
    { "fullDay.to": { $lte: leaveEnd, $gte: leaveStart } },
    { $and: [{ "fullDay.from": { $lte: leaveStart } }, { "fullDay.to": { $gte: leaveEnd } }] },
    { $and: [{ "fullDay.to": null }, { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } }] },
  ],
});

// Check for session-level conflicts with charge assignments (respecting cancelled leaves)
const hasChargeConflict = overlappingChargeAssignments.some(existingLeave => {
  return hasSessionOverlap(
    leaveStart, leaveEnd, fromDuration, fromSession, toDuration, toSession,
    existingLeave.fullDay.from, existingLeave.fullDay.to || existingLeave.fullDay.from,
    existingLeave.fullDay.fromDuration, existingLeave.fullDay.fromSession,
    existingLeave.fullDay.toDuration, existingLeave.fullDay.toSession
  );
});

if (!segment.isEmergency && hasChargeConflict) {
  throw new Error("Cannot apply non-Emergency leave while assigned as Charge Given To for overlapping sessions");
}
          const chargeGivenToEmployee = await Employee.findById(chargeGivenTo);
          if (!chargeGivenToEmployee) {
            throw new Error("Charge Given To employee not found");
          }

// In the POST / route, find this section and replace it:
// Check if charge person is already assigned - SESSION-AWARE
const overlappingChargeLeaves = await Leave.find({
  chargeGivenTo: chargeGivenTo,
  status: { $nin: ["Rejected", "Cancelled"] }, // This is correct - exclude cancelled leaves
  $or: [
    { "fullDay.from": { $gte: leaveStart, $lte: leaveEnd } },
    { "fullDay.to": { $gte: leaveStart, $lte: leaveEnd } },
    { $and: [{ "fullDay.from": { $lte: leaveStart } }, { "fullDay.to": { $gte: leaveEnd } }] },
    { $and: [{ "fullDay.to": null }, { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } }] },
  ],
});

// Filter based on session overlap
const hasConflict = overlappingChargeLeaves.some(existingLeave => {
  return hasSessionOverlap(
    leaveStart, leaveEnd, fromDuration, fromSession, toDuration, toSession,
    existingLeave.fullDay.from, existingLeave.fullDay.to || existingLeave.fullDay.from,
    existingLeave.fullDay.fromDuration, existingLeave.fullDay.fromSession,
    existingLeave.fullDay.toDuration, existingLeave.fullDay.toSession
  );
});

if (hasConflict) {
  throw new Error(`Charge Given To is already assigned to another leave during the same time period`);
}

// Also update the charge person's own leave conflict check:
const chargePersonLeaves = await Leave.find({
  employee: chargeGivenTo,
  status: { $nin: ["Rejected", "Cancelled"] }, // Exclude cancelled leaves
  $or: [
    { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } },
    { "fullDay.to": { $lte: leaveEnd, $gte: leaveStart } },
    { $and: [{ "fullDay.from": { $lte: leaveStart } }, { "fullDay.to": { $gte: leaveEnd } }] },
    { $and: [{ "fullDay.to": null }, { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } }] },
  ],
});

// Filter based on session overlap using our improved function
const chargePersonHasConflict = chargePersonLeaves.some(existingLeave => {
  return hasSessionOverlap(
    leaveStart, leaveEnd, fromDuration, fromSession, toDuration, toSession,
    existingLeave.fullDay.from, existingLeave.fullDay.to || existingLeave.fullDay.from,
    existingLeave.fullDay.fromDuration, existingLeave.fullDay.fromSession,
    existingLeave.fullDay.toDuration, existingLeave.fullDay.toSession
  );
});

if (chargePersonHasConflict) {
  throw new Error("Charge Given To is on leave during the same time period");
}  

          const approvalChain = user.approvalChain.map((chainItem) => ({
            approver: chainItem.approver,
            status: "Pending",
            remarks: "N/A",
          }));

          if (approvalChain.length === 0) {
            throw new Error("No approval chain defined for employee");
          }

       // **NEW: Calculate CL/LWP breakdown**
const employee = await Employee.findById(user._id)
  .select('paidLeaves medicalLeaves restrictedHolidays compensatoryLeaves compensatoryAvailable');
  

const breakdown = {
  clDays: 0,
  lwpDays: 0,
  totalDays: segmentDays
};

         if (segment.leaveType === "Casual or LWP" || segment.leaveType === "Emergency") {
  const availableCL = employee.paidLeaves || 0;
  if (availableCL >= segmentDays) {
    breakdown.clDays = segmentDays;
    breakdown.lwpDays = 0;
  } else {
    breakdown.clDays = availableCL;
    breakdown.lwpDays = segmentDays - availableCL;
  }
}

          const newLeave = new Leave({
            employeeId: user.employeeId,
            employee: user._id,
            name: user.name,
            designation: user.designation,
            department: user.department,
            genre,
            leaveType: segment.leaveType,
          // REPLACE WITH:
fullDay: {
  from: new Date(segment.fullDay.from + "T00:00:00.000Z"),
  to: segment.fullDay.to ? new Date(segment.fullDay.to + "T00:00:00.000Z") : undefined,
  fromDuration,
  fromSession,
  toDuration: segment.fullDay.to ? toDuration : undefined,
  toSession: segment.fullDay.to ? toSession : undefined,
},
            reason,
            chargeGivenTo,
            emergencyContact,
            isEmergency: segment.isEmergency,
            compensatoryEntryId: segment.compensatoryEntryId || null,
            projectDetails: segment.projectDetails || "",
            restrictedHoliday: segment.restrictedHoliday || "",
            compositeLeaveId,
            approvalChain,
            leaveBalanceBreakdown: breakdown,  // **NEW FIELD**
            statusHistory: [],  // **NEW FIELD**
            originalPaidLeaves: user.paidLeaves,
            originalMedicalLeaves: user.medicalLeaves,
            originalRestrictedHolidays: user.restrictedHolidays,
            originalCompensatoryLeaves: user.compensatoryLeaves,
          });

          if (segment.medicalCertificate) {
            const fileId = await uploadToGridFS(segment.medicalCertificate);
            newLeave.medicalCertificate = fileId;
          }

          let daysToDeduct = segmentDays;

 // For multiple segments, still enforce max 3 working days total
if (genre === "multiple" && totalWorkingDays > 3) {
  throw new Error("Total working days across all segments cannot exceed 3");
}

// FIXED: Allow multiple-day leaves with total >= 0.5 days (instead of 1)
// This allows combinations like 0.25+0.25, 0.5+0.25, etc. across different dates
if (genre === "multiple") {
  if (totalWorkingDays < 0.5) {
    throw new Error("Multiple day leaves require at least 0.5 working days total");
  }
  
  // Ensure leaves span at least 2 different calendar dates
  const uniqueDates = new Set(
    leaveSegments.map(seg => seg.fullDay.from).concat(
      leaveSegments.filter(seg => seg.fullDay.to).map(seg => seg.fullDay.to)
    )
  );
  
  if (uniqueDates.size < 2) {
    throw new Error("Multiple day leaves must span at least 2 different dates");
  }
}

       // Find this line in your code:
// switch (segment.leaveType) {

// REPLACE the ENTIRE switch block with this:

// ========================================
// DEBUG: Log segment details before processing
// ========================================
console.log("🔍 Processing Leave Segment:", {
  leaveType: segment.leaveType,
  restrictedHoliday: segment.restrictedHoliday,
  from: segment.fullDay?.from,
  to: segment.fullDay?.to,
  daysToDeduct: daysToDeduct,
  segmentDays: segmentDays
});

// Fetch employee ONCE before switch (ensures fresh data)
const employeeForDeduction = await Employee.findById(user._id);
if (!employeeForDeduction) {
  throw new Error("Employee not found for balance deduction");
}

console.log("📊 Current Balances BEFORE deduction:", {
  paidLeaves: employeeForDeduction.paidLeaves,
  restrictedHolidays: employeeForDeduction.restrictedHolidays,
  medicalLeaves: employeeForDeduction.medicalLeaves,
  compensatoryLeaves: employeeForDeduction.compensatoryLeaves,
  unpaidLeavesTaken: employeeForDeduction.unpaidLeavesTaken
});

switch (segment.leaveType) {
  case "Casual or LWP":
  case "Emergency":
    if (employeeForDeduction.paidLeaves >= daysToDeduct) {
      employeeForDeduction.paidLeaves = Math.max(0, employeeForDeduction.paidLeaves - daysToDeduct);
      breakdown.clDays = daysToDeduct;
      breakdown.lwpDays = 0;
      console.log(`✅ CL Deducted: ${daysToDeduct} days`);
    } else {
      const remainingPaid = employeeForDeduction.paidLeaves || 0;
      employeeForDeduction.paidLeaves = 0;
      const unpaidDays = daysToDeduct - remainingPaid;
      employeeForDeduction.unpaidLeavesTaken = (employeeForDeduction.unpaidLeavesTaken || 0) + unpaidDays;
      breakdown.clDays = remainingPaid;
      breakdown.lwpDays = unpaidDays;
      console.log(`✅ CL Deducted: ${remainingPaid} days, LWP: ${unpaidDays} days`);
    }
    await employeeForDeduction.save();
    break;

  case "Compensatory":
    if (segment.compensatoryEntryId) {
      const entry = employeeForDeduction.compensatoryAvailable.id(segment.compensatoryEntryId);
      
      if (!entry) {
        throw new Error("Compensatory entry not found");
      }
      
      if (entry.status !== "Used") {
        throw new Error("This compensatory entry is not yet approved by HR");
      }
      
      // Validate hours vs leave duration
      if (daysToDeduct === 0.5 && entry.hours < 5) {
        throw new Error("Minimum 5 hours required for half day compensatory leave");
      }
      if (daysToDeduct === 1 && entry.hours < 8) {
        throw new Error("Minimum 8 hours required for full day compensatory leave");
      }
      
      // Store usage details in the leave record
      newLeave.compensatoryUsed = {
        hours: entry.hours,
        originalDate: entry.date,
        usedForLeaveDate: leaveStart
      };
      
      // Remove the entry from compensatoryAvailable
      employeeForDeduction.compensatoryAvailable.pull(entry._id);
      
      // Decrement compensatoryLeaves balance
      employeeForDeduction.compensatoryLeaves = Math.max(0, (employeeForDeduction.compensatoryLeaves || 0) - entry.hours);
      
      await employeeForDeduction.save();
      
      console.log(`✅ Compensatory leave applied: ${entry.hours}h entry removed, Balance: ${employeeForDeduction.compensatoryLeaves}`);
    } else {
      throw new Error("Compensatory entry ID required");
    }
    break;

  case "Medical":
    if (employeeForDeduction.medicalLeaves >= daysToDeduct) {
      employeeForDeduction.medicalLeaves = Math.max(0, employeeForDeduction.medicalLeaves - daysToDeduct);
      await employeeForDeduction.save();
      console.log(`✅ Medical leave deducted: ${daysToDeduct} days, New Balance: ${employeeForDeduction.medicalLeaves}`);
    } else {
      throw new Error("Insufficient medical leave balance");
    }
    break;

  case "Restricted Holidays":
    console.log("🎯 Processing RESTRICTED HOLIDAY leave");
    console.log("   - restrictedHoliday field:", segment.restrictedHoliday);
    console.log("   - Current RH Balance:", employeeForDeduction.restrictedHolidays);
    
    // Validate that restrictedHoliday is set
    if (!segment.restrictedHoliday) {
      throw new Error("Restricted Holiday date not specified");
    }
    
    // Validate against allowed RH dates
    if (!isValidRHDate(segment.restrictedHoliday)) {
      throw new Error(`Invalid Restricted Holiday date: ${segment.restrictedHoliday}. Valid dates are: ${RH_DATES_STR.join(", ")}`);
    }
    
    if (employeeForDeduction.restrictedHolidays > 0) {
      employeeForDeduction.restrictedHolidays = Math.max(0, employeeForDeduction.restrictedHolidays - 1);
      await employeeForDeduction.save();
      console.log(`✅ RH Deducted: 1 day, New RH Balance: ${employeeForDeduction.restrictedHolidays}`);
    } else {
      console.log("⚠️ No RH balance available, converting to LWP");
      employeeForDeduction.unpaidLeavesTaken = (employeeForDeduction.unpaidLeavesTaken || 0) + daysToDeduct;
      await employeeForDeduction.save();
      breakdown.lwpDays = daysToDeduct;
      console.log(`⚠️ LWP Deducted (no RH balance): ${daysToDeduct} days`);
    }
    break;

  case "Maternity":
    // Record maternity claim if method exists
    if (typeof employeeForDeduction.recordMaternityClaim === 'function') {
      await employeeForDeduction.recordMaternityClaim();
    }
    break;

  case "Paternity":
    // Record paternity claim if method exists
    if (typeof employeeForDeduction.recordPaternityClaim === 'function') {
      await employeeForDeduction.recordPaternityClaim();
    }
    break;

  case "Leave Without Pay(LWP)":
  default:
    console.log(`⚠️ Processing as LWP (leaveType: "${segment.leaveType}")`);
    employeeForDeduction.unpaidLeavesTaken = (employeeForDeduction.unpaidLeavesTaken || 0) + daysToDeduct;
    await employeeForDeduction.save();
    breakdown.lwpDays = daysToDeduct;
    console.log(`✅ LWP Deducted: ${daysToDeduct} days`);
    break;
}

console.log("📊 Balances AFTER deduction:", {
  paidLeaves: employeeForDeduction.paidLeaves,
  restrictedHolidays: employeeForDeduction.restrictedHolidays,
  medicalLeaves: employeeForDeduction.medicalLeaves,
  compensatoryLeaves: employeeForDeduction.compensatoryLeaves,
  unpaidLeavesTaken: employeeForDeduction.unpaidLeavesTaken
});
          const savedLeave = await newLeave.save();
          savedLeaves.push(savedLeave);
        } catch (error) {
          errors.push({ segmentIndex: index, message: error.message });
        }
      }

 if (errors.length > 0) {
  const employee = await Employee.findById(user._id); // Remove .lean() here
  
  for (const leave of savedLeaves) {
    if (leave.leaveType === "Casual or LWP" || leave.leaveType === "Emergency") {
      employee.paidLeaves = leave.originalPaidLeaves;
      employee.unpaidLeavesTaken = Math.max(0, (employee.unpaidLeavesTaken || 0) - (leave.originalPaidLeaves - employee.paidLeaves));
    } else if (leave.leaveType === "Medical") {
      employee.medicalLeaves = leave.originalMedicalLeaves;
    } else if (leave.leaveType === "Restricted Holidays") {
      employee.restrictedHolidays = leave.originalRestrictedHolidays;
    } else if (leave.leaveType === "Compensatory") {
      // Find the entry in compensatoryAvailable array
      const entryIndex = employee.compensatoryAvailable.findIndex(
        e => e._id.toString() === leave.compensatoryEntryId.toString()
      );
      if (entryIndex !== -1) {
        employee.compensatoryAvailable[entryIndex].status = "Available";
      }
      employee.compensatoryLeaves = leave.originalCompensatoryLeaves;
    }
    await employee.save();
    await leave.remove();
  }
  return res.status(400).json({ message: "Validation errors", errors });
}

      if (leaveSegments.some((segment) => segment.isEmergency)) {
        const employee = await Employee.findById(user._id);
        employee.canApplyEmergencyLeave = false;
        employee.lastEmergencyLeaveToggle = new Date();
        await employee.save();
      }

// **UPDATED: Notify Level 1 approver and HR**
for (const leave of savedLeaves) {
  if (leave.approvalChain.length > 0) {
    // === LEVEL 1 APPROVER NOTIFICATION ===
    const level1Approver = leave.approvalChain[0].approver;
    const approverEmployee = await Employee.findById(level1Approver).lean();
    
    if (approverEmployee) {
      const userIdForNotification = approverEmployee.employeeId || approverEmployee._id.toString();
      
      // Create in-app notification
      await Notification.create({
        userId: userIdForNotification,
        message: `New leave request from ${user.name} (${user.employeeId}) awaiting your approval`,
      });
      
      // Socket.io notification
      if (global._io) {
        global._io.to(userIdForNotification).emit("notification", {
          message: `New leave request from ${user.name} (${user.employeeId}) awaiting your approval`,
        });
      }

      // 🔔 Send FCM Push to Level 1 Approver
      if (approverEmployee.fcmToken) {
        console.log(`📤 Sending FCM to ${approverEmployee.name}: New leave from ${user.name}`);
        await sendPushNotification(
          approverEmployee.fcmToken,
          "New Leave Request",
          `From: ${user.name} | ID: ${user.employeeId}`,
          {
            type: "leave_approval_pending",
            leaveId: leave._id.toString(),
            employeeId: user.employeeId,
            action: "approve"
          }
        );
      }
    }
  }

  // === HR NOTIFICATION ===
  const hrEmployee = await Employee.findOne({ employeeId: "123456" }).lean();
  if (hrEmployee) {
    // Create in-app notification for HR
    await Notification.create({
      userId: hrEmployee.employeeId || hrEmployee._id.toString(),
      message: `${user.name} (${user.employeeId}) applied for ${leave.leaveType} leave.`,
    });

    // Socket.io notification for HR
    if (global._io) {
      global._io.to(hrEmployee.employeeId || hrEmployee._id.toString()).emit("notification", {
        message: `${user.name} (${user.employeeId}) applied for ${leave.leaveType} leave.`,
      });
    }

    // 🔔 Send FCM Push to HR
    if (hrEmployee.fcmToken) {
      console.log(`📤 Sending FCM to HR (${hrEmployee.name}): New leave from ${user.name}`);
      await sendPushNotification(
        hrEmployee.fcmToken,
        "New Leave Submitted",
        `${user.name} (${user.employeeId}) applied for ${leave.leaveType} leave.`,
        {
          type: "leave_submitted_hr_copy",
          leaveId: leave._id.toString(),
          employeeId: user.employeeId,
          leaveType: leave.leaveType
        }
      );
    }
  }

  // === CHARGE PERSON NOTIFICATION ===
  const chargeEmployee = await Employee.findById(chargeGivenTo).lean();
  if (chargeEmployee) {
    const chargeUserId = chargeEmployee.employeeId || chargeEmployee._id.toString();
    const dateRangeStr = `from ${leave.fullDay.from.toISOString().split("T")[0]}${
      leave.fullDay.to ? ` to ${leave.fullDay.to.toISOString().split("T")[0]}` : ""
    }`;
    
    // Create in-app notification
    await Notification.create({
      userId: chargeUserId,
      message: `You have been assigned charge for ${user.name}'s leave ${dateRangeStr}`,
    });
    
    // Socket.io notification
    if (global._io) {
      global._io.to(chargeUserId).emit("notification", {
        message: `You have been assigned charge for ${user.name}'s leave ${dateRangeStr}`,
      });
    }

    // 🔔 Send FCM Push to Charge Person
    if (chargeEmployee.fcmToken) {
      console.log(`📤 Sending FCM to Charge Person (${chargeEmployee.name}): Charge assigned for ${user.name}`);
      await sendPushNotification(
        chargeEmployee.fcmToken,
        "Charge Assigned",
        `You're assigned charge for ${user.name}'s leave ${dateRangeStr}`,
        {
          type: "charge_assigned",
          leaveId: leave._id.toString(),
          employeeName: user.name,
          fromDate: leave.fullDay.from.toISOString().split("T")[0],
          toDate: leave.fullDay.to?.toISOString().split("T")[0] || leave.fullDay.from.toISOString().split("T")[0]
        }
      );
    }
  }

  // === AUDIT LOG ===
  await Audit.create({
    user: user.employeeId || user._id.toString(),
    action: "Applied Leave",
    details: `Applied for ${leave.leaveType} leave from ${leave.fullDay.from.toISOString().split("T")[0]}`,
  });
}

    res.status(201).json({ 
        message: "Leave applied successfully", 
        leaves: savedLeaves,
        summary: {
          totalDays: totalWorkingDays,
          leaveType: savedLeaves[0]?.leaveType,
          fromDate: savedLeaves[0]?.fullDay.from.toISOString().split("T")[0],
          toDate: savedLeaves[savedLeaves.length - 1]?.fullDay.to?.toISOString().split("T")[0] || 
                  savedLeaves[savedLeaves.length - 1]?.fullDay.from.toISOString().split("T")[0]
        }
      });
    } catch (err) {
      console.error("Leave submission error:", err.stack);
      res.status(500).json({ message: "Server error", error: err.message });
    }
  }
);

// router.put("/:id/approve", auth, async (req, res) => {
//   try {

// // ADD THIS DEBUG LOGGING FIRST
//     console.log("=== APPROVE REQUEST DEBUG ===");
//     console.log("Request body:", JSON.stringify(req.body, null, 2));
//     console.log("approvedDates:", req.body.approvedDates);
//     console.log("rejectedDates:", req.body.rejectedDates);
//     console.log("============================");


//     const leave = await Leave.findById(req.params.id)
//       .populate("employee chargeGivenTo")
//       .populate("approvalChain.approver");
    
//     if (!leave) return res.status(404).json({ message: "Leave not found" });

//    // Replace the user lookup and authorization check section
// const user = await Employee.findById(req.user.id);
// if (!user) return res.status(404).json({ message: "User not found" });

// console.log("User ID:", user._id.toString());
// console.log("User employeeId:", user.employeeId);

//     // Check if user is HR (acknowledgment only)
//     const isHR = user.employeeId === "123456";
    
//     const { approvedDates, rejectedDates, remarks } = req.body;

//    const currentApproverIndex = leave.approvalChain.findIndex(
//   (chain) => {
//     // Compare using _id as string
//     const approverId = chain.approver._id?.toString() || chain.approver.toString();
//     const userId = user._id.toString();
//     return approverId === userId && chain.status === "Pending";
//   }
// );

//  console.log("Current approver index:", currentApproverIndex);
// console.log("Approval chain:", leave.approvalChain.map(c => ({
//   approverId: c.approver._id?.toString() || c.approver.toString(),
//   status: c.status
// })));
// console.log("Current approver index:", currentApproverIndex);

//    if (currentApproverIndex === -1) {
//   return res.status(403).json({ 
//     message: "Not authorized to approve this leave",
//     debug: {
//       userId: user._id.toString(),
//       approvalChain: leave.approvalChain.map(c => c.approver.toString())
//     }
//   });
// }

//     // Get available dates (previously approved or original dates)
//    let availableDates;
// if (leave.approvedDates && leave.approvedDates.length > 0) {
//   availableDates = leave.approvedDates.map(d => ({
//     date: typeof d.date === 'string' ? d.date : new Date(d.date).toISOString().split('T')[0],
//     duration: d.duration,
//     session: d.session || ''
//   }));
// } else {
//   availableDates = getLeaveDays(leave);
// }

//  console.log("Available dates:", availableDates); // ADD THIS

//     // HR can only acknowledge
// if (isHR) {
//   leave.approvalChain[currentApproverIndex].status = "Acknowledged";
//   leave.approvalChain[currentApproverIndex].remarks = remarks || "Acknowledged by HR";
  
//   leave.statusHistory.push({
//     approverLevel: currentApproverIndex + 1,
//     approver: user._id,
//     action: "Acknowledged",
//     approvedDates: availableDates,
//     rejectedDates: [],
//     remarks: remarks || "Acknowledged by HR"
//   });

//   await leave.save();
//   return res.status(200).json({ message: "Leave acknowledged successfully" });
// }
//    // Validate requested dates against available dates
// // Validate requested dates against available dates
// const requestedApproved = (approvedDates || []).map(d => ({
//   date: new Date(d.date).toISOString().split('T')[0], // Always convert to YYYY-MM-DD
//   duration: d.duration,
//   session: d.session || ''
// }));

// const requestedRejected = (rejectedDates || []).map(d => ({
//   date: new Date(d.date).toISOString().split('T')[0], // Always convert to YYYY-MM-DD
//   duration: d.duration,
//   session: d.session || ''
// }));
// console.log("Requested approved:", requestedApproved); // ADD THIS
//     console.log("Requested rejected:", requestedRejected); // ADD THIS

//   // Check if all requested dates exist in available dates
// const allRequestedDates = [...requestedApproved, ...requestedRejected];
// const invalidDates = allRequestedDates.filter(reqDate => 
//   !availableDates.some(avail => avail.date === reqDate.date)
// );

//    if (invalidDates.length > 0) {
//   console.error('Invalid dates detected:', invalidDates);
//   console.error('Available dates:', availableDates);
//   console.error('Requested dates:', allRequestedDates);
//   return res.status(400).json({ 
//     message: "Cannot approve/reject dates that were already rejected by previous approver",
//     invalidDates: invalidDates,
//     availableDates: availableDates
//   });
// }
//     // Require remarks if rejecting any dates
//     if (requestedRejected.length > 0 && (!remarks || remarks.trim() === "")) {
//       return res.status(400).json({ 
//         message: "Remarks are mandatory when rejecting dates" 
//       });
//     }

//     // Determine action type
//     let actionType;
//     if (requestedRejected.length === 0) {
//       actionType = "Approved";
//     } else if (requestedApproved.length === 0) {
//       actionType = "Rejected";
//     } else {
//       actionType = "Partial";
//     }

//     // Update approval chain
//     leave.approvalChain[currentApproverIndex].status = actionType;
//     leave.approvalChain[currentApproverIndex].remarks = remarks || "N/A";

//     // Update leave's approved and rejected dates
//     leave.approvedDates = requestedApproved;
//     leave.rejectedDates = [
//       ...(leave.rejectedDates || []),
//       ...requestedRejected
//     ];

//     // Add to status history
//     leave.statusHistory.push({
//       approverLevel: currentApproverIndex + 1,
//       approver: user._id,
//       action: actionType,
//       approvedDates: requestedApproved,
//       rejectedDates: requestedRejected,
//       remarks: remarks || "N/A"
//     });

// // If fully rejected, restore balance
// if (requestedApproved.length === 0) {
//   await restoreLeaveBalance(leave, requestedRejected);
//   leave.status = "Rejected";
  
//   // Set all subsequent approvers to N/A
//   for (let i = currentApproverIndex + 1; i < leave.approvalChain.length; i++) {
//     leave.approvalChain[i].status = "N/A";
//     leave.approvalChain[i].remarks = "Leave fully rejected by previous approver";
//   }
  
//   // Notify employee who initiated the leave
//   await Notification.create({
//     userId: leave.employee.employeeId || leave.employee._id.toString(),
//     message: `Your leave request has been fully rejected by ${user.name}. Reason: ${remarks}`
//   });

//   const applyingEmployee = await Employee.findById(leave.employee._id).lean();
// if (applyingEmployee && applyingEmployee.fcmToken) {
//   console.log(`📤 Sending FCM to ${approverEmployee.name}: New leave from ${user.name}`);
//   await sendPushNotification(
//     applyingEmployee.fcmToken,
//     "Leave Rejected ❌",
//     `Rejected by ${user.name}. Reason: ${remarks || "No reason provided"}`,
//     {
//       type: "leave_rejected",
//       leaveId: leave._id.toString(),
//       approverName: user.name,
//       status: "Rejected"
//     }
//   );
// }

  
//   // NEW: Notify the person who was assigned charge
//   if (leave.chargeGivenTo) {
//     const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
//     if (chargeEmployee) {
//       const chargeUserId = chargeEmployee.employeeId || chargeEmployee._id.toString();
      
//       // Format date range for notification
//       const fromDate = new Date(leave.fullDay.from).toISOString().split('T')[0];
//       const toDate = leave.fullDay.to ? new Date(leave.fullDay.to).toISOString().split('T')[0] : fromDate;
//       const dateRange = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`;
      
//       await Notification.create({
//         userId: chargeUserId,
//         message: `The leave request from ${leave.name} for which you were assigned charge (${dateRange}) has been rejected by ${user.name}. You are no longer responsible for this work.`,
//         type: "leave_rejected",
//         metadata: {
//           rejectedBy: user.name,
//           rejectedById: user._id.toString(),
//           leaveId: leave._id.toString(),
//           employeeName: leave.name,
//           fromDate: leave.fullDay.from,
//           toDate: leave.fullDay.to,
//           rejectionReason: remarks
//         }
//       });

//       if (chargeEmployee && chargeEmployee.fcmToken) {
//         console.log(`📤 Sending FCM to ${approverEmployee.name}: New leave from ${user.name}`);
//   await sendPushNotification(
//     chargeEmployee.fcmToken,
//     "Leave Rejected - Charge Removed",
//     `The leave from ${leave.name} you were assigned to has been rejected by ${user.name}.`,
//     {
//       type: "leave_charge_removed_rejected",
//       leaveId: leave._id.toString(),
//       employeeName: leave.name,
//       rejectedBy: user.name
//     }
//   );
// }
      
//       // Emit real-time notification if socket.io is available
//       if (global._io) {
//         global._io.to(chargeUserId).emit("notification", {
//           message: `The leave request from ${leave.name} for which you were assigned charge (${dateRange}) has been rejected by ${user.name}. You are no longer responsible for this work.`,
//           type: "leave_rejected",
//           metadata: {
//             rejectedBy: user.name,
//             rejectedById: user._id.toString(),
//             leaveId: leave._id.toString(),
//             employeeName: leave.name,
//             fromDate: leave.fullDay.from,
//             toDate: leave.fullDay.to,
//             rejectionReason: remarks
//           }
//         });
//       }
//     }
//   }
// }
//     // If final approver and has approved dates
//     else if (currentApproverIndex === leave.approvalChain.length - 1) {
//       leave.status = actionType === "Partial" ? "Partially Approved" : "Approved";
      
//       // Restore rejected dates balance
//       if (requestedRejected.length > 0) {
//         await restoreLeaveBalance(leave, requestedRejected);
//       }

//       await Notification.create({
//         userId: leave.employee.employeeId || leave.employee._id.toString(),
//         message: actionType === "Partial" 
//           ? `Your leave request has been partially approved by ${user.name}. ${requestedRejected.length} date(s) rejected.`
//           : `Your leave request has been fully approved by ${user.name}`
//       });
//     }
//     // Forward to next approver
//   // Forward to next approver
// else {
//   // If partially rejected, restore balance for rejected dates
//   if (requestedRejected.length > 0) {
//     await restoreLeaveBalance(leave, requestedRejected);
    
//     // NEW: Notify charge person about partially rejected dates during approval process
//     if (leave.chargeGivenTo) {
//       const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
//       if (chargeEmployee) {
//         const chargeUserId = chargeEmployee.employeeId || chargeEmployee._id.toString();
        
//         // Format rejected dates for notification
//         const rejectedDatesStr = requestedRejected.map(d => d.date).join(", ");
        
//         await Notification.create({
//           userId: chargeUserId,
//           message: `Some dates in the leave request from ${leave.name} for which you were assigned charge have been rejected by ${user.name} (${rejectedDatesStr}). The leave request is still pending further approval.`,
//           type: "leave_partially_rejected_pending",
//           metadata: {
//             rejectedBy: user.name,
//             rejectedById: user._id.toString(),
//             leaveId: leave._id.toString(),
//             employeeName: leave.name,
//             rejectedDates: requestedRejected,
//             rejectionReason: remarks
//           }
//         });

//         if (applyingEmployee && applyingEmployee.fcmToken) {
//           console.log(`📤 Sending FCM to ${approverEmployee.name}: New leave from ${user.name}`);
//   await sendPushNotification(
//     applyingEmployee.fcmToken,
//     actionType === "Partial" ? "Partially Approved ⚠️" : "Approved ✅",
//     actionType === "Partial"
//       ? `Partially approved by ${user.name}. Some dates rejected.`
//       : `Fully approved by ${user.name}!`,
//     {
//       type: actionType === "Partial" ? "leave_partially_approved" : "leave_fully_approved",
//       leaveId: leave._id.toString(),
//       approverName: user.name,
//       status: actionType
//     }
//   );
// }

//     if (chargeEmployee && chargeEmployee.fcmToken) {
//       console.log(`📤 Sending FCM to ${approverEmployee.name}: New leave from ${user.name}`);
      
//   await sendPushNotification(
//     chargeEmployee.fcmToken,
//     "Leave Partially Rejected",
//     `Some dates for ${leave.name}’s leave were rejected by ${user.name}. Still pending approval.`,
//     {
//       type: "leave_partially_rejected_pending",
//       leaveId: leave._id.toString(),
//       employeeName: leave.name,
//       rejectedBy: user.name,
//       rejectedDates: requestedRejected.map(d => d.date).join(", ")
//     }
//   );
// }
        
//         if (global._io) {
//           global._io.to(chargeUserId).emit("notification", {
//             message: `Some dates in the leave request from ${leave.name} for which you were assigned charge have been rejected by ${user.name} (${rejectedDatesStr}). The leave request is still pending further approval.`,
//             type: "leave_partially_rejected_pending",
//             metadata: {
//               rejectedBy: user.name,
//               rejectedById: user._id.toString(),
//               leaveId: leave._id.toString(),
//               employeeName: leave.name,
//               rejectedDates: requestedRejected,
//               rejectionReason: remarks
//             }
//           });
//         }
//       }
//     }
//   }

//   const nextApprover = leave.approvalChain[currentApproverIndex + 1].approver;
//   const nextApproverEmployee = await Employee.findById(nextApprover).lean();
  
//   if (nextApproverEmployee) {
//     await Notification.create({
//       userId: nextApproverEmployee.employeeId || nextApproverEmployee._id.toString(),
//       message: `Leave request from ${leave.name} (${leave.employeeId}) awaiting your approval`
//     });
//   }
// }

// if (nextApproverEmployee && nextApproverEmployee.fcmToken) {
//   console.log(`📤 Sending FCM to ${approverEmployee.name}: New leave from ${user.name}`);
//   await sendPushNotification(
//     nextApproverEmployee.fcmToken,
//     "Action Required: Approve Leave",
//     `From: ${leave.name} (${leave.employeeId})`,
//     {
//       type: "leave_forwarded_for_approval",
//       leaveId: leave._id.toString(),
//       employeeId: leave.employeeId,
//       currentApprover: user.name,
//       action: "approve"
//     }
//   );
// }

//     await leave.save();
//     res.status(200).json({ message: `Leave ${actionType.toLowerCase()} successfully` });

//   } catch (err) {
//     console.error("Leave approval error:", err);
//     res.status(500).json({ message: "Server error", error: err.message });
//   }
// });



// Helper function to restore balance

// REPLACE your existing router.put('/:id/approve', ...) with this FIXED version

// router.put('/:id/approve', auth, role(['HOD','CEO','Admin']), async (req, res) => {
//   const session = await mongoose.startSession();
//   session.startTransaction();
//   try {
//     const claim = await CompensatoryClaim.findById(req.params.id)
//       .populate('employee department')
//       .session(session);
//     if (!claim) return res.status(404).json({ message: 'Claim not found' });

//     const actor = await Employee.findById(req.user.id).session(session);
//     if (!actor) return res.status(404).json({ message: 'User not found' });

//     const { status, remarks } = req.body;
//     const stage = req.user.loginType.toLowerCase(); // hod | ceo | admin
//     const valid = stage === 'admin'
//       ? ['Acknowledged']
//       : ['Approved','Rejected','Submitted'];

//     if (!valid.includes(status))
//       return res.status(400).json({ message: `Invalid status for ${stage}` });

//     // Stage-specific checks
//     if (claim.status[stage] !== 'Pending')
//       return res.status(400).json({ message: `Not pending ${stage} action` });

//     if (status === 'Rejected' && ['hod','ceo'].includes(stage) && (!remarks?.trim()))
//       return res.status(400).json({ message: 'Remarks required for rejection' });

//     if (stage === 'hod' && !claim.department.some(d => actor.department.some(a => a._id.toString() === d._id.toString())))
//       return res.status(403).json({ message: 'Not authorized for this department' });

//     if (stage === 'ceo' && !['Approved','Submitted'].includes(claim.status.hod))
//       return res.status(400).json({ message: 'HOD must approve first' });

//     if (stage === 'admin' && claim.status.ceo !== 'Approved')
//       return res.status(400).json({ message: 'CEO must approve first' });

//     // Update claim status
//     claim.status[stage] = status;
//     if (status === 'Rejected' && ['hod','ceo'].includes(stage)) {
//       claim.remarks = remarks.trim();
//     }

//     // ✅ CRITICAL FIX: HOD APPROVAL → Create entry AND increment balance
//     if (stage === 'hod' && ['Approved','Submitted'].includes(status) && !claim.compEntry) {
//       const entry = {
//         date: claim.date,
//         hours: claim.hours,
//         status: 'Claimed' // ← This means "HOD approved, ready to use"
//       };
      
//       const emp = await Employee.findById(claim.employee).session(session);
//       emp.compensatoryAvailable.push(entry);
      
//       // ✅ THIS WAS MISSING: Increment compensatoryLeaves balance
//       emp.compensatoryLeaves = (emp.compensatoryLeaves || 0) + claim.hours;
      
//       await emp.save({ session });

//       // Store sub-doc _id for later admin acknowledgment
//       claim.compEntry = emp.compensatoryAvailable[emp.compensatoryAvailable.length - 1]._id;
      
//       console.log(`✅ HOD Approved: Added ${claim.hours}h comp entry, Balance: ${emp.compensatoryLeaves}`);
//     }

//     // ✅ ADMIN ACKNOWLEDGMENT → Mark as "Used" and convert to paid leave
//     if (stage === 'admin' && status === 'Acknowledged' && claim.compEntry) {
//       const emp = await Employee.findById(claim.employee).session(session);
//       const entry = emp.compensatoryAvailable.id(claim.compEntry);
//       if (!entry) throw new Error('Compensatory entry missing');

//       // Mark as "Used" (fully processed)
//       entry.status = 'Used';
      
//       // Give paid-leave credit (0.5 day for 5h, 1 day for 8h)
//       const days = entry.hours === 5 ? 0.5 : 1;
//       emp.paidLeaves = (emp.paidLeaves || 0) + days;
      
//       // Deduct from compensatory balance
//       emp.compensatoryLeaves = Math.max(0, (emp.compensatoryLeaves || 0) - entry.hours);
      
//       await emp.save({ session });
      
//       console.log(`✅ Admin Acknowledged: ${entry.hours}h → ${days} PL, Comp Balance: ${emp.compensatoryLeaves}`);
//     }

//     // Workflow progression
//     if (['Approved','Submitted'].includes(status) && stage === 'hod') {
//       claim.status.ceo = 'Pending';
//       await notifyNext('CEO', claim, `Compensatory claim from ${claim.name} awaiting CEO approval`, session);
//     }
//     if (status === 'Approved' && stage === 'ceo') {
//       claim.status.admin = 'Pending';
//       await notifyNext('Admin', claim, `Compensatory claim from ${claim.name} awaiting Admin acknowledgment`, session);
//     }

//     await claim.save({ session });
//     await Audit.create([{
//       user: actor.employeeId,
//       action: `${status} Compensatory`,
//       details: `${status} claim for ${claim.name}`
//     }], { session });

//     // Notify employee
//     await notifyEmployee(claim.employee, `Your compensatory claim has been ${status.toLowerCase()} by ${stage.toUpperCase()}`, session);

//     await session.commitTransaction();
//     res.json(claim);
//   } catch (err) {
//     await session.abortTransaction();
//     console.error('Compensatory approval error:', err);
//     res.status(500).json({ message: 'Server error', error: err.message });
//   } finally {
//     session.endSession();
//   }

//   // Helper functions
//   async function notifyNext(role, claim, msg, session) {
//     const next = await Employee.findOne({ loginType: role }).session(session);
//     if (!next) return;
    
//     await Notification.create([{ userId: next.employeeId, message: msg }], { session });
    
//     if (global._io) {
//       global._io.to(next.employeeId).emit('notification', { message: msg });
//     }
    
//     if (next.fcmToken) {
//       console.log(`📤 Sending FCM to ${role} (${next.name}): Compensatory Forwarded`);
//       await sendPushNotification(
//         next.fcmToken,
//         "Compensatory Claim Pending",
//         `From: ${claim.name} | Hours: ${claim.hours}`,
//         {
//           type: "compensatory_forwarded",
//           compClaimId: claim._id.toString(),
//           employeeName: claim.name,
//           hours: claim.hours,
//           action: role === 'Admin' ? 'acknowledge' : 'approve'
//         }
//       );
//     }
//   }

//   async function notifyEmployee(empId, msg, session) {
//     const emp = await Employee.findById(empId).session(session);
//     if (!emp) return;
    
//     await Notification.create([{ userId: emp.employeeId, message: msg }], { session });
    
//     if (global._io) {
//       global._io.to(emp.employeeId).emit('notification', { message: msg });
//     }
    
//     if (emp.fcmToken) {
//       let title = "Compensatory Status Update";
//       let emoji = "ℹ️";
      
//       if (msg.includes('approved')) {
//         title = "Compensatory Approved ✅";
//         emoji = "✅";
//       } else if (msg.includes('rejected')) {
//         title = "Compensatory Rejected ❌";
//         emoji = "❌";
//       } else if (msg.includes('acknowledged')) {
//         title = "Compensatory Acknowledged ✅";
//         emoji = "✅";
//       }
      
//       console.log(`📤 Sending FCM to Employee (${emp.name}): Compensatory Status`);
//       await sendPushNotification(
//         emp.fcmToken,
//         title,
//         `${emoji} ${msg}`,
//         {
//           type: "compensatory_status_update",
//           message: msg
//         }
//       );
//     }
//   }
// });

// ============================================
// ROUTE 1: LEAVE APPROVALS (Approval Chain Based)
// ============================================
router.put("/:id/approve", auth, async (req, res) => {
  try {
    console.log("=== LEAVE APPROVAL REQUEST ===");
    console.log("Request body:", JSON.stringify(req.body, null, 2));

    const leave = await Leave.findById(req.params.id)
      .populate("employee chargeGivenTo")
      .populate("approvalChain.approver");
    
    if (!leave) return res.status(404).json({ message: "Leave not found" });

// ============================================
// SUMMARY OF CHANGES
// ============================================
/*
1. **Separated two approval flows:**
   - `/api/leaves/:id/approve` → For LEAVE approvals (uses approval chain)
   - `/api/compensatory/:id/approve` → For COMPENSATORY approvals (uses role-based: HOD/CEO/Admin)

2. **Leave approval route (/api/leaves/:id/approve):**
   - NO role-based middleware
   - Uses approval chain (_id matching)
   - Anyone in the approval chain can approve when it's their turn
   - HR can only acknowledge (employeeId === "123456")

3. **Compensatory approval route (/api/compensatory/:id/approve):**
   - HAS role-based middleware: role(['HOD','CEO','Admin'])
   - Uses loginType to determine stage
   - Follows HOD → CEO → Admin flow

4. **Frontend changes needed:**
   - Make sure ApprovalPage.jsx uses `/api/leaves/${id}/approve` (NOT `/api/compensatory/...`)
   - Compensatory claims should use `/api/compensatory/${id}/approve`
*/

    // Get current user
    const user = await Employee.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    console.log("User ID:", user._id.toString());
    console.log("User employeeId:", user.employeeId);

    // Check if user is HR (acknowledgment only)
    const isHR = user.employeeId === "123456";
    
    const { approvedDates, rejectedDates, remarks } = req.body;

    // Find current approver in the chain
    const currentApproverIndex = leave.approvalChain.findIndex(
      (chain) => {
        const approverId = chain.approver._id?.toString() || chain.approver.toString();
        const userId = user._id.toString();
        return approverId === userId && chain.status === "Pending";
      }
    );

    console.log("Current approver index:", currentApproverIndex);
    console.log("Approval chain:", leave.approvalChain.map(c => ({
      approverId: c.approver._id?.toString() || c.approver.toString(),
      status: c.status
    })));

    if (currentApproverIndex === -1) {
      return res.status(403).json({ 
        message: "Not authorized to approve this leave. Either it's not your turn or you've already acted on it.",
        debug: {
          userId: user._id.toString(),
          approvalChain: leave.approvalChain.map(c => ({
            approver: c.approver.toString(),
            status: c.status
          }))
        }
      });
    }

    // Get available dates (previously approved or original dates)
    let availableDates;
    if (leave.approvedDates && leave.approvedDates.length > 0) {
      availableDates = leave.approvedDates.map(d => ({
        date: typeof d.date === 'string' ? d.date : new Date(d.date).toISOString().split('T')[0],
        duration: d.duration,
        session: d.session || ''
      }));
    } else {
      availableDates = getLeaveDays(leave);
    }

    console.log("Available dates:", availableDates);

    // HR can only acknowledge
    if (isHR) {
      leave.approvalChain[currentApproverIndex].status = "Acknowledged";
      leave.approvalChain[currentApproverIndex].remarks = remarks || "Acknowledged by HR";
      
      leave.statusHistory.push({
        approverLevel: currentApproverIndex + 1,
        approver: user._id,
        action: "Acknowledged",
        approvedDates: availableDates,
        rejectedDates: [],
        remarks: remarks || "Acknowledged by HR"
      });

      await leave.save();
      
      // Notify employee
      await Notification.create({
        userId: leave.employee.employeeId || leave.employee._id.toString(),
        message: `Your leave request has been acknowledged by HR`
      });

      const applyingEmployee = await Employee.findById(leave.employee._id).lean();
      if (applyingEmployee && applyingEmployee.fcmToken) {
        await sendPushNotification(
          applyingEmployee.fcmToken,
          "Leave Acknowledged ✅",
          `Your leave request has been acknowledged by HR`,
          {
            type: "leave_acknowledged",
            leaveId: leave._id.toString(),
            status: "Acknowledged"
          }
        );
      }

      return res.status(200).json({ message: "Leave acknowledged successfully" });
    }

    // Validate requested dates against available dates
    const requestedApproved = (approvedDates || []).map(d => ({
      date: new Date(d.date).toISOString().split('T')[0],
      duration: d.duration,
      session: d.session || ''
    }));

    const requestedRejected = (rejectedDates || []).map(d => ({
      date: new Date(d.date).toISOString().split('T')[0],
      duration: d.duration,
      session: d.session || ''
    }));

    console.log("Requested approved:", requestedApproved);
    console.log("Requested rejected:", requestedRejected);

    // Check if all requested dates exist in available dates
    const allRequestedDates = [...requestedApproved, ...requestedRejected];
    const invalidDates = allRequestedDates.filter(reqDate => 
      !availableDates.some(avail => avail.date === reqDate.date)
    );

    if (invalidDates.length > 0) {
      console.error('Invalid dates detected:', invalidDates);
      return res.status(400).json({ 
        message: "Cannot approve/reject dates that were already rejected by previous approver",
        invalidDates: invalidDates,
        availableDates: availableDates
      });
    }

    // Require remarks if rejecting any dates
    if (requestedRejected.length > 0 && (!remarks || remarks.trim() === "")) {
      return res.status(400).json({ 
        message: "Remarks are mandatory when rejecting dates" 
      });
    }

    // Determine action type
    let actionType;
    if (requestedRejected.length === 0) {
      actionType = "Approved";
    } else if (requestedApproved.length === 0) {
      actionType = "Rejected";
    } else {
      actionType = "Partial";
    }

    // Update approval chain
    leave.approvalChain[currentApproverIndex].status = actionType;
    leave.approvalChain[currentApproverIndex].remarks = remarks || "N/A";

    // Update leave's approved and rejected dates
    leave.approvedDates = requestedApproved;
    leave.rejectedDates = [
      ...(leave.rejectedDates || []),
      ...requestedRejected
    ];

    // Add to status history
    leave.statusHistory.push({
      approverLevel: currentApproverIndex + 1,
      approver: user._id,
      action: actionType,
      approvedDates: requestedApproved,
      rejectedDates: requestedRejected,
      remarks: remarks || "N/A"
    });

    // If fully rejected, restore balance
    if (requestedApproved.length === 0) {
      await restoreLeaveBalance(leave, requestedRejected);
      leave.status = "Rejected";
      
      // Set all subsequent approvers to N/A
      for (let i = currentApproverIndex + 1; i < leave.approvalChain.length; i++) {
        leave.approvalChain[i].status = "N/A";
        leave.approvalChain[i].remarks = "Leave fully rejected by previous approver";
      }
      
      // Notify employee
      await Notification.create({
        userId: leave.employee.employeeId || leave.employee._id.toString(),
        message: `Your leave request has been fully rejected by ${user.name}. Reason: ${remarks}`
      });

      const applyingEmployee = await Employee.findById(leave.employee._id).lean();
      if (applyingEmployee && applyingEmployee.fcmToken) {
        await sendPushNotification(
          applyingEmployee.fcmToken,
          "Leave Rejected ❌",
          `Rejected by ${user.name}. Reason: ${remarks || "No reason provided"}`,
          {
            type: "leave_rejected",
            leaveId: leave._id.toString(),
            approverName: user.name,
            status: "Rejected"
          }
        );
      }
      
      // Notify charge person
      if (leave.chargeGivenTo) {
        const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
        if (chargeEmployee) {
          const chargeUserId = chargeEmployee.employeeId || chargeEmployee._id.toString();
          const fromDate = new Date(leave.fullDay.from).toISOString().split('T')[0];
          const toDate = leave.fullDay.to ? new Date(leave.fullDay.to).toISOString().split('T')[0] : fromDate;
          const dateRange = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`;
          
          await Notification.create({
            userId: chargeUserId,
            message: `The leave from ${leave.name} for which you were assigned charge (${dateRange}) has been rejected by ${user.name}.`
          });

          if (chargeEmployee.fcmToken) {
            await sendPushNotification(
              chargeEmployee.fcmToken,
              "Leave Rejected - Charge Removed",
              `The leave from ${leave.name} you were assigned to has been rejected.`,
              {
                type: "leave_charge_removed_rejected",
                leaveId: leave._id.toString(),
                employeeName: leave.name,
                rejectedBy: user.name
              }
            );
          }
        }
      }
    }
    // If final approver and has approved dates
    else if (currentApproverIndex === leave.approvalChain.length - 1) {
      leave.status = actionType === "Partial" ? "Partially Approved" : "Approved";
      
      // Restore rejected dates balance
      if (requestedRejected.length > 0) {
        await restoreLeaveBalance(leave, requestedRejected);
      }

      const applyingEmployee = await Employee.findById(leave.employee._id).lean();
      
      await Notification.create({
        userId: leave.employee.employeeId || leave.employee._id.toString(),
        message: actionType === "Partial" 
          ? `Your leave request has been partially approved by ${user.name}. ${requestedRejected.length} date(s) rejected.`
          : `Your leave request has been fully approved by ${user.name}`
      });

      if (applyingEmployee && applyingEmployee.fcmToken) {
        await sendPushNotification(
          applyingEmployee.fcmToken,
          actionType === "Partial" ? "Partially Approved ⚠️" : "Approved ✅",
          actionType === "Partial"
            ? `Partially approved by ${user.name}. Some dates rejected.`
            : `Fully approved by ${user.name}!`,
          {
            type: actionType === "Partial" ? "leave_partially_approved" : "leave_fully_approved",
            leaveId: leave._id.toString(),
            approverName: user.name,
            status: actionType
          }
        );
      }
    }
    // Forward to next approver
    else {
      // If partially rejected, restore balance for rejected dates
      if (requestedRejected.length > 0) {
        await restoreLeaveBalance(leave, requestedRejected);
        
        // Notify charge person about partial rejection
        if (leave.chargeGivenTo) {
          const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
          if (chargeEmployee) {
            const rejectedDatesStr = requestedRejected.map(d => d.date).join(", ");
            
            await Notification.create({
              userId: chargeEmployee.employeeId || chargeEmployee._id.toString(),
              message: `Some dates in ${leave.name}'s leave were rejected by ${user.name} (${rejectedDatesStr}). Still pending approval.`
            });

            if (chargeEmployee.fcmToken) {
              await sendPushNotification(
                chargeEmployee.fcmToken,
                "Leave Partially Rejected",
                `Some dates for ${leave.name}'s leave were rejected. Still pending.`,
                {
                  type: "leave_partially_rejected_pending",
                  leaveId: leave._id.toString(),
                  employeeName: leave.name,
                  rejectedBy: user.name
                }
              );
            }
          }
        }
      }

      const nextApprover = leave.approvalChain[currentApproverIndex + 1].approver;
      const nextApproverEmployee = await Employee.findById(nextApprover).lean();
      
      if (nextApproverEmployee) {
        await Notification.create({
          userId: nextApproverEmployee.employeeId || nextApproverEmployee._id.toString(),
          message: `Leave request from ${leave.name} (${leave.employeeId}) awaiting your approval`
        });

        if (nextApproverEmployee.fcmToken) {
          await sendPushNotification(
            nextApproverEmployee.fcmToken,
            "Action Required: Approve Leave",
            `From: ${leave.name} (${leave.employeeId})`,
            {
              type: "leave_forwarded_for_approval",
              leaveId: leave._id.toString(),
              employeeId: leave.employeeId,
              currentApprover: user.name,
              action: "approve"
            }
          );
        }
      }
    }

    await leave.save();
    
    await Audit.create({
      user: user.employeeId || user._id.toString(),
      action: `${actionType} Leave`,
      details: `${actionType} leave for ${leave.name}`
    });

    res.status(200).json({ message: `Leave ${actionType.toLowerCase()} successfully` });

  } catch (err) {
    console.error("Leave approval error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

// ============================================
// ROUTE 2: COMPENSATORY CLAIM APPROVALS (Role Based)
// ============================================
router.put('/compensatory/:id/approve', auth, role(['HOD','CEO','Admin']), async (req, res) => {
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
    const stage = req.user.loginType.toLowerCase(); // hod | ceo | admin
    const valid = stage === 'admin'
      ? ['Acknowledged']
      : ['Approved','Rejected','Submitted'];

    if (!valid.includes(status))
      return res.status(400).json({ message: `Invalid status for ${stage}` });

    // Stage-specific checks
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

    // Update claim status
    claim.status[stage] = status;
    if (status === 'Rejected' && ['hod','ceo'].includes(stage)) {
      claim.remarks = remarks.trim();
    }

    // ✅ HOD APPROVAL → Create entry AND increment balance
    if (stage === 'hod' && ['Approved','Submitted'].includes(status) && !claim.compEntry) {
      const entry = {
        date: claim.date,
        hours: claim.hours,
        status: 'Claimed' // HOD approved, ready to use
      };
      
      const emp = await Employee.findById(claim.employee).session(session);
      emp.compensatoryAvailable.push(entry);
      
      // Increment compensatoryLeaves balance
      emp.compensatoryLeaves = (emp.compensatoryLeaves || 0) + claim.hours;
      
      await emp.save({ session });

      // Store sub-doc _id for later admin acknowledgment
      claim.compEntry = emp.compensatoryAvailable[emp.compensatoryAvailable.length - 1]._id;
      
      console.log(`✅ HOD Approved: Added ${claim.hours}h comp entry, Balance: ${emp.compensatoryLeaves}`);
    }

    // ✅ ADMIN ACKNOWLEDGMENT → Mark as "Used" and convert to paid leave
    if (stage === 'admin' && status === 'Acknowledged' && claim.compEntry) {
      const emp = await Employee.findById(claim.employee).session(session);
      const entry = emp.compensatoryAvailable.id(claim.compEntry);
      if (!entry) throw new Error('Compensatory entry missing');

      // Mark as "Used" (fully processed)
      entry.status = 'Used';
      
      // Give paid-leave credit (0.5 day for 5h, 1 day for 8h)
      const days = entry.hours === 5 ? 0.5 : 1;
      emp.paidLeaves = (emp.paidLeaves || 0) + days;
      
      // Deduct from compensatory balance
      emp.compensatoryLeaves = Math.max(0, (emp.compensatoryLeaves || 0) - entry.hours);
      
      await emp.save({ session });
      
      console.log(`✅ Admin Acknowledged: ${entry.hours}h → ${days} PL, Comp Balance: ${emp.compensatoryLeaves}`);
    }

    // Workflow progression
    if (['Approved','Submitted'].includes(status) && stage === 'hod') {
      claim.status.ceo = 'Pending';
      await notifyNext('CEO', claim, `Compensatory claim from ${claim.name} awaiting CEO approval`, session);
    }
    if (status === 'Approved' && stage === 'ceo') {
      claim.status.admin = 'Pending';
      await notifyNext('Admin', claim, `Compensatory claim from ${claim.name} awaiting Admin acknowledgment`, session);
    }

    await claim.save({ session });
    await Audit.create([{
      user: actor.employeeId,
      action: `${status} Compensatory`,
      details: `${status} claim for ${claim.name}`
    }], { session });

    // Notify employee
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

  // Helper functions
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
        {
          type: "compensatory_forwarded",
          compClaimId: claim._id.toString(),
          employeeName: claim.name,
          hours: claim.hours,
          action: role === 'Admin' ? 'acknowledge' : 'approve'
        }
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
      
      if (msg.includes('approved')) {
        title = "Compensatory Approved ✅";
      } else if (msg.includes('rejected')) {
        title = "Compensatory Rejected ❌";
      } else if (msg.includes('acknowledged')) {
        title = "Compensatory Acknowledged ✅";
      }
      
      await sendPushNotification(
        emp.fcmToken,
        title,
        msg,
        {
          type: "compensatory_status_update",
          message: msg
        }
      );
    }
  }
});


async function restoreLeaveBalance(leave, rejectedDates) {
  const employee = await Employee.findById(leave.employee._id);
  
  // Calculate total days being rejected
  let totalRejectedDays = rejectedDates.reduce((sum, date) => {
    const duration = date.duration || 'full';
    return sum + (duration === 'full' ? 1 : duration === 'half' ? 0.5 : 0.25);
  }, 0);

  const breakdown = leave.leaveBalanceBreakdown || { clDays: 0, lwpDays: 0 };
  
  // Restore LWP first, then CL
  let lwpToRestore = Math.min(totalRejectedDays, breakdown.lwpDays);
  let clToRestore = Math.min(totalRejectedDays - lwpToRestore, breakdown.clDays);

  if (lwpToRestore > 0) {
    employee.unpaidLeavesTaken = Math.max(0, (employee.unpaidLeavesTaken || 0) - lwpToRestore);
    breakdown.lwpDays -= lwpToRestore;
  }

  if (clToRestore > 0) {
    employee.paidLeaves = (employee.paidLeaves || 0) + clToRestore;
    breakdown.clDays -= clToRestore;
  }

  // ✅ ADD THIS: Restore RH balance if needed
  if (leave.leaveType === "Restricted Holidays") {
    employee.restrictedHolidays = (employee.restrictedHolidays || 0) + 1;
    console.log(`✅ RH Restored: Employee ${employee.employeeId}, New Balance: ${employee.restrictedHolidays}`);
  }

  // ✅ ADD THIS: Restore Compensatory if needed
  if (leave.leaveType === "Compensatory" && leave.compensatoryEntryId) {
    const entry = employee.compensatoryAvailable.id(leave.compensatoryEntryId);
    if (entry) {
      entry.status = "Available";
      employee.compensatoryLeaves = (employee.compensatoryLeaves || 0) + 1;
      console.log(`✅ Comp Restored: Employee ${employee.employeeId}, Entry ${entry._id}`);
    }
  }

  leave.leaveBalanceBreakdown = breakdown;
  await employee.save();
}


// router.put("/:id/approve", auth, role(["HOD", "Admin", "CEO"]), async (req, res) => {
//   try {
//     const leave = await Leave.findById(req.params.id).populate("employee chargeGivenTo");
//     if (!leave) return res.status(404).json({ message: "Leave not found" });

//     const user = await Employee.findById(req.user.id);
//     if (!user) return res.status(404).json({ message: "User not found" });

//     const { status, remarks } = req.body;
//     if (!["Approved", "Rejected"].includes(status)) {
//       return res.status(400).json({ message: "Invalid status" });
//     }

//     const currentApproverIndex = leave.approvalChain.findIndex(
//       (chain) => chain.approver.toString() === user._id.toString() && chain.status === "Pending"
//     );
//     if (currentApproverIndex === -1) {
//       return res.status(403).json({ message: "Not authorized to approve this leave" });
//     }

//     leave.approvalChain[currentApproverIndex].status = status;
//     leave.approvalChain[currentApproverIndex].remarks = remarks || "N/A";

// if (status === "Rejected") {
//   leave.status = "Rejected";
//   const employee = await Employee.findById(leave.employee._id);
  
//   // Calculate days to restore
//   let daysToRestore = 0;
//   const leaveStart = new Date(leave.fullDay.from);
//   const leaveEnd = leave.fullDay.to ? new Date(leave.fullDay.to) : leaveStart;
//   leaveStart.setHours(0, 0, 0, 0);
//   leaveEnd.setHours(0, 0, 0, 0);

//   let current = new Date(leaveStart);
//   while (current <= leaveEnd) {
//     if (!isHoliday(current) || ["Medical", "Restricted Holidays"].includes(leave.leaveType)) {
//       if (current.toISOString().split("T")[0] === leaveStart.toISOString().split("T")[0]) {
//         daysToRestore += leave.fullDay.fromDuration === "full" ? 1 : 
//                         leave.fullDay.fromDuration === "half" ? 0.5 : 0.25;
//       } else if (current.toISOString().split("T")[0] === leaveEnd.toISOString().split("T")[0] && leave.fullDay.to) {
//         daysToRestore += leave.fullDay.toDuration === "full" ? 1 : 
//                         leave.fullDay.toDuration === "half" ? 0.5 : 0.25;
//       } else {
//         daysToRestore += 1;
//       }
//     }
//     current.setDate(current.getDate() + 1);
//   }

//   // Restore balances based on leave type
//   switch (leave.leaveType) {
//     case "Casual or LWP":
//     case "Emergency":
//       // Check if originally deducted from paid or unpaid
//       const originalPaidDeduction = Math.min(leave.originalPaidLeaves, daysToRestore);
//       const originalUnpaidDeduction = daysToRestore - originalPaidDeduction;
      
//       // Restore paid leaves
//       employee.paidLeaves = (employee.paidLeaves || 0) + originalPaidDeduction;
      
//       // Reduce unpaid leaves taken (if any were deducted)
//       if (originalUnpaidDeduction > 0) {
//         employee.unpaidLeavesTaken = Math.max(0, (employee.unpaidLeavesTaken || 0) - originalUnpaidDeduction);
//       }
//       break;
      
//     case "Medical":
//       employee.medicalLeaves = (employee.medicalLeaves || 0) + daysToRestore;
//       break;
      
//     case "Restricted Holidays":
//       employee.restrictedHolidays = (employee.restrictedHolidays || 0) + 1;
//       break;
      
//     case "Compensatory":
//       const entry = employee.compensatoryAvailable.id(leave.compensatoryEntryId);
//       if (entry) {
//         entry.status = "Available";
//       }
//       employee.compensatoryLeaves = (employee.compensatoryLeaves || 0) + 1;
//       break;
      
//     case "Leave Without Pay(LWP)":
//       employee.unpaidLeavesTaken = Math.max(0, (employee.unpaidLeavesTaken || 0) - daysToRestore);
//       break;
//   }
  
//   await employee.save();

//   // Notify employee with rejection reason
//   const rejectionMessage = remarks && remarks !== "N/A" 
//     ? `Your leave request from ${leave.fullDay.from.toISOString().split("T")[0]} was rejected. Reason: ${remarks}`
//     : `Your leave request from ${leave.fullDay.from.toISOString().split("T")[0]} was rejected by ${user.name}`;
    
//   await Notification.create({
//     userId: leave.employee.employeeId || leave.employee._id.toString(),
//     message: rejectionMessage,
//   });
  
//   if (global._io) {
//     global._io.to(leave.employee.employeeId || leave.employee._id.toString()).emit("notification", {
//       message: rejectionMessage,
//     });
//   }
  
//   // Notify charge person about rejection
//   if (leave.chargeGivenTo) {
//     const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
//     if (chargeEmployee) {
//       await Notification.create({
//         userId: chargeEmployee.employeeId || chargeEmployee._id.toString(),
//         message: `Leave request from ${leave.name} for which you were assigned charge has been rejected`,
//       });
      
//       if (global._io) {
//         global._io.to(chargeEmployee.employeeId || chargeEmployee._id.toString()).emit("notification", {
//           message: `Leave request from ${leave.name} for which you were assigned charge has been rejected`,
//         });
//       }
//     }
//   }
// }
//     await leave.save();
//     await Audit.create({
//       user: user.employeeId || user._id.toString(),
//       action: `${status} Leave`,
//       details: `${status} leave for ${leave.name} from ${leave.fullDay.from.toISOString().split("T")[0]}`,
//     });

//     res.status(200).json({ message: `Leave ${status.toLowerCase()} successfully` });
//   } catch (err) {
//     console.error("Leave approval error:", err.stack);
//     res.status(500).json({ message: "Server error", error: err.message });
//   }
// });

router.get("/", auth, async (req, res) => {
  console.log('GET /api/leaves route hit');
  console.log('Request user ID:', req.user.id);
  try {
    const user = await Employee.findById(req.user.id).populate("department");
    if (!user) {
      console.log('User not found for ID:', req.user.id);
      return res.status(404).json({ message: "User not found" });
    }
    console.log('Found user:', user);

    let query = {};

    if (user.role === "Admin") {
      console.log('Admin role detected, fetching all leaves');
      query = {};
    } else if (user.role === "HOD") {
      console.log('HOD role detected, fetching leaves for department:', user.department._id);
      query = { department: user.department._id };
    } else {
      console.log('Employee role detected, fetching leaves for user:', user._id);
      query = { employee: user._id };
    }

    const leaves = await Leave.find(query)
      .populate("employee", "name employeeId designation")
      .populate("chargeGivenTo", "name employeeId")
      .populate("approvalChain.approver", "name employeeId")
      .populate("department", "name")
    .select(
  "_id employeeId employee name designation department genre leaveType fullDay fromDuration fromSession reason chargeGivenTo emergencyContact compensatoryEntryId projectDetails restrictedHoliday medicalCertificate compositeLeaveId approvalChain approvedDates rejectedDates leaveBalanceBreakdown statusHistory status cancellationReason cancelledAt cancelledBy createdAt updatedAt __v"
);

    console.log('Leaves fetched, count:', leaves.length);
    res.json({ leaves });
  } catch (err) {
    console.error("Fetch leaves error:", err.stack);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

router.get("/my-approvals", auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    console.log("User ID being queried:", req.user.id);
    console.log("User document:", user);

    const leaves = await Leave.find({
      "approvalChain.approver": new mongoose.Types.ObjectId(req.user.id)
    })
      .populate("employee", "name employeeId")
      .populate("chargeGivenTo", "name employeeId")
      .populate("approvalChain.approver", "name employeeId level");

    console.log("Raw leaves data:", leaves);
    if (!leaves || leaves.length === 0) {
      console.log("No matching leaves found for user:", req.user.id);
    } else {
      console.log("Matching leaves count:", leaves.length);
      leaves.forEach(leave => {
        console.log("Leave ID:", leave._id, "Approval Chain:", leave.approvalChain);
      });
    }

    res.json({ leaves });
  } catch (err) {
    console.error("Fetch approvals error:", err.stack);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

// Helper functions
function isSameMonth(date1, date2) {
  return date1.getMonth() === date2.getMonth() && date1.getFullYear() === date2.getFullYear();
}

function calculateDays(daysList) {
  return daysList.reduce((sum, d) => {
    if (d.duration === 'full') return sum + 1;
    if (d.duration === 'half') return sum + 0.5;
    if (d.duration === 'short') return sum + 0.25;
    return sum;
  }, 0);
}

const fixedHolidays = [
  new Date(2025, 0, 26), // Republic Day
  new Date(2025, 2, 14), // Holi (approx)
  new Date(2025, 7, 15), // Independence Day
  new Date(2025, 9, 2), // Gandhi Jayanti
  new Date(2025, 9, 21), // Dussehra (approx)
  new Date(2025, 9, 22), // Diwali (approx)
  new Date(2025, 10, 5), // Christmas
];

//const isHoliday = (date) => date.getDay() === 0 || fixedHolidays.some(h => h.toDateString() === date.toDateString());

function getLeaveDays(leave) {
  const days = [];
  const fromDate = new Date(leave.fullDay.from);
  const toDate = leave.fullDay.to ? new Date(leave.fullDay.to) : fromDate;
  
  // Reset time to midnight for accurate date comparison
  fromDate.setUTCHours(0, 0, 0, 0);
  toDate.setUTCHours(0, 0, 0, 0);
  
  let current = new Date(fromDate);

  while (current <= toDate) {
    const isFromOrToDate = current.getTime() === fromDate.getTime() || 
                           current.getTime() === toDate.getTime();
    
    // NEW: Only include working days for regular leaves
    // Exclude Sundays and holidays unless it's Medical or Restricted Holiday type
   // In the loop, current.getDay() needs UTC day:
const isWorkingDay = current.getUTCDay() !== 0 && !FIXED_HOLIDAYS_STR.includes(current.toISOString().split("T")[0]);
    const allowNonWorkingDay = ["Medical", "Restricted Holidays"].includes(leave.leaveType);
    
    if (isWorkingDay || (allowNonWorkingDay && isFromOrToDate)) {
      let duration = 'full';
      let session = '';
      
      if (current.getTime() === fromDate.getTime()) {
        duration = leave.fullDay.fromDuration || 'full';
        session = leave.fullDay.fromSession || '';
      } else if (current.getTime() === toDate.getTime() && leave.fullDay.to) {
        duration = leave.fullDay.toDuration || 'full';
        session = leave.fullDay.toSession || '';
      }
      
      days.push({
        date: current.toISOString().split('T')[0],
        duration,
        session
      });
    }
    current.setDate(current.getDate() + 1);
  }
  return days;
}

// REPLACE the existing router.delete("/:id", ...) with this improved version:
router.delete("/:id", auth, async (req, res) => {
  try {
    const leave = await Leave.findById(req.params.id)
      .populate("employee chargeGivenTo");
    
    if (!leave) return res.status(404).json({ message: "Leave not found" });

    const user = await Employee.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Only the employee who applied can cancel
    if (leave.employee._id.toString() !== user._id.toString()) {
      return res.status(403).json({ message: "Not authorized to cancel this leave" });
    }

    // Cannot cancel if fully rejected
    const isFullyRejected = leave.approvalChain.every(chain => 
      chain.status === "Rejected" || chain.status === "N/A"
    );
    
    if (isFullyRejected) {
      return res.status(400).json({ message: "Cannot cancel a rejected leave" });
    }

    // Get cancellation reason from request body
    const { cancellationReason } = req.body;
    if (!cancellationReason || cancellationReason.trim() === "") {
      return res.status(400).json({ message: "Cancellation reason is required" });
    }

    // Update status to "Cancelled"
    leave.status = "Cancelled";
    leave.cancellationReason = cancellationReason;
    leave.cancelledAt = new Date();
    leave.cancelledBy = user._id;

    // Update approval chain: Pending → N/A, others remain same
    leave.approvalChain.forEach(chain => {
      if (chain.status === "Pending") {
        chain.status = "N/A";
        chain.remarks = "Leave cancelled by employee";
      }
    });

    // Restore leave balance based on leaveBalanceBreakdown
    const employee = await Employee.findById(leave.employee._id);
    const breakdown = leave.leaveBalanceBreakdown || { clDays: 0, lwpDays: 0, totalDays: 0 };

    if (breakdown.clDays > 0) {
      employee.paidLeaves = (employee.paidLeaves || 0) + breakdown.clDays;
    }

    if (breakdown.lwpDays > 0) {
      employee.unpaidLeavesTaken = Math.max(0, (employee.unpaidLeavesTaken || 0) - breakdown.lwpDays);
    }

    switch (leave.leaveType) {
      case "Medical":
        employee.medicalLeaves = (employee.medicalLeaves || 0) + breakdown.totalDays;
        break;
      case "Restricted Holidays":
        employee.restrictedHolidays = (employee.restrictedHolidays || 0) + 1;
        break;
      case "Compensatory":
        const entry = employee.compensatoryAvailable.id(leave.compensatoryEntryId);
        if (entry) {
          entry.status = "Available";
          employee.compensatoryLeaves = (employee.compensatoryLeaves || 0) + 1;
        }
        break;
    }

    await employee.save();
    
    // === NOTIFY CHARGE PERSON ===
    if (leave.chargeGivenTo) {
      const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
      if (chargeEmployee) {
        const chargeUserId = chargeEmployee.employeeId || chargeEmployee._id.toString();
        
        // Format date range for notification
        const fromDate = new Date(leave.fullDay.from).toISOString().split('T')[0];
        const toDate = leave.fullDay.to ? new Date(leave.fullDay.to).toISOString().split('T')[0] : fromDate;
        const dateRange = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`;
        
        // Create in-app notification
        await Notification.create({
          userId: chargeUserId,
          message: `${user.name} has cancelled their leave request for ${dateRange}. You are no longer assigned charge for this period and can now apply for leave during these dates.`,
          type: "leave_cancelled",
          metadata: {
            cancelledBy: user.name,
            cancelledById: user._id.toString(),
            leaveId: leave._id.toString(),
            fromDate: leave.fullDay.from,
            toDate: leave.fullDay.to,
            fromDuration: leave.fullDay.fromDuration,
            fromSession: leave.fullDay.fromSession,
            toDuration: leave.fullDay.toDuration,
            toSession: leave.fullDay.toSession,
            cancellationReason: cancellationReason
          }
        });
        
        // Socket.io notification
        if (global._io) {
          global._io.to(chargeUserId).emit("notification", {
            message: `${user.name} has cancelled their leave request for ${dateRange}. You are no longer assigned charge for this period and can now apply for leave during these dates.`,
            type: "leave_cancelled",
            metadata: {
              cancelledBy: user.name,
              cancelledById: user._id.toString(),
              leaveId: leave._id.toString(),
              fromDate: leave.fullDay.from,
              toDate: leave.fullDay.to,
              fromDuration: leave.fullDay.fromDuration,
              fromSession: leave.fullDay.fromSession,
              toDuration: leave.fullDay.toDuration,
              toSession: leave.fullDay.toSession,
              cancellationReason: cancellationReason
            }
          });
        }

        // 🔔 FCM Push to Charge Person
        if (chargeEmployee.fcmToken) {
          console.log(`📤 Sending FCM to Charge Person (${chargeEmployee.name}): Leave cancelled by ${user.name}`);
          await sendPushNotification(
            chargeEmployee.fcmToken,
            "Leave Cancelled - Charge Released",
            `${user.name} cancelled their leave for ${dateRange}. You can now apply for leave during this period.`,
            {
              type: "leave_cancelled_charge_released",
              leaveId: leave._id.toString(),
              cancelledBy: user.name,
              dateRange: dateRange,
              cancellationReason: cancellationReason
            }
          );
        }
      }
    }

    // === NOTIFY PENDING APPROVERS ===
    for (const chainItem of leave.approvalChain) {
      if (chainItem.status === "N/A") { // These were pending before cancellation
        const approverEmployee = await Employee.findById(chainItem.approver).lean();
        if (approverEmployee) {
          const approverUserId = approverEmployee.employeeId || approverEmployee._id.toString();
          
          // In-app notification
          await Notification.create({
            userId: approverUserId,
            message: `${user.name} cancelled leave request for ${new Date(leave.fullDay.from).toISOString().split('T')[0]}. Reason: ${cancellationReason}`,
          });

          // Socket.io notification
          if (global._io) {
            global._io.to(approverUserId).emit("notification", {
              message: `${user.name} cancelled leave request for ${new Date(leave.fullDay.from).toISOString().split('T')[0]}. Reason: ${cancellationReason}`,
            });
          }

          // 🔔 FCM Push to Pending Approvers
          if (approverEmployee.fcmToken) {
            console.log(`📤 Sending FCM to Approver (${approverEmployee.name}): Leave cancelled by ${user.name}`);
            await sendPushNotification(
              approverEmployee.fcmToken,
              "Leave Request Cancelled",
              `${user.name} cancelled their leave request. Reason: ${cancellationReason}`,
              {
                type: "leave_cancelled_pending_approval",
                leaveId: leave._id.toString(),
                cancelledBy: user.name,
                cancellationReason: cancellationReason
              }
            );
          }
        }
      }
    }

    // === NOTIFY HR ===
    const hrEmployee = await Employee.findOne({ employeeId: "123456" }).lean();
    if (hrEmployee) {
      const hrUserId = hrEmployee.employeeId || hrEmployee._id.toString();
      
      // In-app notification
      await Notification.create({
        userId: hrUserId,
        message: `${user.name} (${user.employeeId}) cancelled their ${leave.leaveType} leave. Reason: ${cancellationReason}`,
      });

      // Socket.io notification
      if (global._io) {
        global._io.to(hrUserId).emit("notification", {
          message: `${user.name} (${user.employeeId}) cancelled their ${leave.leaveType} leave. Reason: ${cancellationReason}`,
        });
      }

      // 🔔 FCM Push to HR
      if (hrEmployee.fcmToken) {
        console.log(`📤 Sending FCM to HR (${hrEmployee.name}): Leave cancelled by ${user.name}`);
        await sendPushNotification(
          hrEmployee.fcmToken,
          "Leave Cancelled",
          `${user.name} (${user.employeeId}) cancelled ${leave.leaveType} leave.`,
          {
            type: "leave_cancelled_hr_notification",
            leaveId: leave._id.toString(),
            employeeId: user.employeeId,
            employeeName: user.name,
            leaveType: leave.leaveType,
            cancellationReason: cancellationReason
          }
        );
      }
    }

    // === AUDIT LOG ===
    await Audit.create({
      user: user.employeeId || user._id.toString(),
      action: "Cancelled Leave",
      details: `Cancelled ${leave.leaveType} leave. Reason: ${cancellationReason}`,
    });

    await leave.save(); // Save instead of delete

    res.status(200).json({ 
      message: "Leave cancelled successfully",
      restoredBalance: {
        clDays: breakdown.clDays,
        lwpDays: breakdown.lwpDays
      },
      updatedLeave: {
        _id: leave._id,
        status: leave.status,
        cancellationReason: leave.cancellationReason,
        cancelledAt: leave.cancelledAt,
        approvalChain: leave.approvalChain
      }
    });
  } catch (err) {
    console.error("Leave cancellation error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

// ADD THIS ROUTE TO YOUR EXISTING leaves.js routes file

// Same-day leave extension route
router.put("/:id/extend", auth, role(["Employee", "HOD", "Admin"]), async (req, res) => {
  try {
    const leave = await Leave.findById(req.params.id)
      .populate("employee chargeGivenTo");
    
    if (!leave) return res.status(404).json({ message: "Leave not found" });

    const user = await Employee.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Only the employee who applied can extend
    if (leave.employee._id.toString() !== user._id.toString()) {
      return res.status(403).json({ message: "Not authorized to extend this leave" });
    }

    // Cannot extend if cancelled or rejected
    if (leave.status === 'Cancelled') {
      return res.status(400).json({ message: "Cannot extend a cancelled leave" });
    }

    const hasAnyRejection = leave.approvalChain.some(chain => 
      chain.status === "Rejected"
    );
    if (hasAnyRejection) {
      return res.status(400).json({ message: "Cannot extend a rejected leave" });
    }

    // Must be pending approval
    const isPending = leave.approvalChain.some(chain => chain.status === 'Pending');
    if (!isPending) {
      return res.status(400).json({ message: "Can only extend pending leaves" });
    }

    // Must be for today only
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const leaveDate = new Date(leave.fullDay.from);
    leaveDate.setHours(0, 0, 0, 0);
    
    if (leaveDate.getTime() !== today.getTime()) {
      return res.status(400).json({ message: "Can only extend today's leave" });
    }

    // Must be single day
    if (leave.fullDay.to) {
      return res.status(400).json({ message: "Can only extend single-day leaves" });
    }

    const { newDuration, remarks } = req.body;
    const currentDuration = leave.fullDay.fromDuration;
    const currentSession = leave.fullDay.fromSession;

    // Validation based on current duration
    let additionalDays = 0;
    let isValidExtension = false;

    if (currentDuration === 'short') {
      if (newDuration === 'half') {
        additionalDays = 0.25;
        isValidExtension = true;
      } else if (newDuration === 'full') {
        additionalDays = 0.75;
        isValidExtension = true;
      }
    } else if (currentDuration === 'half' && currentSession === 'forenoon') {
      if (newDuration === 'full') {
        additionalDays = 0.5;
        isValidExtension = true;
      }
    }

    if (!isValidExtension) {
      return res.status(400).json({ 
        message: "Invalid extension type for current leave duration" 
      });
    }

    // Calculate new balance breakdown
    const employee = await Employee.findById(leave.employee._id);
    const newBreakdown = {
      clDays: 0,
      lwpDays: 0,
      totalDays: leave.leaveBalanceBreakdown.totalDays + additionalDays
    };

    // Deduct additional days from balance
    if (leave.leaveType === "Casual or LWP" || leave.leaveType === "Emergency") {
      const availableCL = employee.paidLeaves || 0;
      if (availableCL >= additionalDays) {
        // Deduct from CL
        await employee.deductPaidLeaves(leaveDate, leaveDate, leave.leaveType, additionalDays);
        newBreakdown.clDays = leave.leaveBalanceBreakdown.clDays + additionalDays;
        newBreakdown.lwpDays = leave.leaveBalanceBreakdown.lwpDays;
      } else {
        // Partial CL, rest LWP
        if (availableCL > 0) {
          await employee.deductPaidLeaves(leaveDate, leaveDate, leave.leaveType, availableCL);
          newBreakdown.clDays = leave.leaveBalanceBreakdown.clDays + availableCL;
        }
        const lwpDays = additionalDays - availableCL;
        await employee.incrementUnpaidLeaves(leaveDate, leaveDate, "LWP", lwpDays);
        newBreakdown.lwpDays = leave.leaveBalanceBreakdown.lwpDays + lwpDays;
      }
    } else {
      return res.status(400).json({ 
        message: "Only Casual/LWP and Emergency leaves can be extended" 
      });
    }

    // Update leave record
    leave.fullDay.fromDuration = newDuration;
    if (newDuration === 'full') {
      leave.fullDay.fromSession = '';
      leave.genre = 'full';
    } else if (newDuration === 'half') {
      leave.genre = 'half';
    }
    
    leave.leaveBalanceBreakdown = newBreakdown;

    // Add extension history
    if (!leave.extensionHistory) {
      leave.extensionHistory = [];
    }
    leave.extensionHistory.push({
      previousDuration: currentDuration,
      previousSession: currentSession,
      newDuration: newDuration,
      additionalDays: additionalDays,
      extendedAt: new Date(),
      remarks: remarks || 'Leave extended by employee'
    });

    await leave.save();

    // Notify approvers about extension
    for (const chainItem of leave.approvalChain) {
      if (chainItem.status === 'Pending') {
        const approverEmployee = await Employee.findById(chainItem.approver).lean();
        if (approverEmployee) {
          await Notification.create({
            userId: approverEmployee.employeeId || approverEmployee._id.toString(),
            message: `${user.name} extended their leave from ${currentDuration} to ${newDuration}. Please review.`,
          });

          if (global._io) {
            global._io.to(approverEmployee.employeeId || approverEmployee._id.toString()).emit("notification", {
              message: `${user.name} extended their leave from ${currentDuration} to ${newDuration}. Please review.`,
            });
          }

          // FCM notification
          if (approverEmployee.fcmToken) {
            await sendPushNotification(
              approverEmployee.fcmToken,
              "Leave Extended",
              `${user.name} extended their leave to ${newDuration}. Please review.`,
              {
                type: "leave_extended",
                leaveId: leave._id.toString(),
                employeeName: user.name,
                newDuration: newDuration
              }
            );
          }
        }
      }
    }

    // Audit log
    await Audit.create({
      user: user.employeeId || user._id.toString(),
      action: "Extended Leave",
      details: `Extended leave from ${currentDuration} to ${newDuration}`,
    });

    res.status(200).json({ 
      message: "Leave extended successfully",
      updatedLeave: {
        _id: leave._id,
        duration: newDuration,
        additionalDays: additionalDays,
        newBalance: newBreakdown
      }
    });

  } catch (err) {
    console.error("Leave extension error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

// NEW ROUTE: HR view of CEO's approval requests
router.get("/ceo-panel-for-hr", auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    // Only HR can access this
    if (user.employeeId !== "123456") {
      return res.status(403).json({ message: "Only HR can access CEO panel view" });
    }

    // Find CEO
    const ceo = await Employee.findOne({ loginType: 'CEO' });
    if (!ceo) {
      return res.status(404).json({ message: "CEO not found in system" });
    }

    console.log("CEO ID:", ceo._id);

    // Find all leaves where CEO is in approval chain
    const leaves = await Leave.find({
      "approvalChain.approver": ceo._id
    })
      .populate("employee", "name employeeId")
      .populate("chargeGivenTo", "name employeeId")
      .populate("approvalChain.approver", "name employeeId level loginType")
      .sort({ createdAt: -1 }); // Newest first

    console.log(`Found ${leaves.length} leaves in CEO's approval chain`);

    res.json({ leaves, ceoInfo: { name: ceo.name, employeeId: ceo.employeeId } });
  } catch (err) {
    console.error("Fetch CEO panel for HR error:", err.stack);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

export default router;