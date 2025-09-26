// Updated SetGeneralApprovals.jsx - Add "Copy from Above" buttons for compensatory and punchMissed

import React, { useState, useEffect, useContext } from 'react';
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
  DialogDescription,
} from '../components/ui/dialog';

const SetGeneralApprovals = () => {
  const { user, loading: authLoading } = useContext(AuthContext);
  const navigate = useNavigate();
  const [employees, setEmployees] = useState([]);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [generalFlows, setGeneralFlows] = useState({
    ot: { numApprovals: 1, approvers: Array(1).fill(null) },
    compensatory: { numApprovals: 1, approvers: Array(1).fill(null) },
    punchMissed: { numApprovals: 1, approvers: Array(1).fill(null) },
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [approverSearch, setApproverSearch] = useState({});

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
          setEmployees(response.data);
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
    console.log('Editing employee:', emp.name, 'with general approval flows:', emp.generalApprovalFlows);
    const flows = emp.generalApprovalFlows || []; // Handle undefined
    const initialFlows = {
      ot: { numApprovals: 1, approvers: Array(1).fill(null) },
      compensatory: { numApprovals: 1, approvers: Array(1).fill(null) },
      punchMissed: { numApprovals: 1, approvers: Array(1).fill(null) },
    };

    flows.forEach((flow) => {
      const chain = flow?.approvalChain ? flow.approvalChain.sort((a, b) => a.level - b.level) : [];
      initialFlows[flow.type] = {
        numApprovals: chain.length || 1,
        approvers: chain.length > 0 ? chain.map(c => c.approver?._id || null) : Array(1).fill(null),
      };
    });

    setSelectedEmployee(emp._id);
    setGeneralFlows(initialFlows);
    setError('');
  };

  const handleNumChange = (type, e) => {
    const num = parseInt(e.target.value, 10);
    if (num >= 1 && num <= 5) {
      setGeneralFlows(prev => ({
        ...prev,
        [type]: {
          numApprovals: num,
          approvers: prev[type].approvers.slice(0, num).concat(Array(Math.max(0, num - prev[type].approvers.length)).fill(null)),
        },
      }));
      setError('');
    } else {
      setError('Number of approvals must be between 1 and 5');
    }
  };

  const handleApproverChange = (type, index, value) => {
    setGeneralFlows(prev => ({
      ...prev,
      [type]: {
        ...prev[type],
        approvers: prev[type].approvers.map((a, i) => i === index ? value : a),
      },
    }));
  };

  const isSequential = (approvers) => {
    for (let i = 0; i < approvers.length; i++) {
      if (!approvers[i] && i < approvers.length - 1 && approvers[i + 1]) {
        return false;
      }
    }
    return true;
  };

  const getAvailableEmployees = (type, index) => {
    return employees
      .filter(emp => {
        if (emp._id === selectedEmployee) return false; // No self-approval
        return !generalFlows[type].approvers.slice(0, index).includes(emp._id); // No duplicates in chain
      })
      .filter(emp => 
        (emp.name?.toLowerCase() || '').includes((approverSearch[type]?.[index]?.toLowerCase() || '')) || 
        (emp.employeeId?.toLowerCase() || '').includes((approverSearch[type]?.[index]?.toLowerCase() || ''))
      );
  };

  const handleCopyFromAbove = (type) => {
    const types = Object.keys(generalFlows);
    const prevIndex = types.indexOf(type) - 1;
    if (prevIndex >= 0) {
      const prevType = types[prevIndex];
      setGeneralFlows(prev => ({
        ...prev,
        [type]: {
          numApprovals: prev[prevType].numApprovals,
          approvers: [...prev[prevType].approvers],
        },
      }));
      // Also copy search terms if any
      setApproverSearch(prev => ({
        ...prev,
        [type]: { ...prev[prevType] },
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const newFlows = [];
    for (const type of Object.keys(generalFlows)) {
      const { approvers } = generalFlows[type];
      if (approvers.some(a => !a) || !isSequential(approvers)) {
        setError(`Please fill all approvers for ${type} in sequential order without duplicates or self-approval.`);
        return;
      }
      newFlows.push({
        type,
        approvalChain: approvers.map((approverId, index) => ({
          level: index + 1,
          approver: approverId,
        })),
      });
    }

    setSaving(true);
    try {
      const token = localStorage.getItem('token');
      await axios.patch(`${import.meta.env.VITE_APP_API_URL}/employees/${selectedEmployee}/general-flows`, { generalApprovalFlows: newFlows }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success('General approval flows updated successfully!');
      const response = await axios.get(`${import.meta.env.VITE_APP_API_URL}/employees`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setEmployees(response.data);
      setSelectedEmployee(null);
      setGeneralFlows({
        ot: { numApprovals: 1, approvers: Array(1).fill(null) },
        compensatory: { numApprovals: 1, approvers: Array(1).fill(null) },
        punchMissed: { numApprovals: 1, approvers: Array(1).fill(null) },
      });
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Error updating general approval flows');
      toast.error(err.response?.data?.message || 'Error updating general approval flows');
    } finally {
      setSaving(false);
    }
  };

  if (authLoading) return <div>Loading authentication...</div>;

  return (
    <ContentLayout title="Set General Approvals">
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
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Employee ID</TableHead>
                  <TableHead>General Approval Flows</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employees
                  .filter(emp => 
                    !(emp.name === "Dr. Manvjeet" && emp.employeeId === "23005") && 
                    !(emp.name === "HR" && emp.employeeId === "123456")
                  )
                  .filter(emp => 
                    (emp.name?.toLowerCase() || '').includes(searchTerm.toLowerCase()) || 
                    (emp.employeeId?.toLowerCase() || '').includes(searchTerm.toLowerCase())
                  )
                  .map(emp => (
                    <TableRow key={emp._id}>
                      <TableCell>{emp.name || 'N/A'}</TableCell>
                      <TableCell>{emp.employeeId || 'N/A'}</TableCell>
                      <TableCell>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Type</TableHead>
                              <TableHead>Level</TableHead>
                              <TableHead>Name</TableHead>
                              <TableHead>Employee ID</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {emp.generalApprovalFlows && emp.generalApprovalFlows.length > 0 ? (
                              emp.generalApprovalFlows.flatMap(f => 
                                (f.approvalChain || []).sort((a, b) => a.level - b.level).map(c => (
                                  <TableRow key={`${f.type}-${c.level}`}>
                                    <TableCell>{f.type.charAt(0).toUpperCase() + f.type.slice(1)}</TableCell>
                                    <TableCell>{c.level}</TableCell>
                                    <TableCell>{c.approver?.name || 'N/A'}</TableCell>
                                    <TableCell>{c.approver?.employeeId || 'N/A'}</TableCell>
                                  </TableRow>
                                ))
                              )
                            ) : (
                              <TableRow>
                                <TableCell colSpan={4}>Not set</TableCell>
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
          </motion.div>
        )}
        <Dialog open={!!selectedEmployee} onOpenChange={(open) => !open && setSelectedEmployee(null)}>
          <DialogContent className="max-w-4xl overflow-y-auto max-h-[80vh]">
            <DialogHeader>
              <DialogTitle>
                Editing General Approval Flows for {employees.find(e => e._id === selectedEmployee)?.name}
              </DialogTitle>
              <DialogDescription>
                Configure approval chains for OT, Compensatory, and Punch Missed requests.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              {Object.keys(generalFlows).map((type, idx) => (
                <div key={type} className="border-b pb-4 mb-4">
                  <div className="flex justify-between items-center">
                    <h3 className="text-lg font-semibold capitalize">{type}</h3>
                    {idx > 0 && (
                      <Button 
                        type="button" 
                        variant="outline" 
                        onClick={() => handleCopyFromAbove(type)}
                      >
                        Copy from Above
                      </Button>
                    )}
                  </div>
                  <div>
                    <Label htmlFor={`${type}-numApprovals`}>Number of Approvals (1-5)</Label>
                    <Input
                      id={`${type}-numApprovals`}
                      type="number"
                      value={generalFlows[type].numApprovals}
                      onChange={(e) => handleNumChange(type, e)}
                      min={1}
                      max={5}
                      required
                      className="mt-1"
                    />
                  </div>
                  {Array.from({ length: generalFlows[type].numApprovals }).map((_, index) => (
                    <div key={index}>
                      <Label htmlFor={`${type}-approver${index + 1}`}>{`Approver ${index + 1}`}</Label>
                      <Select
                        value={generalFlows[type].approvers[index] || ''}
                        onValueChange={(value) => handleApproverChange(type, index, value)}
                        disabled={index > 0 && !generalFlows[type].approvers[index - 1]}
                        required
                      >
                        <SelectTrigger id={`${type}-approver${index + 1}`} className="mt-1">
                          <SelectValue placeholder="Select an approver" />
                        </SelectTrigger>
                        <SelectContent>
                          <div className="p-2">
                            <Input
                              type="text"
                              placeholder="Search..."
                              className="w-full mb-2"
                              onChange={(e) => {
                                const searchTerm = e.target.value;
                                setApproverSearch(prev => ({
                                  ...prev,
                                  [type]: {
                                    ...(prev[type] || {}),
                                    [index]: searchTerm,
                                  },
                                }));
                              }}
                              value={approverSearch[type]?.[index] || ''}
                            />
                          </div>
                          {getAvailableEmployees(type, index).map(emp => (
                            <SelectItem key={emp._id} value={emp._id}>
                              {emp.name} ({emp.employeeId})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              ))}
              <div className="flex space-x-4">
                <Button type="submit" disabled={saving || Object.values(generalFlows).some(f => f.approvers.some(a => !a) || !isSequential(f.approvers))}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Save General Flows
                </Button>
                <Button type="button" variant="outline" onClick={() => setSelectedEmployee(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </ContentLayout>
  );
};

export default SetGeneralApprovals;