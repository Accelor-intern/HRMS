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
router.post(
  "/",
  auth,
  role(["Employee", "HOD", "Admin"]),
  upload.any(),
  async (req, res) => {
    try {
      const user = await Employee.findById(req.user.id).populate('approvalChain.approver');
      if (!user) return res.status(404).json({ message: "Employee not found" });
      if (!user.designation) return res.status(400).json({ message: "Employee designation is required" });
      if (!user.department) return res.status(400).json({ message: "Employee department is required" });

      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const sevenDaysAgo = new Date(today);
      sevenDaysAgo.setDate(today.getDate() - 7);
      const sevenDaysFuture = new Date(today);
      sevenDaysFuture.setDate(today.getDate() + 7);

      console.log("Raw req.body:", req.body);
      console.log("Raw req.files:", req.files);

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

      console.log("Parsed leaveSegments:", leaveSegments);

      if (!leaveSegments.length) {
        return res.status(400).json({ message: "No leave segments provided" });
      }

      if (!reason) return res.status(400).json({ message: "Reason is required" });
      if (!chargeGivenTo) return res.status(400).json({ message: "Charge Given To is required" });
      if (!emergencyContact) return res.status(400).json({ message: "Emergency Contact is required" });
      if (!genre) return res.status(400).json({ message: "Genre is required" });

      (req.files || []).forEach(file => {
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

      const todayStr = today.toISOString().split("T")[0];
      const errors = [];
      const savedLeaves = [];
      let totalLeaveDays = 0;

      const fixedHolidays = [
        new Date(2025, 0, 26), // Republic Day
        new Date(2025, 2, 14), // Holi (approx)
        new Date(2025, 7, 15), // Independence Day
        new Date(2025, 9, 2), // Gandhi Jayanti
        new Date(2025, 9, 21), // Dussehra (approx)
        new Date(2025, 9, 22), // Diwali (approx)
        new Date(2025, 10, 5), // Christmas
      ];

      const isHoliday = (date) => date.getDay() === 0 || fixedHolidays.some(h => h.toDateString() === date.toDateString());

      for (const [index, segment] of leaveSegments.entries()) {
        try {
          segment.isEmergency = !!segment.isEmergency;

          if (!segment.leaveType) throw new Error("Leave Type is required");
          if (!segment.fullDay.from) throw new Error("From date is required");
          if (!/^\d{4}-\d{2}-\d{2}$/.test(segment.fullDay.from)) {
            throw new Error("Invalid from date format");
          }
          const leaveStart = new Date(segment.fullDay.from + 'T00:00:00Z');
          if (isNaN(leaveStart.getTime())) throw new Error("Invalid from date");
          const fromDuration = segment.fullDay.fromDuration || "full";
          const fromSession = segment.fullDay.fromSession || "";
          if (!["full", "half", "short"].includes(fromDuration)) {
            throw new Error("Invalid fromDuration");
          }
          if ((fromDuration === "half" || fromDuration === "short") && !["forenoon", "afternoon", "morning", "midday", "evening"].includes(fromSession)) {
            throw new Error("Invalid fromSession");
          }
          if ((fromDuration === "half" || fromDuration === "short") && !fromSession) {
            throw new Error("fromSession is required for half/short-day");
          }

          let leaveEnd = new Date(leaveStart);
          let toDuration = segment.fullDay.toDuration || "full";
          let toSession = segment.fullDay.toSession || "";
          let segmentDays = 0;

          if (segment.fullDay.to) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(segment.fullDay.to)) {
              throw new Error("Invalid to date format");
            }
            leaveEnd = new Date(segment.fullDay.to + 'T00:00:00Z');
            if (isNaN(leaveEnd.getTime())) throw new Error("Invalid to date");
            if (!["full", "half", "short"].includes(toDuration)) {
              throw new Error("Invalid toDuration");
            }
            if ((toDuration === "half" || toDuration === "short") && !["forenoon", "afternoon", "morning", "midday", "evening"].includes(toSession)) {
              throw new Error("Invalid toSession");
            }
            if ((toDuration === "half" || toDuration === "short") && !toSession) {
              throw new Error("toSession is required for half/short-day toDuration");
            }

            let current = new Date(leaveStart);
            current.setHours(0, 0, 0, 0);
            leaveEnd.setHours(0, 0, 0, 0);
            while (current <= leaveEnd) {
              if (!isHoliday(current)) {
                if (current.toISOString().split("T")[0] === leaveStart.toISOString().split("T")[0] && fromDuration !== "full") {
                  segmentDays += fromDuration === "half" ? 0.5 : 0.25;
                } else if (current.toISOString().split("T")[0] === leaveEnd.toISOString().split("T")[0] && toDuration !== "full") {
                  segmentDays += toDuration === "half" ? 0.5 : 0.25;
                } else {
                  segmentDays += 1;
                }
              }
              current.setDate(current.getDate() + 1);
            }
          } else {
            segmentDays = fromDuration === "half" ? 0.5 : (fromDuration === "short" ? 0.25 : 1);
          }

          totalLeaveDays += segmentDays;

          if (leaveStart > leaveEnd) {
            throw new Error("Leave start date cannot be after end date");
          }

          if (segment.isEmergency && fromDuration === "full" && leaveStart.toISOString().split("T")[0] !== todayStr) {
            throw new Error("Full-day Emergency leave must be for the current date only");
          }
          if (!segment.isEmergency && leaveStart < today) {
            throw new Error("From date must be today or in the future for non-Emergency leave");
          }

          if (segment.leaveType === "Medical") {
            if (leaveStart < sevenDaysAgo || leaveStart > sevenDaysFuture) {
              throw new Error("Medical leave must be within ±7 days from today");
            }
            if (!segment.fullDay.to) throw new Error("To date required for Medical leave");
          }

          if (!segment.isEmergency) {
            const overlappingChargeAssignments = await Leave.find({
              chargeGivenTo: user._id,
              status: { $ne: 'Rejected' },
              $or: [{ "fullDay.from": { $lte: leaveEnd } }, { "fullDay.to": { $gte: leaveStart } }],
            });
            if (overlappingChargeAssignments.length > 0) {
              throw new Error("Cannot apply non-Emergency leave while assigned as Charge Given To");
            }
          }

          const chargeGivenToEmployee = await Employee.findById(chargeGivenTo);
          if (!chargeGivenToEmployee) {
            throw new Error("Charge Given To employee not found");
          }

          const overlappingLeaves = await Leave.find({
            chargeGivenTo: chargeGivenTo,
            status: { $in: ['Pending', 'Approved'] },
            $or: [{ "fullDay.from": { $lte: leaveEnd } }, { "fullDay.to": { $gte: leaveStart } }],
          });
          if (overlappingLeaves.length > 0) {
            throw new Error("Charge Given To is already assigned to another leave");
          }

          const approvalChain = user.approvalChain.map(chainItem => ({
            approver: chainItem.approver,
            status: 'Pending',
            remarks: 'N/A'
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
            projectDetails: segment.projectDetails || '',
            restrictedHoliday: segment.restrictedHoliday || '',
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

          // Deduct balances immediately
          const employee = await Employee.findById(user._id);
          let daysToDeduct = segmentDays;
          switch (segment.leaveType) {
            case "Casual":
            case "Emergency":
              if (employee.paidLeaves >= daysToDeduct) {
                await employee.deductPaidLeaves(leaveStart, leaveEnd, segment.leaveType, daysToDeduct);
              } else {
                const remainingPaid = employee.paidLeaves;
                await employee.deductPaidLeaves(leaveStart, leaveEnd, segment.leaveType, remainingPaid);
                const unpaidDays = daysToDeduct - remainingPaid;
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
            case "Leave Without Pay(LWP)":
              await employee.incrementUnpaidLeaves(leaveStart, leaveEnd, segment.leaveType, daysToDeduct);
              break;
            case "Maternity":
              await employee.recordMaternityClaim();
              break;
            case "Paternity":
              await employee.recordPaternityClaim();
              break;
            default:
              throw new Error("Invalid leave type");
          }

          const savedLeave = await newLeave.save();
          savedLeaves.push(savedLeave);

          for (const chain of approvalChain) {
            const approverEmployee = await Employee.findById(chain.approver).lean();
            if (approverEmployee) {
              const userIdForNotification = approverEmployee.employeeId || approverEmployee._id.toString();
              await Notification.create({
                userId: userIdForNotification,
                message: `New leave request from ${user.name} awaiting your approval`,
              });
              if (global._io) {
                global._io.to(userIdForNotification).emit("notification", {
                  message: `New leave request from ${user.name} awaiting your approval`,
                });
              }
            }
          }

          await Audit.create({
            user: user.employeeId || user._id.toString(),
            action: "Applied Leave",
            details: `Applied for ${segment.leaveType} leave (${segmentDays} days) from ${leaveStart.toISOString().split("T")[0]}`,
          });

        } catch (error) {
          errors.push({ segmentIndex: index, message: error.message });
        }
      }

      if (genre === 'multiple' && totalLeaveDays > 3) {
        return res.status(400).json({ message: "Total leave days cannot exceed 3 (excluding holidays)" });
      }

      if (errors.length > 0) {
        // Roll back deductions if validation fails
        const employee = await Employee.findById(user._id);
        for (const leave of savedLeaves) {
          if (leave.leaveType === "Casual" || leave.leaveType === "Emergency") {
            employee.paidLeaves = leave.originalPaidLeaves;
            employee.unpaidLeavesTaken = Math.max(0, (employee.unpaidLeavesTaken || 0) - (leave.originalPaidLeaves - employee.paidLeaves));
          } else if (leave.leaveType === "Medical") {
            employee.medicalLeaves = leave.originalMedicalLeaves;
          } else if (leave.leaveType === "Restricted Holidays") {
            employee.restrictedHolidays = leave.originalRestrictedHolidays;
          } else if (leave.leaveType === "Compensatory") {
            // Restore compensatory (revert claimed entry status)
            const entry = employee.compensatoryAvailable.id(leave.compensatoryEntryId);
            if (entry) entry.status = 'Available';
            employee.compensatoryLeaves = leave.originalCompensatoryLeaves;
          }
          await employee.save();
          await leave.remove();
        }
        return res.status(400).json({ message: "Validation errors", errors });
      }

      res.status(201).json({ message: "Leave applied successfully", leaves: savedLeaves });
    } catch (err) {
      console.error("Leave submission error:", err.stack);
      res.status(500).json({ message: "Server error", error: err.message });
    }
  }
);
router.put(
  "/:id/undo",
  auth,
  role(["HOD", "CEO", "Admin", "Employee"]),
  async (req, res) => {
    try {
      const leave = await Leave.findById(req.params.id)
        .populate("employee")
        .populate("chargeGivenTo")
        .populate("approvalChain.approver");
      if (!leave) return res.status(404).json({ message: "Leave request not found" });

      const user = await Employee.findById(req.user.id);
      if (!user) return res.status(404).json({ message: "User not found" });

      const currentApproverIndex = leave.approvalChain.findIndex(chain => chain.approver._id.toString() === user._id.toString());
      if (currentApproverIndex === -1) {
        return res.status(403).json({ message: "You are not authorized to undo this leave" });
      }

      const userApproval = leave.approvalChain[currentApproverIndex];
      if (userApproval.status === 'Pending') {
        return res.status(400).json({ message: "Leave is already pending, no undo needed" });
      }

      const now = new Date();
      const updatedAt = new Date(leave.updatedAt);
      if (!isSameMonth(now, updatedAt)) {
        return res.status(403).json({ message: "Undo is only allowed within the same month" });
      }

      // Reset approval status to Pending for current approver
      userApproval.status = 'Pending';
      userApproval.remarks = 'N/A';

      // Notify employee and charge given to if applicable
      await Notification.create({
        userId: leave.employee.employeeId,
        message: `Your ${leave.leaveType} leave request has been reopened for approval by ${user.name}`,
      });
      if (global._io) {
        global._io.to(leave.employee.employeeId).emit("notification", {
          message: `Your ${leave.leaveType} leave request has been reopened for approval by ${user.name}`,
        });
      }

      if (leave.chargeGivenTo) {
        const dateRangeStr = `from ${new Date(leave.fullDay.from).toISOString().split("T")[0]}${
          leave.fullDay.fromDuration === "half" ? ` (${leave.fullDay.fromSession})` : ""
        }${leave.fullDay.to ? ` to ${new Date(leave.fullDay.to).toISOString().split("T")[0]}${
          leave.fullDay.toDuration === "half" ? ` (${leave.fullDay.toSession})` : ""
        }` : ""}`;
        await Notification.create({
          userId: leave.chargeGivenTo.employeeId,
          message: `Charge Given To assignment for ${leave.name}'s leave ${dateRangeStr} has been reopened.`,
        });
        if (global._io) {
          global._io.to(leave.chargeGivenTo.employeeId).emit("notification", {
            message: `Charge Given To assignment for ${leave.name}'s leave ${dateRangeStr} has been reopened.`,
          });
        }
      }

      // Reset subsequent approvers if any
      for (let i = currentApproverIndex + 1; i < leave.approvalChain.length; i++) {
        leave.approvalChain[i].status = 'Pending';
        leave.approvalChain[i].remarks = 'N/A';
      }

      leave.approvedDates = [];
      leave.rejectedDates = [];

      // Roll back leave balances if final approval was processed
      if (currentApproverIndex === leave.approvalChain.length - 1 && userApproval.status === 'Approved') {
        const employee = leave.employee;
        const totalApprovedDays = calculateDays(leave.approvedDates || getLeaveDays(leave));
        switch (leave.leaveType) {
          case "Casual":
          case "Emergency":
            await employee.restorePaidLeaves(totalApprovedDays);
            break;
          case "Medical":
            await employee.restoreMedicalLeaves(totalApprovedDays);
            break;
          case "Restricted Holidays":
            await employee.restoreRestrictedHolidays();
            break;
          case "Compensatory":
            const entry = employee.compensatoryAvailable.find(e => e._id.toString() === leave.compensatoryEntryId.toString());
            if (entry) entry.status = "Available";
            await employee.restoreCompensatoryLeaves();
            break;
          case "Leave Without Pay(LWP)":
            await employee.restoreUnpaidLeaves(totalApprovedDays);
            break;
        }
        await employee.save();
      }

      await leave.save();

      await Audit.create({
        user: user.employeeId,
        action: "Undo Leave Approval",
        details: `Undid approval for ${leave.name}'s ${leave.leaveType} leave`,
      });

      res.json({ message: "Leave approval undone successfully", leave });
    } catch (err) {
      console.error("Undo approval error:", err.stack);
      res.status(500).json({ message: "Server error", error: err.message });
    }
  }
);

router.put(
  "/:id/approve",
  auth,
  role(["HOD", "CEO", "Admin", "Employee"]),
  async (req, res) => {
    try {
      const leave = await Leave.findById(req.params.id)
        .populate("employee")
        .populate("chargeGivenTo")
        .populate("approvalChain.approver");
      if (!leave) return res.status(404).json({ message: "Leave request not found" });

      const user = await Employee.findById(req.user.id);
      if (!user) return res.status(404).json({ message: "User not found" });

      const { remarks, approvedDates, rejectedDates } = req.body;
      const currentApproverIndex = leave.approvalChain.findIndex(chain => chain.approver._id.toString() === user._id.toString());
      if (currentApproverIndex === -1) {
        return res.status(403).json({ message: "You are not authorized to approve this leave" });
      }

      const previousApprovals = leave.approvalChain.slice(0, currentApproverIndex);
      if (previousApprovals.some(a => a.status !== 'Approved')) {
        return res.status(403).json({ message: "Previous levels must approve before your turn" });
      }

      // Validate dates
      const allDates = getLeaveDays(leave);
      const validApprovedDates = approvedDates?.filter(d => allDates.some(ad => ad.date === d.date)) || [];
      const validRejectedDates = rejectedDates?.filter(d => allDates.some(ad => ad.date === d.date)) || [];
      const allSelectedDates = [...validApprovedDates, ...validRejectedDates];
      const hasOverlap = allSelectedDates.length !== new Set(allSelectedDates.map(d => d.date)).size;
      if (hasOverlap) {
        return res.status(400).json({ message: "Date selections overlap or are invalid" });
      }

      const totalDays = calculateDays(allDates);
      const approvedDays = calculateDays(validApprovedDates);
      const rejectedDays = calculateDays(validRejectedDates);
      if (Math.abs(approvedDays + rejectedDays - totalDays) > 0.01) {
        return res.status(400).json({ message: "All days must be either approved or rejected" });
      }

      let status = approvedDays > 0 ? 'Approved' : 'Rejected';
      if (!remarks && rejectedDays > 0) {
        return res.status(400).json({ message: "Remarks are required when rejecting any dates" });
      }

      // Update current approver's status
      leave.approvalChain[currentApproverIndex].status = status;
      leave.approvalChain[currentApproverIndex].remarks = remarks || 'N/A';

      // Handle partial approvals/rejections
      if (approvedDays > 0) {
        leave.approvedDates = validApprovedDates;
      }
      if (rejectedDays > 0) {
        leave.rejectedDates = validRejectedDates;
      }

      // Notify next approver if approved and not last level
      if (status === 'Approved' && currentApproverIndex < leave.approvalChain.length - 1) {
        const nextApprover = leave.approvalChain[currentApproverIndex + 1].approver;
        await Notification.create({
          userId: nextApprover.employeeId,
          message: `Leave request from ${leave.name} awaiting your approval${remarks ? ` with note: ${remarks}` : ""}`,
        });
        if (global._io) {
          global._io.to(nextApprover.employeeId).emit("notification", {
            message: `Leave request from ${leave.name} awaiting your approval${remarks ? ` with note: ${remarks}` : ""}`,
          });
        }
      }

      // Final approval logic (e.g., last approver acknowledgment)
      if (status === 'Approved' && currentApproverIndex === leave.approvalChain.length - 1) {
        const employee = leave.employee;
        const totalApprovedDays = calculateDays(leave.approvedDates);
        switch (leave.leaveType) {
          case "Casual":
            await employee.deductPaidLeaves(leave.fullDay.from, leave.fullDay.to, leave.leaveType, totalApprovedDays);
            break;
          case "Medical":
            await employee.deductMedicalLeaves(leave, totalApprovedDays);
            break;
          case "Maternity":
            await employee.recordMaternityClaim();
            break;
          case "Paternity":
            await employee.recordPaternityClaim();
            break;
          case "Restricted Holidays":
            await employee.deductRestrictedHolidays();
            break;
          case "Compensatory":
            const entry = employee.compensatoryAvailable.find(e => e._id.toString() === leave.compensatoryEntryId.toString());
            if (entry) entry.status = "Used";
            await employee.deductCompensatoryLeaves(leave.compensatoryEntryId);
            break;
          case "Emergency":
            if (employee.paidLeaves >= totalApprovedDays) {
              await employee.deductPaidLeaves(leave.fullDay.from, leave.fullDay.to, leave.leaveType, totalApprovedDays);
            } else {
              await employee.incrementUnpaidLeaves(leave.fullDay.from, leave.fullDay.to, leave.employee, totalApprovedDays);
            }
            break;
          case "Leave Without Pay(LWP)":
            await employee.incrementUnpaidLeaves(leave.fullDay.from, leave.fullDay.to, leave.employee, totalApprovedDays);
            break;
          default:
            return res.status(400).json({ message: "Invalid leave type for balance update" });
        }
        await employee.save();
      }

      if (status === 'Rejected') {
        await Notification.create({
          userId: leave.employee.employeeId,
          message: `Your ${leave.leaveType} leave request was rejected by ${leave.approvalChain[currentApproverIndex].approver.name} with note: ${remarks || "No remarks provided"}`,
        });
        if (global._io) {
          global._io.to(leave.employee.employeeId).emit("notification", {
            message: `Your ${leave.leaveType} leave request was rejected by ${leave.approvalChain[currentApproverIndex].approver.name} with note: ${remarks || "No remarks provided"}`,
          });
        }

        if (leave.chargeGivenTo) {
          const dateRangeStr = `from ${new Date(leave.fullDay.from).toISOString().split("T")[0]}${
            leave.fullDay.fromDuration === "half" ? ` (${leave.fullDay.fromSession})` : ""
          }${leave.fullDay.to ? ` to ${new Date(leave.fullDay.to).toISOString().split("T")[0]}${
            leave.fullDay.toDuration === "half" ? ` (${leave.fullDay.toSession})` : ""
          }` : ""}`;
          await Notification.create({
            userId: leave.chargeGivenTo.employeeId,
            message: `You are no longer assigned as Charge Given To for ${leave.name}'s leave ${dateRangeStr} due to rejection. You can now apply for non-Emergency leaves during this period.`,
          });
          if (global._io) {
            global._io.to(leave.chargeGivenTo.employeeId).emit("notification", {
              message: `You are no longer assigned as Charge Given To for ${leave.name}'s leave ${dateRangeStr} due to rejection. You can now apply for non-Emergency leaves.`,
            });
          }
        }
      } else {
        await Notification.create({
          userId: leave.employee.employeeId,
          message: `Your leave request has been ${status.toLowerCase()} by ${leave.approvalChain[currentApproverIndex].approver.name}${remarks ? ` with note: ${remarks}` : ""}`,
        });
        if (global._io) {
          global._io.to(leave.employee.employeeId).emit("notification", {
            message: `Your leave request has been ${status.toLowerCase()} by ${leave.approvalChain[currentApproverIndex].approver.name}${remarks ? ` with note: ${remarks}` : ""}`,
          });
        }
      }

      await leave.save();

      await Audit.create({
        user: user.employeeId,
        action: `${status} Leave`,
        details: `${status} leave request for ${leave.name}${remarks ? ` with remarks: ${remarks}` : ""}`,
      });

      res.json(leave);
    } catch (err) {
      console.error("Leave approval error:", err.stack);
      res.status(500).json({ message: "Server error", error: err.message });
    }
  }
);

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

const isHoliday = (date) => date.getDay() === 0 || fixedHolidays.some(h => h.toDateString() === date.toDateString());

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