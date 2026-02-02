import React, { useState, useEffect, useContext, useMemo } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Skeleton } from '../components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { AuthContext } from '../context/AuthContext';
import { Loader2, Eye, RotateCcw } from 'lucide-react';
import ContentLayout from './ContentLayout';
import toast from 'react-hot-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog';
import {
  Alert,
  AlertDescription,
} from '../components/ui/alert';

function ODFlowSetup() {
  const { user, loading: authLoading } = useContext(AuthContext);
  const navigate = useNavigate();
  const [employees, setEmployees] = useState([]);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  
  const flowKeys = ['hour', 'single_local', 'single_outstation', 'multiple_local', 'multiple_outstation', 'gatepass'];
  
  // ✅ Store original flows for reset
  const [originalFlows, setOriginalFlows] = useState({});
  const [odFlows, setOdFlows] = useState(
    flowKeys.reduce((acc, key) => ({ 
      ...acc, 
      [key]: { 
        odType: key === 'hour' ? 'hour' : key === 'gatepass' ? 'gatepass' : key.split('_')[0], 
        subtype: key === 'hour' || key === 'gatepass' ? null : key.split('_')[1], 
        approvalChain: [] 
      } 
    }), {})
  );
  
  const [approverSearch, setApproverSearch] = useState(
    flowKeys.reduce((acc, key) => ({ ...acc, [key]: [] }), {})
  );
  
  // ✅ BATCH MODE STATES
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [selectedEmployees, setSelectedEmployees] = useState(new Set());
  
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewDetails, setViewDetails] = useState(null);

// ✅ Filter out CEO/Admin from MAIN LIST only (not from approver selection)
const mainListEmployees = useMemo(() => {
  return employees.filter(emp => 
    !(emp.name === "Dr. Manvjeet" && emp.employeeId === "23005") && 
    !(emp.name === "HR" && emp.employeeId === "123456")
  );
}, [employees]);

