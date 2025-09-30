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

    const istOffsetMs = 5.5 * 60 * 60 * 1000; // IST offset in milliseconds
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
          const leaveStart = new Date(segment.fullDay.from + "T00:00:00Z");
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
            leaveEnd = new Date(segment.fullDay.to + "T00:00:00Z");
            if (isNaN(leaveEnd.getTime())) throw new Error("Invalid to date");
            if (!["full", "half", "short"].includes(toDuration)) {
              throw new Error("Invalid toDuration");
            }
            if ((toDuration === "half" || toDuration === "short") && !["forenoon", "afternoon", "morning", "evening"].includes(toSession)) {
              throw new Error("Invalid toSession");
            }
            if ((toDuration === "half" || toDuration === "short") && !toSession) {
              throw new Error("toSession is required for half/short-day toDuration");
            }

            let current = new Date(leaveStart);
            current.setHours(0, 0, 0, 0);
            leaveEnd.setHours(0, 0, 0, 0);
            while (current <= leaveEnd) {
              totalDays += 1;
              if (!isHoliday(current) || ["Medical", "Restricted Holidays"].includes(segment.leaveType)) {
                if (current.toISOString().split("T")[0] === leaveStart.toISOString().split("T")[0]) {
                  workingDays += fromDuration === "full" ? 1 : fromDuration === "half" ? 0.5 : 0.25;
                } else if (current.toISOString().split("T")[0] === leaveEnd.toISOString().split("T")[0] && segment.fullDay.to) {
                  workingDays += toDuration === "full" ? 1 : toDuration === "half" ? 0.5 : 0.25;
                } else {
                  workingDays += 1;
                }
              }
              current.setDate(current.getDate() + 1);
            }
            segmentDays = workingDays;
          } else {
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
            if (totalDays > 3) {
              throw new Error("Maximum 3 days allowed, including Sundays and holidays");
            }
            if (workingDays > 3) {
              throw new Error("Maximum 3 working days allowed");
            }
            const startDay = leaveStart.getDay();
            if (totalDays === 3 && !isHoliday(leaveStart) && !isHoliday(leaveEnd)) {
              if (
                (startDay === 1 && leaveEnd.toISOString().split("T")[0] === new Date(leaveStart.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]) ||
                (startDay === 4 && leaveEnd.toISOString().split("T")[0] === new Date(leaveStart.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0])
              ) {
                throw new Error("Cannot take Monday-Tuesday-Wednesday or Thursday-Friday-Saturday in a stretch");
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

       // Around line 280-295, REPLACE the overlapping leaves check:
const overlappingLeaves = await Leave.find({
  employee: user._id,
  status: { $ne: "Rejected" },  // CHANGE THIS LINE TO:
  status: "Approved",  // Only check for approved leaves, not rejected ones
  $or: [
    { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } },
    { "fullDay.to": { $lte: leaveEnd, $gte: leaveStart } },
    { $and: [{ "fullDay.from": { $lte: leaveStart } }, { "fullDay.to": { $gte: leaveEnd } }] },
    { $and: [{ "fullDay.to": null }, { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } }] },
  ],
});
          if (overlappingLeaves.length > 0) {
            throw new Error(`Leave already applied for overlapping dates: ${overlappingLeaves.map((l) => l.fullDay.from.toISOString().split("T")[0]).join(", ")}`);
          }

          const overlappingChargeAssignments = await Leave.find({
            chargeGivenTo: user._id,
            status: { $ne: "Rejected" },
            $or: [
              { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } },
              { "fullDay.to": { $lte: leaveEnd, $gte: leaveStart } },
              { $and: [{ "fullDay.from": { $lte: leaveStart } }, { "fullDay.to": { $gte: leaveEnd } }] },
              { $and: [{ "fullDay.to": null }, { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } }] },
            ],
          });
          if (!segment.isEmergency && overlappingChargeAssignments.length > 0) {
            throw new Error("Cannot apply non-Emergency leave while assigned as Charge Given To");
          }

          const chargeGivenToEmployee = await Employee.findById(chargeGivenTo);
          if (!chargeGivenToEmployee) {
            throw new Error("Charge Given To employee not found");
          }

          const overlappingChargeLeaves = await Leave.find({
            chargeGivenTo: chargeGivenTo,
            status: { $in: ["Approved"] },
            $or: [
              { "fullDay.from": { $gte: leaveStart, $lte: leaveEnd } },
              { "fullDay.to": { $gte: leaveStart, $lte: leaveEnd } },
              { $and: [{ "fullDay.from": { $lte: leaveStart } }, { "fullDay.to": { $gte: leaveEnd } }] },
              { $and: [{ "fullDay.to": null }, { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } }] },
            ],
          });
          if (overlappingChargeLeaves.length > 0) {
            throw new Error(`Charge Given To is already assigned to another leave on ${overlappingChargeLeaves.map((l) => l.fullDay.from.toISOString().split("T")[0]).join(", ")}`);
          }

          const chargePersonLeaves = await Leave.find({
            employee: chargeGivenTo,
            status: { $ne: "Rejected" },
            $or: [
              { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } },
              { "fullDay.to": { $lte: leaveEnd, $gte: leaveStart } },
              { $and: [{ "fullDay.from": { $lte: leaveStart } }, { "fullDay.to": { $gte: leaveEnd } }] },
              { $and: [{ "fullDay.to": null }, { "fullDay.from": { $lte: leaveEnd, $gte: leaveStart } }] },
            ],
          });
          if (chargePersonLeaves.length > 0) {
            throw new Error("Charge Given To is on leave during the requested period");
          }

          const approvalChain = user.approvalChain.map((chainItem) => ({
            approver: chainItem.approver,
            status: "Pending",
            remarks: "N/A",
          }));

          if (approvalChain.length === 0) {
            throw new Error("No approval chain defined for employee");
          }

          const newLeave = new Leave({
            employeeId: user.employeeId,
            employee: user._id,
            name: user.name,
            designation: user.designation,
            department: user.department,
            genre,
            leaveType: segment.leaveType,
            fullDay: {
              from: leaveStart,
              to: segment.fullDay.to ? leaveEnd : undefined,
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
            originalPaidLeaves: user.paidLeaves,
            originalMedicalLeaves: user.medicalLeaves,
            originalRestrictedHolidays: user.restrictedHolidays,
            originalCompensatoryLeaves: user.compensatoryLeaves,
          });

          if (segment.medicalCertificate) {
            const fileId = await uploadToGridFS(segment.medicalCertificate);
            newLeave.medicalCertificate = fileId;
          }

          const employee = await Employee.findById(user._id);
          let daysToDeduct = segmentDays;

          if (genre === "multiple" && totalWorkingDays > 3) {
            throw new Error("Total working days across all segments cannot exceed 3");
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

      // Set canApplyEmergencyLeave to false if any segment is emergency
      if (leaveSegments.some((segment) => segment.isEmergency)) {
        const employee = await Employee.findById(user._id);
        employee.canApplyEmergencyLeave = false;
        employee.lastEmergencyLeaveToggle = new Date();
        await employee.save();
      }

   // After savedLeaves.push(savedLeave) - REPLACE existing notification loop
for (const leave of savedLeaves) {
  // Only notify Level 1 approver (first in approval chain)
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

  // Notify charge given to person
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

      // After the for-loop and savedLeaves.push(savedLeave)...
// Check if any segment was emergency and disable the toggle if so
const hasEmergency = leaveSegments.some(segment => segment.isEmergency);
if (hasEmergency) {
  const employee = await Employee.findById(user._id);
  if (employee) {
    employee.canApplyEmergencyLeave = false;
    await employee.save();
  }
}

      res.status(201).json({ message: "Leave applied successfully", leaves: savedLeaves });
    } catch (err) {
      console.error("Leave submission error:", err.stack);
      res.status(500).json({ message: "Server error", error: err.message });
    }
  }
);

