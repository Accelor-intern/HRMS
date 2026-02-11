// hr-leaves.js - Add this to your routes folder

import express from "express";
import mongoose from "mongoose";
import Leave from "../models/Leave.js";
import Employee from "../models/Employee.js";
import Notification from "../models/Notification.js";
import Audit from "../models/Audit.js";
import auth from "../middleware/auth.js";
import role from "../middleware/role.js";
import { sendPushNotification } from "../utils/fcmHelper.js";

const router = express.Router();

// Fixed holidays for validation (same as regular leave)
const FIXED_HOLIDAYS = [
  "2025-01-26", "2025-03-14", "2025-08-15", "2025-10-02",
  "2025-10-21", "2025-10-22", "2025-11-05"
];

const isHoliday = (date) => {
  const dateStr = date.toISOString().split("T")[0];
  return FIXED_HOLIDAYS.includes(dateStr);
};

const calculateWorkingDaysHR = (fromDate, toDate, fromDuration, fromSession, toDuration, toSession) => {
  let totalDays = 0;
  const from = new Date(fromDate);
  const to = toDate ? new Date(toDate) : from;
  
  from.setHours(0, 0, 0, 0);
  to.setHours(0, 0, 0, 0);
  
  let current = new Date(from);
  
  while (current <= to) {
    // Only count working days (Monday to Saturday, excluding fixed holidays)
    const isSunday = current.getDay() === 0;
    const isFixedHoliday = isHoliday(current);
    const isWorkingDay = !isSunday && !isFixedHoliday;
    
    if (isWorkingDay) {
      const isFirstDay = current.getTime() === from.getTime();
      const isLastDay = current.getTime() === to.getTime() && toDate;
      
      if (isFirstDay && !isLastDay) {
        totalDays += fromDuration === "full" ? 1 : fromDuration === "half" ? 0.5 : 0.25;
      } else if (isLastDay && !isFirstDay) {
        totalDays += toDuration === "full" ? 1 : toDuration === "half" ? 0.5 : 0.25;
      } else if (isFirstDay && isLastDay) {
        totalDays += fromDuration === "full" ? 1 : fromDuration === "half" ? 0.5 : 0.25;
      } else {
        totalDays += 1;
      }
    }
    
    current.setDate(current.getDate() + 1);
  }
  
  return totalDays;
};

