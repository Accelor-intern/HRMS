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

const router = express.Router();
const FIXED_HOLIDAYS = [
  new Date(2025, 9, 2), // Gandhi Jayanti
  new Date(2025, 9, 21), // Vishwakarma Jayanti
  new Date(2025, 9, 22), // Diwali
  new Date(2025, 10, 5), // Guru Nanak Jayanti
];

const RH_DATES = [
  new Date(2025, 9, 9), // Karva Chauth
  new Date(2025, 11, 25), // Christmas
];

const isHoliday = (date) => {
  const dateStr = date.toISOString().split("T")[0];
  const FIXED_HOLIDAYS = [
    "2025-01-26", // Republic Day
    "2025-03-14", // Holi
    "2025-08-15", // Independence Day
    "2025-10-02", // Gandhi Jayanti
    "2025-10-21", // Diwali
    "2025-10-22", // Vishwakarma Jayanti
    "2025-11-05", // Guru Nanak Jayanti
  ];
  return date.getDay() === 0 || FIXED_HOLIDAYS.includes(dateStr);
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
      const user = await Employee.findById(req.user.id).populate("approvalChain.approver");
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
        new Date("2025-10-09T00:00:00Z"),
        new Date("2025-12-25T00:00:00Z"),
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
    leaveStart.setHours(0, 0, 0, 0);
    leaveEnd.setHours(0, 0, 0, 0);

    // Multi-day leave calculation
    let current = new Date(leaveStart);

    while (current <= leaveEnd) {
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

          if (segment.isEmergency && leaveStart.toISOString().split("T")[0] !== todayStr) {
            throw new Error("Emergency leave must be for the current date only");
          }
          if (!segment.isEmergency && leaveStart < today) {
            throw new Error("From date must be today or in the future for non-Emergency leave");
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
  
  // Check forbidden consecutive patterns (only if not a valid 4-day scenario)
  if (calendarDaysSpan === 3 && !isValidFourDayScenario && !isHoliday(leaveStart) && !isHoliday(leaveEnd)) {
    const startDay = leaveStart.getDay();
    if (
      (startDay === 1 && leaveEnd.toISOString().split("T")[0] === new Date(leaveStart.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]) ||
      (startDay === 4 && leaveEnd.toISOString().split("T")[0] === new Date(leaveStart.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0])
    ) {
      throw new Error("Cannot take Monday-Tuesday-Wednesday or Thursday-Friday-Saturday in a stretch");
    }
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
  // Special check for October forbidden dates
  if (calendarDaysSpan >= 3) {
    const forbiddenDates = [];
    let current = new Date(leaveStart);
    while (current <= leaveEnd) {
      const dateStr = current.toISOString().split("T")[0];
      if (["2025-10-22", "2025-10-23", "2025-10-24"].includes(dateStr)) {
        forbiddenDates.push(dateStr);
      }
      current.setDate(current.getDate() + 1);
    }
    
    if (forbiddenDates.length === 3) {
      throw new Error("Cannot take 22, 23, and 24 October in a stretch. These dates are restricted.");
    }
  }
}

          if (segment.leaveType === "Restricted Holidays") {
            const restrictedHolidayDate = segment.restrictedHoliday;
            if (!RH_DATES.some((d) => d.toISOString().split("T")[0] === restrictedHolidayDate)) {
              throw new Error("Selected date is not a valid restricted holiday (Karva Chauth or Christmas)");
            }
            if (segment.fullDay.from !== restrictedHolidayDate) {
              throw new Error("Restricted holiday date must match the selected holiday");
            }
            if (segment.fullDay.to && segment.fullDay.to !== segment.fullDay.from) {
              throw new Error("Restricted Holidays must be for a single day");
            }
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
          const employee = await Employee.findById(user._id);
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

          switch (segment.leaveType) {
            case "Casual or LWP":
            case "Emergency":
              if (employee.paidLeaves >= daysToDeduct) {
                await employee.deductPaidLeaves(leaveStart, leaveEnd, segment.leaveType, daysToDeduct);
              } else {
                const remainingPaid = employee.paidLeaves || 0;
                await employee.deductPaidLeaves(leaveStart, leaveEnd, segment.leaveType, remainingPaid);
                const unpaidDays = daysToDeduct - remainingPaid;
                if (isNaN(unpaidDays)) {
                  throw new Error(`Invalid unpaid days calculation: ${daysToDeduct} - ${remainingPaid}`);
                }
                await employee.incrementUnpaidLeaves(leaveStart, leaveEnd, segment.leaveType, unpaidDays);
              }
              break;
            case "Medical":
              if (employee.medicalLeaves >= daysToDeduct) {
                await employee.deductMedicalLeaves(newLeave, daysToDeduct);
              } else {
                throw new Error("Insufficient medical leave balance");
              }
              break;
            case "Restricted Holidays":
              if (employee.restrictedHolidays > 0) {
                await employee.deductRestrictedHolidays();
              } else {
                await employee.incrementUnpaidLeaves(leaveStart, leaveEnd, "LWP", daysToDeduct);
              }
              break;
            case "Compensatory":
              if (segment.compensatoryEntryId) {
                await employee.deductCompensatoryLeaves(segment.compensatoryEntryId);
              } else {
                throw new Error("Compensatory entry ID required");
              }
              break;
            case "Maternity":
              await employee.recordMaternityClaim();
              break;
            case "Paternity":
              await employee.recordPaternityClaim();
              break;
            case "Leave Without Pay(LWP)":
            default:
              await employee.incrementUnpaidLeaves(leaveStart, leaveEnd, segment.leaveType || "Leave Without Pay(LWP)", daysToDeduct);
              break;
          }

          const savedLeave = await newLeave.save();
          savedLeaves.push(savedLeave);
        } catch (error) {
          errors.push({ segmentIndex: index, message: error.message });
        }
      }

      if (errors.length > 0) {
        const employee = await Employee.findById(user._id);
        for (const leave of savedLeaves) {
          if (leave.leaveType === "Casual or LWP" || leave.leaveType === "Emergency") {
            employee.paidLeaves = leave.originalPaidLeaves;
            employee.unpaidLeavesTaken = Math.max(0, (employee.unpaidLeavesTaken || 0) - (leave.originalPaidLeaves - employee.paidLeaves));
          } else if (leave.leaveType === "Medical") {
            employee.medicalLeaves = leave.originalMedicalLeaves;
          } else if (leave.leaveType === "Restricted Holidays") {
            employee.restrictedHolidays = leave.originalRestrictedHolidays;
          } else if (leave.leaveType === "Compensatory") {
            const entry = employee.compensatoryAvailable.id(leave.compensatoryEntryId);
            if (entry) entry.status = "Available";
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

      // **UPDATED: Only notify Level 1 approver**
      for (const leave of savedLeaves) {
        if (leave.approvalChain.length > 0) {
          const level1Approver = leave.approvalChain[0].approver;
          const approverEmployee = await Employee.findById(level1Approver).lean();
          
          if (approverEmployee) {
            const userIdForNotification = approverEmployee.employeeId || approverEmployee._id.toString();
            await Notification.create({
              userId: userIdForNotification,
              message: `New leave request from ${user.name} (${user.employeeId}) awaiting your approval`,
            });
            if (global._io) {
              global._io.to(userIdForNotification).emit("notification", {
                message: `New leave request from ${user.name} (${user.employeeId}) awaiting your approval`,
              });
            }
          }
        }

        const chargeEmployee = await Employee.findById(chargeGivenTo).lean();
        if (chargeEmployee) {
          const chargeUserId = chargeEmployee.employeeId || chargeEmployee._id.toString();
          const dateRangeStr = `from ${leave.fullDay.from.toISOString().split("T")[0]}${
            leave.fullDay.to ? ` to ${leave.fullDay.to.toISOString().split("T")[0]}` : ""
          }`;
          
          await Notification.create({
            userId: chargeUserId,
            message: `You have been assigned charge for ${user.name}'s leave ${dateRangeStr}`,
          });
          if (global._io) {
            global._io.to(chargeUserId).emit("notification", {
              message: `You have been assigned charge for ${user.name}'s leave ${dateRangeStr}`,
            });
          }
        }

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

router.put("/:id/approve", auth, async (req, res) => {
  try {

// ADD THIS DEBUG LOGGING FIRST
    console.log("=== APPROVE REQUEST DEBUG ===");
    console.log("Request body:", JSON.stringify(req.body, null, 2));
    console.log("approvedDates:", req.body.approvedDates);
    console.log("rejectedDates:", req.body.rejectedDates);
    console.log("============================");


    const leave = await Leave.findById(req.params.id)
      .populate("employee chargeGivenTo")
      .populate("approvalChain.approver");
    
    if (!leave) return res.status(404).json({ message: "Leave not found" });

   // Replace the user lookup and authorization check section
const user = await Employee.findById(req.user.id);
if (!user) return res.status(404).json({ message: "User not found" });

console.log("User ID:", user._id.toString());
console.log("User employeeId:", user.employeeId);

    // Check if user is HR (acknowledgment only)
    const isHR = user.employeeId === "123456";
    
    const { approvedDates, rejectedDates, remarks } = req.body;

   const currentApproverIndex = leave.approvalChain.findIndex(
  (chain) => {
    // Compare using _id as string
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
console.log("Current approver index:", currentApproverIndex);

   if (currentApproverIndex === -1) {
  return res.status(403).json({ 
    message: "Not authorized to approve this leave",
    debug: {
      userId: user._id.toString(),
      approvalChain: leave.approvalChain.map(c => c.approver.toString())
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

 console.log("Available dates:", availableDates); // ADD THIS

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
  return res.status(200).json({ message: "Leave acknowledged successfully" });
}
   // Validate requested dates against available dates
// Validate requested dates against available dates
const requestedApproved = (approvedDates || []).map(d => ({
  date: new Date(d.date).toISOString().split('T')[0], // Always convert to YYYY-MM-DD
  duration: d.duration,
  session: d.session || ''
}));

const requestedRejected = (rejectedDates || []).map(d => ({
  date: new Date(d.date).toISOString().split('T')[0], // Always convert to YYYY-MM-DD
  duration: d.duration,
  session: d.session || ''
}));
console.log("Requested approved:", requestedApproved); // ADD THIS
    console.log("Requested rejected:", requestedRejected); // ADD THIS

  // Check if all requested dates exist in available dates
const allRequestedDates = [...requestedApproved, ...requestedRejected];
const invalidDates = allRequestedDates.filter(reqDate => 
  !availableDates.some(avail => avail.date === reqDate.date)
);

   if (invalidDates.length > 0) {
  console.error('Invalid dates detected:', invalidDates);
  console.error('Available dates:', availableDates);
  console.error('Requested dates:', allRequestedDates);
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
  
  // Notify employee who initiated the leave
  await Notification.create({
    userId: leave.employee.employeeId || leave.employee._id.toString(),
    message: `Your leave request has been fully rejected by ${user.name}. Reason: ${remarks}`
  });
  
  // NEW: Notify the person who was assigned charge
  if (leave.chargeGivenTo) {
    const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
    if (chargeEmployee) {
      const chargeUserId = chargeEmployee.employeeId || chargeEmployee._id.toString();
      
      // Format date range for notification
      const fromDate = new Date(leave.fullDay.from).toISOString().split('T')[0];
      const toDate = leave.fullDay.to ? new Date(leave.fullDay.to).toISOString().split('T')[0] : fromDate;
      const dateRange = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`;
      
      await Notification.create({
        userId: chargeUserId,
        message: `The leave request from ${leave.name} for which you were assigned charge (${dateRange}) has been rejected by ${user.name}. You are no longer responsible for this work.`,
        type: "leave_rejected",
        metadata: {
          rejectedBy: user.name,
          rejectedById: user._id.toString(),
          leaveId: leave._id.toString(),
          employeeName: leave.name,
          fromDate: leave.fullDay.from,
          toDate: leave.fullDay.to,
          rejectionReason: remarks
        }
      });
      
      // Emit real-time notification if socket.io is available
      if (global._io) {
        global._io.to(chargeUserId).emit("notification", {
          message: `The leave request from ${leave.name} for which you were assigned charge (${dateRange}) has been rejected by ${user.name}. You are no longer responsible for this work.`,
          type: "leave_rejected",
          metadata: {
            rejectedBy: user.name,
            rejectedById: user._id.toString(),
            leaveId: leave._id.toString(),
            employeeName: leave.name,
            fromDate: leave.fullDay.from,
            toDate: leave.fullDay.to,
            rejectionReason: remarks
          }
        });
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

      await Notification.create({
        userId: leave.employee.employeeId || leave.employee._id.toString(),
        message: actionType === "Partial" 
          ? `Your leave request has been partially approved by ${user.name}. ${requestedRejected.length} date(s) rejected.`
          : `Your leave request has been fully approved by ${user.name}`
      });
    }
    // Forward to next approver
  // Forward to next approver
else {
  // If partially rejected, restore balance for rejected dates
  if (requestedRejected.length > 0) {
    await restoreLeaveBalance(leave, requestedRejected);
    
    // NEW: Notify charge person about partially rejected dates during approval process
    if (leave.chargeGivenTo) {
      const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
      if (chargeEmployee) {
        const chargeUserId = chargeEmployee.employeeId || chargeEmployee._id.toString();
        
        // Format rejected dates for notification
        const rejectedDatesStr = requestedRejected.map(d => d.date).join(", ");
        
        await Notification.create({
          userId: chargeUserId,
          message: `Some dates in the leave request from ${leave.name} for which you were assigned charge have been rejected by ${user.name} (${rejectedDatesStr}). The leave request is still pending further approval.`,
          type: "leave_partially_rejected_pending",
          metadata: {
            rejectedBy: user.name,
            rejectedById: user._id.toString(),
            leaveId: leave._id.toString(),
            employeeName: leave.name,
            rejectedDates: requestedRejected,
            rejectionReason: remarks
          }
        });
        
        if (global._io) {
          global._io.to(chargeUserId).emit("notification", {
            message: `Some dates in the leave request from ${leave.name} for which you were assigned charge have been rejected by ${user.name} (${rejectedDatesStr}). The leave request is still pending further approval.`,
            type: "leave_partially_rejected_pending",
            metadata: {
              rejectedBy: user.name,
              rejectedById: user._id.toString(),
              leaveId: leave._id.toString(),
              employeeName: leave.name,
              rejectedDates: requestedRejected,
              rejectionReason: remarks
            }
          });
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
  }
}

    await leave.save();
    res.status(200).json({ message: `Leave ${actionType.toLowerCase()} successfully` });

  } catch (err) {
    console.error("Leave approval error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

// Helper function to restore balance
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
    const isWorkingDay = !isHoliday(current);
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
    
    // Create detailed notification for charge person
    if (leave.chargeGivenTo) {
      const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
      if (chargeEmployee) {
        const chargeUserId = chargeEmployee.employeeId || chargeEmployee._id.toString();
        
        // Format date range for notification
        const fromDate = new Date(leave.fullDay.from).toISOString().split('T')[0];
        const toDate = leave.fullDay.to ? new Date(leave.fullDay.to).toISOString().split('T')[0] : fromDate;
        const dateRange = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`;
        
        // Create notification that clearly states they can now apply for leave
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
        
        // Emit real-time notification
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
      }
    }

    // Notify pending approvers
    for (const chainItem of leave.approvalChain) {
      if (chainItem.status === "N/A") { // These were pending before
        const approverEmployee = await Employee.findById(chainItem.approver).lean();
        if (approverEmployee) {
          const approverUserId = approverEmployee.employeeId || approverEmployee._id.toString();
          await Notification.create({
            userId: approverUserId,
            message: `${user.name} cancelled leave request for ${new Date(leave.fullDay.from).toISOString().split('T')[0]}. Reason: ${cancellationReason}`,
          });
        }
      }
    }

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


export default router;