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
  const getToday = () => dayjs().startOf("day");
  const getTomorrow = () => getToday().add(1, "day");
  const getSevenDaysAgo = () => getToday().subtract(7, "day");
  const getSevenDaysLater = (fromDate) => dayjs(fromDate).add(6, "day");

  const istOffset = 5.5 * 60 * 60 * 1000; // IST is UTC+5:30
  const today = new Date();
  const istTime = new Date(today.getTime() + istOffset);
  istTime.setUTCHours(0, 0, 0, 0); // Set to start of day for consistency

  const minDateBase = new Date(istTime);
  minDateBase.setDate(minDateBase.getDate() + 1);

  const minDateMedical = new Date(istTime);
  minDateMedical.setDate(minDateMedical.getDate() - 7);

  const maxDateBase = new Date(istTime);
  maxDateBase.setDate(istTime.getDate() + 60);

  const getMinDate = (leaveType, isEmergency) => {
    if (leaveType === "Medical") return getSevenDaysAgo().toISOString().split("T")[0];
    if (leaveType === "Emergency" || isEmergency) return getToday().toISOString().split("T")[0];
    return getTomorrow().toISOString().split("T")[0];
  };

  const [leaveGenre, setLeaveGenre] = useState(null);
  const [leaveDurationType, setLeaveDurationType] = useState(null); // single or multiple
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
  const [shift, setShift] = useState("general");

  const RH_OPTIONS = [
    { value: "2025-10-08", label: "Karva Chauth — 09/10/2025" },
    { value: "2025-12-24", label: "Christmas — 25/12/2025" },
  ];

  const shiftConfigs = {
    general: {
      half: {
        forenoon: "9:00 AM - 1:00 PM",
        afternoon: "1:30 PM - 5:30 PM"
      },
      short: {
        morning: "9:00 AM - 11:00 AM",
        evening: "3:30 PM - 5:30 PM"
      }
    },
    a: {
      half: {
        forenoon: "6:00 AM - 10:00 AM",
        afternoon: "10:30 AM - 2:30 PM"
      },
      short: {
        morning: "6:00 AM - 8:00 AM",
        evening: "12:30 PM - 2:30 PM"
      }
    },
    b: {
      half: {
        forenoon: "2:00 PM - 6:00 PM",
        afternoon: "6:30 PM - 10:30 PM"
      },
      short: {
        morning: "2:00 PM - 4:00 PM",
        evening: "8:30 PM - 10:30 PM"
      }
    },
    c: {
      half: {
        forenoon: "10:00 PM - 2:00 AM",
        afternoon: "2:30 AM - 6:30 AM"
      },
      short: {
        morning: "10:00 PM - 12:00 AM",
        evening: "4:30 AM - 6:30 AM"
      }
    },
  };

  useEffect(() => {
    const fetchEmployeeData = async () => {
      try {
        const res = await api.get("/dashboard/employee-info");
        setCompensatoryBalance(res.data.compensatoryLeaves || 0);
        setCompensatoryEntries(res.data.compensatoryAvailable || []);
        setCanApplyEmergencyLeave(res.data.canApplyEmergencyLeave || false);
        const balances = {
          compensatoryAvailable: res.data.compensatoryLeaves || 0,
          paidLeaves: res.data.paidLeaves || 0,
          unpaidLeavesTaken: res.data.unpaidLeavesTaken || 0,
          medicalLeaves: res.data.medicalLeaves || 0,
          restrictedHolidays: res.data.restrictedHolidays || 0,
        };
        setLeaveBalances(balances);
        if (!initialLeaveBalances) {
          setInitialLeaveBalances(balances);
        }
      } catch (err) {
        toast.error("Failed to fetch employee data");
      }
    };

    const fetchRestrictedHolidays = async () => {
      try {
        const res = await api.get("/holidays/restricted");
        setRestrictedHolidays(res.data);
      } catch (err) {
        toast.error("Failed to fetch restricted holidays");
      }
    };

    const fetchDepartmentEmployees = async () => {
      try {
        const params = {};
        if (leaveSegments[0].fullDay.from) {
          params.startDate = leaveSegments[0].fullDay.from;
          params.endDate = leaveSegments[0].fullDay.to || leaveSegments[0].fullDay.from;
          params.fromDuration = leaveSegments[0].fullDay.fromDuration;
          params.fromSession = leaveSegments[0].fullDay.fromDuration === "half" || leaveSegments[0].fullDay.fromDuration === "short" ? leaveSegments[0].fullDay.fromSession : undefined;
          params.toDuration = leaveSegments[0].fullDay.to ? leaveSegments[0].fullDay.toDuration : undefined;
          params.toSession = leaveSegments[0].fullDay.to && (leaveSegments[0].fullDay.toDuration === "half" || leaveSegments[0].fullDay.toDuration === "short") ? leaveSegments[0].fullDay.toSession : undefined;
        }
        const res = await api.get("/employees/department", { params });
        setEmployees(res.data);
      } catch (err) {
        toast.error("Failed to fetch department employees");
      }
    };

    const checkTimeRestriction = () => {
      const now = new Date();
      const istNow = new Date(now.getTime() + istOffset);
      const hours = istNow.getUTCHours();
      const minutes = istNow.getUTCMinutes();
      const isAfter = hours > 7 || (hours === 7 && minutes > 0);
      setIsAfter7AM(isAfter);
    };

    fetchEmployeeData();
    fetchRestrictedHolidays();
    fetchDepartmentEmployees();
    checkTimeRestriction();
  }, [leaveSegments]);

  useEffect(() => {
    const isFilled = leaveSegments.every(
      (segment) =>
        segment.leaveType &&
        segment.fullDay.from &&
        (segment.fullDay.fromDuration !== "half" && segment.fullDay.fromDuration !== "short" || segment.fullDay.fromSession) &&
        (!segment.fullDay.to || (segment.fullDay.toDuration !== "half" && segment.fullDay.toDuration === "short" || segment.fullDay.toSession)) &&
        commonFields.reason &&
        commonFields.chargeGivenTo &&
        commonFields.emergencyContact
    );
    setIsFormFilled(isFilled);
  }, [leaveSegments, commonFields]);

  const handleGenreChange = (genre) => {
    setLeaveGenre(genre);
    let initialDuration = "full";
    if (genre === "short") initialDuration = "short";
    if (genre === "half") initialDuration = "half";
    let initialLeaveType = "";
    let initialFrom = "";
    let initialTo = "";
    if (genre === "medical") {
      initialLeaveType = "Medical";
      initialFrom = getSevenDaysAgo().toISOString().split("T")[0];
      initialTo = getToday().toISOString().split("T")[0];
    }
    setLeaveSegments([
      {
        leaveType: initialLeaveType,
        isEmergency: false,
        genre: genre,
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
    } else if (genre === "full") {
      if (canApplyEmergencyLeave) types.push("Emergency");
      if (compensatoryEntries.length > 0) types.push("Compensatory");
      if (leaveBalances.restrictedHolidays > 0) types.push("Restricted Holidays");
    } else if (genre === "multiple") {
      if (canApplyEmergencyLeave) types.push("Emergency");
      // types.push("Maternity");
      // types.push("Paternity");
      if (compensatoryEntries.length > 0) types.push("Compensatory");
      if (leaveBalances.restrictedHolidays > 0) types.push("Restricted Holidays");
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
              : newSegments[index].fullDay.to,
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
          const maxDaysAdd = newSegments[index].leaveType === "Medical" ? 6 : 2;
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
            ...(field === "from" && newSegments[index].leaveType === "Maternity" && {
              to: dayjs(value).add(89, "day").toISOString().split("T")[0]
            }),
            ...(field === "from" && newSegments[index].leaveType === "Paternity" && {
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!window.confirm("Are you sure you want to submit the leave application?")) return;
    setSubmitting(true);
    setValidationErrors([]);

    leaveSegments.forEach((segment, index) => {
      const fromDate = dayjs(segment.fullDay.from);
      const toDate = dayjs(segment.fullDay.to || segment.fullDay.from);
      let diff = toDate.diff(fromDate, "day");
      let maxDiff = 2;
      if (segment.leaveType === "Medical") {
        maxDiff = 6;
      }
      if (diff > maxDiff) {
        setValidationErrors((prev) => [...prev, { segmentIndex: index, message: `Maximum ${maxDiff + 1} days allowed, including Sundays.` }]);
        setSubmitting(false);
        return;
      }
      if (segment.leaveType !== "Medical" && diff === 2) {
        const startDay = fromDate.day();
        if (startDay === 1 || startDay === 4) {
          setValidationErrors((prev) => [...prev, { segmentIndex: index, message: "Cannot take Monday-Tuesday-Wednesday or Thursday-Friday-Saturday in a stretch." }]);
          setSubmitting(false);
          return;
        }
      }
    });

    if (validationErrors.length > 0) return;

    const formData = new FormData();

    const leaveData = {
      segments: leaveSegments.map(segment => ({
        ...segment,
        leaveType: segment.leaveType || "Casual",
        isEmergency: segment.isEmergency,
        fullDay: {
          ...segment.fullDay,
          to: segment.fullDay.to || "",
          toDuration: segment.fullDay.toDuration || "",
          toSession: segment.fullDay.toSession || "",
        }
      })),
      reason: commonFields.reason,
      chargeGivenTo: commonFields.chargeGivenTo,
      emergencyContact: commonFields.emergencyContact,
      genre: leaveGenre,
    };

    formData.append("leaveData", JSON.stringify(leaveData));

    leaveSegments.forEach((segment, index) => {
      if (segment.medicalCertificate) {
        formData.append(`medicalCertificate[${index}]`, segment.medicalCertificate);
      }
    });

    try {
      const res = await api.post("/leaves", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast.success("Leave applied successfully");
      setLeaveGenre(null);
      setLeaveDurationType(null);
      setLeaveSegments([{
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
      }]);
      setCommonFields({
        reason: "",
        chargeGivenTo: "",
        emergencyContact: "",
      });
      setIsModalOpen(true);
    } catch (err) {
      if (err.response?.data?.message) {
        toast.error(err.response.data.message);
      } else if (err.response?.data?.errors) {
        setValidationErrors(err.response.data.errors);
        toast.error("Please fix the validation errors");
      } else {
        toast.error("Failed to submit leave application");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const calculateCalendarBalance = () => {
    let currentBalance = { ...leaveBalances };
    leaveSegments.forEach((segment) => {
      if (segment.leaveType && segment.fullDay.from) {
        const totalDaysCount = segment.fullDay.to 
          ? dayjs(segment.fullDay.to).diff(dayjs(segment.fullDay.from), 'day') + 1
          : 1;
        switch (segment.leaveType) {
          case "Casual":
            currentBalance.paidLeaves -= totalDaysCount;
            break;
          case "Compensatory":
            currentBalance.compensatoryAvailable -= totalDaysCount;
            break;
          case "Medical":
            currentBalance.medicalLeaves -= totalDaysCount;
            break;
          case "Restricted Holidays":
            currentBalance.restrictedHolidays -= 1;
            break;
          default:
            break;
        }
      }
    });
    return currentBalance;
  };

  const getLeaveDuration = () => {
    if (leaveSegments.length === 0 || !leaveSegments[0].fullDay.from) {
      return { from: "", to: "", totalDuration: 0 };
    }

    let totalDuration = 0;
    let from = leaveSegments[0].fullDay.from;
    let to = leaveSegments[0].fullDay.to || from;

    leaveSegments.forEach((segment) => {
      if (segment.fullDay.from) {
        const start = dayjs(segment.fullDay.from);
        const end = segment.fullDay.to ? dayjs(segment.fullDay.to) : start;
        const days = end.diff(start, 'day') + 1;
        
        if (leaveGenre === "short") {
          totalDuration += 4;
        } else if (leaveGenre === "half") {
          totalDuration += 0.5;
        } else {
          totalDuration += days;
        }
      }
    });

    return { from, to, totalDuration };
  };

  const getSummaryHeaders = () => {
    return ["Segment", "Type", "Date", "Duration"];
  };

  const getSummaryData = (segment, index) => {
    return [index + 1, segment.leaveType, segment.fullDay.from, segment.fullDay.fromDuration];
  };

  const tileDisabled = ({ date }) => {
    return false;
  };

  const tileClassName = ({ date }) => {
    return "";
  };

  const getMaxToDate = (from, leaveType) => {
    if (!from) return '';
    let daysToAdd = 2;
    if (leaveType === "Medical") daysToAdd = 6;
    if (leaveType === "Maternity") daysToAdd = 89;
    if (leaveType === "Paternity") daysToAdd = 6;
    return dayjs(from).add(daysToAdd, "day").toISOString().split("T")[0];
  };

  return (
    <ContentLayout>
      <div className="p-6">
        <div className="max-w-8xl mx-auto">
          <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
         <DialogContent className="max-w-lg">
  <DialogHeader>
    <DialogTitle className="text-xl font-bold">Select Leave Type</DialogTitle>
  </DialogHeader>

  <div className="space-y-6">
    {/* Single Day Leave */}
    <div>
      <h3 className="text-lg font-semibold mb-3">Single Day Leave</h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Button
          className="bg-gray-600 text-white hover:bg-gray-700 
                     h-24 w-full flex flex-col items-center justify-center 
                     rounded-xl text-base"
          onClick={() => handleGenreChange("short")}
        >
          <span className="font-semibold">Short Leave</span>
          <span className="text-sm font-light">2 hours</span>
        </Button>

        <Button
          className="bg-gray-600 text-white hover:bg-gray-700 
                     h-24 w-full flex flex-col items-center justify-center 
                     rounded-xl text-base"
          onClick={() => handleGenreChange("half")}
        >
          <span className="font-semibold">Half Day</span>
          <span className="text-xs font-light">Forenoon or Afternoon</span>
        </Button>

        <Button
          className="bg-gray-600 text-white hover:bg-gray-700 
                     h-24 w-full flex flex-col items-center justify-center 
                     rounded-xl text-base"
          onClick={() => handleGenreChange("full")}
        >
          <span className="font-semibold">Full Day</span>
        </Button>
      </div>
    </div>

    {/* Multiple Days Leave */}
    <div>
      <h3 className="text-lg font-semibold mb-3">Multiple Days Leave</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Button
          className="bg-gray-600 text-white hover:bg-gray-700 
                     h-24 w-full flex flex-col items-center justify-center 
                     rounded-xl text-base"
          onClick={() => handleGenreChange("multiple")}
        >
          <span className="font-semibold">Multiple Days</span>
          <span className="text-sm font-light">2-3 days (3 max)</span>
        </Button>

        <Button
          className="bg-gray-600 text-white hover:bg-gray-700 
                     h-24 w-full flex flex-col items-center justify-center 
                     rounded-xl text-base"
          onClick={() => handleGenreChange("medical")}
        >
          <span className="font-semibold">Medical Leave</span>
          <span className="text-sm font-light">up to 7 days</span>
        </Button>
      </div>
    </div>
  </div>
</DialogContent>

          </Dialog>

          <div className="grid xl:grid-cols-3 gap-6">
            <div className="xl:col-span-2 space-y-6">
              <Card className="shadow-lg">
                <CardContent className="p-6">
                  {leaveGenre && (
                    <form onSubmit={handleSubmit} className="space-y-8">
                      {leaveSegments.map((segment, index) => (
                        <div key={index} className="bg-muted/30 p-6 rounded-lg border border-border space-y-6">
                          <h3 className="text-lg font-semibold text-primary">Leave Details</h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {getAvailableLeaveTypes(segment.genre).length > 0 && leaveGenre !== "medical" && (
                              <div className="space-y-2">
                                <Label className="text-sm font-medium">Leave Type</Label>
                                <Select
                                  value={segment.leaveType}
                                  onValueChange={(value) => handleSegmentChange(index, { target: { name: "leaveType", value } })}
                                >
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select leave type (optional)" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {getAvailableLeaveTypes(segment.genre).map((type) => (
                                      <SelectItem key={type} value={type}>
                                        {type}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            )}

                            <div className="space-y-2">
                              <Label className="text-sm font-medium">
                                From Date 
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
                                <Label className="text-sm font-medium">
                                  Shift <span className="text-destructive text-red-700">*</span>
                                </Label>
                                <Select
                                  value={shift}
                                  onValueChange={setShift}
                                >
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select shift" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="general">General Shift (9:00 am to 5:30 pm)</SelectItem>
                                    <SelectItem value="a">Shift A (6:00 am to 2:30 pm)</SelectItem>
                                    <SelectItem value="b">Shift B (2:00 pm to 10:30 pm)</SelectItem>
                                    <SelectItem value="c">Shift C (10:00 pm to 6:30 am)</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            )}

                            {(segment.fullDay.fromDuration === "half" || segment.fullDay.fromDuration === "short") && (
                              <div className="space-y-2">
                                <Label className="text-sm font-medium">
                                  Session <span className="text-destructive text-red-700">*</span>
                                </Label>
                                <Select
                                  value={segment.fullDay.fromSession}
                                  onValueChange={(value) => handleSegmentChange(index, { target: { name: "fullDay.fromSession", value } })}
                                >
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select session" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {segment.fullDay.fromDuration === "half" ? (
                                      <>
                                        <SelectItem value="forenoon">{shiftConfigs[shift].half.forenoon}</SelectItem>
                                        <SelectItem value="afternoon">{shiftConfigs[shift].half.afternoon}</SelectItem>
                                      </>
                                    ) : (
                                      <>
                                        <SelectItem value="morning">{shiftConfigs[shift].short.morning}</SelectItem>
                                        <SelectItem value="evening">{shiftConfigs[shift].short.evening}</SelectItem>
                                      </>
                                    )}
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
                            <Label className="text-sm font-medium " >Charge Given To <span className="text-destructive text-red-700">*</span></Label>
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
                          disabled={submitting || (isAfter7AM && leaveSegments[0].isEmergency)}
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
                    <h3 className="text-lg font-semibold text-primary mb-4">Leave Balances</h3>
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
                          <p>2. Max 3 consecutive days allowed, including Sundays and Yearly Holidays.</p>
                          <p>3. One Restricted Holiday per year.</p>
                          <p>4. Extra leaves are counted as Leave Without Pay.</p>
                          <p>5. Compensatory leave requires HOD approval.</p>
                          <p>6. Leaves attached to Sundays/holidays need prior approval.</p>
                          <p>7. Seven Medical leaves per year, max 2 splits, certificate required for 3+ days.</p>
                          <p>8. Unplanned Leave only for the current day with HOD approval.</p>
                          <p>9. Leaves are not encashable.</p>
                          <p>10. No leaves during notice period.</p>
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
                        <span className="text-muted-foreground">Total:</span>
                        <span className="font-semibold text-primary">
                          {leaveGenre === "short" ? `${getLeaveDuration().totalDuration} hours` : 
                           leaveGenre === "half" ? `${getLeaveDuration().totalDuration} day(s)` : 
                           leaveGenre === "full" ? "1 day" : 
                           `${getLeaveDuration().totalDuration} day(s)`}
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
      </div>
    </ContentLayout>
  );
}

export default LeaveForm;