router.post(
  "/manual-entry",
  auth,
  role(["Admin", "HR"]),
  async (req, res) => {
    try {
      const hrUser = await Employee.findById(req.user.id);
      if (!hrUser) {
        return res.status(404).json({ message: "HR user not found" });
      }

      const {
        employeeId,
        leaveCategory,
        leaveDurationType,
        fromDate,
        toDate,
        fromDuration,
        fromSession,
        toDuration,
        toSession,
        leaveType,
        reason,
        chargeGivenTo,
        hrEntry,
        sundayDeduction
      } = req.body;

      // Validations
      if (!employeeId) return res.status(400).json({ message: "Employee ID is required" });
      if (!fromDate) return res.status(400).json({ message: "From date is required" });
      if (!leaveType) return res.status(400).json({ message: "Leave type is required" });
      if (!reason) return res.status(400).json({ message: "Reason is required" });

      const employee = await Employee.findById(employeeId).populate("department");
      if (!employee) return res.status(404).json({ message: "Employee not found" });

      const departmentId = employee.department && employee.department.length > 0
        ? employee.department[0]._id
        : null;

      if (!departmentId) {
        return res.status(400).json({ message: "Employee has no department assigned" });
      }

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const fromDateObj = new Date(fromDate);
      
      if (leaveCategory === 'past') {
        if (fromDateObj >= today) {
          return res.status(400).json({ message: "Past leaves must be for dates before today" });
        }
        if (toDate) {
          return res.status(400).json({ message: "Past leaves can only be single day entries" });
        }
      }

      if (leaveCategory === 'long') {
        if (!toDate) {
          return res.status(400).json({ message: "To date is required for long leaves (multiple days)" });
        }
        if (!chargeGivenTo) {
          return res.status(400).json({ message: "Charge Given To is mandatory for long leaves" });
        }
      }

      // ============================================
      // OVERLAP CHECK: Prevent duplicate leave entries
      // ============================================
      const checkFromDate = new Date(fromDate);
      const checkToDate = toDate ? new Date(toDate) : new Date(fromDate);
      checkFromDate.setHours(0, 0, 0, 0);
      checkToDate.setHours(23, 59, 59, 999);

      const overlappingLeaves = await Leave.find({
        employee: employeeId,
        status: { $in: ['Pending', 'Approved', 'Partially Approved'] },
        $or: [
          {
            // Case 1: Existing leave starts during new leave period
            'fullDay.from': {
              $gte: checkFromDate,
              $lte: checkToDate
            }
          },
          {
            // Case 2: Existing leave ends during new leave period
            'fullDay.to': {
              $gte: checkFromDate,
              $lte: checkToDate
            }
          },
          {
            // Case 3: Existing leave completely covers new leave period
            $and: [
              { 'fullDay.from': { $lte: checkFromDate } },
              { 'fullDay.to': { $gte: checkToDate } }
            ]
          },
          {
            // Case 4: Single day leave (when to is null) falls within range
            $and: [
              { 'fullDay.to': null },
              { 'fullDay.from': { $gte: checkFromDate, $lte: checkToDate } }
            ]
          }
        ]
      }).select('fullDay.from fullDay.to leaveType status').lean();

      if (overlappingLeaves.length > 0) {
        const overlapDetails = overlappingLeaves.map(leave => {
          const fromStr = new Date(leave.fullDay.from).toISOString().split('T')[0];
          const toStr = leave.fullDay.to 
            ? new Date(leave.fullDay.to).toISOString().split('T')[0]
            : fromStr;
          return `${fromStr}${leave.fullDay.to ? ` to ${toStr}` : ''} (${leave.leaveType} - ${leave.status})`;
        }).join(', ');

        return res.status(400).json({ 
          message: `Leave overlap detected! Employee already has leave(s) during this period: ${overlapDetails}`,
          overlappingLeaves: overlappingLeaves
        });
      }
      // ============================================

      // Calculate working days (excludes Sundays within range)
      let workingDays = calculateWorkingDaysHR(
        fromDate,
        toDate,
        fromDuration,
        fromSession,
        toDuration,
        toSession
      );

      // Add Sunday deduction (Sundays AFTER the leave period)
      if (leaveCategory === 'long' && sundayDeduction && sundayDeduction > 0) {
        workingDays += sundayDeduction;
      }

      // Map session names
      const mapSessionToDb = (session) => {
        if (!session) return '';
        if (session === 'first-half') return fromDuration === 'half' ? 'forenoon' : 'morning';
        if (session === 'second-half') return fromDuration === 'half' ? 'afternoon' : 'evening';
        return session;
      };

      const mappedFromSession = mapSessionToDb(fromSession);
      const mappedToSession = mapSessionToDb(toSession);

      // Set genre
      let genre;
      if (leaveCategory === 'past') {
        if (leaveDurationType === 'short') genre = 'short';
        else if (leaveDurationType === 'half') genre = 'half';
        else genre = 'single';
      } else {
        genre = 'multiple';
      }

      // Create leave object
      const newLeave = new Leave({
        employeeId: employee.employeeId,
        employee: employee._id,
        name: employee.name,
        designation: employee.designation,
        department: departmentId,
        genre,
        leaveType,
        fullDay: {
          from: new Date(fromDate + "T00:00:00.000Z"),
          to: toDate ? new Date(toDate + "T00:00:00.000Z") : undefined,
          fromDuration,
          fromSession: mappedFromSession,
          toDuration: toDate ? toDuration : undefined,
          toSession: toDate ? mappedToSession : undefined
        },
        reason,
        chargeGivenTo: chargeGivenTo || null,
        emergencyContact: '',
        compensatoryEntryId: null,
        projectDetails: '',
        restrictedHoliday: '',
        compositeLeaveId: null,
        approvalChain: [],
        status: 'Approved',
        remarks: `HR Manual Entry by ${hrUser.name}${sundayDeduction > 0 ? ` (includes ${sundayDeduction} Sunday deduction)` : ''}`,
        hrEntry: true,
        leaveBalanceBreakdown: {
          clDays: 0,
          lwpDays: 0,
          totalDays: workingDays
        },
        statusHistory: [{
          approverLevel: 0,
          approver: hrUser._id,
          action: 'Approved',
          approvedDates: [],
          rejectedDates: [],
          remarks: `HR Manual Entry - ${leaveCategory === 'past' ? 'Past Leave' : 'Long Leave'}${sundayDeduction > 0 ? ` (${sundayDeduction} Sunday included)` : ''}`,
          timestamp: new Date()
        }]
      });

      // Balance deduction
      const breakdown = {
        clDays: 0,
        lwpDays: 0,
        totalDays: workingDays
      };

      switch (leaveType) {
        case "Casual or LWP":
          if (employee.paidLeaves >= workingDays) {
            await employee.deductPaidLeaves(
              new Date(fromDate), 
              toDate ? new Date(toDate) : new Date(fromDate), 
              leaveType, 
              workingDays
            );
            breakdown.clDays = workingDays;
            breakdown.lwpDays = 0;
          } else {
            const remainingPaid = employee.paidLeaves || 0;
            if (remainingPaid > 0) {
              await employee.deductPaidLeaves(
                new Date(fromDate), 
                toDate ? new Date(toDate) : new Date(fromDate), 
                leaveType, 
                remainingPaid
              );
            }
            const unpaidDays = workingDays - remainingPaid;
            await employee.incrementUnpaidLeaves(
              new Date(fromDate), 
              toDate ? new Date(toDate) : new Date(fromDate), 
              leaveType, 
              unpaidDays
            );
            breakdown.clDays = remainingPaid;
            breakdown.lwpDays = unpaidDays;
          }
          break;
          
        case "Medical":
          if (employee.medicalLeaves >= workingDays) {
            await employee.deductMedicalLeaves(newLeave, workingDays);
            breakdown.clDays = workingDays;
            breakdown.lwpDays = 0;
          } else {
            return res.status(400).json({ 
              message: `Insufficient medical leave balance. Required: ${workingDays}, Available: ${employee.medicalLeaves}` 
            });
          }
          break;
        
        case "Restricted Holidays":
          if (employee.restrictedHolidays > 0) {
            await employee.deductRestrictedHolidays();
            breakdown.clDays = workingDays;
            breakdown.lwpDays = 0;
          } else {
            return res.status(400).json({ message: "No restricted holidays available" });
          }
          break;
          
        case "Compensatory":
          return res.status(400).json({ 
            message: "Compensatory leaves cannot be created manually." 
          });
        
        case "Leave Without Pay(LWP)":
          await employee.incrementUnpaidLeaves(
            new Date(fromDate), 
            toDate ? new Date(toDate) : new Date(fromDate), 
            leaveType, 
            workingDays
          );
          breakdown.lwpDays = workingDays;
          breakdown.clDays = 0;
          break;
        
        default:
          await employee.incrementUnpaidLeaves(
            new Date(fromDate), 
            toDate ? new Date(toDate) : new Date(fromDate), 
            leaveType, 
            workingDays
          );
          breakdown.lwpDays = workingDays;
          breakdown.clDays = 0;
          break;
      }

      newLeave.leaveBalanceBreakdown = breakdown;
      await newLeave.save();

      // Notifications
      await Notification.create({
        userId: employee.employeeId || employee._id.toString(),
        message: `HR has created a ${leaveCategory === 'past' ? 'past' : 'long'} leave entry for you from ${fromDate}${toDate ? ` to ${toDate}` : ''}. Type: ${leaveType}${sundayDeduction > 0 ? ` (includes ${sundayDeduction} Sunday)` : ''}`,
        type: 'hr_leave_entry'
      });

      if (global._io) {
        global._io.to(employee.employeeId || employee._id.toString()).emit("notification", {
          message: `HR has created a ${leaveCategory === 'past' ? 'past' : 'long'} leave entry for you from ${fromDate}${toDate ? ` to ${toDate}` : ''}. Type: ${leaveType}${sundayDeduction > 0 ? ` (includes ${sundayDeduction} Sunday)` : ''}`
        });
      }

      if (employee.fcmToken) {
        await sendPushNotification(
          employee.fcmToken,
          "Leave Entry Created by HR",
          `${leaveCategory === 'past' ? 'Past' : 'Long'} leave from ${fromDate}${toDate ? ` to ${toDate}` : ''} - ${leaveType}${sundayDeduction > 0 ? ` (+${sundayDeduction} Sunday)` : ''}`,
          {
            type: "hr_leave_entry",
            leaveId: newLeave._id.toString(),
            leaveType: leaveType,
            fromDate: fromDate,
            toDate: toDate || fromDate
          }
        );
      }

      if (chargeGivenTo) {
        const chargeEmployee = await Employee.findById(chargeGivenTo).lean();
        if (chargeEmployee) {
          const chargeUserId = chargeEmployee.employeeId || chargeEmployee._id.toString();
          
          await Notification.create({
            userId: chargeUserId,
            message: `You have been assigned charge for ${employee.name}'s leave from ${fromDate}${toDate ? ` to ${toDate}` : ''} (HR Entry)`,
            type: 'charge_assigned'
          });

          if (global._io) {
            global._io.to(chargeUserId).emit("notification", {
              message: `You have been assigned charge for ${employee.name}'s leave from ${fromDate}${toDate ? ` to ${toDate}` : ''} (HR Entry)`
            });
          }

          if (chargeEmployee.fcmToken) {
            await sendPushNotification(
              chargeEmployee.fcmToken,
              "Charge Assigned (HR Entry)",
              `You're assigned charge for ${employee.name}'s leave ${fromDate}${toDate ? ` to ${toDate}` : ''}`,
              {
                type: "charge_assigned_hr_entry",
                leaveId: newLeave._id.toString(),
                employeeName: employee.name,
                fromDate: fromDate,
                toDate: toDate || fromDate
              }
            );
          }
        }
      }

      await Audit.create({
        user: hrUser.employeeId || hrUser._id.toString(),
        action: "HR Manual Leave Entry",
        details: `Created ${leaveCategory} leave entry for ${employee.name} (${employee.employeeId}) - ${leaveType} from ${fromDate}${toDate ? ` to ${toDate}` : ''}${sundayDeduction > 0 ? ` (${sundayDeduction} Sunday included)` : ''}`
      });

      res.status(201).json({
        message: "HR leave entry created successfully",
        leave: newLeave,
        balanceDeducted: breakdown,
        sundayNote: sundayDeduction > 0 
          ? `${sundayDeduction} Sunday(s) included in the above breakdown as employee is on leave for full week(s)` 
          : null,
        updatedBalances: {
          paidLeaves: employee.paidLeaves,
          medicalLeaves: employee.medicalLeaves,
          unpaidLeavesTaken: employee.unpaidLeavesTaken,
          restrictedHolidays: employee.restrictedHolidays
        }
      });

    } catch (err) {
      console.error("HR leave entry error:", err);
      res.status(500).json({ message: "Server error", error: err.message });
    }
  }
);

