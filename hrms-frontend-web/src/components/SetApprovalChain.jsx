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
import { Loader2 } from 'lucide-react';
import ContentLayout from './ContentLayout';
import toast from 'react-hot-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';

const SetApprovalChain = () => {
  const { user, loading: authLoading } = useContext(AuthContext);
  const navigate = useNavigate();
  const [employees, setEmployees] = useState([]);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [numApprovals, setNumApprovals] = useState(1);
  const [approvers, setApprovers] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [approverSearch, setApproverSearch] = useState([]);
  
  // ✅ Batch operation states
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [selectedEmployees, setSelectedEmployees] = useState(new Set());

  // ✅ CRITICAL FIX: Two separate lists
  // 1. visibleEmployees: For showing in employee list (EXCLUDES HR and Dr. Manvjeet)
  const visibleEmployees = useMemo(() => {
    return employees.filter(emp => 
      !(emp.name === "Dr. Manvjeet" && emp.employeeId === "23005") && 
      !(emp.name === "HR" && emp.employeeId === "123456")
    );
  }, [employees]);

  // 2. allEmployeesForApprovers: For approver dropdown (INCLUDES ALL)
  const allEmployeesForApprovers = useMemo(() => {
    return employees; // No filtering - HR and Dr. Manvjeet available as approvers
  }, [employees]);

  // ✅ Visible employees with search filter applied
  const filteredVisibleEmployees = useMemo(() => {
    return visibleEmployees.filter(emp => 
      (emp.name?.toLowerCase() || '').includes(searchTerm.toLowerCase()) || 
      (emp.employeeId?.toLowerCase() || '').includes(searchTerm.toLowerCase())
    );
  }, [visibleEmployees, searchTerm]);

  // ✅ Group employees by department
  const groupByDepartment = () => {
    const grouped = {};
    
    filteredVisibleEmployees.forEach(emp => {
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
    return filteredVisibleEmployees.filter(emp => emp.department?._id === deptId);
  };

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

  const handleEdit = (emp) => {
    console.log('Editing employee:', emp.name, 'with approval chain:', emp.approvalChain);
    const chain = emp.approvalChain ? emp.approvalChain.sort((a, b) => a.level - b.level) : [];
    setSelectedEmployee(emp._id);
    setNumApprovals(chain.length || 1);
    setApprovers(chain.length > 0 ? chain.map(c => c.approver._id) : Array(1).fill(null));
    setError('');
  };

  const handleNumChange = (e) => {
    const num = parseInt(e.target.value, 10);
    if (num >= 1 && num <= 5) {
      setNumApprovals(num);
      setApprovers(prev => {
        const newArr = prev.slice(0, num);
        while (newArr.length < num) newArr.push(null);
        return newArr;
      });
      setError('');
    } else {
      setError('Number of approvals must be between 1 and 5');
    }
  };

  const handleApproverChange = (index, value) => {
    const newApprovers = [...approvers];
    newApprovers[index] = value;
    setApprovers(newApprovers);
  };

  const isSequential = () => {
    for (let i = 0; i < approvers.length; i++) {
      if (!approvers[i] && i < approvers.length - 1 && approvers[i + 1]) {
        return false;
      }
    }
    return true;
  };

  // ✅ CRITICAL FIX: Changed from visibleEmployees to allEmployeesForApprovers
  // This makes HR (123456) and Dr. Manvjeet (23005) available in approver dropdown
  const getAvailableEmployees = (index) => {
    return allEmployeesForApprovers  // ← THIS IS THE KEY CHANGE
      .filter(emp => {
        // Exclude the employee being edited (unless batch mode)
        if (selectedEmployee !== 'batch' && emp._id === selectedEmployee) return false;
        // Exclude already selected approvers at previous levels
        return !approvers.slice(0, index).includes(emp._id);
      })
      .filter(emp => 
        (emp.name?.toLowerCase() || '').includes((approverSearch[index]?.toLowerCase() || '')) || 
        (emp.employeeId?.toLowerCase() || '').includes((approverSearch[index]?.toLowerCase() || ''))
      );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (approvers.some(a => !a) || !isSequential()) {
      setError('Please fill all approvers in sequential order without duplicates or self-approval.');
      return;
    }

    const approvalChain = approvers.map((approverId, index) => ({
      level: index + 1,
      approver: approverId,
    }));

    setSaving(true);
    try {
      const token = localStorage.getItem('token');
      await axios.put(`${import.meta.env.VITE_APP_API_URL}/employees/${selectedEmployee}/approval-chain`, { approvalChain }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success('Approval chain updated successfully!');
      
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
      setNumApprovals(1);
      setApprovers([]);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Error updating approval chain');
      toast.error(err.response?.data?.message || 'Error updating approval chain');
    } finally {
      setSaving(false);
    }
  };

  const handleBatchUpdate = async (e) => {
    e.preventDefault();
    
    if (selectedEmployees.size === 0) {
      setError('No employees selected for batch update');
      toast.error('No employees selected for batch update');
      return;
    }

    if (approvers.some(a => !a) || !isSequential()) {
      setError('Please fill all approvers in sequential order without duplicates or self-approval.');
      return;
    }

    const approvalChain = approvers.map((approverId, index) => ({
      level: index + 1,
      approver: approverId,
    }));

    setSaving(true);
    const results = { success: [], failed: [] };

    try {
      const token = localStorage.getItem('token');
      
      for (const employeeId of selectedEmployees) {
        try {
          await axios.put(
            `${import.meta.env.VITE_APP_API_URL}/employees/${employeeId}/approval-chain`,
            { approvalChain },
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
        console.error('Failed updates:', results.failed);
      }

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
      setNumApprovals(1);
      setApprovers([]);
      setError('');

    } catch (err) {
      setError('Batch update failed');
      toast.error('Batch update failed');
    } finally {
      setSaving(false);
    }
  };

  if (authLoading) return <div>Loading authentication...</div>;

  return (
    <ContentLayout title="Set Approval Chain">
      <div className="w-full max-w-6xl mx-auto">
        {error && <p className="text-red-500 mb-4">{error}</p>}
        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="space-y-6"
          >
            <div className="flex items-center justify-between mb-4 p-4 bg-gray-50 rounded-lg">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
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
                    className="h-5 w-5 cursor-pointer"
                  />
                  <Label htmlFor="batchMode" className="cursor-pointer font-semibold">
                    Bulk Updation Mode {isBatchMode && selectedEmployees.size > 0 && `(${selectedEmployees.size} selected)`}
                  </Label>
                </div>
              </div>
              
              {isBatchMode && selectedEmployees.size > 0 && (
                <div className="flex gap-2">
                  <Button
                    onClick={() => setSelectedEmployees(new Set())}
                    variant="outline"
                    size="sm"
                  >
                    Clear Selection
                  </Button>
                  <Button
                    onClick={() => setSelectedEmployee('batch')}
                    className="bg-green-600 text-white hover:bg-green-700"
                    size="sm"
                  >
                    Update {selectedEmployees.size} Selected
                  </Button>
                </div>
              )}
            </div>

            <div className="mb-4">
              <Label htmlFor="employeeSearch">Search Employees</Label>
              <Input
                id="employeeSearch"
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by name or ID..."
                className="mt-1"
              />
            </div>

            {isBatchMode ? (
              <div className="space-y-6">
                {groupByDepartment().map(group => {
                  const allSelected = isAllSelectedInDepartment(group.departmentId);
                  
                  return (
                    <div key={group.departmentId} className="border rounded-lg overflow-hidden">
                      <div className="flex items-center justify-between bg-gradient-to-r from-blue-100 to-blue-50 p-4 border-b">
                        <h3 className="font-bold text-lg text-blue-900">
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
                          className={allSelected ? 'bg-blue-600 text-white hover:bg-blue-700' : ''}
                        >
                          {allSelected ? '✓ All Selected' : 'Select All'}
                        </Button>
                      </div>
                      
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-12">
                              <input 
                                type="checkbox" 
                                className="h-4 w-4" 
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
                            <TableHead>Name</TableHead>
                            <TableHead>Employee ID</TableHead>
                            <TableHead>Current Approval Chain</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {group.employees.map(emp => (
                            <TableRow 
                              key={emp._id}
                              className={selectedEmployees.has(emp._id) ? 'bg-blue-50' : ''}
                            >
                              <TableCell>
                                <input
                                  type="checkbox"
                                  checked={selectedEmployees.has(emp._id)}
                                  onChange={() => toggleEmployeeSelection(emp._id)}
                                  className="h-4 w-4 cursor-pointer"
                                />
                              </TableCell>
                              <TableCell className="font-medium">{emp.name || 'N/A'}</TableCell>
                              <TableCell>{emp.employeeId || 'N/A'}</TableCell>
                              <TableCell>
                                {emp.approvalChain && emp.approvalChain.length > 0 ? (
                                  <div className="space-y-1">
                                    {emp.approvalChain
                                      .sort((a, b) => a.level - b.level)
                                      .map((c, idx) => (
                                        <div key={idx} className="text-sm">
                                          <span className="font-semibold">L{c.level}:</span> {c.approver.name} ({c.approver.employeeId})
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
                  );
                })}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Employee ID</TableHead>
                    <TableHead>Approval Chain</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredVisibleEmployees.map(emp => (
                    <TableRow key={emp._id}>
                      <TableCell>{emp.name || 'N/A'}</TableCell>
                      <TableCell>{emp.employeeId || 'N/A'}</TableCell>
                      <TableCell>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Level</TableHead>
                              <TableHead>Name</TableHead>
                              <TableHead>Employee ID</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {emp.approvalChain && emp.approvalChain.length > 0 ? (
                              emp.approvalChain
                                .sort((a, b) => a.level - b.level)
                                .map((c, index) => (
                                  <TableRow key={index}>
                                    <TableCell>{c.level}</TableCell>
                                    <TableCell>{c.approver.name || 'N/A'}</TableCell>
                                    <TableCell>{c.approver.employeeId || 'N/A'}</TableCell>
                                  </TableRow>
                                ))
                            ) : (
                              <TableRow>
                                <TableCell colSpan={3}>Not set</TableCell>
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </TableCell>
                      <TableCell>
                        <Button 
                          onClick={() => handleEdit(emp)} 
                          className="bg-blue-800 text-white hover:bg-blue-900"
                        >
                          Edit
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </motion.div>
        )}

        <Dialog open={!!selectedEmployee} onOpenChange={(open) => !open && setSelectedEmployee(null)}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {selectedEmployee === 'batch' 
                  ? `Batch Update for ${selectedEmployees.size} Employees`
                  : `Editing Approval Chain for ${employees.find(e => e._id === selectedEmployee)?.name}`
                }
              </DialogTitle>
            </DialogHeader>
            
            <form onSubmit={selectedEmployee === 'batch' ? handleBatchUpdate : handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="numApprovals">Number of Approvals (1-5)</Label>
                <Input
                  id="numApprovals"
                  type="number"
                  value={numApprovals}
                  onChange={handleNumChange}
                  min={1}
                  max={5}
                  required
                  className="mt-1"
                />
              </div>

              {Array.from({ length: numApprovals }).map((_, index) => (
                <div key={index}>
                  <Label htmlFor={`approver${index + 1}`}>
                    {`Approver Level ${index + 1}`}
                    {index > 0 && !approvers[index - 1] && (
                      <span className="text-xs text-red-500 ml-2">
                        (Select Level {index} first)
                      </span>
                    )}
                  </Label>
                  <Select
                    value={approvers[index] || ''}
                    onValueChange={(value) => handleApproverChange(index, value)}
                    disabled={index > 0 && !approvers[index - 1]}
                    required
                  >
                    <SelectTrigger id={`approver${index + 1}`} className="mt-1">
                      <SelectValue placeholder="Select an approver" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px]">
                      <div className="p-2 sticky top-0 bg-white z-10 border-b">
                        <Input
                          type="text"
                          placeholder="🔍 Search by name or ID..."
                          className="w-full"
                          onChange={(e) => {
                            const searchTerm = e.target.value;
                            setApproverSearch(prev => {
                              const newSearch = [...(prev || [])];
                              newSearch[index] = searchTerm;
                              return newSearch;
                            });
                          }}
                          value={approverSearch[index] || ''}
                          onClick={(e) => e.stopPropagation()}
                        />
                      </div>
                      {getAvailableEmployees(index).length === 0 ? (
                        <div className="p-4 text-center text-gray-500 text-sm">
                          No employees available
                        </div>
                      ) : (
                        getAvailableEmployees(index).map(emp => (
                          <SelectItem key={emp._id} value={emp._id}>
                            <div className="flex items-center justify-between w-full gap-2">
                              <div className="flex flex-col">
                                <span className="font-medium">{emp.name}</span>
                                <span className="text-xs text-gray-500">
                                  ID: {emp.employeeId} {emp.designation && `• ${emp.designation}`}
                                </span>
                              </div>
                              {(emp.employeeId === '123456' || emp.employeeId === '23005') && (
                                <span className="bg-white-100 text-purple-700 text-xs px-2 py-0.5 rounded font-semibold">
                                  
                                </span>
                              )}
                            </div>
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>
              ))}

              <div className="flex space-x-4 pt-4">
                <Button 
                  type="submit" 
                  disabled={saving || approvers.some(a => !a) || !isSequential()}
                  className="flex-1"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  {selectedEmployee === 'batch' 
                    ? `Update ${selectedEmployees.size} Employees` 
                    : 'Save Approval Chain'
                  }
                </Button>
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={() => setSelectedEmployee(null)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      
      {isBatchMode && selectedEmployees.size > 0 && (
        <motion.div
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0, opacity: 0 }}
          className="fixed bottom-8 right-8 z-50 flex flex-col gap-2 items-end"
        >
          <div className="bg-blue-600 text-white px-4 py-2 rounded-full shadow-lg font-semibold">
            {selectedEmployees.size} employee{selectedEmployees.size > 1 ? 's' : ''} selected
          </div>
          
          <div className="flex gap-2">
            <Button
              onClick={() => setSelectedEmployees(new Set())}
              variant="outline"
              className="shadow-lg hover:shadow-xl bg-white"
              size="lg"
            >
              Clear Selection
            </Button>
            <Button
              onClick={() => setSelectedEmployee('batch')}
              className="bg-green-600 text-white hover:bg-green-700 shadow-lg hover:shadow-xl"
              size="lg"
            >
              <span className="mr-2">✓</span>
              Update {selectedEmployees.size} Selected
            </Button>
          </div>
        </motion.div>
      )}
    </ContentLayout>
  );
};

export default SetApprovalChain;