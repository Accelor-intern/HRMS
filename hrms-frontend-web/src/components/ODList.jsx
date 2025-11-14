import React, {
  useEffect,
  useState,
  useContext,
  useCallback,
  useMemo,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "./ui/table";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "./ui/select";
import { Label } from "./ui/label";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

import { useNavigate } from "react-router-dom";
import { 
  Calendar, 
  Clock, 
  MapPin, 
  User, 
  Filter, 
  History, 
  CheckCircle, 
  XCircle, 
  Clock3, 
  AlertCircle,
  Eye,
  FileText,
  Ban,
  Info,
  Phone,
  UserCheck
} from "lucide-react";
import Pagination from "./Pagination";
import api from "../services/api";
import ContentLayout from "./ContentLayout";
import { AuthContext } from "../context/AuthContext";

function ODList() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  
  const initialFilters = useMemo(
    () => ({
      employeeId: user?.loginType === "Employee" ? user?.employeeId || "" : "",
      name: user?.loginType === "Employee" ? user?.name || "" : "",
      departmentId: user?.loginType === "HOD" && user?.department ? user.department._id : "all",
      status: "all",
      odType: "all",
      fromDate: "",
      toDate: "",
    }),
    [user]
  );

  const [odRecords, setOdRecords] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [filters, setFilters] = useState(initialFilters);
  const [tempFilters, setTempFilters] = useState(initialFilters);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedOD, setSelectedOD] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [showStatusHistory, setShowStatusHistory] = useState(null);
  const [approverMap, setApproverMap] = useState({});
  const [showCancelDialog, setShowCancelDialog] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  const getCurrentStatus = (od) => {
    if (od.status && Object.keys(od.status).length > 0) {
      return od.status;
    }

    const current = {};
    const historyReversed = [...od.statusHistory].reverse();
    for (const hist of historyReversed) {
      if (hist.stage !== 'initial' && !current[hist.stage]) {
        current[hist.stage] = { status: hist.status, approverId: hist.changedBy };
      }
    }
    return current;
  };

  // Format date to dd/mm/yyyy
  const formatDate = (dateString) => {
    const date = new Date(dateString);
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  // Get status styling based on status
  const getStatusColor = (status) => {
    switch (status) {
      case "Approved":
      case "Allowed":
      case "Acknowledged":
        return "bg-green-50 text-green-700 border-green-200";
      case "Rejected":
      case "Denied":
        return "bg-red-50 text-red-700 border-red-200";
      case "Cancelled":
        return "bg-orange-50 text-orange-700 border-orange-200";
      case "Pending":
        return "bg-yellow-50 text-yellow-700 border-yellow-200";
      case "N/A":
        return "bg-gray-50 text-gray-600 border-gray-200";
      default:
        return "bg-gray-50 text-gray-600 border-gray-200";
    }
  };

  // Get approver level name
  const getApproverLevelName = (level) => {
    switch (level) {
      case "level1":
        return "Approver 1";
      case "level2":
        return "Approver 2";
      case "level3":
        return "Approver 3";
      case "level4":
        return "Approver 4";
      case "initial":
        return "Initial";
      default:
        return level;
    }
  };

  // Determine if gatepass is applicable
  const isGatepassApplicable = (od) => {
    if (od.odType === "hour") return true;
    if (!od.timeOut) return false;
    const [hourStr, minStr] = od.timeOut.split(":");
    const hour = parseInt(hourStr, 10);
    const min = parseFloat(minStr) / 60;
    const time = hour + min;
    return time >= 9 && time <= 17.5;
  };

const getGatepassStatus = (od, currentStatus) => {
    if (!isGatepassApplicable(od)) return "N/A";

    // If OD is cancelled, gatepass should also be N/A
    if (od.initialStatus === "Cancelled") return "N/A";

    const levels = Object.keys(currentStatus).sort(
      (a, b) => parseInt(a.replace("level", "")) - parseInt(b.replace("level", ""))
    );

    const gatepassLevels = levels.slice(0, 2);

    if (gatepassLevels.length === 0) return "Pending";

    const statuses = gatepassLevels.map(l => currentStatus[l]?.status || "Pending");

    // If all gatepass levels are N/A, return N/A
    if (statuses.every(s => s === "N/A")) return "N/A";

    if (statuses.length === 2 && statuses.every(s => s === "Allowed")) {
      return "Allowed";
    }

    if (statuses.some(s => s === "Denied" || s === "Rejected")) {
      return "Denied";
    }

    return "Pending";
  };

  const getODLevels = (od, currentStatus) => {
    const levels = Object.keys(currentStatus).sort(
      (a, b) => parseInt(a.replace("level", "")) - parseInt(b.replace("level", ""))
    );
    return isGatepassApplicable(od) ? levels.slice(2) : levels;
  };

  const getEffectiveStatus = (level, currentStatus) => {
    return currentStatus[level]?.status || "Pending";
  };

  const getOverallStatus = (od, currentStatus) => {
    // Check initialStatus first for terminal states
    if (od.initialStatus === "Cancelled") return "Cancelled";
    
    const levels = Object.keys(currentStatus);
    if (levels.length === 0) return od.initialStatus || "Pending";
    if (levels.some(l => currentStatus[l]?.status === "Rejected" || currentStatus[l]?.status === "Denied")) return "Rejected";
    if (levels.every(l => currentStatus[l]?.status === "Approved" || currentStatus[l]?.status === "Allowed" || currentStatus[l]?.status === "Acknowledged")) return "Approved";
    return "Pending";
  };

// ENHANCED canCancelOD with date and rejection checks
const canCancelOD = (od) => {
  // Rule 1: Only employees can cancel their own ODs
  if (user?.loginType !== "Employee") return false;
  if (!od?.employeeId || od.employeeId !== user?.employeeId) return false;
  
  // Rule 2: Cannot cancel if already in terminal states
  if (['Cancelled', 'Rejected', 'Denied'].includes(od.initialStatus)) return false;
  
  // Rule 3: Cannot cancel if ANY level has rejected/denied
  const currentStatus = getCurrentStatus(od);
  const hasAnyRejection = Object.values(currentStatus).some(
    statusObj => statusObj?.status === 'Rejected' || statusObj?.status === 'Denied'
  );
  if (hasAnyRejection) return false;
  
  // Rule 4: Cannot cancel if OD end date has passed
  let endDate = null;
  
  // Get the end date based on OD type
  if (od.dateIn) {
    endDate = new Date(od.dateIn);
  } else if (od.dateOut) {
    // If no dateIn, use dateOut as fallback
    endDate = new Date(od.dateOut);
  }
  
  if (endDate && !isNaN(endDate.getTime())) {
    // Set to end of day for fair comparison
    endDate.setHours(23, 59, 59, 999);
    const currentDate = new Date();
    
    // Cannot cancel if OD has already ended
    if (currentDate > endDate) {
      return false;
    }
  }
  
  // All checks passed - can cancel
  return ['Pending', 'Allowed', 'Approved', 'Acknowledged'].includes(od.initialStatus);
};

// Helper function to get cancel button text and state
const getCancelButtonInfo = (od) => {
  // Check terminal states first
  if (od.initialStatus === 'Cancelled') {
    return { text: 'Already Cancelled', disabled: true, variant: 'outline' };
  }
  
  if (['Rejected', 'Denied'].includes(od.initialStatus)) {
    return { text: 'Cannot Cancel (Rejected)', disabled: true, variant: 'outline' };
  }
  
  // Check for any rejection at any level
  const currentStatus = getCurrentStatus(od);
  const hasAnyRejection = Object.values(currentStatus).some(
    statusObj => statusObj?.status === 'Rejected' || statusObj?.status === 'Denied'
  );
  if (hasAnyRejection) {
    return { text: 'Cannot Cancel (Rejected)', disabled: true, variant: 'outline' };
  }
  
  // Check if OD end date has passed
  let endDate = null;
  if (od.dateIn) {
    endDate = new Date(od.dateIn);
  } else if (od.dateOut) {
    endDate = new Date(od.dateOut);
  }
  
  if (endDate && !isNaN(endDate.getTime())) {
    endDate.setHours(23, 59, 59, 999);
    const currentDate = new Date();
    
    if (currentDate > endDate) {
      return { text: 'Cannot Cancel (Completed)', disabled: true, variant: 'outline' };
    }
  }
  
  // Can cancel
  return { text: 'Cancel', disabled: false, variant: 'outline' };
};

  const fetchODs = useCallback(
    async (filterParams) => {
      setLoading(true);
      setError(null);
      try {
        const normalizedFilters = {
          ...filterParams,
          page: currentPage,
          limit: itemsPerPage,
        };

        if (normalizedFilters.fromDate && !normalizedFilters.toDate) {
          normalizedFilters.toDate = normalizedFilters.fromDate;
        }

        if (
          normalizedFilters.fromDate &&
          normalizedFilters.toDate &&
          new Date(normalizedFilters.toDate) < new Date(normalizedFilters.fromDate)
        ) {
          setError("To Date cannot be earlier than From Date.");
          setLoading(false);
          return;
        }

        if (normalizedFilters.departmentId === "all") {
          delete normalizedFilters.departmentId;
        }
        if (normalizedFilters.odType === "all") {
          delete normalizedFilters.odType;
        }
        if (normalizedFilters.status === "all") {
          delete normalizedFilters.status;
        }

        if (user?.loginType === "Employee") {
          normalizedFilters.employeeId = user?.employeeId || "";
        }

        console.log("Fetching with filters:", normalizedFilters);
        const res = await api.get("/od", { params: normalizedFilters });
        console.log("API Response:", res.data);
        
        setOdRecords(res.data.odRecords || []);
        setTotal(res.data.total || 0);
        setApproverMap(res.data.approverMap || {});

      } catch (err) {
        setError(err.message || "Failed to fetch OD records");
        console.error(err);
      } finally {
        setLoading(false);
      }
    },
    [currentPage, itemsPerPage, user]
  );

  useEffect(() => {
    fetchODs(filters);
  }, [fetchODs, filters]);

  useEffect(() => {
    const fetchDepartments = async () => {
      try {
        const res = await api.get("/departments");
        setDepartments(res.data);
      } catch (err) {
        console.error("Failed to fetch departments:", err);
      }
    };

    if (user?.loginType === 'Admin') {
      fetchDepartments();
    }
  }, [user]);

  const handleCancel = async (id) => {
    if (!cancelReason.trim()) {
      setError("Please provide a reason for cancellation");
      return;
    }
    
    try {
      await api.put(`/od/${id}/cancel`, { reason: cancelReason });
      fetchODs(filters);
      setSelectedOD(null);
      setShowCancelDialog(null);
      setCancelReason("");
    } catch (err) {
      console.error("Cancel error:", err);
      setError(`Failed to cancel OD: ${err.response?.data?.message || err.message}`);
    }
  };

  return (
    <ContentLayout title="OD Requests" breadcrumbs={[{ name: "OD List" }]}>
      <div className="space-y-6 w-full max-w-full">
        {/* Filters Section - Full Width, Clean Layout */}
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="bg-gradient-to-r from-gray-500 to-gray-600 px-6 py-4">
            <div className="flex items-center space-x-2 text-white">
              <Filter className="w-3 h-3" />
              <h3 className="font-semibold text-lg">Filters</h3>
            </div>
          </div>
          
          <div className="p-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
              {user?.loginType !== "Employee" && (
                <div>
                  <Label htmlFor="employeeId" className="text-sm font-medium text-gray-700">Employee ID</Label>
                  <Input
                    id="employeeId"
                    value={tempFilters.employeeId}
                    onChange={(e) => setTempFilters({ ...tempFilters, employeeId: e.target.value })}
                    placeholder="Enter ID"
                    className="mt-1"
                  />
                </div>
              )}
              {user?.loginType === "Admin" && (
                <div>
                  <Label htmlFor="department" className="text-sm font-medium text-gray-700">Department</Label>
                  <Select
                    value={tempFilters.departmentId}
                    onValueChange={(v) => setTempFilters({ ...tempFilters, departmentId: v })}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Select Department" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Departments</SelectItem>
                      {departments.map((dept) => (
                        <SelectItem key={dept._id} value={dept._id}>
                          {dept.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div>
                <Label htmlFor="status" className="text-sm font-medium text-gray-700">Status</Label>
                <Select
                  value={tempFilters.status}
                  onValueChange={(v) => setTempFilters({ ...tempFilters, status: v })}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Allowed">Allowed</SelectItem>
                    <SelectItem value="Denied">Denied</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                    <SelectItem value="Cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="odType" className="text-sm font-medium text-gray-700">OD Type</Label>
                <Select
                  value={tempFilters.odType}
                  onValueChange={(v) => setTempFilters({ ...tempFilters, odType: v })}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select Type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    {[...new Set(odRecords.map(od => od.odType))].map(type => (
                      <SelectItem key={type} value={type}>{type}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="fromDate" className="text-sm font-medium text-gray-700">From Date</Label>
                <Input
                  id="fromDate"
                  type="date"
                  value={tempFilters.fromDate}
                  onChange={(e) => setTempFilters({ ...tempFilters, fromDate: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="toDate" className="text-sm font-medium text-gray-700">To Date</Label>
                <Input
                  id="toDate"
                  type="date"
                  value={tempFilters.toDate}
                  onChange={(e) => setTempFilters({ ...tempFilters, toDate: e.target.value })}
                  className="mt-1"
                />
              </div>
            </div>
            
            <div className="mt-6 flex justify-end space-x-3">
              <Button 
                variant="outline" 
                onClick={() => setTempFilters(initialFilters)}
                className="px-6"
              >
                Clear Filters
              </Button>
              <Button 
                onClick={() => { setFilters(tempFilters); fetchODs(tempFilters); }}
                className="px-6 bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700"
              >
                Apply Filters
              </Button>
            </div>
          </div>
        </div>

        {/* OD Records - Card List Format */}
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white rounded-lg border border-gray-200 p-12 text-center">
              <div className="inline-block animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600"></div>
              <p className="mt-3 text-gray-600 font-medium">Loading OD records...</p>
            </div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-lg p-8 text-center">
              <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
              <p className="text-red-700 font-medium text-lg">{error}</p>
            </div>
          ) : odRecords.length === 0 ? (
            <div className="bg-white rounded-lg border border-gray-200 p-12 text-center">
              <FileText className="w-16 h-16 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500 text-lg">No OD records found</p>
              <p className="text-gray-400 text-sm mt-1">Try adjusting your filters</p>
            </div>
          ) : (
            <>
              {odRecords.map((od) => {
                const currentStatus = getCurrentStatus(od);
                const overallStatus = getOverallStatus(od, currentStatus);
                return (
                  <motion.div
                    key={od._id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white rounded-lg border border-gray-200 hover:border-blue-300 hover:shadow-md transition-all duration-200"
                  >
                    <div className="p-6">
                      <div className="flex items-start justify-between mb-4">
                        <div className="flex-1">
                          <div className="flex items-center space-x-3 mb-2">
                            <h3 className="text-xl font-bold text-gray-900 capitalize">
                              {od.odType}
                              {od.subtype && <span className="text-gray-500 text-base font-normal ml-2">({od.subtype})</span>}
                            </h3>
                            <div className={`px-3 py-1 rounded-full text-sm font-medium border ${getStatusColor(overallStatus)}`}>
                              {overallStatus}
                            </div>
                          </div>
                          <p className="text-sm text-gray-500">Applied on {formatDate(od.dateOut)}</p>
                        </div>
                        
                        <div className="flex items-center space-x-2">
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => setSelectedOD(od)}
                            className="text-blue-600 hover:bg-blue-50 border-blue-200"
                          >
                            <Eye className="w-4 h-4 mr-1.5" />
                            View
                          </Button>
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => setShowStatusHistory(od)}
                            className="text-purple-600 hover:bg-purple-50 border-purple-200"
                          >
                            <History className="w-4 h-4 mr-1.5" />
                            History
                          </Button>
                        {(() => {
  const buttonInfo = getCancelButtonInfo(od);
  const canCancel = canCancelOD(od);
  
  // Show button with appropriate state
  if (canCancel || buttonInfo.disabled) {
    return (
      <Button 
        variant={buttonInfo.variant}
        size="sm"
        className={buttonInfo.disabled 
          ? "text-gray-500 hover:bg-gray-50 border-gray-300 cursor-not-allowed opacity-60" 
          : "text-red-600 hover:bg-red-50 border-red-200"
        }
        disabled={buttonInfo.disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!buttonInfo.disabled) {
            setShowCancelDialog(od);
          }
        }}
      >
        <XCircle className="w-4 h-4 mr-1.5" />
        {buttonInfo.text}
      </Button>
    );
  }
  return null;
})()}
                        </div>
                      </div>

                      {/* OD Details Grid */}
                      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                        <div className="flex items-start space-x-2">
                          <User className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-gray-500">Employee ID</p>
                            <p className="font-semibold text-gray-900 truncate">{od.employeeId}</p>
                          </div>
                        </div>

                        {user?.loginType !== "Employee" && (
                          <div className="flex items-start space-x-2">
                            <UserCheck className="w-4 h-4 text-green-500 mt-0.5 flex-shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs text-gray-500">Name</p>
                              <p className="font-semibold text-gray-900 truncate">{od.name}</p>
                            </div>
                          </div>
                        )}

                        <div className="flex items-start space-x-2">
                          <Calendar className="w-4 h-4 text-indigo-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-gray-500">Duration</p>
                            <p className="font-semibold text-gray-900">
                              {formatDate(od.dateOut)} - {formatDate(od.dateIn)}
                            </p>
                          </div>
                        </div>

                        {od.numberOfDays && (
                          <div className="flex items-start space-x-2">
                            <Clock className="w-4 h-4 text-purple-500 mt-0.5 flex-shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs text-gray-500">Days</p>
                              <p className="font-semibold text-gray-900">{od.numberOfDays} days</p>
                            </div>
                          </div>
                        )}

                        {od.timeOut && (
                          <>
                            <div className="flex items-start space-x-2">
                              <Clock className="w-4 h-4 text-orange-500 mt-0.5 flex-shrink-0" />
                              <div className="min-w-0">
                                <p className="text-xs text-gray-500">Time Out</p>
                                <p className="font-semibold text-gray-900">{od.timeOut}</p>
                              </div>
                            </div>
                            <div className="flex items-start space-x-2">
                              <Clock className="w-4 h-4 text-teal-500 mt-0.5 flex-shrink-0" />
                              <div className="min-w-0">
                                <p className="text-xs text-gray-500">Time In</p>
                                <p className="font-semibold text-gray-900">{od.timeIn || "N/A"}</p>
                              </div>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Purpose and Location */}
                      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex items-start space-x-2">
                          <Info className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-gray-500 mb-1">Purpose</p>
                            <p className="text-sm text-gray-700">{od.purpose}</p>
                          </div>
                        </div>
                        <div className="flex items-start space-x-2">
                          <MapPin className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-gray-500 mb-1">Place to Visit</p>
                            <p className="text-sm text-gray-700">{od.placeUnitVisit}</p>
                          </div>
                        </div>
                      </div>

                      {/* Approval Status Indicator */}
                      {isGatepassApplicable(od) && (
                        <div className="mt-4 pt-4 border-t border-gray-100">
                          <div className="flex items-center justify-between">
                            <span className="text-sm text-gray-600 flex items-center">
                              <AlertCircle className="w-4 h-4 mr-1.5" />
                              Gate Pass Status
                            </span>
                            <div className={`px-2.5 py-1 rounded-full text-xs font-medium border ${getStatusColor(getGatepassStatus(od, currentStatus))}`}>
                              {getGatepassStatus(od, currentStatus)}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </>
          )}
        </div>

        {/* Pagination */}
        {!loading && !error && odRecords.length > 0 && (
          <div className="flex justify-between items-center bg-white rounded-lg border border-gray-200 px-6 py-4">
            <p className="text-sm text-gray-600">
              Showing <span className="font-medium">{((currentPage - 1) * itemsPerPage) + 1}</span> to{" "}
              <span className="font-medium">{Math.min(currentPage * itemsPerPage, total)}</span> of{" "}
              <span className="font-medium">{total}</span> results
            </p>
            <Pagination
              currentPage={currentPage}
              totalPages={Math.ceil(total / itemsPerPage)}
              onPageChange={setCurrentPage}
            />
          </div>
        )}

        {/* OD Details Modal */}
        <Dialog open={!!selectedOD} onOpenChange={() => setSelectedOD(null)}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader className="pb-4 border-b">
              <DialogTitle className="text-2xl font-bold text-gray-900">OD Request Details</DialogTitle>
              <DialogDescription className="text-gray-600">
                Complete information about the OD request
              </DialogDescription>
            </DialogHeader>
            {selectedOD && (
              <>
                {(() => {
                  const currentStatus = getCurrentStatus(selectedOD);
                  const overallStatus = getOverallStatus(selectedOD, currentStatus);
                  const cancelledHistory = selectedOD.statusHistory?.find(h => h.status === "Cancelled");
                  
                  return (
                    <div className="space-y-6">
                      {/* Overall Status Banner */}
                      <div className={`p-6 rounded-xl border-2 ${
                        overallStatus === "Approved" ? "bg-green-50 border-green-300" :
                        overallStatus === "Rejected" ? "bg-red-50 border-red-300" :
                        overallStatus === "Cancelled" ? "bg-orange-50 border-orange-300" :
                        "bg-yellow-50 border-yellow-300"
                      }`}>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-4">
                            {overallStatus === "Approved" ? <CheckCircle className="w-8 h-8 text-green-600" /> :
                             overallStatus === "Rejected" ? <XCircle className="w-8 h-8 text-red-600" /> :
                             overallStatus === "Cancelled" ? <Ban className="w-8 h-8 text-orange-600" /> :
                             <Clock3 className="w-8 h-8 text-yellow-600" />}
                            <div>
                              <p className="text-sm text-gray-600 font-medium">Overall Status</p>
                              <p className="text-3xl font-bold text-gray-900">{overallStatus}</p>
                            </div>
                          </div>
                        </div>
                        {cancelledHistory && (
                          <div className="mt-4 p-4 bg-white rounded-lg border border-orange-200">
                            <p className="text-sm font-semibold text-orange-800 mb-1">Cancellation Reason:</p>
                            <p className="text-sm text-gray-700">{cancelledHistory.reason}</p>
                            <p className="text-xs text-gray-500 mt-2">
                              Cancelled on: {new Date(cancelledHistory.changedAt).toLocaleString()}
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Employee Details */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-5 bg-blue-50 rounded-xl border border-blue-200">
                          <div className="flex items-center space-x-3">
                            <User className="w-6 h-6 text-blue-600" />
                            <div>
                              <p className="text-xs text-blue-700 font-medium">Employee</p>
                              <p className="font-bold text-xl text-gray-900">{selectedOD.name}</p>
                              <p className="text-sm text-gray-600">ID: {selectedOD.employeeId}</p>
                            </div>
                          </div>
                        </div>
                        <div className="p-5 bg-indigo-50 rounded-xl border border-indigo-200">
                          <div className="flex items-center space-x-3">
                            <FileText className="w-6 h-6 text-indigo-600" />
                            <div>
                              <p className="text-xs text-indigo-700 font-medium">OD Type</p>
                              <p className="font-bold text-xl text-gray-900 capitalize">
                                {selectedOD.odType}
                                {selectedOD.subtype && ` (${selectedOD.subtype})`}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Date and Time Details */}
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                          <div className="flex items-center space-x-2 mb-2">
                            <Calendar className="w-4 h-4 text-gray-600" />
                            <p className="text-xs text-gray-600 font-medium">Date Out</p>
                          </div>
                          <p className="font-bold text-lg text-gray-900">{formatDate(selectedOD.dateOut)}</p>
                        </div>
                        <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                          <div className="flex items-center space-x-2 mb-2">
                            <Calendar className="w-4 h-4 text-gray-600" />
                            <p className="text-xs text-gray-600 font-medium">Date In</p>
                          </div>
                          <p className="font-bold text-lg text-gray-900">{formatDate(selectedOD.dateIn)}</p>
                        </div>
                        {selectedOD.timeOut && (
                          <>
                            <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                              <div className="flex items-center space-x-2 mb-2">
                                <Clock className="w-4 h-4 text-gray-600" />
                                <p className="text-xs text-gray-600 font-medium">Time Out</p>
                              </div>
                              <p className="font-bold text-lg text-gray-900">{selectedOD.timeOut}</p>
                            </div>
                            <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                              <div className="flex items-center space-x-2 mb-2">
                                <Clock className="w-4 h-4 text-gray-600" />
                                <p className="text-xs text-gray-600 font-medium">Time In</p>
                              </div>
                              <p className="font-bold text-lg text-gray-900">{selectedOD.timeIn || "Not specified"}</p>
                            </div>
                          </>
                        )}
                      </div>
                      
                      {/* Purpose and Place */}
                      <div className="space-y-3">
                        <div className="p-5 bg-purple-50 rounded-xl border border-purple-200">
                          <div className="flex items-center space-x-2 mb-2">
                            <Info className="w-5 h-5 text-purple-600" />
                            <p className="text-sm text-purple-800 font-semibold">Purpose</p>
                          </div>
                          <p className="text-gray-700 leading-relaxed">{selectedOD.purpose}</p>
                        </div>
                        
                        <div className="p-5 bg-green-50 rounded-xl border border-green-200">
                          <div className="flex items-center space-x-2 mb-2">
                            <MapPin className="w-5 h-5 text-green-600" />
                            <p className="text-sm text-green-800 font-semibold">Place/Unit to Visit</p>
                          </div>
                          <p className="text-gray-700 leading-relaxed">{selectedOD.placeUnitVisit}</p>
                        </div>
                      </div>

                      {selectedOD.numberOfDays && (
                        <div className="p-5 bg-indigo-50 rounded-xl border border-indigo-200">
                          <div className="flex items-center space-x-3">
                            <Calendar className="w-5 h-5 text-indigo-600" />
                            <p className="text-sm text-indigo-800 font-semibold">Number of Days</p>
                            <span className="font-bold text-xl text-gray-900">{selectedOD.numberOfDays}</span>
                          </div>
                        </div>
                      )}

                      {/* Approval Progress */}
                      <div className="border-t pt-6">
                        <h4 className="font-bold text-xl mb-5 text-gray-900 flex items-center">
                          <CheckCircle className="w-6 h-6 mr-2 text-blue-600" />
                          Approval Progress
                        </h4>
                        <div className="space-y-5">
                          {isGatepassApplicable(selectedOD) && (
                            <div className="p-5 rounded-xl bg-blue-50 border-2 border-blue-200">
                              <div className="flex items-center justify-between mb-4">
                                <h5 className="font-semibold text-lg flex items-center text-blue-900">
                                  <AlertCircle className="w-5 h-5 mr-2" />
                                  Gate Pass Status
                                </h5>
                                <div className={`px-3 py-1.5 rounded-full text-sm font-medium border ${getStatusColor(getGatepassStatus(selectedOD, currentStatus))}`}>
                                  {getGatepassStatus(selectedOD, currentStatus)}
                                </div>
                              </div>
                              <div className="space-y-3">
                                {Object.keys(currentStatus).sort((a, b) => parseInt(a.replace("level", "")) - parseInt(b.replace("level", ""))).slice(0, 2).map((level, idx) => {
                                  const hist = [...selectedOD.statusHistory].reverse().find((h) => h.stage === level);
                                  const approverName = approverMap[currentStatus[level]?.approverId?.toString()] || "Unknown";
                                  const status = getEffectiveStatus(level, currentStatus);
                                  return (
                                    <div key={level} className="flex justify-between items-center p-4 rounded-lg bg-white border border-blue-100">
                                      <div className="flex items-center space-x-3">
                                        {status === "Allowed" ? <CheckCircle className="w-5 h-5 text-green-600" /> :
                                         status === "Denied" ? <XCircle className="w-5 h-5 text-red-600" /> :
                                         <Clock3 className="w-5 h-5 text-yellow-600" />}
                                        <span className="text-sm font-semibold text-gray-900">
                                          {approverName} (Level {idx + 1})
                                        </span>
                                      </div>
                                      <div className="flex items-center space-x-3">
                                        <div className={`px-2.5 py-1 rounded-full text-xs font-medium border ${getStatusColor(status)}`}>
                                          {status}
                                        </div>
                                        {hist?.reason && (hist.status === "Denied" || hist.status === "Rejected") && (
                                          <span className="text-xs text-red-600 italic max-w-xs truncate" title={hist.reason}>
                                            {hist.reason}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                                {Object.keys(currentStatus).sort((a, b) => parseInt(a.replace("level", "")) - parseInt(b.replace("level", ""))).slice(0, 2).length === 0 && (
                                  <p className="text-sm text-gray-500 italic py-2">Gate pass approvals pending</p>
                                )}
                              </div>
                            </div>
                          )}
                          
                          <div className="p-5 rounded-xl bg-green-50 border-2 border-green-200">
                            <h5 className="font-semibold text-lg mb-4 flex items-center text-green-900">
                              <CheckCircle className="w-5 h-5 mr-2" />
                              OD Approvals
                            </h5>
                            <div className="space-y-3">
                              {getODLevels(selectedOD, currentStatus).map((level, idx) => {
                                const hist = [...selectedOD.statusHistory].reverse().find((h) => h.stage === level);
                                const approverName = approverMap[currentStatus[level]?.approverId?.toString()] || "Unknown";
                                const status = getEffectiveStatus(level, currentStatus);
                                return (
                                  <div key={level} className="flex justify-between items-center p-4 rounded-lg bg-white border border-green-100">
                                    <div className="flex items-center space-x-3">
                                      {status === "Approved" || status === "Acknowledged" ? <CheckCircle className="w-5 h-5 text-green-600" /> :
                                       status === "Rejected" ? <XCircle className="w-5 h-5 text-red-600" /> :
                                       <Clock3 className="w-5 h-5 text-yellow-600" />}
                                      <span className="text-sm font-semibold text-gray-900">
                                        {approverName} (Level {idx + 1})
                                      </span>
                                    </div>
                                    <div className="flex items-center space-x-3">
                                      <div className={`px-2.5 py-1 rounded-full text-xs font-medium border ${getStatusColor(status)}`}>
                                        {status}
                                      </div>
                                      {hist?.reason && (hist.status === "Rejected" || hist.status === "Denied") && (
                                        <span className="text-xs text-red-600 italic max-w-xs truncate" title={hist.reason}>
                                          {hist.reason}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                              {getODLevels(selectedOD, currentStatus).length === 0 && (
                                <p className="text-sm text-gray-500 italic py-2">OD approvals pending</p>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                {(() => {
  const buttonInfo = getCancelButtonInfo(selectedOD);
  const canCancel = canCancelOD(selectedOD);
  
  if (canCancel || buttonInfo.disabled) {
    return (
      <Button 
        variant={buttonInfo.disabled ? "outline" : "destructive"}
        className={`w-full py-6 text-base ${
          buttonInfo.disabled 
            ? "cursor-not-allowed opacity-60 bg-gray-100 text-gray-500" 
            : ""
        }`}
        disabled={buttonInfo.disabled}
        onClick={() => {
          if (!buttonInfo.disabled) {
            setShowCancelDialog(selectedOD);
            setSelectedOD(null);
          }
        }}
      >
        <XCircle className="w-5 h-5 mr-2" />
        {buttonInfo.text === 'Cancel' ? 'Cancel This Request' : buttonInfo.text}
      </Button>
    );
  }
  return null;
})()}
                    </div>
                  );
                })()}
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* Cancel Confirmation Dialog */}
        <Dialog open={!!showCancelDialog} onOpenChange={() => {
          setShowCancelDialog(null);
          setCancelReason("");
          setError(null);
        }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center text-red-600 text-xl">
                <AlertCircle className="w-6 h-6 mr-2" />
                Cancel OD Request
              </DialogTitle>
              <DialogDescription className="text-gray-600">
                Please provide a reason for cancelling this OD request. All approvers will be notified.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-5">
              {showCancelDialog && (
                <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                  <p className="text-sm text-gray-600 mb-2">OD Request Details:</p>
                  <p className="font-semibold text-gray-900 text-lg">{showCancelDialog.name} ({showCancelDialog.employeeId})</p>
                  <p className="text-sm text-gray-600 mt-1">Date: {formatDate(showCancelDialog.dateOut)}</p>
                  <p className="text-sm text-gray-600 capitalize">Type: {showCancelDialog.odType}</p>
                </div>
              )}
              
              <div>
                <Label htmlFor="cancelReason" className="text-red-700 font-semibold text-sm">
                  Cancellation Reason *
                </Label>
                <Textarea
                  id="cancelReason"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Please explain why you need to cancel this request..."
                  rows={4}
                  className="mt-2"
                />
              </div>

              {error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-xl">
                  <p className="text-sm text-red-600 font-medium">{error}</p>
                </div>
              )}

              <div className="flex justify-end space-x-3 pt-2">
                <Button 
                  variant="outline" 
                  onClick={() => {
                    setShowCancelDialog(null);
                    setCancelReason("");
                    setError(null);
                  }}
                  className="px-6"
                >
                  No, Keep Request
                </Button>
                <Button 
                  variant="destructive"
                  onClick={() => handleCancel(showCancelDialog._id)}
                  disabled={!cancelReason.trim()}
                  className="px-6"
                >
                  <XCircle className="w-4 h-4 mr-2" />
                  Yes, Cancel Request
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Status History Modal */}
        <Dialog open={!!showStatusHistory} onOpenChange={() => setShowStatusHistory(null)}>
          <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
            <DialogHeader className="border-b pb-4">
              <DialogTitle className="flex items-center text-purple-900 text-2xl">
                <History className="w-6 h-6 mr-2" />
                Status History
              </DialogTitle>
              <DialogDescription className="text-gray-600">
                Track the complete approval journey of this OD request
              </DialogDescription>
            </DialogHeader>
            {showStatusHistory && (
              <div className="space-y-4">
                {showStatusHistory.statusHistory?.length === 0 ? (
                  <p className="text-center text-gray-500 py-12">No history available</p>
                ) : (
                  showStatusHistory.statusHistory?.map((history, index) => {
                    const isLatest = index === showStatusHistory.statusHistory.length - 1;
                    return (
                      <div 
                        key={index} 
                        className={`relative flex items-start space-x-4 p-5 rounded-xl border-2 transition-all ${
                          isLatest ? 'bg-blue-50 border-blue-300 shadow-md' : 'bg-gray-50 border-gray-200'
                        }`}
                      >
                        {/* Timeline connector */}
                        {index < showStatusHistory.statusHistory.length - 1 && (
                          <div className="absolute left-[26px] top-[60px] w-0.5 h-[calc(100%+16px)] bg-gray-300"></div>
                        )}
                        
                        <div className="flex-shrink-0 mt-1 z-10">
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                            history.status === "Approved" || history.status === "Allowed" || history.status === "Acknowledged" 
                              ? "bg-green-100 border-2 border-green-500" :
                            history.status === "Rejected" || history.status === "Denied" 
                              ? "bg-red-100 border-2 border-red-500" :
                            history.status === "Cancelled"
                              ? "bg-orange-100 border-2 border-orange-500" :
                              "bg-yellow-100 border-2 border-yellow-500"
                          }`}>
                            {history.status === "Approved" || history.status === "Allowed" || history.status === "Acknowledged" ? (
                              <CheckCircle className="w-6 h-6 text-green-600" />
                            ) : history.status === "Rejected" || history.status === "Denied" ? (
                              <XCircle className="w-6 h-6 text-red-600" />
                            ) : history.status === "Cancelled" ? (
                              <Ban className="w-6 h-6 text-orange-600" />
                            ) : (
                              <Clock3 className="w-6 h-6 text-yellow-600" />
                            )}
                          </div>
                        </div>
                        
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between mb-3">
                            <div>
                              <p className="font-bold text-lg text-gray-900">
                                {approverMap[history.changedBy?.toString()] || "System"}
                              </p>
                              <p className="text-xs text-gray-500 font-medium mt-0.5">
                                {getApproverLevelName(history.stage)}
                              </p>
                            </div>
                            <div className={`px-3 py-1.5 rounded-full text-sm font-medium border ${getStatusColor(history.status)}`}>
                              {history.status}
                            </div>
                          </div>
                          
                          {history.reason && (
                            <div className={`p-3 rounded-lg mt-3 text-sm ${
                              history.status === "Rejected" || history.status === "Denied" || history.status === "Cancelled"
                                ? "bg-red-50 border border-red-200 text-red-700"
                                : "bg-gray-100 text-gray-700"
                            }`}>
                              <p className="font-semibold text-xs mb-1">Reason:</p>
                              <p className="leading-relaxed">{history.reason}</p>
                            </div>
                          )}
                          
                          <p className="text-xs text-gray-500 mt-3 flex items-center">
                            <Clock className="w-3.5 h-3.5 mr-1.5" />
                            {new Date(history.changedAt).toLocaleString('en-IN', {
                              dateStyle: 'medium',
                              timeStyle: 'short'
                            })}
                          </p>
                          
                          {isLatest && (
                            <span className="inline-block mt-3 px-3 py-1 bg-blue-600 text-white text-xs font-semibold rounded-full">
                              Latest Update
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </ContentLayout>
  );
}

export default ODList;