// GET /api/hr/leaves/manual-entries - Get all HR manual entries
router.get(
  "/manual-entries",
  auth,
  role(["Admin", "HR"]),
  async (req, res) => {
    try {
      const hrLeaves = await Leave.find({ hrEntry: true })
        .populate("employee", "name employeeId designation")
        .populate("chargeGivenTo", "name employeeId")
        .populate("department", "name")
        .sort({ createdAt: -1 });

      res.json({ leaves: hrLeaves });
    } catch (err) {
      console.error("Fetch HR leaves error:", err);
      res.status(500).json({ 
        message: "Server error", 
        error: err.message 
      });
    }
  }
);

// GET /api/hr/leaves/search-employees - Search employees for HR entry
router.get(
  "/search-employees",
  auth,
  role(["Admin", "HR"]),
  async (req, res) => {
    try {
      const { query } = req.query;
      
      if (!query || query.length < 1) {
        return res.json({ employees: [] });
      }

     const employees = await Employee.find({
        status: 'Working',  // 👈 ADD THIS LINE - ONLY WORKING EMPLOYEES
        $or: [
          { name: { $regex: query, $options: 'i' } },
          { employeeId: { $regex: query, $options: 'i' } }
        ]
      })
      .select('_id name employeeId designation department paidLeaves medicalLeaves unpaidLeavesTaken restrictedHolidays shift')
      .populate({
        path: 'department',  // This will work with array of ObjectIds
        select: 'name'  // Select fields you want from department
      })
      .limit(10);

      res.json({ employees });
    } catch (err) {
      console.error("Search employees error:", err);
      res.status(500).json({ 
        message: "Server error", 
        error: err.message 
      });
    }
  }
);

export default router;