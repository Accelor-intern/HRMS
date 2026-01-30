import React, {
  useEffect,
  useState,
  useContext,
  useCallback,
  useMemo,
} from "react";
import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { 
  Search, 
  Filter, 
  ArrowUpDown, 
  CheckSquare, 
  Calendar,
  TrendingUp,
  Plus,
  Check
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import Pagination from "./Pagination";
import api from "../services/api";
import ContentLayout from "./ContentLayout";
import { AuthContext } from "../context/AuthContext";

function OTApproval() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  
  const initialFilters = useMemo(
    () => ({
      searchTerm: "",
      employeeId: user?.loginType === "Employee" ? user?.employeeId || "" : "",
      departmentId:
        user?.loginType === "HOD" && user?.department
          ? user.department._id
          : "all",
      status: "all",
      month: "",
      year: new Date().getFullYear().toString(),
      fromDate: "",
      toDate: "",
    }),
    [user]
  );

  const [claims, setClaims] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [filters, setFilters] = useState(initialFilters);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedClaim, setSelectedClaim] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [rejectionRemarks, setRejectionRemarks] = useState("");
  const [showRejectionDialog, setShowRejectionDialog] = useState(false);
  const [pendingRejection, setPendingRejection] = useState(null);
  const [sortOrder, setSortOrder] = useState("desc");
  const [selectedClaims, setSelectedClaims] = useState([]);
  const [showBulkApprovalDialog, setShowBulkApprovalDialog] = useState(false);
  const [monthlyStats, setMonthlyStats] = useState({
    totalHours: 0,
    totalClaims: 0,
    pendingClaims: 0
  });

  // Date input handling
  const [fromDateInput, setFromDateInput] = useState("");
  const [toDateInput, setToDateInput] = useState("");

  // Format date to dd/mm/yyyy
  const formatDate = (dateString) => {
    const date = new Date(dateString);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  // Convert dd/mm/yyyy to yyyy-mm-dd for API
  const convertToAPIDate = (ddmmyyyy) => {
    if (!ddmmyyyy || ddmmyyyy.length !== 10) return "";
    const [day, month, year] = ddmmyyyy.split('/');
    return `${year}-${month}-${day}`;
  };

  // Generate months array
  const months = [
    { value: "01", label: "January" },
    { value: "02", label: "February" },
    { value: "03", label: "March" },
    { value: "04", label: "April" },
    { value: "05", label: "May" },
    { value: "06", label: "June" },
    { value: "07", label: "July" },
    { value: "08", label: "August" },
    { value: "09", label: "September" },
    { value: "10", label: "October" },
    { value: "11", label: "November" },
    { value: "12", label: "December" },
  ];

  // Generate years array (current year and previous 2 years)
  const years = Array.from({ length: 3 }, (_, i) => {
    const year = new Date().getFullYear() - i;
    return { value: year.toString(), label: year.toString() };
  });

  const fetchOtClaims = useCallback(async (filterParams, page = 1, limit = 10) => {
    setLoading(true);
    setError(null);
    try {
      const normalizedFilters = { ...filterParams };
      
      // Handle month filter
      if (normalizedFilters.month && normalizedFilters.month !== "all" && normalizedFilters.year) {
        const year = normalizedFilters.year;
        const month = normalizedFilters.month;
        const firstDay = `${year}-${month}-01`;
        const lastDay = new Date(year, month, 0).getDate();
        const lastDayFormatted = `${year}-${month}-${String(lastDay).padStart(2, '0')}`;
        
        normalizedFilters.fromDate = firstDay;
        normalizedFilters.toDate = lastDayFormatted;
      }
      
      // Validate date range
      if (normalizedFilters.fromDate && !normalizedFilters.toDate) {
        normalizedFilters.toDate = normalizedFilters.fromDate;
      }
      if (
        normalizedFilters.fromDate &&
        normalizedFilters.toDate &&
        new Date(normalizedFilters.toDate) <
          new Date(normalizedFilters.fromDate)
      ) {
        setError("To Date cannot be earlier than From Date.");
        setLoading(false);
        return;
      }

      // Remove unnecessary filters
      if (normalizedFilters.departmentId === "all") {
        delete normalizedFilters.departmentId;
      }
      
      // Remove month and year from API params (already converted to dates)
      delete normalizedFilters.month;
      delete normalizedFilters.year;
      
      // Add pagination and sorting
      const params = {
        ...normalizedFilters,
        page,
        limit,
        sortOrder
      };
      
      const res = await api.get("/ot", { params });
      
      let fetchedClaims = res.data.otClaims || [];
      
      // Client-side sorting by date with pending claims first
      fetchedClaims.sort((a, b) => {
        // Check if either claim is pending
        const aIsPending = a.status.hod === "Pending" || a.status.ceo === "Pending" || a.status.admin === "Pending";
        const bIsPending = b.status.hod === "Pending" || b.status.ceo === "Pending" || b.status.admin === "Pending";
        
        // Pending claims come first
        if (aIsPending && !bIsPending) return -1;
        if (!aIsPending && bIsPending) return 1;
        
        // Among pending or non-pending, sort by date
        const dateA = new Date(a.date);
        const dateB = new Date(b.date);
        return sortOrder === "asc" ? dateA - dateB : dateB - dateA;
      });
      
      setClaims(fetchedClaims);
      setTotal(res.data.total || 0);
      
      // Calculate monthly stats
      const stats = fetchedClaims.reduce((acc, claim) => {
        acc.totalHours += claim.hours || 0;
        acc.totalClaims += 1;
        if (claim.status.hod === "Pending" || claim.status.ceo === "Pending" || claim.status.admin === "Pending") {
          acc.pendingClaims += 1;
        }
        return acc;
      }, { totalHours: 0, totalClaims: 0, pendingClaims: 0 });
      
      setMonthlyStats(stats);
      
      if (fetchedClaims.length === 0) {
        setError(
          filterParams.searchTerm
            ? "No OT claim records found for the specified search term."
            : "No OT claim records found for the selected filters."
        );
      }
    } catch (err) {
      console.error("Error fetching OT claims:", err);
      setError(
        err.response?.data?.message ||
          "Failed to fetch OT claims. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [sortOrder]);

  const fetchDepartments = useCallback(async () => {
    try {
      const res = await api.get("/departments");
      console.log('Fetched departments:', res.data);
      setDepartments(res.data);
    } catch (err) {
      console.error("Error fetching departments:", err);
      setError("Failed to load departments");
    }
  }, []);

  useEffect(() => {
    if (!user) return;

    const loadForHOD = async () => {
      try {
        const userDepartments = Array.isArray(user.department) 
          ? user.department 
          : user.department 
          ? [user.department] 
          : [];
        
        setDepartments(userDepartments);

        const initialDeptId = userDepartments.length === 1 
          ? userDepartments[0]._id 
          : "all";

        fetchOtClaims(
          {
            ...initialFilters,
            departmentId: initialDeptId,
          },
          currentPage,
          itemsPerPage
        );
      } catch (err) {
        console.error("Error loading for HOD:", err);
        setError("Failed to load your departments");
      }
    };

    if (user.loginType === "HOD") {
      loadForHOD();
    } else if (user.loginType === "Employee") {
      fetchOtClaims(
        {
          ...initialFilters,
          employeeId: user.employeeId || "",
        },
        currentPage,
        itemsPerPage
      );
    } else if (user) {
      fetchDepartments();
      fetchOtClaims(initialFilters, currentPage, itemsPerPage);
    }
  }, [user, fetchDepartments, fetchOtClaims, initialFilters, currentPage, itemsPerPage]);

  const handleChange = (name, value) => {
    // Auto-clear dates when month is selected
    if (name === "month") {
      if (value === "" || value === "all") {
        setFilters(prev => ({ ...prev, month: "", fromDate: "", toDate: "" }));
        setFromDateInput("");
        setToDateInput("");
      } else {
        setFilters(prev => ({ ...prev, [name]: value, fromDate: "", toDate: "" }));
        setFromDateInput("");
        setToDateInput("");
      }
      return;
    }
    
    // Auto-clear month when custom dates are selected
    if (name === "fromDate" || name === "toDate") {
      setFilters(prev => ({ ...prev, [name]: value, month: "" }));
      return;
    }
    
    setFilters({ ...filters, [name]: value });
  };

  const handleDateInput = (type, value) => {
    // Allow only digits and slashes
    const cleaned = value.replace(/[^\d/]/g, '');
    
    // Auto-format as user types
    let formatted = cleaned.replace(/\//g, '');
    if (formatted.length >= 2) {
      formatted = formatted.slice(0, 2) + '/' + formatted.slice(2);
    }
    if (formatted.length >= 5) {
      formatted = formatted.slice(0, 5) + '/' + formatted.slice(5, 9);
    }
    
    // Update the input display
    if (type === 'from') {
      setFromDateInput(formatted);
    } else {
      setToDateInput(formatted);
    }
    
    // If complete date (10 chars), update the filter
    if (formatted.length === 10) {
      const apiDate = convertToAPIDate(formatted);
      if (apiDate) {
        handleChange(type === 'from' ? 'fromDate' : 'toDate', apiDate);
      }
    } else {
      // Clear the filter if incomplete
      handleChange(type === 'from' ? 'fromDate' : 'toDate', '');
    }
  };

  const handleFilter = () => {
    if (filters.employeeId && !/^[A-Za-z0-9]+$/.test(filters.employeeId)) {
      setError("Invalid Employee ID format.");
      return;
    }
    setCurrentPage(1);
    setSelectedClaims([]);
    fetchOtClaims(filters, 1, itemsPerPage);
  };

  const handleClearFilters = () => {
    setFilters(initialFilters);
    setFromDateInput("");
    setToDateInput("");
    setCurrentPage(1);
    setSelectedClaims([]);
    setSortOrder("desc");
    fetchOtClaims(initialFilters, 1, itemsPerPage);
  };

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage);
    fetchOtClaims(filters, newPage, itemsPerPage);
  };

  const handlePageSizeChange = (newSize) => {
    setItemsPerPage(newSize);
    setCurrentPage(1);
    fetchOtClaims(filters, 1, newSize);
  };

  const toggleSortOrder = () => {
    const newOrder = sortOrder === "asc" ? "desc" : "asc";
    setSortOrder(newOrder);
    setCurrentPage(1);
    fetchOtClaims(filters, 1, itemsPerPage);
  };

  const handleApproval = async (id, status, currentStage, remarks = "") => {
    try {
      const otData = { status, remarks };
      if (status === "Rejected" && ["hod", "ceo"].includes(currentStage)) {
        if (!remarks.trim()) {
          alert("Remarks are required for rejection.");
          return;
        }
      }
      await api.put(`/ot/${id}/approve`, otData);
      
      const updatedClaims = claims.map((claim) => {
        if (claim._id === id) {
          const newStatus = { ...claim.status, [currentStage]: status };
          if (status === "Rejected") {
            if (currentStage === "hod") {
              newStatus.ceo = "N/A";
              newStatus.admin = "N/A";
            } else if (currentStage === "ceo") {
              newStatus.admin = "N/A";
            }
          } else if (status === "Approved") {
            if (currentStage === "hod") {
              newStatus.ceo = "Pending";
            } else if (currentStage === "ceo") {
              newStatus.admin = "Pending";
            }
          }
          return {
            ...claim,
            status: newStatus,
            remarks: status === "Rejected" ? remarks : claim.remarks,
          };
        }
        return claim;
      });
      
      setClaims(updatedClaims);
      
      // Remove from selected claims if it was selected
      setSelectedClaims(prev => prev.filter(claimId => claimId !== id));
      
      alert(`OT claim ${status.toLowerCase()} successfully.`);
      
      // Refresh to get updated stats
      fetchOtClaims(filters, currentPage, itemsPerPage);
    } catch (err) {
      console.error("Approval error:", err);
      alert(
        `Error processing OT claim approval: ${
          err.response?.data?.message || err.message
        }`
      );
    }
  };

  const handleRejection = (id, stage) => {
    setPendingRejection({ id, stage });
    setRejectionRemarks("");
    setShowRejectionDialog(true);
  };

  const confirmRejection = () => {
    if (!rejectionRemarks.trim()) {
      alert("Please enter remarks for rejection.");
      return;
    }
    handleApproval(
      pendingRejection.id,
      "Rejected",
      pendingRejection.stage,
      rejectionRemarks
    );
    setShowRejectionDialog(false);
    setPendingRejection(null);
  };

  // Bulk approval functions (CEO and HOD)
  const handleSelectClaim = (claimId) => {
    setSelectedClaims(prev => {
      if (prev.includes(claimId)) {
        return prev.filter(id => id !== claimId);
      } else {
        return [...prev, claimId];
      }
    });
  };

  const handleSelectAll = () => {
    if (selectedClaims.length === getSelectableClaims().length && getSelectableClaims().length > 0) {
      setSelectedClaims([]);
    } else {
      setSelectedClaims(getSelectableClaims());
    }
  };

  const getSelectableClaims = () => {
    return claims
      .filter(claim => {
        if (user.loginType === "CEO") {
          return ["Approved", "Submitted"].includes(claim.status.hod) && claim.status.ceo === "Pending";
        } else if (user.loginType === "HOD") {
          return claim.status.hod === "Pending";
        }
        return false;
      })
      .map(claim => claim._id);
  };

  const handleBulkApproval = async () => {
    try {
      setLoading(true);
      
      const approvalPromises = selectedClaims.map(claimId => {
        const currentStage = user.loginType === "CEO" ? "ceo" : "hod";
        return api.put(`/ot/${claimId}/approve`, { 
          status: "Approved", 
          remarks: "Bulk approved" 
        });
      });
      
      await Promise.all(approvalPromises);
      
      alert(`${selectedClaims.length} OT claims approved successfully!`);
      setSelectedClaims([]);
      setShowBulkApprovalDialog(false);
      
      // Refresh the list
      fetchOtClaims(filters, currentPage, itemsPerPage);
    } catch (err) {
      console.error("Bulk approval error:", err);
      alert(`Error in bulk approval: ${err.response?.data?.message || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleNavigateToManualOT = () => {
    navigate('/employee/manual-ot-page');
  };

  return (
    <ContentLayout title="OT Claims Approval">
      <Card className="w-full mx-auto shadow-lg border">
        <CardContent className="p-6">
          {error && (
            <div className="mb-4 p-4 bg-red-100 text-red-700 rounded">
              {error}
            </div>
          )}

          {/* Header with Employee Name and Manual OT Button */}
          <div className="mb-6 flex justify-between items-center">
            <div>
              {user?.loginType === "Employee" && (
                <h2 className="text-xl font-semibold text-gray-800">
                  Welcome, {user.name}
                </h2>
              )}
            </div>
            {user?.loginType === "Employee" && (
              <Button
                onClick={handleNavigateToManualOT}
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                <Plus className="h-4 w-4 mr-2" />
                Manual OT Claim
              </Button>
            )}
          </div>

          {/* Monthly Statistics */}
          {((filters.month && filters.month !== "all") || (filters.fromDate && filters.toDate)) && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4"
            >
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-blue-600 font-medium">Total OT Hours</p>
                    <p className="text-2xl font-bold text-blue-900">{monthlyStats.totalHours}</p>
                  </div>
                  <TrendingUp className="h-8 w-8 text-blue-500" />
                </div>
              </div>
              <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-green-600 font-medium">Total Claims</p>
                    <p className="text-2xl font-bold text-green-900">{monthlyStats.totalClaims}</p>
                  </div>
                  <Calendar className="h-8 w-8 text-green-500" />
                </div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-amber-600 font-medium">Pending Claims</p>
                    <p className="text-2xl font-bold text-amber-900">{monthlyStats.pendingClaims}</p>
                  </div>
                  <CheckSquare className="h-8 w-8 text-amber-500" />
                </div>
              </div>
            </motion.div>
          )}

          {/* Filter Section */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="mb-6 space-y-4"
          >
            <div className="flex items-center gap-2 mb-2">
              <Filter className="h-5 w-5 text-gray-600" />
              <h3 className="text-lg font-semibold text-gray-700">Filters</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {/* Search by Name/ID - Hidden for Employee */}
              {user?.loginType !== "Employee" && (
                <div className="flex-1 min-w-[200px]">
                  <Label htmlFor="searchTerm">Search (Name/ID)</Label>
                  <div className="relative mt-1">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      id="searchTerm"
                      name="searchTerm"
                      value={filters.searchTerm}
                      onChange={(e) => handleChange("searchTerm", e.target.value)}
                      placeholder="Search by name or ID..."
                      className="pl-10 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>
              )}

              {/* Department Filter */}
              <div className="flex-1 min-w-[200px]">
                <Label htmlFor="departmentId">Department</Label>
                {user?.loginType === "HOD" ? (
                  Array.isArray(user.department) && user.department.length === 1 ? (
                    <Input
                      id="departmentId"
                      value={user.department[0]?.name || "Unknown"}
                      readOnly
                      className="mt-1 border-gray-300 bg-gray-100 cursor-not-allowed"
                      placeholder="Your Department"
                    />
                  ) : Array.isArray(user.department) && user.department.length > 1 ? (
                    <Select
                      onValueChange={(value) => handleChange("departmentId", value)}
                      value={filters.departmentId}
                      disabled={loading}
                    >
                      <SelectTrigger className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500">
                        <SelectValue placeholder="Select Department" />
                      </SelectTrigger>
                      <SelectContent className="z-50">
                        <SelectItem value="all">All My Departments</SelectItem>
                        {user.department.map((dep) => (
                          <SelectItem key={dep._id} value={dep._id}>
                            {dep.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : !Array.isArray(user.department) && user.department ? (
                    <Input
                      id="departmentId"
                      value={user.department.name || "Unknown"}
                      readOnly
                      className="mt-1 border-gray-300 bg-gray-100 cursor-not-allowed"
                      placeholder="Your Department"
                    />
                  ) : (
                    <Input
                      id="departmentId"
                      value="Loading..."
                      readOnly
                      className="mt-1 border-gray-300 bg-gray-100 cursor-not-allowed"
                      placeholder="Loading departments..."
                    />
                  )
                ) : user?.loginType === "Employee" ? (
                  <Input
                    id="departmentId"
                    value={
                      Array.isArray(user.department) 
                        ? user.department[0]?.name || "Unknown"
                        : user.department?.name || "Unknown"
                    }
                    readOnly
                    className="mt-1 border-gray-300 bg-gray-100 cursor-not-allowed"
                    placeholder="Your Department"
                  />
                ) : (
                  <Select
                    onValueChange={(value) => handleChange("departmentId", value)}
                    value={filters.departmentId}
                    disabled={loading}
                  >
                    <SelectTrigger className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500">
                      <SelectValue placeholder="All Departments" />
                    </SelectTrigger>
                    <SelectContent className="z-50">
                      <SelectItem value="all">All Departments</SelectItem>
                      {departments.map((dep) => (
                        <SelectItem key={dep._id} value={dep._id}>
                          {dep.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {/* Status Filter */}
              <div className="flex-1 min-w-[200px]">
                <Label htmlFor="status">Approval Status</Label>
                <Select
                  onValueChange={(value) => handleChange("status", value)}
                  value={filters.status}
                  disabled={loading}
                >
                  <SelectTrigger
                    id="status"
                    className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent className="z-50">
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                    <SelectItem value="Acknowledged">Acknowledged</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Month Filter */}
              <div className="flex-1 min-w-[200px]">
                <Label htmlFor="month">Month</Label>
                <Select
                  onValueChange={(value) => handleChange("month", value === "all" ? "" : value)}
                  value={filters.month || "all"}
                  disabled={loading}
                >
                  <SelectTrigger
                    id="month"
                    className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <SelectValue placeholder="Select Month" />
                  </SelectTrigger>
                  <SelectContent className="z-50">
                    <SelectItem value="all">All Months</SelectItem>
                    {months.map((month) => (
                      <SelectItem key={month.value} value={month.value}>
                        {month.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Year Filter */}
              <div className="flex-1 min-w-[200px]">
                <Label htmlFor="year">Year</Label>
                <Select
                  onValueChange={(value) => handleChange("year", value)}
                  value={filters.year}
                  disabled={loading || !filters.month}
                >
                  <SelectTrigger
                    id="year"
                    className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <SelectValue placeholder="Select Year" />
                  </SelectTrigger>
                  <SelectContent className="z-50">
                    {years.map((year) => (
                      <SelectItem key={year.value} value={year.value}>
                        {year.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Custom Date Range */}
              <div className="flex-1 min-w-[200px]">
                <Label htmlFor="fromDate">From Date (dd/mm/yyyy)</Label>
                <Input
                  id="fromDate"
                  name="fromDate"
                  type="text"
                  placeholder="dd/mm/yyyy"
                  value={fromDateInput}
                  onChange={(e) => handleDateInput('from', e.target.value)}
                  className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
                  disabled={loading || !!filters.month}
                  maxLength={10}
                />
              </div>

              <div className="flex-1 min-w-[200px]">
                <Label htmlFor="toDate">To Date (dd/mm/yyyy)</Label>
                <Input
                  id="toDate"
                  name="toDate"
                  type="text"
                  placeholder="dd/mm/yyyy"
                  value={toDateInput}
                  onChange={(e) => handleDateInput('to', e.target.value)}
                  className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
                  disabled={loading || !!filters.month}
                  maxLength={10}
                />
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2 items-center flex-wrap">
              <Button
                onClick={handleFilter}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white"
                disabled={loading}
              >
                <Filter className="h-4 w-4 mr-2" />
                Apply Filters
              </Button>
              <Button
                onClick={handleClearFilters}
                variant="outline"
                className="px-6 py-2"
                disabled={loading}
              >
                Clear Filters
              </Button>
              <Button
                onClick={toggleSortOrder}
                variant="outline"
                className="px-6 py-2"
                disabled={loading}
              >
                <ArrowUpDown className="h-4 w-4 mr-2" />
                Sort: {sortOrder === "asc" ? "Oldest First" : "Newest First"}
              </Button>
              
              {/* Bulk Approval Button (CEO and HOD) */}
              {(user?.loginType === "CEO" || user?.loginType === "HOD") && selectedClaims.length > 0 && (
                <Button
                  onClick={() => setShowBulkApprovalDialog(true)}
                  className="px-6 py-2 bg-green-600 hover:bg-green-700 text-white"
                  disabled={loading}
                >
                  <CheckSquare className="h-4 w-4 mr-2" />
                  Approve Selected ({selectedClaims.length})
                </Button>
              )}
            </div>
          </motion.div>

          {/* Table */}
          <div className="overflow-x-auto">
            <Table className="min-w-full">
              <TableHeader>
                <TableRow className="border-b">
                  {(user?.loginType === "CEO" || user?.loginType === "HOD") && (
                    <TableHead className="font-semibold">
                      <div className="flex items-center gap-2">
                        <Checkbox 
                          checked={selectedClaims.length === getSelectableClaims().length && getSelectableClaims().length > 0}
                          onCheckedChange={handleSelectAll}
                        />
                        <span className="text-xs text-gray-600">Select</span>
                      </div>
                    </TableHead>
                  )}
                  <TableHead className="font-semibold">Employee</TableHead>
                  <TableHead className="font-semibold">Date</TableHead>
                  <TableHead className="font-semibold">Hours</TableHead>
                  <TableHead className="font-semibold">View</TableHead>
                  <TableHead className="font-semibold">Status (HOD)</TableHead>
                  <TableHead className="font-semibold">Status (CEO)</TableHead>
                  <TableHead className="font-semibold">Status (Admin)</TableHead>
                  {["HOD", "Admin", "CEO"].includes(user?.loginType) && (
                    <TableHead className="font-semibold">Action</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell
                      colSpan={(user?.loginType === "CEO" || user?.loginType === "HOD") ? 9 : 8}
                      className="text-center py-4"
                    >
                      Loading...
                    </TableCell>
                  </TableRow>
                ) : claims.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={(user?.loginType === "CEO" || user?.loginType === "HOD") ? 9 : 8}
                      className="text-center py-4"
                    >
                      No OT claim records found.
                    </TableCell>
                  </TableRow>
                ) : (
                  claims.map((claim) => {
                    const canSelectForBulk = 
                      (user?.loginType === "CEO" && ["Approved", "Submitted"].includes(claim.status.hod) && claim.status.ceo === "Pending") ||
                      (user?.loginType === "HOD" && claim.status.hod === "Pending");

                    const isSelected = selectedClaims.includes(claim._id);

                    return (
                      <TableRow key={claim._id} className="hover:bg-gray-50">
                        {(user?.loginType === "CEO" || user?.loginType === "HOD") && (
                          <TableCell>
                            {canSelectForBulk ? (
                              <div 
                                onClick={() => handleSelectClaim(claim._id)}
                                className={`w-7 h-7 rounded border-2 flex items-center justify-center cursor-pointer transition-all ${
                                  isSelected 
                                    ? 'bg-green-500 border-green-600' 
                                    : 'bg-white border-gray-300 hover:border-gray-400'
                                }`}
                              >
                                {isSelected && (
                                  <Check className="h-5 w-5 text-white font-bold" strokeWidth={3} />
                                )}
                              </div>
                            ) : (
                              <div className="w-8 h-8 bg-gray-100 rounded border border-gray-300"></div>
                            )}
                          </TableCell>
                        )}
                        <TableCell>
                          <div>
                            <div className="font-medium">{claim.name}</div>
                            <div className="text-xs text-gray-500">{claim.employeeId}</div>
                          </div>
                        </TableCell>
                        <TableCell>{formatDate(claim.date)}</TableCell>
                        <TableCell>{claim.hours}</TableCell>
                        <TableCell>
                          <Button
                            size="sm"
                            onClick={() => setSelectedClaim(claim)}
                            className="bg-blue-600 text-white"
                          >
                            View
                          </Button>
                        </TableCell>
                        <TableCell>
                          <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                            claim.status.hod === "Approved" ? "bg-green-100 text-green-800" :
                            claim.status.hod === "Rejected" ? "bg-red-100 text-red-800" :
                            claim.status.hod === "Pending" ? "bg-yellow-100 text-yellow-800" :
                            "bg-gray-100 text-gray-800"
                          }`}>
                            {claim.status.hod || "Pending"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                            claim.status.ceo === "Approved" ? "bg-green-100 text-green-800" :
                            claim.status.ceo === "Rejected" ? "bg-red-100 text-red-800" :
                            claim.status.ceo === "Pending" ? "bg-yellow-100 text-yellow-800" :
                            "bg-gray-100 text-gray-800"
                          }`}>
                            {claim.status.ceo || "Pending"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                            claim.status.admin === "Acknowledged" ? "bg-green-100 text-green-800" :
                            claim.status.admin === "Rejected" ? "bg-red-100 text-red-800" :
                            claim.status.admin === "Pending" ? "bg-yellow-100 text-yellow-800" :
                            "bg-gray-100 text-gray-800"
                          }`}>
                            {claim.status.admin || "Pending"}
                          </span>
                        </TableCell>
                        {["HOD", "Admin", "CEO"].includes(user.loginType) && (
                          <TableCell>
                            {user.loginType === "HOD" &&
                              claim.status.hod === "Pending" && (
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    className="bg-blue-600 hover:bg-blue-700 text-white"
                                    onClick={() =>
                                      handleApproval(claim._id, "Approved", "hod")
                                    }
                                    disabled={loading}
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="bg-red-600 hover:bg-red-700 text-white"
                                    onClick={() =>
                                      handleRejection(claim._id, "hod")
                                    }
                                    disabled={loading}
                                  >
                                    Reject
                                  </Button>
                                </div>
                              )}
                            {user.loginType === "CEO" &&
                              ["Approved", "Submitted"].includes(claim.status.hod) &&
                              claim.status.ceo === "Pending" && (
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    className="bg-blue-600 hover:bg-blue-700 text-white"
                                    onClick={() =>
                                      handleApproval(claim._id, "Approved", "ceo")
                                    }
                                    disabled={loading}
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="bg-red-600 hover:bg-red-700 text-white"
                                    onClick={() =>
                                      handleRejection(claim._id, "ceo")
                                    }
                                    disabled={loading}
                                  >
                                    Reject
                                  </Button>
                                </div>
                              )}
                            {user.loginType === "Admin" &&
                              claim.status.ceo === "Approved" &&
                              claim.status.admin === "Pending" && (
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    className="bg-blue-600 hover:bg-blue-700 text-white"
                                    onClick={() =>
                                      handleApproval(
                                        claim._id,
                                        "Acknowledged",
                                        "admin"
                                      )
                                    }
                                    disabled={loading}
                                  >
                                    Acknowledge
                                  </Button>
                                </div>
                              )}
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>

            <Pagination
              currentPage={currentPage}
              itemsPerPage={itemsPerPage}
              totalItems={total}
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
            />

            {/* View Details Dialog */}
            <Dialog
              open={!!selectedClaim}
              onOpenChange={() => setSelectedClaim(null)}
            >
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>OT Claim Details</DialogTitle>
                  <DialogDescription>
                    Complete details of the selected OT claim.
                  </DialogDescription>
                </DialogHeader>
                {selectedClaim && (
                  <div className="space-y-3">
                    <p>
                      <strong>Employee:</strong> {selectedClaim.name}
                    </p>
                    <p>
                      <strong>Employee ID:</strong> {selectedClaim.employeeId}
                    </p>
                    <p>
                      <strong>Date:</strong> {formatDate(selectedClaim.date)}
                    </p>
                    <p>
                      <strong>Hours:</strong> {selectedClaim.hours}
                    </p>
                    <p>
                      <strong>Project Details:</strong>{" "}
                      {selectedClaim.projectDetails}
                    </p>
                  
                    <p>
                      <strong>Remarks:</strong> {selectedClaim.remarks || "N/A"}
                    </p>
                  </div>
                )}
                <DialogFooter className="mt-4">
                  <Button onClick={() => setSelectedClaim(null)}>Close</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Rejection Dialog */}
            <Dialog
              open={showRejectionDialog}
              onOpenChange={() => setShowRejectionDialog(false)}
            >
              <DialogContent className="max-w-lg">
                <DialogHeader>
                  <DialogTitle>Reject OT Claim</DialogTitle>
                  <DialogDescription>
                    Please provide a reason for rejecting this OT claim.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <Label htmlFor="rejectionRemarks">Rejection Remarks</Label>
                  <Input
                    id="rejectionRemarks"
                    value={rejectionRemarks}
                    onChange={(e) => setRejectionRemarks(e.target.value)}
                    placeholder="Enter reason for rejection"
                  />
                </div>
                <DialogFooter className="mt-4">
                  <Button onClick={() => setShowRejectionDialog(false)}>
                    Cancel
                  </Button>
                  <Button
                    className="bg-red-600 hover:bg-red-700 text-white"
                    onClick={confirmRejection}
                  >
                    Confirm Rejection
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Bulk Approval Confirmation Dialog */}
            <Dialog
              open={showBulkApprovalDialog}
              onOpenChange={() => setShowBulkApprovalDialog(false)}
            >
              <DialogContent className="max-w-lg">
                <DialogHeader>
                  <DialogTitle>Bulk Approval Confirmation</DialogTitle>
                  <DialogDescription>
                    Are you sure you want to approve {selectedClaims.length} OT claims?
                  </DialogDescription>
                </DialogHeader>
                <div className="py-4">
                  <p className="text-sm text-gray-600">
                    This action will approve all selected claims and forward them to {user?.loginType === "HOD" ? "CEO" : "Admin"} for {user?.loginType === "HOD" ? "approval" : "acknowledgment"}.
                  </p>
                </div>
                <DialogFooter className="mt-4">
                  <Button 
                    variant="outline"
                    onClick={() => setShowBulkApprovalDialog(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    className="bg-green-600 hover:bg-green-700 text-white"
                    onClick={handleBulkApproval}
                    disabled={loading}
                  >
                    {loading ? "Processing..." : "Confirm Bulk Approval"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardContent>
      </Card>
    </ContentLayout>
  );
}

export default OTApproval;