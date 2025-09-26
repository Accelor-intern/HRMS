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

function LeaveForm() {
  const { user } = useContext(AuthContext);
  const [employeeData, setEmployeeData] = useState(null);
  const [canApplyShortLeave, setCanApplyShortLeave] = useState(false);
  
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

  const FIXED_HOLIDAYS = [
    { date: "2025-10-02", label: "Gandhi Jayanti" },
    { date: "2025-10-21", label: "Vishwakarma Jayanti" },
    { date: "2025-10-22", label: "Diwali" },
    { date: "2025-11-05", label: "Guru Nanak Jayanti" },
  ];

  const RH_OPTIONS = [
    { value: "2025-10-09", label: "Karva Chauth – 09/10/2025" },
    { value: "2025-12-25", label: "Christmas – 25/12/2025" },
  ];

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
    return getTomorrow().toISOString().split("T")[0];
  };

  const getMaxToDate = (fromDate, leaveType) => {
    if (!fromDate) return maxDateBase.toISOString().split("T")[0];
    const from = dayjs(fromDate);
    if (leaveType === "Medical") return from.add(6, "day").toISOString().split("T")[0];
    return from.add(2, "day").toISOString().split("T")[0]; // Allow 3 days max for non-medical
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

  const [leaveGenre, setLeaveGenre] = useState(null);
  const [leaveDurationType, setLeaveDurationType] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(true);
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

 useEffect(() => {
  const fetchEmployeeData = async () => {
    try {
      const response = await api.get("/dashboard/employee-info");
      const empData = response.data || {};
      const { shift, shiftEffectiveFrom, shiftValidUpto, paidLeaves, compensatoryLeaves, restrictedHolidays, unpaidLeavesTaken, medicalLeaves } = empData;
      
      setShift(shift || "General (09:00-17:30)");
      setEmployeeData(empData);
      setLeaveBalances({
        compensatoryAvailable: compensatoryLeaves || 0,
        paidLeaves: paidLeaves || 0,
        unpaidLeavesTaken: unpaidLeavesTaken || 0,
        medicalLeaves: medicalLeaves || 0,
        restrictedHolidays: restrictedHolidays || 0,
      });
      
      // Set current short leave eligibility based on today's date
      const todayCanApplyShort = canApplyShortLeaveForDate(getToday().format('YYYY-MM-DD'));
      setCanApplyShortLeave(todayCanApplyShort);

    } catch (err) {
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
        (segment.fullDay.fromDuration !== "half" && segment.fullDay.fromDuration !== "short" || segment.fullDay.fromSession) &&
        (!segment.fullDay.to || (segment.fullDay.toDuration !== "half" && segment.fullDay.toDuration !== "short" || segment.fullDay.toSession)) &&
        commonFields.reason &&
        commonFields.chargeGivenTo &&
        commonFields.emergencyContact &&
        (segment.leaveType !== "Restricted Holidays" || RH_OPTIONS.some((h) => h.value === segment.restrictedHoliday))
    );
    setIsFormFilled(isFilled);
  }, [leaveSegments, commonFields]);

  const isHoliday = (date) => {
    const dateStr = dayjs(date).format("YYYY-MM-DD");
    return (
      date.getDay() === 0 ||
      FIXED_HOLIDAYS.some((h) => h.date === dateStr)
    );
  };

  const calculateLeaveBalanceDeduction = (segments) => {
    let totalDeduction = 0;
    segments.forEach((segment) => {
      const fromDate = dayjs(segment.fullDay.from);
      const toDate = segment.fullDay.to ? dayjs(segment.fullDay.to) : fromDate;
      let current = fromDate.clone();
      while (current.isBefore(toDate) || current.isSame(toDate, "day")) {
        if (!isHoliday(current.toDate())) {
          if (current.isSame(fromDate, "day") && segment.fullDay.fromDuration !== "full") {
            totalDeduction += segment.fullDay.fromDuration === "half" ? 0.5 : 0.25;
          } else if (current.isSame(toDate, "day") && segment.fullDay.toDuration !== "full") {
            totalDeduction += segment.fullDay.toDuration === "half" ? 0.5 : 0.25;
          } else {
            totalDeduction += 1;
          }
        }
        current = current.add(1, "day");
      }
    });
    return totalDeduction;
  };

  const validateLeaveDates = (segments) => {
    const errors = [];
    let totalWorkingDays = 0;

    // Precompute existing leave dates for O(1) lookup
    const existingLeaveDates = new Set();
    existingLeaves.forEach((leave) => {
      if (leave.status !== "Rejected") {
        const leaveFrom = dayjs(leave.fullDay.from);
        const leaveTo = leave.fullDay.to ? dayjs(leave.fullDay.to) : leaveFrom;
        let current = leaveFrom.clone();
        while (current.isBefore(leaveTo) || current.isSame(leaveTo, "day")) {
          existingLeaveDates.add(current.format("YYYY-MM-DD"));
          current = current.add(1, "day");
        }
      }
    });

    segments.forEach((segment, index) => {
      const fromDate = dayjs(segment.fullDay.from);
      const toDate = segment.fullDay.to ? dayjs(segment.fullDay.to) : fromDate;
      let workingDays = 0;
      let totalDays = 0;
      let current = fromDate.clone();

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

      while (current.isBefore(toDate) || current.isSame(toDate, "day")) {
        totalDays += 1;
        if (!isHoliday(current.toDate())) {
          workingDays +=
            current.isSame(fromDate, "day") && segment.fullDay.fromDuration !== "full"
              ? segment.fullDay.fromDuration === "half" ? 0.5 : 0.25
              : current.isSame(toDate, "day") && segment.fullDay.toDuration !== "full"
              ? segment.fullDay.toDuration === "half" ? 0.5 : 0.25
              : 1;
        }
        if (existingLeaveDates.has(current.format("YYYY-MM-DD"))) {
          errors.push({
            segmentIndex: index,
            message: `Leave already applied for ${current.format("YYYY-MM-DD")}.`,
          });
        }
        current = current.add(1, "day");
      }

      totalWorkingDays += workingDays;

      if (segment.leaveType === "Medical") {
        if (totalDays > 7) errors.push({ segmentIndex: index, message: "Medical leave cannot exceed 7 days, including Sundays." });
        if (leaveSegments.some((s, i) => i !== index && s.leaveType !== "Medical")) {
          errors.push({ segmentIndex: index, message: "Medical leave cannot be combined with other leave types." });
        }
      } else {
        // Updated to allow 3 days maximum instead of restricting to 2
        if (totalDays > 3) errors.push({ segmentIndex: index, message: "Maximum 3 consecutive days allowed, including Sundays and holidays." });
        
        // Check for consecutive 3-day restrictions (Monday-Tuesday-Wednesday or Thursday-Friday-Saturday)
        const startDay = fromDate.day();
        if (totalDays === 3 && !isHoliday(fromDate.toDate()) && !isHoliday(toDate.toDate())) {
          if ((startDay === 1 || startDay === 4) && toDate.isSame(fromDate.add(2, "day"), "day")) {
            errors.push({
              segmentIndex: index,
              message: "Cannot take Monday-Tuesday-Wednesday or Thursday-Friday-Saturday in a stretch.",
            });
          }
        }
      }

      if (segment.leaveType === "Restricted Holidays") {
        if (!RH_OPTIONS.some((h) => h.value === segment.restrictedHoliday)) {
          errors.push({ segmentIndex: index, message: "Selected date is not a valid restricted holiday." });
        }
        if (segment.fullDay.from !== segment.restrictedHoliday) {
          errors.push({ segmentIndex: index, message: "Restricted holiday date must match the selected holiday." });
        }
      }
    });

    // For multiple days, ensure total working days don't exceed 3 (updated from 2)
    if (leaveGenre === "multiple" && totalWorkingDays > 3) {
      errors.push({ message: "Total working days across all segments cannot exceed 3." });
    }

    return errors;
  };

  const handleGenreChange = (genre) => {
    // Check if short leave can be applied based on current context
    if (genre === "short") {
      const todayStr = getToday().format('YYYY-MM-DD');
      const tomorrowStr = getTomorrow().format('YYYY-MM-DD');
      
      const canApplyShortToday = canApplyShortLeaveForDate(todayStr);
      const canApplyShortTomorrow = canApplyShortLeaveForDate(tomorrowStr);
      
      if (!canApplyShortToday && !canApplyShortTomorrow) {
        const effectiveShift = getEffectiveShiftForDate(todayStr);
        toast.warning(`Short leave is not available during ${effectiveShift} shift period. You can plan for dates after your shift period ends.`);
      }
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

  const getAvailableLeaveTypes = (genre) => {
    const types = [];
    if (genre === "short" || genre === "half") {
      if (compensatoryEntries.length > 0) types.push("Compensatory");
      if (leaveBalances.paidLeaves >= 0) types.push("Casual or LWP");
    } else if (genre === "full") {
      if (canApplyEmergencyLeave) types.push("Emergency");
      if (compensatoryEntries.length > 0) types.push("Compensatory");
      if (leaveBalances.restrictedHolidays > 0) types.push("Restricted Holidays");
      if (leaveBalances.paidLeaves >= 0) types.push("Casual or LWP");
    } else if (genre === "multiple") {
      if (canApplyEmergencyLeave) types.push("Emergency");
      if (compensatoryEntries.length > 0) types.push("Compensatory");
      if (leaveBalances.restrictedHolidays > 0) types.push("Restricted Holidays");
      if (leaveBalances.paidLeaves >= 0) types.push("Casual or LWP");
    } else if (genre === "medical") {
      types.push("Medical");
    }
    return types;
  };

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
            fromSession: value === "half" || value === "short" ? newSegments[index].fullDay.fromSession || "forenoon" : "",
            to: value === "half" || value === "short" ? newSegments[index].fullDay.from : newSegments[index].fullDay.to,
            toDuration: value === "half" || value === "short" ? value : newSegments[index].fullDay.toDuration,
            toSession: value === "half" || value === "short" ? "forenoon" : newSegments[index].fullDay.toSession,
          },
        };
      } else if (name.startsWith("fromSession")) {
        newSegments[index] = {
          ...newSegments[index],
          fullDay: {
            ...newSegments[index].fullDay,
            fromSession: value,
            to: value === "forenoon" && (newSegments[index].fullDay.fromDuration === "half" || newSegments[index].fullDay.fromDuration === "short") ? newSegments[index].fullDay.from : newSegments[index].fullDay.to,
            toDuration: value === "forenoon" && (newSegments[index].fullDay.fromDuration === "half" || newSegments[index].fullDay.fromDuration === "short") ? newSegments[index].fullDay.fromDuration : newSegments[index].fullDay.toDuration,
            toSession: value === "forenoon" && (newSegments[index].fullDay.fromDuration === "half" || newSegments[index].fullDay.fromDuration === "short") ? "forenoon" : newSegments[index].fullDay.toSession,
          },
        };
      } else if (name.startsWith("toDuration")) {
        newSegments[index] = {
          ...newSegments[index],
          fullDay: {
            ...newSegments[index].fullDay,
            toDuration: value,
            toSession: value === "half" || value === "short" ? "forenoon" : "",
          },
        };
      } else if (name.startsWith("toSession")) {
        newSegments[index] = {
          ...newSegments[index],
          fullDay: { ...newSegments[index].fullDay, toSession: value },
        };
      } else if (name.includes("fullDay")) {
        const field = name.split(".")[1];
        let newTo = value;
        if (field === "to" && (leaveGenre === "multiple" || leaveGenre === "medical")) {
          const fromDate = dayjs(newSegments[index].fullDay.from);
          const maxDaysAdd = newSegments[index].leaveType === "Medical" ? 6 : 2; // Allow up to 3 days for non-medical
          const maxTo = fromDate.add(maxDaysAdd, "day");
          if (dayjs(value).isAfter(maxTo)) {
            toast.error(`Maximum ${maxDaysAdd + 1} days allowed.`);
            newTo = maxTo.toISOString().split("T")[0];
          }
        }
        newSegments[index] = {
          ...newSegments[index],
          fullDay: {
            ...newSegments[index].fullDay,
            [field]: field === "to" ? newTo : value,
            ...(field === "from" && newSegments[index].leaveType === "Medical" && {
              to: dayjs(value).add(6, "day").toISOString().split("T")[0]
            }),
            ...(field === "from" && newSegments[index].leaveType === "Restricted Holidays" && { to: value }),
            ...(field === "from" && (newSegments[index].fullDay.fromDuration === "half" || newSegments[index].fullDay.fromDuration === "short") && newSegments[index].fullDay.fromSession === "forenoon" && {
              to: value
            }),
          },
        };
      } else if (name === "medicalCertificate") {
        const file = e.target.files[0];
        if (file && file.size > 5 * 1024 * 1024) {
          toast.error("File size exceeds 5MB limit");
          e.target.value = null;
          return prev;
        }
        newSegments[index][name] = file;
      } else {
        newSegments[index][name] = value;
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

  const addLeaveSegment = () => {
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
    return (
      isHoliday(date) ||
      existingLeaves.some((leave) => {
        const leaveFrom = dayjs(leave.fullDay.from);
        const leaveTo = leave.fullDay.to ? dayjs(leave.fullDay.to) : leaveFrom;
        return (
          (dayjs(dateStr).isSame(leaveFrom, "day") ||
           dayjs(dateStr).isSame(leaveTo, "day") ||
           (dayjs(dateStr).isAfter(leaveFrom) && dayjs(dateStr).isBefore(leaveTo))) &&
          leave.status !== "Rejected"
        );
      })
    );
  };

  const tileClassName = ({ date }) => {
    const dateStr = dayjs(date).format("YYYY-MM-DD");
    if (date.getDay() === 0 || FIXED_HOLIDAYS.some((h) => h.date === dateStr)) {
      return "bg-red-200 border border-red-400";
    }
    if (RH_OPTIONS.some((h) => h.value === dateStr)) {
      return "bg-purple-200 border border-purple-400";
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setValidationErrors([]);

    try {
      const errors = validateLeaveDates(leaveSegments);
      if (errors.length > 0) {
        setValidationErrors(errors);
        setSubmitting(false);
        return;
      }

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

      try {
        const res = await api.post("/leaves", formData, {
          headers: { "Content-Type": "multipart/form-data" },
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        toast.success(res.data.message);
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
      } catch (apiError) {
        clearTimeout(timeoutId);
        if (apiError.name === "AbortError") {
          toast.error("Request timed out. Please try again.");
        } else {
          toast.error(apiError.response?.data?.message || "Failed to submit leave");
          setValidationErrors(apiError.response?.data?.errors || []);
        }
      }
    } catch (err) {
      toast.error("An unexpected error occurred.");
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
              <Button onClick={() => handleGenreChange("medical")}>Medical Leave</Button>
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
                            Leave Segment {index + 1}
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

                          <div className="space-y-2">
                            <Label className="text-sm font-medium">
                              From Date <span className="text-destructive text-red-700">*</span>
                            </Label>
                            <Input
                              type="date"
                              value={segment.fullDay.from}
                              onChange={(e) => handleSegmentChange(index, { target: { name: "fullDay.from", value: e.target.value } })}
                              min={getMinDate(segment.leaveType, segment.isEmergency)}
                              max={maxDateBase.toISOString().split("T")[0]}
                            />
                          </div>

                          {(leaveGenre === "short" || leaveGenre === "half") && (
                            <div className="space-y-2">
                              <Label className="text-sm font-medium">Duration</Label>
                              <Select
                                value={segment.fullDay.fromDuration}
                                onValueChange={(value) => handleSegmentChange(index, { target: { name: "fullDay.fromDuration", value } })}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select duration" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value={leaveGenre}> 
                                    {leaveGenre === "short" ? "Short (0.25 Day)" : "Half (0.5 Day)"}
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          )}

                          {(leaveGenre === "short" || leaveGenre === "half") && (
                            <div className="space-y-2">
                              <Label className="text-sm font-medium">Session</Label>
                              <Select
                                value={segment.fullDay.fromSession}
                                onValueChange={(value) => handleSegmentChange(index, { target: { name: "fullDay.fromSession", value } })}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select session" />
                                </SelectTrigger>
                                <SelectContent>
                                  {segment.fullDay.from && (() => {
                                    const effectiveShift = getEffectiveShiftForDate(segment.fullDay.from);
                                    const config = shiftConfigs[effectiveShift];
                                    
                                    if (segment.fullDay.fromDuration === "half" && config?.half) {
                                      return (
                                        <>
                                          <SelectItem value="forenoon">{config.half.forenoon}</SelectItem>
                                          <SelectItem value="afternoon">{config.half.afternoon}</SelectItem>
                                        </>
                                      );
                                    } else if (leaveGenre === "short" && config?.short) {
                                      return (
                                        <>
                                          <SelectItem value="morning">{config.short.morning}</SelectItem>
                                          <SelectItem value="evening">{config.short.evening}</SelectItem>
                                        </>
                                      );
                                    } else if (leaveGenre === "short") {
                                      return <SelectItem disabled>Short leave not available for this shift/date</SelectItem>;
                                    }
                                    return null;
                                  })()}
                                </SelectContent>
                              </Select>
                            </div>
                          )}

                          {(leaveGenre === "multiple" || leaveGenre === "medical") && (
                            <div className="space-y-2">
                              <Label className="text-sm font-medium">To Date</Label>
                              <Input
                                type="date"
                                value={segment.fullDay.to}
                                onChange={(e) => handleSegmentChange(index, { target: { name: "fullDay.to", value: e.target.value } })}
                                min={segment.fullDay.from || getMinDate(segment.leaveType, segment.isEmergency)}
                                max={getMaxToDate(segment.fullDay.from, segment.leaveType)}
                                disabled={!segment.fullDay.from}
                              />
                            </div>
                          )}

                          {segment.leaveType === "Compensatory" && (
                            <div className="md:col-span-2 lg:col-span-3 space-y-4">
                              <div className="space-y-2">
                                <Label className="text-sm font-medium">Compensatory Entry</Label>
                                <Select
                                  value={segment.compensatoryEntryId}
                                  onValueChange={(value) => handleSegmentChange(index, { target: { name: "compensatoryEntryId", value } })}
                                >
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select compensatory entry" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {compensatoryEntries.map((entry) => (
                                      <SelectItem key={entry._id} value={entry._id}>
                                        {new Date(entry.date).toLocaleDateString()} - {entry.hours} hours
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-2">
                                <Label className="text-sm font-medium">Project Details</Label>
                                <Textarea
                                  value={segment.projectDetails}
                                  onChange={(e) => handleSegmentChange(index, e)}
                                  name="projectDetails"
                                  rows={3}
                                  placeholder="Enter project details..."
                                />
                              </div>
                            </div>
                          )}

                          {segment.leaveType === "Restricted Holidays" && (
                            <div className="md:col-span-2 lg:col-span-3 space-y-2">
                              <Label className="text-sm font-medium">Restricted Holiday</Label>
                              <Select
                                value={segment.restrictedHoliday}
                                onValueChange={(value) => handleSegmentChange(index, { target: { name: "restrictedHoliday", value } })}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select restricted holiday" />
                                </SelectTrigger>
                                <SelectContent>
                                  {RH_OPTIONS.map((holiday) => (
                                    <SelectItem key={holiday.value} value={holiday.value}>
                                      {holiday.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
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

                    {(leaveGenre === "multiple" || leaveGenre === "medical") && (
                      <div className="flex justify-center">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={addLeaveSegment}
                        >
                          Add Another Leave Segment
                        </Button>
                      </div>
                    )}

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
                          <Label className="text-sm font-medium">Emergency Contact</Label>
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
                        }}
                      >
                        Back to Leave Type
                      </Button>
                      <Button
                        type="submit"
                        disabled={submitting || (isAfter7AM && leaveSegments[0].isEmergency) || !isFormFilled}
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
                      <span className="font-medium">{leaveBalances.compensatoryAvailable}</span>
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
                        <p>1. Plan leaves in advance for more than two consecutive days.</p>
                        <p>2. Max 3 consecutive days allowed, including Sundays and holidays.</p>
                        <p>3. No Monday-Tuesday-Wednesday or Thursday-Friday-Saturday stretches for non-medical leaves.</p>
                        <p>4. Short leave (0.25 day) only available during General shift periods.</p>
                        <p>5. Half day sessions vary by shift timings.</p>
                        <p>6. One Restricted Holiday per year, must be Karva Chauth or Christmas.</p>
                        <p>7. Short leave deducts 0.25, half day 0.5, full day 1 from paid leaves.</p>
                        <p>8. Insufficient paid leaves are counted as unpaid.</p>
                        <p>9. Medical leaves up to 7 days, including Sundays, cannot combine with other leave types.</p>
                        <p>10. Emergency leaves only for the current day.</p>
                        <p>11. Leaves are not encashable.</p>
                        <p>12. No leaves during notice period.</p>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="shadow-lg">
                <CardContent className="p-6">
                  <h4 className="text-lg font-semibold text-primary mb-4">Calendar</h4>
                  <Calendar
                    minDate={istTime}
                    tileDisabled={tileDisabled}
                    tileClassName={tileClassName}
                    className="w-full text-xs"
                  />
                  <div className="mt-4 space-y-2 text-xs">
                    <div className="flex items-center space-x-2">
                      <div className="w-3 h-3 bg-red-200 border border-red-400 rounded"></div>
                      <span>Yearly Holiday (YH)</span>
                    </div>
                    <div className="flex items-center space-x-2">
                      <div className="w-3 h-3 bg-purple-200 border border-purple-400 rounded"></div>
                      <span>Restricted Holiday (RH)</span>
                    </div>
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
                    <div className="flex items-center space-x-2">
                      <span className="text-muted-foreground">Total Deduction:</span>
                      <span className="font-semibold text-primary">
                        {calculateLeaveBalanceDeduction(leaveSegments)} day(s)
                      </span>
                    </div>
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