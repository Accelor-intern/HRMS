// ODApprovals.jsx
import React, { useState, useEffect, useContext, useCallback, useMemo } from "react";
import { motion } from "framer-motion";
import { Card, CardContent } from "../components/ui/card";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "../components/ui/table";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "../components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "../components/ui/select";
import { Label } from "../components/ui/label";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { 
  SearchIcon, 
  CalendarPlus, 
  ArrowUpDown, 
  ArrowUp, 
  ArrowDown,
  Calendar,
  RotateCcw
} from "lucide-react";
import Pagination from "./Pagination";
import api from "../services/api";
import ContentLayout from "./ContentLayout";
import { AuthContext } from "../context/AuthContext";
import { toast } from "react-toastify";

// Simple Tabs implementation without external dependencies
const SimpleTabs = ({ children, defaultValue, onValueChange }) => {
  const [activeTab, setActiveTab] = useState(defaultValue);

  const handleChange = (value) => {
    setActiveTab(value);
    if (onValueChange) onValueChange(value);
  };

  return children({ activeTab, handleChange });
};

const SimpleTabsList = ({ children, className = "" }) => (
  <div className={`flex border-b mb-4 ${className}`}>{children}</div>
);

const SimpleTabsTrigger = ({ value, children, active, onClick, className = "" }) => (
  <button
    className={`px-4 py-2 -mb-px text-sm font-medium focus:outline-none ${className} ${
      active ? "border-b-2 border-blue-500 text-blue-700" : "text-gray-500 hover:text-gray-700"
    }`}
    onClick={() => onClick(value)}
  >
    {children}
  </button>
);

const SimpleTabsContent = ({ value, children, active, className = "" }) => (
  <div className={`mt-4 ${className}`} style={{ display: active ? "block" : "none" }}>
    {children}
  </div>
);