router.put("/:id/approve", auth, async (req, res) => {
  try {
    const leave = await Leave.findById(req.params.id).populate("employee chargeGivenTo");
    if (!leave) return res.status(404).json({ message: "Leave not found" });

    const user = await Employee.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    const { status, remarks } = req.body;
    if (!["Approved", "Rejected"].includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    const currentApproverIndex = leave.approvalChain.findIndex(
      (chain) => chain.approver.toString() === user._id.toString() && chain.status === "Pending"
    );
    if (currentApproverIndex === -1) {
      return res.status(403).json({ message: "Not authorized to approve this leave" });
    }

    leave.approvalChain[currentApproverIndex].status = status;
    leave.approvalChain[currentApproverIndex].remarks = remarks || "N/A";

    if (status === "Rejected") {
      leave.status = "Rejected";
      const employee = await Employee.findById(leave.employee._id);
      
      let daysToRestore = 0;
      const leaveStart = new Date(leave.fullDay.from);
      const leaveEnd = leave.fullDay.to ? new Date(leave.fullDay.to) : leaveStart;
      leaveStart.setHours(0, 0, 0, 0);
      leaveEnd.setHours(0, 0, 0, 0);

      let current = new Date(leaveStart);
      while (current <= leaveEnd) {
        if (!isHoliday(current) || ["Medical", "Restricted Holidays"].includes(leave.leaveType)) {
          if (current.toISOString().split("T")[0] === leaveStart.toISOString().split("T")[0]) {
            daysToRestore += leave.fullDay.fromDuration === "full" ? 1 : 
                            leave.fullDay.fromDuration === "half" ? 0.5 : 0.25;
          } else if (current.toISOString().split("T")[0] === leaveEnd.toISOString().split("T")[0] && leave.fullDay.to) {
            daysToRestore += leave.fullDay.toDuration === "full" ? 1 : 
                            leave.fullDay.toDuration === "half" ? 0.5 : 0.25;
          } else {
            daysToRestore += 1;
          }
        }
        current.setDate(current.getDate() + 1);
      }

      if (isNaN(daysToRestore)) daysToRestore = 0;

      switch (leave.leaveType) {
        case "Casual or LWP":
        case "Emergency":
          const originalPaidDeduction = Math.min(leave.originalPaidLeaves || 0, daysToRestore);
          const originalUnpaidDeduction = daysToRestore - originalPaidDeduction;
          employee.paidLeaves = (employee.paidLeaves || 0) + originalPaidDeduction;
          if (originalUnpaidDeduction > 0) {
            employee.unpaidLeavesTaken = Math.max(0, (employee.unpaidLeavesTaken || 0) - originalUnpaidDeduction);
          }
          break;
        case "Medical":
          employee.medicalLeaves = (employee.medicalLeaves || 0) + daysToRestore;
          break;
        case "Restricted Holidays":
          employee.restrictedHolidays = (employee.restrictedHolidays || 0) + 1;
          break;
        case "Compensatory":
          const entry = employee.compensatoryAvailable.id(leave.compensatoryEntryId);
          if (entry) entry.status = "Available";
          employee.compensatoryLeaves = (employee.compensatoryLeaves || 0) + 1;
          break;
        case "Leave Without Pay(LWP)":
          employee.unpaidLeavesTaken = Math.max(0, (employee.unpaidLeavesTaken || 0) - daysToRestore);
          break;
      }
      
      await employee.save();

      const rejectionMessage = remarks && remarks !== "N/A" 
        ? `Your leave request from ${leave.fullDay.from.toISOString().split("T")[0]} was rejected. Reason: ${remarks}`
        : `Your leave request from ${leave.fullDay.from.toISOString().split("T")[0]} was rejected by ${user.name}`;
        
      await Notification.create({
        userId: leave.employee.employeeId || leave.employee._id.toString(),
        message: rejectionMessage,
      });
      
      if (global._io) {
        global._io.to(leave.employee.employeeId || leave.employee._id.toString()).emit("notification", {
          message: rejectionMessage,
        });
      }
      
      if (leave.chargeGivenTo) {
        const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
        if (chargeEmployee) {
          await Notification.create({
            userId: chargeEmployee.employeeId || chargeEmployee._id.toString(),
            message: `Leave request from ${leave.name} for which you were assigned charge has been rejected`,
          });
          
          if (global._io) {
            global._io.to(chargeEmployee.employeeId || chargeEmployee._id.toString()).emit("notification", {
              message: `Leave request from ${leave.name} for which you were assigned charge has been rejected`,
            });
          }
        }
      }
    } else if (status === "Approved") {
      const isFinalApproval = currentApproverIndex === leave.approvalChain.length - 1;
      if (isFinalApproval) {
        leave.status = "Approved";
        const employee = await Employee.findById(leave.employee._id);
        let daysToDeduct = 0;
        const leaveStart = new Date(leave.fullDay.from);
        const leaveEnd = leave.fullDay.to ? new Date(leave.fullDay.to) : leaveStart;
        leaveStart.setHours(0, 0, 0, 0);
        leaveEnd.setHours(0, 0, 0, 0);

        let current = new Date(leaveStart);
        while (current <= leaveEnd) {
          if (!isHoliday(current) || ["Medical", "Restricted Holidays"].includes(leave.leaveType)) {
            let dayFraction = 1;
            if (current.toISOString().split("T")[0] === leaveStart.toISOString().split("T")[0]) {
              dayFraction = leave.fullDay.fromDuration === "full" ? 1 : 
                             leave.fullDay.fromDuration === "half" ? 0.5 : 0.25;
            } else if (current.toISOString().split("T")[0] === leaveEnd.toISOString().split("T")[0] && leave.fullDay.to) {
              dayFraction = leave.fullDay.toDuration === "full" ? 1 : 
                             leave.fullDay.toDuration === "half" ? 0.5 : 0.25;
            }
            daysToDeduct += dayFraction;
          }
          current.setDate(current.getDate() + 1);
        }

        if (isNaN(daysToDeduct)) daysToDeduct = 0;

        switch (leave.leaveType) {
          case "Casual or LWP":
          case "Emergency":
            if (employee.paidLeaves >= daysToDeduct) {
              employee.paidLeaves -= daysToDeduct;
            } else {
              const remainingPaid = employee.paidLeaves || 0;
              employee.paidLeaves = 0;
              const unpaidDays = daysToDeduct - remainingPaid;
              await employee.incrementUnpaidLeaves(leaveStart, leaveEnd, leave.leaveType, unpaidDays);
            }
            break;
          case "Medical":
            await employee.deductMedicalLeaves(leave, daysToDeduct);
            break;
          case "Restricted Holidays":
            await employee.deductRestrictedHolidays();
            break;
          case "Compensatory":
            const entry = employee.compensatoryAvailable.id(leave.compensatoryEntryId);
            if (entry) entry.status = "Used";
            await employee.deductCompensatoryLeaves(leave.compensatoryEntryId);
            break;
          case "Leave Without Pay(LWP)":
            await employee.incrementUnpaidLeaves(leaveStart, leaveEnd, leave.leaveType, daysToDeduct);
            break;
        }
        await employee.save();

        const approvalMessage = `Your leave request from ${leave.fullDay.from.toISOString().split("T")[0]} has been approved by ${user.name}`;
        await Notification.create({
          userId: leave.employee.employeeId || leave.employee._id.toString(),
          message: approvalMessage,
        });
        if (global._io) {
          global._io.to(leave.employee.employeeId || leave.employee._id.toString()).emit("notification", {
            message: approvalMessage,
          });
        }

        if (leave.chargeGivenTo) {
          const chargeEmployee = await Employee.findById(leave.chargeGivenTo).lean();
          if (chargeEmployee) {
            await Notification.create({
              userId: chargeEmployee.employeeId || chargeEmployee._id.toString(),
              message: `Leave request from ${leave.name} for which you are assigned charge has been approved`,
            });
            if (global._io) {
              global._io.to(chargeEmployee.employeeId || chargeEmployee._id.toString()).emit("notification", {
                message: `Leave request from ${leave.name} for which you are assigned charge has been approved`,
              });
            }
          }
        }
      } else {
        const nextApprover = leave.approvalChain[currentApproverIndex + 1].approver;
        const nextApproverEmployee = await Employee.findById(nextApprover).lean();
        if (nextApproverEmployee) {
          const userIdForNotification = nextApproverEmployee.employeeId || nextApproverEmployee._id.toString();
          await Notification.create({
            userId: userIdForNotification,
            message: `New leave request from ${leave.name} (${leave.employeeId}) awaiting your approval`,
          });
          if (global._io) {
            global._io.to(userIdForNotification).emit("notification", {
              message: `New leave request from ${leave.name} (${leave.employeeId}) awaiting your approval`,
            });
          }
        }
      }
    }

    await leave.save();
    await Audit.create({
      user: user.employeeId || user._id.toString(),
      action: `${status} Leave`,
      details: `${status} leave for ${leave.name} from ${leave.fullDay.from.toISOString().split("T")[0]}`,
    });

    res.status(200).json({ message: `Leave ${status.toLowerCase()} successfully` });
  } catch (err) {
    console.error("Leave approval error:", err.stack);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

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
        "_id employeeId employee name designation department genre leaveType fullDay fromDuration fromSession reason chargeGivenTo emergencyContact compensatoryEntryId projectDetails restrictedHoliday medicalCertificate compositeLeaveId approvalChain approvedDates rejectedDates createdAt updatedAt __v"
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
  let current = new Date(fromDate);

  while (current <= toDate) {
    if (!isHoliday(current)) {
      let duration = 'full';
      let session = '';
      if (current.getTime() === fromDate.getTime()) {
        duration = leave.fullDay.fromDuration || 'full';
        session = leave.fullDay.fromSession || '';
      } else if (current.getTime() === toDate.getTime()) {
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

export default router;