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
  FileText, 
  User, 
  Filter, 
  History, 
  CheckCircle, 
  XCircle, 
  Clock3, 
  AlertCircle,
  Eye,
  Ban,
  Info,
  Briefcase,
  UserCheck,
  Building2
} from "lucide-react";
import Pagination from "./Pagination";
import api from "../services/api";
import ContentLayout from "./ContentLayout";
import { AuthContext } from "../context/AuthContext";

function CompensatoryClaimsList() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  
  const initialFilters = useMemo(
    () => ({
      employeeId: user?.loginType === "Employee" ? user?.employeeId || "" : "",
      departmentId: user?.loginType === "HOD" && user?.department && user.department.length > 0 
        ? user.department[0]._id 
        : "all",
      status: "all",
      fromDate: "",
      toDate: "",
    }),
    [user]
  );

  const [claims, setClaims] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [filters, setFilters] = useState(initialFilters);
  const [tempFilters, setTempFilters] = useState(initialFilters);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedClaim, setSelectedClaim] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [showApprovalDialog, setShowApprovalDialog] = useState(null);
  const [approvalAction, setApprovalAction] = useState(null);
  const [remarks, setRemarks] = useState("");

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
      case "Acknowledged":
        return "bg-green-50 text-green-700 border-green-200";
      case "Rejected":
        return "bg-red-50 text-red-700 border-red-200";
      case "Pending":
        return "bg-yellow-50 text-yellow-700 border-yellow-200";
      default:
        return "bg-gray-50 text-gray-600 border-gray-200";
    }
  };

  // Get overall status for the claim
  const getOverallStatus = (claim) => {
    const { hod, ceo, admin } = claim.status;
    
    if (hod === "Rejected" || ceo === "Rejected") return "Rejected";
    if (admin === "Acknowledged") return "Acknowledged";
    if (ceo === "Approved" && admin === "Pending") return "Awaiting Acknowledgement";
   if (hod === "Approved" && ceo === "Pending") return "Awaiting CEO Approval";
    if (hod === "Pending") return "Awaiting HOD Approval";
    
    return "Pending";
  };

 // Get the current stage and who can approve
const getCurrentStage = (claim) => {
  if (!claim || !claim.status) return "completed"; // Add null check
  
  const { hod, ceo, admin } = claim.status;
  
  if (hod === "Pending") return "hod";
 if (hod === "Approved" && ceo === "Pending") return "ceo";
  if (ceo === "Approved" && admin === "Pending") return "admin";
  
  return "completed";
};

const normalizeId = (id) => {
  if (!id) return null;
  if (id._id) return id._id.toString();
  if (typeof id === 'string') return id;
  // Never call .toString() on arbitrary object
  return null;
};

const getDepartmentIds = (dept) => {
  if (!dept) return [];
  
  let ids = [];
  
  if (Array.isArray(dept)) {
    ids = dept.map(normalizeId).filter(Boolean);
  } else {
    const id = normalizeId(dept);
    if (id) ids = [id];
  }

  console.log("Normalized Dept IDs:", ids); // DEBUG
  return ids;
};

