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
  const [employees, setEmployees] = useState([]);
  const [filters, setFilters] = useState(initialFilters);
  const [tempFilters, setTempFilters] = useState(initialFilters);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedOD, setSelectedOD] = useState(null);
  const [selectedPunchOD, setSelectedPunchOD] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [viewType, setViewType] = useState("pending");
  const [selectedMonth, setSelectedMonth] = useState("all");
  const [showApprovalModal, setShowApprovalModal] = useState(null);
  const [approvalReason, setApprovalReason] = useState("");
  const [showStatusHistory, setShowStatusHistory] = useState(null);

  // Generate list of months for filtering
  const months = useMemo(() => {
    const monthsList = [{ value: "all", label: "All Months" }];
    const today = new Date();
    for (let i = 0; i < 6; i++) {
      const date = new Date(today.getFullYear(), today.getMonth() - i, 1);
      monthsList.push({
        value: `${date.getFullYear()}-${date.getMonth() + 1}`,
        label: date.toLocaleString("default", { month: "long", year: "numeric" }),
      });
    }
    return monthsList;
  }, []);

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

  // Check if further approvers should be N/A
  const shouldBeNA = (od, currentLevel) => {
    const levels = ["level1", "level2", "level3"];
    const currentIndex = levels.indexOf(currentLevel);
    
    // Check if any previous level was rejected
    for (let i = 0; i < currentIndex; i++) {
      const levelStatus = od.status[levels[i]]?.status;
      if (levelStatus === "Rejected" || levelStatus === "Denied") {
        return true;
      }
    }
    
    // Check initial status for hour-based ODs
    if (od.odType === "hour" && od.initialStatus === "Denied") {
      return true;
    }
    
    return false;
  };

  // Get effective status for display
  const getEffectiveStatus = (od, level) => {
    if (shouldBeNA(od, level)) {
      return "N/A";
    }
    
    if (level === "initial") {
      return od.odType === "hour" ? (od.initialStatus || "Pending") : "N/A";
    }
    
    return od.status[level]?.status || "Pending";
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
          viewType,
          selectedMonth: viewType === "past" ? selectedMonth : undefined,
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

        // Employee should only see their own records
        if (user?.loginType === "Employee") {
          normalizedFilters.employeeId = user?.employeeId || "";
        }

        console.log("Fetching with filters:", normalizedFilters);
        const res = await api.get("/od", { params: normalizedFilters });
        console.log("API Response:", res.data);
        
        let updatedRecords = res.data.odRecords || [];
        
        // Frontend fallback for month filtering
        if (viewType === "past" && selectedMonth !== "all") {
          const [year, month] = selectedMonth.split("-").map(Number);
          updatedRecords = updatedRecords.filter((od) => {
            const dateOut = new Date(od.dateOut);
            return (
              dateOut.getFullYear() === year && dateOut.getMonth() + 1 === month
            );
          });
        }

        setOdRecords(updatedRecords);
        setTotal(res.data.total || updatedRecords.length);
        
        if (updatedRecords.length === 0) {
          setError("No OD records found for the selected filters.");
        }
      } catch (err) {
        console.error("Error fetching OD list:", err);
        setError(
          err.response?.data?.message ||
            err.message ||
            "Failed to fetch OD records. Please try again."
        );
      } finally {
        setLoading(false);
      }
    },
    [currentPage, itemsPerPage, user, viewType, selectedMonth]
  );

  const fetchDepartments = useCallback(async () => {
    try {
      const res = await api.get("/departments");
      setDepartments(res.data);
    } catch (err) {
      console.error("Error fetching departments:", err);
      setError("Failed to load departments");
    }
  }, []);

  const fetchEmployees = useCallback(async () => {
    try {
      const res = await api.get("/employees");
      setEmployees(res.data);
    } catch (err) {
      console.error("Error fetching employees:", err);
      setError("Failed to load employees");
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    
    if (user?.loginType === "Employee") {
      // For employees, only fetch their own records
      fetchODs(initialFilters);
    } else {
      // For other roles, fetch departments and employees as well
      fetchDepartments();
      fetchEmployees();
      fetchODs(initialFilters);
    }
  }, [user, fetchODs, initialFilters]);

  useEffect(() => {
    fetchODs(filters);
  }, [currentPage, itemsPerPage, fetchODs, viewType, selectedMonth]);

  const handleChange = (name, value) => {
    setTempFilters((prev) => {
      const newFilters = { ...prev, [name]: value };
      if (name === "employeeId" && value === "all") {
        newFilters.name = "";
      } else if (name === "employeeId") {
        const selectedEmployee = employees.find(emp => emp.employeeId === value);
        newFilters.name = selectedEmployee?.name || "";
      }
      return newFilters;
    });
  };

  const handleFilter = () => {
    setFilters(tempFilters);
    setCurrentPage(1);
    fetchODs(tempFilters);
  };

  const handleApproval = async (id, status, stage, reason = "") => {
    try {
      const odData = { status, reason: reason.trim() || "No reason provided" };
      await api.put(`/od/${id}/approve`, odData);

      // Refresh the data
      fetchODs(filters);
      setShowApprovalModal(null);
      setApprovalReason("");
    } catch (err) {
      console.error("Approval error:", err);
      setError(`Failed to update OD status: ${err.response?.data?.message || err.message}`);
    }
  };

  return (
    <ContentLayout title={user?.loginType === "Employee" ? "My OD Requests" : "OD Management"}>
      <div className="space-y-2">
        
        {/* Header Section with User Info (for employees) */}
        {user?.loginType === "Employee" && (
          <Card className=" border-0 bg-gradient-primary">
            <CardContent className="p-2">
              <div className="flex items-center space-x-4 text-primary-foreground">
                <div className="flex-shrink-0">
                  <div className="w-12 h-12 bg-white/20 rounded-full flex items-center justify-center">
                    <User className="w-6 h-6" />
                  </div>
                </div>
                <div>
                  <h2 className="text-xl font-semibold">{user.name}</h2>
                  <p className="text-primary-foreground/80">
                    Employee ID: {user.employeeId} • Department: {user.department?.name || "N/A"}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Filter Section */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Filter className="w-5 h-5" />
              Filters & View Options
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            
            {/* View Type Selection */}
            <div className="flex gap-2 mb-4">
              <Button
                onClick={() => {
                  setViewType("pending");
                  setSelectedMonth("all");
                  setCurrentPage(1);
                }}
                variant={viewType === "pending" ? "default" : "outline"}
              >
                <Clock3 className="w-4 h-4 mr-2" />
                {user?.loginType === "Employee" ? "Pending ODs" : "Pending Approvals"}
              </Button>
              <Button
                onClick={() => {
                  setViewType("past");
                  setSelectedMonth("all");
                  setCurrentPage(1);
                }}
                variant={viewType === "past" ? "default" : "outline"}
              >
                <History className="w-4 h-4 mr-2" />
                {user?.loginType === "Employee" ? "Past ODs" : "Past Approvals"}
              </Button>
              {viewType === "past" && (
                <Select
                  onValueChange={(value) => {
                    setSelectedMonth(value);
                    setCurrentPage(1);
                  }}
                  value={selectedMonth}
                >
                  <SelectTrigger className="w-[200px]">
                    <SelectValue placeholder="Select Month" />
                  </SelectTrigger>
                  <SelectContent>
                    {months.map((month) => (
                      <SelectItem key={month.value} value={month.value}>
                        {month.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* Filter Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              
              {/* Employee Selection (for non-employees) */}
              {user?.loginType !== "Employee" && (
                <div>
                  <Label htmlFor="employeeId">Employee</Label>
                  <Select
                    onValueChange={(value) => {
                      const selectedEmployee = employees.find(emp => emp.employeeId === value);
                      handleChange("name", selectedEmployee?.name || "");
                      handleChange("employeeId", value);
                    }}
                    value={tempFilters.employeeId || ""}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select Employee" />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      <SelectItem value="all">All Employees</SelectItem>
                      {employees.map((emp) => (
                        <SelectItem key={emp._id} value={emp.employeeId}>
                          {emp.name} ({emp.employeeId})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Department Filter (for non-employees) */}
              {user?.loginType !== "Employee" && (
                <div>
                  <Label htmlFor="departmentId">Department</Label>
                  <Select
                    onValueChange={(value) => handleChange("departmentId", value)}
                    value={tempFilters.departmentId}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="All Departments" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Departments</SelectItem>
                      {departments.map((dep) => (
                        <SelectItem key={dep._id} value={dep._id}>
                          {dep.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* OD Type Filter */}
              <div>
                <Label htmlFor="odType">OD Type</Label>
                <Select
                  onValueChange={(value) => handleChange("odType", value)}
                  value={tempFilters.odType}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="All Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="hour">Hour-based</SelectItem>
                    <SelectItem value="single">Single Day</SelectItem>
                    <SelectItem value="multiple">Multiple Days</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Status Filter */}
              <div>
                <Label htmlFor="status">Status</Label>
                <Select
                  onValueChange={(value) => handleChange("status", value)}
                  value={tempFilters.status}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                    <SelectItem value="Acknowledged">Acknowledged</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Date Range */}
              <div>
                <Label htmlFor="fromDate">From Date</Label>
                <Input
                  id="fromDate"
                  type="date"
                  value={tempFilters.fromDate}
                  onChange={(e) => handleChange("fromDate", e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="toDate">To Date</Label>
                <Input
                  id="toDate"
                  type="date"
                  value={tempFilters.toDate}
                  onChange={(e) => handleChange("toDate", e.target.value)}
                />
              </div>

              {/* Filter Button */}
              <div className="flex items-end">
                <Button onClick={handleFilter} className="w-full">
                  Apply Filters
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Error Message */}
        {error && (
          <Card className="border-destructive/20 bg-destructive/5">
            <CardContent className="p-4">
              <div className="flex items-center space-x-2 text-destructive">
                <AlertCircle className="w-4 h-4" />
                <span>{error}</span>
              </div>
            </CardContent>
          </Card>
        )}

        {/* OD Records Table */}
        <Card className="shadow-card">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border/60">
                    {user?.loginType !== "Employee" && (
                      <TableHead className="font-semibold">Employee</TableHead>
                    )}
                    <TableHead className="font-semibold">
                      <div className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        Dates
                      </div>
                    </TableHead>
                    <TableHead className="font-semibold">
                      <div className="flex items-center gap-1">
                        <FileText className="w-4 h-4" />
                        Purpose & Place
                      </div>
                    </TableHead>
                    <TableHead className="font-semibold">OD Type</TableHead>
                    {/* Gate Pass column only for hour-based ODs */}
                    <TableHead className="font-semibold">Gate Pass</TableHead>
                    <TableHead className="font-semibold">Approver 1</TableHead>
                    <TableHead className="font-semibold">Approver 2</TableHead>
                    <TableHead className="font-semibold">Approver 3</TableHead>
                    <TableHead className="font-semibold">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell
                        colSpan={user?.loginType === "Employee" ? 8 : 9}
                        className="text-center py-8"
                      >
                        <div className="flex items-center justify-center space-x-2">
                          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                          <span>Loading OD records...</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : odRecords.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={user?.loginType === "Employee" ? 8 : 9}
                        className="text-center py-8 text-muted-foreground"
                      >
                        No OD records found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    <AnimatePresence>
                      {odRecords.map((od, index) => (
                        <motion.tr
                          key={od._id}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -20 }}
                          transition={{ duration: 0.3, delay: index * 0.1 }}
                          className="hover:bg-muted/50 transition-colors"
                        >
                          {user?.loginType !== "Employee" && (
                            <TableCell>
                              <div className="flex items-center space-x-2">
                                <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                                  <User className="w-4 h-4 text-primary" />
                                </div>
                                <div>
                                  <div className="font-medium">{od.name}</div>
                                  <div className="text-xs text-muted-foreground">{od.employeeId}</div>
                                </div>
                              </div>
                            </TableCell>
                          )}
                          
                          <TableCell>
                            <div className="space-y-1">
                              <div className="flex items-center gap-1 text-sm">
                                <Calendar className="w-3 h-3" />
                                <span className="font-medium">Out:</span> {formatDate(od.dateOut)}
                              </div>
                              <div className="flex items-center gap-1 text-sm text-muted-foreground">
                                <Calendar className="w-3 h-3" />
                                <span className="font-medium">In:</span> {formatDate(od.dateIn)}
                              </div>
                              {od.timeOut && (
                                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                  <Clock className="w-3 h-3" />
                                  {od.timeOut} {od.timeIn && `- ${od.timeIn}`}
                                </div>
                              )}
                            </div>
                          </TableCell>

                          <TableCell>
                            <div className="space-y-1">
                              <div className="font-medium text-sm line-clamp-2">{od.purpose}</div>
                              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                <MapPin className="w-3 h-3" />
                                {od.placeUnitVisit}
                              </div>
                            </div>
                          </TableCell>

                          <TableCell>
                            <span className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium border bg-muted/50 text-muted-foreground border-border capitalize">
                              {od.odType}
                              {od.subtype && ` (${od.subtype})`}
                            </span>
                            {od.numberOfDays && (
                              <div className="text-xs text-muted-foreground mt-1">
                                {od.numberOfDays} day{od.numberOfDays !== 1 ? 's' : ''}
                              </div>
                            )}
                          </TableCell>

                          {/* Gate Pass Status */}
                          <TableCell>
                            <StatusBadge status={getEffectiveStatus(od, "initial")}>
                              {getEffectiveStatus(od, "initial")}
                            </StatusBadge>
                          </TableCell>

                          {/* Approver Levels */}
                          {["level1", "level2", "level3"].map((level) => (
                            <TableCell key={level}>
                              <StatusBadge status={getEffectiveStatus(od, level)}>
                                {getEffectiveStatus(od, level)}
                              </StatusBadge>
                            </TableCell>
                          ))}

                          <TableCell>
                            <div className="flex items-center space-x-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setSelectedOD(od)}
                              >
                                <Eye className="w-3 h-3 mr-1" />
                                View
                              </Button>
                              
                              {od.statusHistory && od.statusHistory.length > 0 && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setShowStatusHistory(od)}
                                >
                                  <History className="w-3 h-3 mr-1" />
                                  History
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </motion.tr>
                      ))}
                    </AnimatePresence>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* Pagination */}
        {total > itemsPerPage && (
          <div className="flex justify-center">
            <Pagination
              currentPage={currentPage}
              totalPages={Math.ceil(total / itemsPerPage)}
              onPageChange={setCurrentPage}
            />
          </div>
        )}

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
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-sm font-medium text-muted-foreground">Employee</Label>
                    <p className="font-medium">{selectedOD.name} ({selectedOD.employeeId})</p>
                  </div>
                  <div>
                    <Label className="text-sm font-medium text-muted-foreground">OD Type</Label>
                    <p className="font-medium capitalize">
                      {selectedOD.odType}
                      {selectedOD.subtype && ` (${selectedOD.subtype})`}
                    </p>
                  </div>
                  <div>
                    <Label className="text-sm font-medium text-muted-foreground">Date Out</Label>
                    <p className="font-medium">{formatDate(selectedOD.dateOut)}</p>
                  </div>
                  <div>
                    <Label className="text-sm font-medium text-muted-foreground">Date In</Label>
                    <p className="font-medium">{formatDate(selectedOD.dateIn)}</p>
                  </div>
                  {selectedOD.timeOut && (
                    <>
                      <div>
                        <Label className="text-sm font-medium text-muted-foreground">Time Out</Label>
                        <p className="font-medium">{selectedOD.timeOut}</p>
                      </div>
                      <div>
                        <Label className="text-sm font-medium text-muted-foreground">Time In</Label>
                        <p className="font-medium">{selectedOD.timeIn || "Not specified"}</p>
                      </div>
                    </>
                  )}
                </div>
                
                <div>
                  <Label className="text-sm font-medium text-muted-foreground">Purpose</Label>
                  <p className="font-medium">{selectedOD.purpose}</p>
                </div>
                
                <div>
                  <Label className="text-sm font-medium text-muted-foreground">Place/Unit to Visit</Label>
                  <p className="font-medium">{selectedOD.placeUnitVisit}</p>
                </div>

                {selectedOD.numberOfDays && (
                  <div>
                    <Label className="text-sm font-medium text-muted-foreground">Number of Days</Label>
                    <p className="font-medium">{selectedOD.numberOfDays}</p>
                  </div>
                )}

                <div className="border-t pt-4">
                  <h4 className="font-semibold mb-3">Approval Status</h4>
                  <div className="space-y-2">
                    {selectedOD.odType === "hour" && (
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-medium">Gate Pass:</span>
                        <StatusBadge status={selectedOD.initialStatus || "Pending"}>
                          {selectedOD.initialStatus || "Pending"}
                        </StatusBadge>
                      </div>
                    )}
                    
                    {["level1", "level2", "level3"].map((level) => (
                      <div key={level} className="flex justify-between items-center">
                        <span className="text-sm font-medium">{getApproverLevelName(level)}:</span>
                        <StatusBadge status={getEffectiveStatus(selectedOD, level)}>
                          {getEffectiveStatus(selectedOD, level)}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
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
              <div className="space-y-3">
                {showStatusHistory.statusHistory?.map((history, index) => (
                  <div key={index} className="flex items-start space-x-3 p-3 rounded-lg bg-muted/30">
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
                          {getApproverLevelName(history.stage)}
                        </span>
                        <StatusBadge status={history.status} className="text-xs">
                          {history.status}
                        </StatusBadge>
                      </div>
                      {history.reason && (
                        <p className="text-xs text-muted-foreground mb-1">{history.reason}</p>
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