// ODApprovals.jsx
import React, { useState, useEffect, useContext, useCallback } from "react";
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
import { SearchIcon } from "lucide-react";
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
  console.log("AuthContext user:", user); // Debug user object
  const [odRecords, setOdRecords] = useState([]);
  const [filters, setFilters] = useState({
    employeeId: "",
    fromDate: "",
    toDate: "",
  });
  const [tempFilters, setTempFilters] = useState({
    employeeId: "",
    fromDate: "",
    toDate: "",
  });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedOD, setSelectedOD] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [activeTab, setActiveTab] = useState("pending");
  const [showActionModal, setShowActionModal] = useState(null);
  console.log("ShowActionModal state:", showActionModal); // Debug modal state
  const [actionReason, setActionReason] = useState("");
  const [undoMode, setUndoMode] = useState({});

  const formatDate = (dateString) => {
    if (!dateString) return "N/A";
    const date = new Date(dateString);
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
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

  const fetchODApprovals = useCallback(async () => {
    console.log("Fetching OD approvals with params:", { activeTab, filters, currentPage, itemsPerPage }); // Debug
    setLoading(true);
    setError(null);
    try {
      const params = {
        type: activeTab,
        employeeId: filters.employeeId,
        fromDate: filters.fromDate,
        toDate: filters.toDate,
        page: currentPage,
        limit: itemsPerPage,
      };
      const res = await api.get("/od/my-approvals", { params });
      console.log("API response:", res.data); // Debug API response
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
      console.error("Error fetching OD approvals:", err); // Debug error
      setError(err.response?.data?.message || "Failed to fetch OD approvals. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters, currentPage, itemsPerPage]);

  useEffect(() => {
    if (user) {
      fetchODApprovals();
    } else {
      console.log("User not available, skipping fetch"); // Debug
    }
  }, [user, fetchODApprovals]);

  const handleFilterChange = (name, value) => {
    setTempFilters((prev) => ({ ...prev, [name]: value }));
  };

  const applyFilters = () => {
    setFilters(tempFilters);
    setCurrentPage(1);
    fetchODApprovals();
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
  
  // Only return true if user is actually HR (employeeId '123456')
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
  
  // Map frontend actions to backend actions based on user level
  let requestedStatus = action;
  
  // Only map to 'acknowledge' if user is truly HR final level
  if (action === 'approve' && isHRFinal) {
    requestedStatus = 'acknowledge';
  } else if (action === 'reject' && isHRFinal) {
    toast.error("HR can only acknowledge or undo at final level.");
    return;
  }

  // For non-HR final level, ensure we're not sending 'acknowledge'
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

  return (
    <ContentLayout>
      <Card className="w-full max-w-7xl mx-auto shadow-lg">
        <CardContent className="p-6">
          <h1 className="text-2xl font-bold mb-6">OD Approvals</h1>

          <div className="flex flex-wrap gap-4 mb-6">
            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="employeeId">Employee ID</Label>
              <Input
                id="employeeId"
                value={tempFilters.employeeId}
                onChange={(e) => handleFilterChange("employeeId", e.target.value)}
                placeholder="Enter Employee ID"
                className="mt-1"
              />
            </div>
            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="fromDate">From Date</Label>
              <Input
                id="fromDate"
                type="date"
                value={tempFilters.fromDate}
                onChange={(e) => handleFilterChange("fromDate", e.target.value)}
                className="mt-1 w-full"
              />
            </div>
            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="toDate">To Date</Label>
              <Input
                id="toDate"
                type="date"
                value={tempFilters.toDate}
                onChange={(e) => handleFilterChange("toDate", e.target.value)}
                className="mt-1 w-full"
              />
            </div>
            <Button onClick={applyFilters} className="self-end h-10 mt-6">
              <SearchIcon className="mr-2 h-4 w-4" /> Apply Filters
            </Button>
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
                <SimpleTabsContent value="pending" active={activeTab === "pending"}>
                  {loading ? (
                    <p>Loading...</p>
                  ) : error ? (
                    <p className="text-red-500">{error}</p>
                  ) : (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
                      <h2 className="text-xl font-semibold mb-4">Pending Gatepass Approvals</h2>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Employee Name</TableHead>
                            <TableHead>OD Type</TableHead>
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
                                  <TableCell>{formatDate(od.dateOut)}</TableCell>
                                  <TableCell>{od.purpose}</TableCell>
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
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setSelectedOD(od)}
                                      className="mr-2"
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
          className="mr-2 bg-green-600 text-white"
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
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                        </TableBody>
                      </Table>

                      <h2 className="text-xl font-semibold mb-4 mt-8">Pending OD Approvals</h2>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Employee Name</TableHead>
                            <TableHead>OD Type</TableHead>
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
                                  <TableCell>{formatDate(od.dateOut)}</TableCell>
                                  <TableCell>{od.purpose}</TableCell>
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
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setSelectedOD(od)}
                                      className="mr-2"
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
          className="mr-2 bg-green-600 text-white"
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
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                        </TableBody>
                      </Table>
                    </motion.div>
                  )}
                </SimpleTabsContent>
                <SimpleTabsContent value="past" active={activeTab === "past"}>
                  {loading ? (
                    <p>Loading...</p>
                  ) : error ? (
                    <p className="text-red-500">{error}</p>
                  ) : (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Employee Name</TableHead>
                            <TableHead>OD Type</TableHead>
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
                                <TableCell>{formatDate(od.dateOut)}</TableCell>
                                <TableCell>{od.purpose}</TableCell>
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
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setSelectedOD(od)}
                                    className="mr-2"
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
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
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
{/* OD Details Dialog with Punch Times */}
<Dialog open={!!selectedOD} onOpenChange={() => setSelectedOD(null)}>
  <DialogContent className="max-w-2xl p-6 max-h-[85vh] overflow-y-auto">
    <DialogHeader>
      <DialogTitle className="text-2xl font-bold">OD Request Details</DialogTitle>
      <DialogDescription>Complete information about the OD request</DialogDescription>
    </DialogHeader>
    
    {selectedOD && (() => {
      // Remove duplicate punch times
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

      const formatDateTime = (date) => {
        if (!date) return "N/A";
        return new Date(date).toLocaleString('en-IN', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        });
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

          {/* OD Details */}
          <div className="bg-blue-50 p-4 rounded-lg">
            <h3 className="font-semibold text-lg mb-3 text-blue-700">OD Details</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-sm text-blue-600">OD Type:</span>
                <p className="font-medium">
                  {selectedOD.odType} {selectedOD.subtype ? `(${selectedOD.subtype})` : ""}
                </p>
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
                
                {/* ADD THIS APPROVER NAME DISPLAY */}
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