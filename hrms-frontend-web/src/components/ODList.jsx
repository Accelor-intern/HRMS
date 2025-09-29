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
  FileText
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
  const [selectedPunchOD, setSelectedPunchOD] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [showApprovalModal, setShowApprovalModal] = useState(null);
  const [approvalReason, setApprovalReason] = useState("");
  const [showStatusHistory, setShowStatusHistory] = useState(null);
  const [approverMap, setApproverMap] = useState({});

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
  const getStatusStyling = (status) => {
    switch (status) {
      case "Approved":
      case "Allowed":
      case "Acknowledged":
        return "bg-success/10 text-success border-success/20";
      case "Rejected":
      case "Denied":
        return "bg-destructive/10 text-destructive border-destructive/20";
      case "Pending":
        return "bg-warning/10 text-warning border-warning/20";
      case "N/A":
        return "bg-muted/50 text-muted-foreground border-border";
      default:
        return "bg-muted/50 text-muted-foreground border-border";
    }
  };

  // Custom Badge component
  const StatusBadge = ({ children, status, className = "" }) => (
    <span className={`inline-flex items-center px-2 py-1 rounded-md text-xs font-medium border ${getStatusStyling(status)} ${className}`}>
      {children}
    </span>
  );

  // Get approver level name
  const getApproverLevelName = (level) => {
    switch (level) {
      case "level1":
        return "Approver 1";
      case "level2":
        return "Approver 2";
      case "level3":
        return "Approver 3";
      case "initial":
        return "Gate Pass";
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

  // Sort levels numerically (level1, level2, ...)
  const levels = Object.keys(currentStatus).sort(
    (a, b) => parseInt(a.replace("level", "")) - parseInt(b.replace("level", ""))
  );

  // Gatepass is only for first 2 levels
  const gatepassLevels = levels.slice(0, 2);

  if (gatepassLevels.length === 0) return "Pending";

  const statuses = gatepassLevels.map(l => currentStatus[l]?.status || "Pending");

  // ✅ Only if both are explicitly Allowed
  if (statuses.length === 2 && statuses.every(s => s === "Allowed")) {
    return "Allowed";
  }

  // ❌ If any is Denied/Rejected
  if (statuses.some(s => s === "Denied" || s === "Rejected")) {
    return "Denied";
  }

  // Else still Pending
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
  const levels = Object.keys(currentStatus);
  if (levels.length === 0) return od.initialStatus || "Pending";
  if (levels.some(l => currentStatus[l]?.status === "Rejected" || currentStatus[l]?.status === "Denied")) return "Rejected";
  if (levels.every(l => currentStatus[l]?.status === "Approved" || currentStatus[l]?.status === "Allowed" || currentStatus[l]?.status === "Acknowledged")) return "Approved";
  return "Pending";
};

  // Check if can cancel
  const canCancelOD = (od) => {
    if (!od?.employee?._id || user?.loginType !== "Employee" || od.employee._id.toString() !== user._id.toString()) return false;
    const currentStatus = getCurrentStatus(od);
    const allLevels = Object.keys(currentStatus);
    return !allLevels.some((level) => ["Allowed", "Approved", "Acknowledged"].includes(currentStatus[level]?.status));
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

        // Employee should only see their own records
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
     if (!window.confirm("Are you sure you want to cancel this OD request?")) return;
     try {
       await api.delete(`/od/${id}`);
       fetchODs(filters);
       setSelectedOD(null);
     } catch (err) {
       console.error("Cancel error:", err);
       setError(`Failed to cancel OD: ${err.response?.data?.message || err.message}`);
     }
   };


  return (
    <ContentLayout title="OD Requests" breadcrumbs={[{ name: "OD List" }]}>
      <div className="space-y-4"> {/* Reduced from space-y-6 */}
        {/* Filters Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Filter className="w-5 h-5" />
              <span>Filters</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {user?.loginType !== "Employee" && (
                <div>
                  <Label htmlFor="employeeId">Employee ID</Label>
                  <Input
                    id="employeeId"
                    value={tempFilters.employeeId}
                    onChange={(e) => setTempFilters({ ...tempFilters, employeeId: e.target.value })}
                    placeholder="Enter Employee ID"
                  />
                </div>
              )}
              {user?.loginType === "Admin" && (
                <div>
                  <Label htmlFor="department">Department</Label>
                  <Select
                    value={tempFilters.departmentId}
                    onValueChange={(v) => setTempFilters({ ...tempFilters, departmentId: v })}
                  >
                    <SelectTrigger>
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
                <Label htmlFor="status">Status</Label>
                <Select
                  value={tempFilters.status}
                  onValueChange={(v) => setTempFilters({ ...tempFilters, status: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Allowed">Allowed</SelectItem>
                    <SelectItem value="Denied">Denied</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                    {/* Dynamic from data */}
                    {[...new Set(odRecords.flatMap(od => Object.values(od.status || {}).map(s => s.status)))].map(stat => (
                      <SelectItem key={stat} value={stat}>{stat}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="odType">OD Type</Label>
                <Select
                  value={tempFilters.odType}
                  onValueChange={(v) => setTempFilters({ ...tempFilters, odType: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select OD Type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    {/* <SelectItem value="hour">Hour</SelectItem>
                    <SelectItem value="single">Single Day</SelectItem>
                    <SelectItem value="multiple">Multiple Days</SelectItem> */}
                    {/* Dynamic from data */}
                    {[...new Set(odRecords.map(od => od.odType))].map(type => (
                      <SelectItem key={type} value={type}>{type}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="fromDate">From Date</Label>
                <Input
                  id="fromDate"
                  type="date"
                  value={tempFilters.fromDate}
                  onChange={(e) => setTempFilters({ ...tempFilters, fromDate: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="toDate">To Date</Label>
                <Input
                  id="toDate"
                  type="date"
                  value={tempFilters.toDate}
                  onChange={(e) => setTempFilters({ ...tempFilters, toDate: e.target.value })}
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end space-x-2">
              <Button variant="outline" onClick={() => setTempFilters(initialFilters)}>
                Reset
              </Button>
              <Button onClick={() => { setFilters(tempFilters); fetchODs(tempFilters); }}>
                Apply Filters
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* OD Records Table */}
        <Card>
          <CardHeader>
            <CardTitle>OD Records</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p>Loading...</p>
            ) : error ? (
              <p className="text-destructive">{error}</p>
            ) : odRecords.length === 0 ? (
              <p>No OD records found.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee ID</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>OD Type</TableHead>
                    <TableHead>Date Out</TableHead>
                  
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {odRecords.map((od) => (
                    <TableRow key={od._id}>
                      <TableCell>{od.employeeId}</TableCell>
                      <TableCell>{od.name}</TableCell>
                      <TableCell className="capitalize">{od.odType} {od.subtype && `(${od.subtype})`}</TableCell>
                      <TableCell>{formatDate(od.dateOut)}</TableCell>
                   
                      <TableCell>
                        <Button variant="ghost" size="sm" onClick={() => setSelectedOD(od)}>
                          <Eye className="w-4 h-4 mr-1" /> View
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setShowStatusHistory(od)}>
                          <History className="w-4 h-4 mr-1" /> History
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Pagination */}
        <div className="flex justify-end">
          <Pagination
            currentPage={currentPage}
            totalPages={Math.ceil(total / itemsPerPage)}
            onPageChange={setCurrentPage}
          />
        </div>

     {/* OD Details Modal */}
<Dialog open={!!selectedOD} onOpenChange={() => setSelectedOD(null)}>
  <DialogContent className="max-w-2xl">
    <DialogHeader>
      <DialogTitle>OD Request Details</DialogTitle>
      <DialogDescription>
        Complete information about the OD request
      </DialogDescription>
    </DialogHeader>
    {selectedOD && (
      <>
        {(() => {
          const currentStatus = getCurrentStatus(selectedOD);
          return (
            <div className="space-y-4"> {/* Reduced spacing */}
              <div className="grid grid-cols-2 gap-4 border-b pb-2"> {/* Reduced gap and pb */}
                <div className="flex items-center space-x-2">
                  <User className="w-4 h-4 text-primary" />
                  <div>
                    <Label className="text-sm text-muted-foreground">Employee</Label>
                    <p className="font-bold text-lg">{selectedOD.name} ({selectedOD.employeeId})</p>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <FileText className="w-4 h-4 text-primary" />
                  <div>
                    <Label className="text-sm text-muted-foreground">OD Type</Label>
                    <p className="font-bold text-lg capitalize">
                      {selectedOD.odType}
                      {selectedOD.subtype && ` (${selectedOD.subtype})`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <Calendar className="w-4 h-4 text-primary" />
                  <div>
                    <Label className="text-sm text-muted-foreground">Date Out</Label>
                    <p className="font-bold text-lg">{formatDate(selectedOD.dateOut)}</p>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <Calendar className="w-4 h-4 text-primary" />
                  <div>
                    <Label className="text-sm text-muted-foreground">Date In</Label>
                    <p className="font-bold text-lg">{formatDate(selectedOD.dateIn)}</p>
                  </div>
                </div>
                {selectedOD.timeOut && (
                  <>
                    <div className="flex items-center space-x-2">
                      <Clock className="w-4 h-4 text-primary" />
                      <div>
                        <Label className="text-sm text-muted-foreground">Time Out</Label>
                        <p className="font-bold text-lg">{selectedOD.timeOut}</p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Clock className="w-4 h-4 text-primary" />
                      <div>
                        <Label className="text-sm text-muted-foreground">Time In</Label>
                        <p className="font-bold text-lg">{selectedOD.timeIn || "Not specified"}</p>
                      </div>
                    </div>
                  </>
                )}
              </div>
              
              <div className="flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 text-primary mt-1" />
                <div>
                  <Label className="text-sm text-muted-foreground">Purpose</Label>
                  <p className="font-medium">{selectedOD.purpose}</p>
                </div>
              </div>
              
              <div className="flex items-start space-x-2">
                <MapPin className="w-4 h-4 text-primary mt-1" />
                <div>
                  <Label className="text-sm text-muted-foreground">Place/Unit to Visit</Label>
                  <p className="font-medium">{selectedOD.placeUnitVisit}</p>
                </div>
              </div>

              {selectedOD.numberOfDays && (
                <div className="flex items-center space-x-2">
                  <Calendar className="w-4 h-4 text-primary" />
                  <div>
                    <Label className="text-sm text-muted-foreground">Number of Days</Label>
                    <p className="font-medium">{selectedOD.numberOfDays}</p>
                  </div>
                </div>
              )}

              <div className="border-t pt-2"> {/* Reduced pt */}
                <h4 className="font-semibold text-lg mb-2 text-primary">Approval Progress</h4> {/* Reduced mb */}
                <div className="space-y-4"> {/* Reduced from space-y-6 */}
                  {isGatepassApplicable(selectedOD) && (
                    <div className="p-3 rounded-lg bg-info/10 border border-info/20"> {/* Reduced p-4 to p-3 */}
                      <h5 className="font-medium mb-1 flex items-center"> {/* Reduced mb */}
                        <AlertCircle className="w-4 h-4 mr-2 text-info" />
                        Gate Pass (Overall: <StatusBadge status={getGatepassStatus(selectedOD, currentStatus)} className="ml-2">{getGatepassStatus(selectedOD, currentStatus)}</StatusBadge>)
                      </h5>
                      <div className="space-y-2"> {/* Reduced from space-y-3 */}
                        {Object.keys(currentStatus).sort((a, b) => parseInt(a.replace("level", "")) - parseInt(b.replace("level", ""))).slice(0, 2).map((level) => {
                          const hist = [...selectedOD.statusHistory].reverse().find((h) => h.stage === level);
                          const approverName = approverMap[currentStatus[level]?.approverId?.toString()] || "Unknown";
                          return (
                            <div key={level} className="flex justify-between items-center p-1 rounded bg-background/50"> {/* Reduced p-2 to p-1 */}
                              <span className="text-sm font-medium">
                                {approverName} ({getApproverLevelName(level)}):
                              </span>
                              <div className="flex items-center space-x-2">
                                <StatusBadge status={getEffectiveStatus(level, currentStatus)}>
                                  {getEffectiveStatus(level, currentStatus)}
                                </StatusBadge>
                                {hist?.reason && (hist.status === "Denied" || hist.status === "Rejected") && (
                                  <span className="text-xs text-destructive italic">Reason: {hist.reason}</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {Object.keys(currentStatus).sort((a, b) => parseInt(a.replace("level", "")) - parseInt(b.replace("level", ""))).slice(0, 2).length === 0 && <p className="text-sm text-muted-foreground italic">Gate pass approvals</p>}
                      </div>
                    </div>
                  )}
                  <div className="p-3 rounded-lg bg-success/10 border border-success/20"> {/* Reduced p-4 to p-3 */}
                    <h5 className="font-medium mb-1 flex items-center"> {/* Reduced mb */}
                      <CheckCircle className="w-4 h-4 mr-2 text-success" />
                      OD Approvals
                    </h5>
                    <div className="space-y-2"> {/* Reduced from space-y-3 */}
                      {getODLevels(selectedOD, currentStatus).map((level, idx) => {
                        const hist = [...selectedOD.statusHistory].reverse().find((h) => h.stage === level);
                        const approverName = approverMap[currentStatus[level]?.approverId?.toString()] || "Unknown";
                        return (
                          <div key={level} className="flex justify-between items-center p-1 rounded bg-background/50"> {/* Reduced p-2 to p-1 */}
                            <span className="text-sm font-medium">
                              {approverName} (Level {idx + 1}):
                            </span>
                            <div className="flex items-center space-x-2">
                              <StatusBadge status={getEffectiveStatus(level, currentStatus)}>
                                {getEffectiveStatus(level, currentStatus)}
                              </StatusBadge>
                              {hist?.reason && (hist.status === "Rejected" || hist.status === "Denied") && (
                                <span className="text-xs text-destructive italic">Reason: {hist.reason}</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {getODLevels(selectedOD, currentStatus).length === 0 && <p className="text-sm text-muted-foreground italic">OD approvals</p>}
                    </div>
                  </div>
                </div>
              </div>

              {/* Cancel Button if eligible */}
              {canCancelOD(selectedOD) && (
                <Button variant="destructive" onClick={() => handleCancel(selectedOD._id)}>
                  Cancel Request
                </Button>
              )}
            </div>
          );
        })()}
      </>
    )}
  </DialogContent>
</Dialog>

        {/* Status History Modal */}
        <Dialog open={!!showStatusHistory} onOpenChange={() => setShowStatusHistory(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Status History</DialogTitle>
              <DialogDescription>
                Track the approval journey of this OD request
              </DialogDescription>
            </DialogHeader>
            {showStatusHistory && (
              <div className="space-y-2"> {/* Reduced spacing */}
                {showStatusHistory.statusHistory?.map((history, index) => (
                  <div key={index} className="flex items-start space-x-3 p-2 rounded-lg bg-muted/30"> {/* Reduced p-3 to p-2 */}
                    <div className="flex-shrink-0 mt-1">
                      {history.status === "Approved" || history.status === "Allowed" ? (
                        <CheckCircle className="w-4 h-4 text-success" />
                      ) : history.status === "Rejected" || history.status === "Denied" ? (
                        <XCircle className="w-4 h-4 text-destructive" />
                      ) : (
                        <Clock3 className="w-4 h-4 text-warning" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-medium">
                          {approverMap[history.changedBy?.toString()] || "Unknown"} ({getApproverLevelName(history.stage)})
                        </span>
                        <StatusBadge status={history.status} className="text-xs">
                          {history.status}
                        </StatusBadge>
                      </div>
                      {history.reason && (
                        <p className="text-xs text-destructive mb-1">Reason: {history.reason}</p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {new Date(history.changedAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </ContentLayout>
  );
}

export default ODList;