const canTakeAction = (claim) => {
  if (!claim || !claim.status) return false;

  const currentStage = getCurrentStage(claim);
  const userRole = user?.loginType?.toLowerCase();

  if (currentStage === "completed") return false;
  if (currentStage !== userRole) return false;

  // Admin override
  if (currentStage === "admin" && user?.employeeId === "123456") return true;

  // HOD: Department match
  if (userRole === "hod") {
    const userDeptIds = getDepartmentIds(user.department);
    const claimDeptIds = getDepartmentIds(claim.department);

    console.log("HOD Dept Check:", { userDeptIds, claimDeptIds });

    return userDeptIds.some(id => claimDeptIds.includes(id));
  }

  return true;
};


  const fetchClaims = useCallback(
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
        if (normalizedFilters.status === "all") {
          delete normalizedFilters.status;
        }

        if (user?.loginType === "Employee") {
          normalizedFilters.employeeId = user?.employeeId || "";
        }

        console.log("Fetching with filters:", normalizedFilters);
        const res = await api.get("/compensatory", { params: normalizedFilters });
        console.log("API Response:", res.data);
        
        setClaims(res.data.compClaims || []);
        setTotal(res.data.total || 0);

      } catch (err) {
        setError(err.message || "Failed to fetch compensatory claims");
        console.error(err);
      } finally {
        setLoading(false);
      }
    },
    [currentPage, itemsPerPage, user]
  );

  useEffect(() => {
    fetchClaims(filters);
  }, [fetchClaims, filters]);

  useEffect(() => {
    const fetchDepartments = async () => {
      try {
        const res = await api.get("/departments");
        setDepartments(res.data);
      } catch (err) {
        console.error("Failed to fetch departments:", err);
      }
    };

    if (user?.loginType === 'Admin' || user?.loginType === 'CEO') {
      fetchDepartments();
    }
  }, [user]);

  const handleApproval = async () => {
    if (!showApprovalDialog || !approvalAction) return;
    
    const currentStage = getCurrentStage(showApprovalDialog);
    
    if (approvalAction === "Rejected" && !remarks.trim()) {
      setError("Please provide remarks for rejection");
      return;
    }
    
    try {
      await api.put(`/compensatory/${showApprovalDialog._id}/approve`, {
        status: approvalAction,
        remarks: remarks.trim() || undefined
      });
      
      fetchClaims(filters);
      setShowApprovalDialog(null);
      setApprovalAction(null);
      setRemarks("");
      setError(null);
    } catch (err) {
      console.error("Approval error:", err);
      setError(`Failed to ${approvalAction.toLowerCase()}: ${err.response?.data?.message || err.message}`);
    }
  };

  // Extract department names from array
  const getDepartmentNames = (deptArray) => {
  const ids = getDepartmentIds(deptArray);
  if (ids.length === 0) return "N/A";

  // If populated, use .name; else fallback to ID
  return deptArray
    .map(d => (d && d.name ? d.name : d))
    .filter(Boolean)
    .join(", ");
};

  return (
    <ContentLayout title="Compensatory Claims" breadcrumbs={[{ name: "Claims List" }]}>
      <div className="space-y-6 w-full max-w-full">
        {/* Filters Section */}
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="bg-gradient-to-r from-purple-500 to-purple-600 px-6 py-4">
            <div className="flex items-center space-x-2 text-white">
              <Filter className="w-5 h-5" />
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
              {(user?.loginType === "Admin" || user?.loginType === "CEO") && (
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
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                    {/* <SelectItem value="Submitted">Submitted</SelectItem> */}
                    <SelectItem value="Acknowledged">Acknowledged</SelectItem>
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
                onClick={() => { setFilters(tempFilters); fetchClaims(tempFilters); }}
                className="px-6 bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700"
              >
                Apply Filters
              </Button>
            </div>
          </div>
        </div>

        {/* Claims List */}
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white rounded-lg border border-gray-200 p-12 text-center">
              <div className="inline-block animate-spin rounded-full h-10 w-10 border-b-2 border-purple-600"></div>
              <p className="mt-3 text-gray-600 font-medium">Loading claims...</p>
            </div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-lg p-8 text-center">
              <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
              <p className="text-red-700 font-medium text-lg">{error}</p>
            </div>
          ) : claims.length === 0 ? (
            <div className="bg-white rounded-lg border border-gray-200 p-12 text-center">
              <FileText className="w-16 h-16 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500 text-lg">No compensatory claims found</p>
              <p className="text-gray-400 text-sm mt-1">Try adjusting your filters</p>
            </div>
          ) : (
            <>
              {claims.map((claim) => {
                const overallStatus = getOverallStatus(claim);
                const canApprove = canTakeAction(claim);
                const currentStage = getCurrentStage(claim);
                
                return (
                  <motion.div
                    key={claim._id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white rounded-lg border border-gray-200 hover:border-purple-300 hover:shadow-md transition-all duration-200"
                  >
                    <div className="p-6">
                      <div className="flex items-start justify-between mb-4">
                        <div className="flex-1">
                          <div className="flex items-center space-x-3 mb-2">
                            <h3 className="text-xl font-bold text-gray-900">
                              {claim.hours} Hours Claim
                            </h3>
                            <div className={`px-3 py-1 rounded-full text-sm font-medium border ${getStatusColor(overallStatus)}`}>
                              {overallStatus}
                            </div>
                          </div>
                          <p className="text-sm text-gray-500">Submitted on {formatDate(claim.createdAt)}</p>
                        </div>
                        
                        <div className="flex items-center space-x-2">
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => setSelectedClaim(claim)}
                            className="text-purple-600 hover:bg-purple-50 border-purple-200"
                          >
                            <Eye className="w-4 h-4 mr-1.5" />
                            View
                          </Button>
                          {canApprove && (
                            <Button 
                              variant="outline" 
                              size="sm"
                              className="text-green-600 hover:bg-green-50 border-green-200"
                              onClick={() => {
                                setShowApprovalDialog(claim);
                                setApprovalAction(null);
                                setRemarks("");
                              }}
                            >
                              <CheckCircle className="w-4 h-4 mr-1.5" />
                              Take Action
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Claim Details Grid */}
                      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                        <div className="flex items-start space-x-2">
                          <User className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-gray-500">Employee</p>
                            <p className="font-semibold text-gray-900 truncate">{claim.name}</p>
                            <p className="text-xs text-gray-600">{claim.employeeId}</p>
                          </div>
                        </div>

                        <div className="flex items-start space-x-2">
                          <Building2 className="w-4 h-4 text-indigo-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-gray-500">Department</p>
                            <p className="font-semibold text-gray-900 text-sm truncate">
                              {getDepartmentNames(claim.department)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start space-x-2">
                          <Calendar className="w-4 h-4 text-green-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-gray-500">Work Date</p>
                            <p className="font-semibold text-gray-900">{formatDate(claim.date)}</p>
                          </div>
                        </div>

                        <div className="flex items-start space-x-2">
                          <Clock className="w-4 h-4 text-orange-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-gray-500">Hours</p>
                            <p className="font-semibold text-gray-900">{claim.hours} hours</p>
                            <p className="text-xs text-gray-600">{claim.hours === 8 ? "Full Day" : "Half Day"}</p>
                          </div>
                        </div>

                        <div className="flex items-start space-x-2">
                          <Briefcase className="w-4 h-4 text-purple-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-gray-500">Project</p>
                            <p className="font-semibold text-gray-900 truncate">{claim.projectName}</p>
                          </div>
                        </div>
                      </div>

                      {/* Description */}
                      <div className="mt-4">
                        <div className="flex items-start space-x-2">
                          <Info className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs text-gray-500 mb-1">Description</p>
                            <p className="text-sm text-gray-700">{claim.description}</p>
                          </div>
                        </div>
                      </div>

                      {/* Approval Status */}
                      <div className="mt-4 pt-4 border-t border-gray-100">
                        <div className="grid grid-cols-3 gap-3">
                          <div className="text-center">
                            <p className="text-xs text-gray-500 mb-1">HOD</p>
                            <div className={`px-2 py-1 rounded-full text-xs font-medium border inline-block ${getStatusColor(claim.status.hod)}`}>
                              {claim.status.hod}
                            </div>
                          </div>
                          <div className="text-center">
                            <p className="text-xs text-gray-500 mb-1">CEO</p>
                            <div className={`px-2 py-1 rounded-full text-xs font-medium border inline-block ${getStatusColor(claim.status.ceo)}`}>
                              {claim.status.ceo}
                            </div>
                          </div>
                          <div className="text-center">
                            <p className="text-xs text-gray-500 mb-1">Admin</p>
                            <div className={`px-2 py-1 rounded-full text-xs font-medium border inline-block ${getStatusColor(claim.status.admin)}`}>
                              {claim.status.admin}
                            </div>
                          </div>
                        </div>
                      </div>

                      {claim.remarks && (
                        <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                          <p className="text-xs text-red-700 font-semibold mb-1">Rejection Remarks:</p>
                          <p className="text-sm text-red-600">{claim.remarks}</p>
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
        {!loading && !error && claims.length > 0 && (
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

        {/* View Details Modal */}
        <Dialog open={!!selectedClaim} onOpenChange={() => setSelectedClaim(null)}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader className="pb-4 border-b">
              <DialogTitle className="text-2xl font-bold text-gray-900">Compensatory Claim Details</DialogTitle>
              <DialogDescription className="text-gray-600">
                Complete information about this compensatory claim
              </DialogDescription>
            </DialogHeader>
            {selectedClaim && (
              <div className="space-y-6">
                {/* Overall Status Banner */}
                <div className={`p-6 rounded-xl border-2 ${
                  getOverallStatus(selectedClaim) === "Acknowledged" ? "bg-green-50 border-green-300" :
                  getOverallStatus(selectedClaim) === "Rejected" ? "bg-red-50 border-red-300" :
                  "bg-yellow-50 border-yellow-300"
                }`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-4">
                      {getOverallStatus(selectedClaim) === "Acknowledged" ? <CheckCircle className="w-8 h-8 text-green-600" /> :
                       getOverallStatus(selectedClaim) === "Rejected" ? <XCircle className="w-8 h-8 text-red-600" /> :
                       <Clock3 className="w-8 h-8 text-yellow-600" />}
                      <div>
                        <p className="text-sm text-gray-600 font-medium">Overall Status</p>
                        <p className="text-3xl font-bold text-gray-900">{getOverallStatus(selectedClaim)}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Employee & Work Details */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-5 bg-blue-50 rounded-xl border border-blue-200">
                    <div className="flex items-center space-x-3">
                      <User className="w-6 h-6 text-blue-600" />
                      <div>
                        <p className="text-xs text-blue-700 font-medium">Employee</p>
                        <p className="font-bold text-xl text-gray-900">{selectedClaim.name}</p>
                        <p className="text-sm text-gray-600">ID: {selectedClaim.employeeId}</p>
                      </div>
                    </div>
                  </div>
                  <div className="p-5 bg-indigo-50 rounded-xl border border-indigo-200">
                    <div className="flex items-center space-x-3">
                      <Building2 className="w-6 h-6 text-indigo-600" />
                      <div>
                        <p className="text-xs text-indigo-700 font-medium">Department</p>
                        <p className="font-bold text-lg text-gray-900">{getDepartmentNames(selectedClaim.department)}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Date and Hours */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <div className="flex items-center space-x-2 mb-2">
                      <Calendar className="w-4 h-4 text-gray-600" />
                      <p className="text-xs text-gray-600 font-medium">Work Date</p>
                    </div>
                    <p className="font-bold text-lg text-gray-900">{formatDate(selectedClaim.date)}</p>
                  </div>
                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <div className="flex items-center space-x-2 mb-2">
                      <Clock className="w-4 h-4 text-gray-600" />
                      <p className="text-xs text-gray-600 font-medium">Hours Claimed</p>
                    </div>
                    <p className="font-bold text-lg text-gray-900">{selectedClaim.hours} hours ({selectedClaim.hours === 8 ? "Full Day" : "Half Day"})</p>
                  </div>
                </div>

                {/* Project and Description */}
                <div className="space-y-3">
                  <div className="p-5 bg-purple-50 rounded-xl border border-purple-200">
                    <div className="flex items-center space-x-2 mb-2">
                      <Briefcase className="w-5 h-5 text-purple-600" />
                      <p className="text-sm text-purple-800 font-semibold">Project Name</p>
                    </div>
                    <p className="text-gray-700 leading-relaxed">{selectedClaim.projectName}</p>
                  </div>
                  
                  <div className="p-5 bg-green-50 rounded-xl border border-green-200">
                    <div className="flex items-center space-x-2 mb-2">
                      <Info className="w-5 h-5 text-green-600" />
                      <p className="text-sm text-green-800 font-semibold">Work Description</p>
                    </div>
                    <p className="text-gray-700 leading-relaxed">{selectedClaim.description}</p>
                  </div>
                </div>

                {/* Approval Progress */}
                <div className="border-t pt-6">
                  <h4 className="font-bold text-xl mb-5 text-gray-900 flex items-center">
                    <CheckCircle className="w-6 h-6 mr-2 text-purple-600" />
                    Approval Progress
                  </h4>
                  <div className="space-y-4">
                    <div className="flex justify-between items-center p-4 rounded-lg bg-gray-50 border border-gray-200">
                      <div className="flex items-center space-x-3">
                        {selectedClaim.status.hod === "Approved" || selectedClaim.status.hod === "Submitted" ? <CheckCircle className="w-5 h-5 text-green-600" /> :
                         selectedClaim.status.hod === "Rejected" ? <XCircle className="w-5 h-5 text-red-600" /> :
                         <Clock3 className="w-5 h-5 text-yellow-600" />}
                        <span className="text-sm font-semibold text-gray-900">HOD Approval</span>
                      </div>
                      <div className={`px-2.5 py-1 rounded-full text-xs font-medium border ${getStatusColor(selectedClaim.status.hod)}`}>
                        {selectedClaim.status.hod}
                      </div>
                    </div>

                    <div className="flex justify-between items-center p-4 rounded-lg bg-gray-50 border border-gray-200">
                      <div className="flex items-center space-x-3">
                        {selectedClaim.status.ceo === "Approved" ? <CheckCircle className="w-5 h-5 text-green-600" /> :
                         selectedClaim.status.ceo === "Rejected" ? <XCircle className="w-5 h-5 text-red-600" /> :
                         <Clock3 className="w-5 h-5 text-yellow-600" />}
                        <span className="text-sm font-semibold text-gray-900">CEO Approval</span>
                      </div>
                      <div className={`px-2.5 py-1 rounded-full text-xs font-medium border ${getStatusColor(selectedClaim.status.ceo)}`}>
                        {selectedClaim.status.ceo}
                      </div>
                    </div>

                    <div className="flex justify-between items-center p-4 rounded-lg bg-gray-50 border border-gray-200">
                      <div className="flex items-center space-x-3">
                        {selectedClaim.status.admin === "Acknowledged" ? <CheckCircle className="w-5 h-5 text-green-600" /> :
                         <Clock3 className="w-5 h-5 text-yellow-600" />}
                        <span className="text-sm font-semibold text-gray-900">Admin Acknowledgement</span>
                      </div>
                      <div className={`px-2.5 py-1 rounded-full text-xs font-medium border ${getStatusColor(selectedClaim.status.admin)}`}>
                        {selectedClaim.status.admin}
                      </div>
                    </div>
                  </div>
                </div>

                {selectedClaim.remarks && (
                  <div className="p-5 bg-red-50 rounded-xl border-2 border-red-200">
                    <div className="flex items-center space-x-2 mb-2">
                      <AlertCircle className="w-5 h-5 text-red-600" />
                      <p className="text-sm text-red-800 font-semibold">Rejection Remarks</p>
                    </div>
                    <p className="text-gray-700 leading-relaxed">{selectedClaim.remarks}</p>
                  </div>
                )}

                {canTakeAction(selectedClaim) && (
                  <Button 
                    className="w-full py-6 text-base bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700"
                    onClick={() => {
                      setShowApprovalDialog(selectedClaim);
                      setSelectedClaim(null);
                      setApprovalAction(null);
                      setRemarks("");
                    }}
                  >
                    <CheckCircle className="w-5 h-5 mr-2" />
                    Take Action on This Claim
                  </Button>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Approval/Rejection Dialog */}
        <Dialog open={!!showApprovalDialog} onOpenChange={() => {
          setShowApprovalDialog(null);
          setApprovalAction(null);
          setRemarks("");
          setError(null);
        }}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center text-purple-900 text-xl">
                <CheckCircle className="w-6 h-6 mr-2" />
               {showApprovalDialog && getCurrentStage(showApprovalDialog) === "admin" ? "Acknowledge" : "Approve/Reject"} Compensatory Claim
              </DialogTitle>
              <DialogDescription className="text-gray-600">
                Review the claim details and take appropriate action
              </DialogDescription>
            </DialogHeader>
            
            {showApprovalDialog && (
              <div className="space-y-5">
                {/* Claim Summary */}
                <div className="p-5 bg-gray-50 rounded-xl border border-gray-200">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-gray-500">Employee</p>
                      <p className="font-semibold text-gray-900">{showApprovalDialog.name}</p>
                      <p className="text-sm text-gray-600">{showApprovalDialog.employeeId}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Department</p>
                      <p className="font-semibold text-gray-900 text-sm">{getDepartmentNames(showApprovalDialog.department)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Work Date</p>
                      <p className="font-semibold text-gray-900">{formatDate(showApprovalDialog.date)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Hours</p>
                      <p className="font-semibold text-gray-900">{showApprovalDialog.hours} hours</p>
                    </div>
                  </div>
                  <div className="mt-3 pt-3 border-t border-gray-200">
                    <p className="text-xs text-gray-500 mb-1">Project</p>
                    <p className="font-semibold text-gray-900">{showApprovalDialog.projectName}</p>
                  </div>
                  <div className="mt-3">
                    <p className="text-xs text-gray-500 mb-1">Description</p>
                    <p className="text-sm text-gray-700">{showApprovalDialog.description}</p>
                  </div>
                </div>

           {!approvalAction && (
  <div className="space-y-3">
    <p className="font-semibold text-gray-900">Select Action:</p>
    <div className="grid grid-cols-2 gap-3">
   {(() => {
  const stage = getCurrentStage(showApprovalDialog);
  const action = stage === "admin" ? "Acknowledged" : "Approved";
  const label = stage === "admin" ? "Acknowledge" : "Approve";
  const desc = stage === "admin" 
    ? "Finalize & Add to Paid Leave" 
    : "Grant leave immediately";

  return (
    <Button
      className="h-20 bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700"
      onClick={() => setApprovalAction(action)}
    >
      <CheckCircle className="w-6 h-6 mr-2" />
      <div className="text-left">
        <div className="font-bold">{label}</div>
        <div className="text-xs opacity-90">{desc}</div>
      </div>
    </Button>
  );
})()}
      <Button
        variant="destructive"
        className="h-20"
        onClick={() => setApprovalAction("Rejected")}
      >
        <XCircle className="w-6 h-6 mr-2" />
        <div className="text-left">
          <div className="font-bold">Reject</div>
          <div className="text-xs opacity-90">Decline this claim</div>
        </div>
      </Button>
    </div>
  </div>
)}

                {/* Remarks for Rejection */}
                {approvalAction === "Rejected" && (
                  <div>
                    <Label htmlFor="remarks" className="text-red-700 font-semibold text-sm">
                      Rejection Remarks *
                    </Label>
                    <Textarea
                      id="remarks"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Please provide a reason for rejection..."
                      rows={4}
                      className="mt-2"
                    />
                  </div>
                )}

                {/* Confirmation for other actions */}
                {approvalAction && approvalAction !== "Rejected" && (
                  <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                    <p className="text-sm text-green-800">
                      <CheckCircle className="w-4 h-4 inline mr-1.5" />
                    You are about to <strong>
  {approvalAction === "Acknowledged" ? "acknowledge" : "approve"}
</strong> this claim.
{approvalAction === "Acknowledged" && " This will add compensatory leave to the employee's account."}
                    </p>
                  </div>
                )}

                {error && (
                  <div className="p-4 bg-red-50 border border-red-200 rounded-xl">
                    <p className="text-sm text-red-600 font-medium">{error}</p>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex justify-end space-x-3 pt-2">
                  {approvalAction ? (
                    <>
                      <Button 
                        variant="outline" 
                        onClick={() => {
                          setApprovalAction(null);
                          setRemarks("");
                          setError(null);
                        }}
                        className="px-6"
                      >
                        Back
                      </Button>
                      <Button 
                        onClick={handleApproval}
                        disabled={approvalAction === "Rejected" && !remarks.trim()}
                        className={approvalAction === "Rejected" ? "px-6 bg-red-600 hover:bg-red-700" : "px-6 bg-green-600 hover:bg-green-700"}
                      >
                        {approvalAction === "Rejected" ? <XCircle className="w-4 h-4 mr-2" /> : <CheckCircle className="w-4 h-4 mr-2" />}
                        Confirm {approvalAction}
                      </Button>
                    </>
                  ) : (
                    <Button 
                      variant="outline" 
                      onClick={() => {
                        setShowApprovalDialog(null);
                        setApprovalAction(null);
                        setRemarks("");
                        setError(null);
                      }}
                      className="px-6"
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </ContentLayout>
  );
}

export default CompensatoryClaimsList;