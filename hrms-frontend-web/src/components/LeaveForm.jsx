import React, { useState, useContext, useEffect } from "react";
import { Card, CardContent } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Label } from "../components/ui/label";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "../components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import Calendar from "react-calendar";
import "react-calendar/dist/Calendar.css";
import { AuthContext } from "../context/AuthContext";
import api from "../services/api";
import ContentLayout from "./ContentLayout";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import "../App.css";
import dayjs from "dayjs";
import {useNavigate} from 'react-router-dom'

function LeaveForm() {
  const { user } = useContext(AuthContext);
  const [employeeData, setEmployeeData] = useState(null);
  const [canApplyShortLeave, setCanApplyShortLeave] = useState(false);
  const navigate = useNavigate();
  const getToday = () => dayjs().startOf("day");
  const getTomorrow = () => getToday().add(1, "day");
  const getSevenDaysAgo = () => getToday().subtract(7, "day");
  const getSevenDaysLater = (fromDate) => dayjs(fromDate).add(6, "day");

  const istOffset = 5.5 * 60 * 60 * 1000; // IST is UTC+5:30
  const today = new Date();
  const istTime = new Date(today.getTime() + istOffset);
  istTime.setUTCHours(0, 0, 0, 0);

  const minDateBase = new Date(istTime);
  minDateBase.setDate(minDateBase.getDate() + 1);

  const minDateMedical = new Date(istTime);
  minDateMedical.setDate(minDateMedical.getDate() - 7);

  const maxDateBase = new Date(istTime);
  maxDateBase.setDate(istTime.getDate() + 60);

  // Updated yearly holidays for 2025
  const FIXED_HOLIDAYS = [
{ date: "2026-01-26", label: "Republic Day" },
  { date: "2026-03-04", label: "Holi" },
  { date: "2026-08-15", label: "Independence Day" },
  { date: "2026-10-02", label: "Gandhi Jayanti" },
  { date: "2026-11-07", label: "Diwali (Saturday)" },
  { date: "2026-11-09", label: "Vishwakarma Jayanti (Monday)" },
  { date: "2026-11-24", label: "Guru Nanak Jayanti" },
  ];

const FORBIDDEN_DIWALI_WEEKEND_EXTENSION = ["2026-11-06", "2026-11-10"];

// ✅ ADD THIS CONSTANT - Keep it for calendar styling and validation
const RH_OPTIONS = [
  { value: "2026-02-16", label: "Maha Shivratri – 16/02/2026" },
  { value: "2026-03-21", label: "Id-ul-Fitr – 21/03/2026" },
  { value: "2026-08-28", label: "Rakshabandhan – 28/08/2026" },
  { value: "2026-09-04", label: "Janmashtami – 04/09/2026" },
  { value: "2026-10-29", label: "Karva Chauth – 29/10/2026" },
  { value: "2026-12-25", label: "Christmas – 25/12/2026" },
];

// ✅ Function to filter RH dates within 3-month window (for dropdown only)
const getAvailableRHOptions = () => {
  const today = getToday();
  const threeMonthsFromToday = today.add(3, 'month');
  
  return RH_OPTIONS.filter(holiday => {
    const holidayDate = dayjs(holiday.value);
    return holidayDate.isAfter(today, 'day') && 
           holidayDate.isBefore(threeMonthsFromToday, 'day');
  });
};
  // Enhanced shift configurations
  const shiftConfigs = {
    "General (09:00-17:30)": {
      half: { forenoon: "9:00 AM - 1:00 PM", afternoon: "1:30 PM - 5:30 PM" },
      short: { morning: "9:00 AM - 11:00 AM", evening: "3:30 PM - 5:30 PM" },
      allowsShortLeave: true
    },
    "Shift A (06:00-14:30)": {
      half: { forenoon: "6:00 AM - 10:00 AM", afternoon: "10:30 AM - 2:30 PM" },
      allowsShortLeave: false
    },
    "Shift B (14:00-22:30)": {
      half: { forenoon: "2:00 PM - 6:00 PM", afternoon: "6:30 PM - 10:30 PM" },
      allowsShortLeave: false
    },
    "Shift C (22:00-06:30)": {
      half: { forenoon: "10:00 PM - 2:00 AM", afternoon: "2:30 AM - 6:30 AM" },
      allowsShortLeave: false
    },
  };

  const getMinDate = (leaveType, isEmergency) => {
    if (leaveType === "Medical") return getSevenDaysAgo().toISOString().split("T")[0];
    if (leaveType === "Emergency" || isEmergency) return getToday().toISOString().split("T")[0];
    // ✅ NEW: For Restricted Holidays, enforce 3-month planning window
  if (leaveType === "Restricted Holidays") {
    return getTomorrow().toISOString().split("T")[0];
  }
    return getTomorrow().toISOString().split("T")[0];
  };

// Replace your existing getMaxToDate function with this:
const getMaxToDate = (fromDate, leaveType, fromDuration, fromSession) => {
  if (!fromDate) return maxDateBase.toISOString().split("T")[0];
  const from = dayjs(fromDate);

if (leaveType === "Restricted Holidays") {
    const threeMonthsFromToday = getToday().add(3, 'month');
    return threeMonthsFromToday.toISOString().split("T")[0];
  }  
  
  if (leaveType === "Medical") {
    return from.add(6, "day").toISOString().split("T")[0];
  }
  
  // For full day or morning/forenoon sessions, max is +2 days (3 total)
  if (fromDuration === "full" || 
      (fromDuration === "half" && fromSession === "forenoon") || 
      (fromDuration === "short" && fromSession === "morning")) {
    return from.add(3, "day").toISOString().split("T")[0]; // Max 3 days total
  } 
  // For afternoon/evening sessions, allow +3 days (4 total) but with restrictions
  else {
    return from.add(4, "day").toISOString().split("T")[0]; // Max 4 days total
  }
};


  // Check if a date falls within shift period
  const isDateInShiftPeriod = (dateStr) => {
    if (!employeeData?.shiftEffectiveFrom || !employeeData?.shiftValidUpto) return false;
    
    const checkDate = dayjs(dateStr);
    const effectiveFrom = dayjs(employeeData.shiftEffectiveFrom);
    const validUpto = dayjs(employeeData.shiftValidUpto);
    
    return checkDate.isSame(effectiveFrom, 'day') || 
           checkDate.isSame(validUpto, 'day') || 
           (checkDate.isAfter(effectiveFrom) && checkDate.isBefore(validUpto));
  };

  // Get effective shift for a specific date
  const getEffectiveShiftForDate = (dateStr) => {
    if (isDateInShiftPeriod(dateStr)) {
      return employeeData?.shift || "General (09:00-17:30)";
    }
    return "General (09:00-17:30)"; // Default to general shift outside shift period
  };

  // Check if short leave is allowed for a specific date
  const canApplyShortLeaveForDate = (dateStr) => {
    const effectiveShift = getEffectiveShiftForDate(dateStr);
    return shiftConfigs[effectiveShift]?.allowsShortLeave || false;
  };

  // Enhanced holiday check including yearly holidays
  const isHoliday = (date) => {
    const dateStr = dayjs(date).format("YYYY-MM-DD");
    return (
      date.getDay() === 0 || // Sunday
      FIXED_HOLIDAYS.some((h) => h.date === dateStr)
    );
  };

 // Replace the canApplyEmergencyLeaveNow function
const canApplyEmergencyLeaveNow = (durationType, session, shiftType = shift) => {
  const now = new Date();
  const currentHour = now.getHours();
  const currentMinute = now.getMinutes();
  const currentTime = currentHour * 60 + currentMinute;

  const shiftTimings = {
    "General (09:00-17:30)": { start: 9 * 60, beforeStart: 7 * 60, midDay: 13 * 60 }, // 7 AM and 1 PM
    "Shift A (06:00-14:30)": { start: 6 * 60, beforeStart: 4 * 60, midDay: 10 * 60 }, // 4 AM and 10 AM
    "Shift B (14:00-22:30)": { start: 14 * 60, beforeStart: 12 * 60, midDay: 18 * 60 }, // 12 PM and 6 PM
    "Shift C (22:00-06:30)": { start: 22 * 60, beforeStart: 20 * 60, midDay: 2 * 60 }, // 8 PM and 2 AM
  };

  const timing = shiftTimings[shiftType];
  if (!timing) return false;

  // Morning window (full day, half-forenoon, short-morning)
  if (durationType === "full" || 
      (durationType === "half" && session === "forenoon") || 
      (durationType === "short" && session === "morning")) {
    return currentTime < timing.beforeStart;
  } 
  // Afternoon/Evening window (half-afternoon, short-evening)
  else if ((durationType === "half" && session === "afternoon") || 
           (durationType === "short" && session === "evening")) {
    return currentTime < timing.midDay;
  }
  return false;
};

  const [leaveGenre, setLeaveGenre] = useState(null);
  const [leaveDurationType, setLeaveDurationType] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(true);
  const [isEmergencyModal, setIsEmergencyModal] = useState(false);
  const [emergencyLeaveType, setEmergencyLeaveType] = useState(null);
  const [commonFields, setCommonFields] = useState({
    reason: "",
    chargeGivenTo: "",
    emergencyContact: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [compensatoryBalance, setCompensatoryBalance] = useState(0);
  const [compensatoryEntries, setCompensatoryEntries] = useState([]);
  const [canApplyEmergencyLeave, setCanApplyEmergencyLeave] = useState(false);
  const [restrictedHolidays, setRestrictedHolidays] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [leaveBalances, setLeaveBalances] = useState({
    compensatoryAvailable: 0,
    paidLeaves: 0,
    unpaidLeavesTaken: 0,
    medicalLeaves: 0,
    restrictedHolidays: 0,
  });
  const [existingLeaves, setExistingLeaves] = useState([]);
  const [initialLeaveBalances, setInitialLeaveBalances] = useState(null);
  const [leaveSegments, setLeaveSegments] = useState([
    {
      leaveType: "",
      isEmergency: false,
      genre: "",
      fullDay: {
        from: "",
        to: "",
        fromDuration: "full",
        fromSession: "",
        toDuration: "full",
        toSession: "",
      },
      compensatoryEntryId: "",
      restrictedHoliday: "",
      projectDetails: "",
      medicalCertificate: null,
    },
  ]);
  const [showLeaveRules, setShowLeaveRules] = useState(false);
  const [validationErrors, setValidationErrors] = useState([]);
  const [isAfter7AM, setIsAfter7AM] = useState(false);
  const [showRHList, setShowRHList] = useState({});
  const [isFormFilled, setIsFormFilled] = useState(false);
  const [shift, setShift] = useState("General (09:00-17:30)");
  const [isCompensatoryModal, setIsCompensatoryModal] = useState(false);
const [compensatoryDurationType, setCompensatoryDurationType] = useState(null);

useEffect(() => {
  const fetchEmployeeData = async () => {
    try {
      const response = await api.get("/dashboard/employee-info");
      const empData = response.data || {};
      
      console.log("📥 Raw API Response:", empData); // Debug log
      console.log("📥 Compensatory Available:", empData.compensatoryAvailable); // Debug log
      
      const { 
        shift, 
        shiftEffectiveFrom, 
        shiftValidUpto, 
        paidLeaves, 
        compensatoryLeaves, 
        restrictedHolidays, 
        unpaidLeavesTaken, 
        medicalLeaves,
        canApplyEmergencyLeave,
        compensatoryAvailable = [], // ✅ ADD DEFAULT EMPTY ARRAY
        employeeType
      } = empData;
      
      setShift(shift || "General (09:00-17:30)");
      setEmployeeData(empData);
      setCanApplyEmergencyLeave(canApplyEmergencyLeave || false);
      
      // ✅ FIXED: Add safety check for compensatoryAvailable
      const availableEntries = Array.isArray(compensatoryAvailable) 
        ? compensatoryAvailable.filter(entry => 
            entry && // ✅ Check entry exists
            entry.status === "Used" &&
            entry.hours > 0 &&
            entry.date
          ).sort((a, b) => new Date(b.date) - new Date(a.date))
        : [];
      
      console.log("📊 Compensatory Debug:", {
        total: compensatoryAvailable?.length || 0,
        approved: availableEntries.length,
        allStatuses: Array.isArray(compensatoryAvailable) 
          ? compensatoryAvailable.map(e => ({ 
              date: e?.date, 
              hours: e?.hours, 
              status: e?.status 
            }))
          : "compensatoryAvailable is not an array" // ✅ Better error message
      });
      
      setCompensatoryEntries(availableEntries);
      
      setLeaveBalances({
        compensatoryAvailable: availableEntries.length,
        paidLeaves: paidLeaves || 0,
        unpaidLeavesTaken: unpaidLeavesTaken || 0,
        medicalLeaves: medicalLeaves || 0,
        restrictedHolidays: restrictedHolidays || 0,
      });
      
      const todayCanApplyShort = canApplyShortLeaveForDate(getToday().format('YYYY-MM-DD'));
      setCanApplyShortLeave(todayCanApplyShort);

    } catch (err) {
      console.error("Failed to fetch employee data:", err);
      console.error("Error response:", err.response?.data); // ✅ Log error details
      toast.error("Failed to fetch employee data");
    }
  };

  fetchEmployeeData();
}, []);

  useEffect(() => {
    const fetchEmployees = async () => {
      try {
        const { from, to } = getLeaveDuration();
        const params = from && to ? { startDate: from, endDate: to } : {};
        const res = await api.get("/employees/department", { params, timeout: 15000 });
        const employeesData = res.data || [];
        // Filter out the logged-in user
        const filteredEmployees = employeesData.filter(employee => employee._id !== user._id);
        setEmployees(filteredEmployees);
      } catch (err) {
        toast.error("Failed to fetch employees for charge handover.");
      }
    };
    if (leaveGenre) {
      fetchEmployees();
    }
  }, [leaveGenre, user._id, leaveSegments]);

useEffect(() => {
  const isFilled = leaveSegments.every(
    (segment) =>
      segment.leaveType &&
      segment.fullDay.from &&
      segment.fullDay.fromDuration &&
      (segment.fullDay.fromDuration === "full" || segment.fullDay.fromSession) &&
      ((leaveGenre !== "multiple" && leaveGenre !== "medical") || segment.fullDay.to) &&
      (!segment.fullDay.to || segment.fullDay.toDuration === "full" || segment.fullDay.toSession) &&
      commonFields.reason &&
      commonFields.chargeGivenTo &&
      commonFields.emergencyContact &&
      // ✅ FIXED: Check both filtered and full RH list
      (segment.leaveType !== "Restricted Holidays" || 
       RH_OPTIONS.some((h) => h.value === segment.restrictedHoliday))
  );
  setIsFormFilled(isFilled);
}, [leaveSegments, commonFields, leaveGenre]);


// REPLACE your existing calculateTotalWorkingDays function with this corrected version
const calculateTotalWorkingDays = (segments) => {
  let totalDays = 0;
  
  segments.forEach((segment) => {
    const fromDate = dayjs(segment.fullDay.from);
    const toDate = segment.fullDay.to ? dayjs(segment.fullDay.to) : fromDate;
    
    let current = fromDate.clone();
    
    // Track if we've processed the from date and to date
    let processedDays = new Set();
    
    while (current.isBefore(toDate, "day") || current.isSame(toDate, "day")) {
      if (!isHoliday(current.toDate())) {
        const currentDateStr = current.format('YYYY-MM-DD');
        const isFirstDay = current.isSame(fromDate, "day");
        const isLastDay = current.isSame(toDate, "day") && segment.fullDay.to;
        
        // First day
        if (isFirstDay) {
          totalDays += segment.fullDay.fromDuration === "full" ? 1 : 
                      segment.fullDay.fromDuration === "half" ? 0.5 : 0.25;
          processedDays.add(currentDateStr);
        }
        // Last day (and different from first)
        else if (isLastDay && !processedDays.has(currentDateStr)) {
          totalDays += segment.fullDay.toDuration === "full" ? 1 : 
                      segment.fullDay.toDuration === "half" ? 0.5 : 0.25;
          processedDays.add(currentDateStr);
        }
        // Middle days (only if there are actual middle days between from and to)
        else if (!isFirstDay && !isLastDay && !processedDays.has(currentDateStr)) {
          totalDays += 1;
          processedDays.add(currentDateStr);
        }
      }
      current = current.add(1, "day");
    }
  });
  
  return totalDays;
};

const canAddMoreSegments = () => {
  const currentTotal = calculateTotalWorkingDays(leaveSegments);
  return currentTotal < 3 && leaveSegments.length < 5; // Allow more segments but max 3 days total
};
 // Update the validateLeaveContinuity function
const validateLeaveContinuity = (segments) => {
  if (segments.length <= 1) return true;
  
  const sortedSegments = [...segments].sort((a, b) => 
    dayjs(a.fullDay.from).isBefore(dayjs(b.fullDay.from)) ? -1 : 1
  );
  
  for (let i = 0; i < sortedSegments.length - 1; i++) {
    const currentSegment = sortedSegments[i];
    const nextSegment = sortedSegments[i + 1];
    
    // Get end date of current segment
    const currentEnd = currentSegment.fullDay.to ? 
      dayjs(currentSegment.fullDay.to) : dayjs(currentSegment.fullDay.from);
    const nextStart = dayjs(nextSegment.fullDay.from);
    
    // Check if next segment starts immediately after current ends (no gaps)
    const expectedNextStart = currentEnd.add(1, 'day');
    if (!nextStart.isSame(expectedNextStart, 'day')) {
      return false;
    }
    
    // Validate session continuity rules
    // If current segment ends with afternoon/evening, next must start with forenoon/morning
    if (currentSegment.fullDay.to && 
        (currentSegment.fullDay.toDuration === "half" || currentSegment.fullDay.toDuration === "short")) {
      if (["afternoon", "evening"].includes(currentSegment.fullDay.toSession)) {
        if (!["forenoon", "morning"].includes(nextSegment.fullDay.fromSession)) {
          return false;
        }
      }
    }
  }
  
  return true;
};

  const calculateLeaveBalanceDeduction = (segments) => {
    return calculateTotalWorkingDays(segments);
  };


  // const calculateLeaveBalanceDeduction = (segments) => {
  //   let totalDeduction = 0;
  //   segments.forEach((segment) => {
  //     const fromDate = dayjs(segment.fullDay.from);
  //     const toDate = segment.fullDay.to ? dayjs(segment.fullDay.to) : fromDate;
  //     let current = fromDate.clone();
  //     while (current.isBefore(toDate) || current.isSame(toDate, "day")) {
  //       if (!isHoliday(current.toDate())) {
  //         if (current.isSame(fromDate, "day") && segment.fullDay.fromDuration !== "full") {
  //           totalDeduction += segment.fullDay.fromDuration === "half" ? 0.5 : 0.25;
  //         } else if (current.isSame(toDate, "day") && segment.fullDay.toDuration !== "full") {
  //           totalDeduction += segment.fullDay.toDuration === "half" ? 0.5 : 0.25;
  //         } else {
  //           totalDeduction += 1;
  //         }
  //       }
  //       current = current.add(1, "day");
  //     }
  //   });
  //   return totalDeduction;
  // };

const validateLeaveDates = (segments) => {
  const errors = [];
  let totalWorkingDays = calculateTotalWorkingDays(segments);

  // FIXED: Validate minimum 0.5 days for multiple-day leaves (allows 0.25+0.25, etc.)
  if (leaveGenre === "multiple" && totalWorkingDays < 0.5) {
    errors.push({
      message: "Multiple day leaves require at least 0.5 working days total. Current total is " + totalWorkingDays.toFixed(2) + " days."
    });
    return errors;
  }
  
  // FIXED: Ensure multiple-day leaves span at least 2 different dates
  if (leaveGenre === "multiple") {
    const uniqueDates = new Set();
    segments.forEach(seg => {
      uniqueDates.add(seg.fullDay.from);
      if (seg.fullDay.to) uniqueDates.add(seg.fullDay.to);
    });
    
    if (uniqueDates.size < 2) {
      errors.push({
        message: "Multiple day leaves must span at least 2 different calendar dates."
      });
      return errors;
    }
  }

  // Check if we have a valid 4-day scenario
  let hasValidFourDayScenario = false;
  
  segments.forEach((segment, index) => {
    if (segment.fullDay.to) {
      const fromDate = dayjs(segment.fullDay.from);
      const toDate = dayjs(segment.fullDay.to);
      const daysDiff = toDate.diff(fromDate, 'day');
      
      // Check if this is a 4-day span (daysDiff === 3 means 4 calendar days)
      if (daysDiff === 3) {
        const fromDuration = segment.fullDay.fromDuration;
        const fromSession = segment.fullDay.fromSession;
        const toDuration = segment.fullDay.toDuration;
        const toSession = segment.fullDay.toSession;
        
        // Valid 4-day scenario: First day ends in afternoon/evening AND Last day starts in forenoon/morning
        const isValidFrom = (fromDuration === "half" && fromSession === "afternoon") || 
                           (fromDuration === "short" && fromSession === "evening");
        const isValidTo = (toDuration === "half" && toSession === "forenoon") || 
                         (toDuration === "short" && toSession === "morning");
        
        if (isValidFrom && isValidTo) {
          // Calculate working days for first 3 days
          let first3DaysWorking = 0;
          let current = fromDate.clone();
          
          // Day 1
          if (!isHoliday(current.toDate())) {
            first3DaysWorking += fromDuration === "full" ? 1 : 
                               fromDuration === "half" ? 0.5 : 0.25;
          }
          current = current.add(1, "day");
          
          // Day 2
          if (!isHoliday(current.toDate())) {
            first3DaysWorking += 1; // Middle days are always full in multi-day leaves
          }
          current = current.add(1, "day");
          
          // Day 3
          if (!isHoliday(current.toDate())) {
            first3DaysWorking += 1; // Middle days are always full in multi-day leaves
          }
          
          // Allow 4-day scenario even if first 3 days don't equal exactly 3 working days
          // Just show a warning but don't block submission
          hasValidFourDayScenario = true;
          
          // Optional: Show info about working days but don't treat as error
          console.log(`4-day scenario detected: First 3 days = ${first3DaysWorking.toFixed(2)} working days`);
        } else if (isValidFrom && !isValidTo) {
          errors.push({
            segmentIndex: index,
            message: "On the 4th day, only half-forenoon or short-morning sessions are allowed."
          });
        } else if (!isValidFrom) {
          errors.push({
            segmentIndex: index,
            message: "A 4th day is only allowed if the first day is half-afternoon or short-evening."
          });
        }
      }
    }
  });

  // Validate total working days
  if (totalWorkingDays > 4) {
    errors.push({
      message: "Total working days cannot exceed 4."
    });
  } else if (totalWorkingDays > 3 && !hasValidFourDayScenario) {
    errors.push({
      message: "Total working days cannot exceed 3 unless: (1) First day is half-afternoon or short-evening, (2) 4th day is half-forenoon or short-morning only."
    });
  }

  // Check continuity for multiple days
  if (leaveGenre === "multiple" && !validateLeaveContinuity(segments)) {
    errors.push({
      message: "Leave dates must be continuous with no gaps. To date sessions should be forenoon/morning when from date sessions are afternoon/evening."
    });
  }

  // Existing leave dates check
  const existingLeaveDates = new Set();
  existingLeaves.forEach((leave) => {
    if (leave.status !== "Rejected" && leave.status !== "Cancelled") {
      const leaveFrom = dayjs(leave.fullDay.from);
      const leaveTo = leave.fullDay.to ? dayjs(leave.fullDay.to) : leaveFrom;
      let current = leaveFrom.clone();
      while (current.isBefore(leaveTo) || current.isSame(leaveTo, "day")) {
        existingLeaveDates.add(current.format("YYYY-MM-DD"));
        current = current.add(1, "day");
      }
    }
  });

  // Segment-specific validations
  segments.forEach((segment, index) => {
    const fromDate = dayjs(segment.fullDay.from);
    const toDate = segment.fullDay.to ? dayjs(segment.fullDay.to) : fromDate;
    const todayStr = getToday().format('YYYY-MM-DD');
    
    // Disable current date for non-emergency leaves
    if (segment.fullDay.from === todayStr && !segment.isEmergency && segment.leaveType !== "Emergency") {
      errors.push({
        segmentIndex: index,
        message: "Current date is only allowed for emergency/unplanned leaves."
      });
    }

    // Check if short leave is applied for dates where it's not allowed
    if (segment.fullDay.fromDuration === "short") {
      const dateStr = segment.fullDay.from;
      if (!canApplyShortLeaveForDate(dateStr)) {
        const effectiveShift = getEffectiveShiftForDate(dateStr);
        errors.push({
          segmentIndex: index,
          message: `Short leave not allowed for ${dateStr}. Employee is on ${effectiveShift} during this period.`,
        });
      }
    }

    // Validate emergency leave timing constraints
   if (segment.isEmergency || segment.leaveType === "Emergency") {
  const fromDateStr = segment.fullDay.from;
  const todayStr = getToday().format('YYYY-MM-DD');
  
  if (fromDateStr !== todayStr) {
    errors.push({
      segmentIndex: index,
      message: "Emergency leave can only be applied for today's date."
    });
  }

  // REMOVED: Time constraint validation - now allowed anytime

  // Emergency leave cannot be combined with other leaves
  if (segments.length > 1) {
    errors.push({
      segmentIndex: index,
      message: "Emergency leave cannot be combined with other leave types."
    });
  }
}
    let current = fromDate.clone();
    let workingDays = 0;
    let totalDays = 0;
    
    while (current.isBefore(toDate) || current.isSame(toDate, "day")) {
      totalDays += 1;
      if (!isHoliday(current.toDate())) {
        if (current.isSame(fromDate, "day") && segment.fullDay.fromDuration !== "full") {
          workingDays += segment.fullDay.fromDuration === "half" ? 0.5 : 0.25;
        } else if (current.isSame(toDate, "day") && segment.fullDay.to && segment.fullDay.toDuration !== "full") {
          workingDays += segment.fullDay.toDuration === "half" ? 0.5 : 0.25;
        } else {
          workingDays += 1;
        }
      }
      if (existingLeaveDates.has(current.format("YYYY-MM-DD"))) {
        errors.push({
          segmentIndex: index,
          message: `Leave already applied for ${current.format("YYYY-MM-DD")}.`,
        });
      }
      current = current.add(1, "day");
    }

    if (segment.leaveType === "Medical") {
      if (totalDays > 7) errors.push({ segmentIndex: index, message: "Medical leave cannot exceed 7 days, including Sundays and yearly holidays." });
      if (leaveSegments.some((s, i) => i !== index && s.leaveType !== "Medical")) {
        errors.push({ segmentIndex: index, message: "Medical leave cannot be combined with other leave types." });
      }
    } else if (segment.leaveType !== "Emergency" && !segment.isEmergency) {
      // Calculate actual calendar days span (including weekends/holidays)
      const calendarDaysSpan = segment.fullDay.to ? 
        Math.ceil((toDate.valueOf() - fromDate.valueOf()) / (24 * 60 * 60 * 1000)) + 1 : 1;
      
      // Check if this is a valid 4-day scenario
      // Valid 4-day scenario: First day ends in afternoon/evening AND Last day starts in forenoon/morning
      const isValidFourDayScenario = calendarDaysSpan === 4 && 
        ((segment.fullDay.fromDuration === "half" && segment.fullDay.fromSession === "afternoon") || 
         (segment.fullDay.fromDuration === "short" && segment.fullDay.fromSession === "evening")) &&
        segment.fullDay.to && // Must have to date
        ((segment.fullDay.toDuration === "half" && segment.fullDay.toSession === "forenoon") || 
         (segment.fullDay.toDuration === "short" && segment.fullDay.toSession === "morning"));
      
      // Validate days limit
      if (calendarDaysSpan > 4) {
        errors.push({ segmentIndex: index, message: "Maximum 4 consecutive calendar days allowed, including Sundays and holidays" });
      }
      
      // Only throw error if it's more than 3 days AND not a valid 4-day scenario
      if (calendarDaysSpan > 3 && !isValidFourDayScenario) {
        errors.push({ segmentIndex: index, message: "Maximum 3 consecutive calendar days allowed, unless: (1) First day is half-afternoon or short-evening, (2) Last day is half-forenoon or short-morning" });
      }
      
      // Still enforce maximum 3 working days (actual leave deduction)
      if (workingDays > 3) {
        errors.push({ segmentIndex: index, message: "Maximum 3 working days allowed for leave deduction" });
      }
      
      // Check forbidden consecutive patterns (only if not a valid 4-day scenario)
      if (calendarDaysSpan === 3 && !isValidFourDayScenario && !isHoliday(fromDate.toDate()) && !isHoliday(toDate.toDate())) {
        const startDay = fromDate.day();
        if (
          (startDay === 1 && toDate.toISOString().split("T")[0] === new Date(fromDate.valueOf() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]) ||
          (startDay === 4 && toDate.toISOString().split("T")[0] === new Date(fromDate.valueOf() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0])
        ) {
          errors.push({ segmentIndex: index, message: "Cannot take Monday-Tuesday-Wednesday or Thursday-Friday-Saturday in a stretch" });
        }
      }

      const forbiddenDatesInRange = [];
let currentCheck = fromDate.clone();
while (currentCheck.isBefore(toDate) || currentCheck.isSame(toDate, "day")) {
  const dateStr = currentCheck.format("YYYY-MM-DD");
  if (FORBIDDEN_DIWALI_WEEKEND_EXTENSION.includes(dateStr)) {
    forbiddenDatesInRange.push(dateStr);
  }
  currentCheck = currentCheck.add(1, "day");
}

if (forbiddenDatesInRange.length > 0) {
  errors.push({
    segmentIndex: index,
    message: `❌ FORBIDDEN: Cannot take leave on ${forbiddenDatesInRange.join(", ")}. Diwali weekend (7-9 Nov) is already a 3-day break (Sat-Sun-Mon). Taking Friday (6th) or Tuesday (10th) would create a 5-day extended weekend, which is not allowed.`
  });
}
    }

    // Prevent applying leave only on non-working days (except Medical/RH)
    if (workingDays === 0 && !["Medical", "Restricted Holidays", "Emergency"].includes(segment.leaveType) && !segment.isEmergency) {
      errors.push({
        segmentIndex: index,
        message: "Cannot apply leave on non-working days (Sundays or yearly holidays) only. Refer the list for more details below."
      });
    }

  if (segment.leaveType === "Restricted Holidays") {
  // ✅ Use RH_OPTIONS constant (not the function)
  if (!RH_OPTIONS.some((h) => h.value === segment.restrictedHoliday)) {
    errors.push({ 
      segmentIndex: index, 
      message: "Selected date is not a valid restricted holiday." 
    });
  }
  if (segment.fullDay.from !== segment.restrictedHoliday) {
    errors.push({ 
      segmentIndex: index, 
      message: "Restricted holiday date must match the selected holiday." 
    });
  }
}
  });

  return errors;
};
  const handleGenreChange = (genre) => {
    // Check emergency leave eligibility
    if (genre === "emergency") {
      if (!canApplyEmergencyLeave) {
        toast.error("Emergency leave not enabled. Please contact your HOD.");
        return;
      }
      setIsEmergencyModal(true);
      return;
    }

    setLeaveGenre(genre);

    let initialDuration = genre === "short" ? "short" : genre === "half" ? "half" : "full";
    let initialLeaveType = genre === "medical" ? "Medical" : "";
    let initialFrom = genre === "medical" ? getSevenDaysAgo().toISOString().split("T")[0] : "";
    let initialTo = genre === "medical" ? getToday().toISOString().split("T")[0] : "";

    setLeaveSegments([
      {
        leaveType: initialLeaveType,
        isEmergency: false,
        genre: genre === "full" ? "single" : genre,
        fullDay: {
          from: initialFrom,
          to: initialTo,
          fromDuration: initialDuration,
          fromSession: "",
          toDuration: initialDuration,
          toSession: "",
        },
        compensatoryEntryId: "",
        restrictedHoliday: "",
        projectDetails: "",
        medicalCertificate: null,
      },
    ]);
    setIsModalOpen(false);
  };

  const handleEmergencyLeaveType = (type) => {
    setEmergencyLeaveType(type);
    const todayStr = getToday().format('YYYY-MM-DD');
    
    let duration = "full";
    let session = "";
    
    if (type === "half-morning") {
      duration = "half";
      session = "forenoon";
    } else if (type === "half-afternoon") {
      duration = "half";
      session = "afternoon";
    } else if (type === "short-morning") {
      duration = "short";
      session = "morning";
    } else if (type === "short-evening") {
      duration = "short";
      session = "evening";
    }

    setLeaveGenre("emergency");
    setLeaveSegments([
      {
        leaveType: "Emergency",
        isEmergency: true,
        genre: "emergency",
        fullDay: {
          from: todayStr,
          to: "",
          fromDuration: duration,
          fromSession: session,
          toDuration: duration,
          toSession: session,
        },
        compensatoryEntryId: "",
        restrictedHoliday: "",
        projectDetails: "",
        medicalCertificate: null,
      },
    ]);
    setIsEmergencyModal(false);
    setIsModalOpen(false);
  };

  // ADD this function after handleEmergencyLeaveType
const handleCompensatorySelection = () => {
  // Check if compensatory entries exist
  const availableEntries = compensatoryEntries.filter(e => e.status === "Used");
  
  if (availableEntries.length === 0) {
    toast.error("No approved compensatory entries available");
    return;
  }
  
  setIsCompensatoryModal(true);
};

// ADD this function to handle compensatory type selection
const handleCompensatoryType = (type) => {
  const todayStr = getToday().format('YYYY-MM-DD');
  
  let duration = "full";
  let session = "";
  
  if (type === "half") {
    duration = "half";
    session = "forenoon"; // Default, will be changeable
  }
  
  setLeaveGenre("compensatory");
  setCompensatoryDurationType(type);
  setLeaveSegments([
    {
      leaveType: "Compensatory",
      isEmergency: false,
      genre: "compensatory",
      fullDay: {
        from: todayStr,
        to: "",
        fromDuration: duration,
        fromSession: session,
        toDuration: duration,
        toSession: session,
      },
      compensatoryEntryId: "",
      restrictedHoliday: "",
      projectDetails: "",
      medicalCertificate: null,
    },
  ]);
  setIsCompensatoryModal(false);
  setIsModalOpen(false);
};

// 1. First, fix the getAvailableLeaveTypes function to properly handle compensatory leaves
const getAvailableLeaveTypes = (genre) => {
  const types = [];
  
  if (genre === "emergency") {
    types.push("Emergency");
  } else if (genre === "short") {
    // ❌ Short leave: No compensatory allowed
    if (leaveBalances.paidLeaves >= 0) types.push("Casual or LWP");
  } else if (genre === "half") {
    // ✅ Half day: Allow compensatory ONLY if 5-7 hours entries exist (not 8+)
    if (compensatoryEntries.length > 0) {
      const validHalfEntries = compensatoryEntries.filter(entry => 
        entry.status === "Used" && 
        entry.hours >= 5 && 
        entry.hours < 8 // Only allow half day for 5-7 hours
      );
      if (validHalfEntries.length > 0) types.push("Compensatory");
    }
    if (leaveBalances.paidLeaves >= 0) types.push("Casual or LWP");
  } else if (genre === "multiple") {
    // ✅ Multiple days: Allow compensatory based on hours
    // Check if we have any entries that match the selected duration type
    if (compensatoryDurationType === "half") {
      const validHalfEntries = compensatoryEntries.filter(entry => 
        entry.status === "Used" && 
        entry.hours >= 5 && 
        entry.hours < 8
      );
      if (validHalfEntries.length > 0) types.push("Compensatory");
    } else if (compensatoryDurationType === "full") {
      const validFullEntries = compensatoryEntries.filter(entry => 
        entry.status === "Used" && 
        entry.hours >= 8
      );
      if (validFullEntries.length > 0) types.push("Compensatory");
    } else {
      // If no duration type selected yet, show if any entries available
      if (compensatoryEntries.some(e => e.status === "Used" && e.hours >= 5)) {
        types.push("Compensatory");
      }
    }
    if (leaveBalances.paidLeaves >= 0) types.push("Casual or LWP");
  } else if (genre === "full") {
    // ✅ Full day: Allow compensatory ONLY if 8+ hours (not 5-7)
    if (compensatoryEntries.length > 0) {
      const validFullEntries = compensatoryEntries.filter(entry => 
        entry.status === "Used" && 
        entry.hours >= 8
      );
      if (validFullEntries.length > 0) types.push("Compensatory");
    }
   // ✅ FIXED: Only show RH if balance > 0 AND dates available within 3 months
  if (leaveBalances.restrictedHolidays > 0 && getAvailableRHOptions().length > 0) {
    types.push("Restricted Holidays");
  }
    if (leaveBalances.paidLeaves >= 0) types.push("Casual or LWP");
  } else if (genre === "medical") {
    // ✅ Medical leave only for confirmed employees
    if (employeeData?.employeeType === "Confirmed") {
      types.push("Medical");
    }
  } else if (genre === "compensatory") {
    // ✅ Explicitly add Compensatory for compensatory genre
    types.push("Compensatory");
  }
  
  return types;
};

// Update the handleSegmentChange function to enforce required fields
const handleSegmentChange = (index, e) => {
  const { name, value } = e.target;
  setLeaveSegments((prev) => {
    const newSegments = [...prev];
    
    if (name === "leaveType") {
      newSegments[index] = {
        ...newSegments[index],
        [name]: value,
        fullDay: {
          ...newSegments[index].fullDay,
          from: value === "Medical" && !newSegments[index].fullDay.from
            ? minDateMedical.toISOString().split("T")[0]
            : newSegments[index].fullDay.from,
          to: value === "Medical" && !newSegments[index].fullDay.to
            ? getSevenDaysLater(minDateMedical.toISOString().split("T")[0]).toISOString().split("T")[0]
            : (value === "Restricted Holidays" ? newSegments[index].fullDay.from : newSegments[index].fullDay.to),
        },
      };
    } else if (name.startsWith("fromDuration")) {
      newSegments[index] = {
        ...newSegments[index],
        fullDay: {
          ...newSegments[index].fullDay,
          fromDuration: value,
          // For half day, default to afternoon; for short, default to evening
          fromSession: value === "half" ? "afternoon" : value === "short" ? "evening" : "",
          to: value === "half" || value === "short" ? "" : newSegments[index].fullDay.to, // Reset to date
          toDuration: value === "half" || value === "short" ? value : newSegments[index].fullDay.toDuration,
          toSession: "",
        },
      };
    } else if (name.includes("fullDay")) {
      const field = name.split(".")[1];
      
      // If from date changes, reset all subsequent fields
      if (field === "from") {
         // Show a smooth transition notification
    toast.info("Resetting form due to date change...", { autoClose: 1000 });
       // Reset the entire segment
    newSegments[index] = {
      leaveType: newSegments[index].leaveType, // Keep leave type
      isEmergency: newSegments[index].isEmergency,
      genre: newSegments[index].genre,
      fullDay: {
        from: value,
        to: "",
        fromDuration: newSegments[index].fullDay.fromDuration || "full",
        fromSession: "",
        toDuration: "full",
        toSession: "",
      },
      compensatoryEntryId: "",
      restrictedHoliday: "",
      projectDetails: "",
      medicalCertificate: null,
    };

    setTimeout(() => {
      setCommonFields({
        reason: "",
        chargeGivenTo: "",
        emergencyContact: "",
      });
    }, 100);

      } else {
        let newTo = value;
        
        // For multiple days, ensure max 3 days limit
        if (field === "to" && leaveGenre === "multiple") {
          const fromDate = dayjs(newSegments[index].fullDay.from);
          const maxTo = fromDate.add(3, "day");
          if (dayjs(value).isAfter(maxTo)) {
            toast.error("Maximum 3 days allowed for multiple day leaves.");
            newTo = maxTo.toISOString().split("T")[0];
          }
        }
        
        newSegments[index] = {
          ...newSegments[index],
          fullDay: {
            ...newSegments[index].fullDay,
            [field]: field === "to" ? newTo : value,
            ...(field === "from" && newSegments[index].leaveType === "Restricted Holidays" && { to: value }),
          },
        };
      }
    } else if (name === "medicalCertificate") {
      const file = e.target.files[0];
      if (file && file.size > 5 * 1024 * 1024) {
        toast.error("File size exceeds 5MB limit");
        e.target.value = null;
        return prev;
      }
      newSegments[index][name] = file;
  // Find the handleSegmentChange function and UPDATE the restrictedHoliday handling:

} else if (name === "restrictedHoliday" && value) {
  // When RH date is selected, sync ALL related fields
  console.log("🎯 RH Selected:", value);
  
  newSegments[index] = {
    ...newSegments[index],
    restrictedHoliday: value,
    fullDay: {
      ...newSegments[index].fullDay,
      from: value,      // Set from date to RH date
      to: value,        // Set to date to RH date (same day)
      fromDuration: "full",  // RH is always full day
      toDuration: "full",
      fromSession: "",
      toSession: ""
    }
  };
  
  console.log("📝 Updated segment:", newSegments[index]);
}
    return newSegments;
  });
};
  const handleCommonFieldChange = (e) => {
    const { name, value } = e.target;
    setCommonFields((prev) => ({ ...prev, [name]: value }));
  };

  const handleChargeGivenToChange = (value) => {
    setCommonFields((prev) => ({ ...prev, chargeGivenTo: value }));
  };

// Add this helper function to calculate CL vs LWP breakdown
const calculateLeaveBreakdown = (segments) => {
  let clDays = 0;
  let lwpDays = 0;
  const totalDays = calculateTotalWorkingDays(segments);
  
  segments.forEach((segment) => {
    const segmentDays = calculateTotalWorkingDays([segment]);
    
    if (segment.leaveType === "Casual or LWP" || segment.leaveType === "Emergency") {
      if (leaveBalances.paidLeaves >= segmentDays) {
        clDays += segmentDays;
      } else {
        const availableCL = Math.max(0, leaveBalances.paidLeaves - clDays);
        clDays += availableCL;
        lwpDays += segmentDays - availableCL;
      }
    } else if (segment.leaveType === "Leave Without Pay(LWP)") {
      lwpDays += segmentDays;
    } else if (segment.leaveType === "Medical") {
      // Medical leaves counted separately
    }
  });
  
  return { clDays, lwpDays, totalDays };
};

  const addLeaveSegment = () => {
    if (!canAddMoreSegments()) {
      toast.error("Cannot add more segments. Maximum 3 days total allowed.");
      return;
    }

    setLeaveSegments((prev) => [
      ...prev,
      {
        leaveType: "",
        isEmergency: false,
        genre: leaveGenre,
        fullDay: {
          from: "",
          to: "",
          fromDuration: "full",
          fromSession: "",
          toDuration: "full",
          toSession: "",
        },
        compensatoryEntryId: "",
        restrictedHoliday: "",
        projectDetails: "",
        medicalCertificate: null,
      },
    ]);
  };

  const removeLeaveSegment = (index) => {
    setLeaveSegments((prev) => prev.filter((_, i) => i !== index));
  };

  const getLeaveDuration = () => {
    if (leaveSegments.length === 0) return { from: "", to: "" };
    const fromDates = leaveSegments.map((s) => dayjs(s.fullDay.from));
    const toDates = leaveSegments.map((s) => (s.fullDay.to ? dayjs(s.fullDay.to) : dayjs(s.fullDay.from)));
    const minFrom = fromDates.reduce((min, date) => (date.isBefore(min) ? date : min), fromDates[0]);
    const maxTo = toDates.reduce((max, date) => (date.isAfter(max) ? date : max), toDates[0]);
    return {
      from: minFrom.format("YYYY-MM-DD"),
      to: leaveGenre === "multiple" || leaveGenre === "medical" ? maxTo.format("YYYY-MM-DD") : minFrom.format("YYYY-MM-DD"),
    };
  };

  const getSummaryHeaders = () => {
    const headers = ["Leave Type", "From Date", "From Duration"];
    if (leaveGenre === "multiple" || leaveGenre === "medical") headers.push("To Date", "To Duration");
    if (leaveSegments.some((s) => s.leaveType === "Compensatory")) headers.push("Compensatory Entry", "Project Details");
    if (leaveSegments.some((s) => s.leaveType === "Restricted Holidays")) headers.push("Restricted Holiday");
    if (leaveSegments.some((s) => s.leaveType === "Medical")) headers.push("Medical Certificate");
    return headers;
  };

  const getSummaryData = (segment, index) => {
    const data = [
      segment.leaveType,
      segment.fullDay.from,
      `${segment.fullDay.fromDuration}${segment.fullDay.fromDuration !== "full" ? ` (${segment.fullDay.fromSession})` : ""}`,
    ];
    if (leaveGenre === "multiple" || leaveGenre === "medical") {
      data.push(
        segment.fullDay.to || segment.fullDay.from,
        `${segment.fullDay.toDuration || segment.fullDay.fromDuration}${segment.fullDay.toDuration !== "full" ? ` (${segment.fullDay.toSession})` : ""}`
      );
    }
    if (segment.leaveType === "Compensatory") {
      const entry = compensatoryEntries.find((e) => e._id === segment.compensatoryEntryId);
      data.push(entry ? `${new Date(entry.date).toLocaleDateString()} - ${entry.hours} hours` : "", segment.projectDetails);
    }
  if (segment.leaveType === "Restricted Holidays") {
  // ✅ FIXED: Use RH_OPTIONS constant
  const holiday = RH_OPTIONS.find((h) => h.value === segment.restrictedHoliday);
  data.push(holiday ? holiday.label : "");
}
    if (segment.leaveType === "Medical") {
      data.push(segment.medicalCertificate ? "Uploaded" : "Not Uploaded");
    }
    return data;
  };

const tileDisabled = ({ date }) => {
  const dateStr = dayjs(date).format("YYYY-MM-DD");
  const todayStr = getToday().format('YYYY-MM-DD');

  // Always disable current date for non-emergency leaves
  if (dateStr === todayStr && leaveGenre !== "emergency") {
    return true;
  }
  
  // Disable past dates (except for medical leave)
  if (dayjs(dateStr).isBefore(getToday(), 'day') && leaveGenre !== "medical") {
    return true;
  }
  
  return (
    existingLeaves.some((leave) => {
      // Skip rejected and cancelled leaves
      if (leave.status === "Rejected" || leave.status === "Cancelled") {
        return false;
      }
      
      const leaveFrom = dayjs(leave.fullDay.from);
      const leaveTo = leave.fullDay.to ? dayjs(leave.fullDay.to) : leaveFrom;
      return (
        dayjs(dateStr).isSame(leaveFrom, "day") ||
        dayjs(dateStr).isSame(leaveTo, "day") ||
        (dayjs(dateStr).isAfter(leaveFrom) && dayjs(dateStr).isBefore(leaveTo))
      );
    })
  );
};

const tileClassName = ({ date, view }) => {
  // Only apply styling to month view (day tiles)
  if (view !== 'month') return null;
  
  const dateStr = dayjs(date).format("YYYY-MM-DD");
  const classes = [];

  // Priority 1: Forbidden Diwali dates (highest priority)
  if (FORBIDDEN_DIWALI_WEEKEND_EXTENSION.includes(dateStr)) {
    classes.push("forbidden-date");
    return classes.join(" ");
  }

  // Priority 2: RH dates (purple)
  if (RH_OPTIONS.some((h) => h.value === dateStr)) {
    classes.push("rh-date");
    return classes.join(" ");
  }

  // Priority 3: Sunday or Fixed Holiday (red)
  if (date.getDay() === 0 || FIXED_HOLIDAYS.some((h) => h.date === dateStr)) {
    classes.push("holiday-date");
    return classes.join(" ");
  }

  return null;
};



const handleSubmit = async (e) => {
  e.preventDefault();
  if (submitting) return;

  console.log("📤 Submitting Leave Data:", {
    segments: leaveSegments.map(s => ({
      leaveType: s.leaveType,
      restrictedHoliday: s.restrictedHoliday,
      from: s.fullDay.from,
      to: s.fullDay.to,
      fromDuration: s.fullDay.fromDuration
    })),
    genre: leaveGenre,
    reason: commonFields.reason
  });

  setSubmitting(true);
  setValidationErrors([]);

  const errors = validateLeaveDates(leaveSegments);
  if (errors.length > 0) {
    setValidationErrors(errors);
    toast.error("Please fix validation errors before submitting.");
    setSubmitting(false);
    return;
  }

  try {
    const formData = new FormData();
    const leaveData = {
      segments: leaveSegments.map((segment) => ({
        ...segment,
        fullDay: {
          ...segment.fullDay,
          from: dayjs(segment.fullDay.from).format("YYYY-MM-DD"),
          to: segment.fullDay.to ? dayjs(segment.fullDay.to).format("YYYY-MM-DD") : undefined,
        },
      })),
      reason: commonFields.reason,
      chargeGivenTo: commonFields.chargeGivenTo,
      emergencyContact: commonFields.emergencyContact,
      genre: leaveGenre,
    };

    leaveData.segments.forEach((segment, index) => {
      if (segment.medicalCertificate) {
        formData.append(`medicalCertificate[${index}]`, segment.medicalCertificate);
      }
    });
    formData.append("leaveData", JSON.stringify(leaveData));

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

   const res = await api.post("/leaves", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      signal: controller.signal,
    });
clearTimeout(timeoutId);

// ENHANCED SUCCESS MESSAGE with navigation
const summary = res.data.summary || {};
const breakdown = calculateLeaveBreakdown(leaveSegments);

let successMessage = `✅ Leave Applied Successfully!\n\n`;
successMessage += `📅 Duration: ${summary.fromDate || 'N/A'}${summary.toDate && summary.toDate !== summary.fromDate ? ` to ${summary.toDate}` : ''}\n`;
successMessage += `📊 Total Days: ${summary.totalDays?.toFixed(2) || '0'} working days\n`;

if (breakdown.clDays > 0) {
  successMessage += `✓ CL Deducted: ${breakdown.clDays.toFixed(2)} days\n`;
}
if (breakdown.lwpDays > 0) {
  successMessage += `⚠ LWP Deducted: ${breakdown.lwpDays.toFixed(2)} days\n`;
}

successMessage += `📝 Leave Type: ${summary.leaveType || 'N/A'}\n\n`;
successMessage += `Click OK to go to Dashboard`;

// Show alert
if (window.confirm(successMessage)) {
  navigate('/employee/employee-dashboard');
}


    // Reset emergency leave toggle if emergency leave was applied
    if (leaveGenre === "emergency") {
      setCanApplyEmergencyLeave(false);
      try {
        await api.put(`/employees/${user._id}/emergency-leave-toggle`, {
          canApplyEmergencyLeave: false,
        });
      } catch (err) {
        console.error("Failed to update emergency leave toggle:", err);
        toast.error("Failed to update emergency leave status. Please contact support.");
      }
    }

    // Reset form
    setLeaveGenre(null);
    setLeaveDurationType(null);
    setIsModalOpen(true);
    setCommonFields({ reason: "", chargeGivenTo: "", emergencyContact: "" });
    setLeaveSegments([
      {
        leaveType: "",
        isEmergency: false,
        genre: "",
        fullDay: { from: "", to: "", fromDuration: "full", fromSession: "", toDuration: "full", toSession: "" },
        compensatoryEntryId: "",
        restrictedHoliday: "",
        projectDetails: "",
        medicalCertificate: null,
      },
    ]);

    // Refresh employee data to ensure balances are updated
    try {
      const empResponse = await api.get("/dashboard/employee-info");
      setEmployeeData(empResponse.data);
      setLeaveBalances({
        compensatoryAvailable: empResponse.data.compensatoryLeaves || 0,
        paidLeaves: empResponse.data.paidLeaves || 0,
        unpaidLeavesTaken: empResponse.data.unpaidLeavesTaken || 0,
        medicalLeaves: empResponse.data.medicalLeaves || 0,
        restrictedHolidays: empResponse.data.restrictedHolidays || 0,
      });
      setCanApplyEmergencyLeave(empResponse.data.canApplyEmergencyLeave || false);
    } catch (err) {
      console.error("Failed to refresh employee data:", err);
      toast.error("Failed to refresh leave balances.");
    }
  } catch (err) {
    if (err.name === "AbortError") {
      toast.error("Request timed out. Please try again.");
    } else {
      toast.error(err.response?.data?.message || "Failed to submit leave");
      setValidationErrors(err.response?.data?.errors || []);
    }
  } finally {
    setSubmitting(false);
  }
};

  

  return (
    <ContentLayout>
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Select Leave Type</DialogTitle>
            </DialogHeader>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Button 
                onClick={() => handleGenreChange("short")}
                disabled={!canApplyShortLeave}
                title={!canApplyShortLeave ? "Short leave not available during current shift period" : ""}
              >
                Short Leave (0.25 Day)
              </Button>
              <Button onClick={() => handleGenreChange("half")}>Half Day (0.5 Day)</Button>
              <Button onClick={() => handleGenreChange("full")}>Single Day</Button>
              <Button onClick={() => handleGenreChange("multiple")}>Multiple Days</Button>
              {/* ✅ UPDATED: Only show Medical for Confirmed employees */}
      {employeeData?.employeeType === "Confirmed" && (
        <Button onClick={() => handleGenreChange("medical")}>Medical Leave</Button>
      )}
{/* NEW COMPENSATORY BUTTON */}
      <Button 
        onClick={handleCompensatorySelection}
        disabled={compensatoryEntries.filter(e => e.status === "Used").length === 0}
        className="bg-purple-500 hover:bg-purple-600 text-white"
        title={compensatoryEntries.filter(e => e.status === "Used").length === 0 
          ? "No approved compensatory leaves available" 
          : "Use your approved compensatory leave"
        }
      >
        Compensatory Leave ({compensatoryEntries.filter(e => e.status === "Used").length})
      </Button>

              <Button 
                onClick={() => handleGenreChange("emergency")}
                disabled={!canApplyEmergencyLeave}
                className="bg-orange-500 hover:bg-orange-600 text-white"
                title={!canApplyEmergencyLeave ? "Emergency leave not enabled by HOD" : ""}
              >
                Unplanned Leave (Today Only)
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* NEW COMPENSATORY TYPE MODAL */}
<Dialog open={isCompensatoryModal} onOpenChange={setIsCompensatoryModal}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Select Compensatory Leave Duration</DialogTitle>
    </DialogHeader>
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Select the duration based on your approved compensatory hours. You can only claim what you've earned.
      </p>
      <div className="grid grid-cols-1 gap-3">
        {/* Half Day Option - only if 5-7 hours available (not 8+) */}
        {compensatoryEntries.some(e => e.status === "Used" && e.hours >= 5 && e.hours < 8) && (
          <Button 
            onClick={() => handleCompensatoryType("half")}
            className="justify-start text-left"
          >
            <div>
              <div className="font-medium">Half Day (5 hours)</div>
              <div className="text-xs text-muted-foreground">
                Available entries: {compensatoryEntries.filter(e => e.status === "Used" && e.hours >= 5 && e.hours < 8).length}
              </div>
            </div>
          </Button>
        )}
        
        {/* Full Day Option - only if 8+ hours available */}
        {compensatoryEntries.some(e => e.status === "Used" && e.hours >= 8) && (
          <Button 
            onClick={() => handleCompensatoryType("full")}
            className="justify-start text-left"
          >
            <div>
              <div className="font-medium">Full Day (8 hours)</div>
              <div className="text-xs text-muted-foreground">
                Available entries: {compensatoryEntries.filter(e => e.status === "Used" && e.hours >= 8).length}
              </div>
            </div>
          </Button>
        )}
        
        {/* Show message if no valid entries */}
        {!compensatoryEntries.some(e => e.status === "Used" && e.hours >= 5) && (
          <div className="text-center text-sm text-muted-foreground py-4">
            No compensatory entries with sufficient hours available
          </div>
        )}
        
        {/* Show specific guidance if only full day entries exist but user might expect half day */}
        {compensatoryEntries.some(e => e.status === "Used" && e.hours >= 8) && 
         !compensatoryEntries.some(e => e.status === "Used" && e.hours >= 5 && e.hours < 8) && (
          <div className="text-center text-xs text-blue-600 bg-blue-50 p-2 rounded">
            Note: You have {compensatoryEntries.filter(e => e.status === "Used" && e.hours >= 8).length} full day entry. 
            These cannot be split into half days. You must take a full day for each 8-hour entry.
          </div>
        )}
        
        {/* Show specific guidance if only half day entries exist */}
        {compensatoryEntries.some(e => e.status === "Used" && e.hours >= 5 && e.hours < 8) && 
         !compensatoryEntries.some(e => e.status === "Used" && e.hours >= 8) && (
          <div className="text-center text-xs text-blue-600 bg-blue-50 p-2 rounded">
            Note: You have {compensatoryEntries.filter(e => e.status === "Used" && e.hours >= 5 && e.hours < 8).length} half day entries. 
            You can only take half days for these entry.
          </div>
        )}
      </div>
    </div>
  </DialogContent>
</Dialog>


     <Dialog open={isEmergencyModal} onOpenChange={setIsEmergencyModal}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Select Unplanned Leave Type</DialogTitle>
    </DialogHeader>
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Unplanned leave is only for today's date. Select the type:
      </p>
      <div className="grid grid-cols-1 gap-3">
        <Button 
          onClick={() => handleEmergencyLeaveType("full")}
          className="justify-start text-left"
        >
          <div>
            <div className="font-medium">Full Day</div>
            <div className="text-xs text-muted-foreground">Available anytime on the same day</div>
          </div>
        </Button>
        <Button 
          onClick={() => handleEmergencyLeaveType("half-morning")}
          className="justify-start text-left"
        >
          <div>
            <div className="font-medium">Half Day - Morning Session</div>
            <div className="text-xs text-muted-foreground">Available anytime on the same day</div>
          </div>
        </Button>
        <Button 
          onClick={() => handleEmergencyLeaveType("half-afternoon")}
          className="justify-start text-left"
        >
          <div>
            <div className="font-medium">Half Day - Afternoon Session</div>
            <div className="text-xs text-muted-foreground">Available anytime on the same day</div>
          </div>
        </Button>
        {canApplyShortLeaveForDate(getToday().format('YYYY-MM-DD')) && (
          <>
            <Button 
              onClick={() => handleEmergencyLeaveType("short-morning")}
              className="justify-start text-left"
            >
              <div>
                <div className="font-medium">Short Leave - Morning Session</div>
                <div className="text-xs text-muted-foreground">Available anytime on the same day</div>
              </div>
            </Button>
            <Button 
              onClick={() => handleEmergencyLeaveType("short-evening")}
              className="justify-start text-left"
            >
              <div>
                <div className="font-medium">Short Leave - Evening Session</div>
                <div className="text-xs text-muted-foreground">Available anytime on the same day</div>
              </div>
            </Button>
          </>
        )}
      </div>
    </div>
  </DialogContent>
</Dialog>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
          <div className="xl:col-span-3">
            <Card className="shadow-lg">
              <CardContent className="p-6">
                {leaveGenre === null ? (
                  <div className="text-center text-muted-foreground">
                    Please select a leave type to proceed.
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-8">
                    {leaveSegments.map((segment, index) => (
                      <div key={index} className="bg-muted/20 p-6 rounded-lg border border-border space-y-6">
                        <div className="flex justify-between items-center">
                          <h3 className="text-lg font-semibold text-primary">
                            {segment.isEmergency ? "Unplanned Leave" : `Leave Segment ${index + 1}`}
                            {leaveGenre === "multiple" && (
                              <span className="text-sm font-normal text-muted-foreground ml-2">
                                (Total: {calculateTotalWorkingDays(leaveSegments).toFixed(2)} days)
                              </span>
                            )}
                          </h3>
                          {(leaveGenre === "multiple" || leaveGenre === "medical") && leaveSegments.length > 1 && (
                            <Button
                              type="button"
                              variant="destructive"
                              onClick={() => removeLeaveSegment(index)}
                            >
                              Remove
                            </Button>
                          )}
                        </div>
 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">
                              Leave Type <span className="text-destructive text-red-700">*</span>
                            </Label>
                            <Select
                              value={segment.leaveType}
                              onValueChange={(value) => handleSegmentChange(index, { target: { name: "leaveType", value } })}
                              disabled={segment.isEmergency}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select leave type" />
                              </SelectTrigger>
                              <SelectContent>
                                {getAvailableLeaveTypes(leaveGenre).map((type) => (
                                  <SelectItem key={type} value={type}>
                                    {type}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                 {segment.leaveType === "Restricted Holidays" && (
  <div className="space-y-2">
    <Label className="text-sm font-medium">
      Restricted Holiday <span className="text-destructive text-red-700">*</span>
    </Label>
    <Select
      value={segment.restrictedHoliday}
      onValueChange={(value) =>
        handleSegmentChange(index, { target: { name: "restrictedHoliday", value } })
      }
    >
      <SelectTrigger>
        <SelectValue placeholder="Select restricted holiday" />
      </SelectTrigger>
      <SelectContent>
        {/* ✅ REPLACE RH_OPTIONS with getAvailableRHOptions() */}
        {getAvailableRHOptions().map((holiday) => (
          <SelectItem key={holiday.value} value={holiday.value}>
            {holiday.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
    {/* ✅ ADD helpful message */}
    <p className="text-xs text-muted-foreground">
      📅 RH leaves can only be planned up to 3 months in advance
    </p>
  </div>
)}
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">
                              From Date <span className="text-destructive text-red-700">*</span>
                            </Label>
                            {segment.leaveType === "Restricted Holidays" ? (
                              /* Read-only display — date is driven by RH selection above */
                              <div className="flex items-center h-10 px-3 rounded-md border border-input bg-muted text-sm text-muted-foreground">
                                {segment.fullDay.from
                                  ? dayjs(segment.fullDay.from).format("DD MMM YYYY")
                                  : "Select a holiday above"}
                              </div>
                            ) : (
                              <Input
                                type="date"
                                value={segment.fullDay.from}
                                onChange={(e) =>
                                  handleSegmentChange(index, { target: { name: "fullDay.from", value: e.target.value } })
                                }
                                min={getMinDate(segment.leaveType, segment.isEmergency)}
                                max={segment.isEmergency ? getToday().format('YYYY-MM-DD') : maxDateBase.toISOString().split("T")[0]}
                                disabled={segment.isEmergency}
                                required
                              />
                            )}
                          </div>

                       {/* Enhanced duration selection - REPLACE existing duration select */}
{(leaveGenre === "multiple" || leaveGenre === "short" || leaveGenre === "half" || segment.isEmergency) && (
  <div className="space-y-2">
    <Label className="text-sm font-medium">From Duration <span className="text-destructive text-red-700">*</span></Label>
    <Select
      value={segment.fullDay.fromDuration}
      onValueChange={(value) => handleSegmentChange(index, { target: { name: "fullDay.fromDuration", value } })}
      disabled={segment.isEmergency || leaveGenre === "half" || leaveGenre === "short"}
    >
      <SelectTrigger>
        <SelectValue placeholder="Select duration" />
      </SelectTrigger>
      <SelectContent>
        {segment.isEmergency ? (
          <SelectItem value={segment.fullDay.fromDuration}>
            {segment.fullDay.fromDuration === "full" ? "Full Day" : 
             segment.fullDay.fromDuration === "half" ? "Half Day" : "Short Leave"}
          </SelectItem>
        ) : leaveGenre === "half" ? (
          <SelectItem value="half">Half Day (0.5)</SelectItem>
        ) : leaveGenre === "short" ? (
          <SelectItem value="short">Short Leave (0.25)</SelectItem>
        ) : (
          <>
            <SelectItem value="full">Full Day (1.0)</SelectItem>
            <SelectItem value="half">Half Day (0.5)</SelectItem>
            {canApplyShortLeaveForDate(segment.fullDay.from) && (
              <SelectItem value="short">Short Leave (0.25)</SelectItem>
            )}
          </>
        )}
      </SelectContent>
    </Select>
    {(leaveGenre === "half" || leaveGenre === "short") && (
      <p className="text-xs text-muted-foreground">
        To change duration type, go back and select different leave type.
      </p>
    )}
  </div>
)}

   {/* Session selection - REPLACE EXISTING SESSION SELECT */}
{((leaveGenre === "short" || leaveGenre === "half" || leaveGenre === "multiple" || leaveGenre === "emergency") || segment.isEmergency) && 
 (segment.fullDay.fromDuration === "half" || segment.fullDay.fromDuration === "short") && (
  <div className="space-y-2">
    <Label className="text-sm font-medium">
      From Session <span className="text-destructive text-red-700">*</span>
    </Label>
    <Select
      value={segment.fullDay.fromSession}
      onValueChange={(value) => handleSegmentChange(index, { target: { name: "fullDay.fromSession", value } })}
      disabled={segment.isEmergency}
      required
    >
      <SelectTrigger>
        <SelectValue placeholder="Select session" />
      </SelectTrigger>
      <SelectContent>
        {segment.fullDay.from && (() => {
          const effectiveShift = getEffectiveShiftForDate(segment.fullDay.from);
          const config = shiftConfigs[effectiveShift];
          
        if (leaveGenre === "emergency" || segment.isEmergency) {
            if (segment.fullDay.fromDuration === "half" && config?.half) {
              return (
                <>
                  <SelectItem value="forenoon">{config.half.forenoon}</SelectItem>
                  <SelectItem value="afternoon">{config.half.afternoon}</SelectItem>
                </>
              );
            } else if (segment.fullDay.fromDuration === "short" && config?.short) {
              return (
                <>
                  <SelectItem value="morning">{config.short.morning}</SelectItem>
                  <SelectItem value="evening">{config.short.evening}</SelectItem>
                </>
              );
            }
          }
          // For MULTIPLE days leave - restrict to afternoon/evening for from date
          else if (leaveGenre === "multiple") {
            if (segment.fullDay.fromDuration === "half" && config?.half) {
              return (
                <SelectItem value="afternoon">{config.half.afternoon}</SelectItem>
              );
            } else if (segment.fullDay.fromDuration === "short" && config?.short) {
              return (
                <SelectItem value="evening">{config.short.evening}</SelectItem>
              );
            }
          } 
          // For SINGLE day half/short leaves - show BOTH sessions
          else if (leaveGenre === "half" || leaveGenre === "short") {
            if (segment.fullDay.fromDuration === "half" && config?.half) {
              return (
                <>
                  <SelectItem value="forenoon">{config.half.forenoon}</SelectItem>
                  <SelectItem value="afternoon">{config.half.afternoon}</SelectItem>
                </>
              );
            } else if (segment.fullDay.fromDuration === "short" && config?.short) {
              return (
                <>
                  <SelectItem value="morning">{config.short.morning}</SelectItem>
                  <SelectItem value="evening">{config.short.evening}</SelectItem>
                </>
              );
            }
          }
          return null;
        })()}
      </SelectContent>
    </Select>

    
  </div>
)}
 {/* Update To Date input - REPLACE EXISTING */}
{(leaveGenre === "multiple" || leaveGenre === "medical") && !segment.isEmergency && (
  <div className="space-y-2">
    <Label className="text-sm font-medium">
      To Date <span className="text-destructive text-red-700">*</span>
    </Label>
    <Input
      type="date"
      value={segment.fullDay.to}
      onChange={(e) => handleSegmentChange(index, { target: { name: "fullDay.to", value: e.target.value } })}
      min={segment.fullDay.from ? dayjs(segment.fullDay.from).add(1, "day").format("YYYY-MM-DD") : ""}
      max={getMaxToDate(
        segment.fullDay.from, 
        segment.leaveType, 
        segment.fullDay.fromDuration, 
        segment.fullDay.fromSession
      )}
      disabled={!segment.fullDay.from}
      required
    />
    {segment.fullDay.from && segment.fullDay.fromDuration && (
      <p className="text-xs text-muted-foreground mt-1">
        {(() => {
          const fromDuration = segment.fullDay.fromDuration;
          const fromSession = segment.fullDay.fromSession;
          const fromDate = dayjs(segment.fullDay.from);
          
          if (fromDuration === "full" || 
              (fromDuration === "half" && fromSession === "forenoon") || 
              (fromDuration === "short" && fromSession === "morning")) {
            return "Maximum 3 days allowed (including start date)";
          } else {
            return "Maximum 4 days allowed, but 4th day must be half-forenoon or short-morning only";
          }
        })()}
      </p>
    )}
  </div>
)}

                    {/* To Duration for multiple days - REPLACE EXISTING */}
{leaveGenre === "multiple" && segment.fullDay.to && (
  <div className="space-y-2">
    <Label className="text-sm font-medium">To Duration</Label>
    <Select
      value={segment.fullDay.toDuration}
      onValueChange={(value) => handleSegmentChange(index, { target: { name: "fullDay.toDuration", value } })}
    >
      <SelectTrigger>
        <SelectValue placeholder="Select to duration" />
      </SelectTrigger>
      <SelectContent>
        {(() => {
          const fromDate = dayjs(segment.fullDay.from);
          const toDate = dayjs(segment.fullDay.to);
          const daysDiff = toDate.diff(fromDate, 'day');
          
          // If it's the 4th day (daysDiff === 3), only allow half-forenoon or short-morning
          if (daysDiff === 3) {
            const fromDuration = segment.fullDay.fromDuration;
            const fromSession = segment.fullDay.fromSession;
            
            // Only allow if from date was afternoon/evening
            if ((fromDuration === "half" && fromSession === "afternoon") || 
                (fromDuration === "short" && fromSession === "evening")) {
              return (
                <>
                  <SelectItem value="half">Half Day (0.5)</SelectItem>
                  {canApplyShortLeaveForDate(segment.fullDay.to) && (
                    <SelectItem value="short">Short Leave (0.25)</SelectItem>
                  )}
                </>
              );
            } else {
              // Disable all options for 4th day if from date wasn't afternoon/evening
              return (
                <>
                  <SelectItem value="full" disabled>
                    Full Day (1.0) - Not allowed on 4th day
                  </SelectItem>
                  <SelectItem value="half" disabled>
                    Half Day (0.5) - Not allowed on 4th day
                  </SelectItem>
                  {canApplyShortLeaveForDate(segment.fullDay.to) && (
                    <SelectItem value="short" disabled>
                      Short Leave (0.25) - Not allowed on 4th day
                    </SelectItem>
                  )}
                </>
              );
            }
          } 
          // Normal case (days 1-3)
          else {
            return (
              <>
                <SelectItem value="full">Full Day (1.0)</SelectItem>
                <SelectItem value="half">Half Day (0.5)</SelectItem>
                {canApplyShortLeaveForDate(segment.fullDay.to) && (
                  <SelectItem value="short">Short Leave (0.25)</SelectItem>
                )}
              </>
            );
          }
        })()}
      </SelectContent>
    </Select>
  </div>
)}

{/* To Session - REPLACE EXISTING */}
{leaveGenre === "multiple" && segment.fullDay.to && 
 (segment.fullDay.toDuration === "half" || segment.fullDay.toDuration === "short") && (
  <div className="space-y-2">
    <Label className="text-sm font-medium">To Session</Label>
    <Select
      value={segment.fullDay.toSession}
      onValueChange={(value) => handleSegmentChange(index, { target: { name: "fullDay.toSession", value } })}
    >
      <SelectTrigger>
        <SelectValue placeholder="Select to session" />
      </SelectTrigger>
      <SelectContent>
        {segment.fullDay.to && (() => {
          const effectiveShift = getEffectiveShiftForDate(segment.fullDay.to);
          const config = shiftConfigs[effectiveShift];
          const fromDate = dayjs(segment.fullDay.from);
          const toDate = dayjs(segment.fullDay.to);
          const daysDiff = toDate.diff(fromDate, 'day');
          
          // For 4th day (daysDiff === 3), only allow forenoon/morning
          if (daysDiff === 3) {
            const fromDuration = segment.fullDay.fromDuration;
            const fromSession = segment.fullDay.fromSession;
            
            // Only allow if from date was afternoon/evening
            if ((fromDuration === "half" && fromSession === "afternoon") || 
                (fromDuration === "short" && fromSession === "evening")) {
              if (segment.fullDay.toDuration === "half" && config?.half) {
                return (
                  <SelectItem value="forenoon">{config.half.forenoon}</SelectItem>
                );
              } else if (segment.fullDay.toDuration === "short" && config?.short) {
                return (
                  <SelectItem value="morning">{config.short.morning}</SelectItem>
                );
              }
            } else {
              // Show disabled options if 4th day but from date wasn't afternoon/evening
              if (segment.fullDay.toDuration === "half" && config?.half) {
                return (
                  <>
                    <SelectItem value="forenoon" disabled>
                      {config.half.forenoon} - Not allowed (from date not afternoon/evening)
                    </SelectItem>
                    <SelectItem value="afternoon" disabled>
                      {config.half.afternoon} - Not allowed on 4th day
                    </SelectItem>
                  </>
                );
              } else if (segment.fullDay.toDuration === "short" && config?.short) {
                return (
                  <>
                    <SelectItem value="morning" disabled>
                      {config.short.morning} - Not allowed (from date not afternoon/evening)
                    </SelectItem>
                    <SelectItem value="evening" disabled>
                      {config.short.evening} - Not allowed on 4th day
                    </SelectItem>
                  </>
                );
              }
            }
          } 
          // Normal continuity logic for days 1-3
          else {
            if (segment.fullDay.toDuration === "half" && config?.half) {
              return (
                <>
                  <SelectItem value="forenoon">{config.half.forenoon}</SelectItem>
                  <SelectItem value="afternoon" disabled>
                    {config.half.afternoon} (Use forenoon for continuity)
                  </SelectItem>
                </>
              );
            } else if (segment.fullDay.toDuration === "short" && config?.short) {
              return (
                <>
                  <SelectItem value="morning">{config.short.morning}</SelectItem>
                  <SelectItem value="evening" disabled>
                    {config.short.evening} (Use morning for continuity)
                  </SelectItem>
                </>
              );
            }
          }
          return null;
        })()}
      </SelectContent>
    </Select>
  </div>
)}
{segment.leaveType === "Compensatory" && (
  <div className="md:col-span-2 lg:col-span-3 space-y-4">
    <div className="space-y-2">
      <Label className="text-sm font-medium">
        Select Compensatory Entry <span className="text-destructive text-red-700">*</span>
      </Label>
      <Select
        value={segment.compensatoryEntryId}
        onValueChange={(value) => {
          handleSegmentChange(index, { target: { name: "compensatoryEntryId", value } });
          
          // Auto-fill project details from the selected entry if needed
          const selectedEntry = compensatoryEntries.find(e => e._id === value);
          if (selectedEntry) {
            console.log("Selected compensatory entry:", selectedEntry);
          }
        }}
        required
      >
        <SelectTrigger>
          <SelectValue placeholder="Select compensatory entry" />
        </SelectTrigger>
        <SelectContent>
          {compensatoryEntries
            .filter(entry => {
              if (entry.status !== "Used") return false;
              
              // Filter based on duration type - strict enforcement
              if (compensatoryDurationType === "half") {
                // For half day, only allow entries with 5-7 hours
                return entry.hours >= 5 && entry.hours < 8;
              }
              if (compensatoryDurationType === "full") {
                // For full day, only allow entries with 8+ hours
                return entry.hours >= 8;
              }
              
              return true;
            })
            .map((entry) => (
              <SelectItem key={entry._id} value={entry._id}>
                {dayjs(entry.date).format('DD MMM YYYY')} - {entry.hours}h 
                {entry.hours >= 8 ? " (Full Day Only)" : entry.hours >= 5 ? " (Half Day Only)" : ""}
                <span className="text-xs text-green-600 ml-2">✓ Approved by HR</span>
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        ℹ️ Only HR-approved compensatory entries are shown
      </p>
    </div>
    
    {/* Show selected entry details */}
    {segment.compensatoryEntryId && (() => {
      const selectedEntry = compensatoryEntries.find(e => e._id === segment.compensatoryEntryId);
      return selectedEntry ? (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm">
          <p className="font-medium text-blue-900">Selected Entry Details:</p>
          <p className="text-blue-700">Worked on: {dayjs(selectedEntry.date).format('DD MMMM YYYY')}</p>
          <p className="text-blue-700">Hours: {selectedEntry.hours}</p>
          <p className="text-blue-700">Using for: {compensatoryDurationType === "full" ? "Full Day" : "Half Day"} leave</p>
        </div>
      ) : null;
    })()}
  </div>
)}
{segment.leaveType === "Compensatory" && 
 segment.fullDay.fromDuration === "half" && (
  <div className="space-y-2">
    <Label className="text-sm font-medium">
      From Session <span className="text-destructive text-red-700">*</span>
    </Label>
    <Select
      value={segment.fullDay.fromSession}
      onValueChange={(value) => handleSegmentChange(index, { target: { name: "fullDay.fromSession", value } })}
      required
    >
      <SelectTrigger>
        <SelectValue placeholder="Select session" />
      </SelectTrigger>
      <SelectContent>
        {segment.fullDay.from && (() => {
          // Get the effective shift for the selected date
          const effectiveShift = getEffectiveShiftForDate(segment.fullDay.from);
          // Get the shift configuration - default to General if not found
          const config = shiftConfigs[effectiveShift] || shiftConfigs["General (09:00-17:30)"];
          
          if (config?.half) {
            // For half day, show both forenoon and afternoon sessions with their actual time ranges
            return (
              <>
                <SelectItem value="forenoon">
                  Forenoon: {config.half.forenoon}
                </SelectItem>
                <SelectItem value="afternoon">
                  Afternoon: {config.half.afternoon}
                </SelectItem>
              </>
            );
          }
          return null;
        })()}
      </SelectContent>
    </Select>
    {segment.fullDay.from && (() => {
      const effectiveShift = getEffectiveShiftForDate(segment.fullDay.from);
      const config = shiftConfigs[effectiveShift] || shiftConfigs["General (09:00-17:30)"];
      
      return (
        <p className="text-xs text-muted-foreground mt-1">
          Based on your {effectiveShift} shift:
          {config?.half && (
            <> Forenoon: {config.half.forenoon} | Afternoon: {config.half.afternoon}</>
          )}
        </p>
      );
    })()}
  </div>
)}

                          {segment.leaveType === "Medical" && segment.fullDay.fromDuration === "full" && (
                            <div className="md:col-span-2 lg:col-span-3 space-y-2">
                              <Label className="text-sm font-medium">
                                Medical Certificate (JPEG/PDF, max 5MB, optional)
                              </Label>
                              <Input
                                type="file"
                                accept="image/jpeg,image/jpg,application/pdf"
                                onChange={(e) => handleSegmentChange(index, e)}
                                name="medicalCertificate"
                              />
                              <p className="text-xs text-muted-foreground">
                                Note: If not uploaded now, you must submit a medical certificate within 24 hours of rejoining.
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}

                    {/* {(leaveGenre === "multiple" || leaveGenre === "medical") && !leaveSegments[0]?.isEmergency && (
                      <div className="flex justify-center">
        
<Button
  type="button"
  variant="outline"
  onClick={addLeaveSegment}
  disabled={!canAddMoreSegments()}
>
  {canAddMoreSegments() 
    ? `Add Another Leave Segment (${Math.max(0, 3 - calculateTotalWorkingDays(leaveSegments)).toFixed(2)} days left)`
    : "Maximum 3 days limit reached"
  }
</Button>
                      </div>
                    )} */}

                    <div className="bg-muted/30 p-6 rounded-lg border border-border space-y-6">
                      <h3 className="text-lg font-semibold text-primary">Additional Information</h3>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="lg:col-span-2 space-y-2">
                          <Label className="text-sm font-medium">
                            Reason <span className="text-destructive text-red-700">*</span>
                          </Label>
                          <Textarea
                            name="reason"
                            value={commonFields.reason}
                            onChange={handleCommonFieldChange}
                            rows={4}
                            placeholder="Please provide a detailed reason for your leave..."
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-sm font-medium">
                            Charge Given To <span className="text-destructive text-red-700">*</span>
                          </Label>
                          <Select
                            value={commonFields.chargeGivenTo}
                            onValueChange={handleChargeGivenToChange}
                            disabled={employees.length === 0}
                          >
                            <SelectTrigger>
                              <SelectValue
                                placeholder={employees.length === 0 ? "No available employees" : "Select employee"}
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {employees.map((employee) => (
                                <SelectItem key={employee._id} value={employee._id}>
                                  {employee.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label className="text-sm font-medium">Emergency Contact and Address</Label>
                          <Input
                            name="emergencyContact"
                            value={commonFields.emergencyContact}
                            onChange={handleCommonFieldChange}
                            placeholder="Contact address & mobile number"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-between items-center pt-6">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setLeaveGenre(null);
                          setLeaveDurationType(null);
                          setIsModalOpen(true);
                          setIsEmergencyModal(false);
                        }}
                      >
                        Back to Leave Type
                      </Button>
                      <Button
                        type="submit"
                        disabled={submitting || !isFormFilled}
                        className="min-w-[140px]"
                      >
                        {submitting ? "Submitting..." : "Submit Leave"}
                      </Button>
                    </div>

                    {validationErrors.length > 0 && (
                      <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
                        <h4 className="font-medium text-destructive mb-2">Validation Errors:</h4>
                        <ul className="space-y-1 text-sm text-destructive">
                          {validationErrors.map((error, idx) => (
                            <li key={idx}>
                              {error.segmentIndex !== undefined
                                ? `Segment ${error.segmentIndex + 1}: ${error.message}`
                                : error.message
                              }
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </form>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="xl:col-span-1">
            <div className="sticky top-6 space-y-6">
              <Card className="shadow-lg">
                <CardContent className="p-6">
                  <h3 className="text-lg font-semibold text-primary mb-4">Leave Balances & Shift Details</h3>
                  <div className="space-y-3 text-sm">
    <div className="flex justify-between">
  <span>Compensatory Available:</span>
  <span className="font-medium">
    {compensatoryEntries.filter(e => e.status === "Used").length}
    {compensatoryEntries.filter(e => e.status === "Used").length > 0 && (
      <span className="text-xs text-muted-foreground ml-1">
        ({compensatoryEntries.filter(e => e.status === "Used" && e.hours >= 5).length} half-day, 
         {compensatoryEntries.filter(e => e.status === "Used" && e.hours >= 8).length} full-day)
      </span>
    )}
  </span>
</div>
                    <div className="flex justify-between">
                      <span>Paid Leaves:</span>
                      <span className="font-medium">{leaveBalances.paidLeaves}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Medical Leaves:</span>
                      <span className="font-medium">{leaveBalances.medicalLeaves}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Restricted Holidays:</span>
                      <span className="font-medium">{leaveBalances.restrictedHolidays}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Unpaid Leaves Taken:</span>
                      <span className="font-medium">{leaveBalances.unpaidLeavesTaken}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Unplanned Leave Enabled:</span>
                      <span className={`font-medium ${canApplyEmergencyLeave ? 'text-green-600' : 'text-red-600'}`}>
                        {canApplyEmergencyLeave ? 'Yes' : 'No'}
                      </span>
                    </div>
                    <hr className="my-3" />
                    <div className="flex justify-between">
                      <span>Current Shift:</span>
                      <span className="font-medium">{shift}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Shift Effective From:</span>
                      <span className="font-medium">
                        {employeeData?.shiftEffectiveFrom ? 
                          new Date(employeeData.shiftEffectiveFrom).toLocaleDateString() : "N/A"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Shift Valid Upto:</span>
                      <span className="font-medium">
                        {employeeData?.shiftValidUpto ? 
                          new Date(employeeData.shiftValidUpto).toLocaleDateString() : "N/A"}
                      </span>
                    </div>
                 
                  </div>
                </CardContent>
              </Card>

              <Card className="shadow-lg">
                <CardContent className="p-6">
                  <Button
                    onClick={() => setShowLeaveRules(!showLeaveRules)}
                    variant="outline"
                    className="w-full mb-4"
                  >
                    {showLeaveRules ? "Hide Leave Rules" : "View Leave Rules"}
                  </Button>
                  {showLeaveRules && (
  <div className="max-h-64 overflow-y-auto space-y-2 text-xs">
    <div className="space-y-2">
      <p><strong>General Leave Rules:</strong></p>
      <p>1. Plan leaves in advance for more than two consecutive days.</p>
      <p>2. Max 3 consecutive days allowed, including Sundays and yearly holidays.</p>
      <p>3. <strong>Forbidden patterns:</strong> Monday-Tuesday-Wednesday or Thursday-Friday-Saturday stretches.</p>
      {/* UPDATED RULE #4 */}
      <p>4. ❌ <strong className="text-red-600">CRITICAL: Nov 6 (Fri) and Nov 10 (Tue) are FORBIDDEN.</strong> Diwali weekend (Sat 7 - Sun 8 - Mon 9) is already a 3-day break. Taking adjacent days would create a 5-day extended weekend.</p>
      <p>5. Leave deductions: Short (0.25), Half (0.5), Full (1.0) from available balance.</p>
      <p>6. Insufficient paid leaves are counted as unpaid (LWP).</p>
      
      <p><strong>Unplanned Leave:</strong></p>
      <p>7. Only for current date, must be enabled by HOD.</p>
      <p>8. Can be applied anytime on the same day (no time restrictions).</p>
      <p>9. Balance will be deducted based on leave type selected.</p>
      
      <p><strong>Shift-based Rules:</strong></p>
      <p>10. Short leave (0.25 day) only available during General shift periods.</p>
      <p>11. Half day sessions vary by shift timings.</p>
      
      <p><strong>Special Leave Types:</strong></p>
      <p>12. Medical leaves up to 7 days, including Sundays/holidays, ±7 days from today.</p>
      <p>13. <strong>Restricted Holidays:</strong> One per year (choice of 6 dates). Can only be planned up to 3 months in advance.</p>
      <p>14. Compensatory leaves earned from overtime work.</p>
      
      <p><strong>Important Notes:</strong></p>
      <p>15. Leaves are not encashable.</p>
      <p>16. No leaves during notice period.</p>
      <p>17. Past dates disabled except for medical/emergency leaves.</p>
      <p>18. Sundays and yearly holidays count towards 3-day limit but no deduction.</p>
    </div>
  </div>
)}
                </CardContent>
              </Card>

       <Card className="shadow-lg" style={{ overflow: 'visible' }}>
  <CardContent className="p-1" style={{ overflow: 'visible' }}>
    <h4 className="text-lg font-semibold text-primary mb-4">Calendar</h4>
    <Calendar
      minDate={istTime}
      tileDisabled={tileDisabled}
      tileClassName={tileClassName}
      className="w-full text-xs leave-calendar"
    />
    
    {/* LEGEND SECTION */}
    <div className="mt-4 space-y-2 text-xs">
      <div className="flex items-center space-x-2">
        <div className="w-3 h-3 bg-red-200 border border-red-400 rounded"></div>
        <span>Yearly Holiday (YH) / Sunday</span>
      </div>
      <div className="flex items-center space-x-2">
        <div className="w-3 h-3 bg-purple-200 border border-purple-400 rounded"></div>
        <span>Restricted Holiday (RH)</span>
      </div>
      <div className="flex items-center space-x-2">
        <div className="w-3 h-3 bg-orange-300 border border-orange-600 rounded"></div>
        <span>⚠️ Forbidden (Diwali Weekend Extension)</span>
      </div>
    </div>

    {/* YEARLY HOLIDAYS LIST */}
    <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
      <p className="text-xs font-semibold text-red-800 mb-2">
        📅 Yearly Holidays (YH) 2026:
      </p>
      <ul className="text-xs text-red-700 space-y-1">
        {FIXED_HOLIDAYS.map((holiday, idx) => (
          <li key={idx} className="flex items-center">
            <span className="w-2 h-2 bg-red-400 rounded-full mr-2"></span>
            {holiday.label} ({dayjs(holiday.date).format("DD MMM")})
          </li>
        ))}
      </ul>
    </div>

    {/* RESTRICTED HOLIDAYS LIST - NEW */}
    <div className="mt-3 p-3 bg-purple-50 border border-purple-200 rounded-lg">
      <p className="text-xs font-semibold text-purple-800 mb-2">
        🎯 Restricted Holidays (RH) 2026 - Choose 1 per year:
      </p>
      <ul className="text-xs text-purple-700 space-y-1">
        {RH_OPTIONS.map((holiday, idx) => {
          const isAvailable = getAvailableRHOptions().some(h => h.value === holiday.value);
          const holidayDate = dayjs(holiday.value);
          const isPast = holidayDate.isBefore(getToday(), 'day');
          
          return (
            <li key={idx} className={`flex items-center ${isPast ? 'opacity-50 line-through' : ''}`}>
              <span className={`w-2 h-2 rounded-full mr-2 ${
                isPast ? 'bg-gray-400' : 
                isAvailable ? 'bg-purple-500' : 'bg-purple-300'
              }`}></span>
              {holiday.label}
              {isPast && <span className="ml-2 text-gray-500">(Past)</span>}
              {!isPast && !isAvailable && <span className="ml-2 text-purple-400">(Beyond 3-month window)</span>}
              {isAvailable && <span className="ml-2 text-green-600">✓ Available</span>}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-purple-600 mt-2 italic">
        ℹ️ RH can only be planned up to 3 months in advance
      </p>
    </div>

    {/* FORBIDDEN DATES WARNING */}
    <div className="mt-3 p-3 bg-orange-50 border border-orange-200 rounded-lg">
      <p className="text-xs font-bold text-orange-800">
        ❌ FORBIDDEN DATES - Diwali Weekend Protection:
      </p>
      <ul className="text-xs text-orange-700 mt-1 space-y-1">
        <li>• Nov 6, 2026 (Friday) - Before Diwali weekend</li>
        <li>• Nov 10, 2026 (Tuesday) - After Diwali weekend</li>
      </ul>
      <p className="text-xs text-orange-600 mt-1 italic">
        Diwali weekend (7-9 Nov) is already a 3-day break. Taking adjacent days would create a 5-day extended weekend.
      </p>
    </div>
  </CardContent>
</Card>
            </div>
          </div>
        </div>

        {leaveSegments.length > 0 && leaveGenre !== null && (
          <div className="mt-8">
            <Card className="shadow-lg">
              <CardContent className="p-6">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                  <h3 className="text-xl font-bold text-primary">Leave Summary</h3>
                {/* Update Leave Summary section to show breakdown */}
<div className="flex flex-wrap gap-4 text-sm">
  <div className="flex items-center space-x-2">
    <span className="text-muted-foreground">From:</span>
    <span className="font-semibold text-primary">{getLeaveDuration().from}</span>
  </div>
  {(leaveGenre === "multiple" || leaveGenre === "medical") && (
    <div className="flex items-center space-x-2">
      <span className="text-muted-foreground">To:</span>
      <span className="font-semibold text-primary">{getLeaveDuration().to}</span>
    </div>
  )}
  {(() => {
    const breakdown = calculateLeaveBreakdown(leaveSegments);
    return (
      <>
        <div className="flex items-center space-x-2">
          <span className="text-muted-foreground">Total Days:</span>
          <span className="font-semibold text-primary">{breakdown.totalDays.toFixed(2)}</span>
        </div>
        {breakdown.clDays > 0 && (
          <div className="flex items-center space-x-2">
            <span className="text-muted-foreground">CL:</span>
            <span className="font-semibold text-green-600">{breakdown.clDays.toFixed(2)}</span>
          </div>
        )}
        {breakdown.lwpDays > 0 && (
          <div className="flex items-center space-x-2">
            <span className="text-muted-foreground">LWP:</span>
            <span className="font-semibold text-orange-600">{breakdown.lwpDays.toFixed(2)}</span>
          </div>
        )}
      </>
    );
  })()}
</div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-muted/50">
                        {getSummaryHeaders().map((header, idx) => (
                          <th key={idx} className="border border-border p-3 text-left font-medium">
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {leaveSegments.map((segment, index) => (
                        <tr key={index} className="hover:bg-muted/30">
                          {getSummaryData(segment, index).map((cell, idx) => (
                            <td key={idx} className="border border-border p-3 text-sm">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </ContentLayout>
  );
}

export default LeaveForm;