function ODApprovals() {
  const { user } = useContext(AuthContext);
  console.log("AuthContext user:", user);
  const [odRecords, setOdRecords] = useState([]);
  
  // ✅ Updated filters with month, year, and sortOrder
  const [filters, setFilters] = useState({
    searchTerm: "",
    fromDate: "",
    toDate: "",
    month: "",
    year: "",
    sortOrder: "newest", // newest or oldest
  });
  const [tempFilters, setTempFilters] = useState({
    searchTerm: "",
    fromDate: "",
    toDate: "",
    month: "",
    year: "",
    sortOrder: "newest",
  });
  
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedOD, setSelectedOD] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(100);
  const [total, setTotal] = useState(0);
  const [activeTab, setActiveTab] = useState("pending");
  const [showActionModal, setShowActionModal] = useState(null);
  console.log("ShowActionModal state:", showActionModal);
  const [actionReason, setActionReason] = useState("");
  const [undoMode, setUndoMode] = useState({});

  // ✅ Generate month options
  const monthOptions = useMemo(() => [
    { value: "1", label: "January" },
    { value: "2", label: "February" },
    { value: "3", label: "March" },
    { value: "4", label: "April" },
    { value: "5", label: "May" },
    { value: "6", label: "June" },
    { value: "7", label: "July" },
    { value: "8", label: "August" },
    { value: "9", label: "September" },
    { value: "10", label: "October" },
    { value: "11", label: "November" },
    { value: "12", label: "December" },
  ], []);

  // ✅ Generate year options (last 5 years + next year)
  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years = [];
    for (let i = currentYear + 1; i >= currentYear - 5; i--) {
      years.push({ value: i.toString(), label: i.toString() });
    }
    return years;
  }, []);

  // ✅ Format date to dd/mm/yyyy
  const formatDate = (dateString) => {
    if (!dateString) return "N/A";
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return "N/A";
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  // ✅ Format date with time for "Applied On"
  const formatDateTime = (dateString) => {
    if (!dateString) return "N/A";
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return "N/A";
    return date.toLocaleString('en-IN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  const isGatepassRequired = (od) => {
    const outDate = new Date(od.dateOut);
    const isSunday = outDate.getDay() === 0;

    if (od.odType === "hour") return true;

    if (isSunday) return false;

    const [hours, minutes] = od.timeOut.split(":").map(Number);
    const timeOutDate = new Date(outDate);
    timeOutDate.setHours(hours, minutes, 0, 0);

    const startOfficeHours = new Date(outDate);
    startOfficeHours.setHours(9, 0, 0, 0);
    const endOfficeHours = new Date(outDate);
    endOfficeHours.setHours(17, 30, 0, 0);

    return timeOutDate >= startOfficeHours && timeOutDate <= endOfficeHours;
  };

  const isGatepassStage = (stage, od) => {
    if (!isGatepassRequired(od)) return false;
    return stage === "level1" || stage === "level2";
  };

  // ✅ Updated fetchODApprovals with new filter parameters
  const fetchODApprovals = useCallback(async () => {
    console.log("Fetching OD approvals with params:", { activeTab, filters, currentPage, itemsPerPage });
    setLoading(true);
    setError(null);
    try {
    const params = {
  type: activeTab,
  searchTerm: filters.searchTerm || undefined, // ✅ Changed from employeeId
  fromDate: filters.fromDate || undefined,
  toDate: filters.toDate || undefined,
  month: filters.month || undefined,
  year: filters.year || undefined,
  sortOrder: filters.sortOrder || "newest",
  page: currentPage,
  limit: itemsPerPage,
};
      
      // Remove undefined params
      Object.keys(params).forEach(key => params[key] === undefined && delete params[key]);
      
      const res = await api.get("/od/my-approvals", { params });
      console.log("API response:", res.data);
      const normalizedRecords = (res.data.odRecords || []).map((od) => ({
        ...od,
        status: od.status || {},
      }));
      setOdRecords(normalizedRecords);
      setTotal(res.data.total || 0);
      if (normalizedRecords.length === 0) {
        setError("No OD approvals found for the selected filters.");
      }
    } catch (err) {
      console.error("Error fetching OD approvals:", err);
      setError(err.response?.data?.message || "Failed to fetch OD approvals. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters, currentPage, itemsPerPage]);

  useEffect(() => {
    if (user) {
      fetchODApprovals();
    } else {
      console.log("User not available, skipping fetch");
    }
  }, [user, fetchODApprovals]);

  const handleFilterChange = (name, value) => {
    setTempFilters((prev) => ({ ...prev, [name]: value }));
  };

  const applyFilters = () => {
    setFilters(tempFilters);
    setCurrentPage(1);
  };

 const resetFilters = () => {
  const defaultFilters = {
    searchTerm: "", // ✅ Changed from employeeId
    fromDate: "",
    toDate: "",
    month: "",
    year: "",
    sortOrder: "newest",
  };
  setTempFilters(defaultFilters);
  setFilters(defaultFilters);
  setCurrentPage(1);
};

  const getUserStage = (od) => {
    console.log("Checking user stage for OD:", od?._id, "user id:", user?.id);
    if (!od || !od.status || typeof od.status !== "object") {
      console.log("Invalid OD or status:", od);
      return null;
    }
    if (!user || !user.id) {
      console.log("User or user.id is undefined");
      return null;
    }
    const isPendingTab = activeTab === "pending";
    let entries = Object.entries(od.status);
    entries.sort((a, b) => {
      const numA = parseInt(a[0].replace('level', ''));
      const numB = parseInt(b[0].replace('level', ''));
      return isPendingTab ? numA - numB : numB - numA;
    });
    for (const [level, info] of entries) {
      if (
        info &&
        info.approverId &&
        info.approverId.toString() === user.id &&
        (isPendingTab
          ? info.status === "Pending"
          : info.status !== "Pending" && info.status !== "N/A")
      ) {
        console.log("User stage found:", level);
        return level;
      }
    }
    console.log("No user stage found");
    return null;
  };

  // Check if current user is HR at final level
  const isHRFinalLevel = (od) => {
    if (!od || !user) return false;
    const stage = getUserStage(od);
    if (!stage) return false;
    
    const levels = Object.keys(od.status).filter(k => k.startsWith('level')).sort((a, b) => 
      parseInt(a.replace('level', '')) - parseInt(b.replace('level', ''))
    );
    const lastLevel = levels[levels.length - 1];
    
    return stage === lastLevel && user.employeeId === '123456';
  };

  const isWithin30Days = (dateOut) => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    return new Date(dateOut) >= thirtyDaysAgo;
  };

  const handleAction = async (id, action) => {
    console.log("handleAction triggered with id:", id, "action:", action);
    const od = odRecords.find((record) => record._id === id);
    if (!od) {
      console.log("OD not found in records:", id);
      toast.error("OD record not found.");
      return;
    }
    const stage = getUserStage(od);
    if (!stage) {
      console.log("No valid stage for user:", user?.id);
      toast.error("You are not authorized to act on this OD.");
      return;
    }

    const isHRFinal = isHRFinalLevel(od);
    
    let requestedStatus = action;
    
    if (action === 'approve' && isHRFinal) {
      requestedStatus = 'acknowledge';
    } else if (action === 'reject' && isHRFinal) {
      toast.error("HR can only acknowledge or undo at final level.");
      return;
    }

    if (requestedStatus === 'acknowledge' && !isHRFinal) {
      console.log("Non-HR user trying to acknowledge, changing to approve");
      requestedStatus = 'approve';
    }

    const isRejectAction = requestedStatus === "reject" ||
      (requestedStatus === "undo" && ["Allowed", "Approved", "Acknowledged"].includes(od.status[stage]?.status));

    if (isRejectAction && !actionReason.trim()) {
      console.log("Reject action requires reason, none provided");
      toast.error("Reason is required for rejection.");
      return;
    }

    const endpoint = `/od/${id}/approve`;

    try {
      console.log("Sending PUT request to:", endpoint, "with data:", { requestedStatus, reason: actionReason || undefined, level: stage });
      const response = await api.put(endpoint, {
        requestedStatus,
        reason: actionReason || undefined,
        level: stage,
      });
      console.log("API response received:", response.data);
      toast.success(`OD ${requestedStatus === "undo" ? "reverted" : requestedStatus === "acknowledge" ? "acknowledged" : requestedStatus + "d"} successfully.`);
      setShowActionModal(null);
      setActionReason("");
      await fetchODApprovals();
    } catch (err) {
      console.error("API error details:", err.response || err);
      toast.error(err.response?.data?.message || "Failed to update OD status.");
    }
  };

  const handleUndo = async (id) => {
    console.log("handleUndo triggered with id:", id);
    const od = odRecords.find((record) => record._id === id);
    if (!od) {
      console.log("OD not found for undo:", id);
      toast.error("OD record not found.");
      return;
    }
    const stage = getUserStage(od);
    if (!stage || !isWithin30Days(od.dateOut)) {
      console.log("Undo not allowed for stage:", stage, "or date:", od.dateOut);
      toast.error("Undo not allowed or outside 30-day window.");
      return;
    }
    setShowActionModal({ id, action: "undo", currentStatus: od.status[stage]?.status });
  };

 const getFilterSummary = () => {
  const parts = [];
  if (filters.month) {
    const monthName = monthOptions.find(m => m.value === filters.month)?.label;
    parts.push(monthName);
  }
  if (filters.year) {
    parts.push(filters.year);
  }
  if (filters.fromDate) {
    parts.push(`From: ${formatDate(filters.fromDate)}`);
  }
  if (filters.toDate) {
    parts.push(`To: ${formatDate(filters.toDate)}`);
  }
  if (filters.searchTerm) {
    parts.push(`Search: ${filters.searchTerm}`); // ✅ Changed
  }
  return parts.length > 0 ? parts.join(" | ") : "No filters applied";
};
  return (
    <ContentLayout>
      <Card className="w-full max-w-7xl mx-auto shadow-lg">
        <CardContent className="p-6">
          <h1 className="text-2xl font-bold mb-6">OD Approvals</h1>

          {/* ✅ Enhanced Filter Section */}
          <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 mb-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-700 flex items-center gap-2">
                <SearchIcon className="w-5 h-5" />
                Filters
              </h3>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={resetFilters}
                className="text-gray-600 hover:text-gray-800"
              >
                <RotateCcw className="w-4 h-4 mr-1" />
                Reset All
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {/* Employee ID */}
          {/* Search Bar - Employee ID or Name */}
<div>
  <Label htmlFor="searchTerm" className="text-sm font-medium text-gray-700">
    Search Employee
  </Label>
  <Input
    id="searchTerm"
    value={tempFilters.searchTerm}
    onChange={(e) => handleFilterChange("searchTerm", e.target.value)}
    placeholder="Enter ID or Name"
    className="mt-1"
  />
</div>

              {/* ✅ Month Filter - FIXED */}
              <div>
                <Label htmlFor="month" className="text-sm font-medium text-gray-700 flex items-center gap-1">
                  <Calendar className="w-4 h-4" />
                  Month
                </Label>
                <Select
                  value={tempFilters.month || "all"}
                  onValueChange={(value) => handleFilterChange("month", value === "all" ? "" : value)}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select Month" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Months</SelectItem>
                    {monthOptions.map((month) => (
                      <SelectItem key={month.value} value={month.value}>
                        {month.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* ✅ Year Filter - FIXED */}
              <div>
                <Label htmlFor="year" className="text-sm font-medium text-gray-700 flex items-center gap-1">
                  <Calendar className="w-4 h-4" />
                  Year
                </Label>
                <Select
                  value={tempFilters.year || "all"}
                  onValueChange={(value) => handleFilterChange("year", value === "all" ? "" : value)}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select Year" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Years</SelectItem>
                    {yearOptions.map((year) => (
                      <SelectItem key={year.value} value={year.value}>
                        {year.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* ✅ Sort Order Filter */}
              <div>
                <Label htmlFor="sortOrder" className="text-sm font-medium text-gray-700 flex items-center gap-1">
                  <ArrowUpDown className="w-4 h-4" />
                  Sort By
                </Label>
                <Select
                  value={tempFilters.sortOrder}
                  onValueChange={(value) => handleFilterChange("sortOrder", value)}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Sort Order" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">
                      <div className="flex items-center gap-2">
                        <ArrowDown className="w-4 h-4 text-blue-600" />
                        Newest First
                      </div>
                    </SelectItem>
                    <SelectItem value="oldest">
                      <div className="flex items-center gap-2">
                        <ArrowUp className="w-4 h-4 text-orange-600" />
                        Oldest First
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* From Date */}
              <div>
                <Label htmlFor="fromDate" className="text-sm font-medium text-gray-700">
                  From Date
                </Label>
                <Input
                  id="fromDate"
                  type="date"
                  value={tempFilters.fromDate}
                  onChange={(e) => handleFilterChange("fromDate", e.target.value)}
                  className="mt-1 w-full"
                />
              </div>

              {/* To Date */}
              <div>
                <Label htmlFor="toDate" className="text-sm font-medium text-gray-700">
                  To Date
                </Label>
                <Input
                  id="toDate"
                  type="date"
                  value={tempFilters.toDate}
                  onChange={(e) => handleFilterChange("toDate", e.target.value)}
                  className="mt-1 w-full"
                />
              </div>
            </div>

            {/* Apply Filters Button */}
            <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200">
              <div className="text-sm text-gray-500">
                <span className="font-medium">Active Filters:</span> {getFilterSummary()}
              </div>
              <Button onClick={applyFilters} className="bg-blue-600 hover:bg-blue-700">
                <SearchIcon className="mr-2 h-4 w-4" /> Apply Filters
              </Button>
            </div>
          </div>

          {/* Sort indicator badge */}
          <div className="flex items-center gap-2 mb-4">
            <span className="text-sm text-gray-600">Sorting:</span>
            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${
              filters.sortOrder === "newest" 
                ? "bg-blue-100 text-blue-700" 
                : "bg-orange-100 text-orange-700"
            }`}>
              {filters.sortOrder === "newest" ? (
                <>
                  <ArrowDown className="w-3 h-3" />
                  Newest First
                </>
              ) : (
                <>
                  <ArrowUp className="w-3 h-3" />
                  Oldest First
                </>
              )}
            </span>
            {filters.month && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
                {monthOptions.find(m => m.value === filters.month)?.label}
              </span>
            )}
            {filters.year && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-700">
                {filters.year}
              </span>
            )}
          </div>

          <SimpleTabs defaultValue="pending" onValueChange={setActiveTab}>
            {({ activeTab, handleChange }) => (
              <>
                <SimpleTabsList>
                  <SimpleTabsTrigger value="pending" active={activeTab === "pending"} onClick={handleChange}>
                    Pending Approvals
                  </SimpleTabsTrigger>
                  <SimpleTabsTrigger value="past" active={activeTab === "past"} onClick={handleChange}>
                    Past Approvals
                  </SimpleTabsTrigger>
                </SimpleTabsList>

                {/* PENDING TAB */}
                <SimpleTabsContent value="pending" active={activeTab === "pending"}>
                  {loading ? (
                    <div className="flex items-center justify-center py-12">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                      <span className="ml-3 text-gray-600">Loading...</span>
                    </div>
                  ) : error ? (
                    <p className="text-red-500 text-center py-8">{error}</p>
                  ) : (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
                      
                      {/* Pending Gatepass Approvals Table */}
                      <h2 className="text-xl font-semibold mb-4">Pending Gatepass Approvals</h2>
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Employee Name</TableHead>
                              <TableHead>OD Type</TableHead>
                              <TableHead className="text-green-700">
                                <div className="flex items-center gap-1">
                                  <CalendarPlus className="w-4 h-4" />
                                  Applied On
                                </div>
                              </TableHead>
                              <TableHead>Date Out</TableHead>
                              <TableHead>Purpose</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {odRecords
                              .filter((od) => {
                                const stage = getUserStage(od);
                                return stage && isGatepassStage(stage, od);
                              })
                              .map((od) => {
                                const stage = getUserStage(od);
                                const isGatepass = isGatepassStage(stage, od);
                                const currentStatus = od.status[stage]?.status || "Pending";
                                return (
                                  <TableRow key={od._id}>
                                    <TableCell>{od.name}</TableCell>
                                    <TableCell>
                                      {od.odType} {od.subtype ? `(${od.subtype})` : ""}
                                    </TableCell>
                                    <TableCell className="text-green-600 font-medium">
                                      {formatDateTime(od.createdAt)}
                                    </TableCell>
                                    <TableCell>{formatDate(od.dateOut)}</TableCell>
                                    <TableCell className="max-w-[200px] truncate" title={od.purpose}>
                                      {od.purpose}
                                    </TableCell>
                                    <TableCell>
                                      <span
                                        className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                          currentStatus === "Pending"
                                            ? "bg-yellow-200 text-yellow-800"
                                            : (currentStatus === "Allowed" || currentStatus === "Approved")
                                            ? "bg-green-200 text-green-800"
                                            : (currentStatus === "Denied" || currentStatus === "Rejected")
                                            ? "bg-red-200 text-red-800"
                                            : ""
                                        }`}
                                      >
                                        {currentStatus}
                                      </span>
                                    </TableCell>
                                    <TableCell>
                                      <div className="flex flex-wrap gap-1">
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          onClick={() => setSelectedOD(od)}
                                        >
                                          Details
                                        </Button>
                                        {currentStatus === "Pending" && (
                                          <>
                                            {isHRFinalLevel(od) ? (
                                              <Button
                                                size="sm"
                                                onClick={() => setShowActionModal({ id: od._id, action: "approve" })}
                                                className="bg-blue-600 text-white"
                                              >
                                                Acknowledge
                                              </Button>
                                            ) : (
                                              <>
                                                <Button
                                                  size="sm"
                                                  onClick={() => setShowActionModal({ id: od._id, action: "approve" })}
                                                  className="bg-green-600 text-white"
                                                >
                                                  {isGatepass ? "Allow" : "Approve"}
                                                </Button>
                                                <Button
                                                  size="sm"
                                                  onClick={() => setShowActionModal({ id: od._id, action: "reject" })}
                                                  className="bg-red-600 text-white"
                                                >
                                                  {isGatepass ? "Deny" : "Reject"}
                                                </Button>
                                              </>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                          </TableBody>
                        </Table>
                      </div>

                      {/* Pending OD Approvals Table */}
                      <h2 className="text-xl font-semibold mb-4 mt-8">Pending OD Approvals</h2>
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Employee Name</TableHead>
                              <TableHead>OD Type</TableHead>
                              <TableHead className="text-green-700">
                                <div className="flex items-center gap-1">
                                  <CalendarPlus className="w-4 h-4" />
                                  Applied On
                                </div>
                              </TableHead>
                              <TableHead>Date Out</TableHead>
                              <TableHead>Purpose</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {odRecords
                              .filter((od) => {
                                const stage = getUserStage(od);
                                return stage && !isGatepassStage(stage, od);
                              })
                              .map((od) => {
                                const stage = getUserStage(od);
                                const isGatepass = isGatepassStage(stage, od);
                                const currentStatus = od.status[stage]?.status || "Pending";
                                return (
                                  <TableRow key={od._id}>
                                    <TableCell>{od.name}</TableCell>
                                    <TableCell>
                                      {od.odType} {od.subtype ? `(${od.subtype})` : ""}
                                    </TableCell>
                                    <TableCell className="text-green-600 font-medium">
                                      {formatDateTime(od.createdAt)}
                                    </TableCell>
                                    <TableCell>{formatDate(od.dateOut)}</TableCell>
                                    <TableCell className="max-w-[200px] truncate" title={od.purpose}>
                                      {od.purpose}
                                    </TableCell>
                                    <TableCell>
                                      <span
                                        className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                          currentStatus === "Pending"
                                            ? "bg-yellow-200 text-yellow-800"
                                            : (currentStatus === "Allowed" || currentStatus === "Approved")
                                            ? "bg-green-200 text-green-800"
                                            : (currentStatus === "Denied" || currentStatus === "Rejected")
                                            ? "bg-red-200 text-red-800"
                                            : ""
                                        }`}
                                      >
                                        {currentStatus}
                                      </span>
                                    </TableCell>
                                    <TableCell>
                                      <div className="flex flex-wrap gap-1">
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          onClick={() => setSelectedOD(od)}
                                        >
                                          Details
                                        </Button>
                                        {currentStatus === "Pending" && (
                                          <>
                                            {isHRFinalLevel(od) ? (
                                              <Button
                                                size="sm"
                                                onClick={() => setShowActionModal({ id: od._id, action: "approve" })}
                                                className="bg-blue-600 text-white"
                                              >
                                                Acknowledge
                                              </Button>
                                            ) : (
                                              <>
                                                <Button
                                                  size="sm"
                                                  onClick={() => setShowActionModal({ id: od._id, action: "approve" })}
                                                  className="bg-green-600 text-white"
                                                >
                                                  {isGatepass ? "Allow" : "Approve"}
                                                </Button>
                                                <Button
                                                  size="sm"
                                                  onClick={() => setShowActionModal({ id: od._id, action: "reject" })}
                                                  className="bg-red-600 text-white"
                                                >
                                                  {isGatepass ? "Deny" : "Reject"}
                                                </Button>
                                              </>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                          </TableBody>
                        </Table>
                      </div>
                    </motion.div>
                  )}
                </SimpleTabsContent>

                {/* PAST TAB */}
                <SimpleTabsContent value="past" active={activeTab === "past"}>
                  {loading ? (
                    <div className="flex items-center justify-center py-12">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                      <span className="ml-3 text-gray-600">Loading...</span>
                    </div>
                  ) : error ? (
                    <p className="text-red-500 text-center py-8">{error}</p>
                  ) : (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Employee Name</TableHead>
                              <TableHead>OD Type</TableHead>
                              <TableHead className="text-green-700">
                                <div className="flex items-center gap-1">
                                  <CalendarPlus className="w-4 h-4" />
                                  Applied On
                                </div>
                              </TableHead>
                              <TableHead>Date Out</TableHead>
                              <TableHead>Purpose</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {odRecords.map((od) => {
                              const stage = getUserStage(od);
                              const currentStatus = od.status[stage]?.status;
                              return (
                                <TableRow key={od._id}>
                                  <TableCell>{od.name}</TableCell>
                                  <TableCell>
                                    {od.odType} {od.subtype ? `(${od.subtype})` : ""}
                                  </TableCell>
                                  <TableCell className="text-green-600 font-medium">
                                    {formatDateTime(od.createdAt)}
                                  </TableCell>
                                  <TableCell>{formatDate(od.dateOut)}</TableCell>
                                  <TableCell className="max-w-[200px] truncate" title={od.purpose}>
                                    {od.purpose}
                                  </TableCell>
                                  <TableCell>
                                    <span
                                      className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                        (currentStatus === "Allowed" || currentStatus === "Approved")
                                          ? "bg-green-200 text-green-800"
                                          : (currentStatus === "Denied" || currentStatus === "Rejected")
                                          ? "bg-red-200 text-red-800"
                                          : currentStatus === "Acknowledged"
                                          ? "bg-blue-200 text-blue-800"
                                          : ""
                                      }`}
                                    >
                                      {currentStatus || "N/A"}
                                    </span>
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex flex-wrap gap-1">
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setSelectedOD(od)}
                                      >
                                        Details
                                      </Button>
                                      {isWithin30Days(od.dateOut) && (
                                        <Button
                                          size="sm"
                                          onClick={() => handleUndo(od._id)}
                                          className="bg-gray-600 text-white"
                                        >
                                          Undo
                                        </Button>
                                      )}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </motion.div>
                  )}
                </SimpleTabsContent>
              </>
            )}
          </SimpleTabs>

          <Pagination
            currentPage={currentPage}
            totalItems={total}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={setItemsPerPage}
          />

          {/* OD Details Dialog with Applied On Date */}
          <Dialog open={!!selectedOD} onOpenChange={() => setSelectedOD(null)}>
            <DialogContent className="max-w-2xl p-6 max-h-[85vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="text-2xl font-bold">OD Request Details</DialogTitle>
                <DialogDescription>Complete information about the OD request</DialogDescription>
              </DialogHeader>
              
              {selectedOD && (() => {
                const getUniquePunchTimes = (punchTimes) => {
                  if (!punchTimes || punchTimes.length === 0) return [];
                  const uniquePunches = punchTimes.reduce((acc, punch) => {
                    const key = punch.recordedAt || `${punch.actualTimeOut}-${punch.actualTimeIn}`;
                    if (!acc.find(p => (p.recordedAt || `${p.actualTimeOut}-${p.actualTimeIn}`) === key)) {
                      acc.push(punch);
                    }
                    return acc;
                  }, []);
                  return uniquePunches;
                };

                const uniquePunchTimes = getUniquePunchTimes(selectedOD.actualPunchTimes);

                return (
                  <div className="space-y-6">
                    {/* Employee Information */}
                    <div className="bg-slate-50 p-4 rounded-lg">
                      <h3 className="font-semibold text-lg mb-3 text-slate-700">Employee Information</h3>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <span className="text-sm text-slate-600">Name:</span>
                          <p className="font-medium">{selectedOD.name}</p>
                        </div>
                        <div>
                          <span className="text-sm text-slate-600">Employee ID:</span>
                          <p className="font-medium">{selectedOD.employeeId}</p>
                        </div>
                        <div>
                          <span className="text-sm text-slate-600">Designation:</span>
                          <p className="font-medium">{selectedOD.designation}</p>
                        </div>
                        <div>
                          <span className="text-sm text-slate-600">Department:</span>
                          <p className="font-medium">{selectedOD.department?.name || "N/A"}</p>
                        </div>
                      </div>
                    </div>

                    {/* OD Details with Applied On */}
                    <div className="bg-blue-50 p-4 rounded-lg">
                      <h3 className="font-semibold text-lg mb-3 text-blue-700">OD Details</h3>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <span className="text-sm text-blue-600">OD Type:</span>
                          <p className="font-medium">
                            {selectedOD.odType} {selectedOD.subtype ? `(${selectedOD.subtype})` : ""}
                          </p>
                        </div>
                        {/* ✅ Applied On Date */}
                        <div className="bg-green-100 p-2 rounded-lg border border-green-300">
                          <span className="text-sm text-green-700 font-semibold flex items-center gap-1">
                            <CalendarPlus className="w-4 h-4" />
                            Applied On:
                          </span>
                          <p className="font-bold text-green-800">{formatDateTime(selectedOD.createdAt)}</p>
                        </div>
                        <div>
                          <span className="text-sm text-blue-600">Date Out:</span>
                          <p className="font-medium">{formatDate(selectedOD.dateOut)}</p>
                        </div>
                        <div>
                          <span className="text-sm text-blue-600">Time Out:</span>
                          <p className="font-medium">{selectedOD.timeOut || "N/A"}</p>
                        </div>
                        <div>
                          <span className="text-sm text-blue-600">Date In:</span>
                          <p className="font-medium">{formatDate(selectedOD.dateIn)}</p>
                        </div>
                        <div>
                          <span className="text-sm text-blue-600">Time In:</span>
                          <p className="font-medium">{selectedOD.timeIn || "N/A"}</p>
                        </div>
                        <div className="col-span-2">
                          <span className="text-sm text-blue-600">Purpose:</span>
                          <p className="font-medium">{selectedOD.purpose}</p>
                        </div>
                        <div className="col-span-2">
                          <span className="text-sm text-blue-600">Place/Unit Visit:</span>
                          <p className="font-medium">{selectedOD.placeUnitVisit}</p>
                        </div>
                      </div>
                    </div>

                    {/* Actual Punch Times from ESSL */}
                    {uniquePunchTimes.length > 0 ? (
                      <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                        <div className="flex items-center gap-2 mb-3">
                          <span className="text-2xl">🕒</span>
                          <h3 className="font-semibold text-lg text-green-700">
                            Actual Punch Times (ESSL)
                          </h3>
                        </div>
                        <div className="space-y-3">
                          {uniquePunchTimes.map((punch, idx) => (
                            <div 
                              key={punch.punchId || punch.recordedAt || idx} 
                              className="p-3 rounded-lg bg-white border border-green-200"
                            >
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <span className="text-xs text-green-600 font-medium">Punch Out:</span>
                                  <p className="font-semibold text-sm">
                                    {punch.actualTimeOut 
                                      ? formatDateTime(punch.actualTimeOut)
                                      : "Not recorded"}
                                  </p>
                                </div>
                                <div>
                                  <span className="text-xs text-green-600 font-medium">Punch In:</span>
                                  <p className="font-semibold text-sm">
                                    {punch.actualTimeIn 
                                      ? formatDateTime(punch.actualTimeIn)
                                      : "Not recorded"}
                                  </p>
                                </div>
                              </div>
                              <div className="mt-2 pt-2 border-t border-green-100">
                                <span className="text-xs text-slate-500">
                                  Recorded: {punch.recordedAt ? formatDateTime(punch.recordedAt) : "N/A"}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="bg-amber-50 border border-amber-200 p-4 rounded-lg">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">⚠️</span>
                          <p className="text-amber-800 text-sm">
                            No actual punch times recorded yet from ESSL system.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Status History */}
                    <div className="bg-purple-50 p-4 rounded-lg">
                      <h3 className="font-semibold text-lg mb-3 text-purple-700">Status History</h3>
                      <div className="space-y-2">
                        {selectedOD.statusHistory?.length > 0 ? (
                          <ul className="space-y-2">
                            {selectedOD.statusHistory.map((history, index) => (
                              <li 
                                key={index} 
                                className="p-3 bg-white rounded border border-purple-200"
                              >
                                <div className="flex items-start gap-2">
                                  <span className="text-lg">📅</span>
                                  <div className="flex-1">
                                    <p className="font-medium text-sm">
                                      <span className="text-purple-600 uppercase">{history.stage}:</span>{" "}
                                      <span className={`${
                                        history.status === 'Approved' || history.status === 'Allowed' 
                                          ? 'text-green-600' 
                                          : history.status === 'Rejected' || history.status === 'Denied'
                                          ? 'text-red-600'
                                          : 'text-slate-600'
                                      }`}>
                                        {history.status}
                                      </span>
                                    </p>
                                    
                                    {history.changedBy && (
                                      <p className="text-xs text-blue-600 font-medium mt-1">
                                        By: {typeof history.changedBy === 'object' 
                                          ? history.changedBy.name 
                                          : 'Unknown'}
                                        {typeof history.changedBy === 'object' && history.changedBy.employeeId && (
                                          <span className="text-slate-500"> ({history.changedBy.employeeId})</span>
                                        )}
                                      </p>
                                    )}
                                    
                                    {history.reason && (
                                      <p className="text-xs text-slate-600 mt-1">
                                        Reason: {history.reason}
                                      </p>
                                    )}
                                    <p className="text-xs text-slate-500 mt-1">
                                      {formatDate(history.changedAt)} at{" "}
                                      {new Date(history.changedAt).toLocaleTimeString('en-IN', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                        hour12: true
                                      })}
                                    </p>
                                  </div>
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-sm text-slate-500">No status history available</p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </DialogContent>
          </Dialog>

          {/* Action Modal */}
          <Dialog open={!!showActionModal} onOpenChange={() => { setShowActionModal(null); setActionReason(""); }}>
            <DialogContent className="max-w-md p-6">
              <DialogHeader>
                {(() => {
                  const od = odRecords.find((record) => record._id === showActionModal?.id);
                  if (!od) return null;
                  const stage = getUserStage(od);
                  const isGatepass = isGatepassStage(stage, od);
                  const isHRFinal = isHRFinalLevel(od);
                  const action = showActionModal?.action;
                  let title = "Revert Decision";
                  if (action === "approve") {
                    if (isHRFinal) {
                      title = "Acknowledge OD";
                    } else {
                      title = isGatepass ? "Allow OD" : "Approve OD";
                    }
                  } else if (action === "reject") {
                    title = isGatepass ? "Deny OD" : "Reject OD";
                  } else if (action === "undo") {
                    const currentStatus = showActionModal.currentStatus;
                    if (currentStatus === "Acknowledged") {
                      title = "Revert Acknowledgment";
                    } else {
                      title = `Revert to ${["Allowed", "Approved"].includes(currentStatus) ? (isGatepass ? "Deny" : "Reject") : (isGatepass ? "Allow" : "Approve")} OD`;
                    }
                  }
                  return <DialogTitle>{title}</DialogTitle>;
                })()}
                <DialogDescription>
                  Provide a reason {showActionModal?.action === "reject" || (showActionModal?.action === "undo" && ["Allowed", "Approved", "Acknowledged"].includes(showActionModal?.currentStatus)) ? "(mandatory)." : "(optional)."}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <Label htmlFor="reason">Reason</Label>
                <Textarea
                  id="reason"
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder="Enter reason"
                />
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => { setShowActionModal(null); setActionReason(""); }}>
                    Cancel
                  </Button>
                  <Button onClick={() => handleAction(showActionModal.id, showActionModal.action)}>
                    Submit
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    </ContentLayout>
  );
}

export default ODApprovals;