// ✅ Filtered employees with search (for main list)
const filteredMainListEmployees = useMemo(() => {
  return mainListEmployees.filter(emp => 
    (emp.name?.toLowerCase() || '').includes(searchTerm.toLowerCase()) || 
    (emp.employeeId?.toLowerCase() || '').includes(searchTerm.toLowerCase())
  );
}, [mainListEmployees, searchTerm]);

 const groupByDepartment = () => {
  const grouped = {};
  
  filteredMainListEmployees.forEach(emp => {  // ✅ Changed from filteredVisibleEmployees
    const deptId = emp.department?._id || 'no-department';
    const deptName = emp.department?.name || 'No Department';
    
    if (!grouped[deptId]) {
      grouped[deptId] = {
        departmentId: deptId,
        departmentName: deptName,
        employees: []
      };
    }
    
    grouped[deptId].employees.push(emp);
  });
  
  return Object.values(grouped);
};
const getVisibleDeptEmployees = (deptId) => {
  return filteredMainListEmployees.filter(emp => emp.department?._id === deptId);  // ✅ Changed
};

  // ✅ Batch selection helpers
  const toggleEmployeeSelection = (employeeId) => {
    setSelectedEmployees(prev => {
      const newSet = new Set(prev);
      if (newSet.has(employeeId)) {
        newSet.delete(employeeId);
      } else {
        newSet.add(employeeId);
      }
      return newSet;
    });
  };

  const selectAllInDepartment = (deptId) => {
    const deptEmployees = getVisibleDeptEmployees(deptId);
    setSelectedEmployees(prev => {
      const newSet = new Set(prev);
      deptEmployees.forEach(emp => newSet.add(emp._id));
      return newSet;
    });
  };

  const deselectAllInDepartment = (deptId) => {
    const deptEmployees = getVisibleDeptEmployees(deptId);
    setSelectedEmployees(prev => {
      const newSet = new Set(prev);
      deptEmployees.forEach(emp => newSet.delete(emp._id));
      return newSet;
    });
  };

  const isAllSelectedInDepartment = (deptId) => {
    const deptEmployees = getVisibleDeptEmployees(deptId);
    if (deptEmployees.length === 0) return false;
    return deptEmployees.every(emp => selectedEmployees.has(emp._id));
  };

  const formatEmployeeDetails = (emp) => {
    return [
      { label: 'Name', value: emp?.name || 'N/A' },
      { label: 'Employee ID', value: emp?.employeeId || 'N/A' },
      { label: 'Department', value: emp?.department?.name || 'N/A' },
      { label: 'Designation', value: emp?.designation || 'N/A' },
      { label: 'Date of Joining', value: emp?.dateOfJoining ? new Date(emp.dateOfJoining).toLocaleDateString() : 'N/A' },
    ];
  };

  useEffect(() => {
    const fetchEmployees = async () => {
      if (authLoading) return;
      if (!user) {
        navigate('/login');
        return;
      }

      setLoading(true);
      setError('');
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          throw new Error('No authentication token found');
        }

        const response = await axios.get(`${import.meta.env.VITE_APP_API_URL}/employees`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        
        if (Array.isArray(response.data)) {
          // ✅ Normalize department field
          const normalizedEmployees = response.data.map(emp => ({
            ...emp,
            department: Array.isArray(emp.department) && emp.department.length > 0
              ? emp.department[0]
              : emp.department
          }));
          setEmployees(normalizedEmployees);
        } else {
          console.error('API response is not an array:', response.data);
          setEmployees([]);
          setError('Invalid data received from server');
        }
      } catch (err) {
        console.error('Error fetching employees:', err);
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.removeItem('token');
          navigate('/login');
          setError('Authentication failed. Please log in again.');
        } else {
          setError(err.response?.data?.message || 'Failed to fetch employees');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchEmployees();
  }, [authLoading, user, navigate]);

  // ✅ IMPROVED: Non-destructive edit - populate approvers for SINGLE mode
  const handleEdit = (emp) => {
    const currentFlows = emp.odApprovalFlows || [];
    
    // Initialize with empty flows
    const initializedFlows = flowKeys.reduce((acc, key) => ({
      ...acc,
      [key]: { 
        odType: key === 'hour' ? 'hour' : key === 'gatepass' ? 'gatepass' : key.split('_')[0], 
        subtype: key === 'hour' || key === 'gatepass' ? null : key.split('_')[1], 
        approvalChain: [] 
      }
    }), {});
    
    // ✅ Populate with existing flows WITH approver IDs
    currentFlows.forEach(flow => {
      const key = flow.odType === 'hour' ? 'hour' : flow.odType === 'gatepass' ? 'gatepass' : `${flow.odType}_${flow.subtype}`;
      if (initializedFlows[key]) {
        initializedFlows[key] = {
          ...flow,
          approvalChain: flow.approvalChain
            .sort((a, b) => a.level - b.level)
            .map(c => ({
              level: c.level,
              approver: typeof c.approver === 'object' ? c.approver._id : c.approver
            }))
        };
      }
    });
    
    // Store original for reset
    setOriginalFlows(JSON.parse(JSON.stringify(initializedFlows)));
    setOdFlows(initializedFlows);
    
    // Initialize search states
    setApproverSearch(flowKeys.reduce((acc, key) => ({ 
      ...acc, 
      [key]: Array(initializedFlows[key].approvalChain.length).fill('') 
    }), {}));
    
    setSelectedEmployee(emp._id);
    setError('');
  };

  // ✅ FIX: BATCH EDIT - Calculate common flows from selected employees
  const handleBatchEdit = () => {
    if (selectedEmployees.size === 0) {
      toast.error('No employees selected');
      return;
    }

    console.log('🔍 Calculating common flows for batch mode...');
    
    // Get selected employee objects
    const selectedEmpObjects = employees.filter(emp => selectedEmployees.has(emp._id));
    
    if (selectedEmpObjects.length === 0) {
      toast.error('Selected employees not found');
      return;
    }

    // ✅ CALCULATE COMMON FLOWS (intersection of all selected employees' flows)
    const commonFlows = flowKeys.reduce((acc, key) => {
      acc[key] = { 
        odType: key === 'hour' ? 'hour' : key === 'gatepass' ? 'gatepass' : key.split('_')[0], 
        subtype: key === 'hour' || key === 'gatepass' ? null : key.split('_')[1], 
        approvalChain: [] 
      };
      return acc;
    }, {});

    // Find common approval chains (if all selected employees have the same chain for a flow type)
    flowKeys.forEach(flowKey => {
      const chains = [];
      
      selectedEmpObjects.forEach(emp => {
        const empFlows = emp.odApprovalFlows || [];
        const matchingFlow = empFlows.find(flow => {
          if (flowKey === 'hour') return flow.odType === 'hour';
          if (flowKey === 'gatepass') return flow.odType === 'gatepass';
          const [type, subtype] = flowKey.split('_');
          return flow.odType === type && flow.subtype === subtype;
        });
        
        if (matchingFlow) {
          chains.push(matchingFlow.approvalChain);
        }
      });

      // ✅ If ALL selected employees have the SAME chain, populate it
      if (chains.length === selectedEmpObjects.length) {
        // Check if all chains are identical
        const firstChain = JSON.stringify(chains[0].map(c => ({
          level: c.level,
          approver: typeof c.approver === 'object' ? c.approver._id : c.approver
        })));
        
        const allIdentical = chains.every(chain => {
          const chainStr = JSON.stringify(chain.map(c => ({
            level: c.level,
            approver: typeof c.approver === 'object' ? c.approver._id : c.approver
          })));
          return chainStr === firstChain;
        });

        if (allIdentical) {
          commonFlows[flowKey].approvalChain = chains[0]
            .sort((a, b) => a.level - b.level)
            .map(c => ({
              level: c.level,
              approver: typeof c.approver === 'object' ? c.approver._id : c.approver
            }));
          
          console.log(`✅ Common flow found for ${flowKey}:`, commonFlows[flowKey].approvalChain.length, 'levels');
        } else {
          console.log(`⚠️ ${flowKey}: Employees have different approval chains, leaving empty`);
        }
      }
    });

    setOriginalFlows(JSON.parse(JSON.stringify(commonFlows)));
    setOdFlows(commonFlows);
    setApproverSearch(flowKeys.reduce((acc, key) => ({ 
      ...acc, 
      [key]: Array(commonFlows[key].approvalChain.length).fill('') 
    }), {}));
    setSelectedEmployee('batch');
    setError('');
    
    console.log('✅ Batch edit initialized with common flows');
  };

  const handleResetFlow = (flowKey) => {
    if (!originalFlows[flowKey]) return;
    
    setOdFlows(prev => ({
      ...prev,
      [flowKey]: JSON.parse(JSON.stringify(originalFlows[flowKey]))
    }));
    
    setApproverSearch(prev => ({
      ...prev,
      [flowKey]: Array(originalFlows[flowKey].approvalChain.length).fill('')
    }));
    
    toast.success(`Reset ${getFlowTitle(flowKey)} to original state`);
  };

  const handleResetAll = () => {
    setOdFlows(JSON.parse(JSON.stringify(originalFlows)));
    setApproverSearch(flowKeys.reduce((acc, key) => ({ 
      ...acc, 
      [key]: Array(originalFlows[key]?.approvalChain?.length || 0).fill('') 
    }), {}));
    toast.success('Reset all flows to original state');
  };

  const handleAddLevel = (flowKey) => {
    setOdFlows(prev => {
      const flow = { ...prev[flowKey] };
      const maxLevel = flow.approvalChain.length > 0 ? Math.max(...flow.approvalChain.map(c => c.level)) : 0;
      flow.approvalChain.push({ level: maxLevel + 1, approver: '' });
      return { ...prev, [flowKey]: flow };
    });
    setApproverSearch(prev => ({ ...prev, [flowKey]: [...prev[flowKey], ''] }));
  };

  const handleRemoveLevel = (flowKey, level) => {
    setOdFlows(prev => {
      const flow = { ...prev[flowKey] };
      flow.approvalChain = flow.approvalChain
        .filter(c => c.level !== level)
        .map((c, idx) => ({ ...c, level: idx + 1 }));
      return { ...prev, [flowKey]: flow };
    });
    setApproverSearch(prev => {
      const searches = [...prev[flowKey]];
      searches.splice(level - 1, 1);
      return { ...prev, [flowKey]: searches };
    });
  };

  const handleChangeApprover = (flowKey, level, approverId) => {
    setOdFlows(prev => {
      const flow = { ...prev[flowKey] };
      const chainItem = flow.approvalChain.find(c => c.level === level);
      if (chainItem) chainItem.approver = approverId;
      return { ...prev, [flowKey]: flow };
    });
  };

const handleCopyFromAbove = (flowKey) => {
  const index = flowKeys.indexOf(flowKey);
  if (index > 0) {
    const prevKey = flowKeys[index - 1];
    
    // ✅ FIX: Get the approval chain from odFlows state (not from prev)
    setOdFlows(prev => {
      const copiedChain = prev[prevKey].approvalChain.map(c => ({ ...c }));
      
      return {
        ...prev,
        [flowKey]: { 
          ...prev[flowKey], 
          approvalChain: copiedChain
        }
      };
    });
    
    // ✅ FIX: Get the chain length from current odFlows state
    const chainLength = odFlows[prevKey].approvalChain.length;
    setApproverSearch(prev => ({ 
      ...prev, 
      [flowKey]: Array(chainLength).fill('')
    }));
    
    toast.success(`Copied approval chain from ${getFlowTitle(prevKey)}`);
  }
};

  const validateFlows = () => {
    for (const [key, flow] of Object.entries(odFlows)) {
      if (flow.approvalChain.length === 0) continue;
      if (flow.approvalChain.some(c => !c.approver)) {
        return `Missing approver in ${key.replace('_', ' ')} flow`;
      }
      const approverIds = flow.approvalChain.map(c => c.approver);
      if (new Set(approverIds).size !== approverIds.length) {
        return `Duplicate approvers in ${key.replace('_', ' ')} flow`;
      }
      
      // ✅ Prevent self-approval (for single mode)
      if (selectedEmployee !== 'batch' && approverIds.some(id => id === selectedEmployee)) {
        return `Self-approval not allowed in ${key.replace('_', ' ')} flow`;
      }
    }
    return null;
  };

  // ✅ SINGLE EMPLOYEE SUBMIT
  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateFlows();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    try {
      const token = localStorage.getItem('token');
      
      const flowsArray = Object.values(odFlows)
        .map(flow => ({
          ...flow,
          approvalChain: flow.approvalChain.filter(c => c.approver)
        }))
        .filter(flow => flow.approvalChain.length > 0);
      
      await axios.patch(
        `${import.meta.env.VITE_APP_API_URL}/employees/${selectedEmployee}/od-flows`, 
        { odApprovalFlows: flowsArray }, 
        { headers: { Authorization: `Bearer ${token}` } }
      );
      
      toast.success('OD flows updated successfully!');
      
      const response = await axios.get(`${import.meta.env.VITE_APP_API_URL}/employees`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      
      const normalizedEmployees = response.data.map(emp => ({
        ...emp,
        department: Array.isArray(emp.department) && emp.department.length > 0
          ? emp.department[0]
          : emp.department
      }));
      setEmployees(normalizedEmployees);
      
      setSelectedEmployee(null);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update OD flows');
    } finally {
      setSaving(false);
    }
  };

  // ✅ BATCH SUBMIT
  const handleBatchUpdate = async (e) => {
    e.preventDefault();
    
    if (selectedEmployees.size === 0) {
      setError('No employees selected');
      toast.error('No employees selected');
      return;
    }

    const validationError = validateFlows();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    const results = { success: [], failed: [] };

    try {
      const token = localStorage.getItem('token');
      
      const flowsArray = Object.values(odFlows)
        .map(flow => ({
          ...flow,
          approvalChain: flow.approvalChain.filter(c => c.approver)
        }))
        .filter(flow => flow.approvalChain.length > 0);

      for (const employeeId of selectedEmployees) {
        try {
          await axios.patch(
            `${import.meta.env.VITE_APP_API_URL}/employees/${employeeId}/od-flows`,
            { odApprovalFlows: flowsArray },
            { headers: { Authorization: `Bearer ${token}` } }
          );
          
          const emp = employees.find(e => e._id === employeeId);
          results.success.push(emp?.name || employeeId);
        } catch (err) {
          const emp = employees.find(e => e._id === employeeId);
          results.failed.push({
            name: emp?.name || employeeId,
            error: err.response?.data?.message || 'Update failed'
          });
        }
      }

      if (results.success.length > 0) {
        toast.success(`✅ Updated ${results.success.length} employees successfully!`);
      }
      if (results.failed.length > 0) {
        toast.error(`❌ Failed to update ${results.failed.length} employees`);
      }

      // Refresh
      const response = await axios.get(`${import.meta.env.VITE_APP_API_URL}/employees`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      
      const normalizedEmployees = response.data.map(emp => ({
        ...emp,
        department: Array.isArray(emp.department) && emp.department.length > 0
          ? emp.department[0]
          : emp.department
      }));
      setEmployees(normalizedEmployees);

      setSelectedEmployee(null);
      setSelectedEmployees(new Set());
      setError('');
    } catch (err) {
      setError('Batch update failed');
    } finally {
      setSaving(false);
    }
  };

 const getAvailableEmployees = (flowKey, index) => {
  return employees.filter(emp => {  // ✅ Uses FULL employees list (including 23005 and 123456)
    // ✅ For batch mode, exclude all selected employees
    if (selectedEmployee === 'batch' && selectedEmployees.has(emp._id)) return false;
    
    // For single mode, exclude the employee being edited
    if (selectedEmployee !== 'batch' && emp._id === selectedEmployee) return false;
    
    const chain = odFlows[flowKey].approvalChain;
    return !chain.slice(0, index).some(c => c.approver === emp._id);
  });
};

  const getFlowTitle = (flowKey) => {
    if (flowKey === 'hour') return 'Hour-Based OD';
    if (flowKey === 'gatepass') return 'Gate Pass';
    const [type, sub] = flowKey.split('_');
    return `${type.charAt(0).toUpperCase() + type.slice(1)} Day OD - ${sub.charAt(0).toUpperCase() + sub.slice(1)}`;
  };

  const isFlowModified = (flowKey) => {
    if (!originalFlows[flowKey]) return false;
    return JSON.stringify(odFlows[flowKey]) !== JSON.stringify(originalFlows[flowKey]);
  };

  return (
    <ContentLayout title="OD Flow Setup">
      <div className="max-w-full mx-auto px-4">
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-6"
          >
            {error}
          </motion.div>
        )}

        {/* ✅ IMPROVED: Full-width layout for batch mode toggle */}
        <div className="flex items-center justify-between mb-4 p-4 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg shadow-sm border border-blue-200">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3">
              <input
                id="batchMode"
                type="checkbox"
                checked={isBatchMode}
                onChange={(e) => {
                  setIsBatchMode(e.target.checked);
                  if (!e.target.checked) {
                    setSelectedEmployees(new Set());
                  }
                }}
                className="h-5 w-5 cursor-pointer rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <Label htmlFor="batchMode" className="cursor-pointer font-semibold text-lg text-gray-700">
                Bulk Updation Mode 
                {isBatchMode && selectedEmployees.size > 0 && (
                  <span className="ml-2 inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-600 text-white">
                    {selectedEmployees.size} selected
                  </span>
                )}
              </Label>
            </div>
          </div>
          
          {isBatchMode && selectedEmployees.size > 0 && (
            <div className="flex gap-3">
              <Button
                onClick={() => setSelectedEmployees(new Set())}
                variant="outline"
                size="sm"
                className="border-gray-300 hover:bg-gray-50"
              >
                Clear Selection
              </Button>
              <Button
                onClick={handleBatchEdit}
                className="bg-green-600 text-white hover:bg-green-700 shadow-md"
                size="sm"
              >
                <span className="mr-2">📝</span>
                Update {selectedEmployees.size} Selected
              </Button>
            </div>
          )}
        </div>
        
        {/* ✅ IMPROVED: Full-width search bar */}
        <div className="mb-6">
          <Label htmlFor="search" className="text-base font-semibold mb-2 block">Search Employees</Label>
          <Input
            id="search"
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by name or ID..."
            className="w-full max-w-2xl h-11 text-base"
          />
        </div>
        
        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5 }}
            className="w-full"
          >
            {isBatchMode ? (
              // ✅ IMPROVED: Full-width batch mode layout
              <div className="space-y-6 w-full">
                {groupByDepartment().map(group => {
                  const allSelected = isAllSelectedInDepartment(group.departmentId);
                  
                  return (
                    <div key={group.departmentId} className="border rounded-lg overflow-hidden shadow-md w-full">
                      <div className="flex items-center justify-between bg-gradient-to-r from-blue-100 to-blue-50 p-4 border-b">
                        <h3 className="font-bold text-xl text-blue-900">
                          {group.departmentName} ({group.employees.length} employees)
                        </h3>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (allSelected) {
                              deselectAllInDepartment(group.departmentId);
                            } else {
                              selectAllInDepartment(group.departmentId);
                            }
                          }}
                          className={allSelected ? 'bg-blue-600 text-white hover:bg-blue-700 border-blue-600' : 'border-gray-300'}
                        >
                          {allSelected ? '✓ All Selected' : 'Select All'}
                        </Button>
                      </div>
                      
                      <div className="overflow-x-auto">
                        <Table className="w-full">
                          <TableHeader>
                            <TableRow className="bg-gray-50">
                              <TableHead className="w-16">
                                <input 
                                  type="checkbox" 
                                  className="h-5 w-5 cursor-pointer rounded border-gray-300 text-blue-600" 
                                  checked={allSelected}
                                  onChange={() => {
                                    if (allSelected) {
                                      deselectAllInDepartment(group.departmentId);
                                    } else {
                                      selectAllInDepartment(group.departmentId);
                                    }
                                  }}
                                />
                              </TableHead>
                              <TableHead className="text-base font-semibold">Name</TableHead>
                              <TableHead className="text-base font-semibold">Employee ID</TableHead>
                              <TableHead className="text-base font-semibold">Current OD Flows</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {group.employees.map(emp => (
                              <TableRow 
                                key={emp._id}
                                className={selectedEmployees.has(emp._id) ? 'bg-blue-50 border-l-4 border-l-blue-500' : 'hover:bg-gray-50'}
                              >
                                <TableCell className="py-4">
                                  <input
                                    type="checkbox"
                                    checked={selectedEmployees.has(emp._id)}
                                    onChange={() => toggleEmployeeSelection(emp._id)}
                                    className="h-5 w-5 cursor-pointer rounded border-gray-300 text-blue-600"
                                  />
                                </TableCell>
                                <TableCell className="font-medium text-base py-4">{emp.name || 'N/A'}</TableCell>
                                <TableCell className="text-base py-4">{emp.employeeId || 'N/A'}</TableCell>
                                <TableCell className="py-4">
                                  {emp.odApprovalFlows && emp.odApprovalFlows.length > 0 ? (
                                    <div className="space-y-2">
                                      {emp.odApprovalFlows.map((flow, fIdx) => (
                                        <div key={fIdx} className="text-sm bg-gray-100 px-3 py-2 rounded-md">
                                          <span className="font-semibold text-blue-700">
                                            {flow.odType.charAt(0).toUpperCase() + flow.odType.slice(1)}
                                            {flow.subtype ? ` - ${flow.subtype}` : ''}:
                                          </span>{' '}
                                          <span className="text-gray-600">{flow.approvalChain.length} level(s)</span>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-gray-400 italic">Not set</span>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              // ✅ IMPROVED: Full-width normal mode layout
              <div className="w-full overflow-x-auto">
                <Table className="w-full border-collapse">
                  <TableHeader className="bg-gradient-to-r from-gray-100 to-gray-50">
                    <TableRow>
                      <TableHead className="border-b p-4 text-left text-base font-semibold">Name</TableHead>
                      <TableHead className="border-b p-4 text-left text-base font-semibold">Employee ID</TableHead>
                      <TableHead className="border-b p-4 text-left text-base font-semibold">OD Flows</TableHead>
                      <TableHead className="border-b p-4 text-left text-base font-semibold">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredMainListEmployees.map(emp => (  // ✅ Changed from filteredVisibleEmployees
    <TableRow key={emp._id} className="hover:bg-gray-50 transition-colors">
                        <TableCell className="border-b p-4 font-medium text-base">{emp.name || 'N/A'}</TableCell>
                        <TableCell className="border-b p-4 text-base">{emp.employeeId || 'N/A'}</TableCell>
                        <TableCell className="border-b p-4">
                          {emp.odApprovalFlows && emp.odApprovalFlows.length > 0 ? (
                            <div className="space-y-2">
                              {emp.odApprovalFlows.map((flow, fIdx) => (
                                <div key={fIdx} className="bg-blue-50 px-3 py-2 rounded-md">
                                  <h5 className="font-semibold text-sm text-blue-700">
                                    {flow.odType.charAt(0).toUpperCase() + flow.odType.slice(1)} 
                                    {flow.subtype ? ` - ${flow.subtype.charAt(0).toUpperCase() + flow.subtype.slice(1)}` : ''}
                                  </h5>
                                  <p className="text-xs text-gray-600 mt-1">
                                    {flow.approvalChain.length} level(s) set
                                  </p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-gray-400 italic">Not set</span>
                          )}
                        </TableCell>
                        <TableCell className="border-b p-4">
                          <div className="flex gap-3">
                            <Dialog>
                              <DialogTrigger asChild>
                                <Button variant="outline" size="sm" onClick={() => setViewDetails(emp)} className="hover:bg-gray-100">
                                  <Eye className="h-4 w-4 mr-2" /> View
                                </Button>
                              </DialogTrigger>
                              <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
                                <DialogHeader>
                                  <DialogTitle className="text-xl font-bold">
                                    Employee Details - {viewDetails?.name}
                                  </DialogTitle>
                                </DialogHeader>
                                <div className="space-y-6 p-4">
                                  <div className="grid grid-cols-2 gap-4">
                                    {formatEmployeeDetails(viewDetails).map((detail, idx) => (
                                      <div key={idx} className="flex justify-between p-3 bg-gray-50 rounded-md">
                                        <span className="font-medium text-gray-700">{detail.label}:</span>
                                        <span className="text-gray-900">{detail.value}</span>
                                      </div>
                                    ))}
                                  </div>
                                  <div>
                                    <h4 className="font-semibold text-lg mt-6 mb-4 text-blue-900">OD Approval Flows</h4>
                                    {viewDetails?.odApprovalFlows?.length > 0 ? (
                                      <div className="space-y-4">
                                        {viewDetails.odApprovalFlows.map((flow, fIdx) => (
                                          <div key={fIdx} className="border rounded-lg p-4 bg-blue-50">
                                            <h5 className="font-semibold text-base mb-3 text-blue-800">
                                              {flow.odType.charAt(0).toUpperCase() + flow.odType.slice(1)} 
                                              {flow.subtype ? ` - ${flow.subtype.charAt(0).toUpperCase() + flow.subtype.slice(1)}` : ''}
                                            </h5>
                                            <Table className="w-full">
                                              <TableHeader>
                                                <TableRow className="bg-gray-100">
                                                  <TableHead className="font-semibold">Level</TableHead>
                                                  <TableHead className="font-semibold">Name</TableHead>
                                                  <TableHead className="font-semibold">Employee ID</TableHead>
                                                </TableRow>
                                              </TableHeader>
                                              <TableBody>
                                                {flow.approvalChain
                                                  .sort((a, b) => a.level - b.level)
                                                  .map((c, index) => (
                                                    <TableRow key={index} className="bg-white">
                                                      <TableCell className="font-medium">{c.level}</TableCell>
                                                      <TableCell>{c.approver?.name || 'N/A'}</TableCell>
                                                      <TableCell>{c.approver?.employeeId || 'N/A'}</TableCell>
                                                    </TableRow>
                                                  ))}
                                              </TableBody>
                                            </Table>
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <p className="text-gray-500 italic">No OD flows set</p>
                                    )}
                                  </div>
                                </div>
                              </DialogContent>
                            </Dialog>
                            <Button 
                              onClick={() => handleEdit(emp)} 
                              className="bg-blue-700 text-white hover:bg-blue-800 text-sm px-4 py-2 shadow-sm"
                            >
                              Edit
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </motion.div>
        )}
        
        {/* ✅ IMPROVED: Full-width edit dialog */}
        <Dialog open={!!selectedEmployee} onOpenChange={(open) => !open && setSelectedEmployee(null)}>
          <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex justify-between items-center text-xl">
                <span>
                  {selectedEmployee === 'batch' 
                    ? `Batch Update for ${selectedEmployees.size} Employees`
                    : `Editing OD Flows for ${employees.find(e => e._id === selectedEmployee)?.name}`
                  }
                </span>
                {/* <Button 
                  type="button" 
                  onClick={handleResetAll} 
                  variant="outline" 
                  size="sm"
                  className="text-orange-600 hover:text-orange-700 hover:bg-orange-50 border-orange-300"
                >
                  <RotateCcw className="h-4 w-4 mr-2" /> Reset All
                </Button> */}
              </DialogTitle>
            </DialogHeader>
            
            {Object.keys(odFlows).some(key => isFlowModified(key)) && (
              <Alert className="bg-yellow-50 border-yellow-400 border-l-4">
                <AlertDescription className="text-yellow-800 font-medium">
                  ⚠️ You have unsaved changes. Click "Save OD Flows" to apply them.
                </AlertDescription>
              </Alert>
            )}
            
            <form onSubmit={selectedEmployee === 'batch' ? handleBatchUpdate : handleSubmit} className="space-y-6">
              {flowKeys.map(flowKey => {
                const flow = odFlows[flowKey];
                const index = flowKeys.indexOf(flowKey);
                const showCopy = index > 0;
                const modified = isFlowModified(flowKey);
                
                return (
                  <div 
                    key={flowKey} 
                    className={`p-5 rounded-lg shadow-sm border-2 ${modified ? 'border-l-8 border-l-blue-600 bg-blue-50' : 'bg-white border-gray-200'}`}
                  >
                    <div className="flex justify-between items-center mb-4">
                      <div className="flex items-center gap-3">
                        <h4 className="text-lg font-bold text-gray-800">{getFlowTitle(flowKey)}</h4>
                        {modified && (
                          <span className="text-xs bg-blue-600 text-white px-3 py-1 rounded-full font-semibold">Modified</span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        {modified && (
                          <Button 
                            type="button" 
                            onClick={() => handleResetFlow(flowKey)} 
                            variant="ghost" 
                            size="sm"
                            className="text-orange-600 hover:text-orange-700 hover:bg-orange-50"
                          >
                            <RotateCcw className="h-4 w-4 mr-1" /> Reset
                          </Button>
                        )}
                        {showCopy && (
                          <Button 
                            type="button" 
                            onClick={() => handleCopyFromAbove(flowKey)} 
                            variant="outline" 
                            size="sm"
                            className="border-gray-300 hover:bg-gray-50"
                          >
                            Copy from above
                          </Button>
                        )}
                      </div>
                    </div>
                    
                    {flow.approvalChain.map((chain, idx) => (
                      <div key={chain.level} className="flex items-center gap-4 mb-4 p-3 bg-gray-50 rounded-md">
                        <Label className="w-24 font-semibold text-gray-700">Level {chain.level}</Label>
                        <Select 
                          onValueChange={(val) => handleChangeApprover(flowKey, chain.level, val)}
                          value={chain.approver || ''}
                          disabled={idx > 0 && !flow.approvalChain[idx - 1].approver}
                        >
                          <SelectTrigger className="flex-1 h-11">
                            <SelectValue placeholder="Select approver">
                              {chain.approver ? (
                                (() => {
                                  const approver = employees.find(e => e._id === chain.approver);
                                  return approver ? `${approver.name} (${approver.employeeId})` : 'Select approver';
                                })()
                              ) : 'Select approver'}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent className="max-h-80">
                            <div className="p-2 sticky top-0 bg-white z-10 border-b">
                              <Input
                                type="text"
                                placeholder="Search..."
                                className="w-full"
                                onChange={(e) => {
                                  const searchTerm = e.target.value;
                                  setApproverSearch(prev => ({
                                    ...prev,
                                    [flowKey]: prev[flowKey].map((s, i) => i === idx ? searchTerm : s)
                                  }));
                                }}
                                value={approverSearch[flowKey][idx] || ''}
                              />
                            </div>
                            {getAvailableEmployees(flowKey, idx)
                              .filter(emp => 
                                (emp.name?.toLowerCase() || '').includes((approverSearch[flowKey][idx] || '').toLowerCase()) || 
                                (emp.employeeId?.toLowerCase() || '').includes((approverSearch[flowKey][idx] || '').toLowerCase())
                              )
                              .map(emp => (
                                <SelectItem key={emp._id} value={emp._id} className="cursor-pointer hover:bg-gray-100">
                                  {emp.name} ({emp.employeeId})
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                        <Button 
                          type="button"
                          variant="destructive" 
                          size="sm" 
                          onClick={() => handleRemoveLevel(flowKey, chain.level)}
                          className="hover:bg-red-700"
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                    
                    {flow.approvalChain.length < 5 && (
                      <Button 
                        type="button" 
                        onClick={() => handleAddLevel(flowKey)} 
                        className="mt-2 bg-gray-700 hover:bg-gray-800 text-white" 
                        size="sm"
                      >
                        + Add Level
                      </Button>
                    )}
                  </div>
                );
              })}
              
              <div className="flex justify-end gap-4 mt-8 pt-6 border-t">
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={() => setSelectedEmployee(null)} 
                  className="px-8 py-3 text-base border-gray-300 hover:bg-gray-50"
                >
                  Cancel
                </Button>
                <Button 
                  type="submit" 
                  disabled={saving} 
                  className="bg-blue-700 text-white hover:bg-blue-800 px-8 py-3 text-base shadow-md"
                >
                  {saving ? <Loader2 className="h-5 w-5 animate-spin mr-2" /> : null} 
                  {selectedEmployee === 'batch' 
                    ? `Update ${selectedEmployees.size} Employees` 
                    : 'Save OD Flows'
                  }
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* ✅ FLOATING BATCH BUTTON */}
        {isBatchMode && selectedEmployees.size > 0 && (
          <motion.div
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            className="fixed bottom-8 right-8 z-50 flex flex-col gap-3 items-end"
          >
            <div className="bg-blue-600 text-white px-6 py-3 rounded-full shadow-xl font-bold text-base">
              {selectedEmployees.size} employee{selectedEmployees.size > 1 ? 's' : ''} selected
            </div>
            
            <div className="flex gap-3">
              <Button
                onClick={() => setSelectedEmployees(new Set())}
                variant="outline"
                className="shadow-xl hover:shadow-2xl bg-white border-2 border-gray-300 hover:bg-gray-50"
                size="lg"
              >
                Clear Selection
              </Button>
              <Button
                onClick={handleBatchEdit}
                className="bg-green-600 text-white hover:bg-green-700 shadow-xl hover:shadow-2xl font-semibold"
                size="lg"
              >
                <span className="mr-2">✓</span>
                Update {selectedEmployees.size} Selected
              </Button>
            </div>
          </motion.div>
        )}
      </div>
    </ContentLayout>
  );
}

export default ODFlowSetup;